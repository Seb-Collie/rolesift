'use strict';
const assert = require('node:assert/strict');
const fixture = require('./fixtures/scanner-analysis/sparse-profile-deep.json');
const api = require('../api/analyze-job');
const context = { jobDescription: fixture.jobDescription, profileEvidenceText: fixture.profileEvidenceText, profilePresent: true, scanType: 'deep' };
const scan = api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(fixture.raw), context);
assert.equal(api.structuredEvidenceDensity(scan).skillSignals, 3);
assert.equal(api.validateStructuredScanSemantics(scan, context), scan);
const shown = api.buildLegacyAnalysisFromStructuredScanAnalysis(scan, { scanType: 'deep' });
assert.equal(shown.overallVerdict, 'skip');
assert(scan.hard_blockers.some(risk => /SQL/.test(risk.evidence)));
assert(scan.transferable_skills.includes('accurate data entry'));
assert(!scan.matched_skills.some(value => /SQL/i.test(value)));
assert.deepEqual(scan.missing_skills, ['SQL query writing']);
const invalid = (mutate, reason) => {
  const candidate = structuredClone(scan); mutate(candidate);
  assert.throws(() => api.validateStructuredScanSemantics(candidate, context), error => error.semanticReasons?.includes(reason));
};
// v16: this frozen SQL-negative case has a proved decisive blocker. Two skills
// suffice; empty signals and every other source/tier floor still fail closed.
const decisiveSparse = structuredClone(scan); decisiveSparse.transferable_skills.pop();
assert.equal(api.validateStructuredScanSemantics(decisiveSparse, context), decisiveSparse);
invalid(candidate => { candidate.matched_skills = []; candidate.missing_skills = []; candidate.transferable_skills = []; }, 'INSUFFICIENT_EVIDENCE_DENSITY');
invalid(candidate => { candidate.strategic_insights.hidden_role_reality = []; }, 'MISSING_DEEP_TIER_INSIGHTS');
invalid(candidate => { candidate.strategic_insights.recruiter_questions = []; }, 'MISSING_DEEP_TIER_INSIGHTS');
invalid(candidate => { candidate.strategic_insights.positioning_priorities = []; }, 'MISSING_DEEP_TIER_INSIGHTS');
invalid(candidate => { candidate.evidence_quotes_from_job = candidate.evidence_quotes_from_job.slice(0, 2); }, 'INSUFFICIENT_EVIDENCE_DENSITY');
invalid(candidate => { candidate.recommended_action = 'strong_apply'; }, 'ACTION_BLOCKER_CONTRADICTION');
assert.throws(() => api.validateStructuredScanSemantics({ ...scan, transferable_skills: ['Google employment', 'NASA engineering'] }, context));
const input = { ...context, cvText: fixture.profileEvidenceText };
const prompt = JSON.parse(api.buildProviderPrompt(input, input));
assert.deepEqual({ skills: prompt.evidenceMinimums.skillSignals, job: prompt.evidenceMinimums.jobEvidence, profile: prompt.evidenceMinimums.profileEvidence, quotes: prompt.evidenceMinimums.quotes }, { skills: 3, job: 4, profile: 3, quotes: 3 });
console.log('PASS three truthful skills support Deep strategy; missing sections, inadequate sources, fabricated evidence and unsafe Apply remain rejected');

for (const severity of ['low', 'medium', 'high']) {
  const raw = structuredClone(fixture.raw); raw.hard_blockers[0].severity = severity;
  const reconciled = api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(raw), context);
  assert.equal(reconciled.hard_blockers.length, 1, 'Do not duplicate the existing mandatory blocker');
  assert.equal(reconciled.hard_blockers[0].severity, 'high');
  assert.equal(api.validateStructuredScanSemantics(reconciled, context), reconciled);
  assert.equal(api.buildLegacyAnalysisFromStructuredScanAnalysis(reconciled, { scanType: 'deep' }).overallVerdict, 'skip');
}
console.log('PASS unresolved mandatory blockers receive high severity even when the provider labels them low/medium');
