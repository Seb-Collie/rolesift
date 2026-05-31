# RoleSift Product Readiness Report

_Last updated: 2026-05-31_

## Purpose

This is the working report for a comprehensive beta/launch readiness audit of the RoleSift Chrome extension and web app. It is intentionally evidence-led: findings below are based on the current repository state, not previous Codex reports.

## Operating Rules Confirmed

- Read `/CODEX_RULES.md`, `/rolecheck-extension/CODEX_RULES.md`, and `/rolecheck-extension/supabase/CODEX_RULES.md`.
- Do not make product code changes until this initial repository/product map exists.
- Do not change pricing, auth model, Stripe plans, Supabase schema, deployment config, extension permissions, or model logic unless a confirmed readiness/security issue requires it.
- Keep scanner user-initiated; do not add hidden/background scraping.
- Do not store/log raw CV text, raw job descriptions, secrets, tokens, or credentials.
- Server remains source of truth for auth, account status, scan entitlement, credits, subscriptions, and admin access.

## Repository Map

### Frontend Routes and Pages

- Public marketing/trust pages: `site/index.html`, `site/features.html`, `site/pricing.html`, `site/plans.html`, `site/download-extension.html`, `site/private-beta.html`, `site/contact.html`, `site/contact-support.html`, `site/security.html`, `site/trust-security.html`.
- Auth/access pages: `site/login.html`, `site/create-account.html`, `site/confirm-email.html`, `site/invite-access.html`.
- Authenticated app pages: `site/dashboard.html`, `site/setup.html`, `site/settings.html`, `site/scan-history.html`, `site/applications.html`, `site/feedback.html`.
- Legal/privacy pages: `site/privacy-policy.html`, `site/privacy.html`, `site/terms.html`, `site/cookie-policy.html`, `site/cancellation-refund.html`, `site/refund-cancellation.html`.
- Internal/admin/dev pages: `site/admin-validation.html`, `site/admin-image-generator.html`, `site/developer.html`, `site/developer-dashboard.html`, and multiple `site/dev-*.html` pages.

### Frontend Components and Client Logic

- Main app runtime: `site/app.js`.
- Lightweight landing interactions: `site/site.js`.
- Auth/session client: `site/supabase-client.js`.
- Auth page guard: `site/page-guard.js`.
- Shared styling: `site/site.css`.
- Dashboard shell, scan history, application table, account/logout, checkout buttons, profile setup, privacy controls, and admin dashboards are rendered mostly from `site/app.js`.

### Browser Extension Structure

- Manifest: `manifest.json` and private-test manifest `manifest.private-test.json`.
- Background/service worker: `src/background/index.js`.
- Message boundary checks: `src/background/messageSecurity.js`.
- Popup/side panel: `src/popup/popup.html`, `src/popup/popup.css`, `src/popup/popup.js`.
- Options page: `src/options/options.html`, `src/options/options.css`, `src/options/options.js`.
- Content scripts:
  - Web auth bridge: `src/content/siteAuthBridge.js`.
  - Active visible job scanner: `src/content/currentJobScan.js`.
  - Overlay/direct source script: `src/content/index.js`.
  - Extractors: `src/content/extractors/linkedinJobs.js`, `genericJobBoards.js`, `genericSelection.js`, `googleJobs.js`, `universalJobPosting.js`.
- Shared extension libs: `src/lib/shared.js`, `domainPolicy.js`, `jobMetadata.js`, `apiClient.js`, `supabaseAuth.js`, `buildInfo.js`.

### Scanner and Extraction Flow

End-to-end intended scan flow:

1. User clicks scan in extension popup/side panel.
2. Popup sets immediate busy/loading state in `src/popup/popup.js`.
3. For restricted job sites, popup requests active-tab access and injects `src/content/currentJobScan.js`.
4. Content script extracts the visible active job posting, especially LinkedIn right/detail panels and "About the job" sections, using candidate ranking and rejection reasons.
5. Popup builds a normalized job object and sends `SCAN_JOB` to `src/background/index.js`.
6. Background validates local text, checks auth token via `src/lib/supabaseAuth.js`, and calls `src/lib/apiClient.js`.
7. API client builds a normalized payload and posts to `POST /api/analyze-job`.
8. Backend `api/analyze-job.js` authenticates, rate-limits, validates payload/source metadata/job text, checks profile completion, checks cache/entitlements/credits, reserves credits, calls OpenAI, saves scan result, finalizes credits, and returns structured result plus usage.
9. Extension renders result in popup and refreshes account state.
10. Web scan history and dashboard read saved scan rows through authenticated API routes.

