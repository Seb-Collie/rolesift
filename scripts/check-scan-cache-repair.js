#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  createScanPersistenceFetchMock,
  fetchResponse,
  loadAnalyzeJobWithMockAuth,
  preserveEnv,
  restoreEnv,
  setSmokeSupabasePersistenceEnv,
  validJobText
} = require("./smoke-api");
const { scoreStructuredScanEvidence } = require("../api/scan-scoring");
const ScanContext = require("../src/lib/scanContext");
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");

function quickStructured(overrides = {}) {
  return validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan("quick"),
    ...overrides
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertRepairAccountingAndWorkIdentity();
  await assertValidUncertainCacheResultDoesNotRepair();
  await assertValidHistoricalResultIsCanonicalized();
  await assertInvalidIntegrityFixturesRepair();
  await assertConcurrentRepairFixtureConverges();
  await assertCompletedReplayUsesAuthoritativeResultId();
  console.log("Scan cache repair checks passed.");
}

async function assertValidHistoricalResultIsCanonicalized() {
  const fixture = readCacheFixture("valid-historical-result.json");
  const expectedScoring = scoreStructuredScanEvidence(fixture.result_json.structuredScanAnalysis);
  const outcome = await runCacheFixture(fixture, "valid-historical", {
    modelResponse: null,
    forbidModelCall: true
  });

  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.response.json.cached, true);
  assert.equal(outcome.response.json.scan_result_id, fixture.id);
  assert.equal(outcome.response.json.credits_charged, 0);
  assert.equal(outcome.response.json.result.overallScore, expectedScoring.overall_score);
  assert.deepEqual(outcome.response.json.result.roleSiftScoring, expectedScoring);
  assert.equal(outcome.modelCalls, 0);
  assert.equal(outcome.harness.repairReserveCalls.length, 0);
  assert.equal(outcome.harness.reserveCalls.length, 0);
}

async function assertInvalidIntegrityFixturesRepair() {
  for (const fixtureName of ["malformed-result.json", "partial-result.json", "outdated-result.json", "ungrounded-result.json", "malformed-scoring-result.json"]) {
    const fixture = readCacheFixture(fixtureName);
    const outcome = await runCacheFixture(fixture, path.basename(fixtureName, ".json"));
    assert.equal(outcome.response.status, 200, `${fixtureName} should be repaired`);
    assert.equal(outcome.response.json.cached, false, `${fixtureName} must never be returned as a cache hit`);
    assert.equal(outcome.response.json.credits_charged, 0, `${fixtureName} repair must be free`);
    assert.equal(outcome.response.json.repair?.applied, true);
    assert.equal(outcome.response.json.repair?.invalid_scan_result_id, fixture.id);
    assert.notEqual(outcome.response.json.result.summary, fixture.result_json?.summary);
    assert.equal(outcome.modelCalls, 1);
    assert.equal(outcome.harness.repairReserveCalls.length, 1);
    assert.equal(outcome.harness.repairSettlementCalls.length, 1);
    assert.equal(outcome.harness.reserveCalls.length, 0, `${fixtureName} must not enter fresh paid reservation flow`);
    assert.equal(outcome.harness.creditDebits[0]?.creditCost, 0);
  }
}

async function assertValidUncertainCacheResultDoesNotRepair() {
  const harness = loadAnalyzeJobWithMockAuth({
    enforceCreditIdempotency: true,
    creditsAllowed: 30,
    creditsRemaining: 0,
    cachedScanEntitlement: { allowed: true, scanCreditCost: 0 }
  });
  const env = preserveEnv([
    "ROLESIFT_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  let modelCalls = 0;

  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    process.env.OPENAI_API_KEY = "cache-repair-test-key";
    process.env.OPENAI_MODEL = "gpt-test";
    process.env.OPENAI_MODEL_QUICK = "gpt-test";
    setSmokeSupabasePersistenceEnv();

    const body = scanBody("https://example.com/jobs/valid-uncertain-cache");
    const cachedRow = attachMatchingCachedIdentity({
      id: "valid-uncertain-scan-result",
      user_id: "cache-repair-user",
      result_json: cachedResultJson({
        summary: "This valid scan has normal uncertainty: no salary, contract type, or start date is visible.",
        missingInformation: ["No salary, contract type, or start date is visible"],
        structuredScanAnalysis: quickStructured({
          uncertainty_flags: ["No salary, contract type, or start date is visible"]
        })
      }),
      credits_charged: 2,
      created_at: "2026-06-19T12:00:00.000Z",
      expires_at: "2099-01-01T00:00:00.000Z"
    }, body);
    const persistenceFetch = createScanPersistenceFetchMock({
      ignoreQueryFilters: true,
      cachedRows: [cachedRow]
    });

    global.fetch = async (url, options = {}) => {
      if (String(url).includes("api.openai.com")) {
        modelCalls += 1;
        throw new Error("Valid uncertain cache rows must not call OpenAI.");
      }
      const persistenceResponse = persistenceFetch(url, options);
      if (persistenceResponse) return persistenceResponse;
      throw new Error(`Unexpected valid-cache fetch: ${String(url)}`);
    };

    const response = await harness.postAnalyze({ ...body, request_id: "valid-uncertain-cache" });
    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
    assert.equal(response.json.cached, true);
    assert.equal(response.json.credits_charged, 0);
    assert.equal(response.json.scan_result_id, "valid-uncertain-scan-result");

    const bypassResponse = await harness.postAnalyze({
      ...body,
      request_id: "valid-uncertain-cache-bypass",
      cache_bypass: true,
      cache_bypass_reason: "cached_missing_job_details"
    });
    assert.equal(bypassResponse.status, 200);
    assert.equal(bypassResponse.json.cached, true, "Client cache bypass must not authorize repair for a valid uncertain cache row.");

    assert.equal(modelCalls, 0, "Valid uncertain cache rows must not re-run the model.");
    assert.equal(harness.repairReserveCalls.length, 0, "Valid uncertain cache rows must not reserve zero-credit repair work.");
    assert.equal(harness.reserveCalls.length, 0, "Valid uncertain cache rows must not reserve fresh paid work.");
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}

async function assertConcurrentRepairFixtureConverges() {
  const harness = loadAnalyzeJobWithMockAuth({
    enforceCreditIdempotency: true,
    creditsAllowed: 30,
    creditsRemaining: 0,
    cachedScanEntitlement: { allowed: true, scanCreditCost: 0 }
  });
  const env = preserveEnv([
    "ROLESIFT_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  let releaseModel;
  const modelGate = new Promise((resolve) => { releaseModel = resolve; });
  let modelCalls = 0;

  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    process.env.OPENAI_API_KEY = "cache-repair-test-key";
    process.env.OPENAI_MODEL = "gpt-test";
    process.env.OPENAI_MODEL_QUICK = "gpt-test";
    setSmokeSupabasePersistenceEnv();

    const body = scanBody("https://example.com/jobs/cache-repair");
    const fixture = attachMatchingCachedIdentity(readCacheFixture("concurrent-repair-result.json"), body);
    const persistenceFetch = createScanPersistenceFetchMock({
      idPrefix: "repair-result",
      ignoreQueryFilters: true,
      cachedRows: [fixture]
    });

    global.fetch = async (url, options = {}) => {
      if (String(url).includes("api.openai.com")) {
        modelCalls += 1;
        await modelGate;
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            output_text: JSON.stringify(quickStructured({
              recommended_action: "apply_after_tailoring"
            }))
          })
        };
      }
      const persistenceResponse = persistenceFetch(url, options);
      if (persistenceResponse) return persistenceResponse;
      throw new Error(`Unexpected cache repair fetch: ${String(url)}`);
    };

    const [firstRequestId, concurrentRequestId] = fixture.requests;
    const firstPromise = harness.postAnalyze({ ...body, request_id: firstRequestId });
    await waitFor(() => modelCalls === 1);
    const concurrent = await harness.postAnalyze({ ...body, request_id: concurrentRequestId });

    assert.equal(concurrent.status, 409);
    assert.equal(concurrent.json.error, "SCAN_REPAIR_PENDING");
    assert.equal(concurrent.json.settlement_state, "pending");
    assert.equal(concurrent.json.credits_charged, 0);
    assert.equal(concurrent.json.request_id, concurrentRequestId);

    releaseModel();
    const first = await firstPromise;
    assert.equal(first.status, 200);
    assert.equal(first.json.ok, true);
    assert.equal(first.json.cached, false);
    assert.equal(first.json.credits_charged, 0);
    assert.equal(first.json.settlement_state, "saved");
    assert.equal(first.json.repair?.applied, true);
    assert.equal(first.json.repair?.invalid_scan_result_id, fixture.id);

    const replay = await harness.postAnalyze({ ...body, request_id: concurrentRequestId });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.cached, true);
    assert.equal(replay.json.credits_charged, 0);
    assert.equal(replay.json.scan_result_id, "repair-result-1");
    assert.equal(replay.json.settlement_state, "saved");

    const clientBypassAgainstValidCache = await harness.postAnalyze({
      ...body,
      request_id: "valid-cache-bypass",
      cache_bypass: true,
      cache_bypass_reason: "client_requested"
    });
    assert.equal(clientBypassAgainstValidCache.status, 200);
    assert.equal(clientBypassAgainstValidCache.json.cached, true, "Client cache bypass must not authorize repair or fresh work for a valid cache row.");

    assert.equal(modelCalls, 1, "Concurrent repair requests must run the model once.");
    assert.equal(harness.creditDebits.length, 1, "Repair race must create one zero-credit reservation.");
    assert.equal(harness.creditDebits[0]?.creditCost, 0, "Repair reservation must not charge credits.");
    assert.equal(harness.repairReserveCalls.length, 2, "Both repair requests should converge through the repair reservation RPC.");
    assert.equal(harness.repairSettlementCalls.length, 1, "Repair result must settle exactly once.");
    assert.equal(harness.recordCalls.length, 0, "Repair must not emit a second scan-completed usage event.");
    assert.equal(harness.repairReserveCalls[0][2], harness.repairReserveCalls[1][2], "Repair coordination must use a stable internal request ID.");
    assert.match(harness.repairReserveCalls[0][2], /^repair:/);
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}

async function runCacheFixture(fixture, requestId, options = {}) {
  const harness = loadAnalyzeJobWithMockAuth({
    enforceCreditIdempotency: true,
    creditsAllowed: 30,
    creditsRemaining: 0,
    cachedScanEntitlement: { allowed: true, scanCreditCost: 0 }
  });
  const env = preserveEnv([
    "ROLESIFT_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  let modelCalls = 0;

  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    process.env.OPENAI_API_KEY = "cache-integrity-test-key";
    process.env.OPENAI_MODEL = "gpt-test";
    process.env.OPENAI_MODEL_QUICK = "gpt-test";
    setSmokeSupabasePersistenceEnv();
    const body = scanBody(`https://example.com/jobs/${requestId}`);
    attachMatchingCachedIdentity(fixture, body);
    const persistenceFetch = createScanPersistenceFetchMock({
      idPrefix: `${requestId}-replacement`,
      ignoreQueryFilters: true,
      cachedRows: [fixture]
    });
    global.fetch = async (url, fetchOptions = {}) => {
      if (String(url).includes("api.openai.com")) {
        modelCalls += 1;
        if (options.forbidModelCall) throw new Error("Valid historical cache rows must not call OpenAI.");
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            output_text: JSON.stringify(options.modelResponse || quickStructured())
          })
        };
      }
      const persistenceResponse = persistenceFetch(url, fetchOptions);
      if (persistenceResponse) return persistenceResponse;
      throw new Error(`Unexpected cache fixture fetch: ${String(url)}`);
    };

    const response = await harness.postAnalyze({
      ...body,
      request_id: requestId
    });
    return { harness, modelCalls, response };
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}

