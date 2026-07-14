#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  historicalRepairVersions,
  pendingRepairVersions
} = require("./check-supabase-production-runbook.js");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

const expectedLocalOnlyVersions = [
  "20260513120000",
  "20260513130000",
  "20260514100000",
  "20260514110000",
  "20260514120000",
  "20260514130000",
  "20260516100000",
  "20260601090000",
  "20260615160000",
  "20260615170000",
  "20260615171000",
  "20260615180000",
  "20260620120000",
  "20260714120000"
];

main();

function main() {
  assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");
  assert.deepEqual(
    expectedLocalOnlyVersions,
    [...historicalRepairVersions, ...pendingRepairVersions],
    "Preflight expected local-only versions must match the reviewed production runbook."
  );

  const localVersions = readLocalMigrationVersions();
  const remoteVersions = new Set(readJson("select coalesce(jsonb_agg(version order by version), '[]'::jsonb) from supabase_migrations.schema_migrations;"));
  const localOnlyVersions = localVersions.filter((version) => !remoteVersions.has(version));
  const remoteOnlyVersions = [...remoteVersions].filter((version) => !localVersions.includes(version)).sort();

  assert.deepEqual(remoteOnlyVersions, [], `Remote has migration version(s) missing locally: ${remoteOnlyVersions.join(", ")}`);
  assert.deepEqual(
    localOnlyVersions,
    expectedLocalOnlyVersions,
    `Local-only migration versions differ from the reviewed repair plan.\nExpected: ${expectedLocalOnlyVersions.join(", ")}\nActual:   ${localOnlyVersions.join(", ")}`
  );

  const conflictCounts = readJson(conflictCountQuery());
  assert.deepEqual(conflictCounts, {
    terminal_conflicts_total: 0,
    terminal_conflicts_since_cutoff: 0,
    active_results_in_conflict: 0
  });

  const objectState = readJson(objectStateQuery());
  assert.equal(objectState.scan_results_reservation_event_id, false, "Production already has scan_results.reservation_event_id; refresh the repair plan.");
  assert.equal(objectState.complete_scan_credit_reservation, false, "Production already has complete_scan_credit_reservation; refresh the repair plan.");
  assert.equal(objectState.refund_scan_credit_reservation_4arg, false, "Production already has the four-argument refund RPC; refresh the repair plan.");
  assert.equal(objectState.reserve_scan_result_repair, false, "Production already has the scan repair reservation RPC; refresh the repair plan.");
  assert.equal(objectState.complete_scan_result_repair, false, "Production already has the scan repair completion RPC; refresh the repair plan.");
  assert.equal(objectState.reserve_scan_work, false, "Production already has the immutable scan work reservation RPC; refresh the repair plan.");
  assert.equal(objectState.reserve_beta_access_scan_5arg, false, "Production already has the five-argument beta reserve RPC; refresh the repair plan.");
  assert.equal(objectState.scan_credit_bucket_columns, false, "Production already has the separated credit-bucket columns; refresh the repair plan.");
  assert.equal(objectState.get_scan_credit_balance, false, "Production already has the credit-bucket balance RPC; refresh the repair plan.");
  assert.equal(objectState.set_scan_credit_event_allocations, false, "Production already has the credit allocation trigger function; refresh the repair plan.");
  assert.equal(objectState.scan_credit_event_allocations_trigger, false, "Production already has the credit allocation trigger; refresh the repair plan.");
  assert.equal(objectState.scan_credit_bucket_index, false, "Production already has the credit-bucket index; refresh the repair plan.");

  const grants = readJson(functionGrantQuery());
  assertServiceRoleOnly(grants, "reserve_scan_credits");
  assertServiceRoleOnly(grants, "reserve_beta_access_scan");
  assertServiceRoleOnly(grants, "refund_scan_credit_reservation");
  assertServiceRoleOnly(grants, "refund_beta_access_scan_reservation");
  assertServiceRoleOnly(grants, "recover_stale_scan_credit_reservations");
  assertServiceRoleOnly(grants, "finalize_scan_credit_reservation");
  assertPublicExecuteStillPresent(grants, "set_rolecheck_updated_at");
  assertPublicExecuteStillPresent(grants, "sync_beta_access_credit_mirrors");

  console.log("Supabase repair preflight checks passed.");
}

function readLocalMigrationVersions() {
  return fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14))
    .sort();
}

function readJson(query) {
  const result = spawnSync(psqlBin, [
    "-X",
    "-A",
    "-t",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c",
    query
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "psql query failed")));
  }

  return JSON.parse(String(result.stdout || "").trim());
}