Key scanner protections already present:

- User-initiated scan only.
- Separate manual paste mode.
- Current-job source metadata fields: `source_mode`, `scan_input_mode`, `description_state`, `scan_quality`, `extraction_method`, `selected_extraction_path`.
- LinkedIn-specific backend and frontend rejection of list/recommendation/company-promo contamination.
- Backend minimum/maximum job text validation.
- Debug output is gated and bounded; raw descriptions are not intentionally persisted.

### Backend/API Routes

API entrypoint: `api/index.js`, routed locally by `server.js` and in Vercel by `vercel.json`.

Routes inventory from `server.js`:

- Scan/core: `/api/analyze-job`, `/api/scan-allowance`, `/api/scan-feedback`, `/api/scan-history`, `/api/dashboard-summary`.
- Auth: `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/refresh`, `/api/auth/resend`, `/api/auth/extension-code`, `/api/auth/extension-exchange`, `/api/auth/invite-code`.
- Account/profile: `/api/account-status`, `/api/profile-settings`, `/api/extract-profile`, `/api/profile/extract`, `/api/profile/extract-diagnostics`, `/api/job-fit-profile`, `/api/profile/save`.
- Applications: `/api/applications`.
- Privacy: `/api/export-data`, `/api/delete-scan-history`, `/api/delete-profile-data`.
- Billing: `/api/create-checkout-session`, `/api/create-billing-portal-session`, `/api/stripe-webhook`.
- Beta/admin/ops: `/api/beta-feedback`, `/api/admin/validation-summary`, `/api/admin/grant-test-credits`, `/api/generate-image`, `/api/supabase-config`.

### Supabase/Database Files

- Supabase client/config/auth helpers: `api/supabase-auth.js`, `api/supabase-db.js`, `site/supabase-client.js`, `src/lib/supabaseAuth.js`.
- Migrations live in `supabase/migrations`.
- Main tables/policies represented by migrations include: `profiles`, `job_fit_profiles`, `scan_results`, `scan_credit_events`, `scan_validation_events`, `scan_events`, `usage_events`, `subscriptions`, `beta_trials`, `beta_access`, `invite_codes`, `invite_code_redemptions`, `extension_auth_code_exchanges`, `api_rate_limits`, `stripe_webhook_events`, `operational_errors`, `applications`, `beta_feedback`, `consent_records`.
- RLS and grants are represented in migrations for user-owned scan history, applications, profiles, job-fit profiles, feedback, beta state, operational/idempotency tables, and credit ledgers.

### Auth, Access, Credits, and Invite Logic

- Web auth is handled by local API routes backed by Supabase auth in `api/auth-routes.js` and browser storage in `site/supabase-client.js`.
- Extension auth uses `chrome.identity.launchWebAuthFlow`, auth code exchange, state validation, and `src/lib/supabaseAuth.js`.
- Account status and credit/plan truth come from `api/account-status.js` and `api/scan-access.js`.
- Invite/private beta logic appears in `api/invite-codes.js`, migrations around invite/beta access, signup flow, and account-status fields.
- Scan credits are checked/reserved/finalized server-side in `api/analyze-job.js` through `api/scan-access.js` and Supabase RPC/migrations.

### Stripe/Payment Flow

- Checkout: `api/create-checkout-session.js`.
- Billing portal: `api/create-billing-portal-session.js`.
- Webhook: `api/stripe-webhook.js`.
- Price mapping/config: `api/stripe-plan-prices.js`, `api/paid-checkout-config.js`.
- Stripe webhook verifies signatures and records idempotency through `stripe_webhook_events`.
- Paid checkout appears intentionally gated by a launch switch/message during limited access.

### OpenAI/LLM Integration

