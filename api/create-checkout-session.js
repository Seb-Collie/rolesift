const crypto = require("node:crypto");
const { getAuthenticatedUser, getUserPlan, normalizePlan } = require("./scan-access");
const { buildSiteUrl, getConfiguredAppBaseUrl, isLocalUrl } = require("./base-url");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const {
  paidCheckoutDisabledMessage,
  isPaidCheckoutEnabled
} = require("./paid-checkout-config");
const {
  STRIPE_PLAN_NAMES,
  STRIPE_PLAN_ORDER,
  assertStripePriceLiveMode,
  assertStripeSecretKeyLiveMode,
  getCheckoutPriceId,
  NEW_PRO_PRICE_DETAILS,
  isStripeLiveModeExpected,
  normalizeStripePlanKey
} = require("./stripe-plan-prices");
const { getAcquisitionConfig } = require("./acquisition-config");
const { isAccountDeletionAccepted } = require("./account-deletion");

const MAX_BODY_BYTES = 10_000;
const CHECKOUT_SESSION_EXPIRES_AFTER_SECONDS = 30 * 60;
const CHECKOUT_EXPIRY_TRANSPORT_MARGIN_SECONDS = 60;
const CHECKOUT_IDEMPOTENCY_WINDOW_MS = CHECKOUT_SESSION_EXPIRES_AFTER_SECONDS * 1000;
const EXPECTED_STRIPE_PLAN_PRICE_DETAILS = Object.freeze({ pro: NEW_PRO_PRICE_DETAILS });
const FORBIDDEN_CLIENT_BILLING_FIELDS = new Set([
  "price",
  "priceid",
  "customer",
  "customerid",
  "stripecustomerid",
  "subscription",
  "subscriptionid",
  "stripesubscriptionid",
  "status",
  "subscriptionstatus",
  "planstatus",
  "credit",
  "credits",
  "scancredits",
  "creditallowance",
  "creditsremaining",
  "returnurl",
  "successurl",
  "cancelurl",
  "url"
]);
const ACTIVE_STRIPE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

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
    rejectClientSuppliedBillingFields(payload);
    const plan = validatePlan(payload.plan);
    if (plan !== "pro") throw checkoutPlanError("INVALID_PLAN", "Only Pro is available for new subscriptions.", 400, "", plan);
    if (!isCheckoutEnabled()) {
      const error = new Error(paidCheckoutDisabledMessage());
      error.statusCode = 403;
      error.code = "CHECKOUT_DISABLED_FOR_LIMITED_ACCESS";
      throw error;
    }
    await assertAccountDeletionAllowsCheckout(user.id);
    const currentPlan = await getUserPlan(user, user.accessToken);
    assertPlanCanCheckout(currentPlan, plan);
    const priceId = getPlanPriceId(plan);
    const storedSubscription = await readStoredStripeSubscriptionRow(user.id, {
      required: isStripeLiveModeExpected()
    });
    const stripe = getStripeClient();
    await assertStripePriceMode(stripe, priceId, plan);
    const customerIds = await resolveStripeCustomerIdsForUser(stripe, user, storedSubscription);
    if (!customerIds.length) {
      await assertAccountDeletionAllowsCheckout(user.id);
      // Idempotent creation can recover a customer before Stripe search indexes it.
      // Check that customer's subscriptions and pending checkout on every retry.
      customerIds.push(await createStripeCustomerForCheckout(stripe, user));
    }
    await assertNoExistingActiveStripeSubscriptions(stripe, customerIds);
    const openSession = await findOpenCheckoutSession(stripe, {
      customerIds,
      userId: user.id,
      plan,
      priceId
    });
    if (openSession?.url) {
      await assertAccountDeletionAllowsCheckout(user.id);
      sendJson(res, 200, {
        ok: true,
        url: openSession.url,
        sessionId: openSession.id,
        plan,
        planName: STRIPE_PLAN_NAMES[plan],
        currentPlan: normalizeCheckoutPlan(currentPlan),
        reused: true
      });
      return;
    }

    const checkoutTime = Date.now();
    // Stripe requires identical parameters for a reused idempotency key. Keep
    // expiry stable within its bucket, with a margin above Stripe's 30-minute
    // minimum so a request near the bucket boundary survives network latency.
    const bucketEnd = (Math.floor(checkoutTime / CHECKOUT_IDEMPOTENCY_WINDOW_MS) + 1) * CHECKOUT_IDEMPOTENCY_WINDOW_MS;
    const checkoutParams = {
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: user.id,
      expires_at: Math.floor(bucketEnd / 1000) + CHECKOUT_SESSION_EXPIRES_AFTER_SECONDS + CHECKOUT_EXPIRY_TRANSPORT_MARGIN_SECONDS,
      success_url: buildCheckoutReturnUrl(req, "success"),
      cancel_url: buildCheckoutReturnUrl(req, "cancelled"),
      metadata: {
        supabase_user_id: user.id,
        rolesift_plan: plan,
        stripe_price_id: priceId
      },
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          rolesift_plan: plan,
          stripe_price_id: priceId
        }
      }
    };
    const customerId = customerIds[0];
    checkoutParams.customer = customerId;

    await assertAccountDeletionAllowsCheckout(user.id);
    const session = await stripe.checkout.sessions.create(checkoutParams, {
      idempotencyKey: buildCheckoutIdempotencyKey(user.id, plan, customerId, priceId, checkoutTime)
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

async function assertAccountDeletionAllowsCheckout(userId) {
  if (!(await isAccountDeletionAccepted(userId))) return;
  const error = new Error("Account deletion is in progress, so new purchases are blocked.");
  error.statusCode = 409;
  error.code = "ACCOUNT_DELETION_IN_PROGRESS";
  throw error;
}

function isCheckoutEnabled() {
  const acquisition = getAcquisitionConfig();
  return acquisition.valid && acquisition.paidCheckoutEnabled && isPaidCheckoutEnabled();
}

function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    const error = new Error("STRIPE_SECRET_KEY is not configured.");
    error.statusCode = 503;
    error.code = "STRIPE_NOT_CONFIGURED";
    throw error;
  }
  assertStripeSecretKeyLiveMode();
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
  const override = status === "success"
    ? getConfiguredReturnUrl("ROLESIFT_CHECKOUT_SUCCESS_URL", "ROLE" + "CHECK_CHECKOUT_SUCCESS_URL", "STRIPE_SUCCESS_URL")
    : getConfiguredReturnUrl("ROLESIFT_CHECKOUT_CANCEL_URL", "ROLE" + "CHECK_CHECKOUT_CANCEL_URL", "STRIPE_CANCEL_URL");
  return buildTrustedStripeReturnUrl(req, `/site/pricing.html?checkout=${cleanStatus}`, override);
}

