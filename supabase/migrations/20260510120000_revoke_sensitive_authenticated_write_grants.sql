-- Revoke lingering authenticated write grants on protected accounting,
-- billing, and beta entitlement tables.
--
-- These tables are allowed to be read by their owner through RLS where
-- appropriate, but all writes must be owned by trusted backend/service-role
-- code. This migration is intentionally non-destructive and preserves SELECT
-- for authenticated users plus full service_role access.

revoke insert, update, delete, truncate on public.scan_credit_events from authenticated;
revoke insert, update, delete, truncate on public.subscriptions from authenticated;
revoke insert, update, delete, truncate on public.beta_access from authenticated;
revoke insert, update, delete, truncate on public.beta_trials from authenticated;

revoke all on public.scan_credit_events from anon, public;
revoke all on public.subscriptions from anon, public;
revoke all on public.beta_access from anon, public;
revoke all on public.beta_trials from anon, public;

grant select on public.scan_credit_events to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.beta_access to authenticated;
grant select on public.beta_trials to authenticated;

grant all on public.scan_credit_events to service_role;
grant all on public.subscriptions to service_role;
grant all on public.beta_access to service_role;
grant all on public.beta_trials to service_role;
