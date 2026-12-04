const { recordOperationalError, sanitizeMetadata } = require("./monitoring");
const {
  assertStripePriceLiveMode,
  assertStripeSecretKeyLiveMode,
  assertUniqueStripePlanPriceIds,
  configuredStripePlanPrices,
  stripeModeMismatchError,
  stripePlanFromPriceId,
  subscriptionBillingTerms
} = require("./stripe-plan-prices");
const {
  ACTIVE_SUBSCRIPTION_STATUSES,
  evaluateSubscriptionEntitlement,
  selectAuthoritativeSubscription: selectSubscriptionByPolicy,
  subscriptionStatus
} = require("./stripe-subscription-policy");

const MAX_WEBHOOK_BYTES = 1_000_000;
const WEBHOOK_PROCESSING_STALE_MS = 10 * 60_000;
const STRIPE_UPSTREAM_TIMEOUT_MS = 8_000;
const SUPABASE_UPSTREAM_TIMEOUT_MS = 5_000;
const SUBSCRIPTION_SYNC_EVENT_TYPES = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted"
]);
const INVOICE_SUBSCRIPTION_SYNC_EVENT_TYPES = new Set([
  "invoice.payment_succeeded",
  "invoice.payment_failed"
]);

let StripeConstructor = null;
let productionStripePriceValidationKey = "";
let productionStripePriceValidationPromise = null;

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
    if (!signature) {
      const error = new Error("Missing Stripe signature.");
      error.statusCode = 400;
      error.code = "STRIPE_WEBHOOK_SIGNATURE_MISSING";
      throw error;
    }
    event = getStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      getRequiredEnv("STRIPE_WEBHOOK_SECRET")
    );

    await assertProductionStripeWebhookLiveMode(event);

    claim = await claimStripeWebhookEvent(event);
    if (claim.duplicate) {
      if (claim.status === "processing") {
        res.setHeader("Retry-After", "10");
        sendJson(res, 503, {
          received: false,
          duplicate: true,
          retryable: true,
          status: claim.status,
          error: "STRIPE_WEBHOOK_PROCESSING_RETRY",
          message: "Webhook processing has not completed yet."
        });
        return;
      }
      sendJson(res, 200, {
        received: true,
        duplicate: true,
        status: claim.status
      });
      return;
    }

    let result = await handleStripeEvent(event);
    result = await markStripeWebhookEventComplete(event, result);
    sendJson(res, 200, {
      received: true,
      status: result.status,
      tracked: claim.tracked
    });
  } catch (error) {
    if (event?.id && claim?.tracked) {
      await markStripeWebhookEventFailed(event, error).catch(() => {});
    }
    await recordStripeWebhookFailure(req, event, error, claim).catch(() => {});
    const isSignatureError = String(error?.message || "").toLowerCase().includes("signature");
    sendJson(res, isSignatureError ? 400 : error.statusCode || 500, {
      received: false,
      error: isSignatureError ? "STRIPE_WEBHOOK_SIGNATURE_FAILED" : error.code || "STRIPE_WEBHOOK_FAILED",
      message: isSignatureError ? "Webhook signature verification failed." : "Webhook handling failed."
    });
  }
}

async function handleStripeEvent(event) {
  if (event.type === "checkout.session.completed") {
    return handleCheckoutSessionCompleted(event.data.object);
  }

  if (SUBSCRIPTION_SYNC_EVENT_TYPES.has(event.type)) {
    return handleSubscriptionEvent(event.data.object);
  }

  if (INVOICE_SUBSCRIPTION_SYNC_EVENT_TYPES.has(event.type)) {
    return handleInvoicePaymentEvent(event.data.object);
  }

  // Other signed Stripe events are tracked as skipped because app subscription access is derived
  // only from checkout, subscription, and invoice payment lifecycle events.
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

  return syncAuthoritativeSubscriptionState({
    userId,
    subscriptionId: cleanStripeId(session.subscription),
    customerId: cleanStripeId(session.customer),
    objectId: cleanStripeId(session.id),
    unresolvedReason: "checkout_session_subscription_unresolved"
  });
}

async function handleSubscriptionEvent(subscription) {
  const userId = cleanUserId(subscription.metadata?.supabase_user_id);
  return syncAuthoritativeSubscriptionState({
    userId,
    subscriptionId: cleanStripeId(subscription.id),
    customerId: cleanStripeId(subscription.customer),
    objectId: cleanStripeId(subscription.id),
    unresolvedReason: "subscription_unresolved"
  });
}

