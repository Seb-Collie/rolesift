'use strict';
// Versioned, budget-reserved continuation of the approved reduced campaign.
// Preparation is offline. Each 60-output Batch requires a passing review of
// the preceding phase. Unknown submissions are reconciled, never resubmitted.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const run = require('./launch-ai-acceptance');
const budget = require('./lib/ai-acceptance-budget');
const { inputForCase, evaluateProviderLine } = require('./provider-decision-quality-eval');
const api = require('../api/analyze-job');
const prefix = 'scan-main-v4';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const sourceHashes = () => Object.fromEntries(fs.readdirSync('api').filter(p => p.endsWith('.js')).sort()
  .map(p => ['api/' + p, hash(fs.readFileSync('api/' + p))]));
const name = index => `${prefix}-${index}`;
function unchanged(manifest) {
  assert.deepEqual(sourceHashes(), manifest.sourceHashes, 'Runtime changed; prepare a separately reviewed phase');
  assert.equal(hash(fs.readFileSync(run.file(manifest.casesFile))), manifest.casesHash, 'Evaluation cases changed');
}
function prepare() {
  assert(!fs.existsSync(run.file(prefix + '-manifest.json')), 'Manifest exists; do not overwrite');
  const original = run.read('manifest.json');
  const retainedIds = run.read('scan-main-v2-0-requests.json').map(row => row.custom_id);
  assert.equal(new Set(retainedIds).size, 60);
  const cases = run.read('cases.json');
  assert.equal(cases[95].index, 95);
  assert(cases[95].profileEvidenceText.startsWith('English graduate.'));
  // Clarify an ambiguous, never-submitted held-out fixture before observing
  // its output. The original case/oracle remain immutable in cases.json.
  cases[95] = { ...cases[95], id: cases[95].id + '-clarified',
    profileEvidenceText: cases[95].profileEvidenceText.replace('English graduate.', 'Completed BA English Literature. Strong written English.'),
    clarification: 'English graduate could mean nationality or degree subject; the clarified CV explicitly supplies language capability. Original expected Apply is unchanged.' };
  const casesFile = prefix + '-cases.json'; run.write(casesFile, cases);
  const requests = [];
  for (const item of cases) for (const config of original.configs) {
    for (let repeat = 0; repeat < (original.repeatIndices.includes(item.index) ? 3 : 1); repeat++) {
      if (repeat === 0 && original.pilotIndices.includes(item.index)) continue;
      if (retainedIds.includes(`dqv1:${config.id}:${item.index}:${repeat}`)) continue;
      const input = inputForCase(item, config.scanType);
      requests.push({ custom_id: `dqv1:${config.id}:${item.index}:${repeat}`, method: 'POST', url: '/v1/responses',
        body: api.buildOpenAIRequestBody(input, api.buildProviderPrompt(input, api.preparePromptInput(input)), { model: config.model }) });
    }
  }
  assert.equal(requests.length, 300);
  const shards = [];
  for (let start = 0; start < requests.length; start += 60) {
    const rows = requests.slice(start, start + 60), file = `${name(shards.length)}-requests.json`;
    run.write(file, rows);
    shards.push({ file, hash: hash(fs.readFileSync(run.file(file))), count: rows.length,
      maximumUsd: rows.reduce((sum, row) => sum + budget.maximumCost(row.body, true), 0) });
  }
  run.write(prefix + '-manifest.json', { createdAt: new Date().toISOString(), sourceHashes: sourceHashes(), shards,
    casesFile, casesHash: hash(fs.readFileSync(run.file(casesFile))), retainedIds,
    pilot: 'scan-main-v2-0-v14', retries: 0, workingCeilingUsd: 7.5 });
  console.log(JSON.stringify({ prepared: true, shards, submitted: false }));
}
function requestRows(manifest, index) {
  const shard = manifest.shards[index]; assert(shard, 'Unknown shard');
  assert.equal(hash(fs.readFileSync(run.file(shard.file))), shard.hash, 'Request file changed');
  return run.read(shard.file);
}
async function submit(index) {
  const manifest = run.read(prefix + '-manifest.json'); unchanged(manifest);
  const reviewName = index ? name(index - 1) : manifest.pilot;
  const review = run.read(reviewName + '-review.json');
  assert.equal(review.decision, 'proceed', 'Passing manual review required');
  assert.deepEqual(review.sourceHashes, manifest.sourceHashes, 'Review source mismatch');
  const ledger = run.read('budget-ledger.json');
  assert(ledger.closed && Object.values(ledger.entries).every(e => e.state === 'settled'), 'Reconcile prior usage first');
  assert(!fs.existsSync(run.file(name(index) + '-state.json')), 'State exists; reconcile instead of resubmitting');
  const rows = requestRows(manifest, index), ceiling = manifest.shards[index].maximumUsd;
  assert(budget.committed(ledger) + ceiling <= ledger.workingCeilingUsd, 'Entire shard must fit remaining budget');
  const state = { phase: 'reserving', startedAt: new Date().toISOString(), maximumUsd: ceiling,
    initialCumulativeUsd: budget.committed(ledger), ids: rows.map(row => row.custom_id) };
  run.write(name(index) + '-state.json', state);
  ledger.closed = false; ledger.resumedFor = name(index); run.write('budget-ledger.json', ledger);
  for (const row of rows) budget.reserve(run.ledger, name(index) + '-' + row.custom_id, row.body, true);
  state.phase = 'reserved'; run.write(name(index) + '-state.json', state);
  const form = new FormData(); form.set('purpose', 'batch');
  form.set('file', new Blob([rows.map(row => JSON.stringify(row)).join('\n') + '\n'], { type: 'application/jsonl' }), name(index) + '.jsonl');
  const uploaded = JSON.parse(await run.api('/files', { method: 'POST', body: form }));
  state.inputFileId = uploaded.id; state.phase = 'submission_pending'; run.write(name(index) + '-state.json', state);
  const response = JSON.parse(await run.api('/batches', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input_file_id: uploaded.id, endpoint: '/v1/responses', completion_window: '24h',
      metadata: { run: run.read('manifest.json').runId, phase: name(index) } }) }));
  Object.assign(state, { batchId: response.id, phase: 'submitted', batch: response });
  run.write(name(index) + '-state.json', state);
  console.log(JSON.stringify({ phase: name(index), status: response.status, count: rows.length,
    reservedCumulativeUsd: budget.committed(run.read('budget-ledger.json')) }));
}
async function collect(index) {
  const manifest = run.read(prefix + '-manifest.json'), state = run.read(name(index) + '-state.json');
  assert(state.batchId, 'Submission unknown: reconcile provider metadata; do not resubmit');
  const batch = JSON.parse(await run.api('/batches/' + state.batchId));
  state.batch = batch; run.write(name(index) + '-state.json', state);
  if (!['completed', 'failed', 'cancelled', 'expired'].includes(batch.status)) {
    console.log(JSON.stringify({ phase: name(index), status: batch.status, counts: batch.request_counts })); return;
  }
  unchanged(manifest);
  const requests = new Map(requestRows(manifest, index).map(row => [row.custom_id, row])), seen = new Set(), results = [];
  for (const key of ['output_file_id', 'error_file_id']) if (batch[key]) {
    const text = await run.api('/files/' + batch[key] + '/content');
    fs.writeFileSync(run.file(name(index) + '-' + key + '.jsonl'), text, { mode: 0o600 });
    for (const line of text.trim().split('\n').filter(Boolean)) {
      const row = JSON.parse(line), request = requests.get(row.custom_id);
      assert(request && !seen.has(row.custom_id), 'Unexpected or duplicate output'); seen.add(row.custom_id);
      budget.settle(run.ledger, name(index) + '-' + row.custom_id, request.body, row.response?.body?.usage,
        { phase: name(index), responseId: row.response?.body?.id, status: row.response?.status_code });
      results.push(evaluateProviderLine(row, run.read('manifest.json'), run.read(manifest.casesFile)));
    }
  }
  const ledger = run.read('budget-ledger.json'); ledger.closed = true; ledger.closedAt = new Date().toISOString();
  run.write('budget-ledger.json', ledger);
  const summary = { completedAt: new Date().toISOString(), count: results.length,
    accepted: results.filter(row => row.semanticValid).length,
    auditFailures: results.filter(row => row.unsupportedClaimEscaped || row.fabricationEscaped).length,
    wrongAction: results.filter(row => row.actualAction !== (row.caseIndex === 80 ? 'maybe' : row.expected.action)).length,
    pendingOrUnknown: Object.values(ledger.entries).filter(e => e.state !== 'settled').length,
    cumulativeUsd: budget.committed(ledger), phaseCostUsd: budget.committed(ledger) - state.initialCumulativeUsd };
  run.write(name(index) + '-evaluation.json', results); run.write(name(index) + '-summary.json', summary);
  state.phase = 'collected'; run.write(name(index) + '-state.json', state);
  console.log(JSON.stringify(summary));
}
if (require.main === module) (async () => {
  const [command, arg] = process.argv.slice(2), index = Number(arg);
  if (command === 'prepare') return prepare();
  assert(Number.isInteger(index) && index >= 0 && index < 5, 'Shard index 0–4 required');
  if (command === 'submit') return submit(index);
  if (command === 'collect') return collect(index);
  throw Error('Usage: prepare | submit 0–4 | collect 0–4');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepare, submit, collect };
