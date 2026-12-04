#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const guard = path.join(__dirname, 'qa-launch-network-guard.cjs');
const LANES = Object.freeze({
  fast: [['npm', 'test'], ['npm', 'run', 'smoke'], ['npm', 'run', 'verify:migration-deployment'], ['npm', 'run', 'build:vercel']],
  database: [['npm', 'run', 'verify:supabase:local-postgres']],
  reliability: [
    ['node', 'scripts/lib/decision-quality-policy-vnext.js', '--verify'],
    ['npm', 'run', 'eval:decision-quality', '--', '--policy', 'vnext'],
    ['npm', 'run', 'fuzz:decision-quality', '--', '--policy', 'vnext'],
    // The prospective mutation runner itself checks all unmutated target suites.
    ['npm', 'run', 'test:critical-mutations', '--', '--policy', 'vnext']
  ],
  package: [['npm', 'run', 'verify:release-runtime'], ['npm', 'run', 'package:extension:release'], ['npm', 'run', 'validate:extension:release'], ['npm', 'run', 'test:release-reproducibility']]
});
function assertCleanConfig(directory = root) {
  const forbidden = fs.readdirSync(directory).filter(name => /^\.env(?:\.|$)/.test(name) && !/\.(?:example|sample|template)$/.test(name));
  if (forbidden.length) throw new Error('QA_ENV_FILE_PRESENT: use a clean worktree without local environment files');
}
function buildEnvironment(source, lane) {
  const safeKeys = ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'COMSPEC', 'LANG', 'LC_ALL', 'TERM'];
  const env = Object.fromEntries(safeKeys.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
  Object.assign(env, { CI: 'true', NODE_ENV: 'test', NO_COLOR: '1',
    NODE_OPTIONS: `--require=${JSON.stringify(guard)}`,
    ROLESIFT_USE_OPENAI: 'false', ROLESIFT_USE_OPENAI_PROFILE: 'false',
    PAID_CHECKOUT_ENABLED: 'false', PUBLIC_PAID_CHECKOUT_ENABLED: 'false',
    ROLESIFT_ACQUISITION_MODE: 'private_beta', ROLESIFT_DISABLE_OPERATIONAL_MONITORING: 'true',
    npm_config_userconfig: os.devNull,
    npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' });
  if (lane === 'database') {
    let target;
    try { target = new URL(source.ROLESIFT_REPLAY_ADMIN_DB_URL); } catch { throw new Error('QA_DISPOSABLE_DB_REQUIRED'); }
    // No host/hostaddr/service query parameters that could override localhost in libpq.
    if (!['postgres:', 'postgresql:'].includes(target.protocol) ||
        !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
        target.search || target.hash || !target.username || source.ROLESIFT_DISPOSABLE_DB !== '1') {
      throw new Error('QA_DISPOSABLE_DB_REQUIRED: explicit local database URL and disposable acknowledgement required');
    }
    env.ROLESIFT_REPLAY_ADMIN_DB_URL = target.href;
    env.ROLESIFT_DISPOSABLE_DB = '1';
    if (source.PSQL_BIN) env.PSQL_BIN = source.PSQL_BIN;
  }
  return env;
}
function main() {
  const [lane, option, ...extra] = process.argv.slice(2);
  if (!Object.hasOwn(LANES, lane) || (option && option !== '--plan') || extra.length) throw new Error('Usage: node scripts/qa-launch-run.js fast|database|reliability|package [--plan]');
  if (!process.versions.node.startsWith('22.')) throw new Error('QA_NODE_VERSION: Node 22 is required');
  assertCleanConfig();
  const env = buildEnvironment(process.env, lane);
  if (option === '--plan') {
    console.log(JSON.stringify({ lane, commands: LANES[lane], network: 'Node loopback only', providerCalls: false, productionCredentials: false }, null, 2));
    return;
  }
  const startedAt = new Date().toISOString();
  const sourceStatus = spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd: root, encoding: 'utf8', env });
  const report = { lane, startedAt, sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', env }).stdout?.trim() || null,
    workingTreeDirty: sourceStatus.status === 0 ? Boolean(sourceStatus.stdout.trim()) : null, steps: [], passed: false };
  const directory = path.join(root, 'artifacts', 'launch-ci'); fs.mkdirSync(directory, { recursive: true });
  for (const [command, ...args] of LANES[lane]) {
    console.log(`\nQA ${lane}: ${command} ${args.join(' ')}`);
    const start = Date.now();
    const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', timeout: 20 * 60 * 1000 });
    report.steps.push({ command: [command, ...args], exitCode: result.status, signal: result.signal || null, durationMs: Date.now() - start, errorCode: result.error?.code || null });
    fs.writeFileSync(path.join(directory, `${lane}.json`), JSON.stringify(report, null, 2) + '\n');
    if (result.status !== 0 || result.error) { process.exitCode = result.status || 1; return; }
  }
  report.passed = true; report.completedAt = new Date().toISOString();
  fs.writeFileSync(path.join(directory, `${lane}.json`), JSON.stringify(report, null, 2) + '\n');
}
if (require.main === module) { try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { LANES, assertCleanConfig, buildEnvironment };
