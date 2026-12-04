'use strict';
// Offline preparation; three independently reviewed, atomically reserved 45-request phases.
// Unknown submission/usage never authorizes a retry or another phase.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const prefix = 'scan-policy-v15';
const policyFile = 'docs/launch/assessment-policy-vnext-oracles.json';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
function sourceHashes() {
  const files = ['scripts/launch-ai-policy-sample.js', 'scripts/check-launch-ai-policy-budget.js',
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
async function prepare(replayName = `independent-policy-replay-${loadedSourceHashes['api/analyze-job.js'].slice(0, 12)}-exact-requirements.json`) {
  return withOperationLock('prepare', async () => {
    assert(!fs.existsSync(run.file(manifestName)), 'Manifest exists; do not overwrite');
    assert(/^(independent-policy-replay-)[a-f0-9]{12}(?:-[a-z0-9-]+)?\.json$/.test(replayName), 'Explicit recorded replay filename required');
    assert.deepEqual(sourceHashes(), loadedSourceHashes, 'Source changed after module loading');
    const original = run.read('manifest.json'), cases = run.read('scan-main-v4-cases.json');
    const policy = JSON.parse(fs.readFileSync(policyFile)), replay = run.read(replayName);
    const originalHash = fileHash(run.file('manifest.json')), sourceCasesHash = fileHash(run.file('scan-main-v4-cases.json')), policyHash = fileHash(policyFile);
    assert.deepEqual(original.configs, ['quick', 'full', 'deep'].map(scanType => ({ id: scanType, scanType, model: 'gpt-5.4-mini' })), 'Approved tier/model configuration changed');
    assert.equal(original.corpusLimit, 100); assert.equal(original.repeats, 3);
    validateCases(cases, policy, sourceCasesHash);
    validateReplay(replay, sourceCasesHash, policyHash, originalHash);
    const seen = new Set(replay.rows.map(row => row.caseIndex));
    const unseen = cases.filter(item => !seen.has(item.index)).map(item => item.index);
    assert.equal(unseen.length, 39, 'The reviewed complement must remain 39 cases');
    const priority = [0, 7, 65, 66, 67, 80, 81, 82, 83, 85, 91, 95, 96];
    assert(priority.every(index => unseen.includes(index)));
    const indices = [...priority, ...unseen.filter(index => !priority.includes(index))];
    assert(indices.every(index => policy.cases.find(row => row.caseIndex === index)?.strictActionScoring === true), 'Continuation requires strict oracles');
    const casesFile = prefix + '-cases.json', baseManifestFile = prefix + '-base-manifest.json';
    run.write(casesFile, cases); run.write(baseManifestFile, original);
    const requests = [];
    for (const index of indices) for (const config of original.configs) for (let repeat = 0; repeat < ([81, 91, 96].includes(index) ? 3 : 1); repeat++) {
      const input = inputForCase(cases[index], config.scanType);
      requests.push({ custom_id: `dqv1:${config.id}:${index}:${repeat}`, method: 'POST', url: '/v1/responses',
        body: api.buildOpenAIRequestBody(input, api.buildProviderPrompt(input, api.preparePromptInput(input)), { model: config.model }) });
    }
    assert.equal(requests.length, 135); assert.equal(new Set(requests.map(row => row.custom_id)).size, 135);
    const shards = [];
    for (let start = 0; start < requests.length; start += 45) {
      const rows = requests.slice(start, start + 45), file = `${name(shards.length)}-requests.json`;
      run.write(file, rows);
      shards.push({ file, hash: fileHash(run.file(file)), count: rows.length, maximumUsd: rows.reduce((sum, row) => sum + budget.maximumCost(row.body, true), 0) });
    }
    const ledger = run.read('budget-ledger.json');
    assert(ledger.closed && Object.values(ledger.entries).every(entry => entry.state === 'settled'), 'Reconcile prior usage first');
    const currentSpendUsd = budget.committed(ledger), maximumUsd = shards.reduce((sum, shard) => sum + shard.maximumUsd, 0);
    assert(Number.isFinite(ledger.workingCeilingUsd) && ledger.workingCeilingUsd <= 7.5 && currentSpendUsd + maximumUsd <= ledger.workingCeilingUsd, 'Entire planned continuation must fit cumulative ceiling');
    const artifactHashes = { [run.file('manifest.json')]: originalHash, [run.file('scan-main-v4-cases.json')]: sourceCasesHash,
      [policyFile]: policyHash, [run.file(replayName)]: fileHash(run.file(replayName)), [replay.runnerFile]: replay.runnerSha256,
      ...Object.fromEntries(replay.inputFiles.map(input => [input.file, input.sha256])) };
    assert.deepEqual(sourceHashes(), loadedSourceHashes, 'Source changed during preparation');
    for (const [file, expected] of Object.entries(artifactHashes)) assert.equal(fileHash(file), expected, 'Artifact changed during preparation');
    const manifest = { createdAt: new Date().toISOString(), sourceHashes: loadedSourceHashes, artifactHashes, shards,
      casesFile, casesHash: fileHash(run.file(casesFile)), baseManifestFile, baseManifestHash: fileHash(run.file(baseManifestFile)),
      policyFile, policyHash, replayFile: replayName, replayHash: fileHash(run.file(replayName)), indices, expectedCostUsd: 0.75,
      maximumUsd, currentSpendUsd, cumulativeWorstCaseUsd: currentSpendUsd + maximumUsd, pilot: prefix + '-offline',
      retries: 0, workingCeilingUsd: 7.5, pricing: budget.PRICES,
      tariffSource: 'https://developers.openai.com/api/docs/models/gpt-5.4-mini',
      batchSource: 'https://developers.openai.com/api/docs/guides/batch', tariffVerifiedAt: '2026-12-02' };
    exclusiveWrite(run.file(manifestName), manifest);
    console.log(JSON.stringify({ prepared: true, requests: requests.length, cases: indices.length, shards, expectedCostUsd: 0.75,
      maximumUsd, currentSpendUsd, cumulativeWorstCaseUsd: currentSpendUsd + maximumUsd, submitted: false }));
  });
}
function requestRows(manifest, index) {
  assertIndex(index); const shard = manifest.shards[index]; assert(shard, 'Unknown shard');
  assert.equal(fileHash(run.file(shard.file)), shard.hash, 'Request file changed');
  const rows = run.read(shard.file);
  assert.equal(rows.length, 45); assert.equal(rows.length, shard.count); assert.equal(new Set(rows.map(row => row.custom_id)).size, rows.length);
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
  if (!index) { assert.equal(review.replayHash, manifest.replayHash, 'Offline review replay mismatch'); return; }
  const summaryFile = name(index - 1) + '-summary.json', evaluationFile = name(index - 1) + '-evaluation.json';
  assert.equal(review.summaryHash, fileHash(run.file(summaryFile)), 'Review summary mismatch');
  assert.equal(review.evaluationHash, fileHash(run.file(evaluationFile)), 'Review evaluation mismatch');
  const previous = run.read(summaryFile);
  assert.equal(previous.manifestHash, fileHash(run.file(manifestName)), 'Previous phase manifest mismatch');
  assert(previous.sourceUnchanged && previous.received === 45 && previous.expected === 45 && previous.count === 45 &&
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
  const [command, arg] = process.argv.slice(2);
  if (command === 'prepare') return prepare(arg);
  const index = Number(arg); assertIndex(index);
  if (command === 'submit') return submit(index);
  if (command === 'collect') return collect(index);
  throw Error('Usage: prepare [exact-replay-filename.json] | submit 0–2 | collect 0–2');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepare, submit, collect };
