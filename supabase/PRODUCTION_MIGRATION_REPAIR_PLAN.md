# Production Migration History Repair Plan

Status: production repair complete. All 48 migration versions are aligned, the
live verifier and two-user RLS checks are green, the 187-row ledger backfill is
valid, and the application-owned production catalog matches a fresh replay.

## Guardrails

- Do not delete, truncate, or replace user rows.
- The first five pending migrations contain no top-level DML against user-owned
  rows. `20260714120000` performs the reviewed, transactional allocation-only
  backfill on `scan_credit_events`; it may update only the three new bucket
  metadata columns and must pass both ledger preflight and postcheck.
- Do not mark a migration applied until its production objects are mapped.
- Keep the legacy three-argument refund RPC until the compatible application
  caller is deployed and verified.
- Run all schema changes through committed migrations.
- Stop if any pre- or post-action catalog check differs from this plan.

## Current State

Production records `20260612090000` as applied while these earlier local
versions are absent from `supabase_migrations.schema_migrations`:

| Version | Production object mapping | Repair decision |
| --- | --- | --- |
| `20260513120000` | `scan_results` structured columns, checks, indexes, update trigger, owner policies and grants exist | Mark applied after final catalog snapshot |
| `20260513130000` | score output columns and `scan_results_scoring_outputs_check` exist | Mark applied |
| `20260514100000` | source-policy columns/index exist; final constraint semantics were superseded by `20260514110000` | Mark applied with supersession noted |
| `20260514110000` | private-history columns, checks, indexes, trigger, RLS policies and grants exist | Mark applied |
| `20260514120000` | `applications` table, columns, constraints, indexes, trigger and owner policies exist | Mark applied |
| `20260514130000` | authenticated application writes are revoked; authenticated retains `SELECT` | Mark applied |
| `20260516100000` | `scan_events`, privacy helper, constraints and indexes exist; table is service-role-only | Mark applied |
| `20260601090000` | playbook table, columns, checks, indexes, trigger and select policy exist; authenticated write grants are broader than intended | Mark applied only as part of the sequence that immediately applies `20260615170000` |
| `20260615160000` | production beta-credit mirror trigger and six-argument reserve RPC exist out of band; the six-argument body has an ambiguous column reference, `target_credit_cost` has `DEFAULT NULL`, and the five-argument compatibility overload is absent | Preserve all four trailing defaults, do not mark applied, and apply the compatibility migration |
| `20260615170000` | authenticated playbook writes remain broadly granted | Do not mark applied; apply the grant repair |
| `20260615171000` | multiple user tables retain `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`, or broader DML grants from out-of-band `GRANT ALL` statements | Do not mark applied; apply the exact-grant repair |
| `20260615180000` | settlement column, indexes, functions and signatures are absent | Do not mark applied; apply the migration |
| `20260620120000` | zero-charge invalid-result repair reservation/completion RPCs are absent | Do not mark applied; apply after atomic settlement |
| `20260714120000` | plan/grant allocation columns, balance RPC, allocation trigger and bucket index are absent; existing ledger rows need a bounded chronological allocation backfill | Do not mark applied; apply after settlement/cache repair and verify the backfill |

The eight mapped historical versions were marked applied in the linked
migration history. The corrected linked push then applied all six repair
migrations. The refreshed linked list shows all 48 local/remote versions
aligned, with no local-only or remote-only version.

The first approved linked database-push attempt stopped in `20260615160000`
before any later migration ran. PostgreSQL rejected the
six-argument `reserve_beta_access_scan` replacement because it attempted to
remove production's `target_credit_cost DEFAULT NULL`. The remote migration
history remained pending at `20260615160000`, and a fresh application-owned
catalog diff still matched all 75 reviewed pre-repair differences, proving the
failed migration transaction left no partial DDL. The migration now preserves
that default, and disposable replay seeds the exact production-shaped overload
before applying the compatibility migration.
After the corrected migration was committed and explicitly re-approved, the
retry applied all six migrations in order. No destructive rollback or row
deletion was used.

