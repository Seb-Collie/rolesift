# RoleSift Scanner Reliability Sprint

_Started: 2026-05-31_

## Safety And Compliance Constraints

- Scanner must remain user-initiated.
- Do not add hidden/background scraping, automated LinkedIn browsing, LinkedIn search automation, bulk extraction, stealth/evasion behaviour, or third-party Apply/Save/Follow/Profile actions.
- Use synthetic local fixtures as the primary repeatable test path.
- Live LinkedIn testing, if any, is manual page-state verification only and limited to one human-prepared job page.
- Do not log full raw job descriptions, CV/profile text, cookies, auth tokens, API keys, or private user data.
- Do not change pricing, Stripe, Supabase schema, auth architecture, subscription model, or deployment config for this sprint.

## Architecture Map

### Extension Manifest

- Manifest: `manifest.json`.
- MV3 service worker: `src/background/index.js`.
- Popup and side panel entry: `src/popup/popup.html`.
- Content script declared in manifest: `src/content/siteAuthBridge.js` for RoleSift-owned pages.
- Third-party job-page extraction uses user-triggered scripting/activeTab/optional host access from the popup path, not a declared always-on LinkedIn content script.
- Optional host permissions include LinkedIn and common UK job-board domains; permanent host permissions are limited to RoleSift/local app origins.

### Popup UI And Scan Action Flow

- Main popup code: `src/popup/popup.js`.
- Current-job scan entry: `startCurrentJobScan(scanType)`.
- Immediate loading path:
  - `currentJobScanInProgress = true`.
  - `activeManualScanRequestId` is set.
  - `startScanLongRunningNotice(requestId)` starts long-running copy.
  - `setCurrentJobScanBusy(true, scanType)` disables the button and sets `aria-busy`.
  - `renderPopupState()` and `await waitForPaint()` run before content extraction/backend work.
- Duplicate prevention uses `manualScanInProgress`, `currentJobScanInProgress`, and `activeManualScanRequestId`.
- Extraction failures render a manual result panel with retry/paste/full-page recovery actions.

### Content Script / Extraction

- Current visible-job extraction: `src/content/currentJobScan.js`.
- Testable API exposed on `window.RoleSiftCurrentJobScan`.
- Key API:
  - `getCurrentJobReadiness(options)`
  - `extractCurrentJobForScan(options)`
  - `extractCurrentJobForScanWithReadinessWait(options)`
  - `extractActiveJobPosting(doc, url)`
  - `debugLinkedInExtraction(doc, url)`
- LinkedIn-like paths use bounded "About the job" / active detail-panel candidates, visible text anchors, viewport probes, active/right panel geometry, role-signal scoring, and contamination rejection.
- Generic paths use structured `JobPosting` data where available, description selectors, article/main/section candidates, scoped metadata near the selected description, confidence scoring, and low-confidence safe failure.

### Background / Service Worker

- Main background file: `src/background/index.js`.
- Message authorization: `src/background/messageSecurity.js`.
- Popup `SCAN_JOB` calls `scanJob(message.job, message.scanType, profileOverride, requestId)`.
- Background performs local validation/caching for extension mode and calls backend through `src/lib/apiClient.js` when `profile.backendUrl` is configured.
- Content-script initiated responses are reduced through `contentSafeScanResponse(...)`.

### Extension Auth / Account State

- Background owns extension auth flow, account status refresh, profile/cache storage, and backend URL profile config.
- Protected backend requests carry a Supabase bearer token through `src/lib/apiClient.js`.
- Backend remains source of truth for user identity, profile completion, plan, credits, and scan permissions.

### Payload Shape And Normalization

- Client boundary: `src/lib/apiClient.js`.
- `buildAnalysisPayload(job, profile, scanType, requestId)` normalizes:
  - `job_text` / `jobDescription`
  - `job_title`, `company`, `jobMetadata`
  - `source_url`, `source_domain`, `source_mode`
  - `scan_input_mode`
  - `description_state`, `scan_quality`, `extraction_method`
  - extraction diagnostics such as `selected_extraction_path`, `about_the_job_found`, `active_panel_found`, `role_spec_signal_score`
  - `request_id`
