const {
  getProfileSettings,
  saveProfileSettings
} = require("./supabase-db");
const { enforceRateLimit } = require("./rate-limit");

const MAX_BODY_BYTES = 25_000;

async function handleProfileSettings(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (req.method === "GET") {
      if (!(await enforceRateLimit(req, res, {
        namespace: "profile-settings:get",
        windowMs: 5 * 60_000,
        max: 60
      }))) return;
      const settings = await getProfileSettings(req);
      sendJson(res, 200, {
        ok: true,
        settings
      });
      return;
    }

    if (req.method === "POST") {
      if (!(await enforceRateLimit(req, res, {
        namespace: "profile-settings:post",
        windowMs: 10 * 60_000,
        max: 20
      }))) return;
      await getProfileSettings(req);
      const input = parseJsonBody(await readRequestBody(req));
      const settings = await saveProfileSettings(req, input);
      sendJson(res, 200, {
        ok: true,
        settings,
        message: "Profile settings saved."
      });
      return;
    }

    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 400 ? 400 : migrationLikelyRequired(error) ? 424 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: profileSettingsErrorCode(error, statusCode),
      message: profileSettingsErrorMessage(error, statusCode)
    });
  }
}

function parseJsonBody(text) {
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      const error = new Error("Request body must be a JSON object.");
      error.statusCode = 400;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.statusCode) throw error;
    const invalid = new Error("Request body must be valid JSON.");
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
        const error = new Error("Profile settings payload is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function migrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("schema cache") ||
    message.includes("column") && (
      message.includes("display_name") ||
      message.includes("target_roles") ||
      message.includes("target_salary") ||
      message.includes("remote_preference") ||
      message.includes("career_goals") ||
      message.includes("start_availability_type") ||
      message.includes("earliest_start_date") ||
      message.includes("preferred_start_window") ||
      message.includes("graduation_or_course_end_date") ||
      message.includes("start_date_notes")
    );
}

function profileSettingsErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 400) return "INVALID_PROFILE_SETTINGS";
  if (statusCode === 424) return "PROFILE_SETTINGS_MIGRATION_REQUIRED";
  return "PROFILE_SETTINGS_ERROR";
}

function profileSettingsErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in to view or save profile settings.";
  if (statusCode === 424) return "Apply the profile preferences Supabase migration before saving settings.";
  if (statusCode === 400) return error.message || "Profile settings are invalid.";
  return "Could not load or save profile settings.";
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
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

module.exports = { handleProfileSettings };
