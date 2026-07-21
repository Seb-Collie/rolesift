-- RoleSift Priority Plan: user-owned planning state derived from completed scans.
-- This layer stores bounded decision snapshots and user overrides only. It must
-- never store raw CV text, raw job descriptions, prompts, or model transcripts.

create table if not exists public.priority_plan_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weekly_capacity_minutes integer not null default 300,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint priority_plan_settings_capacity_check
    check (weekly_capacity_minutes between 30 and 2400)
);

create table if not exists public.priority_plan_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_scan_result_id uuid null references public.scan_results(id) on delete set null,
  application_id uuid null references public.applications(id) on delete set null,
  stable_job_key text not null,
  job_title text not null,
  employer text null,
  location text null,
  source_url text null,
  source_domain text null,
  source_mode text null,
  deadline date null,
  estimated_effort_minutes integer not null default 60,
  verification_effort_minutes integer not null default 5,
  effort_source text not null default 'default',
  eligibility_override text not null default 'unknown',
  eligibility_note text null,
  application_status text not null default 'considering',
  status_updated_at timestamptz not null default now(),
  priority_category text not null default 'verify_first',
  strongest_fit_evidence text null,
  most_important_blocker text null,
  ranking_reason_codes jsonb not null default '[]'::jsonb,
  ranking_version text not null default 'rolesift_priority_v1',
  ranking_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  constraint priority_plan_roles_stable_job_key_check check (length(btrim(stable_job_key)) between 8 and 255),
  constraint priority_plan_roles_job_title_check check (length(btrim(job_title)) between 1 and 240),
  constraint priority_plan_roles_employer_check check (employer is null or length(employer) <= 180),
  constraint priority_plan_roles_location_check check (location is null or length(location) <= 180),
  constraint priority_plan_roles_source_url_check check (source_url is null or length(source_url) <= 2000),
  constraint priority_plan_roles_source_domain_check check (source_domain is null or length(source_domain) <= 180),
  constraint priority_plan_roles_effort_check check (estimated_effort_minutes between 5 and 480),
  constraint priority_plan_roles_verify_effort_check check (verification_effort_minutes between 1 and 60),
  constraint priority_plan_roles_effort_source_check check (effort_source in ('default', 'scan_estimate', 'user')),
  constraint priority_plan_roles_eligibility_check check (eligibility_override in ('unknown', 'eligible', 'ineligible')),
  constraint priority_plan_roles_eligibility_note_check check (eligibility_note is null or length(eligibility_note) <= 500),
  constraint priority_plan_roles_status_check check (application_status in (
    'considering', 'applied', 'skipped', 'withdrawn', 'interview', 'rejected', 'offer'
  )),
  constraint priority_plan_roles_category_check check (priority_category in (
    'apply_next', 'quick_apply', 'verify_first', 'drop'
  )),
  constraint priority_plan_roles_fit_evidence_check check (strongest_fit_evidence is null or length(strongest_fit_evidence) <= 500),
  constraint priority_plan_roles_blocker_check check (most_important_blocker is null or length(most_important_blocker) <= 500),
  constraint priority_plan_roles_reason_codes_shape_check check (jsonb_typeof(ranking_reason_codes) = 'array')
);

create table if not exists public.priority_plan_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  priority_plan_role_id uuid not null references public.priority_plan_roles(id) on delete cascade,
  event_type text not null,
  from_status text null,
  to_status text null,
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint priority_plan_events_type_check check (event_type in (
    'added', 'updated', 'status_changed', 'fact_confirmed', 'archived', 'recalculated'
  )),
  constraint priority_plan_events_status_check check (
    (from_status is null or from_status in ('considering', 'applied', 'skipped', 'withdrawn', 'interview', 'rejected', 'offer')) and
    (to_status is null or to_status in ('considering', 'applied', 'skipped', 'withdrawn', 'interview', 'rejected', 'offer'))
  ),
  constraint priority_plan_events_changes_shape_check check (jsonb_typeof(changes) = 'object')
);

drop trigger if exists set_priority_plan_settings_updated_at on public.priority_plan_settings;
create trigger set_priority_plan_settings_updated_at
before update on public.priority_plan_settings
for each row execute function public.set_rolesift_updated_at();

drop trigger if exists set_priority_plan_roles_updated_at on public.priority_plan_roles;
create trigger set_priority_plan_roles_updated_at
before update on public.priority_plan_roles
for each row execute function public.set_rolesift_updated_at();

create unique index if not exists priority_plan_roles_user_stable_job_active_uidx
  on public.priority_plan_roles(user_id, stable_job_key)
  where deleted_at is null;

create index if not exists priority_plan_roles_user_status_category_idx
  on public.priority_plan_roles(user_id, application_status, priority_category, deadline)
  where deleted_at is null;

create index if not exists priority_plan_roles_source_scan_idx
  on public.priority_plan_roles(source_scan_result_id)
  where source_scan_result_id is not null;

create index if not exists priority_plan_events_user_role_created_idx
  on public.priority_plan_events(user_id, priority_plan_role_id, created_at desc);

alter table public.priority_plan_settings enable row level security;
alter table public.priority_plan_roles enable row level security;
alter table public.priority_plan_events enable row level security;

revoke all on public.priority_plan_settings from anon, public;
revoke all on public.priority_plan_roles from anon, public;
revoke all on public.priority_plan_events from anon, public;
revoke insert, update, delete, truncate on public.priority_plan_settings from authenticated;
revoke insert, update, delete, truncate on public.priority_plan_roles from authenticated;
revoke insert, update, delete, truncate on public.priority_plan_events from authenticated;
grant select on public.priority_plan_settings to authenticated;
grant select on public.priority_plan_roles to authenticated;
grant select on public.priority_plan_events to authenticated;
grant all on public.priority_plan_settings to service_role;
grant all on public.priority_plan_roles to service_role;
grant all on public.priority_plan_events to service_role;

drop policy if exists "priority_plan_settings_select_own" on public.priority_plan_settings;
create policy "priority_plan_settings_select_own"
on public.priority_plan_settings
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "priority_plan_roles_select_own" on public.priority_plan_roles;
create policy "priority_plan_roles_select_own"
on public.priority_plan_roles
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "priority_plan_events_select_own" on public.priority_plan_events;
create policy "priority_plan_events_select_own"
on public.priority_plan_events
for select
to authenticated
using (auth.uid() = user_id);

comment on table public.priority_plan_settings is
  'Per-user weekly application-time capacity. Writes are brokered by the authenticated RoleSift backend.';
comment on table public.priority_plan_roles is
  'Priority Plan roles linked to completed scans, storing only bounded decision snapshots and user overrides.';
comment on table public.priority_plan_events is
  'Append-only audit trail for Priority Plan status and decision-input changes; no raw job or profile text.';
