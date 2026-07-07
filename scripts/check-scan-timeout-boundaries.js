#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
  createScanPersistenceFetchMock,
  loadAnalyzeJobWithMockAuth,
  preserveEnv,
  restoreEnv,
  setSmokeSupabasePersistenceEnv,
  validJobText
} = require("./smoke-api");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

const root = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertDeadlineOrdering();
  await assertRateLimitErrorsIncludeCorrelation();
  await assertSlowTelemetryDoesNotBlockSavedResponse();
  await assertCacheFailureDoesNotStartPaidWork();
  await assertProviderTimeoutRefundsExactlyOnce();
  await assertAmbiguousReservationIsPending();
  await assertAmbiguousRefundIsPending();
  await assertClientTimeoutReconcilesWithSameRequest();
  await assertClientNetworkFailureReconcilesWithSameRequest();
  await assertClientGeneratedRequestIdIsStableAcrossReconciliation();
  await assertClientAmbiguousTimeoutDoesNotPromiseNoCharge();
  await assertClientRepeatedNetworkFailureIsPending();
  console.log("Scan timeout boundary checks passed.");
}

async function assertRateLimitErrorsIncludeCorrelation() {
  const { enforceRateLimit } = require("../api/rate-limit");
  const requestId = `rate-limit-correlation-${Date.now()}`;
  const options = {
    namespace: requestId,
    key: requestId,
    windowMs: 60_000,
    max: 1,
    store: "memory",
    requestId,
    correlationId: requestId,
    settlementState: "not_started"
  };
  assert.equal(await enforceRateLimit({ headers: {} }, createJsonResponseCapture(), options), true);
  const blocked = createJsonResponseCapture();
  assert.equal(await enforceRateLimit({ headers: {} }, blocked, options), false);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json.request_id, requestId);
  assert.equal(blocked.json.correlation_id, requestId);
  assert.equal(blocked.json.settlement_state, "not_started");
  assert.equal(blocked.json.reconciliation_required, false);
  const rateLimitSource = read("api/rate-limit.js");
  assert.match(rateLimitSource, /RATE_LIMIT_UNAVAILABLE[\s\S]*responseIdentifiers\(options\)/);
}

function createJsonResponseCapture() {
  return {
    headers: {},
    statusCode: 0,
    json: null,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = String(value); },
    writeHead(statusCode, headers = {}) {
      this.statusCode = statusCode;
      Object.entries(headers).forEach(([name, value]) => this.setHeader(name, value));
    },
    end(body = "") { this.json = body ? JSON.parse(body) : null; }
  };
}

async function assertCacheFailureDoesNotStartPaidWork() {
  const harness = loadAnalyzeJobWithMockAuth();
  const context = configureScanEnvironment();
  try {
    global.fetch = async (url) => {
      if (String(url).includes("/rest/v1/scan_results?")) {
        return {
          ok: false,
          status: 503,
          headers: { get: () => "application/json" },
          text: async () => JSON.stringify({ message: "temporary database outage" })
        };
      }
      throw new Error(`Unexpected cache-failure fetch: ${String(url)}`);
    };
    const response = await harness.postAnalyze(scanBody("cache-failure-fail-closed"));
    assert.equal(response.status, 503);
    assert.equal(response.json.settlement_state, "not_started");
    assert.equal(harness.reserveCalls.length, 0);
    assert.equal(harness.settlementCalls.length, 0);
  } finally {
    context.restore();
    harness.restore();
  }
}

async function assertAmbiguousReservationIsPending() {
  const harness = loadAnalyzeJobWithMockAuth({
    reserveScanCredits: async () => {
      const error = new Error("Reservation response timed out after dispatch.");
      error.statusCode = 503;
      error.code = "CREDIT_RESERVATION_STATUS_UNKNOWN";
      throw error;
    }
  });
  const context = configureScanEnvironment();
  try {
    global.fetch = createSuccessfulScanFetch(createScanPersistenceFetchMock());
    const response = await harness.postAnalyze(scanBody("ambiguous-reservation"));
    assert.equal(response.status, 503);
    assert.equal(response.json.settlement_state, "pending");
    assert.equal(response.json.reconciliation_required, true);
    assert.match(response.json.message, /may still complete|still being reconciled/i);
    assert.equal(harness.refundCalls.length, 0);
    assert.equal(harness.settlementCalls.length, 0);
  } finally {
    context.restore();
    harness.restore();
  }
}

