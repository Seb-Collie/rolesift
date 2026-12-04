'use strict';
const assert = require('node:assert/strict');
const { cleanProfileArray, sanitizeJobFitProfile, profileSummaryForPrompt, profileSummarySourceHash } = require('../api/job-fit-profile-utils');
const { profileEvidenceCorpus, buildProviderPrompt, preparePromptInput, validateStructuredScanAnalysis, repairStructuredScanSemantics } = require('../api/analyze-job');
const { inputForCase } = require('./provider-decision-quality-eval');
const { cases } = require('./lib/launch-ai-cases');
const { validStructuredScanAnalysis } = require('./structured-scan-fixtures');
const longFact = 'Hospitality shift supervisor with two years of scheduling staff and responding to customer enquiries';
assert(longFact.replace(/\s/g, '').length >= 80);
assert.deepEqual(cleanProfileArray([longFact, '客户沟通与活动安排经验']), [longFact, '客户沟通与活动安排经验']);
const encoded = Buffer.from('synthetic encoded payload '.repeat(20)).toString('base64');
assert.deepEqual(cleanProfileArray([encoded, encoded.match(/.{1,64}/g).join('\n'), 'Encoded: ' + encoded, '---']), []);
assert.deepEqual(cleanProfileArray(['R', 'C', 'X'], { allowSingleLetter: ['R', 'C'] }), ['R', 'C']);
const raw = { experience_summary: [longFact, 'Maintained attendance spreadsheets', 'No university degree'], skills: ['Excel'], target_roles: ['SQL query writing'], target_locations: ['London'], additional_preferences: 'SQL query writing' };
const sanitized = sanitizeJobFitProfile(raw);
assert(sanitized.experience_summary.includes(longFact));
for (const scanType of ['quick', 'full', 'deep']) {
  const summary = profileSummaryForPrompt(raw, { scanType });
  assert(summary.keyExperience.includes(longFact));
  assert(profileEvidenceCorpus({ jobFitProfile: summary }).includes(longFact));
  assert(!profileEvidenceCorpus({ jobFitProfile: summary }, { factsOnly: true }).includes('SQL query writing'));
}
assert.notEqual(profileSummarySourceHash(raw), profileSummarySourceHash({ ...raw, experience_summary: raw.experience_summary.slice(1) }));

const items = cases();
const checks = (profile, description = items[96].jobDescription) => {
  const input = { ...inputForCase(items[96], 'full'), jobDescription: description, jobFitProfile: profile };
  return JSON.parse(buildProviderPrompt(input, preparePromptInput(input))).requirementChecks.checks;
};
assert(checks(raw).some(x => /SQL/.test(x.requirement) && x.status === 'unknown'));
assert(checks({ ...raw, skills: ['SQL query writing'] }).some(x => /SQL/.test(x.requirement) && x.status === 'supported'));
const preferenceOnly = { targetRoles: ['SQL query writing'], targetLocations: ['London'], source: 'SQL query writing', profileStatus: 'SQL query writing' };
assert.equal(profileEvidenceCorpus({ jobFitProfile: preferenceOnly }), '');
const constraintSummary = { skillsTools: ['Excel'], userConstraints: ['SQL query writing'], workPreferences: { rightToWork: 'Unrestricted right to work in the UK' } };
assert(profileEvidenceCorpus({ jobFitProfile: constraintSummary }).includes('Unrestricted right to work in the UK'));
assert(!profileEvidenceCorpus({ jobFitProfile: constraintSummary }, { factsOnly: true }).includes('SQL'));
const context = { jobDescription: items[96].jobDescription, jobFitProfile: constraintSummary,
  profileEvidenceText: profileEvidenceCorpus({ jobFitProfile: constraintSummary }), profilePresent: true, scanType: 'quick' };
const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({ matched_skills: ['SQL query writing'], transferable_skills: ['SQL query writing'] })), context);
assert(!repaired.matched_skills.includes('SQL query writing'));
assert(!repaired.transferable_skills.includes('SQL query writing'));
assert(repaired.hard_blockers.some(x => /SQL/.test(x.evidence) && x.severity === 'medium'));
assert(!repaired.hard_blockers.some(x => /SQL/.test(x.evidence) && x.severity === 'high'));
assert(repaired.uncertainty_flags.some(x => /SQL/.test(x) && /confirm|clarify|resolve/i.test(x)));
const scheduling = checks(raw, items[92].jobDescription);
assert.equal(scheduling.find(x => /scheduling/.test(x.requirement)).status, 'supported', 'Unrelated no-degree evidence must not negate scheduling');
console.log('PASS long/Unicode profile facts, encoded-data rejection, summary retention, preference isolation and independent evidence clauses');
