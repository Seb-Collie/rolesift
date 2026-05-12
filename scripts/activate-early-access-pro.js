const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_TRIAL_DAYS = 7;
const DEFAULT_ACTIVATED_BY = "manual_beta_script";

loadEnvLocal();

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.email && !args.userId)) {
    printUsage();
    process.exitCode = args.help ? 0 : 1;
    return;
  }

  const config = readSupabaseConfig();

  const profile = args.userId
    ? await getProfileByUserId(config, args.userId)
    : await getProfileByEmail(config, args.email);

  const userId = cleanUuid(args.userId || profile?.user_id);
  if (!userId) {
    throw new Error("User was not found. Ask the user to sign in once so their profile row exists, or pass --user-id.");
  }

  if (args.revoke) {
    await revokeBeta(config, userId);
    await recordUsageEvent(config, userId, "beta_trial_revoked");
    console.log(`Revoked Early Access Pro for ${safeIdentifier(args.email || userId)}.`);
    return;
  }

  const days = positiveInteger(args.days, DEFAULT_TRIAL_DAYS);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  await activateBeta(config, {
    userId,
    email: cleanEmail(args.email || profile?.email || ""),
    startedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    activatedBy: cleanText(args.activatedBy || DEFAULT_ACTIVATED_BY),
    notes: cleanText(args.notes || "")
  });
  await recordUsageEvent(config, userId, "beta_trial_activated");
  console.log(`Activated Early Access Pro for ${safeIdentifier(args.email || userId)} until ${expiresAt.toISOString()}.`);
}

function parseArgs(values) {
  const args = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === "--help" || value === "-h") args.help = true;
    else if (value === "--email") args.email = values[++index] || "";
    else if (value === "--user-id") args.userId = values[++index] || "";
    else if (value === "--days") args.days = values[++index] || "";
    else if (value === "--activated-by") args.activatedBy = values[++index] || "";
    else if (value === "--notes") args.notes = values[++index] || "";
    else if (value === "--revoke") args.revoke = true;
  }
  return args;
}

function printUsage() {
  console.log([
    "Usage:",
    "  node scripts/activate-early-access-pro.js --email user@example.com",
    "  node scripts/activate-early-access-pro.js --user-id <uuid>",
    "  node scripts/activate-early-access-pro.js --email user@example.com --days 7",
    "  node scripts/activate-early-access-pro.js --email user@example.com --revoke"
  ].join("\n"));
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
  const clean = cleanEmail(email);
  if (!clean) return null;
  const rows = await supabaseServiceRest(config, `profiles?email=eq.${encodeURIComponent(clean)}&select=user_id,email&limit=1`);
  return rows[0] || null;
}

async function getProfileByUserId(config, userId) {
  const clean = cleanUuid(userId);
  if (!clean) return null;
  const rows = await supabaseServiceRest(config, `profiles?user_id=eq.${encodeURIComponent(clean)}&select=user_id,email&limit=1`);
  return rows[0] || null;
}

async function activateBeta(config, trial) {
  await supabaseServiceRest(config, "beta_trials?on_conflict=user_id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: {
      user_id: trial.userId,
      email: trial.email || null,
      status: "active",
      started_at: trial.startedAt,
      expires_at: trial.expiresAt,
      activated_by: trial.activatedBy,
      notes: trial.notes || null
    }
  });
}

async function revokeBeta(config, userId) {
  await supabaseServiceRest(config, `beta_trials?user_id=eq.${encodeURIComponent(userId)}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: {
      status: "revoked",
      expires_at: new Date().toISOString()
    }
  });
}

async function recordUsageEvent(config, userId, eventType) {
  try {
    await supabaseServiceRest(config, "usage_events", {
      method: "POST",
      prefer: "return=minimal",
      body: {
        user_id: userId,
        event_type: eventType,
        scan_id: null
      }
    });
  } catch {
    // Access activation must not fail just because legacy analytics is unavailable.
  }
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
  if (!response.ok) throw new Error(safeDatabaseError(data));
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return [data];
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Supabase request failed.";
  return data.message || data.hint || "Supabase request failed.";
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase().slice(0, 254);
}

function cleanUuid(value) {
  const text = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)
    ? text
    : "";
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 500);
}

function positiveInteger(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : fallback;
}

function safeIdentifier(value) {
  return String(value || "").replace(/[^\w@.+-]/g, "").slice(0, 120);
}

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  require("dotenv").config({ path: envPath, override: false });
}

main().catch((error) => {
  console.error(error.message || "Could not update early access.");
  process.exitCode = 1;
});