- Scan analysis prompt and structured schema are built in `api/analyze-job.js`.
- Profile extraction is in `api/profile-extraction-ai.js` and profile routes.
- Extension does not call OpenAI directly.
- Job text is treated as untrusted input in the prompt, and model output is validated against a structured schema before persistence.

### Environment Variable Inventory by Name

- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWT_SECRET`.
- OpenAI: `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_QUICK`, `OPENAI_MODEL_FULL`, `OPENAI_MODEL_DEEP`, `OPENAI_PROFILE_MODEL`, `OPENAI_TIMEOUT_MS`, `OPENAI_PROFILE_TIMEOUT_MS`, `OPENAI_MAX_OUTPUT_TOKENS`, `OPENAI_PROFILE_MAX_OUTPUT_TOKENS`, `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_TIMEOUT_MS`, `ROLESIFT_USE_OPENAI`, `ROLESIFT_USE_OPENAI_PROFILE`.
- Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_STARTER_PRICE_ID`, `STRIPE_PLUS_PRICE_ID`, `STRIPE_PRO_PLAN_PRICE_ID`, legacy names `STRIPE_PRO_PRICE_ID`, `STRIPE_SPRINT_PRICE_ID`, `STRIPE_BILLING_PORTAL_CONFIGURATION_ID`.
- Billing/access: `PAID_CHECKOUT_ENABLED`, `PUBLIC_PAID_CHECKOUT_ENABLED`.
- CORS/extension: `ROLESIFT_ALLOWED_ORIGINS`, `EXTENSION_ID`, `ROLESIFT_EXTENSION_IDS`, `ROLESIFT_STRICT_EXTENSION_CORS`, `ROLESIFT_ALLOW_LOCALHOST_CORS`.
- Auth/session/security: `EXTENSION_AUTH_CODE_SECRET`, `JWT_SECRET`, `ROLESIFT_REQUIRE_EXTENSION_AUTH_REPLAY_STORE`.
- Rate limiting/debug/ops: `ROLESIFT_RATE_LIMIT_STORE`, `ROLESIFT_RATE_LIMIT_LOCAL_FALLBACK`, `ROLESIFT_DEBUG_TIMING`, `ROLESIFT_DEBUG_TIMING_TOKEN`, `ROLESIFT_DEBUG_SCAN_PAYLOAD`, plus script-specific test tokens.

### Deployment Config

- Vercel: `vercel.json`, API deployed through `api/index.js` using `@vercel/node`, max duration 60 seconds.
- Local server: `server.js` on `127.0.0.1:4173` by default.
- Static assets include `site/**`, extension source assets/libs/popup/options/content, `preview/**`, favicons, sitemap, robots.
- Global security headers in both `vercel.json` and `server.js`: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and basic CSP.
- GitHub Actions/workflows: none found in the active repo.

### Test, Smoke, Build, and Verification Scripts

From `package.json`:

- Build: `npm run build`, `npm run build:extension`, `npm run package:extension`.
- Syntax/check: `npm run check`.
- Main suite: `npm test`.
- Smoke/API: `npm run smoke`.
- Security/payment/credit focused: `npm run test:stripe-webhook`, `npm run test:scan-credit-costs`, `npm run test:invite-codes`, `npm run env:audit`, `npm run rls:test`, `npm run verify:supabase`.
- Scanner/extraction: `npm run test:safe-current-job`, `npm run test:linkedin-snapshot`, `npm run test:scan-validation`, `npm run test:long-page-extraction`, `npm run test:universal-extraction`.
- Extension validation: `npm run validate:extension`.

## Initial Product Journey Assessment

| Journey | Initial status | Evidence / notes |
| --- | --- | --- |
| New visitor | Mostly ready, needs external/manual verification | Homepage copy is clear and honest, but many CTAs go directly to a Chrome Web Store URL that must be verified live/current. |
| New authenticated user | Mostly ready, env-dependent | Login/create account pages exist; create account is invite-code gated; dashboard/settings/setup are protected by client guard and backend APIs, but requires live Supabase env/manual auth test. |
| Extension scanner | Mostly ready with high manual QA need | Strong user-initiated flow, immediate busy state, active-job extraction, backend validation, and manual fallback exist. Real LinkedIn Chrome test remains the biggest readiness unknown. |
| Scan history | Mostly ready | API and UI exist, saved results avoid raw job text, output is escaped. Needs authenticated live data QA. |
| Application table | Mostly ready | API and UI exist, manual add and add-from-scan pathways are present. Needs persistence/manual QA. |
| Payment/credits/access | Mostly ready for private beta; launch-gated | Credits are server-side; checkout intentionally disabled unless enabled. Stripe live readiness requires real dashboard/webhook verification. |

## Initial Readiness Findings

### Appears Ready or Strong

- Scanner architecture is built around user action, active visible job extraction, strict backend validation, and server-side credit enforcement.
- Backend route inventory is explicit, with method checks, auth checks, rate limiting, safe JSON errors, and no-store on sensitive responses in many routes.
- Supabase migrations include extensive RLS/grant hardening for scan results, applications, job-fit profiles, credit events, invite codes, and operational tables.
- Stripe checkout and webhook paths include plan allowlisting, signature verification, live/test-mode checks, customer mapping, and idempotency.
- Extension manifest avoids automatic broad content scripts on job sites; job-site host access is optional and scanner work is user-initiated.
- UI output rendering inspected so far uses escaping for dynamic scan/application/history fields.

### Incomplete, Risky, or Needs Verification

- Chrome Web Store listing/extension ID is externally dependent and must be verified before beta invites.
- Real Chrome extension install/auth/scan on LinkedIn cannot be proven from static code alone; must be manual QA.
- Current static deployment appears to include `site/dev-*.html` pages. These do not bypass backend auth, but exposing fake/dev pages publicly is a trust/readiness risk.
- `README.md` still uses old MVP/Base44 wording and a stale in-memory rate-limit description that no longer appears accurate for the current code.
- Some user-facing support/legal pages still use a personal Gmail fallback and TODO comments. This may be acceptable for private beta, but not launch-ready.
- No GitHub Actions/workflows were found, so release checks are local/manual unless Vercel project settings handle CI.
- `page-guard.js` has a local developer-session bypass for client-only page visibility. Backend APIs still enforce auth, but public dev/static pages need review before launch.
- Live Supabase RLS and Stripe webhook readiness require environment-backed checks; local code inspection alone is not enough.

## Likely Launch Blockers Before Manual Verification

1. Real Chrome extension install/listing status and correct extension ID need verification.
2. Real LinkedIn visible job page scan must be tested in Chrome with the packaged extension.
3. Supabase RLS two-user isolation must be verified against the target production/staging database.
4. Stripe webhook endpoint/signature/idempotency must be verified with Stripe CLI or dashboard event replay before paid launch.
5. Public exposure of dev pages should be fixed or explicitly blocked before showing real users.
6. Production env variable set must be audited in Vercel by name and mode.

## Files Likely To Change

- Documentation:
  - `docs/product-readiness-report.md`
  - `docs/beta-launch-checklist.md`
  - `docs/manual-qa-checklist.md`
  - possibly existing scanner/security docs if findings materially update them
- Potential code/config fixes after audit:
  - `server.js` / `vercel.json` if dev pages are confirmed publicly exposed.
  - `scripts/smoke-api.js` if static route hardening tests need to cover product readiness risks.
  - Small site copy/links only if a verified broken CTA or misleading launch claim is found.
  - Scanner/API tests only if audit reveals missing coverage or regressions.

## Test Plan Before Final Verdict

- Static/code checks: `npm run check`.
- Full local suite: `npm test`.
- API smoke suite: `npm run smoke`.
- Build checks: `npm run build`, `npm run build:extension`, `npm run validate:extension`.
- Focused suites: `npm run test:stripe-webhook`, `npm run test:scan-credit-costs`, `npm run test:invite-codes`, scanner fixture tests already in `npm test`.
- Environment checks where possible: `npm run env:audit`, `npm run verify:supabase`, `npm run rls:test` if two test user tokens are available.
- External/manual checks:
  - Chrome Web Store URL/listing.
  - Load packaged extension in Chrome.
  - Extension auth via Chrome identity flow.
  - LinkedIn split-layout active job scan.
  - Generic non-LinkedIn job scan or manual paste fallback.
  - Scan history/application persistence with real authenticated user.
  - Stripe checkout/webhook only if paid checkout is intentionally enabled.

## Running Implementation Log

- 2026-05-31: Read project rules and mapped repository structure, product routes, extension entry points, scanner flow, backend/API routes, Supabase migrations, Stripe flow, env names, deployment config, and scripts.
- 2026-05-31: Created this report before product code changes, per user instruction.
- 2026-05-31: Verified Chrome Web Store listing exists, but it shows public version `0.1.4` while this repo/package is `0.1.15`; current repo fixes cannot be assumed live in the public store package.
- 2026-05-31: Blocked public serving of `site/dev-*.html` mock pages in the local static server and Vercel route table; added smoke coverage for `/site/dev-dashboard.html` and `/site/dev-setup.html`.
- 2026-05-31: Tightened LinkedIn rejection diagnostics so production does not log job-description previews; debug/test logs retain bounded metadata only.
- 2026-05-31: Applied minor readiness cleanup: renamed the application export file to `rolesift-applications.xlsx`, removed user-facing "MVP accuracy" copy on the real setup page, and updated dependency lockfile to clear a moderate `qs` advisory.
- 2026-05-31: Created `docs/beta-launch-checklist.md` and `docs/manual-qa-checklist.md`.
- 2026-05-31: Ran local/product/security checks. See verification results below.

## Fixes Implemented During Readiness Pass

- Scanner/reliability hardening already present in the worktree was verified: active LinkedIn detail-panel extraction, About-the-job bounded extraction, sidebar/promo/list rejection, immediate popup loading state, long-running scan copy, payload normalization, server-side validation, and credit reservation/refund behavior.
- Added safer production logging in `api/analyze-job.js` for LinkedIn extraction rejection diagnostics. The detailed error object remains available to the request path, but normal production logs do not print text previews.
- Added static-surface hardening in `server.js` and `vercel.json` so public mock pages matching `site/dev-*.html` return 404.
- Added smoke-test coverage in `scripts/smoke-api.js` for those blocked mock pages.
- Updated `package-lock.json` from `qs@6.15.1` to `qs@6.15.2` and aligned the lockfile root version with `0.1.15`; `npm audit` now reports zero vulnerabilities.
- Cleaned small beta-facing trust nits in `site/setup.html` and `site/app.js`.

## Verification Results

| Command | Result | Notes |
| --- | --- | --- |
| `npm run check` | Pass | Syntax checks across API, scripts, extension, preview, and site JS. |
| `npm test` | Pass | Includes scanner fixtures, LinkedIn snapshot replay, payload validation, auth flow, dashboards, and extension message boundaries. |
| `npm run smoke` | Pass, 59/59 | Includes unauthenticated API checks, CORS checks, scan credit/refund behavior, rate limit checks, checkout/Stripe hardening, and static blocked paths. |
| `npm run build` | Pass | Static files copied to `public`. |
| `npm run build:extension` | Pass | Private-test extension copied to `dist/rolesift-private-test`. |
| `npm run validate:extension` | Pass | Extension package references validated. |
| `npm run test:stripe-webhook` | Pass, 14/14 | Signature/idempotency/live-mode/payment-state checks. |
| `npm run test:scan-credit-costs` | Pass | Scan costs unchanged. |
| `npm run test:invite-codes` | Pass, 16/16 | Invite code normalization/redemption/access checks. |
| `npm run env:audit` | Pass with 2 warnings | Warnings: local/server-only `SUPABASE_DB_URL` present, and legacy Stripe price env names still set. |
| `npm run verify:supabase` | Pass, 218/218 after approved network access | Verified table columns, RPCs, anon blocking, RLS, policies, grants, indexes, functions, and privacy constraints. |
| `npm run rls:test` | Blocked | Requires `ROLESIFT_USER_A_TOKEN` and `ROLESIFT_USER_B_TOKEN` for two disposable users. |
| `npm audit --audit-level=high` | Pass | Initially blocked by sandbox DNS; after approved network access and lockfile fix, reports 0 vulnerabilities. |
| `git diff --check` | Pass | No whitespace errors. |

## Readiness Scorecard

Scores use 0-5 where 3 means beta-usable with caveats, 4 means strong beta readiness, and 5 means robust launch readiness.

| Area | Score | Rationale |
| --- | ---: | --- |
| Scanner reliability | 4 | Strong fixture/API coverage and robust active-job extraction; still needs real LinkedIn manual QA. |
| Extension UX | 4 | Immediate loading, long-running copy, validation, and package checks pass; live extension auth/install still manual. |
| Web app UX | 3 | Core dashboard/history/applications flows exist and tests pass; live responsive/browser QA remains. |
| Auth/account flow | 4 | Auth APIs and client flow are covered; real signup/login needs live manual QA. |
| Credits/subscription flow | 4 | Server-side credit checks/refunds and checkout hardening tested; paid launch intentionally gated. |
| Scan history | 4 | Escaped rendering, private metadata, add-to-application path, and tests are present. |
| Application table | 3 | Manual/add-from-scan flows and persistence tests pass; UX still needs real student feedback. |
| Security | 4 | API auth/CORS/rate/Stripe/RLS checks are strong; two-user token harness remains blocked. |
| Privacy/data handling | 4 | Raw job/CV storage/logging is constrained; production log review still required. |
| Supabase/RLS/data isolation | 4 | Production verifier passed 218/218; true two-user behavioral test still needed. |
| API reliability | 4 | Smoke suite covers auth, validation, credit/refund, caching, rate, and billing cases. |
| Stripe/payment readiness | 3 | Code-level webhook/checkout protections are strong; live Stripe CLI/dashboard replay still required before paid launch. |
| Error handling | 4 | Structured user-safe errors and recovery paths are covered in scanner/API tests. |
| Performance | 3 | Basic responsiveness and function limits look plausible; no browser/perf lab run completed. |
| Accessibility | 3 | Core controls have labels/disabled states; no full keyboard/screen-reader pass completed. |
| Copy/trust | 3 | Major promise/copy is reasonable; public support/legal details need founder review before launch. |
| Testing coverage | 4 | Broad local suites plus Supabase verification; missing Playwright/live browser test evidence. |
| Deployment readiness | 3 | Build/Vercel config coherent; public store version mismatch and preview QA remain. |
| Documentation | 4 | Readiness, beta checklist, and manual QA checklist are now available. |
| Overall beta readiness | 3 | Good candidate for a controlled beta after manual Chrome/LinkedIn/auth checks. |

## Current Verdict

- **Controlled beta readiness:** YES WITH CAVEATS.
- **Public launch readiness:** NO.
- **Paid launch readiness:** NO until live Stripe, Chrome Web Store package, production env, and manual browser QA are complete.

## Top Remaining Blockers

1. Public Chrome Web Store listing shows version `0.1.4`; repo/package is `0.1.15`.
2. Real LinkedIn split-layout and full-job scans must be manually tested in Chrome with the release candidate extension.
3. Extension auth flow must be manually tested against the target origin.
4. Two-user RLS behavioral harness needs disposable user access tokens.
5. Stripe webhook replay/checkout must be tested with Stripe CLI or dashboard before any paid launch.
6. Production/staging Vercel preview must be checked for routing, env, CORS, security headers, and protected pages.
7. Env audit warnings should be resolved before launch: remove legacy Stripe env names and keep `SUPABASE_DB_URL` server/local only.
8. Public support/legal contact details still need founder review before broad launch.
9. No GitHub Actions workflow exists in this repo; release checks are local/manual unless Vercel handles them.
10. Real student UX feedback is still needed for the application table and scan result usefulness.

## Blockers

- Live/manual browser extension QA has not yet been run in this mission.
- Live Supabase two-user RLS test requires `ROLESIFT_USER_A_TOKEN` and `ROLESIFT_USER_B_TOKEN`.
- Stripe live/CLI verification requires Stripe credentials/tools and intentional paid checkout test mode.
- Chrome Web Store listing is reachable, but the public listing version does not match the repo release candidate.

## Follow-Ups To Resolve During This Mission

- Run the manual QA checklist in `docs/manual-qa-checklist.md` on Chrome desktop with the packaged extension.
- Publish or privately distribute an extension package built from repo version `0.1.15`, then re-check Chrome Web Store/version alignment.
- Run two-user RLS harness with disposable users.
- Run Stripe CLI webhook replay if paid checkout will be enabled.
- Review support/legal contact details before broad launch.
