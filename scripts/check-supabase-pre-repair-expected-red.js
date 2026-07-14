#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  historicalRepairVersions,
  pendingRepairVersions
} = require("./check-supabase-production-runbook.js");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const expectedLocalOnlyVersions = [
  "20260513120000",
  "20260513130000",
  "20260514100000",
  "20260514110000",
  "20260514120000",
  "20260514130000",
  "20260516100000",
  "20260601090000",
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
    expectedLocalOnlyVersions,
    [...historicalRepairVersions, ...pendingRepairVersions],
    "Expected-red local-only versions must match the reviewed production runbook."
  );

  assertExpectedFailure("verify:supabase:push-ready", [
    "Database is not ready for the reviewed pending-migration push",
    `Actual pending versions:   ${expectedLocalOnlyVersions.join(", ")}`
  ]);

  assertExpectedFailure("verify:supabase:history-aligned", [
    `Remote migration history is missing local version(s): ${expectedLocalOnlyVersions.join(", ")}`
  ]);

  assertExpectedFailure("verify:supabase:repair-postcheck", [
    "== migration history alignment ==",
    "Repair postcheck failed at verify:supabase:history-aligned",
    `Remote migration history is missing local version(s): ${expectedLocalOnlyVersions.join(", ")}`
  ]);

  console.log("Supabase pre-repair expected-red checks passed.");
}

function assertExpectedFailure(script, expectedSubstrings) {
  const result = spawnSync("npm", ["run", script], {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const output = redact(`${result.stdout || ""}\n${result.stderr || ""}`);
  assert.notEqual(result.status, 0, `${script} unexpectedly passed before repair.`);

  for (const expected of expectedSubstrings) {
    assert.ok(
      output.includes(expected),
      `${script} failed, but not with the reviewed pre-repair reason.\nMissing: ${expected}\nOutput:\n${output}`
    );
  }
}

function redact(value) {
  const secrets = [
    process.env.SUPABASE_DB_URL,
    process.env.ROLESIFT_REPLAY_DB_URL,
    process.env.ROLESIFT_REPLAY_ADMIN_DB_URL,
    process.env.SUPABASE_ACCESS_TOKEN
  ].filter(Boolean);

  return secrets.reduce(
    (text, secret) => text.replaceAll(secret, "[REDACTED]"),
    String(value || "")
  ).slice(0, 8000);
}
