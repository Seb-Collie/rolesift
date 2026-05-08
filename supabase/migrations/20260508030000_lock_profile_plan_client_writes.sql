-- Lock client-side writes to billing-sensitive profile fields.
--
-- Before this migration, authenticated users could update their own
-- public.profiles row, including the plan column, through the Supabase REST
-- API. Stripe/webhook and trusted admin flows must remain the only writers for
-- plan/subscription state. User-owned profile preference writes remain allowed
-- through column-level privileges plus the existing owner RLS policy.

revoke insert, update on public.profiles from authenticated;

grant insert (
  user_id,
  email,
  display_name,
  target_roles,
  target_salary,
  location,
  remote_preference,
  contract_preference,
  skills,
  dealbreakers,
  career_goals
) on public.profiles to authenticated;

grant update (
  email,
  display_name,
  target_roles,
  target_salary,
  location,
  remote_preference,
  contract_preference,
  skills,
  dealbreakers,
  career_goals
) on public.profiles to authenticated;

grant all on public.profiles to service_role;

comment on column public.profiles.plan is
  'Billing-sensitive RoleSift plan key. Authenticated clients must not write this column directly; Stripe/webhook and trusted service-role code own plan changes.';

-- Manual verification:
-- 1. As an authenticated user, inserting a profile with user_id/email only should succeed.
-- 2. As an authenticated user, updating display_name or other preference columns should succeed.
-- 3. As an authenticated user, inserting or updating public.profiles.plan should fail.
-- 4. Stripe webhook/service-role plan updates should still succeed.