async function handleInvoicePaymentEvent(invoice) {
  const subscriptionId = subscriptionIdFromInvoice(invoice);
  if (!subscriptionId) {
    return skippedWebhookResult("invoice_missing_subscription", {
      objectId: cleanStripeId(invoice.id),
      customerId: cleanStripeId(invoice.customer)
    });
  }

  return syncAuthoritativeSubscriptionState({
    subscriptionId,
    customerId: cleanStripeId(invoice.customer),
    objectId: cleanStripeId(invoice.id),
    unresolvedReason: "invoice_subscription_unresolved"
  });
}

async function syncAuthoritativeSubscriptionState({ userId, subscriptionId, customerId, objectId, unresolvedReason }) {
  const context = { objectId, subscriptionId, customerId };
  if (userId && await accountDeletionPreventsBilling(userId)) return deletedAccountWebhookResult(context);
  // Treat webhook events as signed triggers, not mutable subscription snapshots.
  // Fetching current Stripe state keeps out-of-order deliveries from moving app access backwards.
  let seedSubscription;
  try {
    seedSubscription = await retrieveStripeSubscription(subscriptionId);
  } catch (error) {
    throw retryableSubscriptionResolutionError("subscription_retrieval_failed", {
      userId,
      objectId,
      subscriptionId,
      customerId
    }, error);
  }
  if (!seedSubscription) {
    throw retryableSubscriptionResolutionError(unresolvedReason || "subscription_unresolved", {
      userId,
      objectId,
      subscriptionId,
      customerId
    });
  }

  const resolvedCustomerId = cleanStripeId(customerId || seedSubscription.customer);
  let subscriptions;
  try {
    subscriptions = await listStripeSubscriptionsForCustomer(resolvedCustomerId, seedSubscription);
  } catch (error) {
    throw retryableSubscriptionResolutionError("customer_subscription_list_failed", {
      userId,
      objectId,
      subscriptionId,
      customerId: resolvedCustomerId
    }, error);
  }
  const selectedSubscription = selectSubscriptionByPolicy(subscriptions, planFromStripeSubscription);
  if (!selectedSubscription) {
    throw retryableSubscriptionResolutionError("customer_subscription_state_empty", {
      userId,
      objectId,
      subscriptionId,
      customerId: resolvedCustomerId
    });
  }

  const resolvedUserId = cleanUserId(userId || selectedSubscription.metadata?.supabase_user_id || seedSubscription.metadata?.supabase_user_id);
  const status = subscriptionStatus(selectedSubscription);
  const selectedPlan = planFromStripeSubscription(selectedSubscription);
  if (!resolvedUserId) {
    return skippedWebhookResult("authoritative_subscription_missing_user_or_plan", stripeObjectContext(selectedSubscription, {
      userId: resolvedUserId,
      objectId,
      customerId: resolvedCustomerId
    }));
  }

  if (resolvedUserId !== userId && await accountDeletionPreventsBilling(resolvedUserId)) {
    return deletedAccountWebhookResult(context);
  }
  const storedPlan = selectedPlan || "free";
  const decision = evaluateSubscriptionEntitlement(selectedSubscription, { plan: selectedPlan });
  const duplicateActiveSubscriptions = subscriptions.filter((item) => ACTIVE_SUBSCRIPTION_STATUSES.has(subscriptionStatus(item))).length > 1;
  const requiresReview = decision.requiresManualReview || duplicateActiveSubscriptions;
  let effectivePlan;
  try {
    effectivePlan = await upsertSubscriptionForUser(resolvedUserId, storedPlan, selectedSubscription, decision.accessPlan, requiresReview);
  } catch (error) {
    // Deletion can finish between our read and the atomic entitlement write.
    if (error.statusCode === 409 && await accountDeletionPreventsBilling(resolvedUserId)) {
      return deletedAccountWebhookResult(context);
    }
    throw error;
  }
  return {
    status: "succeeded",
    userId: resolvedUserId,
    plan: effectivePlan,
    ...stripeObjectContext(selectedSubscription, {
      userId: resolvedUserId,
      objectId,
      customerId: resolvedCustomerId
    }),
    metadata: {
      selectedSubscriptionStatus: status,
      selectedSubscriptionPlan: storedPlan,
      selectedSubscriptionId: cleanStripeId(selectedSubscription.id)
    }
  };
}

async function accountDeletionPreventsBilling(userId) {
  const rows = await supabaseServiceFetch(
    `account_deletion_requests?subject_id=eq.${encodeValue(userId)}&select=accepted_at,state&limit=1`
  );
  // Merely requesting deletion before password verification must not change access.
  return Boolean(rows?.[0]?.accepted_at || rows?.[0]?.state === "completed");
}

