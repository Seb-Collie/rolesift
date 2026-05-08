# RoleSift Security Audit Report

Date: 2026-05-08

## Executive Summary

Status: Ready with caveats for private beta, not yet ready for high-scale public launch.

This pass focused on practical production hardening for the current static site, Node/Vercel API, Supabase-backed account state, Stripe checkout/webhooks, OpenAI scan flow, and Chrome extension package. No high-confidence secret literals were found in tracked text files. The main fixes completed were server-side rate limiting, safer API cache headers, stronger scan prompt/input boundaries, Vercel security headers, safer environment documentation, and smoke coverage for the shared limiter.

Top remaining risks:

1. Rate limiting is currently in-memory. It is useful locally and on a single warm serverless instance, but production-scale protection should use a shared store such as Supabase, Redis, Upstash, or Vercel KV.
2. CORS still allows broad Chrome extension origins in several existing endpoint-local helpers unless production origins are tightly configured and the helper is consolidated.
3. Supabase RLS and column grants are represented in migrations, but the live database must be manually verified after deployment.
4. The extension stores Supabase session tokens in `chrome.storage.local`; this is common for MV3 extensions, but it is still sensitive storage and should be minimized and reviewed.
5. Vercel currently publishes `src/**` and root `manifest.json` as static files. No secrets were found there, but this exposes more implementation detail than necessary.

## Fixes Completed

- Added `api/rate-limit.js`, a shared in-memory limiter with hashed keys, retry-after support, and JSON 429 responses.
- Applied rate limits to:
  - `/api/analyze-job`
  - `/api/account-status`
  - `/api/create-checkout-session`
  - `/api/scan-feedback`
  - `/api/beta-feedback`
  - `/api/auth/*`
  - `/api/admin-validation`
  - `/api/extract-profile`
  - `/api/scan-allowance`
  - dashboard summary/history endpoints
  - profile settings, job-fit profile, and privacy controls
- Added explicit prompt-injection boundaries for scan model prompts.
- Capped and normalized scan metadata/preference records before they are sent to the model.
- Added `Cache-Control: no-store` to remaining sensitive JSON responses.
- Added security headers in `server.js` and `vercel.json`:
  - `X-Content-Type-Options`
  - `Referrer-Policy`
  - `X-Frame-Options`
  - `Permissions-Policy`
  - conservative CSP with `object-src 'none'`, `base-uri 'self'`, and `frame-ancestors 'none'`
- Added `.env.example` with safe placeholders only.
- Hardened `.gitignore` for `.env.*`, private keys, certificates, provisioning files, and local OS files.
- Added a smoke test for shared rate-limiter behaviour.

## Findings by Severity

### Critical

No confirmed critical tracked-source secret exposure was found during this pass.

Manual verification remains required for git history and external dashboards. If any `.env` or secret was ever committed before this audit, rotate those credentials even if the current working tree is clean.

### High

#### In-memory rate limiting is not durable across serverless instances

Affected areas: `api/rate-limit.js`, all protected API endpoints.

Risk: An attacker can distribute requests across cold starts/instances and bypass a purely in-memory limiter.

Status: Partial. In-memory protection was implemented now; persistent/shared rate limiting remains a launch hardening action.

Recommended fix: Move limiter state to Supabase, Redis/Upstash, Vercel KV, or another shared store before broad launch.

#### Live Supabase RLS must be verified

Affected areas: Supabase migrations, profiles, job-fit profiles, scans, feedback, subscriptions, credit ledger, operational tables.

Risk: If migrations are not applied exactly in production, users could access or mutate data outside their account.

Status: Needs manual verification.

Evidence: Migrations enable RLS and revoke/grant sensitive tables, including plan-column write locks and service-role-only operational tables.

Recommended fix: Run the two-user RLS checklist and verify authenticated clients cannot update `plan`, `credits_remaining`, `weekly_credit_limit`, subscription fields, beta fields, or admin flags.

#### CORS extension-origin restriction is not fully centralized

Affected areas: endpoint-local `allowedCorsOrigin` helpers.

Risk: Several endpoints allow `chrome-extension://*` origins unless configured origins are used and the helper is consolidated. Auth still requires bearer tokens, but the allowed-origin surface is broader than ideal.

Status: Partial.

Recommended fix: Centralize CORS and require an exact `chrome-extension://<production-extension-id>` allowlist in production.

### Medium

#### Extension token storage needs ongoing review

Affected areas: `src/lib/supabaseAuth.js`, `chrome.storage.local`.

Risk: Supabase access/refresh tokens in extension local storage are sensitive if a browser profile is compromised.

Status: Documented risk.

Recommended fix: Minimize stored user fields, keep token expiry short, clear stale sessions, and consider a hardened token handoff/refresh model for public launch.

