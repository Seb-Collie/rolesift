'use strict';
// Real Node HTTP request/response lifecycle on loopback; provider is a synthetic function.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createHash } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const { createObserver, policyHash } = require('./lib/deployed-acceptance-observer');
const hash = value => createHash('sha256').update(value).digest('hex');
const observerSource = path.join(__dirname, 'lib/deployed-acceptance-observer.js');
const initialObserverHash = hash(fs.readFileSync(observerSource));
const secret = 'synthetic-acceptance-secret-never-real-1234567890';
const deploymentId = 'dpl_synthetic123', projectId = 'proj_synthetic123';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const body = JSON.stringify({ job: 'SYNTHETIC_JOB_PRIVATE_TEXT', profile: 'SYNTHETIC_PROFILE_PRIVATE_TEXT' });
let checks = 0;
function providerBody(label = '') { return { model: 'gpt-5.4-mini', store: false, max_output_tokens: 1200,
  input: [{ role: 'system', content: 'SYNTHETIC_SYSTEM_PRIVATE_TEXT' }, { role: 'user', content: body + label }] }; }
function providerResponse(id = 'resp_synthetic', usage = { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 0 } }) {
  return new Response(JSON.stringify({ id, usage, output: 'SYNTHETIC_PROVIDER_PRIVATE_TEXT' }), { status: 200, headers: { 'content-type': 'application/json' } });
}
function request(port, { data = body, route = '/api/analyze-job', method = 'POST', id = 'one', credential = secret, extraHeaders = {} } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json', ...extraHeaders };
    if (credential !== null) headers['x-rolesift-acceptance-secret'] = credential;
    if (id !== null) headers['x-rolesift-acceptance-invocation'] = id;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers, agent: false }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', chunk => text += chunk); res.on('end', () => {
        const encoded = res.headers['x-rolesift-acceptance-observation'];
        resolve({ status: res.statusCode, headers: res.headers, text, observation: encoded ? JSON.parse(Buffer.from(encoded, 'base64url').toString()) : null });
      });
    });
    req.on('error', reject); req.end(data);
  });
}
async function withServer(options, run) {
  const invocations = options.invocations || [{ id: 'one', requestBodyHash: hash(body), providerAllowed: true }];
  const policy = { phase: 'observer-local-test', sourceFingerprint: hash('synthetic source'), invocations,
    envelope: { model: 'gpt-5.4-mini', maxRequestBytes: 131072, maxOutputTokens: 5000, maxAttempts: 2 } };
  policy.manifestSha = policyHash(policy);
  const calls = [], state = { applicationCalls: 0 };
  const observer = createObserver({ policy, secret, deploymentId, projectId, nativeFetch: async (url, opts) => {
    calls.push({ url, options: opts });
    return options.provider ? options.provider(url, opts, calls.length) : providerResponse('resp_synthetic_' + calls.length);
  } });
  const handler = observer.wrap(async (req, res) => {
    state.applicationCalls++;
    // Real application pattern: authentication yields before request-body consumption starts.
    await delay(3);
    let text = ''; for await (const chunk of req) text += chunk;
    state.lastRequestBody = text;
    if (options.handler) return options.handler({ req, res, observer, text, state });
    try {
      for (let i = 0; i < (options.attempts || 1); i++) {
        const payload = providerBody(); if (options.mutate) options.mutate(payload);
        await observer.fetch(options.endpoint || 'https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: 'Bearer SYNTHETIC_PROVIDER_SECRET' }, body: JSON.stringify(payload) });
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
    } catch (error) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: error.message })); }
  });
  const server = http.createServer((req, res) => Promise.resolve(handler(req, res)).catch(error => {
    if (!res.headersSent) res.writeHead(500); res.end(JSON.stringify({ error: error.message }));
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run({ observer, policy, calls, state, send: opts => request(server.address().port, opts) }); }
  finally { await new Promise(resolve => server.close(resolve)); }
}
async function main() {
  await withServer({}, async ({ send, calls, policy, state }) => {
    const result = await send(), a = result.observation;
    assert.equal(result.status, 200); assert.equal(state.lastRequestBody, body); assert.equal(a.complete, true); assert.equal(a.phase, policy.phase);
    assert.equal(a.manifestSha, policy.manifestSha); assert.equal(a.sourceFingerprint, policy.sourceFingerprint); assert.equal(a.deploymentId, deploymentId); assert.equal(a.invocationId, 'one');
    assert.equal(a.requestBodyHash, hash(body)); assert.equal(a.attempts.length, 1); assert.equal(a.attempts[0].requestBodyHash, hash(JSON.stringify(providerBody())));
    assert.equal(a.attempts[0].requestBytes, Buffer.byteLength(JSON.stringify(providerBody()))); assert.equal(a.attempts[0].responseId, 'resp_synthetic_1');
    assert.deepEqual(a.attempts[0].usage, { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 0 } });
    assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].options.headers.get('OpenAI-Project'), projectId);
    const exposed = JSON.stringify({ headers: result.headers, text: result.text });
    for (const privateText of [secret, 'SYNTHETIC_PROVIDER_SECRET', 'SYNTHETIC_JOB_PRIVATE_TEXT', 'SYNTHETIC_PROFILE_PRIVATE_TEXT', 'SYNTHETIC_SYSTEM_PRIVATE_TEXT', 'SYNTHETIC_PROVIDER_PRIVATE_TEXT']) assert(!exposed.includes(privateText), 'Sensitive content leaked: ' + privateText);
    assert.equal((await send()).status, 409); assert.equal(calls.length, 1); checks += 2;
  });
  for (const credential of [null, 'wrong-secret', 'x'.repeat(secret.length)]) await withServer({}, async ({ send, calls, state }) => {
    const r = await send({ credential }); assert.equal(r.status, 403); assert.equal(r.observation, null); assert.equal(calls.length, 0); assert.equal(state.applicationCalls, 0); checks++;
  });
  await withServer({}, async ({ send, calls, state, policy }) => {
    const r = await send({ route: '/api/acceptance-preflight', method: 'GET', id: null, data: '' }); assert.equal(r.status, 200); assert.deepEqual(JSON.parse(r.text), { phase: policy.phase, manifestSha: policy.manifestSha, sourceFingerprint: policy.sourceFingerprint, deploymentId });
    assert.equal(r.observation, null); assert.equal(calls.length, 0); assert.equal(state.applicationCalls, 0); checks++;
  });
  await withServer({}, async ({ observer, send, calls }) => {
    await assert.rejects(observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody()) }), /NO_ACTIVE_INVOCATION/);
    const r = await send({ id: null }); assert.equal(r.status, 500); assert.equal(r.observation, null); assert.equal(calls.length, 0); checks++;
  });
  for (const opts of [{ id: 'unknown' }, { method: 'GET' }, { route: '/api/another-route' }]) await withServer({}, async ({ send, calls }) => {
    assert.equal((await send(opts)).status, 409); assert.equal(calls.length, 0); checks++;
  });
  await withServer({ invocations: [{ id: 'one', requestBodyHash: hash(body), providerAllowed: false }] }, async ({ send, calls }) => {
    const r = await send(); assert.equal(r.status, 500); assert.equal(r.observation.complete, true); assert.equal(r.observation.policyViolation, 'CACHE_CALLED_PROVIDER'); assert.deepEqual(r.observation.attempts, []); assert.equal(calls.length, 0); checks++;
  });
  await withServer({ attempts: 3 }, async ({ send, calls }) => {
    const r = await send(); assert.equal(r.observation.complete, true); assert.equal(r.observation.policyViolation, 'ATTEMPTS_EXHAUSTED'); assert.equal(r.observation.attempts.length, 2); assert.equal(calls.length, 2); checks++;
  });
  for (const options of [
    { mutate: p => p.input[1].content = 'x'.repeat(131073) }, { mutate: p => p.model = 'other' }, { mutate: p => p.tools = [{}] },
    { mutate: p => p.store = true }, { mutate: p => p.max_output_tokens = 5001 }, { mutate: p => p.previous_response_id = 'resp_old' },
    { mutate: p => p.input[1].role = 'assistant' }, { mutate: p => p.input.push({ role: 'user', content: 'extra history' }) },
    { endpoint: 'http://api.openai.com/v1/responses' }, { endpoint: 'https://api.openai.com/v1/chat/completions' }
  ]) await withServer(options, async ({ send, calls }) => {
    const r = await send(); assert.equal(r.status, 500); assert.equal(r.observation.complete, true); assert(r.observation.policyViolation); assert.equal(r.observation.attempts.length, 0); assert.equal(calls.length, 0); checks++;
  });
  await withServer({}, async ({ send, calls }) => { const r = await send({ data: body + ' ' }); assert.equal(r.observation.policyViolation, 'BODY_MISMATCH'); assert.equal(r.observation.requestBodyHash, hash(body + ' ')); assert.equal(calls.length, 0); checks++; });
  for (const provider of [
    () => providerResponse('resp_missing_usage', null),
    () => providerResponse('resp_invalid_usage', { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 'bad' } }),
    () => providerResponse('resp_excess_usage', { input_tokens: 999999, output_tokens: 20, input_tokens_details: { cached_tokens: 0 } }),
    () => new Response('not-json', { status: 502 }),
    () => { const error = new Error('Synthetic provider timeout'); error.name = 'AbortError'; throw error; }
  ]) await withServer({ provider }, async ({ send, calls }) => { const r = await send(); assert.equal(r.observation.complete, false); assert.equal(r.observation.attempts.length, 1); assert.equal(calls.length, 1); checks++; });
  let releaseProvider, pendingPromise;
  await withServer({ provider: () => new Promise(resolve => { releaseProvider = () => resolve(providerResponse('resp_late')); }), handler: ({ res, observer }) => {
    pendingPromise = observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody()) });
    res.end('{"early":true}');
  } }, async ({ send, calls }) => {
    const r = await send(); assert.equal(r.observation.complete, false); assert.equal(r.observation.attempts.length, 1); assert.equal(r.observation.attempts[0].usage, undefined); assert.equal(calls.length, 1);
    releaseProvider(); await pendingPromise; assert.equal(r.observation.complete, false, 'Previously emitted incomplete attestation must remain incomplete'); checks++;
  });
  let streamController, clonePromise;
  await withServer({ provider: () => new Response(new ReadableStream({ start(controller) { streamController = controller; } }), { status: 200 }), handler: ({ res, observer }) => {
    clonePromise = observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody()) }); res.end('{}');
  } }, async ({ send }) => {
    const r = await send(); assert.equal(r.observation.complete, false); assert.equal(r.observation.attempts.length, 1);
    streamController.enqueue(new TextEncoder().encode(JSON.stringify({ id: 'resp_stream', usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 0 } } })));
    streamController.close(); await clonePromise; assert.equal(r.observation.complete, false); checks++;
  });
  await withServer({ provider: async (url, opts, index) => { await delay(3); return providerResponse('parallel_' + index); }, handler: async ({ res, observer }) => {
    const outcomes = await Promise.allSettled(Array.from({ length: 3 }, () => observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody()) })));
    assert.equal(outcomes.filter(x => x.status === 'rejected').length, 1); res.end('{}');
  } }, async ({ send, calls }) => { const r = await send(); assert.equal(r.observation.complete, true); assert.equal(r.observation.policyViolation, 'ATTEMPTS_EXHAUSTED'); assert.equal(calls.length, 2); checks++; });
  let latePromise;
  await withServer({ handler: ({ res, observer }) => { res.end('{}'); latePromise = observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody()) }).then(() => 'unexpected', error => error.message); } }, async ({ send, calls }) => {
    const r = await send(); assert.equal(r.observation.attempts.length, 0); assert.match(await latePromise, /NO_ACTIVE_INVOCATION/); assert.equal(calls.length, 0); checks++;
  });
  const bodyA = JSON.stringify({ label: 'alpha' }), bodyB = JSON.stringify({ label: 'beta' });
  await withServer({ invocations: [{ id: 'alpha', requestBodyHash: hash(bodyA), providerAllowed: true }, { id: 'beta', requestBodyHash: hash(bodyB), providerAllowed: true }],
    handler: async ({ text, observer, res }) => { const label = JSON.parse(text).label; await observer.fetch('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify(providerBody(label)) }); res.end('{}'); },
    provider: async (url, opts) => { const label = JSON.parse(opts.body).input[1].content.endsWith('alpha') ? 'alpha' : 'beta'; await delay(label === 'alpha' ? 15 : 1); return providerResponse('resp_' + label); }
  }, async ({ send, calls }) => {
    const [a, b] = await Promise.all([send({ id: 'alpha', data: bodyA }), send({ id: 'beta', data: bodyB })]);
    for (const [r, label, text] of [[a, 'alpha', bodyA], [b, 'beta', bodyB]]) { assert.equal(r.observation.complete, true); assert.equal(r.observation.invocationId, label); assert.equal(r.observation.requestBodyHash, hash(text)); assert.equal(r.observation.attempts.length, 1); assert.equal(r.observation.attempts[0].responseId, 'resp_' + label); }
    assert.equal(calls.length, 2); checks++;
  });
  await withServer({ provider: async () => { await delay(10); return providerResponse(); } }, async ({ send, calls }) => {
    const responses = await Promise.all([send(), send()]); assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]); assert.equal(calls.length, 1); checks++;
  });
  assert.equal(hash(fs.readFileSync(observerSource)), initialObserverHash, 'Observer source changed during test');
  console.log(JSON.stringify({ observerSourceHash: initialObserverHash, passed: true, checks, actualNodeHttp: true, network: 'loopback only', providerCalls: 0, providerStubOnly: true, realLedgerAccess: false }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
