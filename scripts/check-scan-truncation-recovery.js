#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validStructuredScanAnalysis, strategicInsightsForScan } = require('./structured-scan-fixtures');
const { evaluateProviderLine } = require('./provider-decision-quality-eval');
const { createScanPersistenceFetchMock, loadAnalyzeJobWithMockAuth, preserveEnv, restoreEnv, setSmokeSupabasePersistenceEnv, validJobText } = require('./smoke-api');

// Actual handler, mocked auth/ledger/persistence/provider. No real network fallback.
const valid = tier => ({ status: 'completed', output_text: JSON.stringify(validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan(tier) })) });
const truncated = { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [{ type: 'message', status: 'incomplete', content: [{ type: 'output_text', text: '{"schema_version":' }] }] };
const invalid = { status: 'completed', output_text: fs.readFileSync(path.join(__dirname, 'fixtures/scanner-analysis/empty-structured-evidence.json'), 'utf8') };
const limited = { httpStatus: 429, body: { error: { type: 'rate_limit_exceeded', code: 'rate_limit_exceeded', message: 'Fixture rate limit' } } };

main().catch(error => { console.error(error); process.exitCode = 1; });
async function main() {
  assertEvaluatorTruncationReporting();
  for (const tier of ['full', 'deep']) {
    const result = await run([truncated, valid(tier)], `truncation-success-${tier}`, { tier });
    assertSuccess(result, 2);
    assert.equal(result.requests[0].reasoning.effort, 'low');
    assert.equal(result.requests[1].reasoning.effort, 'none');
    assert.equal(result.requests[1].max_output_tokens, result.requests[0].max_output_tokens, 'recovery cannot increase the reserved output ceiling');
    assert.equal(result.signals[0], result.signals[1], 'retry shares the original deadline/controller');
    assert(!JSON.stringify(result.requests[0].input).includes('OPENAI_OUTPUT_TRUNCATED'));
    assert(JSON.stringify(result.requests[1].input).includes('OPENAI_OUTPUT_TRUNCATED'), 'recovery reason reaches retry prompt');
  }

  const twice = await run([truncated, truncated, valid('full')], 'truncation-twice');
  assertFailure(twice, 2, 'OPENAI_OUTPUT_TRUNCATED');
  assert.equal(twice.requests[1].reasoning.effort, 'none');

  const rateLimited = await run([limited, valid('full')], 'truncation-http429');
  assertFailure(rateLimited, 1);
  assert.notEqual(rateLimited.response.json.error, 'OPENAI_OUTPUT_TRUNCATED');

  const recoveryRateLimited = await run([truncated, limited, valid('full')], 'truncation-recovery-http429');
  assertFailure(recoveryRateLimited, 2, 'OPENAI_RATE_LIMITED');
  assert.equal(recoveryRateLimited.requests[1].reasoning.effort, 'none');

  const unsafeRecovery = await run([truncated, invalid, valid('full')], 'truncation-invalid-recovery');
  assertFailure(unsafeRecovery, 2, 'OPENAI_SEMANTIC_INVALID');

  const semanticOnly = await run([invalid, valid('full')], 'truncation-semantic-only');
  assertSuccess(semanticOnly, 2);
  assert.equal(semanticOnly.requests[0].reasoning.effort, 'low');
  assert.equal(semanticOnly.requests[1].reasoning.effort, 'low', 'ordinary semantic retry cannot trigger truncation-only reasoning change');

  const initialValid = await run([valid('full')], 'truncation-no-recovery');
  assertSuccess(initialValid, 1);
  assert.equal(initialValid.requests[0].reasoning.effort, 'low');

  const unsupported = await run([truncated, valid('full')], 'truncation-model-without-none', { model: 'gpt-5-mini' });
  assertSuccess(unsupported, 2);
  assert.deepEqual(unsupported.requests[1].reasoning, unsupported.requests[0].reasoning, 'unsupported models retain their configured reasoning');
  assert.notEqual(unsupported.requests[1].reasoning?.effort, 'none');

  // Even a complete-looking payload must not bypass provider completeness status.
  const itemIncomplete = { ...valid('full'), output: [{ type: 'message', status: 'incomplete', content: [] }] };
  const itemResult = await run([itemIncomplete, valid('full')], 'truncation-output-item');
  assertSuccess(itemResult, 2);
  assert.equal(itemResult.requests[1].reasoning.effort, 'none');
  console.log('PASS actual-handler truncation recovery: same output caps, shared signal, two-attempt bound, single settlement/save, refunds, 429 isolation and semantic validation.');
}

