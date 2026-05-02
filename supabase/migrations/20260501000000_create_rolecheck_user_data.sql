-- RoleCheck user-data schema and Row Level Security setup.
-- Apply this in Supabase SQL Editor or with the Supabase CLI.
-- Privacy stance: CV text and job descriptions must be encrypted by trusted
-- server-side code before insert. This schema intentionally stores only
-- encrypted_cv_text and encrypted_job_description.

create extension if not exists "pgcrypto" with schema "extensions";

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text,
  plan text default 'free',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.cvs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  cv_name text,
  encrypted_cv_text text,
  consent_given_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.job_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  job_title text,
  company_name text,
  job_url text,
  encrypted_job_description text,
  analysis_json jsonb,
  created_at timestamptz default now()
);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  event_type text not null,
  scan_id uuid nullable references public.job_scans(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text,
  plan text default 'free',
  current_period_end timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  consent_type text not null,
  consent_text text not null,
  consent_given_at timestamptz default now(),
  created_at timestamptz default now()
);

comment on table public.profiles is 'Per-user RoleCheck profile metadata. Protected by RLS; users can only access their own profile row.';
comment on table public.cvs is 'Encrypted CV records. Never store raw CV text in this table.';
comment on column public.cvs.encrypted_cv_text is 'Encrypted CV payload only. TODO: implement server-side encryption before writing production CV data.';
comment on table public.job_scans is 'Encrypted job scan history and model analysis output. Protected by user ownership RLS.';
comment on column public.job_scans.encrypted_job_description is 'Encrypted job listing payload only. TODO: implement server-side encryption before writing production job descriptions.';
comment on table public.usage_events is 'Append-style usage telemetry scoped to the owning user.';
comment on table public.subscriptions is 'User-readable subscription state. Mutations should be performed only by trusted server-side code or Stripe webhook logic.';
comment on table public.consent_records is 'User consent audit records for privacy-sensitive processing.';

create or replace function public.set_rolecheck_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_rolecheck_updated_at();

drop trigger if exists set_cvs_updated_at on public.cvs;
create trigger set_cvs_updated_at
before update on public.cvs
for each row execute function public.set_rolecheck_updated_at();

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
before update on public.subscriptions
for each row execute function public.set_rolecheck_updated_at();

