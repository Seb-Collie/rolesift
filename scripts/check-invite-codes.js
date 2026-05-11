#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeInviteCode, redeemInviteCodeForUser } = require("../api/invite-codes");

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("normalizes invite codes", () => {
  assert.equal(normalizeInviteCode(" beta 150 "), "BETA150");
  assert.equal(normalizeInviteCode("beta-code_1"), "BETA-CODE_1");
});

test("invalid code does not call backend", async () => {
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    throw new Error("Should not call fetch for invalid code.");
  };
  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", "x");
  assert.equal(result.ok, false);
  assert.equal(result.status, "invalid");
  assert.equal(calls, 0);
});

test("valid code redeems through service RPC with normalized code", async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return jsonResponse(200, [{
      ok: true,
      status: "redeemed",
      credits_granted: 75,
      redemption_id: "22222222-2222-4222-8222-222222222222",
      credit_event_id: "33333333-3333-4333-8333-333333333333"
    }]);
  };

  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", " beta75 ");
  assert.equal(result.ok, true);
  assert.equal(result.creditsGranted, 75);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/rest\/v1\/rpc\/redeem_invite_code$/);
  assert.equal(JSON.parse(requests[0].options.body).target_code, "BETA75");
});

test("maxed code maps to safe user-facing status", async () => {
  global.fetch = async () => jsonResponse(200, [{
    ok: false,
    status: "fully_redeemed",
    credits_granted: 0
  }]);
  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", "BETA75");
  assert.equal(result.ok, false);
  assert.equal(result.status, "fully_redeemed");
  assert.equal(result.creditsGranted, 0);
});

test("invite code redemption mirrors active beta users into beta allowance", () => {
  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20260511110000_invite_code_grants_private_beta_allowance.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /create or replace function public\.redeem_invite_code/i);
  assert.match(sql, /from auth\.users/i);
  assert.match(sql, /update public\.beta_access/i);
  assert.match(sql, /quick_scan_credits\s*=\s*public\.beta_access\.quick_scan_credits\s*\+\s*code_row\.credits_granted/i);
  assert.match(sql, /public\.beta_access\.approved is true/i);
  assert.match(sql, /public\.beta_access\.expires_at is null or public\.beta_access\.expires_at > now\(\)/i);
});

async function run() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "anon-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-role-test-key";

  for (const entry of tests) {
    await entry.fn();
    console.log(`PASS ${entry.name}`);
  }
  console.log(`Invite code checks passed (${tests.length}).`);
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(body);
    }
  };
}

run().catch((error) => {
  console.error(error.message || "Invite code checks failed.");
  process.exitCode = 1;
});
