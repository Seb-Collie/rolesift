const MAX_WEBHOOK_BYTES = 1_000_000;
const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);
const KNOWN_PLANS = new Set(["starter", "plus", "pro", "beta_pro"]);
const PLAN_PRICE_ENV = {
  starter: ["STRIPE_STARTER_PRICE_ID"],
  plus: ["STRIPE_PLUS_PRICE_ID", "STRIPE_PRO_PRICE_ID"],
  pro: ["STRIPE_PRO_PLAN_PRICE_ID", "STRIPE_SPRINT_PRICE_ID"]
};

let StripeConstructor = null;

async function handleStripeWebhook(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers["stripe-signature"];
    const event = getStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      getRequiredEnv("STRIPE_WEBHOOK_SECRET")
    );

    await handleStripeEvent(event);
    sendJson(res, 200, { received: true });
  } catch (error) {
    const isSignatureError = String(error?.message || "").toLowerCase().includes("signature");
    sendJson(res, isSignatureError ? 400 : error.statusCode || 500, {
      received: false,
      error: isSignatureError ? "STRIPE_WEBHOOK_SIGNATURE_FAILED" : "STRIPE_WEBHOOK_FAILED",
      message: isSignatureError ? "Webhook signature verification failed." : "Webhook handling failed."
    });
  }
}

async function handleStripeEvent(event) {
  if (event.type === "checkout.session.completed") {
    await handleCheckoutSessionCompleted(event.data.object);
    return;
  }

  if ([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted"
  ].includes(event.type)) {
    await handleSubscriptionEvent(event.data.object);
  }
}

async function handleCheckoutSessionCompleted(session) {
  const userId = cleanUserId(session.metadata?.supabase_user_id || session.client_reference_id);
  if (!userId || !session.subscription) return;

  const subscription = await getStripeClient().subscriptions.retrieve(session.subscription);
  const plan = planFromStripeSubscription(subscription) ||
    normalizePlan(session.metadata?.rolesift_plan || session.metadata?.["role" + "check_plan"]);
  if (!plan) return;
  await upsertSubscriptionForUser(userId, plan, subscription);
}

async function handleSubscriptionEvent(subscription) {
  const userId = cleanUserId(subscription.metadata?.supabase_user_id);
  const plan = planFromStripeSubscription(subscription) ||
    normalizePlan(subscription.metadata?.rolesift_plan || subscription.metadata?.["role" + "check_plan"]);
  if (!userId || !plan) return;
  await upsertSubscriptionForUser(userId, plan, subscription);
}

async function upsertSubscriptionForUser(userId, plan, subscription) {
  const status = String(subscription.status || "").trim();
  const payload = {
    user_id: userId,
    stripe_customer_id: asStripeId(subscription.customer),
    stripe_subscription_id: subscription.id,
    status,
    plan,
    current_period_end: unixToIso(subscription.current_period_end || subscription.items?.data?.[0]?.current_period_end)
  };

  await supabaseServiceFetch("subscriptions?on_conflict=user_id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: payload
  });

  await upsertProfilePlan(userId, ACTIVE_SUBSCRIPTION_STATUSES.has(status) ? plan : "free");
}

async function upsertProfilePlan(userId, plan) {
  await supabaseServiceFetch("profiles?on_conflict=user_id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: {
      user_id: userId,
      plan
    }
  });
}

async function supabaseServiceFetch(path, options = {}) {
  const baseUrl = getRequiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
  const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data, response.status));
    error.statusCode = response.status;
    throw error;
  }
  return data;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_WEBHOOK_BYTES) {
        const error = new Error("Webhook body is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function getStripeClient() {
  const Stripe = loadStripeSdk();
  return new Stripe(getRequiredEnv("STRIPE_SECRET_KEY"));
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

function getRequiredEnv(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) {
    const error = new Error(`${name} is not configured.`);
    error.statusCode = 503;
    throw error;
  }
  return value;
}

function normalizePlan(value) {
  const plan = String(value || "").trim().toLowerCase();
  if (plan === "sprint") return "pro";
  return KNOWN_PLANS.has(plan) ? plan : "";
}

function planFromStripeSubscription(subscription) {
  const priceId = String(subscription?.items?.data?.[0]?.price?.id || "").trim();
  if (!priceId) return "";
  const mapped = pricePlanMap()[priceId];
  return mapped || "";
}

function pricePlanMap() {
  const result = {};
  for (const [plan, envNames] of Object.entries(PLAN_PRICE_ENV)) {
    for (const envName of envNames) {
      const priceId = String(process.env[envName] || "").trim();
      if (priceId && !result[priceId]) result[priceId] = plan;
    }
  }
  return result;
}

function cleanUserId(value) {
  return String(value || "").trim();
}

function asStripeId(value) {
  if (!value) return null;
  if (typeof value === "string") return value;
  return value.id || null;
}

function unixToIso(value) {
  const seconds = Number(value || 0);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data, status) {
  if (!data || typeof data !== "object") return `Supabase request failed with HTTP ${status}.`;
  return data.message || data.hint || `Supabase request failed with HTTP ${status}.`;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleStripeWebhook };
