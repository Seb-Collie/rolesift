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

  await test("old and new Pro prices preserve paid access through renewal and scheduled cancellation", async () => {
    for (const priceId of ["price_pro", "price_new_pro"]) {
      const current = subscription("sub_pro_generation", { customer: "cus_pro_generation", plan: "pro", userId: USER_ID });
      current.items.data[0].price.id = priceId;
      current.current_period_start = 1000;
      const harness = createHarness({ subscriptions: [current], newProPriceId: "price_new_pro" });
      try {
        const renewed = await harness.post(event(`evt_renew_${priceId}`, "invoice.payment_succeeded", {
          id: `in_${priceId}`, subscription: current.id, customer: current.customer
        }));
        assert.equal(renewed.statusCode, 200);
        assert.equal(harness.db.profiles.get(USER_ID).plan, "pro");
        assert.equal(harness.db.subscriptions.get(USER_ID).billing_model, priceId === "price_new_pro" ? "pro_200_monthly" : "legacy");
        current.cancel_at_period_end = true;
        const scheduled = await harness.post(event(`evt_cancel_${priceId}`, "customer.subscription.updated", current));
        assert.equal(scheduled.statusCode, 200);
        assert.equal(harness.db.profiles.get(USER_ID).plan, "pro");
        assert.equal(current.items.data[0].price.id, priceId, "No migration between Pro prices");
      } finally { harness.restore(); }
    }
  });

  await test("accepted or completed deletion skips late events without recreating access", async () => {
    for (const deletion of [{ state: "completed", accepted_at: "2026-12-01T00:00:00Z" }, { state: "billing_closure_pending", accepted_at: "2026-12-01T00:00:00Z" }]) {
      const harness = createHarness({ deletion });
      try {
        const late = event("evt_deleted", "customer.subscription.deleted", { id: "sub_deleted", customer: "cus_deleted", metadata: { supabase_user_id: USER_ID } });
        const response = await harness.post(late);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.status, "skipped");
        assert.equal(harness.db.subscriptionRetrieves, 0);
        assert.equal(harness.db.subscriptionWrites, 0);
        assert.equal(harness.db.webhookEvents.get("evt_deleted").user_id, null);
        assert.equal((await harness.post(late)).body.duplicate, true);
      } finally { harness.restore(); }
    }
  });

  await test("unverified deletion requests preserve normal subscription handling", async () => {
    const harness = createHarness({ deletion: { state: "requested", accepted_at: null }, subscriptions: [subscription("sub_requested", { customer: "cus_requested", status: "active", plan: "plus", userId: USER_ID })] });
    try {
      const response = await harness.post(event("evt_requested", "customer.subscription.updated", { id: "sub_requested", customer: "cus_requested", metadata: { supabase_user_id: USER_ID } }));
      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "plus");
    } finally { harness.restore(); }
  });

  await test("invoice resolution honors deletion and storage lookup failures remain retryable", async () => {
    for (const failLookup of [false, true]) {
      const harness = createHarness({ deletionLookupFailure: failLookup, deletion: { state: "completed", accepted_at: "2026-12-01T00:00:00Z" }, subscriptions: [subscription("sub_invoice_deleted", { customer: "cus_invoice_deleted", status: "canceled", plan: "plus", userId: USER_ID })] });
      try {
        const response = await harness.post(event("evt_invoice_deleted", "invoice.payment_succeeded", { id: "in_deleted", customer: "cus_invoice_deleted", subscription: "sub_invoice_deleted" }));
        assert.equal(response.statusCode, failLookup ? 503 : 200);
        assert.equal(harness.db.subscriptionWrites, 0);
        assert.equal(harness.db.webhookEvents.get("evt_invoice_deleted").status, failLookup ? "failed" : "skipped");
      } finally { harness.restore(); }
    }
  });

  await test("deletion races during entitlement writes or event completion safely acknowledge delivery", async () => {
    for (const deletionRace of ["sync", "completion"]) {
      const harness = createHarness({ deletionRace, subscriptions: [subscription("sub_race", { customer: "cus_race", status: "active", plan: "plus", userId: USER_ID })] });
      try {
        const response = await harness.post(event("evt_race", "customer.subscription.updated", { id: "sub_race", customer: "cus_race", metadata: { supabase_user_id: USER_ID } }));
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.status, "skipped");
        assert.equal(harness.db.webhookEvents.get("evt_race").user_id, null);
        assert.equal(harness.db.webhookEvents.get("evt_race").status, "skipped");
      } finally { harness.restore(); }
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
      assert.equal(response.body.status, "succeeded");
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).billing_review_required, true);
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

  await test("duplicate active subscriptions select deterministically but restrict paid access", async () => {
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
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
      assert.equal(harness.db.subscriptions.get(USER_ID).billing_review_required, true);
      assert.equal(harness.db.subscriptions.get(USER_ID).stripe_subscription_id, "sub_c_pro");
    } finally {
      harness.restore();
    }
  });

  await test("delayed active webhook cannot clear a reconciliation billing hold", async () => {
    const harness = createHarness({ subscriptions: [
      subscription("sub_held", { customer: "cus_held", status: "active", plan: "plus", userId: USER_ID })
    ] });
    try {
      harness.db.subscriptions.set(USER_ID, { billing_review_required: true });
      const response = await harness.post(event("evt_held", "customer.subscription.updated", {
        id: "sub_held", customer: "cus_held", metadata: { supabase_user_id: USER_ID }
      }));
      assert.equal(response.statusCode, 200);
      assert.equal(harness.db.subscriptions.get(USER_ID).status, "active");
      assert.equal(harness.db.subscriptions.get(USER_ID).billing_review_required, true);
      assert.equal(harness.db.profiles.get(USER_ID).plan, "free");
    } finally { harness.restore(); }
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

  const previewEnv = {
    VERCEL_ENV: 'preview', ROLESIFT_STRIPE_SANDBOX_PREVIEW: 'true',
    ROLESIFT_STRIPE_SANDBOX_IDENTITY: JSON.stringify({projectId:'prj_acceptance_fixture',supabaseUrl:'https://acceptance-fixture.supabase.co',projectSlug:'rolesift-acceptance',teamSlug:'qa-team'}),
    VERCEL_PROJECT_ID: 'prj_acceptance_fixture',
    VERCEL_URL: 'rolesift-acceptance-fixture-qa-team.vercel.app',
    NEXT_PUBLIC_SUPABASE_URL: 'https://acceptance-fixture.supabase.co'
  };
  for (const [name, changes, eventMode, objectMode, expected] of [
    ['test event', {}, false, false, 200],
    ['live event', {}, true, false, 400],
    ['live object', {}, false, true, 400],
    ['missing object mode', {}, false, undefined, 400],
    ['wrong project', { env: { ...previewEnv, VERCEL_PROJECT_ID: 'prj_other' } }, false, false, 503],
    ['live key', { stripeSecretKey: 'sk_live_fixture' }, false, false, 503],
    ['live price', { priceLivemode: true }, false, false, 503],
    ['missing idempotency store', { missingIdempotencyStorage: true }, false, false, 503],
    ['production flag cannot opt in', { env: { ...previewEnv, VERCEL_ENV: 'production' } }, false, false, 400]
  ]) {
    await test(`hosted sandbox webhook: ${name}`, async () => {
      const current = subscription('sub_preview', { customer: 'cus_preview', plan: 'pro', userId: USER_ID });
      current.items.data[0].price.id = 'price_new_pro';
      current.current_period_start = 1000;
      const harness = createHarness({ nodeEnv: 'production', priceLivemode: false,
        newProPriceId: 'price_new_pro', env: previewEnv, subscriptions: [current], ...changes });
      try {
        const payload = event(`evt_preview_${name}`, 'customer.subscription.updated', { ...current, livemode: objectMode }, { livemode: eventMode });
        const response = await harness.post(payload);
        assert.equal(response.statusCode, expected, JSON.stringify(response.body));
        if (expected === 200) {
          assert.equal(harness.db.subscriptions.get(USER_ID).billing_model, 'pro_200_monthly');
          const writes = harness.db.subscriptionWrites;
          assert.equal((await harness.post(payload)).body.duplicate, true);
          assert.equal(harness.db.subscriptionWrites, writes);
        } else {
          assert.equal(harness.db.subscriptionWrites, 0);
          assert.equal(harness.db.profileWrites, 0);
        }
      } finally { harness.restore(); }
    });
  }

  printSummary();
}

function createHarness(options = {}) {
  const originalEnv = preserveEnv([
    "NODE_ENV",
    "VERCEL_ENV", "VERCEL_PROJECT_ID", "VERCEL_URL", "ROLESIFT_STRIPE_SANDBOX_PREVIEW", "ROLESIFT_STRIPE_SANDBOX_IDENTITY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_STARTER_PRICE_ID",
    "STRIPE_PLUS_PRICE_ID",
    "STRIPE_PRO_PLAN_PRICE_ID",
    "STRIPE_PRO_MONTHLY_PRICE_ID",
    "ROLESIFT_DISABLE_OPERATIONAL_MONITORING",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  const originalStripeCache = require.cache[STRIPE_MODULE];
  delete require.cache[WEBHOOK_MODULE];

  process.env.NODE_ENV = options.nodeEnv || "test";
  delete process.env.VERCEL_ENV;
  delete process.env.ROLESIFT_STRIPE_SANDBOX_PREVIEW;
  delete process.env.ROLESIFT_STRIPE_SANDBOX_IDENTITY;
  delete process.env.VERCEL_PROJECT_ID;
  delete process.env.VERCEL_URL;
  process.env.STRIPE_SECRET_KEY = options.stripeSecretKey || "sk_test_webhook";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  process.env.STRIPE_STARTER_PRICE_ID = options.starterPriceId || "price_starter";
  process.env.STRIPE_PLUS_PRICE_ID = options.plusPriceId || "price_plus";
  process.env.STRIPE_PRO_PLAN_PRICE_ID = options.proPriceId || "price_pro";
  if (options.newProPriceId) process.env.STRIPE_PRO_MONTHLY_PRICE_ID = options.newProPriceId;
  else delete process.env.STRIPE_PRO_MONTHLY_PRICE_ID;
  process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING = "1";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service_role_test";
  Object.assign(process.env, options.env || {});

  const db = {
    webhookEvents: new Map((options.webhookEvents || []).map((item) => [item.stripe_event_id, { ...item }])),
    profiles: new Map(),
    subscriptions: new Map(),
    profileWrites: 0,
    subscriptionWrites: 0,
    subscriptionRetrieves: 0,
    priceRetrieves: 0
  };
  const subscriptions = new Map((options.subscriptions || []).map((item) => [item.id, item]));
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
      if (options.deletionRace === "completion" && body.user_id) {
        db.deletionRaceReached = true;
        return restResponse(409, { code: "23503", message: "deleted user" });
      }
      const existing = db.webhookEvents.get(eventId) || { stripe_event_id: eventId };
      const updated = { ...existing, ...body };
      db.webhookEvents.set(eventId, updated);
      return restResponse(200, [updated]);
    }
  }

  if (resource === "account_deletion_requests" && method === "GET") {
    if (options.deletionLookupFailure) return restResponse(503, { message: "storage unavailable" });
    const deletion = db.deletionRaceReached ? { state: "completed", accepted_at: "2026-12-01T00:00:00Z" } : options.deletion;
    return restResponse(200, deletion ? [deletion] : []);
  }

  if (resource === "rpc/sync_stripe_subscription_entitlement_v3" && method === "POST") {
    if (options.deletionRace === "sync") {
      db.deletionRaceReached = true;
      return restResponse(409, { code: "23503", message: "deleted user" });
    }
    const previous = db.subscriptions.get(body.target_user_id);
    const held = body.target_billing_review_required ?? previous?.billing_review_required ?? false;
    const plan = held ? "free" : body.target_access_plan;
    db.subscriptionWrites += 1;
    db.profileWrites += 1;
    db.subscriptions.set(body.target_user_id, {
      user_id: body.target_user_id,
      stripe_customer_id: body.target_stripe_customer_id,
      stripe_subscription_id: body.target_stripe_subscription_id,
      status: body.target_status, plan: body.target_stored_plan,
      current_period_end: body.target_current_period_end,
      current_period_start: body.target_current_period_start,
      billing_model: body.target_billing_model,
      billing_review_required: held
    });
    db.profiles.set(body.target_user_id, { user_id: body.target_user_id, plan });
    return restResponse(200, plan);
  }

  return restResponse(404, { message: `Unhandled Supabase test path: ${pathAndQuery}` });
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
