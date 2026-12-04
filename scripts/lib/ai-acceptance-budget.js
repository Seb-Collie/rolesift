"use strict";
const fs = require('node:fs');
const crypto = require('node:crypto');
const PRICES = Object.freeze({
  'gpt-5.4-mini': { input: 0.75, cached: 0.075, output: 4.5 },
  'gpt-4o-mini': { input: 0.15, cached: 0.075, output: 0.6 }
});
function price(model) {
  const p = PRICES[model];
  if (!p) throw new Error('Unbudgeted model');
  return p;
}
function maximumCost(body, batch = false) {
  const p = price(body.model);
  if (!Number.isInteger(body.max_output_tokens) || body.max_output_tokens < 1 || body.max_output_tokens > 5000 || body.tools?.length || body.previous_response_id || body.conversation) throw new Error('Unbounded provider request');
  // Byte-level token upper bound plus protocol allowance; includes JSON schema.
  const inputBound = Buffer.byteLength(JSON.stringify(body), 'utf8') + 4096;
  return (inputBound * p.input + body.max_output_tokens * p.output) / 1e6 * (batch ? 0.5 : 1);
}
function usageCost(body, usage, batch = false) {
  if (!Number.isInteger(usage?.input_tokens) || !Number.isInteger(usage?.output_tokens)) return null;
  const p = price(body.model), cached = usage.input_tokens_details?.cached_tokens ?? 0;
  if (!Number.isInteger(cached) || cached < 0 || cached > usage.input_tokens || usage.input_tokens < 0 || usage.output_tokens < 0) throw new Error('Invalid usage');
  const cost = ((usage.input_tokens - cached) * p.input + cached * p.cached + usage.output_tokens * p.output) / 1e6 * (batch ? 0.5 : 1);
  if (!Number.isFinite(cost) || cost < 0) throw new Error('Invalid usage cost');
  return cost;
}
function committed(state) { return Object.values(state.entries).reduce((sum,e)=>sum+(e.costUsd ?? e.reservedUsd),0); }
function edit(file, fn) {
  const lock = file + '.lock';
  const fd = fs.openSync(lock, 'wx', 0o600);
  try {
    const state = JSON.parse(fs.readFileSync(file));
    if (!Number.isFinite(state.workingCeilingUsd) || state.workingCeilingUsd <= 0 || state.workingCeilingUsd > 7.5) throw new Error('Invalid budget ceiling');
    const result = fn(state);
    const temp = file + '.tmp-' + process.pid;
    fs.writeFileSync(temp, JSON.stringify(state,null,2)+'\n', {mode:0o600});
    fs.renameSync(temp,file);
    return result;
  } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
function reserve(file,id,body,batch=false) {
  return edit(file,state=>{
    if (state.closed) throw new Error('AI_ACCEPTANCE_RUN_CLOSED');
    if (state.entries[id]) throw new Error('Request already reserved; inspect its state before retrying');
    const reservedUsd=maximumCost(body,batch);
    if (committed(state)+reservedUsd>state.workingCeilingUsd) throw new Error('AI_ACCEPTANCE_BUDGET_EXHAUSTED');
    state.entries[id]={reservedUsd,model:body.model,batch,bodyHash:crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'),state:'reserved',at:new Date().toISOString()};
    return reservedUsd;
  });
}
function settle(file,id,body,usage,details={}) {
  return edit(file,state=>{
    const e=state.entries[id];if(!e)throw new Error('Unreserved request');
    if(e.bodyHash!==crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex')) throw new Error('Reserved body mismatch');
    const costUsd=usageCost(body,usage,e.batch);
    if(costUsd!==null && costUsd>e.reservedUsd+1e-9)throw new Error('USAGE_EXCEEDED_RESERVATION');
    Object.assign(e,{details,state:costUsd===null?'unknown_usage':'settled',costUsd,usage:usage||null});
    return {costUsd,committedUsd:committed(state)};
  });
}
function reserveShard(file,phase,requests) {
  return edit(file,state=>{
    if (!state.closed || Object.values(state.entries).some(e=>e.state!=='settled')) throw new Error('Reconcile prior usage first');
    if (!phase || !Array.isArray(requests) || !requests.length) throw new Error('Invalid shard');
    const ids=new Set(), prepared=requests.map(({id,body,batch=false})=>{
      if (!id || ids.has(id) || state.entries[id]) throw new Error('Request already reserved or duplicated');
      ids.add(id);
      return {id,entry:{reservedUsd:maximumCost(body,batch),model:body.model,batch,
        bodyHash:crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'),state:'reserved',at:new Date().toISOString()}};
    });
    const initialCumulativeUsd=committed(state),maximumUsd=prepared.reduce((sum,x)=>sum+x.entry.reservedUsd,0);
    if (initialCumulativeUsd+maximumUsd>state.workingCeilingUsd) throw new Error('Entire shard must fit remaining budget');
    // Validate every row before changing the in-memory state; edit commits once.
    for (const {id,entry} of prepared) state.entries[id]=entry;
    state.closed=false;state.activePhase=phase;state.resumedFor=phase;
    return {initialCumulativeUsd,maximumUsd,reservedCumulativeUsd:committed(state)};
  });
}
function reconcileClose(file,phase) {
  return edit(file,state=>{
    if (state.activePhase!==phase && !(state.closed && state.lastClosedPhase===phase)) throw new Error('Budget phase ownership mismatch');
    const pendingOrUnknown=Object.values(state.entries).filter(e=>e.state!=='settled').length;
    state.closed=pendingOrUnknown===0;
    if(state.closed){state.closedAt=new Date().toISOString();state.lastClosedPhase=phase;delete state.activePhase;}
    return {closed:state.closed,pendingOrUnknown,cumulativeUsd:committed(state)};
  });
}
module.exports={PRICES,maximumCost,usageCost,committed,reserve,settle,reserveShard,reconcileClose};
