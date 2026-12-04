'use strict';
// Local orchestration tests only: isolated artifacts, provider/evaluation stubs,
// network guard, and an unchanged real cumulative ledger. Never submits a Batch.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os');
const path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const real = require('./launch-ai-acceptance'), budget = require('./lib/ai-acceptance-budget');
const provider = require('./provider-decision-quality-eval');
const root = path.resolve(__dirname, '..'), prefix = 'scan-policy-v16';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const hashFile = file => hash(fs.readFileSync(file));
const historicalHashes = Object.fromEntries(fs.readdirSync(real.file('')).filter(name => /^scan-policy-v15-.*\.(json|jsonl)$/.test(name)).map(name => [name, hashFile(real.file(name))]));
const initialLedgerHash = hashFile(real.ledger), original = real.read('budget-ledger.json');
const currentReplay = `independent-policy-replay-${hashFile(path.join(root, 'api/analyze-job.js')).slice(0, 12)}-exact-requirements.json`;
const freshReplayName = 'scan-policy-v16-prerequisite-review.json';
const policy = JSON.parse(fs.readFileSync(path.join(root, 'docs/launch/assessment-policy-vnext-oracles.json')));
const source = fs.readFileSync(path.join(__dirname, 'launch-ai-policy-v16.js'), 'utf8');
const crossAssert = Object.assign((...args) => assert(...args), assert, {
  deepEqual: (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message)
});
const directories = []; let checks = 0;
function world() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rolesift-policy-budget-')); directories.push(temp);
  const file = name => path.join(temp, name), read = name => JSON.parse(fs.readFileSync(file(name)));
  const write = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value, null, 2) + '\n');
  for (const name of ['manifest.json', 'scan-main-v4-cases.json', 'budget-ledger.json', currentReplay, freshReplayName, ...fs.readdirSync(real.file('')).filter(name => /^scan-policy-v15-.*\.(json|jsonl)$/.test(name))]) fs.copyFileSync(real.file(name), file(name));
  const w = { file, read, write, calls: [], mode: 'success', missingUsage: false, missingOutput: false,
    duplicateOutput: false, policyFailure: false, excessiveUsage: false, malformedCachedUsage: false, drift: '', injectConcurrent: false };
  const safeFs = { ...fs,
    readFileSync: (target, ...args) => {
      const result = fs.readFileSync(target, ...args);
      if (w.drift && String(target) === w.drift) return typeof result === 'string' ? result + '\n// synthetic drift' : Buffer.concat([result, Buffer.from('\n// synthetic drift')]);
      return result;
    },
    openSync: (target, flags, ...args) => {
      const fd = fs.openSync(target, flags, ...args);
      if (w.injectConcurrent && String(target).endsWith(prefix + '-0-state.json') && flags === 'wx') {
        const newer = read('budget-ledger.json');
        newer.entries.concurrent_operation = { state: 'settled', reservedUsd: 0.25, costUsd: 0.25 };
        write('budget-ledger.json', newer); w.injectConcurrent = false;
      }
      return fd;
    }
  };
  const mock = { ...real, file, ledger: file('budget-ledger.json'), read, write,
    api: async (url, options = {}) => {
      w.calls.push({ url, method: options.method || 'GET' });
      if (w.mode === 'upload-interruption') throw Error('SIMULATED_UPLOAD_INTERRUPTION');
      if (url === '/files') {
        if (w.mode === 'drift-after-upload') w.drift = 'api/analyze-job.js';
        return JSON.stringify({ id: 'file-synthetic-input' });
      }
      if (url === '/batches') {
        w.activeIndex = Number(JSON.parse(options.body).metadata.phase.split('-').pop());
        if (w.mode === 'batch-interruption') throw Error('SIMULATED_UNKNOWN_SUBMISSION');
        return JSON.stringify({ id: 'batch-synthetic', status: 'validating' });
      }
      if (url === '/batches/batch-synthetic') return JSON.stringify({ id: 'batch-synthetic', status: 'completed', output_file_id: 'file-synthetic-output' });
      if (url === '/files/file-synthetic-output/content') {
        const rows = read(prefix + '-' + w.activeIndex + '-requests.json').map((request, i) => ({ custom_id: request.custom_id,
          response: { status_code: 200, body: { id: 'response-synthetic-' + i,
            usage: w.missingUsage && i === 0 ? undefined : { input_tokens: w.excessiveUsage && i === 0 ? 1000000000 : 100, output_tokens: 10,
              input_tokens_details: { cached_tokens: w.malformedCachedUsage && i === 0 ? 'bad' : 0 } } } } }));
        if (w.missingOutput) rows.pop(); if (w.duplicateOutput) rows.push(rows[0]);
        return rows.map(row => JSON.stringify(row)).join('\n') + '\n';
      }
      throw Error('Unexpected stub endpoint: ' + url);
    } };
  const evaluator = { ...provider, evaluateProviderLine: (row, manifest, cases) => {
    const [, configId, caseString, repeatString] = row.custom_id.split(':'), caseIndex = Number(caseString);
    const oracle = policy.cases.find(item => item.caseIndex === caseIndex);
    return { customId: row.custom_id, configId, caseIndex, repeat: Number(repeatString), expected: cases[caseIndex].expected,
      semanticValid: true, actualAction: w.policyFailure ? 'synthetic_wrong_action' : oracle.expectedAction,
      unsupportedClaimEscaped: false, fabricationEscaped: false, actionScoreContradiction: false };
  } };
  const moduleStub = { exports: {} };
  const stubRequire = name => name === 'node:assert/strict' ? crossAssert : name === 'node:fs' ? safeFs : name === './launch-ai-acceptance' ? mock
    : name === './lib/ai-acceptance-budget' ? budget : name === './provider-decision-quality-eval' ? evaluator
      : name === '../api/analyze-job' ? require('../api/analyze-job') : require(name);
  stubRequire.main = {};
  vm.runInNewContext(source, { require: stubRequire, module: moduleStub, process, console: { log() {} }, Buffer, FormData, Blob }, { filename: 'launch-ai-policy-v16.js' });
  w.runner = moduleStub.exports;
  w.prepare = () => w.runner.prepare(currentReplay, freshReplayName);
  w.review = index => {
    const m = read(prefix + '-manifest.json'), review = { decision: 'proceed', policyReviewComplete: true,
      sourceHashes: m.sourceHashes, manifestHash: hashFile(file(prefix + '-manifest.json')), policyHash: m.policyHash };
    if (!index) { review.replayHash = m.replayHash; review.freshReplayHash = m.freshReplayHash; review.planHash = m.planHash; }
    else { review.evaluationHash = hashFile(file(prefix + '-' + (index - 1) + '-evaluation.json')); review.summaryHash = hashFile(file(prefix + '-' + (index - 1) + '-summary.json')); }
    write(index ? prefix + '-' + (index - 1) + '-review.json' : prefix + '-offline-review.json', review);
  };
  return w;
}
async function submitted() { const w = world(); await w.prepare(); w.review(0); await w.runner.submit(0); return w; }
async function main() {
  // Preparation, full bounds and actual historical metadata/label rejection.
  const base = world(); await base.prepare(); const manifest = base.read(prefix + '-manifest.json');
  assert.equal(base.calls.length, 0); assert.equal(manifest.shards.length, 3);
  assert.equal(manifest.shards.reduce((sum, shard) => sum + shard.count, 0), 99);
  assert(manifest.maximumUsd + manifest.currentSpendUsd <= 7.5); await assert.rejects(base.prepare(), /Manifest exists/); checks++;
  for (const field of ['expected', 'title']) {
    const w = world(), cases = w.read('scan-main-v4-cases.json');
    if (field === 'expected') cases[0].expected.action = 'apply'; else cases[0].title = 'Changed title after oracle freeze';
    w.write('scan-main-v4-cases.json', cases); await assert.rejects(w.prepare(), /Historical case source hash changed/); assert.equal(w.calls.length, 0); checks++;
  }
  for (const change of ['strict', 'caveat', 'policyHash', 'source']) {
    const w = world(), replay = w.read(currentReplay);
    if (change === 'strict') replay.summary.strictWrongAction = 2;
    if (change === 'caveat') replay.rows.find(row => row.strictActionScoring === false).ambiguityReview.degreeTimingCaveat = false;
    if (change === 'policyHash') replay.policySha256 = 'changed';
    if (change === 'source') replay.sourceStableDuringRun = false;
    w.write(currentReplay, replay); await assert.rejects(w.prepare(), /Replay/); assert.equal(w.calls.length, 0); checks++;
  }
  assert.deepEqual(manifest.shards.map(row => row.count), [9, 45, 45]);
  const plan = base.read(prefix + '-plan.json'), requests = manifest.shards.flatMap(shard => base.read(shard.file));
  assert.equal(new Set(requests.map(row => row.custom_id)).size, 99);
  assert.deepEqual(plan.slice(0, 9).map(row => row.customId), ['full:65:0','full:81:1','full:81:2','full:91:0','deep:91:2','deep:83:0','quick:85:0','deep:82:0','full:83:0'].map(id => 'dqv1:' + id));
  assert.equal(plan.filter(row => row.retryOf).length, 9); assert.equal(plan.filter(row => row.truncationRecovery).length, 1);
  const recovery = requests.find(row => row.custom_id === 'dqv1:full:81:2');
  assert.equal(recovery.body.reasoning.effort, 'none');
  assert(JSON.stringify(recovery.body.input).includes('OPENAI_OUTPUT_TRUNCATED'));
  assert.equal(recovery.body.max_output_tokens, base.read('scan-policy-v15-0-requests.json').find(row => row.custom_id === recovery.custom_id).body.max_output_tokens); checks++;
  for (const mutation of ['hold', 'requests', 'freshSummary', 'freshRow', 'freshSource', 'truncation']) {
    const w = world();
    if (mutation === 'hold') { const r = w.read('scan-policy-v15-0-review.json'); r.decision = 'proceed'; w.write('scan-policy-v15-0-review.json', r); }
    if (mutation === 'requests') { const r = w.read('scan-policy-v15-1-requests.json'); r[0].custom_id = 'dqv1:full:65:0'; w.write('scan-policy-v15-1-requests.json', r); }
    if (mutation.startsWith('fresh') || mutation === 'truncation') {
      const r = w.read(freshReplayName);
      if (mutation === 'freshSummary') r.summary.completeStrictCorrect = 43;
      if (mutation === 'freshRow') r.rows[0].strictActionPass = false;
      if (mutation === 'freshSource') r.sourceHashes['api/analyze-job.js'] = 'changed';
      if (mutation === 'truncation') r.rows.find(row => row.customId === 'dqv1:full:81:2').semanticValid = true;
      w.write(freshReplayName, r);
    }
    await assert.rejects(w.prepare()); assert.equal(w.calls.length, 0); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); const plan = w.read(prefix + '-plan.json'); plan[0].retryOf = null; w.write(prefix + '-plan.json', plan);
    await assert.rejects(w.runner.submit(0), /Frozen artifact changed/); assert.equal(w.calls.length, 0); checks++;
  }
  // Review binding, low budget and source/base-manifest drift reject before network.
  {
    const w = world(); await w.prepare(); w.review(0);
    const review = w.read(prefix + '-offline-review.json'); review.manifestHash = 'changed'; w.write(prefix + '-offline-review.json', review);
    await assert.rejects(w.runner.submit(0), /Review manifest mismatch/); assert.equal(w.calls.length, 0); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); w.write('budget-ledger.json', { ...original, workingCeilingUsd: 3.5 });
    await assert.rejects(w.runner.submit(0), /Entire shard/); assert.equal(w.calls.length, 0); assert(!fs.existsSync(w.file(prefix + '-0-state.json'))); checks++;
  }
  for (const file of ['scripts/provider-decision-quality-eval.js', 'src/lib/domainPolicy.js']) {
    const w = world(); await w.prepare(); w.review(0); w.drift = file;
    await assert.rejects(w.runner.submit(0), /Source changed|dependencies changed/); assert.equal(w.calls.length, 0); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); const originalManifest = w.read('manifest.json'); originalManifest.runId = 'changed'; w.write('manifest.json', originalManifest);
    await assert.rejects(w.runner.submit(0), /Frozen artifact changed/); assert.equal(w.calls.length, 0); checks++;
  }
  // Whole-shard reserve is atomic and preserves a newer concurrent settled record.
  {
    const w = world(); await w.prepare(); w.review(0); w.injectConcurrent = true; w.mode = 'upload-interruption';
    await assert.rejects(w.runner.submit(0), /SIMULATED_UPLOAD_INTERRUPTION/);
    const ledger = w.read('budget-ledger.json'), held = Object.keys(ledger.entries).filter(id => id.startsWith(prefix + '-0-'));
    assert.equal(held.length, 9); assert.equal(ledger.entries.concurrent_operation.costUsd, 0.25);
    assert(Math.abs(w.read(prefix + '-0-state.json').initialCumulativeUsd - budget.committed(original) - 0.25) < 1e-8);
    assert.equal(ledger.closed, false); const calls = w.calls.length;
    await assert.rejects(w.runner.submit(0), /State exists|Reconcile/); assert.equal(w.calls.length, calls); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); w.mode = 'batch-interruption';
    await assert.rejects(w.runner.submit(0), /SIMULATED_UNKNOWN_SUBMISSION/);
    assert.equal(w.read(prefix + '-0-state.json').phase, 'submission_pending'); assert.equal(w.calls.length, 2);
    await assert.rejects(w.runner.collect(0), /Submission unknown/); await assert.rejects(w.runner.submit(0), /State exists/); assert.equal(w.calls.length, 2); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); w.mode = 'drift-after-upload';
    await assert.rejects(w.runner.submit(0), /Source changed/);
    assert.equal(w.calls.length, 1); assert.equal(w.read(prefix + '-0-state.json').phase, 'uploaded');
    assert.equal(w.read('budget-ledger.json').closed, false); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0);
    const attempts = await Promise.allSettled([w.runner.submit(0), w.runner.submit(0)]);
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter(result => result.status === 'rejected').length, 1);
    assert.equal(w.calls.filter(call => call.url === '/batches').length, 1);
    assert.equal(Object.keys(w.read('budget-ledger.json').entries).filter(id => id.startsWith(prefix + '-0-')).length, 9); checks++;
  }
  {
    const w = world(); await w.prepare(); w.review(0); const lock = w.file(prefix + '-operation.lock'); fs.writeFileSync(lock, 'other owner');
    await assert.rejects(w.runner.submit(0), /operation lock exists/); assert.equal(w.calls.length, 0); fs.unlinkSync(lock);
    const budgetLock = w.file('budget-ledger.json.lock'); fs.writeFileSync(budgetLock, 'other owner'); const before = hashFile(w.file('budget-ledger.json'));
    assert.throws(() => budget.reserveShard(w.file('budget-ledger.json'), 'locked', [{ id: 'locked', body: w.read(prefix + '-0-requests.json')[0].body, batch: true }]), /EEXIST/);
    assert.equal(hashFile(w.file('budget-ledger.json')), before); fs.unlinkSync(budgetLock); checks++;
  }
  {
    const w = world(), body = { model: 'gpt-5.4-mini', max_output_tokens: 100 }; const before = hashFile(w.file('budget-ledger.json'));
    assert.throws(() => budget.reserveShard(w.file('budget-ledger.json'), 'invalid', [{ id: 'duplicate', body }, { id: 'duplicate', body }]), /duplicated/);
    assert.equal(hashFile(w.file('budget-ledger.json')), before); checks++;
  }
  // Collection accounts known usage once; unknown/partial/error states cannot progress.
  {
    const w = await submitted(); await w.runner.collect(0); const ledger = w.read('budget-ledger.json');
    assert.equal(ledger.closed, true); assert.equal(w.read(prefix + '-0-summary.json').count, 9);
    const amount = budget.committed(ledger); await w.runner.collect(0); assert.equal(budget.committed(w.read('budget-ledger.json')), amount);
    const evaluation = w.read(prefix + '-0-evaluation.json'); assert.deepEqual(evaluation[0].historicalExpected, policy.cases[evaluation[0].caseIndex].originalExpected);
    w.review(1); const summary = w.read(prefix + '-0-summary.json'); summary.accepted = 0; w.write(prefix + '-0-summary.json', summary);
    const calls = w.calls.length; await assert.rejects(w.runner.submit(1), /Review summary mismatch/); assert.equal(w.calls.length, calls); checks++;
  }
  for (const flag of ['missingUsage', 'missingOutput', 'policyFailure']) {
    const w = await submitted(); w[flag] = true; await w.runner.collect(0); w.review(1); const calls = w.calls.length;
    await assert.rejects(w.runner.submit(1), /Previous phase/); assert.equal(w.calls.length, calls);
    if (flag !== 'policyFailure') { assert.equal(w.read('budget-ledger.json').closed, false); assert.equal(w.read(prefix + '-0-summary.json').pendingOrUnknown, 1); }
    if (flag === 'missingUsage') {
      const ledger = w.read('budget-ledger.json'), unknown = Object.values(ledger.entries).find(entry => entry.state === 'unknown_usage');
      assert(unknown && unknown.reservedUsd > 0); w.missingUsage = false; await w.runner.collect(0); assert.equal(w.read('budget-ledger.json').closed, true);
    }
    checks++;
  }
  for (const drift of ['api/analyze-job.js', 'docs/launch/assessment-policy-vnext-oracles.json']) {
    const w = await submitted(); w.drift = drift; await w.runner.collect(0); const summary = w.read(prefix + '-0-summary.json');
    assert.equal(summary.sourceUnchanged, false); assert.equal(summary.count, 0); assert.equal(summary.pendingOrUnknown, 0); assert.equal(w.read('budget-ledger.json').closed, true);
    w.drift = ''; w.review(1); const calls = w.calls.length; await assert.rejects(w.runner.submit(1), /Previous phase/); assert.equal(w.calls.length, calls); checks++;
  }
  for (const flag of ['duplicateOutput', 'excessiveUsage', 'malformedCachedUsage']) {
    const w = await submitted(); w[flag] = true; await assert.rejects(w.runner.collect(0), /duplicate output|USAGE_EXCEEDED_RESERVATION|Invalid usage/);
    assert.equal(w.read('budget-ledger.json').closed, false);
    if (flag !== 'duplicateOutput') assert(Object.values(w.read('budget-ledger.json').entries).some(entry => entry.state === 'reserved'));
    assert(!fs.existsSync(w.file(prefix + '-0-summary.json'))); checks++;
  }
  {
    const w = world(), body = { model: 'gpt-5.4-mini', max_output_tokens: 100 };
    budget.reserveShard(w.file('budget-ledger.json'), 'malformed-usage', [{ id: 'malformed-usage', body, batch: true }]);
    const before = hashFile(w.file('budget-ledger.json'));
    for (const cached of ['bad', '0', NaN, Infinity, -1, 1.5, 101]) {
      assert.throws(() => budget.settle(w.file('budget-ledger.json'), 'malformed-usage', body,
        { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: cached } }), /Invalid usage/);
      assert.equal(hashFile(w.file('budget-ledger.json')), before);
    }
    assert.throws(() => budget.usageCost(body, { input_tokens: 100, output_tokens: Number.MAX_VALUE }), /Invalid usage cost/);
    assert(Number.isFinite(budget.usageCost(body, { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: null } })));
    checks++;
  }
  {
    const w = world(); await w.prepare();
    for (let index = 0; index < 3; index++) {
      w.review(index); await w.runner.submit(index); await w.runner.collect(index);
      const summary = w.read(prefix + '-' + index + '-summary.json');
      assert.equal(summary.count, [9, 45, 45][index]); assert.equal(summary.policyFailures, 0); assert.equal(summary.pendingOrUnknown, 0);
    }
    assert.equal(w.calls.filter(call => call.url === '/batches').length, 3);
    const ledger = w.read('budget-ledger.json'); assert.equal(ledger.closed, true);
    assert.equal(Object.keys(ledger.entries).filter(id => id.startsWith(prefix + '-')).length, 99);
    assert(budget.committed(ledger) <= 7.5); checks++;
  }
  for (const [file, expected] of Object.entries(historicalHashes)) assert.equal(hashFile(real.file(file)), expected, 'Historical v15 artifacts untouched');
  assert.equal(hashFile(real.ledger), initialLedgerHash, 'Real cumulative ledger untouched');
  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, realLedgerUnchanged: true, historicalV15ArtifactsUnchanged: true, replayFixture: currentReplay,
    requests: manifest.shards.reduce((sum, shard) => sum + shard.count, 0), shardMaximumUsd: manifest.shards.map(shard => shard.maximumUsd),
    maximumUsd: manifest.maximumUsd, currentSpendUsd: manifest.currentSpendUsd, cumulativeWorstCaseUsd: manifest.cumulativeWorstCaseUsd,
    limits: 'Collection responses/evaluation are synthetic stubs; this tests orchestration, not model accuracy or release readiness.' }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  for (const dir of directories) fs.rmSync(dir, { recursive: true, force: true });
  if (hashFile(real.ledger) !== initialLedgerHash) { console.error('Real ledger changed during self-test'); process.exitCode = 1; }
});
