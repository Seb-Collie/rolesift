#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const lifecycleUser = crypto.randomUUID();
const concurrentUser = crypto.randomUUID();
const transitionUser = crypto.randomUUID();
const inviteUserA = crypto.randomUUID();
const inviteUserB = crypto.randomUUID();
const inviteUserC = crypto.randomUUID();
const unverifiedInviteUser = crypto.randomUUID();
const inviteCodeA = `RACEA_${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
const inviteCodeB = `RACEB_${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
const cappedInviteCode = `CAP1_${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

main().catch((error) => {
  console.error(`Credit-ledger Postgres tests failed: ${safeMessage(error)}`);
  process.exitCode = 1;
});

async function main() {
  assertDisposableDatabase();
  try {
    seedUser(lifecycleUser, "starter", 7);
    testPlanFirstAndPartialGrantUse();
    testRefundRestoresOriginalBuckets();
    testPlanChangesAndWeekBoundary();

    seedUser(concurrentUser, "starter", 2);
    await testConcurrentReservationsCannotOverspend();
    await testConcurrentInviteRedemptions();
    testBetaToPaidEntitlementIsolation();
    testServiceOnlyFunctions();
    console.log("Credit-ledger lifecycle and concurrency tests passed.");
  } finally {
    runSql(`
      delete from auth.users where id in (
        '${lifecycleUser}', '${concurrentUser}', '${transitionUser}',
        '${inviteUserA}', '${inviteUserB}', '${inviteUserC}', '${unverifiedInviteUser}'
      );
      delete from public.invite_codes where code in ('${inviteCodeA}', '${inviteCodeB}', '${cappedInviteCode}');
    `, { allowFailure: true });
  }
}

function assertDisposableDatabase() {
  assert.equal(process.env.ROLESIFT_DISPOSABLE_DB, "1", "Set ROLESIFT_DISPOSABLE_DB=1 for disposable ledger tests.");
  assert.ok(/^postgres(ql)?:\/\//i.test(dbUrl), "SUPABASE_DB_URL is required.");
  const parsed = new URL(dbUrl);
  const localSocket = String(parsed.searchParams.get("host") || "").startsWith("/tmp/");
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || localSocket,
    "Credit-ledger mutation tests refuse to run against a non-local database.");
}

function seedUser(userId, plan, grantCredits) {
  runSql(`
    insert into auth.users (id, email) values ('${userId}', 'credit-ledger-${userId}@example.test');
    insert into public.subscriptions (user_id, status, plan, current_period_end)
    values ('${userId}', 'active', '${plan}', now() + interval '7 days');
    insert into public.scan_credit_events (
      user_id, event_type, credits_delta, source
    ) values (
      '${userId}', 'invite_code_credit_grant', ${grantCredits}, 'credit_ledger_test'
    );
  `);
}

function testPlanFirstAndPartialGrantUse() {
  for (let index = 0; index < 14; index += 1) {
    reserve(lifecycleUser, "quick", 2, 30, "week", `plan-${index}`);
  }
  assert.deepEqual(balance(lifecycleUser, 30, "week", "paid"), [28, 2, 7, 9]);

  const mixedId = reserve(lifecycleUser, "full", 5, 30, "week", "mixed-refunded");
  assert.deepEqual(allocation(mixedId), [-2, -3, "week"]);
  assert.deepEqual(balance(lifecycleUser, 30, "week", "paid"), [30, 0, 4, 4]);
}

function testRefundRestoresOriginalBuckets() {
  const mixedId = scalar(`
    select id::text from public.scan_credit_events
    where user_id = '${lifecycleUser}' and request_id = 'mixed-refunded';
  `);
  assert.equal(scalar(`
    select idempotency_state
    from public.refund_scan_credit_reservation(
      '${lifecycleUser}', '${mixedId}', 'test_refund', null
    );
  `), "refunded");
  assert.deepEqual(row(`
    select plan_credits_delta::text, grant_credits_delta::text, credit_window
    from public.scan_credit_events
    where related_event_id = '${mixedId}' and event_type = 'scan_credit_refund';
  `).map((value, index) => index < 2 ? Number(value) : value), [2, 3, "week"]);
  assert.deepEqual(balance(lifecycleUser, 30, "week", "paid"), [28, 2, 7, 9]);

  const replacementId = reserve(lifecycleUser, "full", 5, 30, "week", "mixed-active");
  assert.deepEqual(allocation(replacementId), [-2, -3, "week"]);
}

function testPlanChangesAndWeekBoundary() {
  assert.deepEqual(balance(lifecycleUser, 30, "week", "paid"), [30, 0, 4, 4]);

  runSql(`update public.subscriptions set plan = 'plus' where user_id = '${lifecycleUser}';`);
  const upgradedId = reserve(lifecycleUser, "deep", 10, 60, "week", "upgraded-plan");
  assert.deepEqual(allocation(upgradedId), [-10, 0, "week"]);
  assert.deepEqual(balance(lifecycleUser, 60, "week", "paid"), [40, 20, 4, 24]);

  runSql(`
    insert into public.scan_credit_events (
      user_id, event_type, scan_type, credits_delta,
      scan_result_id, related_event_id, source, request_id, billing_fingerprint
    )
    select
      debit.user_id, 'scan_completed', debit.scan_type, 0,
      null, debit.id, 'credit-ledger-test:finalized', debit.request_id, debit.billing_fingerprint
    from public.scan_credit_events debit
    where debit.user_id = '${lifecycleUser}'
      and debit.event_type = 'scan_credit_debit'
      and not exists (
        select 1 from public.scan_credit_events terminal
        where terminal.related_event_id = debit.id
          and terminal.event_type in ('scan_completed', 'scan_credit_refund')
      );
  `);
  runSql(`
    update public.scan_credit_events
    set created_at = created_at - interval '8 days'
    where user_id = '${lifecycleUser}'
      and event_type in ('scan_credit_debit', 'scan_credit_refund');
  `);
  assert.deepEqual(balance(lifecycleUser, 60, "week", "paid"), [0, 60, 4, 64]);

  runSql(`update public.subscriptions set status = 'canceled', plan = 'free' where user_id = '${lifecycleUser}';`);
  const freePlanId = reserve(lifecycleUser, "full", 5, 8, "lifetime", "free-plan-window");
  assert.deepEqual(allocation(freePlanId), [-5, 0, "lifetime"]);
  assert.deepEqual(balance(lifecycleUser, 8, "lifetime", "free"), [5, 3, 4, 7]);
  runSql(`update public.subscriptions set status = 'active', plan = 'plus' where user_id = '${lifecycleUser}';`);
  assert.deepEqual(balance(lifecycleUser, 60, "week", "paid"), [0, 60, 4, 64]);
}

async function testConcurrentReservationsCannotOverspend() {
  for (let index = 0; index < 14; index += 1) {
    reserve(concurrentUser, "quick", 2, 30, "week", `concurrent-plan-${index}`);
  }
  assert.deepEqual(balance(concurrentUser, 30, "week", "paid"), [28, 2, 2, 4]);

  const attempts = await Promise.all([0, 1, 2].map((index) => executePsqlAsync(`
    select event_id::text
    from public.reserve_scan_credits(
      '${concurrentUser}', 'quick', 2, 30, 'week', 0,
      'credit-ledger-concurrency', 'race-${index}', '${fingerprint(`race-${index}`)}'
    );
  `)));
  const successes = attempts.filter((result) => result.code === 0);
  const failures = attempts.filter((result) => result.code !== 0);
  assert.equal(successes.length, 2, "exactly the available plan-plus-grant capacity should reserve");
  assert.equal(failures.length, 1, "one concurrent reservation must be rejected");
  assert.match(failures[0].stderr, /SCAN_LIMIT_REACHED/);
  assert.deepEqual(balance(concurrentUser, 30, "week", "paid"), [30, 0, 0, 0]);
  assert.deepEqual(row(`
    select sum(plan_credits_delta)::text, sum(grant_credits_delta)::text
    from public.scan_credit_events
    where user_id = '${concurrentUser}' and event_type = 'scan_credit_debit';
  `).map(Number), [-30, -2]);
}

async function testConcurrentInviteRedemptions() {
  runSql(`
    insert into auth.users (id, email, email_confirmed_at) values
      ('${inviteUserA}', 'invite-race-a-${inviteUserA}@example.test', now()),
      ('${inviteUserB}', 'invite-race-b-${inviteUserB}@example.test', now()),
      ('${inviteUserC}', 'invite-race-c-${inviteUserC}@example.test', now());
    insert into auth.users (id, email) values
      ('${unverifiedInviteUser}', 'invite-unverified-${unverifiedInviteUser}@example.test');
    insert into public.invite_codes (code, credits_granted, max_redemptions) values
      ('${inviteCodeA}', 11, 5),
      ('${inviteCodeB}', 13, 5),
      ('${cappedInviteCode}', 17, 1);
  `);

  const unverifiedAttempt = await executePsqlAsync(`
    select status from public.redeem_invite_code('${unverifiedInviteUser}', '${inviteCodeA}');
  `);
  assert.notEqual(unverifiedAttempt.code, 0, "an unverified account must not redeem a code");
  assert.match(unverifiedAttempt.stderr, /INVITE_ACCOUNT_NOT_VERIFIED/);
  assert.equal(Number(scalar(`select count(*) from public.invite_code_redemptions where user_id = '${unverifiedInviteUser}';`)), 0);

  const sameAccountAttempts = await Promise.all([inviteCodeA, inviteCodeB].map((code) => executePsqlAsync(`
    select status from public.redeem_invite_code('${inviteUserA}', '${code}');
  `)));
  assert.equal(sameAccountAttempts.filter((result) => result.code === 0).length, 1,
    "one verified account may redeem exactly one code under a race");
  assert.equal(sameAccountAttempts.filter((result) => result.code !== 0).length, 1,
    "the second code for the same account must be rejected");
  assert.match(sameAccountAttempts.find((result) => result.code !== 0).stderr, /INVITE_ACCOUNT_ALREADY_REDEEMED/);
  assert.equal(Number(scalar(`select count(*) from public.invite_code_redemptions where user_id = '${inviteUserA}';`)), 1);

  const capAttempts = await Promise.all([inviteUserB, inviteUserC].map((userId) => executePsqlAsync(`
    select status from public.redeem_invite_code('${userId}', '${cappedInviteCode}');
  `)));
  assert.equal(capAttempts.filter((result) => result.code === 0).length, 2,
    "both capped-code calls return controlled RPC results");
  assert.deepEqual(capAttempts.map((result) => result.stdout.trim()).sort(), ["fully_redeemed", "redeemed"]);
  assert.equal(Number(scalar(`
    select count(*) from public.invite_code_redemptions redemption
    join public.invite_codes code on code.id = redemption.code_id
    where code.code = '${cappedInviteCode}';
  `)), 1);
  assert.equal(Number(scalar(`select current_redemptions from public.invite_codes where code = '${cappedInviteCode}';`)), 1);
}

function testBetaToPaidEntitlementIsolation() {
  runSql(`insert into auth.users (id, email) values ('${transitionUser}', 'credit-transition-${transitionUser}@example.test');`);
  for (let index = 0; index < 5; index += 1) {
    reserve(transitionUser, "deep", 10, 50, "week", `beta-${index}`, "credit-ledger-beta");
  }

  assert.deepEqual(balance(transitionUser, 50, "week", "beta_pro"), [50, 0, 0, 0]);
  assert.deepEqual(balance(transitionUser, 30, "week", "paid"), [0, 30, 0, 30]);
  assert.equal(deepUsage(transitionUser, "week", "beta_pro"), 5);
  assert.equal(deepUsage(transitionUser, "week", "paid"), 0);

  reserve(transitionUser, "quick", 2, 30, "week", "paid-after-beta", "credit-ledger-paid");
  assert.deepEqual(balance(transitionUser, 30, "week", "paid"), [2, 28, 0, 28]);
}

function testServiceOnlyFunctions() {
  for (const signature of [
    "public.get_scan_credit_balance(uuid,integer,text)",
    "public.get_scan_credit_balance_scoped(uuid,integer,text,text)",
    "public.get_scan_credit_deep_usage(uuid,text,text)",
    "public.reserve_scan_credits(uuid,text,integer,integer,text,integer,text,text,text)",
    "public.refund_scan_credit_reservation(uuid,uuid,text,uuid)"
  ]) {
    assert.deepEqual(row(`
      select
        has_function_privilege('anon', '${signature}', 'execute')::text,
        has_function_privilege('authenticated', '${signature}', 'execute')::text,
        has_function_privilege('service_role', '${signature}', 'execute')::text;
    `), ["false", "false", "true"]);
  }
}

function reserve(userId, scanType, cost, allowance, window, requestId, source = "credit-ledger-test") {
  return scalar(`
    select event_id::text
    from public.reserve_scan_credits(
      '${userId}', '${scanType}', ${cost}, ${allowance}, '${window}', 10,
      '${source}', '${requestId}', '${fingerprint(requestId)}'
    );
  `);
}

function allocation(eventId) {
  const values = row(`
    select plan_credits_delta::text, grant_credits_delta::text, credit_window
    from public.scan_credit_events where id = '${eventId}';
  `);
  return [Number(values[0]), Number(values[1]), values[2]];
}

function balance(userId, allowance, window, scope) {
  return row(`
    select
      plan_credits_used::text,
      plan_credits_remaining::text,
      grant_credits_remaining::text,
      credits_remaining::text
    from public.get_scan_credit_balance_scoped('${userId}', ${allowance}, '${window}', '${scope}');
  `).map(Number);
}

function deepUsage(userId, window, scope) {
  return Number(scalar(`
    select deep_scans_used::text
    from public.get_scan_credit_deep_usage('${userId}', '${window}', '${scope}');
  `));
}

function fingerprint(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function scalar(sql) {
  return runSql(sql).trim();
}

function row(sql) {
  return scalar(sql).split("|");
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

function executePsqlAsync(sql) {
  return new Promise((resolve) => {
    const child = spawn(psqlBin, [
      "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`
    ], { env: process.env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(sql);
  });
}

function safeMessage(value) {
  return String(value || "unknown error").replaceAll(dbUrl, "[database-url-redacted]").slice(0, 3000);
}
