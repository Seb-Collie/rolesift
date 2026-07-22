# RoleSift production-readiness audit — 21 July 2026

> Point-in-time report. Production state changed on 22 July 2026; see
> `docs/launch-gate-update-2026-07-22.md` for the current launch gate.

## Executive verdict

**NO-GO for monitored public production launch.** Confidence: **high**.

The application and extension candidate are materially healthier than the untouched baseline and have no known autonomously fixable P0/P1 defect remaining. Local code, migration replay, HTTP smoke, security-boundary, credit, Stripe, extension packaging, responsive, and accessibility checks pass. The release is nevertheless blocked by production state that this audit was not authorised to change:

1. The configured production Supabase REST target is missing the account-deletion/write-broker and Stripe-reconciliation schema/RPCs required by migrations `20260720200000` and `20260720213000`. The live verifier returned **64 pass, 6 warnings, 5 failures**.
2. The local Supabase CLI is linked to a different project than the runtime production URL. This makes an unqualified linked migration command unsafe for production operations.
3. Public launch preflight fails because acquisition safely remains `private_beta` and no monitored RoleSift-domain support address is configured.
4. Paid checkout remains disabled and the configured Stripe secret is test mode. This is correct for the current private-beta posture, but not a completed live-payments launch.
5. The audited extension ZIP was built from a dirty working tree. It is reproducible and now records `sourceDirty: true`, but must be rebuilt from a clean reviewed commit before Store upload.

**Preview/staging:** GO for review and acceptance testing.  
**Current private beta:** CONDITIONAL GO only if the existing deployed version is left unchanged and current monitoring remains healthy.  
**Candidate production deployment/public acquisition:** NO-GO until the manual gates below pass.

## Scope and evidence basis

Audited the actual static web app, native Node/Vercel API layer, MV3 Chrome extension, Supabase migrations/RLS/RPCs, Stripe checkout/webhooks/reconciliation, OpenAI scan/profile paths, release packaging, operational scripts, and documentation. RolePath feature behavior was excluded except where it shares build, auth, security, data, or operational boundaries.

Evidence included source inspection, an untouched baseline, full automated regression, disposable local PostgreSQL replay and concurrency tests, configured-production REST verification, linked-project inspection, responsive browser checks, real keyboard sequences, and Chromium loading of the exact unpacked release package.

## Initial state

- Git worktree was clean on `main` before audit edits.
- `npm test`, Vercel build, release extension build/package/validation, 65 API smoke scenarios, static migration readiness, and the disposable PostgreSQL replay all passed.
- Local migration replay covered all 53 migrations; catalog/RLS/concurrency verification reported **298 pass, 0 fail**.
- `npm audit --omit=dev` initially reported two low advisories through Express/body-parser with no upstream fix.
- Environment audit reported 21 pass and four warnings: local direct DB URL present, two ignored legacy Stripe price aliases, acquisition mode defaulting to private beta, and no production-ready support mailbox.
- Public production preflight failed on acquisition mode and support configuration.
- The configured direct production DB hostname did not resolve from this environment. Production REST remained reachable.

## Fixes implemented

### Data integrity and API behavior

- Fixed Applications pagination at the 100-row boundary by permitting a bounded 101st lookahead row. Previously `has_more` could become false while later records existed.
- Fixed Scan History pagination at the 50-row boundary with a bounded 51st lookahead row. Previously an exactly full terminal page falsely advertised another page.
- Sanitized unexpected 5xx responses for dashboard summary, scan history, scan allowance, Priority Plan, auth, and internal image generation. Expected 4xx compatibility messages are retained.
- Added exact regression assertions for maximum-page lookahead and error sanitization.

### Security, dependencies, and release integrity

- Replaced the standalone Express webhook adapter with Node's native HTTP server. Stripe continues to receive the original request stream/raw body and its existing 1 MB body limit/signature verification. Express and 65 transitive packages were removed.
- `npm audit --omit=dev` is now **0 vulnerabilities**.
- Updated the installed Stripe SDK from 22.1.0 to 22.3.2 and its declared range to `^22.3.2`; webhook and reconciliation suites pass.
- Removed fabricated paid-plan/47-credit state from the non-extension options fallback and made browser-only login fail closed with a clear “open from the installed extension” message.
- Added dirty-tree traceability to packaged build identity and release metadata. Dirty builds now have a `-dirty` build ID and `sourceDirty: true` instead of silently implying byte parity with `HEAD`.

