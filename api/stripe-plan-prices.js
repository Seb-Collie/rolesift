// New sales and legacy entitlement recognition are deliberately separate.
const STRIPE_CHECKOUT_PRICE_ENV = Object.freeze({ pro: "STRIPE_PRO_MONTHLY_PRICE_ID" });
const NEW_PRO_PRICE_DETAILS = Object.freeze({ currency: "gbp", unitAmount: 799, interval: "month", intervalCount: 1 });

function getCheckoutPriceId(plan, env = process.env) {
  if (plan !== "pro") {
    const error = new Error("Only Pro is available for new subscriptions.");
    error.statusCode = 400;
    error.code = "INVALID_PLAN";
    throw error;
  }
  assertUniqueStripePlanPriceIds(env);
  const priceId = cleanPriceId(env.STRIPE_PRO_MONTHLY_PRICE_ID);
  if (priceId && priceId === cleanPriceId(env.STRIPE_PRO_PLAN_PRICE_ID)) {
    const error = new Error("New Pro must use a distinct price from existing Pro.");
    error.statusCode = 503;
    error.code = "STRIPE_PRICE_ID_CONFLICT";
    throw error;
  }
  if (priceId) return priceId;
  const error = new Error("STRIPE_PRO_MONTHLY_PRICE_ID is not configured.");
  error.statusCode = 503;
  error.code = "STRIPE_NOT_CONFIGURED";
  throw error;
}

const STRIPE_PLAN_PRICE_ENV = Object.freeze({
  starter: "STRIPE_STARTER_PRICE_ID",
  plus: "STRIPE_PLUS_PRICE_ID",
  pro: "STRIPE_PRO_PLAN_PRICE_ID"
});

const STRIPE_PLAN_NAMES = Object.freeze({
  starter: "Starter",
  plus: "Plus",
  pro: "Pro"
});

const STRIPE_PLAN_ORDER = Object.freeze({
  free: 0,
  starter: 1,
  plus: 2,
  pro: 3
});

const LEGACY_STRIPE_PRICE_ENV = Object.freeze([
  "STRIPE_PRO_PRICE_ID",
  "STRIPE_SPRINT_PRICE_ID"
]);

