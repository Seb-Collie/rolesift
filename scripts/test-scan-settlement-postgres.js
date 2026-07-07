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
const schema = `rolesift_settlement_test_${Date.now()}_${process.pid}`;
const quotedSchema = quoteIdent(schema);
const userA = crypto.randomUUID();
const userB = crypto.randomUUID();

main().catch((error) => {
  console.error(`Scan settlement Postgres tests failed: ${safeMessage(error)}`);
  process.exitCode = 1;
});

async function main() {
  assertDisposableDatabase();

  try {
    setupSchema();
    applyMigration("supabase/migrations/20260612090000_recover_stale_scan_reservations.sql");
    seedLegacyConflict();
    applyMigration("supabase/migrations/20260615180000_atomic_scan_result_settlement.sql");
    applyMigration("supabase/migrations/20260620120000_scan_result_repair_integrity.sql");

    testMigrationPreservesLegacyRows();
    testPrivilegesAndOwnership();
    testLostResponseAndReplay();
    testSaveFailureAndRefund();
    testStaleRecoveryAndReplay();
    testRefundedResultIsUnusable();
    await testInvalidCacheRepairConverges();
    testRepairDoesNotResurrectDeletedResult();
    await testConcurrentRepairSettlementWins();
    await testConcurrentSettlementWins();
    await testConcurrentRefundWins();

    console.log("Real Postgres scan settlement tests passed.");
  } finally {
    runSql(`drop schema if exists ${quotedSchema} cascade;`, { allowFailure: true });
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
    throw new Error("Scan settlement mutation tests refuse to run against a non-local database.");
  }
}

function setupSchema() {
  runSql(`
    create schema ${quotedSchema};

    create table ${quotedSchema}.scan_results (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      scan_type text not null,
      job_fingerprint text not null,
      job_url text,
      job_title text,
      company text,
      cv_fingerprint text not null default 'none',
      result_json jsonb not null,
      credits_charged integer not null default 0,
      created_at timestamptz not null default now(),
      expires_at timestamptz,
      job_description_hash text not null,
      role_category text,
      sector text,
      seniority_level text,
      scan_level text not null,
      overall_score integer,
      education_score integer,
      skills_score integer,
      experience_score integer,
      seniority_score integer,
      competition_risk jsonb not null default '{}'::jsonb,
      application_roi jsonb not null default '{}'::jsonb,
      recommended_action text,
      matched_skills jsonb not null default '[]'::jsonb,
      missing_skills jsonb not null default '[]'::jsonb,
      transferable_skills jsonb not null default '[]'::jsonb,
      hard_blockers jsonb not null default '[]'::jsonb,
      soft_risks jsonb not null default '[]'::jsonb,
      cv_improvement_suggestions jsonb not null default '[]'::jsonb,
      uncertainty_flags jsonb not null default '[]'::jsonb,
      updated_at timestamptz not null default now(),
      source_mode text not null default 'manual_paste',
      source_domain text,
      source_url text,
      restricted_source boolean not null default true,
      eligible_for_shared_job_inventory boolean not null default false,
      description_state text not null default 'unknown',
      scan_quality text not null default 'partial_or_uncertain',
      extraction_method text not null default 'manual_paste',
      recommendation text,
      red_flags jsonb not null default '[]'::jsonb,
      tailoring_suggestions jsonb not null default '[]'::jsonb,
      result_summary text,
      private_to_user boolean not null default true,
      deleted_at timestamptz,
      risk_score integer,
      application_roi_score integer,
      score_explanation_inputs jsonb not null default '{}'::jsonb
    );

    create table ${quotedSchema}.scan_credit_events (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      event_type text not null,
      scan_type text,
      credits_delta integer not null,
      scan_result_id uuid references ${quotedSchema}.scan_results(id) on delete set null,
      source text not null default 'scan',
      created_at timestamptz not null default now(),
      related_event_id uuid references ${quotedSchema}.scan_credit_events(id) on delete set null,
      request_id text,
      billing_fingerprint text
    );

    create unique index scan_credit_events_user_request_debit_uidx
    on ${quotedSchema}.scan_credit_events(user_id, request_id)
    where event_type = 'scan_credit_debit'
      and request_id is not null
      and request_id <> '';
  `);
}

