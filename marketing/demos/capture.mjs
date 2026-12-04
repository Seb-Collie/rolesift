#!/usr/bin/env node
/** Capture only the isolated local marketing fixture. Never visits production or calls a model. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const fixtures=JSON.parse(await fs.readFile(path.join(root,'demos/fixtures.json'),'utf8'));
const out=path.join(root,'generated/captures');
await fs.mkdir(out,{recursive:true});
const session='rolesift-marketing-capture';
async function browser(...args){const r=await run('agent-browser',['--session',session,...args],{cwd:path.dirname(root),timeout:15000,killSignal:'SIGKILL',maxBuffer:1024*1024});return r.stdout;}
try {
  // Explicit loopback URL; no environment-supplied host, token, cookies or stored browser profile.
  const page=await fetch('http://127.0.0.1:4717/demo/src/popup/popup.html?target=unknown');
  if(!page.ok||!(await page.text()).includes('SIMULATED RESULT'))throw Error('Run demo and serve first; labelled fixture not available.');
  await browser('set','viewport','360','900','1');
  await browser('open','http://127.0.0.1:4717/demo/src/popup/popup.html?target=unknown');
  const snapshot=await browser('snapshot','-i');
  if(!snapshot.includes('Job description'))throw Error('Current popup not ready; inspect fixture compatibility before capture.');
  for(const [selector,value] of Object.entries({'#manualJobText':fixtures.job.text,'#manualJobTitle':fixtures.job.title,'#manualCompany':fixtures.job.company,'#manualLocation':fixtures.job.location,'#manualJobUrl':fixtures.job.url}))await browser('fill',selector,value);
  await browser('focus','[data-scan="quick"]');
  await browser('press','Enter');
  await browser('screenshot','--full',path.join(out,'manual-paste-synthetic.png'));
  await browser('focus','#scanButton');
  await browser('press','Enter');
  let resultSnapshot='';
  for(let attempt=0;attempt<10;attempt++){resultSnapshot=await browser('snapshot','-i');if(resultSnapshot.includes('Scan another job'))break;await new Promise(r=>setTimeout(r,500));}
  if(!resultSnapshot.includes('Scan another job'))throw Error('Synthetic result not rendered; inspect capture-failure diagnostics.');
  await browser('screenshot','--full',path.join(out,'quick-result-simulated.png'));
  await fs.writeFile(path.join(out,'capture-notes.json'),JSON.stringify({kind:'actual local popup UI; synthetic data; deterministic mock result',productionEvidence:false,providerCalls:0,sourceProvenance:'../demo/provenance.json',files:['manual-paste-synthetic.png','quick-result-simulated.png'],limitations:['Not live-provider output','No backend/auth/payment/storage or assessment-quality acceptance','Rebuild and recapture after source changes'],resultAccessibleSnapshot:resultSnapshot},null,2)+'\n');
  console.log('Captured two visibly labelled local fixture screenshots in marketing/generated/captures/. No paid/API calls.');
} catch(error){await browser('screenshot','--full',path.join(out,'capture-failure.png')).catch(()=>{}); const diagnostic=await browser('get','text','body').catch(()=> 'Could not read fixture state'); await fs.writeFile(path.join(out,'capture-failure.txt'),diagnostic); console.error(error.message);process.exitCode=1;}
finally {await browser('close').catch(()=>{});}
