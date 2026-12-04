'use strict';
// Actual upgrade lookup and cache fingerprints, with a strictly synthetic REST boundary.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const { buildScanCacheKey, buildScanUpgradeContext } = require('../api/analyze-job');
const { profileSummaryForPrompt } = require('../api/job-fit-profile-utils');
const originalFetch = global.fetch;
const envKeys = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://upgrade-synthetic.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-unused-service-key';
const user = 'synthetic-user-a', token = 'synthetic-user-a-token';
const profile = { cv_facts: { education_level: 'BSc', degree_subject: 'Business Analytics', graduation_year: '2026',
  education_summary: ['Completed BSc Business Analytics'], skills: ['SQL', 'Excel', 'Power BI'],
  experience_summary: Array.from({ length: 8 }, (_, i) => `Analysed sales dataset ${i + 1} with SQL and presented verified findings`),
  project_experience: Array.from({ length: 7 }, (_, i) => `Built reporting dashboard ${i + 1} in Power BI`),
  leadership_examples: ['Led student analysis team', 'Organised society projects', 'Mentored junior students', 'Coordinated a technical workshop'], seniority_level: 'junior' },
  job_preferences: { target_roles: ['Graduate Analyst'], target_locations: ['London'] },
  profile_summary_source_hash: 'trusted-revision-a', profile_summary_source_updated_at: '2026-11-01T00:00:00.000Z' };
const base = { jobDescription: 'Graduate Analyst. Analyse customer data using SQL and Excel, build reports and communicate findings to colleagues. London hybrid role.',
  sourceUrl: 'https://jobs.example/roles/analyst-101', sourceMode: 'manual_paste', jobMetadata: { title: 'Graduate Analyst', company: 'Synthetic Example', location: 'London' }, jobFitProfile: profile };
