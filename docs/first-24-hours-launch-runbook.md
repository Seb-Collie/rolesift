# First 24 hours — monitored launch runbook

This runbook begins only after the authorized production deployment, migrations, configuration choice, Store publication, support inbox, and acceptance accounts are ready. It does not authorize those actions.

## Ownership and cadence

- Name a launch operator, backup, billing owner, privacy/deletion owner, support owner, and incident approver before opening acquisition.
- Vercel Hobby cannot run the desired five-minute cron. Use an approved external scheduler with the guarded command below, or assign a named human to run it every 5 minutes for hour 1, every 15 minutes for hours 2–6, and hourly through hour 24.
- Keep paid checkout disabled unless `public_paid` has separately passed Stripe live-mode and reconciliation gates.
- Run Stripe reconciliation in dry-run mode at launch, after any webhook incident, and at the named billing-owner cadence. Apply mode requires a separate explicit confirmation and must never be automated from this runbook.

## Commands

Use Node 22 and a server-side environment file. Never paste credentials into commands or reports.

```sh
npm run ops:scanner-health -- --expected-supabase-host <approved-host> --window-minutes 60 --ledger-lookback-hours 168
node scripts/reconcile-stripe-subscriptions.js --all --operator=<approved-operator>
node scripts/account-deletion-operator.js --request-id <privacy-safe-request-uuid> --json
```

Local/dry-run alert coverage that contacts no channel:

```sh
npm run test:scanner-operational-health
npm run test:scanner-alert-test
```

The health JSON covers provider/pre-backend failures, backend/model failures, timeouts/schema rejections, stale reservations, completed-without-result, duplicate charges, unexpected refunds, settlement errors, webhook failed/stale states, Stripe/database divergence, deletion stuck/manual-review states, and 401/403/429/503 spikes.

## Automatic/operator acquisition pause triggers

Pause new acquisition immediately, keep evidence, and notify the incident approver for any of:

- cross-user visibility or a reciprocal ownership check failure;
- wrong-job result, secret/personal payload leakage, or broader-than-reviewed extension permission;
- duplicate charge, unexpected refund, negative balance, completed scan without a result, or a stale reservation after one recovery attempt;
- Stripe webhook failure plus reconciliation divergence, or any reconciliation apply failure;
- account deletion in manual review, or retryable deletion stuck beyond 15 minutes;
- authentication/authorization/rate-limit/service-unavailable spike at the configured threshold;
- monitoring blindness during an active incident;
- Store candidate/version/ID mismatch.

Provider-specific extraction degradation may pause only that provider if job identity, privacy, auth, and settlement remain safe. Any uncertainty about those invariants pauses all scanning. Paid acquisition pauses independently from free acquisition.

## Response sequence

1. Freeze acquisition/checkout at the smallest safe configuration boundary; use the scanner maintenance switch if settlement or identity is uncertain.
2. Record timestamp, deployment, Store version/ID, candidate SHA, aggregate alert codes/counts, and privacy-safe correlation IDs.
3. Do not delete ledger, webhook, reconciliation, deletion, or operational evidence.
4. Run the relevant dry-run inspector and targeted verifier. Apply recovery only with the documented operator confirmation and approval.
5. Re-run auth, reciprocal isolation, settlement, CSP, and exact-package smoke before reopening a small cohort.
6. Add a regression fixture for every confirmed defect and write the incident outcome.

## Support handoff

- Confirm the configured RoleSift-domain inbox has a primary owner, backup, and response SLA.
- Tag billing, deletion/privacy, auth, and scan-quality cases separately; never request passwords, tokens, full CVs, or payment-card data.
- Escalate deletion manual-review and duplicate-charge reports immediately, even if automated monitoring is quiet.