The three reproducibility repairs before settlement, the cache-repair extension,
and the separated credit-bucket ledger after it:

- codify the production beta-credit behavior without removing either reserve
  overload, preserve the six-argument overload's four trailing defaults, and
  fix the ambiguous `quick_scan_credits` update,
- revoke unintended authenticated writes on `application_playbook_steps`,
- make authenticated table grants match the committed least-privilege schema.
- reserve one zero-credit invalid-cache replacement and retire the invalid row
  only when its replacement settles atomically.
- separate renewable plan credits from lifetime grants, backfill existing debit
  and first-refund splits in deterministic event order, and enforce plan-first
  charging for new reservations.

## Schema Comparison

A clean PostgreSQL 17 replay and a read-only production `public` schema dump
were compared before changing migration metadata.

- All 22 application table sets exist in both databases.
- Column and constraint hashes match for every table except `scan_results` and
  `scan_credit_events`; replay-only differences are the settlement
  `reservation_event_id` column/foreign key and the three credit-bucket columns
  plus their window constraint.
- RLS enablement and the full policy-name/command sets match for every table.
- Application indexes match except the two settlement indexes and the
  credit-bucket window index.
- Common application function hashes match. Remaining function drift is:
  - the settlement functions updated by `20260615180000`,
  - the beta-credit compatibility functions captured by
    `20260615160000`,
  - the harmless legacy `set_rolecheck_updated_at` helper captured and
    restricted by `20260615160000`,
  - the ledger balance/allocation functions and updated reserve/refund/recovery
    definitions in `20260714120000`.
- Production's `ensure_rls` event trigger, schema/default ACLs, and other
  Supabase-managed objects are platform state and are excluded from the
  application-owned diff.
- A bounded production query found zero reservation IDs with conflicting
  terminal ledger events, zero such conflicts since the settlement index
  cutoff, and zero active results attached to a completion/refund conflict.
  The settlement migration therefore installs a forward-only invariant without
  rewriting historical rows.
- The credit-ledger source snapshot contains 187 rows at review time: 101
  debits, 9 refunds, 4 one-time grants, and 73 completion rows. The refreshed
  ledger preflight checks shapes, orphan/duplicate refunds, and ambiguous
  subscription anchors immediately before push rather than relying on these
  counts remaining static.
- Current production RPC grants are already service-role-only for the active
  scan reservation/refund functions. The remaining unsafe function grants are
  `set_rolecheck_updated_at()` and `sync_beta_access_credit_mirrors()`, both of
  which are restricted by `20260615160000`.

## Caller Verification

- The current checkout calls the nine-argument `reserve_scan_credits` and the
  three-argument `get_scan_credit_balance`.
- The last locally available production commit also calls the nine-argument
  reserve RPC.
- The active Vercel production deployment reports commit `6113c617...`, which
  is not present in this checkout.
- The last inspectable production source calls the legacy three-argument
  `refund_scan_credit_reservation`.
- The current checkout does not call `reserve_beta_access_scan`,
  `consume_beta_access_scan`, or `refund_beta_access_scan_reservation`; invite
  access reserves through the canonical nine-argument `reserve_scan_credits`.
- Static caller verifier `npm run verify:rpc-callers` passes for the current
  checkout. It checks the canonical `reserve_scan_credits`,
  `get_scan_credit_balance`, `complete_scan_credit_reservation`, `refund_scan_credit_reservation`,
  `recover_stale_scan_credit_reservations`, and legacy
  `finalize_scan_credit_reservation` payload shapes, confirms application code
  does not call beta RPCs, and confirms compatibility overloads remain in the
  pending migrations. It also fails if the pending repair migrations try to
  drop the protected seven- or eight-argument `reserve_scan_credits`, legacy
  three-argument refund, or beta reserve compatibility overloads.
- Vercel runtime-log observation was unavailable during this review because
  the connected account reached its query limit.

Therefore:

