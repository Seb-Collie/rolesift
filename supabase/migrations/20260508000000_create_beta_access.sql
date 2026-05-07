-- RoleSift private beta whitelist and scan allowance.
--
-- This table is the source of truth for controlled private beta access.
-- Testers must sign up with the approved email address. Client code may read
-- only its own row; only trusted service-role code/admin SQL may insert/update.

create table if not exists public.beta_access (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  approved boolean not null default true,
  plan text not null default 'beta',
  quick_scan_credits integer not null default 30 check (quick_scan_credits >= 0),
  deep_scan_credits integer not null default 0 check (deep_scan_credits >= 0),
  max_level integer not null default 1 check (max_level between 1 and 3),
  expires_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.beta_access is 'Private beta whitelist for RoleSift. Controls beta app access and free beta scan allowance without Stripe.';
comment on column public.beta_access.email is 'Approved tester email. Store lowercase emails for deterministic service-role lookup.';
comment on column public.beta_access.quick_scan_credits is 'Remaining private beta non-deep scan allowance. A Quick Check consumes 1.';
comment on column public.beta_access.deep_scan_credits is 'Remaining private beta Application Strategy allowance where max_level permits it.';
comment on column public.beta_access.max_level is '1 = Quick Check only, 2 = Quick Check + Profile Match, 3 = all scan tiers.';

drop trigger if exists set_beta_access_updated_at on public.beta_access;
create trigger set_beta_access_updated_at
before update on public.beta_access
for each row execute function public.set_rolesift_updated_at();

create index if not exists beta_access_approved_expires_idx
on public.beta_access(approved, expires_at);

create unique index if not exists beta_access_lower_email_unique_idx
on public.beta_access(lower(email));

alter table public.beta_access enable row level security;

revoke all on public.beta_access from anon, public;
grant select on public.beta_access to authenticated;
grant all on public.beta_access to service_role;

drop policy if exists "beta_access_select_own_email" on public.beta_access;
create policy "beta_access_select_own_email"
on public.beta_access
for select
to authenticated
using (lower(beta_access.email) = lower(auth.jwt() ->> 'email'));
comment on policy "beta_access_select_own_email" on public.beta_access is 'Authenticated users can read only the beta whitelist row matching their Supabase Auth email.';

drop policy if exists "beta_access_insert_own" on public.beta_access;
drop policy if exists "beta_access_update_own" on public.beta_access;
drop policy if exists "beta_access_delete_own" on public.beta_access;

create or replace function public.consume_beta_access_scan(
  target_user_id uuid,
  target_scan_type text
)
returns public.beta_access
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target_email text;
  beta_row public.beta_access%rowtype;
  normalized_scan text;
  required_level integer;
begin
  select lower(email)
  into target_email
  from auth.users
  where id = target_user_id;

  if target_email is null then
    raise exception 'BETA_ACCESS_USER_NOT_FOUND';
  end if;

  normalized_scan := lower(coalesce(target_scan_type, 'quick'));
  if normalized_scan = 'full_cv' then
    normalized_scan := 'full';
  end if;

  required_level := case
    when normalized_scan = 'quick' then 1
    when normalized_scan = 'full' then 2
    when normalized_scan = 'deep' then 3
    else 99
  end;

  select *
  into beta_row
  from public.beta_access
  where lower(email) = target_email
  for update;

  if not found then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if beta_row.approved is not true then
    raise exception 'BETA_ACCESS_NOT_APPROVED';
  end if;

  if beta_row.expires_at is not null and beta_row.expires_at <= now() then
    raise exception 'BETA_ACCESS_EXPIRED';
  end if;

  if required_level > beta_row.max_level then
    raise exception 'BETA_SCAN_LEVEL_NOT_ALLOWED';
  end if;

  if normalized_scan = 'deep' then
    if beta_row.deep_scan_credits <= 0 then
      raise exception 'BETA_DEEP_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set deep_scan_credits = deep_scan_credits - 1
    where id = beta_row.id
    returning * into beta_row;
  else
    if beta_row.quick_scan_credits <= 0 then
      raise exception 'BETA_QUICK_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set quick_scan_credits = quick_scan_credits - 1
    where id = beta_row.id
    returning * into beta_row;
  end if;

  return beta_row;
end;
$$;

revoke all on function public.consume_beta_access_scan(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_beta_access_scan(uuid, text) to service_role;

