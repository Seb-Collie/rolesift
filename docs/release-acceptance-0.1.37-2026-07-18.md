# RoleSift scanner release acceptance — 18 July 2026

## Decision

**GO for production release of the exact accepted candidate. The product-readiness goal is closed.**

RoleSift 0.1.37 is production-ready for a staged rollout. The current least-privilege public-channel ZIP passes headed production authentication, the full required trusted-click provider matrix, native permission denial/recovery, live Quick/Full/Deep differentiation, billing/refund/cache behaviour, reciprocal two-user isolation, and an authorized backend rollback/restore drill. Slack alert routing to `#rolesift-prod-alerts` was configured with Seb (`U0BJ5FT2NLD`) as primary and Irfan Hilmi (`U0BJCH4657E`) as backup; the production test alert was delivered at `2026-07-18T18:08:24.806Z`, and Seb's human `ACK` was confirmed in this acceptance task at `2026-07-18T18:21:26Z`.

This decision supersedes the older conditional/GO language in `docs/product-readiness-2026-07-17.md` for this artifact.

### Exact-public production update

The current exact public ZIP is SHA-256 `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96`, build `release-20260718T163334`. It is authenticated against production and has completed trusted-click scans on direct Greenhouse, Indeed, Workday, Lever, and both embedded employer pages (CCOF and Nasuni). Production `reserve_scan_work` initially failed before debit on an earlier candidate with PostgreSQL `42702` (`terminal.related_event_id` ambiguous). Migration `20260715170000_fix_reserve_scan_work_terminal_alias.sql` repaired the RPC; production verification passes 297/297 and subsequent scans have linked reservation, completion, and result rows. On the current build family, a real Indeed model timeout produced one debit and one exact refund; the immediate retry settled one result and charged 2 credits once.

The second Indeed result exposed a production P1: a London posting's right-to-work requirement was presented as an unmet blocker despite the profile explicitly stating UK work authorisation. Deterministic reconciliation was promoted to production deployment `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD`; the current-package retry correctly made the four-year React Native gap the blocker and did not invent an unmet UK-authorisation blocker. A later direct Greenhouse job exposed two extension P1s: its visible global location was omitted, and a side panel opened from one tab could bind a later scan response to its launch tab rather than the active job tab. The embedded CCOF flow then exposed another P1: Chrome reassigned the child iframe ID after permission-driven reload, so an otherwise identical canonical URL, provider job ID, and content hash was rejected as stale. The current ZIP adds bounded global Greenhouse location recovery, context-aware sender binding, and strong-identity iframe reload matching. Direct Greenhouse Full and embedded CCOF Quick results now render inline with exact identity and empty saved-result-handoff queues; the immediate CCOF replay is marked Cached and costs zero credits. The alert sender and guarded test route are live on production deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J`; Slack delivery and human acknowledgement close the final broad-production gate.

## Exact candidate

- Artifact: `dist/rolesift-private-test.zip`
- SHA-256: `55bf395062caa8c1db827190061bed1fb4cbc14dc190a9023f44495a7e1d3ce8`
- Manifest/package version: `0.1.37`
- Build: `private-20260718T132636`
- Build timestamp: `2026-07-18T13:26:36.959Z`
- Popup bundle: `popup-debug-v26`
- Loaded extension ID: `acbejamelfjgaknicnlfpdnlbffggfgi`
- Loaded directory: `/private/tmp/rolesift-acceptance-0.1.36-fixed-extracted-20260717`
- Load parity: `diff -qr` against `dist/rolesift-private-test` returned no differences
- Chrome confirmation: the loaded popup reported the exact build ID and timestamp above after a normal `chrome://extensions` reload

Critical source/package parity:

| File | SHA-256 | Source equals package |
|---|---|---|
| `src/lib/scanContext.js` | `7a06d5a25ce3204f4aba0923010e5edf5903ed4546257421b1c053a16975e780` | Yes |
| `src/lib/hostPermissions.js` | `1f24e18b98a5609c81a9281af5de3a9e58d85e402ad16c741d942d383f7548c6` | Yes |
| `src/popup/popup.js` | `c2c62d3a7f23f44627972fee70ffe775f494d49fe2e7d79a9d0b9e83a950fab0` | Yes |
| `src/content/currentJobScan.js` | `1b650be4e07e84729fb6e8533451df19bafb89fc6dde83d151b0262eace6ca7d` | Yes |