- The backend accepts legacy and current names but validates into one internal input object.

### Backend Scan / Analyse Route

- Route: `api/analyze-job.js`, `POST /api/analyze-job`.
- CORS: `api/cors.js`.
- Auth: `getAuthenticatedUser(req)` from `api/scan-access.js` / `api/supabase-auth.js`.
- Request handling sequence:
  1. CORS/method checks.
  2. IP/unauthenticated rate limits.
  3. Supabase authenticated user lookup.
  4. Per-user rate limit.
  5. Body read/JSON parse.
  6. `validateAnalysisPayload(payload)`.
  7. Profile completion check.
  8. Trusted profile context attachment.
  9. Cache lookup.
  10. Credit/access check.
  11. OpenAI config assertion.
  12. Credit reservation.
  13. OpenAI request.
  14. Structured response validation.
  15. Scan result persistence.
  16. Credit finalization or refund on failure.

### OpenAI / LLM Logic

- Route-local implementation in `api/analyze-job.js`.
- Public `src/prompts/jobAnalysisPrompt.js` intentionally throws; prompts are server-side only.
- `buildProviderPrompt(input)` serializes a JSON prompt with explicit untrusted-input instructions.
- OpenAI uses the Responses API with strict JSON schema (`scanAnalysisResponseFormat()`).
- Model output is parsed and validated before result normalization/persistence.

### Credit Check / Deduction Logic

- Credit policy and reservations: `api/scan-access.js`.
- Backend validates payload before `canRunScan(...)`, `reserveScanCredits(...)`, and OpenAI.
- Credits are reserved before the AI call and finalized after scan result storage.
- Owned reservations are refunded on failure before finalization.
- Smoke tests cover invalid text/no-credit/AI-failure refund paths.

### Supabase Scan History

- Persistence: `storeScanResult(...)` in `api/analyze-job.js`.
- Saved fields include user id, scan type, job hash, job description hash, title/company, source metadata, result JSON, structured columns, and credits charged.
- Raw job-description text is not persisted as a plain history column.
- Read/delete API: `api/dashboard-data.js`.
- Read queries scope `scan_results` by authenticated `user_id` and `deleted_at is null`.
- UI: `site/app.js`, `renderScanHistoryDashboard`, `renderScanHistoryTable`, `renderScanHistoryDetail`.
- Rendering uses `escapeHtml(...)` for dynamic scan/history fields.

### Application Table Linkage

- Application API: `api/applications-data.js`.
- Scan-history UI can add/remove an application from a scan result using `scan_result_id`.
- Existing dashboard tests cover the scan-history-to-application entry point.

### Error Handling And Debug

- Popup maps extraction/backend failures into user-facing manual result panels.
- Backend returns structured JSON errors with safe codes/messages.
- Scanner debug is gated by local/debug flags and intentionally bounded.
- Existing debug snippets are short previews and metadata; full raw descriptions/CV/auth data must stay out of production logs.

### Existing Tests / Fixtures / Tooling

- `npm test` runs syntax checks and scanner/dashboard/message tests.
- Scanner tests:
  - `scripts/check-safe-current-job-scan.js`
  - `scripts/check-linkedin-snapshot-replay.js`
  - `scripts/check-scan-payload-validation.js`
  - `scripts/check-structured-scan-result.js`
  - `scripts/check-scan-scoring.js`
- Smoke/API: `npm run smoke`.
- Extension build/validation: `npm run build:extension`, `npm run validate:extension`.
- Local Agent Browser fixtures: `scripts/fixtures/scanner-agent-browser/`.
- Agent Browser CLI is not on PATH in this environment, but `npx -y agent-browser@0.27.0` works.

### Environment Variable Names

