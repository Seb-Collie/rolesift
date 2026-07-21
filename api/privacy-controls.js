const {
  deleteProfileData,
  deleteScanHistory,
  exportUserData
} = require("./supabase-db");
const { requireSupabaseUser, verifySupabasePassword } = require("./supabase-auth");
const {
  cleanStripeCustomerId,
  readStoredStripeSubscriptionRow
} = require("./create-checkout-session");
const {
  createAccountDeletionRequest,
  markAccountDeletionReauthenticated,
  processAccountDeletion
} = require("./account-deletion");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");

const MAX_ACCOUNT_DELETE_BODY_BYTES = 10_000;

async function handleExportData(req, res) {
  setCorsHeaders(req, res, "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "privacy:export",
    windowMs: 10 * 60_000,
    max: 10
  }))) return;

  try {
    const exportData = await exportUserData(req);
    sendJson(res, 200, {
      ok: true,
      export: exportData
    });
  } catch (error) {
    sendPrivacyError(res, error, "EXPORT_DATA_ERROR", "Could not export your RoleSift data.");
  }
}

async function handleDeleteScanHistory(req, res) {
  setCorsHeaders(req, res, "DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "DELETE") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "privacy:delete-scan-history",
    windowMs: 10 * 60_000,
    max: 5
  }))) return;

  try {
    const deleted = await deleteScanHistory(req);
    sendJson(res, 200, {
	      ok: true,
	      deleted,
	      message: "Scan history deleted where permitted. Credit ledger records were preserved for allowance and billing integrity."
	    });
  } catch (error) {
    sendPrivacyError(res, error, "DELETE_SCAN_HISTORY_ERROR", "Could not delete scan history.");
  }
}

async function handleDeleteProfileData(req, res) {
  setCorsHeaders(req, res, "DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "DELETE") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "privacy:delete-profile",
    windowMs: 10 * 60_000,
    max: 5
  }))) return;

  try {
    const deleted = await deleteProfileData(req);
    sendJson(res, 200, {
      ok: true,
      deleted,
      message: "Profile preferences deleted. Account, plan, and subscription records were preserved."
    });
  } catch (error) {
    sendPrivacyError(res, error, "DELETE_PROFILE_DATA_ERROR", "Could not delete profile data.");
  }
}

async function handleDeleteAccount(req, res) {
  setCorsHeaders(req, res, "DELETE, OPTIONS");
  let acceptedDeletion = null;

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== "DELETE") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }
  if (!(await enforceRateLimit(req, res, {
    namespace: "privacy:delete-account:ip",
    windowMs: 60 * 60_000,
    max: 5
  }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "privacy:delete-account:user",
      key: user.id,
      windowMs: 60 * 60_000,
      max: 3
    }))) return;
    const body = parseJsonBody(await readRequestBody(req));
    if (body.confirmation !== "DELETE") {
      const error = new Error("Type DELETE exactly to confirm account deletion.");
      error.statusCode = 400;
      error.code = "ACCOUNT_DELETE_CONFIRMATION_REQUIRED";
      throw error;
    }
    const subscription = await readStoredStripeSubscriptionRow(user.id, { required: false });
    const deletionRequest = await createAccountDeletionRequest(
      user.id,
      cleanStripeCustomerId(subscription?.stripe_customer_id) || null
    );
    await verifySupabasePassword(user, body.current_password || body.currentPassword);
    acceptedDeletion = await markAccountDeletionReauthenticated(deletionRequest.id, user.id);
    const deletion = await processAccountDeletion(deletionRequest.id);
    const completed = deletion.completed === true;
    sendJson(res, completed ? 200 : 202, {
      ok: completed,
      deletion,
      message: accountDeletionResponseMessage(deletion)
    });
  } catch (error) {
    if (acceptedDeletion) {
      sendJson(res, 202, {
        ok: false,
        deletion: {
          request_id: acceptedDeletion.id,
          state: acceptedDeletion.state,
          completed: false,
          retryable: true,
          manual_review_required: false
        },
        message: "Your deletion request was accepted and safely checkpointed for retry. New purchases remain blocked."
      });
      return;
    }
    const statusCode = accountDeleteStatusCode(error);
    sendJson(res, statusCode, {
      ok: false,
      error: error.code || (statusCode === 401 ? "AUTHENTICATION_REQUIRED" : "DELETE_ACCOUNT_ERROR"),
      message: accountDeleteMessage(error, statusCode)
    });
  }
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_ACCOUNT_DELETE_BODY_BYTES) {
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

function parseJsonBody(text) {
  try {
    const value = text ? JSON.parse(text) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    error.code = "INVALID_JSON";
    throw error;
  }
}

function accountDeleteStatusCode(error) {
  const status = Number(error?.statusCode || 500);
  if ([400, 401, 403, 413, 429, 502, 503, 504].includes(status)) return status;
  return 500;
}

function accountDeleteMessage(error, statusCode) {
  if (statusCode === 401) return "Log in to delete your account.";
  if (statusCode === 403 || statusCode === 400 || statusCode === 413 || statusCode === 429) return error.message;
  return "Could not start account deletion. No deletion was accepted; try again or contact support.";
}

function accountDeletionResponseMessage(deletion) {
  if (deletion?.completed) {
    return "Your RoleSift account was deleted. Stripe may retain records required for legal and financial compliance.";
  }
  if (deletion?.manual_review_required) {
    return "Your deletion request was accepted, but it needs support review before completion. New purchases remain blocked.";
  }
  if (deletion?.busy) {
    return "Your deletion request is already being processed. New purchases remain blocked.";
  }
  return "Your deletion request was accepted and safely checkpointed for retry. New purchases remain blocked.";
}

function sendPrivacyError(res, error, fallbackCode, fallbackMessage) {
  const statusCode = error.statusCode === 401 ? 401 : migrationLikelyRequired(error) ? 424 : 500;
  sendJson(res, statusCode, {
    ok: false,
    error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : statusCode === 424 ? "PRIVACY_MIGRATION_REQUIRED" : fallbackCode,
    message: statusCode === 401 ? "Log in to use privacy controls." : statusCode === 424 ? "Apply the required Supabase migrations before using this privacy control." : fallbackMessage
  });
}

function migrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("not found");
}

function setCorsHeaders(req, res, methods) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", methods);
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
  handleExportData,
  handleDeleteScanHistory,
  handleDeleteProfileData,
  handleDeleteAccount
};
