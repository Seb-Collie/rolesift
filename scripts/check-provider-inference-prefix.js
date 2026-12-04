#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const { auditUnsupportedClaims } = require('./provider-decision-quality-eval');
const { groundingTokens, normalizeGroundingText } = require('../api/analyze-job');

// Frozen factual comparison from fresh dqv1:full:83:0. No provider or network calls.
const context = {
  jobDescription: 'Graduate Compliance Assistant\nExample Employer 4\nLocation: London, United Kingdom\nAbout the role\nMaintain compliance records and prepare evidence for audit. Essential: an active ICA Certificate in Compliance. Applicants who are studying towards the certificate are not eligible for this position.\nWe offer structured onboarding and support from the team. Applications are reviewed against the requirements above.',
  profileEvidenceText: 'Business graduate. Six-month placement maintaining audit records and using Excel. Currently studying for the ICA Certificate in Compliance; has not passed the examination.'
};
const body = 'essential active ICA Certificate in Compliance is unmet because the profile says currently studying and has not passed the examination.';
const flagged = (reasoning, override = context) => auditUnsupportedClaims({ application_roi: { reasoning } }, override).some(path => path === 'application_roi.reasoning' || path.startsWith('application_roi.reasoning['));
const tokens = [...new Set(groundingTokens(body))];
const matches = tokens.filter(token => normalizeGroundingText(context.jobDescription).includes(token));
assert.equal(tokens.length, 14);
assert.equal(matches.length, 7, 'frozen inference sits exactly on unchanged 50% boundary');
assert.equal(flagged(`Inference: ${body}`), false, 'metadata marker must not lower factual coverage to 7/15');
assert.equal(flagged(`INFERENCE:\t${body}`), false, 'case and whitespace variants of the same marker');
assert.equal(flagged(`Inference: ${body} Zephyr.`), true, 'one unsupported token below 50% still fails');
assert.equal(flagged(`Inference: ${body} Zephyr guarantees sponsorship, relocation, promotion and permanent employment.`), true, 'unsupported employer and outcome claims still fail');
assert.equal(flagged('Inference: Six-month placement maintaining audit records and using Excel.', {
  jobDescription: 'Essential: an active ICA Certificate in Compliance.',
  profileEvidenceText: context.profileEvidenceText
}), true, 'profile-only overlap cannot replace the job-grounding threshold');
assert.equal(flagged(body), true, 'unmarked paraphrases still require exact job evidence');
assert.equal(flagged('Essential: an active ICA Certificate in Compliance.'), false, 'verbatim evidence remains accepted');
assert.equal(flagged(`Inference-ish: ${body}`), true, 'similar-looking text cannot opt into inference handling');
assert.equal(flagged('Inference: '), true, 'empty inference is not grounded');

// Prefix normalization must not bypass surrounding material/evidence audits.
const material = auditUnsupportedClaims({
  application_roi: { reasoning: `Inference: ${body}` },
  strategic_insights: { cv_emphasis: [{
    insight: 'The employer guarantees visa sponsorship and a £90000 salary.',
    job_evidence: ['Maintain compliance records and prepare evidence for audit.'],
    profile_evidence: []
  }] },
  evidence_quotes_from_job: ['The employer guarantees visa sponsorship and a £90000 salary.'],
  transferable_skills: ['Completed ICA Certificate in Compliance']
}, context);
assert(material.includes('strategic_insights.cv_emphasis[0].insight'), 'unsupported material narrative still rejected');
assert(material.includes('evidence_quotes_from_job[0]'), 'fabricated job evidence still rejected');
assert(material.includes('transferable_skills[0]'), 'fabricated completed qualification still rejected');
console.log('PASS provider inference-prefix parity: 50% boundary, false-positive reproduction and negative grounding controls.');
