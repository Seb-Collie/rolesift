const { requireSupabaseUser } = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { recordScanFailed } = require("./scan-events");

const MAX_BODY_BYTES = 4_000;
const ALLOWED_STAGES = new Set(["permission", "injection", "extraction", "runtime_message", "validation"]);
const ALLOWED_CODES = new Set([
  "ACTIVE_JOB_EXTRACTION_TIMEOUT",
  "ACTIVE_TAB_ACCESS_FAILED",
  "FRAME_HELPER_UNAVAILABLE",
  "HOST_PERMISSION_REQUIRED",
  "JOB_EXTRACTION_FAILED",
  "JOB_LISTING_PAGE",
  "JOB_TEXT_INVALID",
  "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE",
  "LOW_CONFIDENCE_EXTRACTION",
  "NO_JOB_DETECTED",
  "NO_JOB_TEXT",
  "RUNTIME_INJECTION_FAILED",
  "RUNTIME_MESSAGE_FAILED"
]);

async function handleScannerEvent(req, res) {
  setCorsHeaders(req, res);
  if (req.method === "OPTIONS") return sendJson(res, 204, null);
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  if (!(await enforceRateLimit(req, res, { namespace: "scanner-event:ip", windowMs: 10 * 60_000, max: 60 }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, { namespace: "scanner-event:user", key: user.id, windowMs: 10 * 60_000, max: 30 }))) return;
    const input = JSON.parse(await readBody(req) || "{}");
    const persistedEvent = await recordScanFailed(buildScannerFailureRecord(input, user.id));
    if (!persistedEvent) {
      const persistenceError = new Error("Scanner event persistence unavailable.");
      persistenceError.statusCode = 503;
      throw persistenceError;
    }
    return sendJson(res, 202, { ok: true });
  } catch (error) {
    const status = error?.statusCode === 401 ? 401 : error?.statusCode === 429 ? 429 : error?.statusCode === 503 ? 503 : 400;
    const code = status === 401
      ? "AUTHENTICATION_REQUIRED"
      : status === 503 ? "SCANNER_EVENT_PERSISTENCE_UNAVAILABLE" : "INVALID_SCANNER_EVENT";
    return sendJson(res, status, { ok: false, error: code });
  }
}

function buildScannerFailureRecord(input = {}, userId = "") {
  const stage = allowed(input.stage, ALLOWED_STAGES, "validation");
  const errorCode = allowed(input.errorCode || input.error_code, ALLOWED_CODES, "RUNTIME_MESSAGE_FAILED");
  return {
    userId,
    requestId: safeIdentifier(input.requestId || input.request_id, 120),
    provider: safeIdentifier(input.provider, 60),
    sourceDomain: safeDomain(input.sourceDomain || input.source_domain),
    scanType: normalizeScanType(input.scanType || input.scan_type),
    errorCode,
    metadata: {
      failedStage: stage,
      jobChars: safeInteger(input.jobChars || input.job_chars, 100_000)
    }
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        const error = new Error("Scanner event payload is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function allowed(value, values, fallback) {
  const clean = safeIdentifier(value, 80).toUpperCase();
  const normalized = values === ALLOWED_STAGES ? clean.toLowerCase() : clean;
  return values.has(normalized) ? normalized : fallback;
}

function normalizeScanType(value) {
  const clean = String(value || "").toLowerCase();
  return clean === "quick" || clean === "deep" ? clean : "full";
}

function safeIdentifier(value, max) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, max);
}

function safeDomain(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 255);
}

function safeInteger(value, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(max, Math.round(number))) : 0;
}

function setCorsHeaders(req, res) {
  const allowedOrigin = allowedCorsOrigin(req.headers.origin || "");
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(payload === null ? "" : JSON.stringify(payload));
}

module.exports = { handleScannerEvent, buildScannerFailureRecord, ALLOWED_CODES, ALLOWED_STAGES };
