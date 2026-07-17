# RoleSift 0.1.29 release acceptance — 2026-07-16

## Status

0.1.29 is the current immutable release candidate, but it is **not release-accepted**. The exact ZIP was re-hashed, freshly extracted, loaded into official Chrome for Testing with a disposable profile, and exercised against the redeployed isolated Vercel/Supabase stack. Login/profile, insufficient credits, ten public LinkedIn direct-job pages, manual success, debit, forced failure/refund, retry, history, and logout all have exact-package UI and isolated-ledger evidence.

Release acceptance fails because fresh LinkedIn direct-job extraction fails closed on the first round for Broadview, JSM, MJKDA, and Jahnel, and scanner-debug mode adds a request header omitted from the API CORS allow-list, leaving the UI in a misleading pending state without a POST or reservation. A complete first round therefore does not exist, so three consecutive complete rounds cannot be claimed. Production Supabase `yukuwenauwvijvzvxcsd` was never accessed or modified; every database query and mutation was confined to isolated Supabase `asxncwewmytkxmrstpwb`, and every deployment was confined to Vercel project `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`.

## Defect fixed in this candidate

The live Canonical public LinkedIn URL used a slugged direct-job path ending in the numeric job ID rather than `/jobs/view/<digits>`. 0.1.28 therefore classified it as a jobs-view route without a current job ID and refused to enter the bounded public-guest extractor. After route repair, the page also exposed LinkedIn's stale `aria-hidden="true"` on a visibly rendered main ancestor while its hidden sign-in modal had zero size and `visibility:hidden`. The generic ancestor-hidden check rejected otherwise visible, positive-geometry job content.

0.1.29 extracts a final numeric ID from both numeric and slugged LinkedIn direct-job path segments. Its public-guest-only visibility check still rejects nodes that are hidden, `aria-hidden` themselves, zero-sized, `display:none`, or `visibility:hidden`, while accepting positive-geometry visible job nodes beneath LinkedIn's stale ancestor attribute. The bounded public top-card location parser also accepts the exact global-region label `APJ`. A sanitized fixture covers the slugged route, stale ancestor state, exact source URL, current job ID, `APJ`, and no-backend boundary.

## Automated verification

- `npm test`: pass, including the new slugged public LinkedIn regression.
- Production extractor routing: pass, 16 fixtures.
- `npm run smoke`: pass, 63/63.
- `npm run env:audit`: 21 pass, 2 existing warnings, 0 failures. No secret values were printed.
- Disposable Postgres acceptance suite: pass across settlement/concurrency, all 49 migrations, beta-credit compatibility, ledger lifecycle/concurrency, and two-user RLS negatives. The replay database was dropped.
- ZIP decompression integrity: pass.
- Extracted-package reference validator: pass against the fresh extracted directory.
- Build-directory versus extracted-directory recursive diff: clean.

## Exact package identity

- Version: `0.1.29`
- ZIP: `dist/rolesift-0.1.29-chrome-web-store.zip`
- Extracted directory: `dist/release-acceptance/rolesift-0.1.29-extracted-20260716T224138Z`
- ZIP SHA-256: `b0aad7e57e30570705da09e29a443016e45754138668b22664b18d8ecc1cc20a`
- Extracted `manifest.json` SHA-256: `87f0e2f7b3f0fe84d213629806f03205a2685eca61b1523a4263da78e88a35ca`
- Extracted `src/lib/buildInfo.js` SHA-256: `3f66a9904931a5e485a333ab8c70fc1a44269c7ebb78b78576baebef9367fc1b`
- Extracted inventory SHA-256: `c878778e94e844763fd76c10a98d26a4e4599aa9b36e66d6df3dfbdb1c2a670b`
- ZIP size: `13,812,234` bytes
- File count: `76`
- Build ID: `private-20260716T224125`
- Build timestamp: `2026-07-16T22:41:25.691Z`
- Popup bundle: `popup-debug-v20`

The inventory digest is the SHA-256 of the lexically sorted list of every extracted file's relative path and SHA-256.

## Immutable extracted-source live diagnostics

These checks injected only scanner files from the immutable extracted 0.1.29 directory into already-open public page states in disposable Chrome. They did not install 0.1.29, press a scan control, call the backend, reserve credits, or create history. Every row recorded `backendCallAttempted:false`, `creditReservationReached:false`, and cost 0.