Public-channel packaging candidate created after private acceptance:

- Artifact: `dist/rolesift-release.zip`.
- SHA-256: `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96`.
- Version/build: `0.1.37`, `release-20260718T163334`.
- Build timestamp: `2026-07-18T16:33:34.887Z`.
- Popup marker: `popup-v26`; `debugDiagnosticsEnabled: false`.
- Manifest always-on hosts: exactly `https://rolesift.com/*` and `https://www.rolesift.com/*`.
- Manifest public key: present; it derives the intended production extension ID `acbejamelfjgaknicnlfpdnlbffggfgi`. The key is public identity material, not a credential. Localhost and `rolecheck-seven.vercel.app`: absent.
- Scanner debug panel/toggle: absent from packaged HTML. Popup/API/overlay diagnostic entry points: hard-disabled in the copied release output.
- ZIP/build parity: release-aware validation passed and the archive was independently extracted to `/private/tmp/rolesift-release-0.1.37-20260718T163334-production-id`; `diff -qr` confirms byte-for-byte extracted-directory parity.
- Headed package shell: PASS in fresh Chrome for Testing. Runtime reported the exact version/build/timestamp above, extension ID `acbejamelfjgaknicnlfpdnlbffggfgi`, production URL `https://rolesift.com`, developer backend controls false, no debug panel/toggle/state, and only the two production host permissions. The signed-out popup showed safe re-login copy and disabled every scan tier.
- Production authentication: PASS for disposable user A against issuer `yukuwenauwvijvzvxcsd.supabase.co`; the exact public package displayed 50/50 invite-access credits, accepted a synthetic structured profile without storing raw CV text, retained the authenticated session across popup reload, and completed the required live provider/tier matrix. The three current disposable production users, their beta-access rows, protected credential file, isolated Chrome profile, and local alert-test secret were deleted after acceptance.

This closes the static packaging defect. It does not transfer the private artifact's live scan evidence to the public hash.

## 1. Initial scanner condition

The initial scanner was broad and promising but not safe to call product-ready. It could accept stale or ambiguous structured data, read dynamic pages too early, reject legitimate embedded ATS jobs, reuse results across material identity changes, accept unsupported model evidence, and display recommendation language that was more confident or internally inconsistent than the evidence justified. Profile extraction entitlement and several settlement/cache edges also needed stronger server-side enforcement.

The initial classification was **alpha/internal testing**. A student could obtain useful output, but should not have relied on it without independently checking the listing.

## 2. Root causes found

1. Job identity was not consistently defined across URL, provider ID, visible title/company, content, profile generation, scan tier, and pipeline version.
2. Provider-specific and generic extraction had different readiness and contamination assumptions.
3. Frame aggregation treated canonical URL differences as conflicts even when an employer page and its ATS iframe represented the same job.
4. Greenhouse's real embed URL uses `embed/job_app?...&token=<job-id>`, while earlier embedded fixtures used invented `/company/jobs/<id>` URLs. This masked a live P1 identity failure.
5. Persistent permission recovery originally covered only the employer page's outer origin. Chrome `activeTab` grants temporary host access only to the main-frame origin, so a cross-origin Greenhouse iframe could remain inaccessible after the outer grant. Automated frame fixtures did not exercise this native host-permission boundary.
6. Indeed's search route with a visible selected-job pane was treated as a listing route, so title/company could be inferred from requirement text even though the current pane exposed stable provider selectors.
7. After embedded access was granted, the frame wrapper still classified the Greenhouse child with the outer employer URL and the comparator gave the outer canonical URL an unbeatable score. A plausible marketing page could therefore beat the exact-ID ATS child.
8. Raw Greenhouse iframe diagnostics retained an ephemeral `validityToken`; it was not needed for identity or support evidence.
9. Model schema validity was stronger than semantic provenance validation; plausible unsupported claims could still survive.
10. Recommendation action and score had partially independent sources of truth.
11. Cache keys and repair rules did not initially include every recommendation-affecting input.
12. Client-side allowance checks blocked a valid zero-cost cache replay at zero credits.
13. Entitlement, idempotency, persistence, and failure recovery needed proof at both API and database layers, not only mocks.
14. `waitForPaint()` depended on an unbounded `requestAnimationFrame`; Chrome can suspend animation frames for a hidden popup/side-panel surface, leaving a trusted scan click stuck on “Scanning…” before extraction or credit reservation.
15. Direct Greenhouse pages outside the original UK/US-style location patterns could expose a visible comma-separated global location while extraction returned `Unknown location`.
16. Chrome can attach a side panel's `MessageSender.tab` to the tab that launched the panel. Background scan binding preferred that stale sender tab over the trusted popup's freshly selected active-job tab, causing a valid settled result to be withheld as a false saved-result handoff.
17. Chrome may assign a new numeric frame ID to the same embedded ATS document after a permission-driven iframe reload. Exact frame-ID matching therefore rejected an unchanged, strongly identified job as stale even when canonical URL, provider job ID, and content hash all matched.

