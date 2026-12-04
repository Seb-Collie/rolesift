'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const realRun = require('./launch-ai-acceptance');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolesift-budget-shards-'));
const file = name => path.join(dir, name);
const read = name => JSON.parse(fs.readFileSync(file(name)));
const write = (name, data) => fs.writeFileSync(file(name), JSON.stringify(data));
write('scan-main-v2-0-requests.json', realRun.read('scan-main-v2-0-requests.json'));
write('manifest.json', realRun.read('manifest.json')); write('cases.json', realRun.read('cases.json'));
write('budget-ledger.json', { closed: true, workingCeilingUsd: 7.5, entries: {} });
let submissions = 0, uploads = 0, terminal = false;
const fakeApi = async (url, options) => {
  if (url === '/files') { uploads++; assert(Object.keys(read('budget-ledger.json').entries).length === 60); return JSON.stringify({ id: 'file-local' }); }
  if (url === '/batches') { submissions++; return JSON.stringify({ id: 'batch-local', status: 'validating' }); }
  if (url === '/batches/batch-local') return JSON.stringify({ status: terminal ? 'completed' : 'in_progress', output_file_id: terminal ? 'out-local' : null });
  if (url === '/files/out-local/content') return read('scan-main-v4-0-requests.json').map(row => JSON.stringify({ custom_id: row.custom_id,
    response: { status_code: 200, body: { usage: { input_tokens: 100, output_tokens: 100 }, output: [] } } })).join('\n');
  throw Error('Unexpected mock endpoint: ' + url);
};
require.cache[require.resolve('./launch-ai-acceptance')].exports = { file, read, write, ledger: file('budget-ledger.json'), api: fakeApi };
const runner = require('./launch-ai-main-shards');
(async () => {
  runner.prepare();
  assert.equal(uploads, 0); assert.equal(submissions, 0);
  assert.equal(read('scan-main-v4-manifest.json').shards.length, 5);
  assert.throws(runner.prepare, /Manifest exists/);
  await assert.rejects(runner.submit(0), /ENOENT/); assert.equal(uploads, 0);
  const sourceHashes = read('scan-main-v4-manifest.json').sourceHashes;
  write('scan-main-v2-0-v14-review.json', { decision: 'proceed', sourceHashes });
  const ledger = read('budget-ledger.json'); ledger.entries.prior = { state: 'settled', costUsd: 7.49 }; write('budget-ledger.json', ledger);
  await assert.rejects(runner.submit(0), /Entire shard must fit/); assert.equal(uploads, 0);
  delete ledger.entries.prior; write('budget-ledger.json', ledger);
  await runner.submit(0); assert.equal(submissions, 1); assert.equal(uploads, 1);
  assert.equal(Object.keys(read('budget-ledger.json').entries).length, 60);
  await assert.rejects(runner.submit(0), /Reconcile prior usage/); assert.equal(submissions, 1);
  await runner.collect(0); assert(!read('budget-ledger.json').closed);
  terminal = true; await runner.collect(0);
  assert(read('budget-ledger.json').closed);
  assert.equal(read('scan-main-v4-0-summary.json').pendingOrUnknown, 0);
  assert.equal(read('scan-main-v4-0-summary.json').accepted, 0, 'Mock empty output must fail quality');
  assert(read('scan-main-v4-0-summary.json').cumulativeUsd < .02);
  await assert.rejects(runner.submit(1), /ENOENT/); assert.equal(submissions, 1);
  await assert.rejects(runner.submit(0), /State exists/);
  console.log('PASS offline shard reservation, whole-budget guard, immutable manifest, no resubmission, settlement and manual quality gates; zero real API calls');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
