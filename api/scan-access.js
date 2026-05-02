const { extractBearerToken, getSupabasePublicConfig, requireSupabaseUser } = require("./supabase-auth");

const SCAN_CREDIT_COSTS = {
  quick: 2,
  full: 5,
  full_cv: 5,
  deep: 10
};

const PLAN_LIMITS = {
  free: { creditsAllowed: 6, window: "lifetime" },
  starter: { creditsAllowed: 20, window: "week" },
  pro: { creditsAllowed: 50, window: "week" },
  sprint: { creditsAllowed: 100, window: "week" }
};

const RATE_LIMITS = [
  { windowMs: 60_000, maxAttempts: 5 },
  { windowMs: 60 * 60_000, maxAttempts: 30 }
];

const scanAttemptsByUser = new Map();

async function getAuthenticatedUser(req) {
  const accessToken = extractBearerToken(req);
  const user = await requireSupabaseUser(req);
  return {
    id: user.id,
    email: user.email || "",
    accessToken
  };
}

async function getUserPlan(userId, accessToken) {
  const rows = await supabaseRest(accessToken, `profiles?user_id=eq.${encodeValue(userId)}&select=plan&limit=1`);
  const plan = normalizePlan(rows[0]?.plan || "free");
  return plan;
}

async function getCreditUsage(userId, plan, accessToken) {
  const normalizedPlan = normalizePlan(plan);
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: "eq.scan_credit_used",
    select: "id"
  });

  if (PLAN_LIMITS[normalizedPlan].window === "week") {
    const { start, end } = getCurrentWeekWindow();
    query.set("created_at", `gte.${start}`);
    query.append("created_at", `lt.${end}`);
  }

  const { count, rows } = await supabaseRestWithCount(accessToken, `usage_events?${query.toString()}`);
  return Number.isFinite(count) ? count : rows.length;
}

async function getCreditAllowance(userId, accessToken) {
  const currentPlan = await getUserPlan(userId, accessToken);
  const creditsUsed = await getCreditUsage(userId, currentPlan, accessToken);
  const creditsAllowed = PLAN_LIMITS[currentPlan].creditsAllowed;
  const creditsRemaining = creditsAllowed === null ? null : Math.max(0, creditsAllowed - creditsUsed);

  return addLegacyAllowanceAliases({
    allowed: creditsAllowed === null || creditsRemaining > 0,
    currentPlan,
    creditsUsed,
    creditsAllowed,
    creditsRemaining,
    creditWindow: PLAN_LIMITS[currentPlan].window,
    scanCreditCosts: publicScanCreditCosts()
  });
}

async function canRunScan(userId, accessToken, scanType = "full") {
  const allowance = await getCreditAllowance(userId, accessToken);
  const normalizedScanType = normalizeScanType(scanType);
  const scanCreditCost = getScanCreditCost(normalizedScanType);

  if (allowance.creditsAllowed === null) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: true,
      scanType: normalizedScanType,
      scanCreditCost
    });
  }

  if (allowance.creditsRemaining < scanCreditCost) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "SCAN_LIMIT_REACHED"
    });
  }

  return addLegacyAllowanceAliases({
    ...allowance,
    allowed: true,
    scanType: normalizedScanType,
    scanCreditCost
  });
}

async function recordSuccessfulScan(userId, accessToken, scanId = null, scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  const creditCost = getScanCreditCost(normalizedScanType);
  const payload = [{
    user_id: userId,
    event_type: `scan_completed_${normalizedScanType}`,
    scan_id: scanId || null
  }];

  for (let index = 0; index < creditCost; index += 1) {
    payload.push({
      user_id: userId,
      event_type: "scan_credit_used",
      scan_id: scanId || null
    });
  }

  const rows = await supabaseRest(accessToken, "usage_events", {
    method: "POST",
    prefer: "return=representation",
    body: payload
  });
  return rows[0] || null;
}

function checkScanRateLimit(userId) {
  const now = Date.now();
  const existing = scanAttemptsByUser.get(userId) || [];
  const retained = existing.filter((timestamp) => now - timestamp < RATE_LIMITS[RATE_LIMITS.length - 1].windowMs);

  for (const limit of RATE_LIMITS) {
    const attempts = retained.filter((timestamp) => now - timestamp < limit.windowMs).length;
    if (attempts >= limit.maxAttempts) {
      scanAttemptsByUser.set(userId, retained);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((limit.windowMs - (now - retained[0])) / 1000))
      };
    }
  }

  retained.push(now);
  scanAttemptsByUser.set(userId, retained);
  return { allowed: true };
}

function getCurrentMonthWindow(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return { start: start.toISOString(), end: end.toISOString() };
}

function getCurrentWeekWindow(now = new Date()) {
  const current = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  const day = current.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  const start = new Date(current);
  start.setUTCDate(current.getUTCDate() - daysSinceMonday);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 7);
  return { start: start.toISOString(), end: end.toISOString() };
}

async function supabaseRest(accessToken, path, options = {}) {
  const { rows } = await supabaseRestWithCount(accessToken, path, options);
  return rows;
}

async function supabaseRestWithCount(accessToken, path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }
  if (!accessToken) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }

  const headers = {
    "apikey": config.anonKey,
    "Authorization": `Bearer ${accessToken}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;
  else if (options.method === undefined || options.method === "GET") headers.Prefer = "count=exact";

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

  const count = parseContentRangeCount(response.headers.get("content-range"));
  return {
    rows: Array.isArray(data) ? data : data ? [data] : [],
    count
  };
}

function parseContentRangeCount(value) {
  const match = String(value || "").match(/\/(\d+|\*)$/);
  if (!match || match[1] === "*") return NaN;
  const count = Number(match[1]);
  return Number.isFinite(count) ? count : NaN;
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

function normalizePlan(plan) {
  const cleanPlan = String(plan || "free").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PLAN_LIMITS, cleanPlan) ? cleanPlan : "free";
}

function normalizeScanType(scanType) {
  const cleanType = String(scanType || "full").trim().toLowerCase();
  if (cleanType === "full_cv") return "full";
  return Object.prototype.hasOwnProperty.call(SCAN_CREDIT_COSTS, cleanType) ? cleanType : "full";
}

function getScanCreditCost(scanType) {
  return SCAN_CREDIT_COSTS[normalizeScanType(scanType)] || SCAN_CREDIT_COSTS.full;
}

function publicScanCreditCosts() {
  return {
    quick: SCAN_CREDIT_COSTS.quick,
    full_cv: SCAN_CREDIT_COSTS.full_cv,
    deep: SCAN_CREDIT_COSTS.deep
  };
}

function addLegacyAllowanceAliases(allowance) {
  return {
    ...allowance,
    scansUsed: allowance.creditsUsed,
    scansAllowed: allowance.creditsAllowed,
    scansRemaining: allowance.creditsRemaining
  };
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

module.exports = {
  PLAN_LIMITS,
  SCAN_CREDIT_COSTS,
  getAuthenticatedUser,
  getUserPlan,
  getCreditUsage,
  getCreditAllowance,
  canRunScan,
  recordSuccessfulScan,
  getCurrentMonthWindow,
  getCurrentWeekWindow,
  checkScanRateLimit,
  normalizePlan,
  normalizeScanType,
  getScanCreditCost
};
