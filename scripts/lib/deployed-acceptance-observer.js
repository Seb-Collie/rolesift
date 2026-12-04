'use strict';
// Temporary acceptance deployment only. Never imported by the release entrypoint.
const { AsyncLocalStorage } = require('node:async_hooks');
const { createHash, timingSafeEqual } = require('node:crypto');
const assert = require('node:assert/strict');
const sha = value => createHash('sha256').update(value).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
function policyHash(p) { return sha(JSON.stringify(canonical({phase:p.phase,sourceFingerprint:p.sourceFingerprint,invocations:p.invocations,envelope:p.envelope}))); }
function createObserver({policy, secret, deploymentId, projectId, nativeFetch}) {
  assert.equal(policy.manifestSha, policyHash(policy));
  assert.equal(typeof secret, 'string'); assert(secret.length >= 40);
  assert(/^dpl_[A-Za-z0-9]+$/.test(deploymentId));
  assert(/^proj_[A-Za-z0-9_-]+$/.test(projectId));
  assert.deepEqual(policy.envelope, {model:'gpt-5.4-mini',maxRequestBytes:131072,maxOutputTokens:5000,maxAttempts:2});
  const local = new AsyncLocalStorage(), seen = new Set();
  function deny(context, code) { if(context) context.policyViolation = code; throw new Error('ACCEPTANCE_POLICY_' + code); }
  function authorized(req) {
    const actual = Buffer.from(String(req.headers['x-rolesift-acceptance-secret'] || '')), expected = Buffer.from(secret);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  async function fetchObserved(url, options = {}) {
    const parsed = new URL(typeof url === 'string' ? url : url.url || url.href);
    if(parsed.hostname !== 'api.openai.com') return nativeFetch(url, options);
    const c = local.getStore();
    if(!c || c.sealed || !c.invocation) return deny(c, 'NO_ACTIVE_INVOCATION');
    if(!c.invocation.providerAllowed) return deny(c, 'CACHE_CALLED_PROVIDER');
    if(!c.bodyEnded || c.bodyHash !== c.invocation.requestBodyHash) return deny(c, 'BODY_MISMATCH');
    if(c.attempts.length >= 2) return deny(c, 'ATTEMPTS_EXHAUSTED');
    if(parsed.href !== 'https://api.openai.com/v1/responses' || options.method !== 'POST' || typeof options.body !== 'string') return deny(c, 'ENDPOINT');
    const bytes = Buffer.byteLength(options.body), body = JSON.parse(options.body);
    const allowed = ['model','store','max_output_tokens','text','input','reasoning'];
    if(Object.keys(body).some(key => !allowed.includes(key)) || body.model !== 'gpt-5.4-mini' || body.store !== false || bytes > 131072 || !Number.isInteger(body.max_output_tokens) || body.max_output_tokens < 1 || body.max_output_tokens > 5000) return deny(c, 'ENVELOPE');
    if(!Array.isArray(body.input) || body.input.length !== 2 || body.input.some((item,index) => item.role !== ['system','user'][index] || typeof item.content !== 'string' || Object.keys(item).some(key => !['role','content'].includes(key)))) return deny(c, 'INPUT');
    const attempt = {requestBodyHash:sha(options.body),requestBytes:bytes,model:body.model,maxOutputTokens:body.max_output_tokens};
    c.attempts.push(attempt); c.pending++;
    try {
      const headers = new Headers(options.headers); headers.set('OpenAI-Project',projectId);
      const response = await nativeFetch(url,{...options,headers,redirect:'error'});
      attempt.status = response.status;
      const data = await response.clone().json();
      attempt.responseId = data.id;
      attempt.usage = data.usage ? {input_tokens:data.usage.input_tokens,output_tokens:data.usage.output_tokens,input_tokens_details:{cached_tokens:data.usage.input_tokens_details?.cached_tokens}} : null;
      const u=attempt.usage, cached=u?.input_tokens_details?.cached_tokens;
      if(typeof data.id !== 'string' || !data.id || !Number.isInteger(u?.input_tokens) || u.input_tokens < 0 || u.input_tokens > bytes+4096 || !Number.isInteger(u?.output_tokens) || u.output_tokens < 0 || u.output_tokens > body.max_output_tokens || !Number.isInteger(cached) || cached < 0 || cached > u.input_tokens) c.incomplete = true;
      return response;
    } catch(error) { c.incomplete = true; throw error; }
    finally { c.pending--; }
  }
  function wrap(handler) {
    return function(req,res) {
      if(!authorized(req)) {res.writeHead(403,{'Content-Type':'application/json'});res.end('{"error":"ACCEPTANCE_AUTH_REQUIRED"}');return;}
      if(req.url.split('?')[0] === '/api/acceptance-preflight') {
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({phase:policy.phase,manifestSha:policy.manifestSha,sourceFingerprint:policy.sourceFingerprint,deploymentId}));return;
      }
      const id = req.headers['x-rolesift-acceptance-invocation'];
      const invocation = policy.invocations.find(item => item.id === id);
      if(id && (!invocation || req.method !== 'POST' || req.url !== '/api/analyze-job' || seen.has(id))) {
        res.writeHead(409,{'Content-Type':'application/json'});res.end('{"error":"ACCEPTANCE_INVOCATION_REJECTED"}');return;
      }
      if(invocation) seen.add(id);
      const c={invocation,attempts:[],pending:0,sealed:false,bodyEnded:false};
      if(invocation) {
        const digest=createHash('sha256'), originalEmit=req.emit;
        // Observe existing stream events without starting flow before the app reads it.
        req.emit=function(event,...args){if(event==='data')digest.update(args[0]);if(event==='end'&&!c.bodyEnded){c.bodyHash=digest.digest('hex');c.bodyEnded=true;}return originalEmit.call(this,event,...args);};
        const originalWriteHead=res.writeHead;
        res.writeHead=function(...args){
          if(!c.sealed){c.sealed=true;const observation={phase:policy.phase,manifestSha:policy.manifestSha,sourceFingerprint:policy.sourceFingerprint,deploymentId,invocationId:id,requestBodyHash:c.bodyHash,complete:c.bodyEnded&&!c.incomplete&&c.pending===0,attempts:c.attempts};
            if(c.policyViolation)observation.policyViolation=c.policyViolation;
            this.setHeader('x-rolesift-acceptance-observation',Buffer.from(JSON.stringify(observation)).toString('base64url'));
          }
          return originalWriteHead.apply(this,args);
        };
      }
      return local.run(c,()=>handler(req,res));
    };
  }
  return {fetch:fetchObserved,wrap};
}
module.exports={createObserver,policyHash};
