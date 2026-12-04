const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { Readable } = require("node:stream");
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");
const {
  SCAN_ANALYSIS_PIPELINE_VERSION,
  buildLegacyAnalysisFromStructuredScanAnalysis,
  validateAnalysisPayload
} = require("../api/analyze-job");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 4173;
const EXPLICIT_BASE_URL = String(process.env.ROLESIFT_SMOKE_BASE_URL || process.env["ROLE" + "CHECK_SMOKE_BASE_URL"] || "").trim();

if (!process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING) {
  process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING = "true";
}
if (!process.env.ROLESIFT_RATE_LIMIT_STORE) {
  process.env.ROLESIFT_RATE_LIMIT_STORE = "memory";
}

let baseUrl = (EXPLICIT_BASE_URL || `http://${DEFAULT_HOST}:${DEFAULT_PORT}`).replace(/\/$/, "");
let smokeServer = null;
const results = [];

if (require.main === module) {
  run()
    .catch((error) => {
      console.error(`Smoke harness failed: ${error.message || error}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await stopSmokeServer();
    });
}

async function run() {
  await prepareSmokeTarget();

  await test("protected API CORS rejects arbitrary Chrome extension origins in production", async () => {
    const { allowedCorsOrigin } = require("../api/cors");
    const env = preserveEnv([
      "NODE_ENV",
      "VERCEL_ENV",
      "ROLESIFT_ENV",
      "ROLESIFT_APP_ENV",
      "EXTENSION_ID",
      "ROLESIFT_EXTENSION_IDS",
      "ROLESIFT_ALLOWED_ORIGINS",
      "ROLESIFT_STRICT_EXTENSION_CORS",
      "ROLESIFT_ALLOW_LOCALHOST_CORS"
    ]);
    try {
      process.env.NODE_ENV = "production";
      process.env.EXTENSION_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      process.env.ROLESIFT_EXTENSION_IDS = "dddddddddddddddddddddddddddddddd";
      process.env.ROLESIFT_ALLOWED_ORIGINS = "https://rolesift.com,https://www.rolesift.com,chrome-extension://cccccccccccccccccccccccccccccccc";
      delete process.env.ROLESIFT_STRICT_EXTENSION_CORS;
      delete process.env.ROLESIFT_ALLOW_LOCALHOST_CORS;

      if (allowedCorsOrigin("chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") !== "") {
        throw new Error("Arbitrary Chrome extension origin should be rejected in production.");
      }
      if (allowedCorsOrigin("chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") !== "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") {
        throw new Error("Configured RoleSift extension origin should be allowed.");
      }
      if (allowedCorsOrigin("chrome-extension://cccccccccccccccccccccccccccccccc") !== "chrome-extension://cccccccccccccccccccccccccccccccc") {
        throw new Error("Explicitly allowlisted private extension origin should be allowed.");
      }
      if (allowedCorsOrigin("chrome-extension://dddddddddddddddddddddddddddddddd") !== "chrome-extension://dddddddddddddddddddddddddddddddd") {
        throw new Error("Plural configured RoleSift extension origins should be allowed.");
      }
      if (allowedCorsOrigin("https://rolesift.com") !== "https://rolesift.com") {
        throw new Error("Configured website origin should be allowed.");
      }
      if (allowedCorsOrigin("http://localhost:4173") !== "") {
        throw new Error("Localhost should not be implicitly allowed in production.");
      }
    } finally {
      restoreEnv(env);
    }
  });

  await test("protected API CORS preserves local extension and localhost development", async () => {
    const { allowedCorsOrigin } = require("../api/cors");
    const env = preserveEnv([
      "NODE_ENV",
      "VERCEL_ENV",
      "ROLESIFT_ENV",
      "ROLESIFT_APP_ENV",
      "EXTENSION_ID",
      "ROLESIFT_EXTENSION_IDS",
      "ROLESIFT_ALLOWED_ORIGINS",
      "ROLESIFT_STRICT_EXTENSION_CORS",
      "ROLESIFT_ALLOW_LOCALHOST_CORS"
    ]);
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      delete process.env.ROLESIFT_ENV;
      delete process.env.ROLESIFT_APP_ENV;
      delete process.env.EXTENSION_ID;
      delete process.env.ROLESIFT_EXTENSION_IDS;
      process.env.ROLESIFT_ALLOWED_ORIGINS = "https://rolesift.com";
      delete process.env.ROLESIFT_STRICT_EXTENSION_CORS;
      delete process.env.ROLESIFT_ALLOW_LOCALHOST_CORS;

      const localExtension = "chrome-extension://cccccccccccccccccccccccccccccccc";
      if (allowedCorsOrigin(localExtension) !== localExtension) {
        throw new Error("Unpacked local extension origin should remain allowed in development.");
      }
      if (allowedCorsOrigin("http://localhost:4173") !== "http://localhost:4173") {
        throw new Error("Localhost should remain allowed in development.");
      }
    } finally {
      restoreEnv(env);
    }
  });

  await test("sensitive API routes use shared production CORS policy", async () => {
    const sensitiveRoutes = [
      "api/admin-validation.js",
      "api/beta-feedback.js",
      "api/generate-image.js"
    ];
    for (const route of sensitiveRoutes) {
      const source = fs.readFileSync(path.join(PROJECT_ROOT, route), "utf8");
      if (!source.includes('require("./cors")')) {
        throw new Error(`${route} should import the shared API CORS helper.`);
      }
      if (/function\s+allowedCorsOrigin\s*\(/.test(source)) {
        throw new Error(`${route} should not define a local allowedCorsOrigin helper.`);
      }
    }
    for (const fileName of fs.readdirSync(path.join(PROJECT_ROOT, "api"))) {
      if (!fileName.endsWith(".js") || fileName === "cors.js") continue;
      const route = path.join("api", fileName);
      const source = fs.readFileSync(path.join(PROJECT_ROOT, route), "utf8");
      if (/function\s+allowedCorsOrigin\s*\(/.test(source)) {
        throw new Error(`${route} should use api/cors.js instead of defining a local allowedCorsOrigin helper.`);
      }
    }
  });

  await test("static server blocks backend, repo, and dotfile paths", async () => {
    const vercelIgnore = fs.readFileSync(path.join(PROJECT_ROOT, ".vercelignore"), "utf8");
    if (!/^site\/dev-\*$/m.test(vercelIgnore)) {
      throw new Error(".vercelignore must exclude local-only site/dev-* shells from production uploads.");
    }
    if (!/^site\/admin-image-generator\*$/m.test(vercelIgnore) || /^site\/admin-\*$/m.test(vercelIgnore)) {
      throw new Error(".vercelignore must keep admin image tools private without excluding authenticated admin validation.");
    }
    const blockedPaths = [
      "/.env.local",
      "/.git/config",
      "/.vercel/.env.production.local",
      "/CODEX_RULES.md",
      "/README.md",
      "/api/analyze-job.js",
      "/server.js",
      "/scripts/smoke-api.js",
      "/site/dev-dashboard.html",
      "/site/dev-setup.html",
      "/src/background/index.js",
      "/src/content/index.js",
      "/src/lib/apiClient.js",
      "/src/lib/supabaseAuth.js",
      "/src/options/options.html",
      "/src/popup/popup.html",
      "/src/prompts/jobAnalysisPrompt.js",
      "/supabase/migrations/20260514110000_private_scan_history_metadata.sql"
    ];
    for (const pathname of blockedPaths) {
      const response = await requestText(pathname);
      expectStatus(response, 404);
      if (/SUPABASE|SERVICE_ROLE|OPENAI|STRIPE|SECRET|BEGIN PRIVATE KEY/i.test(response.text || "")) {
        throw new Error(`Blocked static path leaked sensitive-looking content: ${pathname}`);
      }
    }

    expectStatus(await requestText("/site/index.html"), 200);
    expectStatus(await requestText("/preview/index.html"), 404);
    expectStatus(await requestText("/site/admin-image-generator.html"), 404);
    expectStatus(await requestText("/admin/validation"), 200);
    expectStatus(await requestText("/src/lib/applicationPlaybookShared.js"), 200);
  });

  await test("GET /api/account-status unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/account-status");
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("POST /api/auth/invite-code unauthenticated routes to auth handler", async () => {
    const response = await requestJson("/api/auth/invite-code", {
      method: "POST",
      body: { inviteCode: "ACCESS20" }
    });
    expectStatus(response, 401);
    if (!/authentication required/i.test(response.json?.error || response.json?.message || "")) {
      throw new Error(`Expected invite-code auth handler to require authentication, received ${JSON.stringify(response.json)}`);
    }
  });

  await test("GET /api/dashboard-summary unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/dashboard-summary");
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("GET /api/scan-history unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/scan-history");
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("DELETE /api/scan-history unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/scan-history?id=scan_12345678", { method: "DELETE" });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("GET /api/applications unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/applications");
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("POST /api/applications unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/applications", {
      method: "POST",
      body: { scan_result_id: "00000000-0000-4000-8000-000000000000" }
    });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("PATCH /api/applications unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/applications?id=00000000-0000-4000-8000-000000000000", {
      method: "PATCH",
      body: { current_stage: "online_tests" }
    });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("DELETE /api/applications unauthenticated returns 401 JSON", async () => {
    const response = await requestJson("/api/applications?id=00000000-0000-4000-8000-000000000000", { method: "DELETE" });
    expectStatus(response, 401);
    expectAuthError(response);
  });

  await test("Dashboard and Scan History reject expired invite access before data access", async () => {
    const harness = loadProtectedDataHandlersWithMockEntitlement({
      code: "INVITE_ACCESS_EXPIRED",
      message: "Invite access has expired."
    });
    const originalFetch = global.fetch;
    let dataRequests = 0;
    try {
      global.fetch = async () => {
        dataRequests += 1;
        throw new Error("Protected Scan History must not access Supabase after entitlement denial.");
      };
      const responses = [
        await harness.invokeDashboardSummary("GET", "/api/dashboard-summary"),
        await harness.invokeDashboard("GET", "/api/scan-history"),
        await harness.invokeDashboard("DELETE", "/api/scan-history?id=scan_12345678")
      ];
      for (const response of responses) {
        expectStatus(response, 403);
        expectError(response, "INVITE_ACCESS_EXPIRED");
      }
      if (harness.entitlementCalls.length !== responses.length || dataRequests !== 0) {
        throw new Error(`Expected one entitlement check per Scan History method and no data access: ${JSON.stringify({
          entitlementCalls: harness.entitlementCalls.length,
          responses: responses.length,
          dataRequests
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      harness.restore();
    }
  });

  await test("Applications rejects unapproved invite access before reads or writes", async () => {
    const harness = loadProtectedDataHandlersWithMockEntitlement({
      code: "INVITE_ACCESS_REQUIRED",
      message: "Invite access is required."
    });
    const originalFetch = global.fetch;
    let dataRequests = 0;
    try {
      global.fetch = async () => {
        dataRequests += 1;
        throw new Error("Protected Applications must not access Supabase after entitlement denial.");
      };
      const applicationId = "00000000-0000-4000-8000-000000000000";
      const responses = [
        await harness.invokeApplications("GET", "/api/applications"),
        await harness.invokeApplications("POST", "/api/applications", {
          job_title: "Graduate Analyst",
          company: "Example Group"
        }),
        await harness.invokeApplications("PATCH", `/api/applications?id=${applicationId}`, {
          notes: "Blocked update"
        }),
        await harness.invokeApplications("DELETE", `/api/applications?id=${applicationId}`)
      ];
      for (const response of responses) {
        expectStatus(response, 403);
        expectError(response, "INVITE_ACCESS_REQUIRED");
      }
      if (harness.entitlementCalls.length !== responses.length || dataRequests !== 0) {
        throw new Error(`Expected one entitlement check per Applications method and no data access: ${JSON.stringify({
          entitlementCalls: harness.entitlementCalls.length,
          responses: responses.length,
          dataRequests
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      harness.restore();
    }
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

  await test("POST /api/analyze-job maintenance switch stops before validation, reservation, or AI", async () => {
    const env = preserveEnv(["ROLESIFT_DISABLE_SCANNER"]);
    const harness = loadAnalyzeJobWithMockAuth();
    try {
      process.env.ROLESIFT_DISABLE_SCANNER = "true";
      const response = await harness.postAnalyze({
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 503);
      expectError(response, "SCANNER_MAINTENANCE");
      if (!/temporarily paused/i.test(String(response.json?.message || "")) || !/No credits were used/i.test(String(response.json?.message || ""))) {
        throw new Error(`Expected truthful maintenance/no-credit guidance, received ${JSON.stringify(response.json)}`);
      }
      expectNoCreditDeduction(harness);
      if (harness.reserveCalls.length || harness.recordCalls.length) {
        throw new Error(`Maintenance mode reached reservation or successful-scan recording: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          recordCalls: harness.recordCalls.length
        })}`);
      }
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job missing OpenAI config returns AI_BACKEND_NOT_CONFIGURED without deducting credits", async () => {
    const harness = loadAnalyzeJobWithMockAuth();
    const originalFetch = global.fetch;
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_QUICK",
      "OPENAI_MODEL_FULL",
      "OPENAI_MODEL_DEEP",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    try {
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();
      global.fetch = async (url, options) => persistenceFetch(url, options) || originalFetch(url, options);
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
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job blocks incomplete profiles before credits or AI", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      profileCompletion: {
        ok: true,
        profileComplete: false,
        setupRequired: true,
        setupUrl: "/site/setup.html",
        profileMissingFields: ["structured_profile"],
        profileStatus: "incomplete"
      }
    });
    const originalFetch = global.fetch;
    let aiCalled = false;
    try {
      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          aiCalled = true;
        }
        return originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 403);
      expectError(response, "PROFILE_SETUP_REQUIRED");
      expectNoCreditDeduction(harness);
      if (harness.reserveCalls.length !== 0) {
        throw new Error(`Expected no credit reservation, received ${harness.reserveCalls.length}.`);
      }
      if (aiCalled) {
        throw new Error("AI provider should not be called when profile setup is required.");
      }
    } finally {
      global.fetch = originalFetch;
      harness.restore();
    }
  });

  await test("POST /api/analyze-job returns cached scan with exhausted credits without charging", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      creditsAllowed: 30,
      creditsRemaining: 0,
      cachedScanEntitlement: {
        allowed: true,
        creditsUsed: 30,
        creditsAllowed: 30,
        creditsRemaining: 0
      }
    });
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    let openAiCalls = 0;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      const cachedStructured = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
      const requestBody = smokeManualAnalyzeBody({
        request_id: "smoke-cached-exhausted-credits",
        scan_type: "quick",
        job_text: validJobText()
      });
      const validatedInput = validateAnalysisPayload(requestBody);
      const cachedAnalysis = buildLegacyAnalysisFromStructuredScanAnalysis(cachedStructured, {
        scanType: "quick",
        jobDescription: validJobText()
      });
      cachedAnalysis.roleSiftMeta = {
        pipelineVersion: SCAN_ANALYSIS_PIPELINE_VERSION,
        jobIdentity: validatedInput.jobIdentity
      };

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("api.openai.com")) {
          openAiCalls += 1;
          return fetchResponse(200, { output_text: "{}" });
        }
        if (requestUrl.includes("/rest/v1/scan_results?")) {
          const query = new URL(requestUrl).searchParams;
          if (query.get("deleted_at") !== "is.null") {
            throw new Error(`Cached scan lookup must exclude soft-deleted rows: ${requestUrl}`);
          }
          return fetchResponse(200, [{
            id: "smoke-cached-scan",
            result_json: cachedAnalysis,
            credits_charged: 2,
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 60_000).toISOString()
          }]);
        }
        throw new Error(`Unexpected cached scan request: ${requestUrl} ${options.method || "GET"}`);
      };

      const response = await harness.postAnalyze(requestBody);
      expectStatus(response, 200);
      if (response.json?.cached !== true || response.json?.credits_charged !== 0) {
        throw new Error(`Expected cached no-charge response, received ${JSON.stringify(response.json)}.`);
      }
      if (harness.cachedEntitlementCalls.length !== 1) {
        throw new Error(`Expected one cached entitlement check, received ${harness.cachedEntitlementCalls.length}.`);
      }
      if (harness.reserveCalls.length !== 0 || harness.recordCalls.length !== 0 || openAiCalls !== 0) {
        throw new Error(`Cached scan should not reserve, record, or call AI: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          recordCalls: harness.recordCalls.length,
          openAiCalls
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job blocks cached scan when entitlement no longer allows scan type", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      cachedScanEntitlement: {
        allowed: false,
        reason: "SCAN_TYPE_NOT_ALLOWED",
        error: "SCAN_TYPE_NOT_ALLOWED",
        message: "This scan type is not included in your current plan.",
        scanType: "deep",
        scanCreditCost: 0,
        allowedScanTypes: ["quick", "full_cv"]
      }
    });
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    let openAiCalls = 0;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("api.openai.com")) {
          openAiCalls += 1;
          return fetchResponse(200, { output_text: "{}" });
        }
        if (requestUrl.includes("/rest/v1/scan_results?")) {
          return fetchResponse(200, [{
            id: "smoke-cached-denied-scan",
            result_json: {
              overallScore: 91,
              overallVerdict: "apply",
              confidence: "high",
              summary: "This cached result must not be returned after entitlement denial.",
              roleSiftMeta: { pipelineVersion: SCAN_ANALYSIS_PIPELINE_VERSION }
            },
            credits_charged: 10,
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 60_000).toISOString()
          }]);
        }
        throw new Error(`Unexpected cached denial request: ${requestUrl} ${options.method || "GET"}`);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-cached-entitlement-denied",
        scan_type: "deep",
        job_text: validJobText()
      });
      expectStatus(response, 403);
      expectError(response, "SCAN_TYPE_NOT_ALLOWED");
      if (response.json?.result) {
        throw new Error("Denied cached entitlement must not return the cached result payload.");
      }
      if (response.json?.scanCreditCost !== 0) {
        throw new Error(`Denied cached entitlement should report scanCreditCost 0, received ${response.json?.scanCreditCost}.`);
      }
      if (harness.cachedEntitlementCalls.length !== 1) {
        throw new Error(`Expected one cached entitlement check, received ${harness.cachedEntitlementCalls.length}.`);
      }
      if (harness.reserveCalls.length !== 0 || harness.recordCalls.length !== 0 || openAiCalls !== 0) {
        throw new Error(`Denied cached scan should not reserve, record, or call AI: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          recordCalls: harness.recordCalls.length,
          openAiCalls
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job does not recharge completed or mismatched request ids", async () => {
    const harness = loadAnalyzeJobWithMockAuth({ enforceCreditIdempotency: true });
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
    const openAiCalls = [];
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "smoke-repeat-scan-result" });
      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          openAiCalls.push({ url: String(url || ""), body: String(options?.body || "") });
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "save_for_later"
              }))
            })
          };
        }
        const persistenceResponse = persistenceFetch(url, options);
        if (persistenceResponse) return persistenceResponse;
        return originalFetch(url, options);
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
      const beforeJobMismatch = snapshotIdempotencyHarness(harness, openAiCalls);
      const changedJob = await harness.postAnalyze({
        ...baseBody,
        job_text: `${validJobText()} This version adds a different assessment centre requirement and different intake timing.`
      });
      const beforeScanTypeMismatch = snapshotIdempotencyHarness(harness, openAiCalls);
      const changedScanType = await harness.postAnalyze({
        ...baseBody,
        scan_type: "full",
        jobFitProfile: validJobFitProfile()
      });

      expectStatus(first, 200);
      expectStatus(second, 200);
      if (second.json?.cached !== true || second.json?.credits_charged !== 0 || second.json?.scan_result_id !== "smoke-repeat-scan-result-1") {
        throw new Error(`Completed request replay should return its saved result without charging: ${JSON.stringify(second.json)}.`);
      }
      expectStatus(changedJob, 409);
      expectError(changedJob, "SCAN_REQUEST_ID_MISMATCH");
      expectStatus(changedScanType, 409);
      expectError(changedScanType, "SCAN_REQUEST_ID_MISMATCH");

      if (harness.reserveCalls.length !== 3) {
        throw new Error(`Expected 3 credit reservation attempts after the cached replay, received ${harness.reserveCalls.length}.`);
      }
      if (harness.creditDebits.length !== 1) {
        throw new Error(`Expected one accepted credit debit for repeated identical request id, received ${harness.creditDebits.length}.`);
      }
      if (harness.reservationMismatches.length !== 2) {
        throw new Error(`Expected two request-id mismatch rejections, received ${harness.reservationMismatches.length}.`);
      }
      if (openAiCalls.length !== 1) {
        throw new Error(`Expected AI to be called only for the original request, received ${openAiCalls.length}.`);
      }
      if (harness.recordCalls.length !== 1) {
        throw new Error(`Expected one finalization for the original request, received ${harness.recordCalls.length}.`);
      }
      if (harness.recordCalls[0]?.[2] !== "smoke-repeat-scan-result-1") {
        throw new Error(`Expected credit finalization to link to stored scan id, received ${harness.recordCalls[0]?.[2]}.`);
      }
      if (harness.refundCalls.length !== 0) {
        throw new Error(`Duplicate or mismatched reservations must not refund the original reservation, received ${harness.refundCalls.length}.`);
      }

      const fingerprints = harness.reserveCalls.map((args) => args[6]);
      if (!fingerprints.every((value) => /^[a-f0-9]{64}$/.test(String(value || "")))) {
        throw new Error(`Expected server billing fingerprints, received ${JSON.stringify(fingerprints)}.`);
      }
      if (fingerprints[0] === fingerprints[1]) {
        throw new Error("Same request id with different job text should produce a different billing fingerprint.");
      }
      if (fingerprints[0] === fingerprints[2]) {
        throw new Error("Same request id with different scan type/cost should produce a different billing fingerprint.");
      }
      assertNoIdempotencySideEffects("job text mismatch", beforeJobMismatch, harness, openAiCalls);
      assertNoIdempotencySideEffects("scan type/cost mismatch", beforeScanTypeMismatch, harness, openAiCalls);
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job does not recharge completed work under a different request id", async () => {
    const harness = loadAnalyzeJobWithMockAuth({ enforceCreditIdempotency: true });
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
    const openAiCalls = [];
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "smoke-same-work-scan-result" });

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          openAiCalls.push({ url: String(url || ""), body: String(options?.body || "") });
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        const persistenceResponse = persistenceFetch(url, options);
        if (persistenceResponse) return persistenceResponse;
        return originalFetch(url, options);
      };

      const baseBody = {
        scan_type: "quick",
        job_text: validJobText(),
        jobMetadata: {
          title: "Graduate Analyst",
          company: "Example Group",
          sourceUrl: "https://example.com/jobs/same-work"
        }
      };
      const first = await harness.postAnalyze({ ...baseBody, request_id: "smoke-same-work-a" });
      const second = await harness.postAnalyze({ ...baseBody, request_id: "smoke-same-work-b" });

      expectStatus(first, 200);
      expectStatus(second, 200);
      if (second.json?.cached !== true || second.json?.credits_charged !== 0 || second.json?.scan_result_id !== "smoke-same-work-scan-result-1") {
        throw new Error(`Completed duplicate work should return its saved result without charging: ${JSON.stringify(second.json)}.`);
      }
      if (harness.creditDebits.length !== 1 || harness.reserveCalls.length !== 1) {
        throw new Error(`Expected one debit and no second reservation after cache reconciliation: ${JSON.stringify({
          debits: harness.creditDebits.length,
          reserves: harness.reserveCalls.length
        })}`);
      }
      if (openAiCalls.length !== 1 || harness.recordCalls.length !== 1 || harness.refundCalls.length !== 0) {
        throw new Error(`Duplicate work should not call AI, finalize, or refund again: ${JSON.stringify({
          openAiCalls: openAiCalls.length,
          recordCalls: harness.recordCalls.length,
          refundCalls: harness.refundCalls.length
        })}`);
      }
      if (harness.recordCalls[0]?.[2] !== "smoke-same-work-scan-result-1") {
        throw new Error(`Expected successful duplicate-protected scan to finalize with stored scan id, received ${harness.recordCalls[0]?.[2]}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("reserved-credit finalization is idempotent and does not duplicate usage events", async () => {
    const { recordSuccessfulScan } = require(path.join("..", "api", "scan-access"));
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    let finalizeCalls = 0;
    let usageEventPosts = 0;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("/rest/v1/rpc/finalize_scan_credit_reservation")) {
          finalizeCalls += 1;
          return fetchResponse(200, [{
            event_id: "smoke-finalized-credit-event",
            reservation_event_id: "smoke-credit-reservation",
            idempotency_state: finalizeCalls === 1 ? "finalized" : "already_finalized"
          }]);
        }
        if (requestUrl.endsWith("/rest/v1/usage_events")) {
          usageEventPosts += 1;
          return fetchResponse(201, [{ id: `smoke-usage-${usageEventPosts}` }]);
        }
        throw new Error(`Unexpected finalization request: ${requestUrl} ${options.method || "GET"}`);
      };

      const reservation = {
        reserved: true,
        eventId: "smoke-credit-reservation",
        idempotencyState: "new",
        ownsReservation: true
      };
      await recordSuccessfulScan("smoke-user", "smoke-access-token", null, "quick", 2, "analyze-job-reserved-credit", "smoke-finalize-request", "a".repeat(64), reservation);
      await recordSuccessfulScan("smoke-user", "smoke-access-token", null, "quick", 2, "analyze-job-reserved-credit", "smoke-finalize-request", "a".repeat(64), reservation);

      if (finalizeCalls !== 2 || usageEventPosts !== 1) {
        throw new Error(`Expected two finalize RPC calls but one usage event insert: ${JSON.stringify({ finalizeCalls, usageEventPosts })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
    }
  });

  await test("atomic scan settlement retries a lost response and returns the committed result", async () => {
    const { completeScanCreditReservation } = require(path.join("..", "api", "scan-access"));
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    let settlementCalls = 0;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";

      global.fetch = async (url) => {
        const requestUrl = String(url || "");
        if (!requestUrl.includes("/rest/v1/rpc/complete_scan_credit_reservation")) {
          throw new Error(`Unexpected settlement retry request: ${requestUrl}`);
        }
        settlementCalls += 1;
        if (settlementCalls === 1) {
          throw new TypeError("simulated lost settlement response");
        }
        return fetchResponse(200, [{
          completion_event_id: "smoke-committed-completion",
          reservation_event_id: "smoke-credit-reservation",
          scan_result_id: "smoke-committed-scan-result",
          idempotency_state: "already_completed"
        }]);
      };

      const settlement = await completeScanCreditReservation(
        "smoke-user",
        { reserved: true, eventId: "smoke-credit-reservation" },
        { user_id: "smoke-user", result_json: { ok: true } },
        "analyze-job-reserved-credit",
        "smoke-settlement-retry",
        "a".repeat(64)
      );
      if (settlementCalls !== 2 || settlement.scanResultId !== "smoke-committed-scan-result" || settlement.idempotencyState !== "already_completed") {
        throw new Error(`Lost response should replay the committed settlement: ${JSON.stringify({ settlementCalls, settlement })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
    }
  });

  await test("POST /api/analyze-job blocked credit allowance does not reserve, charge, or call AI", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      canRunAllowance: {
        allowed: false,
        reason: "SCAN_LIMIT_REACHED",
        error: "SCAN_LIMIT_REACHED",
        message: "You do not have enough credits for this scan.",
        creditsRemaining: 0
      }
    });
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_QUICK"
    ]);
    const originalFetch = global.fetch;
    let aiCalled = false;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) aiCalled = true;
        return persistenceFetch(url, options) || originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-insufficient-no-charge",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 402);
      expectError(response, "SCAN_LIMIT_REACHED");
      if (harness.reserveCalls.length !== 0 || harness.recordCalls.length !== 0 || aiCalled) {
        throw new Error(`Blocked allowance must not reserve, record, or call AI: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          recordCalls: harness.recordCalls.length,
          aiCalled
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job reservation-time insufficient credits blocks before AI without refund", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      reserveScanCredits: async () => {
        const error = new Error("You do not have enough credits for this scan.");
        error.code = "SCAN_LIMIT_REACHED";
        error.statusCode = 402;
        throw error;
      }
    });
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_QUICK"
    ]);
    const originalFetch = global.fetch;
    let aiCalled = false;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) aiCalled = true;
        return persistenceFetch(url, options) || originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-reservation-insufficient-no-charge",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 402);
      expectError(response, "SCAN_LIMIT_REACHED");
      if (harness.reserveCalls.length !== 1 || harness.recordCalls.length !== 0 || harness.refundCalls.length !== 0 || aiCalled) {
        throw new Error(`Reservation-time insufficient credits must stop before AI without success or refund side effects: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          recordCalls: harness.recordCalls.length,
          refundCalls: harness.refundCalls.length,
          aiCalled
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job refunds normal credit reservation when AI fails", async () => {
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
    let openAiCalls = 0;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          openAiCalls += 1;
          throw new Error("simulated provider outage");
        }
        return persistenceFetch(url, options) || originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-normal-refund-on-ai-failure",
        scan_type: "quick",
        job_text: validJobText()
      });
      if (response.status < 500) {
        throw new Error(`Expected provider failure status, received ${response.status}.`);
      }
      if (harness.reserveCalls.length !== 1 || harness.refundCalls.length !== 1 || harness.recordCalls.length !== 0 || openAiCalls !== 1) {
        throw new Error(`Failed scan should refund exactly one owned reservation and not record success: ${JSON.stringify({
          reserveCalls: harness.reserveCalls.length,
          refundCalls: harness.refundCalls.length,
          recordCalls: harness.recordCalls.length,
          openAiCalls
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job successful scan costs remain unchanged", async () => {
    const harness = loadAnalyzeJobWithMockAuth({ allowedScanTypes: ["quick", "full_cv", "deep"] });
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
    const openAiCalls = [];
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "smoke-cost-scan-result" });

      global.fetch = async (url, options = {}) => {
        if (String(url || "").includes("api.openai.com")) {
          openAiCalls.push(String(url || ""));
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        const persistenceResponse = persistenceFetch(url, options);
        if (persistenceResponse) return persistenceResponse;
        return originalFetch(url);
      };

      const cases = [
        { scanType: "quick", expectedCost: 2 },
        { scanType: "full", expectedCost: 5 },
        { scanType: "deep", expectedCost: 10 }
      ];
      for (const item of cases) {
        const response = await harness.postAnalyze({
          request_id: `smoke-${item.scanType}-cost-unchanged`,
          scan_type: item.scanType,
          job_text: validJobText(),
          plan: "pro",
          credits_remaining: 999,
          creditsAllowed: 999,
          creditCost: 0
        });
        expectStatus(response, 200);
        if (response.json?.credits_charged !== item.expectedCost) {
          throw new Error(`${item.scanType} scan should still charge ${item.expectedCost} credits, received ${response.json?.credits_charged}.`);
        }
      }
      for (let index = 0; index < cases.length; index += 1) {
        const item = cases[index];
        if (harness.reserveCalls[index]?.[3] !== item.expectedCost || harness.recordCalls[index]?.[4] !== item.expectedCost) {
          throw new Error(`Reservation/finalization should use the unchanged ${item.scanType} scan cost: ${JSON.stringify({
            reservedCost: harness.reserveCalls[index]?.[3],
            recordedCost: harness.recordCalls[index]?.[4],
            expectedCost: item.expectedCost
          })}`);
        }
        if (harness.recordCalls[index]?.[2] !== `smoke-cost-scan-result-${index + 1}`) {
          throw new Error(`Expected ${item.scanType} credit finalization to use the stored scan id, received ${harness.recordCalls[index]?.[2]}.`);
        }
      }
      if (openAiCalls.length !== cases.length) {
        throw new Error(`Expected one AI call per successful fresh scan, received ${openAiCalls.length}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job saves structured scan columns through service role", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      allowedScanTypes: ["quick", "full_cv", "deep"],
      userId: "smoke-structured-scan-user"
    });
    const env = preserveEnv([
      "ROLESIFT_USE_OPENAI",
      "ROLE" + "CHECK_USE_OPENAI",
      "OPENAI_API_KEY",
      "OPENAI_MODEL",
      "OPENAI_MODEL_FULL",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    const insertBodies = [];
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_FULL = "gpt-smoke";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("api.openai.com")) {
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                role_category: "commercial analyst",
                sector: "retail",
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        if (requestUrl.includes("/rest/v1/scan_results?")) {
          return fetchResponse(200, []);
        }
        if (requestUrl.endsWith("/rest/v1/scan_results") && String(options.method || "").toUpperCase() === "POST") {
          if (options.headers?.Authorization !== "Bearer smoke-service-role-key" || options.headers?.apikey !== "smoke-service-role-key") {
            throw new Error("Structured scan persistence must use the service-role Supabase token.");
          }
          const body = JSON.parse(String(options.body || "{}"));
          insertBodies.push(body);
          return fetchResponse(201, [{ id: "smoke-structured-scan-result", ...body }]);
        }
        throw new Error(`Unexpected structured scan persistence request: ${requestUrl} ${options.method || "GET"}`);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-structured-scan-save",
        scan_type: "full",
        job_text: validJobText(),
        jobMetadata: {
          title: "Graduate Commercial Analyst",
          company: "Example Retail",
          sourceUrl: "https://example.com/jobs/commercial-analyst"
        }
      });
      expectStatus(response, 200);
      if (response.json?.cache_stored !== true || response.json?.scan_result_id !== "smoke-structured-scan-result") {
        throw new Error(`Expected structured scan to be stored, received ${JSON.stringify(response.json)}`);
      }
      if (harness.recordCalls.length !== 1 || harness.recordCalls[0]?.[2] !== "smoke-structured-scan-result") {
        throw new Error(`Expected credit finalization to link to stored structured scan id, received ${JSON.stringify(harness.recordCalls)}.`);
      }
      if (insertBodies.length !== 1) {
        throw new Error(`Expected exactly one scan_results insert, received ${insertBodies.length}.`);
      }
      const body = insertBodies[0];
      if (body.user_id !== "smoke-structured-scan-user" || body.scan_level !== "full" || body.scan_type !== "full") {
        throw new Error(`Structured scan insert was not linked to the authenticated user and scan level: ${JSON.stringify(body)}`);
      }
      if (!/^[a-f0-9]{64}$/.test(body.job_description_hash || "") || !/^[a-f0-9]{64}$/.test(body.job_fingerprint || "")) {
        throw new Error("Structured scan insert should store SHA-256 fingerprints, not raw job text.");
      }
      if (body.job_title !== "Graduate Commercial Analyst" || body.company !== "Example Retail") {
        throw new Error(`Structured scan insert should include lightweight job labels: ${JSON.stringify(body)}`);
      }
      if (
        body.source_mode !== "manual_paste" ||
        body.source_domain !== "example.com" ||
        body.restricted_source !== true ||
        body.eligible_for_shared_job_inventory !== false ||
        body.description_state !== "manual_paste" ||
        body.scan_quality !== "manual_paste" ||
        body.extraction_method !== "manual_paste" ||
        body.private_to_user !== true
      ) {
        throw new Error(`Structured scan insert should include private source/history metadata: ${JSON.stringify(body)}`);
      }
      if (body.role_category !== "commercial analyst" || body.sector !== "retail" || body.recommended_action !== "apply_after_tailoring") {
        throw new Error(`Structured scan insert missed normalized evidence fields: ${JSON.stringify(body)}`);
      }
      if (!Array.isArray(body.matched_skills) || !body.matched_skills.includes("Excel reporting")) {
        throw new Error(`Structured scan insert should include matched skill evidence: ${JSON.stringify(body.matched_skills)}`);
      }
      if (!Array.isArray(body.missing_skills) || !body.missing_skills.includes("SQL")) {
        throw new Error(`Structured scan insert should include missing skill evidence: ${JSON.stringify(body.missing_skills)}`);
      }
      for (const scoreColumn of ["overall_score", "education_score", "skills_score", "experience_score", "seniority_score", "risk_score", "application_roi_score"]) {
        if (!Number.isFinite(body[scoreColumn]) || body[scoreColumn] < 0 || body[scoreColumn] > 100) {
          throw new Error(`Structured scan insert should include backend-calculated ${scoreColumn}, received ${body[scoreColumn]}.`);
        }
      }
      if (body.score_explanation_inputs?.ruleset_version !== "rolesift_scoring_rules_v1") {
        throw new Error(`Structured scan insert should include deterministic score explanation inputs: ${JSON.stringify(body.score_explanation_inputs)}`);
      }
      if (!body.result_json?.structuredScanAnalysis || body.result_json.structuredScanAnalysis.role_category !== "commercial analyst" || !body.result_json?.roleSiftScoring) {
        throw new Error("Structured scan insert should retain structuredScanAnalysis and roleSiftScoring inside result_json for current UI/cache compatibility.");
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job refunds reservation and fails when fresh scan storage fails", async () => {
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
    let openAiCalls = 0;
    let insertAttempts = 0;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("api.openai.com")) {
          openAiCalls += 1;
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        if (requestUrl.includes("/rest/v1/scan_results?")) {
          return fetchResponse(200, []);
        }
        if (requestUrl.endsWith("/rest/v1/scan_results") && String(options.method || "").toUpperCase() === "POST") {
          insertAttempts += 1;
          return fetchResponse(500, { message: "simulated scan_results insert failure" });
        }
        throw new Error(`Unexpected storage-failure request: ${requestUrl} ${options.method || "GET"}`);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-storage-failure-refund",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 503);
      expectError(response, "SCAN_RESULT_STORAGE_FAILED");
      if (response.json?.ok !== false || response.json?.result || response.json?.cache_stored === true) {
        throw new Error(`Storage failure must not return a successful scan payload: ${JSON.stringify(response.json)}.`);
      }
      if (openAiCalls !== 1 || insertAttempts !== 1 || harness.reserveCalls.length !== 1 || harness.refundCalls.length !== 1 || harness.recordCalls.length !== 0) {
        throw new Error(`Storage failure should refund exactly one owned reservation without finalizing credits: ${JSON.stringify({
          openAiCalls,
          insertAttempts,
          reserveCalls: harness.reserveCalls.length,
          refundCalls: harness.refundCalls.length,
          recordCalls: harness.recordCalls.length
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job accepts an idempotent completed settlement after a lost response", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      completeScanCreditReservation: async (_userId, reservation) => ({
        completionEventId: "smoke-existing-completion-event",
        reservationEventId: reservation.eventId,
        scanResultId: "smoke-existing-settled-scan-result",
        idempotencyState: "already_completed"
      })
    });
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
    let cacheLookups = 0;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("api.openai.com")) {
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        if (requestUrl.includes("/rest/v1/scan_results?")) {
          cacheLookups += 1;
          return fetchResponse(200, []);
        }
        throw new Error(`Unexpected lost-settlement-response request: ${requestUrl} ${options.method || "GET"}`);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-lost-settlement-response",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 200);
      if (response.json?.scan_result_id !== "smoke-existing-settled-scan-result" || response.json?.cache_stored !== true) {
        throw new Error(`Lost-response recovery should return the settled scan id: ${JSON.stringify(response.json)}.`);
      }
      if (cacheLookups !== 1 || harness.settlementCalls.length !== 1 || harness.recordCalls.length !== 1 || harness.recordCalls[0]?.[2] !== "smoke-existing-settled-scan-result" || harness.refundCalls.length !== 0) {
        throw new Error(`Lost settlement responses must replay completion without saving or refunding again: ${JSON.stringify({
          cacheLookups,
          settlementCalls: harness.settlementCalls.length,
          recordCalls: harness.recordCalls,
          refundCalls: harness.refundCalls.length
        })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job does not refund finalized reservation after response-stage error", async () => {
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
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "smoke-post-finalization-scan-result" });

      global.fetch = async (url, options = {}) => {
        if (String(url || "").includes("api.openai.com")) {
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        const persistenceResponse = persistenceFetch(url, options);
        if (persistenceResponse) return persistenceResponse;
        return originalFetch(url, options);
      };

      const response = await harness.postAnalyzeWithResponseOptions({
        request_id: "smoke-post-finalization-response-error",
        scan_type: "quick",
        job_text: validJobText()
      }, { throwOnceOnStatusCode: 200 });

      expectStatus(response, 500);
      if (harness.recordCalls.length !== 1 || harness.recordCalls[0]?.[2] !== "smoke-post-finalization-scan-result-1") {
        throw new Error(`Expected reservation to finalize with stored scan id before response failure: ${JSON.stringify(harness.recordCalls)}.`);
      }
      if (harness.refundCalls.length !== 0) {
        throw new Error(`Finalized reservation must not be refunded by response-stage errors, received ${harness.refundCalls.length}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job reserves invite access allowance before AI and records success once", async () => {
    let betaReservedBeforeAi = false;
    const harness = loadAnalyzeJobWithMockAuth({
      currentPlan: "beta",
      creditsAllowed: 30,
      creditsRemaining: 30,
      allowedScanTypes: ["quick", "full_cv", "deep"],
      reserveScanCredits: async (_userId, allowance, scanType, creditCost) => {
        if (allowance.currentPlan !== "beta") throw new Error("Expected invite access allowance.");
        const expectedCost = scanCost(scanType);
        if (creditCost !== expectedCost) throw new Error(`Invite access ${scanType} should reserve ${expectedCost} credits, received ${creditCost}.`);
        betaReservedBeforeAi = true;
        return {
          reserved: true,
          eventId: "smoke-private-beta-reservation",
          creditsDelta: -creditCost,
          creditsRemaining: Math.max(0, Number(allowance.creditsRemaining || 0) - creditCost),
          source: "scan_credit_events_rpc"
        };
      }
    });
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
    const openAiCalls = [];
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "smoke-private-beta-scan-result" });

      global.fetch = async (url, options = {}) => {
        if (String(url || "").includes("api.openai.com")) {
          if (!betaReservedBeforeAi) throw new Error("AI was called before invite access reservation.");
          openAiCalls.push(String(url || ""));
          return {
            ok: true,
            json: async () => ({
              output_text: JSON.stringify(validStructuredScanForOpenAiRequest(options, {
                recommended_action: "apply_after_tailoring"
              }))
            })
          };
        }
        const persistenceResponse = persistenceFetch(url, options);
        if (persistenceResponse) return persistenceResponse;
        return originalFetch(url, options);
      };

      const cases = [
        { scanType: "quick", expectedCost: 2 },
        { scanType: "full", expectedCost: 5 },
        { scanType: "deep", expectedCost: 10 }
      ];
      for (const item of cases) {
        betaReservedBeforeAi = false;
        const response = await harness.postAnalyze({
          request_id: `smoke-private-beta-${item.scanType}-reserve-before-ai`,
          scan_type: item.scanType,
          job_text: validJobText()
        });
        expectStatus(response, 200);
        if (response.json?.credits_charged !== item.expectedCost) {
          throw new Error(`Invite access ${item.scanType} should charge ${item.expectedCost} credits, received ${response.json?.credits_charged}.`);
        }
      }
      if (harness.reserveCalls.length !== cases.length) {
        throw new Error(`Expected one invite access reservation, received ${harness.reserveCalls.length}.`);
      }
      if (openAiCalls.length !== cases.length) {
        throw new Error(`Expected one AI call after reservation, received ${openAiCalls.length}.`);
      }
      if (harness.recordCalls.length !== cases.length) {
        throw new Error(`Expected one successful scan record, received ${harness.recordCalls.length}.`);
      }
      cases.forEach((item, index) => {
        const source = String(harness.recordCalls[index]?.[5] || "");
        if (!source.includes("private-beta") || !source.includes("reserved-credit")) {
          throw new Error(`Expected successful invite access scan to use reserved-credit source, received ${source}.`);
        }
        if (harness.reserveCalls[index]?.[3] !== item.expectedCost || harness.recordCalls[index]?.[4] !== item.expectedCost) {
          throw new Error(`Invite access ${item.scanType} should reserve/finalize ${item.expectedCost} credits, received ${JSON.stringify({
            reservedCost: harness.reserveCalls[index]?.[3],
            recordedCost: harness.recordCalls[index]?.[4]
          })}.`);
        }
        if (harness.recordCalls[index]?.[2] !== `smoke-private-beta-scan-result-${index + 1}`) {
          throw new Error(`Expected invite access ${item.scanType} finalization to link to stored scan id, received ${harness.recordCalls[index]?.[2]}.`);
        }
      });
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job blocks exhausted invite access allowance before AI", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      currentPlan: "beta",
      reserveScanCredits: async () => {
        const error = new Error("You do not have enough invite-access credits for this scan.");
        error.code = "SCAN_LIMIT_REACHED";
        error.statusCode = 402;
        throw error;
      }
    });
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
    let aiCalled = false;
    try {
      process.env.ROLESIFT_USE_OPENAI = "true";
      delete process.env["ROLE" + "CHECK_USE_OPENAI"];
      process.env.OPENAI_API_KEY = "smoke-openai-key";
      process.env.OPENAI_MODEL = "gpt-smoke";
      process.env.OPENAI_MODEL_QUICK = "gpt-smoke";
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          aiCalled = true;
        }
        return persistenceFetch(url, options) || originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-private-beta-exhausted-before-ai",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 402);
      expectError(response, "SCAN_LIMIT_REACHED");
      if (aiCalled) throw new Error("AI provider should not be called when invite access reservation fails.");
      if (harness.recordCalls.length !== 0) throw new Error("Blocked invite access scan must not record success.");
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job refunds invite access reservation when AI fails", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      currentPlan: "beta",
      reserveScanCredits: async () => ({
        reserved: true,
        privateBetaReservation: true,
        eventId: "smoke-private-beta-failed-reservation",
        creditsRemaining: 0,
        source: "private_beta_access_rpc"
      })
    });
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
      setSmokeSupabasePersistenceEnv();
      const persistenceFetch = createScanPersistenceFetchMock();

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          throw new Error("simulated provider outage");
        }
        return persistenceFetch(url, options) || originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-private-beta-refund-on-ai-failure",
        scan_type: "quick",
        job_text: validJobText()
      });
      if (response.status < 500) {
        throw new Error(`Expected provider failure status, received ${response.status}.`);
      }
      if (harness.refundCalls.length !== 1) {
        throw new Error(`Expected invite access reservation refund, received ${harness.refundCalls.length}.`);
      }
      if (harness.recordCalls.length !== 0) {
        throw new Error("Failed invite access scan must not record a successful scan.");
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/auth/extension-exchange rejects replayed extension auth codes through shared store", async () => {
    const harness = loadAuthRoutesWithMockSupabase();
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "EXTENSION_AUTH_CODE_SECRET",
      "ROLESIFT_REQUIRE_EXTENSION_AUTH_REPLAY_STORE",
      "NODE_ENV",
      "VERCEL_ENV"
    ]);
    const originalFetch = global.fetch;
    const replayRows = new Map();
    const replayRequests = [];
    const state = "smoke-extension-auth-state-token";
    const mismatchState = "smoke-extension-auth-other-state";
    const extensionRedirectUri = "https://bcfdfkgonaljdogklcbopkpfflbicdol.chromiumapp.org/auth-callback";
    const privateTestExtensionId = "acbejamelfjgaknicnlfpdnlbffggfgi";
    const privateTestRedirectUri = `https://${privateTestExtensionId}.chromiumapp.org/auth-callback`;

    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";
      process.env.EXTENSION_AUTH_CODE_SECRET = "smoke-extension-auth-code-secret-minimum-32-bytes";
      process.env.ROLESIFT_REQUIRE_EXTENSION_AUTH_REPLAY_STORE = "true";
      delete process.env.VERCEL_ENV;
      delete process.env.NODE_ENV;

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("/rest/v1/extension_auth_code_exchanges?expires_at=lt.")) {
          return fetchResponse(204, null);
        }
        if (requestUrl.endsWith("/rest/v1/extension_auth_code_exchanges")) {
          const body = JSON.parse(String(options.body || "{}"));
          replayRequests.push(body);
          assertReplayRowDoesNotStoreSecrets(body);
          if (replayRows.has(body.jti_hash)) {
            return fetchResponse(409, {
              code: "23505",
              message: "duplicate key value violates unique constraint"
            });
          }
          replayRows.set(body.jti_hash, body);
          return fetchResponse(201, null);
        }
        throw new Error(`Unexpected Supabase replay-store request: ${requestUrl}`);
      };

      const created = await harness.postAuth("extension-code", {
        state,
        redirect_uri: extensionRedirectUri,
        refresh_token: "smoke-refresh-token",
        expires_in: 3600
      });
      expectStatus(created, 200);
      if (!created.json?.code) throw new Error("Expected extension-code to return an encrypted auth code.");

      const invalidRedirect = await harness.postAuth("extension-code", {
        state,
        redirect_uri: "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.chromiumapp.org/auth-callback",
        refresh_token: "smoke-refresh-token-invalid",
        expires_in: 3600
      });
      expectStatus(invalidRedirect, 400);
      if (invalidRedirect.json?.error !== "Invalid extension redirect audience.") {
        throw new Error(`Expected invalid extension redirect_uri to be rejected, received ${JSON.stringify(invalidRedirect.json)}.`);
      }

      const privateTestCreated = await harness.postAuth("extension-code", {
        state,
        redirect_uri: privateTestRedirectUri,
        refresh_token: "smoke-private-test-refresh-token",
        expires_in: 3600
      });
      expectStatus(privateTestCreated, 200);
      const privateTestExchange = await harness.postAuth("extension-exchange", {
        state,
        code: privateTestCreated.json.code,
        redirect_uri: privateTestRedirectUri
      }, {
        origin: `chrome-extension://${privateTestExtensionId}`
      });
      expectStatus(privateTestExchange, 200);

      const redirectMismatchCreated = await harness.postAuth("extension-code", {
        state,
        redirect_uri: extensionRedirectUri,
        refresh_token: "smoke-refresh-token-redirect-mismatch",
        expires_in: 3600
      });
      expectStatus(redirectMismatchCreated, 200);
      const beforeRedirectMismatchRequests = replayRequests.length;
      const redirectMismatchExchange = await harness.postAuth("extension-exchange", {
        state,
        code: redirectMismatchCreated.json.code,
        redirect_uri: privateTestRedirectUri
      });
      expectStatus(redirectMismatchExchange, 400);
      if (redirectMismatchExchange.json?.error !== "Invalid extension redirect audience.") {
        throw new Error(`Expected mismatched extension redirect_uri to be rejected, received ${JSON.stringify(redirectMismatchExchange.json)}.`);
      }
      if (replayRequests.length !== beforeRedirectMismatchRequests) {
        throw new Error("Redirect URI mismatch should fail before consuming the auth code in the replay store.");
      }

      const firstExchange = await harness.postAuth("extension-exchange", {
        state,
        code: created.json.code,
        redirect_uri: extensionRedirectUri
      });
      expectStatus(firstExchange, 200);
      if (firstExchange.json?.access_token !== "smoke-access-token" || firstExchange.json?.refresh_token !== "smoke-refresh-token") {
        throw new Error("Expected first exchange to return the original session tokens.");
      }

      const replayExchange = await harness.postAuth("extension-exchange", {
        state,
        code: created.json.code,
        redirect_uri: extensionRedirectUri
      });
      expectStatus(replayExchange, 400);
      expectError(replayExchange, "AUTH_CODE_REPLAYED");

      const mismatchCreated = await harness.postAuth("extension-code", {
        state,
        redirect_uri: extensionRedirectUri,
        refresh_token: "smoke-refresh-token-2",
        expires_in: 3600
      });
      expectStatus(mismatchCreated, 200);
      const beforeMismatchRequests = replayRequests.length;
      const mismatchedState = await harness.postAuth("extension-exchange", {
        state: mismatchState,
        code: mismatchCreated.json.code,
        redirect_uri: extensionRedirectUri
      });
      expectStatus(mismatchedState, 400);
      if (replayRequests.length !== beforeMismatchRequests) {
        throw new Error("State mismatch should fail before consuming the auth code in the replay store.");
      }
      if (replayRows.size !== 2) {
        throw new Error(`Expected two shared replay records after production and private-test exchanges, received ${replayRows.size}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/auth/signup requires Terms and age confirmation before upstream calls", async () => {
    const harness = loadAuthRoutesWithMockSupabase();
    const originalFetch = global.fetch;
    const env = preserveEnv([
      "VERCEL_ENV",
      "ROLESIFT_PRIVACY_CONTROLLER_NAME",
      "ROLESIFT_PRIVACY_CONTROLLER_ADDRESS"
    ]);
    let upstreamCalls = 0;
    try {
      global.fetch = async () => {
        upstreamCalls += 1;
        throw new Error("Signup confirmation failures must not call an upstream service.");
      };

      const missingTerms = await harness.postAuth("signup", {
        email: "missing-terms@example.com",
        password: "correct-horse-battery-staple",
        inviteCode: "ACCESS20",
        ageConfirmed: true
      });
      expectStatus(missingTerms, 400);
      expectError(missingTerms, "SIGNUP_TERMS_REQUIRED");

      const missingAge = await harness.postAuth("signup", {
        email: "missing-age@example.com",
        password: "correct-horse-battery-staple",
        inviteCode: "ACCESS20",
        termsAccepted: true
      });
      expectStatus(missingAge, 400);
      expectError(missingAge, "SIGNUP_AGE_CONFIRMATION_REQUIRED");

      process.env.VERCEL_ENV = "production";
      delete process.env.ROLESIFT_PRIVACY_CONTROLLER_NAME;
      delete process.env.ROLESIFT_PRIVACY_CONTROLLER_ADDRESS;
      const missingPrivacyController = await harness.postAuth("signup", {
        email: "missing-controller@example.com",
        password: "correct-horse-battery-staple",
        inviteCode: "ACCESS20",
        termsAccepted: true,
        ageConfirmed: true
      });
      expectStatus(missingPrivacyController, 503);
      expectError(missingPrivacyController, "SIGNUP_PRIVACY_CONFIGURATION_REQUIRED");

      if (upstreamCalls !== 0) {
        throw new Error(`Expected confirmation failures before upstream calls, received ${upstreamCalls}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/auth/signup preserves created account when invite redemption needs recovery", async () => {
    const harness = loadAuthRoutesWithMockSupabase();
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    const createdUserId = "44444444-4444-4444-8444-444444444444";
    let signupCalls = 0;
    let redemptionCalls = 0;
    let signupRequestBody = null;
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.includes("/rest/v1/invite_codes?")) {
          return fetchResponse(200, [{
            id: "55555555-5555-4555-8555-555555555555",
            code: "ACCESS20",
            current_redemptions: 1,
            max_redemptions: 20,
            expires_at: null,
            is_active: true
          }]);
        }
        if (requestUrl.includes("/auth/v1/signup")) {
          signupCalls += 1;
          signupRequestBody = JSON.parse(String(options.body || "{}"));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              user: {
                id: createdUserId,
                email: "signup-recovery@example.com"
              }
            })
          };
        }
        if (requestUrl.endsWith("/rest/v1/rpc/redeem_invite_code")) {
          redemptionCalls += 1;
          return fetchResponse(503, {
            code: "PGRST002",
            message: "temporary database outage"
          });
        }
        throw new Error(`Unexpected signup recovery request: ${requestUrl}`);
      };

      const response = await harness.postAuth("signup", {
        email: "signup-recovery@example.com",
        password: "correct-horse-battery-staple",
        inviteCode: " access20 ",
        termsAccepted: true,
        ageConfirmed: true
      });
      expectStatus(response, 200);
      if (!response.json?.ok || response.json?.user?.id !== createdUserId) {
        throw new Error(`Successful account creation must be preserved, received ${JSON.stringify(response.json)}.`);
      }
      if (response.json?.inviteRecoveryRequired !== true || response.json?.inviteCodeStatus?.status !== "not_applied") {
        throw new Error(`Failed invite redemption must return an explicit recovery state, received ${JSON.stringify(response.json)}.`);
      }
      if (signupCalls !== 1 || redemptionCalls !== 1) {
        throw new Error(`Expected one signup and one redemption attempt, received ${JSON.stringify({ signupCalls, redemptionCalls })}.`);
      }
      if (
        signupRequestBody?.data?.terms_version !== "2026-07-31" ||
        signupRequestBody?.data?.privacy_notice_version_presented !== "2026-07-31" ||
        signupRequestBody?.data?.age_18_confirmed !== true ||
        !signupRequestBody?.data?.terms_accepted_at
      ) {
        throw new Error(`Signup must record canonical confirmation metadata, received ${JSON.stringify(signupRequestBody?.data || {})}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/auth/invite-code redeems access for authenticated users", async () => {
    const harness = loadAuthRoutesWithMockSupabase();
    const env = preserveEnv([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    const rpcBodies = [];
    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";

      global.fetch = async (url, options = {}) => {
        const requestUrl = String(url || "");
        if (requestUrl.endsWith("/rest/v1/rpc/redeem_invite_code")) {
          const body = JSON.parse(String(options.body || "{}"));
          rpcBodies.push(body);
          return fetchResponse(200, [{
            ok: true,
            status: "already_redeemed",
            credits_granted: 0,
            redemption_id: "22222222-2222-4222-8222-222222222222",
            credit_event_id: "33333333-3333-4333-8333-333333333333"
          }]);
        }
        throw new Error(`Unexpected invite-code request: ${requestUrl}`);
      };

      const response = await harness.postAuth("invite-code", {
        inviteCode: " access20 "
      });
      expectStatus(response, 200);
      if (!response.json?.ok || response.json?.inviteCodeStatus?.status !== "already_redeemed") {
        throw new Error(`Expected authenticated invite-code route to accept already-redeemed repair, received ${JSON.stringify(response.json)}.`);
      }
      if (rpcBodies.length !== 1) {
        throw new Error(`Expected one invite-code redemption RPC call, received ${rpcBodies.length}.`);
      }
      if (rpcBodies[0].target_code !== "ACCESS20") {
        throw new Error(`Expected normalized invite code ACCESS20, received ${rpcBodies[0].target_code}.`);
      }
      if (rpcBodies[0].target_user_id !== "00000000-0000-4000-8000-000000000001") {
        throw new Error("Authenticated invite-code route should redeem for the backend-authenticated user.");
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
    const first = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    const second = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    const third = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
    if (!first.allowed || !second.allowed || third.allowed || third.retryAfterSeconds < 1) {
      throw new Error(`Rate limiter did not block as expected: ${JSON.stringify({ first, second, third })}`);
    }
  });

  await test("persistent rate limiter calls shared Supabase RPC without raw keys", async () => {
    const { checkRateLimit } = require(path.join("..", "api", "rate-limit"));
    const env = preserveEnv([
      "ROLESIFT_RATE_LIMIT_STORE",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY"
    ]);
    const originalFetch = global.fetch;
    let calls = 0;
    try {
      process.env.ROLESIFT_RATE_LIMIT_STORE = "supabase";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";
      global.fetch = async (url, options = {}) => {
        if (!String(url || "").includes("/rest/v1/rpc/consume_api_rate_limit")) {
          throw new Error(`Unexpected rate-limit request URL: ${url}`);
        }
        const body = JSON.parse(String(options.body || "{}"));
        if (String(body.target_key_hash || "").includes("203.0.113")) {
          throw new Error("Persistent rate limiter sent a raw IP instead of a hashed key.");
        }
        calls += 1;
        const allowed = calls <= 2;
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          text: async () => JSON.stringify([{
            allowed,
            limit_count: 2,
            remaining_count: allowed ? Math.max(0, 2 - calls) : 0,
            retry_after_seconds: allowed ? 0 : 60
          }])
        };
      };
      const req = {
        headers: { "x-forwarded-for": "203.0.113.77" },
        socket: { remoteAddress: "203.0.113.77" }
      };
      const namespace = `smoke:persistent-rate-limit:${Date.now()}:${Math.random()}`;
      const first = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
      const second = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
      const third = await checkRateLimit(req, { namespace, windowMs: 60_000, max: 2 });
      if (!first.allowed || !second.allowed || third.allowed || third.retryAfterSeconds !== 60 || calls !== 3) {
        throw new Error(`Persistent rate limiter did not return expected results: ${JSON.stringify({ first, second, third, calls })}`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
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

  await test("paid checkout launch flags use backend source of truth and public display hint", async () => {
    const {
      isPaidCheckoutEnabled,
      isPublicPaidCheckoutEnabled
    } = require(path.join("..", "api", "paid-checkout-config"));
    const env = preserveEnv([
      "PAID_CHECKOUT_ENABLED",
      "PUBLIC_PAID_CHECKOUT_ENABLED",
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT"
    ]);
    try {
      delete process.env.PAID_CHECKOUT_ENABLED;
      process.env.ROLESIFT_ENABLE_STRIPE_CHECKOUT = "true";
      process.env.PUBLIC_PAID_CHECKOUT_ENABLED = "false";
      if (!isPaidCheckoutEnabled(process.env)) {
        throw new Error("Legacy checkout flag should remain a fallback when PAID_CHECKOUT_ENABLED is unset.");
      }
      if (isPublicPaidCheckoutEnabled(process.env)) {
        throw new Error("Public display flag should stay false unless PUBLIC_PAID_CHECKOUT_ENABLED is true.");
      }

      process.env.PAID_CHECKOUT_ENABLED = "false";
      process.env.PUBLIC_PAID_CHECKOUT_ENABLED = "true";
      if (isPaidCheckoutEnabled(process.env)) {
        throw new Error("PAID_CHECKOUT_ENABLED=false must override the legacy backend checkout flag.");
      }
      if (!isPublicPaidCheckoutEnabled(process.env)) {
        throw new Error("PUBLIC_PAID_CHECKOUT_ENABLED=true should enable only the public display hint.");
      }
    } finally {
      restoreEnv(env);
    }
  });

  await test("pricing UI uses public paid checkout config instead of a hardcoded off switch", async () => {
    const appSource = fs.readFileSync(path.join(PROJECT_ROOT, "site", "app.js"), "utf8");
    if (/function\s+isPaidCheckoutLive\s*\(\)\s*\{\s*return\s+false\s*;?\s*\}/.test(appSource)) {
      throw new Error("Pricing UI still hardcodes paid checkout off.");
    }
    if (!appSource.includes("paidCheckoutEnabled") || !appSource.includes("PAID_CHECKOUT_UNAVAILABLE_MESSAGE")) {
      throw new Error("Pricing UI should read the public paid checkout display flag and show safe disabled messaging.");
    }
  });

  await test("POST /api/create-checkout-session blocks paid checkout when launch switch is disabled", async () => {
    const { PAID_CHECKOUT_DISABLED_MESSAGE } = require("../api/paid-checkout-config");
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv(stripeBillingEnvKeys());
    try {
      process.env.PAID_CHECKOUT_ENABLED = "false";
      process.env.PUBLIC_PAID_CHECKOUT_ENABLED = "true";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 403);
      expectError(response, "CHECKOUT_DISABLED_FOR_LIMITED_ACCESS");
      if (response.json?.message !== PAID_CHECKOUT_DISABLED_MESSAGE) {
        throw new Error(`Expected safe disabled checkout message, received ${JSON.stringify(response.json)}.`);
      }
      if (harness.stripeCalls.keys.length || harness.stripeCalls.checkoutSessions.length || harness.stripeCalls.customerCreates.length) {
        throw new Error("Disabled checkout must fail before loading Stripe or creating Stripe resources.");
      }
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session blocks purchases after account deletion is accepted", async () => {
    const harness = loadCheckoutWithMockAuth({ deletionAccepted: true });
    const env = preserveEnv(stripeBillingEnvKeys());
    try {
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 409);
      expectError(response, "ACCOUNT_DELETION_IN_PROGRESS");
      if (harness.stripeCalls.keys.length || harness.stripeCalls.checkoutSessions.length || harness.stripeCalls.customerCreates.length) {
        throw new Error("Accepted account deletion must block checkout before loading Stripe or creating resources.");
      }
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session missing Stripe config returns STRIPE_NOT_CONFIGURED", async () => {
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv([
      "PAID_CHECKOUT_ENABLED",
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT",
      "STRIPE_SECRET_KEY",
      "STRIPE_STARTER_PRICE_ID",
      "STRIPE_PLUS_PRICE_ID",
      "STRIPE_PRO_PRICE_ID",
      "STRIPE_PRO_PLAN_PRICE_ID",
      "STRIPE_PRO_MONTHLY_PRICE_ID",
      "STRIPE_SPRINT_PRICE_ID"
    ]);
    try {
      process.env.PAID_CHECKOUT_ENABLED = "true";
      delete process.env.STRIPE_SECRET_KEY;
      delete process.env.STRIPE_STARTER_PRICE_ID;
      delete process.env.STRIPE_PLUS_PRICE_ID;
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_PRO_PLAN_PRICE_ID;
      delete process.env.STRIPE_PRO_MONTHLY_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_NOT_CONFIGURED");
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session does not fall back to legacy prices for new Pro", async () => {
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv([
      "PAID_CHECKOUT_ENABLED",
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT",
      "STRIPE_SECRET_KEY",
      "STRIPE_STARTER_PRICE_ID",
      "STRIPE_PLUS_PRICE_ID",
      "STRIPE_PRO_PRICE_ID",
      "STRIPE_PRO_PLAN_PRICE_ID",
      "STRIPE_PRO_MONTHLY_PRICE_ID",
      "STRIPE_SPRINT_PRICE_ID"
    ]);
    try {
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      delete process.env.STRIPE_STARTER_PRICE_ID;
      delete process.env.STRIPE_PLUS_PRICE_ID;
      process.env.STRIPE_PRO_PRICE_ID = "price_legacy_plus_should_be_ignored";
      delete process.env.STRIPE_PRO_PLAN_PRICE_ID;
      delete process.env.STRIPE_PRO_MONTHLY_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_NOT_CONFIGURED");
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session rejects duplicate Stripe price IDs across plans", async () => {
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv([
      "PAID_CHECKOUT_ENABLED",
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT",
      "STRIPE_SECRET_KEY",
      "STRIPE_STARTER_PRICE_ID",
      "STRIPE_PLUS_PRICE_ID",
      "STRIPE_PRO_PRICE_ID",
      "STRIPE_PRO_PLAN_PRICE_ID",
      "STRIPE_PRO_MONTHLY_PRICE_ID",
      "STRIPE_SPRINT_PRICE_ID"
    ]);
    try {
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_duplicate";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_duplicate";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_PRICE_ID_CONFLICT");
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("legacy Stripe prices retain unambiguous webhook mappings", async () => {
    const {
      getStripePlanPriceId,
      stripePlanFromPriceId
    } = require(path.join("..", "api", "stripe-plan-prices"));
    const env = {
      STRIPE_STARTER_PRICE_ID: "price_smoke_starter",
      STRIPE_PLUS_PRICE_ID: "price_smoke_plus",
      STRIPE_PRO_PRICE_ID: "price_smoke_legacy_ignored",
      STRIPE_PRO_PLAN_PRICE_ID: "price_smoke_pro",
      STRIPE_SPRINT_PRICE_ID: "price_smoke_sprint_ignored"
    };

    if (getStripePlanPriceId("plus", env) !== "price_smoke_plus") {
      throw new Error("Legacy price lookup did not resolve the exact Plus price env var.");
    }
    if (stripePlanFromPriceId("price_smoke_plus", env) !== "plus") {
      throw new Error("Webhook mapping did not resolve the Plus price consistently.");
    }
    if (stripePlanFromPriceId("price_smoke_legacy_ignored", env) !== "") {
      throw new Error("Legacy STRIPE_PRO_PRICE_ID must not map to any active plan.");
    }

    let conflictRejected = false;
    try {
      stripePlanFromPriceId("price_smoke_duplicate", {
        ...env,
        STRIPE_PLUS_PRICE_ID: "price_smoke_duplicate",
        STRIPE_PRO_PLAN_PRICE_ID: "price_smoke_duplicate"
      });
    } catch (error) {
      conflictRejected = error.code === "STRIPE_PRICE_ID_CONFLICT";
    }
    if (!conflictRejected) {
      throw new Error("Duplicate Stripe plan price IDs must be rejected.");
    }
  });

  await test("POST /api/create-checkout-session reuses stored Stripe customer and idempotency key", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-checkout-reuse",
      reuseIdempotentSessions: true
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_existing",
      stripe_subscription_id: "sub_smoke_existing",
      status: "canceled",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const first = await harness.postCheckout({ plan: "pro" });
      const second = await harness.postCheckout({ plan: "pro" });
      expectStatus(first, 200);
      expectStatus(second, 200);
      if (first.json?.sessionId !== second.json?.sessionId) {
        throw new Error(`Expected repeated checkout to reuse Stripe idempotency result: ${JSON.stringify({ first: first.json, second: second.json })}`);
      }
      if (harness.stripeCalls.checkoutSessions.length !== 2) {
        throw new Error(`Expected two checkout create attempts, received ${harness.stripeCalls.checkoutSessions.length}.`);
      }
      const firstCall = harness.stripeCalls.checkoutSessions[0];
      const secondCall = harness.stripeCalls.checkoutSessions[1];
      if (firstCall.params.customer !== "cus_smoke_existing") {
        throw new Error(`Expected checkout to reuse stored customer, received ${JSON.stringify(firstCall.params)}.`);
      }
      if (Object.prototype.hasOwnProperty.call(firstCall.params, "customer_email")) {
        throw new Error("Checkout must not send customer_email when a stored customer is reused.");
      }
      const firstKey = firstCall.requestOptions.idempotencyKey || "";
      const secondKey = secondCall.requestOptions.idempotencyKey || "";
      if (!firstKey || firstKey !== secondKey || !firstKey.startsWith("rolesift_checkout_v2_pro_")) {
        throw new Error(`Expected deterministic user+plan+customer idempotency key, received ${JSON.stringify({ firstKey, secondKey })}.`);
      }
      if (firstKey.includes("smoke-checkout-reuse") || firstKey.includes("cus_smoke_existing")) {
        throw new Error("Checkout idempotency key must not expose raw user or customer IDs.");
      }
      if (fetchMock.calls.length !== 2) {
        throw new Error(`Expected checkout to read stored customer each time, received ${fetchMock.calls.length} lookup(s).`);
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session reuses an open Stripe checkout session", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-checkout-open-session",
      checkoutOpenSessions: [
        {
          id: "cs_smoke_open",
          url: "https://checkout.stripe.test/session/open",
          customer: "cus_smoke_open",
          status: "open",
          mode: "subscription",
          client_reference_id: "smoke-checkout-open-session",
          metadata: { rolesift_plan: "pro", stripe_price_id: "price_smoke_new_pro" },
          line_items: {
            data: [{ price: { id: "price_smoke_new_pro" } }]
          }
        }
      ]
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_open",
      stripe_subscription_id: "sub_smoke_old",
      status: "canceled",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 200);
      if (response.json?.sessionId !== "cs_smoke_open" || response.json?.reused !== true) {
        throw new Error(`Expected existing open checkout session to be reused, received ${JSON.stringify(response.json)}.`);
      }
      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Open checkout session reuse must not create a second Stripe Checkout session.");
      }
      if (harness.stripeCalls.checkoutSessionLists.length !== 1) {
        throw new Error(`Expected one open checkout session lookup, received ${harness.stripeCalls.checkoutSessionLists.length}.`);
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session does not reuse open sessions with stale prices", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-checkout-stale-open-session",
      checkoutOpenSessions: [
        {
          id: "cs_smoke_stale",
          url: "https://checkout.stripe.test/session/stale",
          customer: "cus_smoke_stale",
          status: "open",
          mode: "subscription",
          client_reference_id: "smoke-checkout-stale-open-session",
          metadata: { rolesift_plan: "pro", stripe_price_id: "price_smoke_pro" },
          line_items: {
            data: [{ price: { id: "price_smoke_pro" } }]
          }
        }
      ]
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_stale",
      stripe_subscription_id: "sub_smoke_old",
      status: "canceled",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 200);
      if (response.json?.sessionId === "cs_smoke_stale" || response.json?.reused === true) {
        throw new Error(`Expected stale open checkout session to be ignored, received ${JSON.stringify(response.json)}.`);
      }
      if (harness.stripeCalls.checkoutSessions.length !== 1) {
        throw new Error("Checkout should create a fresh session when the open session has a stale price.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session rejects untrusted billing fields and invalid plans", async () => {
    const harness = loadCheckoutWithMockAuth();
    const env = preserveEnv(stripeBillingEnvKeys());
    try {
      process.env.PAID_CHECKOUT_ENABLED = "true";

      const priceResponse = await harness.postCheckout({ plan: "pro", price: "price_client_supplied" });
      expectStatus(priceResponse, 400);
      expectError(priceResponse, "CLIENT_BILLING_FIELD_FORBIDDEN");

      const customerResponse = await harness.postCheckout({ plan: "pro", customer_id: "cus_client_supplied" });
      expectStatus(customerResponse, 400);
      expectError(customerResponse, "CLIENT_BILLING_FIELD_FORBIDDEN");

      const returnUrlResponse = await harness.postCheckout({ plan: "pro", return_url: "https://evil.example/return" });
      expectStatus(returnUrlResponse, 400);
      expectError(returnUrlResponse, "CLIENT_BILLING_FIELD_FORBIDDEN");

      const invalidPlanResponse = await harness.postCheckout({ plan: "enterprise" });
      expectStatus(invalidPlanResponse, 400);
      expectError(invalidPlanResponse, "INVALID_PLAN");

      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Invalid checkout payloads must fail before Stripe checkout session creation.");
      }
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session rejects malformed stored Stripe customers", async () => {
    const harness = loadCheckoutWithMockAuth({ userId: "smoke-checkout-bad-customer" });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "not_a_customer_id",
      stripe_subscription_id: "sub_smoke_bad_customer",
      status: "canceled",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_CUSTOMER_LOOKUP_UNAVAILABLE");
      if (harness.stripeCalls.checkoutSessions.length || harness.stripeCalls.customerCreates.length) {
        throw new Error("Malformed stored Stripe customer must fail before creating customers or checkout sessions.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session blocks duplicate active Stripe subscriptions", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-checkout-active-subscription",
      stripeSubscriptions: [
        {
          id: "sub_smoke_active",
          customer: "cus_smoke_existing_active",
          status: "active"
        }
      ]
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_existing_active",
      stripe_subscription_id: "sub_smoke_active",
      status: "active",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 409);
      expectError(response, "ACTIVE_STRIPE_SUBSCRIPTION_EXISTS");
      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Checkout must not create a second session when Stripe already has an active subscription.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session checks all matching Stripe customers", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-checkout-multiple-customers",
      stripeCustomers: [
        { id: "cus_smoke_search_active", metadata: { supabase_user_id: "smoke-checkout-multiple-customers" } }
      ],
      stripeSubscriptions: [
        {
          id: "sub_smoke_search_active",
          customer: "cus_smoke_search_active",
          status: "trialing"
        }
      ]
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_stored_old",
      stripe_subscription_id: "sub_smoke_stored_old",
      status: "canceled",
      plan: "starter"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 409);
      expectError(response, "ACTIVE_STRIPE_SUBSCRIPTION_EXISTS");
      if (harness.stripeCalls.customerSearches.length !== 1) {
        throw new Error(`Expected checkout to search for all user Stripe customers, received ${harness.stripeCalls.customerSearches.length}.`);
      }
      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Checkout must not create a session when any matching Stripe customer has an active subscription.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-billing-portal-session requires auth and stored customer", async () => {
    const unauthenticated = await requestJson("/api/create-billing-portal-session", {
      method: "POST",
      body: {}
    });
    expectStatus(unauthenticated, 401);
    expectAuthError(unauthenticated);

    const harness = loadCheckoutWithMockAuth({ userId: "smoke-portal-no-customer" });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup(null);
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";

      const noCustomer = await harness.postPortal({});
      expectStatus(noCustomer, 409);
      expectError(noCustomer, "STRIPE_CUSTOMER_NOT_FOUND");
      if (harness.stripeCalls.portalSessions.length !== 0) {
        throw new Error("Billing portal must not be created without a stored Stripe customer.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-billing-portal-session uses stored Stripe customer only", async () => {
    const harness = loadCheckoutWithMockAuth({ userId: "smoke-portal-customer" });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_portal",
      stripe_subscription_id: "sub_smoke_portal",
      status: "active",
      plan: "plus"
    });
    try {
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";

      const forbidden = await harness.postPortal({ customer: "cus_client_supplied" });
      expectStatus(forbidden, 400);
      expectError(forbidden, "CLIENT_BILLING_FIELD_FORBIDDEN");

      const response = await harness.postPortal({});
      expectStatus(response, 200);
      if (!response.json?.url || !String(response.json.url).includes("billing.stripe.test")) {
        throw new Error(`Expected billing portal URL, received ${JSON.stringify(response.json)}.`);
      }
      const portalCall = harness.stripeCalls.portalSessions[0];
      if (portalCall.params.customer !== "cus_smoke_portal") {
        throw new Error(`Expected portal to use stored customer, received ${JSON.stringify(portalCall.params)}.`);
      }
      if (!String(portalCall.params.return_url || "").includes("/site/settings.html?billing=returned")) {
        throw new Error(`Expected safe settings return URL, received ${portalCall.params.return_url}.`);
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("Stripe production sessions require trusted return URLs and portal configuration", async () => {
    const checkoutHarness = loadCheckoutWithMockAuth({ userId: "smoke-prod-return-url" });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_prod_return",
      stripe_subscription_id: "sub_smoke_prod_return",
      status: "canceled",
      plan: "starter"
    });
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL_ENV = "production";
      delete process.env.APP_BASE_URL;
      delete process.env.ROLESIFT_APP_BASE_URL;
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_live_smoke";
      process.env.STRIPE_STARTER_PRICE_ID = "price_live_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_live_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_live_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID;
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const untrustedCheckout = await checkoutHarness.postCheckout({ plan: "pro" });
      expectStatus(untrustedCheckout, 503);
      expectError(untrustedCheckout, "STRIPE_RETURN_URL_UNTRUSTED");
      if (checkoutHarness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Production checkout must fail before session creation when return origin is not configured.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      checkoutHarness.restore();
    }

    const portalHarness = loadCheckoutWithMockAuth({ userId: "smoke-prod-portal-config" });
    const portalEnv = preserveEnv(stripeBillingEnvKeys());
    const portalFetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_prod_portal",
      stripe_subscription_id: "sub_smoke_prod_portal",
      status: "active",
      plan: "plus"
    });
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL_ENV = "production";
      process.env.APP_BASE_URL = "https://rolesift.test";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_live_smoke";
      delete process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID;

      const missingConfig = await portalHarness.postPortal({});
      expectStatus(missingConfig, 503);
      expectError(missingConfig, "STRIPE_PORTAL_CONFIGURATION_REQUIRED");
      if (portalHarness.stripeCalls.portalSessions.length !== 0) {
        throw new Error("Production portal must fail before session creation when portal configuration is missing.");
      }

      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      const configured = await portalHarness.postPortal({});
      expectStatus(configured, 200);
      const portalCall = portalHarness.stripeCalls.portalSessions[0];
      if (portalCall.params.configuration !== "bpc_smoke_config") {
        throw new Error(`Expected pinned billing portal configuration, received ${JSON.stringify(portalCall.params)}.`);
      }
      if (!String(portalCall.params.return_url || "").startsWith("https://rolesift.test/site/settings.html")) {
        throw new Error(`Expected configured production app return URL, received ${portalCall.params.return_url}.`);
      }
    } finally {
      portalFetchMock.restore();
      restoreEnv(portalEnv);
      portalHarness.restore();
    }
  });

  await test("Stripe checkout and portal reject test secret keys in production", async () => {
    const harness = loadCheckoutWithMockAuth({ userId: "smoke-prod-test-key" });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_prod",
      stripe_subscription_id: "sub_smoke_prod",
      status: "active",
      plan: "plus"
    });
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL_ENV = "production";
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_smoke_config";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const checkout = await harness.postCheckout({ plan: "pro" });
      expectStatus(checkout, 503);
      expectError(checkout, "STRIPE_MODE_MISMATCH");

      const portal = await harness.postPortal({});
      expectStatus(portal, 503);
      expectError(portal, "STRIPE_MODE_MISMATCH");

      if (harness.stripeCalls.checkoutSessions.length || harness.stripeCalls.portalSessions.length) {
        throw new Error("Production test secret mismatch must fail before Stripe session creation.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session rejects non-live price objects in production", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-prod-test-price",
      priceLivemode: false
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_prod_price",
      stripe_subscription_id: "sub_smoke_prod_price",
      status: "active",
      plan: "starter"
    });
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL_ENV = "production";
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_live_smoke";
      process.env.STRIPE_STARTER_PRICE_ID = "price_live_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_test_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_live_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_MODE_MISMATCH");
      if (harness.stripeCalls.priceRetrieves.length !== 1 || harness.stripeCalls.priceRetrieves[0] !== "price_smoke_new_pro") {
        throw new Error(`Expected production checkout to verify price livemode, received ${JSON.stringify(harness.stripeCalls.priceRetrieves)}.`);
      }
      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Production test price mismatch must fail before checkout session creation.");
      }
    } finally {
      fetchMock.restore();
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/create-checkout-session rejects live prices mapped to the wrong plan", async () => {
    const harness = loadCheckoutWithMockAuth({
      userId: "smoke-prod-wrong-price",
      priceRetrieve: (priceId) => ({
        id: priceId,
        livemode: true,
        active: true,
        currency: "gbp",
        unit_amount: 499,
        lookup_key: "rolesift_starter_monthly",
        recurring: { interval: "month" },
        metadata: { rolesift_plan: "starter" }
      })
    });
    const env = preserveEnv(stripeBillingEnvKeys());
    const fetchMock = mockStripeSubscriptionLookup({
      stripe_customer_id: "cus_smoke_prod_wrong_price",
      stripe_subscription_id: "sub_smoke_prod_wrong_price",
      status: "canceled",
      plan: "starter"
    });
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL_ENV = "production";
      process.env.APP_BASE_URL = "https://rolesift.test";
      process.env.PAID_CHECKOUT_ENABLED = "true";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role";
      process.env.STRIPE_SECRET_KEY = "sk_live_smoke";
      process.env.STRIPE_STARTER_PRICE_ID = "price_live_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_live_smoke_plus";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_live_smoke_pro";
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_smoke_new_pro";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "pro" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_PRICE_PLAN_MISMATCH");
      if (harness.stripeCalls.checkoutSessions.length !== 0) {
        throw new Error("Wrong-plan live price must fail before checkout session creation.");
      }
    } finally {
      fetchMock.restore();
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

async function requestText(pathname, options = {}) {
  const method = options.method || "GET";
  const url = `${baseUrl}${pathname}`;
  const response = await fetch(url, {
    method,
    headers: {
      "Accept": options.accept || "text/plain, text/html, */*"
    }
  }).catch((error) => {
    throw new Error(`Could not reach ${baseUrl}. Run npm run smoke without ROLESIFT_SMOKE_BASE_URL to auto-start server.js, or point ROLESIFT_SMOKE_BASE_URL at the Node server. ${error.message || ""}`.trim());
  });

  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";
  return {
    status: response.status,
    contentType,
    text,
    json: { textPreview: text.slice(0, 160) }
  };
}

function loadAnalyzeJobWithMockAuth(options = {}) {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const supabaseDbPath = require.resolve(path.join("..", "api", "supabase-db"));
  const analyzeJobPath = require.resolve(path.join("..", "api", "analyze-job"));
  const scanEventsPath = require.resolve(path.join("..", "api", "scan-events"));
  const monitoringPath = require.resolve(path.join("..", "api", "monitoring"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalSupabaseDb = require.cache[supabaseDbPath];
  const originalAnalyzeJob = require.cache[analyzeJobPath];
  const originalScanEvents = require.cache[scanEventsPath];
  const originalMonitoring = require.cache[monitoringPath];
  const recordCalls = [];
  const reserveCalls = [];
  const settlementCalls = [];
  const repairReserveCalls = [];
  const repairSettlementCalls = [];
  const refundCalls = [];
  const cachedEntitlementCalls = [];
  const creditDebits = [];
  const reservationMismatches = [];
  const reservationLedger = new Map();
  const currentPlan = options.currentPlan || "starter";
  const userId = options.userId || `smoke-user-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const profileUpdatedAt = options.profileUpdatedAt || "2026-06-20T12:00:00.000Z";
  const profileCompletion = options.profileCompletion || {
    ok: true,
    profileComplete: true,
    setupRequired: false,
    setupUrl: "/site/setup.html",
    profileMissingFields: [],
    profileStatus: "complete"
  };
  const mockAllowance = (scanType = "quick", overrides = {}) => {
    const normalizedScanType = normalizeScanType(scanType);
    const creditsAllowed = options.creditsAllowed ?? 30;
    const creditsRemaining = options.creditsRemaining ?? 30;
    const allowedScanTypes = options.allowedScanTypes || (currentPlan === "beta" ? ["quick", "full_cv"] : ["quick", "full_cv"]);
    const creditsUsed = creditsAllowed === null || creditsRemaining === null
      ? 0
      : Math.max(0, Number(creditsAllowed || 0) - Number(creditsRemaining || 0));
    return {
      allowed: creditsAllowed === null || creditsRemaining > 0,
      currentPlan,
      creditsUsed,
      creditsAllowed,
      creditsRemaining,
      creditWindow: currentPlan === "beta" ? "private_beta" : "week",
      planSource: currentPlan === "beta" ? "beta_access" : "subscription",
      planLabel: currentPlan === "beta" ? "Invite Access" : "Starter",
      subscriptionStatus: "active",
      scanCreditCost: scanCost(normalizedScanType),
      scanType: normalizedScanType,
      emailConfirmed: true,
      allowedScanTypes,
      privateBetaApproved: currentPlan === "beta",
      privateBetaBlocked: false,
      privateBetaStatus: currentPlan === "beta" ? "active" : "",
      privateBetaQuickScanCredits: currentPlan === "beta" ? creditsRemaining : 0,
      privateBetaProfileMatchScansRemaining: currentPlan === "beta" ? creditsRemaining : 0,
      privateBetaDeepScanCredits: 0,
      deepScansUsed: 0,
      deepScansAllowed: 0,
      deepScansRemaining: 0,
      scansUsed: creditsUsed,
      scansAllowed: creditsAllowed,
      scansRemaining: creditsRemaining,
      ...overrides
    };
  };

  delete require.cache[analyzeJobPath];
  if (typeof options.telemetryRecorder === "function") {
    const record = (...args) => options.telemetryRecorder(...args);
    require.cache[scanEventsPath] = {
      id: scanEventsPath,
      filename: scanEventsPath,
      loaded: true,
      exports: {
        recordAiRequestCompleted: record,
        recordAiRequestStarted: record,
        recordCreditsCommitted: record,
        recordCreditsRefunded: record,
        recordCreditsReserved: record,
        recordPayloadValidated: record,
        recordScanFailed: record,
        recordScanSaved: record,
        recordScanStarted: record
      }
    };
    require.cache[monitoringPath] = {
      id: monitoringPath,
      filename: monitoringPath,
      loaded: true,
      exports: { recordOperationalError: record }
    };
  }
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      canRunScan: async (_user, _token, scanType = "quick") => mockAllowance(scanType, {
        allowed: true,
        ...(options.canRunAllowance || {})
      }),
      canAccessCachedScan: async (_user, _token, scanType = "quick") => {
        cachedEntitlementCalls.push({ scanType: normalizeScanType(scanType) });
        const overrides = typeof options.cachedScanEntitlement === "function"
          ? await options.cachedScanEntitlement(scanType)
          : options.cachedScanEntitlement || {};
        return mockAllowance(scanType, {
          allowed: true,
          scanCreditCost: 0,
          ...overrides
        });
      },
      getCreditAllowance: async () => mockAllowance("quick", {
        scanCreditCost: 0,
        ...(options.creditAllowance || {})
      }),
      getAuthenticatedUser: async () => ({
        id: userId,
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
        if (typeof options.reserveScanCredits === "function") {
          return options.reserveScanCredits(...args);
        }
        if (options.enforceCreditIdempotency) {
          return reserveScanCreditsWithIdempotency(args, reservationLedger, creditDebits, reservationMismatches);
        }
        return { reserved: true, eventId: "smoke-credit-reservation", creditsRemaining: 28 };
      },
      completeScanCreditReservation: async (...args) => {
        settlementCalls.push(args);
        if (typeof options.completeScanCreditReservation === "function") {
          return options.completeScanCreditReservation(...args);
        }
        const [_targetUserId, reservation, scanResult] = args;
        const response = await global.fetch("https://smoke.supabase.co/rest/v1/scan_results", {
          method: "POST",
          headers: {
            "apikey": "smoke-service-role-key",
            "Authorization": "Bearer smoke-service-role-key",
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          },
          body: JSON.stringify(scanResult)
        });
        const text = await response.text();
        const rows = text ? JSON.parse(text) : [];
        if (!response.ok || !rows[0]?.id) {
          const error = new Error(rows?.message || "Scan result settlement failed.");
          error.statusCode = 503;
          error.code = "SCAN_RESULT_STORAGE_FAILED";
          throw error;
        }
        const settlement = {
          completionEventId: `smoke-completion-${settlementCalls.length}`,
          reservationEventId: reservation?.eventId || null,
          scanResultId: rows[0].id,
          idempotencyState: "completed"
        };
        markReservationLedgerEntry(reservationLedger, reservation?.eventId, {
          completed: true,
          scanResultId: rows[0].id,
          settlement
        });
        return settlement;
      },
      reserveScanResultRepair: async (...args) => {
        repairReserveCalls.push(args);
        if (typeof options.reserveScanResultRepair === "function") {
          return options.reserveScanResultRepair(...args);
        }
        const [targetUserId, _invalidScanResultId, requestId, repairFingerprint] = args;
        return reserveScanCreditsWithIdempotency(
          [targetUserId, {}, "quick", 0, "analyze-job-cache-repair", requestId, repairFingerprint],
          reservationLedger,
          creditDebits,
          reservationMismatches
        );
      },
      completeScanResultRepair: async (...args) => {
        repairSettlementCalls.push(args);
        if (typeof options.completeScanResultRepair === "function") {
          return options.completeScanResultRepair(...args);
        }
        const [_targetUserId, reservation, invalidScanResultId, scanResult] = args;
        const response = await global.fetch("https://smoke.supabase.co/rest/v1/scan_results", {
          method: "POST",
          headers: {
            "apikey": "smoke-service-role-key",
            "Authorization": "Bearer smoke-service-role-key",
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          },
          body: JSON.stringify(scanResult)
        });
        const rows = JSON.parse(await response.text() || "[]");
        if (!response.ok || !rows[0]?.id) {
          const error = new Error(rows?.message || "Scan repair settlement failed.");
          error.statusCode = 503;
          error.code = "SCAN_RESULT_STORAGE_FAILED";
          throw error;
        }
        const settlement = {
          completionEventId: `smoke-repair-completion-${repairSettlementCalls.length}`,
          reservationEventId: reservation?.eventId || null,
          scanResultId: rows[0].id,
          invalidScanResultId,
          idempotencyState: "completed"
        };
        markReservationLedgerEntry(reservationLedger, reservation?.eventId, {
          completed: true,
          scanResultId: rows[0].id,
          settlement
        });
        return settlement;
      },
      refundScanCreditReservation: async (...args) => {
        refundCalls.push(args);
        if (typeof options.refundScanCreditReservation === "function") {
          return options.refundScanCreditReservation(...args);
        }
        markReservationLedgerEntry(reservationLedger, args[1]?.eventId, {
          refunded: true
        });
        return {
          refunded: true,
          completed: false,
          idempotencyState: "refunded"
        };
      },
      recordSuccessfulScan: async (...args) => {
        recordCalls.push(args);
        markReservationLedgerEntry(reservationLedger, args[8]?.eventId, {
          completed: true,
          scanResultId: args[2] || null
        });
        return { id: "smoke-usage-event" };
      }
    }
  };
  require.cache[supabaseDbPath] = {
    id: supabaseDbPath,
    filename: supabaseDbPath,
    loaded: true,
    exports: {
      getProfileCompletionStatus: async () => profileCompletion,
      getJobFitProfile: async () => ({
        id: "smoke-job-fit-profile",
        user_id: userId,
        profile_json: validJobFitProfile(),
        updated_at: profileUpdatedAt
      })
    }
  };

  const { handleAnalyzeJob } = require(analyzeJobPath);
  return {
    recordCalls,
    reserveCalls,
    settlementCalls,
    repairReserveCalls,
    repairSettlementCalls,
    refundCalls,
    cachedEntitlementCalls,
    creditDebits,
    reservationMismatches,
    reservationLedger,
    postAnalyze: (body) => invokePostHandler(handleAnalyzeJob, "/api/analyze-job", smokeManualAnalyzeBody(body)),
    postAnalyzeWithResponseOptions: (body, responseOptions = {}) => invokePostHandler(handleAnalyzeJob, "/api/analyze-job", smokeManualAnalyzeBody(body), {}, responseOptions),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(supabaseDbPath, originalSupabaseDb);
      restoreRequireCache(analyzeJobPath, originalAnalyzeJob);
      restoreRequireCache(scanEventsPath, originalScanEvents);
      restoreRequireCache(monitoringPath, originalMonitoring);
    }
  };
}

