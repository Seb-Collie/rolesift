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
  if (!isStripeLiveModeExpected(env)) return;
  if (stripeSecretKeyMode(env.STRIPE_SECRET_KEY) === "live") return;
  throw stripeModeMismatchError("Stripe live mode is required in production.");
}

function assertStripePriceLiveMode(price, env = process.env) {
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
  return Object.entries(STRIPE_PLAN_PRICE_ENV)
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

module.exports = {
  STRIPE_PLAN_PRICE_ENV,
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
