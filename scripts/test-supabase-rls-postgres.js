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
const priorityRoleA = crypto.randomUUID();
const priorityRoleB = crypto.randomUUID();
const deleteUser = crypto.randomUUID();

main();

function main() {
  assertDisposableDatabase();

  try {
    seedRows();
    testSelectIsolation();
    testDeleteIsolation();
    testWriteGrants();
    testRpcExecutionPrivileges();
    testAccountDeletionRpc();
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

    insert into public.priority_plan_settings (user_id, weekly_capacity_minutes) values
      ('${userA}', 120),
      ('${userB}', 600);

    insert into public.priority_plan_roles (
      id, user_id, source_scan_result_id, stable_job_key, job_title, employer
    ) values
      ('${priorityRoleA}', '${userA}', '${scanA}', 'provider:test:user-a', 'User A planned role', 'A Ltd'),
      ('${priorityRoleB}', '${userB}', '${scanB}', 'provider:test:user-b', 'User B planned role', 'B Ltd');

    insert into public.priority_plan_events (
      user_id, priority_plan_role_id, event_type, changes
    ) values
      ('${userA}', '${priorityRoleA}', 'added', '{}'::jsonb),
      ('${userB}', '${priorityRoleB}', 'added', '{}'::jsonb);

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

    insert into public.billing_credit_ledger (
      user_id, event_type, stripe_event_id, stripe_invoice_id,
      stripe_customer_id, stripe_subscription_id, stripe_price_id,
      plan, credits_granted
    ) values
      ('${userA}', 'invoice_paid', 'evt_rls_a', 'in_rls_a', 'cus_rls_a', 'sub_rls_a', 'price_rls_a', 'starter', 30),
      ('${userB}', 'invoice_paid', 'evt_rls_b', 'in_rls_b', 'cus_rls_b', 'sub_rls_b', 'price_rls_b', 'plus', 60);
  `);
}

function testSelectIsolation() {
  for (const [table, ownId, otherId] of [
    ["scan_results", scanA, scanB],
    ["applications", applicationA, applicationB],
    ["priority_plan_roles", priorityRoleA, priorityRoleB]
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
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.billing_credit_ledger where user_id = '${userA}';`), "1");
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.billing_credit_ledger where user_id = '${userB}';`), "0");

  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.application_playbook_steps where context_id = '${applicationA}';`),
    "1"
  );
  assert.equal(
    asAuthenticatedUser(userA, `select count(*) from public.application_playbook_steps where context_id = '${applicationB}';`),
    "0"
  );
  assert.equal(asAuthenticatedUser(userA, `select weekly_capacity_minutes from public.priority_plan_settings where user_id = '${userA}';`), "120");
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.priority_plan_settings where user_id = '${userB}';`), "0");
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.priority_plan_events where priority_plan_role_id = '${priorityRoleA}';`), "1");
  assert.equal(asAuthenticatedUser(userA, `select count(*) from public.priority_plan_events where priority_plan_role_id = '${priorityRoleB}';`), "0");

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
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.billing_credit_ledger (
        user_id, event_type, plan, credits_granted
      ) values ('${userA}', 'invoice_paid', 'starter', 30);`
    ),
    /permission denied for table billing_credit_ledger/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `update public.profiles set display_name = 'Bypass attempt' where user_id = '${userA}';`
    ),
    /permission denied for table profiles/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `insert into public.scan_validation_events (user_id, decision_before)
       values ('${userA}', 'maybe');`
    ),
    /permission denied for table scan_validation_events/i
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
      `insert into public.priority_plan_roles (
        user_id, source_scan_result_id, stable_job_key, job_title
      ) values ('${userB}', '${scanB}', 'provider:test:cross-user', 'Cross-user write');`
    ),
    /permission denied for table priority_plan_roles/i
  );

  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `update public.priority_plan_settings set weekly_capacity_minutes = 2400 where user_id = '${userA}';`
    ),
    /permission denied for table priority_plan_settings/i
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
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `select public.delete_rolesift_user_account('${userA}');`
    ),
    /permission denied for function delete_rolesift_user_account/i
  );
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `select public.request_rolesift_account_deletion('${userA}', null);`
    ),
    /permission denied for function request_rolesift_account_deletion/i
  );
  expectSqlFailure(
    roleSql(
      "authenticated",
      userA,
      `select public.finalize_rolesift_account_auth_deletion('${scanA}', 'untrusted-worker');`
    ),
    /permission denied for function finalize_rolesift_account_auth_deletion/i
  );
}

function testAccountDeletionRpc() {
  const email = `delete-${deleteUser}@example.test`;
  runSql(`
    insert into auth.users (id, email) values ('${deleteUser}', '${email}');
    insert into public.profiles (user_id, email) values ('${deleteUser}', '${email}');
    insert into public.beta_feedback (user_id, email, overall_usefulness, trust_score, likelihood_to_use_again, changed_application_decision)
    values ('${deleteUser}', '${email}', 8, 8, 8, 'confirmed_thought');
    insert into public.beta_access (email) values ('${email}');
    insert into public.operational_error_events (source, event_type, user_id)
    values ('rls-test', 'account-delete', '${deleteUser}');
    insert into public.stripe_webhook_events (stripe_event_id, event_type, user_id)
    values ('evt_${deleteUser}', 'customer.deleted', '${deleteUser}');
  `);

  const result = runSql(`
    begin;
    set local role service_role;
    with requested as (
      select (public.request_rolesift_account_deletion('${deleteUser}', 'cus_rls_delete')).id
    ), reauthenticated as (
      select (public.mark_rolesift_account_deletion_reauthenticated(id, '${deleteUser}')).id from requested
    ), claimed as (
      select (public.claim_rolesift_account_deletion(
        id,
        'rls-delete-worker',
        60
      )).id from reauthenticated
    ), billing_closed as (
      select (public.advance_rolesift_account_deletion(
        id,
        'rls-delete-worker',
        'billing_closure_pending',
        'billing_closure_completed'
      )).id from claimed
    ), database_pending as (
      select (public.advance_rolesift_account_deletion(
        id,
        'rls-delete-worker',
        'billing_closure_completed',
        'database_deletion_pending'
      )).id from billing_closed
    ), auth_pending as (
      select (public.prepare_rolesift_account_auth_deletion(
        id,
        'rls-delete-worker'
      )).id from database_pending
    )
    select (public.finalize_rolesift_account_auth_deletion(
      id,
      'rls-delete-worker'
    )).state from auth_pending;
    commit;
  `).trim();
  assert.match(result, /completed/);
  assert.equal(runSql(`select count(*) from auth.users where id = '${deleteUser}';`).trim(), "0");
  assert.equal(runSql(`select count(*) from public.beta_feedback where user_id = '${deleteUser}' or email = '${email}';`).trim(), "0");
  assert.equal(runSql(`select count(*) from public.beta_access where email = '${email}';`).trim(), "0");
  assert.equal(runSql(`select count(*) from public.operational_error_events where user_id = '${deleteUser}';`).trim(), "0");
  assert.equal(runSql(`select count(*) from public.stripe_webhook_events where user_id = '${deleteUser}';`).trim(), "0");
  assert.equal(runSql(`select state from public.account_deletion_requests where subject_id = '${deleteUser}';`).trim(), "completed");
  assert.equal(runSql(`select stripe_customer_id is null from public.account_deletion_requests where subject_id = '${deleteUser}';`).trim(), "t");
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