function smokeManualAnalyzeBody(body = {}) {
  return {
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    scan_input_mode_source: "manual_paste_form",
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    provider: "manual_paste",
    ...body
  };
}

function loadAuthRoutesWithMockSupabase() {
  const authRoutesPath = require.resolve(path.join("..", "api", "auth-routes"));
  const supabaseAuthPath = require.resolve(path.join("..", "api", "supabase-auth"));
  const originalAuthRoutes = require.cache[authRoutesPath];
  const originalSupabaseAuth = require.cache[supabaseAuthPath];

  delete require.cache[authRoutesPath];
  require.cache[supabaseAuthPath] = {
    id: supabaseAuthPath,
    filename: supabaseAuthPath,
    loaded: true,
    exports: {
      fetchSupabaseAuth: async (...args) => {
        const response = await global.fetch(...args);
        return { response, data: await response.json().catch(() => ({})) };
      },
      getSupabasePublicConfig: () => ({
        url: "https://smoke.supabase.co",
        anonKey: "smoke-anon-key",
        configured: true,
        configError: "",
        configWarning: ""
      }),
      extractBearerToken: () => "smoke-access-token",
      requireSupabaseUser: async () => ({
        id: "00000000-0000-4000-8000-000000000001",
        email: "participant@example.com",
        confirmed_at: new Date().toISOString(),
        email_confirmed_at: new Date().toISOString(),
        user_metadata: {
          name: "Smoke Tester"
        }
      })
    }
  };

  const { handleAuthRoute } = require(authRoutesPath);
  return {
    postAuth: (action, body, requestHeaders = {}) => invokePostHandler(
      (req, res) => handleAuthRoute(req, res, action),
      `/api/auth/${action}`,
      body,
      {
        ...(action === "extension-exchange"
        ? { origin: "chrome-extension://bcfdfkgonaljdogklcbopkpfflbicdol" }
        : {}),
        ...requestHeaders
      }
    ),
    restore() {
      restoreRequireCache(supabaseAuthPath, originalSupabaseAuth);
      restoreRequireCache(authRoutesPath, originalAuthRoutes);
    }
  };
}

function loadProtectedDataHandlersWithMockEntitlement(options = {}) {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const dashboardPath = require.resolve(path.join("..", "api", "dashboard-data"));
  const applicationsPath = require.resolve(path.join("..", "api", "applications-data"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalDashboard = require.cache[dashboardPath];
  const originalApplications = require.cache[applicationsPath];
  const entitlementCalls = [];
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "blocked@example.com",
    accessToken: "smoke-access-token"
  };

  delete require.cache[dashboardPath];
  delete require.cache[applicationsPath];
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      getAuthenticatedUser: async () => user,
      getCreditAllowance: async () => {
        throw new Error("Credit allowance should not be read after entitlement denial.");
      },
      getScanCreditCost: scanCost,
      planDisplayName: () => "Invite Access",
      requireAccountEntitlement: async (...args) => {
        entitlementCalls.push(args);
        const error = new Error(options.message || "Invite access is required.");
        error.statusCode = 403;
        error.code = options.code || "INVITE_ACCESS_REQUIRED";
        throw error;
      }
    }
  };

  const { handleDashboardSummary, handleScanHistory } = require(dashboardPath);
  const { handleApplications } = require(applicationsPath);
  return {
    entitlementCalls,
    invokeDashboardSummary: (method, url, body) => invokeHandler(handleDashboardSummary, method, url, body),
    invokeDashboard: (method, url, body) => invokeHandler(handleScanHistory, method, url, body),
    invokeApplications: (method, url, body) => invokeHandler(handleApplications, method, url, body),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(dashboardPath, originalDashboard);
      restoreRequireCache(applicationsPath, originalApplications);
    }
  };
}