function assertEvaluatorTruncationReporting() {
  const manifest = { corpusLimit: 1, repeats: 1, configs: [{ id: 'full', scanType: 'full' }] };
  const cases = [{ id: 'incomplete-reporting-fixture', index: 0, expected: { action: 'apply', payloadAccepted: true } }];
  const probes = [
    [truncated, true],
    [{ ...truncated, incomplete_details: { reason: 'length' } }, true],
    [{ ...valid('full'), incomplete_details: { reason: 'max_output_tokens' }, output: [{ status: 'incomplete' }] }, true],
    [{ ...valid('full'), output: [{ status: 'incomplete', incomplete_details: { reason: 'length' } }] }, true],
    [{ ...valid('full'), status: 'incomplete', incomplete_details: { reason: 'content_filter' } }, false],
    [{ ...valid('full'), output: [{ status: 'incomplete' }] }, false],
    [{ ...valid('full'), status: 'incomplete', incomplete_details: { reason: 'unknown' } }, false]
  ];
  for (const [body, knownTruncation] of probes) {
    const row = evaluateProviderLine({ custom_id: 'dqv1:full:0:0', response: { status_code: 200, body } }, manifest, cases);
    assert.equal(row.actualAction, 'fail_closed', 'complete-looking JSON cannot override provider incomplete status');
    assert.equal(row.semanticValid, false);
    assert.match(row.evaluationError.message, /Provider response incomplete:/);
    assert.equal(row.evaluationError.code, knownTruncation ? 'OPENAI_OUTPUT_TRUNCATED' : null);
    assert.equal(row.retryRequired, knownTruncation, 'only known output-length failures acquire truncation retry classification');
    assert.equal(row.providerAttemptCount, 1, 'classification must never make a provider call');
  }
}

function assertSuccess(result, calls) {
  assert.equal(result.response.status, 200, JSON.stringify(result.response.json));
  assert.equal(result.requests.length, calls);
  assert.equal(result.harness.reserveCalls.length, 1);
  assert.equal(result.harness.settlementCalls.length, 1);
  assert.equal(result.harness.refundCalls.length, 0);
  assert.equal(result.harness.recordCalls.length, 1);
  assert.equal(result.saveCount, 1);
  assert.equal(result.response.json.credits_charged, result.tier === 'deep' ? 10 : 5);
  assertControls(result);
}
function assertFailure(result, calls, code) {
  assert(result.response.status >= 400, JSON.stringify(result.response.json));
  if (code) assert.equal(result.response.json.error, code);
  assert.equal(result.response.json.settlement_state, 'refunded');
  assert.equal(result.requests.length, calls);
  assert.equal(result.harness.reserveCalls.length, 1);
  assert.equal(result.harness.settlementCalls.length, 0);
  assert.equal(result.harness.refundCalls.length, 1);
  assert.equal(result.harness.recordCalls.length, 0);
  assert.equal(result.saveCount, 0);
  assertControls(result);
}
function assertControls(result) {
  for (const request of result.requests) {
    assert.equal(request.store, false);
    assert.equal(request.max_output_tokens, result.requests[0].max_output_tokens);
    assert(request.max_output_tokens > 0);
  }
}
async function run(sequence, requestId, { tier = 'full', model = 'gpt-5.4-mini' } = {}) {
  const harness = loadAnalyzeJobWithMockAuth({ currentPlan: 'pro', allowedScanTypes: ['quick', 'full_cv', 'deep'], telemetryRecorder() {} });
  const names = ['ROLESIFT_USE_OPENAI', 'ROLE' + 'CHECK_USE_OPENAI', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'OPENAI_MODEL_QUICK', 'OPENAI_MODEL_FULL', 'OPENAI_MODEL_DEEP', 'OPENAI_REASONING_EFFORT', 'OPENAI_REASONING_EFFORT_QUICK', 'OPENAI_REASONING_EFFORT_FULL', 'OPENAI_REASONING_EFFORT_DEEP', 'OPENAI_VERBOSITY', 'OPENAI_VERBOSITY_FULL', 'OPENAI_VERBOSITY_DEEP', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
  const env = preserveEnv(names), originalFetch = global.fetch;
  const requests = [], signals = [];
  let saveCount = 0;
  try {
    for (const name of names.filter(name => name.startsWith('OPENAI_'))) delete process.env[name];
    process.env.ROLESIFT_USE_OPENAI = 'true';
    delete process.env['ROLE' + 'CHECK_USE_OPENAI'];
    process.env.OPENAI_API_KEY = 'offline-truncation-fixture';
    process.env.OPENAI_MODEL = model;
    process.env.OPENAI_MODEL_FULL = model;
    process.env.OPENAI_MODEL_DEEP = model;
    setSmokeSupabasePersistenceEnv();
    const persistence = createScanPersistenceFetchMock({ idPrefix: requestId });
    global.fetch = async (url, options = {}) => {
      if (String(url) === 'https://api.openai.com/v1/responses') {
        assert(requests.length < sequence.length, 'unexpected provider attempt');
        const item = sequence[requests.length];
        requests.push(JSON.parse(options.body));
        signals.push(options.signal);
        const status = item.httpStatus || 200, body = item.body || item;
        return { ok: status === 200, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) };
      }
      const response = persistence(url, options);
      if (response) {
        if (String(url).endsWith('/rest/v1/scan_results') && options.method === 'POST') saveCount++;
        return response;
      }
      throw Error('Unexpected external request in offline truncation regression');
    };
    const response = await harness.postAnalyze({ request_id: requestId, scan_type: tier, source_mode: 'manual_paste', scan_input_mode: 'manual_paste', job_text: validJobText() });
    return { harness, requests, signals, saveCount, response, tier };
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}
