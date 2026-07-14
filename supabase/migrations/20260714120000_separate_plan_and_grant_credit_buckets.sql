-- Separate renewable plan credits from lifetime one-time credit grants.
--
-- Every paid/free scan debit records the exact split between its plan bucket
-- and the user's lifetime grant bucket. Weekly plan capacity renews on Monday
-- 00:00 UTC; grant capacity never renews. Refunds reverse the original split.

begin;

alter table public.scan_credit_events
  add column if not exists plan_credits_delta integer,
  add column if not exists grant_credits_delta integer,
  add column if not exists credit_window text;

comment on column public.scan_credit_events.plan_credits_delta is
  'Credit change assigned to the renewable plan allocation. Scan debits are negative and matching refunds are positive.';
comment on column public.scan_credit_events.grant_credits_delta is
  'Credit change assigned to the lifetime one-time-grant balance. Grant rows and refunds are positive; grant-funded scan debits are negative.';
comment on column public.scan_credit_events.credit_window is
  'Plan allocation window used by a scan debit/refund: week or lifetime. Null for grant, completion, and private-beta compatibility rows.';

-- Start with neutral allocation metadata. The chronological migration below
-- assigns existing scan debits and their first matching refund.
update public.scan_credit_events
set plan_credits_delta = 0,
    grant_credits_delta = 0,
    credit_window = null
where plan_credits_delta is null
   or grant_credits_delta is null;

-- Existing one-time grants become the opening lifetime grant ledger.
update public.scan_credit_events
set grant_credits_delta = greatest(0, credits_delta)
where event_type in ('admin_test_credit_grant', 'invite_code_credit_grant');

-- Reconstruct existing debit allocation in event order. Historical rows did
-- not store a plan snapshot, so the current trusted entitlement is the only
-- available migration anchor. This preserves the important invariant that
-- historical weekly overage consumes grants and cannot recur in a later week.
do $migration$
declare
  debit_row record;
  account_window text;
  account_allowance integer;
  plan_net integer;
  plan_remaining integer;
  plan_charge integer;
  grant_charge integer;
  debit_cost integer;
  week_start timestamptz;
begin
  for debit_row in
    select debit.*
    from public.scan_credit_events debit
    where debit.event_type = 'scan_credit_debit'
      and debit.credits_delta < 0
    order by debit.user_id, debit.created_at, debit.id
  loop
    select
      case
        when subscription.status in ('active', 'trialing') then 'week'
        when trial.id is not null and trial.status = 'active' and trial.expires_at > now() then 'week'
        else 'lifetime'
      end,
      case
        when subscription.status in ('active', 'trialing') then
          case lower(coalesce(subscription.plan, 'free'))
            when 'starter' then 30
            when 'basic' then 30
            when 'plus' then 60
            when 'team' then 60
            when 'pro' then 100
            when 'sprint' then 100
            when 'beta_pro' then 50
            else 8
          end
        when trial.id is not null and trial.status = 'active' and trial.expires_at > now() then 50
        else 8
      end
    into account_window, account_allowance
    from (select debit_row.user_id as user_id) target
    left join public.subscriptions subscription
      on subscription.user_id = target.user_id
    left join lateral (
      select beta_trials.id, beta_trials.status, beta_trials.expires_at
      from public.beta_trials
      where beta_trials.user_id = target.user_id
      order by beta_trials.created_at desc
      limit 1
    ) trial on true;

    debit_cost := greatest(0, -debit_row.credits_delta);
    if account_window = 'week' then
      week_start := date_trunc('week', debit_row.created_at at time zone 'UTC') at time zone 'UTC';
      select coalesce(sum(event.plan_credits_delta), 0)
      into plan_net
      from public.scan_credit_events event
      where event.user_id = debit_row.user_id
        and event.id <> debit_row.id
        and (
          event.created_at < debit_row.created_at
          or (event.created_at = debit_row.created_at and event.id < debit_row.id)
        )
        and event.credit_window = 'week'
        and event.created_at >= week_start
        and event.created_at < week_start + interval '7 days';
    else
      select coalesce(sum(event.plan_credits_delta), 0)
      into plan_net
      from public.scan_credit_events event
      where event.user_id = debit_row.user_id
        and event.id <> debit_row.id
        and (
          event.created_at < debit_row.created_at
          or (event.created_at = debit_row.created_at and event.id < debit_row.id)
        )
        and event.credit_window = 'lifetime';
    end if;

    plan_remaining := greatest(0, account_allowance + least(0, coalesce(plan_net, 0)));
    plan_charge := least(debit_cost, plan_remaining);
    grant_charge := debit_cost - plan_charge;

    update public.scan_credit_events
    set plan_credits_delta = -plan_charge,
        grant_credits_delta = -grant_charge,
        credit_window = account_window
    where id = debit_row.id;

    -- Only the first refund is balance-bearing. Old duplicate terminal rows,
    -- if any, remain audit evidence but cannot restore credits twice.
    update public.scan_credit_events refund
    set plan_credits_delta = plan_charge,
        grant_credits_delta = grant_charge,
        credit_window = account_window
    where refund.id = (
      select candidate.id
      from public.scan_credit_events candidate
      where candidate.related_event_id = debit_row.id
        and candidate.event_type = 'scan_credit_refund'
      order by candidate.created_at, candidate.id
      limit 1
    );
  end loop;
