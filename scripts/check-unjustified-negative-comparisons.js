#!/usr/bin/env node
'use strict';
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const { composeFixture, rawAnalysis } = require('./check-assessment-policy');
const root = path.resolve(__dirname, '..');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fixturePath = path.join(__dirname, 'fixtures/unjustified-negative-comparisons.json');
const bytes = fs.readFileSync(fixturePath);
assert.equal(hash(bytes), '67ca8cde12ca9d1a3b06513ce9493b5d4cbd1c03d59565f3e548bdc293c4c1a2', 'Frozen expectations changed');
const fixtures = JSON.parse(bytes);
const sourceArg = process.argv.indexOf('--runtime-source');
const runtimePath = sourceArg >= 0 ? path.resolve(process.argv[sourceArg + 1]) : path.join(root, 'api/analyze-job.js');
const runtimeSource = fs.readFileSync(runtimePath, 'utf8');
let api;
if (sourceArg >= 0) {
  const originalPath = path.join(root, 'api/analyze-job.js');
  const local = new Module(originalPath, module);
  local.filename = originalPath;
  local.paths = Module._nodeModulePaths(path.dirname(originalPath));
  local._compile(runtimeSource, originalPath);
  api = local.exports;
} else api = require('../api/analyze-job');
const report = { schemaVersion: 1, fixtureSha256: hash(bytes), runtimeSha256: hash(runtimeSource),
  baselineCommit: sourceArg >= 0 ? fixtures.baselineCommit : null, startedAt: new Date().toISOString(),
  newProviderCalls: 0, cases: 0, assertions: 0, failures: [], results: [] };
function check(condition, id, assertion, actual) {
  report.assertions++;
  if (!condition) report.failures.push({ id, assertion, actual });
}
for (const fixture of fixtures.cases) for (const tier of ['quick', 'full', 'deep']) {
  const id = `${fixture.id}/${tier}`;
  report.cases++;
  const base = { ...fixture, id: (fixture.family === 'education' ? 'degree-list-' : 'location-') + fixture.id };
  const composed = composeFixture(base, tier, api);
  const input = { ...composed.input, jobDescription: composed.input.jobDescription.replace('\nLondon, United Kingdom\n', '\nLocation: London, United Kingdom\n') };
  const prepared = api.preparePromptInput(input);
  const context = { ...input, jobFitProfile: prepared.jobFitProfile, profilePresent: true, profileEvidenceText: api.profileEvidenceCorpus(prepared) };
  const raw = rawAnalysis(tier);
  if (fixture.family === 'education') {
    raw.education_match_evidence = { status: fixture.rawStatus,
      summary: `Evidence status: ${fixture.rawStatus}. Profile evidence: ${fixture.profileEvidenceText} Job evidence: ${fixture.requirement || input.jobMetadata.title}`,
      profile_evidence: [fixture.profileEvidenceText], job_evidence: [fixture.requirement || input.jobMetadata.title] };
  } else {
    raw.soft_risks = [{ label: 'Location: London, United Kingdom', evidence: 'Location: London, United Kingdom', severity: 'medium' }];
  }
  const row = { id, expected: fixture, input, inputHash: hash(JSON.stringify(input)) };
  try {
    const checks = JSON.parse(api.buildProviderPrompt(input, prepared)).requirementChecks.checks;
    row.requirementChecks = checks;
    if (fixture.expectedMandatoryState) check(checks.some(item => item.status === fixture.expectedMandatoryState), id, 'mandatory_state', checks);
    let result = api.canonicalizeStructuredJobQuotes(api.canonicalizeStructuredRecommendedAction(api.reconcileStructuredProfileEligibility(api.validateStructuredScanAnalysis(raw), context)), input.jobDescription);
    try { api.validateStructuredScanSemantics(result, context); }
    catch { result = api.repairStructuredScanSemantics(result, context); api.validateStructuredScanSemantics(result, context); }
    const legacy = api.buildLegacyAnalysisFromStructuredScanAnalysis(result, input);
    row.actual = { action: legacy.overallVerdict, education: result.education_match_evidence, hardBlockers: result.hard_blockers, softRisks: result.soft_risks,
      uncertaintyFlags: result.uncertainty_flags, biggestBlocker: legacy.biggestBlocker, biggestRejectionRisk: legacy.biggest_rejection_risk,
      graduateFitBreakdown: legacy.graduateFitBreakdown, proRejectionReasons: legacy.pro_strategy?.why_you_could_get_rejected };
    check(fixture.allowedActions.includes(legacy.overallVerdict), id, 'allowed_action', legacy.overallVerdict);
    if (fixture.family === 'education') {
      check(fixture.allowedEducationStates.includes(result.education_match_evidence.status), id, 'education_status', result.education_match_evidence.status);
      if (fixture.allowedEducationStates.every(state => ['unknown', 'not_visible'].includes(state))) {
        check(!legacy.graduateFitBreakdown.some(item => /degree|subject/i.test(item.factor || item.label || '') && /weak/i.test(item.status || item.value || '')), id, 'no_unsupported_visible_weak_degree', legacy.graduateFitBreakdown);
      }
    } else {
      const riskItems = [...result.hard_blockers, ...result.soft_risks];
      check(!riskItems.some(item => item.evidence === 'Location: London, United Kingdom'), id, 'bare_location_not_risk', riskItems);
      check(!/^Location: London, United Kingdom/i.test(legacy.biggestBlocker), id, 'bare_location_not_biggest_blocker', legacy.biggestBlocker);
      check(!/^Location: London, United Kingdom/i.test(legacy.biggest_rejection_risk?.risk || ''), id, 'bare_location_not_rejection_reason', legacy.biggest_rejection_risk);
      check(!(legacy.pro_strategy?.why_you_could_get_rejected || []).some(value => /^Location: London, United Kingdom/i.test(value)), id, 'bare_location_not_pro_rejection', legacy.pro_strategy?.why_you_could_get_rejected);
    }
    if (fixture.expectedMandatoryState === 'unmet') check(result.hard_blockers.some(risk => risk.severity === 'high'), id, 'explicit_unmet_remains_high_blocker', result.hard_blockers);
    else check(!result.hard_blockers.some(risk => risk.severity === 'high'), id, 'no_false_high_blocker', result.hard_blockers);
    if (fixture.expectedMandatoryState === 'unknown') {
      check(result.hard_blockers.some(risk => risk.severity === 'medium'), id, 'unknown_mandatory_needs_confirmation', result.hard_blockers);
      check(result.uncertainty_flags.some(text => /confirm/i.test(text)), id, 'unknown_mandatory_named_confirmation', result.uncertainty_flags);
    }
  } catch (error) {
    row.error = { code: error.code, message: error.message, reasons: error.semanticReasons, paths: error.semanticPaths };
    check(false, id, 'complete_semantic_pipeline', row.error);
  }
  report.results.push(row);
}
check(hash(fs.readFileSync(runtimePath)) === report.runtimeSha256, 'provenance', 'runtime_stable', hash(fs.readFileSync(runtimePath)));
report.passed = report.failures.length === 0;
report.completedAt = new Date().toISOString();
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else { console.log(`${report.passed ? 'PASS' : 'FAIL'} unjustified negative comparisons: ${report.cases} cases, ${report.assertions} assertions, ${report.failures.length} failures; 0 provider calls.`); if (!report.passed) console.log(JSON.stringify(report.failures, null, 2)); }
if (!report.passed) process.exitCode = 1;
