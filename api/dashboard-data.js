const {
  getAuthenticatedUser,
  getCreditAllowance,
  getScanCreditCost,
  requireAccountEntitlement,
  planDisplayName
} = require("./scan-access");
const { getSupabasePublicConfig } = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { sanitizeCompanyName, sanitizeJobTitle } = require("../src/lib/jobMetadata");

const MAX_HISTORY_ROWS = 50;
const MAX_USAGE_ROWS = 1000;
const MAX_VALIDATION_ROWS = 500;
const SCAN_HISTORY_BASE_SELECT = [
  "id",
  "scan_type",
  "job_title",
  "company",
  "job_url",
  "source_domain",
  "source_url",
  "source_mode",
  "restricted_source",
  "description_state",
  "scan_quality",
  "extraction_method",
  "overall_score",
  "recommendation",
  "recommended_action",
  "matched_skills",
  "missing_skills",
  "red_flags",
  "result_summary",
  "private_to_user",
  "role_category",
  "sector",
  "credits_charged",
  "created_at",
  "expires_at"
].join(",");
const SCAN_HISTORY_SCORE_SELECT = `${SCAN_HISTORY_BASE_SELECT},result_json`;
const SCAN_HISTORY_DETAIL_SELECT = `${SCAN_HISTORY_BASE_SELECT},tailoring_suggestions,result_json`;
const SCAN_COMPLETED_EVENTS = new Set([
  "scan_completed_quick",
  "scan_completed_full",
  "scan_completed_full_cv",
  "scan_completed_deep"
]);

async function handleDashboardSummary(req, res) {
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
    namespace: "dashboard-summary:ip",
    windowMs: 5 * 60_000,
    max: 60
  }))) return;

  try {
    const context = await getDashboardContext(req);
    await requireAccountEntitlement(context.user, context.accessToken);
    if (!(await enforceRateLimit(req, res, {
      namespace: "dashboard-summary:user",
      key: context.user.id,
      windowMs: 5 * 60_000,
      max: 60
    }))) return;
    const summary = await buildDashboardSummary(context);
    sendJson(res, 200, summary);
  } catch (error) {
    const statusCode = error.statusCode === 401 || error.statusCode === 403 ? error.statusCode : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401
        ? "AUTHENTICATION_REQUIRED"
        : statusCode === 403
          ? error.code || "ACCOUNT_ACCESS_DENIED"
          : "DASHBOARD_SUMMARY_ERROR",
      message: statusCode === 401
        ? "Log in to view dashboard data."
        : statusCode === 403
          ? error.message || "This account cannot access dashboard data."
          : "Could not load dashboard data."
    });
  }
}

async function handleScanHistory(req, res) {
  setCorsHeaders(req, res, "GET, DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "DELETE") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "scan-history:ip",
    windowMs: 5 * 60_000,
    max: 60
  }))) return;

  try {
    const context = await getDashboardContext(req);
    await requireAccountEntitlement(context.user, context.accessToken);
    if (!(await enforceRateLimit(req, res, {
      namespace: "scan-history:user",
      key: context.user.id,
      windowMs: 5 * 60_000,
      max: 60
    }))) return;
    const request = parseScanHistoryRequest(req.url);
    if (request.hasId && !request.id) {
      const error = new Error("Invalid scan history item id.");
      error.statusCode = 400;
      error.code = "INVALID_SCAN_ID";
      throw error;
    }
    if (req.method === "DELETE") {
      const deleted = await softDeleteScanHistoryItem(context.user.id, request.id);
      if (!deleted) {
        sendJson(res, 404, {
          ok: false,
          error: "SCAN_NOT_FOUND",
          message: "Scan history item was not found for this account."
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        deleted_scan_id: deleted.id,
        deleted_at: deleted.deleted_at
      });
      return;
    }

    if (request.hasId) {
      const scan = await readScanHistoryDetail(context.accessToken, context.user.id, request.id);
      if (!scan) {
        sendJson(res, 404, {
          ok: false,
          error: "SCAN_NOT_FOUND",
          message: "Scan history item was not found for this account."
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        history_available: true,
        scan
      });
      return;
    }

    const history = await readScanHistory(context.accessToken, context.user.id, request.limit, { offset: request.offset });
    sendJson(res, 200, {
      ok: true,
      history_available: history.available,
      scans: history.scans,
      has_more: history.hasMore,
      next_offset: request.offset + history.scans.length,
      insights: buildScanHistoryInsights(history.scans)
    });
  } catch (error) {
    const statusCode = [400, 401, 403, 404, 503].includes(error.statusCode) ? error.statusCode : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401
        ? "AUTHENTICATION_REQUIRED"
        : statusCode >= 500 && statusCode !== 503
          ? "SCAN_HISTORY_ERROR"
          : error.code || "SCAN_HISTORY_ERROR",
      message: statusCode === 401
        ? "Log in to view scan history."
        : statusCode === 403
          ? error.message || "This account cannot access scan history."
          : [400, 404, 503].includes(statusCode)
            ? error.message || "Could not load scan history."
            : "Could not load scan history."
    });
  }
}

async function getDashboardContext(req) {
  const user = await getAuthenticatedUser(req);
  return {
    user,
    accessToken: user.accessToken
  };
}

