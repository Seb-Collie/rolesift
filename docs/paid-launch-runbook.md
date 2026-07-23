# Paid-launch runbook

This runbook prepares a future launch. It does not authorize enabling live payments now.

## Entry gates

1. Back up Supabase and verify a restore rehearsal.
2. Apply all migrations through `20260722210000_complete_billing_lifecycle.sql` in staging, then Production.
3. Run migration replay, disposable Postgres/RLS, billing, webhook, reconciliation, full test, check, and production build commands.
4. Complete Stripe test-mode setup and the full lifecycle rehearsal in `billing-stripe-test-setup.md`.
5. Confirm the three live Price IDs have the exact GBP amounts, monthly recurrence, distinct IDs, and matching plan metadata.
6. Confirm the live webhook endpoint and portal configuration, refund/cancellation wording, monitored support address, privacy/terms pages, tax/VAT responsibility, and incident owner.
7. Run reconciliation in dry-run mode. Resolve every duplicate customer/subscription, unknown price, missing user mapping, refund/dispute, and stale entitlement.
8. Decide `BETA_USER_MIGRATION_POLICY`: `preserve` is the safe default; `manual_review` preserves credits and flags migration review. Neither silently deletes credits.
9. Obtain an explicit launch approval and record the operator, time window, commit, migration version, Stripe account, and rollback owner.

## Launch window

1. Freeze unrelated deployments.
2. Verify Production is still `BILLING_MODE=beta` and checkout is returning `403` with “Available at launch.”
3. Apply the exact paid-launch Vercel variables from `billing-vercel-configuration.md` as one change and redeploy.
4. Confirm `/api/supabase-config` reports configured public-paid acquisition and checkout availability without exposing secrets.
5. Sign in with a fresh verified account that has no beta code. Confirm it can start a test-sized real checkout path only after the explicit go/no-go authorizes live use.
6. For the first authorized purchase, watch Stripe, `stripe_webhook_events`, `subscriptions`, `billing_credit_ledger`, and operational alerts. Confirm one paid-invoice grant and working portal access.
7. Confirm a second ordinary authenticated account is not blocked by an invite/tester allowlist.
8. Monitor checkout failures, webhook failures/staleness, entitlement divergence, invoice failures, refund reviews, support, and scan-credit anomalies continuously through the observation window.

## Stop conditions

Rollback immediately for signature failures, missing event idempotency, duplicate invoice grants, wrong price/plan mapping, cross-user access, overspending, unexplained entitlement divergence, checkout using test/live mismatched resources, or inability to open the portal for a paying user.

