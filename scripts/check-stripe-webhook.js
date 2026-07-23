#!/usr/bin/env node

const assert = require("assert");
const fs = require("fs");
const { Readable } = require("stream");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const WEBHOOK_MODULE = path.join(ROOT, "api", "stripe-webhook.js");
const STRIPE_MODULE = require.resolve("stripe");
const USER_ID = "11111111-1111-4111-8111-111111111111";

const results = [];

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

async function main() {
  await test("standalone webhook listener preserves raw bodies without Express", async () => {
    const serverSource = fs.readFileSync(path.join(ROOT, "stripe-webhook-server.mjs"), "utf8");
    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    assert.match(serverSource, /http\.createServer/);
    assert.match(serverSource, /handleStripeWebhook\(req, res\)/);
    assert.doesNotMatch(serverSource, /express/i);
    assert.equal(packageJson.dependencies?.express, undefined);
  });

  await test("valid signature syncs the authoritative active subscription", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_plus", {
          customer: "cus_valid",
          status: "active",
          plan: "plus",
          userId: USER_ID,
          currentPeriodEnd: 2000,
          created: 1000
        })
      ]
    });
    try {
      const response = await harness.post(event("evt_valid", "checkout.session.completed", {
        id: "cs_valid",
        object: "checkout.session",
        customer: "cus_valid",
        subscription: "sub_plus",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.received, true);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
      assert.equal(harness.db.subscriptions.get(USER_ID).stripe_subscription_id, "sub_plus");
    } finally {
      harness.restore();
    }
  });

  await test("unresolved subscription retrieval is retryable and succeeds on redelivery", async () => {
    const harness = createHarness({
      subscriptionRetrieveFailures: [{ statusCode: 404, message: "No such subscription yet." }],
      subscriptions: [
        subscription("sub_retry", { customer: "cus_retry", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const stripeEvent = event("evt_retry", "customer.subscription.updated", {
        id: "sub_retry",
        customer: "cus_retry",
        metadata: { supabase_user_id: USER_ID }
      });

      const first = await harness.post(stripeEvent);
      const failedRecord = harness.db.webhookEvents.get("evt_retry");
      assert.equal(first.statusCode, 503);
      assert.equal(first.body.error, "STRIPE_SUBSCRIPTION_RESOLUTION_RETRYABLE");
      assert.equal(failedRecord.status, "failed");
      assert.equal(failedRecord.attempts, 1);
      assert.equal(failedRecord.metadata.retryable, true);
      assert.equal(harness.db.subscriptionWrites, 0);

      const second = await harness.post(stripeEvent);
      const succeededRecord = harness.db.webhookEvents.get("evt_retry");
      assert.equal(second.statusCode, 200);
      assert.equal(second.body.status, "succeeded");
      assert.equal(succeededRecord.status, "succeeded");
      assert.equal(succeededRecord.attempts, 2);
      assert.equal(harness.db.subscriptionRetrieves, 2);
      assert.equal(harness.db.subscriptionWrites, 1);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
    } finally {
      harness.restore();
    }
  });

  await test("active subscription with unmapped Stripe price does not grant paid access", async () => {
    const harness = createHarness({
      subscriptions: [
        {
          ...subscription("sub_unknown_price", {
            customer: "cus_unknown_price",
            status: "active",
            plan: "plus",
            userId: USER_ID
          }),
          items: {
            data: [
              {
                current_period_end: 2000,
                price: { id: "price_not_configured" }
              }
            ]
          }
        }
      ]
    });
    try {
      const response = await harness.post(event("evt_unknown_price", "customer.subscription.updated", {
        id: "sub_unknown_price",
        customer: "cus_unknown_price",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.status, "skipped");
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
    } finally {
      harness.restore();
    }
  });

  await test("non-completed checkout events are skipped without granting access", async () => {
    const harness = createHarness();
    try {
      const stripeEvent = event("evt_checkout_expired", "checkout.session.expired", {
        id: "cs_expired",
        object: "checkout.session",
        customer: "cus_expired",
        subscription: "sub_expired",
        metadata: { supabase_user_id: USER_ID }
      });
      const response = await harness.post(stripeEvent);
      const replay = await harness.post(stripeEvent);

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.status, "skipped");
      assert.equal(replay.statusCode, 200);
      assert.equal(replay.body.duplicate, true);
      assert.equal(replay.body.status, "skipped");
      assert.equal(harness.db.webhookEvents.get("evt_checkout_expired").status, "skipped");
      assert.equal(harness.db.subscriptionRetrieves, 0);
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
    } finally {
      harness.restore();
    }
  });

  await test("invalid and missing signatures fail closed before side effects", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_plus", { customer: "cus_sig", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const unsigned = await harness.post(event("evt_unsigned", "customer.subscription.updated", {
        id: "sub_plus",
        customer: "cus_sig",
        metadata: { supabase_user_id: USER_ID }
      }), { signature: "" });
      const invalid = await harness.post(event("evt_bad_sig", "customer.subscription.updated", {
        id: "sub_plus",
        customer: "cus_sig",
        metadata: { supabase_user_id: USER_ID }
      }), { signature: "invalid" });

      assert.equal(unsigned.statusCode, 400);
      assert.equal(unsigned.body.error, "STRIPE_WEBHOOK_SIGNATURE_FAILED");
      assert.equal(invalid.statusCode, 400);
      assert.equal(invalid.body.error, "STRIPE_WEBHOOK_SIGNATURE_FAILED");
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
      assert.equal(harness.db.webhookEvents.size, 0);
    } finally {
      harness.restore();
    }
  });

  await test("production rejects signed test-mode webhook events before side effects", async () => {
    const harness = createHarness({
      nodeEnv: "production",
      stripeSecretKey: "sk_live_webhook",
      subscriptions: [
        subscription("sub_prod_test_mode", { customer: "cus_prod_test_mode", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_prod_test_mode", "customer.subscription.updated", {
        id: "sub_prod_test_mode",
        customer: "cus_prod_test_mode",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 400);
      assert.equal(response.body.error, "STRIPE_WEBHOOK_MODE_MISMATCH");
      assert.equal(harness.db.webhookEvents.size, 0);
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
      assert.equal(harness.db.priceRetrieves, 0);
    } finally {
      harness.restore();
    }
  });

  await test("production fails closed with test-mode Stripe secret config", async () => {
    const harness = createHarness({
      nodeEnv: "production",
      subscriptions: [
        subscription("sub_prod_test_secret", { customer: "cus_prod_test_secret", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_prod_test_secret", "customer.subscription.updated", {
        id: "sub_prod_test_secret",
        customer: "cus_prod_test_secret",
        metadata: { supabase_user_id: USER_ID }
      }, { livemode: true }));

      assert.equal(response.statusCode, 503);
      assert.equal(response.body.error, "STRIPE_MODE_MISMATCH");
      assert.equal(harness.db.webhookEvents.size, 0);
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
      assert.equal(harness.db.priceRetrieves, 0);
    } finally {
      harness.restore();
    }
  });

  await test("production fails closed with test-mode configured Stripe prices", async () => {
    const harness = createHarness({
      nodeEnv: "production",
      stripeSecretKey: "sk_live_webhook",
      priceLivemode: false,
      subscriptions: [
        subscription("sub_prod_test_price", { customer: "cus_prod_test_price", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_prod_test_price", "customer.subscription.updated", {
        id: "sub_prod_test_price",
        customer: "cus_prod_test_price",
        metadata: { supabase_user_id: USER_ID }
      }, { livemode: true }));

      assert.equal(response.statusCode, 503);
      assert.equal(response.body.error, "STRIPE_MODE_MISMATCH");
      assert.equal(harness.db.webhookEvents.size, 0);
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
      assert.equal(harness.db.priceRetrieves, 3);
    } finally {
      harness.restore();
    }
  });

  await test("repeated logical deliveries with distinct event IDs remain safe", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_repeat", { customer: "cus_repeat", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const object = {
        id: "sub_repeat",
        customer: "cus_repeat",
        metadata: { supabase_user_id: USER_ID }
      };
      const first = await harness.post(event("evt_repeat_1", "customer.subscription.updated", object));
      const second = await harness.post(event("evt_repeat_2", "customer.subscription.updated", object));

      assert.equal(first.statusCode, 200);
      assert.equal(second.statusCode, 200);
      assert.equal(harness.db.webhookEvents.get("evt_repeat_1").status, "succeeded");
      assert.equal(harness.db.webhookEvents.get("evt_repeat_2").status, "succeeded");
      assert.equal(harness.db.subscriptions.size, 1);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
    } finally {
      harness.restore();
    }
  });

  await test("duplicate event IDs are terminal after successful processing", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_replay", { customer: "cus_replay", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const stripeEvent = event("evt_replay", "customer.subscription.updated", {
        id: "sub_replay",
        customer: "cus_replay",
        metadata: { supabase_user_id: USER_ID }
      });
      const first = await harness.post(stripeEvent);
      const second = await harness.post(event("evt_replay", "customer.subscription.deleted", {
        id: "sub_replay",
        customer: "cus_replay",
        status: "canceled",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(first.statusCode, 200);
      assert.equal(second.statusCode, 200);
      assert.equal(second.body.duplicate, true);
      assert.equal(harness.db.subscriptionWrites, 1);
      assert.equal(harness.db.profileWrites, 1);
    } finally {
      harness.restore();
    }
  });

  await test("an unfinished processing lease returns retryable non-success", async () => {
    const processingStartedAt = new Date().toISOString();
    const harness = createHarness({
      webhookEvents: [{
        stripe_event_id: "evt_processing_crash",
        event_type: "customer.subscription.updated",
        status: "processing",
        attempts: 1,
        processing_started_at: processingStartedAt
      }]
    });
    try {
      const response = await harness.post(event("evt_processing_crash", "customer.subscription.updated", {
        id: "sub_processing_crash",
        customer: "cus_processing_crash",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 503);
      assert.equal(response.body.error, "STRIPE_WEBHOOK_PROCESSING_RETRY");
      assert.equal(response.body.retryable, true);
      assert.equal(response.headers["Retry-After"], "10");
      assert.equal(harness.db.subscriptionRetrieves, 0);
      assert.equal(harness.db.subscriptionWrites, 0);
      assert.equal(harness.db.webhookEvents.get("evt_processing_crash").status, "processing");
    } finally {
      harness.restore();
    }
  });

  await test("out-of-order events cannot overwrite newer authoritative Stripe state", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_current", {
          customer: "cus_order",
          status: "canceled",
          plan: "plus",
          userId: USER_ID,
          currentPeriodEnd: 5000,
          created: 3000
        })
      ]
    });
    try {
      const newer = await harness.post(event("evt_newer_deleted", "customer.subscription.deleted", {
        id: "sub_current",
        customer: "cus_order",
        status: "canceled",
        current_period_end: 5000,
        metadata: { supabase_user_id: USER_ID }
      }));
      const older = await harness.post(event("evt_older_updated", "customer.subscription.updated", {
        id: "sub_current",
        customer: "cus_order",
        status: "active",
        current_period_end: 1000,
        metadata: { supabase_user_id: USER_ID },
        items: { data: [{ price: { id: "price_starter" } }] }
      }));

      assert.equal(newer.statusCode, 200);
      assert.equal(older.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).status, "canceled");
      assert.equal(harness.db.subscriptions.get(USER_ID).plan, "plus");
    } finally {
      harness.restore();
    }
  });

  await test("invoice.payment_failed syncs current failed subscription state", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_failed", { customer: "cus_failed", status: "past_due", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_invoice_failed", "invoice.payment_failed", {
        id: "in_failed",
        customer: "cus_failed",
        subscription: "sub_failed"
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).status, "past_due");
      assert.equal(harness.db.billingGrants.size, 0);
    } finally {
      harness.restore();
    }
  });

  await test("invoice.payment_succeeded syncs current active subscription state", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_paid", { customer: "cus_paid", status: "active", plan: "pro", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_invoice_paid", "invoice.payment_succeeded", {
        id: "in_paid",
        customer: "cus_paid",
        subscription: "sub_paid"
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "pro");
      assert.equal(harness.db.subscriptions.get(USER_ID).plan, "pro");
      assert.equal(harness.db.billingGrants.get("in_paid").credits_granted, 100);
    } finally {
      harness.restore();
    }
  });

  await test("invoice.paid grants recurring credits once across distinct Stripe event IDs", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_credit_once", { customer: "cus_credit_once", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const invoice = {
        id: "in_credit_once",
        customer: "cus_credit_once",
        subscription: "sub_credit_once",
        paid: true,
        status: "paid",
        lines: { data: [{ price: { id: "price_plus" } }] }
      };
      const first = await harness.post(event("evt_credit_once_a", "invoice.paid", invoice));
      const second = await harness.post(event("evt_credit_once_b", "invoice.payment_succeeded", invoice));

      assert.equal(first.statusCode, 200);
      assert.equal(second.statusCode, 200);
      assert.equal(harness.db.billingGrants.size, 1);
      assert.equal(harness.db.billingGrants.get("in_credit_once").credits_granted, 60);
      assert.equal(harness.db.billingGrants.get("in_credit_once").plan, "plus");
    } finally {
      harness.restore();
    }
  });

  await test("an older paid invoice cannot overwrite the current subscription plan", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_current_plus", { customer: "cus_current_plus", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_old_starter_invoice", "invoice.paid", {
        id: "in_old_starter",
        customer: "cus_current_plus",
        subscription: "sub_current_plus",
        paid: true,
        status: "paid",
        lines: { data: [{ price: { id: "price_starter" } }] }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.subscriptions.get(USER_ID).plan, "plus");
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
      assert.equal(harness.db.billingGrants.get("in_old_starter").plan, "starter");
      assert.equal(harness.db.billingGrants.get("in_old_starter").credits_granted, 30);
    } finally {
      harness.restore();
    }
  });

  await test("scheduled cancellation preserves paid access and records period-end intent", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_scheduled_cancel", {
          customer: "cus_scheduled_cancel",
          status: "active",
          plan: "plus",
          userId: USER_ID,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: 9000
        })
      ]
    });
    try {
      const response = await harness.post(event("evt_scheduled_cancel", "customer.subscription.updated", {
        id: "sub_scheduled_cancel",
        customer: "cus_scheduled_cancel",
        metadata: { supabase_user_id: USER_ID }
      }));
      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
      assert.equal(harness.db.subscriptions.get(USER_ID).cancel_at_period_end, true);
    } finally {
      harness.restore();
    }
  });

  await test("upgrade and downgrade events reconcile to current Stripe price", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_change", { customer: "cus_change", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const trigger = { id: "sub_change", customer: "cus_change", metadata: { supabase_user_id: USER_ID } };
      const upgraded = await harness.post(event("evt_upgrade", "customer.subscription.updated", trigger));
      assert.equal(upgraded.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");

      harness.stripeSubscriptions.set("sub_change", subscription("sub_change", {
        customer: "cus_change", status: "active", plan: "starter", userId: USER_ID
      }));
      const downgraded = await harness.post(event("evt_downgrade", "customer.subscription.updated", trigger));
      assert.equal(downgraded.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "starter");
      assert.equal(harness.db.subscriptions.get(USER_ID).stripe_price_id, "price_starter");
    } finally {
      harness.restore();
    }
  });

  await test("refund events revoke access for manual review under the documented policy", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_refund", { customer: "cus_refund", status: "active", plan: "plus", userId: USER_ID })
      ],
      invoices: [{ id: "in_refund", customer: "cus_refund", subscription: "sub_refund" }]
    });
    try {
      const response = await harness.post(event("evt_refund", "charge.refunded", {
        id: "ch_refund",
        customer: "cus_refund",
        invoice: "in_refund",
        refunded: true
      }));
      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).status, "refund_review");
    } finally {
      harness.restore();
    }
  });

  await test("subscription.deleted writes free access from current cancellation state", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_deleted", { customer: "cus_deleted", status: "canceled", plan: "pro", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_deleted", "customer.subscription.deleted", {
        id: "sub_deleted",
        customer: "cus_deleted",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).status, "canceled");
      assert.equal(harness.db.subscriptions.get(USER_ID).plan, "pro");
    } finally {
      harness.restore();
    }
  });

  await test("duplicate active subscriptions use deterministic highest-plan selection", async () => {
    const harness = createHarness({
      subscriptions: [
        subscription("sub_a_starter", { customer: "cus_multi", status: "active", plan: "starter", userId: USER_ID, currentPeriodEnd: 9000, created: 9000 }),
        subscription("sub_b_plus", { customer: "cus_multi", status: "trialing", plan: "plus", userId: USER_ID, currentPeriodEnd: 8000, created: 8000 }),
        subscription("sub_c_pro", { customer: "cus_multi", status: "active", plan: "pro", userId: USER_ID, currentPeriodEnd: 1000, created: 1000 })
      ]
    });
    try {
      const response = await harness.post(event("evt_multi", "customer.subscription.updated", {
        id: "sub_a_starter",
        customer: "cus_multi",
        metadata: { supabase_user_id: USER_ID }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "pro");
      assert.equal(harness.db.subscriptions.get(USER_ID).stripe_subscription_id, "sub_c_pro");
    } finally {
      harness.restore();
    }
  });

  await test("production fails closed when idempotency storage is unavailable", async () => {
    const harness = createHarness({
      nodeEnv: "production",
      stripeSecretKey: "sk_live_webhook",
      priceLivemode: true,
      missingIdempotencyStorage: true,
      subscriptions: [
        subscription("sub_prod", { customer: "cus_prod", status: "active", plan: "plus", userId: USER_ID })
      ]
    });
    try {
      const response = await harness.post(event("evt_prod_missing_idempotency", "customer.subscription.updated", {
        id: "sub_prod",
        customer: "cus_prod",
        metadata: { supabase_user_id: USER_ID }
      }, { livemode: true }));

      assert.equal(response.statusCode, 503);
      assert.equal(response.body.error, "STRIPE_WEBHOOK_IDEMPOTENCY_UNAVAILABLE");
      assert.equal(harness.db.profiles.size, 0);
      assert.equal(harness.db.subscriptions.size, 0);
    } finally {
      harness.restore();
    }
  });

  printSummary();
}

function createHarness(options = {}) {
  const originalEnv = preserveEnv([
    "NODE_ENV",
    "VERCEL_ENV",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_STARTER_PRICE_ID",
    "STRIPE_PLUS_PRICE_ID",
    "STRIPE_PRO_PLAN_PRICE_ID",
    "ROLESIFT_DISABLE_OPERATIONAL_MONITORING",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  const originalStripeCache = require.cache[STRIPE_MODULE];
  delete require.cache[WEBHOOK_MODULE];

  process.env.NODE_ENV = options.nodeEnv || "test";
  delete process.env.VERCEL_ENV;
  process.env.STRIPE_SECRET_KEY = options.stripeSecretKey || "sk_test_webhook";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  process.env.STRIPE_STARTER_PRICE_ID = options.starterPriceId || "price_starter";
  process.env.STRIPE_PLUS_PRICE_ID = options.plusPriceId || "price_plus";
  process.env.STRIPE_PRO_PLAN_PRICE_ID = options.proPriceId || "price_pro";
  process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING = "1";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service_role_test";

  const db = {
    webhookEvents: new Map((options.webhookEvents || []).map((item) => [item.stripe_event_id, { ...item }])),
    profiles: new Map(),
    subscriptions: new Map(),
    profileWrites: 0,
    subscriptionWrites: 0,
    subscriptionRetrieves: 0,
    priceRetrieves: 0,
    billingGrants: new Map()
  };
  const subscriptions = new Map((options.subscriptions || []).map((item) => [item.id, item]));
  const invoices = new Map((options.invoices || []).map((item) => [item.id, item]));
  const subscriptionRetrieveFailures = [...(options.subscriptionRetrieveFailures || [])];
  const priceLivemodeById = options.priceLivemodeById || {};

  const stripeClient = {
    webhooks: {
      constructEvent(rawBody, signature, secret) {
        assert.equal(secret, "whsec_test");
        if (signature !== "valid") {
          throw new Error("No signatures found matching the expected signature for payload.");
        }
        return JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody));
      }
    },
    subscriptions: {
      async retrieve(id) {
        const cleanId = String(id || "");
        db.subscriptionRetrieves += 1;
        const plannedFailure = subscriptionRetrieveFailures.shift();
        if (plannedFailure) {
          const error = new Error(plannedFailure.message || "Stripe subscription retrieval failed.");
          error.statusCode = plannedFailure.statusCode || 503;
          error.code = plannedFailure.code;
          throw error;
        }
        if (!subscriptions.has(cleanId)) {
          const error = new Error("No such subscription.");
          error.statusCode = 404;
          throw error;
        }
        return subscriptions.get(cleanId);
      },
      async list(params) {
        const all = [...subscriptions.values()]
          .filter((item) => item.customer === params.customer)
          .sort((left, right) => left.id.localeCompare(right.id));
        const startIndex = params.starting_after
          ? all.findIndex((item) => item.id === params.starting_after) + 1
          : 0;
        const data = all.slice(startIndex, startIndex + params.limit);
        return {
          data,
          has_more: startIndex + params.limit < all.length
        };
      }
    },
    invoices: {
      async retrieve(id) {
        if (invoices.has(id)) return invoices.get(id);
        const error = new Error("No such invoice.");
        error.statusCode = 404;
        throw error;
      }
    },
    charges: {
      async retrieve(id) {
        const charge = (options.charges || []).find((item) => item.id === id);
        if (charge) return charge;
        const error = new Error("No such charge.");
        error.statusCode = 404;
        throw error;
      }
    },
    prices: {
      async retrieve(id) {
        const cleanId = String(id || "");
        db.priceRetrieves += 1;
        if ((options.missingPrices || []).includes(cleanId)) {
          const error = new Error("No such price.");
          error.statusCode = 404;
          throw error;
        }
        const hasSpecificMode = Object.prototype.hasOwnProperty.call(priceLivemodeById, cleanId);
        return {
          id: cleanId,
          object: "price",
          livemode: hasSpecificMode
            ? priceLivemodeById[cleanId]
            : options.priceLivemode !== undefined
              ? options.priceLivemode
              : true
        };
      }
    }
  };

  function FakeStripe() {
    return stripeClient;
  }

  require.cache[STRIPE_MODULE] = {
    id: STRIPE_MODULE,
    filename: STRIPE_MODULE,
    loaded: true,
    exports: FakeStripe
  };
  global.fetch = async (url, request = {}) => fakeSupabaseFetch(url, request, db, options);

  const { handleStripeWebhook } = require(WEBHOOK_MODULE);

  return {
    db,
    stripeSubscriptions: subscriptions,
    async post(stripeEvent, requestOptions = {}) {
      return invokeWebhook(handleStripeWebhook, stripeEvent, requestOptions);
    },
    restore() {
      delete require.cache[WEBHOOK_MODULE];
      if (originalStripeCache) {
        require.cache[STRIPE_MODULE] = originalStripeCache;
      } else {
        delete require.cache[STRIPE_MODULE];
      }
      global.fetch = originalFetch;
      restoreEnv(originalEnv);
    }
  };
}

async function fakeSupabaseFetch(url, request, db, options) {
  const pathAndQuery = String(url).split("/rest/v1/")[1] || "";
  const [resource] = pathAndQuery.split("?");
  const method = String(request.method || "GET").toUpperCase();
  const body = request.body ? JSON.parse(request.body) : null;

  if (resource === "stripe_webhook_events") {
    if (options.missingIdempotencyStorage) {
      return restResponse(404, { message: "relation stripe_webhook_events does not exist" });
    }
    if (method === "POST") {
      if (db.webhookEvents.has(body.stripe_event_id)) {
        return restResponse(409, { message: "duplicate key value violates unique constraint" });
      }
      db.webhookEvents.set(body.stripe_event_id, { ...body });
      return restResponse(201, [{ ...body }]);
    }
    const eventId = decodeEq(pathAndQuery, "stripe_event_id");
    if (method === "GET") {
      const record = db.webhookEvents.get(eventId);
      return restResponse(200, record ? [record] : []);
    }
    if (method === "PATCH") {
      const existing = db.webhookEvents.get(eventId) || { stripe_event_id: eventId };
      const updated = { ...existing, ...body };
      db.webhookEvents.set(eventId, updated);
      return restResponse(200, [updated]);
    }
  }

  if (resource === "subscriptions" && method === "POST") {
    db.subscriptionWrites += 1;
    db.subscriptions.set(body.user_id, { ...body });
    return restResponse(201, []);
  }

  if (resource === "rpc/sync_stripe_subscription_state" && method === "POST") {
    syncSubscriptionRpc(db, body);
    return restResponse(200, null);
  }

  if (resource === "rpc/apply_stripe_invoice_payment" && method === "POST") {
    syncSubscriptionRpc(db, body);
    const existing = db.billingGrants.get(body.target_stripe_invoice_id);
    if (!existing) {
      db.billingGrants.set(body.target_stripe_invoice_id, {
        invoice_id: body.target_stripe_invoice_id,
        credits_granted: body.target_credits_granted,
        plan: body.target_invoice_plan
      });
    }
    return restResponse(200, [{
      grant_inserted: !existing,
      ledger_id: existing ? "ledger_existing" : `ledger_${db.billingGrants.size}`
    }]);
  }

  if (resource === "rpc/record_stripe_billing_review" && method === "POST") {
    db.subscriptionWrites += 1;
    db.subscriptions.set(body.target_user_id, {
      user_id: body.target_user_id,
      stripe_customer_id: body.target_stripe_customer_id,
      stripe_subscription_id: body.target_stripe_subscription_id,
      status: body.target_event_type,
      plan: body.target_plan
    });
    db.profileWrites += 1;
    db.profiles.set(body.target_user_id, { user_id: body.target_user_id, plan: "free" });
    return restResponse(200, true);
  }

  if (resource === "profiles" && method === "POST") {
    db.profileWrites += 1;
    db.profiles.set(body.user_id, { ...body });
    return restResponse(201, []);
  }

  return restResponse(404, { message: `Unhandled Supabase test path: ${pathAndQuery}` });
}

function syncSubscriptionRpc(db, body) {
  db.subscriptionWrites += 1;
  db.subscriptions.set(body.target_user_id, {
    user_id: body.target_user_id,
    stripe_customer_id: body.target_stripe_customer_id,
    stripe_subscription_id: body.target_stripe_subscription_id,
    stripe_price_id: body.target_stripe_price_id,
    status: body.target_status,
    plan: body.target_stored_plan,
    current_period_start: body.target_current_period_start,
    current_period_end: body.target_current_period_end,
    cancel_at_period_end: Boolean(body.target_cancel_at_period_end),
    beta_migration_policy: body.target_beta_migration_policy
  });
  db.profileWrites += 1;
  db.profiles.set(body.target_user_id, { user_id: body.target_user_id, plan: body.target_access_plan });
}

function restResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return data === undefined ? "" : JSON.stringify(data);
    }
  };
}

function decodeEq(pathAndQuery, name) {
  const match = new RegExp(`${name}=eq\\.([^&]+)`).exec(pathAndQuery);
  return match ? decodeURIComponent(match[1]) : "";
}

async function invokeWebhook(handler, stripeEvent, options = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify(stripeEvent))]);
  req.method = "POST";
  req.url = "/api/stripe-webhook";
  req.headers = {};
  if (options.signature !== "") req.headers["stripe-signature"] = options.signature || "valid";

  const res = {
    statusCode: 0,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    writeHead(statusCode, headers) {
      this.statusCode = statusCode;
      this.headers = { ...this.headers, ...(headers || {}) };
    },
    end(body) {
      this.body = body ? JSON.parse(body) : null;
    }
  };

  await handler(req, res);
  return res;
}

function event(id, type, object, options = {}) {
  return {
    id,
    type,
    api_version: "2025-10-29",
    livemode: options.livemode === undefined ? false : options.livemode,
    pending_webhooks: 1,
    data: { object }
  };
}

function subscription(id, options = {}) {
  const priceByPlan = {
    starter: "price_starter",
    plus: "price_plus",
    pro: "price_pro"
  };
  return {
    id,
    object: "subscription",
    customer: options.customer,
    status: options.status || "active",
    current_period_end: options.currentPeriodEnd || 2000,
    current_period_start: options.currentPeriodStart || 1000,
    cancel_at_period_end: Boolean(options.cancelAtPeriodEnd),
    created: options.created || 1000,
    metadata: options.userId ? { supabase_user_id: options.userId } : {},
    items: {
      data: [
        {
          current_period_end: options.currentPeriodEnd || 2000,
          price: { id: priceByPlan[options.plan || "plus"] }
        }
      ]
    }
  };
}

function preserveEnv(names) {
  return new Map(names.map((name) => [name, process.env[name]]));
}

function restoreEnv(snapshot) {
  for (const [name, value] of snapshot.entries()) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}`);
    console.error(`     ${error.stack || error.message || error}`);
  }
}

function printSummary() {
  const failed = results.filter((result) => !result.ok);
  console.log(`\nStripe webhook checks: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}
