-- Idempotent, zero-additional-charge replacement for a server-verified invalid
-- scan result. The invalid row stays visible to the repair coordinator until a
-- replacement is atomically saved, so concurrent requests converge on one
-- repair reservation and one model call.

begin;

-- Coordinate normal scan work by immutable job/profile identity while keeping
-- the actual charge and upgrade discount on the reservation row. This closes
-- the race where mutable upgrade state could give identical work two billing
-- fingerprints and therefore two model calls.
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
      select 1 from public.scan_credit_events terminal
      where terminal.related_event_id = pending.id
        and terminal.event_type in ('scan_completed', 'scan_credit_refund')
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

create or replace function public.reserve_scan_result_repair(
  target_user_id uuid,
  target_invalid_scan_result_id uuid,
  target_request_id text,
  target_repair_fingerprint text
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  deep_scans_used integer,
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
  invalid_row public.scan_results%rowtype;
  reservation_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
  normalized_request_id text;
  normalized_repair_fingerprint text;
begin
  if target_user_id is null or target_invalid_scan_result_id is null then
    raise exception 'SCAN_REPAIR_TARGET_REQUIRED';
  end if;

  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_repair_fingerprint := nullif(left(regexp_replace(coalesce(target_repair_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');
  if normalized_request_id is null or normalized_repair_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into invalid_row
  from public.scan_results
  where id = target_invalid_scan_result_id
    and user_id = target_user_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'SCAN_REPAIR_RESULT_NOT_AVAILABLE';
  end if;

  select *
  into reservation_row
  from public.scan_credit_events
  where user_id = target_user_id
    and request_id = normalized_request_id
    and event_type = 'scan_credit_debit'
  order by created_at asc
  limit 1
  for update;

  if found then
    if reservation_row.billing_fingerprint is distinct from normalized_repair_fingerprint
      or reservation_row.credits_delta is distinct from 0
      or reservation_row.source not like 'analyze-job-cache-repair:%'
    then
      raise exception 'SCAN_REQUEST_ID_MISMATCH';
    end if;

    select * into terminal_row
    from public.scan_credit_events
    where related_event_id = reservation_row.id
      and event_type in ('scan_completed', 'scan_credit_refund')
    order by created_at asc
    limit 1;

    event_id := reservation_row.id;
    credits_delta := 0;
    credits_remaining := null;
    deep_scans_used := null;
    idempotency_state := case
      when terminal_row.event_type = 'scan_credit_refund' then 'stale_refunded'
      when terminal_row.event_type = 'scan_completed' and exists (
        select 1 from public.scan_results replacement
        where replacement.id = terminal_row.scan_result_id
          and replacement.user_id = target_user_id
          and replacement.deleted_at is null
      ) then 'completed_replay'
      when terminal_row.event_type = 'scan_completed' then 'completed_without_cache'
      else 'request_replay'
    end;
    reservation_request_id := reservation_row.request_id;
    reservation_billing_fingerprint := reservation_row.billing_fingerprint;
    scan_result_id := case when idempotency_state = 'completed_replay' then terminal_row.scan_result_id else null end;
    return next;
    return;
  end if;

  select candidate.*
  into reservation_row
  from public.scan_credit_events candidate
  where candidate.user_id = target_user_id
    and candidate.billing_fingerprint = normalized_repair_fingerprint
    and candidate.event_type = 'scan_credit_debit'
    and candidate.credits_delta = 0
    and candidate.source like 'analyze-job-cache-repair:%'
    and not exists (
      select 1 from public.scan_credit_events refund
      where refund.related_event_id = candidate.id
        and refund.event_type = 'scan_credit_refund'
    )
  order by candidate.created_at asc
  limit 1
  for update;

  if found then
    select * into terminal_row
    from public.scan_credit_events
    where related_event_id = reservation_row.id
      and event_type = 'scan_completed'
    order by created_at asc
    limit 1;

    event_id := reservation_row.id;
    credits_delta := 0;
    credits_remaining := null;
    deep_scans_used := null;
    idempotency_state := case
      when terminal_row.id is not null and exists (
        select 1 from public.scan_results replacement
        where replacement.id = terminal_row.scan_result_id
          and replacement.user_id = target_user_id
          and replacement.deleted_at is null
      ) then 'completed_replay'
      when terminal_row.id is not null then 'completed_without_cache'
      else 'work_duplicate'
    end;
    reservation_request_id := reservation_row.request_id;
    reservation_billing_fingerprint := reservation_row.billing_fingerprint;
    scan_result_id := case when idempotency_state = 'completed_replay' then terminal_row.scan_result_id else null end;
    return next;
    return;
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
  ) values (
    target_user_id,
    'scan_credit_debit',
    null,
    0,
    null,
    'analyze-job-cache-repair:reserved',
    normalized_request_id,
    normalized_repair_fingerprint
  ) returning * into reservation_row;

  event_id := reservation_row.id;
  credits_delta := 0;
  credits_remaining := null;
  deep_scans_used := null;
  idempotency_state := 'new';
  reservation_request_id := reservation_row.request_id;
  reservation_billing_fingerprint := reservation_row.billing_fingerprint;
  scan_result_id := null;
  return next;
end;
$function$;

revoke all on function public.reserve_scan_result_repair(uuid, uuid, text, text)
from public, anon, authenticated;
grant execute on function public.reserve_scan_result_repair(uuid, uuid, text, text)
to service_role;

create or replace function public.complete_scan_result_repair(
  target_user_id uuid,
  target_event_id uuid,
  target_invalid_scan_result_id uuid,
  target_scan_result jsonb,
  target_source text,
  target_request_id text,
  target_repair_fingerprint text
)
returns table (
  completion_event_id uuid,
  reservation_event_id uuid,
  scan_result_id uuid,
  invalid_scan_result_id uuid,
  idempotency_state text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  invalid_row public.scan_results%rowtype;
  reservation_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
  payload record;
  payload_user_id uuid;
  payload_scan_type text;
begin
  if target_user_id is null or target_event_id is null or target_invalid_scan_result_id is null then
    raise exception 'SCAN_REPAIR_TARGET_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select * into invalid_row
  from public.scan_results
  where id = target_invalid_scan_result_id
    and user_id = target_user_id
    and deleted_at is null
  for update;
  if not found then
    raise exception 'SCAN_REPAIR_RESULT_NOT_AVAILABLE';
  end if;

  select * into reservation_row
  from public.scan_credit_events
  where id = target_event_id
    and user_id = target_user_id
    and event_type = 'scan_credit_debit'
  for update;
  if not found
    or reservation_row.credits_delta <> 0
    or reservation_row.scan_type is not null
    or reservation_row.source not like 'analyze-job-cache-repair:%'
    or reservation_row.billing_fingerprint is distinct from target_repair_fingerprint
    or reservation_row.request_id is distinct from target_request_id
  then
    raise exception 'SCAN_REPAIR_RESERVATION_INVALID';
  end if;

  select * into terminal_row
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type in ('scan_completed', 'scan_credit_refund')
  order by created_at asc
  limit 1
  for update;

  if found then
    completion_event_id := case when terminal_row.event_type = 'scan_completed' then terminal_row.id else null end;
    reservation_event_id := reservation_row.id;
    scan_result_id := case when terminal_row.event_type = 'scan_completed' then terminal_row.scan_result_id else null end;
    invalid_scan_result_id := target_invalid_scan_result_id;
    idempotency_state := case when terminal_row.event_type = 'scan_completed' then 'already_completed' else 'already_refunded' end;
    return next;
    return;
  end if;

  if target_scan_result is null or jsonb_typeof(target_scan_result) <> 'object' then
    raise exception 'SCAN_RESULT_PAYLOAD_REQUIRED';
  end if;

  begin
    payload_user_id := nullif(target_scan_result ->> 'user_id', '')::uuid;
  exception when invalid_text_representation then
    raise exception 'SCAN_RESULT_USER_MISMATCH';
  end;
  payload_scan_type := lower(coalesce(target_scan_result ->> 'scan_type', ''));
  if payload_scan_type = 'full_cv' then payload_scan_type := 'full'; end if;

  if payload_user_id is distinct from target_user_id
    or payload_scan_type is distinct from invalid_row.scan_type
    or greatest(0, coalesce((target_scan_result ->> 'credits_charged')::integer, 0)) <> 0
    or target_scan_result ->> 'job_fingerprint' is distinct from invalid_row.job_fingerprint
    or coalesce(target_scan_result ->> 'cv_fingerprint', 'none') is distinct from invalid_row.cv_fingerprint
  then
    raise exception 'SCAN_REPAIR_RESULT_MISMATCH';
  end if;

  select * into payload
  from jsonb_to_record(target_scan_result) as replacement (
    job_description_hash text,
    job_url text,
    job_title text,
    company text,
    source_mode text,
    source_domain text,
    source_url text,
    restricted_source boolean,
    eligible_for_shared_job_inventory boolean,
    description_state text,
    scan_quality text,
    extraction_method text,
    recommendation text,
    red_flags jsonb,
    tailoring_suggestions jsonb,
    result_summary text,
    result_json jsonb,
    expires_at timestamptz,
    role_category text,
    sector text,
    seniority_level text,
    overall_score integer,
    education_score integer,
    skills_score integer,
    experience_score integer,
    seniority_score integer,
    risk_score integer,
    application_roi_score integer,
    score_explanation_inputs jsonb,
    competition_risk jsonb,
    application_roi jsonb,
    recommended_action text,
    matched_skills jsonb,
    missing_skills jsonb,
    transferable_skills jsonb,
    hard_blockers jsonb,
    soft_risks jsonb,
    cv_improvement_suggestions jsonb,
    uncertainty_flags jsonb
  );

  if payload.result_json is null or jsonb_typeof(payload.result_json) <> 'object' then
    raise exception 'SCAN_RESULT_PAYLOAD_REQUIRED';
  end if;

  update public.scan_results
  set
    job_description_hash = payload.job_description_hash,
    job_url = payload.job_url,
    job_title = payload.job_title,
    company = payload.company,
    source_mode = coalesce(payload.source_mode, source_mode),
    source_domain = payload.source_domain,
    source_url = payload.source_url,
    restricted_source = coalesce(payload.restricted_source, true),
    eligible_for_shared_job_inventory = coalesce(payload.eligible_for_shared_job_inventory, false),
    description_state = coalesce(payload.description_state, 'unknown'),
    scan_quality = coalesce(payload.scan_quality, 'partial_or_uncertain'),
    extraction_method = coalesce(payload.extraction_method, 'manual_paste'),
    private_to_user = true,
    recommendation = payload.recommendation,
    red_flags = coalesce(payload.red_flags, '[]'::jsonb),
    tailoring_suggestions = coalesce(payload.tailoring_suggestions, '[]'::jsonb),
    result_summary = payload.result_summary,
    result_json = payload.result_json,
    expires_at = payload.expires_at,
    role_category = payload.role_category,
    sector = payload.sector,
    seniority_level = payload.seniority_level,
    overall_score = payload.overall_score,
    education_score = payload.education_score,
    skills_score = payload.skills_score,
    experience_score = payload.experience_score,
    seniority_score = payload.seniority_score,
    risk_score = payload.risk_score,
    application_roi_score = payload.application_roi_score,
    score_explanation_inputs = coalesce(payload.score_explanation_inputs, '{}'::jsonb),
    competition_risk = coalesce(payload.competition_risk, '{}'::jsonb),
    application_roi = coalesce(payload.application_roi, '{}'::jsonb),
    recommended_action = payload.recommended_action,
    matched_skills = coalesce(payload.matched_skills, '[]'::jsonb),
    missing_skills = coalesce(payload.missing_skills, '[]'::jsonb),
    transferable_skills = coalesce(payload.transferable_skills, '[]'::jsonb),
    hard_blockers = coalesce(payload.hard_blockers, '[]'::jsonb),
    soft_risks = coalesce(payload.soft_risks, '[]'::jsonb),
    cv_improvement_suggestions = coalesce(payload.cv_improvement_suggestions, '[]'::jsonb),
    uncertainty_flags = coalesce(payload.uncertainty_flags, '[]'::jsonb)
  where id = target_invalid_scan_result_id
    and user_id = target_user_id
    and deleted_at is null;

  insert into public.scan_credit_events (
    user_id, event_type, scan_type, credits_delta, scan_result_id,
    related_event_id, source, request_id, billing_fingerprint
  ) values (
    target_user_id, 'scan_completed', null, 0, target_invalid_scan_result_id,
    reservation_row.id, left(coalesce(target_source, 'analyze-job-cache-repair') || ':finalized', 120),
    reservation_row.request_id, reservation_row.billing_fingerprint
  ) returning * into terminal_row;

  completion_event_id := terminal_row.id;
  reservation_event_id := reservation_row.id;
  scan_result_id := target_invalid_scan_result_id;
  invalid_scan_result_id := target_invalid_scan_result_id;
  idempotency_state := 'completed';
  return next;
end;
$function$;

revoke all on function public.complete_scan_result_repair(uuid, uuid, uuid, jsonb, text, text, text)
from public, anon, authenticated;
grant execute on function public.complete_scan_result_repair(uuid, uuid, uuid, jsonb, text, text, text)
to service_role;

commit;
