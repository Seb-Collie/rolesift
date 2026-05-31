# Scanner Full Fix Audit

Date: 2026-05-28

## Status

- Audit-first pass completed before scanner implementation edits.
- Repository rules read:
  - `../CODEX_RULES.md`
  - `../supabase/CODEX_RULES.md`
- Operating constraint confirmed: scanner must remain user-initiated, backend owns auth/credits/AI, content scripts only detect/extract active job text, and production logs must not contain raw CV/profile text or full raw job descriptions.

## Current Scanner Architecture Map

### Extension entry points

- `manifest.json`
  - MV3 extension.
  - Popup/side panel entry: `src/popup/popup.html`, `src/popup/popup.js`, `src/popup/popup.css`.
  - Background service worker: `src/background/index.js`.
  - Automatic content script is only `src/content/siteAuthBridge.js` for RoleSift site auth bridging.
  - Job-site scanner scripts are injected only after user action through `activeTab`, `chrome.scripting.executeScript`, and optional host access.

### Popup / scan UI

- `src/popup/popup.js`
  - `startCurrentJobScan(scanType)` handles user-initiated restricted/private active-job scans.
  - It sets busy state before tab lookup/extraction, blocks duplicate submissions with `currentJobScanInProgress` and `activeManualScanRequestId`, starts a long-running notice timer, and renders state before awaiting extraction.
  - `tryExtractActiveJobWithTemporaryAccess(tabId)` injects `src/content/currentJobScan.js` and sends `ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8`.
  - Backend scan is requested through runtime message `SCAN_JOB`.
- `src/popup/popup.html` / `src/popup/popup.css`
  - Contain scan CTA/result/loading/debug surfaces.

### Background / service worker

- `src/background/index.js`
  - Handles `SCAN_JOB`.
  - Performs local prevalidation with `invalidScanJobDescriptionReason`.
  - Loads profile/account/cache, obtains backend auth token, and calls `RoleSiftApiClient.analyzeJob`.
  - Keeps a local extension cache keyed by canonical job description hash.
  - Strips some internal timing/profile details from content-script responses.

### Content scripts / extraction

- `src/content/currentJobScan.js`
  - Restricted-site, user-initiated current-job helper.
  - Message API:
    - readiness: `ROLESIFT_GET_ACTIVE_JOB_READINESS_V8`
    - extraction: `ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8`
    - debug: `ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_V4`
  - Current helper version: `active-job-visible-anchor-v1`.
  - LinkedIn extraction path:
    - `extractCurrentJobForScanWithReadinessWait`
    - `extractCurrentJobForScan`
    - `extractActiveJobPosting`
    - `extractLinkedInActiveJobPosting`
    - `findLinkedInJobPostingContainer`
    - `findLinkedInAboutAnchorBoundedContainer`
    - `collectLinkedInActiveColumnCandidates`
    - `extractLinkedInJobFromContainer`
    - `validateLinkedInExtraction`
  - Generic extraction path:
    - structured job posting / JSON-LD first, then DOM main/article/job-detail text.
- `src/content/index.js`
  - Direct overlay scanner for approved direct sources and selected-text flows.
- Existing generic extractors:
  - `src/content/extractors/linkedinJobs.js`
  - `src/content/extractors/genericJobBoards.js`
  - `src/content/extractors/genericSelection.js`
  - `src/content/extractors/universalJobPosting.js`
  - `src/content/extractors/googleJobs.js`

### Payload / API boundary

- `src/lib/apiClient.js`
  - `buildAnalysisPayload` normalizes extension job objects into backend payloads.
  - Boundary uses snake_case plus compatibility fields:
    - `job_text`
    - `jobDescription`
    - `scan_type`
    - `source_mode`
    - `source_url`
    - `source_domain`
    - `description_state`
    - `scan_quality`
    - `extraction_method`
    - `selected_extraction_path`
    - nested `jobMetadata`
  - Prevalidates job text before network request.

### Backend analyse route

- `api/analyze-job.js`
  - POST `/api/analyze-job`.
  - Auth is required through `getAuthenticatedUser(req)`.
  - `validateAnalysisPayload` runs before cache lookup, credit allowance, credit reservation, and OpenAI.
  - `validateAnalysisSourceMetadata` enforces trusted scanner source metadata.
  - `invalidLinkedInCurrentJobPayloadReason` rejects stale/unsafe LinkedIn active-job payloads.
  - `sendOpenAIRequest` and prompt construction run only after validation.
  - `storeScanResult` saves scan metadata/result JSON, not raw job description.

