#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { LANES, assertCleanConfig, buildEnvironment } = require('./qa-launch-run');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rolesift-qa-guard-'));
async function main() {
  try {
    assertCleanConfig(temp);
    fs.writeFileSync(path.join(temp, '.env.example'), 'NOT_A_SECRET=fixture'); assertCleanConfig(temp);
    fs.writeFileSync(path.join(temp, '.env.local'), 'NOT_A_SECRET=fixture');
    assert.throws(() => assertCleanConfig(temp), /QA_ENV_FILE_PRESENT/);
    const env = buildEnvironment({ ...process.env, OPENAI_API_KEY: 'fixture-key', SUPABASE_SERVICE_ROLE_KEY: 'fixture-key', STRIPE_SECRET_KEY: 'fixture-key', NODE_OPTIONS: '--require=/untrusted', ROLESIFT_SMOKE_BASE_URL: 'https://production.invalid', HTTPS_PROXY: 'https://proxy.invalid' }, 'fast');
    for (const key of ['OPENAI_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'ROLESIFT_SMOKE_BASE_URL', 'HTTPS_PROXY']) assert.equal(env[key], undefined);
    assert(!env.NODE_OPTIONS.includes('/untrusted'));
    assert.throws(() => buildEnvironment({ ROLESIFT_REPLAY_ADMIN_DB_URL: 'postgresql://fixture@production.invalid/postgres', ROLESIFT_DISPOSABLE_DB: '1' }, 'database'), /QA_DISPOSABLE_DB_REQUIRED/);
    assert.throws(() => buildEnvironment({ ROLESIFT_REPLAY_ADMIN_DB_URL: 'postgresql://fixture@localhost/postgres?host=production.invalid', ROLESIFT_DISPOSABLE_DB: '1' }, 'database'), /QA_DISPOSABLE_DB_REQUIRED/);
    assert.throws(() => buildEnvironment({ ROLESIFT_REPLAY_ADMIN_DB_URL: 'postgresql://fixture@localhost/postgres' }, 'database'), /QA_DISPOSABLE_DB_REQUIRED/);
    assert.equal(buildEnvironment({ ROLESIFT_REPLAY_ADMIN_DB_URL: 'postgresql://fixture@127.0.0.1:6543/postgres', ROLESIFT_DISPOSABLE_DB: '1' }, 'database').ROLESIFT_DISPOSABLE_DB, '1');
    assert.deepEqual(Object.keys(LANES), ['fast', 'database', 'reliability', 'package']);
    const child = execFileSync(process.execPath, ['-e', "try { fetch('https://api.openai.com/v1/responses'); process.exitCode=2; } catch(e) { if(e.code!=='QA_NETWORK_BLOCKED') throw e; console.log('blocked'); }"], { env, encoding: 'utf8' });
    assert.equal(child.trim(), 'blocked', 'Child Node processes must inherit the guard');
    require('./qa-launch-network-guard.cjs');
    const http = require('node:http'), https = require('node:https'), net = require('node:net'), tls = require('node:tls');
    const blocked = fn => assert.throws(fn, error => error.code === 'QA_NETWORK_BLOCKED');
    blocked(() => fetch('https://api.openai.com/v1/responses'));
    blocked(() => https.request('https://api.stripe.com/v1/customers'));
    blocked(() => http.get({ hostname: 'project.supabase.co' }));
    blocked(() => http.request('http://127.0.0.1', { hostname: 'production.invalid' }));
    blocked(() => net.connect(443, 'production.invalid'));
    blocked(() => new net.Socket().connect({ host: 'production.invalid', port: 443 }));
    blocked(() => tls.connect({ host: 'production.invalid', port: 443 }));
    const server = http.createServer((req, res) => { if(req.url === '/redirect') { res.writeHead(302, { location: 'https://production.invalid/' }); res.end(); } else res.end('local-ok'); });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      assert.equal(await (await fetch(base)).text(), 'local-ok');
      await assert.rejects(fetch(base + '/redirect'), error => error.code === 'QA_NETWORK_BLOCKED' || error.cause?.code === 'QA_NETWORK_BLOCKED');
    } finally { await new Promise(resolve => server.close(resolve)); }
    console.log('PASS QA environment isolation, local-DB guards, inherited protection, blocked provider/HTTP/TCP/TLS/redirect egress, and allowed real loopback HTTP');
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