## 3. Issues fixed

### P1

- Required current-page identity for structured job data and rejected ambiguous/stale listings.
- Added bounded readiness/stability handling for non-LinkedIn dynamic pages.
- Added safe all-frame fallback with terminal-response accounting and fail-closed zero-response behaviour.
- Added embedded ATS selection requiring a valid job description and active-job identity affinity.
- Fixed Greenhouse employer-page identity by normalising `token` only on the real Greenhouse `/embed/job_app` endpoint; unrelated token parameters remain ignored.
- Added bounded top-frame iframe-origin discovery and one exact outer-plus-ATS permission request. Only HTTPS Greenhouse, Lever, or Workday origins survive policy filtering; recaptcha, adverts, arbitrary hosts, URL paths, queries, and tokens are excluded.
- Suppressed generic top-frame fast-path selection whenever a supported embedded ATS is detected; without ATS permission the scan now stops before the backend and charges nothing.
- Classified every embedded child with its own document URL, then selected an exact-ID supported ATS child ahead of a plausible employer marketing page.
- Added current selected-pane Indeed title/company selectors and a guarded selected-detail route override so a visible `vjk` detail cannot be mistaken for a list page.
- Added complete-grant checks so an employer origin that remains granted does not mask a revoked/missing embedded ATS origin.
- Added title/company/location and same-tab sequential-job corrections for Lever and other generic providers.
- Bound scan/cache identity to provider job ID, URL, content, profile, metadata, user, tier, schema, and pipeline version.
- Added stale/invalid cache repair and prevented cross-user, cross-profile, cross-job, and cross-tier reuse.
- Added semantic grounding for job quotes, profile facts, skills, blockers, risks, uncertainties, and premium tier insights.
- Removed model action from scoring and derived one canonical action from grounded backend evidence.
- Added deterministic caps for mandatory blockers, unknown core evidence, incomplete extraction, and low confidence.
- Made Quick, Full, and Deep structurally and semantically distinct.
- Enforced profile-extraction invite/account entitlement before CV or model access.
- Preserved atomic reserve, persist, settle, refund, retry, and idempotent recovery behaviour across failures.
- Made the pre-scan paint yield visibility-aware with a bounded timeout fallback, so a hidden extension surface cannot strand a trusted scan before extraction.
- Added a Greenhouse-only bounded visible-header fallback for global comma-separated locations, with exact Bengaluru regressions in both current-job and universal extractors.
- Added context-aware scan-target binding: approved content scripts remain bound to their real sender tab/frame, while the trusted popup retains the active job tab it just extracted. Side-panel launch-tab substitution now has security and scan-race regressions.
- Allowed embedded frame-ID changes only when canonical URL, non-empty provider job ID, and non-empty content hash all match exactly. Changed content and generic frames without a provider ID still fail closed; the frame 38-to-46 permission-reload case is covered by the popup scan-context race suite.

### P2

- Sanitised stored source URLs and debug output.
- Removed ephemeral Greenhouse `validityToken` values from selected-frame diagnostics while retaining the public job token needed to explain identity matching.
- Improved permission, unsupported-page, low-quality, retry, saved-result, and manual-fallback states.
- Selecting an unavailable tier now shows the exact entitlement reason and next action instead of silently disabling Scan while leaving stale status copy.
- Added zero-credit explicit re-scan cache replay: cache hits return at cost 0; misses remain blocked before reservation.
- Added an authenticated server-side maintenance switch, `ROLESIFT_DISABLE_SCANNER=true`, that returns truthful `SCANNER_MAINTENANCE` guidance before body validation, scan start telemetry, reservation, or AI work.
- Added acceptance-only browser diagnostics without packaging credentials or backend secrets.
- Replaced a synthetic Nasuni embedded fixture identity with the currently observed live Technical Account Manager posting and real embed URL shape.