function conflictCountQuery() {
  return `
    with terminal_conflicts as (
      select
        related_event_id,
        max(created_at) as last_terminal_at,
        count(*) as terminal_count
      from public.scan_credit_events
      where related_event_id is not null
        and event_type in ('scan_completed', 'scan_credit_refund', 'private_beta_scan_refund')
      group by related_event_id
      having count(*) > 1
    ),
    active_conflict_results as (
      select distinct completed.scan_result_id
      from public.scan_credit_events completed
      join terminal_conflicts conflict
        on conflict.related_event_id = completed.related_event_id
      join public.scan_results result
        on result.id = completed.scan_result_id
      where completed.event_type = 'scan_completed'
        and result.deleted_at is null
    )
    select jsonb_build_object(
      'terminal_conflicts_total', (select count(*) from terminal_conflicts),
      'terminal_conflicts_since_cutoff', (
        select count(*)
        from terminal_conflicts
        where last_terminal_at >= timestamptz '2026-06-15 00:00:00+00'
      ),
      'active_results_in_conflict', (select count(*) from active_conflict_results)
    );
  `;
}

function objectStateQuery() {
  return `
    select jsonb_build_object(
      'scan_results_reservation_event_id', exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'scan_results'
          and column_name = 'reservation_event_id'
      ),
      'complete_scan_credit_reservation', to_regprocedure(
        'public.complete_scan_credit_reservation(uuid,uuid,jsonb,text,text,text)'
      ) is not null,
      'refund_scan_credit_reservation_4arg', to_regprocedure(
        'public.refund_scan_credit_reservation(uuid,uuid,text,uuid)'
      ) is not null,
      'reserve_scan_result_repair', to_regprocedure(
        'public.reserve_scan_result_repair(uuid,uuid,text,text)'
      ) is not null,
      'complete_scan_result_repair', to_regprocedure(
        'public.complete_scan_result_repair(uuid,uuid,uuid,jsonb,text,text,text)'
      ) is not null,
      'reserve_scan_work', to_regprocedure(
        'public.reserve_scan_work(uuid,text,integer,integer,text,integer,text,text,text)'
      ) is not null,
      'reserve_beta_access_scan_5arg', to_regprocedure(
        'public.reserve_beta_access_scan(uuid,text,text,text,text)'
      ) is not null,
      'scan_credit_bucket_columns', (
        select count(*) = 3
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'scan_credit_events'
          and column_name in ('plan_credits_delta', 'grant_credits_delta', 'credit_window')
      ),
      'get_scan_credit_balance', to_regprocedure(
        'public.get_scan_credit_balance(uuid,integer,text)'
      ) is not null,
      'set_scan_credit_event_allocations', to_regprocedure(
        'public.set_scan_credit_event_allocations()'
      ) is not null,
      'scan_credit_event_allocations_trigger', exists (
        select 1
        from pg_trigger
        where tgname = 'set_scan_credit_event_allocations'
          and tgrelid = 'public.scan_credit_events'::regclass
          and not tgisinternal
      ),
      'scan_credit_bucket_index', to_regclass(
        'public.scan_credit_events_user_bucket_window_idx'
      ) is not null
    );
  `;
}

function functionGrantQuery() {
  return `
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.proname,
      'args', pg_get_function_identity_arguments(p.oid),
      'executeAnon', has_function_privilege('anon', p.oid, 'execute'),
      'executeAuthenticated', has_function_privilege('authenticated', p.oid, 'execute'),
      'executeServiceRole', has_function_privilege('service_role', p.oid, 'execute')
    ) order by p.proname, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'reserve_scan_credits',
        'reserve_beta_access_scan',
        'refund_scan_credit_reservation',
        'refund_beta_access_scan_reservation',
        'recover_stale_scan_credit_reservations',
        'finalize_scan_credit_reservation',
        'set_rolecheck_updated_at',
        'sync_beta_access_credit_mirrors'
      );
  `;
}

function assertServiceRoleOnly(grants, functionName) {
  const matches = grants.filter((grant) => grant.name === functionName);
  assert.ok(matches.length > 0, `${functionName} is missing.`);
  const unsafe = matches.filter((grant) =>
    grant.executeAnon !== false ||
    grant.executeAuthenticated !== false ||
    grant.executeServiceRole !== true
  );
  assert.deepEqual(unsafe, [], `${functionName} should be executable only by service_role.`);
}

function assertPublicExecuteStillPresent(grants, functionName) {
  const matches = grants.filter((grant) => grant.name === functionName);
  assert.equal(matches.length, 1, `${functionName} expected exactly once before repair.`);
  assert.equal(matches[0].executeAnon, true, `${functionName} anon execute state differs from reviewed pre-repair state.`);
  assert.equal(matches[0].executeAuthenticated, true, `${functionName} authenticated execute state differs from reviewed pre-repair state.`);
  assert.equal(matches[0].executeServiceRole, true, `${functionName} service_role execute state differs from reviewed pre-repair state.`);
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgresql:", "postgres:"].includes(parsed.protocol) && parsed.hostname;
  } catch {
    return false;
  }
}

function redact(value) {
  return value.replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]");
}
