# LinkedIn-Safe Manual QA Checklist

This checklist is for validating RoleSift on LinkedIn without automation that could resemble scraping, botting, bulk browsing, or unattended extraction.

Local synthetic fixture success does not prove live LinkedIn readiness. Live LinkedIn readiness requires this human-prepared, single-page manual pass; if it fails, debug with local fixtures rather than repeated LinkedIn scans.

## Safety Rules

- Open LinkedIn manually.
- Log in manually if needed.
- Navigate to one job manually.
- Expand the visible job description manually if needed.
- Do not use automated LinkedIn search, job browsing, pagination, list clicking, or repeated scanning.
- Do not click Apply, Easy Apply, Save, Follow, Connect, Message, profile links, company links, or similar LinkedIn actions during this QA pass.
- Do not run bulk or repeated LinkedIn tests.
- Do not store full raw LinkedIn job descriptions in QA notes, screenshots, logs, or docs.
- Record only pass/fail, high-level notes, and screenshots of the RoleSift UI if they do not include sensitive account data or full job text.

## Single-Page Test Flow

1. Open LinkedIn manually in the browser.
2. Log in manually if required.
3. Navigate manually to one specific job page.
4. Confirm the active visible job detail panel is open.
5. Expand the visible job description manually if LinkedIn has collapsed it.
6. Open the RoleSift extension popup.
7. Click RoleSift scan once.
8. Confirm loading appears immediately after clicking.
9. Confirm no duplicate scan can be launched while loading.
10. Confirm RoleSift does not interact with Apply, Save, Follow, profile, company, search, or pagination controls.
11. Confirm the result uses the visible active job, not the left-side list, recommendations, navigation, or company promo text.
12. Confirm title/company are correct or safely shown as unknown.
13. If the scan fails, confirm the error is clear and gives a manual recovery path.
14. Do not retry on more LinkedIn jobs in the same QA session. Debug any issue with local fixtures.

## Pass Criteria

- Scan is user-triggered from the RoleSift extension.
- Loading/progress feedback appears immediately.
- The visible active job description is the source of the result.
- Left-side job cards, recommendations, navigation, and company promo sections are ignored.
- No LinkedIn actions outside the RoleSift popup occur.
- Failed extraction does not save a misleading scan result.
- Failed extraction does not deduct credits.
- QA notes do not contain full raw LinkedIn job text.

## QA Log

| Date | Tester | Browser | LinkedIn page type | Result | Issue found | Screenshot reference if safe | Notes | Pass/fail |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |  |  |
