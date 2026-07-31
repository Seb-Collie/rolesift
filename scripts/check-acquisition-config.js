#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  getAcquisitionConfig,
  isRolePathEnabled,
  publicAcquisitionConfig,
  validatePublicProductionConfig,
  isProductionSupportEmail
} = require("../api/acquisition-config");

const paidEnv = {
  BILLING_MODE: "live",
  ROLESIFT_ACQUISITION_MODE: "public_paid",
  PAID_CHECKOUT_ENABLED: "true",
  PUBLIC_PAID_CHECKOUT_ENABLED: "true",
  STRIPE_RECONCILIATION_READY: "true",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  STRIPE_BILLING_PORTAL_CONFIGURATION_ID: "bpc_fixture",
  STRIPE_STARTER_PRICE_ID: "price_fixture_starter",
  STRIPE_PLUS_PRICE_ID: "price_fixture_plus",
  STRIPE_PRO_PLAN_PRICE_ID: "price_fixture_pro"
};

const privateBeta = getAcquisitionConfig({
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false"
});
assert.equal(privateBeta.valid, true);
assert.equal(privateBeta.inviteRequired, true);
assert.equal(privateBeta.paidCheckoutEnabled, false);
assert.equal(privateBeta.rolePathEnabled, false);
assert.equal(isRolePathEnabled({
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  ROLESIFT_ROLEPATH_ENABLED: "true"
}), false, "RolePath must remain disabled throughout private beta");
assert.equal(privateBeta.configuredSupportEmail, "support@rolesift.com");
assert.equal(privateBeta.supportEmailProductionReady, true);
assert.equal(getAcquisitionConfig({ ROLESIFT_SUPPORT_EMAIL: "   " }).configuredSupportEmail, "support@rolesift.com");

const publicFree = getAcquisitionConfig({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false"
});
assert.equal(publicFree.valid, true);
assert.equal(publicFree.inviteRequired, false);
assert.equal(publicFree.signupEnabled, true);
assert.equal(publicFree.paidCheckoutEnabled, false);
assert.equal(publicFree.rolePathEnabled, false, "RolePath must fail closed when its flag is absent");
assert.equal(isRolePathEnabled({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  ROLESIFT_ROLEPATH_ENABLED: "true"
}), true, "RolePath can be explicitly restored after private beta");

const publicPaid = getAcquisitionConfig(paidEnv);
assert.equal(publicPaid.valid, true);
assert.equal(publicPaid.inviteRequired, false);
assert.equal(publicPaid.paidCheckoutEnabled, true);

assert.equal(getAcquisitionConfig({ BILLING_MODE: "invalid" }).billingMode, "beta");
assert.equal(getAcquisitionConfig({}).billingMode, "beta");

assert.equal(getAcquisitionConfig({ ROLESIFT_ACQUISITION_MODE: "surprise" }).valid, false);
assert.equal(getAcquisitionConfig({
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  PAID_CHECKOUT_ENABLED: "true",
  PUBLIC_PAID_CHECKOUT_ENABLED: "true"
}).valid, false);
assert.equal(getAcquisitionConfig({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  ROLESIFT_ROLEPATH_ENABLED: "true",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "true"
}).valid, false);
assert.equal(getAcquisitionConfig({
  ...paidEnv,
  STRIPE_RECONCILIATION_READY: "false"
}).valid, false);
assert.equal(getAcquisitionConfig({
  ...paidEnv,
  STRIPE_PRO_PLAN_PRICE_ID: paidEnv.STRIPE_PLUS_PRICE_ID
}).valid, false);
assert.equal(getAcquisitionConfig({
  ...paidEnv,
  NODE_ENV: "production"
}).valid, false, "Production public_paid must reject a test Stripe key.");

const vercelPreview = getAcquisitionConfig({
  NODE_ENV: "production",
  VERCEL_ENV: "preview",
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false"
});
assert.equal(vercelPreview.valid, true, "Vercel previews must not require production-only launch metadata.");
assert.equal(getAcquisitionConfig({
  NODE_ENV: "production",
  VERCEL_ENV: "production",
  ROLESIFT_ACQUISITION_MODE: "private_beta",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false"
}).valid, false, "Vercel production must keep the strict launch metadata check.");

