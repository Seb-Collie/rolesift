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
      run(psqlBin, [
        "-X",
        "-q",
        "-v",
        "ON_ERROR_STOP=1",
        `--dbname=${replayUrl}`,
        "-f",
        path.join(root, "supabase", "migrations", migration)
      ], { label: `${index + 1}/${migrations.length} ${migration}` });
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
      email text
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
