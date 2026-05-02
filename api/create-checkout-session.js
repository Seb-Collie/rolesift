const Stripe = require("stripe");
const { getAuthenticatedUser } = require("./scan-access");

const MAX_BODY_BYTES = 10_000;
const DEFAULT_SUCCESS_URL = "http://127.0.0.1:4173/preview/index.html?checkout=success";
const DEFAULT_CANCEL_URL = "http://127.0.0.1:4173/preview/index.html?checkout=cancelled";

const PLAN_PRICE_ENV = {
  starter: "STRIPE_STARTER_PRICE_ID",
  pro: "STRIPE_PRO_PRICE_ID",
  sprint: "STRIPE_SPRINT_PRICE_ID"
};

const PLAN_NAMES = {
  starter: "Starter",
  pro: "Pro",
  sprint: "Sprint"
};

async function handleCreateCheckoutSession(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  try {
    const user = await getAuthenticatedUser(req);
    const payload = parseJsonBody(await readRequestBody(req));
    const plan = validatePlan(payload.plan);
    const priceId = getPlanPriceId(plan);
    const stripe = getStripeClient();

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: user.id,
      customer_email: user.email || undefined,
      success_url: process.env.ROLECHECK_CHECKOUT_SUCCESS_URL || DEFAULT_SUCCESS_URL,
      cancel_url: process.env.ROLECHECK_CHECKOUT_CANCEL_URL || DEFAULT_CANCEL_URL,
      metadata: {
        supabase_user_id: user.id,
        rolecheck_plan: plan
      },
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          rolecheck_plan: plan
        }
      }
    });

    sendJson(res, 200, {
      ok: true,
      url: session.url,
      sessionId: session.id,
      plan,
      planName: PLAN_NAMES[plan]
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    sendJson(res, status, {
      ok: false,
      error: status === 401 ? "AUTHENTICATION_REQUIRED" : "CHECKOUT_SESSION_FAILED",
      message: status >= 500 ? "Could not create checkout session." : error.message
    });
  }
}

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    const error = new Error("STRIPE_SECRET_KEY is not configured.");
    error.statusCode = 503;
    throw error;
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function getPlanPriceId(plan) {
  const envName = PLAN_PRICE_ENV[plan];
  const priceId = String(process.env[envName] || "").trim();
  if (!priceId) {
    const error = new Error(`${envName} is not configured.`);
    error.statusCode = 503;
    throw error;
  }
  return priceId;
}

function validatePlan(value) {
  const plan = String(value || "").trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(PLAN_PRICE_ENV, plan)) {
    const error = new Error("plan must be one of: starter, pro, sprint.");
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

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLECHECK_ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length && configured.includes(origin)) return origin;
  if (/^chrome-extension:\/\//.test(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return "";
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleCreateCheckoutSession };
