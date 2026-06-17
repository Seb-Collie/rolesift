-- Atomically persist a scan result and complete its credit reservation.
--
-- Result persistence and reservation completion used to be separate requests.
-- A timeout between them could leave a usable cached result beside a refund.
-- New scans settle through complete_scan_credit_reservation so the result and
-- scan_completed ledger event commit or roll back together.

begin;

alter table public.scan_results
add column if not exists reservation_event_id uuid;

comment on column public.scan_results.reservation_event_id is
  'Service-written link to the reservation settled atomically with this result. Null on legacy results.';

do $block$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'scan_results_reservation_event_id_fkey'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_reservation_event_id_fkey
      foreign key (reservation_event_id)
      references public.scan_credit_events(id)
      on delete set null;
  end if;
end;
$block$;

create unique index if not exists scan_results_reservation_event_uidx
on public.scan_results(reservation_event_id)
where reservation_event_id is not null;

-- Existing ledgers may contain historical terminal conflicts. Scope the
-- invariant to terminal rows written from this migration onward so rollout
-- does not fail or retroactively alter credit balances.
create unique index if not exists scan_credit_events_new_terminal_reservation_uidx
on public.scan_credit_events(related_event_id)
where related_event_id is not null
  and event_type in ('scan_completed', 'scan_credit_refund', 'private_beta_scan_refund')
  and created_at >= timestamptz '2026-06-15 00:00:00+00';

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
        select 1
        from public.scan_credit_events terminal
        where terminal.related_event_id = debit.id
          and terminal.event_type in ('scan_credit_refund', 'scan_completed')
      )
    order by debit.created_at asc
    for update
  loop
    update public.scan_results result
    set deleted_at = coalesce(result.deleted_at, now())
    where result.user_id = target_user_id
      and result.deleted_at is null
      and (
        result.reservation_event_id = debit_row.id
        or result.id = debit_row.scan_result_id
      );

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
      debit_row.user_id,
      'scan_credit_refund',
      debit_row.scan_type,
      greatest(0, -debit_row.credits_delta),
      null,
      debit_row.id,
      'refund:stale_reservation_recovery',
      debit_row.request_id,
      debit_row.billing_fingerprint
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

