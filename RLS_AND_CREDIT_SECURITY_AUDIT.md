# RoleSift RLS And Credit Security Audit

Date: 2026-05-08

## Executive Summary

Status: Ready with caveats after the new atomic credit-reservation migration is applied.

Answer to the core question: users could not directly grant themselves paid plans or write to the immutable credit ledger through normal Supabase RLS, but before this pass the main `/api/analyze-job` path had a race-condition gap. Credit eligibility was checked before the AI call and the credit debit was recorded only after a successful result. A user with low credits could send simultaneous API requests and have multiple requests pass the stale pre-check before any debit existed.

Fix applied: the scan endpoint now reserves credits through a service-role-only Postgres RPC before the AI call, finalises the completion after success, and refunds the reservation if the scan fails. This closes the concurrent overspend path once `supabase/migrations/20260508050000_atomic_scan_credit_reservations.sql` is applied.

Production caveat: deploy the code and apply the Supabase migration together. If the new RPC is missing, non-private-beta scans fail closed with `CREDIT_RESERVATION_UNAVAILABLE` instead of falling back to non-atomic spending.

## Data Model Map

| Area | Storage | Notes |
| --- | --- | --- |
| Plan/subscription source | `public.subscriptions.plan`, `public.subscriptions.status`, Stripe webhook | Active Stripe subscription wins. Users have SELECT only. |
| Legacy/user profile plan | `public.profiles.plan` | Locked from authenticated client writes by `20260508030000_lock_profile_plan_client_writes.sql`; service role still writes. |
| Credit ledger | `public.scan_credit_events` | Immutable service-role ledger; authenticated users can SELECT only their own rows. |
| Scan cache/history | `public.scan_results` | Service-role inserts only; authenticated users can SELECT/DELETE own rows. |
| Legacy usage telemetry | `public.usage_events` | Authenticated users can INSERT own telemetry; should not be the production credit source. |
| Beta trial | `public.beta_trials` | Service-managed; authenticated users can SELECT own row only. |
| Private beta whitelist | `public.beta_access` | Service-managed; authenticated users can SELECT matching email only. |
| Private beta scan consumption | `consume_beta_access_scan` RPC | SECURITY DEFINER, service-role-only, row locked. |

## RLS Findings

| Table | RLS status | Client write risk | Finding |
| --- | --- | --- | --- |
| `profiles` | Enabled | Low after lock migration | Earlier broad profile UPDATE would have allowed `plan` edits; the lock migration revokes broad insert/update and grants only preference/email columns. Manually verify this migration is applied in production. |
| `subscriptions` | Enabled | Low | Authenticated users can SELECT own rows only; webhook/service role owns writes. |
| `scan_credit_events` | Enabled | Low | Authenticated users can SELECT own rows only. No insert/update/delete policies. |
| `scan_results` | Enabled | Low | Authenticated users can SELECT/DELETE own cached results. INSERT is service-role-only. |
| `usage_events` | Enabled | Medium if used as credit source | Users can insert/delete own usage telemetry. This is acceptable for telemetry/privacy deletion but unsafe as the authoritative credit source. Production must use `scan_credit_events`. |
| `beta_trials` | Enabled | Low | Authenticated users can SELECT own row; no client writes. |
| `beta_access` | Enabled | Low | Authenticated users can SELECT only matching email; no client writes. |
| `job_fit_profiles`, `cvs`, `job_scans`, `consent_records` | Enabled | Not entitlement-related | Owner-scoped RLS; these do not grant credits/plans. |

## API Findings

## Enforcement Questions

