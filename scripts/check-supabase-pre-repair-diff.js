#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pendingRepairVersions } = require("./check-supabase-production-runbook.js");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const expectedDifferenceCount = 75;
const expectedDifferenceEvidenceByMigration = new Map([
  ["20260615160000", [
    "$.functions.reserve_beta_access_scan(target_user_id uuid, target_scan_type text, target_source text, target_request_id text, target_billing_fingerprint text): missing from production",
    "$.functions.sync_beta_access_credit_mirrors().executeAnon: true != false"
  ]],
  ["20260615170000", [
    "$.tableGrants.application_playbook_steps|authenticated|INSERT: missing from replay",
    "$.tableGrants.application_playbook_steps|authenticated|UPDATE: missing from replay"
  ]],
  ["20260615171000", [
    "$.tableGrants.profiles|authenticated|TRUNCATE: missing from replay",
    "$.tableGrants.scan_credit_events|authenticated|REFERENCES: missing from replay"
  ]],
  ["20260615180000", [
    "$.columns.scan_results.reservation_event_id: missing from production",
    "$.functions.complete_scan_credit_reservation(target_user_id uuid, target_event_id uuid, target_scan_result jsonb, target_source text, target_request_id text, target_billing_fingerprint text): missing from production"
  ]],
  ["20260620120000", [
    "$.functions.reserve_scan_work(target_user_id uuid, target_scan_type text, target_credit_cost integer, target_credits_allowed integer, target_credit_window text, target_deep_scans_allowed integer, target_source text, target_request_id text, target_work_fingerprint text): missing from production",
    "$.functions.reserve_scan_result_repair(target_user_id uuid, target_invalid_scan_result_id uuid, target_request_id text, target_repair_fingerprint text): missing from production",
    "$.functions.complete_scan_result_repair(target_user_id uuid, target_event_id uuid, target_invalid_scan_result_id uuid, target_scan_result jsonb, target_source text, target_request_id text, target_repair_fingerprint text): missing from production"
  ]],
  ["20260714120000", [
    "$.columns.scan_credit_events.plan_credits_delta: missing from production",
    "$.functions.get_scan_credit_balance(target_user_id uuid, target_plan_credits_allowed integer, target_credit_window text): missing from production",
    "$.triggers.scan_credit_events.set_scan_credit_event_allocations: missing from production"
  ]]
]);
const expectedDifferencePrefixes = [
  "$.columns.scan_credit_events.credit_window: missing from production",
  "$.columns.scan_credit_events.grant_credits_delta: missing from production",
  "$.columns.scan_credit_events.plan_credits_delta: missing from production",
  "$.columns.scan_results.reservation_event_id: missing from production",
  "$.constraints.scan_credit_events.scan_credit_events_credit_window_chk: missing from production",
  "$.constraints.scan_results.scan_results_reservation_event_id_fkey: missing from production",
  "$.functions.complete_scan_credit_reservation(target_user_id uuid, target_event_id uuid, target_scan_result jsonb, target_source text, target_request_id text, target_billing_fingerprint text): missing from production",
  "$.functions.complete_scan_result_repair(target_user_id uuid, target_event_id uuid, target_invalid_scan_result_id uuid, target_scan_result jsonb, target_source text, target_request_id text, target_repair_fingerprint text): missing from production",
  "$.functions.consume_beta_access_scan(target_user_id uuid, target_scan_type text).definition:",
  "$.functions.finalize_scan_credit_reservation(target_user_id uuid, target_event_id uuid, target_scan_result_id uuid, target_source text, target_request_id text, target_billing_fingerprint text).definition:",
  "$.functions.get_scan_credit_balance(target_user_id uuid, target_plan_credits_allowed integer, target_credit_window text): missing from production",
  "$.functions.recover_stale_scan_credit_reservations(target_user_id uuid, target_stale_after_seconds integer).definition:",
  "$.functions.refund_beta_access_scan_reservation(target_user_id uuid, target_event_id uuid, target_reason text).definition:",
  "$.functions.refund_scan_credit_reservation(target_user_id uuid, target_event_id uuid, target_reason text).definition:",
  "$.functions.refund_scan_credit_reservation(target_user_id uuid, target_event_id uuid, target_reason text, target_scan_result_id uuid): missing from production",
  "$.functions.reserve_beta_access_scan(target_user_id uuid, target_scan_type text, target_credit_cost integer, target_source text, target_request_id text, target_billing_fingerprint text).definition:",
  "$.functions.reserve_beta_access_scan(target_user_id uuid, target_scan_type text, target_source text, target_request_id text, target_billing_fingerprint text): missing from production",
  "$.functions.reserve_scan_credits(target_user_id uuid, target_scan_type text, target_credit_cost integer, target_credits_allowed integer, target_credit_window text, target_deep_scans_allowed integer, target_source text, target_request_id text, target_billing_fingerprint text).definition:",
  "$.functions.reserve_scan_result_repair(target_user_id uuid, target_invalid_scan_result_id uuid, target_request_id text, target_repair_fingerprint text): missing from production",
  "$.functions.reserve_scan_work(target_user_id uuid, target_scan_type text, target_credit_cost integer, target_credits_allowed integer, target_credit_window text, target_deep_scans_allowed integer, target_source text, target_request_id text, target_work_fingerprint text): missing from production",
  "$.functions.set_rolecheck_updated_at().executeAnon: true != false",
  "$.functions.set_rolecheck_updated_at().executeAuthenticated: true != false",
  "$.functions.set_scan_credit_event_allocations(): missing from production",
  "$.functions.sync_beta_access_credit_mirrors().executeAnon: true != false",
  "$.functions.sync_beta_access_credit_mirrors().executeAuthenticated: true != false",
  "$.indexes.scan_credit_events.scan_credit_events_new_terminal_reservation_uidx: missing from production",
  "$.indexes.scan_credit_events.scan_credit_events_user_bucket_window_idx: missing from production",
  "$.indexes.scan_results.scan_results_reservation_event_uidx: missing from production",
  "$.tableGrants.application_playbook_steps|authenticated|DELETE: missing from replay",
  "$.tableGrants.application_playbook_steps|authenticated|INSERT: missing from replay",
  "$.tableGrants.application_playbook_steps|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.application_playbook_steps|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.application_playbook_steps|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.application_playbook_steps|authenticated|UPDATE: missing from replay",
  "$.tableGrants.applications|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.applications|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.beta_access|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.beta_access|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.beta_feedback|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.beta_feedback|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.beta_feedback|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.beta_feedback|authenticated|UPDATE: missing from replay",
  "$.tableGrants.beta_trials|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.beta_trials|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.consent_records|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.consent_records|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.consent_records|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.consent_records|authenticated|UPDATE: missing from replay",
  "$.tableGrants.cvs|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.cvs|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.cvs|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.invite_code_redemptions|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.invite_code_redemptions|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.job_fit_profiles|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.job_fit_profiles|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.job_fit_profiles|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.job_scans|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.job_scans|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.job_scans|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.profiles|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.profiles|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.profiles|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.scan_credit_events|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.scan_credit_events|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.scan_validation_events|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.scan_validation_events|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.scan_validation_events|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.scan_validation_events|authenticated|UPDATE: missing from replay",
  "$.tableGrants.subscriptions|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.subscriptions|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.usage_events|authenticated|REFERENCES: missing from replay",
  "$.tableGrants.usage_events|authenticated|TRIGGER: missing from replay",
  "$.tableGrants.usage_events|authenticated|TRUNCATE: missing from replay",
  "$.tableGrants.usage_events|authenticated|UPDATE: missing from replay",
  "$.triggers.scan_credit_events.set_scan_credit_event_allocations: missing from production"
];