create index if not exists profiles_user_id_idx on public.profiles(user_id);
create index if not exists cvs_user_id_created_at_idx on public.cvs(user_id, created_at desc);
create index if not exists job_scans_user_id_created_at_idx on public.job_scans(user_id, created_at desc);
create index if not exists usage_events_user_id_created_at_idx on public.usage_events(user_id, created_at desc);
create index if not exists usage_events_scan_id_idx on public.usage_events(scan_id);
create index if not exists subscriptions_user_id_idx on public.subscriptions(user_id);
create index if not exists consent_records_user_id_created_at_idx on public.consent_records(user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.cvs enable row level security;
alter table public.job_scans enable row level security;
alter table public.usage_events enable row level security;
alter table public.subscriptions enable row level security;
alter table public.consent_records enable row level security;

revoke all on public.profiles from anon, public;
revoke all on public.cvs from anon, public;
revoke all on public.job_scans from anon, public;
revoke all on public.usage_events from anon, public;
revoke all on public.subscriptions from anon, public;
revoke all on public.consent_records from anon, public;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.cvs to authenticated;
grant select, insert, update, delete on public.job_scans to authenticated;
grant select, insert, delete on public.usage_events to authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, delete on public.consent_records to authenticated;

-- The service_role database role is for trusted server-side code only, such as
-- future Stripe webhook handlers or admin maintenance scripts. Never expose
-- SUPABASE_SERVICE_ROLE_KEY to frontend or Chrome extension code.
grant all on public.profiles to service_role;
grant all on public.cvs to service_role;
grant all on public.job_scans to service_role;
grant all on public.usage_events to service_role;
grant all on public.subscriptions to service_role;
grant all on public.consent_records to service_role;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
on public.profiles
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "profiles_select_own" on public.profiles is 'Authenticated users can read only their own profile row.';

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles
for insert
to authenticated
with check (auth.uid() = user_id);
comment on policy "profiles_insert_own" on public.profiles is 'Authenticated users can create only a profile row linked to their own auth user id.';

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
comment on policy "profiles_update_own" on public.profiles is 'Authenticated users can update only their own profile row and cannot reassign it to another user.';

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
on public.profiles
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "profiles_delete_own" on public.profiles is 'Authenticated users can delete only their own profile row.';

drop policy if exists "cvs_select_own" on public.cvs;
create policy "cvs_select_own"
on public.cvs
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "cvs_select_own" on public.cvs is 'Authenticated users can read only their own encrypted CV records.';

drop policy if exists "cvs_insert_own" on public.cvs;
create policy "cvs_insert_own"
on public.cvs
for insert
to authenticated
with check (auth.uid() = user_id);
comment on policy "cvs_insert_own" on public.cvs is 'Authenticated users can create encrypted CV records only for themselves.';

drop policy if exists "cvs_update_own" on public.cvs;
create policy "cvs_update_own"
on public.cvs
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
comment on policy "cvs_update_own" on public.cvs is 'Authenticated users can update only their own encrypted CV records.';

drop policy if exists "cvs_delete_own" on public.cvs;
create policy "cvs_delete_own"
on public.cvs
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "cvs_delete_own" on public.cvs is 'Authenticated users can delete only their own encrypted CV records.';

drop policy if exists "job_scans_select_own" on public.job_scans;
create policy "job_scans_select_own"
on public.job_scans
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "job_scans_select_own" on public.job_scans is 'Authenticated users can read only their own job scan history.';

drop policy if exists "job_scans_insert_own" on public.job_scans;
create policy "job_scans_insert_own"
on public.job_scans
for insert
to authenticated
with check (auth.uid() = user_id);
comment on policy "job_scans_insert_own" on public.job_scans is 'Authenticated users can create job scan rows only for themselves.';

drop policy if exists "job_scans_update_own" on public.job_scans;
create policy "job_scans_update_own"
on public.job_scans
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
comment on policy "job_scans_update_own" on public.job_scans is 'Authenticated users can update only their own job scan rows.';

drop policy if exists "job_scans_delete_own" on public.job_scans;
create policy "job_scans_delete_own"
on public.job_scans
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "job_scans_delete_own" on public.job_scans is 'Authenticated users can delete only their own job scan rows.';

drop policy if exists "usage_events_select_own" on public.usage_events;
create policy "usage_events_select_own"
on public.usage_events
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "usage_events_select_own" on public.usage_events is 'Authenticated users can read only their own usage events.';

drop policy if exists "usage_events_insert_own" on public.usage_events;
create policy "usage_events_insert_own"
on public.usage_events
for insert
to authenticated
with check (
  auth.uid() = user_id
  and (
    scan_id is null
    or exists (
      select 1
      from public.job_scans
      where job_scans.id = usage_events.scan_id
        and job_scans.user_id = auth.uid()
    )
  )
);
comment on policy "usage_events_insert_own" on public.usage_events is 'Authenticated users can create usage events only for themselves and only link to their own scans.';

drop policy if exists "usage_events_delete_own" on public.usage_events;
create policy "usage_events_delete_own"
on public.usage_events
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "usage_events_delete_own" on public.usage_events is 'Authenticated users can delete only their own usage events for privacy deletion flows.';

drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own"
on public.subscriptions
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "subscriptions_select_own" on public.subscriptions is 'Authenticated users can read only their own subscription state. No authenticated write policy is created; webhook/server updates must use trusted server-side code.';

drop policy if exists "consent_records_select_own" on public.consent_records;
create policy "consent_records_select_own"
on public.consent_records
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "consent_records_select_own" on public.consent_records is 'Authenticated users can read only their own consent records.';

drop policy if exists "consent_records_insert_own" on public.consent_records;
create policy "consent_records_insert_own"
on public.consent_records
for insert
to authenticated
with check (auth.uid() = user_id);
comment on policy "consent_records_insert_own" on public.consent_records is 'Authenticated users can record consent only for themselves.';

drop policy if exists "consent_records_delete_own" on public.consent_records;
create policy "consent_records_delete_own"
on public.consent_records
for delete
to authenticated
using (auth.uid() = user_id);
comment on policy "consent_records_delete_own" on public.consent_records is 'Authenticated users can delete only their own consent records for privacy deletion flows.';

-- Manual two-user RLS test checklist:
-- 1. Create User A and User B in Supabase Auth.
-- 2. Sign in as User A and insert one row in each table with user_id = auth.uid().
-- 3. Sign in as User B and run SELECT queries against each table; User A rows must not appear.
-- 4. As User B, attempt UPDATE and DELETE using User A row ids; zero rows should be affected or RLS should reject the request.
-- 5. As User B, attempt to INSERT a row with User A's user_id; RLS must reject it.
-- 6. As User B, attempt to INSERT a usage_events row referencing User A's scan_id; RLS must reject it.
-- 7. Confirm unauthenticated/anon requests cannot SELECT, INSERT, UPDATE, or DELETE any rows.
