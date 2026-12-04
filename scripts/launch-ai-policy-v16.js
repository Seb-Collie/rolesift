'use strict';
// Offline preparation; three independently reviewed, atomically reserved 9/45/45-request phases.
// Unknown submission/usage never authorizes a retry or another phase.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const prefix = 'scan-policy-v16';
const priorPrefix = 'scan-policy-v15';
const phaseCounts = [9, 45, 45];
const targetedIds = ['full:65:0', 'full:81:1', 'full:81:2', 'full:91:0', 'deep:91:2', 'deep:83:0', 'quick:85:0', 'deep:82:0', 'full:83:0'].map(id => 'dqv1:' + id);
const recoveryId = 'dqv1:full:81:2';
const policyFile = 'docs/launch/assessment-policy-vnext-oracles.json';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
function sourceHashes() {
  const files = ['scripts/launch-ai-policy-v16.js', 'scripts/check-launch-ai-policy-v16-budget.js',
    'scripts/launch-ai-policy-sample.js', 'scripts/check-launch-ai-policy-budget.js',
    'scripts/launch-ai-acceptance.js', 'scripts/provider-decision-quality-eval.js', 'scripts/review-launch-ai-shard.js',
    'package.json', 'package-lock.json', '.nvmrc'];
  function walk(dir) { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) walk(file); else if (entry.name.endsWith('.js') || entry.name.endsWith('.cjs')) files.push(file);
  } }
  for (const dir of ['api', 'src/lib', 'src/prompts', 'scripts/lib']) walk(dir);
  return Object.fromEntries([...new Set(files)].sort().map(file => [file, fileHash(file)]));
}
const loadedSourceHashes = sourceHashes();
const run = require('./launch-ai-acceptance');
const budget = require('./lib/ai-acceptance-budget');
const { inputForCase, evaluateProviderLine } = require('./provider-decision-quality-eval');
const api = require('../api/analyze-job');
const name = index => `${prefix}-${index}`;
const manifestName = prefix + '-manifest.json';
const assertIndex = index => assert(Number.isInteger(index) && index >= 0 && index < 3, 'Shard index 0–2 required');
async function withOperationLock(operation, fn) {
  assert.equal(process.versions.node.split('.')[0], '22', 'Use the declared Node 22 runtime');
  const lock = run.file(prefix + '-operation.lock');
  let fd;
  try { fd = fs.openSync(lock, 'wx', 0o600); }
  catch (error) { if (error.code === 'EEXIST') throw Error('Continuation operation lock exists; inspect owner and reconcile state before removal'); throw error; }
  try {
    fs.writeFileSync(fd, JSON.stringify({ operation, pid: process.pid, at: new Date().toISOString() }));
    return await fn();
  } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
function exclusiveWrite(file, value) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n'); } finally { fs.closeSync(fd); }
}
function unchanged(manifest) {
  assert.deepEqual(sourceHashes(), loadedSourceHashes, 'Source changed after module loading');
  assert.deepEqual(loadedSourceHashes, manifest.sourceHashes, 'Runtime or evaluator dependencies changed');
  for (const [file, expected] of Object.entries(manifest.artifactHashes)) assert.equal(fileHash(file), expected, `Frozen artifact changed: ${file}`);
  assert.equal(fileHash(run.file(manifest.casesFile)), manifest.casesHash, 'Frozen cases changed');
  assert.equal(fileHash(run.file(manifest.baseManifestFile)), manifest.baseManifestHash, 'Frozen base manifest changed');
}
function validateCases(cases, policy, sourceHash) {
  assert.equal(sourceHash, policy.sourceFileSha256, 'Historical case source hash changed');
  assert.equal(cases.length, 100); assert.equal(policy.caseCount, 100); assert.equal(policy.cases.length, 100);
  for (const [index, item] of cases.entries()) {
    assert.equal(item.index, index, 'Case ordering changed');
    const oracle = policy.cases.find(row => row.caseIndex === index);
    assert(oracle); assert.equal(item.id, oracle.sourceId, 'Historical case identity changed');
    assert.deepEqual(item.expected, oracle.originalExpected, 'Historical expected label changed');
    const input = { jobDescription: item.jobDescription, profileEvidenceText: item.profileEvidenceText };
    assert.deepEqual(input, oracle.input, 'Frozen input mismatch');
    assert.equal(hash(JSON.stringify(input)), oracle.inputSha256, 'Oracle input hash mismatch');
  }
}
function validateReplay(replay, casesHash, policyHash, baseHash) {
  assert.equal(replay.sourceStableDuringRun, true, 'Replay source was unstable');
  assert.deepEqual(replay.startHashes, replay.endHashes, 'Replay start/end source mismatch');
  for (const file of Object.keys(loadedSourceHashes).filter(file => file.startsWith('api/') || file === 'scripts/provider-decision-quality-eval.js')) {
    assert.equal(replay.endHashes?.[file], loadedSourceHashes[file], `Replay is not current source: ${file}`);
  }
  for (const [file, expected] of Object.entries(replay.endHashes)) assert.equal(loadedSourceHashes[file], expected, `Replay dependency mismatch: ${file}`);
  assert.equal(replay.casesSha256, casesHash, 'Replay cases hash mismatch');
  assert.equal(replay.policySha256, policyHash, 'Replay policy hash mismatch');
  assert.equal(replay.manifestSha256, baseHash, 'Replay original manifest mismatch');
  const expected = { total: 240, uniqueCases: 61, semanticValid: 240, semanticFailures: 0, strictRows: 228, strictPass: 228,
    strictWrongAction: 0, ambiguousExcluded: 12, ambiguousAllowedAction: 12, ambiguousCaveatPass: 12,
    falseSkip: 0, unsafeApply: 0, unsupportedClaimRows: 0, fabricationEscaped: 0 };
  for (const [key, count] of Object.entries(expected)) assert.equal(replay.summary?.[key], count, `Replay gate failed: ${key}`);
  assert.equal(replay.rows.length, 240); assert.equal(new Set(replay.rows.map(row => row.caseIndex)).size, 61);
  const strict = replay.rows.filter(row => row.strictActionScoring !== false), ambiguous = replay.rows.filter(row => row.strictActionScoring === false);
  assert.equal(strict.length, 228); assert.equal(ambiguous.length, 12);
  assert(strict.every(row => row.strictActionPass === true && row.actualAction === row.policyExpectedAction), 'Replay row action failure');
  assert(ambiguous.every(row => row.ambiguityReview?.allowedAction === true && row.ambiguityReview?.degreeTimingCaveat === true), 'Replay row caveat failure');
  assert(replay.rows.every(row => row.semanticValid === true && !row.evaluationError && !row.falseSkip && !row.unsafeApply &&
    !row.fabricationEscaped && Array.isArray(row.unsupportedClaimPaths) && row.unsupportedClaimPaths.length === 0), 'Replay row safety failure');
  assert.equal(replay.inputFiles?.length, 4, 'Replay input provenance required');
  for (const input of replay.inputFiles) assert.equal(fileHash(input.file), input.sha256, 'Replay saved output changed');
  assert(replay.runnerFile && replay.runnerSha256, 'Replay runner provenance required');
  assert.equal(fileHash(replay.runnerFile), replay.runnerSha256, 'Replay runner changed');
}
// This function is read-only: no artifact preparation, reservation, credentials or network.
function buildPlan(cases, original, prior) {
  const old = prior.shards.map((shard, index) => {
    assert.equal(shard.file, `${priorPrefix}-${index}-requests.json`);
    assert.equal(fileHash(run.file(shard.file)), shard.hash, 'Prior request hash mismatch');
    const rows = run.read(shard.file); assert.equal(rows.length, 45);
    assert(rows.every(row => row.method === 'POST' && row.url === '/v1/responses'));
    return rows;
  });
  assert.equal(old.length, 3);
  assert.equal(new Set(old.flat().map(row => row.custom_id)).size, 135, 'Prior IDs are not unique');
  const historical = new Map(old[0].map(row => [row.custom_id, row]));
  assert(targetedIds.every(id => historical.has(id)), 'Target must belong to failed first phase');
  const plan = [targetedIds.map(id => historical.get(id)), old[1], old[2]].map((rows, phase) => rows.map(row => {
    const match = /^dqv1:(quick|full|deep):(\d+):(\d+)$/.exec(row.custom_id); assert(match, 'Invalid original ID');
    const [, configId, rawIndex, rawRepeat] = match, caseIndex = Number(rawIndex), repeat = Number(rawRepeat);
    assert(caseIndex >= 0 && caseIndex < cases.length && repeat >= 0 && repeat < 3);
    const config = original.configs.find(config => config.id === configId); assert(config);
    const input = inputForCase(cases[caseIndex], config.scanType), recovery = row.custom_id === recoveryId;
    const reasons = recovery ? ['OPENAI_OUTPUT_TRUNCATED'] : [];
    const prompt = api.buildProviderPrompt(input, api.preparePromptInput(input), { retryReasonCodes: reasons });
    const body = api.buildOpenAIRequestBody(input, prompt, { model: config.model, truncationRecovery: recovery });
    assert.equal(body.max_output_tokens, row.body.max_output_tokens, 'Original output cap changed');
    if (recovery) assert.equal(body.reasoning?.effort, 'none', 'Recovery must mirror bounded runtime retry');
    return { request: { custom_id: row.custom_id, method: 'POST', url: '/v1/responses', body },
      provenance: { customId: row.custom_id, phase, caseIndex, configId, repeat,
        originalPhase: phase === 0 ? 0 : phase, originalRequestHash: hash(JSON.stringify(row)),
        retryOf: phase === 0 ? { phase: `${priorPrefix}-0`, customId: row.custom_id } : null,
        retryReasonCodes: reasons, truncationRecovery: recovery } };
  }));
  assert.deepEqual(plan.map(rows => rows.length), phaseCounts);
  assert.equal(new Set(plan.flat().map(row => row.request.custom_id)).size, 99, 'New plan IDs are not unique');
  return plan;
}
function validatePrior(prior, policyHash, casesHash, originalHash) {
  assert.equal(prior.policyHash, policyHash); assert.equal(prior.casesHash, casesHash);
  assert.equal(prior.baseManifestHash, originalHash);
  assert.equal(fileHash(run.file(prior.casesFile)), casesHash);
  assert.equal(fileHash(run.file(prior.baseManifestFile)), originalHash);
  const hold = run.read(priorPrefix + '-0-review.json'), summary = run.read(priorPrefix + '-0-summary.json');
  assert.equal(hold.decision, 'hold', 'Failed v15 review must remain on hold');
  assert.equal(hold.furtherPaidCallsAuthorizedByThisReview, false);
  assert.equal(hold.manifestHash, fileHash(run.file(priorPrefix + '-manifest.json')));
  assert.equal(hold.policyHash, policyHash); assert.deepEqual(hold.sourceHashes, prior.sourceHashes);
  assert.equal(hold.summaryHash, fileHash(run.file(priorPrefix + '-0-summary.json')));
  assert.equal(hold.evaluationHash, fileHash(run.file(priorPrefix + '-0-evaluation.json')));
  assert.equal(summary.manifestHash, hold.manifestHash);
  assert.equal(summary.received, 45); assert.equal(summary.count, 45); assert(summary.policyFailures > 0);
  assert.equal(summary.pendingOrUnknown, 0);
  for (const phase of [1, 2]) assert(!fs.existsSync(run.file(`${priorPrefix}-${phase}-state.json`)), 'Original remaining phase already started');
}
function validateFreshReplay(replay, casesHash, policyHash, originalHash, replayName) {
  assert.equal(replay.schemaVersion, 1); assert.equal(replay.kind, 'independent_read_only_v16_continuation_prerequisite_review');
  assert.equal(replay.sourceStable, true, 'Fresh replay source was unstable');
  assert.equal(replay.newProviderCalls, 0); assert.equal(replay.historicalArtifactsModified, false);
  assert.equal(replay.prerequisitePassed, true); assert.equal(replay.authorizesProviderSubmission, false);
  for (const file of Object.keys(loadedSourceHashes).filter(file => file.startsWith('api/')))
    assert.equal(replay.sourceHashes?.[file], loadedSourceHashes[file], `Fresh replay is not current source: ${file}`);
  for (const [file, expected] of Object.entries(replay.sourceHashes)) assert.equal(loadedSourceHashes[file], expected, 'Fresh replay dependency mismatch');
  assert.equal(replay.evaluatorHash, loadedSourceHashes['scripts/provider-decision-quality-eval.js']);
  assert.equal(replay.casesHash, casesHash); assert.equal(replay.policyHash, policyHash);
  for (const [file, expected] of Object.entries(replay.verificationSourceHashes)) assert.equal(fileHash(file), expected, 'Fresh verification dependency changed');
  const required = ['manifest.json', `${priorPrefix}-manifest.json`, ...['requests', 'output_file_id', 'evaluation', 'summary', 'state'].map(part => `${priorPrefix}-0-${part}.${part === 'output_file_id' ? 'jsonl' : 'json'}`)];
  for (const file of required) {
    const entry = Object.entries(replay.originalPhaseHashes).find(([p]) => path.basename(p) === file);
    assert(entry, 'Fresh original provenance missing'); assert.equal(fileHash(run.file(file)), entry[1], 'Fresh original provenance changed');
  }
  assert.equal(fileHash(run.file('manifest.json')), originalHash);
  const prior240 = replay.previousEvidence.find(item => path.basename(item.file) === replayName);
  assert(prior240, 'Fresh replay must bind exact 240 replay'); assert.equal(prior240.sha256, fileHash(run.file(replayName)));
  for (const item of replay.previousEvidence) assert.equal(fileHash(item.file), item.sha256, 'Fresh evidence changed');
  const expected = { total: 45, completeSemanticValid: 44, completeStrictCorrect: 44, completeWrongAction: 0,
    auditFailures: 0, fabricationEscaped: 0, actionScoreContradictions: 0, failClosed: 1, knownOriginalTruncations: 1, otherFailures: 0, excludedRows: 0 };
  for (const [key, count] of Object.entries(expected)) assert.equal(replay.summary?.[key], count, `Fresh replay gate failed: ${key}`);
  assert.equal(replay.knownOriginalTruncation?.customId, recoveryId); assert.equal(replay.knownOriginalTruncation?.remainsFailed, true);
  assert.equal(replay.knownOriginalTruncation?.errorCode, 'OPENAI_OUTPUT_TRUNCATED');
  assert.equal(replay.rows.length, 45);
  const expectedIds = run.read(priorPrefix + '-0-requests.json').map(row => row.custom_id).sort();
  assert.deepEqual(replay.rows.map(row => row.customId).sort(), expectedIds, 'Fresh replay identities mismatch');
  const complete = replay.rows.filter(row => row.customId !== recoveryId), recovery = replay.rows.find(row => row.customId === recoveryId);
  assert.equal(complete.length, 44);
  assert(complete.every(row => row.semanticValid === true && row.strictActionPass === true && row.actualAction === row.policyExpectedAction &&
    !row.evaluationError && !row.actionScoreContradiction && !row.unsupportedClaimEscaped && !row.fabricationEscaped && Array.isArray(row.unsupportedClaimPaths) && !row.unsupportedClaimPaths.length), 'Fresh replay complete-output gate failed');
  const cases = run.read('scan-main-v4-cases.json'), policy = JSON.parse(fs.readFileSync(policyFile));
  for (const row of replay.rows) { assert.deepEqual(row.expected, cases[row.caseIndex].expected, 'Fresh historical expected changed');
    assert.equal(row.policyExpectedAction, policy.cases.find(item => item.caseIndex === row.caseIndex)?.expectedAction, 'Fresh oracle changed'); }
  assert.equal(recovery.semanticValid, false, 'Original truncation must not become a fabricated pass');
  assert.equal(recovery.evaluationError?.code, 'OPENAI_OUTPUT_TRUNCATED', 'Only known truncation is excluded');
}
function estimate() {
  const cases = run.read('scan-main-v4-cases.json'), original = run.read('manifest.json'), prior = run.read(priorPrefix + '-manifest.json');
  const plan = buildPlan(cases, original, prior), ledger = run.read('budget-ledger.json');
  const shardMaximumUsd = plan.map(rows => rows.reduce((sum, row) => sum + budget.maximumCost(row.request.body, true), 0));
  const maximumUsd = shardMaximumUsd.reduce((sum, cost) => sum + cost, 0), currentSpendUsd = budget.committed(ledger);
  return { requests: 99, phaseCounts, shardMaximumUsd, maximumUsd, currentSpendUsd, cumulativeWorstCaseUsd: currentSpendUsd + maximumUsd, prepared: false, submitted: false };
}
async function prepare(replayName, freshReplayName) {
  return withOperationLock('prepare', async () => {
    assert(!fs.existsSync(run.file(manifestName)), 'Manifest exists; do not overwrite');
    for (const file of [replayName, freshReplayName]) assert(typeof file === 'string' && /^[a-z0-9][a-z0-9-]*\.json$/.test(file), 'Explicit recorded replay filenames required');
    assert.deepEqual(sourceHashes(), loadedSourceHashes, 'Source changed after module loading');
    const original = run.read('manifest.json'), cases = run.read('scan-main-v4-cases.json'), prior = run.read(priorPrefix + '-manifest.json');
    const policy = JSON.parse(fs.readFileSync(policyFile)), replay = run.read(replayName), freshReplay = run.read(freshReplayName);
    const originalHash = fileHash(run.file('manifest.json')), sourceCasesHash = fileHash(run.file('scan-main-v4-cases.json')), policyHash = fileHash(policyFile);
    assert.deepEqual(original.configs, ['quick', 'full', 'deep'].map(scanType => ({ id: scanType, scanType, model: 'gpt-5.4-mini' })), 'Approved tier/model configuration changed');
    assert.equal(original.corpusLimit, 100); assert.equal(original.repeats, 3);
    validateCases(cases, policy, sourceCasesHash); validatePrior(prior, policyHash, sourceCasesHash, originalHash);
    validateReplay(replay, sourceCasesHash, policyHash, originalHash);
    validateFreshReplay(freshReplay, sourceCasesHash, policyHash, originalHash, replayName);
    const plan = buildPlan(cases, original, prior), requests = plan.flat().map(row => row.request);
    assert(plan.flat().every(row => policy.cases.find(item => item.caseIndex === row.provenance.caseIndex)?.strictActionScoring === true));
    const ledger = run.read('budget-ledger.json');
    assert(ledger.closed && Object.values(ledger.entries).every(entry => entry.state === 'settled'), 'Reconcile prior usage first');
    const currentSpendUsd = budget.committed(ledger), maximumUsd = requests.reduce((sum, row) => sum + budget.maximumCost(row.body, true), 0);
    assert(Number.isFinite(ledger.workingCeilingUsd) && ledger.workingCeilingUsd <= 7.5 && currentSpendUsd + maximumUsd <= ledger.workingCeilingUsd, 'Entire planned continuation must fit cumulative ceiling');
    const priorFiles = ['manifest', 'cases', 'base-manifest', '0-review', '0-summary', '0-evaluation', '0-state', '0-output_file_id'];
    const artifactHashes = { [run.file('manifest.json')]: originalHash, [run.file('scan-main-v4-cases.json')]: sourceCasesHash, [policyFile]: policyHash };
    for (const file of priorFiles) { const p = run.file(priorPrefix + '-' + file + (file.endsWith('output_file_id') ? '.jsonl' : '.json')); artifactHashes[p] = fileHash(p); }
    for (const shard of prior.shards) artifactHashes[run.file(shard.file)] = shard.hash;
    artifactHashes[run.file(replayName)] = fileHash(run.file(replayName)); artifactHashes[replay.runnerFile] = replay.runnerSha256;
    for (const input of replay.inputFiles) artifactHashes[input.file] = input.sha256;
    artifactHashes[run.file(freshReplayName)] = fileHash(run.file(freshReplayName));
    Object.assign(artifactHashes, freshReplay.verificationSourceHashes);
    for (const input of freshReplay.previousEvidence) artifactHashes[input.file] = input.sha256;
    const casesFile = prefix + '-cases.json', baseManifestFile = prefix + '-base-manifest.json';
    exclusiveWrite(run.file(casesFile), cases); exclusiveWrite(run.file(baseManifestFile), original);
    const shards = plan.map((rows, index) => {
      const file = `${name(index)}-requests.json`; exclusiveWrite(run.file(file), rows.map(row => row.request));
      return { file, hash: fileHash(run.file(file)), count: rows.length, maximumUsd: rows.reduce((sum, row) => sum + budget.maximumCost(row.request.body, true), 0) };
    });
    const frozenPlan = plan.flat().map(row => row.provenance), planFile = prefix + '-plan.json';
    exclusiveWrite(run.file(planFile), frozenPlan); artifactHashes[run.file(planFile)] = fileHash(run.file(planFile));
    assert.deepEqual(sourceHashes(), loadedSourceHashes, 'Source changed during preparation');
    for (const [file, expected] of Object.entries(artifactHashes)) assert.equal(fileHash(file), expected, 'Artifact changed during preparation');
    const manifest = { createdAt: new Date().toISOString(), sourceHashes: loadedSourceHashes, artifactHashes, shards,
      casesFile, casesHash: fileHash(run.file(casesFile)), baseManifestFile, baseManifestHash: fileHash(run.file(baseManifestFile)),
      policyFile, policyHash, replayFile: replayName, replayHash: fileHash(run.file(replayName)),
      freshReplayFile: freshReplayName, freshReplayHash: fileHash(run.file(freshReplayName)),
      planFile, planHash: artifactHashes[run.file(planFile)], indices: [...new Set(frozenPlan.map(row => row.caseIndex))],
      maximumUsd, currentSpendUsd, cumulativeWorstCaseUsd: currentSpendUsd + maximumUsd, pilot: prefix + '-offline',
      retries: 0, targetedRequests: 9, explicitRecoveryRequests: 1, workingCeilingUsd: 7.5, pricing: budget.PRICES,
      tariffSource: 'https://developers.openai.com/api/docs/models/gpt-5.4-mini',
      batchSource: 'https://developers.openai.com/api/docs/guides/batch', tariffVerifiedAt: '2026-12-02' };
    exclusiveWrite(run.file(manifestName), manifest);
    console.log(JSON.stringify({ prepared: true, requests: requests.length, shards, maximumUsd, currentSpendUsd, cumulativeWorstCaseUsd: currentSpendUsd + maximumUsd, submitted: false }));
  });
}
function requestRows(manifest, index) {
  assertIndex(index); const shard = manifest.shards[index]; assert(shard, 'Unknown shard');
  assert.equal(fileHash(run.file(shard.file)), shard.hash, 'Request file changed');
  const rows = run.read(shard.file);
  assert.equal(rows.length, phaseCounts[index]); assert.equal(rows.length, shard.count); assert.equal(new Set(rows.map(row => row.custom_id)).size, rows.length);
  assert(rows.every(row => row.method === 'POST' && row.url === '/v1/responses'), 'Unexpected provider endpoint');
  assert(Math.abs(rows.reduce((sum, row) => sum + budget.maximumCost(row.body, true), 0) - shard.maximumUsd) < 1e-9, 'Tariff/request maximum changed');
  return rows;
}
function requireReview(manifest, index) {
  const reviewName = index ? name(index - 1) : manifest.pilot, review = run.read(reviewName + '-review.json');
  assert.equal(review.decision, 'proceed', 'Passing manual review required');
  assert.equal(review.policyReviewComplete, true, 'Manual policy/uncertainty review required');
  assert.equal(review.manifestHash, fileHash(run.file(manifestName)), 'Review manifest mismatch');
  assert.equal(review.policyHash, manifest.policyHash, 'Review policy mismatch');
  assert.deepEqual(review.sourceHashes, manifest.sourceHashes, 'Review source mismatch');
  if (!index) { assert.equal(review.replayHash, manifest.replayHash, 'Offline review replay mismatch'); assert.equal(review.freshReplayHash, manifest.freshReplayHash, 'Offline fresh replay mismatch'); assert.equal(review.planHash, manifest.planHash, 'Offline plan mismatch'); return; }
  const summaryFile = name(index - 1) + '-summary.json', evaluationFile = name(index - 1) + '-evaluation.json';
  assert.equal(review.summaryHash, fileHash(run.file(summaryFile)), 'Review summary mismatch');
  assert.equal(review.evaluationHash, fileHash(run.file(evaluationFile)), 'Review evaluation mismatch');
  const previous = run.read(summaryFile);
  assert.equal(previous.manifestHash, fileHash(run.file(manifestName)), 'Previous phase manifest mismatch');
  assert(previous.sourceUnchanged && previous.received === phaseCounts[index - 1] && previous.expected === phaseCounts[index - 1] && previous.count === phaseCounts[index - 1] &&
    previous.policyFailures === 0 && previous.pendingOrUnknown === 0, 'Previous phase must pass every automated policy and settlement gate');
}
async function submit(index) {
  assertIndex(index);
  return withOperationLock('submit-' + index, async () => {
    const manifest = run.read(manifestName); unchanged(manifest); requireReview(manifest, index);
    assert(!fs.existsSync(run.file(name(index) + '-state.json')), 'State exists; reconcile instead of resubmitting');
    const rows = requestRows(manifest, index), ledger = run.read('budget-ledger.json');
    assert(ledger.closed && Object.values(ledger.entries).every(entry => entry.state === 'settled'), 'Reconcile prior usage first');
    assert(budget.committed(ledger) + manifest.shards[index].maximumUsd <= ledger.workingCeilingUsd, 'Entire shard must fit remaining budget');
    const state = { phase: 'reserving', startedAt: new Date().toISOString(), manifestHash: fileHash(run.file(manifestName)), ids: rows.map(row => row.custom_id) };
    exclusiveWrite(run.file(name(index) + '-state.json'), state);
    Object.assign(state, budget.reserveShard(run.ledger, name(index), rows.map(row => ({ id: name(index) + '-' + row.custom_id, body: row.body, batch: true }))), { phase: 'reserved' });
    run.write(name(index) + '-state.json', state);
    unchanged(manifest);
    const form = new FormData(); form.set('purpose', 'batch');
    form.set('file', new Blob([rows.map(row => JSON.stringify(row)).join('\n') + '\n'], { type: 'application/jsonl' }), name(index) + '.jsonl');
    const uploaded = JSON.parse(await run.api('/files', { method: 'POST', body: form }));
    assert(uploaded.id, 'Upload identity missing; reconcile reservations before any retry');
    state.inputFileId = uploaded.id; state.phase = 'uploaded'; run.write(name(index) + '-state.json', state);
    unchanged(manifest);
    state.phase = 'submission_pending'; run.write(name(index) + '-state.json', state);
    const response = JSON.parse(await run.api('/batches', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input_file_id: uploaded.id, endpoint: '/v1/responses', completion_window: '24h',
        metadata: { run: run.read(manifest.baseManifestFile).runId, phase: name(index) } }) }));
    assert(response.id, 'Batch identity missing; reconcile provider metadata, never resubmit');
    Object.assign(state, { batchId: response.id, phase: 'submitted', batch: response }); run.write(name(index) + '-state.json', state);
    console.log(JSON.stringify({ phase: name(index), status: response.status, count: rows.length, reservedCumulativeUsd: budget.committed(run.read('budget-ledger.json')) }));
  });
}
async function collect(index) {
  assertIndex(index);
  return withOperationLock('collect-' + index, async () => {
    const manifest = run.read(manifestName), state = run.read(name(index) + '-state.json');
    assert.equal(state.manifestHash, fileHash(run.file(manifestName)), 'Submitted manifest changed');
    assert(state.batchId, 'Submission unknown: reconcile provider metadata; do not resubmit');
    // Runtime drift may be settled, but accounting code/tariffs must stay the frozen version.
    assert.equal(loadedSourceHashes['scripts/lib/ai-acceptance-budget.js'], manifest.sourceHashes['scripts/lib/ai-acceptance-budget.js'], 'Accounting source changed; retain reservations pending review');
    assert.deepEqual(budget.PRICES, manifest.pricing, 'Frozen tariffs changed');
    const batch = JSON.parse(await run.api('/batches/' + state.batchId));
    assert.equal(batch.id, state.batchId, 'Unexpected batch identity');
    state.batch = batch; run.write(name(index) + '-state.json', state);
    if (!['completed', 'failed', 'cancelled', 'expired'].includes(batch.status)) {
      console.log(JSON.stringify({ phase: name(index), status: batch.status, counts: batch.request_counts })); return;
    }
    let sourceUnchanged = true; try { unchanged(manifest); } catch { sourceUnchanged = false; }
    const rows = requestRows(manifest, index), requests = new Map(rows.map(row => [row.custom_id, row])), seen = new Set(), results = [];
    assert.deepEqual(state.ids, rows.map(row => row.custom_id), 'Reserved identities changed');
    // Evaluation inputs are needed only if unchanged; usage still settles after runtime/policy drift.
    const policy = sourceUnchanged ? JSON.parse(fs.readFileSync(manifest.policyFile)) : null;
    const base = sourceUnchanged ? run.read(manifest.baseManifestFile) : null, cases = sourceUnchanged ? run.read(manifest.casesFile) : null;
    for (const key of ['output_file_id', 'error_file_id']) if (batch[key]) {
      const text = await run.api('/files/' + batch[key] + '/content');
      fs.writeFileSync(run.file(name(index) + '-' + key + '.jsonl'), text, { mode: 0o600 });
      for (const line of text.trim().split('\n').filter(Boolean)) {
        const row = JSON.parse(line), request = requests.get(row.custom_id);
        assert(request && !seen.has(row.custom_id), 'Unexpected or duplicate output'); seen.add(row.custom_id);
        budget.settle(run.ledger, name(index) + '-' + row.custom_id, request.body, row.response?.body?.usage,
          { phase: name(index), responseId: row.response?.body?.id, status: row.response?.status_code });
        if (sourceUnchanged) {
          const result = evaluateProviderLine(row, base, cases), oracle = policy.cases.find(item => item.caseIndex === result.caseIndex);
          assert(oracle && oracle.strictActionScoring === true, 'Continuation requires strict oracles');
          assert.deepEqual(result.expected, oracle.originalExpected, 'Historical expected label mismatch');
          results.push({ ...result, historicalExpected: result.expected, policyExpectedAction: oracle.expectedAction,
            policyPass: result.semanticValid && result.actualAction === oracle.expectedAction &&
              !result.unsupportedClaimEscaped && !result.fabricationEscaped && !result.actionScoreContradiction });
        }
      }
    }
    // A mid-collection source change invalidates evaluation, but never discards usage accounting.
    try { unchanged(manifest); } catch { sourceUnchanged = false; }
    if (!sourceUnchanged) results.length = 0;
    const settlement = budget.reconcileClose(run.ledger, name(index));
    const summary = { completedAt: new Date().toISOString(), manifestHash: state.manifestHash, sourceUnchanged,
      received: seen.size, expected: state.ids.length, count: results.length, accepted: results.filter(row => row.semanticValid).length,
      auditFailures: results.filter(row => row.unsupportedClaimEscaped || row.fabricationEscaped).length,
      wrongAction: results.filter(row => row.actualAction !== row.policyExpectedAction).length,
      policyFailures: results.filter(row => !row.policyPass).length, pendingOrUnknown: settlement.pendingOrUnknown,
      cumulativeUsd: settlement.cumulativeUsd, phaseCostUsd: settlement.cumulativeUsd - state.initialCumulativeUsd };
    run.write(name(index) + '-evaluation.json', results); run.write(name(index) + '-summary.json', summary);
    state.phase = settlement.pendingOrUnknown ? 'usage_pending' : sourceUnchanged ? 'collected' : 'settled_source_changed';
    run.write(name(index) + '-state.json', state); console.log(JSON.stringify(summary));
  });
}
if (require.main === module) (async () => {
  const [command, arg, fresh] = process.argv.slice(2);
  if (command === 'estimate') return console.log(JSON.stringify(estimate(), null, 2));
  if (command === 'prepare') return prepare(arg, fresh);
  const index = Number(arg); assertIndex(index);
  if (command === 'submit') return submit(index);
  if (command === 'collect') return collect(index);
  throw Error('Usage: estimate | prepare exact-replay.json fresh-replay.json | submit 0–2 | collect 0–2');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepare, submit, collect, estimate };