### Accessibility, responsive behavior, and presentation

- Removed duplicate footer/contentinfo landmarks from seven public/account pages.
- Added a visible 3 px `:focus-visible` treatment to inner FAQ disclosures and verified it through an actual Enter→Tab sequence.
- Replaced all `transition: all` rules with explicit properties and retained reduced-motion handling.
- Added valid skip links to every non-development site HTML route; each target is regression-checked.
- Added intrinsic width/height to every static HTML image to reduce layout shift. The only image without intrinsic dimensions is the admin generator's dynamic result image, whose dimensions are not known until generation.
- Browser checks found no horizontal overflow at 1440, 1280, 1024, 768, 390, or 320 px on the main public surface.
- DOM checks on home, pricing, support, and login found no duplicate IDs, visible unlabelled controls, empty visible links, or images missing alt text.

## Files and routes affected

Backend/runtime:

- `api/applications-data.js`
- `api/dashboard-data.js`
- `api/priority-plan.js`
- `api/scan-allowance.js`
- `api/auth-routes.js`
- `api/generate-image.js`
- `stripe-webhook-server.mjs`
- `package.json`, `package-lock.json`

Extension/release:

- `src/options/options.js`, `src/options/options.html`
- `src/popup/popup.html`
- `scripts/build-extension-release.js`
- `scripts/package-extension-release.js`
- `scripts/check-release-reproducibility.js`

Web UI:

- `site/site.css`
- All static site HTML files received intrinsic image dimensions.
- All non-development site routes now have a valid skip link.
- Duplicate footer removal specifically affected Contact, Create Account, Download Extension, Extension Options, Refund/Cancellation alias, Security alias, and Trust & Security.

Regression coverage:

- `scripts/check-applications-dashboard.js`
- `scripts/check-scan-history-dashboard.js`
- `scripts/check-priority-plan.js`
- `scripts/check-site-auth-flow.js`
- `scripts/check-launch-safety.js`
- `scripts/check-stripe-webhook.js`

No database migration was edited or deployed. API changes are backward-compatible: response shapes remain stable for expected client errors, pagination fields retain their names, and the webhook endpoint remains `POST /webhook`.

## Verification results

| Command/check | Result |
|---|---|
| `npm test` | PASS; complete scripted suite, including auth, scan, credit, cache, scoring, extraction, billing, account deletion, dashboards, and extension message boundaries |
| `npm run smoke` | PASS, 65/65 |
| `npm run verify:migration-deployment` | PASS, 23/23 |
| Disposable PostgreSQL full replay | PASS; 53 migrations, 298 catalog/RLS/concurrency checks |
| `npm run build:vercel` | PASS |
| Release build/package/validation | PASS |
| Release reproducibility | PASS; dirty audit ZIP SHA-256 `19cfd23cbe191a41e31b8ac38b15d5188153fcf59b1129807f1670274eaef993` |
| Exact packaged extension in Chromium | PASS; production extension ID, signed-out state, settings, no console/page errors |
| `npm audit --omit=dev` | PASS, 0 vulnerabilities |
| `npm run env:audit` | 21 pass, 4 warnings, 0 failures |
| `npm run preflight:public` | EXPECTED FAIL; acquisition mode and support mailbox |
| Configured production `npm run verify:supabase` | FAIL; 64 pass, 6 warnings, 5 failures |
| Performance measurement | Home warm p50 0.59 ms/p95 2.27 ms locally; account-status warm p50 53.49 ms/p95 100.5 ms; three source assets exceed 500 KB uncompressed |

### Not runnable or intentionally not executed

- No deployment, environment mutation, migration application/repair, Store upload, alert, email, external message, or production data mutation was performed.
- A real production account signup/confirmation/recovery cycle was not performed because it would send email and create external state.
- A live OpenAI scan was not run against a real account because it would consume production credits and create user data. Fixtures prove extraction, tier differentiation, semantic validation, atomic charge/refund, idempotency, timeout, and cache behavior.
- A real Stripe charge/refund/cancellation was not run because paid checkout is disabled and the configured key is test mode. Checkout, portal, webhook, lifecycle, replay, out-of-order delivery, and reconciliation paths are covered by smoke/unit suites.
- Exact production catalog/RLS verification through `SUPABASE_DB_URL` could not run because the configured direct hostname did not resolve. REST verification and a separate linked-project catalog query did run.
- Native Chrome Web Store install/update and real restricted-site user journeys remain manual acceptance items. The exact unpacked release package did load successfully in Chromium under the production extension ID.