1. Is credit checking enforced server-side? Yes, through `canRunScan` and now through `reserve_scan_credits`.
2. Is credit deduction enforced server-side? Yes, debits are written through service-role code and the new service-role-only RPC.
3. Is credit deduction atomic? Yes after applying `20260508050000_atomic_scan_credit_reservations.sql`.
4. Can the frontend/extension directly update credits? No for `scan_credit_events`; authenticated users only have SELECT. Legacy `usage_events` is client-insertable but should not be authoritative.
5. Can a user directly write `credits_remaining` or `weekly_credit_limit`? No such production entitlement columns were found in active schema; allowances are calculated from plan config and the ledger.
6. Can a user change `plan_tier`/plan through client calls? Not after `20260508030000_lock_profile_plan_client_writes.sql`; verify it is applied.
7. Can a user call `/api/analyze-job` without auth? No; it returns auth JSON before body processing/provider work.
8. Can a user call `/api/analyze-job` with arbitrary scan type? No; `validateAnalysisPayload` allows only `quick`, `full`, `full_cv`, and `deep`.
9. Can a user claim a cheaper scan type but request deeper analysis? No direct path found; server prompt/output shape is selected from validated server-side `scan_type`, and client-supplied plan/cost fields are ignored.
10. Can simultaneous scans overspend credits? This was the key risk before this pass. It is fixed when the atomic reservation migration is applied.
11. Can a user bypass Application Strategy caps? Not after the new reservation RPC; the cap is checked inside the same user-locked transaction as credit reservation.
12. Can a user grant themselves `beta_pro` or paid status? No direct client path found; beta/subscription state is service-managed.
13. Does Stripe webhook alone update paid plan status? Yes, trusted webhook/service-role code is the intended paid source of truth.
14. Does checkout success page grant credits incorrectly? No code path found; checkout session creation redirects, while webhook updates subscription state.
15. Are failed AI scans deducted or refunded correctly? With this patch, non-private-beta scans reserve first and refund on failure. Private beta remains count-deduct-after-AI and row-locked.

### `/api/analyze-job`

Fixed high-risk race condition.

Before this pass:
- Required auth.
- Validated scan type server-side.
- Calculated scan cost server-side.
- Checked credits server-side.
- Called AI provider.
- Recorded credit debit only after the AI result.

Risk: simultaneous requests could all pass the credit check before any debit existed.

After this pass:
- Auth, rate limit, input validation, cache lookup, and OpenAI config check still run before provider work.
- The endpoint calls `reserveScanCredits(...)` before invoking the AI provider.
- Reservation is performed by `public.reserve_scan_credits(...)`, which takes a per-user advisory transaction lock, checks credits and Application Strategy cap, then inserts the debit atomically.
- If the provider or later successful-scan finalisation fails, the endpoint calls `refundScanCreditReservation(...)`.
- Successful scans add a `scan_completed` ledger event without a second debit.

Remaining caveat: private beta count consumption is already row-locked by `consume_beta_access_scan`, but it still runs after the AI call. This does not let beta users receive more successful scans than allowed, but it can waste provider work under concurrent beta requests. Move private beta consumption before AI in a future pass if beta abuse becomes material.

### `/api/account-status`

Requires auth and returns plan/credits from `getCreditAllowance`. No user-supplied `user_id`, plan, or credit values are trusted.

### `/api/create-checkout-session`

Requires auth, rate limits by IP/user, validates plan against server-side `starter|plus|pro`, maps price IDs server-side, and blocks lower/equal plan checkout. Users cannot submit arbitrary price IDs.

### `/api/stripe-webhook`

Verifies Stripe signature, uses webhook event idempotency storage, maps price IDs to internal plan keys server-side, and updates subscription/profile plan through service role. Unknown price IDs are skipped rather than granting access.

### Admin/test credit paths

`/api/admin/grant-test-credits` requires authenticated admin authorization and is rate-limited. It writes one idempotent `admin_test_credit_grant` ledger event through service role.

## Critical Vulnerabilities

None remaining in the audited code path after the atomic reservation migration is applied.

## High Findings

1. Fixed: concurrent scan requests could overspend credits because debit happened after AI success.
   - Affected files: `api/analyze-job.js`, `api/scan-access.js`.
   - Fix: service-role-only atomic reservation RPC and refund RPC.
   - Status: fixed in code, requires Supabase migration apply.

2. Needs manual verification: production Supabase must have `20260508030000_lock_profile_plan_client_writes.sql`.
   - Risk: without it, authenticated clients may update `public.profiles.plan` if the older broad grant remains active.
   - Status: migration exists; verify applied.

## Medium Findings

1. Legacy `usage_events` remains client-insertable and deletable.
   - Risk: unsafe if production falls back to legacy usage for credit enforcement.
   - Current mitigation: `scan_credit_events` service-role ledger is preferred. The new reservation path fails closed if the atomic RPC is unavailable.
   - Recommendation: keep legacy fallback only for old dev environments; do not rely on it for production billing.

2. In-memory API rate limiting is not a strong global production limiter on serverless infrastructure.
   - Risk: limits reset per instance.
   - Current mitigation: credits are now enforced in the database, so rate limiting is defense in depth.
   - Recommendation: move rate limits to Supabase/Redis/Vercel KV before high-volume launch.