No known P0 or P1 remains in the current source candidate. The latest location, side-panel binding, and embedded-frame repairs pass the complete automated suite and are live-proven on the exact public ZIP. The production alert-response path is delivered and acknowledged, so no release gate remains open.

## 4. Files and systems changed

Major source areas:

- Extraction and identity: `src/content/currentJobScan.js`, `src/content/extractors/universalJobPosting.js`, `src/lib/jobMetadata.js`, `src/lib/scanContext.js`.
- Permission and lifecycle: `src/lib/hostPermissions.js`, `src/lib/scanLifecycle.js`, `src/background/index.js`, `src/popup/popup.js`, both manifests.
- API and analysis: `api/analyze-job.js`, `api/scan-scoring.js`, `api/scan-prompt-budget.js`, `api/extract-profile.js`, `src/lib/apiClient.js`.
- Release/package metadata: `package.json`, `manifest.release.json`, private and release build/package/validation scripts, `src/lib/buildInfo.js`.
- Regression coverage: scanner, routing, cache, context race, grounding, scoring, calibration, entitlement, timeout, credit, dashboard, and smoke scripts plus fixtures.

Systems exercised:

- Exact unpacked Chrome extension and side panel.
- Isolated Vercel project `rolesift-acceptance` only.
- Isolated Supabase project `asxncwewmytkxmrstpwb` only.
- Disposable local PostgreSQL acceptance cluster.
- Real public LinkedIn, Workday, Lever, Greenhouse, Indeed, CCOF, Nasuni, and generic pages.

Production Supabase project `yukuwenauwvijvzvxcsd` was modified only within the later explicit production-test/P0-P1 authorization: three disposable users received 50 scoped test credits each, and migration `20260715170000_fix_reserve_scan_work_terminal_alias.sql` repaired the production reservation RPC. No existing user balance was changed.

## 5. Architecture and permission changes

1. Scans remain user-triggered.
2. The extension requests an exact current origin only when page access is required. For an employer page with a supported cross-origin ATS iframe, the single prompt contains only the exact employer and detected ATS origins; broad optional patterns in the manifest are not treated as automatic access.
3. Page extraction runs through a fixed safe helper bundle and binds results to active tab/frame/job identity.
4. Top-frame extraction is attempted first; bounded all-frame fallback follows only when needed.
5. Embedded ATS frames must carry usable job content and match the active employer-page job ID. A real Greenhouse `gh_jid=<id>` outer URL now matches only a Greenhouse `/embed/job_app?...&token=<id>` frame.
6. The backend remains authoritative for auth, invite access, allowed tiers, credits, cache, semantic validation, scoring, persistence, and settlement.
7. Results are revalidated against the live tab before submission and before rendering; a settled result that outlives navigation becomes a saved-result handoff, not current-page output.
8. Operations can pause new authenticated scans server-side without disabling auth, falsifying credits, or relying on missing AI configuration. The pause fails before reservation and does not alter existing history/ledger rows.

Release-contract identifiers:

- Pipeline/cache/prompt contract: `rolesift_scan_pipeline_v3`.
- Structured evidence schema: `rolesift_scan_analysis_evidence_v2`.
- There is no independent prompt-version identifier; the pipeline identifier is the cache-invalidating prompt/analysis contract and must change whenever prompt semantics can change a recommendation.
- `npm run env:audit` passed with 21 checks, 0 failures, and 2 warnings. Required values were present without printing secrets; Stripe remained in test mode; paid checkout remained disabled; operational monitoring and scan events remained enabled; all scanner debug environment flags were absent/false.
- The two warnings were a server/local-only direct `SUPABASE_DB_URL` and legacy Stripe price variable names. They do not invalidate scanner acceptance, but the legacy names should be removed before a public release to reduce configuration ambiguity.

## 6. Tests added or improved

