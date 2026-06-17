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

  const reserveCall = calls.find((call) => call.url.includes("/rest/v1/rpc/reserve_scan_credits"));
  assert.ok(reserveCall, "Invite access should reserve through the canonical scan credit ledger RPC.");
  assert.equal(calls.some((call) => call.url.includes("/rest/v1/rpc/reserve_beta_access_scan")), false);
  assert.equal(reserveCall.body.target_credit_cost, 10);
  assert.equal(reserveCall.body.target_credit_window, "lifetime");
  assert.equal(reservation.creditsDelta, -10);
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

    if (requestUrl.includes("/rest/v1/rpc/reserve_scan_credits")) {
      return jsonResponse(200, [{
        event_id: "22222222-2222-4222-8222-222222222222",
        credits_delta: -Number(body?.target_credit_cost || 0),
        credits_remaining: Math.max(0, Number(body?.target_credits_allowed || 0) - Number(body?.target_credit_cost || 0)),
        deep_scans_used: body?.target_scan_type === "deep" ? 1 : 0,
        deep_scans_allowed: body?.target_deep_scans_allowed ?? null,
        idempotency_state: "new",
        reservation_request_id: body?.target_request_id || null,
        reservation_billing_fingerprint: body?.target_billing_fingerprint || null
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
    headers: {
      get(name) {
        return String(name || "").toLowerCase() === "content-range" ? `0-${Array.isArray(data) ? data.length : 1}/${Array.isArray(data) ? data.length : 1}` : "";
      }
    }
  };
}
