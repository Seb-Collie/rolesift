# RoleSift 0.1.35 direct-LinkedIn scanner acceptance — 17 July 2026

## Decision

**PASS — RoleSift 0.1.35 is fully release-accepted for the supplied Christian Dior direct LinkedIn scenario.**

The scanner returned the exact active job, invoked the isolated backend once for the stateful Dior run, charged and settled exactly 2 credits, rendered the result, saved one history row, and replayed that result from the final package without another debit. Final diagnostics remain accurate through post-response context revalidation.

The immutable accepted package is:

- ZIP: `dist/rolesift-0.1.35-chrome-web-store.zip`
- SHA-256: `9f919a289ee393b77eb5323e5e7d01beba2063aa8e64791156be603e9dd82b8f`
- manifest version: `0.1.35`
- build name: `private-test`
- build ID: `private-20260717T185744`
- build timestamp: `2026-07-17T18:57:44.886Z`
- popup bundle: `popup-debug-v24`
- extracted test directory: `dist/release-acceptance/rolesift-0.1.35-extracted-20260717-final`

The named ZIP is byte-identical to the validated packaging output. Independent extraction validation passed, and `diff -qr` found no difference between the extracted ZIP and `dist/rolesift-private-test`.

## What was fixed

The original direct-page failure had four scanner causes:

1. Broad LinkedIn DOM scans and repeated layout checks caused the top-frame extractor to exceed its timeout.
2. Multi-frame execution used one timeout barrier, allowing a stalled sibling frame to discard a usable top-frame result.
3. LinkedIn's public direct-page `textContent` concatenated adjacent blocks; the bounded candidate now prefers rendered `innerText` while retaining strict containment and contamination checks.
4. The backend did not yet accept the canonical `direct_job` route label used by the corrected extractor.

Exact-package stateful acceptance then exposed two diagnostics-only defects:

1. `debugPopupScanner` converted every omitted field to a default false/empty value, erasing earlier successful lifecycle facts.
2. Post-response context revalidation correctly re-extracted the job but overwrote the already-completed `backendScanAttempted` milestone with false.

The final implementation uses sparse debug events plus transaction-latched true milestones. Explicit initial failures remain false, while completed facts such as the trusted click, user initiation, active tab, script load, extractor call, API/backend attempt, history save, and permission/injection success cannot be erased by later revalidation in the same scan transaction.

## Exact-package browser proof

Official Chrome for Testing `150.0.7871.124` loaded only the exact extracted 0.1.35 directory in the fresh disposable profile `/private/tmp/rolesift-acceptance-0.1.35-final-profile`. LinkedIn and the acceptance alias were granted through trusted Chrome input. The scan itself was initiated once through trusted input on Chrome's visible extension side-panel target.

The final package returned:

| Field | Result |
|---|---|
| URL/job ID | `https://www.linkedin.com/jobs/view/4433337420/` / `4433337420` |
| Title | Sales Internship, London UK (Full-time, Summer Seasonal) |
| Company | Christian Dior Couture |
| Location | London, England, United Kingdom |
| Description | 2,010 characters |
| Extraction | accepted, `linkedin_active_detail_panel` |
| Confidence | high |
| Top-frame responses | 1 |
| Top-frame execution | 14 ms |
| Top-frame timeout | false |
| All-frame fallback | not attempted |
| Direct-page open required | false |
| Result | Needs Review / Possible Fit, 53/100 |
| Recommendation | Save for later |
| Credits after replay | 18/36 |

The terminal frontend diagnostics retained all required true values after the cached response and its live context revalidation: `scanButtonClicked`, `scanUserInitiated`, `activeTabAvailable`, `contentScriptLoaded`, `extractorFunctionCalled`, `titleFound`, `companyFound`, `locationFound`, `apiCallAttempted`, and `backendScanAttempted`. The description length remained 2,010.

Evidence:

- [final exact-package result and diagnostics](release-acceptance-0.1.35-evidence/screenshots/dior-cached-result-and-debug-0.1.35.png)
- [expanded private history result](release-acceptance-0.1.35-evidence/screenshots/dior-saved-history-0.1.35.png)
- [pre-replay exact-package state](release-acceptance-0.1.35-evidence/screenshots/dior-before-cache-replay-0.1.35.png)

## Isolated credit and ledger reconciliation

The user explicitly authorised one isolated `+20 admin_test_credit_grant`. It was inserted exactly once in Supabase `asxncwewmytkxmrstpwb`:

- event ID: `69d10356-df41-488f-bac9-b3febf08e3ca`
- amount: `+20`
- source: `acceptance_0_1_33_user_approved_20_20260717`
- request ID: `acceptance_grant_0_1_33_20`
- balance before the Dior scan: 20/36
- balance after the Dior Quick scan: 18/36

The original stateful Dior request settled as:

- request ID: `popup_mrp9l074_xm3ubb`
- reservation/debit event: `fc37f013-1aad-4ce0-88dc-3edfe6963cae`, `-2`
- completion event: `a6bd6580-87f7-406e-99a7-ec5d4c39f893`
- saved result: `7204165c-20e1-4f8e-97bd-0122b58d85d7`
- scan type: Quick
- result credits charged: 2
- deleted: false

