const { extractBearerToken, getSupabasePublicConfig, requireSupabaseUser } = require("./supabase-auth");

const MAX_ENCRYPTED_TEXT_CHARS = 120_000;
const MAX_TEXT_CHARS = 2_000;
const DEFAULT_SCAN_LIMIT = 50;

async function getUserProfile(req) {
  const { user } = await getDatabaseContext(req);
  const rows = await supabaseRest(req, `profiles?user_id=eq.${encodeValue(user.id)}&select=*&limit=1`);
  return rows[0] || null;
}

async function createUserProfileIfMissing(req) {
  const { user } = await getDatabaseContext(req);
  const existing = await getUserProfile(req);
  if (existing) return existing;

  try {
    const inserted = await supabaseRest(req, "profiles", {
      method: "POST",
      prefer: "return=representation",
      body: {
        user_id: user.id,
        email: cleanOptionalText(user.email, MAX_TEXT_CHARS),
        plan: "free"
      }
    });
    return inserted[0] || null;
  } catch (error) {
    if (error.statusCode === 409) return getUserProfile(req);
    throw error;
  }
}

async function saveCv(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  rejectRawSensitiveFields(input, ["cvText", "rawCvText", "plainCvText"]);

  const encryptedCvText = requiredEncryptedText(input.encryptedCvText || input.encrypted_cv_text, "encryptedCvText");
  const payload = {
    user_id: user.id,
    cv_name: cleanOptionalText(input.cvName || input.cv_name || "Primary CV", MAX_TEXT_CHARS),
    encrypted_cv_text: encryptedCvText,
    consent_given_at: input.consentGivenAt || input.consent_given_at || null
  };

  const rows = await supabaseRest(req, "cvs", {
    method: "POST",
    prefer: "return=representation",
    body: payload
  });
  return rows[0] || null;
}

async function getUserCv(req, cvId = "") {
  const { user } = await getDatabaseContext(req);
  const query = cvId
    ? `cvs?id=eq.${encodeValue(cvId)}&user_id=eq.${encodeValue(user.id)}&select=*&limit=1`
    : `cvs?user_id=eq.${encodeValue(user.id)}&select=*&order=created_at.desc&limit=1`;
  const rows = await supabaseRest(req, query);
  return rows[0] || null;
}

async function deleteCv(req, cvId) {
  const { user } = await getDatabaseContext(req);
  const id = requiredId(cvId, "cvId");
  const rows = await supabaseRest(req, `cvs?id=eq.${encodeValue(id)}&user_id=eq.${encodeValue(user.id)}`, {
    method: "DELETE",
    prefer: "return=representation"
  });
  return rows[0] || null;
}

async function saveJobScan(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  rejectRawSensitiveFields(input, ["jobDescription", "rawJobDescription", "rawText"]);

  const encryptedJobDescription = requiredEncryptedText(
    input.encryptedJobDescription || input.encrypted_job_description,
    "encryptedJobDescription"
  );

  const rows = await supabaseRest(req, "job_scans", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: user.id,
      job_title: cleanOptionalText(input.jobTitle || input.job_title, MAX_TEXT_CHARS),
      company_name: cleanOptionalText(input.companyName || input.company_name, MAX_TEXT_CHARS),
      job_url: cleanOptionalText(input.jobUrl || input.job_url, MAX_TEXT_CHARS),
      encrypted_job_description: encryptedJobDescription,
      analysis_json: sanitizeJson(input.analysisJson || input.analysis_json || null)
    }
  });
  return rows[0] || null;
}

async function listJobScans(req, options = {}) {
  const { user } = await getDatabaseContext(req);
  const limit = clampInteger(options.limit || DEFAULT_SCAN_LIMIT, 1, 100);
  return supabaseRest(
    req,
    `job_scans?user_id=eq.${encodeValue(user.id)}&select=*&order=created_at.desc&limit=${limit}`
  );
}

