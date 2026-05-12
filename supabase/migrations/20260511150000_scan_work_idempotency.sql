-- Server-side scan work idempotency.
--
-- Request-id idempotency prevents retry/double-click overcharges for one
-- client request. This migration extends the same per-user advisory lock to
-- also treat the server-computed billing_fingerprint as the work key inside
-- the scan cache window, without storing raw job, CV, or profile text.

create index if not exists scan_credit_events_user_billing_fingerprint_idx
on public.scan_credit_events(user_id, billing_fingerprint, created_at desc)
where billing_fingerprint is not null
  and billing_fingerprint <> '';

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
  inserted_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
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

      if found then
        raise exception 'SCAN_REQUEST_ALREADY_REFUNDED';
      end if;

      remaining := case
        when target_credits_allowed is null then null
        else greatest(0, target_credits_allowed - credits_used)
      end;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'request_replay';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if normalized_billing_fingerprint is not null then
    select *
    into inserted_row
    from public.scan_credit_events candidate
    where candidate.user_id = target_user_id
      and candidate.billing_fingerprint = normalized_billing_fingerprint
      and candidate.event_type = 'scan_credit_debit'
      and candidate.scan_type = normalized_scan
      and candidate.credits_delta = -target_credit_cost
      and candidate.created_at >= cache_window_start
      and not exists (
        select 1
        from public.scan_credit_events refund
        where refund.related_event_id = candidate.id
          and refund.event_type = 'scan_credit_refund'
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

drop function if exists public.reserve_beta_access_scan(uuid, text, text, text, text);

create or replace function public.reserve_beta_access_scan(
  target_user_id uuid,
  target_scan_type text,
  target_source text default 'analyze-job-private-beta',
  target_request_id text default '',
  target_billing_fingerprint text default ''
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  quick_scan_credits integer,
  profile_match_scans_remaining integer,
  deep_scan_credits integer,
  idempotency_state text,
  reservation_request_id text,
  reservation_billing_fingerprint text
)
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  target_email text;
  beta_row public.beta_access%rowtype;
  normalized_scan text;
  required_level integer;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  cache_window_start timestamptz := now() - interval '30 days';
  reservation_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
begin
  select lower(email)
  into target_email
  from auth.users
  where id = target_user_id;

  if target_email is null then
    raise exception 'BETA_ACCESS_USER_NOT_FOUND';
  end if;

  normalized_scan := lower(coalesce(target_scan_type, 'quick'));
  if normalized_scan = 'full_cv' then
    normalized_scan := 'full';
  end if;

  required_level := case
    when normalized_scan = 'quick' then 1
    when normalized_scan = 'full' then 2
    when normalized_scan = 'deep' then 3
    else 99
  end;

  if required_level = 99 then
    raise exception 'INVALID_SCAN_TYPE';
  end if;

  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_billing_fingerprint := nullif(left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');

  if normalized_request_id is not null and normalized_billing_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into beta_row
  from public.beta_access
  where lower(email) = target_email
  for update;

  if not found then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if beta_row.approved is not true then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if beta_row.expires_at is not null and beta_row.expires_at <= now() then
    raise exception 'BETA_ACCESS_EXPIRED';
  end if;

  if required_level > beta_row.max_level then
    raise exception 'BETA_SCAN_LEVEL_NOT_ALLOWED';
  end if;

  if normalized_request_id is not null then
    select *
    into reservation_row
    from public.scan_credit_events
    where user_id = target_user_id
      and request_id = normalized_request_id
      and event_type = 'private_beta_scan_reservation'
    order by created_at asc
    limit 1
    for update;

    if found then
      if reservation_row.billing_fingerprint is distinct from normalized_billing_fingerprint
        or reservation_row.scan_type is distinct from normalized_scan
      then
        raise exception 'SCAN_REQUEST_ID_MISMATCH';
      end if;

      select *
      into existing_refund
      from public.scan_credit_events
      where related_event_id = reservation_row.id
        and event_type = 'private_beta_scan_refund'
      limit 1;

      if found then
        raise exception 'SCAN_REQUEST_ALREADY_REFUNDED';
      end if;

      event_id := reservation_row.id;
      credits_delta := 0;
      quick_scan_credits := beta_row.quick_scan_credits;
      profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
      deep_scan_credits := beta_row.deep_scan_credits;
      credits_remaining := case
        when normalized_scan = 'deep' then beta_row.deep_scan_credits
        when normalized_scan = 'full' then beta_row.profile_match_scans_remaining
        else beta_row.quick_scan_credits
      end;
      idempotency_state := 'request_replay';
      reservation_request_id := reservation_row.request_id;
      reservation_billing_fingerprint := reservation_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if normalized_billing_fingerprint is not null then
    select *
    into reservation_row
    from public.scan_credit_events candidate
    where candidate.user_id = target_user_id
      and candidate.billing_fingerprint = normalized_billing_fingerprint
      and candidate.event_type = 'private_beta_scan_reservation'
      and candidate.scan_type = normalized_scan
      and candidate.created_at >= cache_window_start
      and not exists (
        select 1
        from public.scan_credit_events refund
        where refund.related_event_id = candidate.id
          and refund.event_type = 'private_beta_scan_refund'
      )
    order by candidate.created_at asc
    limit 1
    for update;

    if found then
      event_id := reservation_row.id;
      credits_delta := 0;
      quick_scan_credits := beta_row.quick_scan_credits;
      profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
      deep_scan_credits := beta_row.deep_scan_credits;
      credits_remaining := case
        when normalized_scan = 'deep' then beta_row.deep_scan_credits
        when normalized_scan = 'full' then beta_row.profile_match_scans_remaining
        else beta_row.quick_scan_credits
      end;
      idempotency_state := 'work_duplicate';
      reservation_request_id := reservation_row.request_id;
      reservation_billing_fingerprint := reservation_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if normalized_scan = 'deep' then
    if beta_row.deep_scan_credits <= 0 then
      raise exception 'BETA_DEEP_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set deep_scan_credits = deep_scan_credits - 1
    where id = beta_row.id
    returning * into beta_row;
  elsif normalized_scan = 'full' then
    if beta_row.profile_match_scans_remaining <= 0 then
      raise exception 'BETA_PROFILE_MATCH_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set profile_match_scans_remaining = profile_match_scans_remaining - 1
    where id = beta_row.id
    returning * into beta_row;
  else
    if beta_row.quick_scan_credits <= 0 then
      raise exception 'BETA_QUICK_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set quick_scan_credits = quick_scan_credits - 1
    where id = beta_row.id
    returning * into beta_row;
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
    'private_beta_scan_reservation',
    normalized_scan,
    0,
    null,
    left(coalesce(target_source, 'analyze-job-private-beta') || ':reserved', 120),
    normalized_request_id,
    normalized_billing_fingerprint
  )
  returning * into reservation_row;

  event_id := reservation_row.id;
  credits_delta := 0;
  quick_scan_credits := beta_row.quick_scan_credits;
  profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
  deep_scan_credits := beta_row.deep_scan_credits;
  credits_remaining := case
    when normalized_scan = 'deep' then beta_row.deep_scan_credits
    when normalized_scan = 'full' then beta_row.profile_match_scans_remaining
    else beta_row.quick_scan_credits
  end;
  idempotency_state := 'new';
  reservation_request_id := reservation_row.request_id;
  reservation_billing_fingerprint := reservation_row.billing_fingerprint;
  return next;
end;
$function$;

revoke all on function public.reserve_beta_access_scan(uuid, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_beta_access_scan(uuid, text, text, text, text)
to service_role;

create or replace function public.finalize_scan_credit_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_scan_result_id uuid default null,
  target_source text default 'analyze-job-reserved-credit',
  target_request_id text default '',
  target_billing_fingerprint text default ''
)
returns table (
  event_id uuid,
  reservation_event_id uuid,
  idempotency_state text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  reservation_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
  completed_row public.scan_credit_events%rowtype;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  cache_window_start timestamptz := now() - interval '30 days';
begin
  if target_user_id is null or target_event_id is null then
    raise exception 'SCAN_FINALIZE_TARGET_REQUIRED';
  end if;

  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_billing_fingerprint := nullif(left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into reservation_row
  from public.scan_credit_events
  where id = target_event_id
    and user_id = target_user_id
    and event_type in ('scan_credit_debit', 'private_beta_scan_reservation')
  for update;

  if not found then
    raise exception 'SCAN_RESERVATION_NOT_FOUND';
  end if;

  if normalized_billing_fingerprint is not null
    and reservation_row.billing_fingerprint is distinct from normalized_billing_fingerprint
  then
    raise exception 'SCAN_REQUEST_ID_MISMATCH';
  end if;

  if normalized_request_id is not null
    and reservation_row.request_id is not null
    and reservation_row.request_id <> ''
    and reservation_row.request_id is distinct from normalized_request_id
  then
    raise exception 'SCAN_REQUEST_ID_MISMATCH';
  end if;

  select *
  into existing_refund
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type in ('scan_credit_refund', 'private_beta_scan_refund')
  limit 1;

  if found then
    raise exception 'SCAN_REQUEST_ALREADY_REFUNDED';
  end if;

  select *
  into completed_row
  from public.scan_credit_events
  where user_id = target_user_id
    and event_type = 'scan_completed'
    and (
      related_event_id = reservation_row.id
      or (
        normalized_billing_fingerprint is not null
        and billing_fingerprint = normalized_billing_fingerprint
        and created_at >= cache_window_start
      )
    )
  order by created_at asc
  limit 1
  for update;

  if found then
    event_id := completed_row.id;
    reservation_event_id := reservation_row.id;
    idempotency_state := 'already_finalized';
    return next;
    return;
  end if;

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
  values (
    target_user_id,
    'scan_completed',
    reservation_row.scan_type,
    0,
    target_scan_result_id,
    reservation_row.id,
    left(coalesce(target_source, 'analyze-job-reserved-credit') || ':finalized', 120),
    coalesce(normalized_request_id, reservation_row.request_id),
    coalesce(normalized_billing_fingerprint, reservation_row.billing_fingerprint)
  )
  returning * into completed_row;

  event_id := completed_row.id;
  reservation_event_id := reservation_row.id;
  idempotency_state := 'finalized';
  return next;
end;
$function$;

revoke all on function public.finalize_scan_credit_reservation(uuid, uuid, uuid, text, text, text)
from public, anon, authenticated;
grant execute on function public.finalize_scan_credit_reservation(uuid, uuid, uuid, text, text, text)
to service_role;