### Prompt / AI scan logic

- `api/analyze-job.js`
  - `buildProviderPrompt` validates prompt input again and constructs the OpenAI request.
  - Prompt includes validated job description, compact profile/CV context, metadata, and structured output instructions.

### Scan history / persistence

- `api/analyze-job.js`
  - `buildScanCacheKey` fingerprints user, source URL, sanitized title/company, job text hash, and CV/profile hash.
  - `storeScanResult` writes scan result metadata to `scan_results`:
    - title/company/source URL/source domain/source mode
    - description state/scan quality/extraction method
    - result JSON and structured fields
    - `rawJobDescriptionPersisted: false` is explicitly recorded in debug.
- `api/dashboard-data.js`
  - `readScanHistory` and `readScanHistoryDetail` read user-scoped `scan_results`.
  - `sanitizeScanResult` displays safe fallbacks: `Untitled scan`, `Unknown company`.

### Account / credit gating

- `api/analyze-job.js`
  - Bad extraction/validation is rejected before `reserveScanCredits`.
  - Credits are reserved only after authentication, payload validation, cache lookup, profile checks, allowance checks, and OpenAI configuration checks.
  - Reservation is finalized only after AI result and safe persistence; failures refund/rescind reservation.
- `src/background/index.js`
  - Backend scans require an access token. Missing token returns a logged-out error.

### Debug / logging

- Popup/background/content support gated scanner debug via `localStorage.rolesift_debug_scanner`.
- Debug payloads include bounded previews, text lengths, selected path, candidate counts, rejection reasons, route type, helper version, and timing.
- Full raw job descriptions and CV text are not intentionally persisted or included in production debug responses.
- Risk: backend rejection currently uses `console.warn("RoleSift LinkedIn current-job extraction rejected", diagnostic)`. The diagnostic appears bounded and metadata-focused, but this needs verification after changes.

### Test / smoke / verification scripts

- `npm run check`: node syntax checks across API, scripts, extension, popup, and site files.
- `npm test`: aggregate suite.
- Scanner-specific:
  - `npm run test:safe-current-job`
  - `npm run test:linkedin-snapshot`
  - `npm run test:scan-validation`
  - `npm run test:long-page-extraction`
  - `npm run test:universal-extraction`
  - `npm run test:message-boundaries`
- Build/packaging:
  - `npm run build`
  - `npm run build:extension`
  - `npm run validate:extension`
- Smoke:
  - `npm run smoke`

## End-To-End Scan Flow

1. User clicks `Scan this job` in the popup/side panel.
2. Popup immediately sets scan busy state, disables duplicate submissions, starts long-running timer, and renders loading UI.
3. Popup resolves active tab and verifies the tab is in restricted/private current-job scan mode.
4. Popup injects `src/content/currentJobScan.js` with temporary active-tab access.
5. Popup sends `ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8`.
6. Content helper waits briefly for LinkedIn detail readiness when needed, ranks active job candidates, validates text quality and metadata, and returns either:
   - a normalized active-job object, or
   - a blocked extraction error with user action data and safe debug.
7. Popup builds a restricted-source job payload, applies frontend contamination checks, and sends `SCAN_JOB` to the background.
8. Background prevalidates canonical job text and rejects empty/listing/weak payloads before backend call.
9. Background sends the normalized payload to `/api/analyze-job`.
10. Backend authenticates user, validates payload/source metadata/content, checks cache/profile/allowance, reserves credits, calls OpenAI, stores result, finalizes credits, and returns result.
11. Popup renders result or a recovery error. Successful backend scans are shown and saved in scan history.

## Diagnosis: Likely Failure Points

### 1. Scan button delay

Evidence:
- `startCurrentJobScan` sets busy state and renders before extraction, which is good.
- `tryExtractActiveJobWithTemporaryAccess` waits only 5000ms for the extraction message, while the content helper can wait up to 3600ms for LinkedIn readiness before doing extraction/debug work.

Risk:
- Slow LinkedIn pages, helper injection, or readiness retry can consume most of the 5000ms timeout and return a generic no-text failure even though the active detail appears shortly after.