function buildTrustedStripeReturnUrl(req, sitePath, override = "") {
  const liveModeExpected = isStripeLiveModeExpected();
  const configuredBase = liveModeExpected ? getConfiguredAppBaseUrl() : "";
  if (liveModeExpected && (!configuredBase || isLocalUrl(configuredBase))) {
    throw stripeReturnUrlError();
  }

  const fallbackUrl = buildSiteUrl(req, sitePath);
  const candidate = override && !(isLocalUrl(override) && !isLocalUrl(fallbackUrl))
    ? override
    : fallbackUrl;
  if (!liveModeExpected) return candidate;

  try {
    const candidateUrl = new URL(candidate);
    const baseUrl = new URL(configuredBase);
    if (baseUrl.protocol !== "https:" || candidateUrl.protocol !== "https:") {
      throw stripeReturnUrlError();
    }
    if (candidateUrl.origin !== baseUrl.origin) {
      throw stripeReturnUrlError();
    }
    return candidateUrl.toString();
  } catch (error) {
    if (error?.code === "STRIPE_RETURN_URL_UNTRUSTED") throw error;
    throw stripeReturnUrlError();
  }
}

function stripeReturnUrlError() {
  const error = new Error("Stripe return URLs must use the configured production app origin.");
  error.statusCode = 503;
  error.code = "STRIPE_RETURN_URL_UNTRUSTED";
  return error;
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
  return getCheckoutPriceId(plan);
}

async function assertStripePriceMode(stripe, priceId, plan) {
  if (!stripe?.prices?.retrieve) {
    throw stripeModeVerificationError();
  }
  let price = null;
  try {
    price = await stripe.prices.retrieve(priceId);
  } catch {
    throw stripeModeVerificationError();
  }
  assertStripePriceLiveMode(price);
  assertStripePriceMatchesPlan(price, priceId, plan);
}

