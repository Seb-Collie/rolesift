# Scanner Manual QA Checklist

Use a development or preview build with a test account and non-sensitive test CV/profile data.

## 1. LinkedIn Visible Job Page

1. Log in to RoleSift in the extension.
2. Open a LinkedIn job URL in the form `https://www.linkedin.com/jobs/view/<job-id>/`.
3. Confirm the visible page is the specific job page, not a search/listing page.
4. Confirm the full job description or role body is visible.
5. Click `Scan this job`.
6. Confirm the scan button disables and loading UI appears immediately.
7. Confirm the result references actual visible role details.
8. Confirm title/company are correct, or safely shown as unknown/untitled if RoleSift cannot confidently detect them.

## 2. LinkedIn Split Layout

1. Open LinkedIn Jobs search/recommended with a selected job in the right-side detail panel.
2. Confirm the left pane contains multiple job cards.
3. Confirm the right pane contains the active job details.
4. Click `Scan this job`.
5. Confirm the result uses the right-side active detail text.
6. Confirm text from the left list, similar jobs, recommended jobs, nav, and footer is not included.

## 3. LinkedIn Collapsed Description

1. Open a LinkedIn job where the description is collapsed or only a preview is visible.
2. Click `Scan this job`.
3. Confirm RoleSift does not scan weak/partial list text.
4. Confirm the error instructs the user to expand/open the full job description or paste manually.
5. Expand the description manually.
6. Retry and confirm the scan can proceed if enough visible role text is present.

## 4. Generic Job Site

1. Open a supported non-LinkedIn job page if the domain policy allows direct scanning.
2. Confirm there is one visible job description in `main`, `article`, or an obvious job-detail region.
3. Click the scan entry point.
4. Confirm RoleSift scans the single visible job posting and does not capture site navigation, footer, or related jobs.

## 5. Failed Extraction

1. Open a LinkedIn jobs list with no selected detail panel, a recommendations-only feed, or a page where the visible panel is company/profile/promo content.
2. Click `Scan this job`.
3. Confirm no AI result is generated.
4. Confirm the error is specific and offers retry/manual paste or open-full-job guidance.
5. Confirm the UI returns to a usable state and retry is possible.
6. Confirm credits are not deducted.

## 6. Backend Validation Failure

1. Using a local/dev harness or controlled extension state, submit an invalid current-job payload with empty/weak/list text.
2. Confirm `/api/analyze-job` returns `NO_JOB_TEXT`, `JOB_TEXT_INVALID`, or `JOB_LISTING_PAGE`.
3. Confirm no OpenAI call is made.
4. Confirm no scan result is saved.
5. Confirm no credits are charged.

## 7. Scan History

1. Complete a successful scan.
2. Open scan history/dashboard.
3. Confirm the saved row shows the correct title/company when confidently detected.
4. Confirm unknown metadata is displayed with safe placeholders, not unrelated LinkedIn list/card metadata.
5. Confirm failed scans are not saved as successful or misleading scan-history rows.

## 8. Account / Credits

1. Log out of RoleSift and try to scan.
2. Confirm scanning is blocked or prompts login as expected.
3. Log in and confirm account/credits display.
4. Run a successful scan and confirm credits/account status refresh.
5. Run a failed extraction and confirm credits do not decrease.

## 9. Long-Running State

1. Use throttling or a slow backend/dev endpoint.
2. Click `Scan this job`.
3. Confirm loading appears immediately.
4. Wait past the long-running threshold.
5. Confirm long-running copy appears and the UI remains usable.
6. Confirm timeout/failure shows a clear recovery path.

## 10. Vercel Preview Check

1. Deploy or open the Vercel preview if applicable.
2. Confirm extension/backend URLs target the intended preview or production environment.
3. Run one successful scanner flow with a test account.
4. Confirm no server logs contain full raw CV text, auth tokens, API keys, or full raw job descriptions.
