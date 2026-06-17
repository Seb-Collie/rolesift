-- Reconcile the out-of-band Application Playbook table with the intended
-- service-role write boundary before repairing its migration history.

begin;

alter table public.application_playbook_steps enable row level security;

revoke all on public.application_playbook_steps from anon, public;
revoke insert, update, delete, truncate
on public.application_playbook_steps
from authenticated;

grant select on public.application_playbook_steps to authenticated;
grant all on public.application_playbook_steps to service_role;

commit;
