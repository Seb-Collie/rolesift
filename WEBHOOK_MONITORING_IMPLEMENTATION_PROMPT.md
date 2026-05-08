# Prompt: Webhook Idempotency And Production Error Monitoring

Implement production-safe operational reliability improvements for RoleSift before paid subscription launch.

Goals:

1. Add durable Stripe webhook event idempotency storage so repeated Stripe webhook deliveries do not double-apply subscription or plan updates.
2. Store each received Stripe event by `stripe_event_id`, event type, processing status, attempts, timestamps, coarse object IDs, and sanitized error details.
3. Treat already-succeeded or skipped webhook events as duplicates and return a successful webhook response to Stripe.
4. Allow failed or stale processing events to be retried safely.
5. Add privacy-safe structured production error monitoring for scan failures, webhook failures, and unexpected API exceptions.
6. Store only operational metadata: source, event type, severity, request ID, user ID where available, status code, error code/category, path/method, and sanitized metadata.
7. Do not log or store raw job text, CV/profile text, prompts, model responses, Authorization headers, Stripe signatures, secrets, tokens, or personal free-text.
8. Monitoring failures must never fail the user-facing request.
9. Add Supabase migrations with RLS enabled and service-role-only writes for the new operational tables.
10. Keep existing scan behaviour, credit behaviour, auth behaviour, Stripe plan mapping, and response shapes compatible.

Implementation targets:

- `api/stripe-webhook.js`
- `api/analyze-job.js`
- `server.js`
- new shared monitoring helper if useful
- Supabase migrations
- production audit and QA docs

Verification:

- Run syntax checks and build/extension validation scripts.
- Confirm Stripe webhook modules still load without top-level Stripe SDK import.
- Confirm reports and QA checklist mention the new operational tables and manual verification steps.
