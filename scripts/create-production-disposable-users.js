#!/usr/bin/env node

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const EXPECTED_PROJECT_REF = "yukuwenauwvijvzvxcsd";
const ACCOUNT_COUNT = 3;
const CREDIT_GRANT = 50;
const RUN_ID = "production_release_acceptance_0_1_37_20260718";
const ACCESS_EXPIRES_AT = "2026-07-25T00:00:00.000Z";
const EMAILS = ["a", "b", "c"].map(
  (label) => `sebcolliedog+rolesift-production-disposable-${label}-20260718@gmail.com`
);

main().catch((error) => {
  console.error(error?.message || "Production disposable-user creation failed.");
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.live || args.confirm !== RUN_ID) {
    throw new Error(`Refusing production mutation. Pass --live --confirm ${RUN_ID}.`);
  }
  if (EMAILS.length !== ACCOUNT_COUNT || CREDIT_GRANT !== 50) {
    throw new Error("Disposable-user scope guard failed.");
  }

  loadEnv(args.envFile || ".env.local");
  const config = readConfig();
  const actualRef = projectRefFromUrl(config.url);
  if (actualRef !== EXPECTED_PROJECT_REF) {
    throw new Error(`Production target guard failed: expected ${EXPECTED_PROJECT_REF}, received ${actualRef || "unknown"}.`);
  }

  const credentialsPath = path.resolve(
    args.credentialsOut || `/private/tmp/rolesift-${RUN_ID}-credentials.json`
  );
  if (!credentialsPath.startsWith("/private/tmp/")) {
    throw new Error("Credentials output must be isolated under /private/tmp.");
  }

  const existingUsers = await listAllUsers(config);
  const storedCredentials = readStoredCredentials(credentialsPath);
  const credentials = [];
  const created = [];

  for (const email of EMAILS) {
    const storedCredential = storedCredentials.find((entry) => cleanEmail(entry.email) === email) || null;
    let password = storedCredential?.password || "";
    let user = existingUsers.find((candidate) => cleanEmail(candidate.email) === email) || null;
    if (user && !isThisRunDisposable(user)) {
      throw new Error(`Refusing to reuse an account not marked for this acceptance run: ${email}.`);
    }
    if (user) {
      if (!password) {
        if (!args.rotateExistingPasswords) {
          throw new Error(`Credential recovery is unavailable for existing disposable account ${email}; pass --rotate-existing-passwords only when session invalidation is intended.`);
        }
        password = generatePassword();
        user = await updateUser(config, user.id, email, password);
      }
    } else {
      password = generatePassword();
      user = await createUser(config, email, password);
    }

    await ensureProfile(config, user.id, email);
    await ensureBetaAccess(config, email);
    const grant = await ensureGrant(config, user.id);
    const balance = await readBalance(config, user.id);
    if (Number(balance.grant_credits_remaining) !== CREDIT_GRANT) {
      throw new Error(`Grant balance verification failed for ${email}.`);
    }

    credentials.push({
      userId: user.id,
      email,
      password,
      runId: RUN_ID,
      createdAt: user.created_at || new Date().toISOString()
    });
    created.push({
      userId: user.id,
      email,
      grantEventId: grant.id,
      grantCredits: Number(grant.credits_delta),
      planCreditsRemaining: Number(balance.plan_credits_remaining || 0),
      grantCreditsRemaining: Number(balance.grant_credits_remaining || 0),
      effectiveCreditsRemaining: Number(balance.credits_remaining || 0)
    });
  }

  fs.writeFileSync(credentialsPath, `${JSON.stringify({ runId: RUN_ID, accounts: credentials }, null, 2)}\n`, {
    mode: 0o600,
    flag: "w"
  });
  fs.chmodSync(credentialsPath, 0o600);

  console.log(JSON.stringify({
    ok: true,
    projectRef: actualRef,
    runId: RUN_ID,
    accountCount: created.length,
    perAccountGrant: CREDIT_GRANT,
    credentialsPath,
    accounts: created
  }, null, 2));
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const part = argv[index];
    if (!part.startsWith("--")) continue;
    const key = part.slice(2).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function loadEnv(filename) {
  const envPath = path.resolve(filename);
  if (!fs.existsSync(envPath)) throw new Error(`Environment file not found: ${envPath}`);
  require("dotenv").config({ path: envPath, override: false });
}

function readConfig() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) throw new Error("Missing production Supabase service configuration.");
  return { url, serviceRoleKey };
}

function projectRefFromUrl(value) {
  try {
    return new URL(value).hostname.toLowerCase().match(/^([a-z0-9]{20})\.supabase\.co$/)?.[1] || "";
  } catch {
    return "";
  }
}

function generatePassword() {
  return `Rs!${crypto.randomBytes(24).toString("base64url")}7z`;
}

