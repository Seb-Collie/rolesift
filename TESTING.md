# RoleCheck MVP Validation Testing

This checklist is for small university/course-based private MVP tests. The goal is to learn whether students change their application decision after one scan.

## Manual Test Checklist

- User can open `/site/index.html`.
- User understands this is a student beta and not a guarantee or replacement for careers advice.
- User can log in or use the preview flow.
- User can paste or select a job description.
- User can add optional profile context or a redacted CV/profile summary.
- User sees the pre-scan question: "Before seeing the result, would you apply to this job?"
- User can submit Yes / Maybe / No before scan starts.
- Scan completes without exposing API keys or secrets.
- Result shows High Potential / Needs Review / Low Potential prominently.
- Quick Check result stays compact. Profile Match and Application Strategy may show deeper profile comparison, risks, CV emphasis, and strategy sections.
- User sees the post-result question: "After seeing this result, what will you do?"
- User can submit Prioritise / Consider after checking gaps / Deprioritise after the result.
- Extension feedback stays lightweight: no long textareas, pricing survey, or ChatGPT comparison prompts inside the extension.
- Optional simple usefulness feedback saves when `scan_validation_events` migration is applied.
- The full beta feedback form lives at `/site/feedback.html` and saves to `beta_feedback` when that migration is applied.
- If a feedback migration is missing, the UI shows a clear save error and the scan result remains usable.
- Dashboard shows real scan metrics and validation signals when authenticated.
- No raw CV text is logged to the console.
- No raw CV text or raw job description is stored by the scan validation table or the beta feedback table.
- Mobile/narrow layout remains usable.
- User can scan another job.

## Scan Tier Regression Checks

- Scan result list sections must render both string arrays and object arrays without showing `[object Object]`.
- Profile Match and Application Strategy result sections should display readable CV evidence, missing requirements, transferable strengths, gaps to address, screening risks, CV emphasis, and strategy steps when present.
- Quick Check remains compact and does not show Profile Match or Application Strategy sections by default.
- Upgrade CTAs must show the exact credit cost before the user confirms. Current behaviour charges the full selected tier cost for a new higher-tier scan; difference-only upgrade charging is a TODO until stable same-job upgrade session tracking and ledger adjustment records exist.
- In the popup/overlay flow, answering the before-scan Yes / Maybe / No question must move the user to scan-level confirmation. It must not start the scan until the user explicitly clicks the scan confirmation button.

## Feedback Regression Checks

- Extension before-scan decision appears once and does not auto-start a scan.
- Extension after-scan decision appears once after a result.
- Extension does not show long feedback boxes, pricing questions, or ChatGPT comparison questions.
- Dashboard, settings, profile/menu, and extension setup link to the same `/site/feedback.html` page.
- `/site/feedback.html` asks for usefulness, trust, reuse intent, decision impact, most useful part, what felt wrong/vague, parts used, willingness to pay, and optional comments.
- Feedback page warns users not to include sensitive personal information, full CV text, or private job application details.
- Admin validation dashboard separates scan-specific before/after decision metrics from general beta feedback.

## Chrome Extension Beta Packaging Checks

- Run `npm run build:extension:private` and confirm `dist/rolecheck-private-test/manifest.json` exists.
- Run `npm run package:extension:private` and confirm `dist/rolecheck-private-test.zip` exists with `manifest.json` at the ZIP root.
- Confirm the ZIP does not include `node_modules`, `.env` files, source maps, `.DS_Store`, raw test data, or unrelated local files.
- Fresh-install the unpacked folder or beta ZIP in Chrome.
- Confirm popup mode cards show Quick Check, Profile Match, and Application Strategy with 2/5/10 credit costs.
- Confirm unsupported pages show a useful selected-text or normal-job-page fallback.

## Privacy Remi