#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pendingRepairVersions } = require("./check-supabase-production-runbook.js");

const root = path.resolve(__dirname, "..");
const expectedPendingVersions = [
  "20260615160000",
  "20260615170000",
  "20260615171000",
  "20260615180000",
  "20260620120000",
  "20260714120000"
];

main();

function main() {
  assert.deepEqual(
    expectedPendingVersions,
    pendingRepairVersions,
    "Push dry-run expected pending versions must match the reviewed production runbook."
  );

  run("npm", ["run", "verify:supabase:push-ready"], {
    label: "push-ready migration history check"
  });

  const dryRun = run("supabase", ["db", "push", "--linked", "--dry-run"], {
    label: "Supabase linked db push dry-run"
  });
  const output = `${dryRun.stdout || ""}\n${dryRun.stderr || ""}`;
  const localVersions = readLocalMigrationVersions();

  for (const version of expectedPendingVersions) {
    assert.ok(
      output.includes(version),
      `Dry-run output did not include expected repair migration ${version}.`
    );
  }
  const expectedPositions = expectedPendingVersions.map((version) => output.indexOf(version));
  assert.deepEqual(
    expectedPositions,
    [...expectedPositions].sort((left, right) => left - right),
    "Dry-run output did not preserve the reviewed repair migration order."
  );

  const unexpectedVersions = localVersions.filter((version) =>
    !expectedPendingVersions.includes(version) &&
    output.includes(version)
  );
  assert.deepEqual(
    unexpectedVersions,
    [],
    `Dry-run output includes migration(s) outside the reviewed repair set: ${unexpectedVersions.join(", ")}`
  );

  console.log("Supabase linked push dry-run is limited to the reviewed repair migrations.");
}

function readLocalMigrationVersions() {
  return fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14))
    .sort();
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status === 0) {
    return result;
  }

  const label = options.label ? `${options.label} failed` : `${command} failed`;
  const output = redact(`${result.stdout || ""}\n${result.stderr || ""}`.trim());
  throw new Error(`${label} with exit ${result.status || 1}\n${output}`);
}

function redact(value) {
  const secrets = [
    process.env.SUPABASE_ACCESS_TOKEN,
    process.env.SUPABASE_DB_URL,
    process.env.ROLESIFT_REPLAY_DB_URL
  ].filter(Boolean);

  return secrets.reduce(
    (text, secret) => text.replaceAll(secret, "[REDACTED]"),
    String(value || "")
  ).slice(0, 4000);
}
