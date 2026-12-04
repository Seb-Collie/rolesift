const assert = require("node:assert/strict");
const {
  APPLY_ALL_CONFIRMATION,
  APPLY_CONFIRMATION,
  runStripeReconciliation,
  assertStripeConnectionMode,
  paginateStripe
} = require("../api/stripe-reconciliation");
const {
  BILLING_EXCEPTION_POLICY,
  evaluateSubscriptionEntitlement,
  subscriptionPresentation
} = require("../api/stripe-subscription-policy");

const USERS = Array.from({ length: 14 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
let passed = 0;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  const original = preserveEnv(["STRIPE_STARTER_PRICE_ID", "STRIPE_PLUS_PRICE_ID", "STRIPE_PRO_PLAN_PRICE_ID", "STRIPE_PRO_MONTHLY_PRICE_ID"]);
  process.env.STRIPE_STARTER_PRICE_ID = "price_starter";
  process.env.STRIPE_PLUS_PRICE_ID = "price_plus";
  process.env.STRIPE_PRO_PLAN_PRICE_ID = "price_pro";
  process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_new_pro";
  try {
    await test("new monthly Pro syncs billing terms and repeat reconciliation is a no-op", async () => {
      const subscription = sub('sub_monthly', USERS[0], 'cus_monthly', 'active', 'pro');
      subscription.current_period_start = 1000;
      subscription.items.data[0].price.id = 'price_new_pro';
      const store = fakeStore([]);
      const options = { stripe: fakeStripe({ customers: [customer('cus_monthly', USERS[0])], subscriptions: [subscription], invoices: [], charges: [] }), store, scope: { type: 'user', userId: USERS[0] }, mode: 'apply', operatorId: 'release-bot', confirmation: APPLY_CONFIRMATION };
      await runStripeReconciliation(options);
      assert.equal(store.state.rows.get(USERS[0]).billing_model, 'pro_200_monthly');
      assert.equal(store.state.rows.get(USERS[0]).current_period_start, iso(1000));
      const writes = store.state.syncs.length;
      await runStripeReconciliation(options);
      assert.equal(store.state.syncs.length, writes);
    });

    await test("central policy covers active, trialing, failed, pending, cancelled, refunded, disputed, and partial states", () => {
      assert.equal(evaluateSubscriptionEntitlement(sub("sub_active", USERS[0], "cus_a", "active", "plus"), { plan: "plus" }).accessPlan, "plus");
      assert.equal(evaluateSubscriptionEntitlement(sub("sub_trial", USERS[0], "cus_a", "trialing", "starter"), { plan: "starter" }).access, "grant");
      for (const status of ["past_due", "unpaid", "incomplete", "incomplete_expired", "canceled", "paused"]) {
        assert.equal(evaluateSubscriptionEntitlement(sub(`sub_${status}`, USERS[0], "cus_a", status, "plus"), { plan: "plus" }).accessPlan, "free");
      }
      for (const billingSignals of [{ refunded: true }, { disputed: true }, { partiallyRefunded: true }]) {
        const decision = evaluateSubscriptionEntitlement(sub("sub_exception", USERS[0], "cus_a", "active", "plus"), { plan: "plus", billingSignals });
        assert.equal(decision.access, "manual_review");
        assert.equal(decision.accessPlan, "free");
      }
      assert.deepEqual(BILLING_EXCEPTION_POLICY, {
        disputed: "manual_review_revoke",
        refunded: "manual_review_revoke",
        partially_refunded: "manual_review_revoke"
      });
    });

    await test("portal cancel_at scheduling is reported without revoking active paid access", async () => {
      for (const cancellation of [{ cancel_at_period_end: true }, { cancel_at_period_end: false, cancel_at: 1798831720 }]) {
        const subscription = { ...sub("sub_portal", USERS[0], "cus_portal", "active", "starter"), ...cancellation };
        const decision = evaluateSubscriptionEntitlement(subscription, { plan: "starter" });
        assert.equal(decision.scheduledCancellation, true);
        assert.equal(decision.paidAccess, true);
        const store = fakeStore([]);
        const summary = await runStripeReconciliation({
          stripe: fakeStripe({ customers: [customer("cus_portal", USERS[0])], subscriptions: [subscription], invoices: [], charges: [] }),
          store, scope: { type: "all" }, operatorId: "release-bot"
        });
        assert.equal(summary.codes.scheduled_cancellation, 1);
        assert(store.state.audits.every((audit) => audit.metadata.scheduledCancellation === true));
        assert.equal(evaluateSubscriptionEntitlement({ ...subscription, status: "canceled" }, { plan: "starter" }).paidAccess, false);
      }
      for (const cancel_at of [null, 0, -1, "1798831720"]) {
        assert.equal(evaluateSubscriptionEntitlement({ status: "active", cancel_at_period_end: false, cancel_at }, { plan: "starter" }).scheduledCancellation, false);
      }
    });

    await test("payment presentation never exposes raw underscored status and explains access", () => {
      assert.equal(subscriptionPresentation("past_due").label, "Payment needs attention");
      assert.match(subscriptionPresentation("past_due").message, /Paid access is paused/);
      assert.equal(subscriptionPresentation("unpaid").label, "Payment needs attention");
      assert.equal(subscriptionPresentation("canceled").label, "Cancelled");
      assert.equal(subscriptionPresentation("mystery_state").label, "Billing status needs review");
    });

    await test("operator boundaries default to dry-run and reject unconfirmed apply/live access", async () => {
      const stripe = fakeStripe({ customers: [] });
      const store = fakeStore([]);
      const dryRun = await runStripeReconciliation({ stripe, store, scope: { type: "all" }, operatorId: "release-bot" });
      assert.equal(dryRun.mode, "dry-run");
      assert.equal(dryRun.ok, true);
      await assert.rejects(
        runStripeReconciliation({ stripe, store, scope: { type: "user", userId: USERS[0] }, operatorId: "release-bot", mode: "apply" }),
        (error) => error.code === "STRIPE_RECONCILIATION_CONFIRMATION_REQUIRED"
      );
      await assert.rejects(
        runStripeReconciliation({ stripe, store, scope: { type: "all" }, operatorId: "release-bot", mode: "apply", confirmation: APPLY_CONFIRMATION }),
        (error) => error.code === "STRIPE_RECONCILIATION_CONFIRMATION_REQUIRED"
      );
      const allApply = await runStripeReconciliation({ stripe, store, scope: { type: "all" }, operatorId: "release-bot", mode: "apply", confirmation: APPLY_ALL_CONFIRMATION });
      assert.equal(allApply.ok, true);
      assert.equal(assertStripeConnectionMode("sk_test_fixture"), "test");
      assert.throws(() => assertStripeConnectionMode("sk_live_fixture"), (error) => error.code === "STRIPE_RECONCILIATION_LIVE_BLOCKED");
    });

    await test("lease contention prevents concurrent reconciliation", async () => {
      const store = fakeStore([], { leaseAvailable: false });
      await assert.rejects(
        runStripeReconciliation({ stripe: fakeStripe({ customers: [] }), store, scope: { type: "all" }, operatorId: "release-bot" }),
        (error) => error.code === "STRIPE_RECONCILIATION_LOCKED"
      );
      assert.equal(store.state.releases, 0);
    });

    await test("Stripe pagination uses cursors and retries bounded transient reads", async () => {
      const items = [{ id: "cus_a" }, { id: "cus_b" }, { id: "cus_c" }];
      let transient = true;
      let calls = 0;
      const records = await paginateStripe(async (params) => {
        calls += 1;
        if (transient) {
          transient = false;
          const error = new Error("temporary");
          error.statusCode = 503;
          throw error;
        }
        const start = params.starting_after ? items.findIndex((item) => item.id === params.starting_after) + 1 : 0;
        const data = items.slice(start, start + 1);
        return { data, has_more: start + 1 < items.length };
      }, {});
      assert.deepEqual(records.map((item) => item.id), ["cus_a", "cus_b", "cus_c"]);
      assert.equal(calls, 4);
    });

    await test("dry-run detects the complete lifecycle matrix without mutating entitlements", async () => {
      const fixture = lifecycleFixture();
      const store = fakeStore(fixture.dbRows);
      const summary = await runStripeReconciliation({
        stripe: fakeStripe(fixture),
        store,
        scope: { type: "all" },
        operatorId: "release-bot"
      });
      for (const code of [
        "missing_database_subscription",
        "stale_database_entitlement",
        "upgrade_not_synchronized",
        "downgrade_not_synchronized",
        "duplicate_active_subscriptions",
        "duplicate_customers",
        "missing_or_invalid_user_metadata",
        "scheduled_cancellation",
        "refunded",
        "partially_refunded",
        "disputed",
        "payment_recovered",
        "missing_stripe_subscription"
      ]) assert.ok(summary.codes[code] >= 1, `expected ${code}`);
      assert.equal(store.state.syncs.length, 0);
      assert.equal(store.state.audits.every((audit) => audit.result === "dry_run"), true);
      assert.equal(summary.appliedRepairs, 0);
      assert.equal(summary.ok, true);
    });

    await test("current Stripe invoice payments link paginated refunds and disputes without affecting unrelated charges", async () => {
      for (const exception of ["none", "partial", "full", "dispute"]) {
        const userId = USERS[0];
        const fixture = {
          customers: [customer("cus_modern", userId)],
          subscriptions: [sub("sub_modern", userId, "cus_modern", "active", "plus")],
          invoices: [{ id: "in_modern", customer: "cus_modern", created: 1000, status: "paid", parent: { subscription_details: { subscription: "sub_modern" } } }],
          charges: [
            { id: "ch_unrelated", customer: "cus_modern", payment_intent: "pi_unrelated", amount: 1000, amount_refunded: 1000, refunded: true },
            { id: "ch_current", customer: "cus_modern", payment_intent: { id: "pi_current" }, amount: 1000, amount_refunded: exception === "full" ? 1000 : exception === "partial" ? 1 : 0, disputed: exception === "dispute" }
          ],
          invoicePayments: [
            { id: "inpay_a", invoice: "in_modern", payment: { type: "payment_intent", payment_intent: "pi_failed" } },
            { id: "inpay_b", invoice: "in_modern", payment: { type: "payment_intent", payment_intent: "pi_current" } }
          ],
          pageSize: 1
        };
        const store = fakeStore([]);
        const summary = await runStripeReconciliation({
          stripe: fakeStripe(fixture), store, scope: { type: "user", userId },
          mode: "apply", operatorId: "release-bot", confirmation: APPLY_CONFIRMATION
        });
        assert.equal(summary.ok, true);
        assert.equal(summary.manualReviews, exception === "none" ? 0 : 1);
        assert.equal(store.state.rows.get(userId).profile_plan, exception === "none" ? "plus" : "free");
        assert.equal(store.state.rows.get(userId).billing_review_required, exception !== "none");
        if (exception !== "none") assert.equal(summary.codes[{ partial: "partially_refunded", full: "refunded", dispute: "disputed" }[exception]], 1);
      }
    });

    await test("invoice-payment lookup failures cannot silently preserve or grant paid access", async () => {
      const userId = USERS[0];
      const stripe = fakeStripe({
        customers: [customer("cus_lookup", userId)],
        subscriptions: [sub("sub_lookup", userId, "cus_lookup", "active", "plus")],
        invoices: [{ id: "in_lookup", customer: "cus_lookup", subscription: "sub_lookup" }]
      });
      stripe.invoicePayments.list = async () => { const error = new Error("lookup unavailable"); error.statusCode = 503; throw error; };
      const store = fakeStore([]);
      await assert.rejects(runStripeReconciliation({
        stripe, store, scope: { type: "user", userId }, mode: "apply",
        operatorId: "release-bot", confirmation: APPLY_CONFIRMATION
      }), /lookup unavailable/);
      assert.equal(store.state.syncs.length, 0);
      assert.equal(store.state.releases, 1);
    });

    await test("apply synchronizes subscription and profile atomically through the store and is idempotent on replay", async () => {
      const userId = USERS[0];
      const fixture = {
        customers: [customer("cus_apply", userId)],
        subscriptions: [sub("sub_apply", userId, "cus_apply", "active", "plus")],
        invoices: [],
        charges: []
      };
      const store = fakeStore([]);
      const first = await runStripeReconciliation({
        stripe: fakeStripe(fixture),
        store,
        scope: { type: "user", userId },
        mode: "apply",
        operatorId: "release-bot",
        confirmation: APPLY_CONFIRMATION
      });
      assert.equal(first.appliedRepairs, 1);
      assert.equal(store.state.syncs.length, 1);
      assert.equal(store.state.rows.get(userId).plan, "plus");
      assert.equal(store.state.rows.get(userId).profile_plan, "plus");
      assert.equal(store.state.rows.get(userId).billing_review_required, false);

      const second = await runStripeReconciliation({
        stripe: fakeStripe(fixture),
        store,
        scope: { type: "user", userId },
        mode: "apply",
        operatorId: "release-bot",
        confirmation: APPLY_CONFIRMATION
      });
      assert.equal(second.discrepancies, 0);
      assert.equal(second.appliedRepairs, 0);
      assert.equal(store.state.syncs.length, 1);
    });

    await test("verified clean Stripe state clears a stored hold even when other columns already match", async () => {
      const userId = USERS[0];
      const subscription = sub("sub_clear", userId, "cus_clear", "active", "plus");
      const store = fakeStore([{ user_id: userId, stripe_customer_id: "cus_clear",
        stripe_subscription_id: "sub_clear", status: "active", plan: "plus", profile_plan: "plus",
        current_period_end: new Date(subscription.current_period_end * 1000).toISOString(), billing_review_required: true }]);
      const result = await runStripeReconciliation({ stripe: fakeStripe({
        customers: [customer("cus_clear", userId)], subscriptions: [subscription], invoices: [], charges: []
      }), store, scope: { type: "user", userId }, mode: "apply", operatorId: "release-bot", confirmation: APPLY_CONFIRMATION });
      assert.equal(result.appliedRepairs, 1);
      assert.equal(store.state.rows.get(userId).billing_review_required, false);
    });

    await test("an apply failure is audit-visible, non-zero in the summary, and releases the lease", async () => {
      const userId = USERS[0];
      const store = fakeStore([], { syncError: true });
      const summary = await runStripeReconciliation({
        stripe: fakeStripe({
          customers: [customer("cus_failure", userId)],
          subscriptions: [sub("sub_failure", userId, "cus_failure", "active", "plus")]
        }),
        store,
        scope: { type: "user", userId },
        mode: "apply",
        operatorId: "release-bot",
        confirmation: APPLY_CONFIRMATION
      });
      assert.equal(summary.ok, false);
      assert.equal(summary.failures, 1);
      assert.equal(store.state.audits.every((audit) => audit.result === "failed"), true);
      assert.equal(store.state.releases, 1);
    });

    console.log(`Stripe reconciliation checks passed (${passed}).`);
  } finally {
    restoreEnv(original);
  }
}

function lifecycleFixture() {
  const customers = [];
  const subscriptions = [];
  const invoices = [];
  const charges = [];
  const dbRows = [];

  add(0, "active", "plus", { noDb: true });
  add(1, "trialing", "starter", { dbPlan: "free" });
  add(2, "past_due", "plus", { dbPlan: "plus", profilePlan: "plus" });
  add(3, "unpaid", "pro", { dbPlan: "pro", profilePlan: "pro" });
  add(4, "canceled", "plus", { dbPlan: "plus", profilePlan: "plus" });
  add(5, "active", "starter", { dbPlan: "pro", profilePlan: "pro", scheduled: true });

  const duplicateCustomerUser = USERS[6];
  customers.push(customer("cus_dup_a", duplicateCustomerUser), customer("cus_dup_b", duplicateCustomerUser));
  subscriptions.push(sub("sub_dup_a", duplicateCustomerUser, "cus_dup_a", "active", "starter"));

  const duplicateSubscriptionUser = USERS[7];
  customers.push(customer("cus_dup_sub", duplicateSubscriptionUser));
  subscriptions.push(
    sub("sub_dup_starter", duplicateSubscriptionUser, "cus_dup_sub", "active", "starter"),
    sub("sub_dup_pro", duplicateSubscriptionUser, "cus_dup_sub", "active", "pro")
  );

  customers.push({ id: "cus_no_metadata", metadata: {} });
  subscriptions.push({ ...sub("sub_no_metadata", "", "cus_no_metadata", "active", "plus"), metadata: {} });

  add(9, "active", "plus", { refund: "full", dbPlan: "plus", profilePlan: "plus" });
  add(10, "active", "plus", { refund: "partial", dbPlan: "plus", profilePlan: "plus" });
  add(11, "active", "plus", { disputed: true, dbPlan: "plus", profilePlan: "plus" });
  add(12, "active", "plus", { recovered: true, dbPlan: "plus", profilePlan: "plus" });

  dbRows.push({
    user_id: USERS[13],
    stripe_customer_id: "cus_missing_stripe",
    stripe_subscription_id: "sub_missing_stripe",
    status: "active",
    plan: "plus",
    profile_plan: "plus",
    current_period_end: iso(9000)
  });

  return { customers, subscriptions, invoices, charges, dbRows, pageSize: 2 };

  function add(index, status, plan, options = {}) {
    const userId = USERS[index];
    const customerId = `cus_${index}`;
    const subscriptionId = `sub_${index}`;
    customers.push(customer(customerId, userId));
    subscriptions.push(sub(subscriptionId, userId, customerId, status, plan, { scheduled: options.scheduled }));
    if (!options.noDb) {
      dbRows.push({
        user_id: userId,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        status: status === "active" && options.dbPlan === "free" ? "canceled" : status,
        plan: options.dbPlan || plan,
        profile_plan: options.profilePlan || options.dbPlan || plan,
        current_period_end: iso(9000)
      });
    }
    if (options.refund || options.disputed || options.recovered) {
      invoices.push({ id: `in_${index}`, subscription: subscriptionId, customer: customerId, status: "paid", paid: true, created: 200 });
      if (options.recovered) invoices.push({ id: `in_${index}_old`, subscription: subscriptionId, customer: customerId, status: "open", paid: false, created: 100 });
      charges.push({
        id: `ch_${index}`,
        customer: customerId,
        invoice: `in_${index}`,
        amount: 1000,
        amount_refunded: options.refund === "full" ? 1000 : options.refund === "partial" ? 300 : 0,
        refunded: options.refund === "full",
        disputed: Boolean(options.disputed)
      });
    }
  }
}

function fakeStripe(fixture) {
  const customers = fixture.customers || [];
  const subscriptions = fixture.subscriptions || [];
  const invoices = fixture.invoices || [];
  const charges = fixture.charges || [];
  const pageSize = fixture.pageSize || 100;
  return {
    customers: {
      list: (params) => page(customers, params, pageSize),
      async retrieve(id) {
        const record = customers.find((item) => item.id === id);
        if (!record) { const error = new Error("missing"); error.statusCode = 404; throw error; }
        return record;
      }
    },
    subscriptions: { list: (params) => page(subscriptions.filter((item) => item.customer === params.customer), params, pageSize) },
    invoices: { list: (params) => page(invoices.filter((item) => item.customer === params.customer), params, pageSize) },
    charges: { list: (params) => page(charges.filter((item) => item.customer === params.customer), params, pageSize) },
    invoicePayments: { list: (params) => page((fixture.invoicePayments || []).filter((item) => item.invoice === params.invoice), params, pageSize) }
  };
}

function page(items, params, pageSize) {
  const sorted = [...items].sort((left, right) => left.id.localeCompare(right.id));
  const start = params.starting_after ? sorted.findIndex((item) => item.id === params.starting_after) + 1 : 0;
  const data = sorted.slice(start, start + Math.min(params.limit || 100, pageSize));
  return Promise.resolve({ data, has_more: start + data.length < sorted.length });
}

function fakeStore(rows, options = {}) {
  const state = {
    rows: new Map(rows.map((row) => [row.user_id, { ...row }])),
    audits: [],
    syncs: [],
    releases: 0
  };
  return {
    state,
    async claimLease() { return options.leaseAvailable !== false; },
    async releaseLease() { state.releases += 1; return true; },
    async listSubscriptions(scope) {
      const all = [...state.rows.values()];
      if (scope.type === "user") return all.filter((row) => row.user_id === scope.userId);
      if (scope.type === "customer") return all.filter((row) => row.stripe_customer_id === scope.customerId);
      return all;
    },
    async beginAudit(entry) {
      const id = `audit_${state.audits.length + 1}`;
      state.audits.push({ id, ...entry, result: "proposed" });
      return id;
    },
    async completeAudit(id, patch) {
      Object.assign(state.audits.find((audit) => audit.id === id), patch);
    },
    async syncEntitlement(desired) {
      if (options.syncError) {
        const error = new Error("fixture sync failure");
        error.code = "FIXTURE_SYNC_FAILED";
        throw error;
      }
      state.syncs.push({ ...desired });
      state.rows.set(desired.userId, {
        user_id: desired.userId,
        stripe_customer_id: desired.stripeCustomerId,
        stripe_subscription_id: desired.stripeSubscriptionId,
        status: desired.status,
        plan: desired.storedPlan,
        profile_plan: desired.accessPlan,
        billing_review_required: desired.billingReviewRequired,
        current_period_end: desired.currentPeriodEnd,
        current_period_start: desired.currentPeriodStart, billing_model: desired.billingModel
      });
    }
  };
}

function customer(id, userId) {
  return { id, object: "customer", metadata: userId ? { supabase_user_id: userId } : {} };
}

function sub(id, userId, customerId, status, plan, options = {}) {
  return {
    id,
    object: "subscription",
    customer: customerId,
    status,
    created: 1000,
    current_period_end: 9000,
    cancel_at_period_end: Boolean(options.scheduled),
    metadata: userId ? { supabase_user_id: userId } : {},
    items: { data: [{ current_period_end: 9000, price: { id: `price_${plan}` } }] }
  };
}

function iso(seconds) {
  return new Date(seconds * 1000).toISOString();
}

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function preserveEnv(names) {
  return Object.fromEntries(names.map((name) => [name, process.env[name]]));
}

function restoreEnv(snapshot) {
  for (const [name, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}
