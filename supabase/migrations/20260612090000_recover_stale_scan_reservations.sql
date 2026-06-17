-- Recover scan reservations left unresolved by a terminated serverless request.
--
-- A reservation is active for two minutes. After that lease expires, a
-- service-role caller may atomically add the matching refund, provided no scan
-- completion or prior refund exists. Completed work remains charged and is
-- distinguished from in-progress work by reserve_scan_credits.

begin;

create or replace function public.recover_stale_scan_credit_reservations(
  target_user_id uuid,
  target_stale_after_seconds integer default 120
)
returns table (
  refunds_created integer
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  safe_stale_after_seconds integer;
  inserted_count integer := 0;
begin
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;

  safe_stale_after_seconds := greatest(90, least(coalesce(target_stale_after_seconds, 120), 3600));

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  insert into public.scan_credit_events (
    user_id,
    event_type,
    scan_type,
    credits_delta,
    scan_result_id,
    related_event_id,
    source,
    request_id,
    billing_fingerprint
  )
  select
    debit.user_id,
    'scan_credit_refund',
    debit.scan_type,
    greatest(0, -debit.credits_delta),
    debit.scan_result_id,
    debit.id,
    'refund:stale_reservation_recovery',
    debit.request_id,
    debit.billing_fingerprint
  from public.scan_credit_events debit
  where debit.user_id = target_user_id
    and debit.event_type = 'scan_credit_debit'
    and debit.source like '%:reserved'
    and debit.created_at <= now() - make_interval(secs => safe_stale_after_seconds)
    and not exists (
      select 1
      from public.scan_credit_events refund
      where refund.related_event_id = debit.id
        and refund.event_type = 'scan_credit_refund'
    )
    and not exists (
      select 1
      from public.scan_credit_events completed
      where completed.related_event_id = debit.id
        and completed.event_type = 'scan_completed'
    );

  get diagnostics inserted_count = row_count;
  refunds_created := inserted_count;
  return next;
end;
$function$;

revoke all on function public.recover_stale_scan_credit_reservations(uuid, integer)
from public, anon, authenticated;
grant execute on function public.recover_stale_scan_credit_reservations(uuid, integer)
to service_role;

drop function if exists public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text, text, text);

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
  net_credit_delta integer;
  credits_used integer;
  remaining integer;
  deep_used integer;
  recovered_count integer;
  inserted_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
  existing_completion public.scan_credit_events%rowtype;
