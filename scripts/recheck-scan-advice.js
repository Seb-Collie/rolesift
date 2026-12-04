'use strict';
// Dry-run by default. Advice rechecks: six calls / $0.50. Skill-mapping
// checks: ten calls / $0.75. Anchor checks: six calls / $0.50. Pilot:
// thirty calls / $1.50. Mapping, anchor and pilot
// phases stop on their first quality failure. No automatic retries.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const run = require('./launch-ai-acceptance');
const budget = require('./lib/ai-acceptance-budget');
const { inputForCase, evaluateProviderLine } = require('./provider-decision-quality-eval');
const { preparePromptInput, buildProviderPrompt, buildOpenAIRequestBody } = require('../api/analyze-job');
const pilot = process.argv[3] === 'pilot';
const mapping = process.argv[3] === 'mapping';
const anchors = process.argv[3] === 'anchors';
const phase = anchors ? 'scan-anchor-recheck-v2' : mapping ? 'scan-skill-mapping-v4' : pilot ? 'scan-pilot-recheck-v7' : 'scan-advice-recheck-v8';
const phaseCeiling = mapping ? 0.75 : pilot ? 1.5 : 0.5;
const manifest = run.read('manifest.json'), cases = run.read('cases.json');
const retainedPilotIds = pilot ? run.read('scan-pilot-recheck-v6-v13-severity-replay.json').results.filter(row => row.semanticValid && !row.unsupportedClaimEscaped && row.customId !== 'dqv1:deep:39:0').map(row => row.customId) : [];
const requests = (anchors ? [0, 7, 15] : mapping ? [84, 87, 88, 89, 92] : pilot ? manifest.pilotIndices : [0, 80, 82]).flatMap(index => manifest.configs.filter(config => pilot || config.id !== 'quick').map(config => {
  const input = inputForCase(cases[index], config.scanType);
  return { customId: `dqv1:${config.id}:${index}:0`, body: buildOpenAIRequestBody(input,
    buildProviderPrompt(input, preparePromptInput(input)), { model: config.model }) };
})).filter(request => {
  if (!retainedPilotIds.includes(request.customId)) return true;
  assert.deepEqual(request.body, run.read('scan-pilot-recheck-v6-' + request.customId + '-request.json'), 'Retained pilot request changed');
  return false;
});
const maximumUsd = requests.reduce((sum, r) => sum + budget.maximumCost(r.body), 0);
assert(maximumUsd <= phaseCeiling, 'Phase maximum exceeds its ceiling');
if (process.argv[2] !== 'run') {
  console.log(JSON.stringify({ phase, calls: requests.length, retainedPilotIds, retries: 0, maximumUsd,
    cumulativeMaximumUsd: budget.committed(run.read('budget-ledger.json')) + maximumUsd }));
} else {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
async function main() {
  if (pilot) {
    const prior = run.read('scan-pilot-recheck-v6.json');
    assert(prior.completedAt && prior.unknownUsage === 0, 'Prior requests must be reconciled');
    const review = run.read('scan-pilot-recheck-v6-v13-review.json');
    assert(review.decision === 'proceed_to_pilot', 'Manual review must explicitly authorise the next diagnostic pilot');
    for (const [path, hash] of Object.entries(review.sourceHashes)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex'), hash, 'Review source changed');
  }
  const ledger = run.read('budget-ledger.json');
  assert(ledger.closed && Object.values(ledger.entries).every(e => e.state === 'settled'), 'Reconcile existing requests first');
  assert(!fs.existsSync(run.file(phase + '.json')), 'Phase already exists; do not duplicate calls');
  const report = { phase, startedAt: new Date().toISOString(), initialCumulativeUsd: budget.committed(ledger),
    maximumUsd, retainedPilotIds, retries: 0, scope: 'Current prompt/provider/parser recheck; no deployed route, credit or extension claim',
    sourceHashes: Object.fromEntries(['api/analyze-job.js', 'api/grounded-scan-advice.js', 'api/job-fit-profile-utils.js', 'api/skill-evidence.js', 'api/scan-prompt-budget.js', 'api/scan-evidence-options.js'].map(p =>
      [p, crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')])), results: [] };
  run.write(phase + '.json', report);
  ledger.closed = false; ledger.resumedFor = phase; run.write('budget-ledger.json', ledger);
  try {
    for (const request of requests) {
      const id = `${phase}-${request.customId}`;
      budget.reserve(run.ledger, id, request.body);
      run.write(id + '-request.json', request.body);
      const start = Date.now();
      let body;
      try {
        body = JSON.parse(await run.api('/responses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) }));
        run.write(id + '-response.json', body);
        budget.settle(run.ledger, id, request.body, body.usage, { phase, responseId: body.id });
      } catch (error) {
        // Keep the maximum reservation on any uncertain outcome; never retry.
        report.stoppedWithUnknownUsage = true;
        throw error;
      }
      const evaluation = evaluateProviderLine({ custom_id: request.customId, response: { status_code: 200, body } }, manifest, cases);
      report.results.push({ ...evaluation, elapsedMs: Date.now() - start });
      run.write(phase + '.json', report);
      console.log(JSON.stringify({ id: request.customId, accepted: evaluation.semanticValid,
        action: evaluation.actualAction, unsupportedPaths: evaluation.unsupportedClaimPaths,
        error: evaluation.evaluationError, elapsedMs: Date.now() - start }));
      const expectedAction = evaluation.caseIndex === 80 ? 'maybe' : evaluation.expected.action;
      if ((pilot || mapping || anchors) && (!evaluation.semanticValid || evaluation.unsupportedClaimPaths.length || evaluation.actualAction !== expectedAction)) {
        report.stoppedForQuality = true;
        report.qualityFailureId = request.customId;
        break;
      }
    }
  } finally {
    const final = run.read('budget-ledger.json'); final.closed = true; final.closedAt = new Date().toISOString();
    run.write('budget-ledger.json', final);
    report.completedAt = new Date().toISOString(); report.finalCumulativeUsd = budget.committed(final);
    report.phaseCostEstimateUsd = report.finalCumulativeUsd - report.initialCumulativeUsd;
    report.unknownUsage = Object.values(final.entries).filter(e => e.state !== 'settled').length;
    run.write(phase + '.json', report);
    console.log(JSON.stringify({ phaseCostEstimateUsd: report.phaseCostEstimateUsd,
      cumulativeUsd: report.finalCumulativeUsd, unknownUsage: report.unknownUsage }));
  }
}
