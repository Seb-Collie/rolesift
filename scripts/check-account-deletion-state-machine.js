#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  closeStripeBilling,
  processAccountDeletion
} = require("../api/account-deletion");

const root = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await testSuccessfulDeletion();
  await testStripeFailureCheckpoint();
  await testDatabaseFailureAfterStripeSuccess();
  await testAuthFailureAfterDatabasePreparation();
  await testConcurrentClaim();
  await testManualReviewThreshold();
  await testMissingStripeCustomerIsIdempotent();
  await testEveryDiscoveredStripeCustomerIsClosed();
  checkServiceOnlyMigrationContract();
  console.log("PASS durable account deletion state-machine checks");
}

async function testSuccessfulDeletion() {
  const store = fakeStore();
  let billingCalls = 0;
  const result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-success",
    closeBilling: async () => { billingCalls += 1; },
    monitor: async () => null
  });
  assert.equal(result.completed, true);
  assert.equal(store.row.state, "completed");
  assert.equal(billingCalls, 1);
  assert.deepEqual(store.steps, ["claim", "billing", "database", "auth"]);
}

async function testStripeFailureCheckpoint() {
  const store = fakeStore();
  const alerts = [];
  const result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-stripe",
    closeBilling: async () => {
      const error = new Error("provider detail must not be stored");
      error.code = "STRIPE_ACCOUNT_DELETE_FAILED";
      error.statusCode = 502;
      throw error;
    },
    monitor: async (event) => alerts.push(event)
  });
  assert.equal(result.state, "retryable_failure");
  assert.equal(store.row.resume_state, "billing_closure_pending");
  assert.equal(store.row.last_error_message, "Stripe billing closure did not complete.");
  assert.equal(store.steps.includes("database"), false);
  assert.equal(alerts[0].eventType, "account_deletion_retryable_failure");
}

async function testDatabaseFailureAfterStripeSuccess() {
  const store = fakeStore({ failPrepareOnce: true });
  let billingCalls = 0;
  let result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-database-one",
    closeBilling: async () => { billingCalls += 1; },
    monitor: async () => null
  });
  assert.equal(result.state, "retryable_failure");
  assert.equal(store.row.resume_state, "database_deletion_pending");
  assert.equal(billingCalls, 1);

  store.resume();
  result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-database-two",
    closeBilling: async () => { billingCalls += 1; },
    monitor: async () => null
  });
  assert.equal(result.completed, true);
  assert.equal(billingCalls, 1, "a database retry must not repeat Stripe billing closure");
}

async function testAuthFailureAfterDatabasePreparation() {
  const store = fakeStore({ failFinalizeOnce: true });
  let billingCalls = 0;
  let result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-auth-one",
    closeBilling: async () => { billingCalls += 1; },
    monitor: async () => null
  });
  assert.equal(result.state, "retryable_failure");
  assert.equal(store.row.resume_state, "auth_deletion_pending");
  assert.equal(store.prepareCalls, 1);

  store.resume();
  result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-auth-two",
    closeBilling: async () => { billingCalls += 1; },
    monitor: async () => null
  });
  assert.equal(result.completed, true);
  assert.equal(store.prepareCalls, 1, "an auth retry must not repeat database preparation");
  assert.equal(billingCalls, 1, "an auth retry must not repeat Stripe billing closure");
}

async function testConcurrentClaim() {
  const store = fakeStore({ busy: true });
  const result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-busy",
    monitor: async () => null
  });
  assert.equal(result.busy, true);
  assert.equal(result.completed, false);
  assert.equal(store.steps.includes("billing"), false);
}

async function testManualReviewThreshold() {
  const store = fakeStore({ attemptCount: 4 });
  const result = await processAccountDeletion(store.row.id, {
    store,
    workerId: "test-worker-manual",
    closeBilling: async () => {
      const error = new Error("timeout");
      error.code = "STRIPE_ACCOUNT_DELETE_FAILED";
      error.statusCode = 502;
      throw error;
    },
    monitor: async () => null
  });
  assert.equal(result.manual_review_required, true);
  assert.equal(store.row.state, "manual_review_required");
}

async function testMissingStripeCustomerIsIdempotent() {
  let calls = 0;
  await closeStripeBilling({ id: "9e18b670-7335-4d6f-8e4c-c98a01260c02", stripe_customer_id: "cus_test" }, {
    stripeClient: {
      customers: {
        del: async () => {
          calls += 1;
          const error = new Error("No such customer");
          error.code = "resource_missing";
          throw error;
        }
      }
    }
  });
  assert.equal(calls, 1);
}

async function testEveryDiscoveredStripeCustomerIsClosed() {
  const deleted = [];
  await closeStripeBilling({
    id: "9e18b670-7335-4d6f-8e4c-c98a01260c02",
    subject_id: "2f82c975-5f7d-41a6-94bf-0f957f511ae2",
    stripe_customer_id: "cus_stored"
  }, {
    stripeClient: {
      customers: {
        search: async () => ({
          data: [{ id: "cus_stored" }, { id: "cus_duplicate" }],
          has_more: false
        }),
        del: async (customerId) => deleted.push(customerId)
      }
    }
  });
  assert.deepEqual(deleted.sort(), ["cus_duplicate", "cus_stored"]);
}

function checkServiceOnlyMigrationContract() {
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql"), "utf8");
  assert.match(migration, /create table if not exists public\.account_deletion_requests/);
  for (const state of [
    "requested", "reauthentication_verified", "billing_closure_pending",
    "billing_closure_completed", "database_deletion_pending",
    "auth_deletion_pending", "completed", "retryable_failure",
    "manual_review_required"
  ]) assert.match(migration, new RegExp(`'${state}'`));
  assert.match(migration, /revoke all on public\.account_deletion_requests from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.finalize_rolesift_account_auth_deletion\(uuid, text\) from public, anon, authenticated/);
  assert.match(migration, /ACCOUNT_DELETION_WORKFLOW_REQUIRED/);
}

function fakeStore(options = {}) {
  const row = {
    id: "9e18b670-7335-4d6f-8e4c-c98a01260c02",
    subject_id: "2f82c975-5f7d-41a6-94bf-0f957f511ae2",
    stripe_customer_id: "cus_test",
    state: "reauthentication_verified",
    resume_state: null,
    attempt_count: Number(options.attemptCount || 0)
  };
  let prepareFailure = Boolean(options.failPrepareOnce);
  let finalizeFailure = Boolean(options.failFinalizeOnce);
  const store = {
    row,
    steps: [],
    prepareCalls: 0,
    async claim() {
      this.steps.push("claim");
      if (options.busy) return null;
      row.attempt_count += 1;
      if (row.state === "reauthentication_verified") row.state = "billing_closure_pending";
      if (row.state === "retryable_failure") this.resume();
      return { ...row };
    },
    async inspect() { return { ...row }; },
    async advance(_id, _worker, expected, target) {
      assert.equal(row.state, expected);
      if (expected === "billing_closure_pending") this.steps.push("billing");
      row.state = target;
      return { ...row };
    },
    async prepareAuthDeletion() {
      this.prepareCalls += 1;
      if (prepareFailure) {
        prepareFailure = false;
        const error = new Error("database unavailable");
        error.code = "ACCOUNT_DELETION_DATABASE_ERROR";
        error.statusCode = 503;
        throw error;
      }
      this.steps.push("database");
      row.state = "auth_deletion_pending";
      return { ...row };
    },
    async finalizeAuthDeletion() {
      if (finalizeFailure) {
        finalizeFailure = false;
        const error = new Error("auth delete unavailable");
        error.code = "ACCOUNT_AUTH_DELETE_FAILED";
        error.statusCode = 503;
        throw error;
      }
      this.steps.push("auth");
      row.state = "completed";
      return { ...row };
    },
    async fail(_id, _worker, code, message, manualReview) {
      row.resume_state = row.state;
      row.state = manualReview ? "manual_review_required" : "retryable_failure";
      row.last_error_code = code;
      row.last_error_message = message;
      return { ...row };
    },
    resume() {
      row.state = row.resume_state;
      row.resume_state = null;
      return { ...row };
    }
  };
  return store;
}
