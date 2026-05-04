-- RoleCheck immutable scan credit ledger.
--
-- This table separates privacy-deletable scan history from the billing/allowance
-- ledger used to enforce weekly/lifetime credits. Do not store raw CV text or
-- raw job descriptions here.

create table if not exists public.scan_credit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  scan_type text check (scan_type in ('quick', 'full', 'deep')),
  credits_delta integer not null,
  scan_result_id uuid references public.scan_results(id) on delete set null,
  source text not null default 'scan',
  created_at timestamptz not null default now()
);

comment on table public.scan_credit_events is 'Immutable per-user RoleCheck credit ledger used for scan allowance enforcement. Keep separate from deletable scan history.';
comment on column public.scan_credit_events.credits_delta is 'Negative values spend credits. Zero-value scan_completed rows support scan-count caps such as Pro Deep scans.';
comment on column public.scan_credit_events.scan_result_id is 'Optional link to cached scan result metadata. No raw job text or raw CV text is stored.';

create index if not exists scan_credit_events_user_created_at_idx
on public.scan_credit_events(user_id, created_at desc);

create index if not exists scan_credit_events_user_type_created_at_idx
on public.scan_credit_events(user_id, event_type, scan_type, created_at desc);

insert into public.scan_credit_events (user_id, event_type, scan_type, credits_delta, source, created_at)
select
  usage_events.user_id,
  'scan_credit_debit',
  null,
  -1,
  'legacy_credit_debit_backfill',
  usage_events.created_at
from public.usage_events
where usage_events.event_type = 'scan_credit_used'
  and not exists (
    select 1
    from public.scan_credit_events existing
    where existing.source = 'legacy_credit_debit_backfill'
  );

insert into public.scan_credit_events (user_id, event_type, scan_type, credits_delta, source, created_at)
select
  usage_events.user_id,
  'scan_completed',
  case
    when usage_events.event_type = 'scan_completed_quick' then 'quick'
    when usage_events.event_type in ('scan_completed_full', 'scan_completed_full_cv') then 'full'
    when usage_events.event_type = 'scan_completed_deep' then 'deep'
    else null
  end,
  0,
  'legacy_scan_completed_backfill',
  usage_events.created_at
from public.usage_events
where usage_events.event_type in ('scan_completed_quick', 'scan_completed_full', 'scan_completed_full_cv', 'scan_completed_deep')
  and not exists (
    select 1
    from public.scan_credit_events existing
    where existing.source = 'legacy_scan_completed_backfill'
  );

alter table public.scan_credit_events enable row level security;

revoke all on public.scan_credit_events from anon, public;
grant select on public.scan_credit_events to authenticated;
grant all on public.scan_credit_events to service_role;

drop policy if exists "scan_credit_events_select_own" on public.scan_credit_events;
create policy "scan_credit_events_select_own"
on public.scan_credit_events
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "scan_credit_events_select_own" on public.scan_credit_events is 'Authenticated users can read only their own credit ledger rows for export/account transparency.';

drop policy if exists "scan_credit_events_insert_own" on public.scan_credit_events;
drop policy if exists "scan_credit_events_update_own" on public.scan_credit_events;
drop policy if exists "scan_credit_events_delete_own" on public.scan_credit_events;

-- Manual proof:
-- 1. User A can select only User A ledger rows.
-- 2. User B selecting User A rows returns zero rows or a permission error.
-- 3. Authenticated users cannot insert, update, or delete ledger rows.
-- 4. Backend/service-role code writes ledger rows only after successful scan analysis.
-- 5. Privacy delete flows must not delete this table unless a separate legally
--    reviewed account-deletion process is implemented.
