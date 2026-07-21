const crypto = require("node:crypto");

const { getSupabasePublicConfig } = require("./supabase-auth");
const { recordOperationalError } = require("./monitoring");

const DATABASE_TIMEOUT_MS = 5_000;
const STRIPE_TIMEOUT_MS = 12_000;
const MAX_AUTOMATIC_ATTEMPTS = 5;
const ACTIVE_DELETION_STATES = new Set([
  "reauthentication_verified",
  "billing_closure_pending",
  "billing_closure_completed",
  "database_deletion_pending",
  "auth_deletion_pending",
  "retryable_failure",
  "manual_review_required"
]);

async function createAccountDeletionRequest(userId, stripeCustomerId = null, options = {}) {
  const store = options.store || createDeletionStore();
  return store.request(userId, stripeCustomerId);
}

async function markAccountDeletionReauthenticated(requestId, userId, options = {}) {
  const store = options.store || createDeletionStore();
  return store.markReauthenticated(requestId, userId);
}

async function processAccountDeletion(requestId, options = {}) {
  const store = options.store || createDeletionStore();
  const monitor = options.monitor || recordOperationalError;
  const workerId = cleanWorkerId(options.workerId) || `delete-${crypto.randomUUID()}`;
  let request = await store.claim(requestId, workerId);
  if (!request) return publicDeletionStatus(await store.inspect(requestId), { busy: true });

  try {
    while (request && request.state !== "completed") {
      if (request.state === "billing_closure_pending") {
        await closeStripeBilling(request, {
          stripeClient: options.stripeClient,
          closeBilling: options.closeBilling
        });
        request = await store.advance(request.id, workerId, "billing_closure_pending", "billing_closure_completed");
        continue;
      }
      if (request.state === "billing_closure_completed") {
        request = await store.advance(request.id, workerId, "billing_closure_completed", "database_deletion_pending");
        continue;
      }
      if (request.state === "database_deletion_pending") {
        request = await store.prepareAuthDeletion(request.id, workerId);
        continue;
      }
      if (request.state === "auth_deletion_pending") {
        request = await store.finalizeAuthDeletion(request.id, workerId);
        continue;
      }
      return publicDeletionStatus(request);
    }
    return publicDeletionStatus(request);
  } catch (error) {
    const manualReview = Number(request?.attempt_count || 0) >= MAX_AUTOMATIC_ATTEMPTS || !isRetryableDeletionError(error);
    let failed = request;
    try {
      failed = await store.fail(
        request.id,
        workerId,
        safeErrorCode(error),
        safeStoredErrorMessage(error),
        manualReview
      );
    } catch (stateError) {
      await monitorDeletionFailure(monitor, request, stateError, true);
      throw stateError;
    }
    await monitorDeletionFailure(monitor, failed, error, manualReview);
    return publicDeletionStatus(failed);
  }
}

async function inspectAccountDeletion(requestId, options = {}) {
  const store = options.store || createDeletionStore();
  return store.inspect(requestId);
}

async function isAccountDeletionAccepted(userId, options = {}) {
  const store = options.store || createDeletionStore();
  const request = await store.inspectByUser(userId);
  return Boolean(request && ACTIVE_DELETION_STATES.has(request.state));
}

async function closeStripeBilling(request, options = {}) {
  if (typeof options.closeBilling === "function") {
    await options.closeBilling(request);
    return;
  }
  const customerId = cleanStripeCustomerId(request?.stripe_customer_id);
  if (!customerId && !String(process.env.STRIPE_SECRET_KEY || "").trim()) return;
  const checkout = require("./create-checkout-session");
  const stripe = options.stripeClient || checkout.getStripeClient();
  const customerIds = new Set(customerId ? [customerId] : []);
  for (const discoveredId of await checkout.findStripeCustomersForUser(stripe, request.subject_id)) {
    if (cleanStripeCustomerId(discoveredId)) customerIds.add(discoveredId);
  }
  for (const deletionCustomerId of customerIds) {
    try {
      await stripe.customers.del(deletionCustomerId, {}, {
        idempotencyKey: `rolesift-account-delete-${request.id}-${deletionCustomerId}`,
        timeout: STRIPE_TIMEOUT_MS,
        maxNetworkRetries: 2
      });
    } catch (error) {
      if (isStripeResourceMissing(error)) continue;
      const wrapped = new Error("Stripe billing closure did not complete.");
      wrapped.code = "STRIPE_ACCOUNT_DELETE_FAILED";
      wrapped.statusCode = 502;
      wrapped.cause = error;
      throw wrapped;
    }
  }
}