function reserveScanCreditsWithIdempotency(args, reservationLedger, creditDebits, reservationMismatches) {
  const [userId, _allowance, scanType, creditCostOverride, source, requestId, billingFingerprint] = args;
  const normalizedScanType = normalizeScanType(scanType);
  const creditCost = Math.max(0, Number(creditCostOverride ?? scanCost(normalizedScanType)));
  const safeRequestId = String(requestId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
  const safeFingerprint = String(billingFingerprint || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 128);
  const ledgerKey = `${userId}:${safeRequestId || `no-request-${reservationLedger.size + 1}`}`;

  if (safeRequestId && !safeFingerprint) {
    const error = new Error("SCAN_REQUEST_FINGERPRINT_REQUIRED");
    error.code = "SCAN_REQUEST_FINGERPRINT_REQUIRED";
    error.statusCode = 400;
    throw error;
  }

  const existing = safeRequestId ? reservationLedger.get(ledgerKey) : null;
  if (existing) {
    if (
      existing.billingFingerprint !== safeFingerprint ||
      existing.scanType !== normalizedScanType ||
      existing.creditCost !== creditCost
    ) {
      reservationMismatches.push({
        requestId: safeRequestId,
        previousScanType: existing.scanType,
        nextScanType: normalizedScanType,
        previousCreditCost: existing.creditCost,
        nextCreditCost: creditCost
      });
      const error = new Error("This scan request no longer matches the original job or scan type. Please start the scan again.");
      error.code = "SCAN_REQUEST_ID_MISMATCH";
      error.statusCode = 409;
      throw error;
    }
    return {
      ...existing.response,
      replayScanResultId: existing.scanResultId || existing.settlement?.scanResultId || null,
      idempotencyState: existing.refunded
        ? "stale_refunded"
        : existing.completed
          ? "completed_replay"
          : "request_replay",
      duplicateReservation: true,
      ownsReservation: false
    };
  }

  if (safeFingerprint) {
    for (const entry of reservationLedger.values()) {
      if (
        entry.billingFingerprint === safeFingerprint &&
        entry.scanType === normalizedScanType &&
        entry.creditCost === creditCost &&
        !entry.refunded
      ) {
        return {
          ...entry.response,
          replayScanResultId: entry.scanResultId || entry.settlement?.scanResultId || null,
          idempotencyState: entry.completed ? "completed_replay" : "work_duplicate",
          duplicateReservation: true,
          ownsReservation: false
        };
      }
    }
  }

  const response = {
    reserved: true,
    eventId: `smoke-credit-reservation-${creditDebits.length + 1}`,
    creditsRemaining: Math.max(0, 30 - creditCost),
    idempotencyState: "new",
    duplicateReservation: false,
    ownsReservation: true,
    source: "smoke_scan_credit_events_rpc"
  };
  const entry = {
    requestId: safeRequestId,
    billingFingerprint: safeFingerprint,
    scanType: normalizedScanType,
    creditCost,
    source,
    response
  };
  if (safeRequestId) reservationLedger.set(ledgerKey, entry);
  creditDebits.push(entry);
  return response;
}

function markReservationLedgerEntry(reservationLedger, eventId, updates) {
  if (!eventId) return;
  for (const entry of reservationLedger.values()) {
    if (entry.response?.eventId !== eventId) continue;
    Object.assign(entry, updates);
    return;
  }
}

function loadCheckoutWithMockAuth(options = {}) {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const acquisitionPath = require.resolve(path.join("..", "api", "acquisition-config"));
  const accountDeletionPath = require.resolve(path.join("..", "api", "account-deletion"));
  const checkoutPath = require.resolve(path.join("..", "api", "create-checkout-session"));
  const portalPath = require.resolve(path.join("..", "api", "create-billing-portal-session"));
  const stripePath = require.resolve("stripe");
  const originalScanAccess = require.cache[scanAccessPath];
  const originalAcquisition = require.cache[acquisitionPath];
  const originalAccountDeletion = require.cache[accountDeletionPath];
  const originalCheckout = require.cache[checkoutPath];
  const originalPortal = require.cache[portalPath];
  const originalStripe = require.cache[stripePath];
  const userId = options.userId || `smoke-user-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const userEmail = options.userEmail || "smoke@example.com";
  const currentPlan = options.currentPlan || "free";
  const stripeCalls = {
    keys: [],
    checkoutSessions: [],
    checkoutSessionLists: [],
    portalSessions: [],
    priceRetrieves: [],
    customerSearches: [],
    customerCreates: []
  };
  const idempotentSessions = new Map();

  function MockStripe(secretKey) {
    stripeCalls.keys.push(secretKey);
    return {
      checkout: {
        sessions: {
          create: async (params, requestOptions = {}) => {
            stripeCalls.checkoutSessions.push({ params, requestOptions });
            if (options.checkoutCreate) return options.checkoutCreate(params, requestOptions, stripeCalls);
            const idempotencyKey = requestOptions.idempotencyKey || "";
            if (options.reuseIdempotentSessions && idempotencyKey && idempotentSessions.has(idempotencyKey)) {
              return idempotentSessions.get(idempotencyKey);
            }
            const index = stripeCalls.checkoutSessions.length;
            const session = {
              id: `cs_smoke_${index}`,
              url: `https://checkout.stripe.test/session/${index}`
            };
            if (options.reuseIdempotentSessions && idempotencyKey) {
              idempotentSessions.set(idempotencyKey, session);
            }
            return session;
          },
          list: async (params) => {
            stripeCalls.checkoutSessionLists.push(params);
            const all = Array.isArray(options.checkoutOpenSessions) ? options.checkoutOpenSessions : [];
            const matching = all.filter((session) => !params?.customer || session.customer === params.customer);
            const startIndex = params?.starting_after
              ? matching.findIndex((session) => session.id === params.starting_after) + 1
              : 0;
            const limit = Number(params?.limit || 100);
            const data = matching.slice(startIndex, startIndex + limit);
            return {
              data,
              has_more: startIndex + limit < matching.length
            };
          }
        }
      },
      billingPortal: {
        configurations: { retrieve: async () => options.portalConfiguration || {
          active: true,
          features: {
            subscription_update: { enabled: false },
            subscription_cancel: { enabled: true, mode: "at_period_end" },
            payment_method_update: { enabled: true }, invoice_history: { enabled: true }
          }
        } },
        sessions: {
          create: async (params) => {
            stripeCalls.portalSessions.push({ params });
            if (options.portalCreate) return options.portalCreate(params, stripeCalls);
            const index = stripeCalls.portalSessions.length;
            return {
              id: `bps_smoke_${index}`,
              url: `https://billing.stripe.test/session/${index}`
            };
          }
        }
      },
      prices: {
        retrieve: async (priceId) => {
          stripeCalls.priceRetrieves.push(priceId);
          if (options.priceRetrieve) return options.priceRetrieve(priceId, stripeCalls);
          const plan = String(priceId || "").includes("starter")
            ? "starter"
            : String(priceId || "").includes("pro")
              ? "pro"
              : "plus";
          const amountByPlan = { starter: 499, plus: 899, pro: 1499 };
          return {
            id: priceId,
            livemode: options.priceLivemode !== undefined ? Boolean(options.priceLivemode) : true,
            active: true,
            currency: "gbp",
            unit_amount: priceId.includes("new_pro") ? 799 : amountByPlan[plan],
            lookup_key: `rolesift_${plan}_monthly`,
            recurring: { interval: "month" },
            metadata: { rolesift_plan: plan }
          };
        }
      },
      customers: {
        search: async (params) => {
          stripeCalls.customerSearches.push(params);
          const all = Array.isArray(options.stripeCustomers) ? options.stripeCustomers : [];
          return {
            data: all,
            has_more: false
          };
        },
        create: async (params, requestOptions = {}) => {
          stripeCalls.customerCreates.push({ params, requestOptions });
          if (options.customerCreate) return options.customerCreate(params, requestOptions, stripeCalls);
          return {
            id: options.createdCustomerId || "cus_smoke_created"
          };
        }
      },
      subscriptions: {
        list: async (params) => {
          const all = Array.isArray(options.stripeSubscriptions) ? options.stripeSubscriptions : [];
          const matching = all.filter((subscription) => !params?.customer || subscription.customer === params.customer);
          const startIndex = params?.starting_after
            ? matching.findIndex((subscription) => subscription.id === params.starting_after) + 1
            : 0;
          const limit = Number(params?.limit || 100);
          const data = matching.slice(startIndex, startIndex + limit);
          return {
            data,
            has_more: startIndex + limit < matching.length
          };
        }
      }
    };
  }

  delete require.cache[checkoutPath];
  delete require.cache[portalPath];
  require.cache[stripePath] = {
    id: stripePath,
    filename: stripePath,
    loaded: true,
    exports: MockStripe
  };
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      getAuthenticatedUser: async () => ({
        id: userId,
        email: userEmail,
        accessToken: "smoke-access-token",
        email_confirmed_at: new Date().toISOString(),
        confirmed_at: new Date().toISOString(),
        user_metadata: {}
      }),
      getUserPlan: async () => currentPlan,
      normalizePlan: normalizeCheckoutPlan
    }
  };
  require.cache[acquisitionPath] = {
    id: acquisitionPath,
    filename: acquisitionPath,
    loaded: true,
    exports: {
      getAcquisitionConfig: options.acquisitionConfig || (() => ({ valid: true, paidCheckoutEnabled: true }))
    }
  };
  require.cache[accountDeletionPath] = {
    id: accountDeletionPath,
    filename: accountDeletionPath,
    loaded: true,
    exports: {
      isAccountDeletionAccepted: async () => options.deletionAccepted === true
    }
  };

  const { handleCreateCheckoutSession } = require(checkoutPath);
  const { handleCreateBillingPortalSession } = require(portalPath);
  return {
    stripeCalls,
    postCheckout: (body) => invokePostHandler(handleCreateCheckoutSession, "/api/create-checkout-session", body),
    postPortal: (body) => invokePostHandler(handleCreateBillingPortalSession, "/api/create-billing-portal-session", body),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(acquisitionPath, originalAcquisition);
      restoreRequireCache(accountDeletionPath, originalAccountDeletion);
      restoreRequireCache(checkoutPath, originalCheckout);
      restoreRequireCache(portalPath, originalPortal);
      restoreRequireCache(stripePath, originalStripe);
    }
  };
}

