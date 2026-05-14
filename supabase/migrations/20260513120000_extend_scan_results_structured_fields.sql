-- Extend active scan_results storage with normalized structured scan evidence.
--
-- This keeps the existing result_json cache/render payload, but adds first-class
-- columns for scan history, repeated skill gaps, user insights, and future
-- backend scoring. It still does not store raw job descriptions or raw CV text.

alter table public.scan_results
  add column if not exists job_description_hash text,
  add column if not exists role_category text,
  add column if not exists sector text,
  add column if not exists seniority_level text,
  add column if not exists scan_level text,
  add column if not exists overall_score integer,
  add column if not exists education_score integer,
  add column if not exists skills_score integer,
  add column if not exists experience_score integer,
  add column if not exists seniority_score integer,
  add column if not exists competition_risk jsonb not null default '{}'::jsonb,
  add column if not exists application_roi jsonb not null default '{}'::jsonb,
  add column if not exists recommended_action text,
  add column if not exists matched_skills jsonb not null default '[]'::jsonb,
  add column if not exists missing_skills jsonb not null default '[]'::jsonb,
  add column if not exists transferable_skills jsonb not null default '[]'::jsonb,
  add column if not exists hard_blockers jsonb not null default '[]'::jsonb,
  add column if not exists soft_risks jsonb not null default '[]'::jsonb,
  add column if not exists cv_improvement_suggestions jsonb not null default '[]'::jsonb,
  add column if not exists uncertainty_flags jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

-- Legacy rows predate the canonical job text hash. Backfill with the existing
-- per-user job fingerprint so old rows remain queryable and constraints pass.
update public.scan_results
set job_description_hash = job_fingerprint
where job_description_hash is null;

update public.scan_results
set scan_level = scan_type
where scan_level is null;

alter table public.scan_results
  alter column job_description_hash set not null,
  alter column scan_level set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_job_description_hash_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_job_description_hash_check
      check (job_description_hash ~ '^[a-f0-9]{64}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_scan_level_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_scan_level_check
      check (scan_level in ('quick', 'full', 'deep'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_seniority_level_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_seniority_level_check
      check (
        seniority_level is null or
        seniority_level in ('student', 'internship', 'graduate', 'entry_level', 'junior', 'mid_level', 'senior', 'manager', 'unknown')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_recommended_action_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_recommended_action_check
      check (
        recommended_action is null or
        recommended_action in ('strong_apply', 'apply_after_tailoring', 'save_for_later', 'only_apply_if_time', 'skip')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_structured_scores_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_structured_scores_check
      check (
        (overall_score is null or overall_score between 0 and 100) and
        (education_score is null or education_score between 0 and 100) and
        (skills_score is null or skills_score between 0 and 100) and
        (experience_score is null or experience_score between 0 and 100) and
        (seniority_score is null or seniority_score between 0 and 100)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_structured_json_shapes_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_structured_json_shapes_check
      check (
        jsonb_typeof(competition_risk) = 'object' and
        jsonb_typeof(application_roi) = 'object' and
        jsonb_typeof(matched_skills) = 'array' and
        jsonb_typeof(missing_skills) = 'array' and
        jsonb_typeof(transferable_skills) = 'array' and
        jsonb_typeof(hard_blockers) = 'array' and
        jsonb_typeof(soft_risks) = 'array' and
        jsonb_typeof(cv_improvement_suggestions) = 'array' and
        jsonb_typeof(uncertainty_flags) = 'array'
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'scan_results_structured_text_length_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_structured_text_length_check
      check (
        length(coalesce(role_category, '')) <= 120 and
        length(coalesce(sector, '')) <= 120
      );
  end if;
end $$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_scan_results_updated_at on public.scan_results;
create trigger set_scan_results_updated_at
  before update on public.scan_results
  for each row
  execute function public.set_updated_at();

create index if not exists scan_results_user_scan_level_created_at_idx
  on public.scan_results(user_id, scan_level, created_at desc);

create index if not exists scan_results_user_role_category_idx
  on public.scan_results(user_id, role_category, sector);

create index if not exists scan_results_missing_skills_gin_idx
  on public.scan_results using gin (missing_skills);

create index if not exists scan_results_recommended_action_idx
  on public.scan_results(user_id, recommended_action, created_at desc);

alter table public.scan_results enable row level security;

revoke all on public.scan_results from anon, public;
revoke insert, update, truncate on public.scan_results from authenticated;
grant select, delete on public.scan_results to authenticated;
grant all on public.scan_results to service_role;

drop policy if exists "scan_results_insert_own" on public.scan_results;
drop policy if exists "scan_results_update_own" on public.scan_results;

drop policy if exists "scan_results_select_own" on public.scan_results;
create policy "scan_results_select_own"
on public.scan_results
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "scan_results_delete_own" on public.scan_results;
create policy "scan_results_delete_own"
on public.scan_results
for delete
to authenticated
using (auth.uid() = user_id);

comment on column public.scan_results.job_description_hash is
  'SHA-256 hash of normalized job description text for dedupe and insight grouping. Legacy rows may contain the prior per-user job_fingerprint backfill.';
comment on column public.scan_results.scan_level is
  'Normalized scan tier used by the backend: quick, full, or deep. Mirrors scan_type for current scans.';
comment on column public.scan_results.overall_score is
  'Nullable trusted backend RoleSift score. Left null until the scoring engine writes first-class scores.';
comment on column public.scan_results.education_score is
  'Nullable trusted backend education match score, 0-100.';
comment on column public.scan_results.skills_score is
  'Nullable trusted backend skills match score, 0-100.';
comment on column public.scan_results.experience_score is
  'Nullable trusted backend experience match score, 0-100.';
comment on column public.scan_results.seniority_score is
  'Nullable trusted backend seniority fit score, 0-100.';
comment on column public.scan_results.matched_skills is
  'Validated structured scan evidence derived server-side; never raw CV text.';
comment on column public.scan_results.missing_skills is
  'Validated structured scan evidence for repeated gap insights; never raw CV text.';
