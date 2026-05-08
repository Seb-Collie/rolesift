const {
  getAuthenticatedUser,
  getCreditAllowance,
  getScanCreditCost,
  planDisplayName
} = require("./scan-access");
const { getProfileSettings } = require("./supabase-db");

async function handleAccountStatus(req, res) {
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

  try {
    const user = await getAuthenticatedUser(req);
    const [allowance, profileSettings] = await Promise.all([
      getCreditAllowance(user, user.accessToken),
      getProfileSettings(req).catch(() => null)
    ]);
    const planKey = allowance.currentPlan === "beta" ? "beta_pro" : allowance.currentPlan;
    const planDisplayNameValue = allowance.currentPlan === "beta"
      ? "Beta Pro Trial"
      : allowance.planLabel || planDisplayNameFromAllowance(allowance);
    sendJson(res, 200, {
      ok: true,
      user: {
        id: user.id,
        display_name: profileSettings?.display_name || displayNameFromUser(user)
      },
      plan: allowance.currentPlan,
      plan_label: allowance.planLabel || planDisplayName(allowance.currentPlan),
      planKey,
      planDisplayName: planDisplayNameValue,
      plan_source: allowance.planSource || "free",
      subscription_status: allowance.subscriptionStatus || "none",
      credits_remaining: allowance.creditsRemaining,
      weekly_credit_allowance: allowance.creditWindow === "week" ? allowance.creditsAllowed : 0,
      creditsRemaining: allowance.creditsRemaining,
      weeklyCreditLimit: allowance.creditWindow === "week" ? allowance.creditsAllowed : 0,
      credit_allowance: allowance.creditsAllowed,
      base_credit_allowance: allowance.baseCreditsAllowed,
      testing_credit_grant: allowance.testCreditGrant || 0,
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
    const statusCode = error.statusCode === 401 ? 401 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : "ACCOUNT_STATUS_ERROR",
      message: statusCode === 401 ? "Log in to view account status." : "Could not load account status."
    });
  }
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

module.exports = { handleAccountStatus };
