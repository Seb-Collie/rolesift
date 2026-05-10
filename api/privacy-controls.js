const {
  deleteProfileData,
  deleteScanHistory,
  exportUserData
} = require("./supabase-db");
const { enforceRateLimit } = require("./rate-limit");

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

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLESIFT_ALLOWED_ORIGINS || process.env["ROLE" + "CHECK_ALLOWED_ORIGINS"] || "")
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

module.exports = {
  handleExportData,
  handleDeleteScanHistory,
  handleDeleteProfileData
};
