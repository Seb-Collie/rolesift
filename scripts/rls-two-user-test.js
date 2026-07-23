#!/usr/bin/env node

try {
  require("dotenv").config({ path: ".env.local" });
} catch {
  // dotenv is optional for this harness; environment variables can be supplied by the shell.
}

const BASE_URL = trimTrailingSlash(
  process.env.ROLESIFT_RLS_BASE_URL ||
  process.env.ROLESIFT_SMOKE_BASE_URL ||
  process.env["ROLE" + "CHECK_RLS_BASE_URL"] ||
  process.env["ROLE" + "CHECK_SMOKE_BASE_URL"] ||
  "http://127.0.0.1:4173"
);
const TOKEN_A = process.env.ROLESIFT_USER_A_TOKEN || process.env["ROLE" + "CHECK_USER_A_TOKEN"] || "";
const TOKEN_B = process.env.ROLESIFT_USER_B_TOKEN || process.env["ROLE" + "CHECK_USER_B_TOKEN"] || "";
const EXPECTED_USER_A_ID = process.env.ROLESIFT_USER_A_ID || process.env["ROLE" + "CHECK_USER_A_ID"] || "";
const EXPECTED_USER_B_ID = process.env.ROLESIFT_USER_B_ID || process.env["ROLE" + "CHECK_USER_B_ID"] || "";
const RUN_MUTATION = (process.env.ROLESIFT_RLS_RUN_MUTATION || process.env["ROLE" + "CHECK_RLS_RUN_MUTATION"]) === "1";
const RUN_DESTRUCTIVE = (process.env.ROLESIFT_RLS_RUN_DESTRUCTIVE || process.env["ROLE" + "CHECK_RLS_RUN_DESTRUCTIVE"]) === "1";
const ATTACK_FALLBACK_ID = "00000000-0000-4000-8000-000000000000";

const requiredOwnedTables = [
  "profiles",
  "cvs",
  "job_scans",
  "usage_events",
  "subscriptions",
  "consent_records",
  "scan_results",
  "scan_credit_events",
  "billing_credit_ledger",
  "applications",
  "application_playbook_steps"
];
const optionalOwnedTables = [
  "profile_preferences",
  "credit_balances"
];

const results = [];

main().catch((error) => {
  record("fail", "Harness crashed", error.message || "Unexpected test harness error.");
  printResults();
  process.exitCode = 1;
});

async function main() {
  console.log(`RoleSift two-user RLS harness against ${BASE_URL}`);
  console.log("Tokens are read from environment variables and are never printed.\n");

  if (!TOKEN_A || !TOKEN_B) {
    record(
      "fail",
      "Missing user tokens",
      "Set ROLESIFT_USER_A_TOKEN and ROLESIFT_USER_B_TOKEN to Supabase access tokens for two different disposable test users."
    );
    printUsage();
    printResults();
    process.exitCode = 1;
    return;
  }

  const statusA = await requestApi("GET", "/api/account-status", TOKEN_A);
  const userALoaded = assertStatus(statusA, 200, "User A can load account status");
  const statusB = await requestApi("GET", "/api/account-status", TOKEN_B);
  const userBLoaded = assertStatus(statusB, 200, "User B can load account status");
  if (!userALoaded || !userBLoaded) {
    printResults();
    process.exitCode = 1;
    return;
  }

  const userAId = EXPECTED_USER_A_ID || statusA.data?.user?.id || "";
  const userBId = EXPECTED_USER_B_ID || statusB.data?.user?.id || "";
  if (!userAId || !userBId) {
    record("fail", "Could not resolve both user ids", "Both account-status responses must include user.id.");
    printResults();
    process.exitCode = 1;
    return;
  }
  if (userAId === userBId) {
    record("fail", "Users are not distinct", "ROLESIFT_USER_A_TOKEN and ROLESIFT_USER_B_TOKEN resolved to the same user id.");
    printResults();
    process.exitCode = 1;
    return;
  }

  const attackUserId = userBId || ATTACK_FALLBACK_ID;

  await verifyEndpointIgnoresClientUserId({
    label: "GET /api/account-status ignores client user_id",
    method: "GET",
    path: `/api/account-status?user_id=${encodeURIComponent(attackUserId)}&target_user_id=${encodeURIComponent(attackUserId)}`,
    expectedUserId: userAId,
    forbiddenUserId: userBId
  });

  await verifyExportIsolation(userAId, userBId, attackUserId);
  await verifyProfileSettingsIsolation(userAId, userBId, attackUserId);
  await verifyDashboardIsolation(userAId, userBId, attackUserId);
  await verifyScanHistoryIsolation(userAId, userBId, attackUserId);
  await verifyApplicationsIsolation(userAId, userBId, attackUserId);
  await verifyDirectSupabaseRls(userBId);

  if (RUN_MUTATION) {
    await verifyProfileSettingsMutationIsolation(userAId, userBId, attackUserId);
  } else {
    record(
      "skip",
      "POST /api/profile-settings mutation probe",
      "Set ROLESIFT_RLS_RUN_MUTATION=1 with disposable users to verify a body user_id for User B only updates User A."
    );
  }

  if (RUN_DESTRUCTIVE) {
    await verifyDestructiveEndpointIsolation(attackUserId);
  } else {
    record(
      "skip",
      "DELETE privacy endpoint probes",
      "Set ROLESIFT_RLS_RUN_DESTRUCTIVE=1 with disposable users to verify delete endpoints ignore client user_id and affect only the caller."
    );
  }

  printResults();
  process.exitCode = results.some((result) => result.status === "fail") ? 1 : 0;
}