const input = tier => ({ ...base, scanType: tier });
const clone = value => JSON.parse(JSON.stringify(value));
const keys = Object.fromEntries(['quick', 'full', 'deep'].map(tier => [tier, buildScanCacheKey(user, input(tier))]));
let rows = [], calls = [], mockFailure = null, failureMode = null, activeLookup = null, checks = 0;
function row(tier, { owner = user, context = input(tier), id = tier + '-row', createdAt = '2026-11-30T12:00:00.000Z', expiresAt = '2099-01-01T00:00:00.000Z', ...extra } = {}) {
  const key = buildScanCacheKey(owner, { ...context, scanType: tier });
  return { id, user_id: owner, scan_type: tier, job_fingerprint: key.jobFingerprint, cv_fingerprint: key.cvFingerprint,
    credits_charged: { quick: 2, full: 3, deep: 5 }[tier], created_at: createdAt, expires_at: expiresAt, deleted_at: null, ...extra };
}
// Minimal independent interpretation of the REST eligibility grammar; filter BEFORE order/limit.
function splitTerms(text) { let depth = 0, start = 0; const terms = []; for (let i = 0; i < text.length; i++) { if (text[i] === '(') depth++; if (text[i] === ')') depth--; if (text[i] === ',' && depth === 0) { terms.push(text.slice(start, i)); start = i + 1; } } terms.push(text.slice(start)); return terms; }
function matchesExpression(text, item) {
  const group = /^(and|or)\((.*)\)$/.exec(text);
  if (group) { const values = splitTerms(group[2]).map(term => matchesExpression(term, item)); return group[1] === 'and' ? values.every(Boolean) : values.some(Boolean); }
  const predicate = /^(scan_type|cv_fingerprint)\.(eq|in)\.(.*)$/.exec(text); assert(predicate, 'Unrecognised eligibility predicate');
  return predicate[2] === 'eq' ? item[predicate[1]] === predicate[3] : splitTerms(predicate[3].slice(1, -1)).includes(item[predicate[1]]);
}
global.fetch = async (url, options) => {
  try {
    const parsed = new URL(url), query = parsed.searchParams;
    assert.equal(parsed.origin, 'https://upgrade-synthetic.supabase.co'); assert.equal(parsed.pathname, '/rest/v1/scan_results'); assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer ' + token); assert.equal(options.headers.apikey, 'synthetic-anon-key');
    assert.equal(query.get('deleted_at'), 'is.null'); assert.match(query.get('expires_at'), /^gt\./); assert.equal(query.get('order'), 'scan_type.asc,created_at.desc'); assert.equal(query.get('limit'), '1');
    calls.push({ url: parsed, query });
    const expression = 'or' + query.get('or'); assert(query.get('or'), 'Eligibility must be filtered before limit');
    const sourceKeys = Object.fromEntries(['quick', 'full', 'deep'].map(tier => [tier, buildScanCacheKey(activeLookup.owner, { ...activeLookup.context, scanType: tier })]));
    const costs = { quick: 2, full: 5, deep: 10 };
    for (const tier of ['quick', 'full', 'deep', 'invalid']) for (const fingerprint of new Set(['none', 'unrelated-profile', ...Object.values(sourceKeys).map(key => key.cvFingerprint)])) {
      const expected = costs[tier] < costs[activeLookup.tier] && (fingerprint === sourceKeys[tier]?.cvFingerprint || (tier === 'quick' && fingerprint === 'none'));
      assert.equal(matchesExpression(expression, { scan_type: tier, cv_fingerprint: fingerprint }), Boolean(expected), 'Query eligibility differs from source-tier identity contract');
    }
    const expiryBoundary = new Date(query.get('expires_at').slice(3)).getTime(); assert(Number.isFinite(expiryBoundary)); assert(Math.abs(Date.now() - expiryBoundary) < 5000);
    const matched = rows.filter(item => query.get('user_id') === 'eq.' + item.user_id && query.get('job_fingerprint') === 'eq.' + item.job_fingerprint && item.deleted_at === null && new Date(item.expires_at).getTime() > expiryBoundary && matchesExpression(expression, item))
      .sort((a, b) => a.scan_type.localeCompare(b.scan_type) || new Date(b.created_at) - new Date(a.created_at)).slice(0, 1);
    if (failureMode === 'http') return new Response(JSON.stringify({ message: 'Synthetic database unavailable' }), { status: 503 });
    if (failureMode === 'invalid-json') return new Response('invalid JSON', { status: 200 });
    if (failureMode === 'transport') return Promise.reject(new Error('Synthetic transport failure'));
    return new Response(JSON.stringify(matched), { status: 200 });
  } catch (error) { mockFailure = error; throw error; }
};
async function lookup(tier, context = input(tier), owner = user) {
  const before = calls.length, originalInput = JSON.stringify(context); mockFailure = null; activeLookup = { tier, context, owner };
  let result;
  try { result = await buildScanUpgradeContext(token, owner, buildScanCacheKey(owner, context), context); }
  catch (error) { if (mockFailure) throw mockFailure; throw error; }
  finally { assert.equal(JSON.stringify(context), originalInput, 'Upgrade lookup must not mutate target input'); }
  if (mockFailure) throw mockFailure;
  if (tier === 'quick') assert.equal(calls.length, before, 'Quick must not query lower tiers');
  else { assert.equal(calls.length, before + 1); assert.equal(calls.at(-1).query.get('user_id'), 'eq.' + owner); assert.equal(calls.at(-1).query.get('job_fingerprint'), 'eq.' + buildScanCacheKey(owner, context).jobFingerprint); }
  return result;
}
async function main() {
  assert.notEqual(keys.quick.cvFingerprint, keys.full.cvFingerprint); assert.notEqual(keys.full.cvFingerprint, keys.deep.cvFingerprint);
  assert.equal(keys.quick.jobFingerprint, keys.full.jobFingerprint); assert.equal(keys.full.jobFingerprint, keys.deep.jobFingerprint);
  assert.notDeepEqual(profileSummaryForPrompt(profile, { scanType: 'full' }), profileSummaryForPrompt(profile, { scanType: 'deep' })); checks++;
  rows = []; assert.equal((await lookup('quick')).creditsCharged, 2); checks++;
  rows = [row('quick')];
  const full = await lookup('full');
  assert.equal(full.creditsCharged, 3, 'Same saved profile Quick→Full upgrade must charge only 3 credits despite different tier-shaped fingerprints');
  assert.equal(full.fromScanType, 'quick'); assert.equal(full.upgradeCreditDiscount, 2); checks++;
  rows = [row('quick', { createdAt: '2026-12-01T12:00:00.000Z' }), row('full')];
  const deep = await lookup('deep'); assert.equal(deep.creditsCharged, 5); assert.equal(deep.fromScanType, 'full'); assert.equal(deep.fromScanResultId, 'full-row'); checks++;
  rows = [row('quick')]; assert.equal((await lookup('deep')).creditsCharged, 8); checks++;
  const frozenCvHashes = { quick: 'c165b0fe6964122c5a92aea67c1703aaff13cb0eacfff232a0a8c846b74ec531', full: '2364d62b820b16a96611398420f5d1a5711242d0c05865882d5ba4f410946033', deep: '90e6ebf6590b669c5c3faf7ab89719a74af1e201d280f1d1bece12f996aefd24' };
  for (const tier of ['quick', 'full', 'deep']) { assert.equal(keys[tier].cvFingerprint, frozenCvHashes[tier], 'Existing tier-specific cache fingerprint changed'); assert.equal(keys[tier].jobFingerprint, 'ad627fde7f1229917d2955a0f218deb9175444a0ddd7f3ecabe348b59da9cdc6'); } checks++;
  // Both trusted revision and material facts invalidate a previous purchase match.
  for (const revise of [p => p.profile_summary_source_hash = 'trusted-revision-b', p => p.profile_summary_source_updated_at = '2026-12-01T00:00:00.000Z', p => p.cv_facts.skills = ['Unrelated skill'], p => p.cv_facts.experience_summary[0] = 'Changed commercial experience']) {
    const changed = clone(profile); revise(changed); rows = [row('quick'), row('full')];
    for (const tier of ['full', 'deep']) { const result = await lookup(tier, { ...input(tier), jobFitProfile: changed }); assert.equal(result.creditsCharged, tier === 'full' ? 5 : 10); assert.equal(result.applied, false); } checks++;
  }
  // Legacy profile-free Quick remains eligible; non-Quick "none" does not.
  rows = [row('quick', { cv_fingerprint: 'none' })]; assert.equal((await lookup('full')).creditsCharged, 3); assert.equal((await lookup('deep')).creditsCharged, 8); checks++;
  rows = [row('full', { cv_fingerprint: 'none' })]; assert.equal((await lookup('deep')).creditsCharged, 10); checks++;
  // Higher/equal tiers do not create an upgrade entitlement for a lower target.
  rows = [row('full'), row('deep')]; assert.equal((await lookup('full')).creditsCharged, 5); checks++;
  rows = [row('deep')]; assert.equal((await lookup('deep')).creditsCharged, 10); checks++;
  rows = [row('quick'), row('full')]; const otherJob = { ...input('deep'), sourceUrl: 'https://jobs.example/roles/different-202' };
  assert.equal((await lookup('deep', otherJob)).creditsCharged, 10); assert.equal((await lookup('deep', input('deep'), 'synthetic-user-b')).creditsCharged, 10); checks += 2;
  rows = [row('full', { expiresAt: '2000-01-01T00:00:00.000Z' }), row('quick', { deleted_at: '2026-01-01T00:00:00.000Z' })]; assert.equal((await lookup('deep')).creditsCharged, 10); checks++;
  // The eligible row must survive >20 newer nonmatching profiles and same-tier results.
  rows = Array.from({ length: 25 }, (_, i) => row('full', { id: 'unrelated-' + i, cv_fingerprint: 'other-' + i, createdAt: '2026-12-01T00:00:00.000Z' }));
  rows.push(row('deep'), row('full', { id: 'eligible-old', createdAt: '2026-01-01T00:00:00.000Z' }));
  assert.equal((await lookup('deep')).fromScanResultId, 'eligible-old'); checks++;
  rows = [row('full', { id: 'older', createdAt: '2026-01-01T00:00:00.000Z' }), row('full', { id: 'newest' }), row('quick', { createdAt: '2026-12-01T00:00:00.000Z' })];
  assert.equal((await lookup('deep')).fromScanResultId, 'newest'); checks++;
  for (const mode of ['http', 'invalid-json', 'transport']) { failureMode = mode; await assert.rejects(lookup('full'), error => error.statusCode === 503 && error.code === 'SCAN_UPGRADE_LOOKUP_UNAVAILABLE'); checks++; } failureMode = null;
  console.log(JSON.stringify({ passed: true, checks, databaseMockOnly: true, providerCalls: 0 }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  for (const key of envKeys) if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key];
});
