# RoleSift Production Readiness Audit

Date: 2026-05-08

## Executive Summary

Status: **Not ready for wider paid launch. Ready only for controlled beta with caveats after the database migration and deployment checks below are completed.**

RoleSift has a coherent product surface: marketing pages, Chrome extension, server-side scan enforcement, Supabase-backed profiles/credits, Stripe checkout/webhook code, privacy controls, and plan migration work. The main architecture is workable, but launch risk remains around runtime configuration, Supabase write permissions, Stripe production verification, Chrome Web Store permissions, and monitoring.

Top blockers:

1. Production Node runtime must be pinned to Node 22.x and billing routes retested. The local Node 24 runtime fails when loading the Stripe SDK.
2. Supabase migration `20260508030000_lock_profile_plan_client_writes.sql` must be applied and verified so clients cannot self-edit billing-sensitive plan state.
3. Stripe live checkout/webhook/customer portal settings need end-to-end verification before paid launch, including the new webhook idempotency table.
4. Chrome extension version `0.1.4` adds new supported job-board host permissions and needs Chrome Web Store QA/submission.
5. Production monitoring now has service-role Supabase storage for scan/API/webhook failures, but external alerting is still not configured.

Top recommended fixes:

1. Apply the new Supabase permission migration and run a two-user RLS test.
2. Set Vercel/runtime Node to 22.x, then run build, smoke, Stripe test checkout, and webhook replay in staging.
3. Apply and verify the operational reliability migration before relying on live subscriptions at scale.
4. Add external alerting on top of the new structured operational error records.
5. Complete real-site extension QA on LinkedIn, Bright Network, targetjobs, Prospects, Milkround, and selected-text fallback.

## Architecture Map

Website:

- Static public pages live in `site/*.html`.
- Shared website behaviour, pricing rendering, auth state, dashboard rendering, privacy controls, and analytics hooks live in `site/app.js`.
- Website styling lives in `site/site.css`.
- Website build output is produced by `scripts/build-vercel.js` into `public/`.

Chrome extension:

- Manifest files: `manifest.json` and `manifest.private-test.json`.
- Background service worker: `src/background/index.js`.
- Content overlay/extraction entry: `src/content/index.js`.
- Extractors: `src/content/extractors/*.js`.
- Popup: `src/popup/*`.
- Options/settings: `src/options/*`.
- Shared utilities: `src/lib/shared.js`, `src/lib/apiClient.js`, `src/lib/supabaseAuth.js`.

Backend/API:

- Local and Vercel entry: `server.js` via `api/index.js`.
- Scan analysis: `api/analyze-job.js`.
- Plans/credits/auth helpers: `api/scan-access.js`, `api/account-status.js`, `api/scan-allowance.js`.
- Stripe: `api/create-checkout-session.js`, `api/stripe-webhook.js`, `stripe-webhook-server.mjs`.
- Supabase REST helpers and profile flows: `api/supabase-db.js`, `api/job-fit-profile.js`, `api/profile-settings.js`, `api/privacy-controls.js`.

Database:

- Migrations live in `supabase/migrations/*.sql`.
- Key data areas: profiles, subscriptions, scan results/cache, scan credit ledger, structured job-fit profiles, consent records, beta trials/access, feedback, validation events.

Third-party services:

- Supabase for auth/database.
- Stripe for subscriptions.
- OpenAI API for scan/profile extraction.
- Vercel for hosting/API deployment.
- Chrome Web Store for extension distribution.

## Critical Blockers

### 1. Runtime / Stripe SDK

Finding: local Node 24 fails on `require("stripe")`, and `.vercel/project.json` indicates the project has been linked with Node 24.x. Because the server imports route modules at startup, top-level Stripe imports could previously break unrelated API routes.

Fix applied:

- Billing SDK loading was made lazy in `api/create-checkout-session.js` and `api/stripe-webhook.js`.
- Local webhook server now dynamically loads Stripe only when needed.
- `package.json`, `package-lock.json`, and `.nvmrc` now request Node 22.x.

Required manual action:

- Set Vercel project runtime/build Node version to Node 22.x and verify billing routes in staging.

### 2. Client-Side Plan Self-Upgrade Risk

Finding: `public.profiles` previously allowed authenticated table-level update. With owner RLS, a user could potentially update their own billing-sensitive `plan` column through Supabase REST.

Fix applied:

