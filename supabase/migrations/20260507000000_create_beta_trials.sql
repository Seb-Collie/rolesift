-- RoleSift Beta Pro Trial access.
--
-- Beta trials are intentionally stored outside public.profiles because profile
-- rows are user-editable under existing RLS. This table is managed only by
-- trusted service-role scripts/API code, while users can read their own status.

create table if not exists public.beta_trials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text,
  status text not null default 'active' check (status in ('active', 'expired', 'revoked')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  activated_by text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.beta_trials is 'Service-managed RoleSift beta trial state. Does not create or imply a Stripe subscription.';
comment on column public.beta_trials.status is 'active, expired, or revoked. Expiry is enforced server-side even if this value has not yet been updated.';
comment on column public.beta_trials.expires_at is 'Hard beta expiry. Trial credits must not renew beyond this timestamp.';

drop trigger if exists set_beta_trials_updated_at on public.beta_trials;
create trigger set_beta_trials_updated_at
before update on public.beta_trials
for each row execute function public.set_rolesift_updated_at();

create index if not exists beta_trials_status_expires_idx
on public.beta_trials(status, expires_at);

create index if not exists beta_trials_email_idx
on public.beta_trials(email);

alter table public.beta_trials enable row level security;

revoke all on public.beta_trials from anon, public;
grant select on public.beta_trials to authenticated;
grant all on public.beta_trials to service_role;

drop policy if exists "beta_trials_select_own" on public.beta_trials;
create policy "beta_trials_select_own"
on public.beta_trials
for select
to authenticated
using (auth.uid() = user_id);
comment on policy "beta_trials_select_own" on public.beta_trials is 'Authenticated users can read only their own beta trial status.';

drop policy if exists "beta_trials_insert_own" on public.beta_trials;
drop policy if exists "beta_trials_update_own" on public.beta_trials;
drop policy if exists "beta_trials_delete_own" on public.beta_trials;
