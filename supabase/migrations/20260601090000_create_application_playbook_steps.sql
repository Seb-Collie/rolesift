-- Application Playbook progress for saved scans and tracked applications.
--
-- This stores only lightweight checklist status. It does not store CV text,
-- generated AI assets, raw job descriptions, or cross-user context.

create table if not exists public.application_playbook_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  context_type text not null,
  context_id uuid not null,
  step_key text not null,
  status text not null default 'not_started',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint application_playbook_steps_context_type_check check (context_type in ('scan', 'application')),
  constraint application_playbook_steps_step_key_check check (step_key in (
    'understand_role',
    'tailor_cv',
    'cover_letter_answers',
    'apply',
    'optional_outreach',
    'follow_up',
    'interview_prep'
  )),
  constraint application_playbook_steps_status_check check (status in (
    'not_started',
    'in_progress',
    'done',
    'optional'
  ))
);

create unique index if not exists application_playbook_steps_user_context_step_uidx
  on public.application_playbook_steps (user_id, context_type, context_id, step_key);

create index if not exists application_playbook_steps_user_context_idx
  on public.application_playbook_steps (user_id, context_type, context_id);

drop trigger if exists set_application_playbook_steps_updated_at on public.application_playbook_steps;
create trigger set_application_playbook_steps_updated_at
before update on public.application_playbook_steps
for each row execute function public.set_rolesift_updated_at();

alter table public.application_playbook_steps enable row level security;

revoke all on public.application_playbook_steps from anon, public;
grant select on public.application_playbook_steps to authenticated;
grant all on public.application_playbook_steps to service_role;

drop policy if exists application_playbook_steps_select_own on public.application_playbook_steps;
create policy application_playbook_steps_select_own
on public.application_playbook_steps
for select
to authenticated
using (auth.uid() = user_id);

comment on table public.application_playbook_steps is
  'Private user-owned Application Playbook step progress for saved scans and application tracker rows.';
comment on column public.application_playbook_steps.context_type is
  'Polymorphic context for Phase 1: scan means scan_results.id, application means applications.id. Ownership is verified by the server before writes.';
comment on column public.application_playbook_steps.status is
  'Checklist status only. No CV text, generated AI content, or raw job description is stored here.';
