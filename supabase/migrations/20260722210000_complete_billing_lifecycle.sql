-- Complete RoleSift beta-to-paid billing persistence and least-privilege rules.
-- This migration is additive: existing subscriptions and credit balances are
-- preserved. Paid invoice grants are recorded separately from beta/admin grant
-- rows in scan_credit_events.

begin;

alter table public.subscriptions
  add column if not exists stripe_price_id text,
  add column if not exists current_period_start timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists last_paid_invoice_id text,
  add column if not exists last_payment_failed_at timestamptz,
  add column if not exists beta_migration_policy text not null default 'preserve',
  add column if not exists beta_migration_status text not null default 'not_applicable';

alter table public.subscriptions
  drop constraint if exists subscriptions_beta_migration_policy_check;
alter table public.subscriptions
  add constraint subscriptions_beta_migration_policy_check
  check (beta_migration_policy in ('preserve', 'manual_review'));

alter table public.subscriptions
  drop constraint if exists subscriptions_beta_migration_status_check;
alter table public.subscriptions
  add constraint subscriptions_beta_migration_status_check
  check (beta_migration_status in ('not_applicable', 'preserved', 'review_required'));

create index if not exists subscriptions_stripe_customer_idx
  on public.subscriptions(stripe_customer_id)
  where stripe_customer_id is not null;

create index if not exists subscriptions_stripe_subscription_idx
  on public.subscriptions(stripe_subscription_id)
  where stripe_subscription_id is not null;

