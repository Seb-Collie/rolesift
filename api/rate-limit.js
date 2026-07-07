const crypto = require("node:crypto");
const { getSupabasePublicConfig } = require("./supabase-auth");

const localBuckets = new Map();
let lastSweepAt = 0;
const RATE_LIMIT_DATABASE_TIMEOUT_MS = 2_500;

async function enforceRateLimit(req, res, options = {}) {
  try {
    const result = await checkRateLimit(req, options);
    if (result.allowed) return true;
    sendRateLimitResponse(res, result, options);
    return false;
  } catch (error) {
    sendRateLimitUnavailableResponse(res, error, options);
    return false;
  }
}

async function checkRateLimit(req, options = {}) {
  const namespace = safeNamespace(options.namespace || "global");
  const windowMs = Math.max(1000, Number(options.windowMs || 60_000));
  const max = Math.max(1, Math.floor(Number(options.max || 60)));
  const rawKey = options.key || options.userId || clientIp(req) || "unknown";
  const keyHash = hashKey(rawKey);

  if (useLocalRateLimitStore(options)) {
    return checkLocalRateLimit(namespace, keyHash, windowMs, max);
  }

  return consumePersistentRateLimit(namespace, keyHash, windowMs, max);
}

function hasBearerToken(req) {
  return /^Bearer\s+\S+/i.test(String(req?.headers?.authorization || ""));
}

function clientIp(req) {
  const forwarded = firstHeader(req, "x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return firstHeader(req, "x-real-ip") ||
    req?.socket?.remoteAddress ||
    req?.connection?.remoteAddress ||
    "unknown";
}

function sendRateLimitResponse(res, result, options = {}) {
  const retryAfterSeconds = Math.max(1, Number(result.retryAfterSeconds || 1));
  res.setHeader("Retry-After", String(retryAfterSeconds));
  res.writeHead(429, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify({
    ok: false,
    error: "RATE_LIMITED",
    message: options.message || "Too many requests. Please wait before trying again.",
    retryAfterSeconds,
    ...responseIdentifiers(options)
  }));
}

function sendRateLimitUnavailableResponse(res, error, options = {}) {
  res.writeHead(503, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify({
    ok: false,
    error: "RATE_LIMIT_UNAVAILABLE",
    message: "Abuse protection is temporarily unavailable. Please try again shortly.",
    ...responseIdentifiers(options)
  }));
}

function responseIdentifiers(options = {}) {
  const requestId = safeResponseIdentifier(options.requestId || options.correlationId || "");
  if (!requestId) return {};
  return {
    request_id: requestId,
    correlation_id: safeResponseIdentifier(options.correlationId || requestId) || requestId,
    settlement_state: options.settlementState === "pending" ? "pending" : "not_started",
    reconciliation_required: options.settlementState === "pending"
  };
}

function safeResponseIdentifier(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
}

async function consumePersistentRateLimit(namespace, keyHash, windowMs, max) {
  const rows = await supabaseServiceRest("rpc/consume_api_rate_limit", {
    method: "POST",
    prefer: "return=representation",
    body: {
      target_namespace: namespace,
      target_key_hash: keyHash,
      target_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)),
      target_max_attempts: max
    }
  });
  const row = rows[0] || {};
  return {
    allowed: row.allowed === true,
    limit: Number(row.limit_count || max),
    remaining: Math.max(0, Number(row.remaining_count || 0)),
    retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds || 0)),
    store: "supabase"
  };
}

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase rate limiting is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceRoleKey) {
    const error = new Error("SUPABASE_SERVICE_ROLE_KEY is required for shared rate limiting.");
    error.statusCode = 503;
    throw error;
  }

  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), RATE_LIMIT_DATABASE_TIMEOUT_MS) : null;
  let response;
  try {
    response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      ...(controller ? { signal: controller.signal } : {})
    });
  } catch (error) {
    if (error?.name !== "AbortError") throw error;
    const timeoutError = new Error("Rate-limit database request timed out.");
    timeoutError.statusCode = 503;
    timeoutError.code = "RATE_LIMIT_UNAVAILABLE";
    throw timeoutError;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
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

function checkLocalRateLimit(namespace, keyHash, windowMs, max) {
  const bucketKey = `${namespace}:${keyHash}`;
  const now = Date.now();

  sweepExpiredBuckets(now);

  const current = localBuckets.get(bucketKey);
  if (!current || current.resetAt <= now || current.windowMs !== windowMs) {
    localBuckets.set(bucketKey, {
      count: 1,
      resetAt: now + windowMs,
      windowMs
    });
    return {
      allowed: true,
      limit: max,
      remaining: max - 1,
      retryAfterSeconds: 0,
      store: "memory"
    };
  }

  if (current.count >= max) {
    return {
      allowed: false,
      limit: max,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      store: "memory"
    };
  }

  current.count += 1;
  localBuckets.set(bucketKey, current);
  return {
    allowed: true,
    limit: max,
    remaining: Math.max(0, max - current.count),
    retryAfterSeconds: 0,
    store: "memory"
  };
}

function useLocalRateLimitStore(options = {}) {
  if (options.store === "memory") return true;
  if (process.env.ROLESIFT_RATE_LIMIT_STORE === "memory") return true;
  if (process.env.ROLESIFT_RATE_LIMIT_LOCAL_FALLBACK === "true" && !isProductionRuntime()) {
    const config = getSupabasePublicConfig();
    return !config.configured || !String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  }
  return false;
}

function isProductionRuntime() {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function firstHeader(req, name) {
  const value = req?.headers?.[name];
  if (Array.isArray(value)) return String(value[0] || "").trim();
  return String(value || "").trim();
}

function hashKey(value) {
  return crypto.createHash("sha256").update(String(value || "unknown")).digest("hex");
}

function safeNamespace(value) {
  return String(value || "global").replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 120) || "global";
}

function sweepExpiredBuckets(now) {
  if (now - lastSweepAt < 60_000 && localBuckets.size < 5000) return;
  lastSweepAt = now;
  for (const [key, bucket] of localBuckets) {
    if (!bucket || bucket.resetAt <= now) localBuckets.delete(key);
  }
}

function parseJsonResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Rate-limit database response was not valid JSON.");
    error.statusCode = 502;
    throw error;
  }
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Rate-limit database request failed.";
  return data.message || data.hint || "Rate-limit database request failed.";
}

module.exports = {
  checkRateLimit,
  clientIp,
  enforceRateLimit,
  hasBearerToken
};
