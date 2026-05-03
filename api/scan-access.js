const { extractBearerToken, getSupabasePublicConfig, requireSupabaseUser } = require("./supabase-auth");

const SCAN_CREDIT_COSTS = {
  quick: 2,
  full: 5,
  full_cv: 5,
  deep: 10
};

const PLAN_LIMITS = {
  free: { creditsAllowed: 8, window: "lifetime" },
  starter: { creditsAllowed: 20, window: "week" },
  pro: { creditsAllowed: 50, window: "week" },
  sprint: { creditsAllowed: 100, window: "week" }
};

const PLAN_SCAN_RULES = {
  free: {
    allowedScanTypes: ["quick"],
    deepScansAllowed: 0,
    requiresConfirmedEmail: true
  },
  starter: {
    allowedScanTypes: ["quick", "full"],
    deepScansAllowed: 0,
    requiresConfirmedEmail: false
  },
  pro: {
    allowedScanTypes: ["quick", "full", "deep"],
    deepScansAllowed: 2,
    requiresConfirmedEmail: false
  },
  sprint: {
    allowedScanTypes: ["quick", "full", "deep"],
    deepScansAllowed: null,
    requiresConfirmedEmail: false
  }
};

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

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
    email_confirmed_at: user.email_confirmed_at || user.confirmed_at || "",
    confirmed_at: user.confirmed_at || user.email_confirmed_at || "",
    user_metadata: user.user_metadata || {},
    accessToken
  };
}

async function getUserPlan(userId, accessToken) {
  const subscription = await getUserSubscription(userId, accessToken);
  if (isActiveSubscription(subscription)) return normalizePlan(subscription.plan);
  return "free";
}

async function getUserSubscription(userId, accessToken) {
  try {
    const rows = await supabaseRest(
      accessToken,
      `subscriptions?user_id=eq.${encodeValue(userId)}&select=status,plan,current_period_end&limit=1`
    );
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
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

async function getDeepScanUsage(userId, plan, accessToken) {
  const normalizedPlan = normalizePlan(plan);
  if (!PLAN_SCAN_RULES[normalizedPlan].allowedScanTypes.includes("deep")) return 0;

  const { start, end } = getCurrentWeekWindow();
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: "eq.scan_completed_deep",
    select: "id",
    created_at: `gte.${start}`
  });
  query.append("created_at", `lt.${end}`);

  const { count, rows } = await supabaseRestWithCount(accessToken, `usage_events?${query.toString()}`);
  return Number.isFinite(count) ? count : rows.length;
}

async function getCreditAllowance(userOrId, accessToken) {
  const userId = getUserId(userOrId);
  const emailConfirmed = isEmailConfirmed(userOrId);
  const subscription = await getUserSubscription(userId, accessToken);
  const currentPlan = isActiveSubscription(subscription)
    ? normalizePlan(subscription.plan)
    : "free";
  const [creditsUsed, deepScansUsed] = await Promise.all([
    getCreditUsage(userId, currentPlan, accessToken),
    getDeepScanUsage(userId, currentPlan, accessToken)
  ]);
  const creditsAllowed = PLAN_LIMITS[currentPlan].creditsAllowed;
  const creditsRemaining = creditsAllowed === null ? null : Math.max(0, creditsAllowed - creditsUsed);
  const scanRules = PLAN_SCAN_RULES[currentPlan];
  const deepScansAllowed = scanRules.deepScansAllowed;
  const deepScansRemaining = deepScansAllowed === null ? null : Math.max(0, deepScansAllowed - deepScansUsed);

  return addLegacyAllowanceAliases({
    allowed: creditsAllowed === null || creditsRemaining > 0,
    currentPlan,
    emailConfirmed,
    creditsUsed,
    creditsAllowed,
    creditsRemaining,
    creditWindow: PLAN_LIMITS[currentPlan].window,
    subscriptionStatus: subscription?.status || "none",
    scanCreditCosts: publicScanCreditCosts(),
    allowedScanTypes: publicAllowedScanTypes(scanRules.allowedScanTypes),
    deepScansUsed,
    deepScansAllowed,
    deepScansRemaining,
    requiresConfirmedEmail: scanRules.requiresConfirmedEmail
  });
}

