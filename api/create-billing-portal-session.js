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
    if (!customerId) {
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
      await assertManagementOnlyPortal(stripe, configuration);
      portalParams.configuration = configuration;
    } else {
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

// A legacy portal must not offer withdrawn prices or silently migrate allowances.
// Cancellation, invoices and payment-method management remain available.
async function assertManagementOnlyPortal(stripe, configuration) {
  const config = await stripe.billingPortal.configurations.retrieve(configuration);
  if (config.active !== true || config.features?.subscription_update?.enabled !== false ||
      config.features?.subscription_cancel?.enabled !== true ||
      config.features?.subscription_cancel?.mode !== "at_period_end" ||
      config.features?.payment_method_update?.enabled !== true ||
      config.features?.invoice_history?.enabled !== true) {
    const error = new Error("Use an active management-only billing portal with period-end cancellation.");
    error.statusCode = 503;
    error.code = "STRIPE_PORTAL_CONFIGURATION_UNSAFE";
    throw error;
  }
}

function buildBillingPortalReturnUrl(req) {
  return buildTrustedStripeReturnUrl(req, "/site/settings.html?billing=returned");
}

function cleanStripePortalConfigurationId(value) {
  const id = String(value || "").trim();
  return /^bpc_[A-Za-z0-9_]+$/.test(id) ? id : "";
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

module.exports = { handleCreateBillingPortalSession, assertManagementOnlyPortal };
