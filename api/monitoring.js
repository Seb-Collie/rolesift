const { getSupabasePublicConfig } = require("./supabase-auth");

const MAX_TEXT_CHARS = 300;
const MAX_PATH_CHARS = 500;
const MAX_METADATA_DEPTH = 4;
const MAX_METADATA_KEYS = 40;
const TELEMETRY_DATABASE_TIMEOUT_MS = 1_500;
const MAX_METADATA_ARRAY_ITEMS = 20;
const SENSITIVE_KEY_PATTERN = /(authorization|cookie|token|secret|password|stripe[-_]?signature|cv[_-]?text|resume|job[_-]?text|jobdescription|raw|prompt|response|profile[_-]?json|profile[_-]?text|email|full[_-]?name)/i;
const TABLE_NAME = "operational_error_events";

async function recordOperationalError(input = {}) {
  const payload = buildOperationalErrorPayload(input);
  if (monitoringDisabled()) return null;
  logOperationalError(payload);
  if (!canPersistMonitoring()) return null;

  try {
    const rows = await supabaseServiceRest(TABLE_NAME, {
      method: "POST",
      prefer: "return=representation",
      body: payload
    });
    return rows[0] || null;
  } catch (error) {
    if (!isMissingOperationalTableError(error)) {
      console.warn("RoleSift operational monitoring persistence failed", JSON.stringify({
        source: payload.source,
        event_type: payload.event_type,
        error: safeText(error.code || error.message || "MONITORING_WRITE_FAILED", MAX_TEXT_CHARS),
        statusCode: numericStatus(error.statusCode)
      }));
    }
    return null;
  }
}

function buildOperationalErrorPayload(input = {}) {
  return {
    source: safeIdentifier(input.source || "api"),
    event_type: safeIdentifier(input.eventType || input.event_type || "api_exception"),
    severity: safeSeverity(input.severity),
    request_id: nullableText(input.requestId || input.request_id, 120),
    user_id: nullableUuid(input.userId || input.user_id),
    status_code: nullableStatus(input.statusCode || input.status_code),
    error_code: nullableText(input.errorCode || input.error_code, 120),
    error_category: nullableText(input.errorCategory || input.error_category, 120),
    message: nullableText(input.message, MAX_TEXT_CHARS),
    path: nullableText(input.path, MAX_PATH_CHARS),
    method: nullableText(input.method, 20),
    metadata: sanitizeMetadata(input.metadata || {})
  };
}

function logOperationalError(payload) {
  const logPayload = {
    source: payload.source,
    event_type: payload.event_type,
    severity: payload.severity,
    request_id: payload.request_id,
    user_id_present: Boolean(payload.user_id),
    status_code: payload.status_code,
    error_code: payload.error_code,
    error_category: payload.error_category,
    path: payload.path,
    method: payload.method,
    metadata: payload.metadata
  };
  console.warn("RoleSift operational error", JSON.stringify(logPayload));
}

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error("Operational monitoring is not configured.");
    error.statusCode = config.configured ? 503 : 404;
    throw error;
  }

  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetchTelemetry(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data, response.status));
    error.statusCode = response.status;
    throw error;
  }
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

async function fetchTelemetry(url, options) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), TELEMETRY_DATABASE_TIMEOUT_MS) : null;
  try {
    return await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function sanitizeMetadata(value, depth = 0) {
  if (depth > MAX_METADATA_DEPTH) return "[max_depth]";
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return safeText(value, MAX_TEXT_CHARS);
  if (Array.isArray(value)) {
    return value.slice(0, MAX_METADATA_ARRAY_ITEMS).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value !== "object") return safeText(String(value), MAX_TEXT_CHARS);

  const result = {};
  for (const [key, item] of Object.entries(value).slice(0, MAX_METADATA_KEYS)) {
    const safeKey = safeMetadataKey(key);
    if (!safeKey || SENSITIVE_KEY_PATTERN.test(safeKey)) continue;
    result[safeKey] = sanitizeMetadata(item, depth + 1);
  }
  return result;
}

function safeMetadataKey(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_.:-]/g, "_")
    .slice(0, 80);
}

function safeIdentifier(value) {
  const cleanValue = String(value || "")
    .replace(/[^a-zA-Z0-9_.:/-]/g, "_")
    .slice(0, 120);
  return cleanValue || "unknown";
}

function safeSeverity(value) {
  const cleanValue = String(value || "error").trim().toLowerCase();
  return ["info", "warning", "error", "critical"].includes(cleanValue) ? cleanValue : "error";
}

function nullableText(value, maxChars) {
  const cleanValue = safeText(value, maxChars);
  return cleanValue || null;
}

function safeText(value, maxChars) {
  return String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

function nullableUuid(value) {
  const cleanValue = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanValue)
    ? cleanValue
    : null;
}

function nullableStatus(value) {
  const numeric = numericStatus(value);
  return numeric || null;
}

function numericStatus(value) {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= 100 && numeric <= 599 ? numeric : 0;
}

function canPersistMonitoring() {
  const config = getSupabasePublicConfig();
  return Boolean(config.configured && String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim());
}

function monitoringDisabled() {
  return ["1", "true", "yes", "on"].includes(String(process.env.ROLESIFT_DISABLE_OPERATIONAL_MONITORING || "").trim().toLowerCase());
}

function isMissingOperationalTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    error?.statusCode === 406 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache") ||
    message.includes(TABLE_NAME);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data, status) {
  if (!data || typeof data !== "object") return `Supabase monitoring request failed with HTTP ${status}.`;
  return data.message || data.hint || `Supabase monitoring request failed with HTTP ${status}.`;
}

module.exports = {
  recordOperationalError,
  sanitizeMetadata
};
