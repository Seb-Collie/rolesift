#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeInviteCode, redeemInviteCodeForUser, verifyInviteCodeAvailable } = require("../api/invite-codes");

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("normalizes invite codes", () => {
  assert.equal(normalizeInviteCode(" access 150 "), "ACCESS150");
  assert.equal(normalizeInviteCode("access-code_1"), "ACCESS-CODE_1");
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

test("missing access code is rejected before account creation", async () => {
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    throw new Error("Should not call fetch for a missing code.");
  };
  const result = await verifyInviteCodeAvailable("");
  assert.equal(result.ok, false);
  assert.equal(result.status, "required");
  assert.match(result.message, /access code/i);
  assert.equal(calls, 0);
});

test("code with max_uses 20 accepts the 20th signup precheck", async () => {
  global.fetch = async () => jsonResponse(200, [{
    code: "ACCESS20",
    current_redemptions: 19,
    max_redemptions: 20,
    is_active: true,
    expires_at: null
  }]);
  const result = await verifyInviteCodeAvailable(" access20 ");
  assert.equal(result.ok, true);
  assert.equal(result.status, "available");
});

test("disabled access code is rejected", async () => {
  global.fetch = async () => jsonResponse(200, [{
    code: "ACCESS20",
    current_redemptions: 0,
    max_redemptions: 20,
    is_active: false,
    expires_at: null
  }]);
  const result = await verifyInviteCodeAvailable("ACCESS20");
  assert.equal(result.ok, false);
  assert.equal(result.status, "inactive");
});

test("expired access code is rejected", async () => {
  global.fetch = async () => jsonResponse(200, [{
    code: "ACCESS20",
    current_redemptions: 0,
    max_redemptions: 20,
    is_active: true,
    expires_at: "2020-01-01T00:00:00.000Z"
  }]);
  const result = await verifyInviteCodeAvailable("ACCESS20");
  assert.equal(result.ok, false);
  assert.equal(result.status, "expired");
});

test("21st signup precheck is rejected when max uses is 20", async () => {
  global.fetch = async () => jsonResponse(200, [{
    code: "ACCESS20",
    current_redemptions: 20,
    max_redemptions: 20,
    is_active: true,
    expires_at: null
  }]);
  const result = await verifyInviteCodeAvailable("ACCESS20");
  assert.equal(result.ok, false);
  assert.equal(result.status, "fully_redeemed");
  assert.match(result.message, /usage limit/i);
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

  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", " access75 ");
  assert.equal(result.ok, true);
  assert.equal(result.creditsGranted, 75);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/rest\/v1\/rpc\/redeem_invite_code$/);
  assert.equal(JSON.parse(requests[0].options.body).target_code, "ACCESS75");
});

test("maxed code maps to safe user-facing status", async () => {
  global.fetch = async () => jsonResponse(200, [{
    ok: false,
    status: "fully_redeemed",
    credits_granted: 0
  }]);
  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", "ACCESS75");
  assert.equal(result.ok, false);
  assert.equal(result.status, "fully_redeemed");
  assert.equal(result.creditsGranted, 0);
});

test("already-redeemed access code can repair signed-in invite access", async () => {
  global.fetch = async () => jsonResponse(200, [{
    ok: true,
    status: "already_redeemed",
    credits_granted: 0,
    redemption_id: "22222222-2222-4222-8222-222222222222",
    credit_event_id: "33333333-3333-4333-8333-333333333333"
  }]);
  const result = await redeemInviteCodeForUser("11111111-1111-4111-8111-111111111111", "ACCESS75");
  assert.equal(result.ok, true);
  assert.equal(result.status, "already_redeemed");
  assert.equal(result.message, "Access code already applied.");
  assert.equal(result.redemptionId, "22222222-2222-4222-8222-222222222222");
});

test("access-code migration defaults max uses to 20", () => {
  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20260512100000_invite_code_limited_access.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /alter table public\.invite_codes\s+alter column max_redemptions set default 20/i);
  assert.match(sql, /current_redemptions >= code_row\.max_redemptions/i);
});