create or replace function public.complete_scan_credit_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_scan_result jsonb,
  target_source text default 'analyze-job-reserved-credit',
  target_request_id text default '',
  target_billing_fingerprint text default ''
)
returns table (
  completion_event_id uuid,
  reservation_event_id uuid,
  scan_result_id uuid,
  idempotency_state text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  reservation_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
  stored_row public.scan_results%rowtype;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  payload_user_id uuid;
  payload_scan_type text;
  payload_credits_charged integer;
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
    and nullif(reservation_row.request_id, '') is not null
    and reservation_row.request_id is distinct from normalized_request_id
  then
    raise exception 'SCAN_REQUEST_ID_MISMATCH';
  end if;

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type in ('scan_credit_refund', 'private_beta_scan_refund')
  order by created_at asc
  limit 1
  for update;

  if found then
    completion_event_id := null;
    reservation_event_id := reservation_row.id;
    scan_result_id := null;
    idempotency_state := 'already_refunded';
    return next;
    return;
  end if;

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type = 'scan_completed'
  order by created_at asc
  limit 1
  for update;

  if found then
    select *
    into stored_row
    from public.scan_results
    where id = terminal_row.scan_result_id
      and user_id = target_user_id
      and deleted_at is null;

    completion_event_id := terminal_row.id;
    reservation_event_id := reservation_row.id;
    scan_result_id := terminal_row.scan_result_id;
    idempotency_state := case
      when found then 'already_completed'
      else 'completed_without_result'
    end;
    return next;
    return;
  end if;

  if target_scan_result is null or jsonb_typeof(target_scan_result) <> 'object' then
    raise exception 'SCAN_RESULT_PAYLOAD_REQUIRED';
  end if;

  begin
    payload_user_id := nullif(target_scan_result ->> 'user_id', '')::uuid;
  exception
    when invalid_text_representation then
      raise exception 'SCAN_RESULT_USER_MISMATCH';
  end;

  if payload_user_id is distinct from target_user_id then
    raise exception 'SCAN_RESULT_USER_MISMATCH';
  end if;

  payload_scan_type := lower(coalesce(target_scan_result ->> 'scan_type', ''));
  if payload_scan_type = 'full_cv' then
    payload_scan_type := 'full';
  end if;
  if payload_scan_type is distinct from reservation_row.scan_type then
    raise exception 'SCAN_RESULT_TYPE_MISMATCH';
  end if;

  payload_credits_charged := greatest(0, coalesce((target_scan_result ->> 'credits_charged')::integer, 0));
  if reservation_row.event_type = 'scan_credit_debit'
    and payload_credits_charged is distinct from greatest(0, -reservation_row.credits_delta)
  then
    raise exception 'SCAN_RESULT_CREDIT_MISMATCH';
  end if;

  insert into public.scan_results (
    user_id,
    scan_type,
    scan_level,
    job_fingerprint,
    job_description_hash,
    job_url,
    job_title,
    company,
    source_mode,
    source_domain,
    source_url,
    restricted_source,
    eligible_for_shared_job_inventory,
    description_state,
    scan_quality,
    extraction_method,
    private_to_user,
    recommendation,
    red_flags,
    tailoring_suggestions,
    result_summary,
    cv_fingerprint,
    result_json,
    credits_charged,
    expires_at,
    role_category,
    sector,
    seniority_level,
    overall_score,
    education_score,
    skills_score,
    experience_score,
    seniority_score,
    risk_score,
    application_roi_score,
    score_explanation_inputs,
    competition_risk,
    application_roi,
    recommended_action,
    matched_skills,
    missing_skills,
    transferable_skills,
    hard_blockers,
    soft_risks,
    cv_improvement_suggestions,
    uncertainty_flags,
    reservation_event_id
  )
  select
    target_user_id,
    reservation_row.scan_type,
    reservation_row.scan_type,
    payload.job_fingerprint,
    payload.job_description_hash,
    payload.job_url,
    payload.job_title,
    payload.company,
    coalesce(payload.source_mode, 'manual_paste'),
    payload.source_domain,
    payload.source_url,
    coalesce(payload.restricted_source, true),
    coalesce(payload.eligible_for_shared_job_inventory, false),
    coalesce(payload.description_state, 'unknown'),
    coalesce(payload.scan_quality, 'partial_or_uncertain'),
    coalesce(payload.extraction_method, 'manual_paste'),
    true,
    payload.recommendation,
    coalesce(payload.red_flags, '[]'::jsonb),
    coalesce(payload.tailoring_suggestions, '[]'::jsonb),
    payload.result_summary,
    coalesce(payload.cv_fingerprint, 'none'),
    payload.result_json,
    greatest(0, coalesce(payload.credits_charged, 0)),
    payload.expires_at,
    payload.role_category,
    payload.sector,
    payload.seniority_level,
    payload.overall_score,
    payload.education_score,
    payload.skills_score,
    payload.experience_score,
    payload.seniority_score,
    payload.risk_score,
    payload.application_roi_score,
    coalesce(payload.score_explanation_inputs, '{}'::jsonb),
    coalesce(payload.competition_risk, '{}'::jsonb),
    coalesce(payload.application_roi, '{}'::jsonb),
    payload.recommended_action,
    coalesce(payload.matched_skills, '[]'::jsonb),
    coalesce(payload.missing_skills, '[]'::jsonb),
    coalesce(payload.transferable_skills, '[]'::jsonb),
    coalesce(payload.hard_blockers, '[]'::jsonb),
    coalesce(payload.soft_risks, '[]'::jsonb),
    coalesce(payload.cv_improvement_suggestions, '[]'::jsonb),
    coalesce(payload.uncertainty_flags, '[]'::jsonb),
    reservation_row.id
  from jsonb_to_record(target_scan_result) as payload (
    scan_type text,
    scan_level text,
    job_fingerprint text,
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
    cv_fingerprint text,
    result_json jsonb,
    credits_charged integer,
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
  )
  returning * into stored_row;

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
    stored_row.id,
    reservation_row.id,
    left(coalesce(target_source, 'analyze-job-reserved-credit') || ':finalized', 120),
    coalesce(normalized_request_id, reservation_row.request_id),
    coalesce(normalized_billing_fingerprint, reservation_row.billing_fingerprint)
  )
  returning * into terminal_row;

  completion_event_id := terminal_row.id;
  reservation_event_id := reservation_row.id;
  scan_result_id := stored_row.id;
  idempotency_state := 'completed';
  return next;
end;
$function$;

