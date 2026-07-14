#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const userA = crypto.randomUUID();
const userB = crypto.randomUUID();
const scanA = crypto.randomUUID();
const scanB = crypto.randomUUID();
const applicationA = crypto.randomUUID();
const applicationB = crypto.randomUUID();

main();

function main() {
  assertDisposableDatabase();

  try {
    seedRows();
    testSelectIsolation();
    testDeleteIsolation();
    testWriteGrants();
    testRpcExecutionPrivileges();
    console.log("Disposable Postgres RLS negative tests passed.");
  } finally {
    runSql(`
      delete from auth.users
      where id in ('${userA}', '${userB}');
    `, { allowFailure: true });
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
    throw new Error("RLS mutation tests refuse to run against a non-local database.");
  }
}

function seedRows() {
  runSql(`
    insert into auth.users (id, email) values
      ('${userA}', 'rls-a-${userA}@example.test'),
      ('${userB}', 'rls-b-${userB}@example.test');

    insert into public.profiles (user_id, email, display_name) values
      ('${userA}', 'rls-a-${userA}@example.test', 'User A'),
      ('${userB}', 'rls-b-${userB}@example.test', 'User B');

    insert into public.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged,
      source_mode, description_state, scan_quality, extraction_method
    ) values
      (
        '${scanA}', '${userA}', 'quick', 'quick', '${"a".repeat(64)}',
        '${"b".repeat(64)}', 'none', '{"owner":"a"}'::jsonb, 0,
        'manual_paste', 'manual_paste', 'manual_paste', 'manual_paste'
      ),
      (
        '${scanB}', '${userB}', 'quick', 'quick', '${"c".repeat(64)}',
        '${"d".repeat(64)}', 'none', '{"owner":"b"}'::jsonb, 0,
        'manual_paste', 'manual_paste', 'manual_paste', 'manual_paste'
      );

    insert into public.applications (id, user_id, scan_result_id, job_title) values
      ('${applicationA}', '${userA}', '${scanA}', 'User A role'),
      ('${applicationB}', '${userB}', '${scanB}', 'User B role');

    insert into public.application_playbook_steps (
      user_id, context_type, context_id, step_key
    ) values
      ('${userA}', 'application', '${applicationA}', 'understand_role'),
      ('${userB}', 'application', '${applicationB}', 'understand_role');

    insert into public.scan_credit_events (
      user_id, event_type, credits_delta, source
    ) values
      ('${userA}', 'invite_code_credit_grant', 7, 'rls-test'),
      ('${userB}', 'invite_code_credit_grant', 9, 'rls-test');
  `);
}

function testSelectIsolation() {
  for (const [table, ownId, otherId] of [
    ["scan_results", scanA, scanB],
    ["applications", applicationA, applicationB]
  ]) {
    assert.equal(asAuthenticatedUser(userA, `select count(*) from public.${table} where id = '${ownId}';`), "1");
    assert.equal(asAuthenticatedUser(userA, `select count(*) from public.${table} where id = '${otherId}';`), "0");
  }

  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.profiles where user_id = '${userA}';`), "1");
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.profiles where user_id = '${userB}';`), "0");
  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.scan_credit_events where user_id = '${userA}' and grant_credits_delta = 7;`),
    "1"
  );
  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.scan_credit_events where user_id = '${userB}';`),
    "0"
  );

  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.application_playbook_steps where context_id = '${applicationA}';`),
    "1"
  );
  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.application_playbook_steps where context_id = '${applicationB}';`),
    "0"
  );

  expectSqlFailure(
    roleSql("anon", null, "select count(*) from public.scan_results;"),
    /permission denied for table scan_results/i
  );
}

function testDeleteIsolation() {
  assert.equal(
    asAuthenticatedUser(
      userA,
      `with deleted as (delete from public.scan_results where id = '${scanB}' returning 1) select count(*) from deleted;`
    ),
    "0"
  );
  assert.equal(runSql(`select count(*) from public.scan_results where id = '${scanB}';`).trim(), "1");
}

function testWriteGrants() {
  assert.equal(
    asAuthenticatedUser(
      userA,
      `with updated as (
        update public.profiles
        set display_name = 'Updated User A'
        where user_id = '${userA}'
        returning 1
      ) select count(*) from updated;`
    ),
    "1"
  );
  assert.equal(
    asAuthenticatedUser(
      userA,
      `with updated as (
        update public.profiles
        set display_name = 'Cross-user update'
        where user_id = '${userB}'
        returning 1
      ) select count(*) from updated;`
    ),
    "0"
  );
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `update public.profiles set plan = 'pro' where user_id = '${userA}';`
    ),
    /permission denied for table profiles/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.scan_results (
        user_id, scan_type, scan_level, job_fingerprint,
        job_description_hash, result_json
      ) values (
        '${userA}', 'quick', 'quick', '${"e".repeat(64)}',
        '${"f".repeat(64)}', '{}'::jsonb
      );`
    ),
    /permission denied for table scan_results/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.applications (user_id, job_title) values ('${userA}', 'Denied write');`
    ),
    /permission denied for table applications/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.application_playbook_steps (
        user_id, context_type, context_id, step_key
      ) values (
        '${userA}', 'application', '${applicationA}', 'apply'
      );`
    ),
    /permission denied for table application_playbook_steps/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.scan_credit_events (
        user_id, event_type, credits_delta, grant_credits_delta, source
      ) values ('${userA}', 'invite_code_credit_grant', 100, 100, 'forged-grant');`
    ),
    /permission denied for table scan_credit_events/i
  );
}

function testRpcExecutionPrivileges() {
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `select * from public.reserve_scan_credits(
        '${userA}', 'quick', 2, 10, 'lifetime', 1,
        'rls-test', 'rls-test', '${"0".repeat(64)}'
      );`
    ),
    /permission denied for function reserve_scan_credits/i
  );
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `select * from public.get_scan_credit_balance('${userA}', 30, 'week');`
    ),
    /permission denied for function get_scan_credit_balance/i
  );
}

function asAuthenticatedUser(userId, sql) {
  return runSql(roleSql("authenticated", userId, sql)).trim();
}

function roleSql(role, userId, sql) {
  const claim = userId
    ? `set local "request.jwt.claim.sub" = '${userId}';`
    : "";
  return `
    begin;
    set local role ${role};
    ${claim}
    ${sql}
    rollback;
  `;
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
