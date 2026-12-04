'use strict';
const assert = require('node:assert/strict');
const api = require('../api/analyze-job');
const { CURRENT_ADVICE_FORMS, renderGroundedAdvice } = require('../api/grounded-scan-advice');
const { validStructuredScanAnalysis } = require('./structured-scan-fixtures');
const timingForms = [['screening_risks', CURRENT_ADVICE_FORMS.screening_risks[1]], ['positioning_priorities', CURRENT_ADVICE_FORMS.positioning_priorities[1]], ['recruiter_questions', CURRENT_ADVICE_FORMS.recruiter_questions[0]]];
const scenarios = [
 ['A degree is required.', 'Final-year BSc Sociology student.', true],
 ['A degree is required.', 'Completed BSc Sociology.', false],
 ['A completed or final-year undergraduate degree is required.', 'Final-year Sociology undergraduate.', false],
 ['Currently enrolled in a Mechanical Engineering degree is required.', 'Completed Mechanical Engineering BEng last year. No longer enrolled at university.', false],
 ['A completed degree is required.', 'Final-year BSc Sociology student.', false],
 ['SQL proficiency is required.', 'University analytics project.', false],
 ['A degree is required.', '', false]
];
for (const [jobDescription, profileEvidenceText, pending] of scenarios) {
 const context = { jobDescription, profileEvidenceText, profilePresent: Boolean(profileEvidenceText), scanType: 'deep' };
 const input = { jobDescription, cvText: profileEvidenceText, scanType: 'deep' };
 const schema = api.buildOpenAIRequestBody(input, '{}').text.format.schema.properties.strategic_insights.properties;
 for (const [field, form] of timingForms) {
  const rendered = renderGroundedAdvice(field, form, [jobDescription], []);
  assert.equal(api.groundedStrategicAdviceSupported(field, rendered, [jobDescription], [], context), pending, `${field}: ${jobDescription} / ${profileEvidenceText}`);
  assert.equal(schema[field].items.anyOf.some(branch => branch.properties.insight.enum.includes(form)), pending, 'Provider schema must agree with eligibility state');
  if (!pending) assert(!api.structuredNarrativeEntrySupported({ field, value: rendered, jobEvidence: [jobDescription], evidence: [jobDescription, profileEvidenceText] }, context), 'Generic evidence overlap must not bypass eligibility checks');
 }
}
const context = { jobDescription: 'A degree in Geography is required. A completed or final-year Sociology degree is required.', profileEvidenceText: 'Final-year BSc Geography student. Final-year BSc Sociology student.', profilePresent: true, scanType: 'deep' };
const mixedChecks = JSON.parse(api.buildProviderPrompt({ ...context, cvText: context.profileEvidenceText }, { ...context, cvText: context.profileEvidenceText })).requirementChecks.checks;
assert(mixedChecks.some(check => /Geography/.test(check.requirement) && check.status === 'pending'));
assert(mixedChecks.some(check => /Sociology/.test(check.requirement) && check.status === 'supported'));
const bad = renderGroundedAdvice('screening_risks', timingForms[0][1], ['A completed or final-year Sociology degree is required.'], []);
assert(!api.groundedStrategicAdviceSupported('screening_risks', bad, ['A completed or final-year Sociology degree is required.'], [], context), 'An unrelated pending award must not reopen a satisfied alternative');
const question = renderGroundedAdvice('recruiter_questions', timingForms[2][1], ['A completed or final-year Sociology degree is required.'], []);
const scan = api.validateStructuredScanAnalysis(validStructuredScanAnalysis({ strategic_insights: { screening_risks: [{ insight: bad, job_evidence: ['A completed or final-year Sociology degree is required.'], profile_evidence: [] }], cv_emphasis: [], hidden_role_reality: [], positioning_priorities: [], recruiter_questions: [question] } }));
const repaired = api.repairStructuredScanSemantics(scan, context);
assert.equal(repaired.strategic_insights.screening_risks.length, 0);
assert.equal(repaired.strategic_insights.recruiter_questions.length, 0);
console.log('PASS degree-timing advice: pending-only schema, satisfied alternatives, excluded graduates, unrelated awards and fallback-bypass prevention');
for (const [field, form] of [['screening_risks', CURRENT_ADVICE_FORMS.screening_risks[0]], ['positioning_priorities', CURRENT_ADVICE_FORMS.positioning_priorities[0]]]) {
 for (const [profileEvidenceText, unresolved] of [['SQL proficiency', false], ['No SQL experience', true]]) {
  const context = { jobDescription: 'SQL proficiency is required.', profileEvidenceText, profilePresent: true, scanType: 'deep' };
  const value = renderGroundedAdvice(field, form, [context.jobDescription], []);
  assert.equal(api.groundedStrategicAdviceSupported(field, value, [context.jobDescription], [], context), unresolved);
  const schema = api.buildOpenAIRequestBody({ ...context, cvText: profileEvidenceText }, '{}').text.format.schema.properties.strategic_insights.properties;
  assert.equal(schema[field].items.anyOf.some(branch => branch.properties.insight.enum.includes(form)), unresolved);
 }
 const value = renderGroundedAdvice(field, form, ['A completed or final-year Sociology degree is required.'], []);
 assert(!api.structuredNarrativeEntrySupported({ field, value, evidence: [context.jobDescription], jobEvidence: [context.jobDescription] }, context));
}
console.log('PASS generic eligibility-resolution advice cannot reopen a supported criterion');
for (const [field, form] of [['screening_risks', CURRENT_ADVICE_FORMS.screening_risks[3]], ['positioning_priorities', CURRENT_ADVICE_FORMS.positioning_priorities[3]]]) {
 const job = 'Currently enrolled in a Mechanical Engineering degree with a compulsory placement year is required.';
 const context = { jobDescription: job, profileEvidenceText: 'Completed Mechanical Engineering BEng last year.', profilePresent: true, scanType: 'deep' };
 const value = renderGroundedAdvice(field, form, [job], []);
 assert(!api.structuredNarrativeEntrySupported({ field, value, evidence: [job], jobEvidence: [job] }, context), 'Bounded advice must not fall back to loose lexical matching');
 const schema = api.buildOpenAIRequestBody({ ...context, cvText: context.profileEvidenceText }, '{}').text.format.schema.properties.strategic_insights.properties;
 assert(!schema[field].items.anyOf.some(branch => branch.properties.insight.enum.includes(form)), 'No optional template without an optional criterion');
}
console.log('PASS mandatory criteria cannot acquire optional advice through schema or fallback validation');
for (const [field, form] of [['screening_risks', CURRENT_ADVICE_FORMS.screening_risks[2]], ['positioning_priorities', CURRENT_ADVICE_FORMS.positioning_priorities[2]]]) {
 const job = 'Tableau proficiency is required.';
 const context = { jobDescription: job, profileEvidenceText: 'Relevant project experience across four assessed projects.', profilePresent: true, scanType: 'deep' };
 const value = renderGroundedAdvice(field, form, [job], [context.profileEvidenceText]);
 assert(!api.structuredNarrativeEntrySupported({ field, value, evidence: [job, context.profileEvidenceText], jobEvidence: [job], profileEvidence: [context.profileEvidenceText] }, context));
 const positive = { ...context, profileEvidenceText: 'Tableau proficiency from four assessed projects.' };
 const supported = renderGroundedAdvice(field, form, [job], [positive.profileEvidenceText]);
 assert(api.groundedStrategicAdviceSupported(field, supported, [job], [positive.profileEvidenceText], positive));
}
console.log('PASS generic project evidence cannot become proof of an unmet named-tool requirement');
const eligibilityFirst = api.validateStructuredScanAnalysis(validStructuredScanAnalysis({ hard_blockers: [{ label: 'Confirmed Tableau proficiency shortfall', evidence: 'Tableau proficiency is required.', severity: 'high' }], strategic_insights: { screening_risks: [{ insight: CURRENT_ADVICE_FORMS.screening_risks[0], job_evidence: ['Tableau proficiency is required.'], profile_evidence: [] }], cv_emphasis: [], hidden_role_reality: [], positioning_priorities: [{ insight: CURRENT_ADVICE_FORMS.positioning_priorities[2], job_evidence: ['Graduate Data Analyst'], profile_evidence: ['Relevant project experience'] }], recruiter_questions: [] } }));
const view = api.buildLegacyAnalysisFromStructuredScanAnalysis(eligibilityFirst, { scanType: 'deep' });
assert.equal(view.overallVerdict, 'skip');
for (const first of [view.application_strategy.steps[0], view.pro_strategy.recruiter_priorities[0], view.pro_strategy.tailoring_priority_heatmap[0].area, view.pro_strategy.application_strategy.positioning_angle]) {
 assert.match(first, /^Before tailoring, confirm/);
}
console.log('PASS every strategy surface puts validated screening eligibility before CV positioning');
