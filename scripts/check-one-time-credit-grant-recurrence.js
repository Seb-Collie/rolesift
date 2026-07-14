#!/usr/bin/env node

// Regression diagnostic for one-time grants on weekly paid plans.
//
// Run directly to prove a consumed grant does not recur:
//   node scripts/check-one-time-credit-grant-recurrence.js
//
// Week A spends Starter's 30-credit base plus a 30-credit one-time grant.
// Week B must start with only the renewed 30-credit base, not the consumed grant.

const assert = require("node:assert/strict");
const path = require("node:path");

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://grant-recurrence.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "grant-recurrence-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "grant-recurrence-service-role-key";

const originalFetch = global.fetch;
const scanAccessPath = path.join("..", "api", "scan-access");
delete require.cache[require.resolve(scanAccessPath)];
const scanAccess = require(scanAccessPath);

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  global.fetch = originalFetch;
});

async function main() {
  global.fetch = createFetchMock({
    plan_credits_used: 30,
    plan_credits_remaining: 0,
    grant_credits_remaining: 0,
    credits_remaining: 0
  });
  const weekA = await scanAccess.getCreditAllowance(paidUser(), "grant-recurrence-access-token");
  assert.equal(weekA.planCreditsUsed, 30);
  assert.equal(weekA.oneTimeCreditsRemaining, 0);
  assert.equal(weekA.creditsRemaining, 0);

  global.fetch = createFetchMock({
    plan_credits_used: 0,
    plan_credits_remaining: 30,
    grant_credits_remaining: 0,
    credits_remaining: 30
  });
  const weekB = await scanAccess.getCreditAllowance(paidUser(), "grant-recurrence-access-token");
  assert.equal(weekB.currentPlan, "starter");
  assert.equal(
    weekB.creditsAllowed,
    30,
    "A one-time grant consumed in week A must not be added to the renewed paid-plan base in week B."
  );
  console.log("One-time credit grant recurrence check passed.");
}

function paidUser() {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "paid@example.com",
    confirmed_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
    user_metadata: {}
  };
}

function createFetchMock(balance) {
  return async (url) => {
    const requestUrl = String(url || "");

    if (requestUrl.includes("/rest/v1/rpc/recover_stale_scan_credit_reservations")) {
      return jsonResponse([{ refunds_created: 0 }]);
    }
    if (requestUrl.includes("/rest/v1/subscriptions?")) {
      return jsonResponse([{
        status: "active",
        plan: "starter",
        current_period_end: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      }]);
    }
    if (requestUrl.includes("/rest/v1/beta_trials?")) return jsonResponse([]);
    if (requestUrl.includes("/rest/v1/beta_access?")) return jsonResponse([]);
    if (requestUrl.includes("/rest/v1/rpc/get_scan_credit_balance")) {
      return jsonResponse([balance]);
    }
    if (requestUrl.includes("/rest/v1/scan_credit_events?") && requestUrl.includes("admin_test_credit_grant")) {
      return jsonResponse([]);
    }
    if (requestUrl.includes("/rest/v1/scan_credit_events?") && requestUrl.includes("scan_completed")) {
      return jsonResponse([]);
    }

    throw new Error(`Unexpected one-time grant diagnostic request: ${requestUrl}`);
  };
}

function jsonResponse(data) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(data),
    headers: {
      get(name) {
        return String(name || "").toLowerCase() === "content-range"
          ? `0-${Math.max(0, data.length - 1)}/${data.length}`
          : "";
      }
    }
  };
}
