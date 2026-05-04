const { requireSupabaseUser } = require("./supabase-auth");
const { recordConsent } = require("./supabase-db");
const {
  MAX_EXTRACTION_INPUT_CHARS,
  extractJobFitProfile
} = require("./job-fit-profile-utils");

const MAX_BODY_BYTES = 70_000;
const CV_PROCESSING_CONSENT_TEXT = "I understand that my CV/profile information will be processed to generate job-fit insights.";
const CONSENT_VERSION = "2026-05-05";

async function handleExtractProfile(req, res) {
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

  try {
    await requireSupabaseUser(req);
    const body = parseJsonBody(await readRequestBody(req));
    if (body.processing_consent !== true && body.processingConsent !== true) {
      sendJson(res, 400, {
        ok: false,
        error: "CV_PROCESSING_CONSENT_REQUIRED",
        message: "Please confirm you understand how your CV/profile information will be processed before continuing."
      });
      return;
    }
    const rawText = cleanText(body.cv_text || body.cvText || body.profile_text || body.profileText || "");
    if (rawText.length < 80) {
      sendJson(res, 400, {
        ok: false,
        error: "CV_TEXT_REQUIRED",
        message: "Paste at least a short redacted CV or profile summary before extracting."
      });
      return;
    }
    if (rawText.length > MAX_EXTRACTION_INPUT_CHARS) {
      sendJson(res, 413, {
        ok: false,
        error: "CV_TEXT_TOO_LONG",
        message: `CV/profile text must be ${MAX_EXTRACTION_INPUT_CHARS} characters or fewer.`
      });
      return;
    }

    const extracted = extractJobFitProfile(rawText);
    await recordConsent(req, {
      consentType: "cv_processing_consent",
      consentVersion: body.consent_version || body.consentVersion || CONSENT_VERSION,
      consentText: body.consent_text || body.consentText || CV_PROCESSING_CONSENT_TEXT,
      source: "profile_extraction"
    });
    sendJson(res, 200, {
      ok: true,
      profile: extracted.profile,
      warnings: extracted.warnings,
      raw_cv_stored: false,
      message: "Review the extracted profile before saving. RoleCheck has not stored your original CV."
    });
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 413 ? 413 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : "PROFILE_EXTRACTION_ERROR",
      message: statusCode === 401 ? "Log in before extracting a job-fit profile." : "Could not extract a job-fit profile from that text."
    });
  }
}

function parseJsonBody(text) {
  try {
    const data = text ? JSON.parse(text) : {};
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
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error("Profile extraction payload is too large.");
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

function cleanText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
  const configured = String(process.env.ROLECHECK_ALLOWED_ORIGINS || "")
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

module.exports = { handleExtractProfile };
