'use strict';
// Offline accounting only. Synthetic temporary ledgers; no acceptance artifact or credentials access.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const budget = require('./lib/deployed-acceptance-budget');
const sha = digit => digit.repeat(64), clone = value => JSON.parse(JSON.stringify(value));
const dirs = []; let checks = 0;
const manifest = { phase: 'hosted-test', deploymentId: 'dpl_synthetic', manifestSha: sha('a'), sourceFingerprint: sha('b'), envelope: { ...budget.ENVELOPE },
  invocations: Array.from({ length: 6 }, (_, index) => ({ id: 'invocation-' + index, requestBodyHash: sha(String(index)), providerAllowed: index < 3 })) };
manifest.manifestSha = budget.policyHash(manifest);
const removal = { deploymentId: manifest.deploymentId, evidenceHash: sha('c'), removed: true, reason: 'Stopped synthetic test and removed deployment' };
function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolesift-deployed-budget-')); dirs.push(dir); const file = path.join(dir, 'ledger.json');
  fs.writeFileSync(file, JSON.stringify({ closed: true, workingCeilingUsd: 7.5, entries: { historical: { state: 'settled', costUsd: 3.8110485, reservedUsd: 4 } } }));
  return { file, read: () => JSON.parse(fs.readFileSync(file)), bytes: () => fs.readFileSync(file, 'utf8'), write: value => fs.writeFileSync(file, JSON.stringify(value)) };
}
function reserved() { const w = world(); budget.reservePhase(w.file, manifest); return w; }
function sent(index = 0) { const w = reserved(); budget.recordSendIntent(w.file, manifest.phase, 'invocation-' + index); return w; }
function attempt(index = 0) { return { requestBodyHash: sha('f'), requestBytes: 10000, model: 'gpt-5.4-mini', maxOutputTokens: 2400, status: 200, responseId: 'response-' + index,
  usage: { input_tokens: 1000, output_tokens: 100, input_tokens_details: { cached_tokens: 200 } } }; }
function observation(index = 0, attempts = [attempt(index)]) { return { deploymentId: manifest.deploymentId, phase: manifest.phase, manifestSha: manifest.manifestSha, sourceFingerprint: manifest.sourceFingerprint,
  invocationId: 'invocation-' + index, requestBodyHash: manifest.invocations[index].requestBodyHash, complete: true, attempts }; }