#### Vercel publishes more static source than necessary

Affected areas: `vercel.json`, `scripts/build-vercel.js`, `src/**`, root `manifest.json`.

Risk: Source disclosure is not the same as secret disclosure, but it increases visible implementation detail and may expose development-only manifest values.

Status: Needs follow-up.

Recommended fix: Move website-consumed brand assets out of `src/**`, stop publishing extension source folders as site static output, and avoid serving the extension manifest as the site root manifest.

#### Operational monitoring depends on service-role configuration and migrations

Affected areas: `api/monitoring.js`, `api/stripe-webhook.js`, `supabase/migrations/20260508040000_create_operational_reliability_tables.sql`.

Risk: If the operational tables or service role env var are missing, monitoring/idempotency persistence degrades.

Status: Code exists; deployment must be verified.

Recommended fix: Apply the migration and verify `stripe_webhook_events` and `operational_error_events` receive sanitized records in production.

### Low

#### Legacy compatibility strings remain in non-user-facing code and migration docs

Affected areas: plan normalization and migration documentation.

Risk: Low. These references normalize old stored values and document historical migration.

Status: Accepted compatibility.

#### CSP is intentionally conservative rather than strict

Affected areas: `server.js`, `vercel.json`.

Risk: The current CSP blocks objects and framing but does not yet lock down every script/style/image/connect source. This avoids breaking existing inline static pages during this pass.

Status: Partial.

Recommended fix: Inventory inline scripts/styles and move to a stricter CSP after static pages are refactored.

## Secrets Audit

Result: No high-confidence secret literals were found in tracked text files.

Checked categories:

- Stripe secret keys and webhook secrets
- OpenAI/API keys
- Supabase service-role hints
- private key blocks
- database URLs

Local `.env.local` exists but is ignored and not tracked. Actual secret values were not printed or included in this report.

Rotation needed:

- No rotation is required based solely on the current tracked-file scan.
- Rotation is required if any secret was ever committed previously, pasted into docs/screenshots, shared externally, or exposed in deployment logs.

## Rate Limiting

Implemented limits:

- Analyze job: 20 requests per 10 minutes per authenticated user, 3 unauthenticated attempts per 10 minutes per IP, plus coarse IP limiting.
- Account status / scan allowance / dashboard reads: 60 requests per 5 minutes.
- Checkout session creation: 10 requests per 10 minutes per user, plus coarse IP limiting.
- Scan feedback / beta feedback: 10 requests per 10 minutes per user, plus coarse IP limiting.
- Auth routes: 10 requests per 10 minutes for login/signup/resend; looser for refresh/logout.
- Admin validation and test-credit grant: 5 requests per 10 minutes.
- Profile, job-fit profile, extract-profile, and privacy controls now have conservative endpoint limits.

Limiter response:

```json
{
  "ok": false,
  "error": "RATE_LIMITED",
  "message": "Too many requests. Please try again shortly.",
  "retryAfterSeconds": 60
}
```

Limitation: The current store is process memory. It should be replaced with shared production storage before public scale.

## Input Validation and Sanitization

Scan request protections:

- Auth required before scan execution.
- Body capped at 160 KB.
- `job_text` capped at 30,000 characters and must contain useful text.
- CV text capped at 45,000 characters and requires explicit processing consent.
- Scan type is server-validated.
- Scan cost is calculated server-side.
- Job/profile/pref metadata is capped, normalized, and source-site constrained.
- OpenAI prompt now explicitly treats job/profile content as untrusted.

Other endpoint protections:

- Checkout plan must be `starter`, `plus`, or `pro`.
- Feedback endpoints validate enums, scores, max text lengths, and UUIDs.
- Profile settings and job-fit profile APIs reject invalid JSON bodies and oversized payloads.
- Supabase writes are scoped by authenticated user and server-side helpers.

Remaining recommendation: Add a small shared schema helper over time so validation is easier to audit consistently across all endpoints.

## Supabase / RLS

Reviewed migrations indicate:

- RLS is enabled on user-owned tables.
- Profiles, CVs, job scans, usage events, consent records, feedback, beta trials, beta access, scan results, job-fit profiles, and operational tables have scoped policies or service-role-only access.
- A later migration locks authenticated client writes to plan-sensitive profile columns.
- Operational reliability tables are service-role-only.

Needs manual verification:

- Apply migrations in production.
- Run `npm run rls:test` with two real test users.
- Confirm users cannot mutate billing/credit fields through Supabase REST.
- Confirm service-role key is only in server/Vercel/Supabase secret storage.

## Stripe Security

Reviewed state:

