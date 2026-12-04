#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const seed = Number(process.env.ROLESIFT_DB_CHAOS_SEED || 20260804);
const rounds = Number(process.env.ROLESIFT_DB_CHAOS_ROUNDS || 24);
const rng = mulberry32(seed);
const createdUsers = new Set();
const startedAt = process.hrtime.bigint();
const invariants = {
  entitlementReservationAttempts: 0,
  entitlementReservationWins: 0,
  entitlementRefunds: 0,
  deletionClaimAttempts: 0,
  deletionExclusiveClaims: 0,
  deletionInjectedFailures: 0,
  deletionCompletions: 0
};

main().catch((error) => {
  console.error(`Database chaos tests failed: ${safeMessage(error)}`);
  process.exitCode = 1;
});

async function main() {
  assertDisposableDatabase();
  assert.ok(Number.isSafeInteger(seed), "ROLESIFT_DB_CHAOS_SEED must be an integer.");
  assert.ok(Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 500,
    "ROLESIFT_DB_CHAOS_ROUNDS must be between 1 and 500.");

  try {
    for (let round = 0; round < rounds; round += 1) {
      await testEntitlementRace(round);
      await testDeletionRace(round);
    }
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const summary = {
      schemaVersion: 1,
      seed,
      rounds,
      status: "passed",
      durationMs: Number(durationMs.toFixed(3)),
      invariants
    };
    writeSummary(summary);
    console.log(`Seeded database chaos passed (${rounds} rounds, seed ${seed}).`);
    console.log(JSON.stringify(summary));
  } finally {
    if (createdUsers.size > 0) {
      runSql(`delete from auth.users where id in (${[...createdUsers].map(quoteLiteral).join(",")});`, {
        allowFailure: true
      });
    }
  }
}

async function testEntitlementRace(round) {
  const userId = crypto.randomUUID();
  createdUsers.add(userId);
  runSql(`insert into auth.users (id, email) values (${quoteLiteral(userId)}, ${quoteLiteral(`db-chaos-credit-${round}-${userId}@example.test`)});`);

  const betaRequests = shuffled([0, 1, 2, 3]).map((index) => ({
    scope: "beta_pro",
    requestId: `chaos-${seed}-${round}-beta-${index}`,
    sql: reserveSql(userId, "deep", 10, 20, "week", 10, "database-chaos-beta", `chaos-${seed}-${round}-beta-${index}`)
  }));
  const paidRequests = shuffled([0, 1, 2, 3, 4]).map((index) => ({
    scope: "paid",
    requestId: `chaos-${seed}-${round}-paid-${index}`,
    sql: reserveSql(userId, "quick", 2, 6, "week", 10, "database-chaos-paid", `chaos-${seed}-${round}-paid-${index}`)
  }));
  const requests = shuffled([...betaRequests, ...paidRequests]);
  invariants.entitlementReservationAttempts += requests.length;
  const results = await Promise.all(requests.map(async (request) => ({
    ...request,
    result: await executePsqlAsync(request.sql)
  })));

  const betaWins = results.filter(({ scope, result }) => scope === "beta_pro" && result.code === 0);
  const paidWins = results.filter(({ scope, result }) => scope === "paid" && result.code === 0);
  const failures = results.filter(({ result }) => result.code !== 0);
  assert.equal(betaWins.length, 2, `round ${round}: beta scope must permit exactly two deep reservations`);
  assert.equal(paidWins.length, 3, `round ${round}: paid scope must permit exactly three quick reservations`);
  assert.ok(failures.every(({ result }) => /SCAN_LIMIT_REACHED/.test(result.stderr)),
    `round ${round}: losing reservations must fail closed with SCAN_LIMIT_REACHED`);
  invariants.entitlementReservationWins += betaWins.length + paidWins.length;

  assert.deepEqual(scopedBalance(userId, 20, "week", "beta_pro"), [20, 0, 0, 0]);
  assert.deepEqual(scopedBalance(userId, 6, "week", "paid"), [6, 0, 0, 0]);
  assert.equal(Number(scalar(`select count(distinct entitlement_scope)::text from public.scan_credit_events where user_id = ${quoteLiteral(userId)} and event_type = 'scan_credit_debit';`)), 2);

  const refundTargets = shuffled([betaWins[0], paidWins[0]]);
  const refunds = await Promise.all(refundTargets.map(({ result }, index) => executePsqlAsync(`
    select idempotency_state
    from public.refund_scan_credit_reservation(
      ${quoteLiteral(userId)}, ${quoteLiteral(result.stdout.trim())}::uuid,
      ${quoteLiteral(`database-chaos-refund-${round}-${index}`)}, null
    );
  `)));
  assert.ok(refunds.every((result) => result.code === 0 && result.stdout.trim() === "refunded"),
    `round ${round}: cross-scope concurrent refunds must both settle`);
  invariants.entitlementRefunds += refunds.length;
  assert.deepEqual(scopedBalance(userId, 20, "week", "beta_pro"), [10, 10, 0, 10]);
  assert.deepEqual(scopedBalance(userId, 6, "week", "paid"), [4, 2, 0, 2]);
  assert.equal(Number(scalar(`
    select count(*)::text
    from public.scan_credit_events terminal
    join public.scan_credit_events debit on debit.id = terminal.related_event_id
    where debit.user_id = ${quoteLiteral(userId)}
      and terminal.event_type = 'scan_credit_refund'
      and terminal.entitlement_scope is distinct from debit.entitlement_scope;
  `)), 0, `round ${round}: refunds must retain their reservation entitlement scope`);
}

