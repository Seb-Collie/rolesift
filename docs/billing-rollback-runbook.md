# Billing rollback runbook

Rollback stops new purchases; it must not erase subscriptions, invoice grants, beta grants, processed events, or Stripe records.

1. In Vercel Production set `BILLING_MODE=beta`, `PAID_CHECKOUT_ENABLED=false`, and `PUBLIC_PAID_CHECKOUT_ENABLED=false`. If public free signup should remain available, use `ROLESIFT_ACQUISITION_MODE=public_free`; otherwise use `private_beta`.
2. Redeploy and confirm pricing buttons say “Available at launch” and direct checkout returns controlled `403` responses.
3. Keep the Stripe webhook, Customer Portal, Supabase service role, and live Stripe secret available while paying users still need lifecycle updates or cancellation. Do not delete or rotate them during an incident unless compromise is suspected.
4. Do not reverse the billing migration or delete ledger rows. Forward-fix schema/code instead.
5. Run Stripe reconciliation in dry-run mode, export the discrepancy audit, and identify purchases made during the incident window.
6. Handle refunds through the documented policy. Refund/dispute events revoke access for manual review and create immutable billing review evidence; support must resolve any final entitlement deliberately.
7. Confirm scheduled cancellations retain access through their paid period, immediate cancellations are free, failed invoices add no grant, and existing beta credits remain intact.
8. Record incident timing, affected users/invoices, operator actions, reconciliation result, customer communications, and the conditions required before another launch attempt.

If code rollback is also necessary, deploy the last known-good commit only after confirming it understands the current additive schema. Never roll back by dropping `billing_credit_ledger`, `stripe_webhook_events`, subscription columns, or credit functions.

