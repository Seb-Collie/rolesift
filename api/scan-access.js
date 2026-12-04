const { extractBearerToken, getSupabasePublicConfig, requireSupabaseUser } = require("./supabase-auth");
const {
  PLAN_CONFIG: SHARED_PLAN_CONFIG,
  normalizePlanKey,
  planDisplayName: sharedPlanDisplayName
} = require("../src/lib/shared");
const { requireValidAcquisitionConfig } = require("./acquisition-config");
const { ACTIVE_SUBSCRIPTION_STATUSES } = require("./stripe-subscription-policy");

const SCAN_CREDIT_COSTS = {
  quick: 2,
  full: 5,
  full_cv: 5,
  deep: 10
};

const BETA_PRO_PLAN = "beta_pro";
const PRIVATE_BETA_PLAN = "beta";
const BETA_PRO_TRIAL_DAYS = 7;
const BETA_PRO_WEEKLY_CREDITS = 50;
const BETA_PRO_APPLICATION_STRATEGY_CAP = 2;
const PRIVATE_BETA_QUICK_SCAN_COST = SCAN_CREDIT_COSTS.quick;
const PRIVATE_BETA_PROFILE_MATCH_SCAN_COST = SCAN_CREDIT_COSTS.full_cv;
const PRIVATE_BETA_DEEP_SCAN_COST = SCAN_CREDIT_COSTS.deep;
const INVITE_ACCESS_LABEL = "Invite Access";
const EARLY_ACCESS_PRO_LABEL = "Early Access Pro";

const PLAN_LIMITS = {
  free: { creditsAllowed: SHARED_PLAN_CONFIG.free.lifetimeCredits, window: "lifetime" },
  beta: { creditsAllowed: 0, window: "private_beta" },
  starter: { creditsAllowed: SHARED_PLAN_CONFIG.starter.weeklyCredits, window: "week" },
  beta_pro: { creditsAllowed: BETA_PRO_WEEKLY_CREDITS, window: "week" },
  plus: { creditsAllowed: SHARED_PLAN_CONFIG.plus.weeklyCredits, window: "week" },
  pro: { creditsAllowed: SHARED_PLAN_CONFIG.pro.weeklyCredits, window: "week" }
};

const PLAN_SCAN_RULES = {
  free: {
    allowedScanTypes: ["quick"],
    deepScansAllowed: 0,
    requiresConfirmedEmail: true
  },
  beta: {
    allowedScanTypes: ["quick"],
    deepScansAllowed: 0,
    requiresConfirmedEmail: false
  },
  starter: {
    allowedScanTypes: ["quick", "full"],
    deepScansAllowed: 0,
    requiresConfirmedEmail: false
  },
  beta_pro: {
    allowedScanTypes: ["quick", "full", "deep"],
    deepScansAllowed: BETA_PRO_APPLICATION_STRATEGY_CAP,
    requiresConfirmedEmail: false
  },
  plus: {
    allowedScanTypes: ["quick", "full", "deep"],
    deepScansAllowed: 2,
    requiresConfirmedEmail: false
  },
  pro: {
    allowedScanTypes: ["quick", "full", "deep"],
    deepScansAllowed: null,
    requiresConfirmedEmail: false
  }
};

const SCAN_DATABASE_TIMEOUT_MS = 6_000;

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

async function getUserPlan(userOrId, accessToken) {
  const resolution = await resolveUserPlan(userOrId, accessToken);
  return resolution.currentPlan;
}

async function getUserSubscription(userId, accessToken) {
  try {
    const rows = await supabaseRest(
      accessToken,
      `subscriptions?user_id=eq.${encodeValue(userId)}&select=status,plan,current_period_end,current_period_start,billing_model,billing_review_required&limit=1`
    );
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

async function resolveUserPlan(userOrId, accessToken) {
  const userId = getUserId(userOrId);
  const [subscription, betaTrial, betaAccessRow] = await Promise.all([
    getUserSubscription(userId, accessToken),
    getUserBetaTrial(userId),
    getUserBetaAccess(userOrId, accessToken)
  ]);
  const beta = normalizeBetaTrial(betaTrial);
  const betaAccess = normalizeBetaAccess(betaAccessRow);

  if (beta.shouldMarkExpired) {
    markBetaExpired(userId).catch(() => {});
  }

  if (isActiveSubscription(subscription)) {
    return {
      currentPlan: normalizePlan(subscription.plan),
      planSource: "subscription",
      subscription,
      betaTrial: beta,
      betaAccess
    };
  }

  if (beta.active) {
    return {
      currentPlan: BETA_PRO_PLAN,
      planSource: "beta",
      subscription,
      betaTrial: beta,
      betaAccess
    };
  }

  if (betaAccess.active) {
    return {
      currentPlan: PRIVATE_BETA_PLAN,
      planSource: "beta_access",
      subscription,
      betaTrial: beta,
      betaAccess
    };
  }

  return {
    currentPlan: "free",
    planSource: betaAccess.exists ? "private_beta_blocked" : beta.exists ? "expired_beta" : "private_beta_unapproved",
    subscription,
    betaTrial: beta,
    betaAccess
  };
}

async function getUserBetaTrial(userId) {
  try {
    const rows = await supabaseServiceRest(
      `beta_trials?user_id=eq.${encodeValue(userId)}&select=id,user_id,email,status,started_at,expires_at,created_at,updated_at&order=created_at.desc&limit=1`
    );
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return null;
    throw error;
  }
}

async function getUserBetaAccess(userOrId, accessToken) {
  const email = await resolveUserEmail(userOrId, accessToken);
  if (!email) return null;
  const normalizedEmail = cleanEmail(email);
  try {
    const exactRows = await supabaseServiceRest(
      `beta_access?email=eq.${encodeValue(normalizedEmail)}&select=*&limit=1`
    );
    if (exactRows[0]) return exactRows[0];
    const caseInsensitiveRows = await supabaseServiceRest(
      `beta_access?email=ilike.${encodeValue(escapePostgrestLike(normalizedEmail))}&select=*&limit=5`
    );
    return caseInsensitiveRows.find((row) => cleanEmail(row.email || "") === normalizedEmail) || null;
  } catch (error) {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) {
      return {
        lookup_failed: true,
        status: isMissingTableError(error) ? "table_missing" : "service_unavailable",
        email: normalizedEmail
      };
    }
    throw error;
  }
}

async function resolveUserEmail(userOrId, accessToken) {
  const direct = getUserEmail(userOrId);
  if (direct) return direct;
  const userId = getUserId(userOrId);
  if (!userId) return "";

  try {
    const rows = await supabaseServiceRest(
      `profiles?user_id=eq.${encodeValue(userId)}&select=email&limit=1`
    );
    if (rows[0]?.email) return rows[0].email;
  } catch (error) {
    if (!isMissingTableError(error) && !isServiceRoleUnavailable(error)) throw error;
  }

  if (!accessToken) return "";
  try {
    const rows = await supabaseRest(
      accessToken,
      `profiles?user_id=eq.${encodeValue(userId)}&select=email&limit=1`
    );
    return rows[0]?.email || "";
  } catch {
    return "";
  }
}

async function markBetaExpired(userId) {
  await supabaseServiceRest(`beta_trials?user_id=eq.${encodeValue(userId)}&status=eq.active`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: { status: "expired" }
  });
  await recordTrustedUsageEvent(userId, "beta_trial_expired").catch(() => {});
}

async function recordBetaUsageEvent(userId, eventType) {
  try {
    await recordTrustedUsageEvent(userId, eventType);
  } catch (error) {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return false;
    return false;
  }
  return true;
}

async function recordTrustedUsageEvent(userId, eventType) {
  await supabaseServiceRest("usage_events", {
    method: "POST",
    prefer: "return=minimal",
    body: {
      user_id: userId,
      event_type: eventType,
      scan_id: null
    }
  });
}