function deletedAccountWebhookResult(context) {
  // Never attach a deleted auth.users foreign key to the retained event receipt.
  return skippedWebhookResult("account_deletion_accepted", { objectId: context.objectId, subscriptionId: context.subscriptionId, customerId: context.customerId, userId: null });
}

async function upsertSubscriptionForUser(userId, plan, subscription, accessPlan, requiresReview) {
  // A null review flag preserves any reconciliation hold under the same row lock.
  // Only reconciliation, which reads refunds/disputes, may explicitly clear it.
  const terms = subscriptionBillingTerms(subscription);
  return supabaseServiceFetch("rpc/sync_stripe_subscription_entitlement_v3", {
    method: "POST",
    body: {
      target_user_id: userId,
      target_stripe_customer_id: asStripeId(subscription.customer),
      target_stripe_subscription_id: subscription.id,
      target_status: String(subscription.status || "").trim(),
      target_stored_plan: plan,
      target_access_plan: accessPlan,
      target_current_period_end: unixToIso(subscription.current_period_end || subscription.items?.data?.[0]?.current_period_end),
      target_billing_review_required: requiresReview ? true : null,
      target_billing_model: terms.billingModel,
      target_current_period_start: terms.currentPeriodStart
    }
  });
}

async function claimStripeWebhookEvent(event) {
  const eventId = cleanStripeId(event?.id);
  if (!eventId) {
    if (isProductionEnvironment()) {
      throw idempotencyUnavailableError("Stripe webhook event ID is missing.");
    }
    return { duplicate: false, status: "untracked", tracked: false };
  }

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
      if (isProductionEnvironment()) {
        throw idempotencyUnavailableError("Stripe webhook idempotency storage is unavailable.");
      }
      // Local/dev smoke tests may run before the operational table exists; production must not.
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
  if (!event?.id) return result;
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
  }).catch(async (error) => {
    if (error.statusCode === 409 && result.userId && await accountDeletionPreventsBilling(result.userId)) {
      result = deletedAccountWebhookResult(result);
      await markStripeWebhookEventComplete(event, result);
      return;
    }
    if (!isMissingOperationalTableError(error, "stripe_webhook_events")) throw error;
  });
  return result;
}

async function markStripeWebhookEventFailed(event, error) {
  if (!event?.id) return;
  const context = error?.stripeContext || {};
  await updateStripeWebhookEvent(event.id, {
    status: "failed",
    last_error_at: new Date().toISOString(),
    last_error_code: safeStripeText(error?.code || "STRIPE_WEBHOOK_FAILED"),
    last_error_message: safeStripeText(error?.message || "Webhook handling failed."),
    last_error_status_code: Number.isInteger(error?.statusCode) ? error.statusCode : null,
    ...(error?.retryable ? {
      user_id: nullableUserId(context.userId),
      stripe_object_id: cleanStripeId(context.objectId),
      stripe_subscription_id: cleanStripeId(context.subscriptionId),
      stripe_customer_id: cleanStripeId(context.customerId),
      metadata: sanitizeMetadata({
        retryable: true,
        retryReason: error.retryReason
      })
    } : {})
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
    objectId: cleanStripeId(fallback.objectId || object.id),
    subscriptionId: cleanStripeId(fallback.subscriptionId || object.subscription || object.id),
    customerId: cleanStripeId(fallback.customerId || object.customer)
  };
}

async function retrieveStripeSubscription(subscriptionId) {
  const cleanSubscriptionId = cleanStripeId(subscriptionId);
  if (!cleanSubscriptionId) return null;
  try {
    return await getStripeClient().subscriptions.retrieve(cleanSubscriptionId);
  } catch (error) {
    if (error?.statusCode === 404) return null;
    throw error;
  }
}

async function listStripeSubscriptionsForCustomer(customerId, seedSubscription) {
  const cleanCustomerId = cleanStripeId(customerId);
  const subscriptionsById = new Map();
  if (seedSubscription?.id) subscriptionsById.set(cleanStripeId(seedSubscription.id), seedSubscription);
  if (!cleanCustomerId) return [...subscriptionsById.values()];

  let startingAfter = "";
  do {
    const page = await getStripeClient().subscriptions.list({
      customer: cleanCustomerId,
      status: "all",
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {})
    });
    const pageSubscriptions = Array.isArray(page?.data) ? page.data : [];
    for (const subscription of pageSubscriptions) {
      const id = cleanStripeId(subscription?.id);
      if (id) subscriptionsById.set(id, subscription);
    }
    startingAfter = page?.has_more && pageSubscriptions.length
      ? cleanStripeId(pageSubscriptions[pageSubscriptions.length - 1].id)
      : "";
  } while (startingAfter);

  return [...subscriptionsById.values()];
}