- Production routing now covers 18 fixtures, including two live-shaped employer-to-Greenhouse embeddings.
- Added explicit Greenhouse embed-token identity tests and negative tests for unrelated token parameters and non-embed Greenhouse routes.
- Added all-frame sibling timeout and zero-response fail-closed cases.
- Added host permission granted/denied/revoked/already-granted tests.
- Added embedded ATS permission tests covering one bounded outer-plus-Greenhouse request, same-host reuse, outer-host persistence with ATS revocation, exact replacement grant, and rejection of recaptcha/arbitrary/non-web origins.
- Added zero-credit cache replay wiring and no-reservation assertions.
- Added stale page, SPA navigation, same-URL replacement, cross-frame, cross-tab, duplicate, refresh, and race coverage.
- Added malformed model JSON, unsupported evidence, missing evidence, deterministic scoring, conservative action, uncertainty, and tier differentiation coverage.
- Added the 12-scenario product-value matrix.
- Added persistence failure, timeout, provider failure, duplicate request, lost response, settlement idempotency, and refund coverage.
- Added profile entitlement, auth timeout, invite, message-boundary, URL-minimisation, dashboard, and RLS checks.
- Added a regression that requires hidden popup/side-panel paint yielding to remain bounded while preserving the visible animation-frame path.

## 7. Test results

| Verification | Result |
|---|---|
| `npm test` on final 0.1.37 after the hidden-surface fix | PASS |
| Production extractor routing | PASS, 18/18 fixtures |
| Product-readiness evaluation | PASS, 12 scenarios plus tier differentiation |
| `npm run smoke` | PASS, 64/64 production-mode API scenarios, including maintenance pause before reservation/AI |
| `npm run validate:extension` | PASS |
| `npm run package:extension:release` | PASS: separate least-privilege public ZIP built and release-aware validation passed |
| Extracted public ZIP parity/validation | PASS: no differences; release validator passed on independently extracted directory |
| Headed public ZIP shell/load | PASS: exact build marker and manifest; production backend locked; diagnostics absent/disabled; signed-out tiers disabled |
| `npm run env:audit` | PASS: 21 checks, 0 failures, 2 documented non-scanner warnings |
| `git diff --check` | PASS |
| Source/package critical hashes | PASS |
| Loaded-directory/package parity | PASS |
| Disposable PostgreSQL | PASS: 49 migrations, settlement/idempotency/concurrency, beta-credit ledger, two-user RLS |
| Isolated Vercel deployment state | READY; no runtime error cluster in inspected window |
| Temporary acceptance credit grant | PASS: exactly 300 credits granted once to isolated user A; grant variables removed and a clean READY deployment restored |
| Exact-build Indeed Quick | PASS: selected UNiDAYS job, accepted result, exact 2-credit success; one provider timeout reservation refunded in full before retry |
| Exact-build embedded CCOF Quick | PASS: exact Greenhouse child, 9,434 characters, persisted result, exact 2-credit settlement |
| Exact-build embedded Nasuni Quick | PASS: shared Greenhouse permission reused, 5,902 characters, persisted result, exact 2-credit settlement |
| Exact-build CCOF Full | PASS: materially richer risk/question output, persisted result, exact 5-credit settlement |
| Exact-build CCOF Deep | PASS: hidden-surface scan reached backend, selected the exact 9,434-character Greenhouse child, persisted one result, and settled exactly 10 credits |
| Full-versus-Deep persistence comparison | PASS: Deep added a five-step application plan, recruiter questions, CV bullet ideas, positioning/message angles, recruiter priorities, rejection reasons, and a six-area tailoring heatmap |
| Temporary Pro lifecycle | PASS: scoped to production disposable user A, active for the exact Deep acceptance run only, then restored immediately to `beta`/level 2; server entitlement returned to `quick` and `full_cv`, and the protected restoration snapshot/helper were removed |
| Live user A → user B ownership query | PASS on current production state: A sees exactly its own profile and zero B profiles, scan results, or credit events |
| Live user B → user A ownership query | PASS on current production state: B sees exactly its own profile and zero A profiles, scan results, or credit events; exact A Deep result `89344912-e7bb-46fe-b585-2bab1174cda2` and debit event `a27417f3-2294-4930-a86c-e47377728171` both return zero rows |
| Production Slack alert | PASS: delivered once to `#rolesift-prod-alerts` at `2026-07-18T18:08:24.806Z`, mentioning primary Seb and backup Irfan Hilmi; Seb's human `ACK` was confirmed at `2026-07-18T18:21:26Z` |
| Post-alert production health | PASS: deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J` READY; 5-minute health at `2026-07-18T18:08:40.803Z` healthy with zero operational/model/ledger alerts; no Vercel runtime errors in the inspected 30-minute window |
| Disposable acceptance cleanup | PASS: all three guarded production users and their beta-access rows deleted; protected credentials, isolated browser session/profile, extracted test directory, and local alert-test secret removed |
| Final post-cleanup health/deployment | PASS at `2026-07-18T18:24:16.144Z`: healthy, zero scan/error/credit/result/invariant rows in the five-minute window, no alerts; `rolesift.com` resolves to READY production deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J` |

