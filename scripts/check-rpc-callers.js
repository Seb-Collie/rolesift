#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const scanAccess = read("api/scan-access.js");
const pendingRepairMigrations = [
  "supabase/migrations/20260615160000_capture_beta_credit_compatibility.sql",
  "supabase/migrations/20260615170000_restrict_application_playbook_authenticated_writes.sql",
  "supabase/migrations/20260615171000_restrict_authenticated_table_privileges.sql",
  "supabase/migrations/20260615180000_atomic_scan_result_settlement.sql",
  "supabase/migrations/20260620120000_scan_result_repair_integrity.sql"
];
const protectedOverloadSignatures = [
  "public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text)",
  "public.reserve_scan_credits(uuid, text, integer, integer, text, integer, text, text)",
  "public.refund_scan_credit_reservation(uuid, uuid, text)",
  "public.reserve_beta_access_scan(uuid, text, text, text, text)",
  "public.reserve_beta_access_scan(uuid, text, integer, text, text, text)"
];

main();

function main() {
  checkCanonicalScanCreditCallers();
  checkNoApplicationBetaRpcCallers();
  checkCompatibilityOverloadsAreRetained();
  checkProtectedOverloadsAreNotDropped();
  console.log("RPC caller checks passed.");
}

function checkCanonicalScanCreditCallers() {
  assertFunctionRpcBodyKeys("getCreditLedgerUsage", "get_scan_credit_balance_scoped", [
    "target_user_id",
    "target_plan_credits_allowed",
    "target_credit_window",
    "target_entitlement_scope"
  ]);

  assertFunctionRpcBodyKeys("getCreditLedgerDeepScanUsage", "get_scan_credit_deep_usage", [
    "target_user_id",
    "target_credit_window",
    "target_entitlement_scope"
  ]);

  assertFunctionRpcBodyKeys("reserveScanCredits", "reserve_scan_work", [
    "target_user_id",
    "target_scan_type",
    "target_credit_cost",
    "target_credits_allowed",
    "target_credit_window",
    "target_deep_scans_allowed",
    "target_source",
    "target_request_id",
    "target_work_fingerprint"
  ]);

  assertFunctionRpcBodyKeys("completeScanCreditReservation", "complete_scan_credit_reservation", [
    "target_user_id",
    "target_event_id",
    "target_scan_result",
    "target_source",
    "target_request_id",
    "target_billing_fingerprint"
  ]);

  assertFunctionRpcBodyKeys("reserveScanResultRepair", "reserve_scan_result_repair", [
    "target_user_id",
    "target_invalid_scan_result_id",
    "target_request_id",
    "target_repair_fingerprint"
  ]);

  assertFunctionRpcBodyKeys("completeScanResultRepair", "complete_scan_result_repair", [
    "target_user_id",
    "target_event_id",
    "target_invalid_scan_result_id",
    "target_scan_result",
    "target_source",
    "target_request_id",
    "target_repair_fingerprint"
  ]);

  assertFunctionRpcBodyKeys("refundScanCreditReservation", "refund_scan_credit_reservation", [
    "target_user_id",
    "target_event_id",
    "target_reason",
    "target_scan_result_id"
  ]);

  assertFunctionRpcBodyKeys("recoverStaleScanCreditReservations", "recover_stale_scan_credit_reservations", [
    "target_user_id",
    "target_stale_after_seconds"
  ]);

  assertFunctionRpcBodyKeys("recordReservedCreditSuccessfulScan", "finalize_scan_credit_reservation", [
    "target_user_id",
    "target_event_id",
    "target_scan_result_id",
    "target_source",
    "target_request_id",
    "target_billing_fingerprint"
  ]);
}

function checkNoApplicationBetaRpcCallers() {
  const appSources = [
    ...listJsFiles("api"),
    ...listJsFiles("src"),
    ...listJsFiles("site"),
    "server.js"
  ].filter((file) => fs.existsSync(path.join(root, file)));

  const forbidden = [
    "rpc/reserve_beta_access_scan",
    "rpc/consume_beta_access_scan",
    "rpc/refund_beta_access_scan_reservation"
  ];

  const violations = [];
  for (const file of appSources) {
    const source = read(file);
    for (const rpc of forbidden) {
      if (source.includes(rpc)) {
        violations.push(`${file}: ${rpc}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Application source still calls beta RPC(s):\n${violations.join("\n")}`);
}

function checkCompatibilityOverloadsAreRetained() {
  const settlementSql = read("supabase/migrations/20260615180000_atomic_scan_result_settlement.sql");
  assert.match(
    settlementSql,
    /create or replace function public\.refund_scan_credit_reservation\(\s*target_user_id uuid,\s*target_event_id uuid,\s*target_reason text default 'scan_failed'/i,
    "The legacy three-argument refund compatibility wrapper must stay until deployed caller verification."
  );

  const betaSql = read("supabase/migrations/20260615160000_capture_beta_credit_compatibility.sql");
  assert.match(
    betaSql,
    /create or replace function public\.reserve_beta_access_scan\(\s*target_user_id uuid,\s*target_scan_type text,\s*target_source text default/i,
    "The five-argument beta reserve compatibility overload must stay until deployed caller verification."
  );
  assert.match(
    betaSql,
    /create or replace function public\.reserve_beta_access_scan\(\s*target_user_id uuid,\s*target_scan_type text,\s*target_credit_cost integer/i,
    "The six-argument beta reserve overload must stay until deployed caller verification."
  );
}

function checkProtectedOverloadsAreNotDropped() {
  const violations = [];

  for (const migration of pendingRepairMigrations) {
    const source = normalizeSql(read(migration));
    for (const signature of protectedOverloadSignatures) {
      const normalizedSignature = normalizeSql(signature);
      if (
        source.includes(`drop function if exists ${normalizedSignature}`) ||
        source.includes(`drop function ${normalizedSignature}`)
      ) {
        violations.push(`${migration}: ${signature}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Pending repair migrations must not drop protected compatibility overloads:\n${violations.join("\n")}`
  );
}

function assertFunctionRpcBodyKeys(functionName, rpcName, keys) {
  const block = functionBlock(functionName);
  assert.ok(block.includes(`rpc/${rpcName}`), `${functionName} is missing application caller for ${rpcName}.`);

  for (const key of keys) {
    assert.match(block, new RegExp(`\\b${key}\\s*:`), `${rpcName} caller is missing ${key}.`);
  }
}

function functionBlock(functionName) {
  const startNeedle = `async function ${functionName}`;
  const start = scanAccess.indexOf(startNeedle);
  assert.notEqual(start, -1, `Missing function ${functionName}.`);
  const next = scanAccess.indexOf("\nasync function ", start + startNeedle.length);
  return scanAccess.slice(start, next === -1 ? scanAccess.length : next);
}

function listJsFiles(relativeDir) {
  const absoluteDir = path.join(root, relativeDir);
  if (!fs.existsSync(absoluteDir)) return [];

  const entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const child = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) return listJsFiles(child);
    return /\.(js|mjs)$/.test(entry.name) ? [child] : [];
  });
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function normalizeSql(value) {
  return String(value)
    .toLowerCase()
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}