function subscriptionIdFromInvoice(invoice = {}) {
  return cleanStripeId(invoice.subscription) ||
    cleanStripeId(invoice.parent?.subscription_details?.subscription) ||
    cleanStripeId(invoice.lines?.data?.find((line) => cleanStripeId(line.subscription))?.subscription) ||
    cleanStripeId(invoice.lines?.data?.find((line) => cleanStripeId(line.parent?.subscription_item_details?.subscription))?.parent?.subscription_item_details?.subscription);
}

function idempotencyUnavailableError(message) {
  const error = new Error(message);
  error.statusCode = 503;
  error.code = "STRIPE_WEBHOOK_IDEMPOTENCY_UNAVAILABLE";
  return error;
}

function retryableSubscriptionResolutionError(reason, context = {}, cause) {
  const error = new Error("Stripe subscription state could not be resolved yet.");
  error.statusCode = 503;
  error.code = "STRIPE_SUBSCRIPTION_RESOLUTION_RETRYABLE";
  error.retryable = true;
  error.retryReason = safeStripeText(reason || "subscription_unresolved");
  error.stripeContext = stripeObjectContext({}, context);
  if (cause) error.cause = cause;
  return error;
}

function isProductionEnvironment() {
  return String(process.env.NODE_ENV || "").trim().toLowerCase() === "production" ||
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}

async function assertProductionStripeWebhookLiveMode(event) {
  const { stripeSandboxPreviewOrigin, assertStripeSandboxPreviewIsolation } = require("./stripe-sandbox-preview");
  assertStripeSandboxPreviewIsolation(process.env);
  if (stripeSandboxPreviewOrigin(process.env)) {
    if (event?.livemode !== false || event?.data?.object?.livemode !== false) {
      throw stripeWebhookModeMismatchError("Only test-mode webhook events and objects are accepted in sandbox preview.", 400);
    }
    await assertProductionStripeConfigLiveMode();
    return;
  }
  if (!isProductionEnvironment()) return;

  if (event?.livemode !== true) {
    throw stripeWebhookModeMismatchError("Stripe test-mode webhook events are not accepted in production.", 400);
  }

  assertStripeObjectLiveMode(event?.data?.object);
  await assertProductionStripeConfigLiveMode();
}

async function assertProductionStripeConfigLiveMode() {
  if (!isProductionEnvironment()) return;

  assertStripeSecretKeyLiveMode(process.env);
  assertUniqueStripePlanPriceIds(process.env);

  const configuredPrices = configuredStripePlanPrices(process.env);
  const validationKey = configuredPrices
    .map((entry) => `${entry.plan}:${entry.priceId}`)
    .sort()
    .join("|");
  if (!validationKey) return;

  if (!productionStripePriceValidationPromise || productionStripePriceValidationKey !== validationKey) {
    productionStripePriceValidationKey = validationKey;
    productionStripePriceValidationPromise = validateConfiguredStripePricesLiveMode(configuredPrices)
      .catch((error) => {
        if (productionStripePriceValidationKey === validationKey) {
          productionStripePriceValidationKey = "";
          productionStripePriceValidationPromise = null;
        }
        throw error;
      });
  }

  await productionStripePriceValidationPromise;
}

async function validateConfiguredStripePricesLiveMode(configuredPrices) {
  const stripe = getStripeClient();
  await Promise.all(configuredPrices.map(async (entry) => {
    try {
      const price = await stripe.prices.retrieve(entry.priceId);
      assertStripePriceLiveMode(price, process.env);
    } catch (error) {
      if (error?.code === "STRIPE_MODE_MISMATCH") throw error;
      throw stripeModeMismatchError("Stripe live price IDs are required in production.");
    }
  }));
}

function assertStripeObjectLiveMode(object) {
  const livemode = object && typeof object === "object" ? object.livemode : undefined;
  if (livemode === undefined || livemode === null) return;
  if (livemode === true) return;
  throw stripeWebhookModeMismatchError("Stripe test-mode webhook objects are not accepted in production.", 400);
}

function stripeWebhookModeMismatchError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = "STRIPE_WEBHOOK_MODE_MISMATCH";
  return error;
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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SUPABASE_UPSTREAM_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal
    });
  } catch (cause) {
    if (cause?.name !== "AbortError") throw cause;
    const error = new Error("Stripe webhook storage timed out.");
    error.statusCode = 503;
    error.code = "STRIPE_WEBHOOK_STORAGE_TIMEOUT";
    error.retryable = true;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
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
  return new Stripe(getRequiredEnv("STRIPE_SECRET_KEY"), {
    timeout: STRIPE_UPSTREAM_TIMEOUT_MS,
    maxNetworkRetries: 1
  });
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