function assertDeadlineOrdering() {
  const backend = read("api/analyze-job.js");
  const client = read("src/lib/apiClient.js");
  const serverBudget = numericConstant(backend, "SCAN_EXECUTION_BUDGET_MS");
  const refundBudget = numericConstant(backend, "REFUND_STAGE_TIMEOUT_MS");
  const clientBudget = numericConstant(client, "ANALYSIS_CLIENT_TIMEOUT_MS");
  const platformBudget = JSON.parse(read("vercel.json")).builds[0].config.maxDuration * 1000;
  assert.ok(serverBudget < clientBudget, "Backend scan deadline must be below the API client deadline.");
  assert.ok(serverBudget + refundBudget <= clientBudget - 5_000, "Backend work plus refund reconciliation must leave at least five seconds before the client deadline.");
  assert.ok(clientBudget < platformBudget, "API client deadline must be below the Vercel hard duration.");
  assert.match(backend, /boundedTimedStage/);
  assert.match(backend, /queueBestEffortTelemetry/);
  assert.match(backend, /settlement_state/);
  assert.match(client, /SCAN_STATUS_PENDING/);
}

async function assertSlowTelemetryDoesNotBlockSavedResponse() {
  const never = new Promise(() => {});
  const harness = loadAnalyzeJobWithMockAuth({ telemetryRecorder: () => never });
  const context = configureScanEnvironment();
  try {
    const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: "telemetry-result" });
    global.fetch = createSuccessfulScanFetch(persistenceFetch);
    const startedAt = Date.now();
    const response = await Promise.race([
      harness.postAnalyze(scanBody("slow-telemetry")),
      delay(400).then(() => { throw new Error("Best-effort telemetry blocked a completed scan response."); })
    ]);
    assert.equal(response.status, 200);
    assert.equal(response.json.settlement_state, "saved");
    assert.ok(Date.now() - startedAt < 400);
  } finally {
    context.restore();
    harness.restore();
  }
}

async function assertProviderTimeoutRefundsExactlyOnce() {
  const harness = loadAnalyzeJobWithMockAuth();
  const context = configureScanEnvironment({ OPENAI_SCAN_TIMEOUT_QUICK_MS: "3000" });
  try {
    const persistenceFetch = createScanPersistenceFetchMock();
    global.fetch = async (url, options = {}) => {
      if (String(url).includes("api.openai.com")) return abortableNever(options.signal);
      const response = persistenceFetch(url, options);
      if (response) return response;
      throw new Error(`Unexpected provider-timeout fetch: ${String(url)}`);
    };
    const response = await harness.postAnalyze(scanBody("provider-timeout-refund"));
    assert.equal(response.status, 502);
    assert.equal(response.json.error, "OPENAI_TIMEOUT");
    assert.equal(response.json.settlement_state, "refunded");
    assert.equal(response.json.reconciliation_required, false);
    assert.equal(harness.refundCalls.length, 1);
    assert.equal(harness.settlementCalls.length, 0);
    assert.equal(response.json.request_id, "provider-timeout-refund");
    assert.equal(response.json.correlation_id, "provider-timeout-refund");
  } finally {
    context.restore();
    harness.restore();
  }
}

async function assertAmbiguousRefundIsPending() {
  const harness = loadAnalyzeJobWithMockAuth({
    refundScanCreditReservation: async () => ({
      refunded: false,
      completed: false,
      idempotencyState: "unavailable"
    })
  });
  const context = configureScanEnvironment();
  try {
    const persistenceFetch = createScanPersistenceFetchMock();
    global.fetch = async (url, options = {}) => {
      if (String(url).includes("api.openai.com")) throw new TypeError("ambiguous provider transport failure");
      const response = persistenceFetch(url, options);
      if (response) return response;
      throw new Error(`Unexpected pending-settlement fetch: ${String(url)}`);
    };
    const response = await harness.postAnalyze(scanBody("pending-settlement"));
    assert.equal(response.status, 502);
    assert.equal(response.json.settlement_state, "pending");
    assert.equal(response.json.reconciliation_required, true);
    assert.match(response.json.message, /may still complete|still being reconciled/i);
    assert.doesNotMatch(response.json.message, /not charged|no charge|credits (?:were )?restored/i);
    assert.equal(harness.refundCalls.length, 1);
    assert.equal(harness.settlementCalls.length, 0);
  } finally {
    context.restore();
    harness.restore();
  }
}

async function assertClientTimeoutReconcilesWithSameRequest() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 1) return abortableNever(options.signal);
    return analysisResponse(200, {
      ok: true,
      cached: true,
      credits_charged: 0,
      settlement_state: "saved",
      request_id: "client-reconcile",
      correlation_id: "client-reconcile",
      scan_result_id: "saved-result",
      result: { summary: "Reconciled result" }
    });
  });
  const result = await api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-reconcile");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].request_id, "client-reconcile");
  assert.equal(calls[1].request_id, "client-reconcile");
  assert.equal(result.roleSiftMeta.settlementState, "saved");
  assert.equal(result.roleSiftMeta.requestId, "client-reconcile");
}

async function assertClientGeneratedRequestIdIsStableAcrossReconciliation() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push({ body: JSON.parse(options.body), headers: options.headers });
    if (calls.length === 1) return abortableNever(options.signal);
    return analysisResponse(200, {
      ok: true,
      cached: true,
      credits_charged: 0,
      settlement_state: "saved",
      scan_result_id: "generated-request-result",
      result: { summary: "Generated request reconciled" }
    });
  });
  await api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token");
  assert.ok(calls[0].body.request_id);
  assert.equal(calls[0].body.request_id, calls[1].body.request_id);
  assert.equal(calls[0].headers["X-RoleSift-Request-Id"], calls[1].headers["X-RoleSift-Request-Id"]);
}

