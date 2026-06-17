#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const userId = crypto.randomUUID();
const email = `beta-credit-${userId}@example.test`;
const requestId = `beta-credit-${userId}`;
const fingerprint = crypto.createHash("sha256").update(requestId).digest("hex");

main();

function main() {
  assertDisposableDatabase();

  try {
    seed();
    testSignaturesAndPrivileges();
    testMirrorsAndCompatibility();
    console.log("Disposable Postgres beta-credit compatibility tests passed.");
  } finally {
    runSql(`delete from public.beta_access where email = '${email}';`, { allowFailure: true });
    runSql(`delete from auth.users where id = '${userId}';`, { allowFailure: true });
  }
}

function assertDisposableDatabase() {
  if (process.env.ROLESIFT_DISPOSABLE_DB !== "1") {
    throw new Error("Set ROLESIFT_DISPOSABLE_DB=1 to confirm this is a disposable local database.");
  }
  if (!/^postgres(ql)?:\/\//i.test(dbUrl)) {
    throw new Error("SUPABASE_DB_URL is required.");
  }

  const parsed = new URL(dbUrl);
  const socketHost = parsed.searchParams.get("host") || "";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  const localSocket = socketHost.startsWith("/tmp/") || socketHost.startsWith("/private/tmp/");
  if (!localHost && !localSocket) {
    throw new Error("Beta-credit mutation tests refuse to run against a non-local database.");
  }
}

function seed() {
  runSql(`
    insert into auth.users (id, email) values ('${userId}', '${email}');
    insert into public.beta_access (
      email, approved, quick_scan_credits,
      profile_match_scans_remaining, deep_scan_credits, max_level
    ) values ('${email}', true, 30, 0, 0, 3);
  `);
}

function testSignaturesAndPrivileges() {
  for (const signature of [
    "public.reserve_beta_access_scan(uuid,text,text,text,text)",
    "public.reserve_beta_access_scan(uuid,text,integer,text,text,text)",
    "public.consume_beta_access_scan(uuid,text)",
    "public.refund_beta_access_scan_reservation(uuid,uuid,text)"
  ]) {
    assert.deepEqual(row(`
      select
        has_function_privilege('anon', '${signature}', 'execute')::text,
        has_function_privilege('authenticated', '${signature}', 'execute')::text,
        has_function_privilege('service_role', '${signature}', 'execute')::text;
    `), ["false", "false", "true"]);
  }
}

function testMirrorsAndCompatibility() {
  assert.deepEqual(betaCredits(), [30, 30, 30]);

  assert.deepEqual(row(`
    select credits_delta::text, credits_remaining::text, idempotency_state
    from public.reserve_beta_access_scan(
      '${userId}', 'quick', 'compatibility-test', '${requestId}', '${fingerprint}'
    );
  `), ["-2", "28", "new"]);
  assert.deepEqual(betaCredits(), [28, 28, 28]);

  assert.deepEqual(row(`
    select credits_delta::text, credits_remaining::text, idempotency_state
    from public.reserve_beta_access_scan(
      '${userId}', 'quick', 2, 'compatibility-test', '${requestId}', '${fingerprint}'
    );
  `), ["-2", "28", "request_replay"]);
  assert.deepEqual(betaCredits(), [28, 28, 28]);

  expectSqlFailure(`
    select *
    from public.reserve_beta_access_scan(
      '${userId}', 'quick', 3, 'compatibility-test', 'invalid-cost', '${fingerprint}'
    );
  `, /SCAN_CREDIT_COST_INVALID/);

  assert.equal(scalar(`
    select (refund_event_id is not null)::text
    from public.refund_beta_access_scan_reservation(
      '${userId}',
      (select id from public.scan_credit_events where request_id = '${requestId}'),
      'compatibility_test'
    );
  `), "true");
  assert.deepEqual(betaCredits(), [30, 30, 30]);

  assert.equal(scalar(`
    select quick_scan_credits::text
    from public.consume_beta_access_scan('${userId}', 'deep');
  `), "20");
  assert.deepEqual(betaCredits(), [20, 20, 20]);
}

function betaCredits() {
  return row(`
    select
      quick_scan_credits::text,
      profile_match_scans_remaining::text,
      deep_scan_credits::text
    from public.beta_access
    where email = '${email}';
  `).map(Number);
}

function scalar(sql) {
  return runSql(sql).trim();
}

function row(sql) {
  return scalar(sql).split("|");
}

function expectSqlFailure(sql, pattern) {
  const result = executePsql(sql);
  assert.notEqual(result.status, 0, "expected SQL statement to fail");
  assert.match(String(result.stderr || ""), pattern);
}

function runSql(sql, options = {}) {
  const result = executePsql(sql);
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(safeMessage(result.stderr || "psql command failed"));
  }
  return String(result.stdout || "");
}

function executePsql(sql) {
  return spawnSync(psqlBin, [
    "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`
  ], {
    input: sql,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"]
  });
}

function safeMessage(value) {
  return String(value || "unknown error")
    .replace(dbUrl, "[database-url-redacted]")
    .slice(0, 2000);
}
