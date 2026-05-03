-- RoleCheck profile preferences.
--
-- Adds non-sensitive user preference fields to public.profiles. This migration
-- intentionally does not add raw CV storage. CV text remains transient/local
-- until explicit consent, encryption, export, and deletion flows are built.

alter table public.profiles
  add column if not exists display_name text,
  add column if not exists target_roles text,
  add column if not exists target_salary integer,
  add column if not exists location text,
  add column if not exists remote_preference text,
  add column if not exists contract_preference text,
  add column if not exists skills text,
  add column if not exists dealbreakers text,
  add column if not exists career_goals text;

comment on column public.profiles.display_name is 'User-facing display name for RoleCheck UI. Do not store passwords, secrets, or raw CV content here.';
comment on column public.profiles.target_roles is 'Preferred role titles/categories, user-entered text.';
comment on column public.profiles.target_salary is 'Target annual salary as a whole number where provided.';
comment on column public.profiles.location is 'User-entered job-search location preference.';
comment on column public.profiles.remote_preference is 'Remote, hybrid, on-site, or other user preference.';
comment on column public.profiles.contract_preference is 'Preferred contract type.';
comment on column public.profiles.skills is 'User-entered skill summary. Keep concise; raw CV text must not be stored here.';
comment on column public.profiles.dealbreakers is 'User-entered application dealbreakers.';
comment on column public.profiles.career_goals is 'User-entered career goals/preferences.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_target_salary_non_negative'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_target_salary_non_negative
      check (target_salary is null or target_salary >= 0);
  end if;
end $$;

-- Existing profiles_select_own / profiles_insert_own / profiles_update_own
-- policies continue to protect these columns through auth.uid() = user_id.
-- Manual test:
-- 1. Apply this migration after 20260501000000_create_rolecheck_user_data.sql.
-- 2. Log in as User A and save settings from /site/settings.html.
-- 3. Confirm User A can read/update only their own public.profiles row.
-- 4. Log in as User B and confirm User A's preferences are not visible.
-- 5. Confirm no raw CV text is written to public.profiles.
