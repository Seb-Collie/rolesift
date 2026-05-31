# RoleSift Security Audit Report

Date: 2026-05-28
Scope: RoleSift browser extension, static site, Node/Vercel API handlers, Supabase access layer, Stripe billing, scanner/credit pipeline, security tests, and release hardening.

## Repository Security Map

- Static/site frontend: `site/*.html`, `site/app.js`, `site/site.js`, `site/supabase-client.js`, `site/page-guard.js`.
- Extension UI/runtime: `manifest.json`, `src/popup/popup.js`, `src/options/options.js`, `src/background/index.js`, `src/background/messageSecurity.js`, `src/content/*`, `src/lib/*`.
- API router/server: `server.js` dispatches `/api/*` routes to handlers in `api/*.js` and serves only allowlisted static roots.
- Shared security utilities: `api/cors.js`, `api/rate-limit.js`, `api/supabase-auth.js`, `api/supabase-db.js`, `api/scan-access.js`, `api/stripe-plan-prices.js`.
- Supabase schema/RLS: `supabase/migrations/*.sql`, `supabase/verify_schema.sql`, `supabase/test_rls.sql`.
- Stripe billing: `api/create-checkout-session.js`, `api/create-billing-portal-session.js`, `api/stripe-webhook.js`, `api/paid-checkout-config.js`.
- Scanner/LLM: `api/analyze-job.js`, `api/prompt-builder.js`, `src/content/currentJobScan.js`, `src/content/extractors/*`, `src/lib/apiClient.js`.
- Tests/smoke: `scripts/smoke-api.js`, `scripts/check-*.js`, `scripts/env-audit.js`, package scripts in `package.json`.

## API Route Inventory

- Auth/account: `/api/auth/*`, `/api/account-status`, `/api/scan-allowance`, `/api/supabase-config`.
- Scanner/profile: `/api/analyze-job`, `/api/extract-profile`, `/api/profile/extract-diagnostics`, `/api/job-fit-profile`, `/api/profile/save`, `/api/profile-settings`.
- User data: `/api/dashboard-summary`, `/api/scan-history`, `/api/applications`, `/api/export-data`, `/api/delete-scan-history`, `/api/delete-profile-data`.
- Feedback/admin: `/api/scan-feedback`, `/api/beta-feedback`, `/api/admin/validation-summary`, `/api/admin/grant-test-credits`, `/api/generate-image`.
- Billing: `/api/create-checkout-session`, `/api/create-billing-portal-session`, `/api/stripe-webhook`.

## Auth And Session Flow

- Site auth uses Supabase sessions stored client-side in `site/supabase-client.js`; API calls send bearer tokens.
- Server auth is enforced by `requireSupabaseUser` / `getAuthenticatedUser`, which resolve identity from Supabase Auth using the bearer token.
- Extension auth uses Chrome identity redirect, backend-issued short-lived extension auth codes, state/redirect audience validation, encrypted session handoff, and one-time code replay protection in production.
- Extension message boundaries are centralized in `src/background/messageSecurity.js`; job-page content cannot directly access profile/session management messages.
- Server routes generally derive `user.id` from the bearer token and do not trust client-supplied user IDs.

## Supabase Table And Access Map

- User-owned data: `profiles`, `cvs`, `job_scans`, `usage_events`, `scan_results`, `applications`, `job_fit_profiles`, `scan_validation_events`, `beta_feedback`, `consent_records`.
- Sensitive server-owned data: `scan_credit_events`, `subscriptions`, `stripe_webhook_events`, `api_rate_limits`, `invite_codes`, `invite_code_redemptions`, `operational_events`, beta access/trial ledgers.
- API user operations use anon key plus user bearer token for normal RLS-protected access.
- Credit/subscription/admin operations use service role server-side only.

## RLS Policy Map

