const {
  STRIPE_PLAN_PRICE_ENV,
  duplicateStripePlanPriceIds,
  stripeSecretKeyMode
} = require("./stripe-plan-prices");
const { getBillingModeConfig } = require("./billing-config");

const ACQUISITION_MODES = Object.freeze([
  "private_beta",
  "public_free",
  "public_paid"
]);
const DEFAULT_ACQUISITION_MODE = "private_beta";
const RECOMMENDED_MONITORED_LAUNCH_MODE = "public_free";
const DEFAULT_SUPPORT_EMAIL = "support@rolesift.com";

function getAcquisitionConfig(env = process.env) {
  const requestedMode = clean(env.ROLESIFT_ACQUISITION_MODE) || DEFAULT_ACQUISITION_MODE;
  const modeKnown = ACQUISITION_MODES.includes(requestedMode);
  const mode = modeKnown ? requestedMode : DEFAULT_ACQUISITION_MODE;
  const backendCheckoutEnabled = canonicalCheckoutEnabled(env);
  const publicCheckoutEnabled = truthyEnv(env.PUBLIC_PAID_CHECKOUT_ENABLED);
  const rolePathRequested = truthyEnv(env.ROLESIFT_ROLEPATH_ENABLED);
  const billing = getBillingModeConfig(env);
  const errors = [];

  if (!modeKnown) {
    errors.push(`ROLESIFT_ACQUISITION_MODE must be one of: ${ACQUISITION_MODES.join(", ")}.`);
  }

  if (mode === "public_paid") {
    if (billing.mode !== "live") errors.push("public_paid requires BILLING_MODE=live.");
    validatePaidMode(env, { backendCheckoutEnabled, publicCheckoutEnabled }, errors);
  } else if (backendCheckoutEnabled || publicCheckoutEnabled) {
    errors.push(`${mode} requires PAID_CHECKOUT_ENABLED=false and PUBLIC_PAID_CHECKOUT_ENABLED=false.`);
  }
  if (billing.mode === "live" && mode !== "public_paid") {
    errors.push("BILLING_MODE=live requires ROLESIFT_ACQUISITION_MODE=public_paid so checkout is never tester-allowlisted.");
  }

  const configuredSupportEmail =
    normalizeSupportEmail(env.ROLESIFT_SUPPORT_EMAIL) || DEFAULT_SUPPORT_EMAIL;
  const privacyControllerName = cleanPublicText(env.ROLESIFT_PRIVACY_CONTROLLER_NAME);
  const privacyControllerAddress = cleanPublicText(env.ROLESIFT_PRIVACY_CONTROLLER_ADDRESS);
  const privacyControllerConfigured = isValidPrivacyControllerValue(privacyControllerName) &&
    isValidPrivacyControllerValue(privacyControllerAddress);
  if (isProductionRuntime(env) && !privacyControllerConfigured) {
    errors.push("Production requires ROLESIFT_PRIVACY_CONTROLLER_NAME and ROLESIFT_PRIVACY_CONTROLLER_ADDRESS.");
  }
  return Object.freeze({
    valid: errors.length === 0,
    errors,
    requestedMode,
    mode,
    billingMode: billing.mode,
    billingModeInputValid: billing.valid,
    recommendedMode: RECOMMENDED_MONITORED_LAUNCH_MODE,
    public: mode !== "private_beta",
    signupEnabled: errors.length === 0,
    inviteRequired: mode === "private_beta",
    paidCheckoutEnabled: errors.length === 0 && mode === "public_paid" && billing.checkoutAvailable,
    rolePathEnabled: errors.length === 0 && mode !== "private_beta" && rolePathRequested,
    configuredSupportEmail,
    supportEmailValid: isValidSupportEmail(configuredSupportEmail),
    supportEmailProductionReady: isProductionSupportEmail(configuredSupportEmail),
    privacyControllerName,
    privacyControllerAddress,
    privacyControllerConfigured
  });
}

function requireValidAcquisitionConfig(env = process.env) {
  const config = getAcquisitionConfig(env);
  if (config.valid) return config;
  const error = new Error("RoleSift acquisition is unavailable because launch configuration is inconsistent.");
  error.statusCode = 503;
  error.code = "ACQUISITION_CONFIG_INVALID";
  error.configErrors = config.errors.slice();
  throw error;
}

function publicAcquisitionConfig(env = process.env) {
  const config = getAcquisitionConfig(env);
  return {
    acquisitionMode: config.mode,
    billingMode: config.billingMode,
    acquisitionConfigured: config.valid,
    signupEnabled: config.signupEnabled,
    inviteRequired: config.inviteRequired,
    paidCheckoutEnabled: config.paidCheckoutEnabled,
    rolePathEnabled: config.rolePathEnabled,
    supportEmail: config.supportEmailValid ? config.configuredSupportEmail : "",
    privacyControllerName: config.privacyControllerConfigured ? config.privacyControllerName : "",
    privacyControllerAddress: config.privacyControllerConfigured ? config.privacyControllerAddress : ""
  };
}

