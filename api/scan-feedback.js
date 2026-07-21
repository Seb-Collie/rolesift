const {
  getSupabasePublicConfig,
  requireSupabaseUser
} = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");

const MAX_BODY_BYTES = 20_000;
const DECISION_BEFORE_VALUES = new Set(["yes", "maybe", "no"]);
const DECISION_AFTER_VALUES = new Set(["apply", "maybe", "skip"]);
const YES_MAYBE_NO_VALUES = new Set(["yes", "maybe", "no"]);
const CHATGPT_COMPARISON_VALUES = new Set(["more_useful", "about_same", "less_useful"]);

async function handleScanFeedback(req, res) {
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
    namespace: "scan-feedback:ip",
    windowMs: 10 * 60_000,
    max: 30
  }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "scan-feedback:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 10
    }))) return;

    const input = parseJsonBody(await readRequestBody(req));
    const row = buildFeedbackRow(input, user.id);
    await assertOwnedScanResult(row.scan_result_id, user.id);
    const saved = await insertFeedback(row);
    sendJson(res, 200, {
      ok: true,
      feedback_id: saved?.id || null,
      message: "Feedback saved."
    });
  } catch (error) {
    const statusCode = feedbackStatusCode(error);
    sendJson(res, statusCode, {
      ok: false,
      error: feedbackErrorCode(error, statusCode),
      message: feedbackErrorMessage(error, statusCode)
    });
  }
}

async function assertOwnedScanResult(scanResultId, userId) {
  if (!scanResultId) return;
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error(config.configError || "Server-side Supabase access is not configured.");
    error.statusCode = 503;
    throw error;
  }
  const path = `scan_results?id=eq.${encodeURIComponent(scanResultId)}&user_id=eq.${encodeURIComponent(userId)}&select=id&limit=1`;
  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    headers: {
      "apikey": serviceRoleKey,
      "Authorization": `Bearer ${serviceRoleKey}`,
      "Accept": "application/json"
    }
  });
  const rows = await response.json().catch(() => []);
  if (!response.ok) {
    const error = new Error("Could not verify the scan associated with this feedback.");
    error.statusCode = response.status;
    throw error;
  }
  if (!Array.isArray(rows) || !rows.length) {
    const error = new Error("You can only attach feedback to your own scans.");
    error.statusCode = 403;
    throw error;
  }
}

function buildFeedbackRow(input, userId) {
  const decisionBefore = enumValue(input.decision_before ?? input.decisionBefore, DECISION_BEFORE_VALUES);
  if (!decisionBefore) {
    const error = new Error("Choose your before-scan decision before submitting feedback.");
    error.statusCode = 400;
    throw error;
  }

  return {
    user_id: userId,
    scan_result_id: uuidOrNull(input.scan_result_id ?? input.scanResultId),
    scan_type: normalizeScanType(input.scan_type ?? input.scanType),
    job_title: cleanText(input.job_title ?? input.jobTitle, 160),
    company: cleanText(input.company, 160),
    verdict: enumValue(input.verdict, DECISION_AFTER_VALUES),
    decision_before: decisionBefore,
    decision_after: enumValue(input.decision_after ?? input.decisionAfter, DECISION_AFTER_VALUES),
    usefulness_score: scoreOrNull(input.usefulness_score ?? input.usefulnessScore),
    trust_score: scoreOrNull(input.trust_score ?? input.trustScore),
    most_useful: cleanText(input.most_useful ?? input.mostUseful, 1000),
    wrong_vague_missing: cleanText(input.wrong_vague_missing ?? input.wrongVagueMissing, 1000),
    scan_another: enumValue(input.scan_another ?? input.scanAnother, YES_MAYBE_NO_VALUES),
    would_pay: enumValue(input.would_pay ?? input.wouldPay, YES_MAYBE_NO_VALUES),
    used_chatgpt: enumValue(input.used_chatgpt ?? input.usedChatgpt, new Set(["yes", "no"])),
    chatgpt_comparison: enumValue(input.chatgpt_comparison ?? input.chatgptComparison, CHATGPT_COMPARISON_VALUES),
    estimated_minutes_saved: minutesOrNull(input.estimated_minutes_saved ?? input.estimatedMinutesSaved)
  };
}

async function insertFeedback(row) {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error(config.configError || "Server-side Supabase access is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/scan_validation_events`, {
    method: "POST",
    headers: {
      "apikey": serviceRoleKey,
      "Authorization": `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
      "Prefer": "return=representation"
    },
    body: JSON.stringify(row)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    throw error;
  }
  return Array.isArray(data) ? data[0] : data;
}

function parseJsonBody(text) {
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      const error = new Error("Feedback body must be a JSON object.");
      error.statusCode = 400;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.statusCode) throw error;
    const invalid = new Error("Feedback body must be valid JSON.");
    invalid.statusCode = 400;
    throw invalid;
  }
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        const error = new Error("Feedback payload is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function normalizeScanType(value) {
  const scanType = String(value || "").trim().toLowerCase();
  if (scanType === "quick" || scanType === "deep") return scanType;
  if (scanType === "full" || scanType === "full_cv") return "full_cv";
  return null;
}

function enumValue(value, allowed) {
  const clean = String(value || "").trim().toLowerCase();
  return allowed.has(clean) ? clean : null;
}

function scoreOrNull(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(1, Math.min(10, Math.round(number)));
}

function minutesOrNull(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(180, Math.round(number)));
}

function uuidOrNull(value) {
  const clean = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean)
    ? clean
    : null;
}

function cleanText(value, maxLength) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Database response was not valid JSON.");
    error.statusCode = 502;
    throw error;
  }
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Database request failed.";
  return data.message || data.hint || "Database request failed.";
}

function feedbackStatusCode(error) {
  if (error.statusCode === 401) return 401;
  if (error.statusCode === 403) return 403;
  if (error.statusCode === 400 || error.statusCode === 413) return error.statusCode;
  if (migrationLikelyRequired(error)) return 424;
  if (error.statusCode === 503) return 503;
  return 500;
}

function feedbackErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 403) return "SCAN_FEEDBACK_FORBIDDEN";
  if (statusCode === 400) return "INVALID_SCAN_FEEDBACK";
  if (statusCode === 413) return "SCAN_FEEDBACK_TOO_LARGE";
  if (statusCode === 424) return "SCAN_FEEDBACK_MIGRATION_REQUIRED";
  if (statusCode === 503) return "SUPABASE_NOT_CONFIGURED";
  return "SCAN_FEEDBACK_ERROR";
}

function feedbackErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before submitting scan feedback.";
  if (statusCode === 403) return "You can only attach feedback to your own scans.";
  if (statusCode === 424) return "Apply the scan validation Supabase migration before saving feedback.";
  if (statusCode === 400 || statusCode === 413) return error.message || "Feedback is invalid.";
  return "Could not save scan feedback.";
}

function migrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("scan_validation_events") ||
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("not found");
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

module.exports = { handleScanFeedback };
