-- Atomic, service-only billing holds survive delayed Stripe webhook updates.
alter table public.subscriptions
  add column if not exists billing_review_required boolean not null default false;

create or replace function public.sync_stripe_subscription_entitlement_v2(
  target_user_id uuid,
  target_stripe_customer_id text,
  target_stripe_subscription_id text,
  target_status text,
  target_stored_plan text,
  target_access_plan text,
  target_current_period_end timestamptz default null,
  target_billing_review_required boolean default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  review_required boolean;
  effective_plan text;
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;
  if target_stored_plan is null or target_stored_plan not in ('free', 'starter', 'plus', 'pro') then
    raise exception 'target_stored_plan is invalid';
  end if;
  if target_access_plan is null or target_access_plan not in ('free', 'starter', 'plus', 'pro') then
    raise exception 'target_access_plan is invalid';
  end if;

  insert into public.subscriptions (
    user_id,
    stripe_customer_id,
    stripe_subscription_id,
    status,
    plan,
    current_period_end,
    billing_review_required
  ) values (
    target_user_id,
    nullif(left(btrim(coalesce(target_stripe_customer_id, '')), 160), ''),
    nullif(left(btrim(coalesce(target_stripe_subscription_id, '')), 160), ''),
    left(btrim(coalesce(target_status, '')), 40),
    target_stored_plan,
    target_current_period_end,
    coalesce(target_billing_review_required, false)
  )
  on conflict (user_id) do update
  set stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      status = excluded.status,
      plan = excluded.plan,
      current_period_end = excluded.current_period_end,
      billing_review_required = coalesce(target_billing_review_required, subscriptions.billing_review_required),
      updated_at = now()
  returning billing_review_required into review_required;

  effective_plan := case when review_required then 'free' else target_access_plan end;

  insert into public.profiles (user_id, plan)
  values (target_user_id, effective_plan)
  on conflict (user_id) do update
  set plan = excluded.plan,
      updated_at = now();
  return effective_plan;
end;
$$;

-- Keep old deployed callers compatible while preserving an existing review hold.
create or replace function public.sync_stripe_subscription_entitlement(
  target_user_id uuid, target_stripe_customer_id text,
  target_stripe_subscription_id text, target_status text,
  target_stored_plan text, target_access_plan text,
  target_current_period_end timestamptz default null
)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform public.sync_stripe_subscription_entitlement_v2(
    target_user_id, target_stripe_customer_id, target_stripe_subscription_id,
    target_status, target_stored_plan, target_access_plan,
    target_current_period_end, null
  );
end;
$$;

revoke all on function public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean) from public, anon, authenticated;
grant execute on function public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean) to service_role;
comment on column public.subscriptions.billing_review_required is
  'Paid access hold independent of Stripe status. Webhooks preserve it; verified reconciliation may clear it.';