function applyMigration(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  const transformed = source
    .replace(/\bpublic\./g, `${quotedSchema}.`)
    .replace(/set search_path = public\b/g, `set search_path = ${quotedSchema}`);
  runSql(transformed);
}

function seedLegacyConflict() {
  const reservationId = crypto.randomUUID();
  const resultId = crypto.randomUUID();
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged
    ) values (
      '${resultId}', '${userA}', 'quick', 'quick', '${"a".repeat(64)}',
      '${"b".repeat(64)}', 'none', '{"legacy":true}'::jsonb, 2
    );

    insert into ${quotedSchema}.scan_credit_events (
      id, user_id, event_type, scan_type, credits_delta, source, created_at
    ) values (
      '${reservationId}', '${userA}', 'scan_credit_debit', 'quick', -2,
      'legacy:reserved', timestamptz '2026-06-14 12:00:00+00'
    );

    insert into ${quotedSchema}.scan_credit_events (
      user_id, event_type, scan_type, credits_delta, scan_result_id,
      related_event_id, source, created_at
    ) values
      (
        '${userA}', 'scan_completed', 'quick', 0, '${resultId}',
        '${reservationId}', 'legacy:finalized', timestamptz '2026-06-14 12:01:00+00'
      ),
      (
        '${userA}', 'scan_credit_refund', 'quick', 2, '${resultId}',
        '${reservationId}', 'refund:legacy', timestamptz '2026-06-14 12:02:00+00'
      );

    create table ${quotedSchema}.test_ids (
      name text primary key,
      value uuid not null
    );
    insert into ${quotedSchema}.test_ids values
      ('legacy_result', '${resultId}'),
      ('legacy_reservation', '${reservationId}');
  `);
}

function testMigrationPreservesLegacyRows() {
  assert.equal(scalar(`
    select (deleted_at is not null)::text
    from ${quotedSchema}.scan_results
    where id = (select value from ${quotedSchema}.test_ids where name = 'legacy_result');
  `), "false");
  assert.equal(scalar(`
    select count(*)::text
    from ${quotedSchema}.scan_credit_events
    where related_event_id = (
      select value
      from ${quotedSchema}.test_ids
      where name = 'legacy_reservation'
    )
      and event_type in ('scan_completed', 'scan_credit_refund');
  `), "2");
}

function testPrivilegesAndOwnership() {
  const signature = `${schema}.complete_scan_credit_reservation(uuid,uuid,jsonb,text,text,text)`;
  assert.deepEqual(row(`
    select
      has_function_privilege('anon', '${signature}', 'execute')::text,
      has_function_privilege('authenticated', '${signature}', 'execute')::text,
      has_function_privilege('service_role', '${signature}', 'execute')::text;
  `), ["false", "false", "true"]);

  for (const refundSignature of [
    `${schema}.refund_scan_credit_reservation(uuid,uuid,text)`,
    `${schema}.refund_scan_credit_reservation(uuid,uuid,text,uuid)`
  ]) {
    assert.deepEqual(row(`
      select
        has_function_privilege('anon', '${refundSignature}', 'execute')::text,
        has_function_privilege('authenticated', '${refundSignature}', 'execute')::text,
        has_function_privilege('service_role', '${refundSignature}', 'execute')::text;
    `), ["false", "false", "true"]);
  }

  for (const repairSignature of [
    `${schema}.reserve_scan_work(uuid,text,integer,integer,text,integer,text,text,text)`,
    `${schema}.reserve_scan_result_repair(uuid,uuid,text,text)`,
    `${schema}.complete_scan_result_repair(uuid,uuid,uuid,jsonb,text,text,text)`
  ]) {
    assert.deepEqual(row(`
      select
        has_function_privilege('anon', '${repairSignature}', 'execute')::text,
        has_function_privilege('authenticated', '${repairSignature}', 'execute')::text,
        has_function_privilege('service_role', '${repairSignature}', 'execute')::text;
    `), ["false", "false", "true"]);
  }

  const legacyReservationId = insertReservation(userA, "legacy-refund-wrapper", "b".repeat(64));
  assert.ok(scalar(`
    select refund_event_id::text
    from ${quotedSchema}.refund_scan_credit_reservation(
      '${userA}', '${legacyReservationId}', 'legacy_wrapper'
    );
  `));
  assertTerminalCounts(legacyReservationId, { completed: 0, refunded: 1, results: 0 });

  const reservationId = insertReservation(userA, "ownership", "c".repeat(64));
  expectSqlFailure(`
    select * from ${quotedSchema}.refund_scan_credit_reservation(
      '${userB}', '${reservationId}', 'wrong_user', null
    );
  `, /SCAN_CREDIT_RESERVATION_NOT_FOUND/);
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_credit_reservation(
      '${userB}', '${reservationId}', ${jsonLiteral(scanPayload(userB))},
      'test', 'ownership', '${"c".repeat(64)}'
    );
  `, /SCAN_RESERVATION_NOT_FOUND/);
}

function testLostResponseAndReplay() {
  const requestId = "lost-response";
  const fingerprint = "d".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint);
  const payload = scanPayload(userA, { marker: "lost-response" });
  const first = row(`
    select completion_event_id::text, scan_result_id::text, idempotency_state
    from ${quotedSchema}.complete_scan_credit_reservation(
      '${userA}', '${reservationId}', ${jsonLiteral(payload)},
      'test', '${requestId}', '${fingerprint}'
    );
  `);
  assert.equal(first[2], "completed");

  const replay = row(`
    select completion_event_id::text, scan_result_id::text, idempotency_state
    from ${quotedSchema}.complete_scan_credit_reservation(
      '${userA}', '${reservationId}', ${jsonLiteral(payload)},
      'test', '${requestId}', '${fingerprint}'
    );
  `);
  assert.deepEqual(replay, [first[0], first[1], "already_completed"]);
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.reserve_scan_credits(
      '${userA}', 'quick', 2, 100, 'lifetime', 10,
      'test', '${requestId}', '${fingerprint}'
    );
  `), "completed_replay");
  assertTerminalCounts(reservationId, { completed: 1, refunded: 0, results: 1 });
}

function testSaveFailureAndRefund() {
  const requestId = "save-failure";
  const fingerprint = "e".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint);
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_credit_reservation(
      '${userA}', '${reservationId}', ${jsonLiteral(scanPayload(userA, { credits_charged: 99 }))},
      'test', '${requestId}', '${fingerprint}'
    );
  `, /SCAN_RESULT_CREDIT_MISMATCH/);
  assertTerminalCounts(reservationId, { completed: 0, refunded: 0, results: 0 });
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.refund_scan_credit_reservation(
      '${userA}', '${reservationId}', 'save_failure', null
    );
  `), "refunded");
  assertTerminalCounts(reservationId, { completed: 0, refunded: 1, results: 0 });
}

function testStaleRecoveryAndReplay() {
  const requestId = "stale-recovery";
  const fingerprint = "f".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint, "5 minutes");
  const resultId = crypto.randomUUID();
  const payload = scanPayload(userA, { marker: requestId });
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged,
      reservation_event_id
    ) values (
      '${resultId}', '${userA}', 'quick', 'quick', '${payload.job_fingerprint}',
      '${payload.job_description_hash}', 'none', '{"stale":true}'::jsonb, 2,
      '${reservationId}'
    );
    update ${quotedSchema}.scan_credit_events
    set scan_result_id = '${resultId}'
    where id = '${reservationId}';
  `);
  assert.equal(scalar(`
    select refunds_created::text
    from ${quotedSchema}.recover_stale_scan_credit_reservations('${userA}', 120);
  `), "1");
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.reserve_scan_credits(
      '${userA}', 'quick', 2, 100, 'lifetime', 10,
      'test', '${requestId}', '${fingerprint}'
    );
  `), "stale_refunded");
  assertTerminalCounts(reservationId, { completed: 0, refunded: 1, results: 0 });
  assert.equal(scalar(`
    select (deleted_at is not null)::text
    from ${quotedSchema}.scan_results
    where id = '${resultId}';
  `), "true");
}

function testRefundedResultIsUnusable() {
  const requestId = "legacy-save-refund";
  const fingerprint = "1".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint);
  const resultId = crypto.randomUUID();
  const payload = scanPayload(userA, { marker: requestId });
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged
    ) values (
      '${resultId}', '${userA}', 'quick', 'quick', '${payload.job_fingerprint}',
      '${payload.job_description_hash}', 'none', '{"orphan":true}'::jsonb, 2
    );
  `);
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.refund_scan_credit_reservation(
      '${userA}', '${reservationId}', 'legacy_save_failure', '${resultId}'
    );
  `), "refunded");
  assert.equal(scalar(`
    select (deleted_at is not null)::text
    from ${quotedSchema}.scan_results
    where id = '${resultId}';
  `), "true");
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.finalize_scan_credit_reservation(
      '${userA}', '${reservationId}', '${resultId}',
      'legacy', '${requestId}', '${fingerprint}'
    );
  `), "already_refunded");
}

async function testInvalidCacheRepairConverges() {
  const invalidResultId = crypto.randomUUID();
  const jobFingerprint = "4".repeat(64);
  const repairFingerprint = "5".repeat(64);
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged
    ) values (
      '${invalidResultId}', '${userA}', 'quick', 'quick', '${jobFingerprint}',
      '${"6".repeat(64)}', 'none', '{"summary":"job details were not visible"}'::jsonb, 2
    );
  `);

  const concurrentReservations = await Promise.all([
    runSqlAsync(`
      select event_id::text, idempotency_state, credits_delta::text, reservation_request_id
      from ${quotedSchema}.reserve_scan_result_repair(
        '${userA}', '${invalidResultId}', 'repair-owner-a', '${repairFingerprint}'
      );
    `),
    runSqlAsync(`
      select event_id::text, idempotency_state, credits_delta::text, reservation_request_id
      from ${quotedSchema}.reserve_scan_result_repair(
        '${userA}', '${invalidResultId}', 'repair-owner-b', '${repairFingerprint}'
      );
    `)
  ]);
  const reservationRows = concurrentReservations.map((output) => output.trim().split("|"));
  const first = reservationRows.find((item) => item[1] === "new");
  const duplicate = reservationRows.find((item) => item[1] === "work_duplicate");
  assert.ok(first, "Concurrent repair reservations must produce one owner.");
  assert.ok(duplicate, "Concurrent repair reservations must produce one duplicate.");
  assert.deepEqual(first.slice(1, 3), ["new", "0"]);
  assert.equal(duplicate[0], first[0]);
  assert.deepEqual(duplicate.slice(1, 3), ["work_duplicate", "0"]);
  assert.equal(duplicate[3], first[3]);
  const repairRequestId = first[3];

  const replacementPayload = scanPayload(userA, {
    marker: "repair-replacement",
    job_fingerprint: jobFingerprint,
    cv_fingerprint: "none",
    credits_charged: 0
  });
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_result_repair(
      '${userB}', '${first[0]}', '${invalidResultId}', ${jsonLiteral({ ...replacementPayload, user_id: userB })},
      'test-repair', '${repairRequestId}', '${repairFingerprint}'
    );
  `, /SCAN_REPAIR_RESULT_NOT_AVAILABLE/);
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_result_repair(
      '${userA}', '${first[0]}', '${invalidResultId}', ${jsonLiteral({ ...replacementPayload, job_fingerprint: "f".repeat(64) })},
      'test-repair', '${repairRequestId}', '${repairFingerprint}'
    );
  `, /SCAN_REPAIR_RESULT_MISMATCH/);
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_result_repair(
      '${userA}', '${crypto.randomUUID()}', '${invalidResultId}', ${jsonLiteral(replacementPayload)},
      'test-repair', '${repairRequestId}', '${repairFingerprint}'
    );
  `, /SCAN_REPAIR_RESERVATION_INVALID/);
  assertTerminalCounts(first[0], { completed: 0, refunded: 0, results: 0 });
  const settled = row(`
    select scan_result_id::text, invalid_scan_result_id::text, idempotency_state
    from ${quotedSchema}.complete_scan_result_repair(
      '${userA}', '${first[0]}', '${invalidResultId}', ${jsonLiteral(replacementPayload)},
      'test-repair', '${repairRequestId}', '${repairFingerprint}'
    );
  `);
  assert.equal(settled[1], invalidResultId);
  assert.equal(settled[2], "completed");
  assert.equal(settled[0], invalidResultId);
  assert.equal(scalar(`select (deleted_at is null)::text from ${quotedSchema}.scan_results where id = '${invalidResultId}';`), "true");
  assert.equal(scalar(`select credits_charged::text from ${quotedSchema}.scan_results where id = '${settled[0]}';`), "2");
  assert.equal(scalar(`select result_json ->> 'marker' from ${quotedSchema}.scan_results where id = '${settled[0]}';`), "repair-replacement");
  assert.equal(scalar(`select count(*)::text from ${quotedSchema}.scan_credit_events where related_event_id = '${first[0]}' and scan_type is not null;`), "0");
  assertTerminalCounts(first[0], { completed: 1, refunded: 0, results: 0 });

  const replay = row(`
    select scan_result_id::text, idempotency_state
    from ${quotedSchema}.complete_scan_result_repair(
      '${userA}', '${first[0]}', '${invalidResultId}', ${jsonLiteral(replacementPayload)},
      'test-repair', '${repairRequestId}', '${repairFingerprint}'
    );
  `);
  assert.deepEqual(replay, [settled[0], "already_completed"]);
  assertTerminalCounts(first[0], { completed: 1, refunded: 0, results: 0 });
}

