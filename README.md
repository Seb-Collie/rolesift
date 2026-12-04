# RoleSift - AI Job-Fit Review

RoleSift is a Chrome Extension MVP inspired by the public Base44 prototype at `https://role-sift-pro.base44.app/`. It reviews a role for salary realism, contract clarity, scam or ghost-job risk, role expectations, career value, commute/flexibility, and CV fit. The controlled-beta public extension is paste-only for job descriptions on non-RoleSift sites. Direct-capture code remains a private development/test surface and is not a public beta capability.

This version is intentionally no-bundler: it uses plain JavaScript, HTML, and CSS so it can be loaded into Chrome immediately. `npm run build` copies static assets into `public/` for Vercel; it does not compile a frontend framework.

For the current local testing, extension packaging, and Vercel deployment command flow, see [`DEVELOPMENT_AND_DEPLOYMENT.md`](DEVELOPMENT_AND_DEPLOYMENT.md).

## What Is Included

- Chrome Extension Manifest V3 configuration.
- Central scan-mode domain policy for restricted, approved-direct, and unknown sites.
- Private manual-paste scan mode in the side panel/popup for third-party job boards.
- Approved-source direct scan overlay for explicitly allowlisted RoleSift/employer sources.
- Selected-text fallback parser for approved direct-scan contexts.
- Slim side-panel overlay for approved direct-scan contexts.
- Popup with account status, real plan/credit display, and quick actions.
- Options page for backend URL, account connection, and sanitized profile preferences.
- Backend-enforced credit model:
  - Quick Check: 2 credits
  - Profile Match: 5 credits
  - Application Strategy: 10 credits
  - Same-job cached re-scan: 0 additional credits when the backend returns a cached result.
- MVP validation capture:
  - before-scan decision: Yes / Maybe / No
  - after-result decision: Prioritise / Consider after checking gaps / Deprioritise
  - optional simple result usefulness in the extension
  - one dedicated feedback form for fuller usefulness, trust, reuse, and willingness-to-pay feedback.
- Mock analysis engine so the extension works without a backend.
- Backend API abstraction for later AI integration.
- Static graduate-focused marketing website at `site/index.html`.
- Supabase email/password login and signup page at `site/login.html`.
- Student insights dashboard at `site/dashboard.html`.
- Server-authorized validation admin dashboard at `/admin/validation` for reviewing limited-access participant outcomes.
- Preview sandbox at `preview/index.html`.
- Preview scans use fixed demo analyses and do not spend credits, scan allowance, or API calls.

## File Structure

```text
rolesift-extension/
  manifest.json
  server.js
  stripe-webhook-server.mjs
  index.html
  api/
    account-status.js
    analyze-job.js
    auth-routes.js
    create-checkout-session.js
    scan-allowance.js
    scan-access.js
    scan-feedback.js
    supabase-auth.js
    supabase-db.js
  supabase/
    migrations/
      *.sql timestamped Supabase migrations
  site/
    index.html
    features.html
    trust-security.html
	    pricing.html
	    privacy.html
	    security.html
	    contact.html
	    refund-cancellation.html
	    privacy-policy.html
	    cancellation-refund.html
	    contact-support.html
	    login.html
    create-account.html
    confirm-email.html
    dashboard.html
    settings.html
    setup.html
    download-extension.html
    extension-options.html
    developer.html
    developer-dashboard.html
    app.js
    site.css
    site.js
  src/
    background/index.js
    content/index.js
    content/extractors/googleJobs.js
    content/extractors/linkedinJobs.js
    content/extractors/genericSelection.js
    lib/shared.js
    lib/apiClient.js
    popup/popup.html
    popup/popup.css
    popup/popup.js
    options/options.html
    options/options.css
    options/options.js
    prompts/jobAnalysisPrompt.js
  preview/
    index.html
    preview.css
    preview.js
```

## MVP Validation Test Loop

RoleSift's immediate limited-access question is: do students change their application decision after using the scanner?

For each test scan, the overlay now asks:

1. Before seeing the result: `Yes`, `Maybe`, or `No`.
2. After seeing the result: `Prioritise`, `Consider after checking gaps`, or `Deprioritise`.
3. Optional quick usefulness: `Yes`, `Somewhat`, or `No`.

Longer participant feedback lives on the single dedicated feedback page at `/site/feedback.html`. Do not duplicate long survey prompts inside the extension.

Apply the Supabase migration:

```sql
supabase/migrations/20260504000000_create_scan_validation_events.sql
supabase/migrations/20260506000000_create_beta_feedback.sql
```

The scan validation table stores decisions and optional usefulness only. The feedback table stores general participant survey responses. Neither table should store raw CV text or raw job descriptions. If a migration is not applied, scans still run, but feedback persistence returns a migration-required error.

### Internal Validation Admin Dashboard

Open the server-authorized dashboard at:

```text
http://127.0.0.1:4173/admin/validation
```

On Vercel it is available at:

```text
https://your-rolesift-domain.example/admin/validation
```

The page itself is static, but all participant metrics come from `GET /api/admin/validation-summary`, which requires:

- a valid Supabase user session;
- server-side admin authorization;
- `SUPABASE_SERVICE_ROLE_KEY` configured only in the backend environment;
- the `scan_results` and `scan_validation_events` migrations applied for useful scan/feedback data.

Admin authorization currently supports these safe server-side gates:

1. `ADMIN_USER_IDS`, a comma-separated allowlist of immutable Supabase user UUIDs.
2. `ADMIN_EMAILS`, a comma-separated allowlist of trusted authenticated account emails.

There is no built-in admin identity and the gate denies access when both allowlists are empty. A browser-editable field or `profiles.role` value cannot grant admin access.

The dashboard shows total scans, completed scans, unique participants, verdict distribution, decision-change percentage, scan usefulness/trust averages where available, estimated hours saved, recent scan outcomes, and separate general feedback responses. It also includes an admin-only CSV export of non-sensitive scan validation fields.

When an authorised admin opens `site/dashboard.html`, the student dashboard is replaced by an internal admin dashboard shell with links to `/admin/validation`, account/credit status, scan/credit checks, Stripe/webhook checklist notes, Supabase migration reminders, and privacy/security links. Normal authenticated users still see the student dashboard.

To grant an explicitly configured test account one-time testing credits through the server-side credit ledger, set `ADMIN_TEST_CREDIT_EMAIL` (and optionally `ADMIN_TEST_CREDIT_AMOUNT`, up to 1000), then run:

```bash
npm run grant:admin-test-credits
```

The script reads server env vars locally, resolves the explicitly configured email from `public.profiles`, and inserts one `scan_credit_events` row with `event_type = 'admin_test_credit_grant'`, `source = 'admin_test'`, and the configured credit amount if it does not already exist. It does not print secrets and is idempotent. The same grant can also be triggered from the admin dashboard button, which calls the server-only `POST /api/admin/grant-test-credits` endpoint.

Privacy guardrails:

- raw CV text is not displayed;
- raw job descriptions are not displayed;
- scan summaries come only from safe `scan_results.result_json` fields;
- the admin allowlist and service-role key are never sent to the browser;
- existing RLS policies are not weakened.

For manual test instructions and sample job descriptions, see [`TESTING.md`](TESTING.md).

## Local Website And Preview

From this folder:

```bash
npm run dev
```

Then open:

```text
http://127.0.0.1:4173/
```

Useful local pages:

```text
http://127.0.0.1:4173/site/index.html
http://127.0.0.1:4173/site/login.html
http://127.0.0.1:4173/site/dashboard.html
http://127.0.0.1:4173/admin/validation
http://127.0.0.1:4173/site/developer-dashboard.html
http://127.0.0.1:4173/site/setup.html
http://127.0.0.1:4173/site/developer.html
http://127.0.0.1:4173/preview/index.html
http://127.0.0.1:4173/src/options/options.html
```

The website is now positioned for students, graduates, and early-career applicants doing high-volume applications. The preview simulates a LinkedIn job page and loads the same content overlay used by the extension.
The site, login, dashboards, preview, setup page, options page, and developer guide all link back to each other so you can move through the project without touching the file tree.

For auth and backend route testing, use the local Node server instead of the Python static server. The Python server can serve files, but it cannot handle `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/refresh`, or `/api/analyze-job`.

```bash
npm run dev
```

Or, if `npm` is not available in your shell:

```bash
node server.js
```

That serves the same static files and also handles:

```text
POST http://127.0.0.1:4173/api/auth/signup
POST http://127.0.0.1:4173/api/auth/login
POST http://127.0.0.1:4173/api/auth/logout
POST http://127.0.0.1:4173/api/auth/refresh
POST http://127.0.0.1:4173/api/analyze-job
GET  http://127.0.0.1:4173/api/account-status
GET  http://127.0.0.1:4173/api/admin/validation-summary
GET  http://127.0.0.1:4173/api/dashboard-summary
GET  http://127.0.0.1:4173/api/export-data
DELETE http://127.0.0.1:4173/api/delete-scan-history
DELETE http://127.0.0.1:4173/api/delete-profile-data
GET  http://127.0.0.1:4173/api/profile-settings
POST http://127.0.0.1:4173/api/profile-settings
GET  http://127.0.0.1:4173/api/scan-history
GET  http://127.0.0.1:4173/api/scan-allowance
GET  http://127.0.0.1:4173/api/supabase-config
```

If you intentionally need a file-only static server, run `npm run static`. Signup and login will not work on that server.

If port `4173` is already in use, run the Node server on another port:

```bash
PORT=4174 npm run dev
```

Or:

```bash
PORT=4174 node server.js
```

## MVP Smoke Harness

Run the lightweight API smoke harness against the local Node dev server:

```bash
npm run dev
```

In another terminal:

```bash
npm run smoke
```

The smoke harness intentionally does not print or require Supabase, Stripe, or OpenAI secrets. It performs true HTTP checks against the running dev server for unauthenticated API guards and checkout method handling, then uses an in-process authenticated route harness for validation and missing-OpenAI checks that must not touch real credits.

Covered smoke checks:

- `GET /api/account-status` without auth returns `401 AUTHENTICATION_REQUIRED`.
- `POST /api/analyze-job` without auth returns `401 AUTHENTICATION_REQUIRED`.
- Invalid `job_text` returns `400 NO_JOB_TEXT`.
- Missing OpenAI config returns `503 AI_BACKEND_NOT_CONFIGURED`.
- The missing-OpenAI path does not call `recordSuccessfulScan`.
- `GET /api/create-checkout-session` returns `405 Method not allowed`.

To smoke a different local port or deployment origin:

```bash
ROLESIFT_SMOKE_BASE_URL=http://127.0.0.1:4174 npm run smoke
```

## Two-User RLS/Security Harness

Use the two-user RLS harness to verify that User A cannot read, export, update, or delete User B's RoleSift data through the app endpoints or direct Supabase REST reads.

Start the RoleSift server:

```bash
npm run dev
```

In a second terminal, provide Supabase access tokens for two different disposable test users:

```bash
ROLESIFT_USER_A_TOKEN=... ROLESIFT_USER_B_TOKEN=... npm run rls:test
```

Optional variables:

```bash
ROLESIFT_RLS_BASE_URL=http://127.0.0.1:4173
ROLESIFT_USER_A_ID=...
ROLESIFT_USER_B_ID=...
ROLESIFT_RLS_RUN_MUTATION=1
ROLESIFT_RLS_RUN_DESTRUCTIVE=1
```

Safety notes:

- Do not paste or commit tokens. The harness reads tokens from environment variables and never prints them.
- Use disposable accounts for mutation and delete probes.
- By default, the harness avoids destructive deletes and profile mutation.
- `ROLESIFT_RLS_RUN_MUTATION=1` tests that `POST /api/profile-settings` ignores a malicious `user_id` for User B and only updates User A, then attempts to restore User A's original settings.
- `ROLESIFT_RLS_RUN_DESTRUCTIVE=1` calls delete privacy endpoints with a malicious `user_id` query. These endpoints should still operate only under User A's token. Run this only with disposable data.

The harness checks:

- `GET /api/account-status`
- `GET /api/export-data`
- `GET /api/profile-settings`
- `GET /api/dashboard-summary`
- `GET /api/scan-history`
- optional `POST /api/profile-settings`
- optional `DELETE /api/delete-scan-history`
- optional `DELETE /api/delete-profile-data`
- direct Supabase REST reads for `profiles`, `cvs`, `job_scans`, `usage_events`, `subscriptions`, `consent_records`, `scan_results`, `scan_credit_events`, and optional `profile_preferences` / `credit_balances` tables if present.

Manual two-user test plan:

1. Apply all Supabase migrations listed in this README.
2. Create User A and User B in Supabase Auth and confirm both emails.
3. Sign in as each user and create distinct profile settings, scan results, usage events, and subscription state where possible.
4. Run the harness with User A and User B access tokens.
5. Confirm User A responses show only User A identity/data or return `401` / `403`.
6. Re-run with User A and User B swapped.
7. In Supabase SQL Editor, confirm every user-data table has RLS enabled and owner policies using `auth.uid() = user_id`.
8. Attempt direct Supabase REST reads as User A for rows where `user_id = User B`; expected result is zero rows or a permission error.
9. Attempt direct updates/deletes against User B rows as User A using disposable data; expected result is zero rows affected or a permission error.
10. Confirm Stripe webhook/service-role writes remain server-only and are not callable from authenticated user endpoints.

Credit integrity note: current scan allowance is enforced from immutable `scan_credit_events` when the migration is applied. `DELETE /api/delete-scan-history` may delete user-facing scan history and legacy `usage_events`, but it does not delete credit ledger rows.

## Login And Dashboards

The student login now uses Supabase Auth when served through the Node dev server:

- Required public auth variables are read from `.env.local` by `server.js`: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- These variables must be non-empty for signup/login to work locally.
- `server.js` loads `.env.local` before API routes are imported. It uses `dotenv` when installed and falls back to its local parser if dependencies have not been installed yet.
- Server startup logs only whether required env vars are present, never their values.
- `SUPABASE_SERVICE_ROLE_KEY` may exist in `.env.local` for trusted server-only work such as Stripe subscription updates and scan-result cache writes.
- Frontend code only receives the public Supabase URL and anon key at runtime through `/api/supabase-config`.
- `SUPABASE_SERVICE_ROLE_KEY` must never be used in frontend or Chrome extension code.
- Signup, login, and logout are available from `site/login.html`.
- On authenticated signup/login, the app attempts to create a `profiles` row through RLS. If the migration has not been applied yet, signup/login still works and the app reports the migration TODO.
- If profile creation is blocked by RLS, the auth endpoint returns `profileStatus.reason = "profile_rls_rejected"` with a safe cause and minimal fix. Usually the fix is to apply the profiles grants and the `profiles_select_own` / `profiles_insert_own` policies from `supabase/migrations/20260501000000_create_rolesift_user_data.sql`.
- Dashboard, setup/profile, and scan preview pages redirect to login when no Supabase session exists.
- The student dashboard reads real authenticated account and scan data through `/api/dashboard-summary`. It uses RLS-backed `profiles`, `subscriptions`, `usage_events`, and `scan_results` data where those migrations are present.
- Authenticated dashboard responses return safe display summaries only. They do not return raw CV text or raw job descriptions.
- Application planned/completed counts are not faked. They remain labelled as not tracked until a real application-tracking table and privacy flow exist.
- Public login pages do not expose developer credentials or internal dashboard controls.
- Internal developer metrics and plan editing must stay behind server-side authorization before public exposure.

Do not treat this as full production authorization yet. The RLS migration below must be applied before storing user data, and production still needs server-side encryption, audit logs, user-facing export/deletion controls, and a privacy policy before storing CV/profile/job application data.

## Supabase Database Schema And RLS

The project includes manual Supabase migrations at:

```text
supabase/migrations/20260501000000_create_rolesift_user_data.sql
supabase/migrations/20260502000000_profile_creation_notes.sql
supabase/migrations/20260503000000_create_scan_results_cache.sql
supabase/migrations/20260503010000_add_profile_preferences_to_profiles.sql
supabase/migrations/20260503020000_create_scan_credit_events.sql
supabase/migrations/20260504000000_create_scan_validation_events.sql
supabase/migrations/20260505000000_create_job_fit_profiles.sql
supabase/migrations/20260505010000_add_consent_record_context.sql
supabase/migrations/20260506000000_create_beta_feedback.sql
supabase/migrations/20260507000000_create_beta_trials.sql
supabase/migrations/20260508000000_create_beta_access.sql
supabase/migrations/20260508010000_add_beta_profile_match_allowance.sql
supabase/migrations/20260508020000_rename_paid_plans_starter_plus_pro.sql
supabase/migrations/20260508030000_lock_profile_plan_client_writes.sql
supabase/migrations/20260508040000_create_operational_reliability_tables.sql
supabase/migrations/20260508050000_atomic_scan_credit_reservations.sql
supabase/migrations/20260509010000_add_start_date_preferences_to_profiles.sql
supabase/migrations/20260509020000_scan_credit_request_id_idempotency.sql
supabase/migrations/20260509160000_bind_scan_credit_idempotency_fingerprint.sql
supabase/migrations/20260510090000_production_schema_rls_readiness_fixups.sql
supabase/migrations/20260510110000_extension_auth_code_replay_protection.sql
supabase/migrations/20260510120000_revoke_sensitive_authenticated_write_grants.sql
supabase/migrations/20260510130000_shared_api_rate_limits.sql
supabase/migrations/20260510180000_add_compact_profile_summaries.sql
supabase/migrations/20260510190000_create_invite_code_credit_grants.sql
supabase/migrations/20260511090000_pre_ai_private_beta_scan_reservations.sql
supabase/migrations/20260511100000_validate_encrypted_cv_envelope.sql
supabase/migrations/20260511110000_invite_code_grants_private_beta_allowance.sql
supabase/migrations/20260511120000_revoke_invite_code_redemptions_authenticated_write.sql
supabase/migrations/20260511130000_enforce_job_scan_and_profile_privacy.sql
supabase/migrations/20260513120000_extend_scan_results_structured_fields.sql
supabase/migrations/20260513130000_add_scan_result_score_outputs.sql
supabase/migrations/20260514100000_add_scan_source_policy_fields.sql
supabase/migrations/20260514110000_private_scan_history_metadata.sql
```