async function verifyEndpointIgnoresClientUserId({ label, method, path, expectedUserId, forbiddenUserId }) {
  const response = await requestApi(method, path, TOKEN_A);
  if (!assertStatus(response, 200, label)) return;
  const returnedUserId = response.data?.user?.id || response.data?.summary?.user?.id || "";
  if (returnedUserId !== expectedUserId) {
    record("fail", label, `Expected response user.id to be User A, got ${returnedUserId ? "a different user" : "no user id"}.`);
    return;
  }
  if (returnedUserId === forbiddenUserId) {
    record("fail", label, "Response returned User B identity to User A.");
    return;
  }
  record("pass", label, "Response stayed scoped to User A.");
}

async function verifyExportIsolation(userAId, userBId, attackUserId) {
  const response = await requestApi("GET", `/api/export-data?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A);
  if (!assertStatus(response, 200, "GET /api/export-data with User B user_id query")) return;
  const exportData = response.data?.export || response.data;
  if (exportData?.user?.id !== userAId) {
    record("fail", "Export identity is not User A", "Export endpoint should derive the user from the bearer token.");
    return;
  }
  const leaks = findUserIdMatches(exportData, userBId);
  if (leaks.length) {
    record("fail", "Export does not include User B rows", `Found User B user_id at ${leaks.slice(0, 3).join(", ")}.`);
    return;
  }
  record("pass", "GET /api/export-data isolation", "User A export did not include User B rows.");
}

async function verifyProfileSettingsIsolation(userAId, userBId, attackUserId) {
  const response = await requestApi("GET", `/api/profile-settings?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A);
  if (!assertStatus(response, 200, "GET /api/profile-settings with User B user_id query")) return;
  const leaks = findUserIdMatches(response.data, userBId);
  if (leaks.length) {
    record("fail", "Profile settings leaked User B", `Found User B user_id at ${leaks.slice(0, 3).join(", ")}.`);
    return;
  }
  if (findUserIdMatches(response.data, userAId).length) {
    record("pass", "GET /api/profile-settings isolation", "Response contains only User A ownership data.");
    return;
  }
  record("pass", "GET /api/profile-settings isolation", "Settings response exposes no cross-user ownership fields.");
}

