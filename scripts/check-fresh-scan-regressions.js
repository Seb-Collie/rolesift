'use strict';
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const api = require('../api/analyze-job');
const {inputForCase} = require('./provider-decision-quality-eval');
const {fixtures} = require('./fixtures/fresh-scan-regressions/v15-first-shard.json');
function repair(fixture, raw=fixture.raw) {
  const input=inputForCase(fixture.case,fixture.scanType),prepared=api.preparePromptInput(input);
  const context={...input,jobFitProfile:prepared.jobFitProfile,profilePresent:true,profileEvidenceText:fixture.case.profileEvidenceText};
  let result=api.canonicalizeStructuredJobQuotes(api.canonicalizeStructuredRecommendedAction(api.reconcileStructuredProfileEligibility(api.validateStructuredScanAnalysis(raw),context)),input.jobDescription);
  try {api.validateStructuredScanSemantics(result,context);} catch {result=api.repairStructuredScanSemantics(result,context);api.validateStructuredScanSemantics(result,context);}
  return {result,legacy:api.buildLegacyAnalysisFromStructuredScanAnalysis(result,input)};
}
for (const fixture of fixtures) {
  const {result,legacy}=repair(fixture);
  assert.equal(legacy.overallVerdict,fixture.case.expected.action,fixture.id);
  if(fixture.case.index===81) assert(result.missing_skills.some(x=>/commercial react/i.test(x)),'Explicit commercial shortfall remains a gap');
  if(fixture.case.index===91) assert(result.missing_skills.some(x=>/production.*aws|incident response/i.test(x)),'Independent explicit gaps survive reconciliation');
  if(fixture.case.index===82) {
    assert(![...result.hard_blockers,...result.soft_risks].some(x=>/no consultancy experience required/i.test(x.evidence)));
    assert.doesNotMatch(legacy.biggestBlocker,/no consultancy experience required|no python experience/i);
    assert.doesNotMatch(JSON.stringify(legacy.biggest_rejection_risk),/no python experience/i,'A satisfied OR alternative note is not a rejection risk');
    assert.doesNotMatch(JSON.stringify(legacy.biggest_rejection_risk),/no consultancy experience required/i);
    assert.doesNotMatch(JSON.stringify(legacy.pro_strategy?.why_you_could_get_rejected),/no consultancy experience required/i);
  }
}
const waived=fixtures.find(x=>x.case.index===82);
const valid=repair(waived).result;
valid.soft_risks.push({label:'No consultancy experience required.',evidence:'No consultancy experience required.',severity:'low'});
const waivedInput=inputForCase(waived.case,waived.scanType),waivedPrepared=api.preparePromptInput(waivedInput);
assert.throws(()=>api.validateStructuredScanSemantics(valid,{...waivedInput,jobFitProfile:waivedPrepared.jobFitProfile,profilePresent:true,profileEvidenceText:waived.case.profileEvidenceText}),e=>e.semanticReasons?.includes('RISK_ITEM_NOT_ACTIONABLE'),'Waiver must trigger repair even if all other content was valid');
const onsite=fixtures.find(x=>x.case.index===65);
for(const label of ['Onsite Boston attendance required','Remote working required']) {
  const raw=structuredClone(onsite.raw);raw.hard_blockers[0].label=label;
  const {result}=repair(onsite,raw);
  assert(!result.hard_blockers.some(x=>x.label===label),'Unsupported location/working-mode label must not survive');
}
for (const [fact, expected] of [
  ['Three years of commercial analytics experience. No commercial development experience.', 'supported'],
  ['No commercial development experience.', 'unknown'],
  ['No commercial experience.', 'unmet']
]) {
  const input=inputForCase({...onsite.case,jobDescription:onsite.case.jobDescription.replace('This role requires attendance in the London office five days per week.','Essential: commercial analytics experience.'),profileEvidenceText:fact},'full');
  const checks=JSON.parse(api.buildProviderPrompt(input,api.preparePromptInput(input))).requirementChecks.checks;
  assert(checks.some(x=>/commercial analytics/.test(x.requirement)&&x.status===expected),'A development exclusion cannot negate a separate analytics capability');
}
console.log('PASS captured onsite, explicit-gap, waived-requirement and unsupported-risk regressions');

// A waiver in a compound requirement cannot erase the separate requirement.
for (const requirement of [
  'No office attendance is required; SQL is required.',
  'No office attendance is required and SQL is required.',
  'SQL is required and no office attendance is required.'
]) {
  const input=inputForCase({...onsite.case,jobDescription:onsite.case.jobDescription.replace('This role requires attendance in the London office five days per week.',requirement),profileEvidenceText:'No SQL experience.'},'full');
  const checks=JSON.parse(api.buildProviderPrompt(input,api.preparePromptInput(input))).requirementChecks.checks;
  assert(!checks.some(x=>/no office attendance/i.test(x.requirement)),'A waiver must not become a mandatory confirmation');
  assert(checks.some(x=>/sql/i.test(x.requirement)&&x.status==='unmet'),'Independent SQL shortfall must remain blocking');
}
console.log('PASS compound attendance waivers preserve independent SQL requirements');