Final full-ledger audit:

| Check | Result |
|---|---:|
| Approved new grant count / total | 1 / +20 |
| Credit events | 28 |
| Reservations | 13 |
| Completed scans | 9 |
| Refunds | 4 |
| Saved results | 9 |
| Dior results | 1 |
| Unmatched reservations | 0 |
| Orphan completions | 0 |
| Final credits | 18/36 |

The 0.1.34 and final 0.1.35 runs were cache replays. The audit remained at 28 events, 13 reservations, 9 completions, and one Dior result after both replays, proving no duplicate debit, completion, or history row.

The private history deep link expanded the exact Dior result, showed Christian Dior Couture, score 53, recommendation “Save for later,” source `linkedin.com`, and the full saved output. The history total remained nine scans.

## Regression verification

Final commands and outcomes:

- `npm test` — PASS, including direct-page extraction, 16 production routing fixtures, universal extraction, LinkedIn snapshot replay, validation, cache/idempotency, timeout boundaries, semantic grounding/refunds, popup race safety, site auth, history, and extension message boundaries.
- `ROLESIFT_DISPOSABLE_DB=1 ROLESIFT_REPLAY_ADMIN_DB_URL=postgresql://127.0.0.1:55432/postgres PSQL_BIN=/opt/homebrew/opt/postgresql@17/bin/psql npm run verify:supabase:local-postgres` — PASS: 49 migrations, RPC signatures, settlement/idempotency/concurrency, beta-credit compatibility, credit-ledger lifecycle, and two-user RLS.
- `npm run build:vercel` — PASS.
- `node scripts/validate-extension-package.js dist/release-acceptance/rolesift-0.1.35-extracted-20260717-final` — PASS.
- `diff -qr dist/rolesift-private-test dist/release-acceptance/rolesift-0.1.35-extracted-20260717-final` — PASS, no differences.
- `shasum -a 256 dist/rolesift-0.1.35-chrome-web-store.zip` — `9f919a289ee393b77eb5323e5e7d01beba2063aa8e64791156be603e9dd82b8f`.
- final exact-package Chrome run — PASS.
- final isolated ledger audit — PASS.

## Acceptance matrix

| # | Required outcome | Status | Evidence |
|---:|---|---|---|
| 1 | Clicking Scan returns the supplied active job | PASS | Exact final package returned Dior through the trusted side-panel scan action. |
| 2 | Correct title, company, location, and visible description | PASS | Exact identity and 2,010-character description. |
| 3 | No recruiter, messaging, recommendation, footer, or stale-job contamination | PASS | Exact live result plus adversarial deterministic fixtures. |
| 4 | Extracted job ID equals the current URL ID | PASS | `4433337420` equals `4433337420`. |
| 5 | Frontend receives a response without timeout | PASS | One top-frame response in 14 ms; no timeout or all-frame fallback. |
| 6 | Backend scan called exactly once | PASS | One original Dior request; final versions replayed the existing cache. |
| 7 | Correct reservation and settlement/refund | PASS | One `-2` reservation linked to one completion and saved result. |
| 8 | Result renders in the extension | PASS | Final exact package rendered the 53/100 cached result. |
| 9 | History saved once where appropriate | PASS | One Dior row/result; deep link expanded the full saved output. |
| 10 | Direct page never asks to open the full job page | PASS | `direct_job`, `directJobOpenRequired: false`; no loop. |
| 11 | Manual paste remains the final fallback | PASS | Automatic bounded path succeeded; fallback-order tests pass. |
| 12 | Existing supported job boards are not regressed | PASS | Complete application and routing suites pass. |
| 13 | Debug state reflects the actual lifecycle | PASS | Sparse events and latched milestones verified in regression and final live state. |

## Final isolated deployment

- Supabase: `asxncwewmytkxmrstpwb`
- Vercel project: `rolesift-acceptance` / `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`
- deployment: `dpl_33MA581TiL5wVLjfCnWY7AFa8Dzc`
- immutable URL: `https://rolesift-acceptance-7ikbi81z8-sebcolliedog-4120s-projects.vercel.app`
- alias: `https://rolecheck-seven.vercel.app`

Both deployment URLs returned HTTP 200 from `/api/supabase-config` with the exact isolated ref. The temporary stateful acceptance endpoint returned HTTP 404 on both URLs after cleanup.

No request was issued to production Supabase `yukuwenauwvijvzvxcsd`. All database reads and writes were constrained to isolated ref `asxncwewmytkxmrstpwb`.

## Cleanup

- The disposable extension and site sessions were logged out and cleared across all acceptance profiles.
- The temporary service-worker backend pins were stopped.
- The token-protected helper preview deployment was deleted.
- The temporary API route, helper script, and token file were removed.
- The final production acceptance deployment contains no helper endpoint; `/api/acceptance-stateful` returns 404.

RoleSift 0.1.33 and 0.1.34 are superseded and must not be released. The accepted artifact is the exact 0.1.35 ZIP and hash recorded above.
