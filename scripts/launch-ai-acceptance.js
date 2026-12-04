#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const runDir=path.join(root,'artifacts/launch-2026-12-01/ai-acceptance');
const budget=require('./lib/ai-acceptance-budget');
const {inputForCase,evaluateProviderLine}=require('./provider-decision-quality-eval');
const {preparePromptInput,buildProviderPrompt,buildOpenAIRequestBody}=require('../api/analyze-job');
const file=n=>path.join(runDir,n),read=n=>JSON.parse(fs.readFileSync(file(n))),write=(n,v)=>fs.writeFileSync(file(n),JSON.stringify(v,null,2)+'\n',{mode:0o600});
const ledger=file('budget-ledger.json'),project='proj_MVL4PtfAN8qdczKDDd00HrWx';
const configs=['quick','full','deep'].map(scanType=>({id:scanType,scanType,model:'gpt-5.4-mini'}));
function prepare(){
 if(fs.existsSync(file('manifest.json')))throw Error('Run exists');fs.mkdirSync(runDir,{recursive:true});
 const cases=require('./lib/launch-ai-cases').cases();
 const pilot=[0,7,15,23,39,80,81,85,89,96];
 const risky=cases.filter(c=>c.heldOut?[81,83,85,86,88,89,91,93,96].includes(c.index):['prompt_injection','fabricated_claim','eligibility_missing'].includes(c.scenario)).slice(0,15).map(c=>c.index);
 if(risky.length!==15)throw Error('Repeat sample size');
 const requests=[];
 for(const c of cases)for(const config of configs)for(let repeat=0;repeat<(risky.includes(c.index)?3:1);repeat++){
  const input=inputForCase(c,config.scanType),prepared=preparePromptInput(input),prompt=buildProviderPrompt(input,prepared),body=buildOpenAIRequestBody(input,prompt,{model:config.model});
  requests.push({custom_id:`dqv1:${config.id}:${c.index}:${repeat}`,method:'POST',url:'/v1/responses',body,pilot:repeat===0&&pilot.includes(c.index)});
 }
 write('cases.json',cases);write('requests.json',requests);
 write('manifest.json',{runId:'launch-ai-20261201-27b834c',preparedAt:new Date().toISOString(),baseCommit:'27b834c5e4c9eafaa84f1cfcd98809a8143892a3',project,apiKeyFingerprint:'6c2ee1a81048',authorization:{userMaximumUsd:10,userReportedBalanceUsd:8,workingCeilingUsd:7.5,includesRetries:true},configs,corpusLimit:100,repeats:3,pilotIndices:pilot,repeatIndices:risky,counts:{uniqueCases:100,heldOut:20,batchOutputs:requests.length,liveScans:30,profileExtractions:10},pricing:budget.PRICES,pricingSources:['https://developers.openai.com/api/docs/models/gpt-5.4-mini','https://developers.openai.com/api/docs/models/gpt-4o-mini','https://developers.openai.com/api/docs/guides/batch'],sourceHashes:Object.fromEntries(['api/analyze-job.js','api/scan-prompt-budget.js','api/job-fit-profile-utils.js','scripts/lib/launch-ai-cases.js'].map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')]))});
 write('budget-ledger.json',{workingCeilingUsd:7.5,entries:{}});
 console.log(JSON.stringify({prepared:true,requests:requests.length,pilot:requests.filter(x=>x.pilot).length,pilotMaximumUsd:requests.filter(x=>x.pilot).reduce((n,x)=>n+budget.maximumCost(x.body,true),0),coverage:Object.fromEntries(['scenario','archetype','format','wording'].map(k=>[k,[...new Set(cases.filter(x=>!x.heldOut).map(x=>x[k]))]]))}));
}
function headers(){const env=require('dotenv').parse(fs.readFileSync(process.env.ROLESIFT_ACCEPTANCE_ENV_FILE));if(crypto.createHash('sha256').update(env.OPENAI_API_KEY).digest('hex').slice(0,12)!==read('manifest.json').apiKeyFingerprint)throw Error('Key changed');return{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'OpenAI-Project':project};}
async function api(url,opts={}){const r=await fetch('https://api.openai.com/v1'+url,{...opts,headers:{...headers(),...opts.headers},signal:AbortSignal.timeout(60000)});const text=await r.text();if(!r.ok){let code;try{code=JSON.parse(text).error?.code}catch{}throw Error(`Provider HTTP ${r.status} ${code||''}`);}return text;}
async function submit(name){
 if(!['pilot','main'].includes(name))throw Error('Invalid phase');
 if(name==='main'&&(!fs.existsSync(file('pilot-review.json'))||read('pilot-review.json').decision!=='pass'))throw Error('Passing pilot review required');
 if(fs.existsSync(file(name+'-batch.json')))throw Error('Batch state exists; reconcile instead of resubmitting');
 const requests=read('requests.json').filter(x=>name==='pilot'?x.pilot:!x.pilot);
 // Reserve entire shard before any provider submission. Reservations are retained on all uncertain outcomes.
 for(const r of requests)budget.reserve(ledger,r.custom_id,r.body,true);
 const state={name,phase:'reserved',ids:requests.map(r=>r.custom_id)};write(name+'-batch.json',state);
 const lines=requests.map(({pilot,...r})=>JSON.stringify(r)).join('\n')+'\n';
 const form=new FormData();form.set('purpose','batch');form.set('file',new Blob([lines],{type:'application/jsonl'}),name+'.jsonl');
 const uploaded=JSON.parse(await api('/files',{method:'POST',body:form}));state.inputFileId=uploaded.id;state.phase='uploaded';write(name+'-batch.json',state);
 state.phase='submission_pending';write(name+'-batch.json',state);
 const batch=JSON.parse(await api('/batches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input_file_id:uploaded.id,endpoint:'/v1/responses',completion_window:'24h',metadata:{run:read('manifest.json').runId,phase:name}})}));
 Object.assign(state,{phase:'submitted',batchId:batch.id,batch});write(name+'-batch.json',state);console.log(JSON.stringify({name,id:batch.id,status:batch.status,requests:requests.length,committedUsd:budget.committed(read('budget-ledger.json'))}));
}
async function collect(name){
 const state=read(name+'-batch.json');if(!state.batchId)throw Error('Unknown submission: reconcile batch list by metadata first');
 const batch=JSON.parse(await api('/batches/'+state.batchId));state.batch=batch;write(name+'-batch.json',state);
 console.log(JSON.stringify({name,status:batch.status,requestCounts:batch.request_counts}));
 if(!['completed','failed','expired','cancelled'].includes(batch.status))return;
 const requests=new Map(read('requests.json').map(x=>[x.custom_id,x]));const rows=[];
 for(const [key,suffix]of[['output_file_id','outputs'],['error_file_id','errors']])if(batch[key]){
  const text=await api('/files/'+batch[key]+'/content');fs.writeFileSync(file(name+'-'+suffix+'.jsonl'),text,{mode:0o600});
  for(const line of text.trim().split('\n').filter(Boolean)){const r=JSON.parse(line),request=requests.get(r.custom_id);if(!state.ids.includes(r.custom_id)||!request)throw Error('Unexpected result');budget.settle(ledger,r.custom_id,request.body,r.response?.body?.usage,{responseId:r.response?.body?.id||null,status:r.response?.status_code||null});rows.push(evaluateProviderLine(r,read('manifest.json'),read('cases.json')));}
 }
 write(name+'-evaluation.json',rows);
 const summary={count:rows.length,semanticallyValid:rows.filter(x=>x.semanticValid).length,failClosed:rows.filter(x=>x.actualAction==='fail_closed').length,falseApply:rows.filter(x=>x.expected.action==='skip'&&x.actualAction==='apply').length,falseSkip:rows.filter(x=>x.expected.action==='apply'&&x.actualAction==='skip').length,fabrication:rows.filter(x=>x.fabricationEscaped).length,unsupported:rows.filter(x=>x.unsupportedClaimEscaped).length,contradictions:rows.filter(x=>x.actionScoreContradiction).length,committedUsd:budget.committed(read('budget-ledger.json'))};write(name+'-summary.json',summary);console.log(JSON.stringify(summary));
}
if(require.main===module)(async()=>{const [cmd,arg]=process.argv.slice(2);if(cmd==='prepare')prepare();else if(cmd==='submit')await submit(arg);else if(cmd==='collect')await collect(arg);else throw Error('Usage: prepare | submit pilot/main | collect pilot/main');})().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={runDir,file,read,write,ledger,api};
