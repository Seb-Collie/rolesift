#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { normalizeInviteCode, isValidInviteCodeFormat } = require("../api/invite-codes");

loadEnvLocal();

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const input = validateInput(args);
  const config = readSupabaseConfig();

  await createInviteCode(config, input);
  console.log("Invite code created.");
  console.log(`Code: ${input.code}`);
  console.log(`Credits granted: ${input.credits}`);
  console.log(`Max redemptions: ${input.maxRedemptions}`);
  console.log(`Expires at: ${input.expiresAt || "never"}`);
  console.log(`Reason: ${input.reason}`);
  console.log(`Campaign: ${input.campaign || "none"}`);
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const part = argv[index];
    if (!part.startsWith("--")) continue;
    const key = part.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
      continue;
    }
    args[key] = next;
    index += 1;
  }
  return args;
}

function validateInput(args) {
  const code = normalizeInviteCode(args.code);
  const credits = positiveInteger(args.credits, "credits");
  const maxRedemptions = positiveInteger(args["max-redemptions"] || args.maxRedemptions, "max-redemptions");
  const reason = cleanText(args.reason || "invite_code_grant", 80);
  const campaign = cleanText(args.campaign || args.batch || "", 80);
  const expiresAt = normalizeExpiry(args["expires-at"] || args.expiresAt || "");

  if (!code) throw usageError("--code is required.");
  if (!isValidInviteCodeFormat(code)) {
    throw usageError("Code must be 3-64 characters and use only letters, numbers, underscores, or hyphens.");
  }
  if (!reason) throw usageError("--reason is required.");

  return { code, credits, maxRedemptions, expiresAt, reason, campaign };
}

function positiveInteger(value, label) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric <= 0) throw usageError(`--${label} must be a positive integer.`);
  if (numeric > 100000) throw usageError(`--${label} is too large.`);
  return numeric;
}

function normalizeExpiry(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) throw usageError("--expires-at must be a valid date or ISO timestamp.");
  return date.toISOString();
}

function cleanText(value, maxLength) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function readSupabaseConfig() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the local/server environment.");
  }
  return { url, serviceRoleKey };
}

async function createInviteCode(config, input) {
  const response = await fetch(`${config.url}/rest/v1/invite_codes`, {
    method: "POST",
    headers: {
      "apikey": config.serviceRoleKey,
      "Authorization": `Bearer ${config.serviceRoleKey}`,
      "Accept": "application/json",
      "Content-Type": "application/json",
      "Prefer": "return=minimal"
    },
    body: JSON.stringify({
      code: input.code,
      credits_granted: input.credits,
      max_redemptions: input.maxRedemptions,
      expires_at: input.expiresAt,
      is_active: true,
      reason: input.reason,
      campaign: input.campaign || null
    })
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (response.status === 409 || data?.code === "23505") {
    throw new Error(`Invite code ${input.code} already exists.`);
  }
  if (!response.ok) {
    throw new Error(safeDatabaseError(data));
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Could not create invite code.";
  return data.message || data.hint || "Could not create invite code.";
}

function usageError(message) {
  const error = new Error(`${message}\nUsage: npm run code:create -- --code BETA75 --credits 75 --max-redemptions 20 --expires-at 2026-06-01 --reason beta_signup_grant --campaign beta_may_2026`);
  error.isUsage = true;
  return error;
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
  console.error(error.message || "Could not create invite code.");
  process.exitCode = 1;
});
