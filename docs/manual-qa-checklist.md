# RoleSift Manual QA Checklist

_Last updated: 2026-05-31_

Record tester, environment, browser version, extension version, and pass/fail notes for each item.

## Core Flow 1: New Visitor

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open homepage on desktop and mobile. | RoleSift value proposition is clear, layout is readable, and no console errors appear. | |
| Click primary navigation links: Features, Scan types, Pricing, Login, Add to Chrome. | Links resolve to intended pages or the verified Chrome Web Store listing. | |
| Open privacy/security/support/legal pages. | Pages load, copy is consistent, and no old RoleCheck/MVP wording appears in primary user-facing copy. | |

## Core Flow 2: Signup, Login, Account

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Create account with a valid invite code. | User lands in the intended authenticated flow. | |
| Try signup without invite code where beta access is required. | User sees a clear blocked/invite message. | |
| Log in with an existing beta user. | Dashboard loads and protected APIs return current-user data only. | |
| Open settings/account page. | Plan, credits, profile, privacy controls, and logout are visible and accurate. | |
| Log out. | Session clears and protected pages redirect or show login guidance. | |

## Core Flow 3: Extension Install and Auth

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Install from the intended Chrome Web Store listing or load unpacked package. | Extension version matches the release candidate and loads without manifest errors. | |
| Open popup while logged out. | Popup explains login/connect state and does not expose account data. | |
| Connect extension auth. | Auth flow completes and tokens are stored only in extension storage, not page context. | |
| Open popup while logged in. | Credits/account state appears, scan button is usable when credits/access allow it. | |

## Core Flow 4: LinkedIn Visible Job Page

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open a full LinkedIn job page with the description visible. | Job detail is visible before scanning. | |
| Click Scan once. | Loading/progress state appears immediately and duplicate clicks are blocked. | |
| Wait for result. | Result reflects the visible job details, not profile/sidebar/company promo content. | |
| Check title/company metadata. | Correct if confidently extracted; otherwise safely unknown, not misleading. | |
| Check credits/account after success. | Credits deduct exactly according to intended scan type. | |

## Core Flow 5: LinkedIn Split Layout

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open LinkedIn jobs search/collection page with left list and right active job detail. | A selected job detail is visible on the right. | |
| Click Scan. | Scanner uses the right-side active job detail and avoids left job cards. | |
| Change selected job and scan again. | Metadata/result follows the newly selected active job. | |

## Core Flow 6: Collapsed or Partial Job Description

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open a LinkedIn job where the description is collapsed or incomplete. | Scanner either expands/uses visible content safely or rejects partial extraction. | |
| Click Scan. | If extraction is weak, user is told to expand/open the full job or paste manually. | |
| Confirm credits/history. | Failed extraction does not deduct credits or create misleading scan history. | |

## Core Flow 7: Generic Job Site

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open a supported non-LinkedIn job page. | Main/article job description is visible. | |
| Click Scan. | Scanner chooses the main job content and avoids navigation/footer/sidebar text. | |
| Scan a weak/no-description page. | Scanner rejects with a helpful recovery message. | |

## Core Flow 8: Manual Paste / Backend Validation

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Paste a valid realistic job description. | Scan succeeds if authenticated and credited. | |
| Paste empty, unrelated, or very short text. | API returns a validation error before AI/credit usage. | |
| Paste very large text. | API rejects oversized payload safely. | |
| Paste malicious script text in title/company/job text. | Text renders safely and does not execute. | |

## Core Flow 9: Scan History

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Complete a successful scan. | Scan appears in history with correct or safely unknown metadata. | |
| Expand a scan row. | Verdict, reasoning, risks, and next actions display without layout breakage. | |
| Review a failed scan. | Failed scan is not saved as a misleading history row. | |
| Add scan to applications if supported. | Application row is created once and linked to the scan. | |

## Core Flow 10: Applications

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open empty applications table. | Empty state explains manual add and scan-history path. | |
| Add application manually. | Required validation works and row persists. | |
| Update stage/deadline/next step/notes. | Changes save, survive refresh, and failures roll back with an error. | |
| Add from scan history. | Title/company/source/score copy safely from the selected scan. | |
| Try script tags in application fields. | Fields render as escaped text, not executable HTML. | |

## Core Flow 11: Credits, Payments, and Access

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Use account with zero credits. | Scan is blocked cleanly before AI usage. | |
| Try tampered checkout plan/price request. | Server rejects unknown/tampered values. | |
| Send webhook without Stripe signature in test tooling. | Server rejects the webhook. | |
| Replay a valid webhook event. | Idempotency prevents duplicate credit/subscription effects. | |

## Core Flow 12: Security and Data Isolation

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Call protected APIs without auth. | Routes return structured 401 responses. | |
| User A requests User B scan/application IDs if possible. | Server denies or scopes to User A only. | |
| Inspect extension/page contexts. | Auth tokens are not exposed to page scripts. | |
| Inspect production/staging logs after scans. | Logs contain bounded diagnostics only, not raw job/CV/user text. | |
| Visit `/site/dev-dashboard.html` and `/site/dev-setup.html` on preview/prod. | Routes return 404. | |

## Core Flow 13: Deployment Preview

| Step | Expected result | Pass/Fail notes |
| --- | --- | --- |
| Open Vercel preview homepage. | Page loads with security headers and no obvious console/runtime errors. | |
| Open `/dashboard/scans`, `/dashboard/applications`, `/settings`. | Protected routes load shell and require auth/API session correctly. | |
| Run scanner against preview API if configured. | API env, CORS, auth, OpenAI, Supabase, and credits all work end to end. | |
| Check cache headers on sensitive API responses. | Sensitive responses are not publicly cacheable. | |
