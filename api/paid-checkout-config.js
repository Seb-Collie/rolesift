const PAID_CHECKOUT_DISABLED_MESSAGE = "Paid checkout is not available yet. Use an invite code or contact support.";

function isPaidCheckoutEnabled(env = process.env) {
  if (hasEnvValue(env, "PAID_CHECKOUT_ENABLED")) {
    return truthyEnv(env.PAID_CHECKOUT_ENABLED);
  }
  return truthyEnv(env.ROLESIFT_ENABLE_STRIPE_CHECKOUT);
}

function isPublicPaidCheckoutEnabled(env = process.env) {
  return truthyEnv(env.PUBLIC_PAID_CHECKOUT_ENABLED);
}

function truthyEnv(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

function hasEnvValue(env, name) {
  return String(env?.[name] || "").trim() !== "";
}

module.exports = {
  PAID_CHECKOUT_DISABLED_MESSAGE,
  isPaidCheckoutEnabled,
  isPublicPaidCheckoutEnabled,
  truthyEnv
};
