-- Keep promotional beta usage from consuming a subsequently purchased paid
-- allowance. Paid plan upgrades intentionally share the `paid` scope so usage
-- carries forward within the same UTC week; free, invite, and beta entitlements
-- remain isolated.

begin;

alter table public.scan_credit_events
add column if not exists entitlement_scope text;

alter table public.scan_credit_events
drop constraint if exists scan_credit_events_entitlement_scope_check;

alter table public.scan_credit_events
add constraint scan_credit_events_entitlement_scope_check
check (entitlement_scope is null or entitlement_scope in ('free', 'invite', 'beta_pro', 'paid'));

create or replace function public.scan_credit_entitlement_scope(
  target_credit_window text,
  target_source text
)
returns text
language sql
immutable
set search_path = public
as $function$
  select case
    when lower(coalesce(target_source, '')) like '%private-beta%' then 'invite'
    when lower(coalesce(target_source, '')) like '%beta%' then 'beta_pro'
    when lower(coalesce(target_credit_window, 'week')) = 'lifetime' then 'free'
    else 'paid'
  end;
$function$;

revoke all on function public.scan_credit_entitlement_scope(text, text)
from public, anon, authenticated;
grant execute on function public.scan_credit_entitlement_scope(text, text)
to service_role;

update public.scan_credit_events event
set entitlement_scope = public.scan_credit_entitlement_scope(event.credit_window, event.source)
where event.entitlement_scope is null
  and event.event_type = 'scan_credit_debit';

update public.scan_credit_events terminal
set entitlement_scope = debit.entitlement_scope
from public.scan_credit_events debit
where terminal.entitlement_scope is null
  and terminal.related_event_id = debit.id
  and terminal.event_type in ('scan_completed', 'scan_credit_refund')
  and debit.event_type = 'scan_credit_debit';

create index if not exists scan_credit_events_user_scope_window_idx
on public.scan_credit_events(user_id, entitlement_scope, credit_window, created_at)
where event_type in ('scan_credit_debit', 'scan_credit_refund');

create or replace function public.set_scan_credit_event_allocations()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  related_scope text;
begin
  if new.event_type in ('admin_test_credit_grant', 'invite_code_credit_grant') then
    if new.plan_credits_delta = 0 and new.grant_credits_delta = 0 then
      new.grant_credits_delta := greatest(0, new.credits_delta);
    end if;
    new.credit_window := null;
    new.entitlement_scope := null;
  elsif new.event_type in ('scan_credit_debit', 'scan_credit_refund')
    and new.credits_delta <> 0
  then
    if new.credit_window not in ('week', 'lifetime') then
      raise exception 'SCAN_CREDIT_ALLOCATION_WINDOW_REQUIRED';
    end if;
    if new.plan_credits_delta + new.grant_credits_delta <> new.credits_delta then
      raise exception 'SCAN_CREDIT_ALLOCATION_MISMATCH';
    end if;
    if new.entitlement_scope is null and new.related_event_id is not null then
      select parent.entitlement_scope into related_scope
      from public.scan_credit_events parent
      where parent.id = new.related_event_id;
      new.entitlement_scope := related_scope;
    end if;
    new.entitlement_scope := coalesce(
      new.entitlement_scope,
      public.scan_credit_entitlement_scope(new.credit_window, new.source)
    );
  elsif new.event_type = 'scan_completed'
    and new.entitlement_scope is null
    and new.related_event_id is not null
  then
    select parent.entitlement_scope into new.entitlement_scope
    from public.scan_credit_events parent
    where parent.id = new.related_event_id;
  end if;
  return new;
end;
$function$;

revoke all on function public.set_scan_credit_event_allocations() from public, anon, authenticated;

