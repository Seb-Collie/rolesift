'use strict';
const assert = require('node:assert/strict');
const { buildProviderPrompt, validateStructuredScanAnalysis, repairStructuredScanSemantics } = require('../api/analyze-job');
const { validStructuredScanAnalysis } = require('./structured-scan-fixtures');
const jobBase = 'Graduate analyst programme. Analyse product usage. Communicate insight to stakeholders. Excel reporting. Willingness to learn SQL. Work with colleagues on reporting projects and receive mentoring during the development programme.';
const profileBase = 'University analytics project. Customer-facing internship with basic CRM reporting. Presentation experience. Excel reporting. Stakeholder communication. Customer research.';
function check(requirement, fact) {
  const input = { scanType: 'full', jobDescription: `${jobBase} Essential: ${requirement}.`, jobFitProfile: { experience_summary: [fact], skills: [fact] }, jobMetadata: {}, preferences: {} };
  return JSON.parse(buildProviderPrompt(input, input)).requirementChecks.checks.find(x => x.requirement.includes(requirement))?.status;
}
const pairs = [
  ['spreadsheet skills', 'Maintained Excel budgets and tracked attendance', 'Never used Excel'],
  ['spreadsheet use', 'Used Google Sheets to track attendance', 'Never used Google Sheets'],
  ['clear written communication', 'Coordinated student events and supplier emails', 'Never coordinated supplier emails'],
  ['communication', 'Presented weekly membership trends', 'Never presented weekly membership trends'],
  ['customer communication experience', 'Responded to customer enquiries', 'Never responded to customer enquiries'],
  ['analytical communication', 'Analysed survey responses in Excel and presented findings', 'No analytical communication experience'],
  ['evidence of analytical problem solving', 'Categorised customer feedback in Excel and identified recurring defects', 'No analytical problem solving experience'],
  ['coding experience in any language', 'Wrote Python scripts to analyse laboratory measurements', 'Never wrote Python scripts'],
  ['experience producing clear written documentation', 'Wrote step-by-step process documentation', 'Never wrote process documentation'],
  ['report writing skills', 'Wrote briefing notes for a project', 'Never wrote briefing notes'],
  ['strong research', 'Researched local transport policy', 'Never researched local transport policy'],
  ['experience coordinating a project', 'Organised a fundraising event', 'No project coordination experience']
];
for (const [requirement, fact, negative] of pairs) {
  assert.equal(check(requirement, fact), 'supported', `${requirement} / ${fact}`);
  // REV-01: denying one activity/tool does not deny every route to a generic capability.
  const broadAbsence = new Set(['analytical communication', 'evidence of analytical problem solving', 'experience coordinating a project']);
  const expectedNegativeState = broadAbsence.has(requirement) ? 'unmet' : 'unknown';
  assert.equal(check(requirement, negative), expectedNegativeState, `${requirement} / ${negative}`);
}
for (const [requirement, fact] of [
  ['SQL query writing', 'Maintained Excel budgets'],
  ['Excel proficiency', 'Used Google Sheets to track attendance'],
  ['Python programming', 'Wrote JavaScript scripts for a project'],
  ['fluent written French', 'Wrote English reports'],
  ['customer communication certification', 'Responded to customer enquiries'],
  ['two years of customer communication experience', 'Responded to customer enquiries'],
  ['analytical communication', 'Maintained Excel budgets'],
  ['coding experience in any language', 'Used Excel SUMIFS for reporting'],
  ['communication', 'Plans to present research findings'],
  ['report writing skills', 'Interested in writing reports']
]) assert.notEqual(check(requirement, fact), 'supported', `${requirement} must not be inferred from ${fact}`);
const requirement = 'Spreadsheet skills are required.';
const context = { jobDescription: `${jobBase} ${requirement}`, profileEvidenceText: `Maintained Excel budgets. ${profileBase}`, profilePresent: true, scanType: 'quick' };
const scan = validateStructuredScanAnalysis(validStructuredScanAnalysis({
  hard_blockers: [{ label: 'Spreadsheet skills missing', evidence: requirement, severity: 'high' }],
  skills_match_evidence: { status: 'strong', summary: 'Maintained Excel budgets', profile_evidence: ['Maintained Excel budgets'], job_evidence: [requirement] }
}));
const repaired = repairStructuredScanSemantics(scan, context);
assert(!repaired.hard_blockers.some(x => /Spreadsheet/i.test(x.evidence)), 'A satisfied generic skill must not retain an invented high blocker');
console.log(`PASS ${pairs.length * 2 + 11} general-skill mappings, negative evidence and specific-requirement boundaries`);

const compoundContext = { ...context, jobDescription: `${jobBase} Spreadsheet skills and SQL query writing are required.` };
const compoundScan = validateStructuredScanAnalysis(validStructuredScanAnalysis({
  hard_blockers: [{ label: 'Spreadsheet and SQL requirements', evidence: 'Spreadsheet skills and SQL query writing are required.', severity: 'high' }],
  skills_match_evidence: { status: 'strong', summary: 'Maintained Excel budgets', profile_evidence: ['Maintained Excel budgets'], job_evidence: ['Spreadsheet skills and SQL query writing are required.'] }
}));
const compoundRepair = repairStructuredScanSemantics(compoundScan, compoundContext);
assert(compoundRepair.hard_blockers.some(x => /SQL/.test(x.evidence) && x.severity === 'medium'));
assert(!compoundRepair.hard_blockers.some(x => /SQL/.test(x.evidence) && x.severity === 'high'));
const explicitSqlAbsence = repairStructuredScanSemantics(compoundScan, { ...compoundContext, profileEvidenceText: `${compoundContext.profileEvidenceText} No SQL query writing experience.` });
assert(explicitSqlAbsence.hard_blockers.some(x => /SQL/.test(x.evidence) && x.severity === 'high'));
console.log('PASS a satisfied general skill preserves an unknown SQL condition; explicit SQL absence remains blocking');

for (const [requirement, fact, negative] of pairs) {
  for (const [profile, supported] of [[fact, true], [negative, false]]) {
    const context = { jobDescription: `${jobBase} Essential: ${requirement}.`, profileEvidenceText: `${profile}. ${profileBase}`, profilePresent: true, scanType: 'quick', jobFitProfile: { experience_summary: [profile] } };
    const scan = validateStructuredScanAnalysis(validStructuredScanAnalysis({ matched_skills: [requirement] }));
    const repaired = repairStructuredScanSemantics(scan, context);
    assert.equal(repaired.matched_skills.includes(requirement), supported, `Matched skill list must agree with requirement resolver: ${requirement} / ${profile}`);
  }
}
console.log('PASS general-skill display signals agree with positive/negative requirement evidence');

const optionalContext = { jobDescription: 'Graduate Operations Coordinator. Coordinate service requests and communicate with suppliers. Logistics experience is helpful but optional.', profileEvidenceText: 'Coordinated student society events and supplier emails. No logistics work experience.', profilePresent: true, scanType: 'quick' };
const optionalScan = validateStructuredScanAnalysis(validStructuredScanAnalysis({ experience_match_evidence: { status: 'partial', summary: 'Coordinated student society events and supplier emails', job_evidence: ['Coordinate service requests and communicate with suppliers.'], profile_evidence: ['Coordinated student society events and supplier emails', 'No logistics work experience'] }, seniority_risk: { level: 'low', summary: 'Graduate Operations Coordinator', evidence: 'Graduate Operations Coordinator' } }));
assert.equal(repairStructuredScanSemantics(optionalScan, optionalContext).experience_match_evidence.status, 'partial');
assert.equal(repairStructuredScanSemantics(optionalScan, optionalContext).seniority_risk.level, 'low');
for (const description of ['Logistics experience is required.', 'Retail experience is optional.', 'Logistics experience is optional. Logistics experience is mandatory.']) {
 const result = repairStructuredScanSemantics(optionalScan, { ...optionalContext, jobDescription: optionalContext.jobDescription.replace('Logistics experience is helpful but optional.', description) });
 assert.equal(result.experience_match_evidence.status, 'weak', description);
}
for (const evidence of ['Built Excel reports using SUMIFS; No SQL experience', 'Built Excel reports using SUMIFS\nNo SQL experience']) {
 const result = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({ matched_skills: ['Excel formulas'] })), { ...optionalContext, jobDescription: 'Excel formulas are required.', profileEvidenceText: evidence, jobFitProfile: { experience_summary: [evidence] } });
 assert(result.matched_skills.includes('Excel formulas'), 'An unrelated negative statement must not erase formula evidence');
}
console.log('PASS optional experience gaps, mandatory exceptions and independent formula/SQL clauses');
for (const letter of ['R', 'C']) {
 const checkContext = { ...optionalContext, jobDescription: `${letter} programming is required.`, profileEvidenceText: 'Customer communication and retail experience', jobFitProfile: { skills: ['Customer communication and retail experience'] } };
 const scan = validateStructuredScanAnalysis(validStructuredScanAnalysis({ matched_skills: [letter] }));
 assert(!repairStructuredScanSemantics(scan, checkContext).matched_skills.includes(letter), 'A programming-language letter inside ordinary prose must not prove that language');
}
console.log('PASS single-letter language signals require whole-word evidence');
const splitSkillsContext = { ...optionalContext, jobDescription: 'Excel reporting is required.', profileEvidenceText: 'Excel\nCustomer service internship with CRM reporting', jobFitProfile: { skills: ['Excel'], experience_summary: ['Customer service internship with CRM reporting'] } };
const splitSkillsResult = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({ matched_skills: ['Excel reporting'] })), splitSkillsContext);
assert(!splitSkillsResult.matched_skills.includes('Excel reporting'), 'Separate Excel and CRM-reporting facts must not invent Excel reporting');
console.log('PASS named-skill evidence cannot be assembled from unrelated profile facts');
for (const [fact, supported] of [
 ['Conducted interviews and coded responses for a dissertation', true],
 ['Never conducted interviews or coded responses', false],
 ['Plans to conduct interviews and code responses', false],
 ['Attended an interview for a retail job', false],
 ['Analysed numeric survey responses in Excel', false]
]) assert.equal(check('qualitative research experience', fact) === 'supported', supported, fact);
const researchContext = { ...optionalContext, jobDescription: 'Qualitative research experience is desirable.', profileEvidenceText: 'Conducted interviews and coded responses for a dissertation', jobFitProfile: { experience_summary: ['Conducted interviews and coded responses for a dissertation'] } };
const researchScan = validateStructuredScanAnalysis(validStructuredScanAnalysis({ missing_skills: ['qualitative research experience'], soft_risks: [{ label: 'Qualitative research experience missing', evidence: researchContext.jobDescription, severity: 'low' }] }));
const researchRepair = repairStructuredScanSemantics(researchScan, researchContext);
assert.equal(researchRepair.missing_skills.length, 0);
assert.equal(researchRepair.soft_risks.length, 0);
const researchNegative = repairStructuredScanSemantics(researchScan, { ...researchContext, profileEvidenceText: 'No qualitative research experience', jobFitProfile: { experience_summary: ['No qualitative research experience'] } });
assert.equal(researchNegative.missing_skills.length, 1);
assert.equal(researchNegative.soft_risks.length, 1);
console.log('PASS qualitative research evidence and supported preferred-skill gaps');

for (const [gap,fact,demonstrated] of [
 ['customer research','Excel reporting, stakeholder communication, customer research, and analytical problem solving',true],
 ['stakeholder communication','Excel reporting, stakeholder communication, customer research, and analytical problem solving',true],
 ['SQL','Used SQL to query customer records',true],
 ['SQL','NoSQL database projects',false],
 ['customer research','No customer research experience',false],
 ['customer research','No customer research',false],
 ['ICA Certificate in Compliance','Currently studying for ICA Certificate in Compliance',false],
 ['ICA Certificate in Compliance','Awarded ICA Certificate in Compliance',true],
 ['customer research','Plans to conduct customer research',false],
 ['advanced customer research','Customer research',false],
 ['Kubernetes certification','Currently studying for Kubernetes certification; not yet passed',false],
 ['three years of SQL experience','One year of SQL experience',false]
]) {
 const context={...optionalContext,jobDescription:`The work involves ${gap}.`,profileEvidenceText:fact,jobFitProfile:{experience_summary:[fact]}};
 const scan=validateStructuredScanAnalysis(validStructuredScanAnalysis({missing_skills:[gap]}));
 const repaired=repairStructuredScanSemantics(scan,context);
 assert.equal(repaired.missing_skills.includes(gap),!demonstrated,`${gap}: ${fact}`);
}
const goalOnly={...optionalContext,jobDescription:'The work involves customer research.',profileEvidenceText:'Retail cashier. Target role: customer research.',jobFitProfile:{experience_summary:['Retail cashier'],target_roles:['customer research']}};
assert(repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({missing_skills:['customer research']})),goalOnly).missing_skills.includes('customer research'));
console.log('PASS explicit positive capabilities cannot appear as missing; negative, aspirational, partial, pending and preference-only evidence retain gaps');
