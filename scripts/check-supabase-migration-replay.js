#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  historicalRepairVersions,
  pendingRepairVersions
} = require("./check-supabase-production-runbook.js");

const root = path.resolve(__dirname, "..");
const adminDbUrl = String(process.env.ROLESIFT_REPLAY_ADMIN_DB_URL || process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
const keepDb = process.env.ROLESIFT_KEEP_REPLAY_DB === "1";
const databaseName = `rolesift_replay_${Date.now()}_${process.pid}`;

main();

function main() {
  assert.equal(
    process.env.ROLESIFT_DISPOSABLE_DB,
    "1",
    "Set ROLESIFT_DISPOSABLE_DB=1 to confirm this is a disposable local database server."
  );
  assert.ok(isLocalPostgresUrl(adminDbUrl), "ROLESIFT_REPLAY_ADMIN_DB_URL or SUPABASE_DB_URL must be a local Postgres URL.");

  const adminUrl = new URL(adminDbUrl);
  const replayUrl = databaseUrlForName(adminUrl, databaseName);
  const migrations = fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .sort();
  assertReplayMigrationSet(migrations);

  try {
    runSql(adminDbUrl, `create database ${quoteIdent(databaseName)};`);
    runSql(replayUrl, bootstrapSql());

    migrations.forEach((migration, index) => {
      if (migration === "20260615160000_capture_beta_credit_compatibility.sql") {
        seedProductionBetaDefaultFixture(replayUrl);
      }
      if (migration === "20260714120000_separate_plan_and_grant_credit_buckets.sql") {
        seedLegacyGrantFixture(replayUrl);
      }
      run(psqlBin, [
        "-X",
        "-q",
        "-v",
        "ON_ERROR_STOP=1",
        `--dbname=${replayUrl}`,
        "-f",
        path.join(root, "supabase", "migrations", migration)
      ], { label: `${index + 1}/${migrations.length} ${migration}` });
      if (migration === "20260615160000_capture_beta_credit_compatibility.sql") {
        assertProductionBetaDefaultPreserved(replayUrl);
      }
      if (migration === "20260714120000_separate_plan_and_grant_credit_buckets.sql") {
        assertLegacyGrantFixtureMigrated(replayUrl);
      }
    });

    console.log(`Supabase migration replay passed (${migrations.length} migrations, database ${databaseName}).`);
  } finally {
    if (!keepDb) {
      runSql(adminDbUrl, `drop database if exists ${quoteIdent(databaseName)} with (force);`, { allowFailure: true });
    } else {
      console.log(`Kept replay database ${databaseName}.`);
    }
  }
}

function seedProductionBetaDefaultFixture(replayUrl) {
  runSql(replayUrl, `
    create function public.reserve_beta_access_scan(
      target_user_id uuid,
      target_scan_type text,
      target_credit_cost integer default null,
      target_source text default 'analyze-job-private-beta',
      target_request_id text default '',
      target_billing_fingerprint text default ''
    )
    returns table (
      event_id uuid,
      credits_delta integer,
      credits_remaining integer,
      quick_scan_credits integer,
      profile_match_scans_remaining integer,
      deep_scan_credits integer,
      idempotency_state text,
      reservation_request_id text,
      reservation_billing_fingerprint text
    )
    language sql
    security definer
    set search_path = public, auth
    as $fixture$
      select
        null::uuid,
        null::integer,
        null::integer,
        null::integer,
        null::integer,
        null::integer,
        null::text,
        null::text,
        null::text
      where false
    $fixture$;
  `);
}

function assertProductionBetaDefaultPreserved(replayUrl) {
  runSql(replayUrl, `
    do $assert$
    declare
      default_count integer;
      default_expression text;
    begin
      select p.pronargdefaults, pg_get_expr(p.proargdefaults, 0)
      into default_count, default_expression
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'reserve_beta_access_scan'
        and pg_get_function_identity_arguments(p.oid) =
          'target_user_id uuid, target_scan_type text, target_credit_cost integer, target_source text, target_request_id text, target_billing_fingerprint text';

      if default_count <> 4 or lower(default_expression) not like 'null::integer,%' then
        raise exception 'PRODUCTION_BETA_DEFAULT_COMPATIBILITY_FAILED';
      end if;
    end;
    $assert$;
  `);
}

function seedLegacyGrantFixture(replayUrl) {
  runSql(replayUrl, `
    insert into auth.users (id, email)
    values ('00000000-0000-4000-8000-000000000077', 'legacy-grant-migration@example.test');
    insert into public.subscriptions (user_id, status, plan, current_period_end)
    values (
      '00000000-0000-4000-8000-000000000077', 'active', 'starter', now() + interval '7 days'
    );
    insert into public.scan_credit_events (
      user_id, event_type, credits_delta, source, created_at
    ) values (
      '00000000-0000-4000-8000-000000000077',
      'invite_code_credit_grant', 30, 'legacy_migration_fixture',
      date_trunc('week', now() at time zone 'UTC') at time zone 'UTC' - interval '6 days'
    );
    insert into public.scan_credit_events (
      user_id, event_type, scan_type, credits_delta, source, created_at
    )
    select
      '00000000-0000-4000-8000-000000000077',
      'scan_credit_debit', 'full', -5, 'legacy_migration_fixture',
      (date_trunc('week', now() at time zone 'UTC') at time zone 'UTC' - interval '5 days')
        + make_interval(mins => sequence)
    from generate_series(1, 12) sequence;
  `);
}

function assertLegacyGrantFixtureMigrated(replayUrl) {
  runSql(replayUrl, `
    do $assert$
    declare
      migrated record;
      balance record;
    begin
      select
        sum(plan_credits_delta) as plan_credits_delta,
        sum(grant_credits_delta) as grant_credits_delta,
        bool_and(credit_window = 'week') as weekly
      into migrated
      from public.scan_credit_events
      where user_id = '00000000-0000-4000-8000-000000000077'
        and event_type = 'scan_credit_debit';
      if migrated.plan_credits_delta <> -30
        or migrated.grant_credits_delta <> -30
        or migrated.weekly is not true
      then
        raise exception 'LEGACY_GRANT_ALLOCATION_MIGRATION_FAILED';
      end if;

      select * into balance
      from public.get_scan_credit_balance(
        '00000000-0000-4000-8000-000000000077', 30, 'week'
      );
      if balance.plan_credits_remaining <> 30
        or balance.grant_credits_remaining <> 0
        or balance.credits_remaining <> 30
      then
        raise exception 'LEGACY_GRANT_BALANCE_MIGRATION_FAILED';
      end if;
    end;
    $assert$;
    delete from auth.users where id = '00000000-0000-4000-8000-000000000077';
  `);
}

function assertReplayMigrationSet(migrations) {
  assert.ok(migrations.length > 0, "No local Supabase migrations found to replay.");

  const versions = migrations.map((migration) => migration.slice(0, 14));
  assert.deepEqual(
    versions,
    [...versions].sort(),
    "Local Supabase migrations must replay in timestamp order."
  );
  assert.deepEqual(
    versions,
    [...new Set(versions)],
    "Local Supabase migrations must not contain duplicate timestamp versions."
  );

  for (const version of [...historicalRepairVersions, ...pendingRepairVersions]) {
    assert.ok(
      versions.includes(version),
      `Reviewed repair migration ${version} is missing from the replay set.`
    );
  }
}

function bootstrapSql() {
  return `
    create schema auth;
    create schema extensions;
    create table auth.users (
      id uuid primary key,
      email text,
      email_confirmed_at timestamptz
    );
    create function auth.uid() returns uuid
    language sql stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb
    language sql stable
    as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
  `;
}

function runSql(dbUrl, sql, options = {}) {
  run(psqlBin, [
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c",
    sql
  ], options);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status === 0 || options.allowFailure) {
    return result;
  }

  const label = options.label ? `${options.label}\n` : "";
  throw new Error(`${label}${command} failed with exit ${result.status}\n${redact(result.stderr || result.stdout || "")}`);
}

function databaseUrlForName(adminUrl, name) {
  const next = new URL(adminUrl.toString());
  next.pathname = `/${name}`;
  return next.toString();
}

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function isLocalPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    if (!["postgresql:", "postgres:"].includes(parsed.protocol)) {
      return false;
    }
    return ["localhost", "127.0.0.1", "::1", os.hostname()].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function redact(value) {
  return String(value).replaceAll(adminDbUrl, "[REDACTED_REPLAY_ADMIN_DB_URL]");
}