revoke all on function public.complete_scan_credit_reservation(uuid, uuid, jsonb, text, text, text)
from public, anon, authenticated;
grant execute on function public.complete_scan_credit_reservation(uuid, uuid, jsonb, text, text, text)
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

  select *
  into debit_row
  from public.scan_credit_events
  where id = target_event_id
    and user_id = target_user_id
    and event_type = 'scan_credit_debit'
  for update;

  if not found then
    raise exception 'SCAN_CREDIT_RESERVATION_NOT_FOUND';
  end if;

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = debit_row.id
    and event_type = 'scan_credit_refund'
  order by created_at asc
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
          select completed.scan_result_id
          from public.scan_credit_events completed
          where completed.related_event_id = debit_row.id
            and completed.event_type = 'scan_completed'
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

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = debit_row.id
    and event_type = 'scan_completed'
  order by created_at asc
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
    and (
      result.reservation_event_id = debit_row.id
      or result.id = target_scan_result_id
    );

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
    'scan_credit_refund',
    debit_row.scan_type,
    greatest(0, -debit_row.credits_delta),
    null,
    debit_row.id,
    left('refund:' || coalesce(target_reason, 'scan_failed'), 120),
    debit_row.request_id,
    debit_row.billing_fingerprint
  )
  returning * into refund_row;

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

-- The current production deployment still calls the legacy three-argument
-- refund RPC. Keep a service-role-only wrapper during the application rollout;
-- remove it in a later migration only after deployed caller verification.
create or replace function public.refund_scan_credit_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_reason text default 'scan_failed'
)
returns table (
  refund_event_id uuid,
  refunded_event_id uuid,
  credits_delta integer
)
language sql
security definer
set search_path = public
as $function$
  select
    refund.refund_event_id,
    refund.refunded_event_id,
    refund.credits_delta
  from public.refund_scan_credit_reservation(
    target_user_id,
    target_event_id,
    target_reason,
    null::uuid
  ) refund;
$function$;

revoke all on function public.refund_scan_credit_reservation(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.refund_scan_credit_reservation(uuid, uuid, text)
to service_role;

-- Keep the legacy two-step finalizer compatible with in-flight deployments.
-- It now validates result ownership and returns a terminal state instead of
-- creating completion beside a refund.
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
  terminal_row public.scan_credit_events%rowtype;
  normalized_request_id text;
  normalized_billing_fingerprint text;
begin
  if target_user_id is null or target_event_id is null or target_scan_result_id is null then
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
    and nullif(reservation_row.request_id, '') is not null
    and reservation_row.request_id is distinct from normalized_request_id
  then
    raise exception 'SCAN_REQUEST_ID_MISMATCH';
  end if;

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type in ('scan_credit_refund', 'private_beta_scan_refund')
  order by created_at asc
  limit 1
  for update;

  if found then
    update public.scan_results
    set deleted_at = coalesce(deleted_at, now())
    where id = target_scan_result_id
      and user_id = target_user_id;

    event_id := terminal_row.id;
    reservation_event_id := reservation_row.id;
    idempotency_state := 'already_refunded';
    return next;
    return;
  end if;

  select *
  into terminal_row
  from public.scan_credit_events
  where related_event_id = reservation_row.id
    and event_type = 'scan_completed'
  order by created_at asc
  limit 1
  for update;

  if found then
    event_id := terminal_row.id;
    reservation_event_id := reservation_row.id;
    idempotency_state := 'already_finalized';
    return next;
    return;
  end if;

  if not exists (
    select 1
    from public.scan_results result
    where result.id = target_scan_result_id
      and result.user_id = target_user_id
      and result.deleted_at is null
  ) then
    raise exception 'SCAN_RESULT_NOT_OWNED';
  end if;

  update public.scan_results
  set reservation_event_id = coalesce(reservation_event_id, reservation_row.id)
  where id = target_scan_result_id
    and user_id = target_user_id;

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
  returning * into terminal_row;

  event_id := terminal_row.id;
  reservation_event_id := reservation_row.id;
  idempotency_state := 'finalized';
  return next;
end;
$function$;

revoke all on function public.finalize_scan_credit_reservation(uuid, uuid, uuid, text, text, text)
from public, anon, authenticated;
grant execute on function public.finalize_scan_credit_reservation(uuid, uuid, uuid, text, text, text)
to service_role;

commit;
