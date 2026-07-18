# RoleSift 0.1.33 direct-LinkedIn scanner acceptance — 17 July 2026

> **Superseded:** the authorised stateful run completed, then live acceptance exposed two debug-state accuracy defects. Those defects are fixed and fully accepted in [RoleSift 0.1.35 acceptance](release-acceptance-0.1.35-2026-07-17.md). Do not release the 0.1.33 ZIP.

## Decision

**Scanner fix verified; full stateful release acceptance is pending one newly authorised isolated credit allocation.**

RoleSift 0.1.33 fixes the direct LinkedIn scanner hang reproduced on the supplied Christian Dior page. The exact extracted ZIP was loaded in official Chrome for Testing with a fresh disposable profile and returned the correct live job from the top frame without timing out or falling back to “open full job page.”

The immutable candidate is:

- ZIP: `dist/rolesift-0.1.33-chrome-web-store.zip`
- SHA-256: `f58896fde8e6facdccab7bff856f543ca40f4f6459ba728d438e1357e759e41c`
- manifest version: `0.1.33`
- build name: `private-test`
- build ID: `private-20260717T155153`
- build timestamp: `2026-07-17T15:51:53.791Z`
- popup bundle: `popup-debug-v22`
- extracted test directory: `dist/release-acceptance/rolesift-0.1.33-extracted-20260717-final`

The package was not rebuilt or repackaged after this hash was recorded. Independent extraction validation passed, and `diff -qr` found no difference between the independently extracted package and `dist/rolesift-private-test`.

## Root causes

The first divergence was inside the top-frame extractor, before selector results or a serialisable response reached the popup.

1. The direct LinkedIn path read `document.body.innerText`, inspected as many as 7,000 text nodes with layout visibility checks, and repeatedly ran broad heading/container discovery. On the authenticated LinkedIn DOM this became effectively quadratic and the top-frame execution itself exceeded the popup timeout.
2. Frame orchestration treated each multi-frame execution as one timeout barrier. A stalled frame could therefore erase already-usable frame results. The scanner now invokes frames independently, accepts a valid top frame immediately, and retains explicit per-frame timeout/error records.
3. The first bounded implementation preferred `textContent` on the public Dior description container. LinkedIn concatenated adjacent block/list text in that representation, so the readability gate rejected the otherwise correct candidate. The direct candidate now prefers rendered `innerText` while retaining strict caps and contamination checks.
4. The backend active-detail validator recognised the legacy `jobs-view` route label but not the new canonical `direct_job` label. The backend, content, API client, and background route contract now agree on `direct_job`.

The prior contradictory diagnostics occurred because “extractor called” was recorded before the expensive DOM work. That work never completed, so the async listener produced no terminal response; the popup timeout then populated empty/default route and fallback fields. Request IDs, listener initialisation, readiness, response serialisation, channel closure, per-frame timing, popup receipt, frontend validation, and terminal status are now recorded separately.

## Implemented solution

- Classify `/jobs/view/<numeric-id>/`, including query strings and trailing slashes, as `direct_job` with `isDirectJobView: true` and `directJobOpenRequired: false`.
- Use a bounded direct-route fast path over known semantic containers and a capped About-the-job anchor search; do not scan the whole page body or thousands of arbitrary nodes.
- Try immediately, then use bounded readiness polling/observation; cancel with `ACTIVE_JOB_CHANGED` if navigation or the route job ID changes.
- Return exactly one structured terminal response per request, including listener/channel lifecycle and timing diagnostics.
- Extract the top frame first and accept it immediately when valid; probe remaining frames independently only when necessary.
- Preserve current-job ID, visibility, identity, readability, and contamination validation. Recruiter cards, messaging overlays, recommendations, footer content, and stale selected jobs remain rejected.
- On a valid direct route, never offer `open_full_job_page`; manual paste remains the final zero-charge fallback.
- Accept the canonical `direct_job` route at the backend boundary.

## Files changed

- `src/content/currentJobScan.js`
- `src/popup/popup.js`
- `src/background/index.js`
- `src/lib/apiClient.js`
- `src/lib/buildInfo.js`
- `api/analyze-job.js`
- `scripts/check-safe-current-job-scan.js`
- `scripts/check-production-extractor-routing.js`
- `scripts/check-scan-payload-validation.js`
- `scripts/build-extension-private.js`
- `scripts/validate-extension-package.js`
- `manifest.json`
- `manifest.private-test.json`
- `package.json`
- `package-lock.json`

## Regression coverage

The focused fixtures now cover:

