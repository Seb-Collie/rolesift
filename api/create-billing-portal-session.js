const { getAuthenticatedUser } = require("./scan-access");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const {
  buildTrustedStripeReturnUrl,
  cleanStripeCustomerId,
  getStripeClient,
  parseJsonBody,
  readRequestBody,
  readStoredStripeSubscriptionRow,
  rejectClientSuppliedBillingFields
} = require("./create-checkout-session");
const { getPaidPlanEntitlement } = require("./billing-config");

async function handleCreateBillingPortalSession(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "billing-portal:ip",
    windowMs: 10 * 60_000,
    max: 30
  }))) return;

  try {
    const user = await getAuthenticatedUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "billing-portal:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 10
    }))) return;

    const payload = parseJsonBody(await readRequestBody(req));
    rejectClientSuppliedBillingFields(payload);

    const storedSubscription = await readStoredStripeSubscriptionRow(user.id, { required: true });
    const customerId = cleanStripeCustomerId(storedSubscription?.stripe_customer_id);
    const payingAccount = Boolean(
      customerId &&
      storedSubscription?.stripe_subscription_id &&
      getPaidPlanEntitlement(storedSubscription?.plan)
    );
    if (!payingAccount) {
      const error = new Error("No Stripe billing profile found for this account.");
      error.statusCode = 409;
      error.code = "STRIPE_CUSTOMER_NOT_FOUND";
      throw error;
    }

    const stripe = getStripeClient();
    const portalParams = {
      customer: customerId,
      return_url: buildBillingPortalReturnUrl(req)
    };
    const configuration = cleanStripePortalConfigurationId(process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID);
    if (configuration) {
      portalParams.configuration = configuration;
    } else if (isProductionEnvironment()) {
      const error = new Error("Stripe billing portal configuration is not configured.");
      error.statusCode = 503;
      error.code = "STRIPE_PORTAL_CONFIGURATION_REQUIRED";
      throw error;
    }
    const session = await stripe.billingPortal.sessions.create(portalParams);

    sendJson(res, 200, {
      ok: true,
      url: session.url
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    sendJson(res, status, {
      ok: false,
      error: error.code || (status === 401 ? "AUTHENTICATION_REQUIRED" : "BILLING_PORTAL_SESSION_FAILED"),
      message: portalErrorMessage(error, status)
    });
  }
}

function buildBillingPortalReturnUrl(req) {
  return buildTrustedStripeReturnUrl(req, "/site/settings.html?billing=returned");
}

function cleanStripePortalConfigurationId(value) {
  const id = String(value || "").trim();
  return /^bpc_[A-Za-z0-9_]+$/.test(id) ? id : "";
}

function isProductionEnvironment() {
  return String(process.env.NODE_ENV || "").trim().toLowerCase() === "production" ||
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}

function portalErrorMessage(error, status) {
  if (status === 401) return "Log in to manage billing.";
  if (status === 409) return error.message;
  if (status >= 500) return "Could not create billing portal session.";
  return error.message;
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleCreateBillingPortalSession };
