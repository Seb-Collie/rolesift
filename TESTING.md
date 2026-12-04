# RoleSift MVP Validation Testing

This checklist is for small university/course-based private MVP tests. The goal is to learn whether students change their application decision after one scan.

For a release candidate, complete the canonical `docs/pre-launch-manual-qa-plan.md` before launch. The shorter checklists in this file are not a substitute for the full launch run, evidence record, and go/no-go sign-off.

## Local Production Smoke Tests

Use the Node API server for API testing. Static file servers can render the website, but they cannot handle `/api/*` and will often return HTML fallback pages.

The default smoke command starts `server.js` itself on a free local port, runs API contract checks, then shuts the server down:

```bash
npm run smoke
```

To test an already-running local or deployed server instead, set:

```bash
ROLESIFT_SMOKE_BASE_URL=http://127.0.0.1:4173 npm run smoke
```

Smoke checks that can run without real service secrets:

- protected endpoints return `401` JSON when unauthenticated;
- unsupported API methods return JSON `METHOD_NOT_ALLOWED`;
- invalid scan input returns JSON `NO_JOB_TEXT`;
- missing OpenAI config returns JSON `AI_BACKEND_NOT_CONFIGURED` without recording credits;
- disabled paid checkout returns `CHECKOUT_DISABLED_FOR_LIMITED_ACCESS`;
- missing Stripe checkout config returns JSON `STRIPE_NOT_CONFIGURED`.

For separately authorized full end-to-end billing and AI scans, configure test-mode/local environment variables before running manual QA. Keep checkout flags false until the monthly quota migration and sandbox billing are verified; the following paid configuration is for that later acceptance step, not this foundation pass:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ROLESIFT_USE_OPENAI=true`
- `OPENAI_API_KEY`
- `OPENAI_MODEL` or scan-specific OpenAI model vars
- `PAID_CHECKOUT_ENABLED=true`
- `PUBLIC_PAID_CHECKOUT_ENABLED=true` when validating live pricing-page CTAs
- `STRIPE_SECRET_KEY`
- `STRIPE_PRO_MONTHLY_PRICE_ID` (new Pro £7.99 GBP/month)
- `ROLESIFT_PRO_OFFER_READY` (false until monthly quota and sandbox billing verification pass)
- `STRIPE_STARTER_PRICE_ID` (existing subscriptions only)
- `STRIPE_PLUS_PRICE_ID` (existing subscriptions only)
- `STRIPE_PRO_PLAN_PRICE_ID` (existing Pro subscriptions only)
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` (validated management-only portal)
- `STRIPE_RECONCILIATION_READY=true` after reconciliation verification
- `ROLESIFT_ACQUISITION_MODE=public_paid` only in the authorized acceptance environment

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

- Run `npm run build:extension:private` and confirm `dist/rolesift-private-test/manifest.json` exists.
- Run `npm run package:extension:private` and confirm `dist/rolesift-private-test.zip` exists with `manifest.json` at the ZIP root.
- Confirm the ZIP does not include `node_modules`, `.env` files, source maps, `.DS_Store`, raw test data, or unrelated local files.
- Fresh-install the unpacked folder or beta ZIP in Chrome.
- Confirm popup mode cards show Quick Check, Profile Match, and Application Strategy with 2/5/10 credit costs.
- Confirm unsupported pages show a useful selected-text or normal-job-page fallback.

## Privacy Reminder For Testers

Ask testers to use a redacted CV or a short profile summary. They should not paste national insurance numbers, passport details, home address, banking details, medical information, or anything they would not want processed by an AI system.

## Sample Job Descriptions

### Strong-Fit Graduate Role

Graduate Product Analyst, early-career role. You will support user research, analyse product usage data, prepare weekly insight reports, and work with product managers on experiments. Requirements: degree or equivalent experience, strong Excel or SQL basics, clear writing, curiosity about users, internship or project experience useful but not required. Salary listed. Hybrid location listed. Training provided.

### Maybe-Fit Role

Junior Marketing Operations Associate. Responsibilities include CRM updates, campaign reporting, stakeholder coordination, landing page checks, and weekly performance summaries. Requirements mention one year of experience preferred, strong Excel, attention to detail, comfort with ambiguity, and occasional office travel. Salary range missing. Application asks for CV and short task.

### Poor-Fit "Junior" Role

Junior Commercial Strategy Manager. Entry-level title, but description asks for three to five years of B2B SaaS experience, ownership of enterprise revenue targets, advanced Salesforce administration, paid trial project, and immediate client leadership. Salary not disclosed. Company details are vague and recruiter contact uses a personal email address.

## Metrics To Review After 10-25 Testers

- Scan completion rate.
- Percentage of scans with decision change.
- Average usefulness score.
- Average trust score.
- Percentage who would scan another job.
- Percentage who would pay or maybe pay during application season.
- Number of Low Potential verdicts and estimated hours saved.
- Comments mentioning vague, wrong, missing, or generic output.
- Whether students say it is more useful than asking ChatGPT manually.

## Minimum Evidence To Continue

- At least 60% of completed scans get usefulness score 7/10 or higher.
- At least 50% get trust score 7/10 or higher.
- At least 30% of scans change or clarify the user's application decision.
- At least 40% say they would scan another job.
- Several testers describe a concrete application they deprioritised, prioritised, or tailored because of the result.

## Evidence That Should Trigger A Pivot

- Users say the result feels generic or similar to ChatGPT.
- Users do not change decisions.
- Users do not scan more than one job.
- Users do not trust the verdict.
- Users want cover letters, job tracking, or auto-apply more than the decision layer.

Free/Pro foundation regression: `npm run test:free-pro-foundation` uses actual checkout/portal handlers with mocked Stripe and database responses. See `docs/free-pro-foundation.md` for the rollout gates and verification limits.