| Page/provider | Extracted identity | Description |
|---|---|---:|
| JSM Consulting, LinkedIn numeric direct URL | `Software Developer`; `JSM Consulting Inc.`; `Albany, NY`; exact URL | 817 chars |
| Canonical, LinkedIn slugged direct URL | `Graduate Software Engineer, Open Source and Linux, Canonical Ubuntu`; `Canonical`; `APJ`; exact slugged URL | 7,227 chars |
| Quantcast, Lever | `Software Engineer`; `Quantcast`; `London`; exact URL | 3,136 chars |
| Diligent, Greenhouse | `Software Engineer (NodeJS, Typescript)`; `Diligent Corporation`; `London, England, United Kingdom`; exact URL | 7,280 chars |
| ALTEN, SmartRecruiters | `Linux Software Engineer`; `ALTEN`; `London, United Kingdom`; exact URL | 1,691 chars |
| Notion, Ashby | `Software Engineer, New Grad`; `Notion`; `San Francisco, California, United States`; exact URL | 7,358 chars |
| Edenred/PPS UK, Workday | `Software Engineer`; `PPS UK`; `United Kingdom - London - Paddington (PPS), United Kingdom`; exact URL | 3,938 chars |
| Wolt, Greenhouse | `Software Engineer`; `Wolt - English`; `London, United Kingdom`; exact URL | 2,695 chars |
| TodayTix Group, Lever | `Software Engineer`; `TodayTix Group`; `London, UK`; exact URL | 9,909 chars |
| Experian, SmartRecruiters | `Software Engineer`; `Experian`; `Boulevard "Tsarigradsko shose" 86, Sofia, Bulgaria`; exact URL | 4,957 chars |
| Jane Street, Greenhouse | `Software Engineer`; `Jane Street`; `London, England, United Kingdom`; exact URL | 2,066 chars |
| Ashby, Ashby | `Staff Platform Engineer - EU`; `Ashby`; `European Union`; exact URL | 17,891 chars |

No raw job description, account credential, cookie, token, or CV content was recorded.

## Fail-closed and rate-limit boundary

The extracted 0.1.29 sources returned `LOW_CONFIDENCE_EXTRACTION` for an expired Monaco Ashby job, an expired Axle Ashby shell, and an Octopus Lever 404, all before backend or credit activity.

While expanding LinkedIn coverage, one new public Canonical page loaded successfully. Subsequent direct LinkedIn requests returned HTTP 429. Further LinkedIn navigation stopped immediately; no retry, access-control bypass, CAPTCHA handling, or account change was attempted. The rate limit currently prevents safe expansion beyond the two loaded public LinkedIn pages.

## Pre-install coverage and acceptance boundary

Current-candidate extracted-source diagnostics cover two LinkedIn individual-job layouts and ten valid generic pages across Lever, Greenhouse, SmartRecruiters, Ashby, and Workday. Exact installed-extension headed-Chrome coverage for 0.1.29 remains zero. Source injection diagnostics and prior-version backend scans do not satisfy exact-package acceptance.

The remaining target is eight additional LinkedIn pages once the public rate limit clears, then three consecutive complete rounds through the exact installed 0.1.29 package. Backend-reaching cases must cover login/profile, scan success, manual paste, credit deduction, insufficient credits, failure/refund, history, and logout with isolated-ledger reconciliation.

## Pre-approval deployment and ledger boundary

- The isolated acceptance alias still points at deployment `dpl_GNec38QW622v3iwabycvitpj9D1i` from 0.1.25.
- No 0.1.29 Vercel deployment exists.
- No 0.1.29 request, debit, completion, refund, or saved-result row exists.
- User A's remaining two acceptance credits were preserved.
- No administrative credit grant occurred.
- Production data was not accessed or changed.

## Authorization recorded at that stage

Completion now requires renewed explicit approval to deploy 0.1.29 only to the isolated acceptance Vercel project and launch official Chrome for Testing with a fresh disposable profile loading this exact extracted directory. Any acceptance-only credit grant needed after User A's remaining scan requires separate explicit authority.

## Historical post-approval execution attempt