- Do not drop the three-argument refund overload during the database rollout.
- Do not remove seven- or eight-argument reserve overloads in this repair.
- Keep both five- and six-argument beta reserve overloads service-role-only.
- Remove obsolete overloads only in a later migration after the active deployed
  source and a post-deploy observation window confirm no callers.

## Minimal Production Sequence

1. Capture the linked migration list and the bounded production catalog queries
   used for this review. Linked read-only access is currently available.
   Run `npm run verify:supabase:preapproval`; stop unless it passes. It
   creates a fresh disposable replay, compares production to that replay,
   checks mapped-history evidence, validates RPC callers, runs the local
   Postgres acceptance suite, validates the manual production runbook, verifies
   pending migration safety, and runs the read-only repair preflight. This command
   requires `ROLESIFT_DISPOSABLE_DB=1` and a local
   `ROLESIFT_REPLAY_ADMIN_DB_URL`. Also run
   `supabase migration list --linked` from an authenticated shell immediately
   before repair and stop unless it still shows the same fourteen reviewed
   local-only versions.
2. Confirm the application release containing the four-argument refund caller
   and atomic completion caller is ready, but do not deploy it before the
   compatibility database migration.
3. Repair these eight out-of-band versions to `applied`:

   ```sh
   supabase migration repair --linked --status applied \
     20260513120000 20260513130000 20260514100000 20260514110000 \
     20260514120000 20260514130000 20260516100000 20260601090000
   ```

4. Run `npm run verify:supabase:push-ready` after the metadata repair. Stop
   unless it passes; this proves the only remaining local-only versions are:
   - `20260615160000`
   - `20260615170000`
   - `20260615171000`
   - `20260615180000`
   - `20260620120000`
   - `20260714120000`
5. Run `npm run verify:supabase:push-dry-run` after the push-ready check. Stop
   unless the linked dry-run succeeds and the output contains only the same
   six repair migrations. Run `npm run verify:supabase:terminal-conflicts`
   and stop if any count is nonzero; do not repair those rows as part of this
   sequence.
6. Immediately run `supabase db push --linked`. Expected new migrations:
   `20260615160000`, `20260615170000`, `20260615171000`,
   `20260615180000`, `20260620120000`, then `20260714120000`.
7. Re-run the production verifier and catalog checks. Start with
   `npm run verify:supabase:repair-postcheck` and stop unless it passes.
   The bundle covers migration history, production verifier, live read-only
   two-user RLS isolation, ledger integrity, and production-to-replay catalog
   diff. If `ROLESIFT_REPLAY_DB_URL` is not set,
   it requires `ROLESIFT_DISPOSABLE_DB=1` plus a local
   `ROLESIFT_REPLAY_ADMIN_DB_URL`, creates a fresh replay for the diff, and
   drops it afterward. Also confirm:
   - `npm run verify:supabase:history-aligned` passes,
   - playbook authenticated writes are absent,
   - every authenticated table has its exact committed privilege set,
   - both beta reserve overloads are service-role-only and pass the
     reservation/replay/refund compatibility test,
   - both three- and four-argument refund RPCs are service-role-only,
   - atomic settlement objects and indexes exist.
   - cache-repair reserve/complete RPCs are service-role-only and a repair
     produces one zero-credit replacement while retiring the invalid row.
   - `npm run verify:supabase:credit-ledger-postcheck` passes, all historical
     allocation splits balance, refunds reverse their original split, and no
     user has a negative lifetime grant balance.
8. Deploy the compatible application release.
9. Run smoke, settlement, RPC signature, and two-user RLS negative tests.
   Completed evidence: smoke `63/63`, settlement compatibility/concurrency
   passed, static RPC caller checks passed, disposable two-user RLS passed, and
   `npm run verify:supabase:rls-live-readonly` passed against two existing
   production identities without writing rows or exposing their identifiers.
10. After deployed caller verification and an observation window, create a
   separate migration to remove only confirmed-unused RPC overloads.

## Pre-Production Evidence

