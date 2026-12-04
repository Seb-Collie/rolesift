"use strict";
const assert = require('node:assert/strict');
const { materialMandatoryRequirements, validateStructuredScanAnalysis, repairStructuredScanSemantics,
  validateStructuredScanSemantics, buildLegacyAnalysisFromStructuredScanAnalysis } = require('../api/analyze-job');
const { validStructuredScanAnalysis, strategicInsightsForScan } = require('./structured-scan-fixtures');

const jobBase = 'Graduate programme. Analyse product usage. Communicate insight to stakeholders. Excel. Willingness to learn SQL. Graduate development programme. Graduate analyst role with clear development programme.';
const profileBase = 'University analytics project. Customer-facing internship with basic CRM reporting. Presentation experience. Excel reporting. Stakeholder communication. Customer research.';
function scan(requirement, degree, { otherRequirement = '', staleBlocker = false, compoundBlocker = false, quotedDegree = degree } = {}) {
  const context = { jobDescription: `${jobBase} ${requirement} ${otherRequirement}`, profileEvidenceText: `${degree}. ${profileBase}`,
    profilePresent: true, scanType: 'quick' };
  const input = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    education_match_evidence: { status: 'strong', summary: quotedDegree, profile_evidence: quotedDegree.split('; '), job_evidence: [requirement] },
    strategic_insights: strategicInsightsForScan('quick'),
    hard_blockers: staleBlocker ? [{ label: requirement, evidence: requirement, severity: 'high' }] :
      compoundBlocker ? [{ label: 'Degree and certification required', evidence: `${requirement} ${otherRequirement}`, severity: 'high' }] : []
  }));
  if (quotedDegree !== degree) assert.throws(() => validateStructuredScanSemantics(input, context), error =>
    error.semanticReasons?.includes('MANDATORY_REQUIREMENT_OMITTED'), 'a selective excerpt cannot hide qualification status');
  const repaired = repairStructuredScanSemantics(input, context);
  validateStructuredScanSemantics(repaired, context);
  return { repaired, verdict: buildLegacyAnalysisFromStructuredScanAnalysis(repaired, context).overallVerdict };
}
for (const requirement of ['A degree is required.', 'A degree in any subject is required.', 'Essential: a degree in any discipline.']) {
  assert.equal(materialMandatoryRequirements(requirement).length, 1, requirement);
  for (const evidence of ['Final-year BA Geography student', 'Studying for a BSc in Geography', 'BA Geography expected 2027']) {
    for (const staleBlocker of [false, true]) {
      const { repaired, verdict } = scan(requirement, evidence, { staleBlocker });
      assert.equal(verdict, 'maybe', `${requirement} / ${evidence}`);
      assert.equal(repaired.education_match_evidence.status, 'unknown');
      assert(repaired.hard_blockers.some(r => r.severity === 'medium' && /confirmation/.test(r.label)));
      assert(!repaired.hard_blockers.some(r => r.severity === 'high'));
      assert(repaired.uncertainty_flags.some(x => /completion.*timing/.test(x)));
    }
  }
  for (const evidence of ['BA Geography graduate', 'Completed BSc in Geography', "Bachelor's degree in Geography"]) {
    assert(!scan(requirement, evidence).repaired.hard_blockers.some(r => /degree/i.test(r.evidence)));
    assert(!scan(requirement, evidence, { staleBlocker: true }).repaired.hard_blockers.some(r => /degree/i.test(r.evidence)));
  }
  // Prospective policy: a non-exhaustive qualification list does not prove no other award.
  for (const evidence of ['Level 3 diploma in Geography', 'BA Geography [planned]', 'BSc Geography failed', 'BSc Geography withdrawn']) {
    assert.equal(scan(requirement, evidence).verdict, 'maybe', evidence);
  }
}
assert.equal(scan('A degree is required.', 'No degree').verdict, 'skip', 'An explicit absence remains disqualifying');
for (const requirement of ['A completed degree is required.', 'Applicants must already hold a degree.', 'A degree is required before applying.']) {
  assert.equal(scan(requirement, 'Final-year BA Geography student').verdict, 'skip', requirement);
  assert(!scan(requirement, 'Completed BA Geography').repaired.hard_blockers.length, requirement);
}
assert.equal(scan("A master's degree in Geography is required.", 'Completed BA Geography').verdict, 'maybe');
assert.equal(scan("A bachelor's degree in Economics is required.", 'Final-year BA Geography student').verdict, 'maybe');
assert.equal(scan('A degree is required.', 'Final-year BA Geography student', { otherRequirement: 'Kubernetes certification is required.' }).verdict, 'maybe');
assert.equal(scan('A degree is required.', 'Final-year BA Geography student. No Kubernetes certification', { otherRequirement: 'Kubernetes certification is required.' }).verdict, 'skip');
assert.equal(scan('A degree is required.', 'BA Geography graduate. BA Geography [not attained]').verdict, 'maybe');
assert.equal(scan('A degree is required.', 'BA Geography graduate. Final-year BA Geography student').verdict, 'maybe');
assert(!scan('A degree is required.', 'Completed BA Geography. MSc Chemistry [in progress]').repaired.hard_blockers.length);
assert.equal(scan('A degree is required.', 'BA Geography. No BA Geography degree').verdict, 'maybe');
assert.equal(scan('A degree or three years of software experience is required.', 'Final-year BA Geography student').verdict, 'maybe');
assert.equal(scan('A degree or three years of software experience is required.', 'Final-year BA Geography student', {
  otherRequirement: 'Three years of software experience is required.'
}).verdict, 'maybe');
assert.equal(scan('A degree or three years of software experience is required.', 'Final-year BA Geography student. One year of software experience in total', {
  otherRequirement: 'Three years of software experience is required.'
}).verdict, 'skip');
assert.equal(materialMandatoryRequirements('A degree is not required.').length, 0);
for (const evidence of ['Final-year BA Geography student', 'Completed BA Geography']) {
  const { repaired, verdict } = scan('A degree is required.', evidence, {
    otherRequirement: 'Kubernetes certification is required.', compoundBlocker: true
  });
  assert.equal(verdict, 'maybe');
  assert(repaired.hard_blockers.some(r => r.severity === 'medium' && /Kubernetes/.test(r.evidence)));
  assert(!repaired.hard_blockers.some(r => r.severity === 'high'));
  assert.equal(scan('A degree is required.', `${evidence}. No Kubernetes certification`, { otherRequirement: 'Kubernetes certification is required.', compoundBlocker: true }).verdict, 'skip');
}
assert.equal(scan('A degree is required.', 'Final-year BA Geography student', { quotedDegree: 'BA Geography' }).verdict, 'maybe');
assert.equal(scan('A completed degree is required.', 'BA Geography [not attained]', { quotedDegree: 'BA Geography' }).verdict, 'maybe');
for (const evidence of ['Undergraduate degree in Geography', 'BSc Geography with a final-year project']) {
  assert(!scan('A degree is required.', evidence).repaired.hard_blockers.length);
}
for (const evidence of ['Scrum Master', 'BA experience', 'Master data analyst', 'Business analyst (BA)']) {
  assert.equal(scan('A degree is required.', evidence).verdict, 'maybe', evidence);
}
const futureYear = new Date().getUTCFullYear() + 2;
assert.equal(scan('A degree is required.', `BA Geography (2025–${futureYear})`).verdict, 'maybe');
assert.equal(scan('A completed degree is required.', `BA Geography (${futureYear})`).verdict, 'skip');
console.log('PASS degree eligibility: non-exhaustive awards, completed/pending timing, explicit negatives, alternatives, conflicting status, selective quotes and independent blockers');

