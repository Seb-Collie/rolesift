-- RoleCheck MVP validation feedback.
-- Stores decision-change and usefulness/trust feedback without raw job text or raw CV text.

create table if not exists public.scan_validation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_result_id uuid references public.scan_results(id) on delete set null,
  scan_type text check (scan_type in ('quick', 'full_cv', 'deep')),
  job_title text,
  company text,
  verdict text check (verdict in ('apply', 'maybe', 'skip')),
  decision_before text not null check (decision_before in ('yes', 'maybe', 'no')),
  decision_after text check (decision_after in ('apply', 'maybe', 'skip')),
  decision_changed boolean generated always as (
    case
      when decision_after is null then false
      else (
        case decision_before
          when 'yes' then 'apply'
          when 'maybe' then 'maybe'
          else 'skip'
        end
      ) <> decision_after
    end
  ) stored,
  usefulness_score integer check (usefulness_score between 1 and 10),
  trust_score integer check (trust_score between 1 and 10),
  most_useful text,
  wrong_vague_missing text,
  scan_another text check (scan_another in ('yes', 'maybe', 'no')),
  would_pay text check (would_pay in ('yes', 'maybe', 'no')),
  used_chatgpt text check (used_chatgpt in ('yes', 'no')),
  chatgpt_comparison text check (chatgpt_comparison in ('more_useful', 'about_same', 'less_useful')),
  estimated_minutes_saved integer check (estimated_minutes_saved >= 0 and estimated_minutes_saved <= 180),
  created_at timestamptz not null default now()
);

create index if not exists scan_validation_events_user_created_idx
  on public.scan_validation_events (user_id, created_at desc);

create index if not exists scan_validation_events_scan_result_idx
  on public.scan_validation_events (scan_result_id);

alter table public.scan_validation_events enable row level security;

revoke all on public.scan_validation_events from anon;
grant select, insert, delete on public.scan_validation_events to authenticated;
grant all on public.scan_validation_events to service_role;

drop policy if exists "scan_validation_select_own" on public.scan_validation_events;
create policy "scan_validation_select_own"
  on public.scan_validation_events
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "scan_validation_insert_own" on public.scan_validation_events;
create policy "scan_validation_insert_own"
  on public.scan_validation_events
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      scan_result_id is null
      or exists (
        select 1
        from public.scan_results sr
        where sr.id = scan_validation_events.scan_result_id
          and sr.user_id = auth.uid()
      )
    )
  );

drop policy if exists "scan_validation_delete_own" on public.scan_validation_events;
create policy "scan_validation_delete_own"
  on public.scan_validation_events
  for delete
  to authenticated
  using (auth.uid() = user_id);

comment on table public.scan_validation_events is
  'Per-user MVP validation feedback. Stores decisions, scores, and short comments only; no raw CV text or raw job description text.';

comment on column public.scan_validation_events.decision_before is
  'Before seeing the RoleCheck result: yes, maybe, or no.';

comment on column public.scan_validation_events.decision_after is
  'After seeing the RoleCheck result: apply, maybe, or skip.';