- Clean replay from empty on disposable PostgreSQL 17: passed.
  Repeatable command:
  `npm run verify:supabase:migration-replay` with
  `ROLESIFT_DISPOSABLE_DB=1` and a local `ROLESIFT_REPLAY_ADMIN_DB_URL`.
- Local disposable Postgres acceptance bundle:
  `npm run verify:supabase:local-postgres`: passed. It runs static RPC caller
  checks, settlement compatibility/concurrency tests, creates a disposable
  replay, runs beta-credit compatibility, credit-ledger lifecycle/concurrency,
  and two-user RLS negative tests against that replay, then drops the replay
  database.
- Manual production runbook verifier:
  `npm run verify:supabase:production-runbook`: passed. It prints the exact
  reviewed manual command sequence and validates that the repair plan still
  contains the required stop gates, metadata repair command, pending repair
  versions, and post-repair verifier.
- Bounded terminal-conflict verifier:
  `npm run verify:supabase:terminal-conflicts`: passed. It checks the same
  reviewed conflict counts used by the preflight and is safe to re-run after
  metadata repair, before pushing the six repair migrations.
- Settlement compatibility and concurrency test:
  `npm run test:scan-settlement:postgres`: passed. The test now refuses to run
  unless `ROLESIFT_DISPOSABLE_DB=1` is set and `SUPABASE_DB_URL` points at a
  local database/socket.
- Beta-credit mirror, overload, replay, refund, and execute-grant test:
  `npm run test:beta-credit:postgres`: passed.
- Credit-ledger lifecycle, refund-split, plan-change, week-boundary, execute-
  grant, and concurrent overspend test:
  `npm run test:credit-ledger:postgres`: passed.
- Credit-ledger source backfill preflight:
  `npm run verify:supabase:credit-ledger-preflight`: passed. It confirms the
  legacy row shapes, no orphan/duplicate refunds, and an unambiguous current
  subscription anchor for every debit user.
- Static RPC caller signature check:
  `npm run verify:rpc-callers`: passed.
- Direct disposable two-user RLS negative test:
  `npm run test:rls:postgres`: passed.
- Linked migration-list inspection:
  `supabase migration list --linked`: passed from the authenticated shell. It
  shows no remote-only versions and the same fourteen reviewed local-only
  versions.
- Read-only mapped-history verifier:
  `npm run verify:supabase:mapped-history`: passed. It verifies the eight
  historical local-only migrations are unrecorded remotely while their
  corresponding production tables, columns, constraints, indexes, triggers,
  RLS policies, known current table grants, and helper functions already exist.
  It also confirms the known `application_playbook_steps` authenticated write
  grants are still present before `20260615170000` removes them.
- Expected pre-repair application-owned catalog diff:
  `npm run verify:supabase:pre-repair-diff`: passed with
  `ROLESIFT_REPLAY_DB_URL` set to a fresh disposable replay. It verifies the
  expected 75 differences are exactly the reviewed repair-plan differences.
- Pre-approval verifier bundle:
  `npm run verify:supabase:preapproval`: passed. It runs static RPC caller
  checks, migration repair safety checks, repair plan consistency checks,
  the manual production runbook verifier, the bounded terminal-conflict
  verifier, the local disposable Postgres acceptance suite, expected-red
  pre-repair gate checks, mapped-history production checks, a fresh disposable
  migration replay, the expected pre-repair production diff, and the read-only
  production repair preflight, then drops the replay database.
- Production verifier counts must be refreshed; cache-repair and credit-bucket
  checks are expected-red until `20260620120000` and `20260714120000` apply.
- Clean replay catalog verification passes with all 48 migrations.
- Migration repair safety checker:
  `npm run verify:migration-repair-safety`: passed. It verifies the first five
  pending repair migrations have no top-level user-row DML, validates the exact
  bounded `scan_credit_events` allocation backfill in `20260714120000`, and
  rejects row deletion/truncation or destructive table/function/column drops.
