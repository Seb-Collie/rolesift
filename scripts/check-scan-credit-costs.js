#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");

const envKeys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY"
];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  global.fetch = originalFetch;
  for (const key of envKeys) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
});

async function main() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://scan-costs.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "scan-costs-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "scan-costs-service-role-key";

  const scanAccessPath = path.join("..", "api", "scan-access");
  delete require.cache[require.resolve(scanAccessPath)];
  const scanAccess = require(scanAccessPath);

  assert.equal(scanAccess.SCAN_CREDIT_COSTS.quick, 2);
  assert.equal(scanAccess.SCAN_CREDIT_COSTS.full_cv, 5);
  assert.equal(scanAccess.SCAN_CREDIT_COSTS.deep, 10);
  assert.equal(scanAccess.PRIVATE_BETA_QUICK_SCAN_COST, scanAccess.SCAN_CREDIT_COSTS.quick);
  assert.equal(scanAccess.PRIVATE_BETA_PROFILE_MATCH_SCAN_COST, scanAccess.SCAN_CREDIT_COSTS.full_cv);
  assert.equal(scanAccess.PRIVATE_BETA_DEEP_SCAN_COST, scanAccess.SCAN_CREDIT_COSTS.deep);

  await assertInviteAllowanceReturnsCanonicalCosts(scanAccess);
  await assertInviteInsufficientCreditChecks(scanAccess);
  await assertInviteReservationUsesCanonicalLedger(scanAccess);
  const baseFetch = createScanAccessFetchMock({ remainingCredits: 0 });
  global.fetch = (url, options) => String(url).includes("/rest/v1/subscriptions?")
    ? Promise.resolve(jsonResponse(200, [{ status: "active", plan: "pro", billing_review_required: true }]))
    : baseFetch(url, options);
  const held = await scanAccess.canRunScan(inviteUser(), "scan-costs-access-token", "deep");
  assert.notEqual(held.currentPlan, "pro");
  assert.equal(held.allowed, false, "An active paid subscription under billing review must not grant scans.");
  const allowance = await scanAccess.getCreditAllowance(inviteUser(), "scan-costs-access-token");
  assert.equal(allowance.billingReviewRequired, true);

  await assertMonthlyAllowance(scanAccess);
  console.log("Scan credit cost checks passed.");
}

async function assertInviteAllowanceReturnsCanonicalCosts(scanAccess) {
  global.fetch = createScanAccessFetchMock({ remainingCredits: 30, grantRows: inviteGrantRows(30) });
  const allowance = await scanAccess.getCreditAllowance(inviteUser(), "scan-costs-access-token");

  assert.equal(allowance.currentPlan, "beta");
  assert.equal(allowance.creditsAllowed, 30);
  assert.equal(allowance.creditsRemaining, 30);
  assert.deepEqual(allowance.scanCreditCosts, { quick: 2, full_cv: 5, deep: 10 });

  for (const [scanType, expectedCost] of [["quick", 2], ["full", 5], ["deep", 10]]) {
    const result = await scanAccess.canRunScan(inviteUser(), "scan-costs-access-token", scanType);
    assert.equal(result.allowed, true, `${scanType} should be allowed with 30 invite-access credits.`);
    assert.equal(result.scanCreditCost, expectedCost, `${scanType} should use canonical invite-access cost.`);
  }
}

async function assertInviteInsufficientCreditChecks(scanAccess) {
  const cases = [
    { scanType: "quick", remainingCredits: 1, expectedCost: 2 },
    { scanType: "full", remainingCredits: 4, expectedCost: 5 },
    { scanType: "deep", remainingCredits: 9, expectedCost: 10 }
  ];

  for (const item of cases) {
    global.fetch = createScanAccessFetchMock({ remainingCredits: item.remainingCredits });
    const result = await scanAccess.canRunScan(inviteUser(), "scan-costs-access-token", item.scanType);
    assert.equal(result.allowed, false, `${item.scanType} should be blocked below canonical cost.`);
    assert.equal(result.reason, "SCAN_LIMIT_REACHED");
    assert.equal(result.scanCreditCost, item.expectedCost);
    assert.match(result.message, /invite-access credits/i);
  }
}

