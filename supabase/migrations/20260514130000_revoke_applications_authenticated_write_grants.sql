-- Revoke direct authenticated writes on the private Applications tracker.
--
-- Application writes are routed through the trusted backend, which derives
-- user_id from the authenticated session and verifies scan ownership before
-- using the service role. Authenticated users keep owner-scoped SELECT access
-- through RLS, but INSERT/UPDATE/DELETE/TRUNCATE table grants are removed.

revoke insert, update, delete, truncate on public.applications from authenticated;

revoke all on public.applications from anon, public;

grant select on public.applications to authenticated;
grant all on public.applications to service_role;