// Completion, current study and year of study are separate eligibility routes.
for (const [requirement, evidence, expected] of [
  ['An undergraduate degree is required.', 'Completed BSc Physics', 'supported'],
  ['An undergraduate degree is required.', 'First-year Sociology undergraduate', 'pending'],
  ['A final-year undergraduate degree is required.', 'Final-year Sociology undergraduate', 'supported'],
  ['A final-year undergraduate degree is required.', 'First-year Sociology undergraduate', 'unmet'],
  ['A final-year undergraduate degree is required.', 'Completed BSc Sociology', 'unknown'],
  ['A final-year undergraduate degree is required.', 'Final-year Sociology undergraduate [planned]', 'unknown'],
  ['A final-year undergraduate degree is required.', 'Final-year Sociology undergraduate; No longer enrolled at university.', 'unmet'],
  ['Currently enrolled in an undergraduate degree is required.', 'Completed BSc Sociology', 'unknown'],
  ['Currently enrolled in an undergraduate degree is required.', 'Final-year Sociology undergraduate', 'supported'],
  ['A completed undergraduate degree is required.', 'Final-year Sociology undergraduate', 'unmet']
]) {
  const input = { jobDescription: `${jobBase} ${requirement}`, jobFitProfile: { education_summary: [evidence] }, scanType: 'full' };
  const { buildProviderPrompt } = require('../api/analyze-job');
  const result = JSON.parse(buildProviderPrompt(input, input)).requirementChecks.checks;
  assert.equal(result.find(x => x.kind === 'education').status, expected, `${requirement} / ${evidence}`);
}
const mixed = materialMandatoryRequirements('Essential: a completed or final-year undergraduate degree and clear report writing.');
assert.equal(mixed.filter(x => x.kind === 'education').length, 2);
assert.equal(mixed.find(x => /report writing/.test(x.text)).kind, 'skills');
assert.equal(new Set(mixed.filter(x => x.kind === 'education').map(x => x.alternativeGroup)).size, 1);
console.log('PASS generic undergraduate rank, explicit final-year/enrolment eligibility and independent report-writing requirement');