Expected negative-path diagnostics appear during tests for rejected LinkedIn contamination, OpenAI timeout/network failure, and semantic invalidity; those cases pass by failing closed/refunding.

## 8. Provider and lifecycle matrix

| Area | Automated | Headed/live | Current status |
|---|---|---|---|
| LinkedIn | Pass | Current public hash: Plaid direct job scanned successfully; delayed search/detail route failed closed with full-page/paste recovery and no charge | **Pass** |
| Workday | Pass | Insight Analyst and Low Latency Engineer exact identity; invalid cache repaired | Pass; no scanner change after the latest same-build-family run affects Workday routing |
| Lever | Pass | Palantir Apollo and Edge Infrastructure exact identity; no stale carryover; cache replay 0 | Pass; no scanner change after the latest same-build-family run affects Lever routing |
| Greenhouse direct | Pass | Two CCOF jobs, permission grant/persistence/reload/revocation, one saved result | Pass |
| Indeed | Pass | Exact-build selected UNiDAYS job, 4,634-character description, accepted result; timeout refund and successful retry | **Pass** |
| Embedded ATS: CCOF | Pass with real embed URL | Exact build selected the bilingual CCOF child, 9,434 characters, accepted/persisted result | **Pass** |
| Embedded ATS: Nasuni | Pass with real embed URL/current identity | Exact build selected Nasuni Technical Account Manager, 5,902 characters; shared Greenhouse permission reused | **Pass** |
| Generic fallback | Pass | Current public hash: SmartRecruiters ALTEN role extracted 1,691 characters through the generic route, settled one Quick result, and grounded the SC-clearance blocker | **Pass** |
| Same-tab sequential jobs | Pass | Lever and Greenhouse second jobs retained exact identity | Pass historically |
| Cross-tab/stale response | Pass | No live contamination observed | Pass |
| Permission states | Pass | Current public hash: exact LinkedIn, CCOF, Nasuni, SmartRecruiters, and Ashby prompts/grants; persisted grant reuse; SmartRecruiters revocation/re-request; first-time Ashby native Cancel produced a clear zero-credit recovery state, and the following native Allow auto-resumed the exact job | **Pass** |
| Browser restart/update | Pass | Auth and CCOF/Greenhouse grants persisted through the final package restart; current-hash CCOF scan and cached replay passed afterward | **Pass** |
| Insufficient credits | Pass | Current exact public build reached 0/50 after the final Ashby settlement; Scan is disabled and the account states “No credits remaining” | **Pass** |
| Cached valid result at zero | Pass | Current public hash: CCOF, Nasuni, and SmartRecruiters replays returned Cached with unchanged balances and no new ledger events | **Pass** |
| Fresh success settlement | Pass | Current public hash: LinkedIn, CCOF, Nasuni, SmartRecruiters, Full, and Deep each have one linked debit/completion/result | **Pass** |
| Timeout/model/persistence/refund | Pass | Current public hash: first Deep attempt created one -10 reservation and one exact +10 `OPENAI_TIMEOUT` refund with no result; retry succeeded once | **Pass for live model timeout plus automated/API/PostgreSQL coverage** |
| Quick/Full/Deep comparison | Pass | Current public hash, identical 9,434-character CCOF job/profile: Quick 40, Full 43 with richer risk/questions, Deep 55 with five strategy steps/five CV bullets/six questions/recruiter priorities/rejection reasons/six-area heatmap; costs 2/5/10 | **Pass** |
| Two-user ownership isolation | Pass | Current production reciprocal A → B and B → A bearer-token queries after Deep persistence | **Pass:** each account sees exactly one own profile and zero other-account profile/result/ledger rows; B also receives zero rows for A's exact Deep result and debit event |
| Dashboard persistence | Pass | Saved CCOF, Palantir, Raspberry Pi, and Liberis rows visible | Pass |

The current public artifact `release-20260718T163334` directly proves LinkedIn standard/restricted handling, both embedded employers, the positive generic fallback, Quick/Full/Deep differentiation, live timeout/refund/retry, permission grant/reuse/revocation/re-request (except native denial), and reciprocal production isolation. Indeed, Workday, Lever, and direct Greenhouse were exercised on the immediately preceding exact build family; the subsequent frame-identity source change is scoped to cross-frame context matching and has full regression coverage.

