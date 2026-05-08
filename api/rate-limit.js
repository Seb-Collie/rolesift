const crypto = require("node:crypto");

const buckets = new Map();
let lastSweepAt = 0;

function enforceRateLimit(req, res, options = {}) {
  const result = checkRateLimit(req, options);
  if (result.allowed) return true;
  sendRateLimitResponse(res, result, options);
  return false;
}

function checkRateLimit(req, options = {}) {
  const namespace = safeNamespace(options.namespace || "global");
  const windowMs = Math.max(1000, Number(options.windowMs || 60_000));
  const max = Math.max(1, Math.floor(Number(options.max || 60)));
  const rawKey = options.key || options.userId || clientIp(req) || "unknown";
  const bucketKey = `${namespace}:${hashKey(rawKey)}`;
  const now = Date.now();

  sweepExpiredBuckets(now);

  const current = buckets.get(bucketKey);
  if (!current || current.resetAt <= now || current.windowMs !== windowMs) {
    buckets.set(bucketKey, {
      count: 1,
      resetAt: now + windowMs,
      windowMs
    });
    return {
      allowed: true,
      limit: max,
      remaining: max - 1,
      retryAfterSeconds: 0
    };
  }

  if (current.count >= max) {
    return {
      allowed: false,
      limit: max,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    };
  }

  current.count += 1;
  buckets.set(bucketKey, current);
  return {
    allowed: true,
    limit: max,
    remaining: Math.max(0, max - current.count),
    retryAfterSeconds: 0
  };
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
    message: options.message || "Too many requests. Please try again shortly.",
    retryAfterSeconds
  }));
}

function firstHeader(req, name) {
  const value = req?.headers?.[name];
  if (Array.isArray(value)) return String(value[0] || "").trim();
  return String(value || "").trim();
}

function hashKey(value) {
  return crypto.createHash("sha256").update(String(value || "unknown")).digest("hex").slice(0, 24);
}

function safeNamespace(value) {
  return String(value || "global").replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 80) || "global";
}

function sweepExpiredBuckets(now) {
  if (now - lastSweepAt < 60_000 && buckets.size < 5000) return;
  lastSweepAt = now;
  for (const [key, bucket] of buckets) {
    if (!bucket || bucket.resetAt <= now) buckets.delete(key);
  }
}

module.exports = {
  checkRateLimit,
  clientIp,
  enforceRateLimit,
  hasBearerToken
};