end;
$migration$;

alter table public.scan_credit_events
  alter column plan_credits_delta set default 0,
  alter column plan_credits_delta set not null,
  alter column grant_credits_delta set default 0,
  alter column grant_credits_delta set not null;

do $constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_credit_events_credit_window_chk'
      and conrelid = 'public.scan_credit_events'::regclass
  ) then
    alter table public.scan_credit_events
      add constraint scan_credit_events_credit_window_chk
      check (credit_window is null or credit_window in ('week', 'lifetime'));
  end if;
end;
$constraint$;

create index if not exists scan_credit_events_user_bucket_window_idx
on public.scan_credit_events(user_id, credit_window, created_at desc);

create or replace function public.set_scan_credit_event_allocations()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if new.event_type in ('admin_test_credit_grant', 'invite_code_credit_grant') then
    if new.plan_credits_delta = 0 and new.grant_credits_delta = 0 then
      new.grant_credits_delta := greatest(0, new.credits_delta);
    end if;
    new.credit_window := null;
  elsif new.event_type in ('scan_credit_debit', 'scan_credit_refund')
    and new.credits_delta <> 0
  then
    if new.credit_window not in ('week', 'lifetime') then
      raise exception 'SCAN_CREDIT_ALLOCATION_WINDOW_REQUIRED';
    end if;
    if new.plan_credits_delta + new.grant_credits_delta <> new.credits_delta then
      raise exception 'SCAN_CREDIT_ALLOCATION_MISMATCH';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists set_scan_credit_event_allocations on public.scan_credit_events;
create trigger set_scan_credit_event_allocations
before insert on public.scan_credit_events
for each row execute function public.set_scan_credit_event_allocations();

revoke all on function public.set_scan_credit_event_allocations() from public, anon, authenticated;