function normalizeStripePlanKey(value) {
  const plan = String(value || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(STRIPE_PLAN_PRICE_ENV, plan) ? plan : "";
}

function getStripePlanPriceId(plan, env = process.env) {
  assertUniqueStripePlanPriceIds(env);
  const normalizedPlan = normalizeStripePlanKey(plan);
  const envName = STRIPE_PLAN_PRICE_ENV[normalizedPlan];
  if (!envName) {
    const error = new Error("plan must be one of: starter, plus, pro.");
    error.statusCode = 400;
    throw error;
  }

  const priceId = cleanPriceId(env[envName]);
  if (priceId) return priceId;

  const error = new Error(`${envName} is not configured.`);
  error.statusCode = 503;
  error.code = "STRIPE_NOT_CONFIGURED";
  throw error;
}

function isStripeLiveModeExpected(env = process.env) {
  if (require("./stripe-sandbox-preview").stripeSandboxPreviewOrigin(env)) return false;
  return String(env.NODE_ENV || "").trim().toLowerCase() === "production" ||
    String(env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}

function stripeSecretKeyMode(value) {
  const key = String(value || "").trim();
  if (key.startsWith("sk_live_")) return "live";
  if (key.startsWith("sk_test_")) return "test";
  return "";
}

function assertStripeSecretKeyLiveMode(env = process.env) {
  const { stripeSandboxPreviewOrigin, assertStripeSandboxPreviewIsolation } = require("./stripe-sandbox-preview");
  assertStripeSandboxPreviewIsolation(env);
  if (stripeSandboxPreviewOrigin(env)) {
    if (/^(sk|rk)_test_/.test(String(env.STRIPE_SECRET_KEY || "").trim())) return;
    throw stripeModeMismatchError("Only Stripe test application keys are accepted in sandbox preview.");
  }
  if (!isStripeLiveModeExpected(env)) return;
  if (stripeSecretKeyMode(env.STRIPE_SECRET_KEY) === "live") return;
  throw stripeModeMismatchError("Stripe live mode is required in production.");
}

function assertStripePriceLiveMode(price, env = process.env) {
  const { stripeSandboxPreviewOrigin, assertStripeSandboxPreviewIsolation } = require("./stripe-sandbox-preview");
  assertStripeSandboxPreviewIsolation(env);
  if (stripeSandboxPreviewOrigin(env)) {
    if (price?.livemode === false) return;
    throw stripeModeMismatchError("Only Stripe test prices are accepted in sandbox preview.");
  }
  if (!isStripeLiveModeExpected(env)) return;
  if (price && price.livemode === true) return;
  throw stripeModeMismatchError("Stripe live price IDs are required in production.");
}

function stripeModeMismatchError(message) {
  const error = new Error(message);
  error.statusCode = 503;
  error.code = "STRIPE_MODE_MISMATCH";
  return error;
}

function stripePlanFromPriceId(priceId, env = process.env) {
  assertUniqueStripePlanPriceIds(env);
  const cleanId = cleanPriceId(priceId);
  if (!cleanId) return "";

  for (const { plan, priceId: configuredPriceId } of configuredStripePlanPrices(env)) {
    if (configuredPriceId === cleanId) return plan;
  }
  return "";
}

function assertUniqueStripePlanPriceIds(env = process.env) {
  const duplicates = duplicateStripePlanPriceIds(env);
  if (!duplicates.length) return;

  const error = new Error("Stripe price IDs must map to exactly one RoleSift plan.");
  error.statusCode = 503;
  error.code = "STRIPE_PRICE_ID_CONFLICT";
  error.conflicts = duplicates.map((duplicate) => ({
    plans: duplicate.entries.map((entry) => entry.plan),
    envNames: duplicate.entries.map((entry) => entry.envName)
  }));
  throw error;
}

function duplicateStripePlanPriceIds(env = process.env) {
  const byPriceId = new Map();
  for (const entry of configuredStripePlanPrices(env)) {
    const existing = byPriceId.get(entry.priceId) || [];
    existing.push(entry);
    byPriceId.set(entry.priceId, existing);
  }
  return [...byPriceId.entries()]
    .filter(([, entries]) => new Set(entries.map((entry) => entry.plan)).size > 1)
    .map(([priceId, entries]) => ({ priceId, entries }));
}

function configuredStripePlanPrices(env = process.env) {
  return [...Object.entries(STRIPE_PLAN_PRICE_ENV), ...Object.entries(STRIPE_CHECKOUT_PRICE_ENV)]
    .map(([plan, envName]) => ({
      plan,
      envName,
      priceId: cleanPriceId(env[envName])
    }))
    .filter((entry) => entry.priceId);
}

function configuredLegacyStripePriceEnv(env = process.env) {
  return LEGACY_STRIPE_PRICE_ENV
    .map((envName) => ({
      envName,
      priceId: cleanPriceId(env[envName])
    }))
    .filter((entry) => entry.priceId);
}

function cleanPriceId(value) {
  return String(value || "").trim();
}

function subscriptionBillingTerms(subscription, env = process.env) {
  const canonical = cleanPriceId(env.STRIPE_PRO_MONTHLY_PRICE_ID);
  const item = (subscription?.items?.data || []).find(item => cleanPriceId(item?.price?.id) === canonical && canonical);
  if (!item || canonical === cleanPriceId(env.STRIPE_PRO_PLAN_PRICE_ID)) return { billingModel: "legacy", currentPeriodStart: null };
  const start = Number(subscription.current_period_start || item.current_period_start);
  const end = Number(subscription.current_period_end || item.current_period_end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || start >= end) {
    const error = new Error("New Pro requires a valid Stripe billing period.");
    error.code = "SCAN_QUOTA_PERIOD_INVALID";
    throw error;
  }
  return { billingModel: "pro_200_monthly", currentPeriodStart: new Date(start * 1000).toISOString() };
}

module.exports = {
  subscriptionBillingTerms,
  STRIPE_PLAN_PRICE_ENV,
  STRIPE_CHECKOUT_PRICE_ENV,
  NEW_PRO_PRICE_DETAILS,
  getCheckoutPriceId,
  STRIPE_PLAN_NAMES,
  STRIPE_PLAN_ORDER,
  LEGACY_STRIPE_PRICE_ENV,
  normalizeStripePlanKey,
  getStripePlanPriceId,
  isStripeLiveModeExpected,
  stripeSecretKeyMode,
  assertStripeSecretKeyLiveMode,
  assertStripePriceLiveMode,
  stripeModeMismatchError,
  stripePlanFromPriceId,
  assertUniqueStripePlanPriceIds,
  duplicateStripePlanPriceIds,
  configuredStripePlanPrices,
  configuredLegacyStripePriceEnv
};