- Supabase/auth: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- OpenAI: `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_QUICK`, `OPENAI_MODEL_FULL`, `OPENAI_MODEL_DEEP`, `ROLESIFT_USE_OPENAI`.
- Extension/auth: `EXTENSION_ID`, `ROLESIFT_EXTENSION_IDS`, `EXTENSION_AUTH_CODE_SECRET`.
- CORS/app: `ROLESIFT_ALLOWED_ORIGINS`, `ROLESIFT_STRICT_EXTENSION_CORS`, `ROLESIFT_ALLOW_LOCALHOST_CORS`, `ROLESIFT_APP_BASE_URL`.
- Rate/debug: `ROLESIFT_RATE_LIMIT_STORE`, `ROLESIFT_RATE_LIMIT_LOCAL_FALLBACK`, `ROLESIFT_DEBUG_SCAN_PAYLOAD`, `ROLESIFT_DEBUG_TIMING`, `ROLESIFT_DEBUG_TIMING_TOKEN`.

## End-To-End Scan Sequence

1. User opens one visible active job page.
2. User clicks `Scan this job` in the popup/side panel.
3. Popup immediately disables the scan button and renders loading.
4. Popup injects/contacts `currentJobScan.js` on the active tab.
5. Content script extracts the visible active job posting or fails safely.
6. Popup validates obvious contamination and builds a normalized job object.
7. Popup sends `SCAN_JOB` to background.
8. Background validates message sender, normalizes payload through `apiClient`, and calls backend.
9. Backend authenticates user and validates request before credit/AI work.
10. Backend checks profile/access/credits, reserves credits, calls OpenAI, validates output, saves result, finalizes credits.
11. Backend returns structured result, usage, and scan result id.
12. Popup displays result and refreshes account/allowance state.
13. Scan history reads saved successful results from `scan_results`.

## Scanner Contract

### Valid Scan Request

- Must be user initiated.
- Must contain visible active job text from the page the user is viewing, selected section text, or manual paste text.
- `jobText`/`job_text`/`jobDescription` is required before backend AI analysis.
- For automatic current-job scans, text should normally be at least 500 useful characters unless strong site-specific active-detail evidence exists.
- Manual paste can use a lower minimum but still must look like one job posting.
- `sourceUrl` and `sourceHost` are debug/context fields only and are not trusted for authorization.
- User identity, plan, credits, and profile state must be server-derived.

### Content Allowed For Extraction

- Active visible job detail panel.
- Main/article/job-posting structured content.
- Bounded job description sections headed by `About the job`, `Job description`, `Responsibilities`, `Requirements`, `Qualifications`, `What you'll do`, `Duties`, or `About the role`.
- Visible metadata near the selected detail/description container.

### Content To Reject Or Penalise

- Job lists, search results, repeated job cards, sidebars, navigation, footers, login banners, similar/recommended jobs, company promo/overview-only blocks, profile content, hidden/offscreen/collapsed text presented as visible content, and unrelated page chrome.

### Normalized Payload Fields

- `jobText` / boundary alias `job_text`
- `jobTitle` / boundary alias `job_title`
- `companyName` / boundary alias `company`
- `sourceUrl`
- `sourceHost` / boundary alias `source_domain`
- `sourceMode`
- `scanInputMode`
- `descriptionState`
- `scanQuality`
- `extractionMethod`
- `extractionConfidence`
- `extractionWarnings`
- `extractionDebugSafe`
- `selectedExtractionPath`
- `requestId`
- `timestamp` where present

### Error Contract

- Missing/short text: `NO_JOB_TEXT`.
- List/search contamination: `JOB_LISTING_PAGE`.
- Weak single-job evidence: `JOB_TEXT_INVALID` or `NO_JOB_TEXT` with validation reason.
- LinkedIn active panel/description unavailable: LinkedIn-specific action codes from the content script and backend-safe `NO_JOB_TEXT`/`JOB_LISTING_PAGE` responses.
- Duplicate work: `SCAN_ALREADY_IN_PROGRESS`.
- Auth/access failures: `AUTHENTICATION_REQUIRED`, profile setup, or scan-limit responses from backend.
- User-facing errors must say what to do next and whether paste/manual/full-page retry is available.

### Credit / History / Privacy Rules

- Extraction failures do not call backend AI and cost 0 credits.
- Backend validation failures happen before credit reservation and cost 0 credits.
- No-credit/access failures happen before AI.
- AI/service/storage failures refund owned reserved credits.
- Only successful stored scans appear as successful scan history.
- Failed scans should not create misleading history rows.
- History stores result metadata/hash/result JSON, not a plain raw job-description column.
- Debug output must be bounded and safe.

