-- Reposition invite codes as the limited-access gate.
--
-- Keep existing invite_codes and beta_access tables for compatibility, but make
-- successful code redemption grant invite-only account access atomically.

alter table public.invite_codes
add column if not exists granted_plan text not null default 'beta';

alter table public.invite_codes
alter column max_redemptions set default 20;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'invite_codes_granted_plan_chk'
      and conrelid = 'public.invite_codes'::regclass
  ) then
    alter table public.invite_codes
    add constraint invite_codes_granted_plan_chk
    check (granted_plan in ('beta', 'beta_pro'));
  end if;
end $$;

comment on column public.invite_codes.granted_plan is
  'Internal access plan granted on redemption. Kept to beta/beta_pro compatibility keys; public labels must use invite or early access wording.';

comment on column public.invite_codes.max_redemptions is
  'Maximum accepted uses for this access code. Defaults to 20 for limited-access cohorts.';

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
set search_path = public, auth
as $function$
declare
  normalized_code text;
  code_row public.invite_codes%rowtype;
  existing_redemption public.invite_code_redemptions%rowtype;
  inserted_credit_event_id uuid;
  inserted_redemption_id uuid;
  target_email text;
  grant_max_level integer;
  grant_profile_match_scans integer;
  updated_access_id uuid;
begin
  if target_user_id is null then
    raise exception 'INVITE_USER_REQUIRED';
  end if;

  select lower(email)
  into target_email
  from auth.users
  where id = target_user_id;

  if target_email is null then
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

  grant_max_level := case when code_row.granted_plan = 'beta_pro' then 3 else 2 end;
  grant_profile_match_scans := case when grant_max_level >= 2 then 2 else 0 end;

  update public.beta_access
  set approved = true,
      plan = code_row.granted_plan,
      quick_scan_credits = public.beta_access.quick_scan_credits + code_row.credits_granted,
      profile_match_scans_remaining = greatest(public.beta_access.profile_match_scans_remaining, grant_profile_match_scans),
      deep_scan_credits = greatest(public.beta_access.deep_scan_credits, case when grant_max_level >= 3 then 2 else 0 end),
      max_level = greatest(public.beta_access.max_level, grant_max_level),
      expires_at = case
        when public.beta_access.expires_at is null or code_row.expires_at is null then null
        else greatest(public.beta_access.expires_at, code_row.expires_at)
      end,
      notes = coalesce(public.beta_access.notes, left('Granted by access code ' || normalized_code, 500)),
      updated_at = now()
  where lower(email) = target_email
  returning id into updated_access_id;

  if updated_access_id is null then
    insert into public.beta_access (
      email,
      approved,
      plan,
      quick_scan_credits,
      profile_match_scans_remaining,
      deep_scan_credits,
      max_level,
      expires_at,
      notes
    )
    values (
      target_email,
      true,
      code_row.granted_plan,
      code_row.credits_granted,
      grant_profile_match_scans,
      case when grant_max_level >= 3 then 2 else 0 end,
      grant_max_level,
      code_row.expires_at,
      left('Granted by access code ' || normalized_code, 500)
    );
  end if;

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