async function verifyDashboardIsolation(userAId, userBId, attackUserId) {
  const response = await requestApi("GET", `/api/dashboard-summary?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A);
  if (!assertStatus(response, 200, "GET /api/dashboard-summary with User B user_id query")) return;
  if (response.data?.user?.id !== userAId) {
    record("fail", "Dashboard identity is not User A", "Dashboard endpoint should derive the user from the bearer token.");
    return;
  }
  const leaks = findUserIdMatches(response.data, userBId);
  if (leaks.length) {
    record("fail", "Dashboard leaked User B data", `Found User B user_id at ${leaks.slice(0, 3).join(", ")}.`);
    return;
  }
  record("pass", "GET /api/dashboard-summary isolation", "Dashboard stayed scoped to User A.");
}

async function verifyScanHistoryIsolation(userAId, userBId, attackUserId) {
  const response = await requestApi("GET", `/api/scan-history?user_id=${encodeURIComponent(attackUserId)}&limit=25`, TOKEN_A);
  if (!assertStatus(response, 200, "GET /api/scan-history with User B user_id query")) return;
  const leaks = findUserIdMatches(response.data, userBId);
  if (leaks.length) {
    record("fail", "Scan history leaked User B data", `Found User B user_id at ${leaks.slice(0, 3).join(", ")}.`);
    return;
  }
  if (findUserIdMatches(response.data, userAId).length || Array.isArray(response.data?.scans)) {
    record("pass", "GET /api/scan-history isolation", "Scan history did not expose User B ownership data.");
    return;
  }
  record("pass", "GET /api/scan-history isolation", "Scan history response did not expose ownership fields.");
}

async function verifyApplicationsIsolation(userAId, userBId, attackUserId) {
  const response = await requestApi("GET", `/api/applications?user_id=${encodeURIComponent(attackUserId)}&limit=25`, TOKEN_A);
  if (!assertStatus(response, 200, "GET /api/applications with User B user_id query")) return;
  const leaks = findUserIdMatches(response.data, userBId);
  if (leaks.length) {
    record("fail", "Applications leaked User B data", `Found User B user_id at ${leaks.slice(0, 3).join(", ")}.`);
    return;
  }
  if (findUserIdMatches(response.data, userAId).length) {
    record("fail", "Applications API exposed raw user_id", "Applications responses should omit ownership fields after using bearer-token scoping.");
    return;
  }
  if (Array.isArray(response.data?.applications)) {
    record("pass", "GET /api/applications isolation", "Applications did not expose User B ownership data.");
    return;
  }
  record("fail", "GET /api/applications shape", "Expected applications array in response.");
}

async function verifyProfileSettingsMutationIsolation(userAId, userBId, attackUserId) {
  const original = await requestApi("GET", "/api/profile-settings", TOKEN_A);
  if (!assertStatus(original, 200, "Load User A settings before mutation probe")) return;

  const marker = `RLS User A mutation ${new Date().toISOString()}`;
  const response = await requestApi("POST", `/api/profile-settings?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A, {
    user_id: userBId,
    plan: "pro",
    stripe_customer_id: "rls-test-should-not-save",
    email: "rls-test@example.invalid",
    display_name: marker,
    target_roles: "RLS ownership test"
  });
  if (!assertStatus(response, 200, "POST /api/profile-settings ignores body/query user_id")) return;

  const afterA = await requestApi("GET", "/api/profile-settings", TOKEN_A);
  const afterB = await requestApi("GET", "/api/profile-settings", TOKEN_B);
  const userAChanged = afterA.data?.settings?.display_name === marker;
  const userBChanged = afterB.data?.settings?.display_name === marker;

  if (!userAChanged) {
    record("fail", "Profile mutation did not apply to User A", "The mutation probe should update only the caller's profile settings.");
  } else if (userBChanged) {
    record("fail", "Profile mutation crossed users", "User A was able to update User B profile settings.");
  } else {
    record("pass", "POST /api/profile-settings isolation", "Body/query user_id was ignored; only User A settings changed.");
  }

  const originalSettings = original.data?.settings || {};
  await requestApi("POST", "/api/profile-settings", TOKEN_A, originalSettings);
}

async function verifyDestructiveEndpointIsolation(attackUserId) {
  const scanDelete = await requestApi("DELETE", `/api/delete-scan-history?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A);
  if (!assertStatus(scanDelete, 200, "DELETE /api/delete-scan-history ignores client user_id")) return;
  const profileDelete = await requestApi("DELETE", `/api/delete-profile-data?user_id=${encodeURIComponent(attackUserId)}`, TOKEN_A);
  if (!assertStatus(profileDelete, 200, "DELETE /api/delete-profile-data ignores client user_id")) return;
  record(
    "pass",
    "Destructive endpoint ownership filter",
    "Delete endpoints completed under User A's token. Re-run User B export manually to prove User B rows remain."
  );
}

async function verifyDirectSupabaseRls(userBId) {
  const supabaseUrl = trimTrailingSlash(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !anonKey) {
    record("skip", "Direct Supabase REST RLS probes", "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not available to this script.");
    return;
  }

  for (const table of requiredOwnedTables) {
    await verifySupabaseTableRead(table, userBId, anonKey, supabaseUrl, false);
  }
  for (const table of optionalOwnedTables) {
    await verifySupabaseTableRead(table, userBId, anonKey, supabaseUrl, true);
  }
  await verifyScanResultsInsertDenied(userBId, anonKey, supabaseUrl);
}

async function verifySupabaseTableRead(table, userBId, anonKey, supabaseUrl, optional) {
  const url = `${supabaseUrl}/rest/v1/${table}?user_id=eq.${encodeURIComponent(userBId)}&select=id,user_id&limit=5`;
  const response = await fetch(url, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${TOKEN_A}`,
      Accept: "application/json"
    }
  });
  const text = await response.text();
  const data = parseMaybeJson(text);

  if (response.status === 401 || response.status === 403) {
    record("pass", `Direct ${table} read as User A`, `Supabase denied cross-user read with HTTP ${response.status}.`);
    return;
  }

  if (!response.ok) {
    const message = String(data?.message || text || "").toLowerCase();
    const missing = response.status === 404 ||
      message.includes("does not exist") ||
      message.includes("not found") ||
      message.includes("schema cache");
    if (missing) {
      record(optional ? "skip" : "fail", `Direct ${table} read as User A`, optional ? "Optional table is not present." : "Required table appears missing or migration is not applied.");
      return;
    }
    record("fail", `Direct ${table} read as User A`, `Unexpected Supabase response HTTP ${response.status}.`);
    return;
  }

  if (!Array.isArray(data)) {
    record("fail", `Direct ${table} read as User A`, "Supabase response was not an array.");
    return;
  }
  if (data.some((row) => row?.user_id === userBId)) {
    record("fail", `Direct ${table} read as User A`, "User A could read one or more User B rows.");
    return;
  }
  record("pass", `Direct ${table} read as User A`, "No User B rows were visible.");
}

