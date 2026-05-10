const {
  deleteJobFitProfile,
  getJobFitProfile,
  saveJobFitProfile
} = require("./supabase-db");
const { enforceRateLimit } = require("./rate-limit");

const MAX_BODY_BYTES = 40_000;

async function handleJobFitProfile(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (req.method === "GET") {
      if (!(await enforceRateLimit(req, res, {
        namespace: "job-fit-profile:get",
        windowMs: 5 * 60_000,
        max: 60
      }))) return;
      const profile = await getJobFitProfile(req);
      sendJson(res, 200, {
        ok: true,
        profile,
        raw_cv_stored: false
      });
      return;
    }

    if (req.method === "POST") {
      if (!(await enforceRateLimit(req, res, {
        namespace: "job-fit-profile:post",
        windowMs: 10 * 60_000,
        max: 10
      }))) return;
      const input = parseJsonBody(await readRequestBody(req));
      if (input.consent_confirmed !== true && input.consentConfirmed !== true) {
        sendJson(res, 400, {
          ok: false,
          error: "PROFILE_STORAGE_CONSENT_REQUIRED",
          message: "Please confirm RoleSift can save the extracted job-fit profile before continuing."
        });
        return;
      }
      const profile = await saveJobFitProfile(req, input);
      sendJson(res, 200, {
        ok: true,
        profile,
        raw_cv_stored: false,
        message: "Job-fit profile saved. The original CV was not stored."
      });
      return;
    }

    if (req.method === "DELETE") {
      if (!(await enforceRateLimit(req, res, {
        namespace: "job-fit-profile:delete",
        windowMs: 10 * 60_000,
        max: 10
      }))) return;
      const result = await deleteJobFitProfile(req);
      sendJson(res, 200, {
        ok: true,
        ...result,
        message: "Saved job-fit profile deleted."
      });
      return;
    }

    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 400 ? 400 : migrationLikelyRequired(error) ? 424 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: jobFitProfileErrorCode(error, statusCode),
      message: jobFitProfileErrorMessage(error, statusCode)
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
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error("Job-fit profile payload is too large.");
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

function migrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("job_fit_profiles") ||
    message.includes("schema cache") ||
    message.includes("does not exist");
}

function jobFitProfileErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 400) return error.code || "INVALID_JOB_FIT_PROFILE";
  if (statusCode === 424) return "JOB_FIT_PROFILE_MIGRATION_REQUIRED";
  return "JOB_FIT_PROFILE_ERROR";
}

function jobFitProfileErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before managing a saved job-fit profile.";
  if (statusCode === 424) return "Apply the job_fit_profiles Supabase migration before saving extracted profiles.";
  if (statusCode === 400) return error.message || "Job-fit profile input is invalid.";
  return "Could not manage the saved job-fit profile.";
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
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

module.exports = { handleJobFitProfile };
