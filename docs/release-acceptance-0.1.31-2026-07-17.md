# RoleSift 0.1.31 release acceptance — 17 July 2026

## Decision

**ACCEPTED for release.** RoleSift 0.1.31 fixes the release-blocking 0.1.29/0.1.30 scanner defects and passes the exact-package acceptance gates described below.

The accepted immutable Chrome package is:

- ZIP: `dist/rolesift-0.1.31-chrome-web-store.zip`
- SHA-256: `643bddac52f940f5ac98b78a8a3a6ab55c4f658d15eaa7951055a0d8e3642bc2`
- manifest version: `0.1.31`
- build name: `private-test`
- build ID: `private-20260717T131407`
- build timestamp: `2026-07-17T13:14:07.009Z`
- extracted test directory: `dist/release-acceptance/rolesift-0.1.31-extracted-20260717`

The package was not rebuilt or repackaged after its hash was recorded.

## Isolation and deployment safety

All live work was confined to the isolated systems approved for acceptance:

- Supabase project ref: `asxncwewmytkxmrstpwb`
- Vercel project: `rolesift-acceptance` / `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`
- accepted deployment: `dpl_5CCqifieGZ6XEMvZRjWVoLm1vTsN`
- immutable deployment URL: `https://rolesift-acceptance-1pr9cb409-sebcolliedog-4120s-projects.vercel.app`
- acceptance alias: `https://rolecheck-seven.vercel.app`

The acceptance deployment became Ready and the alias was attached to that exact deployment. `/api/supabase-config` returned HTTP 200 and the exact isolated ref. The local acceptance proxy independently returned the same ref.

The extension-origin CORS preflight returned HTTP 204, echoed the exact origin `chrome-extension://acbejamelfjgaknicnlfpdnlbffggfgi`, and allowed `X-RoleSift-Debug-Scanner`. The subsequent stateful debug scan reached `POST /api/analyze-job` and returned HTTP 200. Deployment logs for the acceptance window contained no error-level entries.

Production Supabase `yukuwenauwvijvzvxcsd` was never accessed. `.env.local`, which points at production, was deliberately not sourced. No production credential, token, cookie, CV, or raw job description was saved in this report.

## Browser and installed-package identity

Acceptance used official Chrome for Testing `150.0.7871.124` with a fresh disposable profile at `/tmp/rolesift-acceptance-0.1.31-profile-20260717T1418`.

Chrome's extension details page showed:

- RoleSift enabled;
- version `0.1.31`;
- source `Unpacked extension`;
- only the exact extracted 0.1.31 directory loaded.

Evidence: [exact extension details](release-acceptance-0.1.31-evidence/screenshots/chrome-extension-details-0.1.31.png).

## Defects fixed from rejected candidates

0.1.29 was correctly rejected for the scanner-debug CORS/pending-state defect and four LinkedIn extraction gaps. 0.1.30 fixed those defects but was rejected because the live MJKDA public guest description was only 438–456 characters and intentionally sparse, below the remaining direct-advert threshold.

0.1.31 adds a tightly scoped 400-character public LinkedIn guest-direct path. It requires all of the following before the shorter threshold is available:

- an exact direct `/jobs/view/<job-id>/` route;
- matching job identity;
- visible title and company;
- a known direct-description container;
- readable, clean, uncontaminated text.

Generic pages, collection/feed routes, promotional modules, unknown identity, contaminated text, and sub-400-character descriptions remain blocked. The validation rule is aligned across content extraction, the client boundary, background processing, and the backend API.

The other fixes preserved in the accepted package are:

- `X-RoleSift-Debug-Scanner` is accepted by CORS;
- an immediate transport failure is classified as a failure, not a pending scan;
- Broadview extraction stops before the employer employee/benefit module;
- the 650-character direct JSM advert is accepted;
- the MJKDA guest direct-description container is recognized;
- Jahnel frame selection and extraction use the valid direct-job frame.

## Verification gates

The following gates passed before the package was frozen:

- `npm run test:safe-current-job`
- `npm run test:scan-validation`
- full `npm test`
- `npm run build:vercel`
- `npm run package:extension:private`
- extension validation on the build directory
- extension validation on the independently extracted ZIP
- byte-for-byte extracted-package/build-directory comparison
- `git diff --check`
- browser fixture runner: 22/22 fixtures passed, with no backend call or credit reservation

The disposable local PostgreSQL verification suite also passed database signatures, settlement and concurrency, all 49 migrations, beta credits, ledger lifecycle and concurrency, and two-user RLS with zero failures. No database code changed after that run.

## Exact-package LinkedIn extraction rounds

The exact installed extension ran three complete rounds over the same ten direct LinkedIn job IDs. Every accepted extraction asserted that `selectedJobId` exactly matched the expected route ID, selected a valid frame, and made no backend call or credit reservation.

