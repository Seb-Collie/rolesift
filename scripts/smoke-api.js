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
if (!process.env.ROLESIFT_RATE_LIMIT_STORE) {
  process.env.ROLESIFT_RATE_LIMIT_STORE = "memory";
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

  await test("protected API CORS rejects arbitrary Chrome extension origins in production", async () => {
    const { allowedCorsOrigin } = require("../api/cors");
    const env = preserveEnv([
      "NODE_ENV",
      "VERCEL_ENV",
      "ROLESIFT_ENV",
      "ROLESIFT_APP_ENV",
      "EXTENSION_ID",
      "ROLESIFT_ALLOWED_ORIGINS",
      "ROLESIFT_STRICT_EXTENSION_CORS",
      "ROLESIFT_ALLOW_LOCALHOST_CORS"
    ]);
    try {
      process.env.NODE_ENV = "production";
      process.env.EXTENSION_ID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      process.env.ROLESIFT_ALLOWED_ORIGINS = "https://rolesift.com,https://www.rolesift.com";
      delete process.env.ROLESIFT_STRICT_EXTENSION_CORS;
      delete process.env.ROLESIFT_ALLOW_LOCALHOST_CORS;

      if (allowedCorsOrigin("chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb") !== "") {
        throw new Error("Arbitrary Chrome extension origin should be rejected in production.");
      }
      if (allowedCorsOrigin("chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") !== "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") {
        throw new Error("Configured RoleSift extension origin should be allowed.");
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

  await test("POST /api/analyze-job rejects reused request ids when the billing fingerprint changes before AI", async () => {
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
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          openAiCalls.push({ url: String(url || ""), body: String(options?.body || "") });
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
      expectStatus(changedJob, 409);
      expectError(changedJob, "SCAN_REQUEST_ID_MISMATCH");
      expectStatus(changedScanType, 409);
      expectError(changedScanType, "SCAN_REQUEST_ID_MISMATCH");

      if (harness.reserveCalls.length !== 4) {
        throw new Error(`Expected 4 credit reservation attempts, received ${harness.reserveCalls.length}.`);
      }
      if (harness.creditDebits.length !== 1) {
        throw new Error(`Expected one accepted credit debit for repeated identical request id, received ${harness.creditDebits.length}.`);
      }
      if (harness.reservationMismatches.length !== 2) {
        throw new Error(`Expected two request-id mismatch rejections, received ${harness.reservationMismatches.length}.`);
      }
      if (openAiCalls.length !== 2) {
        throw new Error(`Expected AI to be called only for the two successful same-payload requests, received ${openAiCalls.length}.`);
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
      if (fingerprints[0] === fingerprints[3]) {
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

  await test("POST /api/analyze-job reserves private beta allowance before AI and records success once", async () => {
    let betaReservedBeforeAi = false;
    const harness = loadAnalyzeJobWithMockAuth({
      currentPlan: "beta",
      reserveScanCredits: async (_userId, allowance, scanType) => {
        if (allowance.currentPlan !== "beta") throw new Error("Expected private beta allowance.");
        betaReservedBeforeAi = true;
        return {
          reserved: true,
          privateBetaReservation: true,
          eventId: "smoke-private-beta-reservation",
          creditsRemaining: scanType === "quick" ? 0 : null,
          source: "private_beta_access_rpc"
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
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      global.fetch = async (url) => {
        if (String(url || "").includes("api.openai.com")) {
          if (!betaReservedBeforeAi) throw new Error("AI was called before private beta reservation.");
          openAiCalls.push(String(url || ""));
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

      const response = await harness.postAnalyze({
        request_id: "smoke-private-beta-reserve-before-ai",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 200);
      if (harness.reserveCalls.length !== 1) {
        throw new Error(`Expected one private beta reservation, received ${harness.reserveCalls.length}.`);
      }
      if (openAiCalls.length !== 1) {
        throw new Error(`Expected one AI call after reservation, received ${openAiCalls.length}.`);
      }
      if (harness.recordCalls.length !== 1) {
        throw new Error(`Expected one successful scan record, received ${harness.recordCalls.length}.`);
      }
      const source = String(harness.recordCalls[0]?.[5] || "");
      if (!source.includes("private-beta") || !source.includes("reserved-credit")) {
        throw new Error(`Expected successful beta scan to use reserved-credit source, received ${source}.`);
      }
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job blocks exhausted private beta allowance before AI", async () => {
    const harness = loadAnalyzeJobWithMockAuth({
      currentPlan: "beta",
      reserveScanCredits: async () => {
        const error = new Error("You've used your beta scan allowance.");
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
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      global.fetch = async (url, options) => {
        if (String(url || "").includes("api.openai.com")) {
          aiCalled = true;
        }
        return originalFetch(url, options);
      };

      const response = await harness.postAnalyze({
        request_id: "smoke-private-beta-exhausted-before-ai",
        scan_type: "quick",
        job_text: validJobText()
      });
      expectStatus(response, 402);
      expectError(response, "SCAN_LIMIT_REACHED");
      if (aiCalled) throw new Error("AI provider should not be called when beta reservation fails.");
      if (harness.recordCalls.length !== 0) throw new Error("Blocked beta scan must not record success.");
    } finally {
      global.fetch = originalFetch;
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("POST /api/analyze-job refunds private beta reservation when AI fails", async () => {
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
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;

      global.fetch = async (url) => {
        if (String(url || "").includes("api.openai.com")) {
          throw new Error("simulated provider outage");
        }
        return originalFetch(url);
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
        throw new Error(`Expected private beta reservation refund, received ${harness.refundCalls.length}.`);
      }
      if (harness.recordCalls.length !== 0) {
        throw new Error("Failed private beta scan must not record a successful scan.");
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
        refresh_token: "smoke-refresh-token",
        expires_in: 3600
      });
      expectStatus(created, 200);
      if (!created.json?.code) throw new Error("Expected extension-code to return an encrypted auth code.");

      const firstExchange = await harness.postAuth("extension-exchange", {
        state,
        code: created.json.code
      });
      expectStatus(firstExchange, 200);
      if (firstExchange.json?.access_token !== "smoke-access-token" || firstExchange.json?.refresh_token !== "smoke-refresh-token") {
        throw new Error("Expected first exchange to return the original session tokens.");
      }

      const replayExchange = await harness.postAuth("extension-exchange", {
        state,
        code: created.json.code
      });
      expectStatus(replayExchange, 400);
      expectError(replayExchange, "AUTH_CODE_REPLAYED");

      const mismatchCreated = await harness.postAuth("extension-code", {
        state,
        refresh_token: "smoke-refresh-token-2",
        expires_in: 3600
      });
      expectStatus(mismatchCreated, 200);
      const beforeMismatchRequests = replayRequests.length;
      const mismatchedState = await harness.postAuth("extension-exchange", {
        state: mismatchState,
        code: mismatchCreated.json.code
      });
      expectStatus(mismatchedState, 400);
      if (replayRequests.length !== beforeMismatchRequests) {
        throw new Error("State mismatch should fail before consuming the auth code in the replay store.");
      }
      if (replayRows.size !== 1) {
        throw new Error(`Expected one shared replay record after one successful code exchange, received ${replayRows.size}.`);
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

  await test("POST /api/create-checkout-session ignores legacy STRIPE_PRO_PRICE_ID for Plus", async () => {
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
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      delete process.env.STRIPE_STARTER_PRICE_ID;
      delete process.env.STRIPE_PLUS_PRICE_ID;
      process.env.STRIPE_PRO_PRICE_ID = "price_legacy_plus_should_be_ignored";
      delete process.env.STRIPE_PRO_PLAN_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "plus" });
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
      process.env.STRIPE_SECRET_KEY = "sk_test_smoke";
      process.env.STRIPE_STARTER_PRICE_ID = "price_smoke_starter";
      process.env.STRIPE_PLUS_PRICE_ID = "price_smoke_duplicate";
      process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_smoke_duplicate";
      delete process.env.STRIPE_PRO_PRICE_ID;
      delete process.env.STRIPE_SPRINT_PRICE_ID;

      const response = await harness.postCheckout({ plan: "plus" });
      expectStatus(response, 503);
      expectError(response, "STRIPE_PRICE_ID_CONFLICT");
    } finally {
      restoreEnv(env);
      harness.restore();
    }
  });

  await test("shared Stripe price mapping is one-to-one for checkout and webhooks", async () => {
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
      throw new Error("Checkout did not resolve the exact Plus price env var.");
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

function loadAnalyzeJobWithMockAuth(options = {}) {
  const scanAccessPath = require.resolve(path.join("..", "api", "scan-access"));
  const supabaseDbPath = require.resolve(path.join("..", "api", "supabase-db"));
  const analyzeJobPath = require.resolve(path.join("..", "api", "analyze-job"));
  const originalScanAccess = require.cache[scanAccessPath];
  const originalSupabaseDb = require.cache[supabaseDbPath];
  const originalAnalyzeJob = require.cache[analyzeJobPath];
  const recordCalls = [];
  const reserveCalls = [];
  const refundCalls = [];
  const creditDebits = [];
  const reservationMismatches = [];
  const reservationLedger = new Map();
  const currentPlan = options.currentPlan || "starter";
  const profileCompletion = options.profileCompletion || {
    ok: true,
    profileComplete: true,
    setupRequired: false,
    setupUrl: "/site/setup.html",
    profileMissingFields: [],
    profileStatus: "complete"
  };

  delete require.cache[analyzeJobPath];
  require.cache[scanAccessPath] = {
    id: scanAccessPath,
    filename: scanAccessPath,
    loaded: true,
    exports: {
      canRunScan: async (_user, _token, scanType = "quick") => ({
        allowed: true,
        currentPlan,
        creditsUsed: 0,
        creditsAllowed: currentPlan === "beta" ? 1 : 30,
        creditsRemaining: currentPlan === "beta" ? 1 : 30,
        creditWindow: currentPlan === "beta" ? "private_beta" : "week",
        planSource: currentPlan === "beta" ? "beta_access" : "subscription",
        subscriptionStatus: "active",
        scanCreditCost: currentPlan === "beta" ? 1 : scanCost(scanType),
        scanType: normalizeScanType(scanType),
        emailConfirmed: true,
        allowedScanTypes: currentPlan === "beta" ? ["quick", "full_cv"] : ["quick", "full_cv"],
        privateBetaApproved: currentPlan === "beta",
        privateBetaBlocked: false,
        privateBetaStatus: currentPlan === "beta" ? "active" : "",
        privateBetaQuickScanCredits: currentPlan === "beta" ? 1 : 0,
        privateBetaProfileMatchScansRemaining: currentPlan === "beta" ? 1 : 0,
        privateBetaDeepScanCredits: 0,
        deepScansUsed: 0,
        deepScansAllowed: 0,
        deepScansRemaining: 0,
        scansUsed: 0,
        scansAllowed: currentPlan === "beta" ? 1 : 30,
        scansRemaining: currentPlan === "beta" ? 1 : 30
      }),
      getCreditAllowance: async () => ({
        currentPlan,
        creditsUsed: 0,
        creditsAllowed: currentPlan === "beta" ? 1 : 30,
        creditsRemaining: currentPlan === "beta" ? 1 : 30,
        scanCreditCost: 0,
        scanType: "quick",
        emailConfirmed: true,
        allowedScanTypes: ["quick", "full_cv"],
        privateBetaApproved: currentPlan === "beta",
        privateBetaBlocked: false,
        privateBetaStatus: currentPlan === "beta" ? "active" : "",
        privateBetaQuickScanCredits: currentPlan === "beta" ? 1 : 0,
        privateBetaProfileMatchScansRemaining: currentPlan === "beta" ? 1 : 0,
        privateBetaDeepScanCredits: 0,
        deepScansUsed: 0,
        deepScansAllowed: 0,
        deepScansRemaining: 0,
        scansUsed: 0,
        scansAllowed: currentPlan === "beta" ? 1 : 30,
        scansRemaining: currentPlan === "beta" ? 1 : 30,
        creditWindow: currentPlan === "beta" ? "private_beta" : "week"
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
        if (typeof options.reserveScanCredits === "function") {
          return options.reserveScanCredits(...args);
        }
        if (options.enforceCreditIdempotency) {
          return reserveScanCreditsWithIdempotency(args, reservationLedger, creditDebits, reservationMismatches);
        }
        return { reserved: true, eventId: "smoke-credit-reservation", creditsRemaining: 28 };
      },
      refundScanCreditReservation: async (...args) => {
        refundCalls.push(args);
        if (typeof options.refundScanCreditReservation === "function") {
          return options.refundScanCreditReservation(...args);
        }
        return true;
      },
      recordSuccessfulScan: async (...args) => {
        recordCalls.push(args);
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
        user_id: "smoke-user",
        profile_json: validJobFitProfile(),
        updated_at: new Date().toISOString()
      })
    }
  };

  const { handleAnalyzeJob } = require(analyzeJobPath);
  return {
    recordCalls,
    reserveCalls,
    refundCalls,
    creditDebits,
    reservationMismatches,
    postAnalyze: (body) => invokePostHandler(handleAnalyzeJob, "/api/analyze-job", body),
    restore() {
      restoreRequireCache(scanAccessPath, originalScanAccess);
      restoreRequireCache(supabaseDbPath, originalSupabaseDb);
      restoreRequireCache(analyzeJobPath, originalAnalyzeJob);
    }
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
        email: "tester@example.com",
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
    postAuth: (action, body) => invokePostHandler(
      (req, res) => handleAuthRoute(req, res, action),
      `/api/auth/${action}`,
      body
    ),
    restore() {
      restoreRequireCache(supabaseAuthPath, originalSupabaseAuth);
      restoreRequireCache(authRoutesPath, originalAuthRoutes);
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
    return existing.response;
  }

  const response = {
    reserved: true,
    eventId: `smoke-credit-reservation-${creditDebits.length + 1}`,
    creditsRemaining: Math.max(0, 30 - creditCost),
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

function fetchResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => data === null || data === undefined ? "" : JSON.stringify(data)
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
    "The listing includes clear responsibilities, location expectations, salary discussion, and interview stages."
  ].join(" ");
}

function validJobFitProfile() {
  return {
    cv_facts: {
      education_level: "undergraduate",
      degree_subject: "Business and analytics",
      graduation_year: 2026,
      education_summary: ["Final-year business and analytics student"],
      experience_summary: ["Customer-facing internship with basic CRM reporting"],
      skills: ["Excel", "communication", "data analysis"],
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
