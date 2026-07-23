const BILLING_MODES = Object.freeze(["beta", "live"]);
const DEFAULT_BILLING_MODE = "beta";

const BETA_USER_MIGRATION_POLICIES = Object.freeze(["preserve", "manual_review"]);
const DEFAULT_BETA_USER_MIGRATION_POLICY = "preserve";

// Server-owned source of truth for paid-plan identifiers, Stripe mappings and
// backend feature limits. Client copy may display these values, but must never
// be used to authorize a request.
const PLAN_ENTITLEMENTS = Object.freeze({
  free: entitlement({
    key: "free",
    displayName: "Free",
    paid: false,
    recurringCreditAllowance: 8,
    creditWindow: "lifetime",
    allowedScanTypes: ["quick"],
    applicationStrategyScansAllowed: 0,
    requiresConfirmedEmail: true
  }),
  starter: entitlement({
    key: "starter",
    displayName: "Starter",
    paid: true,
    stripePriceEnv: "STRIPE_STARTER_PRICE_ID",
    currency: "gbp",
    unitAmount: 499,
    interval: "month",
    recurringCreditAllowance: 30,
    creditWindow: "week",
    allowedScanTypes: ["quick", "full"],
    applicationStrategyScansAllowed: 0
  }),
  plus: entitlement({
    key: "plus",
    displayName: "Plus",
    paid: true,
    stripePriceEnv: "STRIPE_PLUS_PRICE_ID",
    currency: "gbp",
    unitAmount: 899,
    interval: "month",
    recurringCreditAllowance: 60,
    creditWindow: "week",
    allowedScanTypes: ["quick", "full", "deep"],
    applicationStrategyScansAllowed: 2
  }),
  pro: entitlement({
    key: "pro",
    displayName: "Pro",
    paid: true,
    stripePriceEnv: "STRIPE_PRO_PLAN_PRICE_ID",
    currency: "gbp",
    unitAmount: 1499,
    interval: "month",
    recurringCreditAllowance: 100,
    creditWindow: "week",
    allowedScanTypes: ["quick", "full", "deep"],
    applicationStrategyScansAllowed: null
  }),
  beta: entitlement({
    key: "beta",
    displayName: "Invite Access",
    paid: false,
    recurringCreditAllowance: 0,
    creditWindow: "private_beta",
    allowedScanTypes: ["quick"],
    applicationStrategyScansAllowed: 0
  }),
  beta_pro: entitlement({
    key: "beta_pro",
    displayName: "Early Access Pro",
    paid: false,
    recurringCreditAllowance: 50,
    creditWindow: "week",
    allowedScanTypes: ["quick", "full", "deep"],
    applicationStrategyScansAllowed: 2
  })
});

const PAID_PLAN_KEYS = Object.freeze(["starter", "plus", "pro"]);
const STRIPE_PLAN_PRICE_ENV = Object.freeze(Object.fromEntries(
  PAID_PLAN_KEYS.map((key) => [key, PLAN_ENTITLEMENTS[key].stripePriceEnv])
));
const STRIPE_PLAN_NAMES = Object.freeze(Object.fromEntries(
  PAID_PLAN_KEYS.map((key) => [key, PLAN_ENTITLEMENTS[key].displayName])
));
const STRIPE_PLAN_ORDER = Object.freeze({ free: 0, starter: 1, plus: 2, pro: 3 });
const EXPECTED_STRIPE_PLAN_PRICE_DETAILS = Object.freeze(Object.fromEntries(
  PAID_PLAN_KEYS.map((key) => [key, Object.freeze({
    currency: PLAN_ENTITLEMENTS[key].currency,
    unitAmount: PLAN_ENTITLEMENTS[key].unitAmount,
    interval: PLAN_ENTITLEMENTS[key].interval
  })])
));

function getBillingMode(env = process.env) {
  const requestedMode = clean(env?.BILLING_MODE);
  return BILLING_MODES.includes(requestedMode) ? requestedMode : DEFAULT_BILLING_MODE;
}

function getBillingModeConfig(env = process.env) {
  const requestedMode = clean(env?.BILLING_MODE);
  const valid = !requestedMode || BILLING_MODES.includes(requestedMode);
  return Object.freeze({
    requestedMode,
    mode: valid && requestedMode ? requestedMode : DEFAULT_BILLING_MODE,
    valid,
    checkoutAvailable: valid && requestedMode === "live"
  });
}

function getBetaUserMigrationPolicy(env = process.env) {
  const requestedPolicy = clean(env?.BETA_USER_MIGRATION_POLICY);
  return BETA_USER_MIGRATION_POLICIES.includes(requestedPolicy)
    ? requestedPolicy
    : DEFAULT_BETA_USER_MIGRATION_POLICY;
}

function getPlanEntitlement(plan) {
  const key = normalizePlanKey(plan);
  return PLAN_ENTITLEMENTS[key] || PLAN_ENTITLEMENTS.free;
}

function getPaidPlanEntitlement(plan) {
  const key = String(plan || "").trim().toLowerCase();
  return PAID_PLAN_KEYS.includes(key) ? PLAN_ENTITLEMENTS[key] : null;
}

function normalizePlanKey(plan) {
  const key = String(plan || "free").trim().toLowerCase();
  if (key === "sprint") return "pro";
  return Object.prototype.hasOwnProperty.call(PLAN_ENTITLEMENTS, key) ? key : "free";
}

function entitlement(input) {
  return Object.freeze({
    stripePriceEnv: null,
    currency: null,
    unitAmount: null,
    interval: null,
    requiresConfirmedEmail: false,
    ...input,
    allowedScanTypes: Object.freeze([...(input.allowedScanTypes || [])])
  });
}

function clean(value) {
  return String(value || "").trim().toLowerCase();
}

module.exports = {
  BILLING_MODES,
  DEFAULT_BILLING_MODE,
  BETA_USER_MIGRATION_POLICIES,
  DEFAULT_BETA_USER_MIGRATION_POLICY,
  PLAN_ENTITLEMENTS,
  PAID_PLAN_KEYS,
  STRIPE_PLAN_PRICE_ENV,
  STRIPE_PLAN_NAMES,
  STRIPE_PLAN_ORDER,
  EXPECTED_STRIPE_PLAN_PRICE_DETAILS,
  getBillingMode,
  getBillingModeConfig,
  getBetaUserMigrationPolicy,
  getPlanEntitlement,
  getPaidPlanEntitlement,
  normalizePlanKey
};
