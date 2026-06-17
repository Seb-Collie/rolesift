#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");

  const localVersions = readLocalMigrationVersions();
  const remoteVersions = readRemoteMigrationVersions();
  const remoteSet = new Set(remoteVersions);
  const localSet = new Set(localVersions);
  const localOnly = localVersions.filter((version) => !remoteSet.has(version));
  const remoteOnly = remoteVersions.filter((version) => !localSet.has(version));

  assert.deepEqual(remoteOnly, [], `Remote migration history contains unknown version(s): ${remoteOnly.join(", ")}`);
  assert.deepEqual(localOnly, [], `Remote migration history is missing local version(s): ${localOnly.join(", ")}`);

  console.log(`Supabase migration history is aligned (${localVersions.length} versions).`);
}

function readLocalMigrationVersions() {
  return fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14))
    .sort();
}

function readRemoteMigrationVersions() {
  const result = spawnSync(psqlBin, [
    "-X",
    "-A",
    "-t",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c",
    "select coalesce(jsonb_agg(version order by version), '[]'::jsonb) from supabase_migrations.schema_migrations;"
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "migration history query failed")));
  }

  return JSON.parse(String(result.stdout || "").trim());
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgresql:", "postgres:"].includes(parsed.protocol) && parsed.hostname;
  } catch {
    return false;
  }
}

function redact(value) {
  return value.replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]");
}
