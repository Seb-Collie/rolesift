#!/usr/bin/env node
/** Read accepted synthetic artifacts locally; never submit, authenticate, or alter product source. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const input='artifacts/launch-2026-12-02/hosted-beta-upgrade-v19';
const output=path.join(repo,'marketing/generated/recorded-replay');
const label='RECORDED AI RESULT · SYNTHETIC EXAMPLE · OFFLINE REPLAY';
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const read=async file=>JSON.parse(await fs.readFile(path.join(repo,file),'utf8'));
const hashFile=async file=>sha(await fs.readFile(path.join(repo,file)));
const review=await read(input+'/independent-review.json'), accepted=await read(input+'/provenance.json');
assert.equal(review.decision,'PASS_SCOPED_HOSTED_UPGRADE_CACHE_ISOLATION');
assert.equal(review.checks.hostedReportedChecks,57);assert.equal(review.checks.allReportedChecksPassed,true);
assert.equal(review.manualQuality.obviousP0P1Observed,false);
// Bind the independent acceptance record, response bytes and the actual accepted renderer.
for(const [file,expected] of Object.entries(review.evidenceHashes)) assert.equal(await hashFile(file),expected,`Accepted evidence changed: ${file}`);
const sourceHashes={};
for(const [file,expected] of Object.entries(accepted.sourceFiles)) {
  if(!file.startsWith('src/'))continue;
  assert.equal(await hashFile(file),expected,`Accepted renderer changed: ${file}`);sourceHashes[file]=expected;
}
for(const file of ['src/popup/popup.html','src/popup/popup.js','src/popup/popup.css','src/lib/shared.js']) assert(sourceHashes[file]);
const results={},responseHashes={};
for(const tier of ['quick','full','deep']) {
  const file=input+'/'+tier+'-new-response.json', envelope=await read(file);
  responseHashes[file]=await hashFile(file);
  assert.equal(responseHashes[file],review.evidenceHashes[file]);
  assert.equal(envelope.status,200);assert.equal(envelope.body.ok,true);
  assert.equal(envelope.body.result.scanType,tier);assert.equal(envelope.body.result.analysisSource,'openai');
  assert.equal(envelope.attestation.complete,true);assert.equal(envelope.attestation.sourceFingerprint,review.sourceFingerprint);
  // Result content is copied whole, without recreating/correcting outcomes or injecting credit/persistence state.
  results[tier]=envelope.body.result;
  assert(!results[tier].roleSiftMeta?.scanResultId,'Unexpected history identifier: inspect before publishing result-only replay');
}
const payloads=await read(input+'/payloads.json'), payload=JSON.parse(payloads.find(item=>item.id==='quick-new').body);
assert.equal(payload.job_title,results.quick.jobMetadata.title);assert.equal(payload.company,results.quick.jobMetadata.company);
const job={title:payload.job_title,company:payload.company,location:payload.jobMetadata.location,text:payload.job_text,scanQuality:'manual_paste',url:''};
await fs.mkdir(output,{recursive:true});
await fs.cp(path.join(repo,'src'),path.join(output,'src'),{recursive:true});
const popup=path.join(output,'src/popup/popup.html');let html=await fs.readFile(popup,'utf8');
const css=`<style>
#recorded-label{position:sticky;top:0;z-index:2147483647;background:#fff2cb;color:#352900;padding:12px;font:700 12px/1.5 Arial,sans-serif;text-align:center}
#recorded-label small{display:block;font-weight:400;margin-top:5px}body>main.popup{display:none!important}
#recorded-controls{padding:12px;display:flex;gap:6px;flex-wrap:wrap}#recorded-controls button{font:600 12px/1.4 Arial;padding:9px;border:1px solid #8594a6;background:white;border-radius:8px;color:#152039}#recorded-controls button[aria-pressed=true]{background:#163a91;color:white}
#recorded-host{padding:0 12px 16px}.manual-result-actions,.manual-result-footer-actions{display:none!important}
</style>`;
const shell=`<aside id="recorded-label">${label}<small>Recorded result only. No live scan, account, credit charge or save occurs here.</small></aside><nav id="recorded-controls" aria-label="Choose a recorded example"><button data-replay-tier="quick">Quick Check</button><button data-replay-tier="full">Profile Match</button><button data-replay-tier="deep">Application Strategy</button></nav><div id="recorded-host"><p id="recorded-state">Loading offline renderer…</p></div>`;
assert(html.includes('<body>')&&html.includes('<script src="../lib/buildInfo.js"></script>'));
html=html.replace('</head>','<link rel="icon" href="../assets/brand/rolesift-logo.png">'+css+'</head>').replace('<body>','<body>'+shell)
  .replace('<script src="../lib/buildInfo.js"></script>','<script src="recorded-adapter.js"></script><script src="recorded-data.js"></script><script src="../lib/buildInfo.js"></script>')
  .replace('</body>','<script src="recorded-viewer.js"></script></body>');
await fs.writeFile(popup,html);
await fs.writeFile(path.join(output,'src/popup/recorded-data.js'),'globalThis.__recordedData='+JSON.stringify({results,job}).replaceAll('<','\\u003c')+';\n');
for(const name of ['recorded-adapter.js','recorded-viewer.js'])await fs.copyFile(path.join(repo,'marketing/demos',name),path.join(output,'src/popup',name));
const generatedFileHashes={};
async function hashGenerated(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await hashGenerated(file);else generatedFileHashes[path.relative(output,file)]=sha(await fs.readFile(file));}}
await hashGenerated(path.join(output,'src'));
const provenance={generatedFileHashes,kind:'recorded accepted synthetic provider result; actual popup renderer; isolated offline result-only shell',label,
  acceptedSource:accepted.runtimeSource,sourceFingerprint:review.sourceFingerprint,acceptedReviewFile:input+'/independent-review.json',acceptedReviewHash:await hashFile(input+'/independent-review.json'),
  acceptedProvenanceHash:await hashFile(input+'/provenance.json'),responseHashes,sourceHashes,payloadHash:await hashFile(input+'/payloads.json'),
  resultHashes:Object.fromEntries(Object.entries(results).map(([tier,result])=>[tier,sha(JSON.stringify(result))])),
  fixtureHashes:Object.fromEntries(await Promise.all(['recorded-replay.mjs','recorded-adapter.js','recorded-viewer.js'].map(async name=>[name,await hashFile('marketing/demos/'+name)]))),
  providerCalls:0,productionEvidence:false,authEvidence:false,persistenceEvidence:false,
  projection:'Unchanged complete body.result objects. Original response envelopes, attestation IDs and auth/payment state are not loaded into the viewer. Actual result content/tabs are retained. Backend action buttons and original account/form shell are hidden.',
  limitations:['One synthetic job/profile recorded previously; not general accuracy or premium value evidence','No new authentication, credit, saving, backend or live provider operation','Not installed-extension, Store, signed-in browser or current production acceptance','Founder approval required before any external use; preserve recording label in every frame']};
await fs.writeFile(path.join(output,'provenance.json'),JSON.stringify(provenance,null,2)+'\n');
console.log(JSON.stringify({prepared:true,tiers:Object.keys(results),acceptedSource:accepted.runtimeSource,output:path.relative(repo,output),providerCalls:0,originalMockUntouched:true},null,2));