async function assertClientNetworkFailureReconcilesWithSameRequest() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 1) throw new TypeError("connection reset after dispatch");
    return analysisResponse(200, {
      ok: true,
      cached: true,
      credits_charged: 0,
      settlement_state: "saved",
      request_id: "client-network-reconcile",
      correlation_id: "client-network-reconcile",
      scan_result_id: "network-reconciled-result",
      result: { summary: "Network failure reconciled" }
    });
  });
  const result = await api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-network-reconcile");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].request_id, calls[1].request_id);
  assert.equal(result.roleSiftMeta.settlementState, "saved");
}

async function assertClientRepeatedNetworkFailureIsPending() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push(JSON.parse(options.body));
    throw new TypeError("ambiguous network failure");
  });
  await assert.rejects(
    () => api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-network-pending"),
    (error) => {
      assert.equal(calls.length, 2);
      assert.equal(calls[0].request_id, calls[1].request_id);
      assert.equal(error.code, "SCAN_STATUS_PENDING");
      assert.equal(error.details.settlement_state, "pending");
      assert.equal(error.details.initial_transport_error, "BACKEND_UNAVAILABLE");
      assert.doesNotMatch(error.message, /not charged|no charge/i);
      return true;
    }
  );
}

async function assertClientAmbiguousTimeoutDoesNotPromiseNoCharge() {
  const api = loadApiClient(async (_url, options = {}) => abortableNever(options.signal));
  await assert.rejects(
    () => api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-pending"),
    (error) => {
      assert.equal(error.code, "SCAN_STATUS_PENDING");
      assert.equal(error.details.settlement_state, "pending");
      assert.equal(error.details.request_id, "client-pending");
      assert.match(error.message, /may still complete/i);
      assert.doesNotMatch(error.message, /not charged|no charge/i);
      return true;
    }
  );
}

function configureScanEnvironment(overrides = {}) {
  const keys = [
    "ROLESIFT_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "OPENAI_SCAN_TIMEOUT_QUICK_MS",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ];
  const env = preserveEnv(keys);
  const originalFetch = global.fetch;
  process.env.ROLESIFT_USE_OPENAI = "true";
  process.env.OPENAI_API_KEY = "timeout-test-key";
  process.env.OPENAI_MODEL = "gpt-test";
  process.env.OPENAI_MODEL_QUICK = "gpt-test";
  Object.assign(process.env, overrides);
  setSmokeSupabasePersistenceEnv();
  return {
    restore() {
      global.fetch = originalFetch;
      restoreEnv(env);
    }
  };
}

function createSuccessfulScanFetch(persistenceFetch) {
  return async (url, options = {}) => {
    if (String(url).includes("api.openai.com")) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ output_text: JSON.stringify(validStructuredScanAnalysis()) })
      };
    }
    const response = persistenceFetch(url, options);
    if (response) return response;
    throw new Error(`Unexpected successful-scan fetch: ${String(url)}`);
  };
}

function loadApiClient(fetchImpl) {
  const shared = require("../src/lib/shared");
  const domainPolicy = require("../src/lib/domainPolicy");
  const sandbox = {
    AbortController,
    URL,
    console,
    fetch: fetchImpl,
    RoleSiftShared: shared,
    RoleSiftDomainPolicy: domainPolicy,
    setTimeout: (callback) => setTimeout(callback, 1),
    clearTimeout
  };
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(read("src/lib/apiClient.js"), sandbox, { filename: "src/lib/apiClient.js" });
  return sandbox.RoleSiftApiClient;
}

function abortableNever(signal) {
  return new Promise((_resolve, reject) => {
    const abort = () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      reject(error);
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener?.("abort", abort, { once: true });
  });
}

function analysisResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => /request-id|correlation-id/i.test(name) ? data.request_id || "" : "application/json" },
    json: async () => data
  };
}

function scanBody(requestId) {
  return {
    request_id: requestId,
    scan_type: "quick",
    job_text: validJobText(),
    jobMetadata: {
      title: "Graduate Analyst",
      company: "Example Group",
      sourceUrl: `https://example.com/jobs/${requestId}`
    }
  };
}

function clientJob() {
  return {
    title: "Graduate Analyst",
    company: "Example Group",
    description: validJobText(),
    sourceUrl: "https://example.com/jobs/client-timeout",
    scanInputMode: "manual_paste",
    sourceMode: "manual_paste",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste"
  };
}

function numericConstant(source, name) {
  const match = source.match(new RegExp(`const\\s+${name}\\s*=\\s*([0-9_]+)`));
  assert.ok(match, `Missing ${name}.`);
  return Number(match[1].replace(/_/g, ""));
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