async function assertInviteReservationUsesCanonicalLedger(scanAccess) {
  const calls = [];
  global.fetch = createScanAccessFetchMock({
    remainingCredits: 30,
    grantRows: inviteGrantRows(30),
    calls
  });
  const allowance = await scanAccess.canRunScan(inviteUser(), "scan-costs-access-token", "deep");
  const reservation = await scanAccess.reserveScanCredits(
    inviteUser().id,
    allowance,
    "deep",
    null,
    "analyze-job-private-beta",
    "scan-costs-request",
    "scan-costs-fingerprint"
  );

  const reserveCall = calls.find((call) => call.url.includes("/rest/v1/rpc/reserve_scan_work"));
  assert.ok(reserveCall, "Invite access should reserve through the canonical scan credit ledger RPC.");
  assert.equal(calls.some((call) => call.url.includes("/rest/v1/rpc/reserve_beta_access_scan")), false);
  assert.equal(reserveCall.body.target_credit_cost, 10);
  assert.equal(reserveCall.body.target_credit_window, "lifetime");
  assert.equal(reservation.creditsDelta, -10);
}

async function assertMonthlyAllowance(scanAccess) {
  const start = new Date(Date.now() - 86400000).toISOString();
  const end = new Date(Date.now() + 86400000).toISOString();
  const calls = [];
  const base = createScanAccessFetchMock({ remainingCredits: 0, calls });
  let quota = { scans_used: 199, scans_reserved: 0, scans_remaining: 1, period_start: start, period_end: end };
  global.fetch = async (url, options) => {
    if (String(url).includes('/rpc/consume_api_rate_limit')) return jsonResponse(200, [{ allowed:true, remaining:59 }]);
    if (String(url).includes('/auth/v1/user')) return jsonResponse(200, inviteUser());
    if (String(url).includes('/rest/v1/subscriptions?')) return jsonResponse(200, [{ status: 'active', plan: 'pro', billing_model: 'pro_200_monthly', current_period_start: start, current_period_end: end }]);
    if (String(url).includes('/rpc/get_monthly_scan_quota')) return jsonResponse(200, [quota]);
    if (String(url).includes('/rpc/get_scan_credit_balance_scoped')) return jsonResponse(200, [{ plan_credits_used: 1000, plan_credits_remaining: 0, credits_remaining: 0 }]);
    if (String(url).includes('/rpc/get_scan_credit_deep_usage')) return jsonResponse(200, [{ deep_scans_used: 100 }]);
    if (String(url).includes('/scan_credit_events?')) return jsonResponse(200, []);
    return base(url, options);
  };
  for (const [type, cost] of [['quick', 2], ['full', 5], ['deep', 10]]) {
    const allowance = await scanAccess.canRunScan(inviteUser(), 'fixture', type);
    assert.equal(allowance.allowed, true);
    assert.equal(allowance.scanQuota.remaining, 1);
    assert.equal(allowance.scansUsed, 199);
    assert.equal(allowance.scansAllowed, 200);
    assert.equal(allowance.scanCreditCost, cost);
    await scanAccess.reserveScanCredits(inviteUser().id, allowance, type, null, 'analyze-job', `monthly-${type}`, `monthly-fp-${type}`);
    const request = calls.filter(call => call.url.includes('/rpc/reserve_scan_work')).at(-1).body;
    assert.equal(request.target_credit_cost, cost);
    assert.equal(request.target_credits_allowed, null);
    assert.equal(request.target_source, 'analyze-job:monthly-scans');
  }
  const { handleScanAllowance } = require('../api/scan-allowance');
  async function publicAllowance() {
    const response = { setHeader() {}, writeHead(status) { this.status=status; }, end(body) { this.body=JSON.parse(body); } };
    await handleScanAllowance({ method:'GET', headers:{ authorization:'Bearer fixture' }, socket:{remoteAddress:'127.0.0.1'} }, response);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body;
  }
  assert.equal((await publicAllowance()).scansRemaining, 1);
  const { monthlyUsageAfterSettlement } = require('../api/analyze-job');
  const current = await scanAccess.getCreditAllowance(inviteUser(), 'fixture');
  const after = await monthlyUsageAfterSettlement(current, inviteUser(), 'deep', async () => { throw new Error('temporary quota read failure'); });
  assert.equal(after.usageRefreshRequired, true);
  assert.deepEqual(after.scanQuota, current.scanQuota);
  const refreshed = await monthlyUsageAfterSettlement(current, inviteUser(), 'deep', async () => current);
  assert.equal(refreshed.usageRefreshRequired, undefined);
  quota = { ...quota, scans_used: 200, scans_remaining: 0 };
  assert.equal((await publicAllowance()).scansRemaining, 0);
  assert.equal((await scanAccess.canRunScan(inviteUser(), 'fixture', 'quick')).reason, 'MONTHLY_SCAN_LIMIT_REACHED');
  assert.equal((await scanAccess.canAccessCachedScan(inviteUser(), 'fixture', 'quick')).allowed, true);
  quota = { ...quota, scans_used: 199, scans_reserved: 1 };
  assert.equal((await scanAccess.canRunScan(inviteUser(), 'fixture', 'deep')).allowed, false);
  for (const bad of [{ ...quota, period_end: start }, { ...quota, period_start: 'invalid' }, { ...quota, scans_used: -1 }, { ...quota, scans_remaining: 1 }]) {
    const good = quota; quota = bad;
    await assert.rejects(scanAccess.getCreditAllowance(inviteUser(), 'fixture'), { code: 'SCAN_QUOTA_PERIOD_INVALID' });
    quota = good;
  }
}