async function getCreditUsage(userId, plan, accessToken) {
  const usage = await getCreditUsageDetails(userId, plan, accessToken);
  return usage.creditsUsed;
}

async function getCreditUsageDetails(userId, plan, accessToken) {
  const normalizedPlan = normalizePlan(plan);
  const ledgerUsage = await getCreditLedgerUsage(userId, normalizedPlan).catch((error) => {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return null;
    throw error;
  });
  if (ledgerUsage) return ledgerUsage;

  return {
    creditsUsed: await getLegacyCreditUsage(userId, normalizedPlan, accessToken),
    creditsGranted: 0,
    testCreditGrant: 0,
    source: "usage_events_legacy"
  };
}

async function getLegacyCreditUsage(userId, plan, accessToken) {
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
  const usage = await getDeepScanUsageDetails(userId, plan, accessToken);
  return usage.deepScansUsed;
}

async function getDeepScanUsageDetails(userId, plan, accessToken) {
  const normalizedPlan = normalizePlan(plan);
  if (!PLAN_SCAN_RULES[normalizedPlan].allowedScanTypes.includes("deep")) {
    return { deepScansUsed: 0, source: "not_applicable" };
  }
  const ledgerUsage = await getCreditLedgerDeepScanUsage(userId, normalizedPlan).catch((error) => {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return null;
    throw error;
  });
  if (ledgerUsage) return ledgerUsage;

  return {
    deepScansUsed: await getLegacyDeepScanUsage(userId, accessToken),
    source: "usage_events_legacy"
  };
}

async function getLegacyDeepScanUsage(userId, accessToken) {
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
  const acquisition = requireValidAcquisitionConfig();
  const userId = getUserId(userOrId);
  const emailConfirmed = isEmailConfirmed(userOrId);
  await recoverStaleScanCreditReservations(userId);
  const planResolution = await resolveUserPlan(userOrId, accessToken);
  const subscription = planResolution.subscription;
  const currentPlan = planResolution.currentPlan;
  const scanQuota = currentPlan === "pro" && subscription?.billing_model === "pro_200_monthly"
    ? await getMonthlyScanQuota(userId) : null;
  if (currentPlan === PRIVATE_BETA_PLAN) {
    const creditUsage = await getCreditUsageDetails(userId, currentPlan, accessToken);
    return addLegacyAllowanceAliases(privateBetaAllowance({
      planResolution,
      emailConfirmed,
      creditUsage,
      acquisition
    }));
  }
  const [creditUsage, deepUsage] = await Promise.all([
    getCreditUsageDetails(userId, currentPlan, accessToken),
    getDeepScanUsageDetails(userId, currentPlan, accessToken)
  ]);
  const creditsUsed = creditUsage.creditsUsed;
  const creditsGranted = Number(creditUsage.creditsGranted || 0);
  const testCreditGrant = Number(creditUsage.testCreditGrant || 0);
  const deepScansUsed = deepUsage.deepScansUsed;
  const baseCreditsAllowed = scanQuota ? null : PLAN_LIMITS[currentPlan].creditsAllowed;
  const creditsAllowed = baseCreditsAllowed === null ? null : baseCreditsAllowed + Math.max(0, creditsGranted);
  const creditsRemaining = scanQuota || creditUsage.creditsRemaining === null
    ? null
    : Number.isFinite(Number(creditUsage.creditsRemaining))
      ? Math.max(0, Number(creditUsage.creditsRemaining))
      : creditsAllowed === null
        ? null
        : Math.max(0, creditsAllowed - creditsUsed);
  const scanRules = PLAN_SCAN_RULES[currentPlan];
  const deepScansAllowed = scanRules.deepScansAllowed;
  const deepScansRemaining = deepScansAllowed === null ? null : Math.max(0, deepScansAllowed - deepScansUsed);

  return addLegacyAllowanceAliases({
    scanQuota,
    allowed: scanQuota ? scanQuota.remaining > 0 : creditsAllowed === null || creditsRemaining > 0,
    currentPlan,
    emailConfirmed,
    creditsUsed,
    creditsAllowed,
    baseCreditsAllowed,
    creditsGranted,
    testCreditGrant,
    creditsRemaining,
    planCreditsUsed: Math.max(0, Number(creditUsage.planCreditsUsed ?? creditsUsed)),
    planCreditsRemaining: creditUsage.planCreditsRemaining ?? (baseCreditsAllowed === null ? null : Math.max(0, baseCreditsAllowed - creditsUsed)),
    oneTimeCreditsRemaining: Math.max(0, Number(creditUsage.grantCreditsRemaining ?? creditsGranted)),
    creditWindow: PLAN_LIMITS[currentPlan].window,
    creditLedgerStatus: creditUsage.source,
    planSource: planResolution.planSource,
    planLabel: planDisplayName(currentPlan),
    billingReviewRequired: subscription?.billing_review_required === true,
    subscriptionStatus: subscription?.status || "none",
    subscriptionPlan: normalizePlan(subscription?.plan || "free"),
    privateBetaRequired: acquisition.inviteRequired,
    privateBetaApproved: !acquisition.inviteRequired || planResolution.betaAccess.active || currentPlan === BETA_PRO_PLAN || isActiveSubscription(subscription),
    privateBetaBlocked: acquisition.inviteRequired && currentPlan === "free" && !planResolution.betaAccess.active && !isActiveSubscription(subscription),
    privateBetaStatus: planResolution.betaAccess.status,
    privateBetaExpiresAt: planResolution.betaAccess.expiresAt,
    privateBetaMessage: acquisition.inviteRequired ? privateBetaStatusMessage(planResolution.betaAccess) : "",
    privateBetaMaxLevel: planResolution.betaAccess.maxLevel,
    privateBetaQuickScanCredits: planResolution.betaAccess.quickScanCredits,
    privateBetaProfileMatchScansRemaining: planResolution.betaAccess.profileMatchScansRemaining,
    privateBetaDeepScanCredits: planResolution.betaAccess.deepScanCredits,
    betaStatus: planResolution.betaTrial.status,
    betaActive: planResolution.betaTrial.active,
    betaExpired: planResolution.betaTrial.expired,
    betaStartedAt: planResolution.betaTrial.startedAt,
    betaExpiresAt: planResolution.betaTrial.expiresAt,
    betaDaysRemaining: planResolution.betaTrial.daysRemaining,
    betaWeeklyCredits: BETA_PRO_WEEKLY_CREDITS,
    betaApplicationStrategyCap: BETA_PRO_APPLICATION_STRATEGY_CAP,
    scanCreditCosts: publicScanCreditCosts(),
    allowedScanTypes: publicAllowedScanTypes(scanRules.allowedScanTypes),
    deepScansUsed,
    deepScansAllowed,
    deepScansRemaining,
    requiresConfirmedEmail: scanRules.requiresConfirmedEmail
  });
}

async function getMonthlyScanQuota(userId) {
  const rows = await supabaseServiceRest("rpc/get_monthly_scan_quota", { method: "POST", body: { target_user_id: userId } });
  const row = rows?.[0];
  const start = Date.parse(row?.period_start), end = Date.parse(row?.period_end);
  const counts = [row?.scans_used, row?.scans_reserved, row?.scans_remaining];
  if (!row || !Number.isFinite(start) || !Number.isFinite(end) || start > Date.now() || end <= Date.now() || start >= end ||
      counts.some(value => !Number.isInteger(value) || value < 0 || value > 200) || counts.reduce((sum, value) => sum + value, 0) !== 200) {
    const error = new Error("The subscription scan period is unavailable.");
    error.statusCode = 503; error.code = "SCAN_QUOTA_PERIOD_INVALID"; throw error;
  }
  return { limit: 200, used: Number(row.scans_used), reserved: Number(row.scans_reserved),
    remaining: Number(row.scans_remaining), periodStart: row.period_start, periodEnd: row.period_end };
}

