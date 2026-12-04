# Stripe reconciliation runbook

RoleSift reconciles Stripe independently of webhook delivery. Stripe is the billing source of truth; the database remains the source for RoleSift-specific credit-ledger history. Reconciliation never inserts credit grants or changes scan-credit events, so replay cannot duplicate credits.

## Safety boundary

- The command defaults to `dry-run` and requires exactly one scope: `--user=<uuid>`, `--customer=<cus_id>`, or `--all`.
- Every run requires a privacy-safe `ROLESIFT_RECONCILIATION_OPERATOR_ID` (for example an on-call alias, not an email address).
- Apply additionally requires `ROLESIFT_RECONCILIATION_APPLY_ENABLED=true` and an exact confirmation phrase.
- Stripe test keys are accepted by default. Live reads are blocked unless both `ROLESIFT_STRIPE_RECONCILIATION_ALLOW_LIVE=true`, `--allow-live`, and `--confirm-live=CONTACT_LIVE_STRIPE` are supplied. Never enable those guards for local fixture work.
- The Supabase service role is required for the service-only lease, audit log, and atomic entitlement RPC. Never expose it to the site or extension.
- A database lease rejects concurrent runs. The default lease is 15 minutes and expired leases can be reclaimed atomically.
- Audit records contain only user UUIDs, Stripe object IDs, lifecycle codes, proposed/applied actions, and coarse counts. Do not add email, card, invoice amount, signature, API payload, or token data.

Install `20260720213000_stripe_reconciliation_controls.sql` and `20261201190000_durable_billing_review_hold.sql` before deploying the updated callers or using the operator command. It adds service-only lease/audit storage and an atomic subscription/profile entitlement sync RPC.

## Commands

Use the declared Node 22 runtime. The examples load `.env.local` without printing values.

```sh
ROLESIFT_RECONCILIATION_OPERATOR_ID=release-oncall \
node scripts/reconcile-stripe-subscriptions.js --user=00000000-0000-4000-8000-000000000001
```

```sh
ROLESIFT_RECONCILIATION_OPERATOR_ID=release-oncall \
node scripts/reconcile-stripe-subscriptions.js --customer=cus_test123
```

```sh
ROLESIFT_RECONCILIATION_OPERATOR_ID=release-oncall \
node scripts/reconcile-stripe-subscriptions.js --all
```

Apply one user/customer only after reviewing its dry-run JSON and audit rows:

```sh
ROLESIFT_RECONCILIATION_OPERATOR_ID=release-oncall \
ROLESIFT_RECONCILIATION_APPLY_ENABLED=true \
node scripts/reconcile-stripe-subscriptions.js \
  --user=00000000-0000-4000-8000-000000000001 \
  --apply \
  --confirm=APPLY_STRIPE_RECONCILIATION
```

Population apply uses the stronger `--confirm=APPLY_ALL_STRIPE_RECONCILIATION`. Run it only after the corresponding `--all` dry-run is clean and the release owner has approved the window.

The command emits one JSON object and exits non-zero on configuration, lock, read, audit, or repair failures. Feed these fields to monitoring: `ok`, `mode`, `scope`, `discrepancies`, `proposedRepairs`, `appliedRepairs`, `manualReviews`, `failures`, and `codes`.

## Lifecycle policy

The authoritative policy is `api/stripe-subscription-policy.js` and is shared by webhook selection, scan entitlement status checks, reconciliation, and payment-status copy.

| Stripe state | Effective access | Reconciliation action |
|---|---|---|
| `active` | Mapped paid plan | Sync subscription and profile plan |
| `trialing` | Mapped paid plan | Sync subscription and profile plan |
| `past_due`, `unpaid` | Free | Preserve Stripe status/plan record; pause paid entitlement |
| `incomplete`, `incomplete_expired`, `paused`, `canceled` | Free | Preserve lifecycle record; revoke paid entitlement |
| Scheduled cancellation while active/trialing | Paid through Stripe's current active period | Sync and audit `scheduled_cancellation` |
| Upgrade/downgrade | Current mapped Stripe price | Sync current Stripe plan |
| Duplicate customer or active subscription | Free pending review | Audit and apply `manual_review_revoke` |
| Missing/invalid user or price metadata | Free/no automatic grant | Audit for manual review |
| Missing database subscription / missed webhook | Current Stripe state | Create or repair idempotently |
| Stale database entitlement / out-of-order webhook | Current Stripe state | Repair from the live Stripe pull |
| Payment failure followed by recovery | Current active Stripe state | Restore mapped paid entitlement and audit recovery |
| Full refund, partial refund, or dispute | Free pending review | Audit and apply `manual_review_revoke` |

Refund, partial-refund, and dispute commercial treatment is intentionally a typed policy boundary. The default is `manual_review_revoke`: it fails closed and does not invent a replacement credit/refund commercial rule. Product/finance must decide whether any future state should retain access or receive account credits before that constant changes.

The durable `subscriptions.billing_review_required` flag is separate from the factual Stripe subscription status. Reconciliation sets the flag for review cases; scan access excludes that subscription from paid entitlements. Independently approved beta access remains separate. Webhooks atomically update subscription/profile rows and preserve existing holds, including delayed active events. Duplicate active subscriptions and unmapped prices also create holds. Only a verified reconciliation apply clears a hold after the exception is resolved; do not manually clear the column.

Current Stripe invoices link charges through paginated Invoice Payments and payment intents (legacy `charge.invoice` is also supported). A failed payment lookup aborts reconciliation before entitlement writes.

Roll out the additive migration before candidate API code, then perform a scoped dry-run/apply for existing review cases. The legacy RPC remains callable and preserves holds, but old API code does not enforce the new hold in scan access: do not roll back to an old API and reopen paid access.

## Cadence and ownership

- Owner: billing on-call/release owner with service-role access.
- During monitored launch: dry-run one scoped fixture/test customer before release, then a full dry-run daily. Review any `manualReviews` or `failures` before enabling `STRIPE_RECONCILIATION_READY=true`.
- After stability: keep a daily full dry-run and a weekly approved apply window, or trigger scoped apply after a webhook alert. Do not make automatic apply the default.
- Alert on command non-zero exit, `failures > 0`, lock contention outside an active run, or any unexpected increase in `manualReviews`.

## Failure recovery and rollback

1. Keep the failed JSON summary and the corresponding `run_id` audit rows. Do not copy Stripe payloads into tickets.
2. If a read failed, leave apply disabled and rerun dry-run after Stripe/Supabase recovery. Reads and repairs are idempotent.
3. If audit creation fails, no entitlement mutation is attempted.
4. If an atomic entitlement RPC fails, audit rows are completed as `failed`; rerun the same scope after correcting the database issue.
5. For a mistaken repair, first inspect Stripe and the audit row, then run a scoped reconciliation. Stripe's current state restores the correct entitlement. Do not hand-edit credit events.
6. If the policy itself was wrong, disable `STRIPE_RECONCILIATION_READY`, keep paid checkout closed, update the typed policy and fixtures, then dry-run before any corrective apply.

The reconciler does not cancel subscriptions, refund charges, contact customers, send alerts, or mutate Stripe. Those remain explicit external operator actions.
