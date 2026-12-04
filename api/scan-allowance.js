const { getCreditAllowance, getAuthenticatedUser } = require("./scan-access");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");

async function handleScanAllowance(req, res) {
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
    namespace: "scan-allowance:ip",
    windowMs: 5 * 60_000,
    max: 60
  }))) return;

  try {
    const user = await getAuthenticatedUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "scan-allowance:user",
      key: user.id,
      windowMs: 5 * 60_000,
      max: 60
    }))) return;

    const allowance = await getCreditAllowance(user, user.accessToken);
    const planKey = allowance.currentPlan === "beta" ? "beta_pro" : allowance.currentPlan;
    sendJson(res, 200, {
      ok: true,
      scanQuota: allowance.scanQuota || null,
      currentPlan: allowance.currentPlan,
      planLabel: allowance.planLabel,
      planKey,
      planDisplayName: allowance.planLabel,
      planSource: allowance.planSource,
      emailConfirmed: allowance.emailConfirmed,
      creditsUsed: allowance.creditsUsed,
      creditsAllowed: allowance.creditsAllowed,
      creditsRemaining: allowance.creditsRemaining,
      planCreditsUsed: allowance.planCreditsUsed,
      planCreditsRemaining: allowance.planCreditsRemaining,
      oneTimeCreditsRemaining: allowance.oneTimeCreditsRemaining,
      creditWindow: allowance.creditWindow,
      creditLedgerStatus: allowance.creditLedgerStatus,
      scanCreditCosts: allowance.scanCreditCosts,
      allowedScanTypes: allowance.allowedScanTypes,
      deepScansUsed: allowance.deepScansUsed,
      deepScansAllowed: allowance.deepScansAllowed,
      deepScansRemaining: allowance.deepScansRemaining,
      privateBetaRequired: allowance.privateBetaRequired,
      privateBetaApproved: allowance.privateBetaApproved,
      privateBetaBlocked: allowance.privateBetaBlocked,
      privateBetaStatus: allowance.privateBetaStatus,
      privateBetaExpiresAt: allowance.privateBetaExpiresAt,
      privateBetaMessage: allowance.privateBetaMessage,
      privateBetaMaxLevel: allowance.privateBetaMaxLevel,
      privateBetaQuickScanCredits: allowance.privateBetaQuickScanCredits,
      privateBetaProfileMatchScansRemaining: allowance.privateBetaProfileMatchScansRemaining,
      privateBetaDeepScanCredits: allowance.privateBetaDeepScanCredits,
      betaStatus: allowance.betaStatus,
      betaActive: allowance.betaActive,
      betaExpired: allowance.betaExpired,
      betaStartedAt: allowance.betaStartedAt,
      betaExpiresAt: allowance.betaExpiresAt,
      betaDaysRemaining: allowance.betaDaysRemaining,
      betaWeeklyCredits: allowance.betaWeeklyCredits,
      betaApplicationStrategyCap: allowance.betaApplicationStrategyCap,
      requiresConfirmedEmail: allowance.requiresConfirmedEmail,
      scansUsed: allowance.scansUsed,
      scansAllowed: allowance.scansAllowed,
      scansRemaining: scansRemaining(allowance),
      allowed: allowance.allowed
    });
  } catch (error) {
    const statusCode = [401, 403].includes(Number(error.statusCode)) ? Number(error.statusCode) : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : statusCode === 403 ? error.code || "ACCOUNT_ACCESS_DENIED" : "SCAN_ALLOWANCE_ERROR",
      message: statusCode === 401
        ? "Log in to view scan allowance."
        : statusCode === 403
          ? error.message || "This account cannot access scan allowance."
          : "Could not load scan allowance."
    });
  }
}

function scansRemaining(allowance) {
  if (allowance.scanQuota) return allowance.scanQuota.remaining;
  if (allowance.creditsAllowed === null) return null;
  return Math.max(0, allowance.creditsRemaining);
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

module.exports = { handleScanAllowance };
