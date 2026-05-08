const { recordOperationalError, sanitizeMetadata } = require("./monitoring");

const MAX_WEBHOOK_BYTES = 1_000_000;
const WEBHOOK_PROCESSING_STALE_MS = 10 * 60_000;
const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);
const KNOWN_PLANS = new Set(["starter", "plus", "pro", "beta_pro"]);
const PLAN_PRICE_ENV = {
  starter: ["STRIPE_STARTER_PRICE_ID"],
  plus: ["STRIPE_PLUS_PRICE_ID", "STRIPE_PRO_PRICE_ID"],
  pro: ["STRIPE_PRO_PLAN_PRICE_ID", "STRIPE_SPRINT_PRICE_ID"]
};

let StripeConstructor = null;

async function handleStripeWebhook(req, res) {
  let event = null;
  let claim = null;

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers["stripe-signature"];
    event = getStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      getRequiredEnv("STRIPE_WEBHOOK_SECRET")
    );

    claim = await claimStripeWebhookEvent(event);
    if (claim.duplicate) {
      sendJson(res, 200, {
        received: true,
        duplicate: true,
        status: claim.status
      });
      return;
    }

    const result = await handleStripeEvent(event);
    await markStripeWebhookEventComplete(event, result);
    sendJson(res, 200, {
      received: true,
      status: result.status,
      tracked: claim.tracked
    });
  } catch (error) {
    if (event?.id) {
      await markStripeWebhookEventFailed(event, error).catch(() => {});
    }
    await recordStripeWebhookFailure(req, event, error, claim).catch(() => {});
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
    return handleCheckoutSessionCompleted(event.data.object);
  }

  if ([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted"
  ].includes(event.type)) {
    return handleSubscriptionEvent(event.data.object);
  }

  return {
    status: "skipped",
    skipReason: "unsupported_event_type",
    metadata: {
      eventType: event.type
    }
  };
}

async function handleCheckoutSessionCompleted(session) {
  const userId = cleanUserId(session.metadata?.supabase_user_id || session.client_reference_id);
  if (!userId || !session.subscription) {
    return skippedWebhookResult("checkout_session_missing_user_or_subscription", {
      objectId: cleanStripeId(session.id),
      customerId: cleanStripeId(session.customer),
      subscriptionId: cleanStripeId(session.subscription)
    });
  }

  const subscription = await getStripeClient().subscriptions.retrieve(session.subscription);
  const plan = planFromStripeSubscription(subscription) ||
    normalizePlan(session.metadata?.rolesift_plan || session.metadata?.["role" + "check_plan"]);
  if (!plan) {
    return skippedWebhookResult("checkout_session_missing_plan", stripeObjectContext(subscription, { userId }));
  }
  await upsertSubscriptionForUser(userId, plan, subscription);
  return {
    status: "succeeded",
    userId,
    plan,
    ...stripeObjectContext(subscription, { userId })
  };
}

async function handleSubscriptionEvent(subscription) {
  const userId = cleanUserId(subscription.metadata?.supabase_user_id);
  const plan = planFromStripeSubscription(subscription) ||
    normalizePlan(subscription.metadata?.rolesift_plan || subscription.metadata?.["role" + "check_plan"]);
  if (!userId || !plan) {
    return skippedWebhookResult("subscription_missing_user_or_plan", stripeObjectContext(subscription, { userId }));
  }
  await upsertSubscriptionForUser(userId, plan, subscription);
  return {
    status: "succeeded",
    userId,
    plan,
    ...stripeObjectContext(subscription, { userId })
  };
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

async function claimStripeWebhookEvent(event) {
  const eventId = cleanStripeId(event?.id);
  if (!eventId) return { duplicate: false, status: "untracked", tracked: false };

  const payload = stripeWebhookEventPayload(event, {
    status: "processing",
    attempts: 1,
    processing_started_at: new Date().toISOString()
  });

  try {
    await supabaseServiceFetch("stripe_webhook_events", {
      method: "POST",
      prefer: "return=representation",
      body: payload
    });
    return { duplicate: false, status: "processing", tracked: true };
  } catch (error) {
    if (error.statusCode === 409) {
      return claimExistingStripeWebhookEvent(event);
    }
    if (isMissingOperationalTableError(error, "stripe_webhook_events")) {
      await recordOperationalError({
        source: "api/stripe-webhook",
        eventType: "stripe_webhook_idempotency_unavailable",
        severity: "error",
        statusCode: error.statusCode,
        errorCode: "STRIPE_WEBHOOK_IDEMPOTENCY_UNAVAILABLE",
        message: "Stripe webhook idempotency storage is unavailable.",
        metadata: {
          stripeEventId: eventId,
          stripeEventType: safeStripeText(event.type),
          reason: "missing_table_or_schema_cache"
        }
      }).catch(() => {});
      return { duplicate: false, status: "untracked", tracked: false };
    }
    throw error;
  }
}

async function claimExistingStripeWebhookEvent(event) {
  const existing = await getStripeWebhookEvent(event.id);
  if (!existing) return { duplicate: false, status: "processing", tracked: false };
  if (existing.status === "succeeded" || existing.status === "skipped") {
    return { duplicate: true, status: existing.status, tracked: true };
  }
  if (existing.status === "processing" && !isProcessingStale(existing.processing_started_at || existing.received_at)) {
    return { duplicate: true, status: "processing", tracked: true };
  }

  await updateStripeWebhookEvent(event.id, {
    status: "processing",
    attempts: Math.max(1, Number(existing.attempts || 1)) + 1,
    processing_started_at: new Date().toISOString(),
    last_error_code: null,
    last_error_message: null,
    last_error_status_code: null
  });
  return { duplicate: false, status: "processing", tracked: true };
}

async function getStripeWebhookEvent(eventId) {
  const rows = await supabaseServiceFetch(
    `stripe_webhook_events?stripe_event_id=eq.${encodeValue(cleanStripeId(eventId))}&select=*&limit=1`
  );
  return rows[0] || null;
}

async function markStripeWebhookEventComplete(event, result = {}) {
  if (!event?.id) return;
  const status = result.status === "skipped" ? "skipped" : "succeeded";
  await updateStripeWebhookEvent(event.id, {
    status,
    processed_at: new Date().toISOString(),
    user_id: nullableUserId(result.userId),
    stripe_object_id: cleanStripeId(result.objectId),
    stripe_subscription_id: cleanStripeId(result.subscriptionId),
    stripe_customer_id: cleanStripeId(result.customerId),
    metadata: sanitizeMetadata({
      plan: result.plan,
      skipReason: result.skipReason,
      ...result.metadata
    })
  }).catch((error) => {
    if (!isMissingOperationalTableError(error, "stripe_webhook_events")) throw error;
  });
}

async function markStripeWebhookEventFailed(event, error) {
  if (!event?.id) return;
  await updateStripeWebhookEvent(event.id, {
    status: "failed",
    last_error_at: new Date().toISOString(),
    last_error_code: safeStripeText(error?.code || "STRIPE_WEBHOOK_FAILED"),
    last_error_message: safeStripeText(error?.message || "Webhook handling failed."),
    last_error_status_code: Number.isInteger(error?.statusCode) ? error.statusCode : null
  });
}

async function updateStripeWebhookEvent(eventId, patch) {
  return supabaseServiceFetch(`stripe_webhook_events?stripe_event_id=eq.${encodeValue(cleanStripeId(eventId))}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: patch
  });
}

function stripeWebhookEventPayload(event, extra = {}) {
  const object = event?.data?.object || {};
  return {
    stripe_event_id: cleanStripeId(event.id),
    event_type: safeStripeText(event.type),
    api_version: safeStripeText(event.api_version),
    livemode: Boolean(event.livemode),
    stripe_object_id: cleanStripeId(object.id),
    stripe_subscription_id: cleanStripeId(object.subscription || object.id),
    stripe_customer_id: cleanStripeId(object.customer),
    metadata: sanitizeMetadata({
      objectType: object.object,
      pendingWebhooks: event.pending_webhooks,
      requestId: event.request?.id,
      requestIdempotencyKeyPresent: Boolean(event.request?.idempotency_key)
    }),
    ...extra
  };
}

function skippedWebhookResult(skipReason, context = {}) {
  return {
    status: "skipped",
    skipReason,
    ...context
  };
}

function stripeObjectContext(object = {}, fallback = {}) {
  return {
    userId: cleanUserId(fallback.userId || object.metadata?.supabase_user_id),
    objectId: cleanStripeId(object.id),
    subscriptionId: cleanStripeId(object.subscription || object.id),
    customerId: cleanStripeId(object.customer)
  };
}

async function recordStripeWebhookFailure(req, event, error, claim) {
  const isSignatureError = String(error?.message || "").toLowerCase().includes("signature");
  await recordOperationalError({
    source: "api/stripe-webhook",
    eventType: "stripe_webhook_failure",
    severity: isSignatureError ? "warning" : "error",
    requestId: requestIdFromHeaders(req),
    statusCode: isSignatureError ? 400 : error.statusCode || 500,
    errorCode: isSignatureError ? "STRIPE_WEBHOOK_SIGNATURE_FAILED" : error.code || "STRIPE_WEBHOOK_FAILED",
    errorCategory: isSignatureError ? "stripe_signature" : "stripe_webhook",
    message: isSignatureError ? "Webhook signature verification failed." : "Webhook handling failed.",
    path: req.url,
    method: req.method,
    metadata: {
      stripeEventId: event?.id,
      stripeEventType: event?.type,
      claimStatus: claim?.status,
      claimTracked: claim?.tracked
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

function encodeValue(value) {
  return encodeURIComponent(String(value || ""));
}

function cleanStripeId(value) {
  return safeStripeText(typeof value === "string" ? value : value?.id || "");
}

function safeStripeText(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_.:/-]/g, "")
    .slice(0, 160);
}

function nullableUserId(value) {
  const userId = cleanUserId(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)
    ? userId
    : null;
}

function isProcessingStale(value) {
  const timestamp = new Date(value || 0).getTime();
  if (!Number.isFinite(timestamp) || timestamp <= 0) return true;
  return Date.now() - timestamp > WEBHOOK_PROCESSING_STALE_MS;
}

function isMissingOperationalTableError(error, tableName) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    error?.statusCode === 406 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache") ||
    message.includes(String(tableName || "").toLowerCase());
}

function requestIdFromHeaders(req) {
  return String(req?.headers?.["x-rolesift-request-id"] || req?.headers?.["x-request-id"] || "")
    .replace(/[^a-zA-Z0-9_.:-]/g, "")
    .slice(0, 120);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleStripeWebhook };
