const assert = require('node:assert/strict');
const {extractJobFitProfileWithAI}=require('../api/profile-extraction-ai');
const fixture=require('./fixtures/profile-extraction/in-progress-certificate.json');
const keys=['OPENAI_API_KEY','OPENAI_PROFILE_MODEL','ROLESIFT_USE_OPENAI_PROFILE','OPENAI_PROFILE_TIMEOUT_MS'];
const oldEnv=Object.fromEntries(keys.map(k=>[k,process.env[k]])),nativeFetch=global.fetch;
Object.assign(process.env,{OPENAI_API_KEY:'synthetic-unit-test-only',OPENAI_PROFILE_MODEL:'gpt-4o-mini',ROLESIFT_USE_OPENAI_PROFILE:'true',OPENAI_PROFILE_TIMEOUT_MS:'30000'});
let requests=[];
function fake(responses){requests=[];global.fetch=async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');requests.push(JSON.parse(options.body));assert.equal(requests.at(-1).store,false,'profile extraction and recovery must opt out of response storage');const response=responses.shift();assert(response,'unexpected extra provider call');return new Response(JSON.stringify(response.body),{status:response.status||200,headers:{'Content-Type':'application/json'}});};}
(async()=>{
 const incomplete={body:{status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[]}};
 fake([incomplete,{body:fixture.providerResponse}]);
 const result=await extractJobFitProfileWithAI(fixture.sourceText);
 assert.equal(requests.length,2);
 assert.deepEqual(result.profile.certifications,['ICA Certificate in Compliance [not attained]']);
 assert.deepEqual(result.profile.cv_facts.certifications,result.profile.certifications);
 assert(result.profile.education_summary.every(x=>!/^Earned ICA/.test(x)));
 const prompt=JSON.parse(requests[0].input[1].content);
 assert(!prompt.requiredJsonShape,'only the schema should define required output fields');
 assert(!requests[0].text.format.schema.required.includes('unsupported_fields_removed'),'backend diagnostics are not provider-authored facts');
 assert.equal(requests[0].max_output_tokens,requests[1].max_output_tokens,'recovery does not silently raise output limits');
 assert(JSON.parse(requests[1].input[1].content).extractionRules.some(x=>x.includes('previous response was incomplete')));
 fake([incomplete,incomplete]);
 await assert.rejects(extractJobFitProfileWithAI(fixture.sourceText),e=>e.code==='OPENAI_PROFILE_OUTPUT_TRUNCATED');
 assert.equal(requests.length,2,'persistent truncation must stop after one retry');
 fake([{status:429,body:{error:{code:'rate_limit_exceeded'}}}]);
 await assert.rejects(extractJobFitProfileWithAI(fixture.sourceText));assert.equal(requests.length,1,'do not multiply provider HTTP failures');
 console.log('PASS captured qualification response, schema consistency, bounded truncation recovery and persistent failure');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.fetch=nativeFetch;for(const k of keys){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k];}});