function readStoredCredentials(credentialsPath) {
  if (!fs.existsSync(credentialsPath)) return [];
  const stat = fs.statSync(credentialsPath);
  if ((stat.mode & 0o077) !== 0) throw new Error("Existing credential file permissions must be 0600.");
  const stored = JSON.parse(fs.readFileSync(credentialsPath, "utf8"));
  if (stored.runId !== RUN_ID || !Array.isArray(stored.accounts)) {
    throw new Error("Existing credential file does not belong to this production acceptance run.");
  }
  return stored.accounts;
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function isThisRunDisposable(user) {
  return user?.user_metadata?.rolesift_disposable === true && user?.user_metadata?.acceptance_run === RUN_ID;
}

async function listAllUsers(config) {
  const users = [];
  for (let page = 1; page <= 20; page += 1) {
    const body = await authRequest(config, `/admin/users?page=${page}&per_page=100`);
    const batch = Array.isArray(body) ? body : body?.users || [];
    users.push(...batch);
    if (batch.length < 100) return users;
  }
  throw new Error("Auth user pagination exceeded the guarded limit.");
}

async function createUser(config, email, password) {
  return authRequest(config, "/admin/users", {
    method: "POST",
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { rolesift_disposable: true, acceptance_run: RUN_ID }
    }
  });
}

async function updateUser(config, userId, email, password) {
  return authRequest(config, `/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { rolesift_disposable: true, acceptance_run: RUN_ID }
    }
  });
}

async function ensureProfile(config, userId, email) {
  const query = new URLSearchParams({ user_id: `eq.${userId}`, select: "user_id,email,plan", limit: "1" });
  const existing = await restRequest(config, `profiles?${query.toString()}`);
  if (existing[0]) {
    if (cleanEmail(existing[0].email) !== email || existing[0].plan !== "free") {
      throw new Error(`Existing disposable profile is not the expected free profile: ${email}.`);
    }
    return existing[0];
  }
  const inserted = await restRequest(config, "profiles", {
    method: "POST",
    prefer: "return=representation",
    body: { user_id: userId, email, plan: "free" }
  });
  return inserted[0];
}

async function ensureGrant(config, userId) {
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: "eq.admin_test_credit_grant",
    source: `eq.${RUN_ID}`,
    select: "id,credits_delta,created_at",
    limit: "1"
  });
  const existing = await restRequest(config, `scan_credit_events?${query.toString()}`);
  if (existing[0]) {
    if (Number(existing[0].credits_delta) !== CREDIT_GRANT) {
      throw new Error("Existing production acceptance grant has an unexpected amount.");
    }
    return existing[0];
  }
  const inserted = await restRequest(config, "scan_credit_events", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: userId,
      event_type: "admin_test_credit_grant",
      scan_type: null,
      credits_delta: CREDIT_GRANT,
      scan_result_id: null,
      source: RUN_ID
    }
  });
  return inserted[0];
}

async function ensureBetaAccess(config, email) {
  const query = new URLSearchParams({ email: `eq.${email}`, select: "id,email,approved,plan,max_level,expires_at,notes", limit: "1" });
  const existing = await restRequest(config, `beta_access?${query.toString()}`);
  const expected = {
    email,
    approved: true,
    plan: "beta",
    quick_scan_credits: 0,
    profile_match_scans_remaining: 0,
    deep_scan_credits: 0,
    max_level: 2,
    expires_at: ACCESS_EXPIRES_AT,
    notes: RUN_ID
  };
  if (!existing[0]) {
    const inserted = await restRequest(config, "beta_access", {
      method: "POST",
      prefer: "return=representation",
      body: expected
    });
    return inserted[0];
  }
  if (existing[0].notes !== RUN_ID) {
    throw new Error(`Refusing to modify beta access not owned by this acceptance run: ${email}.`);
  }
  const updated = await restRequest(config, `beta_access?email=eq.${encodeURIComponent(email)}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: expected
  });
  return updated[0];
}

async function readBalance(config, userId) {
  const rows = await restRequest(config, "rpc/get_scan_credit_balance", {
    method: "POST",
    prefer: "return=representation",
    body: {
      target_user_id: userId,
      target_plan_credits_allowed: 8,
      target_credit_window: "lifetime"
    }
  });
  return rows[0] || {};
}

async function authRequest(config, authPath, options = {}) {
  const response = await fetch(`${config.url}/auth/v1${authPath}`, {
    method: options.method || "GET",
    headers: serviceHeaders(config),
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Supabase Auth request failed (${response.status}).`);
  return body;
}

async function restRequest(config, restPath, options = {}) {
  const headers = serviceHeaders(config);
  if (options.prefer) headers.Prefer = options.prefer;
  const response = await fetch(`${config.url}/rest/v1/${restPath}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Supabase data request failed (${response.status}).`);
  return Array.isArray(body) ? body : body ? [body] : [];
}

function serviceHeaders(config) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    Accept: "application/json",
    "Content-Type": "application/json"
  };
}
