-- RoleCheck scan result cache.
--
-- This table prevents duplicate charges for the same user scanning the same
-- job, scan tier, and CV fingerprint inside the cache window. It stores only
-- fingerprints, lightweight job labels, and the structured analysis result.
-- It does not store raw job text or raw CV text.

create table if not exists public.scan_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_type text not null check (scan_type in ('quick', 'full', 'deep')),
  job_fingerprint text not null,
  job_url text,
  job_title text,
  company text,
  cv_fingerprint text not null default 'none',
  result_json jsonb not null,
  credits_charged integer not null default 0 check (credits_charged >= 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

comment on table public.scan_results is 'Per-user cached RoleCheck analysis results. Stores fingerprints and result JSON only; never raw job text or raw CV text.';
comment on column public.scan_results.job_fingerprint is 'SHA-256 fingerprint derived from normalized URL/title/company/job text hash and user id.';
comment on column public.scan_results.cv_fingerprint is 'SHA-256 fingerprint of normalized CV text for CV-based scans, no_cv when CV text is absent, or none for Quick scans. Raw CV text must not be stored here.';
comment on column public.scan_results.result_json is 'Structured RoleCheck analysis output suitable for redisplay. Avoid raw CV or full raw job text in result content.';

create index if not exists scan_results_user_created_at_idx
on public.scan_results(user_id, created_at desc);

create index if not exists scan_results_user_lookup_idx
on public.scan_results(user_id, scan_type, job_fingerprint, cv_fingerprint, expires_at desc);

alter table public.scan_results enable row level security;

revoke all on public.scan_results from anon, public;
grant select, delete on public.scan_results to authenticated;
grant all on public.scan_results to service_role;

drop policy if exists "scan_results_select_own" on public.scan_results;
create policy "scan_results_select_own"
on public.scan_results
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "scan_results_select_own" on public.scan_results is 'Authenticated users can read only their own cached scan results.';

drop policy if exists "scan_results_insert_own" on public.scan_results;

drop policy if exists "scan_results_delete_own" on public.scan_results;
create policy "scan_results_delete_own"
on public.scan_results
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "scan_results_delete_own" on public.scan_results is 'Authenticated users can delete only their own cached results for privacy deletion flows.';

-- Manual two-user cache test checklist:
-- 1. Use the backend scan route to create one scan_results row for User A.
-- 2. As User A, select from public.scan_results; only User A's rows should appear.
-- 3. As User B, select from public.scan_results; User A's row must not appear.
-- 4. As User B, attempt to insert into public.scan_results; permission must be denied because authenticated users do not get INSERT.
-- 5. As User B, attempt to delete User A's scan_results row by id; zero rows should be affected or RLS should reject it.
-- 6. Confirm anon requests cannot select, insert, or delete scan_results.