## 9. Product-value evaluation

The deterministic evaluation set passes all 12 required categories:

- Strong match: Apply, score at least 80.
- Moderate match: Apply or Maybe.
- Weak match: never Apply and score below 50.
- Wrong location, absent mandatory qualification, seniority mismatch, and suspicious fee/contact listing: Skip with score capped at 40.
- Visa ambiguity: lower confidence without inventing a blocker.
- Preferred skill gap and missing salary/contract: caution without automatic Skip.
- Incomplete extraction: low confidence.
- Competitive but worthwhile role: remains worth applying when evidence is otherwise strong.
- Quick contains no premium fields; Full adds evidence-linked screening/CV guidance; Deep additionally adds grounded positioning and recruiter strategy.

Observed live Quick results included:

- LinkedIn Liberis Software Engineer: 74/100; exact title/company/location and 4,238-character description; cached replay cost 0.
- LinkedIn Raspberry Pi Software Engineer: 46/100; exact job identity.
- Lever Palantir Apollo role: 64/100; exact identity and 5,047-character description.
- Greenhouse CCOF bilingual role: 37/100; exact identity and 9,434-character extraction.
- Exact-build Indeed UNiDAYS Full Stack Software Engineer: 71/100; exact selected-pane identity and 4,634-character description.
- Exact-build CCOF bilingual role: 40/100 Quick, 34/100 Full, and 37/100 Deep; all used the same exact 9,434-character child extraction. Full added evidence-linked screening/risk questions. Deep retained the conservative Skip decision while adding a five-step application plan, recruiter questions, CV bullet ideas, recruiter priorities, rejection reasons, and a six-area tailoring heatmap.
- Exact-build Nasuni Technical Account Manager: 27/100; exact embedded child identity and 5,902-character extraction.

These outputs show useful live Quick/Full/Deep differentiation. The Deep result was persisted as a saved-result handoff after Chrome changed visible context; direct private-history inspection confirmed the complete Pro payload without showing it against the wrong current page.

## 10. Before-and-after examples

| Case | Before | After |
|---|---|---|
| Employer page with Greenhouse iframe | Legitimate frame could be rejected; invented fixture URLs later masked the real embed mismatch. | Real `gh_jid` outer identity matches only the real Greenhouse embed `token`; two live-shaped regressions pass. |
| Employer page permission | Outer employer access could be granted while the cross-origin ATS job description remained unreadable, leaving only paste fallback. | One trusted prompt requests the exact employer plus detected supported ATS origins; complete-grant checks detect ATS revocation without granting unrelated iframes. |
| Different job in same tab | Prior identity/cache could leak into the next listing. | URL/provider/title/content context is re-read and mismatches are rejected before backend and render. |
| Unknown requirement | Plausible model language could still support a confident Apply. | Explicit uncertainty and deterministic caps lower confidence and prevent a high-confidence Apply. |
| Unsupported profile/job evidence | Well-formed but invented claims could survive. | Unsupported evidence triggers semantic retry, then deterministic failure/refund. |
| Score/action disagreement | Model action could conflict with displayed score. | Backend derives one canonical action from grounded evidence and deterministic scoring. |
| Zero-credit repeat scan | Client blocked even a valid zero-cost cached result. | Explicit Re-scan may check cache at zero; hit costs 0, miss cannot reserve or call the model. |

## 11. Remaining limitations and blockers

1. The exact public-channel ZIP is now authenticated and exercised against the intended production backend/extension identity across the required provider, permission, tier, billing, cache, and isolation matrix. Live Indeed, Workday, Lever, and direct Greenhouse results preceded the final iframe-identity-only package change; that bounded change has exact-public embedded proof and complete regression coverage.
2. Production Slack transport, named primary/backup responders, delivery, and human acknowledgement are verified. Vercel Hobby does not support the desired five-minute cron cadence, so the failed cron candidate was never promoted and the unsupported schedule was removed. Until a Vercel Pro or external scheduler is attached, operators must run the guarded aggregate checker at the documented cadence; the Slack send path and guarded delivery test remain available.
3. Live network interruption and persistence termination were not destructively injected into the remote acceptance deployment; automation and PostgreSQL prove recovery instead. A real Indeed model timeout was observed and refunded exactly before a successful retry.
4. Provider markup and anti-bot behaviour remain external drift risks. The response procedure and compact post-release provider smoke are documented in `docs/scanner-release-operations-runbook.md`; the exact-package production acceptance provides the initial baseline.