Together they create and harden these app-owned tables:

```text
profiles
cvs
job_scans
usage_events
subscriptions
consent_records
scan_results
scan_credit_events
scan_validation_events
job_fit_profiles
beta_feedback
beta_trials
beta_access
stripe_webhook_events
operational_error_events
extension_auth_code_exchanges
api_rate_limits
invite_codes
invite_code_redemptions
```

RLS is enabled on the app-owned tables created by these migrations. User data tables are owner-scoped through `auth.uid() = user_id`; legacy access rows are scoped to the authenticated email; invite redemptions are scoped to the redeeming user; and operational, rate-limit, extension auth exchange, and invite-code administration tables are service-role-only or otherwise restricted. There is no public/anon access to CVs, job descriptions, scan history, usage events, subscriptions, consent records, legacy access state, operational logs, or invite-code administration data.

Profile creation is handled at the app/API level after signup, login, and app load with the logged-in user's access token. This keeps profile inserts under RLS, so `profiles.user_id` must equal `auth.uid()`. Do not create a trigger on `auth.users` for this MVP; Supabase hosted projects may reject that with `must be owner of relation users`.

Subscription rows are readable by the owning user, but there are no authenticated insert/update/delete policies for `subscriptions`. Stripe webhook and trusted server-side subscription/cache logic must run only on the backend and use server-only credentials. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the website, extension, popup, options page, or content script.

The schema is ready for encrypted storage only:

- `cvs.encrypted_cv_text` is for encrypted CV payloads.
- `job_scans.encrypted_job_description` is for encrypted job listing payloads.
- Raw CV text and raw job descriptions should not be written to Supabase until server-side encryption is implemented.
- `profiles` also stores non-sensitive preferences such as display name, target roles, target salary, location, remote preference, contract preference, skills, dealbreakers, and career goals after applying `20260503010000_add_profile_preferences_to_profiles.sql`.
- Raw CV text is intentionally excluded from `profiles`.
- `api/supabase-db.js` rejects raw `cvText`, `rawCvText`, `jobDescription`, and `rawJobDescription` inputs for storage helpers.
- `scan_results` stores scan fingerprints, lightweight job labels, result JSON, and credits charged so duplicate scans can be returned without charging again. It must not store raw job text or raw CV text. Authenticated users can read/delete their own cached results; inserts are backend-only through trusted server-side code.
- `scan_credit_events` is the immutable server-side credit ledger. Authenticated users can select their own rows for export/transparency, but they cannot insert, update, or delete ledger rows. Backend/service-role code writes ledger entries only after successful scans. Privacy scan-history deletion must not delete this table.
- `job_fit_profiles` stores reviewed structured job-fit profile JSON only after explicit storage consent. `raw_cv_stored` is always false; the original CV text/file is not stored.
- `consent_records` stores explicit CV/profile processing and profile-storage consent records. Apply `20260505010000_add_consent_record_context.sql` to add consent version/source context columns used by the MVP flow.
- Later May migrations add feedback/trials/access compatibility tables, paid-plan key normalization, profile plan write lockdown, operational reliability tables, atomic scan credit reservation/refund RPCs, request idempotency, start-date preferences, production RLS/grant hardening, extension auth code replay protection, shared API rate limits, compact profile summaries, invite-code credit grants, invite-access pre-AI reservations, encrypted CV envelope validation, and JSON privacy constraints for scan/profile payloads.

### Apply Migrations

Prefer Supabase CLI-managed applies for staging and production:

```bash
supabase db push
```

The CLI records applied versions in Supabase migration history. If you paste migration SQL directly into the Supabase SQL Editor, the schema changes can succeed without matching rows in the migration history table. That can desync the remote schema from local migration history, causing later `supabase db push` runs to re-attempt already-applied changes or report drift. If you use SQL Editor for an emergency/manual apply, keep a timestamped checklist of exactly which files were run and reconcile migration history before returning to CLI-managed deploys.

Option A, Supabase SQL Editor:

1. Open your Supabase project.
2. Go to SQL Editor.
3. Paste and run the full contents of every migration file listed above in timestamp order, from `20260501000000_create_rolesift_user_data.sql` through `20260511130000_enforce_job_scan_and_profile_privacy.sql`. Record each filename externally because SQL Editor does not reliably preserve CLI migration history.
4. Treat `20260502000000_profile_creation_notes.sql` as operational guidance. It is comment-only, but still record that you reviewed it when tracking manual applies.
5. Do not run any `auth.users` trigger SQL for this MVP.
6. Confirm RLS is enabled for all app-owned tables in Table Editor, including `scan_results`, `scan_credit_events`, `scan_validation_events`, `job_fit_profiles`, `beta_access`, `beta_trials`, `beta_feedback`, `stripe_webhook_events`, `operational_error_events`, `extension_auth_code_exchanges`, `api_rate_limits`, `invite_codes`, and `invite_code_redemptions`.
7. Confirm `public.profiles` has the profile preference and start-date preference columns from the later profile migrations.
8. If you already created a test user before this fix, use the manual one-row backfill pattern in `supabase/migrations/20260502000000_profile_creation_notes.sql`.

Option B, Supabase CLI if you have it configured:

```bash
supabase db push
```

This repo does not print or require secret values. Local auth still expects these env var names to exist in `.env.local` when using the Node server. For new sales, Pro uses STRIPE_PRO_MONTHLY_PRICE_ID (£7.99 GBP monthly). Retain existing subscription price mappings separately; see docs/free-pro-foundation.md.

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
ROLESIFT_ACQUISITION_MODE
ROLESIFT_SUPPORT_EMAIL
PAID_CHECKOUT_ENABLED
PUBLIC_PAID_CHECKOUT_ENABLED
STRIPE_SECRET_KEY
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
STRIPE_WEBHOOK_SECRET
STRIPE_PRO_MONTHLY_PRICE_ID
ROLESIFT_PRO_OFFER_READY
STRIPE_BILLING_PORTAL_CONFIGURATION_ID
STRIPE_STARTER_PRICE_ID
STRIPE_PLUS_PRICE_ID
STRIPE_PRO_PLAN_PRICE_ID
APP_BASE_URL
ADMIN_EMAILS
```

`NEXT_PUBLIC_SUPABASE_URL` must be the Supabase project API URL from Supabase Project Settings -> API. It should look like:

```text
https://YOUR_PROJECT_REF.supabase.co
```

Do not use the Supabase dashboard/project page URL for `NEXT_PUBLIC_SUPABASE_URL`; that page cannot serve `/auth/v1/signup` and will make signup return `404`.

The local Node server will try to normalize an accidental dashboard/project URL at runtime and log a warning without printing the value, but `.env.local` should still be corrected to the API URL.

`APP_BASE_URL` is used by backend auth and checkout routes when building Supabase email-confirmation redirects and Stripe Checkout return URLs. Use `http://127.0.0.1:4173` for local dev and your deployed HTTPS domain for Vercel, for example `https://your-rolesift-domain.example`. If `APP_BASE_URL` is missing, server routes fall back to the current request origin.

Vercel environment variable checklist:

```text
APP_BASE_URL=https://your-rolesift-domain.example
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
PAID_CHECKOUT_ENABLED=false
PUBLIC_PAID_CHECKOUT_ENABLED=false
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
STRIPE_PRO_MONTHLY_PRICE_ID=price_...
ROLESIFT_PRO_OFFER_READY=false
STRIPE_BILLING_PORTAL_CONFIGURATION_ID=bpc_...
# Existing-customer recognition: retain these values.
STRIPE_STARTER_PRICE_ID=price_...
STRIPE_PLUS_PRICE_ID=price_...
STRIPE_PRO_PLAN_PRICE_ID=price_...
ROLESIFT_USE_OPENAI=true
OPENAI_API_KEY=...
OPENAI_MODEL=...
# Profile extraction, server-side only:
ROLESIFT_USE_OPENAI_PROFILE=true
OPENAI_PROFILE_MODEL=...
OPENAI_PROFILE_TIMEOUT_MS=30000
OPENAI_PROFILE_MAX_OUTPUT_TOKENS=1800
OPENAI_TIMEOUT_MS=45000
OPENAI_TIMEOUT_QUICK_MS=20000
OPENAI_TIMEOUT_FULL_MS=35000
OPENAI_TIMEOUT_DEEP_MS=50000
ADMIN_USER_IDS=00000000-0000-4000-8000-000000000001
ADMIN_EMAILS=admin@example.com
ADMIN_TEST_CREDIT_EMAIL=admin-test@example.com
```