## Known Or Likely Failure Points

- DOM selection/ranking may still miss unusual split layouts where the active detail is visually clear but lacks common job-detail selectors.
- Generic pages without structured data can choose the wrong metadata if active detail containers are not scoped tightly.
- Very short but valid postings can be rejected as weak; this is safer than hallucinating but may create false negatives.
- Collapsed pages intentionally fail or warn rather than auto-clicking expansion controls.
- Installed-extension UX and real authenticated persistence need manual browser QA beyond file fixtures.
- Live LinkedIn readiness remains unproven until a human-run, single-page manual QA pass is completed.

## Root Cause Hypotheses To Test

| Category | Hypothesis | Evidence/target |
| --- | --- | --- |
| DOM selection/ranking | Split layouts with strong sidebar text can outscore active panels. | Add wrong-sidebar and active-left/right fixtures. |
| Metadata extraction | Global headings or list-card labels can beat active container metadata. | Existing generic fixture found this; regression test exists. |
| Weak validation | Company promo or recommendations can look job-like enough to pass. | Company-promo and recommendations-heavy fixtures. |
| Payload mismatch | Legacy aliases may mask missing normalized fields. | `apiClient` and backend validation tests. |
| Credit safety | Invalid extraction must stop before backend/credits. | Fixture harness reports backend/credit booleans; smoke validates backend. |
| UX timing | Loading must render before content/backend work. | Popup code uses busy state + `waitForPaint`; installed extension manual QA still required. |

## Test Plan

1. Expand safe fixture suite to cover the requested 12 layout/error cases.
2. Run Agent Browser baseline on local fixtures only.
3. Fix any fixture failures with narrow scanner changes.
4. Add/update automated scanner regression tests for any code fix.
5. Rerun Agent Browser local fixture QA and calculate pass/safe-fail rate.
6. Run `npm test`, `npm run smoke`, `npm run build`, `npm run build:extension`, `npm run validate:extension`, and `git diff --check`.
7. Update `docs/linkedin-safe-manual-qa.md` if the manual LinkedIn process changes.

## Planned Files To Inspect Or Change

- `src/content/currentJobScan.js`
- `src/popup/popup.js`
- `src/background/index.js`
- `src/background/messageSecurity.js`
- `src/lib/apiClient.js`
- `src/lib/shared.js`
- `src/lib/jobMetadata.js`
- `api/analyze-job.js`
- `api/scan-access.js`
- `api/dashboard-data.js`
- `site/app.js`
- `scripts/check-safe-current-job-scan.js`
- `scripts/check-scan-payload-validation.js`
- `scripts/fixtures/scanner-agent-browser/*`
- `docs/scanner-reliability-sprint.md`
- `docs/linkedin-safe-manual-qa.md`

## Baseline

- Agent Browser was run only against local synthetic fixture pages.
- The expanded fixture runner initially exposed scanner/QA gaps:
  - Collapsed-description fixtures needed to expect a safe failure, not extracted hidden text.
  - One malicious fixture accidentally used executable HTML in the fixture itself instead of inert tag-shaped text.
  - Missing-title/company pages could still produce a misleading title from generic page headings/title text.
- After fixture corrections and metadata hardening, the final Agent Browser run reported `17/17 fixtures met local expectations`.
- Evidence screenshot: `docs/scanner-agent-browser-evidence/scanner-reliability-runner-final.png`.
- No LinkedIn navigation, search, login automation, pagination, Apply/Save/Follow/Profile actions, bulk browsing, or repeated live extraction was performed.

## Root Cause Analysis

