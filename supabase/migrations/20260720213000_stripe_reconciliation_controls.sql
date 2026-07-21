-- Service-only controls for independent Stripe reconciliation.
-- Stores privacy-safe identifiers and lifecycle metadata only; never payment
-- methods, card details, signatures, email addresses, or Stripe API payloads.

create table if not exists public.stripe_reconciliation_leases (
  lock_key text primary key,
  owner_token uuid not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.stripe_reconciliation_audit (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  mode text not null check (mode in ('dry-run', 'apply')),
  scope text not null check (scope in ('user', 'customer', 'all')),
  operator_id text not null,
  user_id uuid,
  stripe_customer_id text,
  stripe_subscription_id text,
  discrepancy_type text not null,
  current_status text,
  proposed_action text not null,
  applied_action text,
  result text not null default 'proposed',
  error_code text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists stripe_reconciliation_audit_run_idx
  on public.stripe_reconciliation_audit (run_id, created_at);

create index if not exists stripe_reconciliation_audit_result_idx
  on public.stripe_reconciliation_audit (result, created_at desc);

create index if not exists stripe_reconciliation_audit_user_idx
  on public.stripe_reconciliation_audit (user_id, created_at desc)
  where user_id is not null;

alter table public.stripe_reconciliation_leases enable row level security;
alter table public.stripe_reconciliation_audit enable row level security;

revoke all on public.stripe_reconciliation_leases from public, anon, authenticated;
revoke all on public.stripe_reconciliation_audit from public, anon, authenticated;
grant all on public.stripe_reconciliation_leases to service_role;
grant all on public.stripe_reconciliation_audit to service_role;

create or replace function public.claim_stripe_reconciliation_lease(
  target_lock_key text,
  target_owner_token uuid,
  target_lease_seconds integer default 900
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_count integer := 0;
  normalized_lock_key text := left(nullif(btrim(target_lock_key), ''), 120);
  normalized_lease_seconds integer := greatest(60, least(coalesce(target_lease_seconds, 900), 3600));
begin
  if normalized_lock_key is null or target_owner_token is null then
    return false;
  end if;

  insert into public.stripe_reconciliation_leases (
    lock_key,
    owner_token,
    acquired_at,
    expires_at
  ) values (
    normalized_lock_key,
    target_owner_token,
    now(),
    now() + make_interval(secs => normalized_lease_seconds)
  )
  on conflict (lock_key) do update
  set owner_token = excluded.owner_token,
      acquired_at = excluded.acquired_at,
      expires_at = excluded.expires_at
  where public.stripe_reconciliation_leases.expires_at <= now()
     or public.stripe_reconciliation_leases.owner_token = excluded.owner_token;

  get diagnostics claimed_count = row_count;
  return claimed_count = 1;
end;
$$;

create or replace function public.release_stripe_reconciliation_lease(
  target_lock_key text,
  target_owner_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  released_count integer := 0;
begin
  delete from public.stripe_reconciliation_leases
  where lock_key = left(nullif(btrim(target_lock_key), ''), 120)
    and owner_token = target_owner_token;
  get diagnostics released_count = row_count;
  return released_count = 1;
end;
$$;

create or replace function public.sync_stripe_subscription_entitlement(
  target_user_id uuid,
  target_stripe_customer_id text,
  target_stripe_subscription_id text,
  target_status text,
  target_stored_plan text,
  target_access_plan text,
  target_current_period_end timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;
  if target_stored_plan not in ('free', 'starter', 'plus', 'pro') then
    raise exception 'target_stored_plan is invalid';
  end if;
  if target_access_plan not in ('free', 'starter', 'plus', 'pro') then
    raise exception 'target_access_plan is invalid';
  end if;

  insert into public.subscriptions (
    user_id,
    stripe_customer_id,
    stripe_subscription_id,
    status,
    plan,
    current_period_end
  ) values (
    target_user_id,
    nullif(left(btrim(coalesce(target_stripe_customer_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_subscription_id, '')), 160), ''),
    left(btrim(coalesce(target_status, '')), 40),
    target_stored_plan,
    target_current_period_end
  )
  on conflict (user_id) do update
  set stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      status = excluded.status,
      plan = excluded.plan,
      current_period_end = excluded.current_period_end,
      updated_at = now();

  insert into public.profiles (user_id, plan)
  values (target_user_id, target_access_plan)
  on conflict (user_id) do update
  set plan = excluded.plan,
      updated_at = now();
end;
$$;

revoke all on function public.claim_stripe_reconciliation_lease(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_stripe_reconciliation_lease(text, uuid) from public, anon, authenticated;
revoke all on function public.sync_stripe_subscription_entitlement(uuid, text, text, text, text, text, timestamptz) from public, anon, authenticated;

grant execute on function public.claim_stripe_reconciliation_lease(text, uuid, integer) to service_role;
grant execute on function public.release_stripe_reconciliation_lease(text, uuid) to service_role;
grant execute on function public.sync_stripe_subscription_entitlement(uuid, text, text, text, text, text, timestamptz) to service_role;

comment on table public.stripe_reconciliation_audit is
  'Service-only privacy-safe Stripe reconciliation decisions and outcomes. No payment data or customer email addresses.';
comment on function public.sync_stripe_subscription_entitlement(uuid, text, text, text, text, text, timestamptz) is
  'Atomically synchronizes the Stripe subscription record and effective profile entitlement. Service role only.';