create or replace function public.get_scan_credit_balance(
  target_user_id uuid,
  target_plan_credits_allowed integer,
  target_credit_window text
)
returns table (
  plan_credits_used integer,
  plan_credits_remaining integer,
  grant_credits_remaining integer,
  credits_remaining integer
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_window text;
  window_start timestamptz;
  window_end timestamptz;
  plan_net integer;
  grant_net integer;
begin
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;
  normalized_window := lower(coalesce(target_credit_window, 'week'));
  if normalized_window not in ('week', 'lifetime') then
    raise exception 'SCAN_CREDIT_WINDOW_INVALID';
  end if;
  if target_plan_credits_allowed is not null and target_plan_credits_allowed < 0 then
    raise exception 'SCAN_PLAN_CREDIT_ALLOWANCE_INVALID';
  end if;

  if normalized_window = 'week' then
    window_start := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
    window_end := window_start + interval '7 days';
  end if;

  select coalesce(sum(event.plan_credits_delta), 0)
  into plan_net
  from public.scan_credit_events event
  where event.user_id = target_user_id
    and event.credit_window = normalized_window
    and (
      normalized_window = 'lifetime'
      or (event.created_at >= window_start and event.created_at < window_end)
    );

  select coalesce(sum(event.grant_credits_delta), 0)
  into grant_net
  from public.scan_credit_events event
  where event.user_id = target_user_id;

  plan_credits_used := greatest(0, -coalesce(plan_net, 0));
  plan_credits_remaining := case
    when target_plan_credits_allowed is null then null
    else greatest(0, target_plan_credits_allowed - plan_credits_used)
  end;
  grant_credits_remaining := greatest(0, coalesce(grant_net, 0));
  credits_remaining := case
    when target_plan_credits_allowed is null then null
    else plan_credits_remaining + grant_credits_remaining
  end;
  return next;
end;
$function$;

revoke all on function public.get_scan_credit_balance(uuid, integer, text)
from public, anon, authenticated;
grant execute on function public.get_scan_credit_balance(uuid, integer, text)
to service_role;

create or replace function public.recover_stale_scan_credit_reservations(
  target_user_id uuid,
  target_stale_after_seconds integer default 120
)
returns table (refunds_created integer)
language plpgsql
security definer
set search_path = public
as $function$
declare
  safe_stale_after_seconds integer;
  inserted_count integer := 0;
  debit_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;
  safe_stale_after_seconds := greatest(90, least(coalesce(target_stale_after_seconds, 120), 3600));
  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  for debit_row in
    select debit.*
    from public.scan_credit_events debit
    where debit.user_id = target_user_id
      and debit.event_type = 'scan_credit_debit'
      and debit.source like '%:reserved'
      and debit.created_at <= now() - make_interval(secs => safe_stale_after_seconds)
      and not exists (
        select 1 from public.scan_credit_events terminal
        where terminal.related_event_id = debit.id
          and terminal.event_type in ('scan_credit_refund', 'scan_completed')
      )
    order by debit.created_at, debit.id
    for update
  loop
    update public.scan_results result
    set deleted_at = coalesce(result.deleted_at, now())
    where result.user_id = target_user_id
      and result.deleted_at is null
      and (result.reservation_event_id = debit_row.id or result.id = debit_row.scan_result_id);

    insert into public.scan_credit_events (
      user_id, event_type, scan_type, credits_delta,
      plan_credits_delta, grant_credits_delta, credit_window,
      scan_result_id, related_event_id, source, request_id, billing_fingerprint
    ) values (
      debit_row.user_id, 'scan_credit_refund', debit_row.scan_type,
      greatest(0, -debit_row.credits_delta),
      greatest(0, -debit_row.plan_credits_delta),
      greatest(0, -debit_row.grant_credits_delta),
      debit_row.credit_window,
      null, debit_row.id, 'refund:stale_reservation_recovery',
      debit_row.request_id, debit_row.billing_fingerprint
    );
    inserted_count := inserted_count + 1;
  end loop;

  refunds_created := inserted_count;
  return next;
end;
$function$;

revoke all on function public.recover_stale_scan_credit_reservations(uuid, integer)
from public, anon, authenticated;
grant execute on function public.recover_stale_scan_credit_reservations(uuid, integer)
to service_role;

create or replace function public.reserve_scan_credits(
  target_user_id uuid,
  target_scan_type text,
  target_credit_cost integer,
  target_credits_allowed integer,
  target_credit_window text,
  target_deep_scans_allowed integer,
  target_source text default 'analyze-job',
  target_request_id text default '',
  target_billing_fingerprint text default ''
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  deep_scans_used integer,
  deep_scans_allowed integer,
  idempotency_state text,
  reservation_request_id text,
  reservation_billing_fingerprint text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_scan text;
  normalized_window text;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  window_start timestamptz;
  window_end timestamptz;
  cache_window_start timestamptz := now() - interval '30 days';
  balance_row record;
  remaining integer;
  deep_used integer;
  recovered_count integer;
  plan_charge integer;
  grant_charge integer;
  inserted_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null then raise exception 'SCAN_USER_REQUIRED'; end if;
  normalized_scan := lower(coalesce(target_scan_type, 'full'));
  if normalized_scan = 'full_cv' then normalized_scan := 'full'; end if;
  if normalized_scan not in ('quick', 'full', 'deep') then raise exception 'INVALID_SCAN_TYPE'; end if;
  if target_credit_cost is null or target_credit_cost < 0 or target_credit_cost > 1000 then
    raise exception 'SCAN_CREDIT_COST_INVALID';
  end if;
  if target_credits_allowed is not null and target_credits_allowed < 0 then
    raise exception 'SCAN_PLAN_CREDIT_ALLOWANCE_INVALID';
  end if;
  normalized_window := lower(coalesce(target_credit_window, 'week'));
  if normalized_window not in ('week', 'lifetime') then raise exception 'SCAN_CREDIT_WINDOW_INVALID'; end if;
  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_billing_fingerprint := nullif(left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');
  if normalized_request_id is not null and normalized_billing_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  if normalized_window = 'week' then
    window_start := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
    window_end := window_start + interval '7 days';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);
  select recovery.refunds_created into recovered_count
  from public.recover_stale_scan_credit_reservations(target_user_id, 120) recovery;

  select * into balance_row
  from public.get_scan_credit_balance(target_user_id, target_credits_allowed, normalized_window);

  select count(*)::integer into deep_used
  from public.scan_credit_events debit
  where debit.user_id = target_user_id
    and debit.event_type = 'scan_credit_debit'
    and debit.scan_type = 'deep'
    and (normalized_window = 'lifetime' or (debit.created_at >= window_start and debit.created_at < window_end))
    and not exists (
      select 1 from public.scan_credit_events refund
      where refund.related_event_id = debit.id and refund.event_type = 'scan_credit_refund'
    );

  if normalized_request_id is not null then
    select * into inserted_row
    from public.scan_credit_events
    where user_id = target_user_id
      and request_id = normalized_request_id
      and event_type = 'scan_credit_debit'
      and source like '%:reserved'
    order by created_at, id
    limit 1
    for update;

    if found then
      if inserted_row.billing_fingerprint is distinct from normalized_billing_fingerprint
        or inserted_row.scan_type is distinct from normalized_scan
        or inserted_row.credits_delta is distinct from -target_credit_cost
      then
        raise exception 'SCAN_REQUEST_ID_MISMATCH';
      end if;

      select * into terminal_row
      from public.scan_credit_events
      where related_event_id = inserted_row.id
        and event_type in ('scan_credit_refund', 'scan_completed')
      order by created_at, id
      limit 1;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      idempotency_state := case
        when terminal_row.event_type = 'scan_credit_refund' then 'stale_refunded'
        when terminal_row.event_type = 'scan_completed' and exists (
          select 1 from public.scan_results result
          where result.id = terminal_row.scan_result_id
            and result.user_id = target_user_id
            and result.deleted_at is null
            and (result.expires_at is null or result.expires_at > now())
        ) then 'completed_replay'
        when terminal_row.event_type = 'scan_completed' then 'completed_without_cache'
        else 'request_replay'
      end;
      return next;
      return;
    end if;
  end if;

  if normalized_billing_fingerprint is not null then
    select debit.* into inserted_row
    from public.scan_credit_events debit
    join public.scan_credit_events completed
      on completed.related_event_id = debit.id and completed.event_type = 'scan_completed'
    join public.scan_results result
      on result.id = completed.scan_result_id
      and result.user_id = target_user_id
      and result.deleted_at is null
      and (result.expires_at is null or result.expires_at > now())
    where debit.user_id = target_user_id
      and debit.billing_fingerprint = normalized_billing_fingerprint
      and debit.event_type = 'scan_credit_debit'
      and debit.source like '%:reserved'
      and debit.scan_type = normalized_scan
      and debit.credits_delta = -target_credit_cost
      and debit.created_at >= cache_window_start
      and not exists (
        select 1 from public.scan_credit_events refund
        where refund.related_event_id = debit.id and refund.event_type = 'scan_credit_refund'
      )
    order by debit.created_at desc
    limit 1
    for update of debit;

    if found then
      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'completed_replay';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;

    select * into inserted_row
    from public.scan_credit_events candidate
    where candidate.user_id = target_user_id
      and candidate.billing_fingerprint = normalized_billing_fingerprint
      and candidate.event_type = 'scan_credit_debit'
      and candidate.source like '%:reserved'
      and candidate.scan_type = normalized_scan
      and candidate.credits_delta = -target_credit_cost
      and candidate.created_at > now() - interval '2 minutes'
      and not exists (
        select 1 from public.scan_credit_events terminal
        where terminal.related_event_id = candidate.id
          and terminal.event_type in ('scan_credit_refund', 'scan_completed')
      )
    order by candidate.created_at, candidate.id
    limit 1
    for update;

    if found then
      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'work_duplicate';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if target_credits_allowed is not null and balance_row.credits_remaining < target_credit_cost then
    raise exception 'SCAN_LIMIT_REACHED';
  end if;
  if normalized_scan = 'deep'
    and target_deep_scans_allowed is not null
    and deep_used >= target_deep_scans_allowed
  then
    raise exception 'APPLICATION_STRATEGY_CAP_REACHED';
  end if;

  if target_credits_allowed is null then
    plan_charge := target_credit_cost;
    grant_charge := 0;
  else
    plan_charge := least(target_credit_cost, balance_row.plan_credits_remaining);
    grant_charge := target_credit_cost - plan_charge;
  end if;

  insert into public.scan_credit_events (
    user_id, event_type, scan_type, credits_delta,
    plan_credits_delta, grant_credits_delta, credit_window,
    scan_result_id, source, request_id, billing_fingerprint
  ) values (
    target_user_id, 'scan_credit_debit', normalized_scan, -target_credit_cost,
    -plan_charge, -grant_charge, normalized_window,
    null, left(coalesce(target_source, 'analyze-job') || ':reserved', 120),
    normalized_request_id, normalized_billing_fingerprint
  ) returning * into inserted_row;

  remaining := case
    when target_credits_allowed is null then null
    else balance_row.credits_remaining - target_credit_cost
  end;
  event_id := inserted_row.id;
  credits_delta := inserted_row.credits_delta;
  credits_remaining := remaining;
  deep_scans_used := deep_used + case when normalized_scan = 'deep' then 1 else 0 end;
  deep_scans_allowed := target_deep_scans_allowed;
  idempotency_state := 'new';
  reservation_request_id := inserted_row.request_id;
  reservation_billing_fingerprint := inserted_row.billing_fingerprint;
  return next;
end;
$function$;

revoke all on function public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text, text, text)
to service_role;

create or replace function public.refund_scan_credit_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_reason text,
  target_scan_result_id uuid
)
returns table (
  refund_event_id uuid,
  refunded_event_id uuid,
  credits_delta integer,
  scan_result_id uuid,
  idempotency_state text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  debit_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
  refund_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null or target_event_id is null then
    raise exception 'SCAN_CREDIT_REFUND_TARGET_REQUIRED';
  end if;
  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select * into debit_row
  from public.scan_credit_events
  where id = target_event_id and user_id = target_user_id and event_type = 'scan_credit_debit'
  for update;
  if not found then raise exception 'SCAN_CREDIT_RESERVATION_NOT_FOUND'; end if;

  select * into terminal_row
  from public.scan_credit_events
  where related_event_id = debit_row.id and event_type = 'scan_credit_refund'
  order by created_at, id
  limit 1
  for update;

  if found then
    update public.scan_results result
    set deleted_at = coalesce(result.deleted_at, now())
    where result.user_id = target_user_id
      and result.deleted_at is null
      and (
        result.reservation_event_id = debit_row.id
        or result.id = target_scan_result_id
        or result.id in (
          select completed.scan_result_id from public.scan_credit_events completed
          where completed.related_event_id = debit_row.id and completed.event_type = 'scan_completed'
        )
      );
    refund_event_id := terminal_row.id;
    refunded_event_id := debit_row.id;
    credits_delta := terminal_row.credits_delta;
    scan_result_id := target_scan_result_id;
    idempotency_state := 'already_refunded';
    return next;
    return;
  end if;

  select * into terminal_row
  from public.scan_credit_events
  where related_event_id = debit_row.id and event_type = 'scan_completed'
  order by created_at, id
  limit 1
  for update;
  if found then
    refund_event_id := null;
    refunded_event_id := debit_row.id;
    credits_delta := 0;
    scan_result_id := terminal_row.scan_result_id;
    idempotency_state := 'already_completed';
    return next;
    return;
  end if;

  update public.scan_results result
  set deleted_at = coalesce(result.deleted_at, now())
  where result.user_id = target_user_id
    and result.deleted_at is null
    and (result.reservation_event_id = debit_row.id or result.id = target_scan_result_id);

  insert into public.scan_credit_events (
    user_id, event_type, scan_type, credits_delta,
    plan_credits_delta, grant_credits_delta, credit_window,
    scan_result_id, related_event_id, source, request_id, billing_fingerprint
  ) values (
    target_user_id, 'scan_credit_refund', debit_row.scan_type,
    greatest(0, -debit_row.credits_delta),
    greatest(0, -debit_row.plan_credits_delta),
    greatest(0, -debit_row.grant_credits_delta),
    debit_row.credit_window,
    null, debit_row.id, left('refund:' || coalesce(target_reason, 'scan_failed'), 120),
    debit_row.request_id, debit_row.billing_fingerprint
  ) returning * into refund_row;

  refund_event_id := refund_row.id;
  refunded_event_id := debit_row.id;
  credits_delta := refund_row.credits_delta;
  scan_result_id := target_scan_result_id;
  idempotency_state := 'refunded';
  return next;
end;
$function$;

revoke all on function public.refund_scan_credit_reservation(uuid, uuid, text, uuid)
from public, anon, authenticated;
grant execute on function public.refund_scan_credit_reservation(uuid, uuid, text, uuid)
to service_role;

commit;
