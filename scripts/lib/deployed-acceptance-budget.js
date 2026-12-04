'use strict';
// Test-deployment accounting only. No provider/client dependencies or network access.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { PRICES, committed } = require('./ai-acceptance-budget');
const ENVELOPE = Object.freeze({ model: 'gpt-5.4-mini', maxRequestBytes: 131072, maxOutputTokens: 5000, maxAttempts: 2 });
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
function policyHash(manifest) { return hash(canonical({ phase: manifest.phase, sourceFingerprint: manifest.sourceFingerprint, invocations: manifest.invocations, envelope: manifest.envelope })); }
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function validManifest(manifest) {
  assert(manifest && typeof manifest.phase === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(manifest.phase), 'Invalid phase');
  assert(typeof manifest.deploymentId === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(manifest.deploymentId), 'Explicit deployment identity required');
  assert(sha(manifest.manifestSha) && sha(manifest.sourceFingerprint), 'Invalid provenance hash');
  assert.deepEqual(manifest.envelope, ENVELOPE, 'Unsupported envelope');
  assert.equal(manifest.manifestSha, policyHash(manifest), 'Policy digest mismatch');
  assert(Array.isArray(manifest.invocations) && manifest.invocations.length === 6, 'Exactly six invocations required');
  const ids = new Set();
  for (const invocation of manifest.invocations) {
    assert(typeof invocation.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(invocation.id) && !ids.has(invocation.id), 'Invalid or duplicate invocation');
    ids.add(invocation.id); assert(sha(invocation.requestBodyHash), 'Invalid invocation body hash');
    assert(typeof invocation.providerAllowed === 'boolean', 'Explicit provider allowance required');
  }
  assert.equal(manifest.invocations.filter(item => item.providerAllowed).length, 3, 'Exactly three provider-enabled invocations required');
}
function estimate(manifest) {
  validManifest(manifest);
  const prices = PRICES[ENVELOPE.model];
  const maximumPerAttemptUsd = ((ENVELOPE.maxRequestBytes + 4096) * prices.input + ENVELOPE.maxOutputTokens * prices.output) / 1e6;
  return { attempts: 6, maximumPerAttemptUsd, maximumUsd: 6 * maximumPerAttemptUsd, batch: false };
}
function edit(file, operation) {
  const lock = file + '.lock', fd = fs.openSync(lock, 'wx', 0o600), temp = file + '.tmp-' + process.pid;
  try {
    const state = JSON.parse(fs.readFileSync(file));
    assert(Number.isFinite(state.workingCeilingUsd) && state.workingCeilingUsd > 0 && state.workingCeilingUsd <= 7.5, 'Invalid cumulative ceiling');
    assert(state.entries && typeof state.entries === 'object' && !Array.isArray(state.entries), 'Invalid ledger');
    for (const entry of Object.values(state.entries)) assert(Number.isFinite(entry.costUsd ?? entry.reservedUsd) && (entry.costUsd ?? entry.reservedUsd) >= 0, 'Invalid ledger commitment');
    const result = operation(state);
    fs.writeFileSync(temp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 }); fs.renameSync(temp, file);
    return result;
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
    fs.closeSync(fd); fs.unlinkSync(lock);
  }
}
function owned(state, phase) {
  const record = Object.hasOwn(state.deployedAcceptancePhases || {}, phase) ? state.deployedAcceptancePhases[phase] : null;
  assert(record && (state.activePhase === phase || (state.closed && state.lastClosedPhase === phase)), 'Phase ownership mismatch');
  return record;
}
function reservePhase(file, manifest) {
  validManifest(manifest); const estimateResult = estimate(manifest);
  return edit(file, state => {
    assert(state.closed === true && Object.values(state.entries).every(entry => entry.state === 'settled'), 'Reconcile prior usage first');
    assert(!Object.hasOwn(state.deployedAcceptancePhases || {}, manifest.phase), 'Phase already reserved; never reset');
    const initialCumulativeUsd = committed(state);
    assert(initialCumulativeUsd + estimateResult.maximumUsd <= state.workingCeilingUsd, 'Entire phase must fit remaining budget');
    const record = { manifestHash: hash(manifest), manifestSha: manifest.manifestSha, sourceFingerprint: manifest.sourceFingerprint,
      deploymentId: manifest.deploymentId, envelope: { ...ENVELOPE }, envelopeHash: hash(ENVELOPE), pricing: { ...PRICES[ENVELOPE.model] }, invocations: Object.create(null) };
    for (const invocation of manifest.invocations) {
      const slots = invocation.providerAllowed ? [0, 1].map(index => `${manifest.phase}:${invocation.id}:${index}`) : [];
      for (const id of slots) {
        assert(!state.entries[id], 'Reserved slot already exists');
        state.entries[id] = { kind: 'deployed_acceptance_envelope', envelopeHash: record.envelopeHash, phase: manifest.phase,
          invocationId: invocation.id, model: ENVELOPE.model, batch: false, reservedUsd: estimateResult.maximumPerAttemptUsd, state: 'reserved' };
      }
      record.invocations[invocation.id] = { ...invocation, slots, state: 'reserved' };
    }
    state.deployedAcceptancePhases ||= Object.create(null); state.deployedAcceptancePhases[manifest.phase] = record;
    state.closed = false; state.activePhase = manifest.phase;
    return { ...estimateResult, initialCumulativeUsd, reservedCumulativeUsd: committed(state) };
  });
}
function recordSendIntent(file, phase, invocationId) {
  return edit(file, state => {
    const record = owned(state, phase), invocation = Object.hasOwn(record.invocations, invocationId) ? record.invocations[invocationId] : null;
    assert(!record.halted, 'Phase halted after observer policy violation');
    assert(!state.closed && invocation, 'Unknown or closed invocation');
    assert.equal(invocation.state, 'reserved', 'Send already attempted; never retry');
    assert(!Object.values(record.invocations).some(item => ['sent', 'unknown'].includes(item.state)), 'Prior invocation is pending or unknown');
    invocation.state = 'sent'; invocation.sentAt = new Date().toISOString();
    return { phase, invocationId, providerAllowed: invocation.providerAllowed, maxAttempts: invocation.slots.length };
  });
}
function markUnknown(file, phase, invocationId, reason = 'Missing complete observation') {
  return edit(file, state => {
    const record = owned(state, phase), invocation = Object.hasOwn(record.invocations, invocationId) ? record.invocations[invocationId] : null;
    assert(invocation && ['sent', 'unknown'].includes(invocation.state), 'Only attempted invocations can become unknown');
    invocation.state = 'unknown'; invocation.unknownReason = String(reason).slice(0, 200);
    return { phase, invocationId, state: 'unknown' };
  });
}
function settleInvocation(file, manifest, attestation) {
  validManifest(manifest);
  return edit(file, state => {
    const record = owned(state, manifest.phase);
    assert.equal(record.manifestHash, hash(manifest), 'Frozen manifest changed');
    assert.deepEqual(record.pricing, PRICES[ENVELOPE.model], 'Frozen tariff changed');
    assert(attestation && attestation.complete === true, 'Incomplete observation');
    assert.equal(attestation.phase, manifest.phase, 'Observation phase mismatch');
    assert.equal(attestation.manifestSha, record.manifestSha, 'Observation manifest mismatch');
    assert.equal(attestation.deploymentId, record.deploymentId, 'Observation deployment mismatch');
    assert.equal(attestation.sourceFingerprint, record.sourceFingerprint, 'Observation source mismatch');
    const invocation = Object.hasOwn(record.invocations, attestation.invocationId) ? record.invocations[attestation.invocationId] : null;
    assert(invocation && ['sent', 'unknown'].includes(invocation.state), 'Invocation not pending; never settle twice');
    assert.equal(attestation.requestBodyHash, invocation.requestBodyHash, 'Observation request mismatch');
    assert(Array.isArray(attestation.attempts) && attestation.attempts.length <= invocation.slots.length, 'Unexpected provider attempt count');
    const responseIds = new Set();
    for (const item of Object.values(record.invocations)) for (const attempt of item.attestation?.attempts || []) responseIds.add(attempt.responseId);
    const prepared = attestation.attempts.map(attempt => {
      assert(sha(attempt.requestBodyHash), 'Invalid provider request hash');
      assert(Number.isInteger(attempt.requestBytes) && attempt.requestBytes > 0 && attempt.requestBytes <= ENVELOPE.maxRequestBytes, 'Invalid provider request size');
      assert.equal(attempt.model, ENVELOPE.model, 'Unexpected provider model');
      assert(Number.isInteger(attempt.maxOutputTokens) && attempt.maxOutputTokens > 0 && attempt.maxOutputTokens <= ENVELOPE.maxOutputTokens, 'Invalid output cap');
      assert(Number.isInteger(attempt.status) && attempt.status >= 200 && attempt.status <= 599, 'Invalid provider status');
      assert(typeof attempt.responseId === 'string' && attempt.responseId.length > 0 && attempt.responseId.length <= 200 && !responseIds.has(attempt.responseId), 'Missing or reused provider response ID');
      responseIds.add(attempt.responseId);
      const usage = attempt.usage, cached = usage?.input_tokens_details?.cached_tokens;
      assert(Number.isInteger(usage?.input_tokens) && usage.input_tokens >= 0 && usage.input_tokens <= attempt.requestBytes + 4096, 'Invalid or missing input usage');
      assert(Number.isInteger(usage?.output_tokens) && usage.output_tokens >= 0 && usage.output_tokens <= attempt.maxOutputTokens, 'Invalid or missing output usage');
      assert(Number.isInteger(cached) && cached >= 0 && cached <= usage.input_tokens, 'Invalid or missing cached usage');
      const prices = record.pricing, costUsd = ((usage.input_tokens - cached) * prices.input + cached * prices.cached + usage.output_tokens * prices.output) / 1e6;
      assert(Number.isFinite(costUsd) && costUsd >= 0 && costUsd <= estimate(manifest).maximumPerAttemptUsd + 1e-9, 'Usage exceeds envelope');
      return { costUsd, actualRequestHash: attempt.requestBodyHash, observation: attempt };
    });
    const attestationHash = hash(attestation);
    // No entry is changed until every attempt has passed validation.
    invocation.slots.forEach((id, index) => {
      const entry = state.entries[id];
      assert(entry && entry.state === 'reserved' && entry.envelopeHash === record.envelopeHash, 'Reservation changed');
      Object.assign(entry, prepared[index] || { costUsd: 0, unused: true }, { state: 'settled', attestationHash });
    });
    if (attestation.policyViolation) record.halted = true;
    invocation.state = 'settled'; invocation.attestationHash = attestationHash; invocation.attestation = attestation;
    return { acceptanceEligible: !record.halted, invocationId: attestation.invocationId, attempts: prepared.length, costUsd: prepared.reduce((sum, item) => sum + item.costUsd, 0), cumulativeUsd: committed(state) };
  });
}
function cancelUnsent(file, manifest, evidence) {
  validManifest(manifest);
  return edit(file, state => {
    const record = owned(state, manifest.phase);
    assert.equal(record.manifestHash, hash(manifest), 'Frozen manifest changed');
    assert(evidence && evidence.removed === true && sha(evidence.evidenceHash), 'Verified deployment removal evidence required');
    assert.equal(evidence.deploymentId, record.deploymentId, 'Removal deployment mismatch');
    assert(typeof evidence.reason === 'string' && evidence.reason.length > 0 && evidence.reason.length <= 200, 'Cancellation reason required');
    if (record.removalEvidence) assert.deepEqual(record.removalEvidence, evidence, 'Removal evidence changed');
    let cancelledInvocations = 0;
    for (const invocation of Object.values(record.invocations)) if (invocation.state === 'reserved') {
      for (const id of invocation.slots) {
        const entry = state.entries[id];
        assert(entry && entry.state === 'reserved' && entry.envelopeHash === record.envelopeHash, 'Reservation changed');
        Object.assign(entry, { state: 'settled', costUsd: 0, unused: true, cancelledUnsent: true, cancellationEvidence: evidence });
      }
      invocation.state = 'cancelled'; invocation.cancellationEvidence = evidence; cancelledInvocations++;
    }
    record.halted = true; record.removalEvidence = evidence;
    return { cancelledInvocations, cumulativeUsd: committed(state) };
  });
}
function reconcileClose(file, phase) {
  return edit(file, state => {
    const record = owned(state, phase), incompleteInvocations = Object.values(record.invocations).filter(item => !['settled', 'cancelled'].includes(item.state)).length;
    const pendingOrUnknown = Object.values(state.entries).filter(entry => entry.state !== 'settled').length;
    state.closed = incompleteInvocations === 0 && pendingOrUnknown === 0;
    if (state.closed) { state.lastClosedPhase = phase; state.closedAt = new Date().toISOString(); delete state.activePhase; }
    return { closed: state.closed, incompleteInvocations, pendingOrUnknown, cumulativeUsd: committed(state) };
  });
}
module.exports = { ENVELOPE, policyHash, estimate, reservePhase, recordSendIntent, settleInvocation, markUnknown, cancelUnsent, reconcileClose };
