#!/usr/bin/env node
const assert = require("node:assert/strict");
const { proxyAuthRequest } = require("../api/auth-routes");

const settings = {
  NEXT_PUBLIC_SUPABASE_URL: "https://signup-contract.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false",
  VERCEL_ENV: "preview",
  NODE_ENV: "test",
  APP_BASE_URL: "https://signup-contract.example.test"
};
const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
Object.assign(process.env, settings);
const originalFetch = global.fetch;
const user = { id: "11111111-1111-4111-8111-111111111111", email: "signup@example.test", identities: [{ id: "email-identity" }] };
const request = { headers: { host: "signup-contract.example.test" } };
const body = { email: user.email, password: "synthetic-password", inviteCode: "TEST123", termsAccepted: true, ageConfirmed: true };
const response = (data, status = 200) => new Response(JSON.stringify(data), { status });
let calls;
function fixture(upstream, { status = 200, redemptionFails = false, invalidInvite = false } = {}) {
  calls = [];
  global.fetch = async (url, options = {}) => {
    const path = new URL(url).pathname;
    calls.push({ path, options });
    if (path === "/rest/v1/invite_codes") return response(invalidInvite ? [] : [{ is_active: true, current_redemptions: 0, max_redemptions: 1 }]);
    if (path === "/auth/v1/signup") return response(upstream, status);
    if (path === "/rest/v1/rpc/redeem_invite_code") {
      assert.deepEqual(JSON.parse(options.body), { target_user_id: user.id, target_code: "TEST123" });
      return redemptionFails ? response({ message: "unavailable" }, 503) : response([{ ok: true, status: "redeemed", credits_granted: 2 }]);
    }
    if (path === "/rest/v1/profiles") return response([{ id: user.id, user_id: user.id, email: user.email, plan: "free" }]);
    throw new Error(`Unexpected request: ${path}`);
  };
}
async function main() {
  for (const upstream of [user, { user }]) {
    fixture(upstream);
    const result = await proxyAuthRequest(request, "signup", body);
    assert.equal(result.ok, true);
    assert.deepEqual(result.user, user);
    assert.equal(result.access_token, undefined);
    assert.equal(result.refresh_token, undefined);
    assert.equal(result.profileStatus.reason, "email_confirmation_required_profile_pending");
    assert.equal(result.inviteCodeStatus.status, "redeemed");
    assert.equal(result.inviteRecoveryRequired, false);
    assert.deepEqual(calls.map(call => call.path), ["/rest/v1/invite_codes", "/auth/v1/signup", "/rest/v1/rpc/redeem_invite_code"]);
  }
  fixture({ user, access_token: "synthetic-access", refresh_token: "synthetic-refresh" });
  const session = await proxyAuthRequest(request, "signup", body);
  assert.equal(session.access_token, "synthetic-access");
  assert.equal(session.refresh_token, "synthetic-refresh");
  assert.equal(session.profileStatus.ok, true);
  assert.equal(session.inviteCodeStatus.ok, true);

  fixture(user, { redemptionFails: true });
  const recoverable = await proxyAuthRequest(request, "signup", body);
  assert.equal(recoverable.ok, true, "An account already created must retain a usable confirmation response");
  assert.equal(recoverable.user.id, user.id);
  assert.equal(recoverable.inviteRecoveryRequired, true);
  assert.equal(recoverable.inviteCodeStatus.ok, false);

  for (const malformed of [{}, { id: user.id }, { ...user, email: "other@example.test" }, { ...user, id: "invalid" }]) {
    fixture(malformed);
    await assert.rejects(proxyAuthRequest(request, "signup", body), { code: "ACCESS_CODE_UNAVAILABLE" });
    assert.equal(calls.length, 2, "Malformed success cannot redeem an invite");
  }
  fixture({ message: "Signup rejected" }, { status: 400 });
  await assert.rejects(proxyAuthRequest(request, "signup", body), { statusCode: 400 });
  assert.equal(calls.length, 2);
  fixture(user, { invalidInvite: true });
  await assert.rejects(proxyAuthRequest(request, "signup", body), { code: "ACCESS_CODE_INVALID_OR_EXPIRED" });
  assert.equal(calls.length, 1, "Invalid invite must block upstream signup/email dispatch");
  console.log("PASS 10 signup response-contract scenarios (no network or email)");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  for (const key of Object.keys(settings)) {
    if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});