Optional checkout override variables are supported, but should usually be left unset so the app can use `APP_BASE_URL`:

```text
ROLESIFT_CHECKOUT_SUCCESS_URL
ROLESIFT_CHECKOUT_CANCEL_URL
STRIPE_SUCCESS_URL
STRIPE_CANCEL_URL
```

Optional AI model, timeout, and output-length overrides:

```text
OPENAI_MODEL_QUICK=...
OPENAI_MODEL_FULL=...
OPENAI_MODEL_DEEP=...
OPENAI_MAX_OUTPUT_TOKENS=1200
OPENAI_MAX_OUTPUT_QUICK_TOKENS=450
OPENAI_MAX_OUTPUT_FULL_TOKENS=1000
OPENAI_MAX_OUTPUT_DEEP_TOKENS=1600
```

For GPT-5.4 and newer models, RoleSift requests low-latency defaults when no explicit tuning variables are set: Quick uses `reasoning.effort=none` with low verbosity, Full uses low reasoning and low verbosity, and Deep uses low reasoning with medium verbosity. A practical model router to evaluate is GPT-5.6 Luna for Quick and GPT-5.6 Terra for Full/Deep. Keep the existing model available as a rollback and compare latency, grounding pass rate, recommendation stability, and tier differentiation before changing production model variables.

Repairable evidence-grounding drift is now corrected and revalidated locally after the first model response. A second provider request is reserved for output that cannot be repaired safely, which avoids doubling latency for harmless quote/evidence deviations without weakening fail-closed validation.

`OPENAI_TIMEOUT_MS` is the fallback request timeout. The scan-specific timeout variables override it by tier. Keep Vercel Hobby function duration at or below 60 seconds; the default Deep timeout is 50 seconds to leave time for response handling.

OpenAI profile extraction uses the Responses API with structured `json_schema` output by default. It intentionally does not send optional reasoning or verbosity tuning fields; keep profile extraction tuning env vars unset in Vercel.

Do not set any production/Vercel checkout or auth redirect URL to `localhost` or `127.0.0.1`.

`SUPABASE_SERVICE_ROLE_KEY` is reserved for server-only webhook/cache/admin work and is not used by frontend or Chrome extension code.

Stripe sandbox price IDs are not secrets, but `.env.local` is still gitignored and must not be committed. Add the current sandbox price IDs in this shape:

```text
STRIPE_PRO_MONTHLY_PRICE_ID=price_...
ROLESIFT_PRO_OFFER_READY=false
STRIPE_BILLING_PORTAL_CONFIGURATION_ID=bpc_...
# Existing-customer recognition: retain these values.
STRIPE_STARTER_PRICE_ID=price_...
STRIPE_PLUS_PRICE_ID=price_...
STRIPE_PRO_PLAN_PRICE_ID=price_...
```

`ROLESIFT_ACQUISITION_MODE` is the authoritative server-side launch mode. It accepts `private_beta`, `public_free`, or `public_paid` and safely defaults to `private_beta` when unset. `public_free` with both checkout flags disabled is the recommended monitored-launch configuration. `public_paid` is rejected unless both checkout flags, the new Pro price, the webhook secret, a management-only billing portal configuration, `ROLESIFT_PRO_OFFER_READY=true`, and `STRIPE_RECONCILIATION_READY=true` are present and consistent. The public `/api/supabase-config` response exposes only the validated mode, invite/signup gates, checkout availability, and configured public support address.

Run the redaction-safe launch checks before changing production configuration:

```bash
node scripts/check-acquisition-config.js
node scripts/public-launch-preflight.js --public-production --expect-mode=public_free
```

See `docs/acquisition-modes-and-support-runbook.md` for the exact mode matrix and support ownership checklist.

Do not set legacy Stripe price variables such as `STRIPE_PRO_PRICE_ID` or `STRIPE_SPRINT_PRICE_ID`. New checkout uses only `STRIPE_PRO_MONTHLY_PRICE_ID`. Webhooks and reconciliation also recognise `STRIPE_STARTER_PRICE_ID`, `STRIPE_PLUS_PRICE_ID`, and `STRIPE_PRO_PLAN_PRICE_ID` for existing customers. Both prices retain the Pro plan key, but only the distinct new-sale price receives `pro_200_monthly`: 200 completed scans shared across all depths per Stripe monthly billing period. Legacy Pro retains 100 weekly credits; each configured price ID must belong to exactly one plan. Do not remove existing mappings or migrate subscriptions. Keep `ROLESIFT_PRO_OFFER_READY=false` until the monthly quota migration and sandbox billing checks are complete.

The RoleSift dev/preview server and Stripe webhook listener are separate:

```bash
npm run dev
node stripe-webhook-server.mjs
stripe listen --forward-to http://127.0.0.1:4242/webhook
```

Open the frontend preview at `http://127.0.0.1:4173/preview/index.html`. Do not use that frontend URL as the Stripe webhook endpoint; webhooks forward to `http://127.0.0.1:4242/webhook`.

For Vercel/production webhook testing, configure Stripe to send events to:

```text
https://YOUR_DEPLOYMENT_DOMAIN/api/stripe-webhook
```

That route verifies `STRIPE_WEBHOOK_SECRET`, handles `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`, then upserts `public.subscriptions` and synchronizes `public.profiles.plan` using server-only Supabase credentials.

`/api/supabase-config` returns only public browser config fields:

```text
supabaseUrl
supabaseAnonKey
paidCheckoutEnabled
acquisitionMode
acquisitionConfigured
signupEnabled
inviteRequired
supportEmail
```

### Supabase Auth Dashboard Settings

In your Supabase dashboard, manually check:

1. Authentication -> Sign In / Providers -> Email is enabled.
2. Email/password signup is enabled.
3. Site URL is set to your production RoleSift URL, for example the same HTTPS origin used for `APP_BASE_URL`. For local-only testing, `http://127.0.0.1:4173` is acceptable.
4. Redirect URLs include:
   - `http://127.0.0.1:4173/**`
   - `http://127.0.0.1:4173/site/confirm-email.html`
   - `http://localhost:4173/**`
   - `http://localhost:3000/**`
   - your Vercel/production domain, for example `https://your-rolesift-domain.example/**`.
5. Email confirmation can be on or off. If it is on, signup sends users to `/site/confirm-email.html`; after confirming, users return to RoleSift and log in.

### Server-Side Database Helpers

`api/supabase-db.js` exports helper functions for future backend routes:

```text
getUserProfile
createUserProfileIfMissing
saveCv
getUserCv
deleteCv
saveJobScan
listJobScans
deleteJobScan
recordUsageEvent
getSubscription
recordConsent
```

These helpers call Supabase REST with the current user's bearer token, so RLS still applies. They do not use `SUPABASE_SERVICE_ROLE_KEY`.

### Manual Two-User RLS Test Checklist

1. Create two Supabase Auth users: User A and User B.
2. Sign in as User A and insert one row in each user-data table with `user_id = auth.uid()`.
3. Sign in as User B and run `select *` against each table through the Supabase client or REST API. User A rows must not appear.
4. As User B, attempt to update or delete User A rows by id. The request should affect zero rows or be rejected by RLS.
5. As User B, attempt to insert a row using User A's `user_id`. The insert must be rejected.
6. As User B, attempt to insert `usage_events` with `scan_id` pointing at User A's scan. The insert must be rejected.
7. Test an unauthenticated/anon request. It must not read, insert, update, or delete rows in these tables.

## Load As A Chrome Extension

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this `rolesift-extension` folder. Its public manifest key fixes the unpacked development ID to the private-QA identity required by secure extension login.
5. Visit a page and open RoleSift:
   - Restricted sites such as LinkedIn, Indeed, Glassdoor, Reed, Totaljobs, Milkround, Gradcracker, Bright Network, targetjobs, GTI, and Prospects use the manual-paste popup/side-panel flow with no page capture, overlay, auto-scan, auto-expand, or bulk/search-results scanning.
   - Approved RoleSift-owned, employer-submitted, API/partner, or explicitly allowlisted domains can use direct scan.
   - Unknown domains default to the safer private current-job/manual fallback flow unless they are added to the approved-direct allowlist.

## Test Checklist