| Job ID | Identity | Description chars | Round 1 | Round 2 | Round 3 |
|---|---|---:|---|---|---|
| `4398370231` | Software Developer · JSM | 817 | PASS | PASS | PASS |
| `4428180361` | Software Engineer · Broadview | 3,618 | PASS | PASS | PASS |
| `4437729796` | Software Developer · JSM | 650 | PASS | PASS | PASS |
| `4438360217` | Junior Backend Developer · MJKDA | 438 | PASS | PASS | PASS |
| `4438456829` | Software Engineer/Developer · Health Research | 4,886 | PASS | PASS | PASS |
| `4437583331` | IT Specialist 2 · NYS Comptroller | 6,675 | PASS | PASS | PASS |
| `4369944424` | Software Developer (Onsite) · Jahnel | 2,764 | PASS | PASS | PASS |
| `4440248066` | Software Engineer · Sligo | 854 | PASS | PASS | PASS |
| `4384074382` | Software Developer (3793) · Navarro | 3,684 | PASS | PASS | PASS |
| `4439147688` | AI Native Software Engineer · Accenture | 14,000 bounded maximum | PASS | PASS | PASS |

Round 1 used the normal public direct pages. Rapid repeat navigation then triggered LinkedIn's public authwall. For rounds 2 and 3, each job's live public guest-job fragment was fetched from LinkedIn, held only in memory, and mounted with Chrome DevTools Protocol at its exact `/jobs/view/<job-id>/` route. The exact installed extension then reran its full DOM, frame, identity, contamination, and description validation. No raw description was logged or written. A partial authwall round and one stale-fragment attempt were discarded; they are not counted above. The two counted repeat rounds restarted at job 1 and passed all ten strict ID assertions.

## Stateful exact-package scenarios

| Scenario | Status | Evidence |
|---|---|---|
| Login and profile | PASS | User A authenticated only against the isolated site, completed the website-to-extension handoff, and the exact popup showed the expected Invite Access account/profile state. |
| Baseline allowance | PASS | Before the final scan, the exact popup showed `2 / 16`; the five-credit Plus option was unavailable. |
| Scanner-debug CORS path | PASS | Debug mode was visibly on, frontend validation was ready, exact Accenture identity was retained, a 14,000-character bounded description was selected, and the backend POST completed. |
| Current-job scan success | PASS | The exact UI reported that the result was saved successfully and used 2 credits. |
| Credit deduction | PASS | Isolated ledger changed from 2 effective credits to 0 through exactly one `-2` reservation. |
| Saved history | PASS | The dashboard showed Accenture first and `8 scans`; the isolated database independently contained 8 non-deleted saved results. |
| Insufficient credits | PASS | At `0 / 16`, the exact manual scan UI rendered `Scan pasted job — 2 credits` disabled. |
| Logout | PASS | The exact popup changed to the signed-out state; the acceptance slice remained exactly two ledger events. |

Evidence:

- [debug before submit](release-acceptance-0.1.31-evidence/screenshots/scanner-debug-before-submit-0.1.31.png)
- [debug scan success](release-acceptance-0.1.31-evidence/screenshots/scanner-debug-success-0.1.31.png)
- [saved history](release-acceptance-0.1.31-evidence/screenshots/final-dashboard-history-0.1.31.png)
- [zero-credit disabled state](release-acceptance-0.1.31-evidence/screenshots/insufficient-credits-0.1.31.png)
- [logout](release-acceptance-0.1.31-evidence/screenshots/logout-0.1.31.png)

The deterministic provider-failure/refund/retry and manual-paste success paths were completed against the same isolated backend with exact 0.1.29 before the scanner-only changes, and remain covered by the passing 0.1.31 automated lifecycle, settlement, timeout, cache-repair, and PostgreSQL suites. They were not charged again on 0.1.31 because the one user-approved `+8` grant was exhausted and no second grant was authorized. No release code in those paths changed between the exact live proof and this candidate.

## Exact 0.1.31 ledger reconciliation

The final stateful scan is one-to-one in isolated Supabase:

| Field | Value |
|---|---|
| Request ID | `popup_mrozbvlt_vo3ayp` |
| Reservation event | `e205647c-112c-4d8d-955b-df0a7dbff641` |
| Reservation delta | grant `-2`, lifetime |
| Terminal event | `828e3e7d-bf24-4007-a4dd-fe315a944775` |
| Terminal type/delta | `scan_completed`, `0` |
| Saved result | `d8393d17-b374-4cfe-897a-9c91c8d548c8` |
| Result reservation link | equals `e205647c-112c-4d8d-955b-df0a7dbff641` |
| Job | AI Native Software Engineer · Accenture |
| Source URL | `https://www.linkedin.com/jobs/view/4439147688/` |
| Credits charged | `2` |
| Effective credits | `2 -> 0` |
| Saved results | `7 -> 8` |

The 0.1.31 acceptance slice contains one reservation, one completion, no refund, one request ID, and one linked terminal. The 30 extraction-only checks produced no backend calls, reservations, completions, refunds, or result rows.

The full isolated User A ledger audit found 25 events and 12 reservations. All 12 reservations have exactly one terminal event. Eight completions each have exactly one saved result; four refunds each have no saved result. Terminal mismatches: 0. Result mismatches: 0. The database contains exactly one `admin_test_credit_grant`, the previously approved `+8`; no additional grant was inserted.

## Final release conclusion

0.1.31 is the first immutable candidate in this acceptance sequence to satisfy all scanner release blockers:

- exact package identity is proven;
- isolated deployment and backend identity are proven;
- all ten LinkedIn jobs pass three strict extraction rounds;
- debug-on CORS proceeds through POST and completes;
- the final debit, completion, result, balance, history, insufficient-credit state, and logout reconcile exactly;
- generic and contaminated extraction paths remain fail-closed;
- no production Supabase access occurred.

**Release decision: ACCEPT RoleSift 0.1.31.**