async function canRunScan(userOrId, accessToken, scanType = "full") {
  const allowance = await getCreditAllowance(userOrId, accessToken);
  const normalizedScanType = normalizeScanType(scanType);
  const scanCreditCost = getScanCreditCost(normalizedScanType);

  if (allowance.currentPlan === "free" && !allowance.emailConfirmed) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "EMAIL_CONFIRMATION_REQUIRED",
      error: "EMAIL_CONFIRMATION_REQUIRED",
      message: "Please confirm your email before using free scans."
    });
  }

  if (!isScanTypeAllowedForPlan(allowance.currentPlan, normalizedScanType)) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "SCAN_TYPE_NOT_ALLOWED",
      error: "SCAN_TYPE_NOT_ALLOWED",
      message: disallowedScanMessage(allowance.currentPlan, normalizedScanType)
    });
  }

  if (normalizedScanType === "deep" &&
      allowance.currentPlan === "pro" &&
      allowance.deepScansAllowed !== null &&
      allowance.deepScansUsed >= allowance.deepScansAllowed) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "DEEP_SCAN_LIMIT_REACHED",
      error: "DEEP_SCAN_LIMIT_REACHED",
      message: "You've used your Pro Deep scans for this week. Upgrade to Sprint for more Deep scans."
    });
  }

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
      reason: "SCAN_LIMIT_REACHED",
      error: "SCAN_LIMIT_REACHED",
      message: "Not enough credits remaining. View plans to continue."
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

function getUserId(userOrId) {
  if (typeof userOrId === "string") return userOrId;
  if (userOrId?.id) return userOrId.id;
  return "";
}

function isEmailConfirmed(userOrId) {
  if (typeof userOrId === "string") return true;
  if (!userOrId) return false;
  if (userOrId.email_confirmed_at || userOrId.confirmed_at) return true;
  const metadata = userOrId.user_metadata || {};
  return metadata.email_verified === true || metadata.email_confirmed === true;
}

function isActiveSubscription(subscription) {
  if (!subscription) return false;
  const status = String(subscription.status || "").trim().toLowerCase();
  if (!ACTIVE_SUBSCRIPTION_STATUSES.has(status)) return false;
  if (!subscription.current_period_end) return true;
  const periodEnd = new Date(subscription.current_period_end).getTime();
  return !Number.isFinite(periodEnd) || periodEnd > Date.now();
}

function isMissingTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache");
}

function normalizeScanType(scanType) {
  const cleanType = String(scanType || "full").trim().toLowerCase();
  if (cleanType === "full_cv") return "full";
  return Object.prototype.hasOwnProperty.call(SCAN_CREDIT_COSTS, cleanType) ? cleanType : "full";
}

function isScanTypeAllowedForPlan(plan, scanType) {
  const normalizedPlan = normalizePlan(plan);
  return PLAN_SCAN_RULES[normalizedPlan].allowedScanTypes.includes(normalizeScanType(scanType));
}

function disallowedScanMessage(plan, scanType) {
  const normalizedPlan = normalizePlan(plan);
  const normalizedScanType = normalizeScanType(scanType);
  if (normalizedPlan === "starter" && normalizedScanType === "deep") {
    return "Deep scans are not included in Starter.";
  }
  if (normalizedPlan === "free" && normalizedScanType !== "quick") {
    return "Free users can only use Quick scans.";
  }
  if (normalizedScanType === "deep") return "This scan type requires Pro or Sprint.";
  return "This scan type is not included in your current plan.";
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

function publicAllowedScanTypes(scanTypes) {
  return scanTypes.map((scanType) => scanType === "full" ? "full_cv" : scanType);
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
  PLAN_SCAN_RULES,
  SCAN_CREDIT_COSTS,
  ACTIVE_SUBSCRIPTION_STATUSES,
  getAuthenticatedUser,
  getUserPlan,
  getUserSubscription,
  getCreditUsage,
  getDeepScanUsage,
  getCreditAllowance,
  canRunScan,
  recordSuccessfulScan,
  getCurrentMonthWindow,
  getCurrentWeekWindow,
  checkScanRateLimit,
  normalizePlan,
  normalizeScanType,
  getScanCreditCost,
  isScanTypeAllowedForPlan
};
