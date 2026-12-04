#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ensureAdminTestCreditGrant } = require("../api/admin-validation");

async function main() {
  let storedGrant = null;
  let inserts = 0;
  const dependencies = {
    async findGrant() { return storedGrant; },
    async insertGrant(userId, credits) {
      if (storedGrant) return null;
      inserts += 1;
      storedGrant = { id: "grant-1", user_id: userId, credits_delta: credits };
      return storedGrant;
    }
  };
  const [first, second] = await Promise.all([
    ensureAdminTestCreditGrant("11111111-1111-4111-8111-111111111111", 1000, dependencies),
    ensureAdminTestCreditGrant("11111111-1111-4111-8111-111111111111", 1000, dependencies)
  ]);
  assert.equal(inserts, 1, "concurrent endpoint orchestration must retain one inserted grant");
  assert.equal([first, second].filter((outcome) => !outcome.alreadyGranted).length, 1);
  assert.equal([first, second].filter((outcome) => outcome.alreadyGranted).length, 1);
  assert.equal(first.grant.id, second.grant.id);

  const root = path.resolve(__dirname, "..");
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/20260801090000_admin_test_credit_grant_idempotency.sql"), "utf8");
  const endpoint = fs.readFileSync(path.join(root, "api/admin-validation.js"), "utf8");
  assert.match(migration, /create unique index[\s\S]*\(user_id, request_id\)[\s\S]*admin_test_credit_grant_v1/i);
  assert.match(endpoint, /resolution=ignore-duplicates,return=representation/);
  assert.match(endpoint, /request_id: ADMIN_TEST_CREDIT_REQUEST_ID/);
  console.log("PASS concurrent admin test-credit grant idempotency");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
