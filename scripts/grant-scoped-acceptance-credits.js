#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const MAX_AUTHORISED_CREDITS = 300;
const EVENT_TYPE = "admin_test_credit_grant";
const SOURCE = "release_acceptance_0_1_36";

main().catch((error) => {
  console.error(error.message || "Scoped acceptance credit grant failed.");
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const envPath = path.resolve(args.env || ".env.local");
  loadEnv(envPath);

  const amount = positiveInteger(args.amount, "amount");
  if (amount > MAX_AUTHORISED_CREDITS) {
    throw new Error(`--amount cannot exceed the authorised ${MAX_AUTHORISED_CREDITS}-credit cap.`);
  }

  const expectedProjectRef = cleanProjectRef(args["expected-project-ref"] || args.expectedProjectRef);
  const userId = cleanUuid(args["user-id"] || args.userId);
  const email = cleanEmail(args.email);
  if (!expectedProjectRef || !userId || !email) {
    throw usageError("--expected-project-ref, --user-id, --email, and --amount are required.");
  }
  if (!/\+rolesift-(?:test|acceptance)-/i.test(email)) {
    throw new Error("Refusing to grant acceptance credits to an email that is not visibly test-scoped.");
  }

  const config = readConfig();
  const actualProjectRef = projectRefFromUrl(config.url);
  if (actualProjectRef !== expectedProjectRef) {
    throw new Error(`Supabase project guard failed: expected ${expectedProjectRef}, received ${actualProjectRef || "unknown"}.`);
  }

  const profile = await readExactProfile(config, userId, email);
  if (!profile) {
    throw new Error("The exact acceptance user UUID/email pair was not found; no credits were changed.");
  }

  const existing = await readExistingGrant(config, userId);
  if (existing) {
    console.log(JSON.stringify({
      ok: true,
      alreadyGranted: true,
      projectRef: actualProjectRef,
      userId,
      creditsGranted: Number(existing.credits_delta || 0),
      source: SOURCE
    }, null, 2));
    return;
  }

  const inserted = await insertGrant(config, userId, amount);
  console.log(JSON.stringify({
    ok: true,
    alreadyGranted: false,
    projectRef: actualProjectRef,
    userId,
    creditsGranted: amount,
    eventId: inserted?.id || "",
    source: SOURCE
  }, null, 2));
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

function loadEnv(envPath) {
  if (!fs.existsSync(envPath)) throw new Error(`Environment file not found: ${envPath}`);
  require("dotenv").config({ path: envPath, override: false });
}

function readConfig() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) throw new Error("Missing Supabase URL or service-role credential.");
  return { url, serviceRoleKey };
}

function projectRefFromUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    const match = hostname.match(/^([a-z0-9]{20})\.supabase\.co$/);
    return match?.[1] || "";
  } catch {
    return "";
  }
}

async function readExactProfile(config, userId, email) {
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    email: `eq.${email}`,
    select: "user_id,email",
    limit: "1"
  });
  const rows = await serviceRest(config, `profiles?${query.toString()}`);
  const profile = rows[0] || null;
  return profile && cleanUuid(profile.user_id) === userId && cleanEmail(profile.email) === email ? profile : null;
}

async function readExistingGrant(config, userId) {
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: `eq.${EVENT_TYPE}`,
    source: `eq.${SOURCE}`,
    select: "id,credits_delta,created_at",
    limit: "1"
  });
  const rows = await serviceRest(config, `scan_credit_events?${query.toString()}`);
  return rows[0] || null;
}

async function insertGrant(config, userId, amount) {
  const rows = await serviceRest(config, "scan_credit_events", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: userId,
      event_type: EVENT_TYPE,
      scan_type: null,
      credits_delta: amount,
      scan_result_id: null,
      source: SOURCE
    }
  });
  return rows[0] || null;
}

async function serviceRest(config, restPath, options = {}) {
  const headers = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    Accept: "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;
  const response = await fetch(`${config.url}/rest/v1/${restPath}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) throw new Error(safeDatabaseError(data, response.status));
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data, status) {
  const message = data && typeof data === "object" ? data.message || data.hint || "" : "";
  return `Supabase request failed (${status})${message ? `: ${String(message).slice(0, 240)}` : "."}`;
}

function cleanUuid(value) {
  const text = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)
    ? text.toLowerCase()
    : "";
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase().slice(0, 254);
}

function cleanProjectRef(value) {
  const text = String(value || "").trim().toLowerCase();
  return /^[a-z0-9]{20}$/.test(text) ? text : "";
}

function positiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw usageError(`--${label} must be a positive integer.`);
  return number;
}

function usageError(message) {
  return new Error(`${message}\nUsage: node scripts/grant-scoped-acceptance-credits.js --env .env.local --expected-project-ref <ref> --user-id <uuid> --email <test-email> --amount 300`);
}

