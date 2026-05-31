# Codex Autonomous Sprint Log

Date: 2026-05-27

## Repo Map

- Product shape: static RoleSift marketing/dashboard site, MV3 Chrome extension, and Node/Vercel API handlers in one repository.
- Frontend entry points: `site/index.html`, `site/dashboard.html`, `site/scan-history.html`, `site/applications.html`, `site/settings.html`, `site/login.html`, `site/create-account.html`, `site/setup.html`, `site/pricing.html`; shared frontend logic in `site/app.js`, `site/site.css`, `site/supabase-client.js`, and `site/page-guard.js`.
- Extension entry points: `manifest.json`; background service worker `src/background/index.js`; popup/side panel `src/popup/popup.html`, `src/popup/popup.js`, `src/popup/popup.css`; options page `src/options/options.html`, `src/options/options.js`; site auth bridge `src/content/siteAuthBridge.js`; injected scan helpers `src/content/index.js` and `src/content/currentJobScan.js`.
- API/backend entry points: `server.js` routes local and Vercel traffic; `api/index.js` exports the Vercel handler. Main API modules include `api/analyze-job.js`, `api/account-status.js`, `api/dashboard-data.js`, `api/applications-data.js`, `api/auth-routes.js`, `api/scan-access.js`, `api/scan-allowance.js`, `api/scan-events.js`, `api/profile-settings.js`, `api/job-fit-profile.js`, and privacy/export endpoints.
- Supabase/database files: `supabase/migrations/*.sql`; database helpers in `api/supabase-auth.js`, `api/supabase-db.js`, `api/scan-access.js`, `api/dashboard-data.js`, `api/applications-data.js`; verification scripts `scripts/verify-supabase-production.js` and `scripts/rls-two-user-test.js`.
- Stripe/payment files: `api/create-checkout-session.js`, `api/create-billing-portal-session.js`, `api/stripe-webhook.js`, `api/stripe-plan-prices.js`, `api/paid-checkout-config.js`, `stripe-webhook-server.mjs`; pricing/billing UI in `site/pricing.html`, `site/settings.html`, and `site/app.js`.
- Auth/account flow: Supabase site auth in `site/supabase-client.js` and `site/page-guard.js`; API auth in `api/auth-routes.js`, `api/account-status.js`, `api/scan-access.js`; extension auth in `src/background/index.js`, `src/lib/supabaseAuth.js`, and `src/content/siteAuthBridge.js`.
- Scan/analyze flow: popup or overlay extracts a job using `src/content/currentJobScan.js` or `src/content/index.js`; background validates/caches and calls `src/lib/apiClient.js`; backend validates source metadata and credits in `api/analyze-job.js` and `api/scan-access.js`; results are saved in `scan_results` without raw job description text.
- Deployment config: `vercel.json` routes `/api/(.*)` to `api/index.js`, maps `/dashboard/scans`, `/dashboard/applications`, and `/settings` to static site pages, and sets core security headers. `server.js` mirrors local routes.
- Test/smoke/release scripts: `npm run check`, `npm test`, targeted `npm run test:*` scripts, `npm run smoke`, `npm run build`, `npm run build:extension:private`, `npm run validate:extension`, `npm run verify:supabase`, and `npm run rls:test`.
- Current dirty worktree before Codex edits: `scripts/build-extension-private.js`, `scripts/check-extension-message-boundaries.js`, `scripts/check-safe-current-job-scan.js`, `scripts/check-scan-payload-validation.js`, `scripts/validate-extension-package.js`, `site/app.js`, `site/settings.html`, `site/site.css`, `src/content/currentJobScan.js`, `src/lib/buildInfo.js`, `src/popup/popup.js`.

## Task Queue

1. Scan flow reliability audit and safe fixes.
2. Scan loading UX improvement.
3. Application table and scan history quality audit and safe fixes.
4. Site-wide UI consistency pass.
5. Auth/account/logout quality pass.
6. Tests, smoke checks, security review, QA review, and release readiness review.

## Decisions

