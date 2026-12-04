# Scanner release operations

Use Node 22 and a clean checkout. Run the offline QA lanes documented in TESTING.md.
Keep production credentials and raw acceptance output outside source control.

Before a hosted test or release, independently verify the intended project,
database, branch, commit, environment, price mode and deployment protection.
Record private deployment IDs and rollback targets in the operator's private log.
A successful build or local fixture does not establish hosted or live readiness.

Monitor scan completion, refunds, stale reservations, provider budget limits,
webhook delivery and reconciliation holds. Use ops:scanner-health only with
explicit authorization for the selected remote environment. Do not expose raw
CV/job text, personal account records or credentials in monitoring evidence.

Keep checkout closed until the registered webhook and subscription lifecycle
acceptance passes. Rehearse rollback in isolation and approve production changes
separately. See SHIP_PLAN.md and docs/stripe-reconciliation-runbook.md.
