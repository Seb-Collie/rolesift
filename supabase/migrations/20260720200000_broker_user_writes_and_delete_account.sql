-- Route validated, rate-limited writes through trusted server handlers and add
-- a durable, service-role-only account-deletion workflow. The workflow records
-- only the subject UUID, Stripe customer identifier (when one exists), state,
-- lease and privacy-safe failure metadata needed to resume interrupted work.

begin;

revoke insert, update on public.profiles from authenticated;
revoke insert (
  user_id, email, display_name, target_roles, target_salary, location,
  remote_preference, contract_preference, skills, dealbreakers, career_goals,
  start_availability_type, earliest_start_date, preferred_start_window,
  graduation_or_course_end_date, start_date_notes
) on public.profiles from authenticated;
revoke update (
  email, display_name, target_roles, target_salary, location,
  remote_preference, contract_preference, skills, dealbreakers, career_goals,
  start_availability_type, earliest_start_date, preferred_start_window,
  graduation_or_course_end_date, start_date_notes
) on public.profiles from authenticated;
revoke insert, update on public.cvs from authenticated;
revoke insert, update on public.job_scans from authenticated;
revoke insert, update on public.job_fit_profiles from authenticated;
revoke insert, update on public.usage_events from authenticated;
revoke insert, update on public.consent_records from authenticated;
revoke insert, update on public.scan_validation_events from authenticated;
revoke insert, update on public.beta_feedback from authenticated;

create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null unique,
  stripe_customer_id text,
  state text not null default 'requested'
    check (state in (
      'requested',
      'reauthentication_verified',
      'billing_closure_pending',
      'billing_closure_completed',
      'database_deletion_pending',
      'auth_deletion_pending',
      'completed',
      'retryable_failure',
      'manual_review_required'
    )),
  resume_state text
    check (resume_state is null or resume_state in (
      'billing_closure_pending',
      'database_deletion_pending',
      'auth_deletion_pending'
    )),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  accepted_at timestamptz,
  last_attempt_at timestamptz,
  next_retry_at timestamptz,
  completed_at timestamptz,
  locked_by text,
  locked_until timestamptz,
  last_error_code text,
  last_error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists account_deletion_requests_state_retry_idx
  on public.account_deletion_requests (state, next_retry_at, updated_at);

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select, insert, update on public.account_deletion_requests to service_role;

drop trigger if exists set_account_deletion_requests_updated_at on public.account_deletion_requests;
create trigger set_account_deletion_requests_updated_at
before update on public.account_deletion_requests
for each row execute function public.set_rolesift_updated_at();

comment on table public.account_deletion_requests is
  'Service-role-only durable account-deletion checkpoints. Stores no email, password, access token, or payment data.';

