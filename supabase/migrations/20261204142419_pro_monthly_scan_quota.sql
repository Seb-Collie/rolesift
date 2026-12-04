-- New-offer quota is independent of legacy credit allowances and cost accounting.
begin;
alter table public.subscriptions
  add column billing_model text not null default 'legacy' check (billing_model in ('legacy','pro_200_monthly')),
  add column current_period_start timestamptz;
alter table public.scan_credit_events
  add column quota_subscription_id text,
  add column quota_period_start timestamptz,
  add column quota_period_end timestamptz;
create index scan_quota_period_idx on public.scan_credit_events(user_id, quota_subscription_id, quota_period_start, quota_period_end)
where quota_subscription_id is not null;

create function public.sync_stripe_subscription_entitlement_v3(
  target_user_id uuid, target_stripe_customer_id text, target_stripe_subscription_id text,
  target_status text, target_stored_plan text, target_access_plan text,
  target_current_period_end timestamptz, target_billing_review_required boolean,
  target_current_period_start timestamptz, target_billing_model text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare previous public.subscriptions%rowtype; effective_plan text;
begin
  if target_billing_model not in ('legacy','pro_200_monthly') or target_billing_model is null then
    raise exception 'BILLING_MODEL_INVALID';
  end if;
  if target_billing_model = 'pro_200_monthly' and (target_stored_plan <> 'pro' or
    target_current_period_start is null or target_current_period_end is null or
    target_current_period_start >= target_current_period_end or nullif(target_stripe_subscription_id,'') is null) then
    raise exception 'SCAN_QUOTA_PERIOD_INVALID';
  end if;
  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);
  select * into previous from public.subscriptions where user_id=target_user_id for update;
  if previous.stripe_subscription_id = target_stripe_subscription_id and previous.billing_model = 'pro_200_monthly'
     and target_billing_model = 'pro_200_monthly' then
    -- The authoritative period may advance, never rewind or re-key an existing window.
    if target_current_period_end < previous.current_period_end then
      raise exception 'SCAN_QUOTA_PERIOD_STALE';
    end if;
    if target_current_period_end = previous.current_period_end and target_current_period_start is distinct from previous.current_period_start then
      raise exception 'SCAN_QUOTA_PERIOD_CONFLICT';
    end if;
    if target_current_period_end > previous.current_period_end and target_current_period_start < previous.current_period_end then
      raise exception 'SCAN_QUOTA_PERIOD_OVERLAP';
    end if;
  end if;
  effective_plan := public.sync_stripe_subscription_entitlement_v2(target_user_id,target_stripe_customer_id,
    target_stripe_subscription_id,target_status,target_stored_plan,target_access_plan,target_current_period_end,target_billing_review_required);
  update public.subscriptions set billing_model=target_billing_model, current_period_start=target_current_period_start
    where user_id=target_user_id;
  return effective_plan;
end; $$;
revoke all on function public.sync_stripe_subscription_entitlement_v3(uuid,text,text,text,text,text,timestamptz,boolean,timestamptz,text) from public,anon,authenticated;
grant execute on function public.sync_stripe_subscription_entitlement_v3(uuid,text,text,text,text,text,timestamptz,boolean,timestamptz,text) to service_role;

create function public.get_monthly_scan_quota(target_user_id uuid)
returns table(scans_used integer, scans_reserved integer, scans_remaining integer, period_start timestamptz, period_end timestamptz)
language sql security definer set search_path=public,pg_temp as $$
  select count(d.id) filter(where exists(select 1 from public.scan_credit_events c where c.related_event_id=d.id and c.event_type='scan_completed'))::integer,
    count(d.id) filter(where not exists(select 1 from public.scan_credit_events c where c.related_event_id=d.id and c.event_type='scan_completed'))::integer,
    greatest(0,200-count(d.id)::integer), s.current_period_start,s.current_period_end
  from public.subscriptions s left join public.scan_credit_events d on d.user_id=s.user_id
    and d.quota_subscription_id=s.stripe_subscription_id and d.quota_period_start=s.current_period_start and d.quota_period_end=s.current_period_end
    and d.event_type='scan_credit_debit'
    and not exists(select 1 from public.scan_credit_events r where r.related_event_id=d.id and r.event_type='scan_credit_refund')
  where s.user_id=target_user_id and s.billing_model='pro_200_monthly'
  group by s.current_period_start,s.current_period_end;
