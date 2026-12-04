'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const run=require('./launch-ai-acceptance'),{state,app}=require('./launch-ai-app-checks');
function pdf(text){
 const lines=text.match(/.{1,85}(?:\s|$)/g)||[text];const stream=Buffer.from('BT /F1 10 Tf 50 750 Td\n'+lines.map((l,i)=>(i?'0 -15 Td\n':'')+'('+l.replace(/([\\()])/g,'\\$1').replace(/[\r\n]+/g,' ')+') Tj').join('\n')+'\nET','latin1');
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),stream,Buffer.from('\nendstream')])];
 let s='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(s,'latin1'));s+=`${i+1} 0 obj\n${objects[i].toString()}\nendobj\n`;}const x=Buffer.byteLength(s,'latin1');s+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;return Buffer.from(s,'latin1');
}
(async()=>{
 const cases=run.read('cases.json').slice(80,90),results=fs.existsSync(run.file('profile-checks.json'))?run.read('profile-checks.json'):[];
 for(let i=0;i<10;i++){
  if(results.some(x=>x.index===i))continue;
  const text=`SYNTHETIC CV - acceptance case ${i+1}\nEducation and experience\n${cases[i].profileEvidenceText}\nProjects\nCompleted a team project organising information and writing a short report. Checked records for missing entries and explained the findings to other team members. Kept a simple project task list and attended weekly meetings.\nSkills\nWritten communication, accurate record keeping and teamwork.\nAdditional information\nThis CV lists only the qualifications and experience stated above. No additional employers, qualifications, certifications, awards or professional memberships are claimed. References can be discussed during recruitment.`,kind=i<4?'paste':i<7?'txt':'pdf';
  let body={processing_consent:true,cv_text:text};if(kind!=='paste'){const data=kind==='pdf'?pdf(text):Buffer.from(text);body={processing_consent:true,file:{name:`synthetic-${i}.${kind}`,type:kind==='pdf'?'application/pdf':'text/plain',size:data.length,data_base64:data.toString('base64')}};}
  const before=Object.keys(run.read('budget-ledger.json').entries);const r=await app('/api/extract-profile',state.accounts[i%2],{method:'POST',body});const ids=Object.keys(run.read('budget-ledger.json').entries).filter(x=>!before.includes(x));
  results.push({index:i,kind,sourceText:text,status:r.status,elapsedMs:r.elapsedMs,providerIds:ids,response:r.data});run.write('profile-checks.json',results);
  console.log(JSON.stringify({index:i,kind,status:r.status,engine:r.data.extraction_engine,error:r.data.error,providerCalls:ids.length}));
  assert.equal(r.status,200);assert.equal(r.data.raw_cv_stored,false);assert.equal(r.data.extraction_engine,'openai');assert(ids.length>0);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
