"use strict";
const assert = require('node:assert/strict');
const { jobEvidenceSources, derivedRequirementRiskSources, validateStructuredScanAnalysis,
  repairStructuredScanSemantics, validateStructuredScanSemantics } = require('../api/analyze-job');
const { validStructuredScanAnalysis, strategicInsightsForScan } = require('./structured-scan-fixtures');

const job = 'Graduate programme. Analyse product usage. Communicate insight to stakeholders. Excel reporting. Willingness to learn SQL.';
const profile = 'University analytics project. Customer-facing internship with basic CRM reporting. Presentation experience. Excel reporting. Stakeholder communication. Customer research.';
const context = { jobDescription: job + ' Tableau proficiency is required.', profileEvidenceText: profile, profilePresent: true, scanType: 'quick' };
const fixture = () => validateStructuredScanAnalysis(validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan('quick') }));
const repaired = repairStructuredScanSemantics(fixture(), context);
validateStructuredScanSemantics(repaired, context);
const risk = repaired.hard_blockers.find(r => /Tableau/.test(r.evidence));
assert(risk);
assert.deepEqual(derivedRequirementRiskSources(risk, context), ['Tableau proficiency is required.']);
assert.deepEqual(Object.keys(risk).sort(), ['evidence', 'label', 'severity']);
assert.equal(derivedRequirementRiskSources(JSON.parse(JSON.stringify(risk)), context), null, 'serialized/model-created claims cannot forge provenance');
assert.equal(derivedRequirementRiskSources(risk, { ...context, profileEvidenceText: 'Tableau proficiency' }), null);
assert.equal(derivedRequirementRiskSources(risk, { ...context, jobDescription: job }), null);
assert.equal(derivedRequirementRiskSources(risk, { ...context, jobMetadata: { location: 'France' } }), null);
assert.equal(derivedRequirementRiskSources(risk, { ...context, jobFitProfile: { work_authorisation: 'United Kingdom' } }), null);
const oldLabel = risk.label; risk.label += ' and ten years at Google';
assert.equal(derivedRequirementRiskSources(risk, context), null, 'mutation invalidates provenance');
risk.label = oldLabel;
assert(derivedRequirementRiskSources(risk, context));

const alternativeContext = { ...context, jobDescription: job + ' SQL or Python proficiency is required.' };
const alternate = repairStructuredScanSemantics(fixture(), alternativeContext);
const alternativeRisk = alternate.hard_blockers.find(r => /^Either/.test(r.evidence));
assert(alternativeRisk);
assert(derivedRequirementRiskSources(alternativeRisk, alternativeContext)?.length);
assert(jobEvidenceSources(alternativeRisk.evidence, alternativeContext));
assert.equal(jobEvidenceSources(alternativeRisk.evidence.replace('Python', 'Kubernetes'), alternativeContext), null);

for (const paraphrase of ['Excel reporting and SQL', 'Graduate development programme', 'Inference: the graduate programme is competitive']) {
  assert.equal(jobEvidenceSources(paraphrase, context), null, paraphrase);
}
assert(jobEvidenceSources('  ANALYSE   PRODUCT USAGE ', context));
assert(jobEvidenceSources('Example Company', { ...context, jobMetadata: { company: 'Example Company' } }));
assert.equal(jobEvidenceSources('Analyst Example Company', { ...context, jobMetadata: { title: 'Analyst', company: 'Example Company' } }), null);
const mutableContext = { jobDescription: 'SQL or Python proficiency is required.' };
assert(jobEvidenceSources(alternativeRisk.evidence, mutableContext));
mutableContext.jobDescription = 'Python is optional.';
assert.equal(jobEvidenceSources(alternativeRisk.evidence, mutableContext), null, 'derived-source cache must follow its input');

for (const field of ['seniority_risk', 'competition_risk']) {
  const unquoted = fixture();
  unquoted[field] = { level: 'medium', summary: 'Graduate programme', evidence: 'Graduate development programme' };
  assert.throws(() => validateStructuredScanSemantics(unquoted, context), error => error.semanticPaths?.includes(`${field}.evidence`));
  const fixed = repairStructuredScanSemantics(unquoted, context);
  assert.equal(fixed[field].level, 'unknown'); assert.equal(fixed[field].evidence, '');
  validateStructuredScanSemantics(fixed, context);
}
const unquotedMatch = fixture();
unquotedMatch.experience_match_evidence.job_evidence.push('Excel reporting and SQL');
assert.throws(() => validateStructuredScanSemantics(unquotedMatch, context), error => error.semanticPaths?.some(path => path.startsWith('experience_match_evidence.job_evidence')));
assert(!repairStructuredScanSemantics(unquotedMatch, context).experience_match_evidence.job_evidence.includes('Excel reporting and SQL'));
// Evidence is a literal excerpt, not display prose: shortening must not insert
// an ellipsis that the source never contained or stop halfway through a word.
const longQuote = 'This graduate data analyst role supports customer and operational decisions through careful analysis, clear documentation, and collaboration with product and commercial teams.';
const longInput = validStructuredScanAnalysis({
  experience_match_evidence: { ...validStructuredScanAnalysis().experience_match_evidence, job_evidence: [longQuote], profile_evidence: [longQuote] },
  seniority_risk: { level: 'low', summary: 'Graduate programme', evidence: longQuote.repeat(2) }
});
const shortened = validateStructuredScanAnalysis(longInput);
for (const [source, excerpt, limit] of [
  [longQuote, shortened.experience_match_evidence.job_evidence[0], 140],
  [longQuote, shortened.experience_match_evidence.profile_evidence[0], 140],
  [longQuote.repeat(2), shortened.seniority_risk.evidence, 220]
]) {
  assert(source.startsWith(excerpt)); assert(excerpt.length <= limit); assert(!excerpt.endsWith('...'));
  assert.equal(source[excerpt.length], ' ');
}
assert(jobEvidenceSources(shortened.experience_match_evidence.job_evidence[0], { jobDescription: longQuote }));
const prunedContext = { ...context, jobDescription: context.jobDescription + ' Formal mentoring. Early responsibility.' };
const dependentRoi = fixture();
dependentRoi.experience_match_evidence.job_evidence.push('Formal mentoring and early responsibility');
dependentRoi.application_roi.reasoning = 'Inference: Formal mentoring and early responsibility.';
const repairedRoi = repairStructuredScanSemantics(dependentRoi, prunedContext);
assert.notEqual(repairedRoi.application_roi.reasoning, dependentRoi.application_roi.reasoning, 'ROI cannot retain support from evidence removed during repair');
validateStructuredScanSemantics(repairedRoi, prunedContext);
console.log('PASS exact evidence, derived alternatives, origin integrity, changed-input isolation and paraphrase repair');
