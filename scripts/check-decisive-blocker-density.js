#!/usr/bin/env node
'use strict';
// Offline density-policy regression. Saved positive structures and prospective
// negative expectations were frozen before the density exception was added.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const api = require('../api/analyze-job');
const { composeFixture, rawAnalysis } = require('./check-assessment-policy');
const root = path.resolve(__dirname, '..');
const fixturePath = path.join(__dirname, 'fixtures/decisive-blocker-density/cases.json');
const oraclePath = path.join(root, 'docs/launch/assessment-policy-vnext-oracles.json');
const runtimePath = path.join(root, 'api/analyze-job.js');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const fixtureBytes = fs.readFileSync(fixturePath);
assert.equal(sha(fixtureBytes), 'a622960e70faff39c5f9d683801c8f043b16c7bea61609286f9452cd967d0476', 'Frozen density fixture changed; review expectations explicitly');
const fixture = JSON.parse(fixtureBytes);
assert.equal(sha(fs.readFileSync(oraclePath)), fixture.oracleSha256, 'Independent oracle changed');
const oracle = JSON.parse(fs.readFileSync(oraclePath));
const runtimeSha256 = sha(fs.readFileSync(runtimePath));
const report = { schemaVersion: 1, frozenAt: fixture.frozenAt, fixtureSha256: sha(fixtureBytes), runtimeSha256,
  startedAt: new Date().toISOString(), providerCalls: 0, cases: 0, assertions: 0, failures: [], results: [] };
function check(condition, id, assertion, expected, actual) {
  report.assertions++;
  if (!condition) report.failures.push({ id, assertion, expected, actual });
}
function validate(structured, context) {
  try { api.validateStructuredScanSemantics(api.validateStructuredScanAnalysis(structured), context); return { valid: true, reasons: [] }; }
  catch (error) { return { valid: false, reasons: error.semanticReasons || [], paths: error.semanticPaths || [], message: error.message }; }
}
for (const base of fixture.positives) {
  const before = JSON.stringify(base), result = validate(base.structured, base.context);
  report.cases++;
  check(result.valid === base.expectedSemanticValid, base.id, 'complete_semantic_validation', true, result);
  check(base.structured.recommended_action === base.expectedAction && base.structured.application_roi.level === 'low', base.id, 'frozen_decisive_disqualifier', 'skip/low', `${base.structured.recommended_action}/${base.structured.application_roi.level}`);
  check(JSON.stringify(base) === before, base.id, 'validator_does_not_mutate_frozen_fixture', true, JSON.stringify(base) === before);
  report.results.push({ id: base.id, positive: true, result });
}
for (const control of fixture.negativeControls) for (const base of fixture.positives) {
  if (control.base && control.base !== base.id) continue;
  // Quick intentionally has no profile-evidence-count minimum, so this control
  // targets the paid tier whose original profile minimum must remain intact.
  if (control.mutation === 'low-profile-evidence' && base.context.scanType === 'quick') continue;
  let context = clone(base.context), structured = clone(base.structured);
  const id = `${control.id}/${base.context.scanType}`;
  switch (control.mutation) {
    case 'oracle-state': {
      const paired = oracle.pairedFixtures.find(item => item.id === control.oracleFixtureId);
      assert(paired && paired.expectedState === control.expectedState, 'Unknown-state control requires independent oracle');
      const composed = composeFixture(paired, context.scanType, api);
      context = composed.context;
      structured = rawAnalysis(context.scanType);
      structured.matched_skills = ['Excel reporting']; structured.missing_skills = []; structured.transferable_skills = [];
      structured.hard_blockers = [{ label: paired.requirement, evidence: paired.requirement, severity: 'high' }];
      structured.recommended_action = 'skip'; structured.application_roi.level = 'low';
      const prompt = JSON.parse(api.buildProviderPrompt(composed.input, api.preparePromptInput(composed.input)));
      const states = prompt.requirementChecks.checks.map(item => item.status);
      check(states.includes(control.expectedState) && !states.includes('unmet'), id, 'independent_unresolved_state', control.expectedState, states);
      break;
    }
    case 'invented-blocker': structured.hard_blockers = [{ label: 'Mandatory nuclear reactor licence not held', evidence: 'A nuclear reactor licence is required.', severity: 'high' }]; break;
    case 'positive-action': structured.recommended_action = 'strong_apply'; break;
    case 'high-roi': structured.application_roi.level = 'high'; break;
    case 'no-skill-signals': structured.matched_skills = []; structured.missing_skills = []; structured.transferable_skills = []; break;
    case 'no-high-blocker': structured.hard_blockers = structured.hard_blockers.map(item => ({ ...item, severity: 'medium' })); break;
    case 'no-profile': context.profilePresent = false; break;
    case 'low-job-evidence':
      for (const key of ['education', 'experience', 'skills']) structured[`${key}_match_evidence`].job_evidence = [];
      for (const key of Object.keys(structured.strategic_insights)) structured.strategic_insights[key] = [];
      break;
    case 'low-profile-evidence': for (const key of ['education', 'experience', 'skills']) structured[`${key}_match_evidence`].profile_evidence = []; break;
    case 'low-quotes': structured.evidence_quotes_from_job = []; break;
    case 'missing-deep-sections': for (const key of Object.keys(structured.strategic_insights)) structured.strategic_insights[key] = []; break;
    default: throw Error(`Unknown frozen control: ${control.mutation}`);
  }
  const result = validate(structured, context);
  report.cases++;
  check(!result.valid, id, 'must_reject', false, result.valid);
  check(result.reasons.includes(control.requiredReason), id, 'specific_gate_remains_active', control.requiredReason, result.reasons);
  report.results.push({ id, positive: false, requiredReason: control.requiredReason, result });
}
check(sha(fs.readFileSync(runtimePath)) === runtimeSha256, 'provenance', 'runtime_stable', runtimeSha256, sha(fs.readFileSync(runtimePath)));
report.completedAt = new Date().toISOString();
report.passed = report.failures.length === 0;
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
  for (const failure of report.failures) console.error(`FAIL ${failure.id} ${failure.assertion}: ${JSON.stringify(failure.actual)}`);
  console.log(`${report.passed ? 'PASS' : 'FAIL'} decisive blocker density: ${report.cases} cases, ${report.assertions} assertions, ${report.failures.length} failures; 0 provider calls. Runtime ${runtimeSha256}`);
}
if (!report.passed) process.exitCode = 1;