function invokePostHandler(handler, url, body, requestHeaders = {}, responseOptions = {}) {
  return invokeHandler(handler, "POST", url, body, requestHeaders, responseOptions);
}

function invokeHandler(handler, method, url, body, requestHeaders = {}, responseOptions = {}) {
  return new Promise((resolve, reject) => {
    const hasBody = body !== undefined;
    const req = Readable.from(hasBody ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = method;
    req.url = url;
    req.headers = {
      ...(hasBody ? { "content-type": "application/json" } : {}),
      "authorization": "Bearer smoke-access-token",
      "host": "127.0.0.1",
      ...requestHeaders
    };

    const chunks = [];
    const headers = {};
    let simulatedWriteHeadErrorThrown = false;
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
        if (
          responseOptions.throwOnceOnStatusCode === statusCode &&
          !simulatedWriteHeadErrorThrown
        ) {
          simulatedWriteHeadErrorThrown = true;
          throw new Error(`simulated response write failure for ${statusCode}`);
        }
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
      NODE_ENV: "production",
      HOST: DEFAULT_HOST,
      PORT: String(port),
      APP_BASE_URL: "https://rolesift.test",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "smoke-local-anon-placeholder",
      SUPABASE_SERVICE_ROLE_KEY: "smoke-local-service-role-placeholder",
      OPENAI_API_KEY: "smoke-openai-key-placeholder",
      STRIPE_SECRET_KEY: "smoke-stripe-key-placeholder",
      STRIPE_WEBHOOK_SECRET: "smoke-stripe-webhook-placeholder",
      ROLESIFT_DISABLE_OPERATIONAL_MONITORING: "true",
      ROLESIFT_PRIVACY_CONTROLLER_NAME: "RoleSift Smoke Test Operator",
      ROLESIFT_PRIVACY_CONTROLLER_ADDRESS: "1 Smoke Test Street, London, SW1A 1AA"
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

function snapshotIdempotencyHarness(harness, openAiCalls) {
  return {
    openAiCalls: openAiCalls.length,
    creditDebits: harness.creditDebits.length,
    recordCalls: harness.recordCalls.length
  };
}

function assertNoIdempotencySideEffects(label, before, harness, openAiCalls) {
  if (openAiCalls.length !== before.openAiCalls) {
    throw new Error(`Expected ${label} to fail before AI call.`);
  }
  if (harness.creditDebits.length !== before.creditDebits) {
    throw new Error(`Expected ${label} to fail without accepting an extra credit debit.`);
  }
  if (harness.recordCalls.length !== before.recordCalls) {
    throw new Error(`Expected ${label} to fail without recording a successful scan.`);
  }
}

function assertReplayRowDoesNotStoreSecrets(row) {
  if (!/^[a-f0-9]{64}$/.test(String(row.jti_hash || ""))) {
    throw new Error("Replay store row must contain a hashed jti.");
  }
  if (!/^[a-f0-9]{64}$/.test(String(row.state_hash || ""))) {
    throw new Error("Replay store row must contain a hashed state.");
  }
  for (const forbidden of ["code", "jti", "state", "access_token", "refresh_token"]) {
    if (Object.prototype.hasOwnProperty.call(row, forbidden)) {
      throw new Error(`Replay store row must not store ${forbidden}.`);
    }
  }
}

function mockStripeSubscriptionLookup(rowOrRows, options = {}) {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, fetchOptions = {}) => {
    const requestUrl = String(url || "");
    if (requestUrl.includes("/rest/v1/subscriptions?")) {
      calls.push({ url: requestUrl, options: fetchOptions });
      if (options.status && options.status >= 400) {
        return fetchResponse(options.status, options.body || { message: "Supabase subscription lookup failed." });
      }
      const rows = typeof rowOrRows === "function"
        ? rowOrRows(calls.length)
        : rowOrRows;
      return fetchResponse(200, Array.isArray(rows) ? rows : rows ? [rows] : []);
    }
    if (options.passthrough && originalFetch) return originalFetch(url, fetchOptions);
    throw new Error(`Unexpected Stripe subscription lookup fetch: ${requestUrl}`);
  };
  return {
    calls,
    restore() {
      global.fetch = originalFetch;
    }
  };
}

function fetchResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: async () => data === null || data === undefined ? "" : JSON.stringify(data)
  };
}

function setSmokeSupabasePersistenceEnv() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service-role-key";
}