create table if not exists public.billing_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  event_type text not null
    check (event_type in ('invoice_paid', 'refund_review', 'dispute_review')),
  stripe_event_id text,
  stripe_invoice_id text,
  stripe_customer_id text,
  stripe_subscription_id text,
  stripe_price_id text,
  plan text not null check (plan in ('starter', 'plus', 'pro')),
  credits_granted integer not null default 0 check (credits_granted >= 0),
  credit_window text not null default 'week' check (credit_window in ('week')),
  period_start timestamptz,
  period_end timestamptz,
  beta_migration_policy text not null default 'preserve'
    check (beta_migration_policy in ('preserve', 'manual_review')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists billing_credit_ledger_invoice_paid_uidx
  on public.billing_credit_ledger(stripe_invoice_id)
  where event_type = 'invoice_paid' and stripe_invoice_id is not null;

create unique index if not exists billing_credit_ledger_stripe_event_uidx
  on public.billing_credit_ledger(stripe_event_id)
  where stripe_event_id is not null;

create index if not exists billing_credit_ledger_user_created_idx
  on public.billing_credit_ledger(user_id, created_at desc);

alter table public.billing_credit_ledger enable row level security;
revoke all on public.billing_credit_ledger from public, anon, authenticated;
grant select on public.billing_credit_ledger to authenticated;
grant all on public.billing_credit_ledger to service_role;

drop policy if exists billing_credit_ledger_select_own on public.billing_credit_ledger;
create policy billing_credit_ledger_select_own
on public.billing_credit_ledger
for select
to authenticated
using (auth.uid() = user_id);

create or replace function public.reject_billing_credit_ledger_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'BILLING_CREDIT_LEDGER_IMMUTABLE';
end;
$$;

drop trigger if exists reject_billing_credit_ledger_update on public.billing_credit_ledger;
create trigger reject_billing_credit_ledger_update
before update or delete on public.billing_credit_ledger
for each row execute function public.reject_billing_credit_ledger_mutation();

revoke all on function public.reject_billing_credit_ledger_mutation()
from public, anon, authenticated;

create or replace function public.sync_stripe_subscription_state(
  target_user_id uuid,
  target_stripe_customer_id text,
  target_stripe_subscription_id text,
  target_stripe_price_id text,
  target_status text,
  target_stored_plan text,
  target_access_plan text,
  target_current_period_start timestamptz default null,
  target_current_period_end timestamptz default null,
  target_cancel_at_period_end boolean default false,
  target_last_paid_invoice_id text default null,
  target_payment_failed_at timestamptz default null,
  target_beta_migration_policy text default 'preserve'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_policy text := lower(coalesce(target_beta_migration_policy, 'preserve'));
  migration_status text;
begin
  if target_user_id is null then raise exception 'BILLING_USER_REQUIRED'; end if;
  if target_stored_plan not in ('free', 'starter', 'plus', 'pro') then raise exception 'BILLING_STORED_PLAN_INVALID'; end if;
  if target_access_plan not in ('free', 'starter', 'plus', 'pro') then raise exception 'BILLING_ACCESS_PLAN_INVALID'; end if;
  if normalized_policy not in ('preserve', 'manual_review') then normalized_policy := 'preserve'; end if;

  migration_status := case
    when target_access_plan = 'free' then 'not_applicable'
    when normalized_policy = 'manual_review' then 'review_required'
    else 'preserved'
  end;

  insert into public.subscriptions (
    user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
    status, plan, current_period_start, current_period_end,
    cancel_at_period_end, last_paid_invoice_id, last_payment_failed_at,
    beta_migration_policy, beta_migration_status
  ) values (
    target_user_id,
    nullif(left(btrim(coalesce(target_stripe_customer_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_subscription_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_price_id, '')), 160), ''),
    left(btrim(coalesce(target_status, '')), 40),
    target_stored_plan,
    target_current_period_start,
    target_current_period_end,
    coalesce(target_cancel_at_period_end, false),
    nullif(left(btrim(coalesce(target_last_paid_invoice_id, '')), 160), ''),
    target_payment_failed_at,
    normalized_policy,
    migration_status
  )
  on conflict (user_id) do update
  set stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      stripe_price_id = excluded.stripe_price_id,
      status = excluded.status,
      plan = excluded.plan,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      last_paid_invoice_id = coalesce(excluded.last_paid_invoice_id, public.subscriptions.last_paid_invoice_id),
      last_payment_failed_at = coalesce(excluded.last_payment_failed_at, public.subscriptions.last_payment_failed_at),
      beta_migration_policy = excluded.beta_migration_policy,
      beta_migration_status = excluded.beta_migration_status,
      updated_at = now();

  insert into public.profiles(user_id, plan)
  values (target_user_id, target_access_plan)
  on conflict (user_id) do update
  set plan = excluded.plan,
      updated_at = now();
end;
$$;

create or replace function public.apply_stripe_invoice_payment(
  target_user_id uuid,
  target_stripe_event_id text,
  target_stripe_invoice_id text,
  target_stripe_customer_id text,
  target_stripe_subscription_id text,
  target_stripe_price_id text,
  target_status text,
  target_stored_plan text,
  target_access_plan text,
  target_invoice_plan text,
  target_credits_granted integer,
  target_current_period_start timestamptz default null,
  target_current_period_end timestamptz default null,
  target_cancel_at_period_end boolean default false,
  target_beta_migration_policy text default 'preserve'
)
returns table (grant_inserted boolean, ledger_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  inserted_id uuid;
  normalized_policy text := lower(coalesce(target_beta_migration_policy, 'preserve'));
begin
  if target_stripe_invoice_id is null or btrim(target_stripe_invoice_id) = '' then
    raise exception 'BILLING_INVOICE_REQUIRED';
  end if;
  if target_credits_granted is null or target_credits_granted <= 0 then
    raise exception 'BILLING_CREDIT_GRANT_INVALID';
  end if;
  if target_stored_plan not in ('starter', 'plus', 'pro') then
    raise exception 'BILLING_PAID_PLAN_INVALID';
  end if;
  if target_invoice_plan not in ('starter', 'plus', 'pro') then
    raise exception 'BILLING_INVOICE_PLAN_INVALID';
  end if;
  if normalized_policy not in ('preserve', 'manual_review') then normalized_policy := 'preserve'; end if;

  perform public.sync_stripe_subscription_state(
    target_user_id,
    target_stripe_customer_id,
    target_stripe_subscription_id,
    target_stripe_price_id,
    target_status,
    target_stored_plan,
    target_access_plan,
    target_current_period_start,
    target_current_period_end,
    target_cancel_at_period_end,
    target_stripe_invoice_id,
    null,
    normalized_policy
  );

  insert into public.billing_credit_ledger (
    user_id, event_type, stripe_event_id, stripe_invoice_id,
    stripe_customer_id, stripe_subscription_id, stripe_price_id,
    plan, credits_granted, credit_window, period_start, period_end,
    beta_migration_policy, metadata
  ) values (
    target_user_id, 'invoice_paid', nullif(left(btrim(coalesce(target_stripe_event_id, '')), 160), ''),
    left(btrim(target_stripe_invoice_id), 160),
    nullif(left(btrim(coalesce(target_stripe_customer_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_subscription_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_price_id, '')), 160), ''),
    target_invoice_plan, target_credits_granted, 'week',
    target_current_period_start, target_current_period_end,
    normalized_policy,
    jsonb_build_object('allowance_policy', 'active_subscription_weekly')
  )
  on conflict (stripe_invoice_id) where event_type = 'invoice_paid' and stripe_invoice_id is not null
  do nothing
  returning id into inserted_id;

  grant_inserted := inserted_id is not null;
  ledger_id := coalesce(
    inserted_id,
    (select id from public.billing_credit_ledger
     where event_type = 'invoice_paid' and stripe_invoice_id = left(btrim(target_stripe_invoice_id), 160)
     limit 1)
  );
  return next;
end;
$$;

create or replace function public.record_stripe_billing_review(
  target_user_id uuid,
  target_event_type text,
  target_stripe_event_id text,
  target_stripe_invoice_id text,
  target_stripe_customer_id text,
  target_stripe_subscription_id text,
  target_stripe_price_id text,
  target_plan text,
  target_beta_migration_policy text default 'preserve'
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  inserted_id uuid;
  normalized_event_type text := lower(coalesce(target_event_type, 'refund_review'));
begin
  if normalized_event_type not in ('refund_review', 'dispute_review') then
    raise exception 'BILLING_REVIEW_TYPE_INVALID';
  end if;
  perform public.sync_stripe_subscription_state(
    target_user_id, target_stripe_customer_id, target_stripe_subscription_id,
    target_stripe_price_id, normalized_event_type, target_plan, 'free',
    null, null, false, null, null, target_beta_migration_policy
  );
  insert into public.billing_credit_ledger (
    user_id, event_type, stripe_event_id, stripe_invoice_id,
    stripe_customer_id, stripe_subscription_id, stripe_price_id,
    plan, credits_granted, beta_migration_policy,
    metadata
  ) values (
    target_user_id, normalized_event_type,
    nullif(left(btrim(coalesce(target_stripe_event_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_invoice_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_customer_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_subscription_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_price_id, '')), 160), ''),
    target_plan, 0, target_beta_migration_policy,
    jsonb_build_object('action', 'manual_review_access_revoked')
  )
  on conflict (stripe_event_id) where stripe_event_id is not null do nothing
  returning id into inserted_id;
  return inserted_id is not null;
end;
$$;

revoke all on function public.sync_stripe_subscription_state(uuid, text, text, text, text, text, text, timestamptz, timestamptz, boolean, text, timestamptz, text)
from public, anon, authenticated;
revoke all on function public.apply_stripe_invoice_payment(uuid, text, text, text, text, text, text, text, text, text, integer, timestamptz, timestamptz, boolean, text)
from public, anon, authenticated;
revoke all on function public.record_stripe_billing_review(uuid, text, text, text, text, text, text, text, text)
from public, anon, authenticated;

grant execute on function public.sync_stripe_subscription_state(uuid, text, text, text, text, text, text, timestamptz, timestamptz, boolean, text, timestamptz, text)
to service_role;
grant execute on function public.apply_stripe_invoice_payment(uuid, text, text, text, text, text, text, text, text, text, integer, timestamptz, timestamptz, boolean, text)
to service_role;
grant execute on function public.record_stripe_billing_review(uuid, text, text, text, text, text, text, text, text)
to service_role;

-- New beta redemptions require a confirmed auth account and one redemption
-- total per user. Existing historical rows are preserved; the advisory lock
-- makes concurrent attempts across different codes exact.
create or replace function public.enforce_verified_single_invite_redemption()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  verified boolean;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)::bigint);
  select email_confirmed_at is not null
  into verified
  from auth.users
  where id = new.user_id;

  if coalesce(verified, false) is not true then
    raise exception 'INVITE_ACCOUNT_NOT_VERIFIED';
  end if;
  if exists (
    select 1 from public.invite_code_redemptions existing
    where existing.user_id = new.user_id
  ) then
    raise exception 'INVITE_ACCOUNT_ALREADY_REDEEMED';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_verified_single_invite_redemption on public.invite_code_redemptions;
create trigger enforce_verified_single_invite_redemption
before insert on public.invite_code_redemptions
for each row execute function public.enforce_verified_single_invite_redemption();

revoke all on function public.enforce_verified_single_invite_redemption()
from public, anon, authenticated;

comment on table public.billing_credit_ledger is
  'Immutable audit ledger for paid recurring credit grants and refund/dispute review events. Beta/admin grants remain in scan_credit_events.';
comment on column public.billing_credit_ledger.credits_granted is
  'The server-owned recurring allowance recorded once for the paid Stripe invoice; weekly spending remains atomically enforced by scan_credit_events.';

commit;
