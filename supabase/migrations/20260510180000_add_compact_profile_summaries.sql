-- Add a compact, reusable profile summary cache for scan prompts.
--
-- The original reviewed structured profile remains in profile_json. These
-- columns let the backend use a much smaller prompt context without storing
-- raw CV text or creating a duplicate profile system.

alter table public.job_fit_profiles
  add column if not exists profile_summary jsonb,
  add column if not exists profile_summary_version text,
  add column if not exists profile_summary_source_hash text,
  add column if not exists profile_summary_updated_at timestamptz,
  add column if not exists profile_summary_source_updated_at timestamptz;

create index if not exists job_fit_profiles_profile_summary_source_hash_idx
  on public.job_fit_profiles(user_id, profile_summary_source_hash);

comment on column public.job_fit_profiles.profile_summary is
  'Compact structured RoleSift candidate summary generated from the reviewed job-fit profile for faster, lower-token scans. No raw CV text.';
comment on column public.job_fit_profiles.profile_summary_version is
  'Version of the compact profile summary shape used by backend scan prompts.';
comment on column public.job_fit_profiles.profile_summary_source_hash is
  'Backend-computed hash of the structured profile fields used to detect stale compact summaries.';
comment on column public.job_fit_profiles.profile_summary_updated_at is
  'Timestamp when the compact profile summary was generated or refreshed.';
comment on column public.job_fit_profiles.profile_summary_source_updated_at is
  'Structured profile updated_at value the compact summary was generated from.';