function inviteUser() {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "invite@example.com",
    confirmed_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
    user_metadata: {}
  };
}

function inviteGrantRows(credits) {
  return [{ event_type: "invite_code_credit_grant", credits_delta: credits }];
}

function createScanAccessFetchMock({ remainingCredits, grantRows = [], debitRows = [], calls = [] }) {
  return async (url, options = {}) => {
    const requestUrl = String(url || "");
    const body = options.body ? JSON.parse(String(options.body)) : null;
    calls.push({ url: requestUrl, method: options.method || "GET", body });

    if (requestUrl.includes("/rest/v1/rpc/recover_stale_scan_credit_reservations")) {
      return jsonResponse(200, [{ refunds_created: 0 }]);
    }

    if (requestUrl.includes("/rest/v1/rpc/reserve_scan_work")) {
      return jsonResponse(200, [{
        event_id: "22222222-2222-4222-8222-222222222222",
        credits_delta: -Number(body?.target_credit_cost || 0),
        credits_remaining: Math.max(0, Number(body?.target_credits_allowed || 0) - Number(body?.target_credit_cost || 0)),
        deep_scans_used: body?.target_scan_type === "deep" ? 1 : 0,
        deep_scans_allowed: body?.target_deep_scans_allowed ?? null,
        idempotency_state: "new",
        reservation_request_id: body?.target_request_id || null,
        reservation_billing_fingerprint: body?.target_work_fingerprint || null
      }]);
    }

    if (requestUrl.includes("/rest/v1/subscriptions?")) return jsonResponse(200, []);
    if (requestUrl.includes("/rest/v1/beta_trials?")) return jsonResponse(200, []);
    if (requestUrl.includes("/rest/v1/beta_access?")) {
      return jsonResponse(200, [{
        email: "invite@example.com",
        approved: true,
        plan: "beta",
        status: "active",
        quick_scan_credits: remainingCredits,
        profile_match_scans_remaining: remainingCredits,
        deep_scan_credits: remainingCredits,
        max_level: 3,
        expires_at: null
      }]);
    }
    if (requestUrl.includes("/rest/v1/scan_credit_events?") && requestUrl.includes("scan_credit_debit")) {
      return jsonResponse(200, debitRows);
    }
    if (requestUrl.includes("/rest/v1/scan_credit_events?") && requestUrl.includes("invite_code_credit_grant")) {
      return jsonResponse(200, grantRows);
    }

    throw new Error(`Unexpected scan credit cost request: ${requestUrl}`);
  };
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
    json: async () => data,
    headers: {
      get(name) {
        return String(name || "").toLowerCase() === "content-range" ? `0-${Array.isArray(data) ? data.length : 1}/${Array.isArray(data) ? data.length : 1}` : "";
      }
    }
  };
}