- Website homepage loads at `/site/index.html`.
- Login page loads at `/site/login.html`.
- A student can create an account from `/site/create-account.html` with Supabase email/password auth.
- Confirmation waiting page loads at `/site/confirm-email.html`.
- Extension setup page loads at `/site/download-extension.html`.
- Student dashboard loads after Supabase login.
- Internal developer dashboards are intentionally unavailable on the public site.
- Setup/profile page loads at `/site/setup.html`.
- Extension sandbox loads at `/preview/index.html`.
- RoleSift panel opens in the sandbox.
- Preview Full + CV scan returns a mock result without deducting credits.
- Extension options no longer store raw CV drafts by default; structured profile preferences may be cached locally for extension use.
- Popup opens from the Chrome toolbar after loading unpacked.
- Selected-text scan appears in the right-click menu on normal pages.
- No real API keys are present in the extension.

## Test Account Creation Locally

Use the Node server, because the static Python server cannot serve auth API/config routes:

```bash
npm install
node server.js
```

Then open:

```text
http://127.0.0.1:4173/site/login.html
```

Test flow:

1. Use the `Create an account` link to open `/site/create-account.html`.
2. Enter a valid email and a password of at least 8 characters.
3. Click `Create account`.
4. If Supabase email confirmation is enabled, RoleSift opens `/site/confirm-email.html`. Check the inbox, confirm the email, then return to login.
5. If Supabase email confirmation is disabled, Supabase may return an active session and RoleSift can open setup immediately.
6. Try a wrong password to confirm the login page shows `Wrong email or password.`
7. Try an existing email during signup to confirm the create-account page shows the already-registered error.
8. In the Chrome extension popup, configure a backend URL in Options, log out, and confirm the popup shows `Log in to scan this job`.

To verify profile creation:

1. In Supabase, open Authentication -> Users and copy the test user's id.
2. Open Table Editor -> `public.profiles`.
3. Confirm there is one row where `user_id` equals the Auth user id.
4. Confirm `email` matches the Auth user email and `plan` is `free`.
5. Sign up or log in again with the same user and confirm no duplicate profile row is created.

If you edited `.env.local`, stop and restart `node server.js`. The server reads env vars at startup.

## Profile Setup Persistence

`/site/setup.html` is an authenticated flow: profile details, CV/profile input, extracted CV-facts review, job preferences, final confirmation, and extension setup. Basic profile preferences save through `POST /api/profile-settings` into the signed-in user's own RLS-protected `public.profiles` row.

`/site/settings.html` also loads and saves the same backend preferences. The visible save state now reflects the authenticated backend result instead of browser-only storage.

CV text is not sent to `/api/profile-settings` and is not stored in `public.profiles`. The setup flow supports privacy-conscious extraction from either pasted text or a PDF/DOCX/TXT upload up to 5MB. Paste or TXT is recommended for MVP accuracy; PDF upload is best-effort where the file contains readable text. `POST /api/profile/extract` extracts text in request memory, uses server-side `pdf-parse` with several parser modes for PDF text extraction, tries a direct `pdfjs-dist` positioned-text fallback for designed PDFs, then uses the lightweight stream parser only as a final fallback. It quality-checks extracted text with a multi-signal good/partial/failed score before AI extraction. Failed PDF text extraction stops before AI and returns a safe fallback code such as `pdf_text_unreadable` or `pdf_text_fragmented`; the setup UI then shows an inline paste-CV-text fallback. Readable CV/profile text is sent to OpenAI API server-side for factual CV-detail extraction when `ROLESIFT_USE_OPENAI_PROFILE=true` and profile AI env vars are configured, then the user reviews and edits those CV facts. Job search preferences are collected manually in the next step. `POST /api/profile/save` saves only the reviewed structured profile, combining `cv_facts` and `job_preferences`, after explicit storage consent. Legacy aliases (`/api/extract-profile` and `/api/job-fit-profile`) remain available for compatibility. Direct OpenAI PDF/file fallback is not enabled in this MVP; keep `ENABLE_OPENAI_PDF_FILE_FALLBACK=false` unless privacy copy, cost review, and evidence validation are updated. The original CV text/file is discarded after extraction/save and is not copied into extension storage.

The saved structured profile lives in `public.job_fit_profiles` after applying `supabase/migrations/20260505000000_create_job_fit_profiles.sql`. RLS restricts rows to `auth.uid() = user_id`, and `raw_cv_stored` is always `false`.

## MVP Privacy Controls

`/site/settings.html` includes five signed-in privacy controls:

- `Export my data` calls `GET /api/export-data` and downloads account-associated application, operational, and billing metadata after server-side authentication.
- `Delete scan history` calls `DELETE /api/delete-scan-history` and removes `scan_results`, `usage_events`, and `job_scans` rows where the user's RLS policies allow deletion. It preserves `scan_credit_events`.
- `Delete profile/preferences` calls `DELETE /api/delete-profile-data`, clears preference fields in `public.profiles`, and deletes `cvs`, `job_fit_profiles`, and `consent_records` rows where allowed.
- `Delete job-fit profile` calls `DELETE /api/job-fit-profile` and removes only the saved structured profile.
- `Delete my account` calls `DELETE /api/delete-account`, requires the current password plus exact `DELETE` confirmation, and creates a durable service-only deletion request. The leased, idempotent workflow blocks new checkout, closes the stored Stripe customer, removes non-cascading data, and deletes the Supabase Auth user last. Partial failures are checkpointed for retry or manual review. Stripe or other providers may retain records required for legal, tax, accounting, dispute, fraud-prevention, or security purposes.

The narrower scan/profile controls preserve the Supabase Auth user, subscription state, and credit ledger as described above. Full account deletion is separate and irreversible.

## Extension Setup Page

`/site/download-extension.html` explains the current unpacked Chrome extension install flow. RoleSift is not presented as publicly available in the Chrome Web Store until that submission actually exists.

## Backend Contract

The extension works with mocks until a backend URL is configured in Options. When configured, it posts to the backend only. The extension must never call OpenAI directly.

Local backend route:

```text
POST /api/analyze-job
```

Configured extension route:

```text
POST {backendUrl}/api/analyze-job
```

Payload sent by the extension:

```json
{
  "job_text": "Clean job listing text...",
  "job_fit_profile": {
    "education_level": "Undergraduate degree",
    "degree_subject": "Marketing",
    "skills": ["Excel", "analytics", "research"],
    "experience_summary": ["Marketing society campaign project"]
  },
  "scan_type": "quick",
  "jobMetadata": {
    "title": "Frontend Engineer",
    "company": "Example Ltd",
    "location": "London",
    "salaryRange": "GBP 45,000 - 55,000"
  },
  "preferences": {
    "targetSalary": "45000",
    "salaryCurrency": "GBP",
    "remotePreference": "hybrid"
  }
}
```

Expected response shape:

```json
{
  "ok": true,
  "result": {
    "fitScore": 84,
    "riskScore": 12,
    "decision": "High Potential",
    "overallVerdict": "apply",
    "overallScore": 84,
    "confidence": "medium",
    "summary": "Short verdict.",
    "scores": {
      "cvFit": 79,
      "salaryRealism": 88,
      "contractClarity": 82,
      "scamRisk": 95,
      "careerValue": 80,
      "commuteFlexibility": 86,
      "roleExpectationClarity": 78
    },
    "flags": [],
    "positiveSignals": [],
    "missingInformation": [],
    "questionsToAsk": [],
    "cvFitNotes": {
      "matchedSkills": [],
      "missingSkills": [],
      "seniorityAssessment": "",
      "applicationAdvice": ""
    }
  },
  "usage": {
    "currentPlan": "free",
    "scansUsed": 1,
    "scansAllowed": 3
  }
}
```

### Safe Backend Architecture