- Repair plan consistency checker:
  `npm run verify:supabase:repair-plan`: passed. It verifies the documented
  metadata repair command marks only the eight mapped historical versions,
  confirms the preflight local-only list equals historical plus pending repair
  versions, confirms push-ready and dry-run expected versions match, and checks
  every referenced version has a local migration file.
- Aggregate expected-red checker:
  `npm run verify:supabase:expected-red`: passed. It verifies `push-ready`,
  `history-aligned`, and `repair-postcheck` fail before production repair for
  the reviewed missing-history reason, not for an unrelated verifier drift.
- Read-only production repair preflight:
  `npm run verify:supabase:repair-preflight`: passed. It verifies the current
  remote migration-history shape, zero terminal conflicts, and current
  pre-repair RPC/object grant state still match this plan.
- Push-ready migration history checker:
  `npm run verify:supabase:push-ready`: expected-red before metadata repair,
  failing because the eight mapped historical versions are still remote-missing.
  It must pass after the `supabase migration repair --linked --status applied`
  command and before `supabase db push --linked --dry-run`.
- Linked push dry-run checker:
  `npm run verify:supabase:push-dry-run`: expected-red before metadata repair
  and currently requires `SUPABASE_ACCESS_TOKEN`/linked push access. It runs
  `verify:supabase:push-ready` first, then runs
  `supabase db push --linked --dry-run` and fails if the dry-run output
  includes any migration outside the reviewed six repair migrations.
- Post-repair migration history checker:
  `npm run verify:supabase:history-aligned`: expected-red before repair,
  failing on the same fourteen local-only versions. It must pass after metadata
  repair and migration push.
- Post-push repair verifier bundle:
  `npm run verify:supabase:repair-postcheck`: expected-red before repair,
  failing first on migration history alignment. It must pass after metadata
  repair and migration push; it runs history alignment, the production verifier,
  credit-ledger data integrity, and the production-to-replay application catalog
  diff in sequence. When no
  `ROLESIFT_REPLAY_DB_URL` is supplied, it creates a fresh disposable replay
  after history and production verification pass, then drops it after the diff.
- Expected application-owned catalog diff before repair: 75 concrete differences, all
  mapped to the six pending repair migrations.
- Linked migration list before repair: eight mapped historical versions plus
  the six repair migrations are local-only.
- Bounded production terminal-conflict query before repair:
  `terminal_conflicts_total=0`, `terminal_conflicts_since_cutoff=0`,
  `active_results_in_conflict=0`.
- The application-owned schema diff must be rerun after the production repair;
  it is expected to be clean after excluding Supabase-managed platform state.
- Run the repeatable diff with `SUPABASE_DB_URL` for production and
  `ROLESIFT_REPLAY_DB_URL` for the disposable replay:
  `npm run verify:supabase:diff`.
- The token-based live API harness was unavailable because no disposable access
  tokens were configured. Its cross-user isolation requirement is covered by
  `verify:supabase:rls-live-readonly`, which switches to `authenticated` inside
  a read-only transaction for two existing production identities and proves
  zero cross-user rows across all 16 user-owned tables.

## Post-Production Evidence

- Corrected linked push: all six repair migrations applied in reviewed order.
- Migration history: `verify:supabase:history-aligned` passes with 48 versions.
- Live production verifier: 297 passed, 0 warned, 0 failed. This includes REST
  RPC probes, 22 RLS-enabled tables, expected policies, exact grants, anonymous
  denial checks, indexes, constraints, triggers, functions, and privacy probes.
- Live two-user RLS: `verify:supabase:rls-live-readonly` passes for two existing
  identities in a read-only transaction with zero cross-user rows.
- Credit ledger: `verify:supabase:credit-ledger-postcheck` passes for all 187
  rows; allocation sums, refund reversals, and lifetime grant balances are valid.
- Fresh PostgreSQL 17 replay: all 48 migrations pass, including the exact
  production beta-default fixture and legacy credit-allocation fixture.
