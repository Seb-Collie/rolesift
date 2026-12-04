#!/usr/bin/env node
/** Capture all actual recorded-result tabs in a fresh isolated loopback browser. No provider calls. */
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const exec=promisify(execFile),repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const base=path.join(repo,'marketing/generated/recorded-replay'),provenancePath=path.join(base,'provenance.json');
const sha=value=>crypto.createHash('sha256').update(value).digest('hex'),fileHash=async file=>sha(await fs.readFile(file));
const provenanceBytes=await fs.readFile(provenancePath),provenance=JSON.parse(provenanceBytes);
const session='rolesift-recorded-result',url='http://127.0.0.1:4717/recorded-replay/src/popup/popup.html';
const runId=new Date().toISOString().replaceAll(':','-').replaceAll('.','-'),out=path.join(base,'captures',runId);await fs.mkdir(out,{recursive:true});
async function browser(...args){return(await exec('agent-browser',['--session',session,...args],{cwd:repo,timeout:20000,maxBuffer:4*1024*1024})).stdout;}
async function evaluate(code){const r=JSON.parse(await browser('--json','eval','-b',Buffer.from(code).toString('base64')));assert.equal(r.success,true,r.error);return r.data.result;}
async function originalMockHashes(){const hashes={};for(const folder of ['demo','captures']){const start=path.join(repo,'marketing/generated',folder);async function walk(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await walk(file);else hashes[path.relative(repo,file)]=await fileHash(file);}}try{await walk(start);}catch(error){if(error.code!=='ENOENT')throw error;}}return hashes;}
const originalMockBefore=await originalMockHashes();
async function verifyFiles(){assert.equal(await fileHash(provenancePath),sha(provenanceBytes));assert(Object.keys(provenance.generatedFileHashes||{}).length>0,'Rebuild to bind generated files');for(const [file,expected]of Object.entries(provenance.generatedFileHashes)){assert(!file.includes('..')&&!path.isAbsolute(file));assert.equal(await fileHash(path.join(base,file)),expected,'Generated viewer changed: '+file);}for(const [file,expected]of Object.entries({...provenance.sourceHashes,...provenance.responseHashes}))assert.equal(await fileHash(path.join(repo,file)),expected,`Source/evidence drift: ${file}`);}
if(process.argv.includes('--verify-only')){await verifyFiles();console.log('PASS source, evidence and generated viewer hashes; no browser or network calls');process.exit(0);}
let browserOpened=false;
try{
  await verifyFiles();
  for(const [name,expected] of Object.entries(provenance.fixtureHashes))assert.equal(await fileHash(path.join(repo,'marketing/demos',name)),expected,'Fixture source changed; rebuild replay first');
  const page=await fetch(url);assert.equal(page.status,200);const pageBytes=Buffer.from(await page.arrayBuffer());assert(pageBytes.toString().includes(provenance.label));assert.equal(sha(pageBytes),provenance.generatedFileHashes['src/popup/popup.html'],'Served HTML changed');
  const csp=page.headers.get('content-security-policy')||'';for(const rule of ["default-src 'self'","connect-src 'none'","img-src 'self' data:","frame-src 'none'","form-action 'none'"])assert(csp.includes(rule),'Required CSP missing: '+rule);
  // No browser profile, cookies, external URL, authentication or API key is supplied.
  await browser('close').catch(()=>{});browserOpened=true;await browser('set','viewport','360','900','1');await browser('open',url);
  await browser('wait','--fn',"document.body.dataset.recordedTier === 'quick'");
  const checks=[],captures=[],servedResources=new Set([url]);
  const safety=await evaluate(`(async()=>{const result={};try{await fetch('/forbidden-network-test');result.fetch=false;}catch{result.fetch=true;}for(const key of ['XMLHttpRequest','WebSocket','EventSource']){try{new window[key]('http://127.0.0.1:4717/forbidden-network-test');result[key]=false;}catch{result[key]=true;}}try{navigator.sendBeacon('/forbidden-network-test','test');result.beacon=false;}catch{result.beacon=true;}try{await chrome.runtime.sendMessage({type:'SCAN_JOB'});result.scan=false;}catch{result.scan=true;}return result;})()`);
  assert(Object.values(safety).every(value=>value===true),'A network/scan pathway was not blocked');checks.push({name:'Network and scan methods blocked',pass:true,methods:safety});
  const navigation=await evaluate(`(()=>{const before=location.href,messages=__recordedSafety.messages.length;const link=document.createElement('a');link.href='https://recorded-replay-test.invalid/';document.body.append(link);link.click();link.remove();const action=document.createElement('button');action.dataset.manualResultAction='open-dashboard';document.getElementById('manualResultPanel').append(action);action.click();action.remove();return{unchangedLocation:location.href===before,unchangedMessages:__recordedSafety.messages.length===messages,windowOpenBlocked:window.open('https://recorded-replay-test.invalid/')===null};})()`);
  assert(Object.values(navigation).every(value=>value===true),'Backend action or link escaped replay');checks.push({name:'Links/backend actions/open-window blocked',pass:true,results:navigation});
  for(const tier of ['quick','full','deep']){
    await browser('focus',`[data-replay-tier="${tier}"]`);await browser('press','Enter');await browser('wait','--fn',`document.body.dataset.recordedTier === '${tier}'`);
    const rendered=await evaluate('({tier:globalThis.__recordedRendered.tier,resultJSON:JSON.stringify(globalThis.__recordedRendered.result)})');assert.equal(rendered.tier,tier);assert.equal(sha(rendered.resultJSON),provenance.resultHashes[tier],'Recorded result mutated');
    const tabs=await evaluate('[...document.querySelectorAll("[data-manual-result-tab]")].map(x=>x.dataset.manualResultTab)');assert(tabs.includes('decision'));if(tier==='full')assert(tabs.includes('profile'));if(tier==='deep')assert(tabs.includes('strategy'));
    for(const tab of tabs){
      await browser('focus',`[data-manual-result-tab="${tab}"]`);await browser('press','Enter');
      const state=await evaluate(`(()=>{window.scrollTo(0,0);const label=document.getElementById('recorded-label'),panel=document.getElementById('manualResultPanel'),b=label.getBoundingClientRect();return {label:label.innerText,labelVisible:b.top>=0&&b.bottom<innerHeight,position:getComputedStyle(label).position,selected:document.querySelector('[data-manual-result-tab][aria-selected="true"]')?.dataset.manualResultTab,text:panel.innerText,bodyText:document.body.innerText,overflow:document.documentElement.scrollWidth>innerWidth,network:performance.getEntriesByType('resource').map(x=>x.name)};})()`);
      assert(state.label.includes(provenance.label));assert(state.labelVisible);assert.equal(state.position,'sticky');assert.equal(state.selected,tab);assert.equal(state.overflow,false,'Horizontal overflow');
      assert(state.text.includes('Needs Review'));assert(state.text.includes('Northstar Analytics'));assert(!state.text.includes('[object Object]'));
      assert(!/Saved to your private scan history|credits remaining|credits used|cached replay/i.test(state.bodyText),'Replay implies account/persistence state');
      assert(state.network.every(resource=>new URL(resource).origin==='http://127.0.0.1:4717'),'Non-loopback resource loaded');for(const resource of state.network)servedResources.add(resource);
      if(tab==='decision')assert(state.text.includes('Tableau'));
      const filename=`${tier}-${tab}-recorded.png`;await browser('screenshot','--full',path.join(out,filename));
      const snapshot=await browser('snapshot','-i');await fs.writeFile(path.join(out,`${tier}-${tab}.txt`),snapshot+'\n\n'+state.bodyText);
      if(tab==='decision'){const viewportFile=`${tier}-decision-viewport.png`;await browser('screenshot',path.join(out,viewportFile));captures.push({tier,tab,viewport:true,file:viewportFile,sha256:await fileHash(path.join(out,viewportFile)),visibleRecordedLabel:true});}
      captures.push({tier,tab,file:filename,sha256:await fileHash(path.join(out,filename)),visibleRecordedLabel:true,noHorizontalOverflow:true,resultHash:sha(rendered.resultJSON)});
    }
    checks.push({name:`${tier}: unchanged recorded result and all ${tabs.length} rendered tabs`,pass:true,tabs});
  }
  const finalSafety=await evaluate('globalThis.__recordedSafety');assert.equal(finalSafety.blockedScan,1);assert.equal(finalSafety.messages.filter(x=>x==='SCAN_JOB').length,1,'Unexpected scan attempt');
  const servedFilesVerified={};for(const resource of servedResources){const local=new URL(resource);assert(local.pathname.startsWith('/recorded-replay/'),'Unexpected resource outside replay: '+local.pathname);const relative=decodeURIComponent(local.pathname.slice('/recorded-replay/'.length));assert(provenance.generatedFileHashes[relative],'Unbound served resource: '+relative);const response=await fetch(resource);assert.equal(response.status,200);const actual=sha(Buffer.from(await response.arrayBuffer()));assert.equal(actual,provenance.generatedFileHashes[relative],'Served resource differs from bound bytes');servedFilesVerified[relative]=actual;}
  await verifyFiles();assert.deepEqual(await originalMockHashes(),originalMockBefore,'Original mock history changed');
  const report={passed:true,kind:'actual popup renderer with unchanged accepted synthetic output; offline replay',runId,acceptedSource:provenance.acceptedSource,provenanceSha256:sha(provenanceBytes),providerCalls:0,generatedFilesVerified:Object.keys(provenance.generatedFileHashes).length,servedFilesVerified,originalMockUnchanged:true,originalMockHashes:originalMockBefore,captureScriptSha256:await fileHash(fileURLToPath(import.meta.url)),checks,captures,finalSafety,
    limitations:provenance.limitations,visualReview:'Screenshots created; human/agent image inspection is separate from DOM assertions.'};
  await fs.writeFile(path.join(out,'capture-report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,checks:checks.length,screenshots:captures.length,output:out,providerCalls:0},null,2));
}catch(error){if(browserOpened)await browser('screenshot','--full',path.join(out,'failure.png')).catch(()=>{});await fs.writeFile(path.join(out,'failure.txt'),String(error.stack||error));throw error;}
finally{if(browserOpened)await browser('close').catch(()=>{});}