- The backend route lives at `api/analyze-job.js`.
- The authenticated Stripe Checkout route lives at `api/create-checkout-session.js`.
- The local API-capable dev server lives at `server.js`.
- `.env.local` is loaded by the Node server, but secret values must not be printed, copied, committed, or sent to the frontend.
- OpenAI may only be called server-side using `process.env.OPENAI_API_KEY`.
- Model calls are gated behind `ROLESIFT_USE_OPENAI=true`, `OPENAI_API_KEY`, and `OPENAI_MODEL`. Optional tier-specific model variables `OPENAI_MODEL_QUICK`, `OPENAI_MODEL_FULL`, and `OPENAI_MODEL_DEEP` override `OPENAI_MODEL` for that scan tier. If the key/model config is missing or disabled, `/api/analyze-job` returns `AI_BACKEND_NOT_CONFIGURED` before any usage event is inserted.
- Profile extraction model calls are gated behind `ROLESIFT_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and `OPENAI_PROFILE_MODEL` or fallback `OPENAI_MODEL`. Optional env vars are `OPENAI_PROFILE_TIMEOUT_MS` with fallback `OPENAI_TIMEOUT_MS` or `30000`, and `OPENAI_PROFILE_MAX_OUTPUT_TOKENS` with fallback `OPENAI_MAX_OUTPUT_TOKENS` or `1800`. The profile extractor requests structured `json_schema` output and does not send optional verbosity or reasoning settings.
- OpenAI request timeouts are scan-tier specific. Defaults are Quick `20000ms`, Full + CV `35000ms`, Deep `50000ms`, and fallback `45000ms`. Optional env vars are `OPENAI_TIMEOUT_MS`, `OPENAI_TIMEOUT_QUICK_MS`, `OPENAI_TIMEOUT_FULL_MS`, and `OPENAI_TIMEOUT_DEEP_MS`.
- OpenAI output is capped by scan tier to reduce timeout risk. Defaults are Quick `450`, Full + CV `1000`, Deep `1600`, and fallback `1200` output tokens. Optional env vars are `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_MAX_OUTPUT_QUICK_TOKENS`, `OPENAI_MAX_OUTPUT_FULL_TOKENS`, and `OPENAI_MAX_OUTPUT_DEEP_TOKENS`.
- OpenAI provider failures return safe non-secret error codes such as `OPENAI_AUTH_FAILED`, `OPENAI_MODEL_NOT_FOUND`, `OPENAI_RATE_LIMITED`, `OPENAI_TIMEOUT`, or `OPENAI_INVALID_JSON`.
- If an OpenAI request times out, `/api/analyze-job` returns `OPENAI_TIMEOUT` with the safe message `The scan took too long. Please try again with a shorter job description or CV.` It does not deduct credits or store a successful scan result.
- `/api/analyze-job` requires `Authorization: Bearer <Supabase access token>` before request body parsing or any model call.
- If unauthenticated, the route returns `401` and does not read CV/job payload data.
- If a direct API caller sends one-off raw `cv_text`, the request must include `processing_consent: true`. The website and extension prefer `job_fit_profile` so raw CV text is not needed for normal scans.
- Before any OpenAI call, `/api/analyze-job` validates the request and checks scan allowance through `api/scan-access.js`.
- `/api/account-status` returns the signed-in user's safe plan, credit, allowed scan type, and subscription display state for the site and extension.
- `/api/profile/extract` extracts factual CV details from pasted CV/profile text or a PDF/DOCX/TXT upload only after explicit processing consent, records that consent in `consent_records`, may send CV/profile text to OpenAI API server-side for profile extraction when configured, and does not store the original CV text/file. The response includes `extraction_engine: "openai"` or `"local"`.
- OpenAI states that data submitted through its API is not used to train or improve OpenAI models by default unless the API customer opts in. Confirm RoleSift has not opted in to model training for submitted CV/profile text before live student testing.
- `/api/profile/save` saves the authenticated user's reviewed structured job-fit profile, including reviewed `cv_facts` and user-entered `job_preferences`. The legacy `/api/job-fit-profile` route still loads, saves, and deletes the profile for compatibility. Profile saving rejects raw CV fields and requires explicit storage consent before writing.
- `/api/dashboard-summary` returns the signed-in user's dashboard metrics from RLS-backed `profiles`, `subscriptions`, `usage_events`, and `scan_results` rows. Credit allowance is enforced from `scan_credit_events` when that migration is applied. It includes current plan, credits, allowance window, recent scan summaries, scan type breakdown, common risk flags, salary realism trend, CV fit average, and suggested next actions.
- `/api/export-data` authenticates the signed-in user and exports their associated application rows plus service-held operational, extension-auth replay, early-access, and Stripe webhook metadata.
- `/api/delete-scan-history` deletes user-owned scan history rows where RLS permits it, but preserves `scan_credit_events` so privacy deletion cannot reset billing or allowance history.
- `/api/delete-profile-data` clears profile preference fields and deletes user-owned CV, structured job-fit profile, and consent rows where RLS permits it. It preserves account, plan, and subscription records.
- `/api/delete-account` requires a signed-in user's current password and exact confirmation, then advances a service-role-only `account_deletion_requests` state machine. Stripe closure, non-cascading data removal, and Auth deletion are separate idempotent checkpoints; failures remain retryable and checkout stays blocked after acceptance. Inspect safely with `node scripts/account-deletion-operator.js --request-id <uuid>`; retry only with `--apply --confirm <same-uuid>` (live Stripe also requires the exact `--confirm-live` value printed by `--help`).
- `/api/profile-settings` loads and saves non-sensitive profile preferences in the signed-in user's own `public.profiles` row. It rejects raw CV fields.
- `/api/scan-history` returns recent sanitized scan summaries from `scan_results.result_json` only. It does not return raw CV text or raw job descriptions.
- `/api/scan-allowance` returns the authenticated user's current server-side allowance for extension UI display.
- Temporary plan source of truth is `public.profiles.plan`; frontend/extension plan values are ignored by the backend.
- Server scan limits are:
  - `free`: 8 lifetime credits, equal to 4 free Quick scans.
  - `starter`: 30 credits per week.
  - `plus`: 60 credits per week.
  - legacy `pro`: 100 credits per week; new-offer Pro: 200 scans per Stripe monthly billing period.
- Stripe Checkout accepts only plan keys `starter`, `plus`, and `pro`; raw Stripe price IDs are never accepted from the client.
- Stripe Checkout is upgrade-only from the pricing page: same-plan and lower-plan checkout attempts are blocked server-side before a Stripe session is created.
- Stripe webhook handling upserts `public.subscriptions` and updates `public.profiles.plan` for active/trialing subscriptions. Current scan access reads active/trialing `public.subscriptions` first, then falls back to Free when no active subscription exists.
- Successful backend scans insert immutable `scan_credit_events` rows for `scan_completed` and `scan_credit_debit` when the credit-ledger migration and server service-role env var are present. A lightweight `usage_events` completion row is still written for dashboard history compatibility.
- Credit usage is inserted only after a successful model analysis result.
- Blocked requests, invalid input, unauthenticated requests, rate-limited requests, and failed model calls do not insert credit ledger or usage events.
- Recent successful scans can be reused from `public.scan_results` without charging again when the same user, scan tier, normalized job fingerprint, and CV fingerprint match inside the cache window.
- Cached scan responses return `cached = true` and `credits_charged = 0`.
- Scan result caching stores fingerprints, lightweight job labels, and result JSON only. It does not store raw job text or raw CV text.
- Upgrading from Quick Check to Profile Match or Application Strategy is currently treated as a new scan tier and charged at that tier's normal credit cost. The UI should show that full tier cost before the user confirms. Difference-only upgrade charging is deferred until the app has stable same-job upgrade session tracking and explicit billing ledger adjustment records.
- Scan attempts are rate-limited in memory at 5 attempts per minute and 30 attempts per hour per authenticated user. This is a local MVP guard and resets when the Node server restarts.
- Free users must confirm their email before using free scans.
- Free users can only run Quick scans. Free allowance is `4 free Quick scans`, equal to `8 lifetime credits`, then reduced by Quick-scan equivalents until `No free scans remaining`, with a link to `site/pricing.html`.
- Starter users can run Quick and Full + CV scans. Deep scans are not included in Starter.
- Plus users can run Quick, Full + CV, and Deep scans, with a cap of 2 Deep scans per week. A third weekly Plus Deep attempt returns `PLUS_APPLICATION_STRATEGY_LIMIT_REACHED`.
- Legacy Pro users retain 100 weekly credits. New £7.99 Pro includes 200 completed Quick, Full + CV, or Deep scans in total per monthly billing period; each additional analysis consumes one scan.
- Higher plans continue to show a numeric remaining allowance in the extension UI.
- Quick scans return concise triage. Full + CV scans add CV evidence, gaps, positioning bullets, and application angle. Deep scans add the premium risk report, negotiation questions, effort-worthiness, and recommendation-change criteria while staying to one model call.
- If the model path is not fully configured, `/api/analyze-job` returns `503` with `error = "AI_BACKEND_NOT_CONFIGURED"` and does not consume credits.
- If `job_text` is missing or too short, `/api/analyze-job` returns `400` with `error = "NO_JOB_TEXT"` and does not consume credits.
- The route validates `job_text`, `scan_type`, optional `job_fit_profile`, and legacy one-off `cv_text` only when `processing_consent` is true. Older camelCase client fields are still accepted for backwards compatibility.
- The route does not log job descriptions or CV text.
- Production should set `ROLESIFT_ALLOWED_ORIGINS` to trusted origins only.
- Extension signup/login/logout goes through backend auth proxy routes under `/api/auth/*`, using the Supabase anon key server-side only.

### Test The Backend Route Locally

Start the API-capable server:

```bash
npm run dev
```

Or:

```bash
node server.js
```

Log in through:

```text
http://127.0.0.1:4173/site/login.html
```

For direct API testing, first obtain a Supabase access token through your normal local login flow or your own Supabase test tooling. Then send an analysis request with the token:

```bash
curl -s http://127.0.0.1:4173/api/analyze-job \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SUPABASE_ACCESS_TOKEN" \
  -d '{
    "job_text": "Frontend Engineer role in London. Responsibilities include building accessible React interfaces, working with product teams, testing features, and maintaining design system components. Salary GBP 45000 - 55000. Full-time hybrid role.",
    "job_fit_profile": {
      "education_level": "Graduate",
      "degree_subject": "Computer Science",
      "skills": ["React", "JavaScript", "testing", "accessibility"],
      "experience_summary": ["Graduate developer with project experience building accessible interfaces"]
    },
    "scan_type": "full_cv"
  }'
```

You should receive RoleSift-shaped JSON when model-backed analysis is enabled server-side. If `ROLESIFT_USE_OPENAI`, `OPENAI_API_KEY`, or `OPENAI_MODEL` is missing, the route returns `AI_BACKEND_NOT_CONFIGURED` and does not consume credits.

An unauthenticated request should return `401`:

```bash
curl -i http://127.0.0.1:4173/api/analyze-job \
  -H "Content-Type: application/json" \
  -d '{"job_text":"This should be blocked before body parsing because no Authorization header is present.","scan_type":"quick"}'
```

### Authenticated MVP Manual Checklist

These checks require real Supabase/Stripe test accounts or tokens. Keep tokens in your terminal or browser session only; do not paste them into logs, screenshots, README output, or commits.

1. Signup/login: create a test account, confirm the email if Supabase confirmation is enabled, log in, and verify `/api/account-status` returns the safe account display shape without secrets.
2. Confirmed free user scan limits: with no active subscription, confirm the email, run 4 Quick scans, verify 8 lifetime credits are consumed, then confirm the 5th Quick scan returns `SCAN_LIMIT_REACHED`.
3. Stripe checkout: from `/site/pricing.html`, choose Starter/Plus/Pro as a logged-in Free user and verify Stripe Checkout opens with the expected GBP test price.
4. Webhook subscription update: run Stripe CLI forwarding to the webhook endpoint, complete a test checkout, and confirm `public.subscriptions` and the user plan/credits update in `/api/account-status`.
5. Cached duplicate scan: scan the same job and scan type twice, verify the second response has `cached: true`, `credits_charged: 0`, and no extra `scan_credit_debit` ledger row.

### Manual Scan-Limit Test Plan

Test A, logged-out user:

1. Log out of the site and extension.
2. Try to scan with a backend URL configured.
3. Confirm the request returns `401`.
4. Confirm no `scan_credit_events` or `usage_events` row is created.

Test B, free user allowance:

1. Create or log in as a user with no active paid subscription.
2. Confirm the user's email before scanning.
2. Run 4 Quick scans and confirm each succeeds.
3. Confirm `scan_credit_events` has 8 credits of `scan_credit_debit` rows for that user.
4. Run a 5th Quick scan and confirm the response has `error = "SCAN_LIMIT_REACHED"`.
5. Confirm the `scan_credit_debit` total remains 8 credits.

Test B2, free user restrictions:

1. Create a new free user but do not confirm the email.
2. Try a Quick scan and confirm the response has `error = "EMAIL_CONFIRMATION_REQUIRED"`.
3. Confirm no `scan_credit_events` or `usage_events` row is created.
4. Confirm the email, then try a Full + CV scan and confirm the response has `error = "SCAN_TYPE_NOT_ALLOWED"`.

Test C, failed scan does not consume usage:

1. Send an authenticated request with an empty or very short `job_text`.
2. Confirm the request is rejected.
3. Confirm no new `scan_completed` event is inserted.

Test D, plan source:

1. Keep `public.profiles.plan = free`.
2. Send a request body that includes any frontend value such as `"plan": "pro"`.
3. Confirm the backend still applies the Free limit because it reads from server-side subscription/profile state, never from the client request body.

Test E, rate limit:

1. Trigger more than 5 authenticated scan attempts within one minute.
2. Confirm the response has `error = "RATE_LIMITED"`.
3. Confirm rate-limited attempts do not create `scan_credit_events` or `usage_events` rows.

Test F, preview sandbox:

1. Open `/preview/index.html` while logged out.
2. Run Quick, Full, and Deep scans repeatedly.
3. Confirm the overlay says preview/no credits and no `scan_credit_events` or `usage_events` rows are created.

Test G, paid scan-type rules:

1. Set a user to an active Starter subscription and confirm Deep returns `SCAN_TYPE_NOT_ALLOWED`.
2. Set a user to an active Plus subscription and run two Deep scans successfully.
3. Run a third Plus Deep scan in the same week and confirm `PLUS_APPLICATION_STRATEGY_LIMIT_REACHED`.
4. Set a user to an active Pro subscription and confirm Deep is allowed while credits remain.

## Privacy Note

Structured profile data may be cached in `chrome.storage.local` for extension use. The website setup flow no longer copies raw CV drafts into extension storage by default; it syncs the reviewed structured `job_fit_profile` when available, including `cv_facts` and `job_preferences`. Users must confirm CV/profile processing consent before extraction and profile-storage consent before saving the structured profile. If no backend URL is configured, scans are mocked locally. If a backend URL is configured, job data and the structured profile fields needed for the chosen scan may be sent to that backend.

Backend helper code rejects raw CV/job-description storage in `api/supabase-db.js`; encrypted fields are required for legacy `cvs` and `job_scans` writes. `/api/analyze-job` may receive one-off CV text only when no saved structured profile exists and `processing_consent` is true, but it does not persist raw CV text or raw job descriptions.

See `PRIVACY_MVP.md` for the current private-test privacy checklist.

Future production CV storage should be a separate consent-backed migration, for example:

- `user_id uuid references auth.users(id) on delete cascade`
- `encrypted_cv_text text not null`
- `consent_given_at timestamptz not null`
- `updated_at timestamptz default now()`
- `deletion_requested_at timestamptz`

TODO before production: add encrypted storage, a retention schedule, and audit logging before storing CV text beyond transient scan processing.

## Credits And Extension Entitlements

Authenticated backend scans read plan and credit state from the RoleSift backend. The extension settings page displays that account status, but it does not let users change plan or credit balances from local storage.

Authenticated backend scans do not trust those local counters. Backend scan allowance is enforced server-side from active `public.subscriptions`, fallback Free entitlement, and immutable `public.scan_credit_events` when the migration is applied.

Current backend scan plans are:

- Free: email confirmation required, Quick only, 8 lifetime credits, equal to 4 free Quick scans.
- Starter: Quick and Full + CV, 30 credits weekly.
- Plus: Quick, Full + CV, Deep, 60 credits weekly, max 2 Deep scans weekly.
- Legacy Pro: Quick, Full + CV, Deep, 100 credits weekly. New £7.99 Pro: the same modes with 200 scans total per monthly billing period.

Prototype price assumptions use GPT-5.4 mini standard pricing from OpenAI: `$0.75 / 1M input tokens` and `$4.50 / 1M output tokens`. Estimated scan costs are approximately:

- Quick scan: `$0.0038`.
- Full + CV scan: `$0.0099`.
- Deep scan: `$0.0203`.
- Average weighted scan mix: about `$0.0084` per scan before SaaS overhead.

Doubling raw API cost produces prices that are too low for support, payment fees, storage, product maintenance, and margin, so the prototype uses a 4x+ SaaS floor and rounds to student-friendly subscription prices.

## Extension QA Checklist

Before MVP testing, reload the unpacked extension and verify these states:

1. Logged out: popup says `Not signed in`, hides email, disables scans, and opens the login page.
2. Logged in: open the RoleSift site while signed in, then open the popup and confirm it shows display name or `Signed in`, real plan, credits, and scan costs.
3. Backend unavailable: set an invalid backend URL in Extension Options and confirm the popup says account status is unavailable without showing a fake Free plan.
4. Free no credits: use or simulate a Free account with no remaining lifetime credits and confirm scans are blocked with a pricing CTA.
5. Paid plan: confirm Starter/Plus/Pro account status enables only the scan types allowed by the backend.
6. Duplicate cached scan: scan the same job twice with the same scan type and confirm the second result is marked cached with no extra credits charged.

Packaged builds default to the deployed RoleSift backend configured in `src/lib/shared.js` as `PRODUCTION_APP_URL`. Extension Options has `Use production backend` and `Use local dev backend` buttons so private QA users can reset stale local settings without editing storage by hand. For local testing, open Extension Options and choose the local dev backend (`http://127.0.0.1:4173`).

## Private QA Extension Package

Use the development `manifest.json` for local work because it includes localhost host permissions. Do not upload that manifest to Chrome Web Store review.

For private QA packaging, build the isolated acceptance extension folder:

```bash
npm run build:extension:private
```

Before packaging a private QA candidate, run `npm run check`, `npm run build:extension:private`, `npm run validate:extension`, and `npm run smoke` where a suitable backend is available. Do not package a private QA build if these checks fail.

For private extension distribution, `npm run package:extension:private` reruns the private build, validates it, and creates a QA ZIP. This ZIP is not a Chrome Web Store upload candidate:

```bash
npm run package:extension:private
```

This creates:

```text
dist/rolesift-private-test/
dist/rolesift-private-test.zip
```

The private-test package uses `manifest.private-test.json` as its `manifest.json`. It removes always-on third-party job-board access but deliberately keeps QA/developer backend access:

- `http://localhost/*`
- `http://127.0.0.1/*`
- `https://rolesift.com/*`
- `https://www.rolesift.com/*`
- `https://*.rolesift.com/*`
- `https://rolecheck-seven.vercel.app/*`

Private-test host permission justifications:

- Localhost and the isolated Vercel origin support disposable acceptance testing and developer backend controls.
- `https://rolesift.com/*`, `https://www.rolesift.com/*`, and `https://*.rolesift.com/*`: sync the signed-in RoleSift web session to the extension, call authenticated account/profile/scan APIs, and support approved direct scans on RoleSift-owned surfaces.
- Third-party job-board domains are intentionally excluded from host permissions and automatic content-script matches. The controlled-beta public package uses manual paste in the side panel/popup; it does not capture job text from those pages.

The private package defaults to `https://rolesift.com`, but its developer controls can select an explicitly configured local or isolated acceptance backend. Never submit it to a public channel.

## Public-channel extension package

Build and validate the least-privilege public candidate separately:

```bash
npm run package:extension:release
npm run validate:extension:release
```

This creates `dist/rolesift-release/` and `dist/rolesift-release.zip` from `manifest.release.json`. The release builder removes the scanner-debug panel/toggle, hard-disables popup/API/overlay diagnostics, strips the direct-capture runtime, and excludes localhost and the isolated acceptance host. The manifest includes the Chrome Web Store public key so unpacked acceptance resolves to the configured production extension ID; this key is public identity material, not a credential. Always-on hosts are exactly `https://rolesift.com/*` and `https://www.rolesift.com/*`; the controlled-beta package requests no third-party host permission and requires manual paste for job descriptions.

Static validation is not release acceptance. Load the exact extracted ZIP in a fresh headed Chrome profile and complete the provider, permission, auth, ownership, persistence, settlement, restart/update, and tier smoke in `docs/scanner-release-operations-runbook.md` before store submission.

Private QA install guide for desktop Google Chrome:

1. Run `npm run build:extension:private` for unpacked QA, or `npm run package:extension:private` for the private QA ZIP.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on `Developer mode`.
4. Click `Load unpacked`.
5. Select `dist/rolesift-private-test`.
6. Open [RoleSift](https://rolesift.com/site/login.html), log in, then open the extension popup.
7. Confirm the popup says `Signed in` or shows the display name, never the email address.
8. Confirm account status loads real plan and credits from `/api/account-status`.
9. Test manual-paste scans while viewing a third-party job board such as LinkedIn or Indeed. Confirm the public package neither requests page access nor claims direct capture. Direct-capture source fixtures are development regression tests, not beta acceptance journeys.
10. If the popup says backend unavailable, open Extension Options, click `Use production backend`, confirm the backend URL is `https://rolesift.com`, and click `Test backend connection`.

Access and support during private QA:

- If an invited tester is blocked on `/site/private-beta.html`, send them to `/site/contact-support.html#request-access`.
- Configure the monitored support address with `ROLESIFT_SUPPORT_EMAIL`; public-production preflight requires a RoleSift-domain address.
- Access requests should include the tester's RoleSift email, whether they already have an invite code, and confirmation they are testing in desktop Google Chrome.
- Issue reports should include Chrome version, extension version, affected job site URL, expected result, actual result, and redacted screenshots only when helpful.

Private QA states:

- Logged out: popup says `Not signed in`, scan buttons are disabled, and `Log in to scan this job` opens the RoleSift login page.
- Backend unavailable: popup shows `Account status unavailable`, plan `Unavailable`, credits `-- / --`, and a Settings CTA. It must not show a fake Free plan.
- No credits: popup shows `No credits remaining` or `Not enough credits for this scan` and links to pricing.
- Paid plan: Starter/Plus/Pro plan and credits come from `/api/account-status`; scan buttons enable only when the backend says that scan type is allowed.
- Cached scan: scanning the same job with the same scan type should show the cached/no-charge notice in the overlay when the backend returns `cached: true`.

## Invite Access

RoleSift limited access is controlled by admin-created access codes in `public.invite_codes`. New accounts must enter a valid code during signup; successful redemption grants the internal access row used by scan allowance checks.

Create a 20-use invite-access code from the terminal:

```bash
npm run code:create -- --code ACCESS20 --access invite-access --credits 30 --max-uses 20 --reason invite_access_grant --campaign may_2026
```

Create an Early Access Pro code with the same default use limit unless overridden:

```bash
npm run code:create -- --access early-access-pro --credits 50 --reason early_access_pro_grant --campaign may_2026
```

Paid checkout is disabled unless `PAID_CHECKOUT_ENABLED=true` is deliberately set server-side. The legacy `ROLESIFT_ENABLE_STRIPE_CHECKOUT` alias is still accepted as a fallback, but new deployments should use `PAID_CHECKOUT_ENABLED`. Do not use Stripe to grant invite access.

## Chrome Web Store Draft Checklist

Do not submit RoleSift publicly until the MVP privacy/security checks pass. Prepare a draft listing first:

- Single purpose: "RoleSift reviews job listings and helps signed-in users decide whether a role is worth applying to."
- Privacy policy URL: `/site/privacy-policy.html` on the production HTTPS domain.
- Terms URL: `/site/terms.html`.
- Contact/support URL: `/site/contact-support.html`; the runtime support address comes from validated `ROLESIFT_SUPPORT_EMAIL` public configuration.
- Refund/cancellation URL: `/site/cancellation-refund.html`.
- Security/trust URL: `/site/trust-security.html`.
- Screenshots: popup logged out, popup logged in with plan/credits, overlay scan result, extension options/backend URL, pricing/account state.
- Icons: provide all Chrome Web Store required icon/promo sizes before submission.
- Reviewer notes: include a test account only if needed, never include real secrets, and explain that Stripe is sandbox/test mode unless live billing is intentionally enabled.
- Permission justifications:
  - `storage`: stores extension settings, backend URL, structured profile preferences, cached extension UI state, and sanitized auth session metadata needed to call RoleSift APIs. It does not store service-role keys, Stripe/OpenAI secrets, or raw CV text by default.
  - `identity`: supports Chrome extension auth handoff and redirect handling for signed-in private testers.
  - `activeTab`: retained for user-initiated extension-page context and private development fixtures; the controlled-beta public package does not capture third-party page text.
  - `sidePanel`: opens the private scan/manual fallback surface on restricted or unknown third-party job boards when Chrome supports MV3 side panels.
  - `scripting`: retained for RoleSift-owned extension/site integration and private development fixtures; the release builder strips third-party direct-capture runtime paths.
  - `https://rolesift.com/*` and `https://www.rolesift.com/*`: sync the signed-in RoleSift web session to the extension and call authenticated account/profile/scan APIs. No wildcard subdomain or third-party host permission is requested.

Before submission, confirm `https://rolesift.com` is connected to the Vercel project, `ROLESIFT_ALLOWED_ORIGINS` includes the production web origins, and Supabase redirect URLs point at the same production domain.

## Next Production Steps

- Keep extension production URL, manifest host permissions, `siteAuthBridge` content-script matches, `ROLESIFT_ALLOWED_ORIGINS`, and Supabase redirect URLs aligned whenever the production domain changes. Avoid broad host permissions unless Chrome Web Store review requires a different architecture.

## Google Safe Browsing Review Checklist

Before requesting a Safe Browsing or Search Console review:

1. Verify the property in Google Search Console for the exact production origin.
2. Open Search Console -> Security Issues and Manual Actions, then record the exact warning category.
3. Confirm these routes return 200 on the deployed HTTPS domain:
   - `/site/privacy-policy.html`
   - `/site/terms.html`
   - `/site/contact-support.html`
   - `/site/cancellation-refund.html`
   - `/site/trust-security.html`
   - `/site/download-extension.html`
4. Confirm login, signup, pricing, and extension setup pages include RoleSift branding and legal/support links.
5. Confirm public pages do not expose developer credentials, internal pricing assumptions, or public admin dashboards.
6. Confirm extension wording says private QA/developer-mode setup until the Chrome Web Store listing is approved.
7. Confirm no deployed public page links to `localhost`, `127.0.0.1`, or a broken legal route.
8. Confirm no secrets, API keys, service-role keys, Stripe secrets, or reviewer/test tokens are present in screenshots, docs, client JavaScript, or HTML.
9. Only request review after the fixes are deployed. Requesting review before the warning cause is fixed can delay resolution.
- Complete billing-portal subscription management and production account hardening.
- Privacy, terms, refund/cancellation, contact, security, and extension download/help pages now exist as MVP draft pages; have them legally reviewed before public launch.
- Replace mock salary heuristics with a real salary benchmark source.
- Run Chrome Web Store permission review with narrow host permissions once the unpacked extension is stable.