- the supplied Christian Dior direct-page structure and exact identity;
- direct-route classification and job-ID binding;
- rendered About-the-job extraction, including the public `textContent` concatenation case;
- delayed description insertion and bounded readiness;
- navigation cancellation;
- async listener response, closed channel, and terminal lifecycle;
- valid top-frame selection with a non-responding sibling frame;
- zero-response fail-closed aggregation;
- stale/mismatched selected job rejection;
- recruiter, messaging, recommendations, and footer contamination;
- direct-page paste fallback and genuine search-route open-page fallback;
- repeated-scan/backend-call idempotency through the existing cache, settlement, race, and message-boundary suites.

## Automated verification

Final commands and outcomes:

- `npm test` — PASS, including 16 production extraction-routing fixtures and all scanner, provider, validation, cache, timeout, grounding/refund, race, history, auth, and message-boundary suites.
- `ROLESIFT_DISPOSABLE_DB=1 ROLESIFT_REPLAY_ADMIN_DB_URL=postgresql://127.0.0.1:55432/postgres PSQL_BIN=/opt/homebrew/opt/postgresql@17/bin/psql npm run verify:supabase:local-postgres` — PASS: 49 migrations, function signatures, atomic settlement/replay/idempotency, beta-credit lifecycle/concurrency, and two-user RLS.
- `npm run build:vercel` — PASS.
- `node scripts/validate-extension-package.js dist/release-acceptance/rolesift-0.1.33-extracted-20260717-final` — PASS.
- `diff -qr dist/release-acceptance/rolesift-0.1.33-extracted-20260717-final dist/rolesift-private-test` — PASS, no differences.
- `shasum -a 256 dist/rolesift-0.1.33-chrome-web-store.zip` — `f58896fde8e6facdccab7bff856f543ca40f4f6459ba728d438e1357e759e41c`.
- `git diff --check` — PASS.

## Exact-package browser verification

Official Chrome for Testing `150.0.7871.124` loaded only the exact extracted 0.1.33 directory in the fresh disposable profile `/tmp/rolesift-acceptance-0.1.33-final-profile`. The LinkedIn host permission was granted through a trusted user click.

The live public Dior route returned:

| Field | Result |
|---|---|
| URL/job ID | `https://www.linkedin.com/jobs/view/4433337420/` / `4433337420` |
| Title | Sales Internship, London UK (Full-time, Summer Seasonal) |
| Company | Christian Dior Couture |
| Location | London, England, United Kingdom |
| Description | 2,010 characters |
| Extraction | accepted, `user_initiated_expanded_dom` |
| Top-frame responses | 1 |
| Top-frame timeout | false |
| All-frame fallback | not attempted |
| Direct-page open required | false |
| Backend call during extraction proof | not attempted |
| Credit reservation during extraction proof | not reached |

The public guest page omits the authenticated screenshot's `(On-site)` suffix. The deterministic high-fidelity fixture derived from the supplied authenticated layout verifies the full visible location `London, England, United Kingdom (On-site)` and the same title, company, job ID, and About-the-job containment rules.

A later clean recheck through the exact installed popup's real `chrome.scripting.executeScript` frame function reproduced the same identity and 2,010-character description in 42 ms. It returned request ID `acceptance_recheck_0_1_33`, terminal status `success`, route `direct_job`, `directJobOpenRequired: false`, and no backend/credit attempt. The popup and page console/error checks were empty.

A ten-run exact-package stress recheck then passed 10/10. Every request had a distinct ID, terminal status `success`, job ID `4433337420`, 2,010 description characters, route `direct_job`, `directJobOpenRequired: false`, and `backendCallAttempted: false`. Per-run extraction time was 10–76 ms; no run timed out or entered the all-frame fallback.

Evidence: [exact 0.1.33 Dior extraction](release-acceptance-0.1.33-evidence/screenshots/christian-dior-exact-package-0.1.33.png).

## Success-criteria evidence matrix

