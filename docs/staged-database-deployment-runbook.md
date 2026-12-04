# Staged database deployment and forward recovery

Last updated: 1 August 2026

This runbook is an operator procedure, not authorization to change production. Obtain explicit production approval, take the normal Supabase backup/checkpoint, use an authorized disposable account for mutation probes, and keep secrets in the shell environment. Never paste credentials into logs or reports.

## Why the order is mandatory

`20260720193000_isolate_scan_credit_entitlements.sql` is the compatibility migration. It adds scoped accounting while retaining the legacy `get_scan_credit_balance` RPC and the existing `reserve_scan_credits` call signature, so the currently deployed code can continue to run.

`20260720200000_broker_user_writes_and_delete_account.sql` revokes direct authenticated inserts/updates and adds the durable account-deletion workflow. It must run only after broker-capable application code is deployed and verified. **Old code cannot be blindly restored after this migration**: stale instances that write directly will fail, and the deprecated one-shot deletion RPC intentionally fails closed.

`20260720213000_stripe_reconciliation_controls.sql` adds service-only leases, privacy-safe audit state, and the atomic subscription/entitlement synchronization RPC. It follows the write-broker migration and must not be used until the reconciliation-capable application code has been deployed and verified.

`20260722190000_restrict_priority_plan_authenticated_privileges.sql` normalizes the Priority Plan tables to authenticated `SELECT` only after service-broker controls are present.

`20260801090000_admin_test_credit_grant_idempotency.sql` adds the partial unique identity used by the admin test-credit endpoint. It must be applied before using the updated endpoint or CLI so concurrent one-time grants resolve as one insert plus idempotent replays.

## Local and read-only preflight

Use the declared runtime:

```sh
nvm use 22
node scripts/check-migration-deployment-readiness.js --stage static
npm run verify:supabase:local-postgres
supabase db push --linked --dry-run
supabase migration list --linked
```

The static checker and disposable replay must be green. The linked commands are read-only. Confirm the dry run shows the expected pending files in timestamp order and no unknown migration.

## Stage 1: compatibility migration

The installed Supabase CLI applies every pending migration and cannot select one version. To preserve the compatibility window, an authorized operator applies the first file transactionally with `psql`, then records exactly that version in Supabase migration history:

```sh
psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20260720193000_isolate_scan_credit_entitlements.sql
supabase migration repair 20260720193000 --status applied --linked
supabase migration list --linked
node scripts/check-migration-deployment-readiness.js --stage after-entitlements
```

If the SQL succeeds but history repair fails, do not rerun the SQL or continue deployment. Inspect the scoped column/RPCs read-only, repair version `20260720193000` as applied, rerun the stage checker, and only then continue.

At this point the old deployment remains compatible. Verify ordinary scan allowance/reservation and refund behavior before deploying code.

## Stage 2: broker-capable code

Deploy the reviewed candidate through the normal authorized Vercel process. Before revoking writes, verify on an authorized disposable user:

- profile create/update;
- encrypted CV and job-scan save;
- structured job-fit profile save;
- consent recording;
- scan feedback insertion with ownership enforcement;
- beta feedback insertion;
- scan reservation, settlement and refund;
- export and the non-account privacy controls.

Run the two-user harness with disposable credentials:

```sh
npm run rls:test
```

User A must not read or mutate User B. Do not perform the full-account deletion probe against a real account.

## Stage 3: write revocation and service controls

After broker verification, inspect the remaining migration plan, then apply it through the linked CLI:

```sh
supabase db push --linked --dry-run
supabase db push --linked
supabase migration list --linked
node scripts/check-migration-deployment-readiness.js --stage post-deployment
npm run verify:supabase
```

The post-deployment checker exits non-zero unless all five staged migrations are recorded, deletion and reconciliation state/RPCs exist, Priority Plan grants are read-only, the admin-grant unique index exists, authenticated callers cannot finalize deletion or synchronize Stripe entitlements, and direct profile/feedback inserts are denied. `npm run verify:supabase` additionally checks RPCs, RLS, exact grants, indexes and privacy constraints. Re-run brokered user actions, the concurrent admin-grant test, and two-user denial tests after the catalog checks.

## Account-deletion recovery

Inspection is read-only and is the default:

```sh
node scripts/account-deletion-operator.js --request-id <request-uuid>
```

An explicit retry requires the exact request ID twice:

```sh
node scripts/account-deletion-operator.js \
  --request-id <request-uuid> \
  --apply \
  --confirm <request-uuid>
```

When a live Stripe key is loaded, the command also requires `--confirm-live RETRY-<request-uuid>`. The workflow resumes from its stored billing/database/Auth checkpoint; it does not repeat completed steps. A `manual_review_required` request must be inspected before an operator resumes it.

## Forward recovery and rollback boundary

- Before `20260720200000`: the application can be rolled back because the compatibility migration retains old RPC behavior.
- After `20260720200000`: do not restore the previous deployment and do not casually re-grant authenticated writes. Keep the database security posture and roll forward with a broker-capable code fix.
- After `20260720213000`: keep paid acquisition disabled until a dry-run reconciliation completes without unexplained divergence. Preserve lease/audit records during forward recovery.
- After `20260801090000`: keep the fixed `admin_test_credit_grant_v1` request identity in both endpoint and CLI. Any future grant programme needs a new reviewed identity/migration rather than weakening or dropping the unique index.
- If a broker is broken after revocation, disable the affected UI/action, preserve queued deletion/reconciliation state, deploy the focused server fix, and rerun post-deployment plus two-user checks.
- If account deletion stops after Stripe closure, leave the checkpoint intact and use the operator inspection/retry command. Do not recreate the Stripe customer or manually delete Auth first.
- If the final Auth transaction fails, retry from `auth_deletion_pending`; database preparation and billing closure are not repeated.
- Schema rollback requires a reviewed forward migration. Do not edit migration history to pretend an applied schema change was reverted.

## Evidence to retain

Record the approved commit, deployment ID, linked migration list, pre/post checker summaries, exact verifier summary, disposable test-user IDs, timestamps, and operator identity. Do not retain database URLs, access tokens, passwords, Stripe keys, raw CV/job text, or provider payloads.