Fix needed:
- Give the explicit extraction message enough timeout margin and return a clearer timeout error when the helper times out.

### 2. Wrong page area extraction

Evidence:
- Current helper strongly prioritizes bounded visible `About the job` anchors and rejects left-list/recommended/company-promo candidates.
- Existing tests cover two-pane right-panel selection, left-list avoidance, promo rejection, footer rejection, current-job-id mismatch, and stale hidden panel rejection.

Risk:
- `findLinkedInJobPostingContainer` returns the anchor-bounded result immediately on direct LinkedIn job views even when no anchor-bounded container is found. That skips active-detail/main candidate ranking on direct pages that have strong visible role text under headings like `Role overview`, `Responsibilities`, or `Requirements` but no exact `About the job` anchor.
- `extractLinkedInJobDescription` currently returns empty text if no `About the job` anchor is present, even when the active detail panel contains clear job-description prose.

Fix needed:
- Add a constrained active-detail fallback after anchor search, still user-initiated and still restricted to visible active job containers.
- This fallback should be accepted only with strong direct active-panel evidence, sufficient role-spec signals, enough text, and no listing/promo contamination.

### 3. Fragile LinkedIn extraction

Evidence:
- The code already avoids relying on a single class and uses text density, geometry, job ID, visible text anchors, viewport probing, selector families, and rejection reasons.
- It still uses the exact `About the job` anchor as a hard acceptance gate across content, background, frontend API client, and backend validation.

Risk:
- LinkedIn layout copy changes or localized/alternate headings can cause false negatives.

Fix needed:
- Preserve the anchor path as highest confidence, but add an explicit named extraction path for strong active detail panels without an exact anchor.

### 4. Weak text quality validation

Evidence:
- Client/background/backend minimum for auto current job text is effectively 500 chars.
- Repeated job card/listing/company promo checks exist in all three layers.

Risk:
- New active-detail fallback must not weaken these checks.

Fix needed:
- Keep backend and client validation strict: reject below 500 chars, listing patterns, promo content, weak role signals, missing active panel evidence, and unaccepted extraction paths.

### 5. Metadata bugs

Evidence:
- Metadata is sanitized in `src/lib/jobMetadata.js`.
- LinkedIn extraction uses active-region header selectors/text and rejects missing title/company unless the body has strong direct-anchor evidence.
- Scan history falls back to `Untitled scan` / `Unknown company`.

Risk:
- Current hard identity gate can reject good active job text if title/company is unavailable.
- Relaxing it broadly would let misleading scan history through.

Fix needed:
- Allow low-confidence/missing metadata only for high-confidence active-detail body extraction.
- Keep sanitized empty metadata and safe UI placeholders rather than inventing title/company.

### 6. Payload mismatch

Evidence:
- The payload is intentionally mixed at the network boundary for compatibility, but `buildAnalysisPayload` normalizes canonical description and metadata.
- Existing tests assert snake_case/camelCase normalization.

Risk:
- New extraction path must be added consistently to content, popup/debug, API client, background, backend, and tests.

Fix needed:
- Add the new selected extraction path to all accepted path sets and validation fixtures.

### 7. Error handling

Evidence:
- Popup has specific UI for `NO_JOB_TEXT`, `JOB_LISTING_PAGE`, `JOB_TEXT_INVALID`, stale cache, LinkedIn unavailable, and optional full-job-page handoff.

Risk:
- Helper timeout currently collapses to `NO_ACTIVE_JOB_TEXT`, which does not tell the user the page may still be loading.

Fix needed:
- Add a specific extraction timeout result with retry/expand/paste guidance.

### 8. Save/history issues

Evidence:
- Failed extraction returns before background/API and cannot be saved.
- Backend validation failure occurs before credit reservation and before `storeScanResult`.
- `storeScanResult` persists metadata/result but not raw description.

Risk:
- Bad metadata could still be saved for successful scans if extracted from the wrong candidate.

Fix needed:
- Keep active-region metadata linking and placeholders; do not introduce LLM-inferred metadata into history.

### 9. Security/privacy issues

Evidence:
- Scanner helper is not auto-injected on job sites; injection is user-initiated.
- API route requires auth.
- Credits are server-owned.
- Debug output is gated and bounded.

Risk:
- Any new debug or tests must not add full raw CV/profile/job text production logging.

Fix needed:
- Keep debug bounded to lengths, counts, paths, rejection reasons, and short previews only.

