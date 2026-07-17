-- Fix a PL/pgSQL name collision in reserve_scan_work. The function declares a
-- row variable named `terminal`, so using the same name as a table alias makes
-- `terminal.related_event_id` ambiguous before a reservation can be created.

begin;

create or replace function public.reserve_scan_work(
  target_user_id uuid,
  target_scan_type text,
  target_credit_cost integer,
  target_credits_allowed integer,
  target_credit_window text,
  target_deep_scans_allowed integer,
  target_source text,
  target_request_id text,
  target_work_fingerprint text
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  deep_scans_used integer,
  deep_scans_allowed integer,
  idempotency_state text,
  reservation_request_id text,
  reservation_billing_fingerprint text,
  scan_result_id uuid
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_scan text;
  normalized_request_id text;
  normalized_work_fingerprint text;
  candidate public.scan_credit_events%rowtype;
  terminal public.scan_credit_events%rowtype;
begin
  normalized_scan := lower(coalesce(target_scan_type, 'full'));
  if normalized_scan = 'full_cv' then normalized_scan := 'full'; end if;
  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_work_fingerprint := nullif(left(regexp_replace(coalesce(target_work_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;
  if normalized_request_id is null or normalized_work_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select existing.* into candidate
  from public.scan_credit_events existing
  where existing.user_id = target_user_id
    and existing.request_id = normalized_request_id
    and existing.event_type = 'scan_credit_debit'
  order by existing.created_at asc
  limit 1
  for update;

  if found then
    if candidate.billing_fingerprint is distinct from normalized_work_fingerprint
      or candidate.scan_type is distinct from normalized_scan
      or candidate.source like 'analyze-job-cache-repair:%'
    then
      raise exception 'SCAN_REQUEST_ID_MISMATCH';
    end if;

    select existing_terminal.* into terminal
    from public.scan_credit_events existing_terminal
    where existing_terminal.related_event_id = candidate.id
      and existing_terminal.event_type in ('scan_completed', 'scan_credit_refund')
    order by existing_terminal.created_at asc
    limit 1;

    event_id := candidate.id;
    credits_delta := candidate.credits_delta;
    credits_remaining := null;
    deep_scans_used := null;
    deep_scans_allowed := target_deep_scans_allowed;
    idempotency_state := case
      when terminal.event_type = 'scan_credit_refund' then 'stale_refunded'
      when terminal.event_type = 'scan_completed' and exists (
        select 1 from public.scan_results result
        where result.id = terminal.scan_result_id
          and result.user_id = target_user_id
          and result.deleted_at is null
          and (result.expires_at is null or result.expires_at > now())
      ) then 'completed_replay'
      when terminal.event_type = 'scan_completed' then 'completed_without_cache'
      else 'request_replay'
    end;
    reservation_request_id := candidate.request_id;
    reservation_billing_fingerprint := candidate.billing_fingerprint;
    scan_result_id := case when idempotency_state = 'completed_replay' then terminal.scan_result_id else null end;
    return next;
    return;
  end if;

  select debit.* into candidate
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
    and debit.billing_fingerprint = normalized_work_fingerprint
    and debit.event_type = 'scan_credit_debit'
    and debit.source like '%:reserved'
    and debit.source not like 'analyze-job-cache-repair:%'
    and debit.scan_type = normalized_scan
    and debit.created_at >= now() - interval '30 days'
    and not exists (
      select 1 from public.scan_credit_events refund
      where refund.related_event_id = debit.id
        and refund.event_type = 'scan_credit_refund'
    )
  order by debit.created_at desc
  limit 1
  for update of debit;

  if found then
    select completed.* into terminal
    from public.scan_credit_events completed
    join public.scan_results result
      on result.id = completed.scan_result_id
      and result.user_id = target_user_id
      and result.deleted_at is null
      and (result.expires_at is null or result.expires_at > now())
    where completed.related_event_id = candidate.id
      and completed.event_type = 'scan_completed'
    order by completed.created_at asc
    limit 1;

    event_id := candidate.id;
    credits_delta := candidate.credits_delta;
    credits_remaining := null;
    deep_scans_used := null;
    deep_scans_allowed := target_deep_scans_allowed;
    idempotency_state := 'completed_replay';
    reservation_request_id := candidate.request_id;
    reservation_billing_fingerprint := candidate.billing_fingerprint;
    scan_result_id := terminal.scan_result_id;
    return next;
    return;
  end if;

  select pending.* into candidate
  from public.scan_credit_events pending
  where pending.user_id = target_user_id
    and pending.billing_fingerprint = normalized_work_fingerprint
    and pending.event_type = 'scan_credit_debit'
    and pending.source like '%:reserved'
    and pending.source not like 'analyze-job-cache-repair:%'
    and pending.scan_type = normalized_scan
    and pending.created_at > now() - interval '2 minutes'
    and not exists (
      select 1 from public.scan_credit_events terminal_event
      where terminal_event.related_event_id = pending.id
        and terminal_event.event_type in ('scan_completed', 'scan_credit_refund')
    )
  order by pending.created_at asc
  limit 1
  for update;

  if found then
    event_id := candidate.id;
    credits_delta := candidate.credits_delta;
    credits_remaining := null;
    deep_scans_used := null;
    deep_scans_allowed := target_deep_scans_allowed;
    idempotency_state := 'work_duplicate';
    reservation_request_id := candidate.request_id;
    reservation_billing_fingerprint := candidate.billing_fingerprint;
    scan_result_id := null;
    return next;
    return;
  end if;

  return query
  select
    reserved.event_id,
    reserved.credits_delta,
    reserved.credits_remaining,
    reserved.deep_scans_used,
    reserved.deep_scans_allowed,
    reserved.idempotency_state,
    reserved.reservation_request_id,
    reserved.reservation_billing_fingerprint,
    null::uuid as scan_result_id
  from public.reserve_scan_credits(
    target_user_id, normalized_scan, target_credit_cost,
    target_credits_allowed, target_credit_window, target_deep_scans_allowed,
    target_source, normalized_request_id, normalized_work_fingerprint
  ) reserved;
end;
$function$;

revoke all on function public.reserve_scan_work(uuid, text, integer, integer, text, integer, text, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_scan_work(uuid, text, integer, integer, text, integer, text, text, text)
to service_role;

commit;