test("signup route requires access code before account creation", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "api", "auth-routes.js"), "utf8");
  const signupGateIndex = source.indexOf("const codeAvailability = await verifyInviteCodeAvailable(inviteCode);");
  const authSignupIndex = source.indexOf("fetchSupabaseAuth(`${baseUrl}${path}`");
  const redemptionIndex = source.indexOf("data.inviteCodeStatus = await redeemInviteCodeForUser(data.user, inviteCode);");

  assert.ok(signupGateIndex > -1, "Expected signup to verify access code availability.");
  assert.ok(authSignupIndex > -1, "Expected signup to call Supabase Auth.");
  assert.ok(redemptionIndex > -1, "Expected signup to redeem access code after account creation.");
  assert.ok(signupGateIndex < authSignupIndex, "Access code must be checked before account creation.");
  assert.ok(authSignupIndex < redemptionIndex, "Access code uses should be consumed after account creation.");
});

test("signed-in access-code endpoint trusts the redemption RPC for already-redeemed repair", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "api", "auth-routes.js"), "utf8");
  const fnStart = source.indexOf("async function redeemInviteCodeForAuthenticatedUser");
  const fnEnd = source.indexOf("function encryptExtensionAuthPayload", fnStart);
  const fnSource = source.slice(fnStart, fnEnd);

  assert.ok(fnStart > -1 && fnEnd > fnStart, "Expected signed-in invite-code endpoint to exist.");
  assert.match(fnSource, /requireSupabaseUser\(req\)/, "Signed-in invite-code endpoint should require backend-authenticated user.");
  assert.doesNotMatch(fnSource, /verifyInviteCodeAvailable/, "Signed-in invite-code endpoint should not precheck availability before already-redeemed repair.");
  assert.match(fnSource, /redeemInviteCodeForUser\(user,\s*inviteCode\)/, "Signed-in invite-code endpoint should redeem through the service RPC.");
});

test("dev server routes the signed-in access-code endpoint", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "server.js"), "utf8");
  const authRouteLine = source.split(/\r?\n/).find((line) => line.includes("const authMatch =")) || "";
  assert.match(authRouteLine, /invite-code/, "Dev server auth route regex should include /api/auth/invite-code.");
});

test("invite code redemption grants invite access atomically", () => {
  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20260512100000_invite_code_limited_access.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /create or replace function public\.redeem_invite_code/i);
  assert.match(sql, /from auth\.users/i);
  assert.match(sql, /from public\.invite_codes[\s\S]*for update/i);
  assert.match(sql, /insert into public\.invite_code_redemptions/i);
  assert.match(sql, /update public\.beta_access/i);
  assert.match(sql, /where lower\(email\) = target_email/i);
  assert.match(sql, /insert into public\.beta_access/i);
  assert.match(sql, /set current_redemptions = current_redemptions \+ 1/i);
  assert.ok(sql.indexOf("insert into public.invite_code_redemptions") < sql.indexOf("set current_redemptions = current_redemptions + 1"));
  assert.ok(sql.indexOf("insert into public.beta_access") < sql.indexOf("set current_redemptions = current_redemptions + 1"));
});

test("existing invite redemptions are backfilled into beta access", () => {
  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20260512110000_backfill_invite_access_redemptions.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /from public\.invite_code_redemptions/i);
  assert.match(sql, /join auth\.users as auth_users/i);
  assert.match(sql, /insert into public\.beta_access/i);
  assert.match(sql, /on conflict \(lower\(email\)\) do update/i);
  assert.match(sql, /status := 'already_redeemed'/i);
  assert.match(sql, /ok := true/i);
  assert.match(sql, /Repaired from access code/i);
  assert.match(sql, /Backfilled from existing invite-code redemption/i);
});

async function run() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "anon-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-role-test-key";

  for (const entry of tests) {
    await entry.fn();
    console.log(`PASS ${entry.name}`);
  }
  console.log(`Access code checks passed (${tests.length}).`);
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
  console.error(error.message || "Access code checks failed.");
  process.exitCode = 1;
});
