'use strict';
const assert=require('node:assert/strict');
const api=require('../api/analyze-job');
const fixture=require('./fixtures/scanner-analysis/supported-duration-quick.json');
const input={scanType:'quick',jobDescription:fixture.jobDescription,jobMetadata:fixture.jobMetadata,jobFitProfile:fixture.jobFitProfile,cvText:fixture.profileEvidenceText};
const context={...input,profilePresent:true,profileEvidenceText:fixture.profileEvidenceText};
const prompt=JSON.parse(api.buildProviderPrompt(input,api.preparePromptInput(input)));
assert.equal(prompt.requirementChecks.checks.find(x=>x.kind==='experience').status,'supported','Unquantified analytics prose cannot negate an explicit sufficient duration');
const repaired=api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(fixture.raw),context);
api.validateStructuredScanSemantics(repaired,context);
assert.equal(api.buildLegacyAnalysisFromStructuredScanAnalysis(repaired,{scanType:'quick'}).overallVerdict,'apply');
assert(!repaired.hard_blockers.some(x=>/2½/.test(x.evidence)));
assert(!repaired.missing_skills.some(x=>/2½/.test(x)));
for(const [fact,expected] of [
 ['Three years of relevant analytics experience. Analytical problem solving.','supported'],
 ['Analytical problem solving. Three years of relevant analytics experience.','supported'],
 ['One year of relevant analytics experience. Analytical problem solving.','unmet'],
 ['Analytical problem solving.','unknown'],
 ['Three years of retail experience. Analytical problem solving.','unknown'],
 ['Three years of retail experience, including one year of relevant analytics experience.','unmet'],
 ['One year of relevant analytics experience and three years of retail experience.','unmet'],
 ['Three years of retail work including occasional analytics tasks.','unknown'],
 ['0 years of relevant analytics experience.','unmet'],
 ['Zero years of relevant analytics experience.','unmet']
]){
 const candidate={...input,cvText:fact,jobFitProfile:{experience_summary:[fact]}};
 const check=JSON.parse(api.buildProviderPrompt(candidate,api.preparePromptInput(candidate))).requirementChecks.checks.find(x=>x.kind==='experience');
 assert.equal(check.status,expected,fact);
}
const shortProfile=JSON.parse(JSON.stringify(fixture.jobFitProfile).replaceAll('Three years','One year'));
const shortContext={...context,jobFitProfile:shortProfile,profileEvidenceText:fixture.profileEvidenceText.replaceAll('Three years','One year')};
const shortRaw=JSON.parse(JSON.stringify(fixture.raw).replaceAll('Three years','One year'));
const shortResult=api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(shortRaw),shortContext);
assert.equal(api.buildLegacyAnalysisFromStructuredScanAnalysis(shortResult,{scanType:'quick'}).overallVerdict,'skip','An explicit shortfall remains blocking');
const independentContext={...context,jobDescription:context.jobDescription+' Eight years of platform leadership experience is required.',profileEvidenceText:context.profileEvidenceText+' No platform leadership experience.',jobFitProfile:{...fixture.jobFitProfile,experience_summary:[...(fixture.jobFitProfile.experience_summary||[]),'No platform leadership experience.']}};
const independent=api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(fixture.raw),independentContext);
assert(independent.hard_blockers.some(x=>/platform leadership/i.test(x.evidence)));
assert.equal(api.buildLegacyAnalysisFromStructuredScanAnalysis(independent,{scanType:'quick'}).overallVerdict,'skip');
console.log('PASS sufficient duration clears stale risks; unquantified prose does not negate it; explicit shortfall and independent blockers remain');
