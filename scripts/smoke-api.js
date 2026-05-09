const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { Readable } = require("node:stream");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 4173;
const EXPLICIT_BASE_URL = String(process.env.ROLESIFT_SMOKE_BASE_URL || process.env["ROLE" + "CHECK_SMOKE_BASE_URL"] || "").trim();

if (!process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING) {
  process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING = "true";
}

let baseUrl = (EXPLICIT_BASE_URL || `http://${DEFAULT_HOST}:${DEFAULT_PORT}`).replace(/\/$/, "");
let smokeServer = null;
const results = [];

run()
  .catch((error) => {
    console.error(`Smoke harness failed: ${error.message || error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopSmokeServer();
  });

async function run() {
  await prepareSmokeTarget();

  await test("GET /api/account-status unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/account-status");
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("POST /api/analyze-job unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/analyze-job", {
      method: "POST",
      body: {
        scan_type: "quick",
        job_text: validJobText()
      }
    });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("POST /api/analyze-job invalid job_text returns NO_JOB_TEXT", async () => {
    const harness = loadAnalyzeJobWithMockAuth();
    try {
      const response = await harness.postAnalyze({ scan_type: "quick", job_text: "Too short." });
      expectStatus(response, 400);
      expectError(response, "NO_JOB_TEXT");
      expectNoCreditDeduction(harness);
    } finally {
      harness.restore();
    }
  });

  await test("POST /api/analyze-job missing OpenAI config returns AI_BACKEND_NOT_CONFIGURED without deducting credits", async () => {
    const harness = loadAnalyzeJobWithMockAuth();
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_QUICK",
      "OPENAI_MODEL_FULL",
      "OPENAI_MODEL_DEEP"
    ]);
    try {
      process.env.ROLESIFT_USE_OPENAI = "false";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      delete process.env.OPENAI_API_KEY;
      delete process.env.OPENAI_MODEL;
      delete process.env.OPENAI_MODEL_QUICK;
      delete process.env.OPENAI_MODEL_FULL;
      delete process.env.OPENAI_MODEL_DEEP;

      const response = await harness.postAnalyze({
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 503);
      expectError(response, "AI_BACKEND_NOT_CONFIGURED");
      expectNoCreditDeduction(harness);
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job binds credit idempotency to a server billing fingerprint", async () => {
    const harness = loadAnalyzeJobWithMockAuth();
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_QUICK",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      global.fetch = async (url) => {
        if (String(url || "").includes("api.openai.com")) {
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify({
                overallScore: 72,
                overallVerdict: "maybe",
                confidence: "medium",
                summary: "The role has enough relevant early-career signal to check before tailoring."
              })
            })
          };
        }
        return originalFetch(url);
      };

      const baseBody = {
        request_id: "smoke-repeat-request",
        scan_type: "quick",
        job_text: validJobText(),
        jobMetadata: {
          title: "Graduate Analyst",
          company: "Example Group",
          sourceUrl: "https://example.com/jobs/graduate-analyst"
        }
      };
      const first = await harness.postAnalyze(baseBody);
      const second = await harness.postAnalyze(baseBody);
      const third = await harness.postAnalyze({
        ...baseBody,
        job_text: `${validJobText()} This version adds a different assessment centre requirement and different intake timing.`
      });

      expectStatus(first, 200);
      expectStatus(second, 200);
      expectStatus(third, 200);
      if (harness.reserveCalls.length !== 3) {
        throw new Error(`Expected 3 credit reservation attempts, received ${harness.reserveCalls.length}.`);
      }

      const fingerprints = harness.reserveCalls.map((args) => args[6]);
      if (!fingerprints.every((value) => /^[a-f0-9]{64}$/.test(String(value || "")))) {
        throw new Error(`Expected server billing fingerprints, received ${JSON.stringify(fingerprints)}.`);
      }
      if (fingerprints[0] !== fingerprints[1]) {
        throw new Error("Same request id and same payload should produce the same billing fingerprint.");
      }
      if (fingerprints[0] === fingerprints[2]) {
        throw new Error("Same request id with different job text should produce a different billing fingerprint.");
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("shared rate limiter blocks after configured limit", async () => {
    const { checkRateLimit } = require(path.join("..", "api", "rate-limit"));
    const req = {
      headers: { "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 200) + 1}` },
      socket: { remoteAddress: "203.0.113.10" }
    };
    const namespace = `smoke:rate-limit:${Date.now()}:${Math.random()}`;
    const first = checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    const second = checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    const third = checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    if (!first.allowed || !second.allowed || third.allowed || third.retryAfterSeconds < 1) {
      throw new Error(`Rate limiter did not block as expected: ${JSON.stringify({ first, second, third })}`);
    }
  });

  await test("GET /api/create-checkout-session unsupported method returns METHOD_NOT_ALLOWED JSON", async () => {
    const response = await requestJson("/api/create-checkout-session");
    expectStatus(response, 405);
    expectError(response, "METHOD_NOT_ALLOWED");
  });

  await test("POST /api/create-checkout-session unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/create-checkout-session", {
      method: "POST",
      body: { plan: "starter" }
    });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("POST /api/create-checkout-session missing Stripe config returns STRIPE_NOT_CONFIGURED", async () => {
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv([
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT",
      "STRIPE_SECRET_KEY",
      "STRIPE_STARTER_PRICE_ID",
      "STRIPE_PLUS_PRICE_ID",
      "STRIPE_PRO_PRICE_ID",
      "STRIPE_PRO_PLAN_PRICE_ID",
      "STRIPE_SPRINT_PRICE_ID"
    ]);
    try {
      process.env.ROLESIFT_ENABLE_STRIPE_CHECKOUT = "true";
      delete process.env.STRIPE_SECRET_KEY;
      delete process.env.STRIPE_STARTER_PRICE_ID;
      delete process.env.STRIPE_PLUS_PRICE_ID;
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_PRO_PLAN_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "starter" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_NOT_CONFIGURED");
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  printSummary();
}

async function prepareSmokeTarget() {
  if (EXPLICIT_BASE_URL) {
    await assertJsonApiTarget(baseUrl);
    console.log(`Smoke target: ${baseUrl} (external server from ROLESIFT_SMOKE_BASE_URL).`);
    return;
  }

  const port = await findOpenPort(DEFAULT_PORT);
  baseUrl = `http://${DEFAULT_HOST}:${port}`;
  smokeServer = await startSmokeServer(port);
  console.log(`Smoke target: ${baseUrl} (auto-started server.js).`);
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}`);
    console.error(`     ${error.message || error}`);
  }
}

async function requestJson(pathname, options = {}) {
  const method = options.method || "GET";
  const url = `${baseUrl}${pathname}`;
  const response = await fetch(url, {
    method,
    headers: {
      "Accept": "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  }).catch((error) => {
    throw new Error(`Could not reach ${baseUrl}. Run npm run smoke without ROLESIFT_SMOKE_BASE_URL to auto-start server.js, or point ROLESIFT_SMOKE_BASE_URL at the Node server. ${error.message || ""}`.trim());
  });

  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";
  const json = text ? parseJson(text, `${method} ${pathname}`, contentType, url) : {};
  return {
    status: response.status,
    contentType,
    json
  };
}

function loadAnalyzeJobWithMockAuth() {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const analyzeJobPath = require.resolve(path.join("..", "api", "analyze-job"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalAnalyzeJob = require.cache[analyzeJobPath];
  const recordCalls = [];
  const reserveCalls = [];

  delete require.cache[analyzeJobPath];
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      canRunScan: async (_user, _token, scanType = "quick") => ({
        allowed: true,
        currentPlan: "starter",
        creditsUsed: 0,
        creditsAllowed: 30,
        creditsRemaining: 30,
        creditWindow: "week",
        subscriptionStatus: "active",
        scanCreditCost: scanCost(scanType),
        scanType: normalizeScanType(scanType),
        emailConfirmed: true,
        allowedScanTypes: ["quick", "full_cv"],
        deepScansUsed: 0,
        deepScansAllowed: 0,
        deepScansRemaining: 0,
        scansUsed: 0,
        scansAllowed: 30,
        scansRemaining: 30
      }),
      checkScanRateLimit: () => ({ allowed: true }),
      getCreditAllowance: async () => ({
        currentPlan: "starter",
        creditsUsed: 0,
        creditsAllowed: 30,
        creditsRemaining: 30,
        scanCreditCost: 0,
        scanType: "quick",
        emailConfirmed: true,
        allowedScanTypes: ["quick", "full_cv"],
        deepScansUsed: 0,
        deepScansAllowed: 0,
        deepScansRemaining: 0,
        scansUsed: 0,
        scansAllowed: 30,
        scansRemaining: 30,
        creditWindow: "week"
      }),
      getAuthenticatedUser: async () => ({
        id: "smoke-user",
        email: "",
        email_confirmed_at: new Date().toISOString(),
        confirmed_at: new Date().toISOString(),
        user_metadata: {},
        accessToken: "smoke-access-token"
      }),
      getScanCreditCost: scanCost,
      normalizeScanType,
      planDisplayName: () => "Starter",
      recordBetaUsageEvent: async () => false,
      reserveScanCredits: async (...args) => {
        reserveCalls.push(args);
        return { reserved: true, eventId: "smoke-credit-reservation", creditsRemaining: 28 };
      },
      refundScanCreditReservation: async () => false,
      recordSuccessfulScan: async (...args) => {
        recordCalls.push(args);
        return { id: "smoke-usage-event" };
      }
    }
  };

  const { handleAnalyzeJob } = require(analyzeJobPath);
  return {
    recordCalls,
    reserveCalls,
    postAnalyze: (body) => invokePostHandler(handleAnalyzeJob, "/api/analyze-job", body),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(analyzeJobPath, originalAnalyzeJob);
    }
  };
}

function loadCheckoutWithMockAuth() {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const checkoutPath = require.resolve(path.join("..", "api", "create-checkout-session"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalCheckout = require.cache[checkoutPath];

  delete require.cache[checkoutPath];
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      getAuthenticatedUser: async () => ({
        id: "smoke-user",
        email: "smoke@example.com",
        accessToken: "smoke-access-token",
        email_confirmed_at: new Date().toISOString(),
        confirmed_at: new Date().toISOString(),
        user_metadata: {}
      }),
      getUserPlan: async () => "free",
      normalizePlan: normalizeCheckoutPlan
    }
  };

  const { handleCreateCheckoutSession } = require(checkoutPath);
  return {
    postCheckout: (body) => invokePostHandler(handleCreateCheckoutSession, "/api/create-checkout-session", body),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(checkoutPath, originalCheckout);
    }
  };
}

function invokePostHandler(handler, url, body) {
  return new Promise((resolve, reject) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body || {}))]);
    req.method = "POST";
    req.url = url;
    req.headers = {
      "content-type": "application/json",
      "authorization": "Bearer smoke-access-token",
      "host": "127.0.0.1"
    };

    const chunks = [];
    const headers = {};
    const res = {
      statusCode: 200,
      headersSent: false,
      setHeader(name, value) {
        headers[String(name).toLowerCase()] = value;
      },
      getHeader(name) {
        return headers[String(name).toLowerCase()];
      },
      writeHead(statusCode, nextHeaders = {}) {
        this.statusCode = statusCode;
        this.headersSent = true;
        Object.entries(nextHeaders).forEach(([name, value]) => this.setHeader(name, value));
      },
      write(chunk) {
        if (chunk) chunks.push(Buffer.from(chunk));
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.from(chunk));
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({
          status: this.statusCode,
          contentType: headers["content-type"] || "",
          json: text ? parseJson(text, `in-process ${url}`, headers["content-type"] || "", url) : {}
        });
      }
    };

    Promise.resolve(handler(req, res)).catch(reject);
  });
}

async function startSmokeServer(port) {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      HOST: DEFAULT_HOST,
      PORT: String(port),
      ROLESIFT_DISABLE_OPERATIONAL_MONITORING: "true"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const output = [];
  child.stdout.on("data", (chunk) => pushProcessOutput(output, chunk));
  child.stderr.on("data", (chunk) => pushProcessOutput(output, chunk));

  await waitForJsonApiTarget(`http://${DEFAULT_HOST}:${port}`, child, output);
  return child;
}

async function stopSmokeServer() {
  if (!smokeServer) return;
  const child = smokeServer;
  smokeServer = null;
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 1_500);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
  if (child.exitCode === null) child.kill("SIGKILL");
}

