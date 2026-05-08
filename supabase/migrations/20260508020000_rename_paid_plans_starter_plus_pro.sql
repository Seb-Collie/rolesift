-- Rename paid RoleSift plan keys to Starter / Plus / Pro.
--
-- Old public paid keys:
--   starter -> starter
--   pro     -> plus
--   sprint  -> pro
--
-- New allowed public profile/subscription keys:
--   free, starter, plus, pro, beta_pro
--
-- Run this before enabling new checkout writes so existing old `pro` rows are
-- intentionally migrated to `plus` once, and old `sprint` rows become `pro`.

begin;

alter table if exists public.profiles
  drop constraint if exists profiles_plan_allowed_check;
alter table if exists public.profiles
  drop constraint if exists profiles_plan_check;
alter table if exists public.subscriptions
  drop constraint if exists subscriptions_plan_allowed_check;
alter table if exists public.subscriptions
  drop constraint if exists subscriptions_plan_check;

update public.profiles
set plan = case
  when lower(plan) = 'sprint' then 'pro'
  when lower(plan) = 'pro' then 'plus'
  when plan is null or trim(plan) = '' then 'free'
  else lower(plan)
end
where plan is null
   or trim(plan) = ''
   or lower(plan) in ('sprint', 'pro', 'plus', 'starter', 'free', 'beta_pro');

update public.subscriptions
set plan = case
  when lower(plan) = 'sprint' then 'pro'
  when lower(plan) = 'pro' then 'plus'
  when plan is null or trim(plan) = '' then 'free'
  else lower(plan)
end
where plan is null
   or trim(plan) = ''
   or lower(plan) in ('sprint', 'pro', 'plus', 'starter', 'free', 'beta_pro');

alter table public.profiles
  alter column plan set default 'free';

alter table public.subscriptions
  alter column plan set default 'free';

alter table public.profiles
  add constraint profiles_plan_allowed_check
  check (plan is null or plan in ('free', 'starter', 'plus', 'pro', 'beta_pro'));

alter table public.subscriptions
  add constraint subscriptions_plan_allowed_check
  check (plan is null or plan in ('free', 'starter', 'plus', 'pro', 'beta_pro'));

comment on constraint profiles_plan_allowed_check on public.profiles is
  'Allowed RoleSift profile plan keys after Starter/Plus/Pro rename.';

comment on constraint subscriptions_plan_allowed_check on public.subscriptions is
  'Allowed RoleSift subscription plan keys after Starter/Plus/Pro rename.';

commit;