- Base migrations enable RLS on user tables and use `auth.uid() = user_id` ownership policies.
- `scan_results` allows authenticated own select/delete only; inserts/updates are service-role.
- `applications` allows own select to authenticated; later migrations revoke authenticated writes and require service-role writes via API.
- `scan_credit_events`, `subscriptions`, invite/beta ledgers, operational events, and rate limits are not directly writable by normal authenticated users.
- Credit reservation/finalization/refund RPCs and rate-limit RPCs are security-definer functions revoked from public/anon/authenticated and granted to service role.
- Live RLS still needs environment-backed verification with `supabase/test_rls.sql` before launch.

## Stripe And Payment Flow

- Checkout route requires authenticated user, rejects client-supplied billing fields, allowlists plan keys and server price IDs, verifies Stripe price metadata/amount/currency/interval, and creates checkout sessions server-side.
- Billing portal route requires authenticated user and reads the stored server-side Stripe customer mapping before creating a portal session.
- Webhook route does not require normal user auth, but verifies the Stripe signature using `STRIPE_WEBHOOK_SECRET`, checks production live/test mode alignment, stores webhook event IDs for idempotency, and refreshes trusted subscription/customer state from Stripe before mutating Supabase.

## Scan And Credit Flow

- `/api/analyze-job` requires auth, rate-limits by IP and user, validates job text and scan type before OpenAI calls, checks profile completion, checks allowance, reserves credits server-side, performs AI analysis, saves the scan under authenticated `user_id`, finalizes credits after successful save, and refunds reservations on failures.
- Validation failures and missing OpenAI configuration paths are designed not to deduct credits.
- Scan history reads and deletes are scoped by authenticated `user_id`.
- Application rows created from scan history verify the scan belongs to the authenticated user before server-side insert.

## Extension Permission And Message Flow

- Manifest permissions: `storage`, `identity`, `tabs`, `activeTab`, `contextMenus`, `scripting`, `sidePanel`.
- Host permissions are limited to RoleSift/localhost; job-board permissions are optional and user-initiated.
- Site bridge content script runs only on RoleSift/localhost pages and synchronizes profile context without page-script token exposure.
- Job-site extraction is user-initiated from popup/background and does not continuously scrape in the background.
- Message allowlists reject malformed, unknown, external, and wrong-context message types.

## Environment Variable Inventory

Names observed in tracked examples and local runtime files, values intentionally omitted:

- Public/client: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `PUBLIC_PAID_CHECKOUT_ENABLED`, `STRIPE_PUBLISHABLE_KEY`.
- Server/private: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `EXTENSION_AUTH_CODE_SECRET`, `DATA_ENCRYPTION_KEY`.
- Stripe/checkout: `STRIPE_STARTER_PRICE_ID`, `STRIPE_PLUS_PRICE_ID`, `STRIPE_PRO_PLAN_PRICE_ID`, `STRIPE_PRO_PRICE_ID`, `STRIPE_SPRINT_PRICE_ID`, `STRIPE_BILLING_PORTAL_CONFIGURATION_ID`, `ROLESIFT_CHECKOUT_SUCCESS_URL`, `ROLESIFT_CHECKOUT_CANCEL_URL`, `PAID_CHECKOUT_ENABLED`.
- Runtime/config: `APP_BASE_URL`, `SITE_URL`, `HOST`, `PORT`, `EXTENSION_ID`, `ROLESIFT_EXTENSION_IDS`, `ROLESIFT_ALLOWED_ORIGINS`, `ROLESIFT_STRICT_EXTENSION_CORS`, `ROLESIFT_ALLOW_LOCALHOST_CORS`.
- OpenAI/config: `ROLESIFT_USE_OPENAI`, `ROLECHECK_USE_OPENAI`, `ROLESIFT_USE_OPENAI_PROFILE`, `ROLECHECK_USE_OPENAI_PROFILE`, `OPENAI_MODEL`, `OPENAI_MODEL_QUICK`, `OPENAI_MODEL_FULL`, `OPENAI_MODEL_DEEP`, `OPENAI_PROFILE_MODEL`, `OPENAI_PROFILE_TIMEOUT_MS`, `OPENAI_PROFILE_MAX_OUTPUT_TOKENS`, `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_TIMEOUT_MS`, `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_TIMEOUT_MS`.
- Admin/debug: `ADMIN_EMAILS`, `ADMIN_VALIDATION_EXCLUDED_EMAILS`, `ROLESIFT_DEBUG_TIMING`, `ROLESIFT_DEBUG_TIMING_TOKEN`, `ROLESIFT_DEBUG_SCAN_PAYLOAD`, `ROLESIFT_DISABLE_OPERATIONAL_MONITORING`, `ROLESIFT_RATE_LIMIT_STORE`.

