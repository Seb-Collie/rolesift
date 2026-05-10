const {
  extractBearerToken,
  getSupabasePublicConfig,
  requireSupabaseUser
} = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");

const MAX_BODY_BYTES = 24_000;
const SCALE_MIN = 1;
const SCALE_MAX = 10;
const TEXT_MAX = 1200;
const DECISION_CHANGE_VALUES = new Set([
  "changed_decision",
  "confirmed_thought",
  "made_less_sure",
  "did_not_help",
  "not_tested_enough"
]);
const PARTS_USED_VALUES = new Set([
  "quick_check",
  "profile_match",
  "application_strategy",
  "chrome_extension",
  "profile_setup"
]);
const WILLINGNESS_VALUES = new Set(["yes", "maybe", "no"]);

async function handleBetaFeedback(req, res) {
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
    namespace: "beta-feedback:ip",
    windowMs: 10 * 60_000,
    max: 30
  }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "beta-feedback:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 10
    }))) return;

    const accessToken = extractBearerToken(req);
    const input = parseJsonBody(await readRequestBody(req));
    const row = buildBetaFeedbackRow(input, user);
    const saved = await insertBetaFeedback(accessToken, row);
    sendJson(res, 200, {
      ok: true,
      feedback_id: saved?.id || null,
      message: "Feedback submitted."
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

function buildBetaFeedbackRow(input, user) {
  return {
    user_id: user.id,
    email: cleanEmail(user.email),
    overall_usefulness: requiredScore(input.overall_usefulness ?? input.overallUsefulness, "overall usefulness"),
    trust_score: requiredScore(input.trust_score ?? input.trustScore, "trust score"),
    likelihood_to_use_again: requiredScore(input.likelihood_to_use_again ?? input.likelihoodToUseAgain, "likelihood to use again"),
    changed_application_decision: requiredEnum(
      input.changed_application_decision ?? input.changedApplicationDecision,
      DECISION_CHANGE_VALUES,
      "how RoleSift changed your application decision"
    ),
    most_useful_part: requiredText(input.most_useful_part ?? input.mostUsefulPart, "most useful part"),
    confusing_or_wrong: requiredText(input.confusing_or_wrong ?? input.confusingOrWrong, "what felt wrong or vague"),
    parts_used: partsUsed(input.parts_used ?? input.partsUsed),
    willingness_to_pay: optionalEnum(input.willingness_to_pay ?? input.willingnessToPay, WILLINGNESS_VALUES),
    worth_paying_for: optionalText(input.worth_paying_for ?? input.worthPayingFor),
    additional_comments: optionalText(input.additional_comments ?? input.additionalComments),
    status: "new"
  };
}

async function insertBetaFeedback(accessToken, row) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/beta_feedback`, {
    method: "POST",
    headers: {
      "apikey": config.anonKey,
      "Authorization": `Bearer ${accessToken}`,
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

function requiredScore(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < SCALE_MIN || number > SCALE_MAX) {
    const error = new Error(`Choose a ${label} score from ${SCALE_MIN} to ${SCALE_MAX}.`);
    error.statusCode = 400;
    throw error;
  }
  return Math.round(number);
}

function requiredEnum(value, allowed, label) {
  const clean = String(value || "").trim().toLowerCase();
  if (!allowed.has(clean)) {
    const error = new Error(`Choose ${label}.`);
    error.statusCode = 400;
    throw error;
  }
  return clean;
}

function optionalEnum(value, allowed) {
  const clean = String(value || "").trim().toLowerCase();
  return allowed.has(clean) ? clean : null;
}

function requiredText(value, label) {
  const text = optionalText(value);
  if (!text) {
    const error = new Error(`Tell us the ${label}.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function optionalText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TEXT_MAX);
}

function partsUsed(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((item) => String(item || "").trim().toLowerCase())))
    .filter((item) => PARTS_USED_VALUES.has(item));
}

function cleanEmail(value) {
  return String(value || "").replace(/\s+/g, "").trim().toLowerCase().slice(0, 254);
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
  if (error.statusCode === 400 || error.statusCode === 413) return error.statusCode;
  if (migrationLikelyRequired(error)) return 424;
  if (error.statusCode === 503) return 503;
  return 500;
}

function feedbackErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 400) return "INVALID_BETA_FEEDBACK";
  if (statusCode === 413) return "BETA_FEEDBACK_TOO_LARGE";
  if (statusCode === 424) return "BETA_FEEDBACK_MIGRATION_REQUIRED";
  if (statusCode === 503) return "SUPABASE_NOT_CONFIGURED";
  return "BETA_FEEDBACK_ERROR";
}

function feedbackErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before submitting beta feedback.";
  if (statusCode === 424) return "Apply the beta feedback Supabase migration before saving feedback.";
  if (statusCode === 400 || statusCode === 413) return error.message || "Feedback is invalid.";
  return "Could not submit beta feedback.";
}

function migrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("beta_feedback") ||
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

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLESIFT_ALLOWED_ORIGINS || process.env["ROLE" + "CHECK_ALLOWED_ORIGINS"] || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length && configured.includes(origin)) return origin;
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
  handleBetaFeedback,
  buildBetaFeedbackRow
};