$$;
revoke all on function public.get_monthly_scan_quota(uuid) from public,anon,authenticated;
grant execute on function public.get_monthly_scan_quota(uuid) to service_role;

create function public.enforce_monthly_scan_quota() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare subscription public.subscriptions%rowtype; occupied integer;
begin
  if new.event_type <> 'scan_credit_debit' or new.source like 'analyze-job-cache-repair:%' then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)::bigint);
  select * into subscription from public.subscriptions where user_id=new.user_id for update;
  if new.source like '%:monthly-scans:%' and (subscription.billing_model is distinct from 'pro_200_monthly' or
    subscription.status not in ('active','trialing') or subscription.billing_review_required or
    subscription.current_period_start is null or subscription.current_period_end is null or
    subscription.current_period_start > now() or subscription.current_period_end <= now()) then
    raise exception 'SCAN_QUOTA_PERIOD_INVALID';
  end if;
  if subscription.billing_model <> 'pro_200_monthly' or subscription.billing_model is null or
    subscription.status not in ('active','trialing') or subscription.billing_review_required or
    subscription.current_period_end <= now() then return new; end if;
  if subscription.current_period_start is null or subscription.current_period_end is null or
     subscription.current_period_start > now() then raise exception 'SCAN_QUOTA_PERIOD_INVALID'; end if;
  select count(*) into occupied from public.scan_credit_events d
    where d.user_id=new.user_id and d.quota_subscription_id=subscription.stripe_subscription_id
      and d.quota_period_start=subscription.current_period_start and d.quota_period_end=subscription.current_period_end
      and d.event_type='scan_credit_debit'
      and not exists(select 1 from public.scan_credit_events r where r.related_event_id=d.id and r.event_type='scan_credit_refund');
  if occupied >= 200 then raise exception 'MONTHLY_SCAN_LIMIT_REACHED'; end if;
  new.quota_subscription_id := subscription.stripe_subscription_id;
  new.quota_period_start := subscription.current_period_start;
  new.quota_period_end := subscription.current_period_end;
  return new;
