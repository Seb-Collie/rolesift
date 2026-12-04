'use strict';
// Test-only loopback wrapper. Every real OpenAI POST is reserved before forwarding.
const fs=require('node:fs'),http=require('node:http'),crypto=require('node:crypto');
const budget=require('./lib/ai-acceptance-budget'),run=require('./launch-ai-acceptance');
const e=require('dotenv').parse(fs.readFileSync(process.env.ROLESIFT_ACCEPTANCE_ENV_FILE));
for(const k of ['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','OPENAI_API_KEY'])process.env[k]=e[k];
Object.assign(process.env,{NODE_ENV:'test',HOST:'127.0.0.1',PORT:'4183',APP_BASE_URL:'http://127.0.0.1:4183',ROLESIFT_LOCAL_CLOUD_OPT_IN:'I_ACKNOWLEDGE_LOCAL_CLOUD_ACCESS',ROLESIFT_ACQUISITION_MODE:'private_beta',PAID_CHECKOUT_ENABLED:'false',PUBLIC_PAID_CHECKOUT_ENABLED:'false',ROLESIFT_USE_OPENAI:'true',ROLESIFT_USE_OPENAI_PROFILE:'true',OPENAI_MODEL:'gpt-5.4-mini',OPENAI_PROFILE_MODEL:'gpt-4o-mini'});
if(crypto.createHash('sha256').update(e.OPENAI_API_KEY).digest('hex').slice(0,12)!==run.read('manifest.json').apiKeyFingerprint)throw Error('Key changed');
const nativeFetch=global.fetch;
global.fetch=async function(url,options={}){
 const u=new URL(typeof url==='string'?url:url.url||url.href);
 if(u.hostname!=='api.openai.com')return nativeFetch(url,options);
 if(u.href!=='https://api.openai.com/v1/responses'||options.method!=='POST')throw Error('Unbudgeted OpenAI endpoint');
 const body=JSON.parse(options.body),id='live-'+crypto.randomUUID();
 const phaseFile=process.env.ROLESIFT_AI_PHASE_BUDGET_FILE;
 if(phaseFile){
  const phase=run.read(phaseFile),current=budget.committed(run.read('budget-ledger.json'));
  if(phase.closed||!Number.isFinite(phase.maximumUsd)||phase.maximumUsd<=0||!Number.isFinite(phase.initialCumulativeUsd)||current<phase.initialCumulativeUsd||current-phase.initialCumulativeUsd+budget.maximumCost(body)>phase.maximumUsd)throw Error('AI_ACCEPTANCE_PHASE_BUDGET_EXHAUSTED');
 }
 budget.reserve(run.ledger,id,body,false);
 fs.writeFileSync(run.file(id+'-request.json'),JSON.stringify(body),{mode:0o600});
 try{
  const r=await nativeFetch(url,{...options,headers:{...options.headers,'OpenAI-Project':run.read('manifest.json').project}});
  const data=await r.clone().json();
  fs.writeFileSync(run.file(id+'-response.json'),JSON.stringify(data),{mode:0o600});
  budget.settle(run.ledger,id,body,data.usage,{status:r.status,responseId:data.id||null});
  console.log(JSON.stringify({paidRequest:id,status:r.status,costUsd:budget.usageCost(body,data.usage),model:body.model}));return r;
 }catch(error){budget.settle(run.ledger,id,body,null,{errorName:error.name});throw error;}
};
const server=http.createServer(require('../server'));
server.listen(4183,'127.0.0.1',()=>console.log('Budgeted loopback acceptance server on 4183'));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