async function testConcurrentRepairSettlementWins() {
  const invalidResultId = crypto.randomUUID();
  const jobFingerprint = "7".repeat(64);
  const repairFingerprint = "8".repeat(64);
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged
    ) values (
      '${invalidResultId}', '${userA}', 'quick', 'quick', '${jobFingerprint}',
      '${"9".repeat(64)}', 'none', '{"summary":"job details were not visible"}'::jsonb, 2
    );
  `);
  const reservation = row(`
    select event_id::text, idempotency_state
    from ${quotedSchema}.reserve_scan_result_repair(
      '${userA}', '${invalidResultId}', 'repair-race-owner', '${repairFingerprint}'
    );
  `);
  assert.equal(reservation[1], "new");
  const replacementPayload = scanPayload(userA, {
    marker: "repair-race-replacement",
    job_fingerprint: jobFingerprint,
    cv_fingerprint: "none",
    credits_charged: 0
  });

  runSql(`
    create or replace function ${quotedSchema}.delay_scan_result_repair_update()
    returns trigger language plpgsql as $$
    begin
      if old.id = '${invalidResultId}' then perform pg_sleep(0.8); end if;
      return new;
    end;
    $$;
    create trigger delay_scan_result_repair_update
    before update on ${quotedSchema}.scan_results
    for each row execute function ${quotedSchema}.delay_scan_result_repair_update();
  `);
  try {
    const settle = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.complete_scan_result_repair(
        '${userA}', '${reservation[0]}', '${invalidResultId}', ${jsonLiteral(replacementPayload)},
        'test-repair-race', 'repair-race-owner', '${repairFingerprint}'
      );
    `);
    await sleep(150);
    const refund = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.refund_scan_credit_reservation(
        '${userA}', '${reservation[0]}', 'concurrent_repair_refund', null
      );
    `);
    const [settleState, refundState] = (await Promise.all([settle, refund])).map((value) => value.trim());
    assert.equal(settleState, "completed");
    assert.equal(refundState, "already_completed");
    assertTerminalCounts(reservation[0], { completed: 1, refunded: 0, results: 0 });
  } finally {
    runSql(`drop trigger if exists delay_scan_result_repair_update on ${quotedSchema}.scan_results;`);
    runSql(`drop function if exists ${quotedSchema}.delay_scan_result_repair_update();`);
  }
}

function testRepairDoesNotResurrectDeletedResult() {
  const invalidResultId = crypto.randomUUID();
  const jobFingerprint = "a".repeat(64);
  const repairFingerprint = "b".repeat(64);
  runSql(`
    insert into ${quotedSchema}.scan_results (
      id, user_id, scan_type, scan_level, job_fingerprint,
      job_description_hash, cv_fingerprint, result_json, credits_charged
    ) values (
      '${invalidResultId}', '${userA}', 'quick', 'quick', '${jobFingerprint}',
      '${"c".repeat(64)}', 'none', '{"summary":"job details were not visible"}'::jsonb, 2
    );
  `);
  const reservation = row(`
    select event_id::text, idempotency_state
    from ${quotedSchema}.reserve_scan_result_repair(
      '${userA}', '${invalidResultId}', 'repair-delete-owner', '${repairFingerprint}'
    );
  `);
  assert.equal(reservation[1], "new");
  runSql(`
    update ${quotedSchema}.scan_results
    set deleted_at = now()
    where id = '${invalidResultId}';
  `);
  const replacementPayload = scanPayload(userA, {
    marker: "must-not-resurrect",
    job_fingerprint: jobFingerprint,
    cv_fingerprint: "none",
    credits_charged: 0
  });
  expectSqlFailure(`
    select * from ${quotedSchema}.complete_scan_result_repair(
      '${userA}', '${reservation[0]}', '${invalidResultId}', ${jsonLiteral(replacementPayload)},
      'test-repair-delete', 'repair-delete-owner', '${repairFingerprint}'
    );
  `, /SCAN_REPAIR_RESULT_NOT_AVAILABLE/);
  assert.equal(scalar(`
    select (deleted_at is not null)::text
    from ${quotedSchema}.scan_results
    where id = '${invalidResultId}';
  `), "true");
  assert.equal(scalar(`
    select idempotency_state
    from ${quotedSchema}.refund_scan_credit_reservation(
      '${userA}', '${reservation[0]}', 'repair_target_deleted', null
    );
  `), "refunded");
  assertTerminalCounts(reservation[0], { completed: 0, refunded: 1, results: 0 });
}

async function testConcurrentSettlementWins() {
  const requestId = "concurrent-settlement-wins";
  const fingerprint = "2".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint);
  runSql(`
    create or replace function ${quotedSchema}.delay_scan_result_insert()
    returns trigger language plpgsql as $$
    begin
      perform pg_sleep(0.8);
      return new;
    end;
    $$;
    create trigger delay_scan_result_insert
    before insert on ${quotedSchema}.scan_results
    for each row execute function ${quotedSchema}.delay_scan_result_insert();
  `);
  try {
    const settle = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.complete_scan_credit_reservation(
        '${userA}', '${reservationId}', ${jsonLiteral(scanPayload(userA, { marker: requestId }))},
        'test', '${requestId}', '${fingerprint}'
      );
    `);
    await sleep(150);
    const refund = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.refund_scan_credit_reservation(
        '${userA}', '${reservationId}', 'concurrent_refund', null
      );
    `);
    const [settleState, refundState] = await Promise.all([settle, refund]);
    assert.equal(settleState.trim(), "completed");
    assert.equal(refundState.trim(), "already_completed");
    assertTerminalCounts(reservationId, { completed: 1, refunded: 0, results: 1 });
  } finally {
    runSql(`drop trigger if exists delay_scan_result_insert on ${quotedSchema}.scan_results;`);
  }
}

async function testConcurrentRefundWins() {
  const requestId = "concurrent-refund-wins";
  const fingerprint = "3".repeat(64);
  const reservationId = insertReservation(userA, requestId, fingerprint);
  runSql(`
    create or replace function ${quotedSchema}.delay_refund_insert()
    returns trigger language plpgsql as $$
    begin
      if new.event_type = 'scan_credit_refund' then
        perform pg_sleep(0.8);
      end if;
      return new;
    end;
    $$;
    create trigger delay_refund_insert
    before insert on ${quotedSchema}.scan_credit_events
    for each row execute function ${quotedSchema}.delay_refund_insert();
  `);
  try {
    const refund = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.refund_scan_credit_reservation(
        '${userA}', '${reservationId}', 'concurrent_refund', null
      );
    `);
    await sleep(150);
    const settle = runSqlAsync(`
      select idempotency_state
      from ${quotedSchema}.complete_scan_credit_reservation(
        '${userA}', '${reservationId}', ${jsonLiteral(scanPayload(userA, { marker: requestId }))},
        'test', '${requestId}', '${fingerprint}'
      );
    `);
    const [refundState, settleState] = await Promise.all([refund, settle]);
    assert.equal(refundState.trim(), "refunded");
    assert.equal(settleState.trim(), "already_refunded");
    assertTerminalCounts(reservationId, { completed: 0, refunded: 1, results: 0 });
  } finally {
    runSql(`drop trigger if exists delay_refund_insert on ${quotedSchema}.scan_credit_events;`);
  }
}

function insertReservation(userId, requestId, fingerprint, age = null) {
  const reservationId = crypto.randomUUID();
  runSql(`
    insert into ${quotedSchema}.scan_credit_events (
      id, user_id, event_type, scan_type, credits_delta,
      source, request_id, billing_fingerprint, created_at
    ) values (
      '${reservationId}', '${userId}', 'scan_credit_debit', 'quick', -2,
      'test:reserved', '${requestId}', '${fingerprint}',
      ${age ? `now() - interval '${age}'` : "now()"}
    );
  `);
  return reservationId;
}

function scanPayload(userId, overrides = {}) {
  const marker = String(overrides.marker || crypto.randomUUID());
  return {
    user_id: userId,
    scan_type: "quick",
    scan_level: "quick",
    job_fingerprint: crypto.createHash("sha256").update(`job:${marker}`).digest("hex"),
    job_description_hash: crypto.createHash("sha256").update(`description:${marker}`).digest("hex"),
    job_url: "https://example.com/job",
    job_title: "Graduate Analyst",
    company: "Example",
    source_mode: "manual_paste",
    source_domain: "example.com",
    source_url: "https://example.com/job",
    restricted_source: true,
    eligible_for_shared_job_inventory: false,
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    private_to_user: true,
    recommendation: "Apply after tailoring",
    red_flags: [],
    tailoring_suggestions: [],
    result_summary: "Test result",
    cv_fingerprint: "none",
    result_json: { ok: true, marker },
    credits_charged: 2,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    competition_risk: {},
    application_roi: {},
    matched_skills: [],
    missing_skills: [],
    transferable_skills: [],
    hard_blockers: [],
    soft_risks: [],
    cv_improvement_suggestions: [],
    uncertainty_flags: [],
    score_explanation_inputs: {},
    ...overrides
  };
}