function createScanPersistenceFetchMock(config = {}) {
  const idPrefix = config.idPrefix || "smoke-scan-result";
  const cachedRows = Array.isArray(config.cachedRows) ? [...config.cachedRows] : [];
  let insertCount = 0;
  return (url, options = {}) => {
    const requestUrl = String(url || "");
    if (requestUrl.includes("/rest/v1/scan_results?")) {
      const query = new URL(requestUrl).searchParams;
      const matches = cachedRows.filter((row) => {
        if (config.ignoreQueryFilters) return !row.deleted_at;
        for (const [key, value] of query.entries()) {
          if (!String(value).startsWith("eq.")) continue;
          if (String(row[key] ?? "") !== String(value).slice(3)) return false;
        }
        if (query.get("deleted_at") === "is.null" && row.deleted_at) return false;
        if (String(query.get("expires_at") || "").startsWith("gt.")) {
          const cutoff = new Date(String(query.get("expires_at")).slice(3)).getTime();
          const expires = new Date(row.expires_at || 0).getTime();
          if (!Number.isFinite(expires) || expires <= cutoff) return false;
        }
        return true;
      });
      return fetchResponse(200, matches);
    }
    if (requestUrl.endsWith("/rest/v1/scan_results") && String(options.method || "").toUpperCase() === "POST") {
      if (options.headers?.Authorization !== "Bearer smoke-service-role-key" || options.headers?.apikey !== "smoke-service-role-key") {
        throw new Error("Fresh scan persistence must use the service-role Supabase token.");
      }
      insertCount += 1;
      const body = JSON.parse(String(options.body || "{}"));
      const stored = { id: `${idPrefix}-${insertCount}`, created_at: new Date(Date.UTC(2026, 5, 20, 12, 0, insertCount)).toISOString(), ...body };
      cachedRows.unshift(stored);
      return fetchResponse(201, [stored]);
    }
    return null;
  };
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
    "The listing includes a graduate programme with clear responsibilities, location expectations, salary discussion, and interview stages.",
    "This graduate analyst role includes a clear development programme and customer research with analytical and stakeholder evidence.",
    "Responsibilities include analyse product usage, communicate insight to stakeholders, use Excel reporting, and show willingness to learn SQL."
  ].join(" ");
}

