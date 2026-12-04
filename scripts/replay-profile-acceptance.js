'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const run=require('./launch-ai-acceptance');
const {extractJobFitProfileWithAI}=require('../api/profile-extraction-ai');
const originalFetch=global.fetch;
const envKeys=['OPENAI_API_KEY','OPENAI_PROFILE_MODEL','ROLESIFT_USE_OPENAI_PROFILE'];const old=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
Object.assign(process.env,{OPENAI_API_KEY:'offline-fixture-only',OPENAI_PROFILE_MODEL:'gpt-4o-mini',ROLESIFT_USE_OPENAI_PROFILE:'true'});
(async()=>{const results=[];for(const captured of run.read('profile-recheck-v1.json').results){
 const source=run.read('profile-checks.json').find(x=>x.index===captured.index),response=run.read(captured.providerIds.at(-1)+'-response.json');
 global.fetch=async()=>new Response(JSON.stringify(response),{status:200});
 const result=await extractJobFitProfileWithAI(source.sourceText);const facts=result.profile.cv_facts,text=JSON.stringify(facts);
 if(captured.index===0)assert(text.includes('SUMIFS'));
 if(captured.index===1){assert(text.includes('React'));assert(text.includes('JavaScript'));assert(text.includes('six months'));}
 if(captured.index===2){assert(text.includes('dplyr'));assert(text.includes('R'));}
 if(captured.index===3){assert(facts.certifications.some(x=>x.includes('ICA')&&x.includes('not attained')));assert(!facts.certifications.includes('ICA Certificate in Compliance'));}
 if(captured.index===4)assert.equal(facts.seniority_level,'recent_graduate');
 if(captured.index===5)assert(text.includes('Windows'));
 if(captured.index===6){assert(text.includes('MSc'));assert(text.includes('Finance'));}
 if(captured.index===7)assert(text.includes('Sociology'));
 if(captured.index===8){assert(text.includes('CAD'));assert(text.includes('test-report'));}
 if(captured.index===9)assert(text.includes('Excel'));
 assert(!facts.leadership_examples.some(x=>/^Completed a team project|^Attended weekly meetings|^Kept a (?:simple )?project task/i.test(x)));
 results.push({index:captured.index,checksPassed:true,profile:result.profile});
}run.write('profile-offline-replay.json',{at:new Date().toISOString(),providerCalls:0,sourceHashes:Object.fromEntries(['api/job-fit-profile-utils.js','api/profile-extraction-ai.js','api/qualification-evidence.js'].map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')])),results});console.log('PASS 10 captured real-model outputs replayed through current extraction; no provider calls');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.fetch=originalFetch;for(const k of envKeys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}});