function stripeModeVerificationError() {
  const error = new Error("Stripe live price IDs are required in production.");
  error.statusCode = 503;
  error.code = "STRIPE_MODE_MISMATCH";
  return error;
}

function buildCheckoutIdempotencyKey(userId, plan, customerId = "", priceId = getPlanPriceId(plan), now = Date.now()) {
  const bucket = Math.floor(now / CHECKOUT_IDEMPOTENCY_WINDOW_MS);
  const normalizedPlan = validatePlan(plan);
  const digest = crypto
    .createHash("sha256")
    .update([
      "rolesift_checkout_v2",
      cleanStripeId(priceId),
      String(userId || ""),
      normalizedPlan,
      String(customerId || "new"),
      String(bucket)
    ].join(":"))
    .digest("hex");
  return `rolesift_checkout_v2_${normalizedPlan}_${bucket}_${digest}`.slice(0, 255);
}

function buildCustomerIdempotencyKey(userId) {
  const digest = crypto
    .createHash("sha256")
    .update(["rolesift_customer_v1", String(userId || "")].join(":"))
    .digest("hex");
  return `rolesift_customer_v1_${digest}`.slice(0, 255);
}

async function resolveStripeCustomerIdsForUser(stripe, user, storedSubscription) {
  const storedCustomerRaw = String(storedSubscription?.stripe_customer_id || "").trim();
  const storedCustomerId = cleanStripeCustomerId(storedCustomerRaw);
  if (storedCustomerRaw && !storedCustomerId) {
    throw stripeCustomerLookupError("Stored Stripe customer ID is invalid.");
  }
  const ids = [];
  if (storedCustomerId) ids.push(storedCustomerId);

  for (const customerId of await findStripeCustomersForUser(stripe, user.id)) {
    if (!ids.includes(customerId)) ids.push(customerId);
  }

  return ids;
}

async function createStripeCustomerForCheckout(stripe, user) {
  if (!stripe?.customers?.create) {
    throw stripeCustomerLookupError("Stripe customer creation is unavailable.");
  }

  const customerParams = {
    metadata: {
      supabase_user_id: user.id
    }
  };
  if (user.email) customerParams.email = user.email;

  let customer = null;
  try {
    customer = await stripe.customers.create(customerParams, {
      idempotencyKey: buildCustomerIdempotencyKey(user.id)
    });
  } catch {
    throw stripeCustomerLookupError("Could not create Stripe customer.");
  }

  const customerId = cleanStripeCustomerId(customer?.id);
  if (!customerId) {
    throw stripeCustomerLookupError("Stripe customer creation returned an invalid customer.");
  }
  return customerId;
}

async function findStripeCustomersForUser(stripe, userId) {
  if (!stripe?.customers?.search) {
    if (isStripeLiveModeExpected()) {
      throw stripeCustomerLookupError("Could not verify existing Stripe customers.");
    }
    return [];
  }
  const safeUserId = cleanStripeSearchLiteral(userId);
  if (!safeUserId) return [];
  try {
    const ids = [];
    let page = null;
    do {
      page = await stripe.customers.search({
        query: `metadata['supabase_user_id']:'${safeUserId}'`,
        limit: 100,
        ...(page?.has_more && page?.next_page ? { page: page.next_page } : {})
      });
      const customers = Array.isArray(page?.data) ? page.data : [];
      for (const customer of customers) {
        const id = cleanStripeCustomerId(customer?.id);
        if (id && customer.deleted !== true && !ids.includes(id)) ids.push(id);
      }
    } while (page?.has_more && page?.next_page);
    return ids;
  } catch {
    if (isStripeLiveModeExpected()) {
      throw stripeCustomerLookupError("Could not verify existing Stripe customers.");
    }
    return [];
  }
}