const publicShape = publicAcquisitionConfig({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  ROLESIFT_ROLEPATH_ENABLED: "true",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false",
  ROLESIFT_SUPPORT_EMAIL: "support@rolesift.com",
  ROLESIFT_PRIVACY_CONTROLLER_NAME: "RoleSift Test Operator Ltd",
  ROLESIFT_PRIVACY_CONTROLLER_ADDRESS: "1 Test Street, London, SW1A 1AA",
  STRIPE_SECRET_KEY: "must-not-leak"
});
assert.deepEqual(Object.keys(publicShape).sort(), [
  "acquisitionConfigured",
  "acquisitionMode",
  "billingMode",
  "inviteRequired",
  "paidCheckoutEnabled",
  "privacyControllerAddress",
  "privacyControllerName",
  "rolePathEnabled",
  "signupEnabled",
  "supportEmail"
].sort());
assert.equal(JSON.stringify(publicShape).includes("must-not-leak"), false);
assert.equal(publicShape.rolePathEnabled, true);
assert.equal(isProductionSupportEmail("support@rolesift.com"), true);
assert.equal(isProductionSupportEmail("personal@gmail.com"), false);
assert.equal(isProductionSupportEmail("support@example.com"), false);

const production = validatePublicProductionConfig({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false",
  ROLESIFT_SUPPORT_EMAIL: "support@rolesift.com",
  ROLESIFT_PRIVACY_CONTROLLER_NAME: "RoleSift Test Operator Ltd",
  ROLESIFT_PRIVACY_CONTROLLER_ADDRESS: "1 Test Street, London, SW1A 1AA"
});
assert.equal(production.ok, true);
assert.equal(validatePublicProductionConfig({
  ROLESIFT_ACQUISITION_MODE: "public_free",
  PAID_CHECKOUT_ENABLED: "false",
  PUBLIC_PAID_CHECKOUT_ENABLED: "false",
  ROLESIFT_SUPPORT_EMAIL: "owner@gmail.com"
}).ok, false);

const authSource = read("api/auth-routes.js");
assert.match(authSource, /if \(acquisition\.inviteRequired\)[\s\S]*verifyInviteCodeAvailable\(inviteCode\)/);
assert.match(authSource, /status: "not_required"/);
assert.match(authSource, /auth:signup:capacity/);

const scanSource = read("api/scan-access.js");
assert.match(scanSource, /privateBetaBlocked: acquisition\.inviteRequired && currentPlan === "free"/);

const checkoutSource = read("api/create-checkout-session.js");
assert.match(checkoutSource, /acquisition\.valid && acquisition\.paidCheckoutEnabled/);

const appSource = read("site/app.js");
const siteCss = read("site/site.css");
assert.match(appSource, /publicAcquisitionConfig\.inviteRequired && !accessCode/);
assert.match(appSource, /publicAcquisitionConfig\.mode === "public_free"/);
assert.match(appSource, /data-support-email/);
assert.match(appSource, /public launch remains disabled/);
assert.match(appSource, /element\.hidden = true/);
assert.match(appSource, /supportUnavailable[\s\S]*?!publicAcquisitionConfig\.inviteRequired \|\| supportUnavailable/);
assert.match(siteCss, /\[hidden\]:not\(#rolesift-force-visible\)\s*\{[\s\S]*?display:\s*none\s*!important/);

for (const file of ["site/contact.html", "site/contact-support.html", "site/privacy-policy.html"]) {
  assert.doesNotMatch(read(file), /sebcolliedog@gmail\.com/i, `${file} must not expose a personal support address.`);
  assert.match(read(file), /support@rolesift\.com/i, `${file} must identify the monitored RoleSift support address.`);
}

console.log("Acquisition modes, feature gates, and support configuration checks passed.");

function read(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}
