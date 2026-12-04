'use strict';
const assert=require('node:assert/strict');
const api=require('../api/analyze-job');
const {validStructuredScanAnalysis}=require('./structured-scan-fixtures');
const {degreeClassificationRank}=require('../api/qualification-evidence');
const requirement='Essential: a completed BSc Economics with a minimum 2:1 classification.';
function context(fact){return{scanType:'full',jobDescription:`Graduate analyst at a fictional research company. Analyse economic data and prepare clear monthly reports for colleagues. Work with the research team to check sources, document methods and explain trends. The team provides structured onboarding and regular feedback. Responsibilities include maintaining spreadsheet datasets, checking published figures and recording clear explanations of the assumptions behind a report. You will discuss findings in weekly team meetings and help improve documentation for future analysts. The role is based in London with hybrid working, a pension and annual leave. ${requirement}`,profilePresent:true,profileEvidenceText:fact,jobFitProfile:{education_summary:[fact],skills:['Excel reporting','stakeholder communication']}};}
for(const [fact,supported] of [
 ['Completed BSc Economics with a 2:1 classification.',true],
 ['Completed BSc Economics with first-class honours.',true],
 ['Completed BSc Economics with upper second-class honours.',true],
 ['Completed BSc Economics with a 2:2 classification.',false],
 ['Completed BSc Economics with lower second-class honours.',false],
 ['Completed BSc Economics.',false],
 ['BSc Economics student, predicted 2:1.',false],
 ['Completed BSc Economics, predicted 2:1.',false]
]){
 const c=context(fact),input={...c,cvText:fact};const check=JSON.parse(api.buildProviderPrompt(input,api.preparePromptInput(input))).requirementChecks.checks.find(x=>x.kind==='education');
 assert.equal(check.status==='supported',supported,fact);
}
const lower=context('Completed BSc Economics with a 2:2 classification.');
const raw=validStructuredScanAnalysis({hard_blockers:[{label:'Minimum 2:1 classification is not met',evidence:requirement,severity:'high'}],education_match_evidence:{status:'weak',summary:requirement,job_evidence:[requirement],profile_evidence:['Completed BSc Economics with a 2:2 classification.']}});
const repaired=api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(raw),lower);
assert(repaired.hard_blockers.some(x=>x.severity==='high'&&/2:1/.test(x.evidence)),'A completed degree cannot erase a genuine classification shortfall');
assert.equal(api.buildLegacyAnalysisFromStructuredScanAnalysis(repaired,{scanType:'full'}).overallVerdict,'skip');
assert.equal(degreeClassificationRank('BSc first-class and MSc lower second-class'),0,'Mixed awards need source association');
assert.equal(degreeClassificationRank('Minimum first-class or 2:1 degree',{required:true}),3);
console.log('PASS achieved UK degree classifications, absent/predicted grades and preserved explicit grade blockers');
const gpa=context('Completed BSc Economics with GPA 3.2.');gpa.jobDescription=gpa.jobDescription.replace(requirement,'Essential: a completed BSc Economics with a minimum GPA of 3.5.');
const gpaInput={...gpa,cvText:gpa.profileEvidenceText};
assert.notEqual(JSON.parse(api.buildProviderPrompt(gpaInput,api.preparePromptInput(gpaInput))).requirementChecks.checks.find(x=>x.kind==='education').status,'supported','An unsupported grade scale must not be silently ignored');
console.log('PASS unsupported grade scales remain unresolved rather than falsely satisfied');

for (const [grade, supported] of [['2:1', true], ['2:2', false]]) {
 const c=context(`Completed BSc Economics with a ${grade} classification.`);
 c.jobDescription=c.jobDescription.replace(requirement,'Essential: a completed BSc Economics with first-class or 2:1 honours.');
 const input={...c,cvText:c.profileEvidenceText};
 const checks=JSON.parse(api.buildProviderPrompt(input,api.preparePromptInput(input))).requirementChecks.checks;
 assert.equal(checks.length,1,'Grade alternatives retain their shared award');
 assert.equal(checks[0].status==='supported',supported,grade);
}
console.log('PASS shared degree classification alternatives retain their subject');