The user explicitly approved the isolated 0.1.29 deployment and fresh official Chrome-for-Testing launch. Before deployment, the linked local identity and live Vercel lookup both confirmed `rolesift-acceptance`, project `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`, team `team_moa2iiESFooaXyk0qqsig6hO`, and prior production deployment `dpl_GNec38QW622v3iwabycvitpj9D1i`. The acceptance proxy at `127.0.0.1:17891` also returned the expected unauthenticated `401` from the isolated `/api/account-status` route.

The platform automatic approval reviewer then rejected both the Vercel deployment action and the fresh headed Chrome launch because the accumulated task context exceeded its review window. Both rejections occurred before creating a deployment or browser process and explicitly prohibited retrying or using an indirect workaround in this task. The isolated alias therefore remains on the prior deployment, the exact 0.1.29 package remains uninstalled, and no backend or ledger state changed. The reviewer instructs continuing these approval-gated actions in a new task or after clearing earlier task history.

A subsequent read-only audit confirmed that atomic boundary: Vercel still lists `dpl_GNec38QW622v3iwabycvitpj9D1i` as the newest `rolesift-acceptance` deployment, no Chrome DevTools endpoint is listening on the proposed fresh port `9237`, and `/tmp/rolesift-acceptance-0.1.29-profile-20260716T2248` does not exist.

## 2026-07-17 isolated continuation

The acceptance work resumed in a new task with the requested authority. The immutable ZIP still hashes to `b0aad7e57e30570705da09e29a443016e45754138668b22664b18d8ecc1cc20a`. It was freshly extracted to `/tmp/rolesift-acceptance-0.1.29-extracted-20260717`; the extracted manifest reports Manifest V3 and version `0.1.29`.

The local Supabase CLI link was verified before every database phase as exactly `asxncwewmytkxmrstpwb`. The production Supabase reference `yukuwenauwvijvzvxcsd` was never queried or used. The local `.env.local` points at production and was deliberately not sourced.

### Isolated production deployment

- Vercel project: `rolesift-acceptance` / `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`.
- New production deployment: `dpl_CccAMGyFfcuYyP1EbwM2thxq5KmJ`.
- Deployment URL: `rolesift-acceptance-6eh4lmkpv-sebcolliedog-4120s-projects.vercel.app`.
- Production alias: `rolecheck-seven.vercel.app`.
- State: `READY`.
- Post-deploy `/api/supabase-config`: HTTP 200 and exact isolated ref `asxncwewmytkxmrstpwb`.
- Post-deploy `/api/account-status`: expected HTTP 401 while logged out.
- Vercel runtime-error query after acceptance activity: no runtime error clusters. The deployment emitted no 5xx responses in the reviewed window.

### Exact installed package and browser

Official Chrome for Testing `150.0.7871.124` launched headed with a new disposable profile at `/tmp/rolesift-acceptance-0.1.29-profile-20260717T1130`. Chrome loaded only the freshly extracted directory above for RoleSift. `chrome://extensions` proved:

- RoleSift enabled;
- version `0.1.29`;
- source `Unpacked extension`;
- loaded from `/private/tmp/rolesift-acceptance-0.1.29-extracted-20260717` (the macOS-resolved form of `/tmp/...`).

The browser acceptance proxy mapped only `rolesift.com` and `www.rolesift.com` to the isolated Vercel alias. It did not map or proxy Supabase.

### Isolated account baseline

User A was authenticated from the acceptance credential vault and completed the website-to-extension exchange. The exact 0.1.29 side panel showed `Invite Access`, an existing complete profile, and `2 / 8` effective credits. The isolated database independently showed one `profiles` row, one `job_fit_profiles` row, three pre-existing saved results, twelve pre-existing ledger events, and two effective credits. Users B and C each had zero effective credits. No administrative credit grant occurred.

### Exact-package scenario results