Tracked files do not appear to contain private secret values. Local `.env.local` and `.vercel/.env.production.local` exist in the workspace but are ignored.

## Logging And Error Handling Audit

- API responses generally use structured JSON and `Cache-Control: no-store`.
- `server.js` adds baseline hardening headers for static and API responses.
- Scanner/OpenAI logs use bounded metadata and avoid full CV/job text in normal paths.
- CV extraction diagnostics log file type/size/parser/quality metrics; optional redacted previews require explicit debug mode.
- Stripe/image/provider errors log provider status/type without secrets.
- Some API routes still used local CORS helpers instead of the shared production-aware helper at audit time.

## Current Security Test Coverage

- `scripts/smoke-api.js` covers protected unauthenticated routes, CORS helper behavior, static file blocking, scan validation, credit reservation/finalization/idempotency, Stripe webhook signature/idempotency, checkout plan validation, and scan sanitization cases.
- `scripts/check-extension-message-boundaries.js` covers extension message allowlists, legacy password auth removal, secure Chrome identity flow, token/session cache clearing, and sensitive logging checks.
- Additional targeted scripts cover scan payload validation, safe current-job extraction, Stripe webhook behavior, invite codes, application dashboard behavior, and environment audit.
- `supabase/test_rls.sql` exists for live two-user RLS verification but requires configured Supabase database credentials/test users.

## Identified Risks By Severity

### Critical

- No critical exploit confirmed in repository code during the initial audit.

### High

- No confirmed high-severity cross-user data, payment bypass, exposed secret, or unauthenticated protected-data route found in the inspected code paths.

### Medium

- Some protected/admin/feedback API routes define local CORS helpers instead of using `api/cors.js`; these helpers allow localhost origins even when production env vars are set and do not consistently honor configured extension IDs. A bearer token is still required, but CORS policy drift is avoidable.
- Live Supabase RLS behavior cannot be proven from static inspection alone; `supabase/test_rls.sql` should be run against the launch database before beta/launch.
- Serverless rate limiting depends on the Supabase `consume_api_rate_limit` RPC in production; if unavailable, the app correctly fails closed for production, but deployment verification must confirm the RPC and service role config are present.

### Low

- `EXTENSION_AUTH_CODE_SECRET` has fallback behavior to other server secrets; acceptable for availability, but production should set the explicit extension auth secret.
- Static hosting intentionally exposes frontend/extension source bundles under allowlisted roots; no secrets were found, but this increases reconnaissance surface compared with a bundled-only deployment.
- Developer-only HTML pages can create local developer sessions for UI review. They do not bypass server API authorization, but production exposure should be intentional.

## Remediation Plan

1. Replace local CORS helpers in admin, beta feedback, and image generation routes with the shared production-aware `api/cors.js` helper.
2. Add/extend static or smoke coverage proving security-sensitive routes use the shared CORS policy and reject arbitrary Chrome extension/localhost production origins.
3. Create `docs/security-manual-qa.md` with manual validation flows for unauthenticated APIs, cross-user data isolation, credits, malicious input rendering, Stripe, extension token boundaries, CORS, and logs.
4. Run available local checks and targeted security scripts; document any environment-blocked live checks honestly.

## Security Reviewer Notes

