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
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");
const ScanLifecycle = require("../src/lib/scanLifecycle");

const root = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertDeadlineOrdering();
  assertSettlementStateMachineContracts();
  await assertRateLimitErrorsIncludeCorrelation();
  await assertSlowTelemetryDoesNotBlockSavedResponse();
  await assertCacheFailureDoesNotStartPaidWork();
  await assertProviderTimeoutRefundsExactlyOnce();
  await assertAmbiguousReservationIsPending();
  await assertAmbiguousRefundIsPending();
  await assertClientTimeoutReconcilesWithSameRequest();
  await assertClientNetworkFailureDoesNotRetryOrPend();
  await assertClientGeneratedRequestIdIsStableAcrossReconciliation();
  await assertClientAmbiguousTimeoutDoesNotPromiseNoCharge();
  await assertClientResponseLessFailureIsNotPending();
  console.log("Scan timeout boundary checks passed.");
}

function assertSettlementStateMachineContracts() {
  const pendingCases = [
    { settlementState: "pending" },
    { code: "SCAN_STATUS_PENDING" },
    { code: "SCAN_REPAIR_PENDING" },
    { code: "SCAN_ALREADY_IN_PROGRESS" }
  ];
  for (const response of pendingCases) {
    assert.deepEqual(ScanLifecycle.settlementStatus(response), {
      state: response.settlementState || "pending",
      pending: true,
      terminal: false
    });
  }

  for (const code of ["RATE_LIMITED", "SCANNER_MAINTENANCE", "AUTHENTICATION_REQUIRED"]) {
    assert.deepEqual(
      ScanLifecycle.settlementStatus({
        ok: false,
        code,
        settlement_state: "not_started",
        pendingReconciliation: true,
        requestId: "same-original-request"
      }),
      { state: "not_started", pending: true, terminal: false },
      `${code} during same-ID reconciliation must preserve the older unknown settlement`
    );
  }

  const terminalCases = [
    { settlementState: "saved", code: "SCAN_RESULT_UNAVAILABLE" },
    { settlement_state: "completed" },
    { settlementState: "already_completed" },
    { settlementState: "refunded" },
    { settlement_state: "stale_refunded" },
    { settlementState: "not_started" },
    { ok: true, settlementState: "saved" },
    { savedResultHandoff: { scanResultId: "saved-result" } }
  ];
  for (const response of terminalCases) {
    const status = ScanLifecycle.settlementStatus(response);
    assert.equal(status.pending, false, `${JSON.stringify(response)} must not remain pending`);
    assert.equal(status.terminal, true, `${JSON.stringify(response)} must clear the pending registry`);
  }

  const unknown = ScanLifecycle.settlementStatus({ ok: false, code: "BACKEND_UNAVAILABLE" });
  assert.deepEqual(unknown, { state: "", pending: false, terminal: false }, "an unknown settlement must remain recoverable rather than being falsely cleared");

  const background = read("src/background/index.js");
  const popup = read("src/popup/popup.js");
  const content = read("src/content/index.js");
  assert.ok(background.indexOf('"src/lib/scanLifecycle.js"') < background.indexOf('"src/content/index.js"'), "background injection must load the lifecycle classifier before the content script");
  assert.ok(popup.indexOf('"src/lib/scanLifecycle.js"') < popup.indexOf('"src/content/index.js"'), "popup injection must load the lifecycle classifier before the content script");
  assert.match(background, /const settlement = ScanLifecycle\.settlementStatus\(response\)[\s\S]*settlement\.pending[\s\S]*settlement\.terminal[\s\S]*clearPendingScan/, "background must use the shared classifier to remember or clear pending state");
  assert.ok((popup.match(/RoleSiftScanLifecycle\.settlementStatus\(response\)/g) || []).length >= 2, "both popup scan paths must use the shared classifier");
  assert.match(content, /RoleSiftScanLifecycle\.settlementStatus\(response\)[\s\S]*settlement\.terminal[\s\S]*pendingScanRequestId = ""/, "content overlay must clear every shared terminal settlement");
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
  const popup = read("src/popup/popup.js");
  const content = read("src/content/index.js");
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
  assert.match(backend, /SCAN_RESULT_UNAVAILABLE[\s\S]*original credit settlement is final[\s\S]*0 additional credits/, "completed-without-result responses must state both result availability and incremental credit outcome");
  assert.match(client, /SCAN_STATUS_PENDING/);
  assert.match(popup, /rememberPendingPopupScanRetry\(\{ requestId, scanType: normalizedScanType, mode: "manual_paste", job, scanContext \}\)/, "popup timeouts must persist the submitted request identity, immutable context, and manual payload for status recovery");
  assert.match(popup, /type: "GET_PENDING_SCAN"[\s\S]*pendingPopupScanRetry = pending/, "popup reopen must hydrate the user-bound pending scan from background session storage");
  assert.match(popup, /RoleSiftScanLifecycle\.settlementStatus\(response\)/, "all backend settlement codes must use the shared state classifier");
  assert.match(popup, /retryPendingScan: reconciliationPending/, "backend pending or still-unconfirmed responses must retain the status-check action");
  assert.doesNotMatch(popup, /pendingPopupScanRetry\?\.requestId === requestId\) pendingPopupScanRetry = null/, "a retry must keep durable pending state until a terminal response");
  const background = read("src/background/index.js");
  assert.match(background, /PENDING_SCAN_KEY = "rolesift_pending_scan"[\s\S]*PENDING_SCAN_TTL_MS = 15 \* 60 \* 1000/, "pending scans must be session scoped and expiry bounded");
  assert.match(background, /existingPendingScan\.requestId !== submittedRequestId[\s\S]*code: "SCAN_STATUS_PENDING"/, "a different request must be blocked while settlement is unknown");
  assert.match(background, /reconcilingPendingScan\?\.job \|\| message\.job[\s\S]*reconcilePending: Boolean\(reconcilingPendingScan\)/, "same-ID recovery must use the background-owned original job snapshot");
  assert.match(background, /if \(!options\.reconcilePending\) \{[\s\S]*validateLiveScanContext\(scanContext\)/, "pending status recovery may bypass only pre-submit live-page validation and must still use terminal handoff checks");
  assert.match(popup, /startManualScan\(pending\.scanType, \{ allowCachedReplay: true, requestId: pending\.requestId \}\)/, "manual-paste status checks must reuse the original request identity");
  assert.match(content, /pendingScanRequestId = requestId/, "overlay timeouts must retain the submitted request identity");
  assert.match(content, /RoleSiftScanLifecycle\.settlementStatus\(response\)[\s\S]*state\.errorCode = pendingSettlement \? "SCAN_STATUS_PENDING"/, "overlay pending variants must normalize through the shared state classifier");
  assert.ok(content.indexOf("if (!response?.ok && responsePendingSettlement)") < content.indexOf("const liveRenderJob = detectJob"), "a global pending response must render before current-page context validation can discard it");
  assert.match(content, /const pendingRequestId = state\.pendingScanRequestId[\s\S]*state\.pendingScanRequestId = pendingRequestId[\s\S]*Check that scan status before starting a scan for this job/, "navigation must preserve recovery for a prior-page pending scan");
  assert.match(content, /runScan\(state\.scanType, \{ requestId \}\)/, "overlay status checks must reuse the original request identity");
  assert.doesNotMatch(content.slice(content.indexOf('if (error?.code === "SCAN_TIMEOUT")'), content.indexOf("clearTrackedTimeout(longScanNoticeTimer);", content.indexOf('if (error?.code === "SCAN_TIMEOUT")'))), /cost:\s*0/, "an ambiguous overlay timeout must not claim zero cost");
  assert.match(content, /aria-busy="\$\{state\.overlayState === "scanning" \? "true" : "false"\}"/, "the overlay must expose its busy state to assistive technology");
  assert.match(content, /rc-loading-state" role="status" aria-live="polite" aria-atomic="true"/, "the overlay loading state must be announced");
  assert.match(content, /rc-alert" role="alert" aria-live="assertive" aria-atomic="true"/, "the overlay error state must be announced");
  assert.match(content, /Scan complete\. \$\{escapeHtml\(decisionLabel\(state\.result\)\)\} result ready\./, "the completed decision must be announced");
  assert.match(content, /snapshot\.hadFocusInPanel \? app\.querySelector\("\[data-focus-fallback\]"\)/, "state rerenders must restore focus inside the overlay");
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
    assert.match(response.json.message, /credits were restored/i);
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

async function assertClientNetworkFailureDoesNotRetryOrPend() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push(JSON.parse(options.body));
    throw new TypeError("connection failed before a response");
  });
  await assert.rejects(
    () => api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-network-not-started"),
    (error) => {
      assert.equal(calls.length, 1);
      assert.equal(calls[0].request_id, "client-network-not-started");
      assert.equal(error.code, "SCAN_TRANSPORT_FAILED");
      assert.equal(error.details.settlement_state, "not_started");
      assert.equal(error.details.reconciliation_required, false);
      assert.doesNotMatch(error.message, /still processing|may still complete/i);
      return true;
    }
  );
}

async function assertClientResponseLessFailureIsNotPending() {
  const calls = [];
  const api = loadApiClient(async (_url, options = {}) => {
    calls.push(options);
    throw new TypeError("CORS preflight or DNS failure");
  });
  await assert.rejects(
    () => api.analyzeJob(clientJob(), { backendUrl: "https://rolesift.test" }, "quick", "token", "client-response-less"),
    (error) => {
      assert.equal(calls.length, 1);
      assert.equal(error.code, "SCAN_TRANSPORT_FAILED");
      assert.equal(error.details.settlement_state, "not_started");
      assert.equal(error.details.initial_transport_error, "BACKEND_UNAVAILABLE");
      assert.equal(error.details.reconciliation_required, false);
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
        json: async () => ({ output_text: JSON.stringify(validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") })) })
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
  const scanContext = require("../src/lib/scanContext");
  const sandbox = {
    AbortController,
    URL,
    console,
    fetch: fetchImpl,
    RoleSiftShared: shared,
    RoleSiftDomainPolicy: domainPolicy,
    RoleSiftScanContext: scanContext,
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
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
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
