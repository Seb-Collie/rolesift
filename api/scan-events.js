const { getSupabasePublicConfig } = require("./supabase-auth");

const TABLE_NAME = "scan_events";
const MAX_TEXT_CHARS = 120;
const MAX_DOMAIN_CHARS = 255;
const MAX_METADATA_KEYS = 40;
const TELEMETRY_DATABASE_TIMEOUT_MS = 1_500;

const EVENT_STATUSES = {
  scan_started: "started",
  payload_validated: "validated",
  credits_reserved: "reserved",
  ai_request_started: "started",
  ai_request_completed: "completed",
  scan_saved: "saved",
  credits_committed: "committed",
  scan_failed: "failed",
  credits_refunded: "refunded"
};

const ALLOWED_EVENT_TYPES = new Set(Object.keys(EVENT_STATUSES));
const ALLOWED_STATUSES = new Set(Object.values(EVENT_STATUSES));
const ALLOWED_SCAN_LEVELS = new Set(["quick", "full", "deep"]);
const SAFE_METADATA_KEYS = new Set([
  "cacheHit",
  "cacheStored",
  "cached",
  "creditCost",
  "creditWindow",
  "creditsCharged",
  "creditsRemaining",
  "creditsToCharge",
  "currentPlan",
  "cvChars",
  "descriptionState",
  "duplicateReservation",
  "durationMs",
  "errorCategory",
  "extractionMethod",
  "failedStage",
  "idempotencyState",
  "jobChars",
  "maxOutputTokens",
  "model",
  "openAiMs",
  "ownsReservation",
  "parseMs",
  "planSource",
  "privateBeta",
  "previousTierCost",
  "profileContext",
  "profilePresent",
  "promptApproxChars",
  "providerErrorType",
  "providerStatus",
  "reservationEventId",
  "reservationIdempotencyState",
  "responseApproxChars",
  "responseTextApproxChars",
  "scanQuality",
  "sourceMode",
  "statusCode",
  "targetTierCost",
  "totalMs",
  "upgradeApplied",
  "upgradeCreditDiscount",
  "upgradeFromScanType",
  "validationReason"
]);

async function recordScanStarted(input = {}) {
  return recordScanEvent({ ...input, eventType: "scan_started" });
}

async function recordPayloadValidated(input = {}) {
  return recordScanEvent({ ...input, eventType: "payload_validated" });
}

async function recordCreditsReserved(input = {}) {
  return recordScanEvent({ ...input, eventType: "credits_reserved" });
}

async function recordAiRequestStarted(input = {}) {
  return recordScanEvent({ ...input, eventType: "ai_request_started", provider: input.provider || "openai" });
}

async function recordAiRequestCompleted(input = {}) {
  return recordScanEvent({ ...input, eventType: "ai_request_completed", provider: input.provider || "openai" });
}

async function recordScanSaved(input = {}) {
  return recordScanEvent({ ...input, eventType: "scan_saved" });
}

async function recordCreditsCommitted(input = {}) {
  return recordScanEvent({ ...input, eventType: "credits_committed" });
}

async function recordScanFailed(input = {}) {
  return recordScanEvent({ ...input, eventType: "scan_failed" });
}

async function recordCreditsRefunded(input = {}) {
  return recordScanEvent({ ...input, eventType: "credits_refunded" });
}

async function recordScanEvent(input = {}) {
  const payload = buildScanEventPayload(input);
  if (!payload || scanEventsDisabled() || !canPersistScanEvents()) return null;

  try {
    const rows = await supabaseServiceRest(TABLE_NAME, {
      method: "POST",
      prefer: "return=representation",
      body: payload
    });
    return rows[0] || null;
  } catch (error) {
    if (debugScanEventsEnabled() && !isMissingScanEventsTableError(error)) {
      console.warn("RoleSift scan event persistence failed", JSON.stringify({
        event_type: payload.event_type,
        request_id: payload.request_id,
        user_id_present: Boolean(payload.user_id),
        error: safeText(error.code || error.message || "SCAN_EVENT_WRITE_FAILED", MAX_TEXT_CHARS),
        statusCode: numericStatus(error.statusCode)
      }));
    }
    return null;
  }
}

function buildScanEventPayload(input = {}) {
  const eventType = safeEventType(input.eventType || input.event_type);
  const userId = nullableUuid(input.userId || input.user_id);
  if (!eventType || !userId) return null;

  return {
    user_id: userId,
    scan_id: nullableUuid(input.scanId || input.scan_id || input.scanResultId || input.scan_result_id),
    request_id: nullableText(sanitizeRequestId(input.requestId || input.request_id), MAX_TEXT_CHARS),
    event_type: eventType,
    provider: nullableIdentifier(input.provider),
    source_domain: nullableDomain(input.sourceDomain || input.source_domain),
    scan_level: nullableScanLevel(input.scanLevel || input.scan_level || input.scanType || input.scan_type),
    status: safeStatus(input.status) || EVENT_STATUSES[eventType],
    error_code: nullableIdentifier(input.errorCode || input.error_code),
    metadata: sanitizeScanEventMetadata(input.metadata || {})
  };
}

function sanitizeScanEventMetadata(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [key, item] of Object.entries(value).slice(0, MAX_METADATA_KEYS)) {
    if (!SAFE_METADATA_KEYS.has(key)) continue;
    const safeValue = sanitizeMetadataValue(key, item);
    if (safeValue !== null && safeValue !== undefined && safeValue !== "") {
      result[key] = safeValue;
    }
  }
  return result;
}

function sanitizeMetadataValue(key, value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  if (value === null || value === undefined) return null;

  if (key === "providerStatus" || key === "statusCode") {
    return numericStatus(value) || null;
  }
  if (key.endsWith("Chars") || key.endsWith("Tokens") || key.endsWith("Ms") || /credits?|cost|tier/i.test(key)) {
    return safeInteger(value);
  }
  if (key === "cacheHit" || key === "cacheStored" || key === "cached" || key === "profilePresent" || key === "privateBeta" || key === "duplicateReservation" || key === "ownsReservation" || key === "upgradeApplied") {
    return Boolean(value);
  }
  return safeIdentifier(value);
}

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error("Scan event persistence is not configured.");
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

function safeEventType(value) {
  const cleanValue = String(value || "").trim().toLowerCase();
  return ALLOWED_EVENT_TYPES.has(cleanValue) ? cleanValue : "";
}

function safeStatus(value) {
  const cleanValue = String(value || "").trim().toLowerCase();
  return ALLOWED_STATUSES.has(cleanValue) ? cleanValue : "";
}

function nullableScanLevel(value) {
  const cleanValue = String(value || "").trim().toLowerCase();
  const normalized = cleanValue === "full_cv" ? "full" : cleanValue;
  return ALLOWED_SCAN_LEVELS.has(normalized) ? normalized : null;
}

function nullableIdentifier(value) {
  const cleanValue = safeIdentifier(value);
  return cleanValue || null;
}

function safeIdentifier(value) {
  return String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9_.:/-]/g, "_")
    .slice(0, MAX_TEXT_CHARS);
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

function sanitizeRequestId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, MAX_TEXT_CHARS);
}

function nullableDomain(value) {
  const cleanValue = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^\/\//, "")
    .split(/[/?#:]/)[0]
    .replace(/[^a-z0-9.-]/g, "")
    .replace(/\.+$/, "")
    .slice(0, MAX_DOMAIN_CHARS);
  return cleanValue || null;
}

function nullableUuid(value) {
  const cleanValue = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanValue)
    ? cleanValue
    : null;
}

function safeInteger(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.max(0, Math.round(numeric));
}

function numericStatus(value) {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= 100 && numeric <= 599 ? numeric : 0;
}

function canPersistScanEvents() {
  const config = getSupabasePublicConfig();
  return Boolean(config.configured && String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim());
}

function scanEventsDisabled() {
  return ["1", "true", "yes", "on"].includes(String(process.env.ROLESIFT_DISABLE_SCAN_EVENTS || "").trim().toLowerCase());
}

function debugScanEventsEnabled() {
  return ["1", "true", "yes", "on"].includes(String(process.env.ROLESIFT_DEBUG_SCAN_EVENTS || "").trim().toLowerCase());
}

function isMissingScanEventsTableError(error) {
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
  if (!data || typeof data !== "object") return `Supabase scan event request failed with HTTP ${status}.`;
  return data.message || data.hint || `Supabase scan event request failed with HTTP ${status}.`;
}

module.exports = {
  recordScanStarted,
  recordPayloadValidated,
  recordCreditsReserved,
  recordAiRequestStarted,
  recordAiRequestCompleted,
  recordScanSaved,
  recordCreditsCommitted,
  recordScanFailed,
  recordCreditsRefunded,
  recordScanEvent,
  buildScanEventPayload,
  sanitizeScanEventMetadata
};