## Security and privacy assessment

- Authenticated APIs derive identity from verified bearer tokens and owner-scope reads/writes; user-supplied ownership values are not trusted.
- Production CORS rejects arbitrary extension origins and permits only configured RoleSift origins/IDs.
- Extension messaging has sender/context allowlists, typed message boundaries, bounded payloads, one-time encrypted auth codes, state/audience binding, expiry, and replay storage requirements in production.
- Secrets remain server-only; no obvious hardcoded key or `NEXT_PUBLIC` secret reference was found.
- Scan charging uses reservation, settlement, refund, fingerprint, cache, and idempotency controls with concurrent overspend tests.
- Profile/CV and job data are minimized; full raw CV text is not stored in extension settings by default. Export/deletion routes are authenticated and owner-scoped.
- Remaining security risk is operational: production is missing the durable deletion/write-broker and reconciliation controls expected by candidate code.

## Performance and accessibility

Performance is acceptable for a preview, but bundle maintainability is below ideal: `site/app.js` is 513,843 bytes, `site/site.css` 557,432 bytes, and `src/content/currentJobScan.js` 554,875 bytes uncompressed. There are no source maps in release output. A follow-up should split route-specific site code/CSS and keep extension extraction modules isolated, but this is not a launch-blocking correctness issue.

Accessibility is substantially improved: one footer landmark per production page, valid skip links, visible keyboard focus, semantic native controls, labelled form fields, alt text, reduced-motion rules, responsive no-overflow checks, and no duplicate IDs on key routes. A formal assistive-technology pass remains advisable before broad public acquisition.

## Issue register

| ID | Severity | Issue | Status / owner |
|---|---|---|---|
| PROD-DB-01 | P0 | Production lacks account-deletion/write-broker and Stripe-reconciliation tables/RPCs required by candidate behavior | OPEN — founder/DB operator; staged migration + app deployment required |
| PROD-OPS-02 | P1 | Supabase CLI linked project differs from runtime production project | OPEN — founder/DB operator; verify target before any linked command |
| PROD-LAUNCH-03 | P1 | Public preflight fails: private-beta mode and no monitored RoleSift support mailbox | OPEN — founder/operations |
| PROD-PAY-04 | P1 for paid launch | Paid checkout disabled; configured Stripe secret is test mode; live lifecycle unproven | OPEN — founder/payments owner; not a blocker for private beta |
| PROD-ART-05 | P1 for Store upload | Current audit ZIP is dirty-source marked | OPEN — release owner; commit, clean rebuild, validate, repeat exact-package acceptance |
| PERF-01 | P2 | Three core source assets exceed 500 KB uncompressed | OPEN — engineering |
| DB-TOOL-02 | P2 | Historical linked push-ready/dry-run scripts no longer describe the current separate linked project's pending set; they fail closed | OPEN — DB/release engineering |
| DEP-03 | P2 | `dotenv` and `pdfjs-dist` have newer major versions; canvas has a newer minor/major, but the minor changed generated PNG bytes in this environment | DEFERRED — engineering; upgrade in isolated compatibility work |

Fixed issues include Applications/Scan History pagination, six server-error leakage surfaces, webhook dependency advisories, non-extension fake auth/credits, duplicate footers, missing FAQ focus, broad transitions, missing skip links, image dimensions, and dirty-package traceability.

## Exact manual release checklist

