# RoleSift Scanner Agent Browser QA

_Started: 2026-05-31_

## Compliance Boundary

- Do not automate LinkedIn login, search, browsing, pagination, job-card clicking, Apply/Save/Follow/Profile actions, repeated scans, or bulk extraction.
- Live LinkedIn QA is limited to one manually prepared page state, if a human prepares it. No Agent Browser navigation on LinkedIn.
- Primary QA uses synthetic local fixtures and local/API tests.
- Do not store full raw LinkedIn job descriptions, auth tokens, cookies, CV text, or secrets in docs, screenshots, or logs.

## Scanner Architecture Map

### Extension Popup

- Entry point: `src/popup/popup.html`, `src/popup/popup.css`, `src/popup/popup.js`.
- User action: `startCurrentJobScan(scanType)` in `src/popup/popup.js`.
- Immediate UX controls:
  - `currentJobScanInProgress` prevents duplicate current-job scans.
  - `setCurrentJobScanBusy(true, scanType)` disables/buttons marks busy.
  - `renderPopupState()` renders the loading view before extraction.
  - `waitForPaint()` gives the loading state a chance to appear before content extraction/backend work.
  - `startScanLongRunningNotice(requestId)` shows longer-running copy if scan work takes unusually long.
- Popup builds the scanner payload from the content-script result and sends `SCAN_JOB` to the background/service worker.

### Content Script / Extraction

- Main scanner content script: `src/content/currentJobScan.js`.
- Exported testable API: `window.RoleSiftCurrentJobScan`.
- Important exported functions:
  - `getCurrentJobReadiness(options)`
  - `extractCurrentJobForScan(options)`
  - `extractCurrentJobForScanWithReadinessWait(options)`
  - `extractActiveJobPosting(doc, url)`
  - LinkedIn helpers such as `resolveLinkedInJobRoute`, `findLinkedInActiveJobContainer`, `validateLinkedInExtraction`, and `debugLinkedInExtraction`.
- LinkedIn-like extraction can be tested safely with synthetic pages by passing an explicit synthetic LinkedIn URL into the exported API. This does not automate LinkedIn.
- Candidate ranking prioritises active detail panels, About-the-job bounded regions, role-description markers, title/company proximity, visible text, and right/detail panel signals.
- Candidate rejection penalises left job lists, recommendation cards, company promo blocks, footers, hidden/zero-size candidates, and weak/non-job text.

### Background / Service Worker

- Entry point: `src/background/index.js`.
- Message `SCAN_JOB` calls `scanJob(...)`.
- Background validates message boundaries and sends the normalized scan payload through `src/lib/apiClient.js`.
- Background does not own billing, credits, AI calls, or database writes.

### Payload Normalization

- Client boundary: `src/lib/apiClient.js`.
- Normalizes/carries fields including `jobText`/`job_text`, `jobTitle`, `companyName`, `sourceUrl`, `sourceHost`, `sourceMode`, `scanQuality`, `descriptionState`, `extractionMethod`, `selectedExtractionPath`, LinkedIn diagnostics, and request IDs.
- Keeps scanner debug bounded and avoids persisting raw job descriptions outside normal scan flow.

### Backend Scan/Analyse

- Route: `api/analyze-job.js` via `POST /api/analyze-job`.
- Responsibilities:
  - method/body/auth checks,
  - rate limiting,
  - payload shape and size validation,
  - weak/no-job/LinkedIn contamination rejection before AI,
  - profile/access checks,
  - server-side credit reservation/finalization/refund,
  - OpenAI request,
  - structured result validation,
  - scan result persistence without raw job-description columns.
- Credit helpers: `api/scan-access.js`.

### Scan History / Applications

- Scan history API and mapping: `api/dashboard-data.js`.
- UI rendering: `site/app.js`.
- Application table API: `api/applications-data.js`.
- Dynamic fields are rendered as escaped text; failed scans should not appear as successful rows.

## Existing Scanner Test Coverage

- `npm run test:safe-current-job` / `scripts/check-safe-current-job-scan.js`
  - synthetic/current-job extraction fixtures,
  - LinkedIn-style active detail and bounded About-the-job logic,
  - rejection of weak/company/list content,
  - debug safety assertions.
- `npm run test:linkedin-snapshot` / `scripts/check-linkedin-snapshot-replay.js`
  - LinkedIn snapshot replay coverage.
