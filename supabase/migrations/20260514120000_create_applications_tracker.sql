-- Foundation for the private user-owned Applications tracker.
-- Rows can be created from a user's own scan_results row and remain private to that user.

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_result_id uuid null references public.scan_results(id) on delete set null,
  job_title text not null,
  company text null,
  source_url text null,
  source_domain text null,
  score integer null,
  recommendation text null,
  current_stage text not null default 'applied',
  status text not null default 'active',
  application_date date null,
  deadline date null,
  notes text null,
  next_step text null,
  next_step_date date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  constraint applications_job_title_text_check check (length(btrim(job_title)) between 1 and 240),
  constraint applications_company_text_check check (company is null or length(company) <= 180),
  constraint applications_source_url_text_check check (source_url is null or length(source_url) <= 2000),
  constraint applications_source_domain_text_check check (source_domain is null or length(source_domain) <= 180),
  constraint applications_score_check check (score is null or score between 0 and 100),
  constraint applications_recommendation_text_check check (recommendation is null or length(recommendation) <= 240),
  constraint applications_stage_check check (current_stage in (
    'applied',
    'online_tests',
    'assessment_centre',
    'interview_1',
    'interview_2',
    'interview_3',
    'interview_4',
    'offer',
    'rejected',
    'withdrawn'
  )),
  constraint applications_status_check check (status in (
    'active',
    'successful',
    'rejected',
    'withdrawn',
    'archived'
  )),
  constraint applications_notes_text_check check (notes is null or length(notes) <= 4000),
  constraint applications_next_step_text_check check (next_step is null or length(next_step) <= 500)
);

drop trigger if exists set_applications_updated_at on public.applications;
create trigger set_applications_updated_at
before update on public.applications
for each row execute function public.set_rolesift_updated_at();

create index if not exists applications_user_id_idx
  on public.applications (user_id)
  where deleted_at is null;

create index if not exists applications_user_stage_idx
  on public.applications (user_id, current_stage)
  where deleted_at is null;

create index if not exists applications_user_created_at_idx
  on public.applications (user_id, created_at desc)
  where deleted_at is null;

create index if not exists applications_scan_result_idx
  on public.applications (scan_result_id)
  where scan_result_id is not null;

create unique index if not exists applications_user_scan_result_active_uidx
  on public.applications (user_id, scan_result_id)
  where scan_result_id is not null and deleted_at is null;

alter table public.applications enable row level security;

revoke all on public.applications from anon;
revoke all on public.applications from public;
grant select on public.applications to authenticated;
grant all on public.applications to service_role;

drop policy if exists applications_select_own on public.applications;
create policy applications_select_own
on public.applications
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists applications_insert_own on public.applications;
create policy applications_insert_own
on public.applications
for insert
to authenticated
with check (
  auth.uid() = user_id
  and (
    scan_result_id is null
    or exists (
      select 1
      from public.scan_results scan
      where scan.id = applications.scan_result_id
        and scan.user_id = auth.uid()
        and scan.deleted_at is null
    )
  )
);

drop policy if exists applications_update_own on public.applications;
create policy applications_update_own
on public.applications
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and (
    scan_result_id is null
    or exists (
      select 1
      from public.scan_results scan
      where scan.id = applications.scan_result_id
        and scan.user_id = auth.uid()
    )
  )
);

comment on table public.applications is
  'Private user-owned graduate application tracker rows, optionally linked to scan_results.';
comment on column public.applications.scan_result_id is
  'Optional private link back to a saved scan result owned by the same user.';
comment on column public.applications.deleted_at is
  'Soft-delete/archive marker used by the dashboard Applications page.';
