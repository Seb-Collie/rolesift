#!/usr/bin/env node
const assert = require('node:assert/strict');
const { loadCheckoutWithMockAuth, mockStripeSubscriptionLookup, stripeBillingEnvKeys, preserveEnv, restoreEnv } = require('./smoke-api');
const { getAcquisitionConfig, publicAcquisitionConfig } = require('../api/acquisition-config');
const { getCheckoutPriceId, stripePlanFromPriceId, subscriptionBillingTerms } = require('../api/stripe-plan-prices');
const { planFromSubscription } = require('../api/stripe-reconciliation');
const { assertManagementOnlyPortal } = require('../api/create-billing-portal-session');
const configuration = { active: true, features: {
  subscription_update: { enabled: false }, subscription_cancel: { enabled: true, mode: 'at_period_end' },
  payment_method_update: { enabled: true }, invoice_history: { enabled: true }
} };
const fixture = {
  ROLESIFT_STRIPE_SANDBOX_IDENTITY: '', ROLESIFT_STRIPE_SANDBOX_PREVIEW: 'false', VERCEL_PROJECT_ID: '', VERCEL_URL: '',
  NODE_ENV: 'test', VERCEL_ENV: 'preview', APP_BASE_URL: 'https://rolesift.test',
  ROLESIFT_ACQUISITION_MODE: 'public_paid', ROLESIFT_PRO_OFFER_READY: 'true',
  PAID_CHECKOUT_ENABLED: 'true', PUBLIC_PAID_CHECKOUT_ENABLED: 'true', STRIPE_RECONCILIATION_READY: 'true',
  STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
  STRIPE_BILLING_PORTAL_CONFIGURATION_ID: 'bpc_fixture',
  STRIPE_STARTER_PRICE_ID: 'price_old_starter', STRIPE_PLUS_PRICE_ID: 'price_old_plus',
  STRIPE_PRO_PLAN_PRICE_ID: 'price_old_pro', STRIPE_PRO_MONTHLY_PRICE_ID: 'price_new_pro',
  NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture-only'
};
let passed = 0;
let harnessCount = 0;
async function test(name, fn) { await fn(); passed++; console.log(`PASS ${name}`); }
async function checkout(options, run) {
  const env = preserveEnv([...stripeBillingEnvKeys(), ...Object.keys(fixture)]);
  Object.assign(process.env, fixture);
  // Each isolated scenario starts with fresh local rate-limit state.
  const ratePath = require.resolve('../api/rate-limit');
  const originalRateModule = require.cache[ratePath];
  delete require.cache[ratePath];
  const harness = loadCheckoutWithMockAuth({ userId: `foundation-fixture-${++harnessCount}`, acquisitionConfig: () => getAcquisitionConfig(), ...options });
  const database = mockStripeSubscriptionLookup(Object.hasOwn(options, 'storedSubscription')
    ? options.storedSubscription : { stripe_customer_id: 'cus_fixture', status: 'canceled', plan: 'pro' });
  try { await run(harness); } finally { database.restore(); harness.restore(); restoreEnv(env);
    if (originalRateModule) require.cache[ratePath] = originalRateModule; else delete require.cache[ratePath]; }
}
const price = (changes = {}) => ({ id: 'price_new_pro', active: true, livemode: false, currency: 'gbp', unit_amount: 799,
  recurring: { interval: 'month', interval_count: 1 }, metadata: { rolesift_plan: 'pro' }, ...changes });
async function main() {
  await test('legacy prices and both Pro generations retain reverse recognition', () => {
    assert.equal(getCheckoutPriceId('pro', fixture), 'price_new_pro');
    for (const [id, plan] of [['price_old_starter','starter'],['price_old_plus','plus'],['price_old_pro','pro'],['price_new_pro','pro']]) {
      assert.equal(stripePlanFromPriceId(id, fixture), plan);
    }
    assert.throws(() => getCheckoutPriceId('plus', fixture), { code: 'INVALID_PLAN' });
    assert.throws(() => getCheckoutPriceId('pro', { ...fixture, STRIPE_PRO_MONTHLY_PRICE_ID: '' }), { code: 'STRIPE_NOT_CONFIGURED' });
  });
  await test('new and legacy Pro have distinct billing models and valid monthly periods', () => {
    const sub = id => ({ current_period_start: 1000, current_period_end: 2000, items: { data: [{ price: { id } }] } });
    assert.deepEqual(subscriptionBillingTerms(sub('price_new_pro'), fixture), { billingModel: 'pro_200_monthly', currentPeriodStart: new Date(1000000).toISOString() });
    assert.equal(subscriptionBillingTerms(sub('price_old_pro'), fixture).billingModel, 'legacy');
    assert.throws(() => subscriptionBillingTerms({ ...sub('price_new_pro'), current_period_start: null }, fixture), { code: 'SCAN_QUOTA_PERIOD_INVALID' });
    assert.throws(() => getCheckoutPriceId('pro', { ...fixture, STRIPE_PRO_MONTHLY_PRICE_ID: 'price_old_pro' }), { code: 'STRIPE_PRICE_ID_CONFLICT' });
  });
  await checkout({}, async h => {
    await test('reconciliation recognises both Pro prices without migrating them', () => {
      for (const id of ['price_old_pro', 'price_new_pro']) {
        assert.equal(planFromSubscription({ items: { data: [{ price: { id } }] } }), 'pro');
      }
    });
    await test('public config and checkout remain closed until billing rollout readiness', async () => {
      process.env.ROLESIFT_PRO_OFFER_READY = 'false';
      assert.equal(publicAcquisitionConfig().paidCheckoutEnabled, false);
      assert.equal((await h.postCheckout({ plan: 'pro' })).status, 403);
      assert.equal(h.stripeCalls.keys.length, 0);
      process.env.ROLESIFT_PRO_OFFER_READY = 'true';
    });
    await test('withdrawn sale plans fail before Stripe', async () => {
      for (const plan of ['starter', 'plus']) assert.equal((await h.postCheckout({ plan })).status, 400);
      assert.equal(h.stripeCalls.keys.length, 0);
    });
  });
  await checkout({ reuseIdempotentSessions: true }, async h => {
    await test('£7.99 checkout uses canonical price and price-aware retries', async () => {
      const first = await h.postCheckout({ plan: 'pro' });
      const second = await h.postCheckout({ plan: 'pro' });
      assert.equal(first.status, 200, JSON.stringify(first.json)); assert.equal(first.json.sessionId, second.json.sessionId);
      assert.equal(h.stripeCalls.checkoutSessions[0].params.line_items[0].price, 'price_new_pro');
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID = 'price_replacement_new_pro';
      const third = await h.postCheckout({ plan: 'pro' });
      assert.equal(third.status, 200); assert.notEqual(third.json.sessionId, first.json.sessionId);
      assert.notEqual(h.stripeCalls.checkoutSessions[2].requestOptions.idempotencyKey, h.stripeCalls.checkoutSessions[0].requestOptions.idempotencyKey);
    });
  });
  await checkout({ storedSubscription: null, stripeCustomers: [], createdCustomerId: 'cus_recovered',
    userId: 'retry-user', checkoutOpenSessions: [{ id: 'cs_pending', customer: 'cus_recovered',
      status: 'open', mode: 'subscription', client_reference_id: 'retry-user',
      url: 'https://checkout.stripe.test/pending', metadata: { rolesift_plan: 'pro', stripe_price_id: 'price_new_pro' } }]
  }, h => test('customer recovery reuses checkout before Stripe search indexes the customer', async () => {
    const result = await h.postCheckout({ plan: 'pro' });
    assert.equal(result.status, 200); assert.equal(result.json.sessionId, 'cs_pending');
    assert.equal(result.json.reused, true); assert.equal(h.stripeCalls.checkoutSessions.length, 0);
  }));
  await checkout({ storedSubscription: null, stripeCustomers: [], createdCustomerId: 'cus_recovered',
    stripeSubscriptions: [{ id: 'sub_recovered', customer: 'cus_recovered', status: 'active' }]
  }, h => test('customer recovery checks active subscriptions before another checkout', async () => {
    assert.equal((await h.postCheckout({ plan: 'pro' })).status, 409);
    assert.equal(h.stripeCalls.checkoutSessions.length, 0);
  }));
  await checkout({ reuseIdempotentSessions: true }, h => test('same-bucket retries keep identical expiry and idempotency parameters', async () => {
    const originalNow = Date.now;
    const bucketStart = Math.floor(originalNow() / 1800000) * 1800000;
    try {
      Date.now = () => bucketStart + 10000;
      assert.equal((await h.postCheckout({ plan: 'pro' })).status, 200);
      Date.now = () => bucketStart + 1799999;
      assert.equal((await h.postCheckout({ plan: 'pro' })).status, 200);
      const [a, b] = h.stripeCalls.checkoutSessions;
      assert.equal(a.requestOptions.idempotencyKey, b.requestOptions.idempotencyKey);
      assert.deepEqual(a.params, b.params);
      assert.ok(b.params.expires_at - Date.now() / 1000 >= 1860);
      Date.now = () => bucketStart + 1800001;
      assert.equal((await h.postCheckout({ plan: 'pro' })).status, 200);
      assert.notEqual(h.stripeCalls.checkoutSessions[2].requestOptions.idempotencyKey, a.requestOptions.idempotencyKey);
    } finally { Date.now = originalNow; }
  }));
  for (const [name, changes] of Object.entries({ oldAmount: { unit_amount: 1499 }, currency: { currency: 'usd' }, year: { recurring: { interval: 'year', interval_count: 1 } }, twoMonths: { recurring: { interval: 'month', interval_count: 2 } }, zeroInterval: { recurring: { interval: 'month', interval_count: 0 } }, inactive: { active: false } })) {
    await checkout({ priceRetrieve: () => price(changes) }, h => test(`sandbox checkout rejects ${name}`, async () => {
      const result = await h.postCheckout({ plan: 'pro' });
      assert.equal(result.status, 503); assert.equal(result.json.error, 'STRIPE_PRICE_PLAN_MISMATCH');
      assert.equal(h.stripeCalls.checkoutSessions.length, 0);
    }));
  }
  for (const plan of ['starter', 'plus', 'pro']) {
    await checkout({ currentPlan: plan, stripeSubscriptions: [{ id: 'sub_existing', customer: 'cus_fixture', status: 'active' }] }, h => test(`existing ${plan} cannot create a duplicate and retains portal access`, async () => {
      assert.equal((await h.postCheckout({ plan: 'pro' })).status, 409);
      assert.equal(h.stripeCalls.checkoutSessions.length, 0);
      assert.equal((await h.postPortal({})).status, 200);
    }));
  }
  await test('portal disallows old plan-switch and immediate-cancel configurations', async () => {
    await assertManagementOnlyPortal({ billingPortal: { configurations: { retrieve: async () => configuration } } }, 'bpc_fixture');
    for (const features of [ { ...configuration.features, subscription_update: { enabled: true } }, { ...configuration.features, subscription_cancel: { enabled: true, mode: 'immediately' } } ]) {
      await assert.rejects(assertManagementOnlyPortal({ billingPortal: { configurations: { retrieve: async () => ({ ...configuration, features }) } } }, 'bpc_fixture'), { code: 'STRIPE_PORTAL_CONFIGURATION_UNSAFE' });
    }
  });
  await checkout({ portalConfiguration: { ...configuration, features: { ...configuration.features, subscription_update: { enabled: true } } } }, h => test('unsafe portal is blocked at public API entry point', async () => {
    assert.equal((await h.postPortal({})).status, 503); assert.equal(h.stripeCalls.portalSessions.length, 0);
  }));
  const preview = {
    NODE_ENV: 'production', VERCEL_ENV: 'preview', ROLESIFT_STRIPE_SANDBOX_PREVIEW: 'true',
    ROLESIFT_STRIPE_SANDBOX_IDENTITY: JSON.stringify({projectId:'prj_acceptance_fixture',supabaseUrl:'https://acceptance-fixture.supabase.co',projectSlug:'rolesift-acceptance',teamSlug:'qa-team'}),
    VERCEL_PROJECT_ID: 'prj_acceptance_fixture',
    VERCEL_URL: 'rolesift-acceptance-fixture-qa-team.vercel.app',
    NEXT_PUBLIC_SUPABASE_URL: 'https://acceptance-fixture.supabase.co'
  };
  for (const key of ['sk_test_fixture', 'rk_test_fixture']) {
    await checkout({ priceRetrieve: () => price() }, h => test(`isolated hosted Preview accepts ${key.slice(0, 7)} key and exact return origin`, async () => {
      Object.assign(process.env, preview, { STRIPE_SECRET_KEY: key });
      const response = await h.postCheckout({ plan: 'pro' });
      assert.equal(response.status, 200, JSON.stringify(response.json));
      const origin = `https://${preview.VERCEL_URL}`;
      assert.equal(new URL(h.stripeCalls.checkoutSessions[0].params.success_url).origin, origin);
      assert.equal(new URL(h.stripeCalls.checkoutSessions[0].params.cancel_url).origin, origin);
      assert.equal(require('../api/cors').allowedCorsOrigin(origin), origin);
      assert.equal(require('../api/cors').allowedCorsOrigin('https://rolesift-acceptance-other-qa-team.vercel.app'), '');
      assert.equal(require('../api/base-url').getAppBaseUrl({ headers: { host: 'untrusted.test' } }), origin);
    }));
  }
  for (const [name, changes] of Object.entries({
    missingIdentity: { ROLESIFT_STRIPE_SANDBOX_IDENTITY: '' }, malformedIdentity: { ROLESIFT_STRIPE_SANDBOX_IDENTITY: '{' },
    liveKey: { STRIPE_SECRET_KEY: 'sk_live_fixture' }, oauth: { STRIPE_SECRET_KEY: 'oauth_fixture' },
    otherProject: { VERCEL_PROJECT_ID: 'prj_other' }, otherDb: { NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co' },
    alias: { VERCEL_URL: 'rolesift.com' }, production: { VERCEL_ENV: 'production' },
    unsetOptIn: { ROLESIFT_STRIPE_SANDBOX_PREVIEW: 'false' }
  })) {
    await checkout({}, h => test(`hosted sandbox checkout fails closed for ${name}`, async () => {
      Object.assign(process.env, preview, changes);
      const response = await h.postCheckout({ plan: 'pro' });
      assert.equal(response.status, name === 'production' ? 403 : 503, JSON.stringify(response.json));
      if (name === 'production') assert.throws(() => require('../api/stripe-plan-prices').assertStripeSecretKeyLiveMode(process.env), { code: 'STRIPE_MODE_MISMATCH' });
      assert.equal(h.stripeCalls.checkoutSessions.length, 0);
    }));
  }
  await checkout({ priceRetrieve: () => price({ livemode: true }) }, h => test('isolated preview rejects live price', async () => {
    Object.assign(process.env, preview);
    assert.equal((await h.postCheckout({ plan: 'pro' })).status, 503);
    assert.equal(h.stripeCalls.checkoutSessions.length, 0);
  }));
  console.log(`Free/Pro foundation: ${passed} checks passed; mocked Stripe only.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
