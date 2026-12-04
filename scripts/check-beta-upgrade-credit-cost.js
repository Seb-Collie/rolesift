'use strict';
// Actual upgrade -> allowance -> reservation functions; synthetic Supabase responses only.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const scanAccess = require('../api/scan-access');
const { buildScanCacheKey, buildScanUpgradeContext } = require('../api/analyze-job');
const envKeys = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ROLESIFT_ACQUISITION_MODE', 'PAID_CHECKOUT_ENABLED', 'PUBLIC_PAID_CHECKOUT_ENABLED'];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]])), originalFetch = global.fetch;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: 'https://beta-upgrade-synthetic.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'synthetic-anon-key', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-key', ROLESIFT_ACQUISITION_MODE: 'private_beta', PAID_CHECKOUT_ENABLED: 'false', PUBLIC_PAID_CHECKOUT_ENABLED: 'false' });
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.test', email_confirmed_at: '2026-01-01T00:00:00.000Z', confirmed_at: '2026-01-01T00:00:00.000Z', user_metadata: {} };
const token = 'synthetic-access-token';
const base = { jobDescription: 'Graduate analyst. Analyse customer data using SQL and communicate findings to colleagues.', sourceUrl: 'https://jobs.example/graduate-analyst', jobMetadata: { title: 'Graduate Analyst', company: 'Synthetic Example' }, jobFitProfile: { cv_facts: { skills: ['SQL'], experience_summary: ['Built SQL reports during university project'] } } };
const input = tier => ({ ...base, scanType: tier });
let settings, calls = [], mockError = null, checks = 0;
function configure(values = {}) { settings = { remainingCredits: 30, maxLevel: 3, expiresAt: null, invite: true, paidPlan: null, previousTier: 'quick', adminGrant: 0, ...values }; calls = []; mockError = null; }
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/' + (Array.isArray(data) ? data.length : 1) } }); }
global.fetch = async (url, options = {}) => {
  try {
    const parsed = new URL(url); assert.equal(parsed.origin, 'https://beta-upgrade-synthetic.supabase.co');
    const route = parsed.pathname, body = options.body ? JSON.parse(options.body) : null; calls.push({ url: parsed, route, body });
    if (route.endsWith('/rpc/get_scan_credit_deep_usage')) return json([{ deep_scans_used: settings.deepScansUsed || 0 }]);
    if (route.endsWith('/rpc/get_scan_credit_balance_scoped')) return json([{ credits_remaining: settings.remainingCredits, plan_credits_remaining: settings.remainingCredits, plan_credits_used: 0, grant_credits_remaining: settings.adminGrant }]);
    if (route.endsWith('/rpc/recover_stale_scan_credit_reservations')) return json([{ refunds_created: 0 }]);
    if (route.endsWith('/rpc/reserve_scan_work')) return json([{ event_id: '22222222-2222-4222-8222-222222222222', credits_delta: -body.target_credit_cost,
      credits_remaining: settings.remainingCredits - body.target_credit_cost, deep_scans_used: body.target_scan_type === 'deep' ? 1 : 0, deep_scans_allowed: body.target_deep_scans_allowed,
      idempotency_state: 'new', reservation_request_id: body.target_request_id, reservation_billing_fingerprint: body.target_work_fingerprint }]);
    if (route.endsWith('/subscriptions')) return json(settings.paidPlan ? [{ status: 'active', plan: settings.paidPlan, current_period_end: '2099-01-01T00:00:00.000Z' }] : []);
    if (route.endsWith('/beta_trials')) return json([]);
    if (route.endsWith('/beta_access')) return json(settings.invite ? [{ email: user.email, approved: true, plan: 'beta', status: 'active', quick_scan_credits: settings.remainingCredits, profile_match_scans_remaining: settings.remainingCredits, deep_scan_credits: settings.remainingCredits, max_level: settings.maxLevel, expires_at: settings.expiresAt }] : []);
    if (route.endsWith('/scan_credit_events')) return json(parsed.searchParams.get('event_type')?.includes('admin_test_credit_grant') && settings.adminGrant ? [{ event_type: 'admin_test_credit_grant', credits_delta: settings.adminGrant }] : []);
    if (route.endsWith('/scan_results')) { if (!settings.previousTier) return json([]); const key = buildScanCacheKey(user.id, input(settings.previousTier));
      assert.equal(parsed.searchParams.get('user_id'), 'eq.' + user.id); assert.equal(parsed.searchParams.get('job_fingerprint'), 'eq.' + key.jobFingerprint);
      return json([{ id: 'previous-' + settings.previousTier, scan_type: settings.previousTier, cv_fingerprint: key.cvFingerprint, credits_charged: scanAccess.getScanCreditCost(settings.previousTier), created_at: '2026-01-01T00:00:00.000Z', expires_at: '2099-01-01T00:00:00.000Z' }]); }
    throw new Error('Unexpected synthetic REST endpoint: ' + route);
  } catch (error) { mockError = error; throw error; }
};
async function upgradedAllowance(tier) {
  const context = input(tier), upgrade = await buildScanUpgradeContext(token, user.id, buildScanCacheKey(user.id, context), context);
  if (mockError) throw mockError;
  const allowance = await scanAccess.canRunScan(user, token, tier, upgrade.creditsCharged); if (mockError) throw mockError;
  return { upgrade, allowance };
}
async function main() {
  configure({ remainingCredits: 3 });
  const first = await upgradedAllowance('full'); assert.equal(first.upgrade.creditsCharged, 3); assert.equal(first.allowance.currentPlan, 'beta');
  assert.equal(first.allowance.scanCreditCost, 3, 'Actual beta allowance must honor calculated Quick→Full upgrade cost'); assert.equal(first.allowance.allowed, true, 'Exactly three credits must fund the discounted Full scan'); checks++;
  // Each discounted allowance feeds the real reservation wire cost, including a direct Quick→Deep upgrade.
  for (const [tier, previousTier, expected] of [['quick', null, 2], ['full', 'quick', 3], ['deep', 'full', 5], ['deep', 'quick', 8]]) {
    configure({ remainingCredits: expected, previousTier });
    const { upgrade, allowance } = await upgradedAllowance(tier);
    assert.equal(upgrade.creditsCharged, expected); assert.equal(allowance.scanCreditCost, expected); assert.equal(allowance.allowed, true); assert.equal(allowance.creditsRemaining, expected);
    const reservation = await scanAccess.reserveScanCredits(user.id, allowance, tier, allowance.scanCreditCost, 'analyze-job-private-beta-upgrade', 'synthetic-request-' + tier, 'synthetic-billing-fingerprint');
    if (mockError) throw mockError;
    const wire = calls.filter(call => call.route.endsWith('/rpc/reserve_scan_work')); assert.equal(wire.length, 1);
    assert.equal(wire[0].body.target_credit_cost, expected); assert.equal(wire[0].body.target_user_id, user.id); assert.equal(wire[0].body.target_credit_window, 'lifetime');
    assert.equal(reservation.creditsDelta, -expected); assert.equal(reservation.creditsRemaining, 0); assert.equal(reservation.reserved, true); checks++;
    configure({ remainingCredits: expected - 1, previousTier });
    const blocked = await upgradedAllowance(tier); assert.equal(blocked.allowance.allowed, false); assert.equal(blocked.allowance.scanCreditCost, expected); assert.equal(blocked.allowance.reason, 'SCAN_LIMIT_REACHED');
    assert.equal(calls.some(call => call.route.endsWith('/rpc/reserve_scan_work')), false); checks++;
  }
  // No override retains canonical prices and requires the entire amount.
  for (const [tier, expected] of [['quick', 2], ['full', 5], ['deep', 10]]) {
    for (const remainingCredits of [expected, expected - 1]) { configure({ remainingCredits }); const allowance = await scanAccess.canRunScan(user, token, tier);
      if (mockError) throw mockError; assert.equal(allowance.scanCreditCost, expected); assert.equal(allowance.allowed, remainingCredits === expected); checks++; }
  }
  for (const [maxLevel, tier, override] of [[1, 'full', 3], [1, 'deep', 5], [2, 'deep', 5]]) {
    configure({ maxLevel }); const allowance = await scanAccess.canRunScan(user, token, tier, override); if (mockError) throw mockError;
    assert.equal(allowance.allowed, false); assert.equal(allowance.reason, 'SCAN_TYPE_NOT_ALLOWED'); assert.equal(allowance.scanCreditCost, override); checks++;
  }
  configure({ expiresAt: '2000-01-01T00:00:00.000Z' });
  const expired = await scanAccess.canRunScan(user, token, 'full', 3); if (mockError) throw mockError;
  assert.equal(expired.allowed, false); assert.equal(expired.reason, 'INVITE_ACCESS_EXPIRED'); checks++;
  // Ordinary subscriptions retain existing discounts and scan-level entitlements.
  for (const plan of ['starter', 'plus', 'pro']) {
    configure({ invite: false, paidPlan: plan, remainingCredits: 3 });
    const allowed = await scanAccess.canRunScan(user, token, 'full', 3); if (mockError) throw mockError;
    assert.equal(allowed.currentPlan, plan); assert.equal(allowed.allowed, true); assert.equal(allowed.scanCreditCost, 3); checks++;
  }
  configure({ invite: false, paidPlan: 'plus', deepScansUsed: 2 }); const cappedDeep = await scanAccess.canRunScan(user, token, 'deep', 5); if (mockError) throw mockError;
  assert.equal(cappedDeep.allowed, false); assert.equal(cappedDeep.reason, 'PLUS_APPLICATION_STRATEGY_LIMIT_REACHED'); checks++;
  configure({ invite: false, paidPlan: 'starter' }); const starterDeep = await scanAccess.canRunScan(user, token, 'deep', 0); if (mockError) throw mockError;
  assert.equal(starterDeep.allowed, false); assert.equal(starterDeep.reason, 'SCAN_TYPE_NOT_ALLOWED'); checks++;
  process.env.ROLESIFT_ACQUISITION_MODE = 'public_free'; configure({ invite: false, remainingCredits: 2 });
  const freeQuick = await scanAccess.canRunScan(user, token, 'quick'); if (mockError) throw mockError; assert.equal(freeQuick.allowed, true); assert.equal(freeQuick.scanCreditCost, 2);
  const freeFull = await scanAccess.canRunScan({ ...user, user_metadata: { admin: true } }, token, 'full', 0); if (mockError) throw mockError;
  assert.equal(freeFull.allowed, false); assert.equal(freeFull.reason, 'SCAN_TYPE_NOT_ALLOWED'); checks++;
  const unconfirmed = await scanAccess.canRunScan({ ...user, confirmed_at: '', email_confirmed_at: '' }, token, 'quick', 0); if (mockError) throw mockError;
  assert.equal(unconfirmed.allowed, false); assert.equal(unconfirmed.reason, 'EMAIL_CONFIRMATION_REQUIRED'); checks++;
  process.env.ROLESIFT_ACQUISITION_MODE = 'private_beta'; configure({ remainingCredits: 0, adminGrant: 3 });
  const adminGranted = await scanAccess.canRunScan(user, token, 'full', 3); if (mockError) throw mockError;
  assert.equal(adminGranted.testCreditGrant, 3); assert.equal(adminGranted.creditsRemaining, 3); assert.equal(adminGranted.allowed, true); assert.equal(adminGranted.scanCreditCost, 3); checks++;
  console.log(JSON.stringify({ passed: true, checks, mockedDatabaseOnly: true, actualFunctions: ['buildScanUpgradeContext', 'getCreditAllowance', 'canRunScan', 'reserveScanCredits'], providerCalls: 0 }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { global.fetch = originalFetch; for (const key of envKeys) if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key]; });