- Preserve existing API, auth, pricing, deployment, and database schema contracts unless a task directly requires a change.
- Treat the existing LinkedIn/current-job scanner changes as user work and patch around them carefully.
- Do not add a database migration for RoleTracker in this sprint; align the UI to fields already persisted by `public.applications`.
- Keep debug scan data structured and length-bounded; do not log raw CV text or full raw job descriptions.
- Do not run live Supabase/RLS mutation probes without disposable test tokens and explicit production-test intent.

## Files Changed

- `docs/codex-autonomous-sprint-log.md` created for this sprint.
- `src/popup/popup.js` improves scan loading feedback, long-running messaging, `aria-busy` states, and a stuck-loading recovery path after LinkedIn extraction rejection.
- `src/popup/popup.css` adds the long-running scan notice style.
- `api/applications-data.js` allows safe updates to persisted manual-application title, company, and source fields without schema changes.
- `site/app.js` aligns RoleTracker UI/export/edit/manual-add flows with the actual `applications` schema, improves scan-history add labels, fixes expanded-row spans, and adds safer UI failure recovery for inline application field saves.
- `site/site.css` tightens the applications table to the persisted column set and keeps it more spreadsheet-like.
- `scripts/check-applications-dashboard.js` expands coverage for persisted manual application fields and application patch validation.
- `scripts/smoke-api.js` fixes a stale checkout-disabled copy assertion by reading the shared backend config constant.

## Tests Run

- `node --check src/popup/popup.js` - passed.
- `node --check site/app.js` - passed.
- `node --check api/applications-data.js` - passed.
- `npm run test:applications-dashboard` - passed.
- `npm run test:scan-history-dashboard` - passed.
- `npm run test:scan-validation` - passed.
- `npm run test:safe-current-job` - passed.
- `npm run check` - passed.
- `npm test` - passed.
- `npm run build` - passed.
- `npm run build:extension:private` - passed.
- `npm run validate:extension` - passed.
- `npm run smoke` - initially failed on stale checkout-disabled copy assertion, then passed 58/58 after the test-harness fix.
- `npm run env:audit` - passed with 21 passes, 2 warnings, 0 failures.
- `git diff --check` - passed.

## Blockers

- Live extension QA was not run in Chrome against LinkedIn/non-LinkedIn pages from this automated session.
- `npm run verify:supabase` was not run because it uses live Supabase/service-role configuration and should be executed only against the intended target with credentialed release intent.
- `npm run rls:test` was not run because it requires two disposable authenticated user tokens and can optionally run mutation/destructive probes.

## Risks

- The worktree already contains substantial scanner changes; edits must avoid overwriting or broad-formatting those files.
- There are pre-existing uncommitted changes in scanner/build/settings files outside this sprint's direct edits; review them together before merging.
- Full extension scan QA needs a real Chrome extension session and live job pages.
- RoleTracker is now intentionally narrower and schema-aligned; users lose non-persisted table controls that previously appeared editable but were not safely saved.
- Smoke logs include intentional mocked OpenAI failure entries while testing refund paths; no raw CV text or full raw job text is printed.

## Follow-ups

- Confirm LinkedIn scan behavior manually on visible job pages before release.
- Confirm RoleTracker add-from-scan-history and manual add with a real authenticated Supabase account.
- Run Vercel preview smoke checks before merge if deployment is available.
- Run `npm run verify:supabase` against the intended Supabase target in a controlled release environment.
- Run `npm run rls:test` with two disposable user tokens before production release.

## Review Notes

- Inspector: repository map completed before edits; key coupling found between extension extraction, background payload validation, backend scan validation, scan history, and RoleTracker schema.
- Builder: changes kept to loading UX, schema-aligned application editing, scan-history affordances, and smoke/dashboard tests.
- QA: successful local gates cover syntax, scan validation, safe current-job extraction, dashboard/applications rendering, extension message boundaries, build, extension packaging, smoke API behavior, and environment scanning.
- Security reviewer: no auth, RLS, pricing, schema, or deployment contract changes; backend remains source of truth for account/credits; no raw CV or full raw job description logging added.
- Release reviewer: remaining release gap is manual browser/extension QA plus credentialed Supabase/RLS verification.