| Scenario | Status | Evidence |
|---|---|---|
| Login and profile | PASS | User A authenticated on the isolated site, linked the exact extension, and the side panel displayed the existing complete Alex profile/account state. Isolated DB: one profile plus one job-fit profile. |
| Insufficient credits | PASS | With `2 / 8`, the default five-credit Plus option rendered `Scan this job — 5 credits` disabled. The isolated ledger remained at twelve events. |
| Known LinkedIn direct job | PASS, cached/no-cost | Exact 0.1.29, after Chrome's explicit `www.linkedin.com` permission grant, returned the prior JSM result with exact `Software Developer`, `JSM Consulting Inc.`, and `Albany, NY`. It was explicitly labelled cached. No debit, completion, refund, or result row was added. |
| Fresh LinkedIn Broadview slugged URL | FAIL CLOSED / COVERAGE BLOCKER | Exact-package diagnostic found the correct job ID, title, company, current container, and 3,618 visible container characters, but bounded extraction stopped at 61 characters and returned `LINKEDIN_ABOUT_JOB_VALIDATION_FAILED`; `backendCallAllowed:false`. |
| Fresh LinkedIn JSM slugged URL | FAIL CLOSED / COVERAGE BLOCKER | Correct ID/title/company and 650 active-panel characters were found, but validation rejected weak role-spec evidence before backend or credit activity. |
| Fresh LinkedIn MJKDA slugged URL | FAIL CLOSED / COVERAGE BLOCKER | The visible page showed the correct title/company/job card, but the exact-package diagnostic returned `active-detail-container-missing`; no backend or credit activity. |
| Fresh LinkedIn Health Research numeric URL | PASS | With scanner debug disabled, exact 0.1.29 extracted 3,314 characters, preserved `Software Engineer/Developer`, `Health Research, Inc.`, and `Albany, NY`, returned a saved 40/100 Quick Check, and reconciled one debit/completion/result. |
| Additional LinkedIn breadth | MIXED / DEFECT CONFIRMATION | NYS Comptroller (4,410 chars), Sligo (854), Navarro (3,684), and Accenture (10,700) extracted the active job and then reproduced the scanner-debug CORS pending state with no ledger rows. Jahnel failed closed as `LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE` with `frame-access-or-frame-extraction-unavailable`. |
| Manual paste and scan success | PASS | A 2,009-character synthetic graduate-software role produced a saved 55/100 Quick Check for `Graduate Software Engineer` at `Northstar Digital Ltd`. |
| Credit deduction | PASS | Effective User A balance changed `2 -> 0`; exactly one `-2` lifetime reservation and one linked zero-delta `scan_completed` event were created. |
| Saved history | PASS | The isolated dashboard immediately showed the new Northstar result first, followed by the three baseline rows. Isolated DB result count changed `3 -> 4`. |
| Logout | PASS | The exact side panel changed to `Signed out` and displayed `Logged out.` No ledger state changed. |
| Failure and refund | PASS | An isolated, no-alias preview of the same backend used an intentionally invalid runtime AI credential. Exact 0.1.29 created one `-2` grant-bucket reservation, returned a configuration-safe UI error, created one linked `+2` refund with `refund:OPENAI_AUTH_FAILED`, saved no result, and kept the effective balance at 6. |
| Retry after refund | PASS | After restoring the proxy to the normal acceptance alias, the identical synthetic role succeeded: one new `-2` grant-bucket reservation, one linked completion, one saved result, and balance `6 -> 4`. |
| Three consecutive complete exact-package rounds | FAIL / NOT ACHIEVABLE | Broadview, fresh JSM, MJKDA, and Jahnel fail closed in the first exact-package LinkedIn round. Repeating an already-failed or cached page cannot turn that round into a complete pass, so rounds two and three were not represented as complete. |

No raw job description, CV, credential, cookie, token, or secret was written to this report.

### Exact 0.1.29 ledger reconciliation

The successful manual scan is fully one-to-one in isolated Supabase:

| Field | Value |
|---|---|
| Request ID | `popup_mrou0qt7_dacglo` |
| Reservation event | `9fa26c7d-6e34-4b90-ab4f-2a70367eb368` |
| Reservation delta/window | `-2`, `lifetime` |
| Terminal event | `b2f8b6ac-7d39-4ede-b693-8080675dcb13` |
| Terminal type/delta | `scan_completed`, `0` |
| Terminal link | `related_event_id` equals the reservation event |
| Saved result | `f7b832f6-9826-47a9-9d8e-375558866af5` |
| Result reservation link | `reservation_event_id` equals the reservation event |
| Source mode/domain | `manual_paste`, `example.com` |
| Credits charged | `2` |
| User A effective balance | `2 -> 0` |