create or replace function public.request_rolesift_account_deletion(
  target_user_id uuid,
  target_stripe_customer_id text default null
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  result public.account_deletion_requests;
begin
  if target_user_id is null then
    raise exception 'ACCOUNT_USER_ID_REQUIRED';
  end if;
  if not exists (select 1 from auth.users where id = target_user_id) then
    raise exception 'ACCOUNT_USER_NOT_FOUND';
  end if;
  if target_stripe_customer_id is not null
     and target_stripe_customer_id !~ '^cus_[A-Za-z0-9_]+$' then
    raise exception 'ACCOUNT_STRIPE_CUSTOMER_INVALID';
  end if;

  insert into public.account_deletion_requests (
    subject_id,
    stripe_customer_id,
    state
  ) values (
    target_user_id,
    target_stripe_customer_id,
    'requested'
  )
  on conflict (subject_id) do update
  set stripe_customer_id = coalesce(
    public.account_deletion_requests.stripe_customer_id,
    excluded.stripe_customer_id
  )
  returning * into result;

  return result;
end;
$function$;

create or replace function public.mark_rolesift_account_deletion_reauthenticated(
  target_request_id uuid,
  target_user_id uuid
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public
as $function$
declare
  result public.account_deletion_requests;
begin
  update public.account_deletion_requests
  set state = case when state = 'requested' then 'reauthentication_verified' else state end,
      accepted_at = coalesce(accepted_at, now()),
      last_error_code = null,
      last_error_message = null
  where id = target_request_id
    and subject_id = target_user_id
    and state in (
      'requested', 'reauthentication_verified', 'billing_closure_pending',
      'billing_closure_completed', 'database_deletion_pending',
      'auth_deletion_pending', 'retryable_failure', 'manual_review_required'
    )
  returning * into result;

  if result.id is null then
    raise exception 'ACCOUNT_DELETION_REQUEST_NOT_FOUND';
  end if;
  return result;
end;
$function$;

create or replace function public.claim_rolesift_account_deletion(
  target_request_id uuid,
  target_worker_id text,
  target_lease_seconds integer default 60
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public
as $function$
declare
  result public.account_deletion_requests;
begin
  if coalesce(length(trim(target_worker_id)), 0) < 8 then
    raise exception 'ACCOUNT_DELETION_WORKER_REQUIRED';
  end if;
  if target_lease_seconds < 15 or target_lease_seconds > 300 then
    raise exception 'ACCOUNT_DELETION_LEASE_INVALID';
  end if;

  update public.account_deletion_requests
  set state = case
        when state = 'retryable_failure' then resume_state
        when state = 'reauthentication_verified' then 'billing_closure_pending'
        else state
      end,
      resume_state = case when state = 'retryable_failure' then null else resume_state end,
      locked_by = target_worker_id,
      locked_until = now() + make_interval(secs => target_lease_seconds),
      last_attempt_at = now(),
      attempt_count = attempt_count + 1,
      next_retry_at = null
  where id = target_request_id
    and state not in ('requested', 'completed', 'manual_review_required')
    and (locked_until is null or locked_until < now() or locked_by = target_worker_id)
    and (state <> 'retryable_failure' or next_retry_at is null or next_retry_at <= now())
  returning * into result;

  return result;
end;
$function$;

create or replace function public.advance_rolesift_account_deletion(
  target_request_id uuid,
  target_worker_id text,
  expected_state text,
  target_state text
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public
as $function$
declare
  result public.account_deletion_requests;
begin
  if not (
    (expected_state = 'billing_closure_pending' and target_state = 'billing_closure_completed') or
    (expected_state = 'billing_closure_completed' and target_state = 'database_deletion_pending')
  ) then
    raise exception 'ACCOUNT_DELETION_TRANSITION_INVALID';
  end if;

  update public.account_deletion_requests
  set state = target_state,
      last_error_code = null,
      last_error_message = null
  where id = target_request_id
    and state = expected_state
    and locked_by = target_worker_id
    and locked_until >= now()
  returning * into result;

  if result.id is null then
    raise exception 'ACCOUNT_DELETION_LEASE_OR_STATE_MISMATCH';
  end if;
  return result;
end;
$function$;

create or replace function public.fail_rolesift_account_deletion(
  target_request_id uuid,
  target_worker_id text,
  target_error_code text,
  target_error_message text,
  target_manual_review boolean default false
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public
as $function$
declare
  result public.account_deletion_requests;
begin
  update public.account_deletion_requests
  set resume_state = case
        when state in ('billing_closure_pending', 'database_deletion_pending', 'auth_deletion_pending') then state
        else resume_state
      end,
      state = case when target_manual_review then 'manual_review_required' else 'retryable_failure' end,
      next_retry_at = case when target_manual_review then null else now() + interval '5 minutes' end,
      locked_by = null,
      locked_until = null,
      last_error_code = left(coalesce(nullif(trim(target_error_code), ''), 'ACCOUNT_DELETION_FAILED'), 120),
      last_error_message = left(coalesce(nullif(trim(target_error_message), ''), 'Account deletion step failed.'), 300)
  where id = target_request_id
    and locked_by = target_worker_id
    and locked_until >= now()
    and state in ('billing_closure_pending', 'database_deletion_pending', 'auth_deletion_pending')
  returning * into result;

  if result.id is null then
    raise exception 'ACCOUNT_DELETION_LEASE_OR_STATE_MISMATCH';
  end if;
  return result;
end;
$function$;

create or replace function public.resume_rolesift_account_deletion(
  target_request_id uuid
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public
as $function$
declare
  result public.account_deletion_requests;
begin
  update public.account_deletion_requests
  set state = resume_state,
      resume_state = null,
      next_retry_at = null,
      locked_by = null,
      locked_until = null
  where id = target_request_id
    and state in ('retryable_failure', 'manual_review_required')
    and resume_state is not null
  returning * into result;

  if result.id is null then
    raise exception 'ACCOUNT_DELETION_NOT_RESUMABLE';
  end if;
  return result;
end;
$function$;

create or replace function public.prepare_rolesift_account_auth_deletion(
  target_request_id uuid,
  target_worker_id text
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  deletion_request public.account_deletion_requests;
  target_email text;
begin
  select * into deletion_request
  from public.account_deletion_requests
  where id = target_request_id
  for update;

  if deletion_request.id is null
     or deletion_request.state <> 'database_deletion_pending'
     or deletion_request.locked_by <> target_worker_id
     or deletion_request.locked_until < now() then
    raise exception 'ACCOUNT_DELETION_LEASE_OR_STATE_MISMATCH';
  end if;

  select lower(email) into target_email
  from auth.users
  where id = deletion_request.subject_id
  for update;
  if target_email is null then
    raise exception 'ACCOUNT_USER_NOT_FOUND';
  end if;

  -- Remove rows which intentionally do not cascade, or which retain a null
  -- user_id after auth deletion. Remaining owned tables cascade in the final
  -- auth transaction so a failed auth deletion does not strand half a graph.
  delete from public.beta_feedback
  where user_id = deletion_request.subject_id or lower(email) = target_email;
  delete from public.beta_access where lower(email) = target_email;
  delete from public.operational_error_events where user_id = deletion_request.subject_id;
  delete from public.stripe_webhook_events where user_id = deletion_request.subject_id;

  update public.account_deletion_requests
  set state = 'auth_deletion_pending',
      last_error_code = null,
      last_error_message = null
  where id = target_request_id
  returning * into deletion_request;

  return deletion_request;
end;
$function$;

create or replace function public.finalize_rolesift_account_auth_deletion(
  target_request_id uuid,
  target_worker_id text
)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  deletion_request public.account_deletion_requests;
  auth_user_count integer := 0;
begin
  select * into deletion_request
  from public.account_deletion_requests
  where id = target_request_id
  for update;

  if deletion_request.id is null
     or deletion_request.state <> 'auth_deletion_pending'
     or deletion_request.locked_by <> target_worker_id
     or deletion_request.locked_until < now() then
    raise exception 'ACCOUNT_DELETION_LEASE_OR_STATE_MISMATCH';
  end if;

  delete from auth.users where id = deletion_request.subject_id;
  get diagnostics auth_user_count = row_count;
  if auth_user_count <> 1 then
    raise exception 'ACCOUNT_USER_DELETE_FAILED';
  end if;

  update public.account_deletion_requests
  set state = 'completed',
      completed_at = now(),
      resume_state = null,
      next_retry_at = null,
      locked_by = null,
      locked_until = null,
      last_error_code = null,
      last_error_message = null,
      stripe_customer_id = null
  where id = target_request_id
  returning * into deletion_request;

  return deletion_request;
end;
$function$;

-- Fail closed for stale application instances that still call the former
-- one-shot primitive after authenticated writes have been revoked.
create or replace function public.delete_rolesift_user_account(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
begin
  raise exception 'ACCOUNT_DELETION_WORKFLOW_REQUIRED';
end;
$function$;

revoke all on function public.request_rolesift_account_deletion(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_rolesift_account_deletion_reauthenticated(uuid, uuid) from public, anon, authenticated;
revoke all on function public.claim_rolesift_account_deletion(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.advance_rolesift_account_deletion(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.fail_rolesift_account_deletion(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.resume_rolesift_account_deletion(uuid) from public, anon, authenticated;
revoke all on function public.prepare_rolesift_account_auth_deletion(uuid, text) from public, anon, authenticated;
revoke all on function public.finalize_rolesift_account_auth_deletion(uuid, text) from public, anon, authenticated;
revoke all on function public.delete_rolesift_user_account(uuid) from public, anon, authenticated;

grant execute on function public.request_rolesift_account_deletion(uuid, text) to service_role;
grant execute on function public.mark_rolesift_account_deletion_reauthenticated(uuid, uuid) to service_role;
grant execute on function public.claim_rolesift_account_deletion(uuid, text, integer) to service_role;
grant execute on function public.advance_rolesift_account_deletion(uuid, text, text, text) to service_role;
grant execute on function public.fail_rolesift_account_deletion(uuid, text, text, text, boolean) to service_role;
grant execute on function public.resume_rolesift_account_deletion(uuid) to service_role;
grant execute on function public.prepare_rolesift_account_auth_deletion(uuid, text) to service_role;
grant execute on function public.finalize_rolesift_account_auth_deletion(uuid, text) to service_role;
grant execute on function public.delete_rolesift_user_account(uuid) to service_role;

comment on function public.delete_rolesift_user_account(uuid) is
  'Deprecated fail-closed one-shot deletion primitive. Use the durable account-deletion workflow functions.';

commit;
