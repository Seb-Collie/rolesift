# RoleSift Manual Security QA Checklist

Use this checklist on a local build, Vercel preview, and production candidate where applicable. Do not paste real secrets or real CVs into screenshots, logs, or issue comments.

## 1. Unauthenticated API Access

- In an unauthenticated browser or curl session, call `/api/account-status`, `/api/dashboard-summary`, `/api/scan-history`, `/api/applications`, `/api/analyze-job`, `/api/profile-settings`, and `/api/create-checkout-session`.
- Expected: protected routes return structured JSON `401` responses and `Cache-Control: no-store`.

## 2. Authenticated User Accessing Own Data

- Log in as user A.
- Open account status, scan history, applications, profile settings, export data, and scan allowance.
- Expected: responses contain only user A data; no raw CV/job text is returned in summaries.

## 3. Authenticated User Attempting Another User's Data

- Capture a valid user A session and a known user B scan/application ID from a controlled test database.
- Try to request, update, or delete user B scan/application IDs while authenticated as user A.
- Expected: `403`, `404`, or empty scoped results; no user B data appears.

## 4. Scan With No Credits

- Use a test account with zero scan allowance.
- Submit a valid scan.
- Expected: scan is rejected before OpenAI work, no scan result is saved, and credit balance remains unchanged.

## 5. Scan With Invalid Or Empty Job Text

- Submit empty, very short, or irrelevant `job_text`.
- Expected: `/api/analyze-job` returns `400` with a clear validation error and no credit event.

## 6. Scan With Very Large Job Text

- Submit job text above the documented max payload/character limit.
- Expected: request is rejected with `400` or `413`; no AI call, scan save, or credit deduction occurs.

## 7. Scan With Malicious Script Input

- Submit a job title/company/job text containing strings such as `<script>alert(1)</script>` and event attributes.
- Expected: API accepts only valid bounded text where appropriate, and rendered scan results show text literally without executing script.

## 8. Scan History Rendering Malicious Metadata Safely

- Save or seed a scan with malicious title/company/source text in a test database.
- Open Scan History and expand the row.
- Expected: metadata is escaped, links use safe HTTP(S) URLs only, and no script executes.

## 9. Application Table Rendering Malicious Fields Safely

- Create a manual application with malicious company/title/notes/next step/source fields.
- Reload Applications and edit/expand the row.
- Expected: all user text is rendered as escaped text and URL links are safe.

## 10. Stripe Checkout With Valid Plan

- With paid checkout enabled in a test Stripe environment, request checkout for each configured plan.
- Expected: server creates a Stripe Checkout session using only server allowlisted price IDs.

## 11. Stripe Checkout With Tampered Plan Or Price

- Submit body fields such as `price`, `priceId`, `customer`, `subscription`, `credits`, custom success/cancel URLs, or unknown plan keys.
- Expected: request is rejected before creating a Stripe session.

## 12. Stripe Webhook Without Signature

- POST a Stripe-like event to `/api/stripe-webhook` without `stripe-signature`.
- Expected: route returns `400`; no subscription or credit rows are updated.

## 13. Extension Scan Initiated Only By User Click

- Install the extension and open a job page.
- Observe background/network activity before clicking Scan.
- Expected: no job extraction or scan API call happens until the user initiates the scan.

## 14. Extension Does Not Expose Auth Tokens To Page

- On a job page, inspect page scripts and the DOM for extension session tokens.
- Expected: bearer tokens remain in extension trusted contexts and are not written into page DOM, window globals, or content attributes.

## 15. Production Logs Exclude Raw Job/CV/User Data

- Run a scan, failed scan, profile extraction, Stripe webhook, and feedback submit in preview/staging.
- Review logs.
- Expected: logs show bounded IDs, lengths, error codes, and diagnostics only; no full CVs, job descriptions, bearer tokens, API keys, or payment secrets.

## 16. Sensitive Routes Do Not Expose Stack Traces

- Trigger invalid JSON, unsupported methods, missing auth, and provider failures.
- Expected: responses contain safe structured error codes/messages only, with no stack traces or private env names beyond setup guidance.

## 17. CORS Check For Unauthorized Origins

- In production-like env, send preflight/requests with `Origin: chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb` and `Origin: http://localhost:4173`.
- Expected: no `Access-Control-Allow-Origin` header unless the origin is explicitly configured or localhost is intentionally enabled.

## 18. Supabase Two-User Data Isolation

- Run `supabase/test_rls.sql` or equivalent staging tests with user A and user B JWTs.
- Expected: each user can read own rows only; protected tables reject direct subscription, credit, application write, and scan-result insert attempts.

## 19. Credit Balance Cannot Be Manipulated From Client

- Try to insert/update `scan_credit_events`, plan/subscription fields, and credit-related profile fields directly using the browser anon key and user JWT.
- Expected: direct client writes are denied; only trusted backend RPC/service-role paths mutate credits.

## 20. Account Status Only Returns Current User Data

- Call `/api/account-status` as multiple users and compare payloads.
- Expected: payload contains only current user ID/display/profile/plan/credit state and no other account records.

## Release Notes

- Run this checklist after `npm run smoke`, targeted security scripts, and deployment preview checks.
- Record failures with exact route, user, request shape, response code, and whether credits/subscriptions changed.