3. Private beta consumption happens after AI.
   - Risk: concurrent beta requests can waste provider calls, though row-locked RPC prevents extra successful beta allowance consumption.
   - Recommendation: reserve private beta counts before AI and refund on provider failure.

## Low Findings

- `profiles.plan` appears to be legacy/secondary to `subscriptions`; keep it service-managed only for display/backward compatibility.
- The admin grant endpoint is limited to configured admins and idempotent, but production should keep `ADMIN_EMAILS` tight.

## Fixes Applied

### Code

- `api/analyze-job.js`
  - Imports credit reservation/refund helpers.
  - Checks OpenAI config before reserving credits.
  - Reserves credits before calling the AI provider.
  - Finalises reserved scans without double-debiting.
  - Refunds reserved credits if the scan path fails.

- `api/scan-access.js`
  - Adds `reserveScanCredits`.
  - Adds `refundScanCreditReservation`.
  - Adds reserved-success finalisation.
  - Counts `scan_credit_refund` events when calculating net used credits.
  - Maps reservation failures to controlled API errors.

- `scripts/smoke-api.js`
  - Updates the in-process scan mock to include reservation/refund helpers.

### Supabase SQL

- `supabase/migrations/20260508050000_atomic_scan_credit_reservations.sql`
  - Adds `scan_credit_events.related_event_id`.
  - Adds `public.reserve_scan_credits(...)`.
  - Adds `public.refund_scan_credit_reservation(...)`.
  - Revokes execute from public/anon/authenticated and grants execute only to `service_role`.
  - Uses per-user advisory transaction locking.
  - Enforces available credits and Application Strategy caps inside the database.

### Test Documentation

- `SECURITY_CREDIT_TEST_PLAN.md`
  - Adds API, race-condition, RLS, billing, and beta credit test cases.

## Manual Actions Required

### Supabase

1. Apply migrations through Supabase CLI or SQL editor:
   - `20260508030000_lock_profile_plan_client_writes.sql`
   - `20260508050000_atomic_scan_credit_reservations.sql`
   - Prefer CLI for managed environments. SQL Editor applies schema changes but may not update Supabase migration history, so record manual applies and reconcile history before the next `supabase db push`.
2. Verify authenticated users cannot:
   - update `public.profiles.plan`;
   - insert/update/delete `public.scan_credit_events`;
   - execute `reserve_scan_credits`;
   - execute `refund_scan_credit_reservation`;
   - insert/update `public.subscriptions`.
3. Run the race tests in `SECURITY_CREDIT_TEST_PLAN.md`.

### Vercel

1. Confirm `SUPABASE_SERVICE_ROLE_KEY` is present only in server-side environment variables.
2. Confirm `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set correctly.
3. Deploy code and Supabase migration in the same release window to avoid scan downtime.

### Stripe

1. Confirm live price IDs map only to Starter, Plus, and Pro.
2. Confirm old Pro price ID maps to Plus and old Sprint price ID maps to Pro if legacy subscriptions still exist.
3. Confirm webhook endpoint uses the live `STRIPE_WEBHOOK_SECRET`.

## Remaining Risks

- Production rate limiting is in-memory and should become persistent/shared for wider launch.
- Private beta consumption is atomic but not reserved before AI.
- RLS state must be verified against the live Supabase project; this audit reviewed migrations and code, not the live dashboard state.

## Tests Run

- `node -c api/analyze-job.js` - passed.
- `node -c api/scan-access.js` - passed.
- `node -c scripts/smoke-api.js` - passed.
- `npm run build:vercel` - passed; static files copied to `public`.
- `npm run smoke` - passed 8/8. First sandbox run could not bind `127.0.0.1`; rerun with local-server permission passed.
- `npm run check` - passed.
- `npm run test` - passed; currently aliases `npm run check`.

## Launch Checklist

- [ ] Apply `20260508050000_atomic_scan_credit_reservations.sql`.
- [ ] Confirm `scan_credit_events.related_event_id` exists.
- [ ] Confirm both new RPCs are service-role-only.
- [ ] Run concurrent scan race test.
- [ ] Confirm failed scan produces a refund event.
- [ ] Confirm cached scans do not add debit rows.
- [ ] Confirm direct client updates to plan/credits/subscriptions fail.
