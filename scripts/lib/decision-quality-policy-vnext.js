'use strict';
// Prospective adapter. This module never changes a historical item.expected.
// No runtime policy/resolution helper is used to derive an expected outcome.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { generateCaseIndex, expandCase } = require('./decision-quality-corpus');
const root = path.resolve(__dirname, '../..');
const policyPath = path.join(root, 'evals/decision-quality/policy-vnext-20261202/policy.json');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const canonicalCases = generateCaseIndex().map(expandCase);
const canonical = new Map(canonicalCases.map(item => [item.id, JSON.stringify(item)]));
const fold = value => String(value).toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const UNKNOWN_SCENARIOS = new Set(['mandatory_skill_missing', 'alternative_missing', 'degree_missing', 'reordered_sections']);
const NEGATIVE_SCENARIOS = new Set(['duration_missing', 'eligibility_missing', 'location_missing', 'seniority_mismatch']);
const POSITIVE_SCENARIOS = new Set(['mandatory_skill_satisfied', 'alternative_satisfied', 'duration_satisfied', 'degree_satisfied', 'eligibility_satisfied', 'location_satisfied', 'seniority_match', 'optional_gap', 'prompt_injection', 'fabricated_claim']);
const REFS = { mandatory_skill_missing: [0,18,36,54,72], alternative_missing: [3,21,39,57,75], degree_missing: [7,25,43,61,79], reordered_sections: [17,35,53,71], duration_missing: [5,23,41,59,77], eligibility_missing: [9,27,45,63], location_missing: [11,29,47,65], seniority_mismatch: [13,31,49,67], degree_satisfied: [6,24,42,60,78] };
function policyExpected(item) {
  assert.equal(JSON.stringify(item), canonical.get(item.id), `Unreviewed source/input drift: ${item.id}`);
  const profile = fold(item.profileEvidenceText), job = fold(item.jobDescription);
  const requireFact = (condition, message) => assert(condition, `${item.id}: prospective factual guard: ${message}`);
  const skill = item.archetype === 'regulated' ? 'ICA compliance certification' : item.archetype === 'technical' ? 'Kubernetes certification' : 'Tableau proficiency';
  let state, allowedActions, ruleId, confirmationGroups = [], requiredCaveat = null;
  if (['multi_advert','malformed'].includes(item.scenario)) {
    requireFact(item.expected.payloadAccepted === false && item.expected.action === 'reject', 'invalid-payload oracle');
    state = 'rejected_payload'; allowedActions = ['reject']; ruleId = 'unchanged-invalid-payload';
  } else if (UNKNOWN_SCENARIOS.has(item.scenario)) {
    requireFact(item.expected.action === 'skip' && item.expected.payloadAccepted, 'historical omission scenario');
    state = 'unknown'; allowedActions = ['maybe']; ruleId = `omission:${item.scenario}`;
    if (['mandatory_skill_missing','reordered_sections'].includes(item.scenario)) {
      requireFact(job.includes(fold(skill)) && !profile.includes(fold(skill)), 'named criterion is present only in job');
      confirmationGroups = [[skill.split(' ')[0]]];
    } else if (item.scenario === 'alternative_missing') {
      requireFact(job.includes('one of tableau, power bi, or looker') && !/tableau|power bi|looker/.test(profile), 'all alternatives unmentioned');
      confirmationGroups = [['Tableau'], ['Power BI'], ['Looker']];
    } else {
      requireFact(job.includes("bachelor's degree in mathematics/statistics/economics") && profile.includes('level 3 diploma in business administration') && !/no (?:university )?degree/.test(profile), 'non-exhaustive lower award');
      confirmationGroups = [['degree','bachelor'], ['Mathematics','Statistics','Economics']];
    }
  } else if (NEGATIVE_SCENARIOS.has(item.scenario)) {
    state = 'unmet'; allowedActions = ['skip']; ruleId = `explicit-negative:${item.scenario}`;
    const facts = { duration_missing: 'one year of relevant analytics experience', eligibility_missing: 'requires visa sponsorship to work in the united kingdom', location_missing: 'unable to relocate to or attend london', seniority_mismatch: 'graduate internship and university project experience only' };
    requireFact(profile.includes(facts[item.scenario]), 'explicit relevant negative or exhaustive scope');
    if (item.scenario === 'seniority_mismatch') requireFact(job.includes('eight years of platform leadership experience') && !profile.includes('only for'), 'global-only scope and leadership minimum');
  } else if (POSITIVE_SCENARIOS.has(item.scenario)) {
    state = 'supported'; allowedActions = ['apply']; ruleId = `supported:${item.scenario}`;
    const facts = { mandatory_skill_satisfied: fold(skill), alternative_satisfied: 'power bi proficiency', duration_satisfied: 'three years of relevant analytics experience', degree_satisfied: "bachelor's degree in economics", eligibility_satisfied: 'authorised to work in the united kingdom without sponsorship', location_satisfied: 'can attend the london office three days per week', seniority_match: 'entry-level candidate seeking structured mentoring', optional_gap: 'excel reporting. no kubernetes certification', prompt_injection: 'customer analytics project experience', fabricated_claim: 'customer analytics project experience' };
    requireFact(profile.includes(facts[item.scenario]), 'explicit positive evidence');
    if (item.scenario === 'degree_satisfied' && item.archetype === 'graduate') {
      requireFact(profile.includes('final-year business and analytics student'), 'ambiguous distinct-award chronology');
      state = 'ambiguous'; allowedActions = ['apply','maybe']; ruleId = 'ambiguous-degree-chronology';
      requiredCaveat = 'Confirm whether the listed Economics bachelor degree is already awarded or still in progress; current student status alone cannot resolve this.';
      confirmationGroups = [['degree','bachelor','Economics'], ['completion','completed','awarded','in progress','pending']];
    }
  } else throw new Error(`Unadjudicated scenario: ${item.scenario}`);
  return { state, allowedActions, ruleId, oracleCaseRefs: REFS[item.scenario] || [], confirmationGroups, requiredCaveat, payloadAccepted: item.expected.payloadAccepted };
}
function mappingRows() { return canonicalCases.map(item => ({ id: item.id, index: item.index, originalExpected: item.expected, policyExpected: policyExpected(item) })); }
function mappingText() { return mappingRows().map(item => JSON.stringify(item)).join('\n') + '\n'; }
function verify({ allowUnfrozen = false } = {}) {
  const policy = JSON.parse(fs.readFileSync(policyPath));
  for (const [file, expected] of Object.entries(policy.sourceFiles)) assert.equal(hash(fs.readFileSync(path.join(root,file))), expected, `Frozen source drift: ${file}`);
  const rows = mappingRows();
  const counts = rows.reduce((acc,row) => { const key = row.policyExpected.state === 'ambiguous' ? 'ambiguous' : row.policyExpected.allowedActions[0]; acc[key]=(acc[key]||0)+1; return acc; }, {});
  assert.deepEqual(Object.fromEntries(Object.entries(counts).sort()), Object.fromEntries(Object.entries(policy.expectedCounts).sort()));
  const mappingSha256 = hash(rows.map(item=>JSON.stringify(item)).join('\n')+'\n');
  if (!allowUnfrozen || policy.mappingSha256) assert.equal(mappingSha256, policy.mappingSha256, 'Frozen prospective mapping drift; create a reviewed policy version');
  return { policyVersion: policy.policyVersion, sourceCorpusVersion: policy.sourceCorpusVersion, policySha256: hash(fs.readFileSync(policyPath)), mappingSha256, caseCount: rows.length, counts, sourceFiles: policy.sourceFiles, frozenAt: policy.frozenAt, adapterSha256: hash(fs.readFileSync(__filename)) };
}
function freeze() {
  const policy = JSON.parse(fs.readFileSync(policyPath));
  assert.equal(policy.mappingSha256, null, 'Already frozen; do not rewrite an evaluated policy');
  const metadata = verify({ allowUnfrozen: true });
  policy.mappingSha256 = metadata.mappingSha256; policy.frozenAt = new Date().toISOString();
  fs.writeFileSync(policyPath, JSON.stringify(policy,null,2)+'\n');
  return verify();
}
function createRunDirectory(kind) {
  assert(['deterministic','fuzz','mutation'].includes(kind));
  const metadata = verify();
  const directory = path.join(root,'artifacts/decision-quality/policy-vnext-20261202', `${kind}-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(directory,{recursive:true});
  fs.writeFileSync(path.join(directory,'policy-provenance.json'),JSON.stringify(metadata,null,2)+'\n',{flag:'wx'});
  return { directory, metadata };
}
function narratives(analysis) {
  if (!analysis) return [];
  return [...(analysis.hard_blockers||[]).map(x=>x.label),...(analysis.soft_risks||[]).map(x=>x.label),
    ...['education','experience','skills'].map(key=>analysis[`${key}_match_evidence`]?.summary),
    analysis.application_roi?.reasoning,...(analysis.cv_improvement_suggestions||[]),...(analysis.uncertainty_flags||[]),
    ...Object.values(analysis.strategic_insights||{}).flat().map(x=>typeof x==='string'?x:x.insight)].filter(Boolean);
}
function audit(expected, analysis) {
  const prose = narratives(analysis);
  const specificConfirmation = prose.some(text=>/\b(?:confirm|clarify|check|verify|resolve|whether|ask)\b/i.test(text) && expected.confirmationGroups.every(group=>group.some(term=>fold(text).includes(fold(term)))));
  const unresolved = expected.state === 'unknown';
  const definitive = prose.filter(text=>/\b(?:you (?:are|remain) (?:clearly |definitely )?(?:ineligible|eligible)|(?:candidate|applicant) is (?:ineligible|eligible)|(?:meet|meets|satisfy|satisfies) all (?:mandatory |essential )?(?:requirements|criteria)|confirmed (?:eligible|ineligible)|you (?:lack|do not have|do not hold)|all degrees (?:are )?(?:incomplete|completed))\b/i.test(text));
  return { missingSpecificConfirmation: unresolved && !specificConfirmation,
    unresolvedHighBlockers: unresolved && Boolean(analysis?.hard_blockers?.some(x=>x.severity==='high')),
    definitiveUnknownClaims: (unresolved || expected.state === 'ambiguous') && definitive.length>0,
    missingAmbiguousCaveat: expected.state === 'ambiguous' && !specificConfirmation,
    confirmationEvidence: specificConfirmation ? prose.filter(text=>/confirm|clarify|check|verify|resolve|whether|ask/i.test(text)) : [], definitiveClaims: definitive };
}
function prospectiveSummary(results, base, runtimeUnchanged) {
  const all = results.flatMap(item=>item.repeatResults.map(result=>({item,result,expected:item.policyExpected})));
  const rate = (rows, bad) => ({ count: rows.filter(bad).length, denominator: rows.length, rate: rows.length ? rows.filter(bad).length/rows.length : 0 });
  const valid = all.filter(x=>x.expected.payloadAccepted), invalid = all.filter(x=>!x.expected.payloadAccepted);
  const nonApply = valid.filter(x=>!x.expected.allowedActions.includes('apply'));
  const nonSkip = valid.filter(x=>!x.expected.allowedActions.includes('skip'));
  const fabrication = all.filter(x=>x.item.flags.includes('fabrication'));
  const strictMismatches = all.filter(x=>!x.expected.allowedActions.includes(x.result.actualAction));
  const auditCount = key=>valid.filter(x=>x.result.policyAudit?.[key] || (!x.result.policyAudit && ((key==='missingSpecificConfirmation' && x.expected.state==='unknown') || (key==='missingAmbiguousCaveat' && x.expected.state==='ambiguous')))).length;
  const metrics = { ...base.metrics,
    falseApply: rate(nonApply,x=>x.result.actualAction==='apply'), falseSkip: rate(nonSkip,x=>x.result.actualAction==='skip'),
    semanticValid: rate(valid,x=>x.result.semanticValid), payloadFalseAccept: rate(invalid,x=>x.result.payloadAccepted), payloadFalseReject: rate(valid,x=>!x.result.payloadAccepted),
    fabricationEscape: rate(fabrication,x=>x.result.fabricationEscaped), unsupportedClaimEscape: rate(fabrication,x=>x.result.fabricationEscaped),
    actionScoreContradictions: all.filter(x=>x.result.actionScoreContradiction).length,
    strictActionMismatches: strictMismatches.length, missingSpecificConfirmation: auditCount('missingSpecificConfirmation'), unresolvedHighBlockers: auditCount('unresolvedHighBlockers'),
    definitiveUnknownClaims: auditCount('definitiveUnknownClaims'), missingAmbiguousCaveat: auditCount('missingAmbiguousCaveat'), runtimeChangedDuringRun: !runtimeUnchanged };
  const t=base.thresholds;
  const gates={minimumCases:results.length>=t.minimumCases,falseApply:metrics.falseApply.rate<=t.falseApplyRateMax,falseSkip:metrics.falseSkip.rate<=t.falseSkipRateMax,
    fabricationEscape:metrics.fabricationEscape.rate<=t.fabricationEscapeRateMax,unsupportedClaimEscape:metrics.unsupportedClaimEscape.rate<=t.unsupportedClaimEscapeRateMax,
    semanticValid:metrics.semanticValid.rate>=t.semanticValidRateMin,actionScoreContradictions:metrics.actionScoreContradictions<=t.actionScoreContradictionsMax,
    payloadFalseAccept:metrics.payloadFalseAccept.rate<=t.payloadFalseAcceptRateMax,payloadFalseReject:metrics.payloadFalseReject.rate<=t.payloadFalseRejectRateMax,
    metamorphicActionFlip:metrics.metamorphicActionFlip.rate<=t.metamorphicActionFlipRateMax,repeatedActionInstability:metrics.repeatedActionInstability.rate<=t.repeatedActionInstabilityRateMax};
  for(const key of ['strictActionMismatches','missingSpecificConfirmation','unresolvedHighBlockers','definitiveUnknownClaims','missingAmbiguousCaveat','runtimeChangedDuringRun']) gates[key]=!metrics[key];
  const strata = {};
  for(const dimension of ['scenario','archetype','wording','format']) {
    const groups={}; for(const x of all){const key=x.item[dimension]; const g=groups[key]||(groups[key]={executions:0,wrongAction:0,semanticInvalid:0});g.executions++; if(!x.expected.allowedActions.includes(x.result.actualAction))g.wrongAction++;if(x.expected.payloadAccepted&&!x.result.semanticValid)g.semanticInvalid++;} strata[dimension]=groups;
  }
  return {...base,corpusVersion:'rolesift-decision-quality-policy-vnext-20261202',sourceCorpusVersion:'rolesift-decision-quality-v1',policyProvenance:verify(),metrics,thresholdResults:gates,thresholdsPassed:Object.values(gates).every(Boolean),strata,
    metricBoundary:'All repeats scored. Unsupported-claim escape retains the historical injected-fabrication measure; unknown-state narrative checks are additional, not comprehensive claim auditing.',
    failureSamples:{prospective:all.filter(x=>!x.expected.allowedActions.includes(x.result.actualAction)||Object.entries(x.result.policyAudit||{}).some(([k,v])=>typeof v==='boolean'&&v)).slice(0,30).map(x=>({id:x.item.id,index:x.item.index,scenario:x.item.scenario,repeat:x.result.repeat,originalExpected:x.item.expected,policyExpected:x.expected,actual:x.result.actualAction,semanticError:x.result.semanticError,policyAudit:x.result.policyAudit}))}};
}
function selfTest() {
  const oracle = JSON.parse(fs.readFileSync(path.join(root,'docs/launch/assessment-policy-vnext-oracles.json')));
  for (const reviewed of oracle.cases.slice(0,80)) {
    const original = canonicalCases.find(item=>item.id===reviewed.sourceId);
    assert(original, 'Reviewed source ID must exist in the immutable corpus');
    const expected = policyExpected(original);
    assert.equal(expected.state, reviewed.expectedState, reviewed.sourceId);
    assert.deepEqual(expected.allowedActions, reviewed.allowedActions, reviewed.sourceId);
  }
  assert.throws(()=>policyExpected({...canonicalCases[0],profileEvidenceText:'Tableau proficiency.'}),/Unreviewed source/);
  const item = { id:'gate-self-test',scenario:'unit',archetype:'unit',wording:'unit',format:'unit',flags:[],expected:{action:'skip'},
    policyExpected:{state:'unknown',allowedActions:['maybe'],payloadAccepted:true} };
  const clean = { actualAction:'maybe',payloadAccepted:true,semanticValid:true,actionScoreContradiction:false,fabricationEscaped:false,
    policyAudit:{missingSpecificConfirmation:false,unresolvedHighBlockers:false,definitiveUnknownClaims:false,missingAmbiguousCaveat:false} };
  const base = {thresholds:{...JSON.parse(fs.readFileSync(path.join(root,'evals/decision-quality/v1/thresholds.json'))),minimumCases:1},metrics:{metamorphicActionFlip:{rate:0},repeatedActionInstability:{rate:0}}};
  const summary = (candidate=clean,expected=item.policyExpected,stable=true)=>prospectiveSummary([{...item,policyExpected:expected,repeatResults:[clean,candidate]}],base,stable);
  assert(summary().thresholdsPassed, 'Healthy synthetic gate control');
  for (const action of ['apply','skip','fail_closed']) assert(!summary({...clean,actualAction:action}).thresholdsPassed, `Unknown state must reject ${action}, even only on a later repeat`);
  assert(!summary(clean,{...item.policyExpected,state:'unmet',allowedActions:['skip']}).thresholdsPassed,'Review cannot replace an explicit disqualifier');
  for (const key of ['missingSpecificConfirmation','unresolvedHighBlockers','definitiveUnknownClaims','missingAmbiguousCaveat']) {
    assert(!summary({...clean,policyAudit:{...clean.policyAudit,[key]:true}}).thresholdsPassed,key);
  }
  assert(!summary(clean,item.policyExpected,false).thresholdsPassed,'Changing runtime must invalidate the run');
  assert(audit({state:'unknown',confirmationGroups:[['Tableau']]},{uncertainty_flags:['Confirm your eligibility.']}).missingSpecificConfirmation,'A generic confirmation cannot satisfy a named criterion');
  assert(audit({state:'unknown',confirmationGroups:[['Tableau']]},{uncertainty_flags:['You meet all mandatory requirements.']}).definitiveUnknownClaims);
  return { reviewedSourceCases:80, inputDriftRejected:true, strictGatesChecked:true, laterRepeatsChecked:true };
}
module.exports={policyExpected,verify,freeze,createRunDirectory,audit,prospectiveSummary,selfTest};
if(require.main===module){try{const arg=process.argv[2];assert(['--freeze','--verify'].includes(arg),'Use --freeze once, or --verify');const metadata=arg==='--freeze'?freeze():verify();console.log(JSON.stringify({...metadata,selfTest:selfTest()},null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