main();

function main() {
  assert.ok(process.env.ROLESIFT_REPLAY_DB_URL, "ROLESIFT_REPLAY_DB_URL must point at a disposable replay database.");
  assert.equal(
    expectedDifferencePrefixes.length,
    expectedDifferenceCount,
    "Expected-diff fixture is internally inconsistent."
  );
  assertExpectedDiffFixtureMatchesReviewedRepairSet();

  const result = spawnSync("node", ["scripts/compare-supabase-catalogs.js"], {
    cwd: root,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const output = `${result.stdout || ""}\n${result.stderr || ""}`;
  assert.notEqual(result.status, 0, "Pre-repair production unexpectedly matches disposable replay.");

  const countMatch = output.match(/Application-owned Supabase catalog drift: (\d+) difference\(s\)\./);
  assert.ok(countMatch, `Could not find catalog drift count in output:\n${redact(output)}`);
  assert.equal(Number(countMatch[1]), expectedDifferenceCount, "Pre-repair catalog drift count changed.");

  const differenceLines = output
    .split(/\r?\n/)
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));

  assert.equal(differenceLines.length, expectedDifferenceCount, "Printed pre-repair catalog drift line count changed.");

  for (const expectedPrefix of expectedDifferencePrefixes) {
    assert.ok(
      differenceLines.some((line) => line.startsWith(expectedPrefix)),
      `Expected pre-repair catalog drift line is missing: ${expectedPrefix}`
    );
  }

  console.log(`Supabase pre-repair catalog diff matches the reviewed ${expectedDifferenceCount}-difference plan.`);
}

function assertExpectedDiffFixtureMatchesReviewedRepairSet() {
  assert.deepEqual(
    [...expectedDifferenceEvidenceByMigration.keys()],
    pendingRepairVersions,
    "Expected pre-repair diff evidence must cover exactly the reviewed pending repair migrations."
  );

  for (const [version, expectedPrefixes] of expectedDifferenceEvidenceByMigration) {
    for (const expectedPrefix of expectedPrefixes) {
      assert.ok(
        expectedDifferencePrefixes.includes(expectedPrefix),
        `Expected pre-repair diff evidence for ${version} is missing: ${expectedPrefix}`
      );
    }
  }
}

function redact(value) {
  const productionUrl = String(process.env.SUPABASE_DB_URL || "");
  const replayUrl = String(process.env.ROLESIFT_REPLAY_DB_URL || "");
  return String(value || "")
    .replaceAll(productionUrl, "[REDACTED_SUPABASE_DB_URL]")
    .replaceAll(replayUrl, "[REDACTED_REPLAY_DB_URL]")
    .slice(0, 4000);
}