function assertTerminalCounts(reservationId, expected) {
  const counts = row(`
    select
      count(*) filter (where event_type = 'scan_completed')::text,
      count(*) filter (where event_type = 'scan_credit_refund')::text,
      (
        select count(*)::text
        from ${quotedSchema}.scan_results
        where reservation_event_id = '${reservationId}'
          and deleted_at is null
      )
    from ${quotedSchema}.scan_credit_events
    where related_event_id = '${reservationId}';
  `).map(Number);
  assert.deepEqual(counts, [expected.completed, expected.refunded, expected.results]);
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
    throw new Error(String(result.stderr || "psql command failed").trim());
  }
  return String(result.stdout || "");
}

function runSqlAsync(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn(psqlBin, psqlArgs(), {
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `psql exited with ${code}`));
    });
    child.stdin.end(sql);
  });
}

function executePsql(sql) {
  return spawnSync(psqlBin, psqlArgs(), {
    input: sql,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"]
  });
}

function psqlArgs() {
  return ["-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`];
}

function jsonLiteral(value) {
  return `$json$${JSON.stringify(value)}$json$::jsonb`;
}

function quoteIdent(value) {
  return `"${String(value).replace(/"/g, "\"\"")}"`;
}

function safeMessage(error) {
  return String(error?.message || error || "unknown error")
    .replace(dbUrl, "[database-url-redacted]")
    .slice(0, 2000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