1. **Establish the production target before any DB command.** Runtime REST currently targets project `yukuwenauwvijvzvxcsd`; the checked-in CLI link points to `asxncwewmytkxmrstpwb`. Do not run an unqualified `supabase db push --linked` until an authorised operator intentionally selects and independently confirms the production project.
2. Obtain a working production direct/pooler DB URL and run read-only migration-history/catalog checks. Confirm whether `20260720193000` and `20260721100000` are recorded as applied; their REST-visible functions/tables appear present, but this audit could not prove exact history/catalog parity.
3. Review `docs/staged-database-deployment-runbook.md`, back up/confirm recovery posture, and announce a maintenance window for scan/account mutations.
4. Commit the audited changes. From a clean tree run `npm ci` on Node 22.x, `npm test`, `npm run smoke`, `npm run preflight:release`, and `npm audit --omit=dev`. The Node 24 audit environment produced only an engine warning; release must use the declared Node 22 runtime.
5. Build a preview from that commit. Verify login/logout, profile setup/save, CV update, Quick/Profile Match/Application Strategy, exhausted credits, history detail/delete, Applications, account export/deletion initiation, and extension login sync with disposable accounts.
6. Deploy the broker-capable candidate application before revoking legacy authenticated writes, following the staged runbook's compatibility boundary.
7. Apply/record the reviewed production migrations in the verified order. At minimum the live verifier proves `20260720200000_broker_user_writes_and_delete_account.sql` and `20260720213000_stripe_reconciliation_controls.sql` are absent. Reconcile rather than blindly reapply any migration whose objects exist but history differs.
8. Run `npm run verify:supabase` and require zero failures. Run reciprocal two-user RLS tests, account-deletion state-machine acceptance, extension auth replay tests, credit concurrency/settlement tests, and a Stripe reconciliation dry run. Preserve audit/lease records.
9. Configure a monitored RoleSift-domain `ROLESIFT_SUPPORT_EMAIL`; remove legacy `STRIPE_PRO_PRICE_ID` and `STRIPE_SPRINT_PRICE_ID`; explicitly set `ROLESIFT_ACQUISITION_MODE`.
10. For paid launch, install live Stripe secret/webhook/unique live price IDs, keep public/backend checkout flags aligned, execute checkout → webhook → entitlement → portal → cancellation/refund acceptance, then enable paid acquisition only after reconciliation has no unexplained divergence.
11. Rerun `npm run preflight:public` and require `ok: true`.
12. From the clean commit run `npm run package:extension:release`, confirm metadata `sourceDirty: false`, record the new SHA-256, extract and compare the ZIP, load that exact directory in Chrome, and perform Store-style permission/install/update acceptance on direct and restricted job sites.
13. Deploy/publish only the verified artifacts. Monitor scanner failure/refund rate, auth failures, rate-limit storage, Stripe webhook/reconciliation errors, deletion workflow retries, API 5xx/latency, and support intake. Keep rollback boundaries from the staged DB runbook: after write revocation, roll forward rather than broadly restoring direct grants.

## Deployment recommendation

- **Preview:** deploy the committed candidate; run disposable-account acceptance.
- **Production:** do not deploy for public launch yet. Use the staged application/database sequence after target verification.
- **Chrome Web Store:** do not upload the dirty audit ZIP. Rebuild and retest from a clean commit.
- **Monitoring:** require healthy scanner, credit settlement/refund, auth replay store, rate limiter, webhook/reconciliation, account-deletion retry, API latency/error, and support channels before widening acquisition.

## Ratings

| Category | Score / 10 | Rationale |
|---|---:|---|
| Product quality | 8 | Coherent user journey and strong regression coverage; live acceptance remains gated |
| Security | 8 | Strong auth/CORS/message/RLS design; production security migrations still absent |
| Correctness and data integrity | 7 | Local credit/idempotency/concurrency behavior is excellent; production schema parity blocks a higher score |
| Performance | 7 | Good measured local latency, but three monolithic assets exceed 500 KB |
| UX/UI | 8 | Clear flows, responsive layouts, truthful signed-out states; full authenticated live dogfood remains |
| Accessibility | 8 | Skip links, focus, labels, landmarks, alt text, reduced motion, responsive checks; formal AT pass remains |
| Reliability/observability | 8 | Strong health, retry, refund, and operational tests; production deletion/reconciliation storage missing |
| Payments/billing | 7 | Robust policy/webhook/reconciliation tests; live configuration and end-to-end charge lifecycle not ready |
| Extension readiness | 9 | Least-privilege MV3 package, strong message/auth isolation, reproducible exact package and Chromium acceptance |
| Release operations | 5 | Public preflight fails, DB target mismatch exists, production schema is incomplete, and clean-source artifact is pending |