## Planned Implementation Boundary

Likely files to change:

- `src/content/currentJobScan.js`
  - Add a named active-detail fallback extraction path.
  - Rank active visible detail/main containers after failed anchor-bounded search.
  - Extract description prose from strong active panels without exact `About the job` anchors.
  - Keep list/promo/footer/zero-size rejection.
  - Preserve safe debug metadata.
- `src/lib/apiClient.js`
  - Accept the new selected extraction path only when accompanying current-job metadata is strong.
- `src/background/index.js`
  - Mirror accepted-path validation and improve timeout/error/debug messaging if needed.
- `api/analyze-job.js`
  - Mirror accepted-path validation before AI/credits and keep safe missing-metadata behavior.
- `src/popup/popup.js`
  - Increase extraction timeout margin and return a clearer helper timeout message.
- `scripts/check-safe-current-job-scan.js`
  - Add/update fixtures for active-detail fallback, left-list avoidance, promo-before-description, weak/no-description rejection, and metadata behavior.
- `scripts/check-scan-payload-validation.js`
  - Add backend/frontend payload validation tests for the new extraction path and invalid text rejection.
- `docs/scanner-manual-qa.md`
  - Add manual QA checklist requested by the task.

Out of scope unless tests force it:

- Pricing, Stripe, auth design, Supabase schema, Vercel config, deployment config.
- Automatic background scraping.
- New dependencies.
- Broad dashboard/UI redesigns.

## Test Plan Before Implementation

Targeted first:

1. `npm run test:safe-current-job`
2. `npm run test:scan-validation`
3. `npm run test:linkedin-snapshot`

After implementation:

1. Add/update fixture tests in `scripts/check-safe-current-job-scan.js`.
2. Add/update backend payload validation tests in `scripts/check-scan-payload-validation.js`.
3. Run:
   - `npm run check`
   - `npm run test:safe-current-job`
   - `npm run test:scan-validation`
   - `npm run test:linkedin-snapshot`
   - `npm test`
   - `npm run build`
   - `npm run build:extension`
   - `npm run validate:extension`
   - `npm run smoke` if local environment permits.

Manual QA to document separately:

- LinkedIn visible job page.
- LinkedIn split layout.
- LinkedIn collapsed description.
- Generic job site.
- Failed extraction.
- Backend validation failure.
- Scan history.
- Account/credits.

## Initial Security / Privacy Findings

- Extraction remains user-initiated.
- The helper does not click, scroll, or navigate page controls; existing test enforces this.
- Backend route requires auth and does not trust client-side credit state.
- Bad extraction/validation occurs before AI call and before credit reservation.
- Raw job descriptions are used for analysis and fingerprinting but not stored as scan-history fields.
- Existing debug uses bounded previews; final pass must verify any new debug follows that pattern.

## Implementation Log

### 2026-05-28 scanner repair

- Added a named LinkedIn extraction path, `linkedin_active_detail_panel`, for strong visible active-detail panels that do not expose an exact visible `About the job` anchor.
- Kept the visible `About the job` anchor path as the preferred/highest-confidence route.
- Changed direct LinkedIn job extraction so a failed anchor search no longer prevents visible active-detail candidate ranking.
- Added active-detail body trimming that removes header/location/action chrome and stops at LinkedIn recommendation/company/footer boundaries.
- Added strict active-detail acceptance guards in:
  - `src/content/currentJobScan.js`
  - `src/lib/apiClient.js`
  - `src/background/index.js`
  - `api/analyze-job.js`
- The guard requires a LinkedIn jobs route, direct-main or right-detail container evidence, sufficient text length, role-specific signal score, readable current-job text, and no explicit active-panel/column failure.
- Preserved conservative metadata handling: missing/low-confidence title or company is allowed only with a strong body extraction, and downstream metadata sanitization keeps safe placeholders instead of inventing values.
- Increased popup extraction timeout from 5 seconds to 9.5 seconds to leave room for helper injection/readiness waits.
- Added a specific extraction-timeout failure message that tells the user to make the detail panel visible, retry, or paste the description manually.
- Extended scanner fixture tests for:
  - LinkedIn split layout with active right-side detail text and left-list noise.
  - Direct/collection/search pages with clear role prose but no exact `About the job` label.
  - Hidden/zero-size anchor cases.
  - Footer/company/list/recommended content rejection.
  - Unknown title/company safe-placeholder behavior.
  - Active-detail payload validation acceptance and weak active-detail rejection.