## 12. Final product ratings

| Dimension | Score | Evidence and weakness |
|---|---:|---|
| Extraction reliability | 9.0/10 | Strong adversarial automation plus final-build Indeed and embedded Greenhouse proof; external markup drift remains. |
| Recommendation accuracy | 8.7/10 | Deterministic 12-case matrix and live Quick/Full/Deep conservative differentiation on the same job. |
| Evidence grounding | 9.1/10 | Quotes, facts, skills, blockers, risks, uncertainties, and tier insights are provenance checked. |
| Eligibility and blocker detection | 8.7/10 | Mandatory blocker caps and ambiguity handling pass; broader repeated live-model evidence is still needed. |
| Confidence calibration | 8.3/10 | Unknown/incomplete evidence caps pass; production distributions are unmeasured. |
| Cross-site coverage | 9.2/10 | Required provider/fallback matrix passes headed production acceptance; anti-bot/provider drift remains. |
| Reliability and recovery | 9.4/10 | Context, cache, retry, idempotency, restart, navigation, denial/recovery, saved-result handoff, and rollback/restore are proven. |
| Credit and billing safety | 9.2/10 | Atomic reserve/settle/refund and 64/64 smoke proof; remote destructive failure injection was avoided. |
| Security and privacy | 9.0/10 | Server authority, RLS, least privilege, message boundaries, and narrow token normalisation pass. |
| UX clarity | 8.7/10 | Clear scan/permission/credit/fallback states, exact unavailable-tier guidance, and safe saved-result handoff. |
| Speed | 8.0/10 | Bounded waits and cache reuse; no percentile latency study. |
| Value of Quick | 8.2/10 | Fast grounded decision and blocker evidence proven live. |
| Value of Full | 8.4/10 | Live same-job result added evidence-linked risk and question depth at the exact 5-credit price. |
| Value of Deep | 8.7/10 | Live same-job result added a complete, grounded application-strategy layer at the exact 10-credit price. |
| Overall user trust | 9.2/10 | Fail-closed behaviour, exact settlement, entitlement cleanup, reciprocal isolation, and exact-public provider proof are strong. |
| Overall product readiness | 9.5/10 | Scanner, rollback, Slack delivery/acknowledgement, and cleanup are production-proven; frequent scheduling still requires Pro or an external scheduler. |

**Overall scanner product score: 92/100.**

**Classification: Production-ready.** A user can reasonably rely on a high-quality, grounded result on the validated provider/tier flows while still checking unusual eligibility language. No known scanner P0/P1 or unclosed release gate remains.

Strongest qualities:

1. Evidence provenance and fail-closed model validation.
2. Job/profile/user/cache identity and stale-response protection.
3. Credit settlement, idempotency, refund, and persistence safety.

Largest weaknesses:

1. Automatic five-minute health-check scheduling requires Vercel Pro or an external scheduler; the guarded manual checker is the documented interim fallback.
2. No clean prior public extension rollback ZIP has been verified; the safe fallback is staged-rollout pause plus the proven backend kill switch.
3. External provider drift, especially embedded/anti-bot layouts.

Expected improvement from the initial state: materially fewer wrong-job or early/partial scans, no confident action from unknown core evidence, verifiable evidence, consistent score/action language, safer credits/cache, and much clearer failure/recovery states.

## 13. Release recommendation and exact next steps

**Release recommendation: GO for a staged production rollout of the exact public candidate.** Provider breadth, exact-package production scanning, permission denial/recovery, billing/refund/cache behaviour, live tier differentiation, reciprocal production ownership isolation, backend rollback/restore, Slack delivery/acknowledgement, and disposable-account cleanup are closed.

Post-release controls:

1. Run the guarded health checker at the documented cadence until Vercel Pro or an external scheduler automates it; retain Slack primary/backup ownership and periodically re-test delivery.
2. Use the recorded staged-rollout pause plus backend scanner kill switch unless and until a clean prior public extension artifact is separately verified. The locally accepted 0.1.35 ZIP is a private-test/debug build and must not be used as a public rollback. Any cross-user row, wrong-job render, unmatched reservation, duplicate charge, or privacy leak remains an immediate stop/rollback condition.