- Catalog equality: `verify:supabase:diff` reports that application-owned
  production and replay catalogs match. Supabase-managed effective
  `service_role` ownership on the trigger-only allocation helper is normalized;
  its definition and client-role denials remain compared and verified.
- Postcheck bundle: `verify:supabase:repair-postcheck` passes end to end and
  disposes its replay database.
- Final supporting checks: terminal conflicts remain zero, static RPC callers
  pass, real PostgreSQL settlement tests pass, and smoke passes 63/63.

## Completion Audit

Current evidence after the corrected production push:

| Requirement | Current evidence | Status |
| --- | --- | --- |
| Inspect `supabase/migrations` | 48 local migrations are present; full replay, the production-shaped beta-default fixture, and the legacy allocation fixture pass | Proven after compatibility correction |
| Inspect linked migration list | Authenticated linked list shows all 48 versions aligned with no local-only or remote-only version | Proven post-repair |
| Inspect production catalog before repair | `verify:supabase:mapped-history`, `verify:supabase:pre-repair-diff`, and `verify:supabase:repair-preflight` pass | Proven pre-approval |
| Map every missing historical migration to existing objects | Mapping table above plus `verify:supabase:mapped-history` | Proven pre-approval |
| Produce minimal repair sequence | Ten-step sequence above plus `verify:supabase:repair-plan` consistency checks; corrected retry applied exactly six migrations | Proven and applied |
| Do not apply destructive schema changes or delete user rows | `verify:migration-repair-safety` passes for six pending migrations, preserves the production beta default, and constrains `20260714120000` to the reviewed allocation-column backfill; the failed schema attempt rolled back with all 75 planned differences intact | Proven through failed-attempt rollback boundary |
| Reconfirm grants, RLS, and function privileges | Live verifier passes 297/297 and the live read-only two-user RLS probe passes across 16 user-owned tables | Proven post-repair |
| Remove obsolete RPC overloads only after caller verification | Plan explicitly keeps compatibility overloads and defers removal to a later migration after deployed caller observation | Proven pre-approval |
| Clean replay on disposable DB | `verify:supabase:migration-replay` passes with the production-shaped beta-default fixture and all 48 migrations | Proven after compatibility correction |
| Local/remote history aligned | `verify:supabase:history-aligned` passes with 48 versions | Proven post-repair |
| Production schema matches replay | Fresh replay plus `verify:supabase:diff` reports application-owned catalogs match | Proven post-repair |
| Post-repair verifiers pass | Integrated postcheck passes history, 297/297 production verifier, live two-user RLS, 187-row ledger integrity, replay, and zero catalog drift | Proven post-repair |
| Linked dry-run only includes reviewed repairs | Push-ready and authenticated ordered dry run passed for exactly the six migrations that were applied | Proven pre-push and confirmed by aligned history |
| RLS negative tests | Disposable two-user RLS and live production read-only two-user isolation both pass | Proven post-repair |

All production database compatibility completion rows are green. Application
release deployment remains a separately authorized delivery action; the repaired
database preserves the legacy RPC overloads required by the currently deployed
application while supporting the current checkout contract.

## Rollback Boundary

Migration-history repair has no automatic rollback because deleting history
rows can make later pushes unsafe. If a check fails, stop before applying
additional migrations and investigate the catalog difference. Do not use a
destructive schema rollback or delete user rows. If the credit-ledger backfill
postcheck fails, stop application deployment and correct forward with a new
committed migration; do not reverse the allocation columns or rewrite the
original `credits_delta` audit trail.

Actual first-push rollback point: `20260615160000` failed while replacing the
six-argument beta reservation RPC. No migration version was recorded, no later
migration ran, and the post-failure production-to-replay diff remained exactly
the reviewed 75 differences. The corrected retry was committed, repeated replay,
push-readiness, ordered dry-run, conflict, and ledger preflight checks, received
fresh explicit approval, and then applied successfully. Future repair failures
must retain the same fix-forward, no-row-deletion boundary.