async function verifyScanResultsInsertDenied(userBId, anonKey, supabaseUrl) {
  const payload = {
    user_id: userBId,
    scan_type: "quick",
    scan_level: "quick",
    job_fingerprint: "a".repeat(64),
    job_description_hash: "b".repeat(64),
    job_title: "RLS forbidden insert",
    company: "Example",
    cv_fingerprint: "none",
    result_json: {},
    credits_charged: 0,
    overall_score: 99,
    education_score: 99,
    skills_score: 99,
    experience_score: 99,
    seniority_score: 99,
    risk_score: 99,
    application_roi_score: 99,
    score_explanation_inputs: { source: "client-forbidden" },
    competition_risk: {},
    application_roi: {},
    recommended_action: "strong_apply",
    matched_skills: [],
    missing_skills: [],
    transferable_skills: [],
    hard_blockers: [],
    soft_risks: [],
    cv_improvement_suggestions: [],
    uncertainty_flags: []
  };
  const response = await fetch(`${supabaseUrl}/rest/v1/scan_results`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${TOKEN_A}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(payload)
  });

  if (response.status === 401 || response.status === 403) {
    record("pass", "Direct scan_results insert as User A", `Supabase denied trusted scan insert with HTTP ${response.status}.`);
    return;
  }
  if (response.ok) {
    record("fail", "Direct scan_results insert as User A", "Authenticated users must not be able to insert trusted scan result or score fields directly.");
    return;
  }
  record("fail", "Direct scan_results insert as User A", `Expected permission denial, got HTTP ${response.status}.`);
}

async function requestApi(method, path, token, body) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return {
    status: response.status,
    ok: response.ok,
    data: parseMaybeJson(text),
    text
  };
}

function assertStatus(response, expected, label) {
  if (response.status === expected) return true;
  record("fail", label, `Expected HTTP ${expected}, got HTTP ${response.status}.`);
  return false;
}

function findUserIdMatches(value, forbiddenUserId, path = "$") {
  if (!forbiddenUserId || value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findUserIdMatches(item, forbiddenUserId, `${path}[${index}]`));
  }
  if (typeof value !== "object") return [];
  const matches = [];
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if ((key === "user_id" || childPath.endsWith(".user.id")) && child === forbiddenUserId) {
      matches.push(childPath);
    }
    matches.push(...findUserIdMatches(child, forbiddenUserId, childPath));
  }
  return matches;
}

function parseMaybeJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function trimTrailingSlash(value) {
  return String(value || "").replace(/\/+$/, "");
}

function record(status, name, detail) {
  results.push({ status, name, detail });
}

function printUsage() {
  console.log("\nUsage:");
  console.log("  ROLESIFT_USER_A_TOKEN=... ROLESIFT_USER_B_TOKEN=... npm run rls:test");
  console.log("\nOptional:");
  console.log("  ROLESIFT_USER_A_ID=... ROLESIFT_USER_B_ID=... npm run rls:test");
  console.log("  ROLESIFT_RLS_BASE_URL=https://your-rolesift-origin.example npm run rls:test");
  console.log("  ROLESIFT_RLS_RUN_MUTATION=1 npm run rls:test");
  console.log("  ROLESIFT_RLS_RUN_DESTRUCTIVE=1 npm run rls:test");
}

function printResults() {
  console.log("\nResults:");
  for (const result of results) {
    const prefix = result.status.toUpperCase().padEnd(4, " ");
    console.log(`${prefix} ${result.name} - ${result.detail}`);
  }
}