| # | Required outcome | Status | Authoritative evidence |
|---:|---|---|---|
| 1 | Clicking Scan returns the supplied active job | PENDING STATEFUL RUN | The exact installed package returns the job through the real extraction boundary, but the authenticated Scan-button flow cannot proceed with a zero balance. |
| 2 | Correct title, company, location, and complete visible description | PASS | Live public exact-package result: exact title/company/job ID, public location, 2,010 characters. Authenticated Dior fixture: exact screenshot location including `(On-site)` and complete fixture About-the-job text. |
| 3 | No navigation, recruiter, messaging, recommendation, footer, or stale-job contamination | PASS | Dior fixture includes these distractors and asserts exact description equality; existing adversarial fixtures remain green. |
| 4 | Extracted job ID equals current URL ID | PASS | Live exact-package expected/selected ID: `4433337420` / `4433337420`. |
| 5 | Frontend receives an extraction response without timeout | PASS | One top-frame response; `topFrameExtractionTimedOut: false`; all-frame fallback not attempted. |
| 6 | Backend scan called exactly once | PENDING STATEFUL RUN | Extraction-only proof intentionally stops before the backend. Existing deterministic idempotency tests pass. |
| 7 | Correct reservation and settlement/refund | PENDING STATEFUL RUN | Disposable PostgreSQL lifecycle/concurrency suites pass; the live Dior ledger slice cannot start at zero credits. |
| 8 | Result renders in the extension | PENDING STATEFUL RUN | Rendering suites pass; no live Dior result exists yet. |
| 9 | History saved once where appropriate | PENDING STATEFUL RUN | History/cache/idempotency suites pass; no live Dior result exists yet. |
| 10 | Direct page never says to open the full job page | PASS | Direct route resolves to `direct_job` with `directJobOpenRequired: false`; missing-description fixture selects paste instead. |
| 11 | Manual paste is only the final fallback | PASS | Automatic, bounded readiness, provider fallback, route-aware navigation, and paste ordering are asserted in the safe-current-job suite. |
| 12 | Existing supported job boards are not regressed | PASS | Full `npm test`, 16 production routing fixtures, universal extraction, and LinkedIn snapshot replay pass. |
| 13 | Debug state reflects the actual lifecycle | PASS | Exact-package output records package identity, request/frame outcome, timeout/fallback state, and backend/credit boundary accurately; listener/channel regression assertions pass. |

This matrix deliberately distinguishes deterministic coverage from the missing live stateful evidence. Criteria 1 and 6–9 remain open until the authorised isolated scan succeeds.

## Isolated deployment

The fixed backend is deployed to the approved acceptance project:

- Supabase: `asxncwewmytkxmrstpwb`
- Vercel project: `rolesift-acceptance` / `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`
- deployment: `dpl_EQqhv8TsDMF5BxxNsB5KtQa9hxQP`
- immutable URL: `https://rolesift-acceptance-9juczq86v-sebcolliedog-4120s-projects.vercel.app`
- alias: `https://rolecheck-seven.vercel.app`

Both deployment URLs returned HTTP 200 from `/api/supabase-config` with the exact isolated project ref. The extension-origin CORS preflight returned HTTP 204 and allowed the scanner/request headers.

Production Supabase `yukuwenauwvijvzvxcsd` was never queried or mutated. One local environment audit encountered that ref and hard-aborted before any network fetch or query. No production credential or user data was used.

## Stateful acceptance blocker and ledger reconciliation

The isolated authoritative `/api/account-status` response for User A reports:

- plan: Invite Access / beta;
- account/profile ready: true;
- allowed scan types: Quick and Profile Match;
- Quick cost: 2 credits;
- credits remaining: 0;
- Dior result rows: 0.

The isolated ledger audit found exactly the previously approved single `+8 admin_test_credit_grant` and no second grant. Across the full User A ledger:

| Check | Result |
|---|---:|
| Reservations | 12 |
| Completed scans | 8 |
| Refunds | 4 |
| Saved results | 8 |
| Unmatched reservations | 0 |
| Completion/result mismatches | 0 |
| Dior results | 0 |
| Authoritative credits remaining | 0 |

Therefore the required stateful Dior success path cannot currently reserve its 2-credit cost. Running it now would correctly stop for insufficient credits and would not prove backend invocation, saved result, or history success. Inserting another grant without explicit approval would violate the one-grant acceptance constraint.

For this audit, a temporary token-protected preview route was deployed only to the acceptance Vercel project and hard-refused every Supabase ref except `asxncwewmytkxmrstpwb`. The disposable User A session was revoked, both temporary preview deployments were deleted, and the route was removed from the worktree. The production acceptance deployment never contained it.

## Remaining acceptance action

After explicit approval of a new isolated allocation of at least 2 credits for User A, run the exact installed 0.1.33 package once on job `4433337420`, then reconcile exactly one reservation, exactly one completion or refund, the result row, popup rendering, saved history, and final balance.

Until that stateful proof is complete, do not label 0.1.33 fully release-accepted. The scanner defect itself is fixed and demonstrated; the remaining blocker is only the isolated account's zero balance.