end; $$;
revoke all on function public.enforce_monthly_scan_quota() from public,anon,authenticated;
create trigger enforce_monthly_scan_quota before insert on public.scan_credit_events
for each row execute function public.enforce_monthly_scan_quota();
create or replace function public.reserve_scan_credits(
  target_user_id uuid,
  target_scan_type text,
  target_credit_cost integer,
  target_credits_allowed integer,
  target_credit_window text,
  target_deep_scans_allowed integer,
  target_source text default 'analyze-job',
  target_request_id text default '',
  target_billing_fingerprint text default ''
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  deep_scans_used integer,
  deep_scans_allowed integer,
  idempotency_state text,
  reservation_request_id text,
  reservation_billing_fingerprint text
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_scan text;
  normalized_window text;
  normalized_scope text;
  normalized_request_id text;
  normalized_billing_fingerprint text;
  cache_window_start timestamptz := now() - interval '30 days';
  balance_row record;
  deep_row record;
  remaining integer;
  deep_used integer;
  recovered_count integer;
  plan_charge integer;
  grant_charge integer;
  inserted_row public.scan_credit_events%rowtype;
  terminal_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null then raise exception 'SCAN_USER_REQUIRED'; end if;
  normalized_scan := lower(coalesce(target_scan_type, 'full'));
  if normalized_scan = 'full_cv' then normalized_scan := 'full'; end if;
  if normalized_scan not in ('quick', 'full', 'deep') then raise exception 'INVALID_SCAN_TYPE'; end if;
  if target_credit_cost is null or target_credit_cost < 0 or target_credit_cost > 1000 then
    raise exception 'SCAN_CREDIT_COST_INVALID';
  end if;
  if target_credits_allowed is not null and target_credits_allowed < 0 then
    raise exception 'SCAN_PLAN_CREDIT_ALLOWANCE_INVALID';
  end if;
  normalized_window := lower(coalesce(target_credit_window, 'week'));
  if normalized_window not in ('week', 'lifetime') then raise exception 'SCAN_CREDIT_WINDOW_INVALID'; end if;
  normalized_scope := public.scan_credit_entitlement_scope(normalized_window, target_source);
  normalized_request_id := nullif(left(regexp_replace(coalesce(target_request_id, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 120), '');
  normalized_billing_fingerprint := nullif(left(regexp_replace(coalesce(target_billing_fingerprint, ''), '[^a-zA-Z0-9_.:-]', '', 'g'), 128), '');
  if normalized_request_id is not null and normalized_billing_fingerprint is null then
    raise exception 'SCAN_REQUEST_FINGERPRINT_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);
  if exists(select 1 from public.subscriptions s where s.user_id=target_user_id
    and s.billing_model='pro_200_monthly' and s.status in ('active','trialing')
    and not s.billing_review_required and s.current_period_start <= now() and s.current_period_end > now()) then
    -- Costs stay 2/5/10 (or trusted upgrade differences); the trigger caps requests, not credits.
    target_credits_allowed := null;
    target_deep_scans_allowed := null;
  end if;
  select recovery.refunds_created into recovered_count
  from public.recover_stale_scan_credit_reservations(target_user_id, 120) recovery;

  select * into balance_row
  from public.get_scan_credit_balance_scoped(
    target_user_id, target_credits_allowed, normalized_window, normalized_scope
  );
  select * into deep_row
  from public.get_scan_credit_deep_usage(target_user_id, normalized_window, normalized_scope);
  deep_used := coalesce(deep_row.deep_scans_used, 0);

  if normalized_request_id is not null then
    select * into inserted_row
    from public.scan_credit_events
    where user_id = target_user_id
      and request_id = normalized_request_id
      and event_type = 'scan_credit_debit'
      and source like '%:reserved'
    order by created_at, id
    limit 1
    for update;

    if found then
      if inserted_row.billing_fingerprint is distinct from normalized_billing_fingerprint
        or inserted_row.scan_type is distinct from normalized_scan
        or inserted_row.credits_delta is distinct from -target_credit_cost
        or inserted_row.entitlement_scope is distinct from normalized_scope
      then
        raise exception 'SCAN_REQUEST_ID_MISMATCH';
      end if;

      select * into terminal_row
      from public.scan_credit_events
      where related_event_id = inserted_row.id
        and event_type in ('scan_credit_refund', 'scan_completed')
      order by created_at, id
      limit 1;

      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      idempotency_state := case
        when terminal_row.event_type = 'scan_credit_refund' then 'stale_refunded'
        when terminal_row.event_type = 'scan_completed' and exists (
          select 1 from public.scan_results result
          where result.id = terminal_row.scan_result_id
            and result.user_id = target_user_id
            and result.deleted_at is null
            and (result.expires_at is null or result.expires_at > now())
        ) then 'completed_replay'
        when terminal_row.event_type = 'scan_completed' then 'completed_without_cache'
        else 'request_replay'
      end;
      return next;
      return;
    end if;
  end if;

  if normalized_billing_fingerprint is not null then
    select debit.* into inserted_row
    from public.scan_credit_events debit
    join public.scan_credit_events completed
      on completed.related_event_id = debit.id and completed.event_type = 'scan_completed'
    join public.scan_results result
      on result.id = completed.scan_result_id
      and result.user_id = target_user_id
      and result.deleted_at is null
      and (result.expires_at is null or result.expires_at > now())
    where debit.user_id = target_user_id
      and debit.billing_fingerprint = normalized_billing_fingerprint
      and debit.event_type = 'scan_credit_debit'
      and debit.source like '%:reserved'
      and debit.scan_type = normalized_scan
      and debit.credits_delta = -target_credit_cost
      and debit.entitlement_scope = normalized_scope
      and debit.created_at >= cache_window_start
      and not exists (
        select 1 from public.scan_credit_events refund
        where refund.related_event_id = debit.id and refund.event_type = 'scan_credit_refund'
      )
    order by debit.created_at desc
    limit 1
    for update of debit;

    if found then
      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'completed_replay';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;

    select * into inserted_row
    from public.scan_credit_events candidate
    where candidate.user_id = target_user_id
      and candidate.billing_fingerprint = normalized_billing_fingerprint
      and candidate.event_type = 'scan_credit_debit'
      and candidate.source like '%:reserved'
      and candidate.scan_type = normalized_scan
      and candidate.credits_delta = -target_credit_cost
      and candidate.entitlement_scope = normalized_scope
      and candidate.created_at > now() - interval '2 minutes'
      and not exists (
        select 1 from public.scan_credit_events terminal
        where terminal.related_event_id = candidate.id
          and terminal.event_type in ('scan_credit_refund', 'scan_completed')
      )
    order by candidate.created_at, candidate.id
    limit 1
    for update;

    if found then
      event_id := inserted_row.id;
      credits_delta := inserted_row.credits_delta;
      credits_remaining := balance_row.credits_remaining;
      deep_scans_used := deep_used;
      deep_scans_allowed := target_deep_scans_allowed;
      idempotency_state := 'work_duplicate';
      reservation_request_id := inserted_row.request_id;
      reservation_billing_fingerprint := inserted_row.billing_fingerprint;
      return next;
      return;
    end if;
  end if;

  if target_credits_allowed is not null and balance_row.credits_remaining < target_credit_cost then
    raise exception 'SCAN_LIMIT_REACHED';
  end if;
  if normalized_scan = 'deep'
    and target_deep_scans_allowed is not null
    and deep_used >= target_deep_scans_allowed
  then
    raise exception 'APPLICATION_STRATEGY_CAP_REACHED';
  end if;

  if target_credits_allowed is null then
    plan_charge := target_credit_cost;
    grant_charge := 0;
  else
    plan_charge := least(target_credit_cost, balance_row.plan_credits_remaining);
    grant_charge := target_credit_cost - plan_charge;
  end if;

  insert into public.scan_credit_events (
    user_id, event_type, scan_type, credits_delta,
    plan_credits_delta, grant_credits_delta, credit_window, entitlement_scope,
    scan_result_id, source, request_id, billing_fingerprint
  ) values (
    target_user_id, 'scan_credit_debit', normalized_scan, -target_credit_cost,
    -plan_charge, -grant_charge, normalized_window, normalized_scope,
    null, left(coalesce(target_source, 'analyze-job') || ':reserved', 120),
    normalized_request_id, normalized_billing_fingerprint
  ) returning * into inserted_row;

  remaining := case
    when target_credits_allowed is null then null
    else balance_row.credits_remaining - target_credit_cost
  end;
  event_id := inserted_row.id;
  credits_delta := inserted_row.credits_delta;
  credits_remaining := remaining;
  deep_scans_used := deep_used + case when normalized_scan = 'deep' then 1 else 0 end;
  deep_scans_allowed := target_deep_scans_allowed;
  idempotency_state := 'new';
  reservation_request_id := inserted_row.request_id;
  reservation_billing_fingerprint := inserted_row.billing_fingerprint;
  return next;
end;
$function$;
commit;
