-- RoleSift invite/beta code credit grants.
--
-- Codes are created only by trusted service-role/admin tooling. Redemption is
-- handled by a service-role-only RPC so the code row, redemption row, and
-- credit ledger grant are updated atomically.

create table if not exists public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  credits_granted integer not null check (credits_granted > 0 and credits_granted <= 100000),
  max_redemptions integer not null check (max_redemptions > 0),
  current_redemptions integer not null default 0 check (current_redemptions >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  reason text not null default 'invite_code_grant',
  campaign text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invite_codes_code_format_chk check (code = upper(code) and code ~ '^[A-Z0-9][A-Z0-9_-]{2,63}$'),
  constraint invite_codes_redemption_count_chk check (current_redemptions <= max_redemptions)
);

create table if not exists public.invite_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.invite_codes(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  credits_granted integer not null check (credits_granted > 0),
  redeemed_at timestamptz not null default now(),
  reason text not null default 'invite_code_grant',
  campaign text,
  credit_event_id uuid references public.scan_credit_events(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invite_code_redemptions_code_user_uidx unique (code_id, user_id)
);

comment on table public.invite_codes is 'Admin-created RoleSift invite/beta/promo codes. Do not expose this table to client code.';
comment on table public.invite_code_redemptions is 'Per-user invite code redemption audit rows linked to credit ledger grants.';
comment on column public.invite_code_redemptions.credit_event_id is 'Associated positive scan_credit_events row granting credits from this code.';

drop trigger if exists set_invite_codes_updated_at on public.invite_codes;
create trigger set_invite_codes_updated_at
before update on public.invite_codes
for each row execute function public.set_rolesift_updated_at();

create index if not exists invite_codes_active_expires_idx
on public.invite_codes(is_active, expires_at);

create index if not exists invite_code_redemptions_user_redeemed_idx
on public.invite_code_redemptions(user_id, redeemed_at desc);

create index if not exists invite_code_redemptions_code_redeemed_idx
on public.invite_code_redemptions(code_id, redeemed_at desc);

alter table public.invite_codes enable row level security;
alter table public.invite_code_redemptions enable row level security;

revoke all on public.invite_codes from anon, authenticated, public;
revoke all on public.invite_code_redemptions from anon, public;
grant select on public.invite_code_redemptions to authenticated;
grant all on public.invite_codes to service_role;
grant all on public.invite_code_redemptions to service_role;

drop policy if exists "invite_code_redemptions_select_own" on public.invite_code_redemptions;
create policy "invite_code_redemptions_select_own"
on public.invite_code_redemptions
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "invite_codes_select_none" on public.invite_codes;
drop policy if exists "invite_codes_insert_none" on public.invite_codes;
drop policy if exists "invite_codes_update_none" on public.invite_codes;
drop policy if exists "invite_codes_delete_none" on public.invite_codes;

create or replace function public.redeem_invite_code(
  target_user_id uuid,
  target_code text
)
returns table (
  ok boolean,
  status text,
  credits_granted integer,
  redemption_id uuid,
  credit_event_id uuid
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_code text;
  code_row public.invite_codes%rowtype;
  existing_redemption public.invite_code_redemptions%rowtype;
  inserted_credit_event_id uuid;
  inserted_redemption_id uuid;
begin
  if target_user_id is null then
    raise exception 'INVITE_USER_REQUIRED';
  end if;

  normalized_code := upper(regexp_replace(trim(coalesce(target_code, '')), '\s+', '', 'g'));
  if normalized_code = '' or normalized_code !~ '^[A-Z0-9][A-Z0-9_-]{2,63}$' then
    ok := false;
    status := 'invalid';
    credits_granted := 0;
    redemption_id := null;
    credit_event_id := null;
    return next;
    return;
  end if;

  select *
  into code_row
  from public.invite_codes
  where code = normalized_code
  for update;

  if not found then
    ok := false;
    status := 'invalid';
    credits_granted := 0;
    redemption_id := null;
    credit_event_id := null;
    return next;
    return;
  end if;

  select *
  into existing_redemption
  from public.invite_code_redemptions
  where code_id = code_row.id
    and user_id = target_user_id
  limit 1;

  if found then
    ok := false;
    status := 'already_redeemed';
    credits_granted := 0;
    redemption_id := existing_redemption.id;
    credit_event_id := existing_redemption.credit_event_id;
    return next;
    return;
  end if;

  if not code_row.is_active then
    ok := false;
    status := 'inactive';
    credits_granted := 0;
    redemption_id := null;
    credit_event_id := null;
    return next;
    return;
  end if;

  if code_row.expires_at is not null and code_row.expires_at <= now() then
    ok := false;
    status := 'expired';
    credits_granted := 0;
    redemption_id := null;
    credit_event_id := null;
    return next;
    return;
  end if;

  if code_row.current_redemptions >= code_row.max_redemptions then
    ok := false;
    status := 'fully_redeemed';
    credits_granted := 0;
    redemption_id := null;
    credit_event_id := null;
    return next;
    return;
  end if;

  insert into public.scan_credit_events (
    user_id,
    event_type,
    scan_type,
    credits_delta,
    scan_result_id,
    source
  )
  values (
    target_user_id,
    'invite_code_credit_grant',
    null,
    code_row.credits_granted,
    null,
    left('invite_code:' || coalesce(nullif(code_row.reason, ''), 'invite_code_grant'), 120)
  )
  returning id into inserted_credit_event_id;

  insert into public.invite_code_redemptions (
    code_id,
    user_id,
    credits_granted,
    reason,
    campaign,
    credit_event_id
  )
  values (
    code_row.id,
    target_user_id,
    code_row.credits_granted,
    code_row.reason,
    code_row.campaign,
    inserted_credit_event_id
  )
  returning id into inserted_redemption_id;

  update public.invite_codes
  set current_redemptions = current_redemptions + 1
  where id = code_row.id;

  ok := true;
  status := 'redeemed';
  credits_granted := code_row.credits_granted;
  redemption_id := inserted_redemption_id;
  credit_event_id := inserted_credit_event_id;
  return next;
end;
$function$;

revoke all on function public.redeem_invite_code(uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_invite_code(uuid, text) to service_role;
