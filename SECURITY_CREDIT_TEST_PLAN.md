# RoleSift Credit-Limit Security Test Plan

Use this checklist after applying `supabase/migrations/20260508050000_atomic_scan_credit_reservations.sql` in Supabase.

## API Credit Enforcement

- Unauthenticated `POST /api/analyze-job` returns `401` JSON and creates no `scan_credit_events` rows.
- Authenticated request with unknown `scan_type` returns `400 INVALID_SCAN_TYPE`.
- Authenticated request with empty or too-short `job_text` returns `400 NO_JOB_TEXT`.
- Authenticated request that includes user-supplied `plan`, `plan_tier`, `credits_remaining`, `creditsAllowed`, or `creditCost` does not affect server-side plan, cost, or allowance.
- User with exactly 2 credits can run one Quick Check and receives one `scan_credit_debit` row for `-2`.
- User with fewer than 2 credits receives `402 SCAN_LIMIT_REACHED` and no debit row.
- Failed AI/provider scans create a `scan_credit_refund` linked to the reservation through `related_event_id`.
- Cached duplicate scan returns `cached: true`, `credits_charged: 0`, and creates no new debit row.

## Race Condition Tests

- Give a test user 2 available credits. Fire five concurrent Quick Check requests with different request IDs. Expected: exactly one succeeds, four fail with `SCAN_LIMIT_REACHED`, and the ledger net spend is 2 credits.
- Give a Plus test user one Application Strategy allowance remaining. Fire two concurrent Application Strategy requests. Expected: exactly one reservation succeeds; the second fails with `APPLICATION_STRATEGY_CAP_REACHED` or `SCAN_LIMIT_REACHED`.
- Give a test user 9 available credits. Fire two concurrent Application Strategy requests. Expected: at most one can reserve; credits never go negative.

## Direct Supabase RLS Tests

- As an authenticated non-admin user, try to insert into `public.scan_credit_events`; it must fail.
- As an authenticated non-admin user, try to update/delete rows in `public.scan_credit_events`; it must fail.
- As an authenticated non-admin user, try to update `public.profiles.plan`; it must fail after `20260508030000_lock_profile_plan_client_writes.sql`.
- As an authenticated non-admin user, try to insert/update `public.subscriptions`; it must fail.
- As an authenticated non-admin user, try to execute `reserve_scan_credits` or `refund_scan_credit_reservation`; it must fail because execute is granted only to `service_role`.

## Billing And Beta

- Unknown checkout plan is rejected by `/api/create-checkout-session`.
- Unknown Stripe price ID does not grant a paid plan in the webhook path.
- Checkout success page does not update plan without webhook/server confirmation.
- Private beta `consume_beta_access_scan` remains service-role only and row-locked.

## Expected Manual Evidence

- Screenshot or psql output showing RLS enabled for `profiles`, `subscriptions`, `scan_results`, `scan_credit_events`, `beta_trials`, and `beta_access`.
- Ledger query after race tests showing no negative available balance:

```sql
select user_id, sum(credits_delta) as net_delta
from public.scan_credit_events
where event_type in ('scan_credit_debit', 'scan_credit_refund')
group by user_id;
```
