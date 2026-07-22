# RoleSift launch-gate update — 22 July 2026

## Current verdict

**CONDITIONAL GO for the existing private beta; NO-GO for widening public acquisition.**

The broker-capable application is live and the staged database migrations are
recorded in production. The remaining database defect is narrow production
privilege drift on the three Priority Plan tables. A forward-only normalization
migration is prepared and passes complete disposable replay, but has not been
applied to production because this audit does not authorize production mutation.

## Authoritative production evidence

- Public Vercel project `rolesift` is READY at commit
  `f54f4511ecfd87756fe5ff2abffda2968d8b7b57`, aliased to `rolesift.com`.
- The deployed commit contains the server-side Supabase write brokers and the
  production runtime has `SUPABASE_SERVICE_ROLE_KEY` configured.
- Live broker routes return authenticated/method errors rather than the former
  missing-route response. Vercel reported no runtime error cluster or observed
  5xx response in the inspected 24-hour window; traffic was limited.
- Runtime Supabase project and the local CLI link both identify
  `yukuwenauwvijvzvxcsd`.
- Production migration history contains all 53 migrations that preceded this
  update, including `20260720200000`, `20260720213000`, and repaired
  `20260721100000`. The staged post-deployment checker passed 32/32 and the
  reciprocal read-only RLS check passed.
- The exact production verifier reported 364 pass, two non-blocking REST-probe
  warnings, and three failures: `authenticated` has `REFERENCES, SELECT, TRIGGER`
  on `priority_plan_settings`, `priority_plan_roles`, and `priority_plan_events`.
  The expected grant on each table is `SELECT` only.

## Autonomous fix prepared

`20260722190000_restrict_priority_plan_authenticated_privileges.sql` revokes all
table privileges from `authenticated` on the three Priority Plan tables, then
grants `SELECT` back. Existing owner-scoped RLS policies remain unchanged and
all writes continue through the trusted backend.

Verification completed locally:

- Priority Plan static/security contract: pass.
- Complete disposable PostgreSQL replay: 54 migrations.
- Catalog, RLS, grant, index, constraint, RPC, and privacy verifier: 298/298.
- Credit settlement, beta-credit compatibility, ledger concurrency, and
  two-user RLS negative tests: pass.

## Exact next operator step

Review and apply only the new forward migration:

```sh
supabase db push --linked --dry-run
```

Expected pending set:

```text
20260722190000_restrict_priority_plan_authenticated_privileges.sql
```

After an authorized production checkpoint and approval:

```sh
supabase db push --linked
supabase migration list --linked
npm run verify:supabase
```

Acceptance requires zero verifier failures and exact `SELECT`-only grants on all
three Priority Plan tables. Do not edit historical migration files, repair the
new version without running it, restore old application code, or broadly regrant
authenticated writes.

## Remaining launch conditions

1. Run authenticated broker acceptance against `https://rolesift.com` with two
   authorized disposable users, including owner writes and reciprocal denial.
2. Commit and deploy the audited application/UI candidate, then repeat the
   broker acceptance and inspect production errors.
3. Configure a monitored RoleSift-domain support mailbox and explicitly choose
   the acquisition mode before widening access.
4. Keep paid acquisition disabled until live Stripe configuration and the full
   checkout, webhook, entitlement, portal, cancellation/refund, and dry-run
   reconciliation lifecycle pass.
5. Build and validate the Chrome Web Store artifact from a clean reviewed commit
   and require release metadata `sourceDirty: false`.

Production deployment and database application remain explicit operator actions.
