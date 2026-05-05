const { requireSupabaseUser } = require("./supabase-auth");
const { recordConsent } = require("./supabase-db");
const {
  MAX_CV_UPLOAD_BYTES,
  extractTextFromCvFile
} = require("./cv-file-text");
const {
  MAX_EXTRACTION_INPUT_CHARS,
  extractJobFitProfile
} = require("./job-fit-profile-utils");

const MAX_BODY_BYTES = 8_000_000;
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
    const input = extractProfileInput(body);
    const cvText = normaliseCvText(input.text);
    const cvCharacterCount = getCvCharacterCount(cvText);
    if (cvCharacterCount < 80) {
      sendJson(res, 400, {
        ok: false,
        error: "CV_TEXT_REQUIRED",
        message: body.file ? "The uploaded CV did not contain enough readable text. Please upload a clearer PDF/DOCX/TXT file or paste a redacted profile summary." : "Paste at least a short redacted CV or profile summary before extracting."
      });
      return;
    }
    if (cvCharacterCount > MAX_EXTRACTION_INPUT_CHARS) {
      const tooLongMessage = input.upload
        ? `Your extracted CV/profile text is too long. Please shorten it or upload a shorter CV. Current extracted length: ${cvCharacterCount} characters. Maximum: ${MAX_EXTRACTION_INPUT_CHARS}.`
        : `Your pasted CV/profile text is too long. Please shorten it before extracting. Current length: ${cvCharacterCount} characters. Maximum: ${MAX_EXTRACTION_INPUT_CHARS}.`;
      sendJson(res, 413, {
        ok: false,
        error: "CV_TEXT_TOO_LONG",
        validationTarget: input.upload ? "extracted_text" : "pasted_text",
        extractedTextLength: cvCharacterCount,
        maxCharacters: MAX_EXTRACTION_INPUT_CHARS,
        message: tooLongMessage
      });
      return;
    }

    const extracted = extractJobFitProfile(cvText);
    const warnings = [
      ...input.warnings,
      ...extracted.warnings
    ];
    await recordConsent(req, {
      consentType: "cv_processing_consent",
      consentVersion: body.consent_version || body.consentVersion || CONSENT_VERSION,
      consentText: body.consent_text || body.consentText || CV_PROCESSING_CONSENT_TEXT,
      source: input.source
    });
    sendJson(res, 200, {
      ok: true,
      profile: extracted.profile,
      warnings,
      raw_cv_stored: false,
      upload: input.upload,
      message: "Review the extracted profile before saving. RoleCheck has not stored your original CV."
    });
  } catch (error) {
    const statusCode = allowedErrorStatus(error.statusCode);
    sendJson(res, statusCode, {
      ok: false,
      error: profileExtractionErrorCode(error, statusCode),
      message: profileExtractionErrorMessage(error, statusCode)
    });
  }
}

function extractProfileInput(body) {
  if (body.file && typeof body.file === "object" && !Array.isArray(body.file)) {
    const extracted = extractTextFromCvFile(body.file);
    return {
      text: cleanText(extracted.text),
      warnings: extracted.warnings || [],
      source: "profile_file_extraction",
      upload: {
        filename: cleanUploadFileName(body.file.name || body.file.file_name || body.file.filename || ""),
        raw_cv_stored: false
      }
    };
  }
  return {
    text: cleanText(body.cv_text || body.cvText || body.profile_text || body.profileText || ""),
    warnings: [],
    source: "profile_extraction",
    upload: null
  };
}

function allowedErrorStatus(statusCode) {
  if ([400, 401, 413, 415].includes(Number(statusCode))) return Number(statusCode);
  return 500;
}

function profileExtractionErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  return error.code || (statusCode >= 500 ? "PROFILE_EXTRACTION_ERROR" : "PROFILE_EXTRACTION_REQUEST_ERROR");
}

function profileExtractionErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before extracting a job-fit profile.";
  if (statusCode >= 500) return "Could not extract a job-fit profile from that input.";
  return error.message || "Could not extract a job-fit profile from that input.";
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
        const error = new Error(`CV upload payload is too large. Upload a ${Math.round(MAX_CV_UPLOAD_BYTES / (1024 * 1024))}MB PDF, DOCX, or TXT file, or paste a shorter profile summary.`);
        error.statusCode = 413;
        error.code = "CV_UPLOAD_PAYLOAD_TOO_LARGE";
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
  return normaliseCvText(value);
}

function normaliseCvText(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getCvCharacterCount(text) {
  return String(text || "").length;
}

function cleanUploadFileName(value) {
  return String(value || "")
    .split(/[\\/]/)
    .pop()
    .replace(/[^\w .()\-]/g, "")
    .trim()
    .slice(0, 160);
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