async function findOpenCheckoutSession(stripe, { customerIds, userId, plan, priceId }) {
  const ids = Array.isArray(customerIds) ? customerIds.filter(Boolean) : [];
  if (!ids.length) return null;
  if (!stripe?.checkout?.sessions?.list) {
    if (isStripeLiveModeExpected()) {
      throw checkoutStateError("STRIPE_CHECKOUT_LOCK_UNAVAILABLE", "Could not verify pending Stripe Checkout sessions.", 503);
    }
    return null;
  }

  for (const customerId of ids) {
    let startingAfter = "";
    do {
      let page = null;
      try {
        page = await stripe.checkout.sessions.list({
          customer: customerId,
          status: "open",
          limit: 100,
          expand: ["data.line_items"],
          ...(startingAfter ? { starting_after: startingAfter } : {})
        });
      } catch {
        if (isStripeLiveModeExpected()) {
          throw checkoutStateError("STRIPE_CHECKOUT_LOCK_UNAVAILABLE", "Could not verify pending Stripe Checkout sessions.", 503);
        }
        return null;
      }
      const sessions = Array.isArray(page?.data) ? page.data : [];
      const session = sessions.find((item) => isMatchingOpenCheckoutSession(item, userId, plan, priceId));
      if (session) return session;
      startingAfter = page?.has_more && sessions.length
        ? cleanStripeId(sessions[sessions.length - 1].id)
        : "";
    } while (startingAfter);
  }

  return null;
}

function isMatchingOpenCheckoutSession(session, userId, plan, priceId) {
  if (!session?.url || cleanStripeId(session.id) === "") return false;
  if (String(session.status || "").trim().toLowerCase() !== "open") return false;
  if (String(session.mode || "subscription").trim().toLowerCase() !== "subscription") return false;
  if (String(session.client_reference_id || "").trim() !== String(userId || "").trim()) return false;
  if (normalizeStripePlanKey(session.metadata?.rolesift_plan) !== validatePlan(plan)) return false;
  const sessionPriceId = cleanStripeId(
    session.line_items?.data?.[0]?.price?.id ||
    session.metadata?.stripe_price_id ||
    session.metadata?.price_id
  );
  return Boolean(sessionPriceId) && sessionPriceId === cleanStripeId(priceId);
}

async function assertNoExistingActiveStripeSubscriptions(stripe, customerIds) {
  const ids = Array.isArray(customerIds) ? customerIds.filter(Boolean) : [];
  if (!ids.length) return;
  if (!stripe?.subscriptions?.list) {
    throw checkoutStateError("STRIPE_SUBSCRIPTION_LOOKUP_UNAVAILABLE", "Could not verify existing Stripe subscription state.", 503);
  }

  for (const customerId of ids) {
    let startingAfter = "";
    do {
      const page = await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {})
      });
      const subscriptions = Array.isArray(page?.data) ? page.data : [];
      const active = subscriptions.find((subscription) => {
        const status = String(subscription?.status || "").trim().toLowerCase();
        return cleanStripeId(subscription?.id) && ACTIVE_STRIPE_SUBSCRIPTION_STATUSES.has(status);
      });
      if (active) {
        throw checkoutStateError("ACTIVE_STRIPE_SUBSCRIPTION_EXISTS", "Manage your existing Stripe subscription instead of starting a new checkout.", 409);
      }
      startingAfter = page?.has_more && subscriptions.length
        ? cleanStripeId(subscriptions[subscriptions.length - 1].id)
        : "";
    } while (startingAfter);
  }
}

function checkoutStateError(code, message, statusCode) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

async function readStoredStripeSubscriptionRow(userId, options = {}) {
  const required = Boolean(options.required);
  const config = getSupabaseServiceConfig();
  if (!config.configured) {
    if (required) throw stripeCustomerLookupError(config.message);
    return null;
  }

  try {
    const response = await fetch(`${config.baseUrl}/rest/v1/subscriptions?user_id=eq.${encodeURIComponent(String(userId))}&select=stripe_customer_id,stripe_subscription_id,status,plan,current_period_end,updated_at,created_at&order=updated_at.desc,created_at.desc&limit=1`, {
      method: "GET",
      headers: {
        "apikey": config.serviceRoleKey,
        "Authorization": `Bearer ${config.serviceRoleKey}`,
        "Accept": "application/json"
      }
    });
    const text = await response.text();
    const data = text ? parseJson(text) : null;
    if (!response.ok) {
      if (isMissingTableResponse(response.status, data) && !required) return null;
      throw stripeCustomerLookupError(safeDatabaseError(data, response.status));
    }
    return Array.isArray(data) ? data[0] || null : null;
  } catch (error) {
    if (error?.code === "STRIPE_CUSTOMER_LOOKUP_UNAVAILABLE") throw error;
    throw stripeCustomerLookupError("Could not read Stripe customer state.");
  }
}