async function requireAccountEntitlement(userOrId, accessToken) {
  const allowance = await getCreditAllowance(userOrId, accessToken);
  if (!allowance.privateBetaBlocked) return allowance;

  const error = new Error(allowance.privateBetaMessage || "Access is currently invite-only. Enter a valid access code or use the account that was invited.");
  error.statusCode = 403;
  error.code = allowance.privateBetaStatus === "expired"
    ? "INVITE_ACCESS_EXPIRED"
    : "INVITE_ACCESS_REQUIRED";
  throw error;
}

function privateBetaAllowance({ planResolution, emailConfirmed, creditUsage = {}, acquisition = { inviteRequired: true } }) {
  const betaAccess = planResolution.betaAccess;
  const allowedScanTypes = privateBetaAllowedScanTypes(betaAccess.maxLevel);
  const creditsUsed = Math.max(0, Number(creditUsage.creditsUsed || 0));
  const creditsGranted = Math.max(0, Number(creditUsage.creditsGranted || 0));
  const testCreditGrant = Math.max(0, Number(creditUsage.testCreditGrant || 0));
  const inviteCreditsGranted = Math.max(0, creditsGranted - testCreditGrant);
  const baseCreditsAllowed = Math.max(betaAccess.quickScanCredits, inviteCreditsGranted) + testCreditGrant;
  const ledgerPlanCreditsAllowed = Math.max(0, betaAccess.quickScanCredits - inviteCreditsGranted);
  const creditsRemaining = Math.max(0, baseCreditsAllowed - creditsUsed);
  const minAllowedScanCost = allowedScanTypes.reduce((minCost, scanType) => {
    const normalized = normalizeScanType(scanType);
    return Math.min(minCost, getScanCreditCost(normalized));
  }, Number.POSITIVE_INFINITY);
  const hasEnoughCreditsForAnyAllowedScan = creditsRemaining >= (Number.isFinite(minAllowedScanCost) ? minAllowedScanCost : 0);
  const deepScansAllowed = betaAccess.maxLevel >= 3 ? null : 0;
  return {
    allowed: hasEnoughCreditsForAnyAllowedScan,
    currentPlan: PRIVATE_BETA_PLAN,
    emailConfirmed,
    creditsUsed,
    creditsAllowed: baseCreditsAllowed,
    baseCreditsAllowed,
    ledgerPlanCreditsAllowed,
    creditsGranted,
    testCreditGrant,
    creditsRemaining,
    creditWindow: "private_beta",
    creditLedgerStatus: creditUsage.source || "beta_access",
    planSource: "beta_access",
    planLabel: INVITE_ACCESS_LABEL,
    billingReviewRequired: planResolution.subscription?.billing_review_required === true,
    subscriptionStatus: planResolution.subscription?.status || "none",
    subscriptionPlan: normalizePlan(planResolution.subscription?.plan || "free"),
    privateBetaRequired: acquisition.inviteRequired,
    privateBetaApproved: true,
    privateBetaBlocked: false,
    privateBetaStatus: "active",
    privateBetaExpiresAt: betaAccess.expiresAt,
    privateBetaMessage: "",
    privateBetaMaxLevel: betaAccess.maxLevel,
    privateBetaQuickScanCredits: creditsRemaining,
    privateBetaProfileMatchScansRemaining: betaAccess.maxLevel >= 2 ? creditsRemaining : 0,
    privateBetaDeepScanCredits: betaAccess.maxLevel >= 3 ? creditsRemaining : 0,
    betaStatus: planResolution.betaTrial.status,
    betaActive: false,
    betaExpired: false,
    betaStartedAt: null,
    betaExpiresAt: betaAccess.expiresAt,
    betaDaysRemaining: betaAccess.daysRemaining,
    betaWeeklyCredits: null,
    betaApplicationStrategyCap: betaAccess.maxLevel >= 3 ? betaAccess.deepScanCredits : 0,
    scanCreditCosts: privateBetaScanCreditCosts(),
    allowedScanTypes,
    deepScansUsed: 0,
    deepScansAllowed,
    deepScansRemaining: deepScansAllowed,
    requiresConfirmedEmail: false
  };
}

function privateBetaAllowedScanTypes(maxLevel) {
  const level = clampBetaMaxLevel(maxLevel);
  if (level >= 3) return ["quick", "full_cv", "deep"];
  if (level >= 2) return ["quick", "full_cv"];
  return ["quick"];
}

function privateBetaScanCreditCosts() {
  return {
    quick: PRIVATE_BETA_QUICK_SCAN_COST,
    full_cv: PRIVATE_BETA_PROFILE_MATCH_SCAN_COST,
    deep: PRIVATE_BETA_DEEP_SCAN_COST
  };
}

function getScanCreditCostForAllowance(allowance, scanType) {
  const normalizedScanType = normalizeScanType(scanType);
  return getScanCreditCost(normalizedScanType);
}

function creditsRemainingForScan(allowance, scanType) {
  if (allowance?.creditsAllowed === null) return null;
  return Number(allowance?.creditsRemaining ?? 0);
}

function allowanceAllowsScanType(allowance, scanType) {
  const allowed = Array.isArray(allowance?.allowedScanTypes) ? allowance.allowedScanTypes : [];
  if (!allowed.length) return isScanTypeAllowedForPlan(allowance?.currentPlan, scanType);
  const publicType = normalizeScanType(scanType) === "full" ? "full_cv" : normalizeScanType(scanType);
  return allowed.includes(publicType);
}

function privateBetaBlockReason(allowance) {
  if (allowance?.privateBetaStatus === "expired") return "INVITE_ACCESS_EXPIRED";
  if (allowance?.privateBetaStatus === "unavailable" || allowance?.privateBetaStatus === "table_missing" || allowance?.privateBetaStatus === "service_unavailable") {
    return "INVITE_ACCESS_UNAVAILABLE";
  }
  return "INVITE_ACCESS_REQUIRED";
}

async function canRunScan(userOrId, accessToken, scanType = "full", creditCostOverride = null) {
  const allowance = await getCreditAllowance(userOrId, accessToken);
  const normalizedScanType = normalizeScanType(scanType);
  const scanCreditCost = normalizedCreditCost(creditCostOverride, getScanCreditCostForAllowance(allowance, normalizedScanType));

  if (allowance.privateBetaBlocked) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: privateBetaBlockReason(allowance),
      error: privateBetaBlockReason(allowance),
      message: allowance.privateBetaMessage || "Access is currently invite-only. Enter a valid access code or use the account that was invited."
    });
  }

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

  if (!allowanceAllowsScanType(allowance, normalizedScanType)) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "SCAN_TYPE_NOT_ALLOWED",
      error: "SCAN_TYPE_NOT_ALLOWED",
      message: disallowedScanMessage(allowance.currentPlan, normalizedScanType, allowance)
    });
  }

  if (normalizedScanType === "deep" &&
      ["plus", BETA_PRO_PLAN].includes(allowance.currentPlan) &&
      allowance.deepScansAllowed !== null &&
      allowance.deepScansUsed >= allowance.deepScansAllowed) {
    const isEarlyAccess = allowance.currentPlan === BETA_PRO_PLAN;
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: isEarlyAccess ? "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" : "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED",
      error: isEarlyAccess ? "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" : "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED",
      message: isEarlyAccess
        ? `Your Early Access Pro plan includes ${BETA_PRO_APPLICATION_STRATEGY_CAP} Application Strategy scans per week.`
        : "You've used your Plus Application Strategy scans for this week. Upgrade to Pro for more Application Strategy scans."
    });
  }

  if (allowance.scanQuota && allowance.scanQuota.remaining < 1) {
    return addLegacyAllowanceAliases({ ...allowance, allowed: false, scanType: normalizedScanType, scanCreditCost,
      reason: "MONTHLY_SCAN_LIMIT_REACHED", error: "MONTHLY_SCAN_LIMIT_REACHED",
      message: "All 200 scans for this billing period are used or in progress. No overage charges apply." });
  }

  if (allowance.creditsAllowed === null) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: true,
      scanType: normalizedScanType,
      scanCreditCost
    });
  }

  const availableCreditsForScan = creditsRemainingForScan(allowance, normalizedScanType);
  if (availableCreditsForScan !== null && availableCreditsForScan < scanCreditCost) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "SCAN_LIMIT_REACHED",
      error: "SCAN_LIMIT_REACHED",
      message: allowance.currentPlan === BETA_PRO_PLAN
        ? "You do not have enough credits for this scan."
        : allowance.currentPlan === PRIVATE_BETA_PLAN
          ? "You do not have enough invite-access credits for this scan. Please submit feedback or contact RoleSift support for more access."
        : allowance.betaExpired
          ? "Your Early Access Pro period has ended. You do not have enough free credits for this scan."
          : "You do not have enough credits for this scan."
    });
  }

  return addLegacyAllowanceAliases({
    ...allowance,
    allowed: true,
    scanType: normalizedScanType,
    scanCreditCost
  });
}