function validJobFitProfile() {
  return {
    cv_facts: {
      education_level: "undergraduate",
      degree_subject: "Business and analytics",
      graduation_year: 2026,
      education_summary: ["Final-year business and analytics student"],
      experience_summary: ["Customer-facing internship with basic CRM reporting", "University analytics project", "Presentation experience"],
      skills: ["Excel", "Excel reporting", "Stakeholder communication", "customer research", "data analysis"],
      tools_platforms: ["Microsoft Excel", "CRM"],
      seniority_level: "student",
      profile_completeness: "medium"
    },
    job_preferences: {
      target_roles: ["Graduate analyst"],
      target_industries: ["technology"],
      target_locations: ["United Kingdom"],
      preferred_work_style: {
        remote: false,
        hybrid: true,
        onsite: true
      },
      role_preferences: {
        graduate_scheme: true,
        internship: false,
        entry_level: true,
        placement: false
      },
      availability: "Flexible from September 2026"
    }
  };
}

function normalizeScanType(scanType) {
  const clean = String(scanType || "full").trim().toLowerCase();
  if (clean === "full_cv") return "full";
  return ["quick", "full", "deep"].includes(clean) ? clean : "full";
}

function validStructuredScanForOpenAiRequest(options = {}, overrides = {}) {
  let scanType = "quick";
  try {
    const request = JSON.parse(String(options.body || "{}"));
    const userInput = Array.isArray(request.input)
      ? request.input.find((item) => item?.role === "user")?.content
      : "";
    scanType = normalizeScanType(JSON.parse(String(userInput || "{}")).scanType);
  } catch {
    scanType = "quick";
  }
  return validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan(scanType),
    ...overrides
  });
}

