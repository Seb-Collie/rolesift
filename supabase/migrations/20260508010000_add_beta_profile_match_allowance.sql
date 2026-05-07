-- Add a separate private beta allowance for Profile Match scans.
--
-- Quick Check uses quick_scan_credits.
-- Profile Match uses profile_match_scans_remaining.
-- Application Strategy uses deep_scan_credits when max_level permits it.

alter table public.beta_access
add column if not exists profile_match_scans_remaining integer not null default 2 check (profile_match_scans_remaining >= 0);

alter table public.beta_access
alter column max_level set default 2;

update public.beta_access
set max_level = 2,
    profile_match_scans_remaining = greatest(profile_match_scans_remaining, 2),
    updated_at = now()
where approved is true
  and max_level < 2;

comment on column public.beta_access.quick_scan_credits is 'Remaining private beta Quick Check allowance. A Quick Check consumes 1.';
comment on column public.beta_access.profile_match_scans_remaining is 'Remaining private beta Profile Match scan count. A Profile Match consumes 1.';
comment on column public.beta_access.deep_scan_credits is 'Remaining private beta Application Strategy allowance where max_level permits it.';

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
  elsif normalized_scan = 'full' then
    if beta_row.profile_match_scans_remaining <= 0 then
      raise exception 'BETA_PROFILE_MATCH_CREDITS_EXHAUSTED';
    end if;

    update public.beta_access
    set profile_match_scans_remaining = profile_match_scans_remaining - 1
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
