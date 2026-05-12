revoke insert, update, delete, truncate
on public.invite_code_redemptions
from authenticated;

grant select
on public.invite_code_redemptions
to authenticated;

grant all
on public.invite_code_redemptions
to service_role;