function failsWithoutWrite(w, fn, match) { const before = w.bytes(); assert.throws(fn, match); assert.equal(w.bytes(), before); checks++; }
function run() {
  const reordered = Object.fromEntries(Object.entries(manifest).reverse());
  reordered.envelope = Object.fromEntries(Object.entries(manifest.envelope).reverse());
  assert.equal(budget.policyHash(reordered), manifest.manifestSha);
  assert.equal(budget.policyHash({ ...manifest, deploymentId: 'different', manifestSha: 'excluded' }), manifest.manifestSha);
  const changed = clone(manifest); changed.invocations.reverse(); assert.notEqual(budget.policyHash(changed), manifest.manifestSha); checks++;
  const estimate = budget.estimate(manifest); assert.equal(estimate.batch, false); assert.equal(estimate.attempts, 6); assert.equal(estimate.maximumPerAttemptUsd, .123876); assert.equal(estimate.maximumUsd, .743256); checks++;
  { const w = reserved(), state = w.read(); assert.equal(Object.keys(state.entries).length, 7); assert.equal(state.entries.historical.costUsd, 3.8110485); assert.equal(state.closed, false);
    for (const e of Object.values(state.entries).filter(e => e.kind)) { assert.equal(e.envelopeHash.length, 64); assert.equal(e.batch, false); assert(!Object.hasOwn(e, 'bodyHash')); }
    failsWithoutWrite(w, () => budget.reservePhase(w.file, manifest)); }
  for (const mutation of [m => m.invocations[1].id = m.invocations[0].id, m => m.invocations[0].providerAllowed = false, m => m.envelope.maxAttempts = 3, m => m.deploymentId = '', m => m.sourceFingerprint = 'bad']) {
    const w = world(), m = clone(manifest); mutation(m); failsWithoutWrite(w, () => budget.reservePhase(w.file, m)); }
  for (const modification of [s => s.workingCeilingUsd = 8, s => s.workingCeilingUsd = 4, s => s.closed = false, s => s.entries.historical.state = 'unknown_usage', s => s.entries.historical.costUsd = -1]) {
    const w = world(), state = w.read(); modification(state); w.write(state); failsWithoutWrite(w, () => budget.reservePhase(w.file, manifest)); }
  { const w = world(), state = w.read(); state.entries.concurrent = { state: 'settled', costUsd: .25 }; w.write(state); const r = budget.reservePhase(w.file, manifest); assert.equal(w.read().entries.concurrent.costUsd, .25); assert.equal(r.initialCumulativeUsd, 4.0610485); checks++; }
  { const w = world(); fs.writeFileSync(w.file + '.lock', 'another process'); failsWithoutWrite(w, () => budget.reservePhase(w.file, manifest), /EEXIST/); fs.unlinkSync(w.file + '.lock'); }
  { const w = sent(); failsWithoutWrite(w, () => budget.recordSendIntent(w.file, manifest.phase, 'invocation-0'), /never retry/); failsWithoutWrite(w, () => budget.recordSendIntent(w.file, manifest.phase, 'invocation-1'), /pending or unknown/);
    budget.markUnknown(w.file, manifest.phase, 'invocation-0', 'Lost response'); failsWithoutWrite(w, () => budget.recordSendIntent(w.file, manifest.phase, 'invocation-1'), /pending or unknown/); assert.equal(budget.reconcileClose(w.file, manifest.phase).closed, false); checks++; }
  { const w = reserved(); failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, observation()), /not pending/); }
  for (const mutate of [a => a.complete = false, a => a.phase = 'different', a => a.deploymentId = 'different', a => a.manifestSha = sha('c'), a => a.sourceFingerprint = sha('c'), a => a.invocationId = 'missing', a => a.requestBodyHash = sha('c'), a => a.attempts = null,
    a => a.attempts.push(attempt(10), attempt(11)), a => delete a.attempts[0].usage, a => a.attempts[0].usage.input_tokens = -1, a => a.attempts[0].usage.input_tokens = 14097,
    a => a.attempts[0].usage.output_tokens = 2401, a => a.attempts[0].usage.output_tokens = 1.5, a => a.attempts[0].usage.input_tokens_details.cached_tokens = '200',
    a => a.attempts[0].usage.input_tokens_details.cached_tokens = 1001, a => delete a.attempts[0].usage.input_tokens_details, a => a.attempts[0].requestBytes = 131073,
    a => a.attempts[0].requestBytes = 0, a => a.attempts[0].requestBodyHash = 'bad', a => a.attempts[0].model = 'other', a => a.attempts[0].maxOutputTokens = 5001,
    a => a.attempts[0].status = 0, a => a.attempts[0].status = 200.5, a => a.attempts[0].responseId = '', a => a.attempts.push(attempt(0))]) {
    const w = sent(), a = observation(); mutate(a); failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, a)); assert.equal(w.read().entries['hosted-test:invocation-0:0'].state, 'reserved'); }
  { const w = sent(), m = clone(manifest); m.sourceFingerprint = sha('c'); failsWithoutWrite(w, () => budget.settleInvocation(w.file, m, observation()), /Policy digest|Frozen manifest/); }
  { const w = sent(), a = observation(); a.attempts.push(attempt(1)); delete a.attempts[1].usage; failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, a)); assert.equal(w.read().entries['hosted-test:invocation-0:0'].state, 'reserved'); }
  { const w = sent(), r = budget.settleInvocation(w.file, manifest, observation()); assert(Math.abs(r.costUsd - .001065) < 1e-12); assert.equal(r.acceptanceEligible, true);
    const state = w.read(); assert.equal(state.entries['hosted-test:invocation-0:0'].actualRequestHash, sha('f')); assert.equal(state.entries['hosted-test:invocation-0:1'].costUsd, 0);
    assert.equal(state.entries['hosted-test:invocation-0:1'].unused, true); failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, observation()), /never settle twice/);
    budget.recordSendIntent(w.file, manifest.phase, 'invocation-1'); failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, observation(1, [attempt(0)])), /reused provider/); }
  { const w = sent(), a = observation(0, [attempt(0), attempt(1)]); const r = budget.settleInvocation(w.file, manifest, a); assert.equal(r.attempts, 2); assert(Math.abs(r.costUsd - .00213) < 1e-12); checks++; }
  { const w = sent(3); failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, observation(3)), /attempt count/); const r = budget.settleInvocation(w.file, manifest, observation(3, [])); assert.equal(r.costUsd, 0); assert.equal(r.attempts, 0); checks++; }
  { const w = reserved(); for (let i = 0; i < 6; i++) { budget.recordSendIntent(w.file, manifest.phase, 'invocation-' + i); budget.settleInvocation(w.file, manifest, observation(i, i < 3 ? [attempt(i)] : [])); }
    const closed = budget.reconcileClose(w.file, manifest.phase); assert.equal(closed.closed, true); assert.equal(closed.pendingOrUnknown, 0); assert.equal(closed.incompleteInvocations, 0); assert(Math.abs(closed.cumulativeUsd - 3.8142435) < 1e-10);
    failsWithoutWrite(w, () => budget.reservePhase(w.file, manifest), /never reset/); }
  { const w = reserved(); for (let i = 0; i < 3; i++) { budget.recordSendIntent(w.file, manifest.phase, 'invocation-' + i); budget.settleInvocation(w.file, manifest, observation(i)); }
    const r = budget.reconcileClose(w.file, manifest.phase); assert.equal(r.pendingOrUnknown, 0); assert.equal(r.incompleteInvocations, 3); assert.equal(r.closed, false); checks++; }
  for (const change of [e => e.removed = false, e => e.deploymentId = 'other', e => e.evidenceHash = 'bad', e => e.reason = '']) { const w = reserved(), e = clone(removal); change(e); failsWithoutWrite(w, () => budget.cancelUnsent(w.file, manifest, e)); }
  { const w = reserved(); const r = budget.cancelUnsent(w.file, manifest, removal); assert.equal(r.cancelledInvocations, 6); assert.equal(r.cumulativeUsd, 3.8110485); assert.equal(budget.reconcileClose(w.file, manifest.phase).closed, true); failsWithoutWrite(w, () => budget.recordSendIntent(w.file, manifest.phase, 'invocation-0')); }
  { const w = sent(); budget.markUnknown(w.file, manifest.phase, 'invocation-0'); budget.cancelUnsent(w.file, manifest, removal);
    const settled = budget.settleInvocation(w.file, manifest, observation()); assert.equal(settled.acceptanceEligible, false);
    assert.equal(budget.reconcileClose(w.file, manifest.phase).closed, true); checks++; }
  { const w = reserved(), state = w.read(); state.entries['hosted-test:invocation-0:1'].envelopeHash = sha('e'); w.write(state);
    failsWithoutWrite(w, () => budget.cancelUnsent(w.file, manifest, removal), /Reservation changed/); }
  { const w = sent(), a = observation(); const state = w.read(); state.entries['hosted-test:invocation-0:1'].envelopeHash = sha('e'); w.write(state);
    failsWithoutWrite(w, () => budget.settleInvocation(w.file, manifest, a), /Reservation changed/); }
  for (const unknown of [false, true]) { const w = sent(); if (unknown) budget.markUnknown(w.file, manifest.phase, 'invocation-0'); budget.cancelUnsent(w.file, manifest, removal); const r = budget.reconcileClose(w.file, manifest.phase); assert.equal(r.closed, false); assert.equal(r.pendingOrUnknown, 2); assert.equal(r.incompleteInvocations, 1); assert.equal(w.read().entries['hosted-test:invocation-0:0'].state, 'reserved'); checks++; }
  { const w = sent(3), a = observation(3, []); a.policyViolation = 'Provider denied on cache verification'; const r = budget.settleInvocation(w.file, manifest, a); assert.equal(r.costUsd, 0); assert.equal(r.acceptanceEligible, false); failsWithoutWrite(w, () => budget.recordSendIntent(w.file, manifest.phase, 'invocation-0'), /halted/); budget.cancelUnsent(w.file, manifest, removal); assert.equal(budget.reconcileClose(w.file, manifest.phase).closed, true); checks++; }
  console.log(JSON.stringify({ passed: true, checks, estimate, providerCalls: 0, realLedgerAccess: false }, null, 2));
}
try { run(); } finally { for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true }); }
