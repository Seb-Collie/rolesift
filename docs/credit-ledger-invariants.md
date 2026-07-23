# Credit ledger invariants

The canonical implementation is `20260714120000_separate_plan_and_grant_credit_buckets.sql`.
These rules apply to normal free and paid scan reservations. Private-beta
compatibility rows retain their existing event types, while invite/admin grant
rows also participate in the lifetime grant bucket when normal reservations
are used.

## Allocation model

1. Scan prices remain fixed: Quick Check costs 2 credits, Profile Match costs
   5 credits, and Application Strategy costs 10 credits.
2. Every non-zero `scan_credit_debit` is decomposed exactly:
   `credits_delta = plan_credits_delta + grant_credits_delta`.
3. Plan credits are always consumed before grant credits. A scan may split
   across both buckets when the remaining plan allocation is smaller than its
   fixed price.
4. Weekly plan credits use a Monday 00:00 UTC to Monday 00:00 UTC window.
   Lifetime/free plan credits use the `lifetime` plan window. Events from one
   plan-window type never reduce the other type.
5. One-time grants are additions to `grant_credits_delta`. Their balance is
   the all-time sum of that column across grants, debits, and refunds. It does
   not reset at a week boundary or when a subscription plan changes.
6. The spendable balance is:
   `current plan allocation remaining + lifetime grant balance remaining`.
   Both components are clamped at zero for access decisions.

## Reservation and refund correctness

7. A per-user transaction advisory lock serializes balance calculation and
   reservation insertion. Concurrent requests cannot spend the same plan or
   grant credits twice.
8. Request IDs and work fingerprints retain the existing replay and duplicate
   work guarantees. Replayed reservations do not create another debit.
9. A refund reverses the original debit's exact allocation:
   `refund.plan_credits_delta = -debit.plan_credits_delta` and
   `refund.grant_credits_delta = -debit.grant_credits_delta`.
   The refund keeps the original `credit_window`, so a later refund cannot
   move credits between buckets.
10. Only the first terminal refund for a reservation affects the balance.
    Completed reservations remain charged; unresolved stale reservations use
    the same exact-bucket refund path.

## Plan changes and migration

11. A plan change changes only the current plan allowance used in the balance
    calculation. It does not relabel old events or replenish consumed grants.
    An upgrade can expose additional current-week plan capacity; a downgrade
    cannot consume or erase the remaining lifetime grant balance.
12. Existing grant rows are migrated into the lifetime grant bucket. Existing
    scan debits are replayed chronologically using the user's trusted current
    subscription/trial entitlement as the historical migration anchor, with
    plan capacity assigned first and weekly overage assigned to grants.
13. Existing duplicate refund evidence remains in the audit ledger, but only
    the first matching refund is given balance-bearing allocation metadata.

## Security and observability

14. Balance, reserve, recovery, and refund functions are service-role-only.
    Authenticated users may read only their own immutable ledger rows through
    RLS and cannot forge grants, debits, refunds, or allocation metadata.
15. API allowance responses expose plan used/remaining and one-time remaining
    separately. The database remains authoritative at reservation time; UI or
    cached allowance values cannot bypass the locked transaction.
16. Recurring Stripe invoice grants are recorded separately in the immutable
    `billing_credit_ledger`. A unique invoice index and transactional
    `apply_stripe_invoice_payment` RPC ensure that webhook retries or distinct
    paid-event IDs for one invoice activate and record its allowance once.
17. Refunds and disputes revoke paid access pending manual review and append a
    review record; they never rewrite either immutable ledger. The explicit
    beta-to-paid migration policy defaults to preserving beta access.

## Regression coverage

- `check-one-time-credit-grant-recurrence.js`: application allowance does not
  revive a consumed grant in the next week.
- `check-supabase-migration-replay.js`: seeds an old combined ledger and proves
  that migration consumes its historical grant exactly once.
- `test-credit-ledger-postgres.js`: partial grant use, exact refunds, week
  boundaries, plan upgrades/downgrades, and concurrent reservations.
- `test-scan-settlement-postgres.js`: settlement/refund races and idempotency.
- `test-supabase-rls-postgres.js`: two-user read isolation and denied ledger/RPC
  writes.
