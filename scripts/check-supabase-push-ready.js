#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pendingRepairVersions } = require("./check-supabase-production-runbook.js");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const expectedPendingRepairVersions = [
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
    expectedPendingRepairVersions,
    pendingRepairVersions,
    "Push-ready expected pending versions must match the reviewed production runbook."
  );

  const localVersions = readLocalMigrationVersions();
  const remoteVersions = readRemoteMigrationVersions();
  const remoteSet = new Set(remoteVersions);
  const localSet = new Set(localVersions);
  const localOnly = localVersions.filter((version) => !remoteSet.has(version));
  const remoteOnly = remoteVersions.filter((version) => !localSet.has(version));

  assert.deepEqual(remoteOnly, [], `Remote migration history contains unknown version(s): ${remoteOnly.join(", ")}`);
  assert.deepEqual(
    localOnly,
    expectedPendingRepairVersions,
    `Database is not ready for the reviewed pending-migration push.\nExpected pending versions: ${expectedPendingRepairVersions.join(", ")}\nActual pending versions:   ${localOnly.join(", ")}`
  );

  const betaDefaultState = readProductionBetaDefaultState();
  assert.equal(
    betaDefaultState.count,
    4,
    "Production beta reserve RPC default count differs from the reviewed compatibility state."
  );
  assert.match(
    String(betaDefaultState.expression || "").toLowerCase(),
    /^null::integer,\s*'analyze-job-private-beta'::text,\s*''::text,\s*''::text$/,
    "Production beta reserve RPC defaults differ from the reviewed compatibility state."
  );

  console.log(`Supabase push-ready check passed (${expectedPendingRepairVersions.length} pending repair migrations).`);
}

function readLocalMigrationVersions() {
  return fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14))
    .sort();
}

function readRemoteMigrationVersions() {
  const result = spawnSync(psqlBin, [
    "-X",
    "-A",
    "-t",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c",
    "select coalesce(jsonb_agg(version order by version), '[]'::jsonb) from supabase_migrations.schema_migrations;"
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "migration history query failed")));
  }

  return JSON.parse(String(result.stdout || "").trim());
}

function readProductionBetaDefaultState() {
  const query = `
    select jsonb_build_object(
      'count', p.pronargdefaults,
      'expression', pg_get_expr(p.proargdefaults, 0)
    )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'reserve_beta_access_scan'
      and pg_get_function_identity_arguments(p.oid) =
        'target_user_id uuid, target_scan_type text, target_credit_cost integer, target_source text, target_request_id text, target_billing_fingerprint text';
  `;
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
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "beta default query failed")));
  }

  const output = String(result.stdout || "").trim();
  assert.ok(output, "Production six-argument beta reserve RPC is missing.");
  return JSON.parse(output);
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
