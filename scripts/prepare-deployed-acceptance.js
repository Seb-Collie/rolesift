'use strict';
// Offline preparation; creates an instrumented COPY, never edits release runtime.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const budget=require('./lib/deployed-acceptance-budget');
const run=process.argv[2]||'hosted-success-v19';
if(!/^[a-z0-9-]{1,60}$/.test(run))throw Error('Invalid run name');
const root=path.resolve(__dirname,'..'),out=path.join(root,'artifacts/launch-2026-12-02',run);
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
if(fs.existsSync(out))throw Error('Frozen phase exists; do not overwrite');
const phase=run+'-20261202',copy='/private/tmp/rolesift-'+run;
if(fs.existsSync(copy))throw Error('Deployment copy already exists');
const ledgerFile=path.join(root,'artifacts/launch-2026-12-01/ai-acceptance/budget-ledger.json');
const ledger=JSON.parse(fs.readFileSync(ledgerFile));if(!ledger.closed||Object.values(ledger.entries).some(e=>e.state!=='settled'))throw Error('Prior usage unresolved');
const files=execFileSync('git',['ls-files','-z'],{cwd:root}).toString().split('\0').filter(Boolean);
fs.mkdirSync(copy,{mode:0o700});fs.mkdirSync(out,{recursive:true,mode:0o700});
for(const f of files){if(f.startsWith('.git')||f.startsWith('.env')||f.startsWith('artifacts/')||f.startsWith('docs/')||f.startsWith('marketing/'))continue;const src=path.join(root,f);if(!fs.statSync(src).isFile())continue;const dest=path.join(copy,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(src,dest);}
const entry=`'use strict';\nconst {createObserver}=require('./_acceptance-observer');\nconst policy=require('./_acceptance-policy.json');\nconst observer=createObserver({policy,secret:process.env.ROLESIFT_ACCEPTANCE_SECRET,deploymentId:process.env.VERCEL_DEPLOYMENT_ID,projectId:process.env.ROLESIFT_ACCEPTANCE_OPENAI_PROJECT,nativeFetch:global.fetch});\nglobal.fetch=observer.fetch;\nmodule.exports=observer.wrap(require('../server'));\n`;
const observer=fs.readFileSync(path.join(root,'scripts/lib/deployed-acceptance-observer.js'));
fs.writeFileSync(path.join(copy,'api/index.js'),entry);fs.writeFileSync(path.join(copy,'api/_acceptance-observer.js'),observer);
const sourceFiles=files.filter(f=>f==='server.js'||f==='vercel.json'||f==='package.json'||f==='package-lock.json'||f.startsWith('api/')||f.startsWith('site/')||f.startsWith('src/')).sort();
const hashes=Object.fromEntries(sourceFiles.map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]));
const provenance={runtimeSource:execFileSync('git',['rev-parse','HEAD'],{cwd:root}).toString().trim(),sourceFiles:hashes,observerSha:sha(observer),instrumentedEntrySha:sha(entry)};
const sourceFingerprint=sha(JSON.stringify(provenance));
const fixture=JSON.parse(fs.readFileSync(path.join(root,'artifacts/launch-2026-12-01/ai-acceptance/cases.json')))[0];
const payloads=[];
for(const replay of [false,true])for(const mode of ['quick','full','deep']){
 const body={scan_type:mode,scan_input_mode:'manual_paste',source_mode:'manual_paste',job_text:fixture.jobDescription,job_title:fixture.title,company:fixture.company,jobMetadata:{title:fixture.title,company:fixture.company,location:fixture.location},request_id:crypto.randomUUID()};
 payloads.push({id:mode+(replay?'-cache':'-new'),providerAllowed:!replay,body:JSON.stringify(body)});
}
const manifest={phase,sourceFingerprint,invocations:payloads.map(x=>({id:x.id,requestBodyHash:sha(x.body),providerAllowed:x.providerAllowed})),envelope:{...budget.ENVELOPE}};
manifest.manifestSha=budget.policyHash(manifest);
const write=(name,value)=>fs.writeFileSync(path.join(out,name),JSON.stringify(value,null,2)+'\n',{mode:0o600});
write('policy.json',manifest);write('payloads.json',payloads);write('provenance.json',provenance);write('initial-ledger.json',ledger);
fs.writeFileSync(path.join(copy,'api/_acceptance-policy.json'),JSON.stringify(manifest));
fs.writeFileSync('/private/tmp/rolesift-'+run+'.secret',crypto.randomBytes(48).toString('base64url'),{mode:0o600,flag:'wx'});
const maximumUsd=budget.estimate({...manifest,deploymentId:'dpl_preparation'}).maximumUsd;
const initialUsd=require('./lib/ai-acceptance-budget').committed(ledger);
write('estimate.json',{expectedUsd:[0.03,0.12],maximumUsd,initialUsd,maximumCumulativeUsd:initialUsd+maximumUsd,workingCeilingUsd:ledger.workingCeilingUsd,tariffSource:'https://developers.openai.com/api/docs/models/gpt-5.4-mini',tariffVerified:'2026-12-02',instrumented:true,copy,ledgerSha:sha(fs.readFileSync(ledgerFile))});
console.log(JSON.stringify({phase,copy,sourceFingerprint,maximumUsd,maximumCumulativeUsd:initialUsd+maximumUsd}));
