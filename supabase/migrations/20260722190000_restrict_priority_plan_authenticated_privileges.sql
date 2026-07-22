-- Normalize Priority Plan table grants after production schema drift left the
-- authenticated role with REFERENCES and TRIGGER privileges. User writes stay
-- brokered by the trusted RoleSift backend; authenticated clients retain only
-- owner-scoped reads through the existing RLS policies.

begin;

revoke all privileges on table
  public.priority_plan_settings,
  public.priority_plan_roles,
  public.priority_plan_events
from authenticated;

grant select on table
  public.priority_plan_settings,
  public.priority_plan_roles,
  public.priority_plan_events
to authenticated;

commit;
