-- Atomic RoleSift scan credit reservations.
--
-- The API calls reserve_scan_credits before invoking the AI provider so
-- concurrent scan requests cannot all pass a stale application-side credit
-- check and overspend a user's allowance. Failed scans should call
-- refund_scan_credit_reservation to neutralise the debit.
--
-- Supabase SQL editor note: run this whole file/query, not a partial
-- selection. The function bodies are dollar-quoted and must include their
-- matching closing tags.

alter table public.scan_credit_events
add column if not exists related_event_id uuid references public.scan_credit_events(id) on delete set null;

comment on column public.scan_credit_events.related_event_id is
  'Optional link from a compensating/refund ledger event back to the original debit/reservation event.';

create index if not exists scan_credit_events_related_event_id_idx
on public.scan_credit_events(related_event_id)
where related_event_id is not null;

create or replace function public.reserve_scan_credits(
  target_user_id uuid,
  target_scan_type text,
  target_credit_cost integer,
  target_credits_allowed integer,
  target_credit_window text,
  target_deep_scans_allowed integer,
  target_source text default 'analyze-job'
)
returns table (
  event_id uuid,
  credits_delta integer,
  credits_remaining integer,
  deep_scans_used integer,
  deep_scans_allowed integer
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  normalized_scan text;
  normalized_window text;
  window_start timestamptz;
  window_end timestamptz;
  net_credit_delta integer;
  credits_used integer;
  remaining integer;
  deep_used integer;
  inserted_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null then
    raise exception 'SCAN_USER_REQUIRED';
  end if;

  normalized_scan := lower(coalesce(target_scan_type, 'full'));
  if normalized_scan = 'full_cv' then
    normalized_scan := 'full';
  end if;
  if normalized_scan not in ('quick', 'full', 'deep') then
    raise exception 'INVALID_SCAN_TYPE';
  end if;

  if target_credit_cost is null or target_credit_cost < 0 or target_credit_cost > 1000 then
    raise exception 'SCAN_CREDIT_COST_INVALID';
  end if;

  normalized_window := lower(coalesce(target_credit_window, 'week'));
  if normalized_window not in ('week', 'lifetime') then
    raise exception 'SCAN_CREDIT_WINDOW_INVALID';
  end if;

  if normalized_window = 'week' then
    window_start := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
    window_end := window_start + interval '7 days';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select coalesce(sum(events.credits_delta), 0)
  into net_credit_delta
  from public.scan_credit_events events
  where events.user_id = target_user_id
    and events.event_type in ('scan_credit_debit', 'scan_credit_refund')
    and (
      normalized_window = 'lifetime'
      or (events.created_at >= window_start and events.created_at < window_end)
    );

  credits_used := greatest(0, -coalesce(net_credit_delta, 0));

  if target_credits_allowed is not null and (target_credits_allowed - credits_used) < target_credit_cost then
    raise exception 'SCAN_LIMIT_REACHED';
  end if;

  select count(*)::integer
  into deep_used
  from public.scan_credit_events debit
  where debit.user_id = target_user_id
    and debit.event_type = 'scan_credit_debit'
    and debit.scan_type = 'deep'
    and (
      normalized_window = 'lifetime'
      or (debit.created_at >= window_start and debit.created_at < window_end)
    )
    and not exists (
      select 1
      from public.scan_credit_events refund
      where refund.related_event_id = debit.id
        and refund.event_type = 'scan_credit_refund'
    );

  if normalized_scan = 'deep'
    and target_deep_scans_allowed is not null
    and deep_used >= target_deep_scans_allowed
  then
    raise exception 'APPLICATION_STRATEGY_CAP_REACHED';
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
    'scan_credit_debit',
    normalized_scan,
    -target_credit_cost,
    null,
    left(coalesce(target_source, 'analyze-job') || ':reserved', 120)
  )
  returning * into inserted_row;

  remaining := case
    when target_credits_allowed is null then null
    else greatest(0, target_credits_allowed - credits_used - target_credit_cost)
  end;

  event_id := inserted_row.id;
  credits_delta := inserted_row.credits_delta;
  credits_remaining := remaining;
  deep_scans_used := deep_used + case when normalized_scan = 'deep' then 1 else 0 end;
  deep_scans_allowed := target_deep_scans_allowed;
  return next;
end;
$function$;

revoke all on function public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text)
from public, anon, authenticated;
grant execute on function public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text)
to service_role;

create or replace function public.refund_scan_credit_reservation(
  target_user_id uuid,
  target_event_id uuid,
  target_reason text default 'scan_failed'
)
returns table (
  refund_event_id uuid,
  refunded_event_id uuid,
  credits_delta integer
)
language plpgsql
security definer
set search_path = public
as $function$
declare
  debit_row public.scan_credit_events%rowtype;
  existing_refund public.scan_credit_events%rowtype;
  refund_row public.scan_credit_events%rowtype;
begin
  if target_user_id is null or target_event_id is null then
    raise exception 'SCAN_CREDIT_REFUND_TARGET_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext(target_user_id::text)::bigint);

  select *
  into debit_row
  from public.scan_credit_events
  where id = target_event_id
    and user_id = target_user_id
    and event_type = 'scan_credit_debit'
  for update;

  if not found then
    raise exception 'SCAN_CREDIT_RESERVATION_NOT_FOUND';
  end if;

  select *
  into existing_refund
  from public.scan_credit_events
  where related_event_id = debit_row.id
    and event_type = 'scan_credit_refund'
  limit 1;

  if found then
    refund_event_id := existing_refund.id;
    refunded_event_id := debit_row.id;
    credits_delta := existing_refund.credits_delta;
    return next;
    return;
  end if;

  insert into public.scan_credit_events (
    user_id,
    event_type,
    scan_type,
    credits_delta,
    scan_result_id,
    related_event_id,
    source
  )
  values (
    target_user_id,
    'scan_credit_refund',
    debit_row.scan_type,
    greatest(0, -debit_row.credits_delta),
    debit_row.scan_result_id,
    debit_row.id,
    left('refund:' || coalesce(target_reason, 'scan_failed'), 120)
  )
  returning * into refund_row;

  refund_event_id := refund_row.id;
  refunded_event_id := debit_row.id;
  credits_delta := refund_row.credits_delta;
  return next;
end;
$function$;

revoke all on function public.refund_scan_credit_reservation(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.refund_scan_credit_reservation(uuid, uuid, text)
to service_role;

-- Manual proof:
-- 1. With 2 credits remaining, run two concurrent Quick Check API requests.
--    Exactly one reserve_scan_credits call should succeed.
-- 2. Authenticated anon/client roles must not be able to execute either RPC.
-- 3. If the AI/provider call fails after a reservation, the API should insert
--    a scan_credit_refund linked to the debit through related_event_id.