async function assertJsonApiTarget(url) {
  try {
    await probeJsonApiTarget(url);
  } catch (error) {
    throw new Error(`Smoke target ${url} is not returning JSON from /api/supabase-config. ${error.message || error}`);
  }
}

async function waitForJsonApiTarget(url, child, output) {
  const deadline = Date.now() + 10_000;
  let lastError = null;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Smoke server exited before it was ready. Output: ${output.slice(-8).join("\n")}`);
    }

    try {
      await probeJsonApiTarget(url);
      return;
    } catch (error) {
      lastError = error;
      await sleep(150);
    }
  }

  throw new Error(`Timed out waiting for RoleSift API server at ${url}. Last error: ${lastError?.message || lastError || "unknown"}. Output: ${output.slice(-8).join("\n")}`);
}

async function probeJsonApiTarget(url) {
  const target = `${url.replace(/\/$/, "")}/api/supabase-config`;
  const response = await fetch(target, { headers: { "Accept": "application/json" } });
  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";
  parseJson(text || "{}", "GET /api/supabase-config", contentType, target);
}

async function findOpenPort(preferredPort) {
  try {
    return await reservePort(preferredPort);
  } catch {
    return reservePort(0);
  }
}

function reservePort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen({ host: DEFAULT_HOST, port }, () => {
      const address = server.address();
      const resolvedPort = typeof address === "object" && address ? address.port : port;
      server.close(() => resolve(resolvedPort));
    });
  });
}

function pushProcessOutput(output, chunk) {
  const text = String(chunk || "").trim();
  if (!text) return;
  output.push(...text.split(/\r?\n/).slice(-20));
  if (output.length > 40) output.splice(0, output.length - 40);
}

function expectStatus(response, status) {
  if (response.status !== status) {
    throw new Error(`Expected HTTP ${status}, received ${response.status}: ${JSON.stringify(response.json)}`);
  }
}

function expectError(response, code) {
  if (response.json?.error !== code) {
    throw new Error(`Expected error ${code}, received ${response.json?.error || "(missing)"}: ${JSON.stringify(response.json)}`);
  }
}

function expectAuthError(response) {
  const code = response.json?.error || response.json?.code;
  if (!["AUTHENTICATION_REQUIRED", "UNAUTHENTICATED"].includes(code)) {
    throw new Error(`Expected auth error, received ${code || "(missing)"}: ${JSON.stringify(response.json)}`);
  }
}

function expectNoCreditDeduction(harness) {
  if (harness.recordCalls.length !== 0) {
    throw new Error(`Expected no credit deduction, but recordSuccessfulScan was called ${harness.recordCalls.length} time(s).`);
  }
}

function parseJson(text, label, contentType = "", url = "") {
  try {
    return JSON.parse(text);
  } catch {
    const body = text.slice(0, 180).replace(/\s+/g, " ").trim();
    const htmlHint = /<!doctype html|<html[\s>]/i.test(text) || /text\/html/i.test(contentType)
      ? " This usually means the smoke test hit the static site or the wrong port instead of the RoleSift Node API server."
      : "";
    throw new Error(`${label} did not return JSON${url ? ` from ${url}` : ""}. Content-Type: ${contentType || "unknown"}.${htmlHint} Body: ${body}`);
  }
}

function validJobText() {
  return [
    "Graduate software engineer role focused on JavaScript, testing, and customer-facing product work.",
    "The listing includes clear responsibilities, location expectations, salary discussion, and interview stages."
  ].join(" ");
}

function normalizeScanType(scanType) {
  const clean = String(scanType || "full").trim().toLowerCase();
  if (clean === "full_cv") return "full";
  return ["quick", "full", "deep"].includes(clean) ? clean : "full";
}

function normalizeCheckoutPlan(plan) {
  const clean = String(plan || "free").trim().toLowerCase();
  if (clean === "sprint") return "pro";
  if (["free", "starter", "plus", "pro", "beta_pro"].includes(clean)) return clean;
  return "free";
}

function scanCost(scanType) {
  return {
    quick: 2,
    full: 5,
    full_cv: 5,
    deep: 10
  }[String(scanType || "").toLowerCase()] || 5;
}

function preserveEnv(keys) {
  return keys.reduce((env, key) => {
    env[key] = process.env[key];
    return env;
  }, {});
}

function restoreEnv(env) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function restoreRequireCache(resolvedPath, cacheEntry) {
  if (cacheEntry) require.cache[resolvedPath] = cacheEntry;
  else delete require.cache[resolvedPath];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function printSummary() {
  const failed = results.filter((result) => !result.ok);
  const passed = results.length - failed.length;
  console.log(`\nSmoke result: ${passed}/${results.length} passed against ${baseUrl}.`);
  if (failed.length) {
    process.exitCode = 1;
  }
}
