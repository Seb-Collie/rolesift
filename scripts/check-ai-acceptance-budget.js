const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const b=require('./lib/ai-acceptance-budget');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rolesift-budget-')),file=path.join(dir,'ledger.json');
const body={model:'gpt-5.4-mini',input:'synthetic',max_output_tokens:1200};const max=b.maximumCost(body,true);
try{
fs.writeFileSync(file,JSON.stringify({workingCeilingUsd:max*2,entries:{}}));
b.reserve(file,'a',body,true);b.reserve(file,'b',body,true);assert.throws(()=>b.reserve(file,'c',body,true),/EXHAUSTED/);assert.throws(()=>b.reserve(file,'a',body,true),/already reserved/);
b.settle(file,'a',body,null);assert.equal(b.committed(JSON.parse(fs.readFileSync(file))),max*2);
b.settle(file,'b',body,{input_tokens:10,output_tokens:10});assert(b.committed(JSON.parse(fs.readFileSync(file)))<max*2);
assert.throws(()=>b.reserve(file,'c',{...body,tools:[{}]}),/Unbounded/);assert.throws(()=>b.maximumCost({...body,model:'unknown'}),/Unbudgeted/);
assert.throws(()=>b.settle(file,'a',body,{input_tokens:9999999,output_tokens:0}),/EXCEEDED/);
fs.writeFileSync(file+'.lock','');assert.throws(()=>b.reserve(file,'locked',body),/EEXIST/);fs.unlinkSync(file+'.lock');
const closed=JSON.parse(fs.readFileSync(file));closed.closed=true;fs.writeFileSync(file,JSON.stringify(closed));assert.throws(()=>b.reserve(file,'closed',body),/RUN_CLOSED/);
console.log('PASS budget reservations, unknown usage, duplicates, concurrency, model/tool bounds and overspend checks');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