function readCacheFixture(name) {
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "scan-cache", name), "utf8"));
  if (fixture.structured_fixture === "valid") {
    fixture.result_json.structuredScanAnalysis = quickStructured(fixture.structured_overrides || {});
  }
  if (fixture.scoring_fixture === "current") {
    fixture.result_json.roleSiftScoring = scoreStructuredScanEvidence(fixture.result_json.structuredScanAnalysis);
  }
  delete fixture.structured_fixture;
  delete fixture.structured_overrides;
  delete fixture.scoring_fixture;
  return fixture;
}

async function assertCompletedReplayUsesAuthoritativeResultId() {
  const harness = loadAnalyzeJobWithMockAuth({
    enforceCreditIdempotency: true,
    creditsAllowed: 30,
    creditsRemaining: 30,
    cachedScanEntitlement: { allowed: true, scanCreditCost: 0 }
  });
  const env = preserveEnv([
    "ROLESIFT_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  const storedRows = [];
  let modelCalls = 0;
  let cacheKeyLookups = 0;
  let idLookups = 0;

  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    process.env.OPENAI_API_KEY = "cache-replay-test-key";
    process.env.OPENAI_MODEL = "gpt-test";
    process.env.OPENAI_MODEL_QUICK = "gpt-test";
    setSmokeSupabasePersistenceEnv();

    global.fetch = async (url, options = {}) => {
      const requestUrl = String(url || "");
      if (requestUrl.includes("api.openai.com")) {
        modelCalls += 1;
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            output_text: JSON.stringify(quickStructured({
              recommended_action: "apply_after_tailoring"
            }))
          })
        };
      }
      if (requestUrl.endsWith("/rest/v1/scan_results") && String(options.method || "").toUpperCase() === "POST") {
        const body = JSON.parse(String(options.body || "{}"));
        const stored = {
          id: "completed-replay-result",
          created_at: "2026-06-20T12:00:00.000Z",
          expires_at: "2099-01-01T00:00:00.000Z",
          ...body
        };
        storedRows.unshift(stored);
        return fetchResponse(201, [stored]);
      }
      if (requestUrl.includes("/rest/v1/scan_results?")) {
        const query = new URL(requestUrl).searchParams;
        const idFilter = String(query.get("id") || "");
        if (idFilter === "eq.completed-replay-result") {
          idLookups += 1;
          return fetchResponse(200, storedRows.filter((row) => row.id === "completed-replay-result"));
        }
        cacheKeyLookups += 1;
        return fetchResponse(200, []);
      }
      throw new Error(`Unexpected completed replay fetch: ${requestUrl}`);
    };

    const body = scanBody("https://example.com/jobs/completed-replay");
    const first = await harness.postAnalyze({ ...body, request_id: "completed-replay-request" });
    assert.equal(first.status, 200);
    assert.equal(first.json.ok, true);
    assert.equal(first.json.cached, false);
    assert.equal(first.json.scan_result_id, "completed-replay-result");
    const cacheKeyLookupsAfterFirst = cacheKeyLookups;

    const replay = await harness.postAnalyze({ ...body, request_id: "completed-replay-request" });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.ok, true);
    assert.equal(replay.json.cached, true);
    assert.equal(replay.json.scan_result_id, "completed-replay-result");
    assert.notEqual(replay.json.error, "SCAN_RESULT_UNAVAILABLE");
    assert.equal(modelCalls, 1, "Completed replay must not re-run the model.");
    assert.equal(idLookups, 1, "Completed replay must use the authoritative scan_result_id.");
    assert.ok(cacheKeyLookupsAfterFirst >= 1, "The first request should prove cache-key reads were empty before model work.");
    assert.equal(cacheKeyLookups, cacheKeyLookupsAfterFirst + 1, "Completed replay may perform its normal pre-reservation cache lookup, but must not need another cache-key fallback after the authoritative ID lookup succeeds.");
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}

