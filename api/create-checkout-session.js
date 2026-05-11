const { getAuthenticatedUser, getUserPlan, normalizePlan } = require("./scan-access");
const { buildSiteUrl, isLocalUrl } = require("./base-url");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const {
  STRIPE_PLAN_NAMES,
  STRIPE_PLAN_ORDER,
  getStripePlanPriceId,
  normalizeStripePlanKey
} = require("./stripe-plan-prices");

const MAX_BODY_BYTES = 10_000;

let StripeConstructor = null;

async function handleCreateCheckoutSession(req, res) {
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
    namespace: "checkout:ip",
    windowMs: 10 * 60_000,
    max: 30
  }))) return;

  try {
    const user = await getAuthenticatedUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "checkout:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 10
    }))) return;

    const payload = parseJsonBody(await readRequestBody(req));
    const plan = validatePlan(payload.plan);
    if (!isCheckoutEnabled()) {
      const error = new Error("Paid plans are not live yet. RoleSift is currently in private beta.");
      error.statusCode = 403;
      error.code = "CHECKOUT_DISABLED_FOR_BETA";
      throw error;
    }
    const currentPlan = await getUserPlan(user, user.accessToken);
    assertPlanCanCheckout(currentPlan, plan);
    const priceId = getPlanPriceId(plan);
    const stripe = getStripeClient();

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: user.id,
      customer_email: user.email || undefined,
      success_url: buildCheckoutReturnUrl(req, "success"),
      cancel_url: buildCheckoutReturnUrl(req, "cancelled"),
      metadata: {
        supabase_user_id: user.id,
        rolesift_plan: plan
      },
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          rolesift_plan: plan
        }
      }
    });

    sendJson(res, 200, {
      ok: true,
      url: session.url,
      sessionId: session.id,
      plan,
      planName: STRIPE_PLAN_NAMES[plan],
      currentPlan: normalizeCheckoutPlan(currentPlan)
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    sendJson(res, status, {
      ok: false,
      error: error.code || (status === 401 ? "AUTHENTICATION_REQUIRED" : "CHECKOUT_SESSION_FAILED"),
      message: status === 401 ? "Log in to choose a plan." : status >= 500 ? "Could not create checkout session." : error.message,
      currentPlan: error.currentPlan,
      requestedPlan: error.requestedPlan
    });
  }
}

function isCheckoutEnabled() {
  return ["1", "true", "yes", "on"].includes(String(process.env.ROLESIFT_ENABLE_STRIPE_CHECKOUT || "").trim().toLowerCase());
}

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    const error = new Error("STRIPE_SECRET_KEY is not configured.");
    error.statusCode = 503;
    error.code = "STRIPE_NOT_CONFIGURED";
    throw error;
  }
  const Stripe = loadStripeSdk();
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function loadStripeSdk() {
  if (StripeConstructor) return StripeConstructor;
  try {
    StripeConstructor = require("stripe");
    return StripeConstructor;
  } catch {
    const error = new Error("Stripe billing is temporarily unavailable because the Stripe SDK could not be loaded.");
    error.statusCode = 503;
    error.code = "STRIPE_SDK_UNAVAILABLE";
    throw error;
  }
}

function buildCheckoutReturnUrl(req, status) {
  const cleanStatus = status === "success" ? "success" : "cancelled";
  const fallbackUrl = buildSiteUrl(req, `/site/pricing.html?checkout=${cleanStatus}`);
  const override = status === "success"
    ? getConfiguredReturnUrl("ROLESIFT_CHECKOUT_SUCCESS_URL", "ROLE" + "CHECK_CHECKOUT_SUCCESS_URL", "STRIPE_SUCCESS_URL")
    : getConfiguredReturnUrl("ROLESIFT_CHECKOUT_CANCEL_URL", "ROLE" + "CHECK_CHECKOUT_CANCEL_URL", "STRIPE_CANCEL_URL");
  if (override && !(isLocalUrl(override) && !isLocalUrl(fallbackUrl))) return override;
  return fallbackUrl;
}

function getConfiguredReturnUrl(...envNames) {
  for (const name of envNames) {
    const normalized = normalizeAbsoluteReturnUrl(process.env[name]);
    if (normalized) return normalized;
  }
  return "";
}

function normalizeAbsoluteReturnUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function getPlanPriceId(plan) {
  return getStripePlanPriceId(plan);
}

function assertPlanCanCheckout(currentPlan, requestedPlan) {
  const current = normalizeCheckoutPlan(currentPlan);
  const requested = validatePlan(requestedPlan);
  const currentRank = STRIPE_PLAN_ORDER[current];
  const requestedRank = STRIPE_PLAN_ORDER[requested];

  if (requestedRank === currentRank) {
    throw checkoutPlanError("PLAN_ALREADY_ACTIVE", "You are already on this plan.", 409, current, requested);
  }

  if (requestedRank < currentRank) {
    throw checkoutPlanError("LOWER_PLAN_CHECKOUT_BLOCKED", "You cannot checkout for a lower plan from here. Manage your subscription instead.", 400, current, requested);
  }
}

function checkoutPlanError(code, message, statusCode, currentPlan, requestedPlan) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  error.currentPlan = currentPlan;
  error.requestedPlan = requestedPlan;
  return error;
}

function normalizeCheckoutPlan(plan) {
  return normalizePlan(plan);
}

function validatePlan(value) {
  const plan = normalizeStripePlanKey(value);
  if (!plan) {
    const error = new Error("plan must be one of: starter, plus, pro.");
    error.statusCode = 400;
    throw error;
  }
  return plan;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error("Request body is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJsonBody(rawBody) {
  try {
    return rawBody ? JSON.parse(rawBody) : {};
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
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

module.exports = { handleCreateCheckoutSession };
