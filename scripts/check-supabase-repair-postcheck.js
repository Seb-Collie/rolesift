#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const adminDbUrl = String(process.env.ROLESIFT_REPLAY_ADMIN_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  runNpm("verify:supabase:history-aligned", "migration history alignment");
  runNpm("verify:supabase", "production schema, grants, RLS, and RPC verifier");
  runNpm("verify:supabase:rls-live-readonly", "live production two-user read-only RLS isolation");
  runNpm("verify:supabase:credit-ledger-postcheck", "production credit-ledger backfill integrity");

  if (process.env.ROLESIFT_REPLAY_DB_URL) {
    runNpm("verify:supabase:diff", "production-to-replay application catalog diff");
    console.log("\nSupabase repair postcheck passed.");
    return;
  }

  assert.equal(
    process.env.ROLESIFT_DISPOSABLE_DB,
    "1",
    "Set ROLESIFT_DISPOSABLE_DB=1 when repair postcheck needs to create a disposable replay database."
  );
  assert.ok(
    isLocalPostgresUrl(adminDbUrl),
    "ROLESIFT_REPLAY_ADMIN_DB_URL must be a local Postgres admin URL when ROLESIFT_REPLAY_DB_URL is not set."
  );

  let replayDatabaseName = "";
  try {
    replayDatabaseName = createDisposableReplay();
    const replayUrl = databaseUrlForName(new URL(adminDbUrl), replayDatabaseName);
    runNpm("verify:supabase:diff", "production-to-replay application catalog diff", {
      ROLESIFT_REPLAY_DB_URL: replayUrl
    });
    console.log("\nSupabase repair postcheck passed.");
  } finally {
    if (replayDatabaseName) {
      dropReplayDatabase(replayDatabaseName);
    }
  }
}

function runNpm(script, label, extraEnv = {}) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync("npm", ["run", script], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      ...extraEnv
    },
    stdio: "inherit"
  });

  if (result.status !== 0) {
    console.error(`\nRepair postcheck failed at ${script}.`);
    process.exit(result.status || 1);
  }
}

function createDisposableReplay() {
  const result = run("npm", ["run", "verify:supabase:migration-replay"], {
    label: "disposable migration replay",
    env: {
      ROLESIFT_KEEP_REPLAY_DB: "1"
    }
  });

  const output = `${result.stdout || ""}\n${result.stderr || ""}`;
  process.stdout.write(result.stdout || "");
  process.stderr.write(result.stderr || "");

  const match = output.match(/database (rolesift_replay_\d+_\d+)/);
  assert.ok(match, "Could not identify kept replay database from migration replay output.");
  return match[1];
}

function dropReplayDatabase(databaseName) {
  const result = run(psqlBin, [
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${adminDbUrl}`,
    "-c",
    `drop database if exists ${quoteIdent(databaseName)} with (force);`
  ], {
    allowFailure: true,
    label: `drop disposable replay database ${databaseName}`
  });

  if (result.status === 0) {
    console.log(`Dropped disposable replay database ${databaseName}.`);
  } else {
    console.error(`Could not drop disposable replay database ${databaseName}; remove it manually from local Postgres.`);
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      ...options.env
    },
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status === 0 || options.allowFailure) {
    return result;
  }

  const output = redact(`${result.stdout || ""}\n${result.stderr || ""}`.trim());
  const label = options.label ? `${options.label} failed` : `${command} failed`;
  throw new Error(`${label} with exit ${result.status || 1}\n${output}`);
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
  const secrets = [
    adminDbUrl,
    process.env.SUPABASE_DB_URL,
    process.env.ROLESIFT_REPLAY_DB_URL
  ].filter(Boolean);

  return secrets.reduce(
    (text, secret) => text.replaceAll(secret, "[REDACTED]"),
    String(value || "")
  ).slice(0, 5000);
}
