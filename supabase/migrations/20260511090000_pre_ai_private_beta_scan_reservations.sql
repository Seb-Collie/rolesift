-- Reserve private beta scan allowance before AI/model calls.
--
-- Private beta allowances live on beta_access counters rather than the normal
-- credit ledger. This RPC pair consumes the relevant beta counter before the
-- backend calls the model, records a non-monetary reservation event for
-- idempotency/audit, and can reverse the counter if the scan fails.

create unique index if not exists scan_credit_events_beta_user_request_uidx
on public.scan_credit_events(user_id, request_id)
where event_type = 'private_beta_scan_reservation'
  and request_id is not null
  and request_id <> '';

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
  deep_scan_credits integer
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
  return next;
end;
$function$;

revoke all on function public.reserve_beta_access_scan(uuid, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_beta_access_scan(uuid, text, text, text, text)
to service_role;

create or replace function public.refund_beta_access_scan_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_reason text default 'scan_failed'
)
returns table (
  refund_event_id uuid,
  refunded_event_id uuid,
  scan_type text
)
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  target_email text;
  beta_row public.beta_access%rowtype;
  reservation_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
  refund_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null or target_event_id is null then
    raise exception 'BETA_SCAN_REFUND_TARGET_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into reservation_row
  from public.scan_credit_events
  where id = target_event_id
    and user_id = target_user_id
    and event_type = 'private_beta_scan_reservation'
  for update;

  if not found then
    raise exception 'BETA_SCAN_RESERVATION_NOT_FOUND';
  end if;

  select *
  into existing_refund
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type = 'private_beta_scan_refund'
  limit 1;

  if found then
    refund_event_id := existing_refund.id;
    refunded_event_id := reservation_row.id;
    scan_type := reservation_row.scan_type;
    return next;
    return;
  end if;

  select lower(email)
  into target_email
  from auth.users
  where id = target_user_id;

  if target_email is null then
    raise exception 'BETA_ACCESS_USER_NOT_FOUND';
  end if;

  select *
  into beta_row
  from public.beta_access
  where lower(email) = target_email
  for update;

  if not found then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if reservation_row.scan_type = 'deep' then
    update public.beta_access
    set deep_scan_credits = deep_scan_credits + 1
    where id = beta_row.id
    returning * into beta_row;
  elsif reservation_row.scan_type = 'full' then
    update public.beta_access
    set profile_match_scans_remaining = profile_match_scans_remaining + 1
    where id = beta_row.id
    returning * into beta_row;
  else
    update public.beta_access
    set quick_scan_credits = quick_scan_credits + 1
    where id = beta_row.id
    returning * into beta_row;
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
    'private_beta_scan_refund',
    reservation_row.scan_type,
    0,
    reservation_row.scan_result_id,
    reservation_row.id,
    left('refund:' || coalesce(target_reason, 'scan_failed'), 120),
    reservation_row.request_id,
    reservation_row.billing_fingerprint
  )
  returning * into refund_row;

  refund_event_id := refund_row.id;
  refunded_event_id := reservation_row.id;
  scan_type := reservation_row.scan_type;
  return next;
end;
$function$;

revoke all on function public.refund_beta_access_scan_reservation(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.refund_beta_access_scan_reservation(uuid, uuid, text)
to service_role;
