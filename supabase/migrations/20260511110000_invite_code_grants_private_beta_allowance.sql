-- Mirror invite-code credit grants into active private beta allowance.
--
-- Private beta scan enforcement consumes beta_access counters rather than the
-- normal credit ledger. Keep the existing ledger/redemption audit rows, but
-- also add credit-code grants to the active beta Quick Check allowance so the
-- balance shown to beta users is usable by the scan reservation RPC.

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
begin
  if target_user_id is null then
    raise exception 'INVITE_USER_REQUIRED';
  end if;

  select lower(email)
  into target_email
  from auth.users
  where id = target_user_id;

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

  if target_email is not null then
    update public.beta_access
    set quick_scan_credits = public.beta_access.quick_scan_credits + code_row.credits_granted
    where lower(public.beta_access.email) = target_email
      and public.beta_access.approved is true
      and (public.beta_access.expires_at is null or public.beta_access.expires_at > now());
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