- The root architecture is generally sound: auth and billing authority sit server-side, RLS policies exist in migrations, credit mutation is not client-controlled, and extension scanning remains user-initiated.
- The review should stay bounded to security hardening. No pricing, schema, product positioning, or scanner UX changes are planned for this pass unless needed to close a security issue.

## Remediation Completed

- Replaced local CORS allowlist helpers in `api/admin-validation.js`, `api/beta-feedback.js`, and `api/generate-image.js` with the shared `api/cors.js` policy.
- Added a smoke-test guard that fails if those sensitive routes stop importing the shared helper, or if any API module reintroduces a local `allowedCorsOrigin` helper instead of the shared production-aware policy.
- Added `docs/security-manual-qa.md` with manual verification steps for unauthenticated access, two-user isolation, scanner abuse, XSS rendering, Stripe tampering, webhook signatures, extension token boundaries, CORS, logs, and account status privacy.

## Tests And Checks Run

- `npm run check` - passed.
- `npm run smoke` - passed, 59/59.
- `npm test` - passed.
- `npm run test:stripe-webhook` - passed, 14/14.
- `npm run test:scan-credit-costs` - passed.
- `npm run test:invite-codes` - passed, 16/16.
- `npm run env:audit` - passed with 2 warnings: local/server-only `SUPABASE_DB_URL` is present, and ignored legacy Stripe price env names are still configured.
- `npm run rls:test` - blocked/fails safely because `ROLESIFT_USER_A_TOKEN` and `ROLESIFT_USER_B_TOKEN` are not set for disposable two-user testing.
- `npm run verify:supabase` - first sandboxed run failed on network access; rerun with approved network access passed, 218/218.
- `npm run build` - passed.
- `npm run build:extension` - passed.
- `npm run validate:extension` - passed.
- `git diff --check` - passed.

## Final Security Findings

### Fixed

- Medium: CORS policy drift on protected admin/feedback/internal image routes. These routes now use the shared production-aware origin policy, which rejects arbitrary Chrome extension origins and implicit localhost in production unless explicitly configured.

### Confirmed By Tests

- Protected API routes reject unauthenticated access.
- Scan validation, allowance, credit reservation, duplicate-request handling, refund, and finalization paths protect credits before AI work.
- Stripe checkout rejects unknown/tampered billing fields and uses server price allowlists.
- Stripe webhook rejects invalid/missing signatures, test-mode events in production, duplicate replays, and stale event snapshots.
- Extension message boundaries reject unknown/external/wrong-context messages and keep legacy password auth removed.
- Live Supabase verifier confirms required tables, RLS, expected policies, service-role-only grants for sensitive tables, expected indexes/constraints/functions, anon read blocking, and privacy-shape constraints.

### Remaining Risks

- Two-user API/RLS isolation still needs disposable Supabase user tokens for `npm run rls:test`.
- Env audit warnings should be cleaned before production: keep direct DB URLs server-only and remove ignored legacy Stripe price env names.
- Developer-only pages remain publicly servable as static UI shells; they do not bypass API authorization, but production exposure should stay intentional.
- Runtime abuse protection relies on the production Supabase rate-limit RPC and service-role configuration; the live verifier passed, but deployment monitoring should watch 429/503 behavior.

## Final Self-Review

- Attacker pass: free scans are gated by auth, validation, allowance, server-side reservation, idempotency, and refund logic; no client-controlled credit mutation path was found.
- Backend pass: protected routes inspected derive user identity from bearer tokens and scope user resources server-side.
- Supabase/RLS pass: migrations and live verifier support owner-scoped access and service-role-only protected mutations.
- Stripe pass: checkout uses allowlisted server prices; webhook signature/idempotency/current-state refresh checks are present and tested.
- Privacy pass: normal logs avoid full raw CV/job text and diagnostics are bounded; scan history/application render paths escape user text.
- Extension pass: scanning remains user-initiated; message boundaries and optional host access are covered by tests.
- QA pass: local automated coverage is strong; manual checklist now covers remaining browser, production-log, two-user, and payment QA.
