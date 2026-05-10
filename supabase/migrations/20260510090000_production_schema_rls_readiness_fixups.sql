-- Production readiness fixups for profile start-date preferences, private beta
-- Profile Match allowance, and job_fit_profiles anonymous access.
--
-- This migration is intentionally additive/idempotent. It exists so production
-- environments that missed earlier feature migrations can be brought back into
-- the expected schema without deleting or rewriting user data.

alter table public.profiles
  add column if not exists start_availability_type text,
  add column if not exists earliest_start_date date,
  add column if not exists preferred_start_window text,
  add column if not exists graduation_or_course_end_date date,
  add column if not exists start_date_notes text;

alter table public.profiles
  drop constraint if exists profiles_start_availability_type_check,
  add constraint profiles_start_availability_type_check
    check (
      start_availability_type is null
      or start_availability_type in (
        'available_immediately',
        'specific_date',
        'after_graduation',
        'flexible',
        'not_sure'
      )
    );

alter table public.profiles
  drop constraint if exists profiles_preferred_start_window_check,
  add constraint profiles_preferred_start_window_check
    check (
      preferred_start_window is null
      or preferred_start_window in (
        'immediately',
        'within_1_month',
        '1_3_months',
        '3_6_months',
        '6_plus_months',
        'graduate_scheme_intake',
        'flexible'
      )
    );

alter table public.profiles
  drop constraint if exists profiles_start_date_notes_length_check,
  add constraint profiles_start_date_notes_length_check
    check (start_date_notes is null or char_length(start_date_notes) <= 500);

alter table public.profiles
  drop constraint if exists profiles_specific_start_date_requires_date_check,
  add constraint profiles_specific_start_date_requires_date_check
    check (start_availability_type is distinct from 'specific_date' or earliest_start_date is not null);

grant insert (
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;

grant update (
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;

grant all on public.profiles to service_role;

alter table public.beta_access
  add column if not exists profile_match_scans_remaining integer not null default 2
  check (profile_match_scans_remaining >= 0);

alter table public.beta_access
  alter column max_level set default 2;

update public.beta_access
set max_level = 2,
    profile_match_scans_remaining = greatest(profile_match_scans_remaining, 2),
    updated_at = now()
where approved is true
  and max_level < 2;

create or replace function public.consume_beta_access_scan(
  target_user_id uuid,
  target_scan_type text
)
returns public.beta_access
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target_email text;
  beta_row public.beta_access%rowtype;
  normalized_scan text;
  required_level integer;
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

  return beta_row;
end;
$$;

revoke all on function public.consume_beta_access_scan(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_beta_access_scan(uuid, text) to service_role;

alter table public.job_fit_profiles enable row level security;

revoke all on public.job_fit_profiles from anon, public;
grant select, insert, update, delete on public.job_fit_profiles to authenticated;
grant all on public.job_fit_profiles to service_role;

drop policy if exists "job_fit_profiles_select_own" on public.job_fit_profiles;
create policy "job_fit_profiles_select_own"
  on public.job_fit_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "job_fit_profiles_insert_own" on public.job_fit_profiles;
create policy "job_fit_profiles_insert_own"
  on public.job_fit_profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id and raw_cv_stored = false);

drop policy if exists "job_fit_profiles_update_own" on public.job_fit_profiles;
create policy "job_fit_profiles_update_own"
  on public.job_fit_profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and raw_cv_stored = false);

drop policy if exists "job_fit_profiles_delete_own" on public.job_fit_profiles;
create policy "job_fit_profiles_delete_own"
  on public.job_fit_profiles
  for delete
  to authenticated
  using (auth.uid() = user_id);

comment on column public.profiles.start_availability_type is
  'User-stated availability category used for RoleSift start-date fit checks.';
comment on column public.profiles.earliest_start_date is
  'Earliest date the user says they can start when a specific date is known.';
comment on column public.profiles.preferred_start_window is
  'User-stated preferred start window for matching and scan context.';
comment on column public.profiles.graduation_or_course_end_date is
  'Optional graduation or course end date used to interpret after-graduation availability.';
comment on column public.profiles.start_date_notes is
  'Short user note about notice periods, exams, part-time starts, or other start-date constraints.';
comment on column public.beta_access.profile_match_scans_remaining is
  'Remaining private beta Profile Match scan count. A Profile Match consumes 1.';