| Category | Evidence | Severity | Fix / outcome |
| --- | --- | --- | --- |
| Metadata extraction | `missing-title-company.html` had valid job text but no real metadata. The extractor first inferred a whole description sentence as title, then a generic `Careers page`/fixture page title. | Medium | Tightened title-line heuristics and metadata noise filtering so generic page labels resolve to `Unknown role` rather than polluting scan history. |
| Test fixture safety | `malicious-job-content.html` used real executable HTML in the synthetic page, causing the fixture page itself to fire an XSS marker. | Medium | Converted the malicious payload to inert escaped text so the test checks extraction/rendering risk without creating executable fixture behaviour. |
| Collapsed content policy | Collapsed LinkedIn-style fixtures expected extracted role text even though the visible content was insufficient. | Low | Updated expectations to safe-fail with `LOW_CONFIDENCE_EXTRACTION`, preserving the no-auto-expand/no-hidden-text boundary. |
| Wrong region extraction | Split-layout, recommendation-heavy, company-promo, and strong-sidebar fixtures all passed final local QA. | High risk monitored | Current ranking preferred active detail panels and rejected sidebars/list cards in synthetic coverage. |
| Backend/credit boundary | Fixture harness tracks `backendCallAttempted` and `creditReservationReached`; all local extraction-only fixtures remained false. Backend smoke tests cover invalid-input credit safety. | High risk monitored | Invalid local extractions do not attempt backend/credit work; backend validation still requires environment-backed deployment QA. |

## Fix Log

- Added/updated synthetic fixtures under `scripts/fixtures/scanner-agent-browser/` for active right/left split layouts, company-promo-before-description, minimal valid job, recommendations-heavy pages, collapsed descriptions, malicious content, oversized content, missing metadata, and strong sidebar false positives.
- Added `run-all.html` local fixture runner and enhanced `scanner-fixture-harness.js` with expectation status and safe backend/credit markers.
- Updated `src/content/currentJobScan.js` metadata title inference so sentence-like description text is not promoted to a job title.
- Updated `src/lib/jobMetadata.js` to reject generic `career page` / `careers page` / `jobs page` metadata labels.
- Added scanner regression coverage in `scripts/check-safe-current-job-scan.js` for missing-title/company pages so valid job text can scan with safe unknown metadata.
- Updated `docs/linkedin-safe-manual-qa.md` to keep live LinkedIn QA human-prepared, single-page, and non-bulk.

## Regression Results

- `npm run test:safe-current-job`: passed.
- Agent Browser local fixture runner: `17/17` fixtures met expected pass/safe-fail outcomes.
- Final fixture summary:
  - Split layout active right panel: pass.
  - Split layout active left panel: pass.
  - Company promo before job description: pass.
  - LinkedIn-style split layout: pass.
  - LinkedIn-style company promo: pass.
  - LinkedIn-style collapsed description: safe-fail.
  - Generic job page: pass.
  - Minimal valid job: pass.
  - Weak/no job description: safe-fail.
  - Recommendations-heavy page: pass.
  - Collapsed description: safe-fail.
  - Malicious job text/content: pass with no fixture XSS marker.
  - Oversized job description/content: extraction bounded for local harness; backend validation remains covered by API/smoke tests.
  - Missing title/company: pass with `Unknown role` / `Unknown company`.
  - Wrong-sidebar strong signals: pass.
- `npm test`: passed.
- `npm run test:scan-credit-costs`: passed.
- `npm run smoke`: passed, `59/59` smoke checks. Smoke intentionally exercises OpenAI network-failure refund paths and logs bounded metadata only.
- `npm run build`: passed.
- `npm run build:extension`: passed.
- `npm run validate:extension`: passed for `dist/rolesift-private-test`.
- `git diff --check`: passed.
- `npm run lint`, `npm run typecheck`, and `npm run test:e2e` are not defined in `package.json`.

## Final Readiness Notes

- Local synthetic coverage now meets the sprint target for fixture-level reliability: 100% expected pass/safe-fail on 17 fixtures.
- This supports beta readiness for the extractor logic but does not prove live LinkedIn readiness.
- Live LinkedIn QA still requires the human-only one-page checklist in `docs/linkedin-safe-manual-qa.md`.
- Remaining scanner risks:
  - Real job boards can change DOMs in ways synthetic fixtures do not cover.
  - Installed-extension auth/account/credit persistence needs environment-backed manual QA.
  - Backend OpenAI/Supabase behaviour cannot be fully proven without configured production-like environment variables.
  - Very short real postings may safe-fail; this is preferable to confidently analysing irrelevant content.