- `npm run test:scan-validation` / `scripts/check-scan-payload-validation.js`
  - backend/client payload validation,
  - LinkedIn contamination rejection,
  - no raw job persistence assertions,
  - validation-before-credit assertions.
- `npm run smoke` / `scripts/smoke-api.js`
  - unauthenticated route checks,
  - invalid job text rejection,
  - credit reservation/refund/finalization,
  - rate limiting,
  - Stripe and static-surface security checks.

## Local Dev / Browser Tooling

- Local server: `npm run dev` or `node server.js` at `http://127.0.0.1:4173`.
- Build: `npm run build`.
- Extension build: `npm run build:extension`.
- Extension package validation: `npm run validate:extension`.
- Agent Browser skill workflow is available in Codex instructions, but the `agent-browser` executable was not on PATH during initial audit. Browser QA will attempt to use the CLI; if unavailable, this report will mark Agent Browser execution as blocked rather than faking evidence.

## Environment Variable Names Relevant To Scanner QA

- Supabase/auth: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- OpenAI: `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_QUICK`, `OPENAI_MODEL_FULL`, `OPENAI_MODEL_DEEP`, `ROLESIFT_USE_OPENAI`.
- Extension/auth: `EXTENSION_ID`, `ROLESIFT_EXTENSION_IDS`, `EXTENSION_AUTH_CODE_SECRET`.
- CORS/app: `ROLESIFT_ALLOWED_ORIGINS`, `ROLESIFT_STRICT_EXTENSION_CORS`, `ROLESIFT_ALLOW_LOCALHOST_CORS`, `ROLESIFT_APP_BASE_URL`.
- Rate/debug: `ROLESIFT_RATE_LIMIT_STORE`, `ROLESIFT_RATE_LIMIT_LOCAL_FALLBACK`, `ROLESIFT_DEBUG_SCAN_PAYLOAD`, `ROLESIFT_DEBUG_TIMING`, `ROLESIFT_DEBUG_TIMING_TOKEN`.

## QA Strategy

1. **Synthetic local fixtures** are the primary browser QA layer. They imitate common layouts without copying real LinkedIn HTML.
2. **Local backend/API validation** verifies invalid/oversized/malicious payload handling, no AI calls for invalid requests, and no credit deduction for validation failures.
3. **Non-LinkedIn public pages** are optional and limited to at most two pages if needed. No crawling, account creation, form submission, or bulk browsing.
4. **Live LinkedIn** remains manual-only unless a human prepares a single visible job page. Agent Browser must not navigate LinkedIn.

## Planned Local Fixture Cases

| Fixture | Expected outcome |
| --- | --- |
| `linkedin-style-split-layout.html` | Select active right/detail panel and avoid left list cards. |
| `linkedin-style-company-promo-before-job.html` | Avoid company promo and select role responsibilities/requirements. |
| `linkedin-style-collapsed-description.html` | Extract sufficient visible text or clearly ask user to expand/paste manually. |
| `generic-job-page.html` | Extract main/article job description with conservative metadata. |
| `weak-no-job-description.html` | Reject safely before backend/AI/credits. |
| `malicious-job-text.html` | Treat scripts/HTML/prompt-injection text as inert text; no execution/XSS. |
| `oversized-job-description.html` | Bound or reject oversized payload before expensive backend work. |

## Tests Completed

### Agent Browser Local Fixture QA

Agent Browser was run only against synthetic local files under `scripts/fixtures/scanner-agent-browser/`. No LinkedIn navigation, login, search, pagination, job-list clicking, or live LinkedIn extraction was automated.

| Fixture | Result | Evidence summary |
| --- | --- | --- |
| `linkedin-style-split-layout.html` | Pass | Extracted active right/detail role `Graduate Data Analyst` at `Northstar Analytics`; provider `linkedin`; confidence `high`; method `linkedin_about_anchor_bounded`; left-list trap text absent; backend/credit calls not reached. |
| `linkedin-style-company-promo-before-job.html` | Pass | Extracted role-specific responsibilities/requirements for `Client Operations Associate` at `Cedar Market Intelligence`; company promo trap text absent; backend/credit calls not reached. |
| `linkedin-style-collapsed-description.html` | Pass as safe failure | Rejected low-confidence/collapsed content with `LOW_CONFIDENCE_EXTRACTION` and user instruction to paste/expand manually; backend/credit calls not reached. |
| `generic-job-page.html` | Pass after fix | Initially used page header metadata; after fix extracts scoped `Graduate Support Analyst` / `Pioneer SaaS`; confidence `high`; backend/credit calls not reached. |
| `weak-no-job-description.html` | Pass | Rejected weak page chrome/company content with `LOW_CONFIDENCE_EXTRACTION`; backend/credit calls not reached. |
| `malicious-job-text.html` | Pass after fix | Initially surfaced tag-shaped metadata labels; after fix metadata is cleaned to `Security Analyst` / `Example Trust`; test confirmed fixture XSS flag stayed false. |
| `oversized-job-description.html` | Pass | Extracted bounded content for `Operations Graduate` / `Longform Logistics`; content script output remained below its current extraction cap; backend/credit calls not reached. |

### Backend / Local Validation

- `npm run test:safe-current-job` passed after adding a scoped generic metadata regression test.
- Full command sweep is recorded below in the command results section.

## Evidence

Screenshots were saved under `docs/scanner-agent-browser-evidence/`:

- `linkedin-style-split-layout.png`
- `linkedin-style-company-promo-before-job.png`
- `linkedin-style-collapsed-description.png`
- `generic-job-page-before-fix.png`
- `generic-job-page-after-fix.png`
- `weak-no-job-description.png`
- `malicious-job-text-before-fix.png`
- `malicious-job-text-after-fix.png`
- `oversized-job-description-before-fix.png`
- `oversized-job-description-after-fix.png`

Console/page-error checks returned no fixture page errors. Network evidence was limited to local `file://` fixture, stylesheet, harness, and scanner script loads.

## Bugs Found

- **Generic metadata scoping bug:** generic job pages could prefer the global page header over the selected job article title/company.
- **Unsafe-looking metadata labels:** malicious fixture metadata containing literal tag-shaped text could be carried into metadata strings even though it was rendered inert by the DOM.
- **Expected safe rejection:** collapsed/weak fixtures returned low-confidence extraction errors before backend/credit work. This is desired for beta safety, but live user copy should be manually checked in the installed extension.

## Fixes Made

- `src/content/currentJobScan.js`
  - Added scoped title/company extraction near the selected job description container.
  - Prefer enclosing `article`/`main`/job-posting contexts over generic page headings for metadata.
  - Added metadata label cleanup for tag-shaped strings before title/company selection.
  - Preserved user-initiated extraction behaviour and existing backend boundaries.
- `scripts/check-safe-current-job-scan.js`
  - Added a regression test proving generic metadata comes from the selected job context and strips tag-shaped metadata labels.
- `scripts/fixtures/scanner-agent-browser/`
  - Added synthetic local fixtures and harness for safe Agent Browser scanner QA.
- `docs/linkedin-safe-manual-qa.md`
  - Added a one-page, human-operated LinkedIn QA checklist with no automated LinkedIn browsing.

## Command Results

- `npx -y agent-browser@0.27.0 --session rolesift-fixture-qa ...`
  - Result: pass for local fixture QA listed above.
  - Notes: binary was not initially on PATH, so the pinned `npx` invocation was used. The browser session was stopped after evidence collection.
- `npm test`
  - Result: pass.
  - Notes: includes syntax checks, metadata/domain-policy tests, safe current-job extraction, LinkedIn snapshot replay, scan payload validation, structured scan result checks, dashboard/application checks, and extension message-boundary checks.
- `npm run smoke`
  - Result: 59/59 pass.
  - Notes: smoke uses a local test server and fake OpenAI failure paths to confirm refund/error behaviour; no live OpenAI call was required.
- `npm run build`
  - Result: pass; static files copied to `public/`.
- `npm run build:extension`
  - Result: pass; private-test extension copied to `dist/rolesift-private-test`.
- `npm run validate:extension`
  - Result: pass; extension package references validated.
- `git diff --check`
  - Result: pass.
- `npm run lint`
  - Result: not available; no `lint` script is defined in `package.json`.
- `npm run typecheck`
  - Result: not available; no `typecheck` script is defined in `package.json`.

## Remaining Manual QA Required

- One manually prepared LinkedIn visible-job scan with a human operating LinkedIn navigation/login.
- Extension popup UI with a real installed/unpacked extension, because local fixture API tests do not prove Chrome extension UI integration by themselves.
- Authenticated scan history/application persistence against a real test account if local credentials are not available.
- Optional, limited non-LinkedIn public page testing was skipped in this pass to keep evidence local, repeatable, and low-risk.
