#!/usr/bin/env node
/** Offline-only marketing preparation. No dependencies, credentials, provider calls, posting or analytics upload. */
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(root);
const generated = path.join(root, 'generated');
const read = (p) => fs.readFile(path.join(root, p), 'utf8');
const write = async (p, value) => { const dest = path.join(root, p); await fs.mkdir(path.dirname(dest), {recursive:true}); await fs.writeFile(dest, value); };
const esc = (s) => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const csvCell = (v) => '"'+String(v ?? '').replaceAll('"','""')+'"';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function csvParse(s) {
  const rows=[]; let row=[], cell='', quote=false;
  for (let i=0;i<s.length;i++) { const c=s[i]; if(c==='"') { if(quote && s[i+1]==='"'){ cell+='"';i++; } else quote=!quote; } else if(c===','&&!quote){row.push(cell);cell='';} else if(c==='\n'&&!quote){row.push(cell.replace(/\r$/,'')); if(row.some(Boolean)) rows.push(row);row=[];cell='';} else cell+=c; }
  if(quote) throw Error('Unclosed CSV quote');
  if(cell||row.length){row.push(cell);rows.push(row);}
  if(!rows.length)return [];
  const [headers,...data]=rows; return data.map((values,n)=>{if(values.length!==headers.length)throw Error(`CSV row ${n+2} has ${values.length} fields; expected ${headers.length}`);return Object.fromEntries(headers.map((h,i)=>[h,values[i]]));});
}
function wrapped(s, width=32) {
  const lines=[]; let line='';
  for(const word of String(s).split(/\s+/)){if((line+' '+word).trim().length>width&&line){lines.push(line);line=word;}else line=(line+' '+word).trim();}
  if(line)lines.push(line);return lines;
}
function svgText(lines,x,y,size,lineHeight,color,weight=400){return `<text x="${x}" y="${y}" fill="${color}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}">${lines.map((l,i)=>`<tspan x="${x}" dy="${i?lineHeight:0}">${esc(l)}</tspan>`).join('')}</text>`;}
function slideSVG(item, slide, n, logo) {
  const title=wrapped(slide.title,26), body=wrapped(slide.body,34);
  if(title.length>5||body.length>8) throw Error(`${item.id}/${n}: slide copy exceeds safe text layout`);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350"><title>${esc(item.title)} — ${n}/6 — draft</title><rect width="1080" height="1350" fill="#070b1c"/><rect x="72" y="72" rx="18" width="325" height="52" fill="#101a3a"/>${svgText(['DRAFT · REVIEW REQUIRED'],92,106,19,24,'#ffffff',700)}<image href="data:image/png;base64,${logo}" x="700" y="65" width="300" height="88" preserveAspectRatio="xMidYMid meet"/><rect x="72" y="191" width="112" height="8" rx="4" fill="#3465e8"/>${svgText(title,72,286,64,77,'#ffffff',700)}${svgText(body,72,355+title.length*77,38,54,'#d8e1f0')}<line x1="72" x2="1008" y1="1190" y2="1190" stroke="#33405e"/>${svgText(['READ THE REQUIREMENTS. CHECK YOUR EVIDENCE.'],72,1240,20,28,'#b5c3dd',600)}${svgText([`${item.id}  ·  ${n} / 6`],72,1290,23,28,'#b5c3dd')}${svgText(['RoleSift'],830,1290,23,28,'#ffffff',700)}</svg>\n`;
}
async function validate(lib) {
  const errors=[], ids=new Set();
  const expected={videos:20,demos:10,carousels:10,founderIdeas:10,hooks:10,launchDrafts:4};
  for(const [group,min] of Object.entries(expected)) {
    if(!Array.isArray(lib[group])||lib[group].length<min){errors.push(`${group}: needs at least ${min}`);continue;}
    for(const item of lib[group]) {
      if(!item.id||ids.has(item.id)) errors.push(`missing/duplicate id ${item.id}`);ids.add(item.id);
      if(['videos','demos','carousels','founderIdeas'].includes(group)){
        for(const field of ['title','audience','pillar','hook','cta','caption','hypothesis','status','platforms','format','duration','funnelStage','productionDifficulty','requiredAssets','visualDirection','releaseGate','metric']) if(!item[field]?.length) errors.push(`${item.id}: missing ${field}`);
        if(item.status!=='draft_requires_founder_approval')errors.push(`${item.id}: publication status cannot be changed by this tool`);
      }
      if(['videos','demos'].includes(group)&&(!item.script||item.script.split(/\s+/).length<45||item.shots?.length<3))errors.push(`${item.id}: incomplete spoken script or shot list`);
      if(group==='carousels'&&(item.slides?.length!==6||item.slides.some(s=>!s.title||!s.body))) errors.push(`${item.id}: needs six complete slides`);
      if(group==='founderIdeas'&&(!item.truthCondition||!item.recordingPrompt))errors.push(`${item.id}: missing truthful recording conditions`);
      if(group==='launchDrafts'&&(!item.gate||!item.copy))errors.push(`${item.id}: missing approval gate or draft copy`);
    }
  }
  for(const hook of lib.hooks)if(!ids.has(hook.contentId))errors.push(`${hook.id}: unknown target`);
  const calendar=csvParse(await read('content/calendar.csv'));
  if(calendar.length!==30||new Set(calendar.map(x=>x.day)).size!==30)errors.push('calendar needs 30 unique days');
  for(const row of calendar)if(row.content_id!=='REVIEW'&&!ids.has(row.content_id))errors.push(`calendar unknown content ${row.content_id}`);
  if(/(?:£|GBP\s*)(?:7\.99|4\.99|8\.99|14\.99)|60\s+scans/i.test(JSON.stringify(lib)))errors.push('Unapproved subscription pricing found in public draft library');
  if(!lib.demos.every(x=>/simulat|synthetic/i.test(x.caption)&&x.releaseGate))errors.push('Demo labels or release gates missing');
  const result={status:errors.length?'failed':'passed',preparedAt:lib.preparedAt,counts:Object.fromEntries(Object.keys(expected).map(k=>[k,lib[k].length])),videoConcepts:lib.videos.length+lib.demos.length,completeSpokenScripts:lib.videos.length+lib.demos.length,carouselSlides:lib.carousels.reduce((n,c)=>n+c.slides.length,0),calendarDays:calendar.length,corePosts:calendar.filter(x=>x.priority==='core').length,errors,limits:['Structural and layout checks only; not factual, legal, launch or model-quality certification','Human review and current-product capture remain required']};
  await write('reports/validation.json',JSON.stringify(result,null,2)+'\n');
  if(errors.length)throw Error(errors.join('\n'));
  return {result,calendar};
}
function cardMarkdown(item) {
  let s=`# ${item.id} — ${item.title}\n\nDRAFT — founder approval required.\n\n`;
  for(const k of ['audience','pillar','platforms','format','duration','funnelStage','productionDifficulty','hypothesis','metric','releaseGate','requiredAssets']) s+=`- **${k}:** ${Array.isArray(item[k])?item[k].join('; '):item[k]}\n`;
  s+=`\n## Hook\n\n${item.hook}\n`;
  if(item.script)s+=`\n## Full spoken script\n\n${item.script}\n\n## Shot list\n\n${item.shots.map(x=>'- '+x).join('\n')}\n`;
  if(item.slides)s+=`\n## Full slide copy\n\n${item.slides.map((x,i)=>`### Slide ${i+1}: ${x.title}\n\n${x.body}`).join('\n\n')}\n`;
  if(item.truthCondition)s+=`\n## Truth condition\n\n${item.truthCondition}\n\n## Recording prompt\n\n${item.recordingPrompt}\n`;
  return s+`\n## Visual direction\n\n${item.visualDirection}\n\n## CTA\n\n${item.cta}\n\n## Caption\n\n${item.caption}\n\n## Production checklist\n\n- [ ] Verify the claim and release gate against current evidence.\n- [ ] Capture/record required assets with synthetic data.\n- [ ] Add readable captions; check crop and sound-off comprehension.\n- [ ] Recheck all frames for personal data and misleading implications.\n- [ ] Founder approves the final export and destination.\n- [ ] Record actual publication and aggregate metrics manually, if published.\n`;
}
async function performanceReport() {
  const rows=csvParse(await read('reports/performance.csv'));
  const fields=['impressions','views','three_second_views','completed_views','saves','shares','profile_visits','link_clicks','landing_page_visits','signups','profile_completed','first_scan','paid_conversions','revenue_gbp','spend_gbp','production_minutes'];
  for(const [i,row] of rows.entries()){
    if(!row.content_id||!row.platform||!row.published_at||!row.window_hours)throw Error(`Performance row ${i+2}: identify content, platform, date and window`);
    for(const f of [...fields,'window_hours'])if(row[f]!==''&&(!Number.isFinite(Number(row[f]))||Number(row[f])<0))throw Error(`Performance row ${i+2}: ${f} must be blank or nonnegative numeric`);
    if(fields.filter(f=>!['revenue_gbp','spend_gbp','production_minutes'].includes(f)).some(f=>row[f]!==''&&!Number.isInteger(Number(row[f]))))throw Error(`Performance row ${i+2}: counts must be whole numbers`);
    if(['landing_page_visits','signups','profile_completed','first_scan','paid_conversions','revenue_gbp'].some(f=>row[f]!=='')&&!row.attribution_basis)throw Error(`Performance row ${i+2}: conversion counts require an attribution basis`);
  }
  let out='# Marketing performance — supplied aggregates only\n\nNo events are collected or uploaded by this tool. Blank means unmeasured, not zero. Metrics from different platform definitions or windows are not combined into a conversion claim.\n\n';
  if(!rows.length)out+='**Not measured:** no published-content performance rows supplied. No winner, CAC, conversion rate or ROI can be reported.\n';
  else {
    out+='| Content | Platform | Window h | Views | Saves / 1,000 views | Completion rate | Attribution |\n|---|---|---:|---:|---:|---:|---|\n';
    for(const r of rows){const ratio=(a,b,m=1)=>r[a]!==''&&Number(r[b])>0?(Number(r[a])/Number(r[b])*m).toFixed(1):'unmeasured';out+=`| ${esc(r.content_id)} | ${esc(r.platform)} | ${r.window_hours} | ${r.views||'unmeasured'} | ${ratio('saves','views',1000)} | ${ratio('completed_views','views',100)}${r.completed_views!==''&&Number(r.views)>0?'%':''} | ${esc(r.attribution_basis)||'none supplied'} |\n`;}
    out+='\nThese are descriptive row-level figures. No causal attribution or statistical significance is inferred. Inspect source exports, dates and denominator definitions before deciding what to repeat.\n';
  }
  out+='\nProduct funnel attribution remains unverified: the current site dispatches a local browser event but this marketing workflow installs no collection system.\n';
  await write('reports/performance-report.md',out);return rows.length;
}
async function build() {
  const source=await read('content/library-source.json'),lib=JSON.parse(source);
  const {result,calendar}=await validate(lib);
  const logo=(await fs.readFile(path.join(repo,'src/assets/brand/rolesift-logo-light.png'))).toString('base64');
  const all=[...lib.videos,...lib.demos,...lib.carousels,...lib.founderIdeas];
  for(const x of all)await write(`generated/cards/${x.id}.md`,cardMarkdown(x));
  await fs.cp(path.join(root,'templates'),path.join(generated,'templates'),{recursive:true});
  for(const name of (await fs.readdir(path.join(root,'templates'))).filter(x=>x.endsWith('.svg'))) { const sourceTemplate=await read('templates/'+name); await write('generated/templates/'+name,sourceTemplate.replaceAll('../../src/assets/brand/rolesift-logo-light.png','data:image/png;base64,'+logo)); }
  for(const c of lib.carousels)for(const [i,s] of c.slides.entries())await write(`generated/carousels/${c.id}/${String(i+1).padStart(2,'0')}.svg`,slideSVG(c,s,i+1,logo));
  const index=all.map(x=>({id:x.id,title:x.title,type:x.format,gate:x.releaseGate,card:`cards/${x.id}.md`,slides:x.slides?x.slides.map((_,i)=>`carousels/${x.id}/${String(i+1).padStart(2,'0')}.svg`):[]}));
  let html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RoleSift draft marketing library</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f7fb;color:#111827;font:16px/1.55 Arial,sans-serif}header{background:#070b1c;color:white;padding:38px max(20px,calc((100vw - 1160px)/2))}main{max-width:1200px;margin:auto;padding:24px}h1{font-size:36px;line-height:1.12}a{color:#2452c8}input{width:100%;padding:14px;border:1px solid #66758b;border-radius:8px;font:inherit}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(285px,1fr));gap:18px;margin-top:22px}article{background:white;border:1px solid #e3e9f2;border-radius:16px;padding:22px;overflow-wrap:anywhere}article h2{font-size:22px;line-height:1.25}article img{width:100%;height:auto;border-radius:10px;margin-top:12px}small{display:block;color:#526177}.pill{display:inline-block;background:#fff2cb;color:#573d00;padding:4px 10px;border-radius:20px;font-size:12px}.links{display:flex;gap:12px;flex-wrap:wrap}.notice{border-left:4px solid #3465e8;padding:8px 16px;background:white}button{font:inherit;padding:10px;border-radius:6px;border:1px solid #66758b;background:white;cursor:pointer}footer{margin:36px 0}</style><header><span class="pill">OFFLINE · DRAFTS · NOT PUBLISHED</span><h1>Make the next application decision clearer.</h1><p>RoleSift production library: 30 scripts, 10 carousels, 10 founder ideas.<br>Prepared ${esc(lib.preparedAt)}. Manual-paste product; no unapproved subscription prices.</p></header><main><p class="notice">This is a local preparation workspace, not a live marketing or analytics service. Product demos require current-candidate evidence. Synthetic results never establish AI accuracy. Every export requires founder approval.</p><p><a href="calendar.md">30-day calendar</a> · <a href="launch-drafts.md">Launch copy</a> · <a href="hook-variants.md">Hook variants</a> · <a href="templates/vertical-title.svg">Editable title layout</a> · <a href="asset-inventory.csv">Asset inventory</a></p><label for="filter">Find a concept, ID, format or approval gate</label><input id="filter" type="search" placeholder="Try C01, profile, manual or founder"><p id="count" aria-live="polite"></p><div class="grid">`;
  for(const x of index)html+=`<article data-search="${esc(`${x.id} ${x.title} ${x.type} ${x.gate}`.toLowerCase())}"><span class="pill">${esc(x.id)} · DRAFT</span><h2>${esc(x.title)}</h2><small>${esc(x.type)}</small><p><strong>Gate:</strong> ${esc(x.gate)}</p><a href="${esc(x.card)}">Full production card / editable copy</a>${x.slides.length?`<img loading="lazy" src="${x.slides[0]}" alt="Draft opening slide: ${esc(x.title)}"><p class="links">${x.slides.map((s,i)=>`<a href="${s}">Slide ${i+1}</a>`).join(' ')}</p>`:''}</article>`;
  html+=`</div><footer>Source: marketing/content/library-source.json. Build has no network or paid API calls. Performance is unmeasured until real aggregate data is supplied.</footer></main><script>const input=document.getElementById('filter'),cards=[...document.querySelectorAll('article')];function filter(){let n=0;for(const c of cards){c.hidden=!c.dataset.search.includes(input.value.toLowerCase());if(!c.hidden)n++;}document.getElementById('count').textContent=n+' draft production cards';}input.addEventListener('input',filter);filter();</script></html>`;
  await write('generated/index.html',html);
  await write('generated/library-index.json',JSON.stringify(index,null,2)+'\n');
  await write('generated/launch-drafts.md','# Launch copy — never sent or published by this workflow\n\n'+lib.launchDrafts.map(x=>`## ${x.id} — ${x.channel}\n\n**Gate:** ${x.gate}\n\n${x.copy}`).join('\n\n')+'\n');
  await write('generated/hook-variants.md','# Hook variants — drafts, no paid tests activated\n\n'+lib.hooks.map(x=>`## ${x.id} for ${x.contentId}\n\n${x.text}\n\n${x.experiment}`).join('\n\n')+'\n');
  await write('generated/calendar.md','# Relative 30-day content calendar — not a schedule\n\nTwelve core posts; optional repurposing can be skipped. Day 1 starts only after the relevant release/editorial gates. Review days have no public action.\n\n| Day | Priority | Content | Channel | Action | Gate |\n|---:|---|---|---|---|---|\n'+calendar.map(r=>`| ${r.day} | ${r.priority} | ${r.content_id} | ${r.channel} | ${r.action} | ${r.gate} |`).join('\n')+'\n');
  const inventory=['id,type,path,status,remaining_work',...all.map(x=>[x.id,x.format,`generated/cards/${x.id}.md`,'draft',x.releaseGate].map(csvCell).join(',')),...lib.carousels.flatMap(c=>c.slides.map((_,i)=>[`${c.id}-${i+1}`,'editable SVG',`generated/carousels/${c.id}/${String(i+1).padStart(2,'0')}.svg`,'draft','visual and editorial approval'].map(csvCell).join(',')))];
  for(const name of (await fs.readdir(path.join(root,'templates'))).filter(x=>x.endsWith('.svg')))inventory.push([name,'editable SVG template',`templates/${name}`,'draft','founder visual approval'].map(csvCell).join(','));
  inventory.push(['launch-drafts','4 full launch variants','generated/launch-drafts.md','draft','each stated launch gate'].map(csvCell).join(','));
  inventory.push(['hook-variants','10 hook variants','generated/hook-variants.md','draft','no paid activation'].map(csvCell).join(','));
  await write('generated/asset-inventory.csv',inventory.join('\n')+'\n');
  await write('generated/build-manifest.json',JSON.stringify({sourceSha256:sha(source),preparedAt:lib.preparedAt,counts:result.counts,carouselSlides:result.carouselSlides,generatedBy:'marketing/scripts/marketing.mjs',networkCalls:0,paidCalls:0,status:'draft_requires_founder_approval'},null,2)+'\n');
  await performanceReport();
  console.log(JSON.stringify({...result,output:'marketing/generated/index.html',networkCalls:0,paidCalls:0},null,2));
  return {lib,calendar};
}
async function weekly(week) {
  if(!Number.isInteger(week)||week<1||week>5)throw Error('Week must be 1–5 for the relative 30-day plan');
  const {calendar}=await build(); const entries=calendar.filter(x=>Number(x.day)>=(week-1)*7+1&&Number(x.day)<=week*7);
  const lines=entries.map(x=>`- Day ${x.day} · ${x.priority} · ${x.content_id}: ${x.action}. Gate: ${x.gate}.`);
  await write(`reports/weekly-${week}.md`,`# Week ${week} — preparation queue, not a posting schedule\n\n${lines.join('\n')}\n\n## Founder review\n\n- [ ] Verify product scope and current release status.\n- [ ] Record core scripts in one batch; skip optional posts if time is limited.\n- [ ] Keep captions and simulation labels readable on a phone.\n- [ ] Approve each export, link and any real posting action separately.\n- [ ] Enter only actual aggregate metrics into reports/performance.csv.\n- [ ] Treat missing funnel data and small samples as inconclusive.\n\n## Supplied performance report\n\n${await read('reports/performance-report.md')}`);
  console.log(`Prepared marketing/reports/weekly-${week}.md. Nothing posted or scheduled.`);
}
async function demo() {
  await fs.mkdir(path.join(generated,'demo'),{recursive:true});
  await fs.cp(path.join(repo,'src'),path.join(generated,'demo/src'),{recursive:true});
  const popup=path.join(generated,'demo/src/popup/popup.html');
  let html=await fs.readFile(popup,'utf8');
  const label='<aside style="position:sticky;top:0;z-index:2147483647;background:#fff2cb;color:#352900;padding:12px;font:700 12px/1.5 Arial,sans-serif;text-align:center;letter-spacing:.03em">ILLUSTRATIVE DEMO · SYNTHETIC DATA<br>SIMULATED RESULT · NOT LIVE AI</aside>';
  html=html.replace('<body>','<body>'+label).replace('<script src="../lib/buildInfo.js"></script>','<script src="demo-mock.js"></script><script src="../lib/buildInfo.js"></script>');
  if(!html.includes(label))throw Error('Popup body changed; update demo injection before capture');
  await fs.writeFile(popup,html);
  const fixtureSource=await fs.readFile(path.join(repo,'scripts/fixtures/popup-visual-mock.js'),'utf8');
  let mock=fixtureSource.replace('params.get("target") || "linkedin"','params.get("target") || "unknown"').replaceAll('"plus"','"free"').replace('planDisplayName: "Plus"','planDisplayName: "Demo account"').replace('credits = 34','credits = 8').replaceAll('credit_allowance: 40','credit_allowance: 8').replaceAll('creditAllowance: 40','creditAllowance: 8').replaceAll('creditsRemaining: 34','creditsRemaining: 8').replaceAll('Release QA','Demo Student').replaceAll('Approved Employer','Example Research Studio (fictional)');
  mock=mock.replace('function successfulResult(message) {','function successfulResult(message) {\n    const cost = message.scanType === "quick" ? 2 : message.scanType === "deep" ? 10 : 5;').replaceAll('creditsCharged: 5','creditsCharged: cost').replace('accountStatus(29)','accountStatus(Math.max(0, 8 - cost))').replace('creditsRemaining: 29','creditsRemaining: Math.max(0, 8 - cost)').replace('cost: 5,','cost,');
  // The reusable fixture's stale branch is not used here; keep its placeholder independent of scan cost.
  mock=mock.replace('scanType: "full",\n          creditsCharged: cost','scanType: "full",\n          creditsCharged: 5');
  const manifest=JSON.parse(await fs.readFile(path.join(repo,'manifest.json'),'utf8'));
  mock=mock.replace('version: "0.1.38"',`version: ${JSON.stringify(manifest.version)}`);
  mock=mock.replace('tabs: {', 'tabs: {\n      onActivated: { addListener() {} },\n      onUpdated: { addListener() {} },');
  mock+='\nwindow.fetch = async () => { throw new Error("Network disabled in marketing demo"); };\nwindow.open = () => null;\ndocument.addEventListener("click", e => { if(e.target.closest("a")) e.preventDefault(); }, true);\n';
  await fs.writeFile(path.join(generated,'demo/src/popup/demo-mock.js'),mock);
  await write('generated/demo/fixtures.json',await read('demos/fixtures.json'));
  let gitHead='unavailable';try{gitHead=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();}catch{}
  await write('generated/demo/provenance.json',JSON.stringify({gitHead,manifestVersion:manifest.version,popupHtmlSha256:sha(await fs.readFile(path.join(repo,'src/popup/popup.html'))),popupJsSha256:sha(await fs.readFile(path.join(repo,'src/popup/popup.js'))),fixtureSourceSha256:sha(fixtureSource),kind:'actual local source UI with mocked browser state and results',providerCalls:0,productionEvidence:false,allowedCapture:'manual-paste selector / synthetic quick flow',unsupported:'Profile website, authenticated backend, billing, credit settlement, premium quality, persistence; do not present mocks as proof',label:'ILLUSTRATIVE DEMO · SYNTHETIC DATA · SIMULATED RESULT · NOT LIVE AI'},null,2)+'\n');
  console.log('Prepared labelled offline popup at /demo/src/popup/popup.html?target=unknown. Use serve; no provider calls.');
}
async function serve() {
  const server=http.createServer(async(req,res)=>{try{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    const url=new URL(req.url,'http://127.0.0.1');
    let file=path.resolve(generated,'.'+decodeURIComponent(url.pathname));
    if(file===generated)file=path.join(file,'index.html');
    const resolved=await fs.realpath(file);
    if(!resolved.startsWith(generated+path.sep))throw Error('outside generated root');
    const content=await fs.readFile(resolved);
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.md':'text/plain; charset=utf-8','.csv':'text/csv; charset=utf-8'};
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'",'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:content);
  }catch{res.writeHead(404,{'Content-Type':'text/plain'});res.end('Local generated asset not found.');}});
  server.listen(4717,'127.0.0.1',()=>console.log('Offline library: http://127.0.0.1:4717 — Ctrl-C stops. No API endpoints or external connections.'));
}
const [command='build',...args]=process.argv.slice(2);
try {
  if(command==='build')await build();
  else if(command==='validate')console.log(JSON.stringify((await validate(JSON.parse(await read('content/library-source.json')))).result,null,2));
  else if(command==='report'){await performanceReport();console.log('Prepared marketing/reports/performance-report.md from supplied aggregates only.');}
  else if(command==='weekly')await weekly(Number(args[0]||1));
  else if(command==='demo')await demo();
  else if(command==='demo-recorded')await import('../demos/recorded-replay.mjs');
  else if(command==='serve')await serve();
  else if(command==='url'){
    const [base,source,campaign,content]=args;if(![base,source,campaign,content].every(Boolean))throw Error('Usage: url HTTPS_APPROVED_DESTINATION source campaign content_id');
    const url=new URL(base);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Use an approved HTTPS destination with no credentials, existing query or fragment');
    for(const value of [source,campaign,content])if(!/^[a-z0-9_-]{1,60}$/.test(value))throw Error('UTM values must be short lowercase non-personal slugs');
    url.searchParams.set('utm_source',source);url.searchParams.set('utm_medium','organic_social');url.searchParams.set('utm_campaign',campaign);url.searchParams.set('utm_content',content);console.log(url.href);console.log('Draft link only. No destination request or attribution collection occurred.');
  } else throw Error('Commands: build | validate | weekly [1–5] | report | demo | demo-recorded | serve | url BASE SOURCE CAMPAIGN CONTENT');
} catch(error) {console.error(error.message);process.exitCode=1;}