create or replace function public.get_scan_credit_balance_scoped(
  target_user_id uuid,
  target_plan_credits_allowed integer,
  target_credit_window text,
  target_entitlement_scope text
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
  normalized_scope text;
  window_start timestamptz;
  window_end timestamptz;
  plan_net integer;
  grant_net integer;
begin
  if target_user_id is null then raise exception 'SCAN_USER_REQUIRED'; end if;
  normalized_window := lower(coalesce(target_credit_window, 'week'));
  normalized_scope := lower(coalesce(target_entitlement_scope, ''));
  if normalized_window not in ('week', 'lifetime') then raise exception 'SCAN_CREDIT_WINDOW_INVALID'; end if;
  if normalized_scope not in ('free', 'invite', 'beta_pro', 'paid') then raise exception 'SCAN_ENTITLEMENT_SCOPE_INVALID'; end if;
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
    and event.entitlement_scope = normalized_scope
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

revoke all on function public.get_scan_credit_balance_scoped(uuid, integer, text, text)
from public, anon, authenticated;
grant execute on function public.get_scan_credit_balance_scoped(uuid, integer, text, text)
to service_role;

create or replace function public.get_scan_credit_deep_usage(
  target_user_id uuid,
  target_credit_window text,
  target_entitlement_scope text
)
returns table (deep_scans_used integer)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_window text;
  normalized_scope text;
  window_start timestamptz;
  window_end timestamptz;
begin
  if target_user_id is null then raise exception 'SCAN_USER_REQUIRED'; end if;
  normalized_window := lower(coalesce(target_credit_window, 'week'));
  normalized_scope := lower(coalesce(target_entitlement_scope, ''));
  if normalized_window not in ('week', 'lifetime') then raise exception 'SCAN_CREDIT_WINDOW_INVALID'; end if;
  if normalized_scope not in ('free', 'invite', 'beta_pro', 'paid') then raise exception 'SCAN_ENTITLEMENT_SCOPE_INVALID'; end if;
  if normalized_window = 'week' then
    window_start := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
    window_end := window_start + interval '7 days';
  end if;

  select count(*)::integer into deep_scans_used
  from public.scan_credit_events debit
  where debit.user_id = target_user_id
    and debit.event_type = 'scan_credit_debit'
    and debit.scan_type = 'deep'
    and debit.entitlement_scope = normalized_scope
    and (normalized_window = 'lifetime' or (debit.created_at >= window_start and debit.created_at < window_end))
    and not exists (
      select 1 from public.scan_credit_events refund
      where refund.related_event_id = debit.id and refund.event_type = 'scan_credit_refund'
    );
  return next;
end;
$function$;

revoke all on function public.get_scan_credit_deep_usage(uuid, text, text)
from public, anon, authenticated;
grant execute on function public.get_scan_credit_deep_usage(uuid, text, text)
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
  normalized_scope text;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  cache_window_start timestamptz := now() - interval '30 days';
  balance_row record;
  deep_row record;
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
  normalized_scope := public.scan_credit_entitlement_scope(normalized_window, target_source);
  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_billing_fingerprint := nullif(left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');
  if normalized_request_id is not null and normalized_billing_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);
  select recovery.refunds_created into recovered_count
  from public.recover_stale_scan_credit_reservations(target_user_id, 120) recovery;

  select * into balance_row
  from public.get_scan_credit_balance_scoped(
    target_user_id, target_credits_allowed, normalized_window, normalized_scope
  );
  select * into deep_row
  from public.get_scan_credit_deep_usage(target_user_id, normalized_window, normalized_scope);
  deep_used := coalesce(deep_row.deep_scans_used, 0);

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
        or inserted_row.entitlement_scope is distinct from normalized_scope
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
      and debit.entitlement_scope = normalized_scope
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
      and candidate.entitlement_scope = normalized_scope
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
    plan_credits_delta, grant_credits_delta, credit_window, entitlement_scope,
    scan_result_id, source, request_id, billing_fingerprint
  ) values (
    target_user_id, 'scan_credit_debit', normalized_scan, -target_credit_cost,
    -plan_charge, -grant_charge, normalized_window, normalized_scope,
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

commit;
