const {
  getAuthenticatedUser,
  getCreditAllowance,
  getScanCreditCost,
  planDisplayName
} = require("./scan-access");
const { getProfileCompletionStatus, getProfileSettings } = require("./supabase-db");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { subscriptionPresentation } = require("./stripe-subscription-policy");
const { publicAcquisitionConfig } = require("./acquisition-config");

async function handleAccountStatus(req, res) {
  const startedAt = Date.now();
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "account-status:ip",
    windowMs: 5 * 60_000,
    max: 60
  }))) return;

  try {
    const user = await timeAccountStage("auth", () => getAuthenticatedUser(req), startedAt);
    if (!(await enforceRateLimit(req, res, {
      namespace: "account-status:user",
      key: user.id,
      windowMs: 5 * 60_000,
      max: 60
    }))) return;

    const [allowance, profileSettings, profileCompletion] = await Promise.all([
      timeAccountStage("allowance", () => getCreditAllowance(user, user.accessToken), startedAt),
      timeAccountStage("profile", () => getProfileSettings(req).catch(() => null), startedAt),
      timeAccountStage("profileCompletion", () => getProfileCompletionStatus(req).catch(() => ({
        ok: true,
        profileComplete: false,
        setupRequired: true,
        setupUrl: "/site/setup.html",
        profileMissingFields: ["structured_profile"],
        profileStatus: "incomplete",
        profileUpdatedAt: null
      })), startedAt)
    ]);
    const planKey = allowance.currentPlan === "beta" ? "beta_pro" : allowance.currentPlan;
    const planDisplayNameValue = allowance.planLabel || planDisplayNameFromAllowance(allowance);
    const subscription = subscriptionPresentation(allowance.billingReviewRequired ? "billing_review" : allowance.subscriptionStatus || "none");
    const acquisition = publicAcquisitionConfig();
    sendJson(res, 200, {
      ok: true,
      scanQuota: allowance.scanQuota || null,
      acquisition_mode: acquisition.acquisitionMode,
      acquisition_configured: acquisition.acquisitionConfigured,
      signup_enabled: acquisition.signupEnabled,
      invite_required: acquisition.inviteRequired,
      paid_checkout_enabled: acquisition.paidCheckoutEnabled,
      user: {
        id: user.id,
        display_name: profileSettings?.display_name || displayNameFromUser(user)
      },
      plan: allowance.currentPlan,
      plan_label: allowance.planLabel || planDisplayName(allowance.currentPlan),
      planKey,
      planDisplayName: planDisplayNameValue,
      plan_source: allowance.planSource || "free",
      billing_review_required: allowance.billingReviewRequired === true,
      subscription_status: allowance.subscriptionStatus || "none",
      billing_plan: allowance.subscriptionPlan || "free",
      billing_plan_label: planDisplayName(allowance.subscriptionPlan || "free"),
      subscription_status_label: subscription.label,
      subscription_access_message: subscription.message,
      subscription_status_tone: subscription.tone,
      profileComplete: Boolean(profileCompletion.profileComplete),
      setupRequired: Boolean(profileCompletion.setupRequired),
      setupUrl: profileCompletion.setupUrl || "/site/setup.html",
      profile_complete: Boolean(profileCompletion.profileComplete),
      setup_required: Boolean(profileCompletion.setupRequired),
      setup_url: profileCompletion.setupUrl || "/site/setup.html",
      profileMissingFields: Array.isArray(profileCompletion.profileMissingFields)
        ? profileCompletion.profileMissingFields
        : [],
      profile_missing_fields: Array.isArray(profileCompletion.profileMissingFields)
        ? profileCompletion.profileMissingFields
        : [],
      profileStatus: profileCompletion.profileStatus || (profileCompletion.profileComplete ? "complete" : "incomplete"),
      profile_status: profileCompletion.profileStatus || (profileCompletion.profileComplete ? "complete" : "incomplete"),
      profileUpdatedAt: profileCompletion.profileUpdatedAt || null,
      profile_updated_at: profileCompletion.profileUpdatedAt || null,
      credits_remaining: allowance.creditsRemaining,
      weekly_credit_allowance: allowance.creditWindow === "week" ? allowance.creditsAllowed : 0,
      creditsRemaining: allowance.creditsRemaining,
      weeklyCreditLimit: allowance.creditWindow === "week" ? allowance.creditsAllowed : 0,
      credit_allowance: allowance.creditsAllowed,
      base_credit_allowance: allowance.baseCreditsAllowed,
      testing_credit_grant: allowance.testCreditGrant || 0,
      plan_credits_used: allowance.planCreditsUsed,
      plan_credits_remaining: allowance.planCreditsRemaining,
      one_time_credits_remaining: allowance.oneTimeCreditsRemaining,
      credit_window: allowance.creditWindow,
      lifetime_credits_remaining_if_applicable: allowance.creditWindow === "lifetime" ? allowance.creditsRemaining : null,
      email_confirmed: allowance.emailConfirmed,
      requires_confirmed_email: allowance.requiresConfirmedEmail,
      credit_ledger_status: allowance.creditLedgerStatus || "unknown",
      allowed_scan_types: allowance.allowedScanTypes,
      private_beta_required: allowance.privateBetaRequired,
      private_beta_approved: allowance.privateBetaApproved,
      private_beta_blocked: allowance.privateBetaBlocked,
      private_beta_status: allowance.privateBetaStatus,
      private_beta_expires_at: allowance.privateBetaExpiresAt,
      private_beta_message: allowance.privateBetaMessage,
      private_beta_max_level: allowance.privateBetaMaxLevel,
      private_beta_quick_scan_credits: allowance.privateBetaQuickScanCredits,
      private_beta_profile_match_scans_remaining: allowance.privateBetaProfileMatchScansRemaining,
      private_beta_deep_scan_credits: allowance.privateBetaDeepScanCredits,
      beta_status: allowance.betaStatus,
      beta_active: allowance.betaActive,
      beta_expired: allowance.betaExpired,
      beta_started_at: allowance.betaStartedAt,
      beta_expires_at: allowance.betaExpiresAt,
      beta_days_remaining: allowance.betaDaysRemaining,
      beta_weekly_credits: allowance.betaWeeklyCredits,
      beta_application_strategy_cap: allowance.betaApplicationStrategyCap,
      application_strategy_scans_used: allowance.deepScansUsed,
      application_strategy_scans_allowed: allowance.deepScansAllowed,
      application_strategy_scans_remaining: allowance.deepScansRemaining,
      deep_scans_remaining_if_applicable: deepScansRemainingIfApplicable(allowance),
      scan_costs: {
        quick: allowance.scanCreditCosts?.quick ?? getScanCreditCost("quick"),
        full_cv: allowance.scanCreditCosts?.full_cv ?? getScanCreditCost("full_cv"),
        deep: allowance.scanCreditCosts?.deep ?? getScanCreditCost("deep")
      }
    });
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 503 ? 503 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401
        ? "AUTHENTICATION_REQUIRED"
        : statusCode === 503
          ? "SUPABASE_NOT_CONFIGURED"
          : "ACCOUNT_STATUS_ERROR",
      message: statusCode === 401
        ? "Log in to view account status."
        : statusCode === 503
          ? "RoleSift account service is not configured."
          : "Could not load account status."
    });
  } finally {
    logAccountTiming("total", Date.now() - startedAt);
  }
}

async function timeAccountStage(stage, fn, requestStartedAt) {
  const startedAt = Date.now();
  try {
    return await fn();
  } finally {
    logAccountTiming(stage, Date.now() - startedAt, Date.now() - requestStartedAt);
  }
}

function logAccountTiming(stage, durationMs, totalMs = null) {
  if (process.env.ROLESIFT_DEBUG_TIMING !== "true") return;
  const totalPart = Number.isFinite(totalMs) ? ` total=${totalMs}ms` : "";
  console.info(`[rolesift:account-status] ${stage}=${durationMs}ms${totalPart}`);
}

function planDisplayNameFromAllowance(allowance) {
  return allowance.planLabel || planDisplayName(allowance.currentPlan);
}

function deepScansRemainingIfApplicable(allowance) {
  if (!Array.isArray(allowance.allowedScanTypes) || !allowance.allowedScanTypes.includes("deep")) return null;
  if (allowance.deepScansAllowed === null) return null;
  return allowance.deepScansRemaining;
}

function displayNameFromUser(user) {
  const metadata = user?.user_metadata || {};
  return cleanDisplayName(metadata.display_name || metadata.full_name || metadata.name || "");
}

function cleanDisplayName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleAccountStatus };
