#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const { parseCustomRequestId, requestedWave, mergeRetryResult, evaluateProviderLine } = require("./provider-decision-quality-eval");

// These tests never submit, collect or call a provider. Requiring the runner
// must be side-effect free so local validation cannot accidentally spend money.
const id = "dqv1:mini-quick:12:2";
assert.deepEqual(parseCustomRequestId(id), { configId: "mini-quick", caseIndex: 12, repeat: 2, retryAttempt: 0 });
assert.equal(parseCustomRequestId(`${id}:r1`).retryAttempt, 1);
for (const value of [`${id}:r2`, `${id}:r1:extra`, "dqv1:x:-1:0", "dqv1:x:9007199254740992:0"]) {
  assert.throws(() => parseCustomRequestId(value));
}

const manifest = { shards: [{ status: "prepared" }], retry: { id: "retry", shards: [{ status: "prepared" }] } };
assert.equal(requestedWave(manifest, "primary"), manifest);
assert.equal(requestedWave(manifest, "primary").id, "primary");
assert.equal(requestedWave(manifest, "retry"), manifest.retry);
assert.throws(() => requestedWave({ shards: [] }, "retry"), /Prepare validation retries/);
assert.throws(() => requestedWave(manifest, "typo"), /primary or retry/);

const limits = { corpusLimit: 1, repeats: 3, configs: [] };
assert.throws(() => evaluateProviderLine({ custom_id: "dqv1:x:1:0" }, limits, []), /outside the prepared/);
assert.throws(() => evaluateProviderLine({ custom_id: "dqv1:x:0:3" }, limits, []), /outside the prepared/);

const usage = { inputTokens: 10, cachedInputTokens: 2, outputTokens: 3, totalTokens: 13 };
const rows = new Map([[id, { customId: id, retryRequired: true, usage, providerAttempts: [{ retryAttempt: 0 }], providerAttemptCount: 1 }]]);
const retry = { customId: id, providerCustomId: `${id}:r1`, retryAttempt: 1, usage, providerAttempts: [{ retryAttempt: 1 }], providerAttemptCount: 1, semanticValid: true };
mergeRetryResult(rows, retry);
assert.equal(rows.get(id).retryApplied, true);
assert.equal(rows.get(id).providerAttemptCount, 2);
assert.equal(rows.get(id).providerAttempts.length, 2);
assert.equal(rows.get(id).usage.inputTokens, 20);
assert.throws(() => mergeRetryResult(rows, retry), /Duplicate validation retry/);
assert.throws(() => mergeRetryResult(new Map(), retry), /no primary/);
assert.throws(() => mergeRetryResult(new Map([[id, { retryRequired: false }]]), retry), /non-retryable/);
console.log("PASS provider evaluation retry contracts (local only)");
const {auditUnsupportedClaims}=require('./provider-decision-quality-eval');
for(const [profile,flag] of [['Excel reporting, stakeholder communication, customer research',true],['No customer research experience',false],['Plans to conduct customer research',false]]){
 const paths=auditUnsupportedClaims({missing_skills:['customer research']},{jobDescription:'Customer research is desirable.',profileEvidenceText:profile});
 assert.equal(paths.includes('missing_skills[0]'),flag);
}
assert(auditUnsupportedClaims({missing_skills:['SQL'],matched_skills:['SQL']},{jobDescription:'SQL queries',profileEvidenceText:''}).includes('missing_skills[0]'));
console.log('PASS independent missing-skill contradiction audit');