function assertRepairAccountingAndWorkIdentity() {
  const root = path.resolve(__dirname, "..");
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/20260620120000_scan_result_repair_integrity.sql"), "utf8");
  const analyze = fs.readFileSync(path.join(root, "api/analyze-job.js"), "utf8");
  const workFingerprintBody = analyze.match(/function buildScanBillingFingerprint[\s\S]*?\n}\n/)?.[0] || "";
  assert.match(migration, /create or replace function public\.reserve_scan_work/i);
  assert.match(migration, /'scan_credit_debit',\s*null,\s*0[\s\S]*'analyze-job-cache-repair:reserved'/i);
  assert.match(migration, /target_user_id, 'scan_completed', null, 0, target_invalid_scan_result_id/i);
  assert.match(migration, /complete_scan_result_repair[\s\S]*where id = target_invalid_scan_result_id[\s\S]*and deleted_at is null[\s\S]*for update/i);
  assert.doesNotMatch(migration, /set[\s\S]*deleted_at = null/);
  assert.match(analyze, /if \(!repairContext\) \{[\s\S]*recordSuccessfulScan/);
  assert.match(workFingerprintBody, /operation: "scan_work"/);
  assert.doesNotMatch(workFingerprintBody, /creditCost|upgradeCreditDiscount|upgradeFromScanResultId|ledgerSource/);
}

function scanBody(sourceUrl) {
  const body = {
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: validJobText(),
    jobMetadata: {
      title: "Graduate Analyst",
      company: "Example Group",
      sourceUrl,
      provider: "generic"
    }
  };
  body.job_identity = buildMatchingJobIdentity(body);
  return body;
}

function buildMatchingJobIdentity(body = {}) {
  const sourceUrl = body.jobMetadata?.sourceUrl || "";
  const identity = {
    version: 1,
    provider: String(body.jobMetadata?.provider || "").toLowerCase(),
    providerJobId: "",
    canonicalUrl: ScanContext.canonicalizeUrl(sourceUrl),
    title: body.jobMetadata?.title || "",
    company: body.jobMetadata?.company || "",
    contentHash: ScanContext.contentHash(body.job_text || ""),
    evidence: []
  };
  identity.fingerprint = testIdentityHash([
    identity.version,
    identity.provider,
    identity.providerJobId,
    identity.canonicalUrl,
    identity.title.toLowerCase(),
    identity.company.toLowerCase(),
    identity.contentHash
  ].join("|"));
  return identity;
}

function attachMatchingCachedIdentity(row = {}, body = {}) {
  if (!row.result_json || typeof row.result_json !== "object") return row;
  row.result_json.roleSiftMeta = {
    ...(row.result_json.roleSiftMeta || {}),
    jobIdentity: { ...(body.job_identity || buildMatchingJobIdentity(body)) }
  };
  return row;
}

function testIdentityHash(value = "") {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `identity_v1_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function cachedResultJson(overrides = {}) {
  const result = {
    scanType: "quick",
    fitScore: 62,
    overallScore: 62,
    overallVerdict: "maybe",
    decision: "Tailor then apply",
    confidence: "medium",
    summary: "Valid cached scan result.",
    topReasons: ["The role has relevant graduate analyst evidence."],
    positiveSignals: ["Graduate analyst role"],
    missingInformation: [],
    structuredScanAnalysis: quickStructured(),
    roleSiftMeta: {
      pipelineVersion: "rolesift_scan_pipeline_v3",
      scanType: "quick"
    },
    ...overrides
  };
  result.roleSiftScoring = scoreStructuredScanEvidence(result.structuredScanAnalysis);
  return result;
}

async function waitFor(predicate) {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Timed out waiting for deterministic cache repair stage.");
}