async function buildDashboardSummary(context) {
  const [allowance, profile, subscription, usageEvents, history, validationEvents, jobFitProfile] = await Promise.all([
    getCreditAllowance(context.user, context.accessToken),
    readProfile(context.accessToken, context.user.id),
    readSubscription(context.accessToken, context.user.id),
    readUsageEvents(context.accessToken, context.user.id),
    readScanHistory(context.accessToken, context.user.id, MAX_HISTORY_ROWS),
    readValidationEvents(context.accessToken, context.user.id),
    readJobFitProfile(context.accessToken, context.user.id)
  ]);

  const usageBreakdown = scanTypeBreakdownFromUsage(usageEvents);
  const historyBreakdown = scanTypeBreakdownFromHistory(history.scans);
  const scanTypeBreakdown = mergeBreakdowns(usageBreakdown, historyBreakdown);
  const metrics = buildMetrics(usageEvents, history.scans, validationEvents);
  const commonRiskFlags = commonFlags(history.scans);
  if (allowance.privateBetaBlocked) {
    const error = new Error(allowance.privateBetaMessage || "Access is currently invite-only. Use the account that was invited or request a fresh access code.");
    error.statusCode = 403;
    error.code = allowance.privateBetaStatus === "expired" ? "INVITE_ACCESS_EXPIRED" : "INVITE_ACCESS_REQUIRED";
    throw error;
  }
  const planKey = allowance.currentPlan === "beta" ? "beta_pro" : allowance.currentPlan;
  const planDisplayNameValue = allowance.planLabel || planDisplayName(allowance.currentPlan);

  return {
    ok: true,
    user: {
      id: context.user.id,
      display_name: cleanText(profile?.display_name || displayNameFromUser(context.user))
    },
    account: {
      plan: allowance.currentPlan,
      plan_label: allowance.planLabel || planDisplayNameValue,
      planKey,
      planDisplayName: planDisplayNameValue,
      plan_source: allowance.planSource,
      subscription_status: allowance.subscriptionStatus || subscription?.status || "none",
      subscription_plan: subscription?.plan || allowance.currentPlan,
      current_period_end: subscription?.current_period_end || null,
      credits_remaining: allowance.creditsRemaining,
      credit_allowance: allowance.creditsAllowed,
      credit_window: allowance.creditWindow,
      credits_used: allowance.creditsUsed,
      beta_status: allowance.betaStatus,
      beta_active: allowance.betaActive,
      beta_expired: allowance.betaExpired,
      beta_started_at: allowance.betaStartedAt,
      beta_expires_at: allowance.betaExpiresAt,
      beta_days_remaining: allowance.betaDaysRemaining,
      beta_weekly_credits: allowance.betaWeeklyCredits,
      beta_application_strategy_cap: allowance.betaApplicationStrategyCap,
      allowed_scan_types: allowance.allowedScanTypes,
      scan_costs: {
        quick: allowance.scanCreditCosts?.quick ?? getScanCreditCost("quick"),
        full_cv: allowance.scanCreditCosts?.full_cv ?? getScanCreditCost("full_cv"),
        deep: allowance.scanCreditCosts?.deep ?? getScanCreditCost("deep")
      },
      deep_scans_used: allowance.deepScansUsed,
      deep_scans_allowed: allowance.deepScansAllowed,
      deep_scans_remaining: allowance.deepScansRemaining,
      email_confirmed: allowance.emailConfirmed,
      private_beta_required: allowance.privateBetaRequired,
      private_beta_approved: allowance.privateBetaApproved,
      private_beta_blocked: allowance.privateBetaBlocked,
      private_beta_status: allowance.privateBetaStatus,
      private_beta_expires_at: allowance.privateBetaExpiresAt,
      private_beta_message: allowance.privateBetaMessage,
      private_beta_max_level: allowance.privateBetaMaxLevel,
      private_beta_quick_scan_credits: allowance.privateBetaQuickScanCredits,
      private_beta_profile_match_scans_remaining: allowance.privateBetaProfileMatchScansRemaining,
      private_beta_deep_scan_credits: allowance.privateBetaDeepScanCredits
    },
    profile: {
      display_name: cleanText(profile?.display_name || ""),
      target_roles: cleanText(profile?.target_roles || ""),
      target_salary: cleanNumber(profile?.target_salary),
      location: cleanText(profile?.location || ""),
      remote_preference: cleanText(profile?.remote_preference || ""),
      contract_preference: cleanText(profile?.contract_preference || ""),
      skills: cleanText(profile?.skills || ""),
      dealbreakers: cleanText(profile?.dealbreakers || ""),
      career_goals: cleanText(profile?.career_goals || ""),
      plan: profile?.plan || "free",
      created_at: profile?.created_at || null,
      updated_at: profile?.updated_at || null
    },
    job_fit_profile: sanitizeJobFitProfileStatus(jobFitProfile),
    metrics,
    scan_type_breakdown: scanTypeBreakdown,
    validation_metrics: validationMetrics(validationEvents),
    recent_feedback: sanitizeRecentFeedback(validationEvents),
    common_risk_flags: commonRiskFlags,
    salary_realism_trend: scoreTrend(history.scans, "salaryRealism"),
    cv_fit_average: averageScore(history.scans, "cvFit"),
    recent_scans: history.scans.slice(0, 8),
    history_available: history.available,
    suggested_next_actions: suggestedActions(allowance, metrics, commonRiskFlags, history)
  };
}