async function deleteJobScan(req, scanId) {
  const { user } = await getDatabaseContext(req);
  const id = requiredId(scanId, "scanId");
  const rows = await supabaseRest(req, `job_scans?id=eq.${encodeValue(id)}&user_id=eq.${encodeValue(user.id)}`, {
    method: "DELETE",
    prefer: "return=representation"
  });
  return rows[0] || null;
}

async function recordUsageEvent(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  const eventType = cleanRequiredText(input.eventType || input.event_type, "eventType", MAX_TEXT_CHARS);
  const rows = await supabaseRest(req, "usage_events", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: user.id,
      event_type: eventType,
      scan_id: input.scanId || input.scan_id || null
    }
  });
  return rows[0] || null;
}

async function getSubscription(req) {
  const { user } = await getDatabaseContext(req);
  const rows = await supabaseRest(
    req,
    `subscriptions?user_id=eq.${encodeValue(user.id)}&select=id,user_id,status,plan,current_period_end,created_at,updated_at&limit=1`
  );
  return rows[0] || null;
}

async function recordConsent(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  const rows = await supabaseRest(req, "consent_records", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: user.id,
      consent_type: cleanRequiredText(input.consentType || input.consent_type, "consentType", MAX_TEXT_CHARS),
      consent_text: cleanRequiredText(input.consentText || input.consent_text, "consentText", 10_000),
      consent_given_at: input.consentGivenAt || input.consent_given_at || undefined
    }
  });
  return rows[0] || null;
}

async function getDatabaseContext(req) {
  const token = extractBearerToken(req);
  if (!token) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }
  const user = await requireSupabaseUser(req);
  return { token, user };
}

async function supabaseRest(req, path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error("Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const token = extractBearerToken(req);
  if (!token) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }

  const headers = {
    "apikey": config.anonKey,
    "Authorization": `Bearer ${token}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });

  const text = await response.text();
  const data = text ? parseJsonResponse(text) : null;

  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    throw error;
  }

  if (Array.isArray(data)) return data;
  if (data === null) return [];
  return [data];
}

function parseJsonResponse(text) {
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

function rejectRawSensitiveFields(input, fieldNames) {
  for (const fieldName of fieldNames) {
    if (Object.prototype.hasOwnProperty.call(input, fieldName) && input[fieldName]) {
      const error = new Error(`${fieldName} must be encrypted server-side before storage.`);
      error.statusCode = 400;
      throw error;
    }
  }
}

function requiredEncryptedText(value, fieldName) {
  const text = cleanRequiredText(value, fieldName, MAX_ENCRYPTED_TEXT_CHARS);
  // TODO: Replace this format check with authenticated encryption metadata validation
  // once the production encryption envelope is implemented.
  return text;
}

function cleanRequiredText(value, fieldName, maxLength) {
  const text = cleanOptionalText(value, maxLength);
  if (!text) {
    const error = new Error(`${fieldName} is required.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function cleanOptionalText(value, maxLength) {
  if (value === undefined || value === null) return "";
  const text = String(value).trim();
  if (text.length > maxLength) {
    const error = new Error(`Text field exceeds ${maxLength} characters.`);
    error.statusCode = 413;
    throw error;
  }
  return text;
}

function sanitizeJson(value) {
  if (value === undefined) return null;
  if (value === null) return null;
  try {
    JSON.stringify(value);
  } catch {
    const error = new Error("analysisJson must be JSON serializable.");
    error.statusCode = 400;
    throw error;
  }
  return value;
}

function requiredId(value, fieldName) {
  const text = cleanRequiredText(value, fieldName, MAX_TEXT_CHARS);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
    const error = new Error(`${fieldName} must be a valid UUID.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function clampInteger(value, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

module.exports = {
  getUserProfile,
  createUserProfileIfMissing,
  saveCv,
  getUserCv,
  deleteCv,
  saveJobScan,
  listJobScans,
  deleteJobScan,
  recordUsageEvent,
  getSubscription,
  recordConsent
};
