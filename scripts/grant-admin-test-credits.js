const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_ADMIN_TEST_CREDIT_AMOUNT = 1000;
const MAX_ADMIN_TEST_CREDIT_AMOUNT = 1000;
const ADMIN_TEST_CREDIT_EVENT = "admin_test_credit_grant";
const ADMIN_TEST_CREDIT_SOURCE = "admin_test";
const ADMIN_TEST_CREDIT_REQUEST_ID = "admin_test_credit_grant_v1";

loadEnvLocal();

async function main() {
  const adminTestCreditEmail = String(process.env.ADMIN_TEST_CREDIT_EMAIL || "").trim().toLowerCase();
  if (!adminTestCreditEmail) {
    throw new Error("Set ADMIN_TEST_CREDIT_EMAIL before granting admin test credits.");
  }
  const adminTestCreditAmount = readAdminTestCreditAmount();
  const config = readSupabaseConfig();
  const profile = await getProfileByEmail(config, adminTestCreditEmail);
  if (!profile?.user_id) {
    throw new Error("Admin profile was not found. Log in once as the admin account so public.profiles is created, then rerun this script.");
  }

  const existingGrant = await findExistingGrant(config, profile.user_id);
  if (existingGrant) {
    console.log(`Admin test credits already granted (${Number(existingGrant.credits_delta || adminTestCreditAmount)} credits).`);
    return;
  }

  const inserted = await insertGrant(config, profile.user_id, adminTestCreditAmount);
  if (!inserted) {
    const concurrentGrant = await findExistingGrant(config, profile.user_id);
    if (!concurrentGrant) throw new Error("Admin test credit grant could not be confirmed.");
    console.log(`Admin test credits already granted (${Number(concurrentGrant.credits_delta || adminTestCreditAmount)} credits).`);
    return;
  }
  console.log(`Granted ${adminTestCreditAmount} admin test credits.`);
}

function readAdminTestCreditAmount() {
  const raw = String(process.env.ADMIN_TEST_CREDIT_AMOUNT || "").trim();
  if (!raw) return DEFAULT_ADMIN_TEST_CREDIT_AMOUNT;
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_ADMIN_TEST_CREDIT_AMOUNT) {
    throw new Error(`ADMIN_TEST_CREDIT_AMOUNT must be an integer from 1 to ${MAX_ADMIN_TEST_CREDIT_AMOUNT}.`);
  }
  return amount;
}

function readSupabaseConfig() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the server environment.");
  }
  return { url, serviceRoleKey };
}

async function getProfileByEmail(config, email) {
  const rows = await supabaseServiceRest(config, `profiles?email=eq.${encodeURIComponent(email)}&select=user_id,email&limit=1`);
  return rows[0] || null;
}

async function findExistingGrant(config, userId) {
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: `eq.${ADMIN_TEST_CREDIT_EVENT}`,
    source: `eq.${ADMIN_TEST_CREDIT_SOURCE}`,
    select: "id,credits_delta,created_at",
    limit: "1"
  });
  const rows = await supabaseServiceRest(config, `scan_credit_events?${query.toString()}`);
  return rows[0] || null;
}

async function insertGrant(config, userId, creditAmount) {
  const rows = await supabaseServiceRest(config, "scan_credit_events", {
    method: "POST",
    prefer: "resolution=ignore-duplicates,return=representation",
    body: {
      user_id: userId,
      event_type: ADMIN_TEST_CREDIT_EVENT,
      scan_type: null,
      credits_delta: creditAmount,
      scan_result_id: null,
      source: ADMIN_TEST_CREDIT_SOURCE,
      request_id: ADMIN_TEST_CREDIT_REQUEST_ID
    }
  });
  return rows[0] || null;
}

async function supabaseServiceRest(config, restPath, options = {}) {
  const headers = {
    "apikey": config.serviceRoleKey,
    "Authorization": `Bearer ${config.serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${config.url}/rest/v1/${restPath}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(safeDatabaseError(data));
  }
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return [data];
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Supabase request failed.";
  return data.message || data.hint || "Supabase request failed.";
}

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  try {
    require("dotenv").config({ path: envPath, override: false });
  } catch {
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      let trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (trimmed.startsWith("export ")) trimmed = trimmed.slice(7).trim();
      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) continue;
      const key = trimmed.slice(0, separatorIndex).trim();
      const rawValue = trimmed.slice(separatorIndex + 1).trim();
      if (!key || process.env[key]) continue;
      process.env[key] = unquoteEnvValue(rawValue);
    }
  }
}

function unquoteEnvValue(value) {
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

main().catch((error) => {
  console.error(error.message || "Could not grant admin test credits.");
  process.exitCode = 1;
});
