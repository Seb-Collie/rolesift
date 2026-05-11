import express from "express";
import dotenv from "dotenv";
import { createRequire } from "node:module";

dotenv.config({ path: ".env.local" });
const require = createRequire(import.meta.url);
const { stripePlanFromPriceId } = require("./api/stripe-plan-prices");

const app = express();
const PORT = Number(process.env.STRIPE_WEBHOOK_PORT || 4242);
const HOST = process.env.STRIPE_WEBHOOK_HOST || "127.0.0.1";
const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);
let stripeClient = null;
let stripeConstructorPromise = null;

logStartupEnvStatus();

app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];
    let event;

    try {
      const stripe = await getStripeClient();
      event = stripe.webhooks.constructEvent(
        req.body,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
      await handleStripeEvent(event);
      res.json({ received: true });
    } catch (error) {
      console.error("Stripe webhook handling failed:", safeErrorMessage(error));
      res.status(error.statusCode || 500).json({ received: false });
    }
  }
);

app.listen(PORT, HOST, () => {
  console.log(`Stripe webhook server running on http://${HOST}:${PORT}/webhook`);
});

async function handleStripeEvent(event) {
  console.log("Stripe event received:", event.type);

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
  if (!userId || !session.subscription) {
    console.warn("Checkout session missing RoleSift user or subscription metadata; skipped database update.");
    return;
  }

  const stripe = await getStripeClient();
  const subscription = await stripe.subscriptions.retrieve(session.subscription);
  const plan = planFromStripeSubscription(subscription);
  if (!plan) {
    console.warn("Checkout session missing a recognized RoleSift Stripe price; skipped database update.");
    return;
  }
  await upsertSubscriptionForUser(userId, plan, subscription);
}

async function handleSubscriptionEvent(subscription) {
  const userId = cleanUserId(subscription.metadata?.supabase_user_id);
  const plan = planFromStripeSubscription(subscription);
  if (!userId || !plan) {
    console.warn("Subscription event missing RoleSift user or recognized Stripe price; skipped database update.");
    return;
  }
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
  console.log(`RoleSift subscription synced for plan ${plan} with status ${status || "unknown"}.`);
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

async function getStripeClient() {
  if (stripeClient) return stripeClient;
  const Stripe = await loadStripeSdk();
  stripeClient = new Stripe(getRequiredEnv("STRIPE_SECRET_KEY"));
  return stripeClient;
}

async function loadStripeSdk() {
  if (!stripeConstructorPromise) {
    stripeConstructorPromise = import("stripe")
      .then((module) => module.default || module)
      .catch((error) => {
        stripeConstructorPromise = null;
        const wrapped = new Error("Stripe billing is temporarily unavailable because the Stripe SDK could not be loaded.");
        wrapped.statusCode = 503;
        wrapped.cause = error;
        throw wrapped;
      });
  }
  return stripeConstructorPromise;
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

function planFromStripeSubscription(subscription) {
  const priceId = String(subscription?.items?.data?.[0]?.price?.id || "").trim();
  if (!priceId) return "";
  return stripePlanFromPriceId(priceId);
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

function safeErrorMessage(error) {
  return error?.message || "Webhook handling failed.";
}

function logStartupEnvStatus() {
  const status = {
    STRIPE_SECRET_KEY: Boolean(process.env.STRIPE_SECRET_KEY),
    STRIPE_WEBHOOK_SECRET: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
  };
  console.log(`Stripe webhook env status ${JSON.stringify(status)}`);
}