async function canAccessCachedScan(userOrId, accessToken, scanType = "full") {
  const allowance = await getCreditAllowance(userOrId, accessToken);
  const normalizedScanType = normalizeScanType(scanType);
  const scanCreditCost = 0;

  if (allowance.privateBetaBlocked) {
    const reason = privateBetaBlockReason(allowance);
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason,
      error: reason,
      message: allowance.privateBetaMessage || "Access is currently invite-only. Enter a valid access code or use the account that was invited."
    });
  }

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

  if (!allowanceAllowsScanType(allowance, normalizedScanType)) {
    return addLegacyAllowanceAliases({
      ...allowance,
      allowed: false,
      scanType: normalizedScanType,
      scanCreditCost,
      reason: "SCAN_TYPE_NOT_ALLOWED",
      error: "SCAN_TYPE_NOT_ALLOWED",
      message: disallowedScanMessage(allowance.currentPlan, normalizedScanType, allowance)
    });
  }

  return addLegacyAllowanceAliases({
    ...allowance,
    allowed: true,
    scanType: normalizedScanType,
    scanCreditCost
  });
}

async function recordSuccessfulScan(userId, accessToken, scanId = null, scanType = "full", creditCostOverride = null, source = "analyze-job", requestId = "", billingFingerprint = "", reservation = null) {
  const normalizedScanType = normalizeScanType(scanType);
  const creditCost = normalizedCreditCost(creditCostOverride, getScanCreditCost(normalizedScanType));
  if (String(source || "").includes("reserved-credit")) {
    return recordReservedCreditSuccessfulScan(userId, accessToken, scanId, normalizedScanType, source, requestId, billingFingerprint, reservation);
  }
  const ledgerRecorded = await recordCreditLedgerEvents(userId, normalizedScanType, creditCost, scanId, source, requestId, billingFingerprint)
    .catch((error) => {
      if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return false;
      throw error;
    });

  if (!ledgerRecorded) {
    return recordLegacySuccessfulScan(userId, accessToken, scanId, normalizedScanType, creditCost);
  }

  try {
    const usagePayload = [{
      user_id: userId,
      event_type: `scan_completed_${normalizedScanType}`,
      scan_id: null
    }];
    if (String(source || "").includes("beta")) {
      usagePayload.push({
        user_id: userId,
        event_type: "beta_scan_completed",
        scan_id: null
      });
    }
    const rows = await supabaseRest(accessToken, "usage_events", {
      method: "POST",
      prefer: "return=representation",
      body: usagePayload
    });
    return rows[0] || { credit_ledger_recorded: true };
  } catch {
    return { credit_ledger_recorded: true, usage_event_recorded: false };
  }
}

async function reserveScanCredits(userId, allowance, scanType = "full", creditCostOverride = null, source = "analyze-job", requestId = "", billingFingerprint = "") {
  const normalizedScanType = normalizeScanType(scanType);
  const creditCost = normalizedCreditCost(creditCostOverride, getScanCreditCostForAllowance(allowance, normalizedScanType));
  const safeRequestId = sanitizeCreditRequestId(requestId);
  const safeBillingFingerprint = sanitizeBillingFingerprint(billingFingerprint);
  try {
    const creditWindow = allowance?.creditWindow === "private_beta"
      ? "lifetime"
      : allowance?.creditWindow || PLAN_LIMITS[normalizePlan(allowance?.currentPlan)].window;
    const body = {
      target_user_id: userId,
      target_scan_type: normalizedScanType,
      target_credit_cost: creditCost,
      target_credits_allowed: allowance?.ledgerPlanCreditsAllowed ?? allowance?.baseCreditsAllowed ?? allowance?.creditsAllowed,
      target_credit_window: creditWindow,
      target_deep_scans_allowed: allowance?.deepScansAllowed,
      target_source: allowance.scanQuota ? `${source}:monthly-scans` : source,
      target_request_id: safeRequestId,
      target_work_fingerprint: safeBillingFingerprint
    };
    const rows = await reserveWithReconciliation("rpc/reserve_scan_work", body);
    const row = rows[0] || {};
    const idempotencyState = normalizeReservationIdempotencyState(row.idempotency_state);
    return {
      reserved: true,
      eventId: row.event_id || row.id || null,
      creditsDelta: Number(row.credits_delta ?? -creditCost),
      creditsRemaining: row.credits_remaining ?? null,
      deepScansUsed: row.deep_scans_used ?? null,
      idempotencyState,
      reservationRequestId: row.reservation_request_id || null,
      reservationBillingFingerprint: row.reservation_billing_fingerprint || null,
      replayScanResultId: row.scan_result_id || null,
      duplicateReservation: idempotencyState !== "new",
      ownsReservation: idempotencyState === "new",
      source: "scan_credit_events_rpc"
    };
  } catch (error) {
    throw classifyCreditReservationError(error);
  }
}

async function reserveScanResultRepair(userId, invalidScanResultId, requestId = "", repairFingerprint = "") {
  try {
    const rows = await reserveWithReconciliation("rpc/reserve_scan_result_repair", {
      target_user_id: userId,
      target_invalid_scan_result_id: invalidScanResultId,
      target_request_id: sanitizeCreditRequestId(requestId),
      target_repair_fingerprint: sanitizeBillingFingerprint(repairFingerprint)
    });
    const row = rows[0] || {};
    const idempotencyState = normalizeReservationIdempotencyState(row.idempotency_state);
    return {
      reserved: true,
      eventId: row.event_id || row.id || null,
      creditsDelta: 0,
      creditsRemaining: row.credits_remaining ?? null,
      deepScansUsed: row.deep_scans_used ?? null,
      idempotencyState,
      reservationRequestId: row.reservation_request_id || null,
      reservationBillingFingerprint: row.reservation_billing_fingerprint || null,
      replayScanResultId: row.scan_result_id || null,
      duplicateReservation: idempotencyState !== "new",
      ownsReservation: idempotencyState === "new",
      repair: true,
      invalidScanResultId,
      source: "scan_result_repair_rpc"
    };
  } catch (error) {
    throw classifyCreditReservationError(error);
  }
}

async function reserveWithReconciliation(path, body) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await supabaseServiceRest(path, {
        method: "POST",
        prefer: "return=representation",
        body,
        timeoutMs: 2_500
      });
    } catch (error) {
      lastError = error;
      const retryable = !Number.isFinite(Number(error?.statusCode)) ||
        Number(error.statusCode) >= 500 ||
        String(error?.code || "") === "SCAN_DATABASE_TIMEOUT";
      if (attempt === 0 && retryable) continue;
    }
  }
  const error = classifyCreditReservationError(lastError || new Error("Scan reservation status is unknown."));
  if (!Number.isFinite(Number(lastError?.statusCode)) || Number(lastError?.statusCode) >= 500) {
    error.code = "CREDIT_RESERVATION_STATUS_UNKNOWN";
    error.statusCode = 503;
  }
  throw error;
}

async function completeScanCreditReservation(userId, reservation, scanResult, source = "analyze-job-reserved-credit", requestId = "", billingFingerprint = "") {
  if (!reservation?.reserved || !reservation.eventId) {
    const error = new Error("Scan credit reservation could not be completed.");
    error.statusCode = 503;
    error.code = "CREDIT_RESERVATION_UNAVAILABLE";
    throw error;
  }

  const body = {
    target_user_id: userId,
    target_event_id: reservation.eventId,
    target_scan_result: scanResult,
    target_source: source,
    target_request_id: sanitizeCreditRequestId(requestId),
    target_billing_fingerprint: sanitizeBillingFingerprint(billingFingerprint)
  };
  let rows;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      rows = await supabaseServiceRest("rpc/complete_scan_credit_reservation", {
        method: "POST",
        prefer: "return=representation",
        body,
        timeoutMs: 3_500
      });
      break;
    } catch (error) {
      const retryable = !Number.isFinite(Number(error?.statusCode)) || Number(error.statusCode) >= 500;
      if (attempt === 0 && retryable) continue;
      throw classifyScanSettlementError(error);
    }
  }

  const completed = rows?.[0] || {};
  const idempotencyState = String(completed.idempotency_state || "").trim().toLowerCase();
  if (idempotencyState === "already_refunded") {
    const error = new Error("This scan reservation was already refunded.");
    error.statusCode = 409;
    error.code = "SCAN_REQUEST_ALREADY_REFUNDED";
    throw error;
  }
  if (idempotencyState === "completed_without_result") {
    const error = new Error("The scan completion exists without an available saved result.");
    error.statusCode = 503;
    error.code = "SCAN_RESULT_STORAGE_FAILED";
    throw error;
  }
  if (!completed.scan_result_id || !["completed", "already_completed"].includes(idempotencyState)) {
    const error = new Error("Scan settlement returned an invalid response.");
    error.statusCode = 503;
    error.code = "CREDIT_RESERVATION_UNAVAILABLE";
    throw error;
  }

  return {
    completionEventId: completed.completion_event_id || null,
    reservationEventId: completed.reservation_event_id || reservation.eventId,
    scanResultId: completed.scan_result_id,
    idempotencyState
  };
}

async function completeScanResultRepair(userId, reservation, invalidScanResultId, scanResult, source = "analyze-job-cache-repair-reserved-credit", requestId = "", billingFingerprint = "") {
  if (!reservation?.reserved || !reservation.eventId || !invalidScanResultId) {
    const error = new Error("Scan result repair reservation could not be completed.");
    error.statusCode = 503;
    error.code = "CREDIT_RESERVATION_UNAVAILABLE";
    throw error;
  }

  const body = {
    target_user_id: userId,
    target_event_id: reservation.eventId,
    target_invalid_scan_result_id: invalidScanResultId,
    target_scan_result: scanResult,
    target_source: source,
    target_request_id: sanitizeCreditRequestId(requestId),
    target_repair_fingerprint: sanitizeBillingFingerprint(billingFingerprint)
  };
  let rows;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      rows = await supabaseServiceRest("rpc/complete_scan_result_repair", {
        method: "POST",
        prefer: "return=representation",
        body,
        timeoutMs: 3_500
      });
      break;
    } catch (error) {
      const retryable = !Number.isFinite(Number(error?.statusCode)) || Number(error.statusCode) >= 500;
      if (attempt === 0 && retryable) continue;
      throw classifyScanSettlementError(error);
    }
  }

  const completed = rows?.[0] || {};
  const idempotencyState = String(completed.idempotency_state || "").trim().toLowerCase();
  if (idempotencyState === "already_refunded") {
    const error = new Error("This scan repair reservation was already refunded.");
    error.statusCode = 409;
    error.code = "SCAN_REQUEST_ALREADY_REFUNDED";
    throw error;
  }
  if (!completed.scan_result_id || !["completed", "already_completed"].includes(idempotencyState)) {
    const error = new Error("Scan result repair settlement returned an invalid response.");
    error.statusCode = 503;
    error.code = "SCAN_RESULT_STORAGE_FAILED";
    throw error;
  }
  return {
    completionEventId: completed.completion_event_id || null,
    reservationEventId: completed.reservation_event_id || reservation.eventId,
    scanResultId: completed.scan_result_id,
    invalidScanResultId: completed.invalid_scan_result_id || invalidScanResultId,
    idempotencyState
  };
}

async function refundScanCreditReservation(userId, reservation, reason = "scan_failed", scanResultId = null) {
  if (!reservation?.reserved || !reservation.eventId) {
    return { refunded: false, completed: false, idempotencyState: "not_reserved" };
  }
  try {
    const rows = await supabaseServiceRest("rpc/refund_scan_credit_reservation", {
      method: "POST",
      prefer: "return=representation",
      timeoutMs: 4_500,
      body: {
        target_user_id: userId,
        target_event_id: reservation.eventId,
        target_reason: reason,
        target_scan_result_id: scanResultId || null
      }
    });
    const refunded = rows[0] || {};
    const idempotencyState = String(refunded.idempotency_state || "refunded").trim().toLowerCase();
    return {
      refunded: idempotencyState === "refunded" || idempotencyState === "already_refunded",
      completed: idempotencyState === "already_completed",
      refundEventId: refunded.refund_event_id || null,
      scanResultId: refunded.scan_result_id || null,
      idempotencyState
    };
  } catch (error) {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) {
      return { refunded: false, completed: false, idempotencyState: "unavailable" };
    }
    throw error;
  }
}

async function recoverStaleScanCreditReservations(userId) {
  if (!userId) return 0;
  try {
    const rows = await supabaseServiceRest("rpc/recover_stale_scan_credit_reservations", {
      method: "POST",
      prefer: "return=representation",
      body: {
        target_user_id: userId,
        target_stale_after_seconds: 120
      }
    });
    return Math.max(0, Number(rows[0]?.refunds_created || 0));
  } catch (error) {
    if (isMissingTableError(error) || isServiceRoleUnavailable(error)) return 0;
    throw error;
  }
}

async function recordReservedCreditSuccessfulScan(userId, accessToken, scanId, normalizedScanType, source = "analyze-job-reserved-credit", requestId = "", billingFingerprint = "", reservation = null) {
  if (!reservation?.eventId) {
    const error = new Error("Scan credit reservation could not be finalized.");
    error.statusCode = 503;
    error.code = "CREDIT_RESERVATION_UNAVAILABLE";
    throw error;
  }

  let finalized;
  let finalizationState;
  if (reservation.settlement) {
    finalized = {
      event_id: reservation.settlement.completionEventId,
      scan_result_id: reservation.settlement.scanResultId
    };
    finalizationState = reservation.settlement.idempotencyState;
  } else {
    const finalizeRows = await supabaseServiceRest("rpc/finalize_scan_credit_reservation", {
      method: "POST",
      prefer: "return=representation",
      body: {
        target_user_id: userId,
        target_event_id: reservation.eventId,
        target_scan_result_id: scanId || null,
        target_source: source,
        target_request_id: sanitizeCreditRequestId(requestId),
        target_billing_fingerprint: sanitizeBillingFingerprint(billingFingerprint)
      }
    });
    finalized = finalizeRows[0] || {};
    finalizationState = String(finalized.idempotency_state || "").trim().toLowerCase();
  }
  if (!finalized.event_id || !["completed", "already_completed", "finalized", "already_finalized"].includes(finalizationState)) {
    const error = new Error("Scan credit reservation finalization returned an invalid response.");
    error.statusCode = 503;
    error.code = "CREDIT_RESERVATION_UNAVAILABLE";
    throw error;
  }
  if (finalizationState === "already_finalized" || finalizationState === "already_completed") {
    return {
      credit_ledger_recorded: true,
      reserved_credit_finalized: true,
      finalization_idempotency_state: finalizationState,
      event_id: finalized.event_id || null
    };
  }

  try {
    const usagePayload = [{
      user_id: userId,
      event_type: `scan_completed_${normalizedScanType}`,
      scan_id: scanId || null
    }];
    if (String(source || "").includes("beta")) {
      usagePayload.push({
        user_id: userId,
        event_type: "beta_scan_completed",
        scan_id: scanId || null
      });
    }
    const rows = await supabaseRest(accessToken, "usage_events", {
      method: "POST",
      prefer: "return=representation",
      body: usagePayload
    });
    return rows[0] || {
      credit_ledger_recorded: true,
      reserved_credit_finalized: true,
      finalization_idempotency_state: finalizationState,
      event_id: finalized.event_id || null
    };
  } catch {
    return {
      credit_ledger_recorded: true,
      usage_event_recorded: false,
      reserved_credit_finalized: true,
      finalization_idempotency_state: finalizationState,
      event_id: finalized.event_id || null
    };
  }
}

function normalizeReservationIdempotencyState(value) {
  const state = String(value || "new").trim().toLowerCase();
  if ([
    "request_replay",
    "work_duplicate",
    "completed_replay",
    "completed_without_cache",
    "stale_refunded"
  ].includes(state)) return state;
  return "new";
}

async function recordLegacySuccessfulScan(userId, accessToken, scanId, normalizedScanType, creditCost) {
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

async function getCreditLedgerUsage(userId, plan) {
  const normalizedPlan = normalizePlan(plan);
  if (normalizedPlan !== PRIVATE_BETA_PLAN) {
    const planLimit = PLAN_LIMITS[normalizedPlan];
    const [balanceRows, testGrantRows] = await Promise.all([
      supabaseServiceRest("rpc/get_scan_credit_balance_scoped", {
        method: "POST",
        prefer: "return=representation",
        body: {
          target_user_id: userId,
          target_plan_credits_allowed: planLimit.creditsAllowed,
          target_credit_window: planLimit.window,
          target_entitlement_scope: creditEntitlementScope(normalizedPlan)
        }
      }),
      supabaseServiceRest(`scan_credit_events?${new URLSearchParams({
        user_id: `eq.${userId}`,
        event_type: "eq.admin_test_credit_grant",
        select: "credits_delta",
        limit: "10000"
      }).toString()}`)
    ]);
    const balance = balanceRows[0] || {};
    const planCreditsUsed = Math.max(0, Number(balance.plan_credits_used || 0));
    const grantCreditsRemaining = Math.max(0, Number(balance.grant_credits_remaining || 0));
    const testCreditGrant = testGrantRows.reduce(
      (sum, row) => sum + Math.max(0, Number(row.credits_delta || 0)),
      0
    );
    return {
      creditsUsed: planCreditsUsed,
      creditsGranted: grantCreditsRemaining,
      testCreditGrant,
      planCreditsUsed,
      planCreditsRemaining: balance.plan_credits_remaining === null
        ? null
        : Math.max(0, Number(balance.plan_credits_remaining || 0)),
      grantCreditsRemaining,
      creditsRemaining: balance.credits_remaining === null
        ? null
        : Math.max(0, Number(balance.credits_remaining || 0)),
      source: "scan_credit_bucket_ledger"
    };
  }

  const debitQuery = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: "in.(scan_credit_debit,scan_credit_refund)",
    entitlement_scope: "eq.invite",
    select: "credits_delta",
    limit: "10000"
  });

  if (PLAN_LIMITS[normalizedPlan].window === "week") {
    const { start, end } = getCurrentWeekWindow();
    debitQuery.set("created_at", `gte.${start}`);
    debitQuery.append("created_at", `lt.${end}`);
  }

  const grantQuery = new URLSearchParams({
    user_id: `eq.${userId}`,
    event_type: "in.(admin_test_credit_grant,invite_code_credit_grant)",
    select: "event_type,credits_delta",
    limit: "10000"
  });

  const [debitRows, grantRows] = await Promise.all([
    supabaseServiceRest(`scan_credit_events?${debitQuery.toString()}`),
    supabaseServiceRest(`scan_credit_events?${grantQuery.toString()}`)
  ]);
  const creditsGranted = grantRows.reduce((sum, row) => sum + Math.max(0, Number(row.credits_delta || 0)), 0);
  const testCreditGrant = grantRows
    .filter((row) => row.event_type === "admin_test_credit_grant")
    .reduce((sum, row) => sum + Math.max(0, Number(row.credits_delta || 0)), 0);
  const netCreditDelta = debitRows.reduce((sum, row) => sum + Number(row.credits_delta || 0), 0);
  return {
    creditsUsed: Math.max(0, -netCreditDelta),
    creditsGranted,
    testCreditGrant,
    source: "scan_credit_events"
  };
}

async function getCreditLedgerDeepScanUsage(userId, plan) {
  const normalizedPlan = normalizePlan(plan);
  const rows = await supabaseServiceRest("rpc/get_scan_credit_deep_usage", {
    method: "POST",
    prefer: "return=representation",
    body: {
      target_user_id: userId,
      target_credit_window: PLAN_LIMITS[normalizedPlan].window,
      target_entitlement_scope: creditEntitlementScope(normalizedPlan)
    }
  });
  return {
    deepScansUsed: Math.max(0, Number(rows[0]?.deep_scans_used || 0)),
    source: "scan_credit_events"
  };
}

function creditEntitlementScope(plan) {
  const normalizedPlan = normalizePlan(plan);
  if (normalizedPlan === PRIVATE_BETA_PLAN) return "invite";
  if (normalizedPlan === BETA_PRO_PLAN) return "beta_pro";
  if (normalizedPlan === "free") return "free";
  return "paid";
}

async function recordCreditLedgerEvents(userId, normalizedScanType, creditCost, scanId = null, source = "analyze-job", requestId = "", billingFingerprint = "") {
  const safeRequestId = sanitizeCreditRequestId(requestId);
  const safeBillingFingerprint = sanitizeBillingFingerprint(billingFingerprint);
  await supabaseServiceRest("scan_credit_events", {
    method: "POST",
    prefer: "return=minimal",
    body: [
      {
        user_id: userId,
        event_type: "scan_completed",
        scan_type: normalizedScanType,
        credits_delta: 0,
        scan_result_id: scanId || null,
        source,
        request_id: safeRequestId,
        billing_fingerprint: safeBillingFingerprint
      },
      {
        user_id: userId,
        event_type: "scan_credit_debit",
        scan_type: normalizedScanType,
        credits_delta: -Math.max(0, Number(creditCost || 0)),
        scan_result_id: scanId || null,
        source,
        request_id: safeRequestId,
        billing_fingerprint: safeBillingFingerprint
      }
    ]
  });
  return true;
}

function normalizedCreditCost(value, fallback) {
  if (value === null || value === undefined || value === "") return Math.max(0, Number(fallback || 0));
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return Math.max(0, Number(fallback || 0));
  return Math.max(0, Math.floor(numeric));
}

function sanitizeCreditRequestId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
}

function sanitizeBillingFingerprint(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 128);
}

function classifyCreditReservationError(error) {
  const message = String(error?.message || "").toUpperCase();
  const mapped = new Error("Credit reservation failed.");
  mapped.statusCode = 503;
  mapped.code = "CREDIT_RESERVATION_UNAVAILABLE";
  mapped.category = "credit_reservation";

  if (message.includes("MONTHLY_SCAN_LIMIT_REACHED")) {
    mapped.statusCode = 402; mapped.code = "MONTHLY_SCAN_LIMIT_REACHED";
    mapped.message = "All 200 scans for this billing period are used or in progress. No overage charges apply.";
    return mapped;
  }
  if (message.includes("SCAN_QUOTA_PERIOD_")) {
    mapped.code = "SCAN_QUOTA_PERIOD_INVALID"; mapped.message = "The subscription scan period is unavailable.";
    return mapped;
  }
  if (message.includes("SCAN_LIMIT_REACHED")) {
    mapped.statusCode = 402;
    mapped.code = "SCAN_LIMIT_REACHED";
    mapped.message = "You do not have enough credits for this scan.";
    return mapped;
  }
  if (message.includes("APPLICATION_STRATEGY_CAP_REACHED")) {
    mapped.statusCode = 403;
    mapped.code = "APPLICATION_STRATEGY_CAP_REACHED";
    mapped.message = "You've used your Application Strategy allowance for this period.";
    return mapped;
  }
  if (message.includes("SCAN_TYPE_NOT_ALLOWED") || message.includes("INVALID_SCAN_TYPE")) {
    mapped.statusCode = 400;
    mapped.code = "INVALID_SCAN_TYPE";
    mapped.message = "Choose a valid scan type.";
    return mapped;
  }
  if (message.includes("SCAN_CREDIT_COST_INVALID")) {
    mapped.statusCode = 400;
    mapped.code = "INVALID_SCAN_CREDIT_COST";
    mapped.message = "Scan credit cost is invalid.";
    return mapped;
  }
  if (message.includes("SCAN_REQUEST_ALREADY_REFUNDED")) {
    mapped.statusCode = 409;
    mapped.code = "SCAN_REQUEST_ALREADY_REFUNDED";
    mapped.message = "This scan request was already reversed. Please start the scan again.";
    return mapped;
  }
  if (message.includes("SCAN_REQUEST_ID_MISMATCH")) {
    mapped.statusCode = 409;
    mapped.code = "SCAN_REQUEST_ID_MISMATCH";
    mapped.message = "This scan request no longer matches the original job or scan type. Please start the scan again.";
    return mapped;
  }
  if (message.includes("SCAN_REQUEST_FINGERPRINT_REQUIRED")) {
    mapped.statusCode = 400;
    mapped.code = "SCAN_REQUEST_FINGERPRINT_REQUIRED";
    mapped.message = "Scan request verification is missing. Please start the scan again.";
    return mapped;
  }
  if (message.includes("SCAN_REPAIR_RESULT_NOT_AVAILABLE")) {
    mapped.statusCode = 409;
    mapped.code = "SCAN_REPAIR_RESULT_NOT_AVAILABLE";
    mapped.message = "The unusable saved result is no longer available to repair.";
    return mapped;
  }
  if (message.includes("SCAN_REPAIR_TARGET_REQUIRED") || message.includes("SCAN_REPAIR_RESERVATION_INVALID")) {
    mapped.statusCode = 409;
    mapped.code = "CREDIT_RESERVATION_UNAVAILABLE";
    mapped.message = "The scan repair reservation could not be verified.";
    return mapped;
  }
  if (message.includes("BETA_ACCESS_USER_NOT_FOUND") || message.includes("BETA_ACCESS_NOT_APPROVED")) {
    mapped.statusCode = 403;
    mapped.code = "INVITE_ACCESS_REQUIRED";
    mapped.message = "Access is currently invite-only. Enter a valid access code or use the account that was invited.";
    return mapped;
  }
  if (message.includes("BETA_ACCESS_EXPIRED")) {
    mapped.statusCode = 403;
    mapped.code = "INVITE_ACCESS_EXPIRED";
    mapped.message = "Your invite access has expired.";
    return mapped;
  }
  if (message.includes("BETA_SCAN_LEVEL_NOT_ALLOWED")) {
    mapped.statusCode = 403;
    mapped.code = "SCAN_TYPE_NOT_ALLOWED";
    mapped.message = "This scan type is not included in your invite access.";
    return mapped;
  }
  if (
    message.includes("BETA_QUICK_CREDITS_EXHAUSTED") ||
    message.includes("BETA_PROFILE_MATCH_CREDITS_EXHAUSTED") ||
    message.includes("BETA_DEEP_CREDITS_EXHAUSTED")
  ) {
    mapped.statusCode = 402;
    mapped.code = "SCAN_LIMIT_REACHED";
    mapped.message = "You do not have enough invite-access credits for this scan. Please submit feedback or contact RoleSift support for more access.";
    return mapped;
  }
  if (message.includes("BETA_SCAN_REFUND_TARGET_REQUIRED") || message.includes("BETA_SCAN_RESERVATION_NOT_FOUND")) {
    mapped.statusCode = 400;
    mapped.code = "INVITE_ACCESS_SCAN_RESERVATION_INVALID";
    mapped.message = "Scan reservation could not be found.";
    return mapped;
  }

  if (isMissingTableError(error)) {
    mapped.message = "Apply the latest atomic scan credit Supabase migration before running paid scans.";
    return mapped;
  }
  if (isServiceRoleUnavailable(error)) {
    mapped.message = "Trusted credit enforcement is not configured.";
    return mapped;
  }

  mapped.message = "Credit enforcement is temporarily unavailable.";
  return mapped;
}

function classifyScanSettlementError(error) {
  const message = String(error?.message || "").toUpperCase();
  const mapped = new Error("Scan settlement failed.");
  mapped.statusCode = Number(error?.statusCode || 503);
  mapped.code = "CREDIT_RESERVATION_UNAVAILABLE";
  mapped.category = "scan_result_persistence";

  if (message.includes("SCAN_REQUEST_ALREADY_REFUNDED")) {
    mapped.statusCode = 409;
    mapped.code = "SCAN_REQUEST_ALREADY_REFUNDED";
    mapped.message = "This scan reservation was already refunded.";
  } else if (message.includes("SCAN_REQUEST_ID_MISMATCH")) {
    mapped.statusCode = 409;
    mapped.code = "SCAN_REQUEST_ID_MISMATCH";
    mapped.message = "This scan no longer matches its original reservation.";
  } else if (message.includes("SCAN_RESULT_USER_MISMATCH") || message.includes("SCAN_RESULT_NOT_OWNED")) {
    mapped.statusCode = 403;
    mapped.code = "SCAN_RESULT_OWNERSHIP_INVALID";
    mapped.message = "The scan result does not belong to the reserved user.";
  } else if (
    message.includes("SCAN_RESULT_PAYLOAD_REQUIRED") ||
    message.includes("SCAN_RESULT_TYPE_MISMATCH") ||
    message.includes("SCAN_RESULT_CREDIT_MISMATCH") ||
    message.includes("SCAN_REPAIR_RESULT_MISMATCH")
  ) {
    mapped.statusCode = 503;
    mapped.code = "SCAN_RESULT_STORAGE_FAILED";
    mapped.message = "The completed scan could not be safely stored.";
  } else if (message.includes("SCAN_RESERVATION_NOT_FOUND")) {
    mapped.statusCode = 409;
    mapped.code = "CREDIT_RESERVATION_UNAVAILABLE";
    mapped.message = "The scan reservation could not be found.";
  }

  return mapped;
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

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceRoleKey) {
    const error = new Error("SUPABASE_SERVICE_ROLE_KEY is not configured for trusted ledger access.");
    error.statusCode = 503;
    error.code = "SERVICE_ROLE_UNAVAILABLE";
    throw error;
  }

  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetchWithTimeout(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  }, options.timeoutMs || SCAN_DATABASE_TIMEOUT_MS);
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

  const response = await fetchWithTimeout(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  }, options.timeoutMs || SCAN_DATABASE_TIMEOUT_MS);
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

async function fetchWithTimeout(url, options = {}, timeoutMs = SCAN_DATABASE_TIMEOUT_MS) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), Math.max(1, Number(timeoutMs || SCAN_DATABASE_TIMEOUT_MS)))
    : null;
  try {
    return await fetch(url, {
      ...options,
      ...(controller ? { signal: controller.signal } : {})
    });
  } catch (cause) {
    if (cause?.name !== "AbortError") throw cause;
    const error = new Error("RoleSift database request timed out.");
    error.statusCode = 503;
    error.code = "SCAN_DATABASE_TIMEOUT";
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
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
  if (cleanPlan === PRIVATE_BETA_PLAN) return PRIVATE_BETA_PLAN;
  if (cleanPlan === "sprint") return "pro";
  const normalizedPlan = normalizePlanKey(cleanPlan);
  return Object.prototype.hasOwnProperty.call(PLAN_LIMITS, normalizedPlan) ? normalizedPlan : "free";
}