- Added migration `supabase/migrations/20260508030000_lock_profile_plan_client_writes.sql`.
- Profile creation code now omits client-written `plan`, relying on database defaults and service-role billing flows.

Required manual action:

- Apply the migration to staging/production and verify authenticated users cannot insert/update `profiles.plan`.

### 3. Paid Billing Is Not Fully Launch-Verified

Finding: checkout is gated by `ROLESIFT_ENABLE_STRIPE_CHECKOUT`, and mapping appears correct for Starter, Plus, and Pro, including legacy price compatibility. However live checkout, webhook replay, cancellation, failed payments, and portal behaviour need dashboard-level verification.

Required manual action:

- Test each plan in Stripe test mode.
- Verify webhook endpoint/signature in production.
- Verify duplicate Stripe events are stored once in `stripe_webhook_events` and do not re-apply side effects.
- Confirm product names, portal settings, statement descriptor, and cancellation/refund policy.

### 4. Chrome Web Store Permissions Changed

Finding: extension host permissions now include Bright Network, targetjobs, Prospects, and Milkround in addition to LinkedIn/Google/site origins. This improves coverage but requires fresh QA and likely store review.

Fix applied:

- Manifest versions bumped to `0.1.4`.
- Generic job-board extractor added.
- Private build script includes the new extractor.

Required manual action:

- Build and upload a new extension package after real-site QA.
- Update permission justification and supported-sites listing.

### 5. Monitoring Gap

Finding: Vercel/Supabase/Stripe logs are available, lightweight analytics hooks exist, and RoleSift now writes privacy-safe scan/API/webhook failure records to Supabase. No dedicated external alerting path is visible.

Fix applied:

- Added `operational_error_events` table for service-role-only structured operational error records.
- Added `api/monitoring.js` for sanitized error persistence and structured console output.
- Added scan failure, webhook failure, and unhandled API exception monitoring.

Required manual action:

- Add alerting/triage workflows before wider launch, especially for scan failures and Stripe webhook failures.

## High-Priority Issues

- CORS allows any `chrome-extension://` origin for several API endpoints. This is practical during beta but should be narrowed to the published extension ID for production.
- API rate limiting is in memory. It helps locally but is weak across serverless instances and redeploys.
- Stripe webhook handling is now backed by event-id storage, but replay behaviour must be verified with Stripe CLI before live launch.
- Root `/manifest.json` is the Chrome extension manifest while website pages link `/site/site.webmanifest`. This is workable but can confuse web-app validators.
- Real-site extraction for newly added job boards is heuristic and requires manual QA against current DOMs.
- Some compatibility code and migration docs still reference legacy plan keys. That is expected, but should stay out of normal UI.
- The project has ignored local/generated files present in the working tree (`.DS_Store`, generated `dist/`, local Vercel metadata). They are ignored, but the repo should be kept clean before release.

## Medium-Priority Issues

- Main marketing pages lack complete canonical/OpenGraph/Twitter metadata coverage.
- Website Chrome Web Store URLs are centralised at runtime by `site/app.js`, but many static HTML files still contain the URL directly.
- Legal pages are strong for an MVP but still need human/legal review before paid launch.
- Cookie policy should be revisited if analytics tooling is added.
- No full automated browser/e2e test suite is visible.
- No dedicated accessibility test run is visible.
- Large static CSS/JS files are acceptable for beta but should be watched as the site grows.
- Private beta pseudo-plan handling is internally separate from public `beta_pro`. Public API fields map to `beta_pro`, but compatibility fields still expose beta access state for extension logic.

## Low-Priority Polish

- Add richer page metadata and social preview images.
- Convert repeated footer Chrome links to a shared rendering/config pattern.
- Add real product GIFs/screenshots after Chrome Web Store packaging is final.
- Clean up stale local generated files outside git.
- Add a public status/support page once user volume grows.

## Security Findings

Fixed:

- Billing-sensitive profile plan writes are now protected by a new migration.
- Stripe modules are lazy-loaded so billing SDK/runtime failures do not break unrelated routes.
- Stripe webhook event idempotency storage has been added in `stripe_webhook_events`.
- Privacy-safe structured operational error storage has been added in `operational_error_events`.
- No tracked `.env` files, service role key, Stripe secret, or OpenAI key were found.
- Extension/site code uses anon/public Supabase config only.

Needs work:

- Narrow Chrome extension CORS origins before public scale.
- Add durable rate limiting for scan endpoints.
- Verify webhook event idempotency/audit storage with Stripe CLI before relying on live subscriptions.
- Verify RLS after applying the new migration.
- Review production logs to ensure raw CV/profile/job text is never written.

## Billing Findings

- Current user-facing plan names are Free, Starter, Plus, Pro, and Beta Pro Trial.
- Current public plan keys are `free`, `starter`, `plus`, `pro`, and `beta_pro`.
- Checkout env mapping supports Starter, Plus, and Pro, with legacy price fallback compatibility.
- Checkout is disabled unless explicitly enabled by env.
- Webhook signature verification exists.
- Subscription/profile updates use service-role server calls.
- Manual Stripe dashboard verification remains required.

## Extension Findings

Fixes applied:

- Added generic extractor support for Bright Network, targetjobs, Prospects, and Milkround.
- Added normalized payload aliases such as `sourceSite`, `jobTitle`, `descriptionText`, `requirementsText`, and extraction warnings.
- Updated manifests and private build fallback injection paths.
- Bumped extension version to `0.1.4`.

Remaining risk:

- New board extraction is heuristic and must be manually verified on live pages.
- New host permissions require Chrome Web Store review/listing updates.
- Selected text fallback exists, but should be manually retested after the new build.

## Website Findings

Fixes applied:

- Added root and `/site/` 96px favicon generation/build routing.
- Added `robots.txt` and `sitemap.xml` to source and Vercel build output.
- Updated Vercel routing/build config for root favicon, robots, and sitemap.
- Preserved current CTA flow around Add to Chrome.

Remaining risk:

- Main pages need fuller canonical/OG/Twitter metadata before broader SEO push.
- The newest navbar style includes a readable RoleSift lockup; the audit requirement mentioning icon-only conflicts with the latest navbar design request. This should be decided manually rather than churned during the audit.

## Supabase Findings

- RLS is present across the main user tables in migrations.
- Scan results and credit events are service-written.
- Structured job-fit profile flow avoids storing raw CV text in the current MVP flow.
- Plan rename migration exists and should be applied before paid launch.
- New client-write lockdown migration is required before public launch.
- Two-user RLS script exists and should be run against staging.

## Privacy And Legal Findings

- Privacy Policy, Terms, Cookie Policy, Trust/Security, refund/cancellation, and support pages exist.
- The pages mention decision-support framing and avoid hiring guarantees.
- Providers mentioned include Supabase, Stripe, Vercel, and OpenAI.
- Human/legal review is still required before paid launch.
- Chrome Web Store data declarations must match the current extension permissions and API data flow.

## SEO And Metadata Findings

Fixes applied:

- Added root `favicon-96x96.png` and `/site/favicon-96x96.png`.
- Updated all main page heads to include the 96px favicon.
- Updated web manifest icon list.
- Added `robots.txt`.
- Added `sitemap.xml`.

Needs work:

- Add canonical URLs to main public pages.
- Add OpenGraph/Twitter metadata for homepage, features, pricing, and install pages.
- Submit sitemap and request favicon reindexing in Google Search Console after deployment.

## Deployment Findings

- `vercel.json` routes static assets and API through `api/index.js`.
- Root favicon/robots/sitemap are now included in Vercel output.
- Vercel project metadata appears to still use a legacy internal project name and Node 24.x locally; this needs dashboard review.
- Production env vars must be checked for Supabase, OpenAI, Stripe, allowed origins, checkout enablement, and site URL.

## Manual Actions Required

Supabase:

- Apply all migrations in timestamp order through the latest file in `supabase/migrations/` before staging or production verification.
- Prefer `supabase db push` for managed environments. If any migration was pasted through Supabase SQL Editor, confirm migration history still matches the remote schema before the next CLI-managed apply.
- Verify `profiles.plan` and `subscriptions.plan` contain only current public keys.
- Verify authenticated users cannot update plan/subscription fields.
- Verify `stripe_webhook_events` and `operational_error_events` are service-role-only.
- Verify Auth Site URL and redirect URLs include `https://rolesift.com` and intended localhost URLs.
- Run the two-user RLS test with safe accounts.

Stripe:

- Confirm product display names are Starter, Plus, and Pro.
- Set live/test price env vars correctly.
- Configure and verify webhook endpoint/signing secret.
- Test checkout for Starter, Plus, and Pro.
- Test subscription updated/deleted events.
- Replay the same Stripe event and confirm it is treated as a duplicate.
- Configure customer portal and cancellation behaviour.