function normalizeCheckoutPlan(plan) {
  const clean = String(plan || "free").trim().toLowerCase();
  if (clean === "sprint") return "pro";
  if (["free", "starter", "plus", "pro", "beta_pro"].includes(clean)) return clean;
  return "free";
}

function stripeBillingEnvKeys() {
  return [
    "NODE_ENV",
    "VERCEL_ENV",
    "APP_BASE_URL",
    "ROLESIFT_APP_BASE_URL",
    "PAID_CHECKOUT_ENABLED",
    "PUBLIC_PAID_CHECKOUT_ENABLED",
    "ROLESIFT_ENABLE_STRIPE_CHECKOUT",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_BILLING_PORTAL_CONFIGURATION_ID",
    "STRIPE_STARTER_PRICE_ID",
    "STRIPE_PLUS_PRICE_ID",
    "STRIPE_PRO_PRICE_ID",
    "STRIPE_PRO_PLAN_PRICE_ID",
    "STRIPE_PRO_MONTHLY_PRICE_ID",
    "STRIPE_SPRINT_PRICE_ID"
  ];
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

module.exports = {
  loadCheckoutWithMockAuth,
  mockStripeSubscriptionLookup,
  stripeBillingEnvKeys,
  createScanPersistenceFetchMock,
  fetchResponse,
  loadAnalyzeJobWithMockAuth,
  preserveEnv,
  restoreEnv,
  setSmokeSupabasePersistenceEnv,
  validJobText,
  validJobFitProfile
};

function printSummary() {
  const failed = results.filter((result) => !result.ok);
  const passed = results.length - failed.length;
  console.log(`\nSmoke result: ${passed}/${results.length} passed against ${baseUrl}.`);
  if (failed.length) {
    process.exitCode = 1;
  }
}