function normalizeBetaTrial(row) {
  if (!row || typeof row !== "object") {
    return {
      exists: false,
      active: false,
      expired: false,
      shouldMarkExpired: false,
      status: null,
      startedAt: null,
      expiresAt: null,
      daysRemaining: null
    };
  }
  const rawStatus = String(row.status || "active").trim().toLowerCase();
  const status = ["active", "expired", "revoked"].includes(rawStatus) ? rawStatus : "expired";
  const expiresAt = row.expires_at || null;
  const startedAt = row.started_at || null;
  const expiresMs = expiresAt ? new Date(expiresAt).getTime() : NaN;
  const hasExpiry = Number.isFinite(expiresMs);
  const hasExpiredByTime = !hasExpiry || expiresMs <= Date.now();
  const active = status === "active" && !hasExpiredByTime;
  const expired = status === "expired" || (status === "active" && hasExpiredByTime);
  return {
    exists: true,
    active,
    expired,
    revoked: status === "revoked",
    shouldMarkExpired: status === "active" && hasExpiredByTime,
    status: expired ? "expired" : status,
    startedAt,
    expiresAt,
    daysRemaining: active ? daysRemainingUntil(expiresAt) : 0
  };
}

function normalizeBetaAccess(row) {
  if (!row || typeof row !== "object") {
    return {
      exists: false,
      active: false,
      expired: false,
      approved: false,
      status: "not_approved",
      plan: PRIVATE_BETA_PLAN,
      email: "",
      quickScanCredits: 0,
      profileMatchScansRemaining: 0,
      deepScanCredits: 0,
      maxLevel: 1,
      expiresAt: null,
      daysRemaining: null
    };
  }

  if (row.lookup_failed) {
    return {
      exists: false,
      active: false,
      expired: false,
      approved: false,
      status: row.status || "unavailable",
      plan: PRIVATE_BETA_PLAN,
      email: cleanEmail(row.email || ""),
      quickScanCredits: 0,
      profileMatchScansRemaining: 0,
      deepScanCredits: 0,
      maxLevel: 1,
      expiresAt: null,
      daysRemaining: null
    };
  }

  const expiresAt = row.expires_at || null;
  const expiresMs = expiresAt ? new Date(expiresAt).getTime() : NaN;
  const expired = Number.isFinite(expiresMs) && expiresMs <= Date.now();
  const approved = row.approved === true;
  const active = approved && !expired;
  return {
    exists: true,
    active,
    expired,
    approved,
    status: active ? "active" : expired ? "expired" : "not_approved",
    plan: cleanBetaAccessPlan(row.plan),
    email: cleanEmail(row.email || ""),
    quickScanCredits: Math.max(0, Math.floor(Number(row.quick_scan_credits || 0))),
    profileMatchScansRemaining: Math.max(0, Math.floor(Number(row.profile_match_scans_remaining ?? (clampBetaMaxLevel(row.max_level) >= 2 ? 2 : 0)))),
    deepScanCredits: Math.max(0, Math.floor(Number(row.deep_scan_credits || 0))),
    maxLevel: clampBetaMaxLevel(row.max_level),
    expiresAt,
    daysRemaining: active && expiresAt ? daysRemainingUntil(expiresAt) : null
  };
}

function cleanBetaAccessPlan(plan) {
  const cleanPlan = String(plan || PRIVATE_BETA_PLAN).trim().toLowerCase();
  return cleanPlan === BETA_PRO_PLAN ? BETA_PRO_PLAN : PRIVATE_BETA_PLAN;
}

function clampBetaMaxLevel(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.max(1, Math.min(3, Math.floor(numeric)));
}

function privateBetaStatusMessage(betaAccess) {
  if (betaAccess.active) return "";
  if (betaAccess.status === "expired") {
    return "Your invite access has expired. Request a fresh access code if you were expecting continued access.";
  }
  if (betaAccess.status === "table_missing" || betaAccess.status === "service_unavailable" || betaAccess.status === "unavailable") {
    return "Invite access could not be verified. Please try again later or contact RoleSift support.";
  }
  return "Access is currently invite-only. Enter a valid access code or use the account that was invited.";
}

function daysRemainingUntil(value) {
  const expiresMs = new Date(value || "").getTime();
  if (!Number.isFinite(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)));
}

function planDisplayName(plan) {
  const normalizedPlan = normalizePlan(plan);
  if (normalizedPlan === PRIVATE_BETA_PLAN) return INVITE_ACCESS_LABEL;
  if (normalizedPlan === BETA_PRO_PLAN) return EARLY_ACCESS_PRO_LABEL;
  return sharedPlanDisplayName(normalizedPlan);
}

function getUserId(userOrId) {
  if (typeof userOrId === "string") return userOrId;
  if (userOrId?.id) return userOrId.id;
  return "";
}

function getUserEmail(userOrId) {
  if (!userOrId || typeof userOrId === "string") return "";
  return cleanEmail(userOrId.email || userOrId.user_metadata?.email || "");
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase().slice(0, 254);
}

function escapePostgrestLike(value) {
  return String(value || "").replace(/[\\%_]/g, "\\$&");
}

function isEmailConfirmed(userOrId) {
  if (typeof userOrId === "string") return true;
  if (!userOrId) return false;
  if (userOrId.email_confirmed_at || userOrId.confirmed_at) return true;
  const metadata = userOrId.user_metadata || {};
  return metadata.email_verified === true || metadata.email_confirmed === true;
}

function isActiveSubscription(subscription) {
  if (!subscription || subscription.billing_review_required === true) return false;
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

function isServiceRoleUnavailable(error) {
  return error?.code === "SERVICE_ROLE_UNAVAILABLE";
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

function disallowedScanMessage(plan, scanType, allowance = null) {
  const normalizedPlan = normalizePlan(plan);
  const normalizedScanType = normalizeScanType(scanType);
  if (normalizedPlan === "starter" && normalizedScanType === "deep") {
    return "Deep scans are not included in Starter.";
  }
  if (normalizedPlan === "free" && allowance?.betaExpired && normalizedScanType !== "quick") {
    return "Your Early Access Pro period has ended. Profile Match and Application Strategy require a paid plan.";
  }
  if (normalizedPlan === "free" && normalizedScanType !== "quick") {
    return "Free users can only use Quick scans.";
  }
  if (normalizedScanType === "deep") return "This scan type requires Plus or Pro.";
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
    scansUsed: allowance.scanQuota?.used ?? allowance.creditsUsed,
    scansAllowed: allowance.scanQuota?.limit ?? allowance.creditsAllowed,
    scansRemaining: allowance.scanQuota?.remaining ?? allowance.creditsRemaining
  };
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

module.exports = {
  BETA_PRO_PLAN,
  PRIVATE_BETA_PLAN,
  BETA_PRO_TRIAL_DAYS,
  BETA_PRO_WEEKLY_CREDITS,
  BETA_PRO_APPLICATION_STRATEGY_CAP,
  PRIVATE_BETA_QUICK_SCAN_COST,
  PRIVATE_BETA_PROFILE_MATCH_SCAN_COST,
  PRIVATE_BETA_DEEP_SCAN_COST,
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
  requireAccountEntitlement,
  canAccessCachedScan,
  canRunScan,
  completeScanCreditReservation,
  completeScanResultRepair,
  reserveScanCredits,
  reserveScanResultRepair,
  refundScanCreditReservation,
  recordSuccessfulScan,
  getCurrentMonthWindow,
  getCurrentWeekWindow,
  normalizePlan,
  normalizeScanType,
  getScanCreditCost,
  isScanTypeAllowedForPlan,
  planDisplayName,
  recordBetaUsageEvent
};