- Checkout validates plan server-side.
- Stripe secret key is server-only.
- Webhook uses Stripe signature verification.
- Webhook idempotency storage exists through `stripe_webhook_events`.
- Old price IDs are mapped for compatibility without exposing user-facing old plan names.

Needs manual verification:

- Live webhook endpoint uses the correct live `STRIPE_WEBHOOK_SECRET`.
- Stripe product descriptions match current Starter/Plus/Pro allowances.
- Test/live price IDs are separated in Vercel.
- `stripe_webhook_events` table exists in production before relying on webhooks at scale.

## Chrome Extension Security

Reviewed state:

- Manifest V3.
- Permissions are limited to storage, activeTab, contextMenus, and scripting.
- Host permissions target RoleSift and supported job/search sites rather than all URLs.
- Web accessible resources are limited to brand assets.
- No remote scripts/eval use was found in the extension manifest flow.
- Extension version is `0.1.4`.

Remaining risks:

- Context-menu selected-text action is available on broad `http://*/*` and `https://*/*` document patterns. This may be acceptable for selected-text fallback, but it needs a Chrome Web Store permission justification.
- Supabase session tokens live in extension local storage.
- Message schemas are mostly command-based but should eventually be centralized and exhaustively validated.

## Logging and Data Minimization

Reviewed state:

- Operational monitoring sanitizes metadata and excludes sensitive key names.
- OpenAI failure logging records status/category/timing-style data, not full CV/job text.
- Feedback tables explicitly avoid raw CV/job descriptions.

Recommended follow-up:

- Keep monitoring payloads under periodic review.
- Add production log sampling or structured logging if scan volume increases.
- Avoid adding full job/profile text to analytics events.

## Manual Action Checklist

### Vercel

- Set production env vars from `.env.example`.
- Confirm `ROLESIFT_ALLOWED_ORIGINS` includes only trusted site origins and the final extension origin.
- Confirm server-only keys are not exposed to static pages or extension packages.
- Add a shared production rate-limit store.
- Consider removing `src/**` and root extension `manifest.json` from public site output.

### Supabase

- Apply all migrations.
- Run two-user RLS tests.
- Confirm `profiles.plan`, credit fields, subscription fields, and beta fields cannot be changed by authenticated client writes.
- Confirm service-role key exists only in backend/server-side environments.

### Stripe

- Verify webhook endpoint and live webhook secret.
- Verify live/test price IDs and old-price compatibility mapping.
- Verify webhook idempotency table receives events.

### OpenAI / API Provider

- Keep API key server-only.
- Rotate if the key was ever exposed outside Vercel/Supabase secret storage.
- Monitor provider errors without logging raw prompts.

### Chrome Web Store

- Document host permissions and selected-text fallback purpose.
- Re-upload the updated extension package after QA.
- Verify no secret/config files are included in the package.

### GitHub / Repo

- Enable secret scanning if available.
- Review git history if any `.env` file was ever committed.
- Keep `.env.example` placeholder-only.

## Commands Run

- `npm install` passed. Warning: local Node is `v24.15.0`; project engine is `22.x`.
- High-confidence tracked-file secret scan passed: no literal secrets found.
- `npm audit --audit-level=moderate` initially failed in sandbox due registry DNS restriction, then passed with registry access: `0 vulnerabilities`.
- `npm run check` passed.
- `npm run build:vercel` passed.
- `npm run smoke` initially failed in sandbox due localhost bind restriction, then passed with approval: `8/8`.
- `npm run build:extension:private` passed.
- `npm run package:extension:private` passed and produced `dist/rolesift-private-test.zip`.
- `npm run validate:extension` passed.
- `vercel.json` JSON parse check passed.

## Files Changed

- `.gitignore`
- `.env.example`
- `api/rate-limit.js`
- `api/account-status.js`
- `api/admin-validation.js`
- `api/analyze-job.js`
- `api/auth-routes.js`
- `api/beta-feedback.js`
- `api/create-checkout-session.js`
- `api/dashboard-data.js`
- `api/extract-profile.js`
- `api/job-fit-profile.js`
- `api/privacy-controls.js`
- `api/profile-settings.js`
- `api/scan-allowance.js`
- `api/scan-feedback.js`
- `package.json`
- `scripts/smoke-api.js`
- `server.js`
- `vercel.json`
- plus existing performance/account-status files changed in the same working tree from the preceding production-readiness pass

## Remaining Production Blockers

1. Replace or back the in-memory rate limiter with a shared production store.
2. Verify Supabase RLS in the live project.
3. Configure and verify exact production CORS origins, especially the Chrome extension origin.
4. Confirm operational reliability migrations are live before relying on webhook idempotency at scale.
5. Reduce public static exposure of extension/source assets after moving shared brand assets into a dedicated public asset folder.
