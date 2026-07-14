#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const expectedState = String(process.argv[2] || "").trim().toLowerCase();
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  assert.ok(["pre", "post"].includes(expectedState), "Pass pre or post as the expected credit-ledger state.");
  assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");

  const columnCount = Number(readScalar(`
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'scan_credit_events'
      and column_name in ('plan_credits_delta', 'grant_credits_delta', 'credit_window');
  `));

  if (expectedState === "pre") {
    assert.equal(columnCount, 0, "Credit-bucket columns already exist; refresh the pre-repair plan.");
    const state = readJson(legacyStateQuery());
    assert.equal(state.malformed_grants, 0, "Legacy grant rows contain a negative credit delta.");
    assert.equal(state.malformed_debits, 0, "Legacy debit rows contain a non-negative credit delta.");
    assert.equal(state.malformed_refunds, 0, "Legacy refund rows contain a negative credit delta.");
    assert.equal(state.duplicate_refund_reservations, 0, "Legacy reservations contain duplicate balance-bearing refunds.");
    assert.equal(state.orphan_refunds, 0, "Legacy refunds reference a missing debit reservation.");
    assert.equal(state.debit_users_with_multiple_subscription_rows, 0,
      "A debit user has multiple subscription rows, making the reviewed historical allocation anchor ambiguous.");
    console.log(`Credit-ledger backfill preflight passed (${state.total_rows} ledger rows, ${state.debit_rows} debits, ${state.refund_rows} refunds, ${state.grant_rows} grants).`);
    return;
  }

  assert.equal(columnCount, 3, "Credit-bucket columns are missing or only partially applied.");
  const state = readJson(migratedStateQuery());
  assert.equal(state.null_allocations, 0, "Migrated ledger rows contain null allocation values.");
  assert.equal(state.grant_allocation_mismatches, 0, "One-time grant allocation rows do not match their credit delta.");
  assert.equal(state.debit_refund_allocation_mismatches, 0, "Debit/refund bucket splits do not add up to credits_delta.");
  assert.equal(state.refund_reversal_mismatches, 0, "A refund does not reverse the original debit bucket split.");
  assert.equal(state.negative_grant_balance_users, 0, "At least one user has a negative one-time-grant balance after backfill.");
  assert.equal(state.orphan_refunds, 0, "A migrated refund references a missing debit reservation.");
  console.log(`Credit-ledger post-migration integrity passed (${state.total_rows} ledger rows checked).`);
}

function legacyStateQuery() {
  return `
    with debit_users as (
      select distinct user_id
      from public.scan_credit_events
      where event_type = 'scan_credit_debit'
    ), subscription_counts as (
      select subscriptions.user_id, count(*) as row_count
      from public.subscriptions subscriptions
      join debit_users on debit_users.user_id = subscriptions.user_id
      group by subscriptions.user_id
    )
    select jsonb_build_object(
      'total_rows', count(*),
      'debit_rows', count(*) filter (where event_type = 'scan_credit_debit'),
      'refund_rows', count(*) filter (where event_type = 'scan_credit_refund'),
      'grant_rows', count(*) filter (where event_type in ('admin_test_credit_grant', 'invite_code_credit_grant')),
      'malformed_grants', count(*) filter (
        where event_type in ('admin_test_credit_grant', 'invite_code_credit_grant') and credits_delta < 0
      ),
      'malformed_debits', count(*) filter (
        where event_type = 'scan_credit_debit' and credits_delta >= 0
      ),
      'malformed_refunds', count(*) filter (
        where event_type = 'scan_credit_refund' and credits_delta < 0
      ),
      'duplicate_refund_reservations', (
        select count(*) from (
          select related_event_id
          from public.scan_credit_events
          where related_event_id is not null and event_type = 'scan_credit_refund'
          group by related_event_id
          having count(*) > 1
        ) duplicate_refunds
      ),
      'orphan_refunds', (
        select count(*)
        from public.scan_credit_events refund
        left join public.scan_credit_events debit
          on debit.id = refund.related_event_id and debit.event_type = 'scan_credit_debit'
        where refund.event_type = 'scan_credit_refund' and debit.id is null
      ),
      'debit_users_with_multiple_subscription_rows', (
        select count(*) from subscription_counts where row_count > 1
      )
    )
    from public.scan_credit_events;
  `;
}

function migratedStateQuery() {
  return `
    with first_refunds as (
      select distinct on (related_event_id)
        id, related_event_id, credits_delta, plan_credits_delta, grant_credits_delta, credit_window
      from public.scan_credit_events
      where event_type = 'scan_credit_refund'
      order by related_event_id, created_at, id
    ), grant_balances as (
      select user_id, coalesce(sum(grant_credits_delta), 0) as balance
      from public.scan_credit_events
      group by user_id
    )
    select jsonb_build_object(
      'total_rows', count(*),
      'null_allocations', count(*) filter (
        where plan_credits_delta is null or grant_credits_delta is null
      ),
      'grant_allocation_mismatches', count(*) filter (
        where event_type in ('admin_test_credit_grant', 'invite_code_credit_grant')
          and (plan_credits_delta <> 0 or grant_credits_delta <> greatest(0, credits_delta) or credit_window is not null)
      ),
      'debit_refund_allocation_mismatches', count(*) filter (
        where event_type in ('scan_credit_debit', 'scan_credit_refund')
          and credits_delta <> 0
          and (plan_credits_delta + grant_credits_delta <> credits_delta or credit_window not in ('week', 'lifetime'))
      ),
      'refund_reversal_mismatches', (
        select count(*)
        from first_refunds refund
        join public.scan_credit_events debit on debit.id = refund.related_event_id
        where refund.credits_delta <> -debit.credits_delta
          or refund.plan_credits_delta <> -debit.plan_credits_delta
          or refund.grant_credits_delta <> -debit.grant_credits_delta
          or refund.credit_window is distinct from debit.credit_window
      ),
      'negative_grant_balance_users', (
        select count(*) from grant_balances where balance < 0
      ),
      'orphan_refunds', (
        select count(*)
        from public.scan_credit_events refund
        left join public.scan_credit_events debit
          on debit.id = refund.related_event_id and debit.event_type = 'scan_credit_debit'
        where refund.event_type = 'scan_credit_refund' and debit.id is null
      )
    )
    from public.scan_credit_events;
  `;
}

function readScalar(query) {
  return runQuery(query).trim();
}

function readJson(query) {
  return JSON.parse(runQuery(query).trim());
}

function runQuery(query) {
  const result = spawnSync(psqlBin, [
    "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`, "-c", query
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(result.stderr || result.stdout || "psql query failed"));
  }
  return String(result.stdout || "");
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgresql:", "postgres:"].includes(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function redact(value) {
  return String(value || "").replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]").slice(0, 5000);
}