begin
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;

  normalized_scan := lower(coalesce(target_scan_type, 'full'));
  if normalized_scan = 'full_cv' then
    normalized_scan := 'full';
  end if;
  if normalized_scan not in ('quick', 'full', 'deep') then
    raise exception 'INVALID_SCAN_TYPE';
  end if;

  if target_credit_cost is null or target_credit_cost < 0 or target_credit_cost > 1000 then
    raise exception 'SCAN_CREDIT_COST_INVALID';
  end if;

  normalized_window := lower(coalesce(target_credit_window, 'week'));
  if normalized_window not in ('week', 'lifetime') then
    raise exception 'SCAN_CREDIT_WINDOW_INVALID';
  end if;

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

  select recovery.refunds_created
  into recovered_count
  from public.recover_stale_scan_credit_reservations(target_user_id, 120) recovery;

  select coalesce(sum(events.credits_delta), 0)
  into net_credit_delta
  from public.scan_credit_events events
  where events.user_id = target_user_id
    and events.event_type in ('scan_credit_debit', 'scan_credit_refund')
    and (
      normalized_window = 'lifetime'
      or (events.created_at >= window_start and events.created_at < window_end)
    );

  credits_used := greatest(0, -coalesce(net_credit_delta, 0));

  select count(*)::integer
  into deep_used
  from public.scan_credit_events debit
  where debit.user_id = target_user_id
    and debit.event_type = 'scan_credit_debit'
    and debit.scan_type = 'deep'
    and (
      normalized_window = 'lifetime'
      or (debit.created_at >= window_start and debit.created_at < window_end)
    )
    and not exists (
      select 1
      from public.scan_credit_events refund
      where refund.related_event_id = debit.id
        and refund.event_type = 'scan_credit_refund'
    );

  if normalized_request_id is not null then
    select *
    into inserted_row
    from public.scan_credit_events
    where user_id = target_user_id
      and request_id = normalized_request_id
      and event_type = 'scan_credit_debit'
      and source like '%:reserved'
    order by created_at asc
    limit 1
    for update;

    if found then
      if inserted_row.billing_fingerprint is distinct from normalized_billing_fingerprint
        or inserted_row.scan_type is distinct from normalized_scan
        or inserted_row.credits_delta is distinct from -target_credit_cost
      then
        raise exception 'SCAN_REQUEST_ID_MISMATCH';
      end if;

      select *
      into existing_refund
      from public.scan_credit_events
      where related_event_id = inserted_row.id
        and event_type = 'scan_credit_refund'
      limit 1;

      remaining := case
        when target_credits_allowed is null then null
        else greatest(0, target_credits_allowed - credits_used)
      end;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;

      if found then
        idempotency_state := 'stale_refunded';
        return next;
        return;
      end if;

      select *
      into existing_completion
      from public.scan_credit_events completed
      where completed.related_event_id = inserted_row.id
        and completed.event_type = 'scan_completed'
      order by completed.created_at asc
      limit 1;

      if found then
        if exists (
          select 1
          from public.scan_results result
          where result.id = existing_completion.scan_result_id
            and result.user_id = target_user_id
            and result.deleted_at is null
            and (result.expires_at is null or result.expires_at > now())
        ) then
          idempotency_state := 'completed_replay';
        else
          idempotency_state := 'completed_without_cache';
        end if;
        return next;
        return;
      end if;

      idempotency_state := 'request_replay';
      return next;
      return;
    end if;
  end if;

  if normalized_billing_fingerprint is not null then
    select debit.*
    into inserted_row
    from public.scan_credit_events debit
    join public.scan_credit_events completed
      on completed.related_event_id = debit.id
      and completed.event_type = 'scan_completed'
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
        select 1
        from public.scan_credit_events refund
        where refund.related_event_id = debit.id
          and refund.event_type = 'scan_credit_refund'
      )
    order by debit.created_at desc
    limit 1
    for update of debit;

    if found then
      remaining := case
        when target_credits_allowed is null then null
        else greatest(0, target_credits_allowed - credits_used)
      end;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'completed_replay';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;

    select *
    into inserted_row
    from public.scan_credit_events candidate
    where candidate.user_id = target_user_id
      and candidate.billing_fingerprint = normalized_billing_fingerprint
      and candidate.event_type = 'scan_credit_debit'
      and candidate.source like '%:reserved'
      and candidate.scan_type = normalized_scan
      and candidate.credits_delta = -target_credit_cost
      and candidate.created_at > now() - interval '2 minutes'
      and not exists (
        select 1
        from public.scan_credit_events refund
        where refund.related_event_id = candidate.id
          and refund.event_type = 'scan_credit_refund'
      )
      and not exists (
        select 1
        from public.scan_credit_events completed
        where completed.related_event_id = candidate.id
          and completed.event_type = 'scan_completed'
      )
    order by candidate.created_at asc
    limit 1
    for update;

    if found then
      remaining := case
        when target_credits_allowed is null then null
        else greatest(0, target_credits_allowed - credits_used)
      end;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'work_duplicate';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if target_credits_allowed is not null and (target_credits_allowed - credits_used) < target_credit_cost then
    raise exception 'SCAN_LIMIT_REACHED';
  end if;

  if normalized_scan = 'deep'
    and target_deep_scans_allowed is not null
    and deep_used >= target_deep_scans_allowed
  then
    raise exception 'APPLICATION_STRATEGY_CAP_REACHED';
  end if;

  insert into public.scan_credit_events (
    user_id,
    event_type,
    scan_type,
    credits_delta,
    scan_result_id,
    source,
    request_id,
    billing_fingerprint
  )
  values (
    target_user_id,
    'scan_credit_debit',
    normalized_scan,
    -target_credit_cost,
    null,
    left(coalesce(target_source, 'analyze-job') || ':reserved', 120),
    normalized_request_id,
    normalized_billing_fingerprint
  )
  returning * into inserted_row;

  remaining := case
    when target_credits_allowed is null then null
    else greatest(0, target_credits_allowed - credits_used - target_credit_cost)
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
