-- Capture the beta-credit compatibility behavior that exists in production.
--
-- The application now reserves all scans through reserve_scan_credits, but the
-- legacy beta RPCs remain service-role-only compatibility paths. Keep both
-- reserve_beta_access_scan signatures until deployed caller verification proves
-- that the five-argument overload is unused.

create or replace function public.sync_beta_access_credit_mirrors()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  new.quick_scan_credits := greatest(0, coalesce(new.quick_scan_credits, 0));
  new.profile_match_scans_remaining := case
    when greatest(1, coalesce(new.max_level, 1)) >= 2 then new.quick_scan_credits
    else 0
  end;
  new.deep_scan_credits := case
    when greatest(1, coalesce(new.max_level, 1)) >= 3 then new.quick_scan_credits
    else 0
  end;
  return new;
end;
$function$;

drop trigger if exists sync_beta_access_credit_mirrors_before_write
on public.beta_access;
create trigger sync_beta_access_credit_mirrors_before_write
before insert or update of
  quick_scan_credits,
  profile_match_scans_remaining,
  deep_scan_credits,
  max_level
on public.beta_access
for each row execute function public.sync_beta_access_credit_mirrors();

create or replace function public.consume_beta_access_scan(
  target_user_id uuid,
  target_scan_type text
)
returns public.beta_access
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  target_email text;
  beta_row public.beta_access%rowtype;
  normalized_scan text;
  required_level integer;
  scan_credit_cost integer;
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

  scan_credit_cost := case
    when normalized_scan = 'quick' then 2
    when normalized_scan = 'full' then 5
    when normalized_scan = 'deep' then 10
    else 0
  end;

  select *
  into beta_row
  from public.beta_access
  where lower(email) = target_email
  for update;

  if not found or beta_row.approved is not true then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if beta_row.expires_at is not null and beta_row.expires_at <= now() then
    raise exception 'BETA_ACCESS_EXPIRED';
  end if;

  if required_level = 99 then
    raise exception 'INVALID_SCAN_TYPE';
  end if;

  if required_level > beta_row.max_level then
    raise exception 'BETA_SCAN_LEVEL_NOT_ALLOWED';
  end if;

  if beta_row.quick_scan_credits < scan_credit_cost then
    if normalized_scan = 'deep' then
      raise exception 'BETA_DEEP_CREDITS_EXHAUSTED';
    elsif normalized_scan = 'full' then
      raise exception 'BETA_PROFILE_MATCH_CREDITS_EXHAUSTED';
    else
      raise exception 'BETA_QUICK_CREDITS_EXHAUSTED';
    end if;
  end if;

  update public.beta_access access
  set quick_scan_credits = access.quick_scan_credits - scan_credit_cost
  where access.id = beta_row.id
  returning access.* into beta_row;

  return beta_row;
end;
$function$;

create or replace function public.reserve_beta_access_scan(
  target_user_id uuid,
  target_scan_type text,
  target_credit_cost integer default null,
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
  canonical_credit_cost integer;
  scan_credit_cost integer;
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

  canonical_credit_cost := case
    when normalized_scan = 'quick' then 2
    when normalized_scan = 'full' then 5
    when normalized_scan = 'deep' then 10
    else 0
  end;

  if required_level = 99 then
    raise exception 'INVALID_SCAN_TYPE';
  end if;

  scan_credit_cost := coalesce(target_credit_cost, canonical_credit_cost);
  if scan_credit_cost < 1 or scan_credit_cost > canonical_credit_cost then
    raise exception 'SCAN_CREDIT_COST_INVALID';
  end if;

  normalized_request_id := nullif(
    left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120),
    ''
  );
  normalized_billing_fingerprint := nullif(
    left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128),
    ''
  );

  if normalized_request_id is not null and normalized_billing_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into beta_row
  from public.beta_access
  where lower(email) = target_email
  for update;

  if not found or beta_row.approved is not true then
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
      credits_delta := reservation_row.credits_delta;
      credits_remaining := beta_row.quick_scan_credits;
      quick_scan_credits := beta_row.quick_scan_credits;
      profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
      deep_scan_credits := beta_row.deep_scan_credits;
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
      credits_delta := reservation_row.credits_delta;
      credits_remaining := beta_row.quick_scan_credits;
      quick_scan_credits := beta_row.quick_scan_credits;
      profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
      deep_scan_credits := beta_row.deep_scan_credits;
      idempotency_state := 'work_duplicate';
      reservation_request_id := reservation_row.request_id;
      reservation_billing_fingerprint := reservation_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if beta_row.quick_scan_credits < scan_credit_cost then
    if normalized_scan = 'deep' then
      raise exception 'BETA_DEEP_CREDITS_EXHAUSTED';
    elsif normalized_scan = 'full' then
      raise exception 'BETA_PROFILE_MATCH_CREDITS_EXHAUSTED';
    else
      raise exception 'BETA_QUICK_CREDITS_EXHAUSTED';
    end if;
  end if;

  update public.beta_access access
  set quick_scan_credits = access.quick_scan_credits - scan_credit_cost
  where access.id = beta_row.id
  returning access.* into beta_row;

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
    -scan_credit_cost,
    null,
    left(coalesce(target_source, 'analyze-job-private-beta') || ':reserved', 120),
    normalized_request_id,
    normalized_billing_fingerprint
  )
  returning * into reservation_row;

  event_id := reservation_row.id;
  credits_delta := reservation_row.credits_delta;
  credits_remaining := beta_row.quick_scan_credits;
  quick_scan_credits := beta_row.quick_scan_credits;
  profile_match_scans_remaining := beta_row.profile_match_scans_remaining;
  deep_scan_credits := beta_row.deep_scan_credits;
  idempotency_state := 'new';
  reservation_request_id := reservation_row.request_id;
  reservation_billing_fingerprint := reservation_row.billing_fingerprint;
  return next;
end;
$function$;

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
language sql
security definer
set search_path = public, auth
as $function$
  select *
  from public.reserve_beta_access_scan(
    target_user_id,
    target_scan_type,
    null,
    target_source,
    target_request_id,
    target_billing_fingerprint
  );
$function$;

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
  refund_credit_cost integer;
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

  refund_credit_cost := case
    when reservation_row.credits_delta < 0 then greatest(0, -reservation_row.credits_delta)
    else 1
  end;

  update public.beta_access access
  set quick_scan_credits = access.quick_scan_credits + refund_credit_cost
  where access.id = beta_row.id
  returning access.* into beta_row;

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
    refund_credit_cost,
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

-- Preserve the harmless legacy helper without leaving it public-executable.
create or replace function public.set_rolecheck_updated_at()
returns trigger
language plpgsql
as $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

revoke all on function public.sync_beta_access_credit_mirrors()
from public, anon, authenticated;
grant execute on function public.sync_beta_access_credit_mirrors()
to service_role;

revoke all on function public.consume_beta_access_scan(uuid, text)
from public, anon, authenticated;
grant execute on function public.consume_beta_access_scan(uuid, text)
to service_role;

revoke all on function public.reserve_beta_access_scan(uuid, text, integer, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_beta_access_scan(uuid, text, integer, text, text, text)
to service_role;

revoke all on function public.reserve_beta_access_scan(uuid, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_beta_access_scan(uuid, text, text, text, text)
to service_role;

revoke all on function public.refund_beta_access_scan_reservation(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.refund_beta_access_scan_reservation(uuid, uuid, text)
to service_role;

revoke all on function public.set_rolecheck_updated_at()
from public, anon, authenticated;
grant execute on function public.set_rolecheck_updated_at()
to service_role;
