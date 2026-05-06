-- General beta feedback lives separately from scan-specific decision validation.
-- Do not store raw CV text, raw job descriptions, or uploaded CV files here.

create table if not exists public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text,
  created_at timestamptz not null default now(),
  overall_usefulness integer check (overall_usefulness between 1 and 10),
  trust_score integer check (trust_score between 1 and 10),
  likelihood_to_use_again integer check (likelihood_to_use_again between 1 and 10),
  changed_application_decision text check (
    changed_application_decision in (
      'changed_decision',
      'confirmed_thought',
      'made_less_sure',
      'did_not_help',
      'not_tested_enough'
    )
  ),
  most_useful_part text,
  confusing_or_wrong text,
  parts_used jsonb not null default '[]'::jsonb,
  willingness_to_pay text check (willingness_to_pay in ('yes', 'maybe', 'no')),
  worth_paying_for text,
  additional_comments text,
  status text not null default 'new'
);

alter table public.beta_feedback enable row level security;

revoke all on public.beta_feedback from anon;
revoke all on public.beta_feedback from public;
grant select, insert, delete on public.beta_feedback to authenticated;
grant all on public.beta_feedback to service_role;

drop policy if exists "beta_feedback_select_own" on public.beta_feedback;
create policy "beta_feedback_select_own"
on public.beta_feedback
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "beta_feedback_insert_own" on public.beta_feedback;
create policy "beta_feedback_insert_own"
on public.beta_feedback
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "beta_feedback_delete_own" on public.beta_feedback;
create policy "beta_feedback_delete_own"
on public.beta_feedback
for delete
to authenticated
using (auth.uid() = user_id);

comment on table public.beta_feedback is 'General beta feedback. Keep separate from scan-specific validation and never store raw CV/profile text or raw job descriptions.';
comment on column public.beta_feedback.parts_used is 'JSON array of product areas used, e.g. quick_check, profile_match, application_strategy, chrome_extension, profile_setup.';