function validatePublicProductionConfig(env = process.env) {
  const config = getAcquisitionConfig(env);
  const errors = config.errors.slice();
  if (!config.public) errors.push("Public production requires public_free or public_paid acquisition mode.");
  if (!config.supportEmailProductionReady) {
    errors.push("ROLESIFT_SUPPORT_EMAIL must be a monitored RoleSift-domain address for public production.");
  }
  if (!config.privacyControllerConfigured) {
    errors.push("The privacy controller's full legal name and postal address must be configured for public production.");
  }
  return {
    ok: errors.length === 0,
    errors,
    config
  };
}

function validatePaidMode(env, flags, errors) {
  if (!hasEnvValue(env, "PAID_CHECKOUT_ENABLED")) {
    errors.push("public_paid requires the canonical PAID_CHECKOUT_ENABLED variable.");
  }
  if (!flags.backendCheckoutEnabled || !flags.publicCheckoutEnabled) {
    errors.push("public_paid requires PAID_CHECKOUT_ENABLED=true and PUBLIC_PAID_CHECKOUT_ENABLED=true.");
  }
  const required = [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_BILLING_PORTAL_CONFIGURATION_ID",
    ...Object.values(STRIPE_PLAN_PRICE_ENV)
  ];
  const missing = required.filter((name) => !hasEnvValue(env, name));
  if (missing.length) errors.push(`public_paid is missing required billing configuration: ${missing.join(", ")}.`);
  if (!truthyEnv(env.STRIPE_RECONCILIATION_READY)) {
    errors.push("public_paid requires STRIPE_RECONCILIATION_READY=true after reconciliation fixtures and operator readiness pass.");
  }
  const duplicates = duplicateStripePlanPriceIds(env);
  if (duplicates.length) errors.push("public_paid requires a unique Stripe price ID for every RoleSift plan.");
  if (isProductionRuntime(env) && stripeSecretKeyMode(env.STRIPE_SECRET_KEY) !== "live") {
    errors.push("public_paid production requires a live-mode Stripe secret key.");
  }
}

function canonicalCheckoutEnabled(env = process.env) {
  if (hasEnvValue(env, "PAID_CHECKOUT_ENABLED")) return truthyEnv(env.PAID_CHECKOUT_ENABLED);
  return truthyEnv(env.ROLESIFT_ENABLE_STRIPE_CHECKOUT);
}

function isRolePathEnabled(env = process.env) {
  return getAcquisitionConfig(env).rolePathEnabled === true;
}

function normalizeSupportEmail(value) {
  return clean(value).toLowerCase();
}

function isValidSupportEmail(value) {
  const email = normalizeSupportEmail(value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return false;
  return !/(?:example|placeholder|changeme|invalid|todo)/i.test(email);
}

function isProductionSupportEmail(value) {
  const email = normalizeSupportEmail(value);
  return isValidSupportEmail(email) && /@(?:[a-z0-9-]+\.)*rolesift\.com$/i.test(email);
}

function isProductionRuntime(env = process.env) {
  const vercelEnvironment = clean(env.VERCEL_ENV);
  // Vercel sets NODE_ENV=production for Preview builds, so its deployment environment is authoritative.
  if (vercelEnvironment) return vercelEnvironment === "production";
  return clean(env.NODE_ENV) === "production";
}

function cleanPublicText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 500);
}

function isValidPrivacyControllerValue(value) {
  const text = cleanPublicText(value);
  return text.length >= 3 && !/(?:example|placeholder|changeme|invalid|todo|\[|\])/i.test(text);
}

function truthyEnv(value) {
  return ["1", "true", "yes", "on"].includes(clean(value));
}

function hasEnvValue(env, name) {
  return clean(env?.[name]) !== "";
}

function clean(value) {
  return String(value || "").trim().toLowerCase();
}

module.exports = {
  ACQUISITION_MODES,
  DEFAULT_ACQUISITION_MODE,
  DEFAULT_SUPPORT_EMAIL,
  RECOMMENDED_MONITORED_LAUNCH_MODE,
  getAcquisitionConfig,
  requireValidAcquisitionConfig,
  publicAcquisitionConfig,
  validatePublicProductionConfig,
  canonicalCheckoutEnabled,
  isRolePathEnabled,
  normalizeSupportEmail,
  isValidSupportEmail,
  isProductionSupportEmail,
  truthyEnv
};
