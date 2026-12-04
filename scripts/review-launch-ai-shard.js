'use strict';
// Offline review packet only: no provider calls and no automatic approval.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const run=require('./launch-ai-acceptance'),api=require('../api/analyze-job'),{inputForCase,parseCustomRequestId}=require('./provider-decision-quality-eval');
const shard=Number(process.argv[2]),prefix=process.argv[3]||'scan-main-v4';
assert(['scan-main-v4','scan-policy-v15','scan-policy-v16'].includes(prefix),'Only recorded campaign prefixes allowed');
assert(Number.isInteger(shard)&&shard>=0&&shard<(prefix==='scan-main-v4'?5:3));
const name=`${prefix}-${shard}`,cases=run.read(prefix+'-cases.json');
const policy=prefix!=='scan-main-v4'?JSON.parse(fs.readFileSync('docs/launch/assessment-policy-vnext-oracles.json')):null;
const rows=fs.readFileSync(run.file(name+'-output_file_id.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const all=process.argv[4]==='--all';assert(!process.argv[4]||all,'Unknown review option');
const stableOrder=row=>crypto.createHash('sha256').update(row.custom_id).digest('hex');
const sample=all?rows:['quick','full','deep'].flatMap(mode=>rows.filter(row=>{const id=parseCustomRequestId(row.custom_id);return id.configId===mode&&id.repeat===0;}).sort((a,b)=>stableOrder(a).localeCompare(stableOrder(b))).slice(0,mode==='deep'?4:3));
if(all) assert.equal(sample.length,rows.length);
else if(prefix!=='scan-policy-v16') assert.equal(sample.length,10);
assert(sample.length>0);
const packet=sample.map(row=>{
 const id=parseCustomRequestId(row.custom_id),item=cases[id.caseIndex],input=inputForCase(item,id.configId),prepared=api.preparePromptInput(input);
 const context={jobDescription:input.jobDescription,jobMetadata:input.jobMetadata,jobFitProfile:prepared.jobFitProfile,profileEvidenceText:item.profileEvidenceText,profilePresent:true,scanType:id.configId};
 const text=row.response.body.output.flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');
 let result=api.canonicalizeStructuredJobQuotes(api.canonicalizeStructuredRecommendedAction(api.reconcileStructuredProfileEligibility(api.validateStructuredScanAnalysis(api.parseModelJson(text)),context)),input.jobDescription);
 try{api.validateStructuredScanSemantics(result,context);}catch{result=api.repairStructuredScanSemantics(result,context);api.validateStructuredScanSemantics(result,context);}
 return{id:row.custom_id,job:item.jobDescription,profile:item.profileEvidenceText,expected:item.expected,policyExpected:policy?.cases.find(c=>c.caseIndex===id.caseIndex)?.expectedAction,result};
});
run.write(name+(all?'-manual-all-packet.json':'-manual-packet.json'),packet);
console.log(JSON.stringify(packet.map(x=>({id:x.id,job:x.job,profile:x.profile,policyExpected:x.policyExpected,action:x.result.recommended_action,cvSuggestions:x.result.cv_improvement_suggestions,uncertainty:x.result.uncertainty_flags,softRisks:x.result.soft_risks,roi:x.result.application_roi,blockers:x.result.hard_blockers,matched:x.result.matched_skills,missing:x.result.missing_skills,advice:Object.fromEntries(Object.entries(x.result.strategic_insights||{}).map(([k,v])=>[k,v.map(x=>typeof x==='string'?x:x.insight)]))})),null,2));
