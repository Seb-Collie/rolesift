#!/usr/bin/env node

/**
 * RoleSift security system test suite.
 *
 * Single entry point covering auth, privacy, credits, CORS, rate limits, admin
 * gates, extension boundaries, database RLS contracts, and secret exposure.
 *
 * Optional live probes (set env vars before running):
 *   ROLESIFT_USER_A_TOKEN + ROLESIFT_USER_B_TOKEN  → two-user API RLS harness
 *   ROLESIFT_DISPOSABLE_DB=1 + SUPABASE_DB_URL     → local Postgres RLS negatives
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const readJson = (file) => JSON.parse(read(file));

const sections = [];
let currentSection = "setup";

const COLOR_ENABLED = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;
const COLORS = {
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  bold: "\x1b[1m",
  reset: "\x1b[0m"
};

function colorize(text, color) {
  if (!COLOR_ENABLED) return text;
  return `${COLORS[color]}${text}${COLORS.reset}`;
}

function section(name) {
  currentSection = name;
}

function test(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result.then(
        () => record("pass", name),
        (error) => {
          record("fail", name, error);
          throw error;
        }
      );
    }
    record("pass", name);
    return result;
  } catch (error) {
    record("fail", name, error);
    throw error;
  }
}

function record(status, name, error = null) {
  const entry = {
    section: currentSection,
    status,
    name,
    detail: error ? formatError(error) : ""
  };
  sections.push(entry);
  printEntry(entry);
}

function printEntry(entry) {
  const prefix = entry.status === "pass" ? "PASS" : entry.status === "skip" ? "SKIP" : "FAIL";
  const color = entry.status === "pass" ? "green" : entry.status === "skip" ? "yellow" : "red";
  const coloredPrefix = colorize(prefix, color);
  const line = `${coloredPrefix} [${entry.section}] ${entry.name}${entry.detail ? `\n       ${entry.detail}` : ""}`;
  console.log(entry.status === "fail" ? colorize(line, "red") : line);
}

function formatError(error) {
  if (!error) return "";
  if (typeof error === "string") return error;
  return error.stack || error.message || String(error);
}

function preserveEnv(keys) {
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
}

function restoreEnv(snapshot) {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function runDelegatedScript(relativePath, env = {}) {
  const scriptPath = path.join(ROOT, relativePath);
  assert.ok(fs.existsSync(scriptPath), `delegated security script exists: ${relativePath}`);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    throw new Error(`${relativePath} failed${output ? `\n${output}` : ""}`);
  }
}

async function main() {
  console.log("RoleSift security system test suite\n");

  section("client secret exposure");
  await runClientSecretExposureChecks();

  section("server-only AI and billing secrets");
  await runServerOnlySecretChecks();

  section("CORS and origin policy");
  await runCorsChecks();

  section("rate limiting");
  await runRateLimitChecks();

  section("authentication contracts");
  await runAuthenticationChecks();

  section("admin authorization");
  await runAdminAuthorizationChecks();

  section("privacy and account deletion contracts");
  await runPrivacyContractChecks();

  section("credit ledger and scan entitlement");
  await runCreditSecurityChecks();

  section("database RLS and RPC contracts");
  await runDatabaseSecurityContracts();

  section("extension message boundaries");
  await runExtensionMessageSecurityChecks();

  section("HTTP security headers");
  await runHttpSecurityHeaderChecks();

  section("CV upload hardening");
  await runCvUploadSecurityChecks();

  section("telemetry and log redaction");
  await runTelemetryRedactionChecks();

  section("AI cost and payment API abuse protection");
  await runAiAndPaymentAbuseProtectionChecks();

  section("stripe webhook hardening");
  await runStripeWebhookContracts();

  section("delegated security suites");
  await runDelegatedSecuritySuites();

  section("optional live probes");
  await runOptionalLiveProbes();

  printSummary();
}

async function runClientSecretExposureChecks() {
  const forbiddenPatterns = [
    { pattern: /\bSUPABASE_SERVICE_ROLE_KEY\b/, label: "service role env name" },
    { pattern: /\bsk_live_[A-Za-z0-9_]{12,}/, label: "Stripe live secret" },
    { pattern: /\bsk_test_[A-Za-z0-9_]{12,}/, label: "Stripe test secret" },
    { pattern: /\bsk-proj-[A-Za-z0-9_-]{20,}/, label: "OpenAI project key" },
    { pattern: /\bwhsec_[A-Za-z0-9]{16,}/, label: "Stripe webhook secret" },
    { pattern: /process\.env\.OPENAI_API_KEY/, label: "OpenAI env access" },
    { pattern: /process\.env\.SUPABASE_SERVICE_ROLE_KEY/, label: "service role env access" },
    { pattern: /api\.openai\.com\/v1\/chat\/completions/, label: "direct OpenAI HTTP call" }
  ];

  const clientRoots = ["site", "src", "preview"];
  const clientFiles = [];
  for (const rootDir of clientRoots) {
    walkFiles(path.join(ROOT, rootDir), (file) => {
      if (/\.(js|html|json)$/.test(file)) clientFiles.push(file);
    });
  }

  await test("client bundles do not reference server-only secrets", () => {
    const violations = [];
    for (const file of clientFiles) {
      const relative = path.relative(ROOT, file);
      const source = fs.readFileSync(file, "utf8");
      for (const { pattern, label } of forbiddenPatterns) {
        if (pattern.test(source)) violations.push(`${relative}: ${label}`);
      }
    }
    assert.deepEqual(violations, [], `client secret exposure found:\n${violations.join("\n")}`);
  });

  await test("health/config endpoints expose secret presence as booleans only", () => {
    const server = read("server.js");
    assert.match(server, /SUPABASE_SERVICE_ROLE_KEY:\s*Boolean\(process\.env\.SUPABASE_SERVICE_ROLE_KEY\)/);
    assert.match(server, /OPENAI_API_KEY:\s*Boolean\(process\.env\.OPENAI_API_KEY\)/);
    assert.doesNotMatch(server, /SUPABASE_SERVICE_ROLE_KEY:\s*process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
    assert.doesNotMatch(server, /OPENAI_API_KEY:\s*process\.env\.OPENAI_API_KEY/);
  });
}

async function runServerOnlySecretChecks() {
  await test("OpenAI calls stay in server-side API modules", () => {
    const serverModules = fs.readdirSync(path.join(ROOT, "api"))
      .filter((name) => name.endsWith(".js"))
      .map((name) => path.join(ROOT, "api", name));
    const openAiCallers = serverModules.filter((file) => /api\.openai\.com\/v1\//.test(fs.readFileSync(file, "utf8")));
    assert.deepEqual(
      openAiCallers.map((file) => path.relative(ROOT, file)).sort(),
      ["api/analyze-job.js", "api/generate-image.js", "api/profile-extraction-ai.js"].sort()
    );
  });

  await test("profile extraction blocks unentitled users before AI", async () => {
    runDelegatedScript("scripts/check-profile-extraction-entitlement.js");
  });
}

async function runCorsChecks() {
  const { allowedCorsOrigin } = require("../api/cors");

  await test("production rejects arbitrary extension and localhost origins", () => {
    const env = preserveEnv([
      "NODE_ENV",
      "VERCEL_ENV",
      "EXTENSION_ID",
      "ROLESIFT_EXTENSION_IDS",
      "ROLESIFT_ALLOWED_ORIGINS",
      "ROLESIFT_STRICT_EXTENSION_CORS",
      "ROLESIFT_ALLOW_LOCALHOST_CORS"
    ]);
    try {
      process.env.NODE_ENV = "production";
      process.env.EXTENSION_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      process.env.ROLESIFT_ALLOWED_ORIGINS = "https://rolesift.com,https://www.rolesift.com";
      delete process.env.ROLESIFT_ALLOW_LOCALHOST_CORS;

      assert.equal(allowedCorsOrigin("chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"), "");
      assert.equal(allowedCorsOrigin("http://localhost:4173"), "");
      assert.equal(allowedCorsOrigin("https://rolesift.com"), "https://rolesift.com");
      assert.equal(
        allowedCorsOrigin("chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
        "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      );
    } finally {
      restoreEnv(env);
    }
  });

  await test("development preserves configured localhost and extension origins", () => {
    const env = preserveEnv(["NODE_ENV", "VERCEL_ENV", "EXTENSION_ID", "ROLESIFT_ALLOWED_ORIGINS"]);
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.EXTENSION_ID = "cccccccccccccccccccccccccccccccc";
      process.env.ROLESIFT_ALLOWED_ORIGINS = "http://localhost:4173";
      assert.equal(allowedCorsOrigin("http://localhost:4173"), "http://localhost:4173");
      assert.equal(
        allowedCorsOrigin("chrome-extension://cccccccccccccccccccccccccccccccc"),
        "chrome-extension://cccccccccccccccccccccccccccccccc"
      );
    } finally {
      restoreEnv(env);
    }
  });
}

async function runRateLimitChecks() {
  const { checkRateLimit } = require("../api/rate-limit");

  await test("memory rate limiter enforces per-namespace ceilings", async () => {
    const env = preserveEnv(["ROLESIFT_RATE_LIMIT_STORE"]);
    try {
      process.env.ROLESIFT_RATE_LIMIT_STORE = "memory";
      const req = { headers: { "x-real-ip": "203.0.113.10" } };
      const options = { namespace: "security-suite:test", windowMs: 60_000, max: 3, store: "memory", key: "probe-key" };

      const first = await checkRateLimit(req, options);
      const second = await checkRateLimit(req, options);
      const third = await checkRateLimit(req, options);
      const fourth = await checkRateLimit(req, options);

      assert.equal(first.allowed, true);
      assert.equal(second.allowed, true);
      assert.equal(third.allowed, true);
      assert.equal(fourth.allowed, false);
      assert.ok(fourth.retryAfterSeconds >= 1);
    } finally {
      restoreEnv(env);
    }
  });

  await test("rate limit namespaces do not share counters", async () => {
    const env = preserveEnv(["ROLESIFT_RATE_LIMIT_STORE"]);
    try {
      process.env.ROLESIFT_RATE_LIMIT_STORE = "memory";
      const req = { headers: {} };
      const base = { windowMs: 60_000, max: 1, store: "memory", key: "same-key" };
      const blocked = await checkRateLimit(req, { ...base, namespace: "security-suite:a" });
      const allowed = await checkRateLimit(req, { ...base, namespace: "security-suite:b" });
      assert.equal(blocked.allowed, true);
      const blockedAgain = await checkRateLimit(req, { ...base, namespace: "security-suite:a" });
      assert.equal(blockedAgain.allowed, false);
      assert.equal(allowed.allowed, true);
    } finally {
      restoreEnv(env);
    }
  });
}

async function runAuthenticationChecks() {
  await test("missing bearer token is rejected before backend lookup", async () => {
    const { requireSupabaseUser } = require("../api/supabase-auth");
    await assert.rejects(
      () => requireSupabaseUser({ headers: {} }),
      (error) => error.statusCode === 401
    );
  });

  await test("site auth broker handles password updates without direct Supabase user API", () => {
    runDelegatedScript("scripts/check-site-auth-flow.js");
  });

  await test("auth requests fail closed on bounded timeouts", () => {
    runDelegatedScript("scripts/check-auth-timeouts.js");
  });
}

async function runAdminAuthorizationChecks() {
  const admin = require("../api/admin-validation");

  await test("admin test credit amount is bounded", () => {
    const env = preserveEnv(["ADMIN_TEST_CREDIT_EMAIL", "ADMIN_TEST_CREDIT_AMOUNT"]);
    try {
      delete process.env.ADMIN_TEST_CREDIT_EMAIL;
      assert.equal(admin.adminTestCreditEmail(), "", "test-credit target should be unconfigured by default");
      process.env.ADMIN_TEST_CREDIT_EMAIL = "security-suite@example.test";
      assert.equal(admin.adminTestCreditEmail(), "security-suite@example.test");
      process.env.ADMIN_TEST_CREDIT_AMOUNT = "250";
      assert.equal(admin.adminTestCreditAmount(), 250);
      process.env.ADMIN_TEST_CREDIT_AMOUNT = "1001";
      assert.throws(() => admin.adminTestCreditAmount(), /integer from 1 to 1000/);
      process.env.ADMIN_TEST_CREDIT_AMOUNT = "0";
      assert.throws(() => admin.adminTestCreditAmount(), /integer from 1 to 1000/);
    } finally {
      restoreEnv(env);
    }
  });

  await test("admin access denies by default and ignores profile roles", async () => {
    const env = preserveEnv([
      "ADMIN_EMAILS",
      "ADMIN_USER_IDS"
    ]);
    const previousFetch = global.fetch;
    const adminPath = require.resolve("../api/admin-validation");
    delete require.cache[adminPath];
    try {
      delete process.env.ADMIN_EMAILS;
      delete process.env.ADMIN_USER_IDS;
      global.fetch = async () => { throw new Error("admin authorization must not read profiles.role"); };
      const adminModule = require("../api/admin-validation");
      const auth = await adminModule.getAdminAuthorization({
        id: "11111111-1111-4111-8111-111111111111",
        email: "student@example.test",
        role: "admin"
      });
      assert.equal(auth.allowed, false);
      const source = read("api/admin-validation.js");
      const grantScript = read("scripts/grant-admin-test-credits.js");
      const envExample = read(".env.example");
      assert.doesNotMatch(source, /profiles\.role|readAdminProfile|DEFAULT_ADMIN_EMAILS|DEFAULT_ADMIN_TEST_CREDIT_EMAIL/);
      assert.doesNotMatch(source, /@gmail\.com/i, "admin validation should not compile personal email defaults");
      assert.doesNotMatch(grantScript, /@gmail\.com/i, "admin credit tooling should not compile a personal target email");
      assert.match(grantScript, /process\.env\.ADMIN_TEST_CREDIT_EMAIL/, "admin credit tooling should require an explicit target email");
      assert.match(envExample, /^ADMIN_USER_IDS=$/m, "server configuration should document immutable admin user IDs");
      assert.match(envExample, /^ADMIN_TEST_CREDIT_EMAIL=$/m, "server configuration should document the explicit test-credit target");
    } finally {
      global.fetch = previousFetch;
      restoreEnv(env);
      delete require.cache[adminPath];
    }
  });

  await test("configured admin email is authorized", async () => {
    const env = preserveEnv(["ADMIN_EMAILS", "ADMIN_USER_IDS"]);
    const adminPath = require.resolve("../api/admin-validation");
    delete require.cache[adminPath];
    try {
      process.env.ADMIN_EMAILS = "owner@rolesift.test";
      delete process.env.ADMIN_USER_IDS;
      const adminModule = require("../api/admin-validation");
      const auth = await adminModule.getAdminAuthorization({ id: "admin-1", email: "owner@rolesift.test" });
      assert.equal(auth.allowed, true);
    } finally {
      restoreEnv(env);
      delete require.cache[adminPath];
    }
  });

  await test("configured immutable admin user ID is authorized", async () => {
    const env = preserveEnv(["ADMIN_EMAILS", "ADMIN_USER_IDS"]);
    const adminPath = require.resolve("../api/admin-validation");
    delete require.cache[adminPath];
    try {
      delete process.env.ADMIN_EMAILS;
      process.env.ADMIN_USER_IDS = "22222222-2222-4222-8222-222222222222";
      const adminModule = require("../api/admin-validation");
      const auth = await adminModule.getAdminAuthorization({
        id: "22222222-2222-4222-8222-222222222222",
        email: "renamed-admin@example.test"
      });
      assert.equal(auth.allowed, true);
      assert.equal(auth.method, "ADMIN_USER_IDS");
    } finally {
      restoreEnv(env);
      delete require.cache[adminPath];
    }
  });
}

async function runPrivacyContractChecks() {
  await test("privacy controls require password reauth and typed DELETE confirmation", () => {
    const privacy = read("api/privacy-controls.js");
    const app = read("site/app.js");
    assert.match(privacy, /await verifySupabasePassword\(user,/);
    assert.match(privacy, /body\.confirmation !== "DELETE"/);
    assert.match(app, /requestPrivacyControl\(token, "\/api\/delete-account", "DELETE"/);
    assert.match(app, /Type DELETE to continue/);
  });

  await test("account deletion state machine is durable and service-role gated", () => {
    runDelegatedScript("scripts/check-account-deletion-state-machine.js");
  });

  await test("privacy export and write broker contracts hold", () => {
    runDelegatedScript("scripts/check-security-data-controls.js");
  });
}

async function runCreditSecurityChecks() {
  await test("scan credit costs are canonical and server enforced", () => {
    runDelegatedScript("scripts/check-scan-credit-costs.js");
  });

  await test("analyze-job derives allowance server-side and ignores client billing fields", () => {
    const analyze = read("api/analyze-job.js");
    assert.match(analyze, /canRunScan\(/);
    assert.match(analyze, /reserveScanCredits\(/);
    assert.match(analyze, /getAuthenticatedUser\(req\)/);
    assert.doesNotMatch(analyze, /body\.plan\b/);
    assert.doesNotMatch(analyze, /body\.plan_tier\b/);
    assert.doesNotMatch(analyze, /body\.credits_remaining\b/);
    assert.doesNotMatch(analyze, /body\.creditCost\b/);
    assert.doesNotMatch(analyze, /body\.creditsAllowed\b/);
  });

  await test("one-time credit grants cannot repeat silently", () => {
    runDelegatedScript("scripts/check-one-time-credit-grant-recurrence.js");
  });

  await test("invite code redemption stays service-role mediated", () => {
    runDelegatedScript("scripts/check-invite-codes.js");
  });
}

async function runDatabaseSecurityContracts() {
  await test("sensitive tables revoke authenticated writes", () => {
    const migration = read("supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql");
    for (const table of [
      "profiles",
      "cvs",
      "job_scans",
      "job_fit_profiles",
      "usage_events",
      "consent_records",
      "scan_validation_events",
      "beta_feedback"
    ]) {
      assert.match(migration, new RegExp(`revoke insert, update on public\\.${table} from authenticated`));
    }
  });

  await test("scan credit ledger and subscriptions are not client writable", () => {
    const migration = read("supabase/migrations/20260510120000_revoke_sensitive_authenticated_write_grants.sql");
    for (const table of ["scan_credit_events", "subscriptions", "beta_access", "beta_trials"]) {
      assert.match(migration, new RegExp(`revoke insert, update, delete, truncate on public\\.${table} from authenticated`));
    }
    const planLock = read("supabase/migrations/20260508030000_lock_profile_plan_client_writes.sql");
    assert.match(planLock, /revoke insert, update on public\.profiles from authenticated/);
  });

  await test("credit RPC callers use canonical service-role paths only", () => {
    runDelegatedScript("scripts/check-rpc-callers.js");
  });

  await test("atomic scan settlement and reservation recovery remain service-role executable", () => {
    runDelegatedScript("scripts/check-launch-safety.js");
  });
}

async function runExtensionMessageSecurityChecks() {
  const runtimeId = "abcdefghijklmnopabcdefghijklmnop";
  const sandbox = { self: { chrome: { runtime: { id: runtimeId } } }, URL };
  vm.runInNewContext(read("src/lib/domainPolicy.js"), sandbox, { filename: "domainPolicy.js" });
  vm.runInNewContext(read("src/background/messageSecurity.js"), sandbox, { filename: "messageSecurity.js" });
  const security = sandbox.self.RoleSiftMessageSecurity;
  assert.ok(security, "message security helper should load");

  await test("popup cannot invoke privileged background handlers", () => {
    const popupSender = {
      id: runtimeId,
      url: `chrome-extension://${runtimeId}/src/popup/popup.html`
    };
    const denied = security.authorizeMessage({ type: "SAVE_PROFILE" }, popupSender, { runtimeId });
    assert.equal(denied.ok, false);
    assert.equal(denied.response.code, "MESSAGE_NOT_ALLOWED");
  });

  await test("external extension origins are rejected", () => {
    const externalSender = {
      id: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      url: "chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/src/popup/popup.html"
    };
    const denied = security.authorizeMessage({ type: "GET_BOOTSTRAP" }, externalSender, { runtimeId });
    assert.equal(denied.ok, false);
    assert.equal(denied.context.kind, "external");
  });

  await test("site bridge cannot invoke profile or backend configuration writes", () => {
    const bridgeSender = {
      tab: { id: 42 },
      url: "https://rolesift.com/site/dashboard.html"
    };
    for (const type of ["SAVE_PROFILE", "SET_BACKEND_URL", "RESET_LOCAL_DATA"]) {
      const denied = security.authorizeMessage({ type }, bridgeSender, { runtimeId });
      assert.equal(denied.ok, false, `${type} should be denied from site bridge`);
      assert.equal(denied.response.code, "MESSAGE_NOT_ALLOWED");
    }
  });

  await test("full extension message boundary suite passes", () => {
    runDelegatedScript("scripts/check-extension-message-boundaries.js");
  });
}

async function runHttpSecurityHeaderChecks() {
  await test("Vercel routes ship hardened security headers", () => {
    const config = readJson("vercel.json");
    const rule = config.routes.find((route) => route.src === "/(.*)" && route.continue === true);
    assert.ok(rule, "global continuing route with security headers is required");
    for (const key of [
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Permissions-Policy",
      "Content-Security-Policy"
    ]) {
      assert.ok(rule.headers?.[key], `missing ${key}`);
    }
    const csp = rule.headers["Content-Security-Policy"];
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /'unsafe-inline'/);
  });
}

async function runCvUploadSecurityChecks() {
  const { extractTextFromCvFile, MAX_CV_UPLOAD_BYTES, SUPPORTED_CV_FILE_TYPES } = require("../api/cv-file-text");

  await test("CV uploads over the size ceiling are rejected before parsing", async () => {
    const oversized = Buffer.alloc(MAX_CV_UPLOAD_BYTES + 1, 65).toString("base64");
    await assert.rejects(
      () => extractTextFromCvFile({ name: "cv.txt", type: "text/plain", data_base64: oversized }),
      (error) => error.code === "CV_FILE_TOO_LARGE" && error.statusCode === 413
    );
  });

  await test("CV uploads outside the supported file types are rejected", async () => {
    assert.ok(SUPPORTED_CV_FILE_TYPES.includes(".pdf"), "sanity check: pdf should be a supported type");
    const payload = Buffer.from("#!/bin/sh\necho pwned").toString("base64");
    await assert.rejects(
      () => extractTextFromCvFile({ name: "cv.sh", type: "application/x-sh", data_base64: payload }),
      (error) => error.code === "UNSUPPORTED_CV_FILE_TYPE" && error.statusCode === 415
    );
  });

  await test("CV uploads with malformed base64 payloads are rejected, not silently truncated", async () => {
    await assert.rejects(
      () => extractTextFromCvFile({ name: "cv.txt", type: "text/plain", data_base64: "not-valid-base64-!!!<script>" }),
      (error) => error.code === "CV_FILE_INVALID" && error.statusCode === 400
    );
  });

  await test("empty CV uploads are rejected rather than processed as zero-byte files", async () => {
    await assert.rejects(
      () => extractTextFromCvFile({ name: "cv.txt", type: "text/plain", data_base64: "" }),
      (error) => error.code === "CV_FILE_EMPTY" && error.statusCode === 400
    );
  });
}

async function runTelemetryRedactionChecks() {
  const { sanitizeMetadata } = require("../api/monitoring");

  await test("operational error metadata strips sensitive keys before logging or persistence", () => {
    const sanitized = sanitizeMetadata({
      authorization: "Bearer secret-token",
      cookie: "session=abc123",
      password: "hunter2",
      stripe_signature: "t=1,v1=deadbeef",
      cv_text: "full CV contents that must never be logged",
      email: "student@example.test",
      requestPath: "/api/analyze-job",
      scanType: "deep"
    });
    for (const sensitiveKey of ["authorization", "cookie", "password", "stripe_signature", "cv_text", "email"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(sanitized, sensitiveKey), false, `${sensitiveKey} should be stripped`);
    }
    assert.equal(sanitized.requestPath, "/api/analyze-job");
    assert.equal(sanitized.scanType, "deep");
  });

  await test("operational error metadata caps array length and nesting depth to bound log size", () => {
    const hugeArray = Array.from({ length: 500 }, (_, index) => index);
    const sanitizedArray = sanitizeMetadata(hugeArray);
    assert.ok(sanitizedArray.length <= 20, "array metadata should be capped");

    let deeplyNested = "leaf";
    for (let depth = 0; depth < 10; depth += 1) deeplyNested = { child: deeplyNested };
    const sanitizedDepth = sanitizeMetadata(deeplyNested);
    assert.equal(JSON.stringify(sanitizedDepth).includes("[max_depth]"), true, "deep nesting should be truncated");
  });

  await test("operational error metadata keys strip newlines and control characters used for log injection", () => {
    const sanitized = sanitizeMetadata({ "path\nSTATUS=200 forged_line=true\r\n": "value" });
    const keys = Object.keys(sanitized);
    assert.equal(keys.length, 1);
    assert.doesNotMatch(keys[0], /[\n\r]/);
    assert.ok(keys[0].length <= 80, "metadata keys should be length-capped");
  });
}

async function runAiAndPaymentAbuseProtectionChecks() {
  const { checkRateLimit } = require("../api/rate-limit");
  const analyzeJobSource = read("api/analyze-job.js");
  const generateImageSource = read("api/generate-image.js");
  const checkoutSource = read("api/create-checkout-session.js");
  const billingPortalSource = read("api/create-billing-portal-session.js");

  await test("job-scan analysis caps job description length sent to OpenAI to bound token cost per request", () => {
    const { MAX_PROMPT_JOB_DESCRIPTION_CHARS } = require("../api/analyze-job");
    assert.equal(typeof MAX_PROMPT_JOB_DESCRIPTION_CHARS, "object");
    const scanTypes = Object.keys(MAX_PROMPT_JOB_DESCRIPTION_CHARS);
    assert.ok(scanTypes.length > 0, "expected per-scan-type prompt caps");
    for (const scanType of scanTypes) {
      const cap = MAX_PROMPT_JOB_DESCRIPTION_CHARS[scanType];
      assert.equal(typeof cap, "number");
      assert.ok(cap > 0, `${scanType} prompt cap should be positive`);
      assert.ok(cap <= 30_000, `${scanType} prompt cap of ${cap} chars is too high to bound OpenAI token spend per request`);
    }
  });

  await test("job-scan analysis enforces bounded per-IP, per-anonymous, and per-user ceilings before any OpenAI call", async () => {
    const ipMax = extractRateLimitMax(analyzeJobSource, "analyze-job:ip");
    const anonMax = extractRateLimitMax(analyzeJobSource, "analyze-job:unauthenticated");
    const userMax = extractRateLimitMax(analyzeJobSource, "analyze-job:user");

    assert.ok(ipMax > 0 && ipMax <= 120, `per-IP scan ceiling (${ipMax}) should be bounded to limit OpenAI spend from one IP`);
    assert.ok(anonMax > 0 && anonMax <= 10, `unauthenticated scan ceiling (${anonMax}) should be tightly bounded`);
    assert.ok(userMax > 0 && userMax <= 60, `per-user scan ceiling (${userMax}) should be bounded`);

    // Behaviorally confirm the limiter actually stops allowing requests once the
    // tightest ceiling (unauthenticated callers) is reached, using the real config values.
    const req = { headers: { "x-real-ip": "198.51.100.77" } };
    const options = {
      namespace: "abuse-suite:analyze-job-unauth-mirror",
      windowMs: 10 * 60_000,
      max: anonMax,
      store: "memory",
      key: "abuse-suite-anon"
    };
    let allowedCount = 0;
    for (let attempt = 0; attempt < anonMax + 3; attempt += 1) {
      const result = await checkRateLimit(req, options);
      if (result.allowed) allowedCount += 1;
    }
    assert.equal(allowedCount, anonMax, "rate limiter should stop allowing scan attempts once the configured ceiling is hit");
  });

  await test("AI image generation is admin-gated, rate-limited to a small per-user ceiling, and prompt/body size bounded", () => {
    assert.match(generateImageSource, /getAdminAuthorization\(user\)/, "image generation should require admin authorization");
    assert.match(generateImageSource, /if \(!admin\.allowed\)/, "non-admins must be rejected before generating an image");

    const imageMax = extractRateLimitMax(generateImageSource, "generate-image:user");
    assert.ok(imageMax > 0 && imageMax <= 10, `per-user image generation ceiling (${imageMax}) should be tightly bounded`);

    const maxBodyMatch = generateImageSource.match(/MAX_BODY_BYTES\s*=\s*([\d_]+)/);
    const maxPromptMatch = generateImageSource.match(/MAX_PROMPT_CHARS\s*=\s*([\d_]+)/);
    assert.ok(maxBodyMatch, "generate-image should define a bounded MAX_BODY_BYTES");
    assert.ok(maxPromptMatch, "generate-image should define a bounded MAX_PROMPT_CHARS");
    assert.ok(Number(maxBodyMatch[1].replace(/_/g, "")) <= 100_000, "image request body cap should be small");
    assert.ok(Number(maxPromptMatch[1].replace(/_/g, "")) <= 5_000, "image prompt cap should be small");

    const adminGateIndex = generateImageSource.indexOf("getAdminAuthorization(user)");
    const rateLimitIndex = generateImageSource.indexOf("generate-image:user");
    const openAiCallIndex = generateImageSource.indexOf("generateImageServerSide(input)");
    assert.ok(
      adminGateIndex > -1 && rateLimitIndex > adminGateIndex && openAiCallIndex > rateLimitIndex,
      "admin gate and rate limit must both run before the OpenAI image call"
    );
  });

  await test("Stripe checkout session creation is rate limited per IP and per user before any Stripe API call", () => {
    const ipMax = extractRateLimitMax(checkoutSource, "checkout:ip");
    const userMax = extractRateLimitMax(checkoutSource, "checkout:user");
    assert.ok(ipMax > 0 && ipMax <= 60, `per-IP checkout ceiling (${ipMax}) should be bounded`);
    assert.ok(userMax > 0 && userMax <= 30, `per-user checkout ceiling (${userMax}) should be bounded`);

    const ipRateLimitIndex = checkoutSource.indexOf("checkout:ip");
    const userRateLimitIndex = checkoutSource.indexOf("checkout:user");
    const stripeCallIndex = checkoutSource.indexOf("stripe.checkout.sessions.create(");
    assert.ok(
      ipRateLimitIndex > -1 && userRateLimitIndex > ipRateLimitIndex && stripeCallIndex > userRateLimitIndex,
      "IP and user rate limits must both run before creating a Stripe checkout session"
    );
  });

  await test("repeated checkout attempts for the same user and plan reuse one Stripe idempotency key instead of minting a new one per click", () => {
    const { buildCheckoutIdempotencyKey } = require("../api/create-checkout-session");
    const first = buildCheckoutIdempotencyKey("user-abuse-1", "pro", "cus_abuse1", "price_new_pro");
    const second = buildCheckoutIdempotencyKey("user-abuse-1", "pro", "cus_abuse1", "price_new_pro");
    const differentUser = buildCheckoutIdempotencyKey("user-abuse-2", "pro", "cus_abuse1", "price_new_pro");
    const differentPrice = buildCheckoutIdempotencyKey("user-abuse-1", "pro", "cus_abuse1", "price_old_pro");
    assert.equal(first, second, "repeated clicks from the same user/plan/customer should collapse to one Stripe call");
    assert.notEqual(first, differentUser);
    assert.notEqual(first, differentPrice);
  });

  await test("Stripe billing portal session creation is rate limited per IP and per user before any Stripe API call", () => {
    const ipMax = extractRateLimitMax(billingPortalSource, "billing-portal:ip");
    const userMax = extractRateLimitMax(billingPortalSource, "billing-portal:user");
    assert.ok(ipMax > 0 && ipMax <= 60, `per-IP billing portal ceiling (${ipMax}) should be bounded`);
    assert.ok(userMax > 0 && userMax <= 30, `per-user billing portal ceiling (${userMax}) should be bounded`);

    const ipRateLimitIndex = billingPortalSource.indexOf("billing-portal:ip");
    const userRateLimitIndex = billingPortalSource.indexOf("billing-portal:user");
    const stripeCallIndex = billingPortalSource.indexOf("stripe.billingPortal.sessions.create(");
    assert.ok(
      ipRateLimitIndex > -1 && userRateLimitIndex > ipRateLimitIndex && stripeCallIndex > userRateLimitIndex,
      "IP and user rate limits must both run before creating a Stripe billing portal session"
    );
  });
}

function extractRateLimitMax(source, namespace) {
  const pattern = new RegExp(`namespace:\\s*"${namespace.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[\\s\\S]{0,160}?max:\\s*(\\d+)`);
  const match = source.match(pattern);
  assert.ok(match, `expected to find a bounded "max" rate limit near namespace "${namespace}"`);
  return Number(match[1]);
}

async function runStripeWebhookContracts() {
  await test("stripe webhook handler rejects unsigned or replayed events", () => {
    runDelegatedScript("scripts/check-stripe-webhook.js");
  });

  await test("stripe reconciliation blocks unsafe live execution paths", () => {
    runDelegatedScript("scripts/check-stripe-reconciliation.js");
  });
}

async function runDelegatedSecuritySuites() {
  const suites = [
    "scripts/check-runtime-safety.js",
    "scripts/check-scan-data-minimization.js",
    "scripts/check-scan-payload-validation.js",
    "scripts/check-domain-policy.js",
    "scripts/check-host-permission-flow.js"
  ];

  for (const suite of suites) {
    await test(`${path.basename(suite)} passes`, () => {
      runDelegatedScript(suite);
    });
  }
}

async function runOptionalLiveProbes() {
  const tokenA = process.env.ROLESIFT_USER_A_TOKEN || process.env.ROLECHECK_USER_A_TOKEN || "";
  const tokenB = process.env.ROLESIFT_USER_B_TOKEN || process.env.ROLECHECK_USER_B_TOKEN || "";
  const disposableDb = process.env.ROLESIFT_DISPOSABLE_DB === "1";
  const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();

  if (tokenA && tokenB) {
    await test("two-user live API RLS harness passes", () => {
      runDelegatedScript("scripts/rls-two-user-test.js");
    });
  } else {
    record(
      "skip",
      "two-user live API RLS harness",
      "Set ROLESIFT_USER_A_TOKEN and ROLESIFT_USER_B_TOKEN to run live endpoint isolation checks."
    );
  }

  if (disposableDb && dbUrl) {
    await test("local Postgres RLS negative tests pass", () => {
      runDelegatedScript("scripts/test-supabase-rls-postgres.js", { ROLESIFT_DISPOSABLE_DB: "1" });
    });
  } else {
    record(
      "skip",
      "local Postgres RLS negative tests",
      "Set ROLESIFT_DISPOSABLE_DB=1 and SUPABASE_DB_URL against a disposable local database to run Postgres RLS negatives."
    );
  }
}

function walkFiles(dir, visitor) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walkFiles(fullPath, visitor);
      continue;
    }
    visitor(fullPath);
  }
}

function printSummary() {
  // Individual results already streamed to the terminal one at a time via
  // printEntry() as each test finished, so this only prints the final tally.
  const passed = sections.filter((entry) => entry.status === "pass");
  const failed = sections.filter((entry) => entry.status === "fail");
  const skipped = sections.filter((entry) => entry.status === "skip");

  const summaryLine = `Security system summary: ${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped.`;
  console.log(`\n${colorize(summaryLine, failed.length ? "red" : "green")}`);

  if (failed.length) {
    process.exitCode = 1;
    return;
  }

  console.log(colorize("Security system checks passed.", "green"));
}

main().catch((error) => {
  console.error(`Security system harness crashed: ${formatError(error)}`);
  process.exitCode = 1;
});