function getSupabaseServiceConfig() {
  const rawBaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!rawBaseUrl || !serviceRoleKey) {
    return {
      configured: false,
      message: "Supabase service role is not configured for Stripe customer lookup."
    };
  }
  return {
    configured: true,
    baseUrl: rawBaseUrl,
    serviceRoleKey
  };
}

function stripeCustomerLookupError(message) {
  const error = new Error(message || "Could not read Stripe customer state.");
  error.statusCode = 503;
  error.code = "STRIPE_CUSTOMER_LOOKUP_UNAVAILABLE";
  return error;
}

function safeDatabaseError(data, status) {
  if (!data || typeof data !== "object") return `Supabase request failed with HTTP ${status}.`;
  return data.message || data.hint || `Supabase request failed with HTTP ${status}.`;
}

function isMissingTableResponse(status, data) {
  const message = String(data?.message || data?.hint || "").toLowerCase();
  return status === 404 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache");
}

function cleanStripeId(value) {
  return String(value || "").trim().slice(0, 255);
}

function cleanStripeCustomerId(value) {
  const id = cleanStripeId(value);
  return /^cus_[A-Za-z0-9_]+$/.test(id) ? id : "";
}

function cleanStripeSearchLiteral(value) {
  return String(value || "").trim().replace(/['\\]/g, "").slice(0, 120);
}

function assertStripePriceMatchesPlan(price, priceId, plan) {
  const expected = EXPECTED_STRIPE_PLAN_PRICE_DETAILS[validatePlan(plan)];
  if (!expected) throw stripePricePlanMismatchError();

  const pricePlan = normalizeStripePlanKey(price?.metadata?.rolesift_plan || price?.metadata?.plan);
  if (pricePlan && pricePlan !== plan) {
    throw stripePricePlanMismatchError();
  }
  const lookupKey = String(price?.lookup_key || "").trim().toLowerCase();
  if (lookupKey && !lookupKey.includes(plan)) {
    throw stripePricePlanMismatchError();
  }
  if (cleanStripeId(price?.id) !== cleanStripeId(priceId)) {
    throw stripePricePlanMismatchError();
  }
  if (price?.active === false) {
    throw stripePricePlanMismatchError();
  }
  if (String(price?.currency || "").trim().toLowerCase() !== expected.currency) {
    throw stripePricePlanMismatchError();
  }
  if (Number(price?.unit_amount) !== expected.unitAmount) {
    throw stripePricePlanMismatchError();
  }
  if (Number(price?.recurring?.interval_count ?? 1) !== expected.intervalCount ||
      String(price?.recurring?.interval || "").trim().toLowerCase() !== expected.interval) {
    throw stripePricePlanMismatchError();
  }
}

function stripePricePlanMismatchError() {
  const error = new Error("Stripe price configuration does not match the requested RoleSift plan.");
  error.statusCode = 503;
  error.code = "STRIPE_PRICE_PLAN_MISMATCH";
  return error;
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
    error.code = "INVALID_PLAN";
    throw error;
  }
  return plan;
}

function rejectClientSuppliedBillingFields(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
  const blockedField = Object.keys(payload).find((key) => FORBIDDEN_CLIENT_BILLING_FIELDS.has(normalizeBillingFieldName(key)));
  if (!blockedField) return;

  const error = new Error(`${blockedField} is managed by the server and cannot be submitted by the client.`);
  error.statusCode = 400;
  error.code = "CLIENT_BILLING_FIELD_FORBIDDEN";
  throw error;
}

function normalizeBillingFieldName(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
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

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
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

module.exports = {
  handleCreateCheckoutSession,
  buildCheckoutIdempotencyKey,
  cleanStripeId,
  cleanStripeCustomerId,
  findOpenCheckoutSession,
  findStripeCustomersForUser,
  buildTrustedStripeReturnUrl,
  getStripeClient,
  isCheckoutEnabled,
  parseJsonBody,
  readRequestBody,
  readStoredStripeSubscriptionRow,
  rejectClientSuppliedBillingFields
};
