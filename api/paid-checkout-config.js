const { getBillingMode } = require("./billing-config");

const PAID_CHECKOUT_DISABLED_MESSAGE = "Available at launch.";

function paidCheckoutDisabledMessage(env = process.env) {
  if (getBillingMode(env) === "beta") return PAID_CHECKOUT_DISABLED_MESSAGE;
  const mode = String(env.ROLESIFT_ACQUISITION_MODE || "private_beta").trim().toLowerCase();
  if (mode === "public_free") return "Paid checkout is disabled for the monitored free launch.";
  if (mode === "public_paid") return "Paid checkout is temporarily unavailable because billing readiness could not be verified.";
  return PAID_CHECKOUT_DISABLED_MESSAGE;
}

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
  paidCheckoutDisabledMessage,
  isPaidCheckoutEnabled,
  isPublicPaidCheckoutEnabled,
  truthyEnv
};