async function testDeletionRace(round) {
  const userId = crypto.randomUUID();
  createdUsers.add(userId);
  runSql(`
    insert into auth.users (id, email) values (${quoteLiteral(userId)}, ${quoteLiteral(`db-chaos-delete-${round}-${userId}@example.test`)});
    insert into public.subscriptions (user_id, status, plan, current_period_end)
    values (${quoteLiteral(userId)}, 'active', 'starter', now() + interval '7 days');
  `);
  const requestId = scalar(`select (public.request_rolesift_account_deletion(${quoteLiteral(userId)}, null)).id::text;`);
  assert.ok(requestId, `round ${round}: deletion request must be created`);
  assert.equal(scalar(`select (public.mark_rolesift_account_deletion_reauthenticated(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(userId)}::uuid)).state;`), "reauthentication_verified");

  const workerIds = shuffled([0, 1, 2, 3]).map((index) => `chaos-worker-${seed}-${round}-${index}`);
  invariants.deletionClaimAttempts += workerIds.length;
  const claims = await Promise.all(workerIds.map(async (workerId) => ({
    workerId,
    result: await executePsqlAsync(`select (public.claim_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 60)).id::text;`)
  })));
  const winners = claims.filter(({ result }) => result.code === 0 && result.stdout.trim() === requestId);
  assert.equal(winners.length, 1, `round ${round}: exactly one deletion worker must acquire the lease`);
  invariants.deletionExclusiveClaims += 1;
  let workerId = winners[0].workerId;
  assert.deepEqual(row(`select state, locked_by from public.account_deletion_requests where id = ${quoteLiteral(requestId)}::uuid;`), ["billing_closure_pending", workerId]);

  if (rng() < 0.75) {
    const manualReview = rng() < 0.25;
    const failedState = scalar(`
      select (public.fail_rolesift_account_deletion(
        ${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)},
        'CHAOS_TRANSIENT', 'Seeded injected failure', ${manualReview ? "true" : "false"}
      )).state;
    `);
    assert.equal(failedState, manualReview ? "manual_review_required" : "retryable_failure");
    invariants.deletionInjectedFailures += 1;
    assert.equal(scalar(`select (public.resume_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid)).state;`), "billing_closure_pending");
    workerId = `chaos-resume-${seed}-${round}`;
    assert.equal(scalar(`select (public.claim_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 60)).locked_by;`), workerId);
  }

  assert.equal(scalar(`select (public.advance_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 'billing_closure_pending', 'billing_closure_completed')).state;`), "billing_closure_completed");
  assert.equal(scalar(`select (public.advance_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 'billing_closure_completed', 'database_deletion_pending')).state;`), "database_deletion_pending");

  if (rng() < 0.5) {
    assert.equal(scalar(`select (public.fail_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 'CHAOS_DATABASE', 'Injected before database deletion', false)).state;`), "retryable_failure");
    invariants.deletionInjectedFailures += 1;
    assert.equal(scalar(`select (public.resume_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid)).state;`), "database_deletion_pending");
    workerId = `chaos-db-resume-${seed}-${round}`;
    assert.equal(scalar(`select (public.claim_rolesift_account_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)}, 60)).locked_by;`), workerId);
  }

  assert.equal(scalar(`select (public.prepare_rolesift_account_auth_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)})).state;`), "auth_deletion_pending");
  assert.equal(scalar(`select (public.finalize_rolesift_account_auth_deletion(${quoteLiteral(requestId)}::uuid, ${quoteLiteral(workerId)})).state;`), "completed");
  invariants.deletionCompletions += 1;
  createdUsers.delete(userId);
  assert.equal(scalar(`select count(*)::text from auth.users where id = ${quoteLiteral(userId)}::uuid;`), "0");
  assert.equal(scalar(`select count(*)::text from public.subscriptions where user_id = ${quoteLiteral(userId)}::uuid;`), "0");
  assert.deepEqual(row(`select state, locked_by is null, completed_at is not null, stripe_customer_id is null from public.account_deletion_requests where id = ${quoteLiteral(requestId)}::uuid;`), ["completed", "t", "t", "t"]);
}

function reserveSql(userId, scanType, cost, allowance, window, deepAllowance, source, requestId) {
  return `
    select event_id::text
    from public.reserve_scan_credits(
      ${quoteLiteral(userId)}, ${quoteLiteral(scanType)}, ${cost}, ${allowance},
      ${quoteLiteral(window)}, ${deepAllowance}, ${quoteLiteral(source)},
      ${quoteLiteral(requestId)}, ${quoteLiteral(fingerprint(requestId))}
    );
  `;
}

function scopedBalance(userId, allowance, window, scope) {
  return row(`
    select plan_credits_used::text, plan_credits_remaining::text,
      grant_credits_remaining::text, credits_remaining::text
    from public.get_scan_credit_balance_scoped(
      ${quoteLiteral(userId)}, ${allowance}, ${quoteLiteral(window)}, ${quoteLiteral(scope)}
    );
  `).map(Number);
}

function assertDisposableDatabase() {
  assert.equal(process.env.ROLESIFT_DISPOSABLE_DB, "1", "Set ROLESIFT_DISPOSABLE_DB=1 for disposable chaos tests.");
  assert.ok(/^postgres(ql)?:\/\//i.test(dbUrl), "SUPABASE_DB_URL is required.");
  const parsed = new URL(dbUrl);
  const localSocket = String(parsed.searchParams.get("host") || "").startsWith("/tmp/");
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || localSocket,
    "Database chaos tests refuse to run against a non-local database.");
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const next = Math.floor(rng() * (index + 1));
    [result[index], result[next]] = [result[next], result[index]];
  }
  return result;
}

function mulberry32(value) {
  let state = value >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let output = state;
    output = Math.imul(output ^ (output >>> 15), output | 1);
    output ^= output + Math.imul(output ^ (output >>> 7), output | 61);
    return ((output ^ (output >>> 14)) >>> 0) / 4294967296;
  };
}

function fingerprint(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function quoteLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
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
  return spawnSync(psqlBin, ["-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`], {
    input: sql,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"]
  });
}

function executePsqlAsync(sql) {
  return new Promise((resolve) => {
    const child = spawn(psqlBin, ["-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`], {
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(sql);
  });
}

function writeSummary(summary) {
  const outputDir = path.join(root, "artifacts", "decision-quality", "v1");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, "database-chaos-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
}

function safeMessage(value) {
  return String(value || "unknown error").replaceAll(dbUrl, "[database-url-redacted]").slice(0, 4000);
}
