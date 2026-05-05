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
- Result includes verdict explanation, top reasons, biggest blocker, how to improve fit, Graduate Fit Breakdown, time-worthiness, estimated time saved, and confidence.
- User sees the post-result question: "After seeing this result, what will you do?"
- User can submit usefulness score, trust score, most useful part, what felt wrong or missing, scan-again intent, willingness-to-pay intent, and optional ChatGPT comparison.
- Feedback saves when `scan_validation_events` migration is applied.
- If feedback migration is missing, the UI shows a clear save error and the scan result remains usable.
- Dashboard shows real scan metrics and validation signals when authenticated.
- No raw CV text is logged to the console.
- No raw CV text or raw job description is stored by the validation feedback table.
- Mobile/narrow layout remains usable.
- User can scan another job.

## Scan Tier Regression Checks

- Scan result list sections must render both string arrays and object arrays without showing `[object Object]`.
- Profile Match and Application Strategy result sections should display readable CV evidence, missing requirements, transferable strengths, gaps to address, screening risks, CV emphasis, and strategy steps when present.
- Quick Check remains compact and does not show Profile Match or Application Strategy sections by default.
- Upgrade CTAs must show the exact credit cost before the user confirms. Current behaviour charges the full selected tier cost for a new higher-tier scan; difference-only upgrade charging is a TODO until stable same-job upgrade session tracking and ledger adjustment records exist.
- In the popup/overlay flow, answering the before-scan Yes / Maybe / No question must move the user to scan-level confirmation. It must not start the scan until the user explicitly clicks the scan confirmation button.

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
