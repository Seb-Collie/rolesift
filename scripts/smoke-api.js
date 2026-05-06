const { Readable } = require("node:stream");
const path = require("node:path");

const DEFAULT_BASE_URL = "http://127.0.0.1:4173";
const baseUrl = String(process.env.ROLESIFT_SMOKE_BASE_URL || process.env["ROLE" + "CHECK_SMOKE_BASE_URL"] || DEFAULT_BASE_URL).replace(/\/$/, "");
const results = [];

run().catch((error) => {
  console.error(`Smoke harness failed: ${error.message || error}`);
  process.exitCode = 1;
});

async function run() {
  await test("GET /api/account-status unauthenticated returns 401", async () => {
    const response = await requestJson("/api/account-status");
    expectStatus(response, 401);
    expectError(response, "AUTHENTICATION_REQUIRED");
  });

  await test("POST /api/analyze-job unauthenticated returns 401", async () => {
    const response = await requestJson("/api/analyze-job", {
      method: "POST",
      body: {
        scan_type: "quick",
        job_text: validJobText()
      }
    });
    expectStatus(response, 401);
    expectError(response, "AUTHENTICATION_REQUIRED");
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
    const env = preserveOpenAiEnv();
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
      restoreOpenAiEnv(env);
      harness.restore();
    }
  });

  await test("GET /api/create-checkout-session returns method not allowed", async () => {
    const response = await requestJson("/api/create-checkout-session");
    expectStatus(response, 405);
  });

  printSummary();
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
  const response = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || "GET",
    headers: {
      "Accept": "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  }).catch((error) => {
    throw new Error(`Could not reach ${baseUrl}. Start the RoleSift dev server with npm run dev. ${error.message || ""}`.trim());
  });

  const text = await response.text();
  const json = text ? parseJson(text, pathname) : {};
  return {
    status: response.status,
    json
  };
}

function loadAnalyzeJobWithMockAuth() {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const analyzeJobPath = require.resolve(path.join("..", "api", "analyze-job"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalAnalyzeJob = require.cache[analyzeJobPath];
  const recordCalls = [];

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
        creditsAllowed: 20,
        creditsRemaining: 20,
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
        scansAllowed: 20,
        scansRemaining: 20
      }),
      checkScanRateLimit: () => ({ allowed: true }),
      getCreditAllowance: async () => ({
        currentPlan: "starter",
        creditsUsed: 0,
        creditsAllowed: 20,
        creditsRemaining: 20,
        scanCreditCost: 0,
        scanType: "quick",
        emailConfirmed: true,
        allowedScanTypes: ["quick", "full_cv"],
        deepScansUsed: 0,
        deepScansAllowed: 0,
        deepScansRemaining: 0,
        scansUsed: 0,
        scansAllowed: 20,
        scansRemaining: 20,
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
      recordSuccessfulScan: async (...args) => {
        recordCalls.push(args);
        return { id: "smoke-usage-event" };
      }
    }
  };

  const { handleAnalyzeJob } = require(analyzeJobPath);
  return {
    recordCalls,
    postAnalyze: (body) => invokeHandler(handleAnalyzeJob, body),
    restore() {
      if (originalScanAccess) require.cache[scanAccessPath] = originalScanAccess;
      else delete require.cache[scanAccessPath];
      if (originalAnalyzeJob) require.cache[analyzeJobPath] = originalAnalyzeJob;
      else delete require.cache[analyzeJobPath];
    }
  };
}

function invokeHandler(handler, body) {
  return new Promise((resolve, reject) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body || {}))]);
    req.method = "POST";
    req.url = "/api/analyze-job";
    req.headers = {
      "content-type": "application/json",
      "authorization": "Bearer smoke-access-token"
    };

    const chunks = [];
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader(name, value) {
        headers[String(name).toLowerCase()] = value;
      },
      getHeader(name) {
        return headers[String(name).toLowerCase()];
      },
      writeHead(statusCode, nextHeaders = {}) {
        this.statusCode = statusCode;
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
          json: text ? parseJson(text, "in-process /api/analyze-job") : {}
        });
      }
    };

    Promise.resolve(handler(req, res)).catch(reject);
  });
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

function expectNoCreditDeduction(harness) {
  if (harness.recordCalls.length !== 0) {
    throw new Error(`Expected no credit deduction, but recordSuccessfulScan was called ${harness.recordCalls.length} time(s).`);
  }
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} did not return JSON. Body: ${text.slice(0, 160)}`);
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

function scanCost(scanType) {
  return {
    quick: 2,
    full: 5,
    full_cv: 5,
    deep: 10
  }[String(scanType || "").toLowerCase()] || 5;
}

function preserveOpenAiEnv() {
  return {
    ROLESIFT_USE_OPENAI: process.env.ROLESIFT_USE_OPENAI || process.env["ROLE" + "CHECK_USE_OPENAI"],
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    OPENAI_MODEL_QUICK: process.env.OPENAI_MODEL_QUICK,
    OPENAI_MODEL_FULL: process.env.OPENAI_MODEL_FULL,
    OPENAI_MODEL_DEEP: process.env.OPENAI_MODEL_DEEP
  };
}

function restoreOpenAiEnv(env) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function printSummary() {
  const failed = results.filter((result) => !result.ok);
  const passed = results.length - failed.length;
  console.log(`\nSmoke result: ${passed}/${results.length} passed against ${baseUrl}.`);
  if (failed.length) {
    process.exitCode = 1;
  }
}