function createDeletionStore() {
  return {
    request: (userId, stripeCustomerId) => serviceRpc("request_rolesift_account_deletion", {
      target_user_id: userId,
      target_stripe_customer_id: stripeCustomerId || null
    }),
    markReauthenticated: (requestId, userId) => serviceRpc("mark_rolesift_account_deletion_reauthenticated", {
      target_request_id: requestId,
      target_user_id: userId
    }),
    claim: (requestId, workerId) => serviceRpc("claim_rolesift_account_deletion", {
      target_request_id: requestId,
      target_worker_id: workerId,
      target_lease_seconds: 60
    }, { allowEmpty: true }),
    advance: (requestId, workerId, expectedState, targetState) => serviceRpc("advance_rolesift_account_deletion", {
      target_request_id: requestId,
      target_worker_id: workerId,
      expected_state: expectedState,
      target_state: targetState
    }),
    prepareAuthDeletion: (requestId, workerId) => serviceRpc("prepare_rolesift_account_auth_deletion", {
      target_request_id: requestId,
      target_worker_id: workerId
    }),
    finalizeAuthDeletion: (requestId, workerId) => serviceRpc("finalize_rolesift_account_auth_deletion", {
      target_request_id: requestId,
      target_worker_id: workerId
    }),
    fail: (requestId, workerId, errorCode, errorMessage, manualReview) => serviceRpc("fail_rolesift_account_deletion", {
      target_request_id: requestId,
      target_worker_id: workerId,
      target_error_code: errorCode,
      target_error_message: errorMessage,
      target_manual_review: manualReview
    }),
    resume: (requestId) => serviceRpc("resume_rolesift_account_deletion", {
      target_request_id: requestId
    }),
    inspect: (requestId) => serviceSelect(
      `account_deletion_requests?id=eq.${encodeURIComponent(requestId)}&select=*&limit=1`
    ),
    inspectByUser: (userId) => serviceSelect(
      `account_deletion_requests?subject_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
    )
  };
}

async function serviceRpc(name, body, options = {}) {
  const data = await serviceRequest(`rpc/${name}`, {
    method: "POST",
    body
  });
  const row = firstRow(data);
  if (!row && !options.allowEmpty) {
    const error = new Error(`Account deletion RPC ${name} returned no state.`);
    error.code = "ACCOUNT_DELETION_STATE_MISSING";
    error.statusCode = 500;
    throw error;
  }
  return row || null;
}

async function serviceSelect(path) {
  const data = await serviceRequest(path, { method: "GET" });
  return firstRow(data);
}

async function serviceRequest(path, options = {}) {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error("Server-side account deletion is not configured.");
    error.statusCode = 503;
    error.code = "ACCOUNT_DELETE_NOT_CONFIGURED";
    throw error;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DATABASE_TIMEOUT_MS);
  try {
    const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers: {
        "apikey": serviceRoleKey,
        "Authorization": `Bearer ${serviceRoleKey}`,
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal
    });
    const text = await response.text();
    const data = text ? parseJson(text) : null;
    if (!response.ok) {
      const error = new Error(safeDatabaseError(data, response.status));
      error.statusCode = response.status;
      error.code = "ACCOUNT_DELETION_DATABASE_ERROR";
      throw error;
    }
    return data;
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error("Account deletion database step timed out.");
      timeoutError.statusCode = 504;
      timeoutError.code = "ACCOUNT_DELETION_DATABASE_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function monitorDeletionFailure(monitor, request, error, manualReview) {
  try {
    await monitor({
      source: "account-deletion",
      eventType: manualReview ? "account_deletion_manual_review" : "account_deletion_retryable_failure",
      severity: manualReview ? "critical" : "error",
      requestId: request?.id,
      errorCode: safeErrorCode(error),
      errorCategory: "account_deletion",
      message: manualReview ? "Account deletion requires manual review." : "Account deletion will require a retry.",
      path: "/api/delete-account",
      method: "DELETE",
      metadata: {
        state: request?.state || "unknown",
        attempt_count: Number(request?.attempt_count || 0)
      }
    });
  } catch {
    // Monitoring must never replace the durable deletion checkpoint.
  }
}

function publicDeletionStatus(request, extra = {}) {
  if (!request) {
    return {
      state: "unavailable",
      completed: false,
      retryable: true,
      manual_review_required: false,
      ...extra
    };
  }
  return {
    request_id: request.id,
    state: request.state,
    completed: request.state === "completed",
    retryable: request.state === "retryable_failure",
    manual_review_required: request.state === "manual_review_required",
    ...extra
  };
}

function isRetryableDeletionError(error) {
  const status = Number(error?.statusCode || error?.status || 0);
  if ([400, 401, 403, 404, 409, 422].includes(status)) return false;
  return true;
}

function isStripeResourceMissing(error) {
  return error?.code === "resource_missing" || error?.raw?.code === "resource_missing";
}

function cleanStripeCustomerId(value) {
  const text = String(value || "").trim();
  return /^cus_[A-Za-z0-9_]+$/.test(text) ? text : "";
}

function cleanWorkerId(value) {
  const text = String(value || "").trim().replace(/[^A-Za-z0-9:_-]/g, "").slice(0, 120);
  return text.length >= 8 ? text : "";
}

function safeErrorCode(error) {
  return String(error?.code || "ACCOUNT_DELETION_FAILED")
    .trim()
    .replace(/[^A-Za-z0-9_.:-]/g, "_")
    .slice(0, 120) || "ACCOUNT_DELETION_FAILED";
}

function safeStoredErrorMessage(error) {
  const code = safeErrorCode(error);
  if (code === "STRIPE_ACCOUNT_DELETE_FAILED") return "Stripe billing closure did not complete.";
  if (code === "ACCOUNT_DELETION_DATABASE_TIMEOUT") return "A database deletion step timed out.";
  return "An account deletion step did not complete.";
}

function safeDatabaseError(data, status) {
  const code = String(data?.code || "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80);
  return code ? `Account deletion database request failed (${code}).` : `Account deletion database request failed (HTTP ${status}).`;
}

function firstRow(data) {
  if (Array.isArray(data)) return data[0] || null;
  return data && typeof data === "object" ? data : null;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

module.exports = {
  ACTIVE_DELETION_STATES,
  closeStripeBilling,
  createAccountDeletionRequest,
  createDeletionStore,
  inspectAccountDeletion,
  isAccountDeletionAccepted,
  markAccountDeletionReauthenticated,
  processAccountDeletion,
  publicDeletionStatus
};