Vercel:

- Set Node runtime/build version to Node 22.x.
- Verify production domain and optional `www` handling.
- Confirm env vars are production-safe and do not use test secrets in live mode.
- Confirm root favicon, robots, and sitemap URLs return 200 after deploy.

Google Search Console:

- Submit `https://rolesift.com/sitemap.xml`.
- Inspect favicon URLs.
- Request reindexing after deploy.

Chrome Web Store:

- Build and upload extension `0.1.4`.
- Update screenshots, supported sites, permission justifications, support email, privacy URL, and single-purpose statement.
- Verify host permissions and data-use declarations.

GitHub/repo:

- Keep ignored/generated local files untracked.
- Consider branch protection and required build checks.
- Add automated e2e coverage before wider launch.

## Tests Run

- `npm run favicons` — passed.
- `npm run check` — passed.
- `npm run build:vercel` — passed.
- `npm run build:extension:private` — passed.
- `npm run validate:extension` — passed.
- `npm run package:extension:private` — passed and created `dist/rolesift-private-test.zip`.
- `node --check api/create-checkout-session.js` — passed.
- `node --check api/stripe-webhook.js` — passed.
- `node --check stripe-webhook-server.mjs` — passed.
- `node --check src/content/extractors/genericJobBoards.js` — passed.
- `node -e "require('./server'); console.log('server module loaded')"` — passed after lazy Stripe loading.
- Public root asset existence check for favicon, robots, and sitemap files — passed after `npm run build:vercel`.

Not run during this audit:

- Live Supabase RLS test.
- Stripe CLI webhook replay.
- Browser visual QA: attempted through the Codex in-app browser, but no active browser pane was available to the automation runtime.
- Real job-board extraction QA.
- Live webhook replay/idempotency verification against Supabase.

## Files Changed

- `.nvmrc`
- `api/auth-routes.js`
- `api/create-checkout-session.js`
- `api/monitoring.js`
- `api/stripe-webhook.js`
- `api/supabase-db.js`
- `BRAND_RENAME_TO_ROLESIFT_NOTES.md`
- `EXTENSION_FILE_NOT_FOUND_FIX.md`
- `favicon-96x96.png`
- `index.html`
- `manifest.json`
- `manifest.private-test.json`
- `package.json`
- `package-lock.json`
- `PRODUCTION_QA_CHECKLIST.md`
- `PRODUCTION_READINESS_AUDIT.md`
- `robots.txt`
- `scripts/build-extension-private.js`
- `scripts/build-vercel.js`
- `scripts/generate-site-favicons.js`
- `site/*.html`
- `site/app.js`
- `site/favicon-96x96.png`
- `site/site.css`
- `site/site.webmanifest`
- `site/supabase-client.js`
- `sitemap.xml`
- `src/background/index.js`
- `src/content/index.js`
- `src/content/extractors/genericJobBoards.js`
- `src/lib/shared.js`
- `src/options/options.html`
- `stripe-webhook-server.mjs`
- `supabase/migrations/20260502000000_profile_creation_notes.sql`
- `supabase/migrations/20260508030000_lock_profile_plan_client_writes.sql`
- `supabase/migrations/20260508040000_create_operational_reliability_tables.sql`
- `vercel.json`
- `WEBHOOK_MONITORING_IMPLEMENTATION_PROMPT.md`

## Production Launch Checklist

- [ ] Apply Supabase migrations in staging.
- [ ] Verify Stripe webhook idempotency records in staging.
- [ ] Verify operational error records in staging.
- [ ] Run RLS verification.
- [ ] Set Vercel Node to 22.x.
- [ ] Build and deploy staging.
- [ ] Verify root favicon/robots/sitemap URLs.
- [ ] Test login/signup/password reset.
- [ ] Test profile setup and privacy controls.
- [ ] Test scan flows for each scan depth.
- [ ] Test Stripe checkout and webhooks in test mode.
- [ ] Test downgrade/cancellation behaviour.
- [ ] Build extension package.
- [ ] QA extension on each supported job site.
- [ ] Upload Chrome Web Store package and update listing copy.
- [ ] Add production monitoring/alerts.
- [ ] Complete legal/privacy review.
- [ ] Submit sitemap and request Google reindexing.
