# RoleSift Security Hardening Checklist

Use this before private beta launch and again before public launch.

## Secrets and Environment

- [ ] No `.env` or `.env.*` files are tracked.
- [ ] `.env.example` contains placeholders only.
- [ ] Vercel has server-only values for Stripe, Supabase service role, OpenAI, and webhook secrets.
- [ ] Supabase service-role key is never present in site JS or extension files.
- [ ] Stripe secret key and webhook secret are never present in site JS or extension files.
- [ ] OpenAI/API provider key is server-only.
- [ ] Rotate any key that was ever committed, pasted into docs/screenshots, or shared externally.

## API Auth and Abuse Control

- [ ] `/api/analyze-job` requires auth before scan execution.
- [ ] Scan costs are enforced server-side.
- [ ] Rate limiting is active before expensive OpenAI/Stripe/Supabase work.
- [ ] Rate limiting uses shared production storage before public scale.
- [ ] API errors return JSON, not HTML fallback pages.
- [ ] Sensitive API responses use `Cache-Control: no-store`.
- [ ] Production CORS allowlist contains only trusted origins and the final Chrome extension origin.

## Input Validation

- [ ] `scan_type` is server-validated.
- [ ] `job_text` and CV/profile inputs have maximum lengths.
- [ ] CV/profile processing requires explicit consent where applicable.
- [ ] Checkout plan is server-validated.
- [ ] Feedback enums, scores, UUIDs, and text lengths are validated.
- [ ] AI prompts mark job/profile text as untrusted content.
- [ ] Extracted job text is rendered with safe text handling, not unsanitized HTML.

## Supabase

- [ ] All migrations are applied in production.
- [ ] RLS is enabled on user-owned tables.
- [ ] Two-user RLS test passes.
- [ ] Authenticated clients cannot update plan, credit, subscription, beta, or admin-only columns.
- [ ] Operational tables are service-role-only.
- [ ] `stripe_webhook_events` exists and records webhook events.
- [ ] `operational_error_events` exists if production monitoring is enabled.

## Stripe

- [ ] Webhook signature verification is configured with the live webhook secret.
- [ ] Webhook event idempotency is working.
- [ ] Checkout validates allowed plan IDs server-side.
- [ ] Live and test price IDs are separated.
- [ ] Success page does not grant paid status without webhook/server verification.
- [ ] Stripe product descriptions match current RoleSift plan allowances.

## Chrome Extension

- [ ] Manifest validates.
- [ ] Extension package includes no `.env`, secrets, or private docs.
- [ ] Host permissions are justified and no broader than needed.
- [ ] `web_accessible_resources` are minimal.
- [ ] No remote scripts, eval, or dynamic code loading.
- [ ] Extension token storage risk is documented and minimized.
- [ ] Message handlers validate known command types and reject unknown privileged actions.

## Web Security Headers

- [ ] `X-Content-Type-Options: nosniff`
- [ ] `Referrer-Policy: strict-origin-when-cross-origin`
- [ ] `X-Frame-Options: DENY`
- [ ] `Permissions-Policy` blocks unused powerful features.
- [ ] CSP blocks object embedding and framing.
- [ ] A stricter CSP is planned after inline scripts/styles are reduced.

## Logging and Monitoring

- [ ] Logs do not include raw CV/profile/job text.
- [ ] Logs do not include tokens, cookies, authorization headers, or Stripe signatures.
- [ ] Operational errors store sanitized metadata only.
- [ ] Scan failures, API exceptions, and webhook failures are visible in production logs/monitoring.

## Deployment Checks

- [ ] Run `npm install` with Node 22.x.
- [ ] Run `npm audit --audit-level=moderate`.
- [ ] Run `npm run check`.
- [ ] Run `npm run build:vercel`.
- [ ] Run `npm run smoke`.
- [ ] Run `npm run build:extension:private`.
- [ ] Run `npm run package:extension:private`.
- [ ] Run `npm run validate:extension`.
- [ ] Load the unpacked extension and verify auth, account status, scan, feedback, and supported-site detection.

## Before Public Launch

- [ ] Replace in-memory rate limiting with shared storage.
- [ ] Remove unnecessary public exposure of `src/**` from the Vercel site output.
- [ ] Consolidate endpoint CORS helpers into a single exact-origin implementation.
- [ ] Complete legal/privacy review for AI processing, profile data, payments, and extension permissions.
- [ ] Confirm Chrome Web Store privacy declarations match actual data use.