The reconciliation query returned one terminal event and one saved result for the one new reservation. There are no orphan or duplicate terminal rows in this 0.1.29 acceptance slice.

### Scanner-debug CORS defect

Two manual-scan attempts with the built-in scanner debug enabled returned the client's `SCAN_STATUS_PENDING` transport state. Vercel runtime logs proved that each attempt reached only `OPTIONS /api/analyze-job` with HTTP 204; no POST followed. Health Research, NYS Comptroller, Sligo, Navarro, and Accenture later reproduced the same pending state after successful current-job extraction. The isolated ledger remained unchanged for every debug-on attempt.

The exact client adds request header `X-RoleSift-Debug-Scanner` when scanner debug is enabled, while `api/analyze-job.js` allows `Content-Type, Authorization, X-RoleSift-Debug-Token, X-RoleSift-Request-Id` and omits `X-RoleSift-Debug-Scanner`. Disabling scanner debug immediately allowed the same manual input to POST, complete, save, and reconcile. This is a reproducible 0.1.29 defect; the pending-state copy is also misleading because no backend POST or reservation existed.

### Approved isolated grant and deterministic refund verification

The user separately approved exactly one `+8` `admin_test_credit_grant` for User A in isolated Supabase `asxncwewmytkxmrstpwb`. Before the insert, `supabase/.temp/project-ref` was rechecked as that exact ref. Event `faf8e737-8573-4533-bab1-d6d9d20bda19` was inserted with source `release_acceptance_0.1.29_20260717_user_a_plus8`; allocation metadata is `plan_credits_delta=0`, `grant_credits_delta=8`, `credit_window=null`. The resulting effective balance was 8 and the exact side panel displayed `8 / 16`. No other grant was inserted.

An initial prompt-based failure fixture was deliberately attempted through the normal deployment but safely produced a valid 55/100 result instead of failing. It is retained as acceptance evidence and fully reconciled rather than discarded. It used request `popup_mrov2maf_fakerp`, reservation `994fd0af-f91b-42cd-8a8f-e9b9e237f749`, completion `8061d05a-15ac-4a87-8418-604fbf727a82`, and result `19302889-15de-4025-9841-a1d09e3a5bd6`; balance changed `8 -> 6`.

To make the refund case deterministic without changing the production alias or persistent Vercel environment, preview deployment `dpl_4sX1ezk278MMMDHTsmK2dSeYvkzk` was created in the same isolated project with `--skip-domain`. It inherited the project's Preview variables, `/api/supabase-config` independently returned isolated ref `asxncwewmytkxmrstpwb`, and only that deployment's runtime `OPENAI_API_KEY` was overridden with an intentional invalid value. The preview had no alias. The local acceptance proxy was temporarily pointed at its immutable URL, then restored to `rolecheck-seven.vercel.app`. A live Vercel inspection after restoration confirmed that alias still pointed to ready production deployment `dpl_CccAMGyFfcuYyP1EbwM2thxq5KmJ`.

The exact extension submitted a new 1,469-character synthetic Quick Check. It displayed `RoleSift analysis is temporarily unavailable` and identified a backend configuration issue. Request `popup_mrovkb2x_1gxkf4` created reservation `0fbdb043-3d24-4d67-83e5-d72be1de9a06` (`-2`, grant bucket) and linked refund `df3c4c1d-92cd-480c-85c8-17fc259cadbe` (`+2`, grant bucket, `refund:OPENAI_AUTH_FAILED`). No result references the reservation and effective balance stayed at 6. Preview runtime logs correlate the same request with POST `/api/analyze-job`, provider 401, `OPENAI_AUTH_FAILED`, and HTTP 502; bounded logs contain lengths and status metadata only, not raw CV or job text.

After the proxy was restored to the normal alias, the same fixture retried successfully as 68/100. Request `popup_mrovogmm_3we6z2` created reservation `ca5b914d-6fcb-4cb0-ac78-1c0bef810171`, completion `6fd72a81-e93b-4de7-8abc-55768132a6d0`, and result `e63ff1a8-9490-41e1-b0f8-dcfcfe2c7198`; balance changed `6 -> 4`.

Evidence:

