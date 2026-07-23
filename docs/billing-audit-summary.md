# Billing audit summary

## Preserved architecture

RoleSift already had authenticated server routes, server-owned Stripe Price env mappings, raw-body webhook signature verification, Stripe event claims, authoritative subscription reconciliation, a service-only subscription write path, Supabase RLS, an immutable-style scan credit ledger, and advisory-lock-backed atomic scan reservations. The implementation extends these components instead of adding a parallel checkout or scan-credit system.

The server now owns a single entitlement map for plan keys, Price env mappings, exact GBP price validation, recurring weekly allowance, Profile Match/Application Strategy access, and the Plus strategy cap. `BILLING_MODE` safely resolves to beta when unset or invalid. Beta checkout is disabled in both UI and API. Live checkout requires the existing public-paid readiness gates and creates a new Checkout Session per accepted attempt.

Paid invoice grants and refund/dispute reviews are recorded separately from beta/admin grants in `billing_credit_ledger`. Stripe event IDs and invoice IDs provide independent idempotency. Subscription/profile state and a paid invoice grant are applied transactionally. Scan spending remains concurrency-safe in the existing `scan_credit_events` reservation RPC.

## Manual actions still required

- Apply and verify the new Supabase migration in staging and Production; repository changes do not alter the hosted database automatically.
- Configure Stripe test products/prices, webhook event subscriptions, and the test Customer Portal, then execute the lifecycle rehearsal.
- Inspect current Stripe/Supabase customers and subscriptions with dry-run reconciliation. Resolve duplicates, unknown prices, missing metadata, refunds/disputes, and stale state.
- Choose and record the beta migration policy. The default `preserve` keeps beta credits separate and available; `manual_review` also preserves them while flagging review.
- Confirm the production support address, cancellation/refund policy, tax/VAT handling, legal wording, incident ownership, alert destinations, and backup/restore rehearsal.
- Before any future live launch, create and verify distinct live Price IDs and a live portal/webhook configuration. Live secrets and `BILLING_MODE=live` have deliberately not been set by this work.
- Run the disposable local Postgres acceptance suite and a two-user hosted Supabase RLS probe after the migration is deployed.
- Perform browser QA on pricing, login, checkout-return messaging, plans, settings/portal, the extension popup, and concurrent final-credit scans.

No live payment configuration was changed, no deployment was performed, and no existing user data was deleted.
