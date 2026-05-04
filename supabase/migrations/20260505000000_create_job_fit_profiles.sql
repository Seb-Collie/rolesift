create table if not exists public.job_fit_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_json jsonb not null default '{}'::jsonb,
  source text not null default 'cv_extraction',
  raw_cv_stored boolean not null default false,
  consent_given_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_fit_profiles_user_id_unique unique (user_id),
  constraint job_fit_profiles_source_check check (source in ('cv_extraction', 'manual')),
  constraint job_fit_profiles_no_raw_cv_check check (raw_cv_stored = false)
);

create index if not exists job_fit_profiles_user_id_idx on public.job_fit_profiles(user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

alter table public.job_fit_profiles enable row level security;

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

drop trigger if exists set_job_fit_profiles_updated_at on public.job_fit_profiles;
create trigger set_job_fit_profiles_updated_at
  before update on public.job_fit_profiles
  for each row
  execute function public.set_updated_at();

comment on table public.job_fit_profiles is 'Reviewed structured RoleCheck job-fit profiles. Original CV text/files are not stored in this table.';
comment on column public.job_fit_profiles.profile_json is 'Structured job-fit profile fields only; no raw CV text, phone numbers, full addresses, references, passport, National Insurance, banking, medical, or special category data.';
comment on column public.job_fit_profiles.raw_cv_stored is 'Always false. Kept explicit to prove the MVP does not store original CV text/files after extraction.';