- [refund fixture before submit](release-acceptance-0.1.29-evidence/screenshots/forced-refund-before-submit-0.1.29.png)
- [successful retry](release-acceptance-0.1.29-evidence/screenshots/forced-refund-retry-success-0.1.29.png)
- [fresh LinkedIn debug/CORS state](release-acceptance-0.1.29-evidence/screenshots/linkedin-health-research-debug-cors-0.1.29.png)
- [fresh LinkedIn saved result](release-acceptance-0.1.29-evidence/screenshots/linkedin-health-research-success-0.1.29.png)
- [final dashboard/history](release-acceptance-0.1.29-evidence/screenshots/final-dashboard-history-0.1.29.png)

### Final exact-package ledger reconciliation

The final reconciliation joined each debit to terminal events by `related_event_id` and to results by `reservation_event_id`:

| Request | Reservation | Bucket delta | Terminal | Saved result |
|---|---|---:|---|---|
| `popup_mrou0qt7_dacglo` | `9fa26c7d-6e34-4b90-ab4f-2a70367eb368` | plan `-2` | one `scan_completed` | `f7b832f6-9826-47a9-9d8e-375558866af5` |
| `popup_mrov2maf_fakerp` | `994fd0af-f91b-42cd-8a8f-e9b9e237f749` | grant `-2` | one `scan_completed` | `19302889-15de-4025-9841-a1d09e3a5bd6` |
| `popup_mrovkb2x_1gxkf4` | `0fbdb043-3d24-4d67-83e5-d72be1de9a06` | grant `-2` | one `scan_credit_refund`, grant `+2` | none |
| `popup_mrovogmm_3we6z2` | `ca5b914d-6fcb-4cb0-ac78-1c0bef810171` | grant `-2` | one `scan_completed` | `e63ff1a8-9490-41e1-b0f8-dcfcfe2c7198` |
| `popup_mrow1g2t_hkah5a` | `fea8027c-8859-4411-8645-d001321ccccf` | grant `-2` | one `scan_completed` | `43f278f2-85a5-444d-bce6-ba8b894da788` |

Every reservation has exactly one terminal event. Each completion has exactly one saved result; the refund has none. There are no duplicate or orphan terminal rows in the exact 0.1.29 slice. The final isolated database contains 7 saved results, exactly one approved `+8` grant row, and 2 effective credits. The dashboard independently shows 7 scans, the Health Research result first, and `2 / 16` credits. A final error-level scan of production deployment `dpl_CccAMGyFfcuYyP1EbwM2thxq5KmJ` over the acceptance window returned no error logs.

### Exact installed LinkedIn breadth

Ten public direct-job pages were exercised through the installed immutable package in the fresh Chrome-for-Testing profile:

| Page | Exact-package outcome | Ledger impact |
|---|---|---|
| JSM numeric `4398370231` | Correct cached result | none |
| Broadview `4428180361` | `LINKEDIN_ABOUT_JOB_VALIDATION_FAILED` after only 61 bounded chars | none |
| JSM slugged `4437729796` | Weak role-spec evidence rejected | none |
| MJKDA `4438360217` | `active-detail-container-missing` | none |
| Health Research `4438456829` | 3,314 chars; correct identity; 40/100 saved result after debug-off retry | one debit, completion, result |
| NYS Comptroller `4437583331` | 4,410 chars; debug-on CORS pending | none |
| Jahnel `4369944424` | `LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE`; frame access/extraction unavailable | none |
| Sligo `4440248066` | 854 chars; debug-on CORS pending | none |
| Navarro `4384074382` | 3,684 chars; debug-on CORS pending | none |
| Accenture `4439147688` | 10,700 chars; debug-on CORS pending | none |

All six additional pages loaded without HTTP 429. After the Health Research completion, a linked-database count proved that the four later debug-on pending cases plus the Jahnel fail-closed case created zero ledger events. This completes the requested ten-page breadth, but it does not repair the failing pages or constitute a complete passing round.

### Final decision

0.1.29 is **not release-accepted**. All stateful scenarios and all ten exact-package LinkedIn breadth pages now have terminal evidence, including the approved grant, deterministic refund, clean retry, and one fresh LinkedIn success. The release remains rejected because four current LinkedIn direct-job pages fail closed and scanner-debug mode is broken at CORS preflight. Those defects prevent even one complete exact-package round, so the required three consecutive complete rounds are objectively unmet rather than merely unrun.
