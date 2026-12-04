#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const adminDbUrl = String(process.env.ROLESIFT_REPLAY_ADMIN_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  assert.equal(
    process.env.ROLESIFT_DISPOSABLE_DB,
    "1",
    "Set ROLESIFT_DISPOSABLE_DB=1 to confirm tests run against disposable local Postgres."
  );
  assert.ok(
    isLocalPostgresUrl(adminDbUrl),
    "ROLESIFT_REPLAY_ADMIN_DB_URL must be a local Postgres admin URL."
  );

  let replayDatabaseName = "";
  try {
    bootstrapSupabaseRoles();
    runNpm("verify:rpc-callers", "static RPC caller signatures");
    runNpm("test:scan-settlement:postgres", "settlement compatibility and concurrency", {
      SUPABASE_DB_URL: adminDbUrl
    });

    replayDatabaseName = createDisposableReplay();
    const replayUrl = databaseUrlForName(new URL(adminDbUrl), replayDatabaseName);
    seedReplayMigrationHistory(replayUrl);
    runNpm("verify:supabase", "catalog verifier on replay", {
      ROLESIFT_VERIFY_CATALOG_ONLY: "1",
      ROLESIFT_VERIFY_SUPABASE_TARGET: "disposable replay catalog",
      SUPABASE_DB_URL: replayUrl
    });
    console.log("\n== staged post-deployment readiness on replay ==");
    run("node", ["scripts/check-migration-deployment-readiness.js", "--stage", "post-deployment"], {
      label: "staged post-deployment readiness on replay",
      stdio: "inherit",
      env: { SUPABASE_DB_URL: replayUrl }
    });
    runNpm("test:monthly-scan-quota:postgres", "monthly Pro allowance lifecycle and concurrency on replay", { SUPABASE_DB_URL: replayUrl });
    runNpm("test:beta-credit:postgres", "beta-credit compatibility on replay", {
      SUPABASE_DB_URL: replayUrl
    });
    runNpm("test:credit-ledger:postgres", "credit-ledger lifecycle and concurrency on replay", {
      SUPABASE_DB_URL: replayUrl
    });
    runNpm("test:database-chaos:postgres", "seeded entitlement and account-deletion chaos on replay", {
      SUPABASE_DB_URL: replayUrl
    });
    runNpm("test:function-hardening:postgres", "function grants and search paths on replay", {
      SUPABASE_DB_URL: replayUrl
    });
    runNpm("test:billing-review:postgres", "durable billing review and concurrency on replay", {
      SUPABASE_DB_URL: replayUrl
    });
    runNpm("test:rls:postgres", "two-user RLS negative tests on replay", {
      SUPABASE_DB_URL: replayUrl
    });

    console.log("\nSupabase local Postgres acceptance suite passed.");
  } finally {
    if (replayDatabaseName) {
      dropReplayDatabase(replayDatabaseName);
    }
  }
}

function seedReplayMigrationHistory(replayUrl) {
  const versions = fs.readdirSync(path.join(root, "supabase/migrations"))
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .map((name) => name.slice(0, name.indexOf("_")))
    .sort();
  assert.ok(versions.length > 0, "Disposable replay requires migration files.");
  const values = versions.map((version) => `(${quoteLiteral(version)})`).join(",\n");

  run(psqlBin, [
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${replayUrl}`,
    "-c",
    `
      create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (
        version text primary key
      );
      insert into supabase_migrations.schema_migrations (version)
      values ${values}
      on conflict (version) do nothing;
    `
  ], { label: "seed disposable migration history" });
}

function bootstrapSupabaseRoles() {
  run(psqlBin, [
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${adminDbUrl}`,
    "-c",
    `
      do $roles$
      begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then
          create role anon nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then
          create role authenticated nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then
          create role service_role nologin bypassrls;
        end if;
      end
      $roles$;
    `
  ], { label: "bootstrap disposable Supabase roles" });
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

function runNpm(script, label, extraEnv = {}) {
  console.log(`\n== ${label} ==`);
  return run("npm", ["run", script], {
    label,
    stdio: "inherit",
    env: extraEnv
  });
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
    stdio: options.stdio || ["ignore", "pipe", "pipe"]
  });

  if (result.status === 0 || options.allowFailure) {
    return result;
  }

  const output = redact(`${result.stdout || ""}\n${result.stderr || ""}`.trim());
  const failureLabel = options.label ? `${options.label} failed` : `${command} failed`;
  throw new Error(`${failureLabel} with exit ${result.status || 1}\n${output}`);
}

function databaseUrlForName(adminUrl, name) {
  const next = new URL(adminUrl.toString());
  // libpq accepts a missing username by falling back to the local OS user, but
  // the production verifier deliberately requires an explicit principal before
  // it will trust catalog evidence. Preserve libpq's effective identity in the
  // disposable URL so the exact policy/grant checks cannot silently downgrade
  // to warnings.
  if (!next.username) {
    next.username = String(process.env.PGUSER || os.userInfo().username || "").trim();
  }
  next.pathname = `/${name}`;
  return next.toString();
}

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function quoteLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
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
    process.env.ROLESIFT_REPLAY_DB_URL,
    process.env.ROLESIFT_REPLAY_ADMIN_DB_URL
  ].filter(Boolean);

  return secrets.reduce(
    (text, secret) => text.replaceAll(secret, "[REDACTED]"),
    String(value || "")
  ).slice(0, 5000);
}