async function readProfile(accessToken, userId) {
  try {
    const rows = await supabaseRest(accessToken, `profiles?user_id=eq.${encodeValue(userId)}&select=id,user_id,plan,display_name,target_roles,target_salary,location,remote_preference,contract_preference,skills,dealbreakers,career_goals,created_at,updated_at&limit=1`);
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error)) return null;
    if (isMissingProfilePreferenceColumn(error)) return readBasicProfile(accessToken, userId);
    throw error;
  }
}

async function readBasicProfile(accessToken, userId) {
  const rows = await supabaseRest(accessToken, `profiles?user_id=eq.${encodeValue(userId)}&select=id,user_id,plan,created_at,updated_at&limit=1`);
  return rows[0] || null;
}

async function readSubscription(accessToken, userId) {
  try {
    const rows = await supabaseRest(accessToken, `subscriptions?user_id=eq.${encodeValue(userId)}&select=status,plan,current_period_end,created_at,updated_at&limit=1`);
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

async function readJobFitProfile(accessToken, userId) {
  try {
    const rows = await supabaseRest(
      accessToken,
      `job_fit_profiles?user_id=eq.${encodeValue(userId)}&select=id,profile_json,raw_cv_stored,updated_at,created_at&limit=1`
    );
    return rows[0] || null;
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

async function readUsageEvents(accessToken, userId) {
  try {
    return supabaseRest(accessToken, `usage_events?user_id=eq.${encodeValue(userId)}&select=event_type,created_at&order=created_at.desc&limit=${MAX_USAGE_ROWS}`);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function readValidationEvents(accessToken, userId) {
  try {
    return supabaseRest(
      accessToken,
      `scan_validation_events?user_id=eq.${encodeValue(userId)}&select=scan_type,verdict,decision_before,decision_after,decision_changed,usefulness_score,trust_score,most_useful,wrong_vague_missing,scan_another,would_pay,used_chatgpt,chatgpt_comparison,estimated_minutes_saved,created_at&order=created_at.desc&limit=${MAX_VALIDATION_ROWS}`
    );
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function readScanHistory(accessToken, userId, limit = MAX_HISTORY_ROWS, options = {}) {
  try {
    const pageSize = clampLimit(limit);
    const rows = await supabaseRest(
      accessToken,
      scanHistoryListPath(userId, pageSize + 1, { includeScoreFallbackJson: true, ...options, allowLookahead: true })
    );
    return {
      available: true,
      scans: rows.slice(0, pageSize).map((row) => sanitizeScanResult(row, { detail: false })).filter(Boolean),
      hasMore: rows.length > pageSize
    };
  } catch (error) {
    if (isMissingTableError(error)) return { available: false, scans: [], hasMore: false };
    throw error;
  }
}

async function readScanHistoryDetail(accessToken, userId, scanId) {
  try {
    const rows = await supabaseRest(accessToken, scanHistoryDetailPath(userId, scanId));
    return sanitizeScanResult(rows[0], { detail: true });
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

async function softDeleteScanHistoryItem(userId, scanId) {
  const id = cleanUuidLike(scanId);
  if (!id) {
    const error = new Error("Invalid scan history item id.");
    error.statusCode = 400;
    error.code = "INVALID_SCAN_ID";
    throw error;
  }
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceRoleKey) {
    const error = new Error("Server-side scan history delete is not configured.");
    error.statusCode = 503;
    error.code = "SCAN_HISTORY_DELETE_UNAVAILABLE";
    throw error;
  }
  const rows = await supabaseRest(serviceRoleKey, scanHistorySoftDeletePath(userId, id), {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: {
      deleted_at: new Date().toISOString()
    }
  });
  return rows[0] ? {
    id: cleanText(rows[0].id),
    deleted_at: rows[0].deleted_at || null
  } : null;
}

function scanHistoryListPath(userId, limit = MAX_HISTORY_ROWS, options = {}) {
  const select = options.includeResultJson
    ? SCAN_HISTORY_DETAIL_SELECT
    : options.includeScoreFallbackJson
      ? SCAN_HISTORY_SCORE_SELECT
      : SCAN_HISTORY_BASE_SELECT;
  const offset = clampOffset(options.offset);
  const boundedLimit = options.allowLookahead
    ? Math.max(1, Math.min(MAX_HISTORY_ROWS + 1, Math.round(Number(limit) || MAX_HISTORY_ROWS)))
    : clampLimit(limit);
  return `scan_results?user_id=eq.${encodeValue(userId)}&deleted_at=is.null&select=${select}&order=created_at.desc&limit=${boundedLimit}${offset ? `&offset=${offset}` : ""}`;
}

function scanHistoryDetailPath(userId, scanId) {
  const id = cleanUuidLike(scanId);
  if (!id) return "scan_results?limit=0";
  return `scan_results?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=${SCAN_HISTORY_DETAIL_SELECT}&limit=1`;
}

function scanHistorySoftDeletePath(userId, scanId) {
  const id = cleanUuidLike(scanId);
  if (!id) return "scan_results?limit=0";
  return `scan_results?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=id,deleted_at`;
}

function sanitizeScanResult(row, options = {}) {
  if (!row || typeof row !== "object") return null;
  const result = row.result_json && typeof row.result_json === "object" ? row.result_json : {};
  const scores = result.scores && typeof result.scores === "object" ? result.scores : {};
  const flags = sanitizeFlags(result.flags);
  const matchedSkills = arrayOfText(row.matched_skills, 12)
    .concat(arrayOfText(result.cvFitNotes?.matchedSkills, 12))
    .slice(0, 12);
  const missingSkills = arrayOfText(row.missing_skills, 12)
    .concat(arrayOfText(result.cvFitNotes?.missingSkills || result.missingRequirements, 12))
    .slice(0, 12);
  const redFlags = sanitizeHistoryFlags(row.red_flags).concat(
    sanitizeHistoryFlags(result.hardBlockers || result.softRisks || result.screeningRisks)
  ).slice(0, 10);
  const tailoringSuggestions = arrayOfText(
    row.tailoring_suggestions || result.tailoring_suggestions || result.cvImprovementSuggestions || result.briefTailoringPlan || result.howToImproveFit,
    12
  );
  const sourceUrl = cleanText(row.source_url || row.job_url || "");
  const sourceDomain = cleanDomain(row.source_domain || domainFromUrl(sourceUrl));
  const recommendation = cleanText(row.recommendation || result.recommendation || result.decision || "");
  const recommendedAction = normalizeRecommendation(row.recommended_action || result.recommendedAction || result.decisionVerdict || result.overallVerdict);
  const displayJobTitle = getDisplayJobTitle(row, result);
  const displayCompany = getDisplayCompany(row, result);
  const overallScore = resolvedOverallScore(row, result, scores);
  const creditsCharged = Number(row.credits_charged || 0);
  const expiresAt = row.expires_at || null;
  const sanitized = {
    id: cleanText(row.id),
    scan_type: normalizePublicScanType(row.scan_type),
    job_title: displayJobTitle,
    display_job_title: displayJobTitle,
    company: displayCompany,
    display_company: displayCompany,
    job_url: cleanText(row.job_url || ""),
    source_domain: sourceDomain,
    source_url: sourceUrl,
    source_mode: cleanSourceMode(row.source_mode),
    restricted_source: row.restricted_source === true,
    private_to_user: row.private_to_user !== false || row.restricted_source === true,
    description_state: cleanDescriptionState(row.description_state),
    scan_quality: cleanScanQuality(row.scan_quality),
    extraction_method: cleanExtractionMethod(row.extraction_method),
    created_at: row.created_at || null,
    expires_at: expiresAt,
    cache_status: creditsCharged === 0 ? "cached" : "fresh",
    cached_reusable: expiresAt ? new Date(expiresAt).getTime() > Date.now() : false,
    credits_charged: Math.max(0, creditsCharged),
    verdict: cleanVerdict(result.decisionVerdict || result.overallVerdict),
    decision_verdict: cleanDecisionVerdict(recommendedAction || result.decisionVerdict || result.overallVerdict),
    decision: cleanText(result.decision || ""),
    overall_score: overallScore,
    recommendation,
    recommended_action: recommendedAction,
    result_summary: cleanLongText(row.result_summary || result.summary || result.verdictExplanation || ""),
    summary: cleanLongText(row.result_summary || result.summary || ""),
    time_worthiness: cleanText(result.timeWorthiness || ""),
    estimated_time_saved: sanitizeTimeSaved(result.estimatedTimeSaved, result.decisionVerdict || result.overallVerdict),
    scores: {
      cvFit: clampScore(scores.cvFit),
      salaryRealism: clampScore(scores.salaryRealism),
      contractClarity: clampScore(scores.contractClarity),
      scamRisk: clampScore(scores.scamRisk),
      careerValue: clampScore(scores.careerValue),
      commuteFlexibility: clampScore(scores.commuteFlexibility),
      roleExpectationClarity: clampScore(scores.roleExpectationClarity)
    },
    top_reasons: arrayOfText(result.topReasons, 3),
    risk_flags: flags,
    matched_skills: matchedSkills,
    missing_skills: missingSkills,
    red_flags: redFlags,
    role_category: cleanText(row.role_category || ""),
    sector: cleanText(row.sector || "")
  };
  if (options.detail) {
    sanitized.tailoring_suggestions = tailoringSuggestions;
    sanitized.safe_result_content = {
      top_reasons: sanitized.top_reasons,
      scores: sanitized.scores,
      time_worthiness: sanitized.time_worthiness,
      summary: sanitized.summary
    };
    sanitized.full_scan_result = sanitizeFullScanResult(result);
  }
  return sanitized;
}

function getDisplayJobTitle(row = {}, result = {}) {
  const candidates = [
    row.job_title,
    result.jobTitle,
    result.job_title,
    result.jobMetadata?.title,
    result.metadata?.title,
    result.role?.title
  ];
  const title = candidates.map((value) => sanitizeJobTitle(cleanText(value))).find(isMeaningfulJobTitle);
  return title || "Untitled scan";
}

function getDisplayCompany(row = {}, result = {}) {
  const candidates = [
    row.company,
    result.company,
    result.companyName,
    result.jobMetadata?.company,
    result.metadata?.company,
    result.role?.company
  ];
  const company = candidates.map((value) => sanitizeCompanyName(cleanText(value))).find(isMeaningfulCompany);
  return company || "Unknown company";
}

function resolvedOverallScore(row = {}, result = {}, scores = {}) {
  const storedScore = clampScore(row.overall_score);
  const structuredScore = firstScore(
    result.overallScore,
    result.fitScore,
    result.score,
    result.overall_score,
    result.fit_score,
    scores.overall,
    scores.overallFit,
    scores.cvFit
  );
  if (storedScore === 0 && structuredScore !== null && structuredScore > 0) return structuredScore;
  return storedScore ?? structuredScore;
}

function firstScore(...values) {
  for (const value of values) {
    const score = clampScore(value);
    if (score !== null) return score;
  }
  return null;
}

function isMeaningfulJobTitle(value) {
  const text = cleanText(value);
  if (!text) return false;
  const lower = text.toLowerCase();
  if (!sanitizeJobTitle(text)) return false;
  if (["unknown role", "current job", "detected job", "pasted job description", "untitled role", "untitled scan"].includes(lower)) return false;
  if (text.length > 180) return false;
  if (/\b(?:responsibilities|requirements|qualifications|benefits|salary|about the role|job description)\b/i.test(text) && text.length > 90) return false;
  return true;
}

function isMeaningfulCompany(value) {
  const text = cleanText(value);
  if (!text) return false;
  const lower = text.toLowerCase();
  if (!sanitizeCompanyName(text)) return false;
  if (["unknown company", "unknown employer", "company"].includes(lower)) return false;
  return text.length <= 140;
}

function sanitizeFullScanResult(value, depth = 0) {
  if (depth > 7) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return cleanLongText(value, 3000);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value
      .slice(0, 60)
      .map((item) => sanitizeFullScanResult(item, depth + 1))
      .filter((item) => item !== null && item !== undefined && item !== "");
  }
  if (typeof value !== "object") return null;

  return Object.entries(value).reduce((safe, [key, item]) => {
    const cleanKey = cleanResultKey(key);
    if (!cleanKey || isBlockedFullResultKey(cleanKey)) return safe;
    const cleaned = sanitizeFullScanResult(item, depth + 1);
    if (cleaned === null || cleaned === undefined || cleaned === "") return safe;
    if (Array.isArray(cleaned) && !cleaned.length) return safe;
    if (typeof cleaned === "object" && !Array.isArray(cleaned) && !Object.keys(cleaned).length) return safe;
    safe[cleanKey] = cleaned;
    return safe;
  }, {});
}

function cleanResultKey(key) {
  return String(key || "").replace(/[^a-zA-Z0-9_.$-]/g, "").slice(0, 80);
}

function isBlockedFullResultKey(key) {
  const normalized = String(key || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normalized) return true;
  return [
    "jobtext",
    "jobdescription",
    "rawjobdescription",
    "rawjobtext",
    "rawtext",
    "cvtext",
    "rawcv",
    "rawcvtext",
    "prompt",
    "systemprompt",
    "userprompt",
    "apikey",
    "token",
    "secret",
    "authorization",
    "debugtiming",
    "serverusage",
    "rolesiftmeta",
    "rolecheckmeta",
    "analysissource"
  ].some((blocked) => normalized.includes(blocked));
}

function buildScanHistoryInsights(scans = []) {
  const safeScans = Array.isArray(scans) ? scans.filter(Boolean) : [];
  const scoreValues = safeScans.map((scan) => Number(scan.overall_score)).filter(Number.isFinite);
  const highestScoringScan = safeScans
    .filter((scan) => Number.isFinite(Number(scan.overall_score)))
    .sort((a, b) => Number(b.overall_score) - Number(a.overall_score))[0] || null;
  return {
    scan_count: safeScans.length,
    pattern_ready: safeScans.length >= 3,
    pattern_message: safeScans.length < 3 ? "Scan a few more jobs to unlock useful patterns." : "",
    average_score: averageNumber(scoreValues),
    highest_scoring_scan: highestScoringScan ? {
      id: highestScoringScan.id,
      job_title: highestScoringScan.job_title,
      company: highestScoringScan.company,
      source_domain: highestScoringScan.source_domain,
      overall_score: highestScoringScan.overall_score
    } : null,
    common_matched_skills: countTextValues(safeScans.flatMap((scan) => scan.matched_skills || []), 6),
    common_missing_skills: countTextValues(safeScans.flatMap((scan) => scan.missing_skills || []), 6),
    recommendation_counts: countTextValues(
      safeScans.map((scan) => scan.recommended_action || scan.decision_verdict || scan.verdict).filter(Boolean),
      6
    ),
    source_patterns: countTextValues(safeScans.map((scan) => scan.source_domain).filter(Boolean), 5),
    role_patterns: countTextValues(safeScans.map((scan) => scan.role_category).filter(Boolean), 5)
  };
}

function countTextValues(values, limit) {
  const counts = new Map();
  values.forEach((value) => {
    const label = cleanText(value);
    if (!label) return;
    const key = label.toLowerCase();
    const current = counts.get(key) || { label, count: 0 };
    current.count += 1;
    counts.set(key, current);
  });
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function sanitizeHistoryFlags(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).map((flag) => {
    if (typeof flag === "string") {
      return {
        title: cleanText(flag),
        category: "",
        severity: "medium",
        detail: ""
      };
    }
    return {
      title: cleanText(flag?.title || flag?.label || flag?.name || ""),
      category: cleanText(flag?.category || flag?.type || ""),
      severity: cleanSeverity(flag?.severity || flag?.risk || flag?.level),
      detail: cleanLongText(flag?.detail || flag?.evidence || flag?.reason || flag?.why_it_matters || "", 700)
    };
  }).filter((flag) => flag.title || flag.category || flag.detail);
}

function cleanUuidLike(value) {
  const id = String(value || "").trim();
  return /^[a-z0-9][a-z0-9_-]{7,80}$/i.test(id) ? id : "";
}

function cleanDomain(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 120);
}

function domainFromUrl(value) {
  try {
    return new URL(value).hostname || "";
  } catch {
    return "";
  }
}

function normalizeRecommendation(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (["strong_apply", "apply", "high_potential", "strong_fit"].includes(normalized)) return "strong_apply";
  if (["apply_after_tailoring", "tailor", "maybe", "needs_review", "partial_fit"].includes(normalized)) return "apply_after_tailoring";
  if (["skip", "deprioritise", "deprioritize", "poor_fit", "low_potential", "high_risk"].includes(normalized)) return "skip";
  return normalized || "";
}

function cleanSourceMode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return [
    "user_initiated_expanded_current_job_scan",
    "manual_paste",
    "approved_direct_scan",
    "restricted_expanded_current_job_scan"
  ].includes(normalized) ? normalized : "";
}

function cleanDescriptionState(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return ["collapsed_detected", "expanded_likely", "unknown", "manual_paste"].includes(normalized) ? normalized : "unknown";
}

function cleanScanQuality(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return ["expanded_current_job", "partial_or_uncertain", "manual_paste"].includes(normalized) ? normalized : "partial_or_uncertain";
}

function cleanExtractionMethod(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return [
    "user_initiated_expanded_dom",
    "manual_paste",
    "approved_direct_source"
  ].includes(normalized) ? normalized : "";
}

function buildMetrics(usageEvents, scans, validationEvents = []) {
  const usageCompleted = usageEvents.filter((event) => SCAN_COMPLETED_EVENTS.has(event.event_type)).length;
  const totalScans = Math.max(usageCompleted, scans.length);
  const worthApplying = scans.filter((scan) => scan.decision_verdict === "apply").length;
  const skipped = scans.filter((scan) => scan.decision_verdict === "skip").length;
  const risky = scans.filter((scan) => scan.verdict === "high_risk" || scan.risk_flags.some((flag) => flag.severity === "high")).length;
  const estimatedMinutesSaved = scans.reduce((sum, scan) => sum + estimatedMinutesFromScan(scan), 0);
  const estimatedHoursSaved = Math.round((estimatedMinutesSaved / 60) * 10) / 10;
  const applicationsPrioritised = scans.filter((scan) => ["apply", "maybe"].includes(scan.decision_verdict)).length;
  return {
    total_scans: totalScans,
    worth_applying: worthApplying,
    skipped,
    risky,
    estimated_minutes_saved: estimatedMinutesSaved,
    estimated_hours_saved: estimatedHoursSaved,
    strong_fit_jobs_found: worthApplying,
    applications_prioritised: applicationsPrioritised,
    applications_planned: null,
    applications_completed: null,
    history_scans: scans.length,
    usage_events: usageEvents.length,
    ...validationMetrics(validationEvents)
  };
}

function validationMetrics(events) {
  const completed = events.filter((event) => event.decision_after);
  const feedback = events.filter((event) => Number.isFinite(Number(event.usefulness_score)) || Number.isFinite(Number(event.trust_score)));
  const changed = completed.filter((event) => event.decision_changed === true).length;
  const scanAnotherAnswered = events.filter((event) => event.scan_another);
  const wouldPayAnswered = events.filter((event) => event.would_pay);
  return {
    validation_events: events.length,
    decision_changed_count: changed,
    decision_changed_percentage: percentage(changed, completed.length),
    average_usefulness_score: averageNumber(feedback.map((event) => event.usefulness_score)),
    average_trust_score: averageNumber(feedback.map((event) => event.trust_score)),
    scan_another_yes_or_maybe_percentage: percentage(scanAnotherAnswered.filter((event) => event.scan_another === "yes" || event.scan_another === "maybe").length, scanAnotherAnswered.length),
    would_pay_yes_or_maybe_percentage: percentage(wouldPayAnswered.filter((event) => event.would_pay === "yes" || event.would_pay === "maybe").length, wouldPayAnswered.length)
  };
}

function sanitizeRecentFeedback(events) {
  return events
    .filter((event) => event.most_useful || event.wrong_vague_missing)
    .slice(0, 6)
    .map((event) => ({
      verdict: cleanDecisionVerdict(event.verdict),
      decision_before: cleanText(event.decision_before || ""),
      decision_after: cleanText(event.decision_after || ""),
      usefulness_score: clampFeedbackScore(event.usefulness_score),
      trust_score: clampFeedbackScore(event.trust_score),
      most_useful: cleanText(event.most_useful || ""),
      wrong_vague_missing: cleanText(event.wrong_vague_missing || ""),
      created_at: event.created_at || null
    }));
}

function sanitizeJobFitProfileStatus(row) {
  const profile = row?.profile_json && typeof row.profile_json === "object" ? row.profile_json : null;
  if (!profile) {
    return {
      saved: false,
      profile_completeness: "missing",
      label: "Profile incomplete",
      updated_at: null,
      raw_cv_stored: false
    };
  }
  const cvFacts = profile.cv_facts && typeof profile.cv_facts === "object" ? profile.cv_facts : profile;
  const preferences = profile.job_preferences && typeof profile.job_preferences === "object" ? profile.job_preferences : profile;
  const profileCompleteness = cleanText(cvFacts.profile_completeness || profile.profile_completeness || "medium") || "medium";
  const preferencesCompleteness = cleanText(profile.preferences_completeness || preferences.preferences_completeness || "");
  const evidenceCount = [
    cvFacts.education_level,
    cvFacts.degree_subject,
    Array.isArray(cvFacts.skills) && cvFacts.skills.length,
    Array.isArray(cvFacts.experience_summary) && cvFacts.experience_summary.length,
    Array.isArray(preferences.target_roles) && preferences.target_roles.length
  ].filter(Boolean).length;
  const ready = profile.profile_status === "complete" ||
    profileCompleteness === "high" && preferencesCompleteness !== "missing" ||
    evidenceCount >= 4;
  return {
    saved: true,
    profile_completeness: profileCompleteness,
    preferences_completeness: preferencesCompleteness || "unknown",
    profile_status: cleanText(profile.profile_status || (ready ? "complete" : "needs_preferences")),
    label: ready ? "Profile ready" : preferencesCompleteness === "missing" ? "Finish preferences" : "Profile partially complete",
    updated_at: row.updated_at || row.created_at || null,
    raw_cv_stored: Boolean(row.raw_cv_stored),
    skills_count: Array.isArray(cvFacts.skills) ? cvFacts.skills.length : 0,
    target_roles_count: Array.isArray(preferences.target_roles) ? preferences.target_roles.length : 0
  };
}

function percentage(numerator, denominator) {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 100);
}

function averageNumber(values) {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (!numbers.length) return null;
  return Math.round((numbers.reduce((sum, value) => sum + value, 0) / numbers.length) * 10) / 10;
}

function scanTypeBreakdownFromUsage(events) {
  return events.reduce((counts, event) => {
    if (event.event_type === "scan_completed_quick") counts.quick += 1;
    if (event.event_type === "scan_completed_full" || event.event_type === "scan_completed_full_cv") counts.full_cv += 1;
    if (event.event_type === "scan_completed_deep") counts.deep += 1;
    return counts;
  }, emptyBreakdown());
}

function scanTypeBreakdownFromHistory(scans) {
  return scans.reduce((counts, scan) => {
    if (scan.scan_type === "quick") counts.quick += 1;
    else if (scan.scan_type === "deep") counts.deep += 1;
    else counts.full_cv += 1;
    return counts;
  }, emptyBreakdown());
}

function mergeBreakdowns(primary, fallback) {
  const primaryTotal = primary.quick + primary.full_cv + primary.deep;
  return primaryTotal ? primary : fallback;
}

function emptyBreakdown() {
  return { quick: 0, full_cv: 0, deep: 0 };
}

function commonFlags(scans) {
  const counts = new Map();
  scans.forEach((scan) => {
    scan.risk_flags.forEach((flag) => {
      const label = flag.title || flag.category;
      if (!label) return;
      const key = label.toLowerCase();
      const current = counts.get(key) || { label, count: 0, severity: flag.severity || "medium" };
      current.count += 1;
      if (flag.severity === "high") current.severity = "high";
      counts.set(key, current);
    });
  });
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

function scoreTrend(scans, scoreKey) {
  return scans
    .slice(0, 8)
    .reverse()
    .map((scan) => scan.scores?.[scoreKey])
    .filter((value) => Number.isFinite(value));
}

function averageScore(scans, scoreKey) {
  const values = scans.map((scan) => scan.scores?.[scoreKey]).filter((value) => Number.isFinite(value));
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function suggestedActions(allowance, metrics, flags, history) {
  const actions = [];
  if (!history.available) {
    actions.push("Apply the scan_results migration so RoleSift can show real scan history.");
  }
  if (!history.scans.length) {
    actions.push("Run your first Quick scan from the extension to build real dashboard insights.");
  }
  if (allowance.currentPlan === "free" && allowance.creditsRemaining === 0) {
    actions.push("Upgrade when your free scans are used to keep screening roles.");
  }
  if (allowance.currentPlan === "free" && !allowance.emailConfirmed) {
    actions.push("Confirm your email before using free scans.");
  }
  if (flags.some((flag) => /salary|compensation/i.test(flag.label))) {
    actions.push("Ask for the approved salary range before spending time on flagged applications.");
  }
  if (metrics.risky > 0) {
    actions.push("Verify employer identity and official application routes for risky listings.");
  }
  if (averageScore(history.scans, "cvFit") !== null && averageScore(history.scans, "cvFit") < 65) {
    actions.push("Update your CV positioning before applying to roles with repeated fit gaps.");
  }
  if (!actions.length) {
    actions.push("Keep scanning roles before applying so your dashboard can spot patterns.");
  }
  return actions.slice(0, 5);
}

async function supabaseRest(accessToken, path, options = {}) {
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

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bearerToken = options.serviceRole ? serviceRoleKey : accessToken;
  const apiKey = options.serviceRole ? serviceRoleKey : config.anonKey;
  if (options.serviceRole && !serviceRoleKey) {
    const error = new Error("Server-side Supabase service role is not configured.");
    error.statusCode = 503;
    error.code = "SERVICE_ROLE_UNAVAILABLE";
    throw error;
  }

  const headers = {
    "apikey": apiKey,
    "Authorization": `Bearer ${bearerToken}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    throw error;
  }
  return Array.isArray(data) ? data : data ? [data] : [];
}

function parseScanHistoryRequest(urlValue) {
  try {
    const url = new URL(urlValue || "/", "http://rolesift.local");
    const rawId = url.searchParams.get("id") || "";
    return {
      hasId: url.searchParams.has("id"),
      id: cleanUuidLike(rawId),
      limit: clampLimit(url.searchParams.get("limit")),
      offset: clampOffset(url.searchParams.get("offset"))
    };
  } catch {
    return { hasId: false, id: "", limit: MAX_HISTORY_ROWS, offset: 0 };
  }
}

function parseLimit(urlValue) {
  try {
    const url = new URL(urlValue || "/", "http://rolesift.local");
    return clampLimit(url.searchParams.get("limit"));
  } catch {
    return MAX_HISTORY_ROWS;
  }
}

function clampLimit(value) {
  const limit = Number(value || MAX_HISTORY_ROWS);
  if (!Number.isFinite(limit)) return MAX_HISTORY_ROWS;
  return Math.max(1, Math.min(MAX_HISTORY_ROWS, Math.round(limit)));
}

function clampOffset(value) {
  const offset = Number(value || 0);
  if (!Number.isFinite(offset)) return 0;
  return Math.max(0, Math.min(5000, Math.round(offset)));
}

function parseJson(text) {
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

function isMissingTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache");
}

function isMissingProfilePreferenceColumn(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("schema cache") &&
    (
      message.includes("display_name") ||
      message.includes("target_roles") ||
      message.includes("target_salary") ||
      message.includes("remote_preference") ||
      message.includes("career_goals")
    );
}

function sanitizeFlags(flags) {
  return Array.isArray(flags)
    ? flags.slice(0, 8).map((flag) => ({
        title: cleanText(flag?.title || ""),
        category: cleanText(flag?.category || ""),
        severity: cleanSeverity(flag?.severity),
        detail: cleanText(flag?.detail || "")
      })).filter((flag) => flag.title || flag.category)
    : [];
}

function cleanSeverity(value) {
  const severity = String(value || "medium").trim().toLowerCase();
  return ["low", "medium", "high"].includes(severity) ? severity : "medium";
}

function cleanVerdict(value) {
  const verdict = String(value || "maybe").trim().toLowerCase().replace(/\s+/g, "_");
  if (["strong_fit", "high_potential", "strong_apply"].includes(verdict)) return "apply";
  if (["partial_fit", "needs_review", "apply_after_tailoring"].includes(verdict)) return "maybe";
  if (["poor_fit", "low_potential"].includes(verdict)) return "skip";
  return ["apply", "maybe", "skip", "high_risk"].includes(verdict) ? verdict : "maybe";
}

function cleanDecisionVerdict(value) {
  const verdict = cleanVerdict(value);
  if (verdict === "high_risk") return "skip";
  return verdict;
}

function sanitizeTimeSaved(value, verdict) {
  if (value && typeof value === "object") {
    return {
      range: cleanText(value.range || defaultTimeSavedRange(verdict)),
      copy: cleanText(value.copy || defaultTimeSavedCopy(verdict))
    };
  }
  return {
    range: defaultTimeSavedRange(verdict),
    copy: defaultTimeSavedCopy(verdict)
  };
}

function estimatedMinutesFromScan(scan) {
  const range = scan?.estimated_time_saved?.range || "";
  const numbers = String(range).match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  if (numbers.length) return Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
  const verdict = cleanDecisionVerdict(scan?.decision_verdict || scan?.verdict);
  if (verdict === "apply") return 8;
  if (verdict === "skip") return 60;
  return 30;
}

function defaultTimeSavedRange(verdict) {
  const clean = cleanDecisionVerdict(verdict);
  if (clean === "apply") return "0-15 minutes";
  if (clean === "skip") return "45-75 minutes";
  return "20-40 minutes";
}

function defaultTimeSavedCopy(verdict) {
  const clean = cleanDecisionVerdict(verdict);
  if (clean === "apply") return "Time saved by confirming this role is worth prioritising.";
  if (clean === "skip") return "Time saved if you deprioritise this lower-potential application.";
  return "Time saved by knowing what to check before investing in the application.";
}

function normalizePublicScanType(value) {
  const scanType = String(value || "full").trim().toLowerCase();
  if (scanType === "quick" || scanType === "deep") return scanType;
  return "full_cv";
}

function arrayOfText(value, limit) {
  return Array.isArray(value)
    ? value.map((item) => {
        if (typeof item === "string" || typeof item === "number") return cleanText(item);
        if (item && typeof item === "object") {
          return cleanText(item.skill || item.label || item.title || item.name || item.text || "");
        }
        return "";
      }).filter(Boolean).slice(0, limit)
    : [];
}

function cleanText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function cleanLongText(value, limit = 1200) {
  const max = Math.max(1, Math.min(4000, Number(limit) || 1200));
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function clampScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function clampFeedbackScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(1, Math.min(10, Math.round(number)));
}

function cleanNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function displayNameFromUser(user) {
  const metadata = user?.user_metadata || {};
  return cleanText(metadata.display_name || metadata.full_name || metadata.name || "").slice(0, 80);
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

function setCorsHeaders(req, res, methods = "GET, OPTIONS") {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", methods);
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

module.exports = {
  handleDashboardSummary,
  handleScanHistory,
  __test: {
    buildScanHistoryInsights,
    getDisplayJobTitle,
    resolvedOverallScore,
    sanitizeScanResult,
    sanitizeFullScanResult,
    scanHistoryListPath,
    scanHistoryDetailPath,
    scanHistorySoftDeletePath
  }
};
