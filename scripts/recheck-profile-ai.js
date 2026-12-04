'use strict';
// Scoped follow-up to the approved small campaign. Reuses its cumulative ledger.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const run=require('./launch-ai-acceptance'),budget=require('./lib/ai-acceptance-budget');
const phase='profile-recheck-v1',reportName=phase+'.json';
const env=require('dotenv').parse(fs.readFileSync(process.env.ROLESIFT_ACCEPTANCE_ENV_FILE));
assert.equal(crypto.createHash('sha256').update(env.OPENAI_API_KEY).digest('hex').slice(0,12),run.read('manifest.json').apiKeyFingerprint);
Object.assign(process.env,{OPENAI_API_KEY:env.OPENAI_API_KEY,OPENAI_PROFILE_MODEL:'gpt-4o-mini',ROLESIFT_USE_OPENAI_PROFILE:'true'});
const {extractJobFitProfileWithAI}=require('../api/profile-extraction-ai');
const ledger=run.read('budget-ledger.json');
assert(ledger.closed,'Do not overlap acceptance phases');assert(Object.values(ledger.entries).every(x=>x.state==='settled'),'Reconcile unknown usage before continuing');
assert(!fs.existsSync(run.file(reportName)),'Phase exists: inspect results instead of duplicating requests');
const startCost=budget.committed(ledger),phaseCeilingUsd=0.10;
const report={phase,startedAt:new Date().toISOString(),initialCumulativeUsd:startCost,phaseCeilingUsd,scope:'AI extraction function recheck on the ten original synthetic texts; no deployed route or PDF-parser claim',results:[]};
run.write(reportName,report);ledger.closed=false;ledger.resumedAt=new Date().toISOString();ledger.resumedFor=phase;run.write('budget-ledger.json',ledger);
const nativeFetch=global.fetch;let activeCase=null;
global.fetch=async(url,options={})=>{
 assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.method,'POST');
 const body=JSON.parse(options.body),reserved=budget.maximumCost(body),id=phase+'-'+crypto.randomUUID();
 if(budget.committed(run.read('budget-ledger.json'))+reserved-startCost>phaseCeilingUsd)throw Error('PHASE_BUDGET_EXHAUSTED');
 budget.reserve(run.ledger,id,body);activeCase.providerIds.push(id);run.write(reportName,report);run.write(id+'-request.json',body);
 try{const r=await nativeFetch(url,{...options,headers:{...options.headers,'OpenAI-Project':run.read('manifest.json').project}});const data=await r.clone().json();run.write(id+'-response.json',data);budget.settle(run.ledger,id,body,data.usage,{phase,caseIndex:activeCase.index,status:r.status});return r;}
 catch(error){budget.settle(run.ledger,id,body,null,{phase,errorName:error.name});throw error;}
};
(async()=>{for(const old of run.read('profile-checks.json')){
 activeCase={index:old.index,providerIds:[]};report.results.push(activeCase);run.write(reportName,report);const start=Date.now();
 try{activeCase.result=await extractJobFitProfileWithAI(old.sourceText,{extractionQuality:old.response.extraction_text_quality});activeCase.ok=true;}catch(error){activeCase.ok=false;activeCase.error=error.code||error.message;}
 activeCase.elapsedMs=Date.now()-start;run.write(reportName,report);console.log(JSON.stringify({index:activeCase.index,ok:activeCase.ok,error:activeCase.error,providerCalls:activeCase.providerIds.length}));
 if(activeCase.error==='PHASE_BUDGET_EXHAUSTED')break;
}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>{
 global.fetch=nativeFetch;const final=run.read('budget-ledger.json');final.closed=true;final.closedAt=new Date().toISOString();run.write('budget-ledger.json',final);report.completedAt=new Date().toISOString();report.finalCumulativeUsd=budget.committed(final);report.phaseCostEstimateUsd=report.finalCumulativeUsd-startCost;report.unknownUsage=Object.values(final.entries).filter(x=>x.state!=='settled').length;run.write(reportName,report);console.log(JSON.stringify({phaseCostEstimateUsd:report.phaseCostEstimateUsd,cumulativeUsd:report.finalCumulativeUsd,unknownUsage:report.unknownUsage}));
});