- Added `docs/scanner-manual-qa.md` with the requested manual QA checklist.

## Files Changed For Scanner Repair

- `src/content/currentJobScan.js`
- `src/lib/apiClient.js`
- `src/background/index.js`
- `api/analyze-job.js`
- `src/popup/popup.js`
- `scripts/check-safe-current-job-scan.js`
- `scripts/check-scan-payload-validation.js`
- `docs/scanner-full-fix-audit.md`
- `docs/scanner-manual-qa.md`

Note: the working tree also contains pre-existing unrelated modifications from earlier work in application/dashboard/site/build scripts. They were not reverted or folded into this scanner repair.

## Tests And Checks Run

- `npm run test:safe-current-job` - pass.
- `npm run test:scan-validation` - pass. Negative validation fixtures print bounded rejection diagnostics.
- `npm run test:linkedin-snapshot` - pass.
- `npm run check` - pass.
- `npm test` - pass.
- `npm run build` - pass.
- `npm run build:extension` - pass.
- `npm run validate:extension` - pass.
- `npm run smoke` - pass, 58/58.
- `npm run test:universal-extraction` - pass.
- `npm run test:scan-calibration` - pass.
- `npm run test:long-page` - failed because this script does not exist.
- `npm run test:long-page-extraction` - pass.
- `npm run test:scan-credit-costs` - pass.
- `npm run env:audit` - pass with warnings.
- `git diff --check` - pass.

## Test Notes

- No `lint` or `typecheck` script exists in `package.json`; `npm run check` is the available syntax/static check.
- `npm run env:audit` warnings:
  - `SUPABASE_DB_URL` is present and must remain local/server-only.
  - Legacy Stripe env names are present but ignored; this scanner repair did not change Stripe config.
- Real LinkedIn/manual extension QA was not run in a logged-in browser session. The fixture and snapshot tests cover the repaired extraction logic, but production beta readiness still requires the manual QA checklist.

## Final Security / Privacy Review

- User initiation: preserved. Job-site scanner helper remains injected only after a scan click or explicit debug action.
- Background scraping: not introduced. The helper does not auto-run on LinkedIn/job sites.
- Raw job text persistence: unchanged. Backend stores scan result metadata and structured result data, not raw job descriptions.
- Logs/debug: new diagnostics are metadata/count/path/reason based. Existing scanner rejection diagnostics include bounded previews, not full descriptions or CV/profile text.
- Auth: `/api/analyze-job` remains authenticated before scan work proceeds.
- Credits: backend validation still happens before credit reservation; extraction failures and validation failures do not spend AI tokens or deduct credits.
- Client trust: credits and scan allowance remain server-owned. Client-side metadata is validated again in background and backend.
- Scan history isolation: read/write remains user-scoped through existing Supabase access patterns.
- Error leakage: user-facing errors are specific but do not expose server stack traces, keys, tokens, or provider internals.
- CORS/extension origin handling: smoke confirms protected APIs reject arbitrary Chrome extension origins in production and preserve local development origins.

## Remaining Risks

- LinkedIn can change DOM and copy at any time. The new active-detail path is heuristic and stricter than a simple selector, but still needs real-page beta observation.
- Bounded backend rejection previews are useful for diagnosis, but a future privacy-hardening pass could gate them behind a non-production/debug flag.
- The active-detail fallback intentionally accepts strong job prose without exact `About the job`. This should reduce false negatives, but manual QA should verify it does not accept company overview pages with unusually role-like copy.
- Real OpenAI quality could not be verified against live provider output in manual browser flow during this pass; smoke uses mocked/failure paths for API behavior.

## Blockers

- No code blocker remains from local automated verification.
- Manual QA requires a logged-in browser extension session and live LinkedIn/non-LinkedIn job pages.

## Follow-Ups

- Run the manual checklist in `docs/scanner-manual-qa.md` against a Vercel preview and a loaded unpacked extension from `dist/rolesift-private-test`.
- Consider gating backend scanner rejection diagnostics behind an explicit debug env while preserving enough metadata for support triage.
- Capture a small set of fresh anonymized LinkedIn DOM snapshots after beta testing to keep fixture coverage aligned with current layouts.
