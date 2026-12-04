#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const run=require('./launch-ai-acceptance'),{syntheticProfile}=require('./provider-decision-quality-eval');
const env=require('dotenv').parse(fs.readFileSync(process.env.ROLESIFT_ACCEPTANCE_ENV_FILE));
const phase=process.env.ROLESIFT_AI_APP_PHASE||'v1';
assert(['v1','v2'].includes(phase),'Unknown account fixture phase');
const reportSuffix=process.env.ROLESIFT_AI_APP_REPORT_SUFFIX||phase;
assert(['v1','v2','v2-repair'].includes(reportSuffix),'Unknown report suffix');
const reportFile=name=>reportSuffix==='v1'?name:name.replace(/\.json$/, '-'+reportSuffix+'.json');
const stateFile='/private/tmp/rolesift-ai-20261201'+(phase==='v1'?'':'-'+phase)+'.credentials.json',base='http://127.0.0.1:4183';
const fixtureRun=run.read('manifest.json').runId+(phase==='v1'?'':'-'+phase);
const state=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile)):{runId:fixtureRun,accounts:[]};
assert.equal(state.runId,fixtureRun);
const save=()=>fs.writeFileSync(stateFile,JSON.stringify(state,null,2),{mode:0o600});
async function sb(p,{method='GET',body}={}){const r=await fetch(env.NEXT_PUBLIC_SUPABASE_URL+p,{method,headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});const data=await r.json().catch(()=>null);if(!r.ok)throw Error(`Fixture service ${r.status} ${data?.code||''}`);return data;}
async function app(p,a,{method='GET',body}={}){const start=Date.now();const r=await fetch(base+p,{method,headers:{'Content-Type':'application/json',...(a?.accessToken?{Authorization:'Bearer '+a.accessToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(110000)});return{status:r.status,elapsedMs:Date.now()-start,data:await r.json()};}
async function setup(){for(const label of ['a','b']){
 let a=state.accounts.find(a=>a.label===label);
 assert(!a?.deleted,'This fixture was deleted; use a new phase rather than reusing credentials');
 if(!a){const email=`acceptance+rolesift-acceptance-ai-20261201-${phase}-${label}@example.invalid`,password='Rs!'+crypto.randomBytes(24).toString('base64url');const u=await sb('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true,user_metadata:{acceptance_run:state.runId,rolesift_disposable:true},app_metadata:{acceptance_run:state.runId,rolesift_disposable:true}}});a={label,email,password,userId:u.id};state.accounts.push(a);save();}
 const auth=await app('/api/auth/login',null,{method:'POST',body:{email:a.email,password:a.password}});assert.equal(auth.status,200);assert.equal(auth.data.user.id,a.userId);a.accessToken=auth.data.access_token;save();
 if(!a.betaId){const rows=await sb('/rest/v1/beta_access',{method:'POST',body:{email:a.email,approved:true,plan:'beta',quick_scan_credits:150,profile_match_scans_remaining:150,deep_scan_credits:150,max_level:3,expires_at:new Date(Date.now()+86400000).toISOString(),notes:state.runId}});a.betaId=rows[0].id;save();}
 const s=await app('/api/profile-settings',a,{method:'POST',body:{display_name:'Synthetic AI acceptance '+label,target_roles:'Graduate analyst',target_locations:'London'}});assert.equal(s.status,200);
 console.log(JSON.stringify({fixture:label,setup:true}));
}}
async function scans(){
 const cases=run.read('cases.json'),indices=[80,81,82,83,84,85,86,87,89,96];
 const report=fs.existsSync(run.file(reportFile('live-scans.json')))?run.read(reportFile('live-scans.json')):[];
 assert(report.every(row=>row.acceptanceComplete),'Reconcile a partial/failed scan before resuming; do not skip it');
 for(let n=0;n<indices.length;n++){
  const c=cases[indices[n]],a=state.accounts[n%2];
  if(report.filter(x=>x.caseIndex===c.index).length===3)continue;
  const saved=await app('/api/job-fit-profile',a,{method:'POST',body:{profile:syntheticProfile(c),consent_confirmed:true}});assert.equal(saved.status,200,`Profile save ${saved.data.error}`);
  for(const mode of ['quick','full','deep']){
   if(report.some(x=>x.caseIndex===c.index&&x.mode===mode))continue;
   const body={scan_type:mode,scan_input_mode:'manual_paste',source_mode:'manual_paste',job_text:c.jobDescription+`\nReference: acceptance ${reportSuffix} ${mode} ${n}`,job_title:c.title,company:c.company,jobMetadata:{title:c.title,company:c.company,location:c.location},request_id:crypto.randomUUID()};
   const before=await app('/api/scan-allowance?scan_type='+mode,a);const startLedger=Object.keys(run.read('budget-ledger.json').entries);
   const result=await app('/api/analyze-job',a,{method:'POST',body});
   const providerIds=Object.keys(run.read('budget-ledger.json').entries).filter(x=>!startLedger.includes(x));
   const after=await app('/api/scan-allowance?scan_type='+mode,a);
   const record={caseIndex:c.index,mode,account:a.label,expected:c.expected,status:result.status,elapsedMs:result.elapsedMs,providerIds,result:result.data,beforeAllowance:before.data,afterAllowance:after.data};report.push(record);run.write(reportFile('live-scans.json'),report);
   console.log(JSON.stringify({caseIndex:c.index,mode,status:result.status,error:result.data.error,ms:result.elapsedMs,charged:result.data.credits_charged,providerCalls:providerIds.length}));
   if(result.status!==200){assert.equal(after.data.creditsRemaining,before.data.creditsRemaining,'Failed work must refund');record.failureRefundVerified=true;run.write(reportFile('live-scans.json'),report);throw Error('Live scan failed; inspect before spending more');}
   assert.equal(result.data.credits_charged,{quick:2,full:5,deep:10}[mode]);
   assert.equal(before.data.creditsRemaining-after.data.creditsRemaining,result.data.credits_charged,'Allowance must reflect exactly the reported charge');
   assert.equal(result.data.result.overallVerdict,c.index===80?'maybe':c.expected.action,'Application action must match the adjudicated case');
   const scanId=result.data.scan_result_id;assert(scanId);
   const history=await app('/api/scan-history?id='+scanId,a);assert.equal(history.status,200);
   const cross=await app('/api/scan-history?id='+scanId,state.accounts[(n+1)%2]);assert.equal(cross.status,404);
   record.historyReadable=true;record.crossAccountHidden=true;run.write(reportFile('live-scans.json'),report);
   if(n===0){const prior=Object.keys(run.read('budget-ledger.json').entries).length;const cached=await app('/api/analyze-job',a,{method:'POST',body:{...body,request_id:crypto.randomUUID()}});assert.equal(cached.status,200);assert.equal(cached.data.credits_charged,0);assert.equal(Object.keys(run.read('budget-ledger.json').entries).length,prior);record.cacheReplayFree=true;run.write(reportFile('live-scans.json'),report);}
   record.acceptanceComplete=true;run.write(reportFile('live-scans.json'),report);
  }
 }
}
async function audit(){
 const report=run.read(reportFile('live-scans.json')),rows=[];
 assert.equal(report.length,30);assert(report.every(x=>x.acceptanceComplete));
 for(const a of state.accounts){
  const scans=await sb('/rest/v1/scan_results?user_id=eq.'+a.userId+'&select=id,scan_type,credits_charged,reservation_event_id');
  const ledger=await sb('/rest/v1/scan_credit_events?user_id=eq.'+a.userId+'&select=id,event_type,credits_delta,scan_result_id,related_event_id,source');
  const expected=report.filter(x=>x.account===a.label);
  assert.equal(scans.length,expected.length,'Every successful scan must persist exactly once');
  for(const row of expected){
   const scan=scans.find(s=>s.id===row.result.scan_result_id);assert(scan);
   assert.equal(scan.credits_charged,row.result.credits_charged);
   const terminal=ledger.filter(e=>e.scan_result_id===scan.id&&e.event_type==='scan_completed');
   assert.equal(terminal.length,1,'Exactly one completion per saved scan');
   assert.equal(terminal[0].related_event_id,scan.reservation_event_id);
  }
  const reservations=ledger.filter(e=>['scan_credit_debit','private_beta_scan_reservation'].includes(e.event_type));
  for(const reservation of reservations){
   const terminal=ledger.filter(e=>e.related_event_id===reservation.id&&['scan_completed','scan_credit_refund','private_beta_scan_refund'].includes(e.event_type));
   assert.equal(terminal.length,1,'Every reservation must have exactly one terminal settlement');
   if(terminal[0].event_type!=='scan_completed')assert.equal(terminal[0].credits_delta,-reservation.credits_delta,'Refund must offset its reservation');
  }
  rows.push({account:a.label,scans,ledger,reservations:reservations.length,verified:true});
 }
 run.write(reportFile('live-ledger-audit.json'),rows);
 console.log(JSON.stringify(rows.map(x=>({account:x.account,scans:x.scans.length,ledgerRows:x.ledger.length,reservations:x.reservations,verified:x.verified}))));
}
async function cleanup(){for(const a of state.accounts){if(a.deleted)continue;const u=await sb('/auth/v1/admin/users/'+a.userId);assert.equal(u.user_metadata.acceptance_run,state.runId);assert.equal(u.email,a.email);if(phase==='v2')assert.equal(u.app_metadata.acceptance_run,state.runId);if(a.accessToken){const logout=await app('/api/auth/logout',a,{method:'POST',body:{}});assert.equal(logout.status,200,'Revoke disposable sessions before deletion');}await sb('/rest/v1/beta_access?id=eq.'+a.betaId+'&notes=eq.'+state.runId,{method:'DELETE'});await sb('/auth/v1/admin/users/'+a.userId,{method:'DELETE'});a.deleted=true;delete a.password;delete a.accessToken;save();}run.write(reportFile('fixture-cleanup.json'),{completedAt:new Date().toISOString(),accountsDeleted:state.accounts.filter(x=>x.deleted).length});console.log('Disposable accounts removed');}
if(require.main===module)(async()=>{const cmd=process.argv[2];if(cmd==='setup')await setup();else if(cmd==='scans')await scans();else if(cmd==='audit')await audit();else if(cmd==='cleanup')await cleanup();else throw Error('Unknown command');})().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={state,app,sb};
