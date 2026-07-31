const { getAuthenticatedUser } = require("./scan-access");
const { getSupabasePublicConfig } = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { isRolePathEnabled } = require("./acquisition-config");
const { sanitizeCompanyName, sanitizeJobTitle } = require("../src/lib/jobMetadata");
const {
  APPLICATION_PLAYBOOK_ACTION_LABELS,
  APPLICATION_PLAYBOOK_CREDIT_COSTS,
  APPLICATION_PLAYBOOK_STEPS,
  PLAYBOOK_CONTEXT_TYPES,
  PLAYBOOK_STEP_STATUSES
} = require("../src/lib/applicationPlaybookShared");

const MAX_BODY_BYTES = 12_000;
const MAX_TEXT = 600;
const VALID_CONTEXT_TYPES = new Set(PLAYBOOK_CONTEXT_TYPES);
const VALID_STEP_KEYS = new Set(APPLICATION_PLAYBOOK_STEPS.map((step) => step.key));
const VALID_STEP_STATUSES = new Set(PLAYBOOK_STEP_STATUSES);

const SCAN_SELECT = [
  "id",
  "scan_type",
  "job_title",
  "company",
  "job_url",
  "source_url",
  "source_domain",
  "overall_score",
  "recommendation",
  "recommended_action",
  "matched_skills",
  "missing_skills",
  "red_flags",
  "tailoring_suggestions",
  "result_summary",
  "scan_quality",
  "description_state",
  "created_at",
  "result_json",
  "deleted_at"
].join(",");

const APPLICATION_SELECT = [
  "id",
  "scan_result_id",
  "job_title",
  "company",
  "source_url",
  "source_domain",
  "score",
  "recommendation",
  "current_stage",
  "status",
  "application_date",
  "deadline",
  "notes",
  "next_step",
  "next_step_date",
  "created_at",
  "updated_at"
].join(",");

const STEP_STATUS_SELECT = "id,context_type,context_id,step_key,status,updated_at";

async function handleApplicationPlaybook(req, res) {
  setCorsHeaders(req, res);

  if (!isRolePathEnabled()) {
    sendJson(res, 404, {
      ok: false,
      error: "ROLEPATH_DISABLED",
      message: "RolePath is not available during beta."
    });
    return;
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (!["GET", "PATCH"].includes(req.method)) {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "application-playbook:ip",
    windowMs: 5 * 60_000,
    max: 80
  }))) return;

  try {
    const user = await getAuthenticatedUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "application-playbook:user",
      key: user.id,
      windowMs: 5 * 60_000,
      max: 80
    }))) return;

    if (req.method === "GET") {
      const request = parseContextRequest(req.url);
      const context = await readOwnedPlaybookContext(user.accessToken, user.id, request.contextType, request.contextId);
      const steps = await readStepStatuses(user.accessToken, user.id, request.contextType, request.contextId);
      sendJson(res, 200, {
        ok: true,
        playbook_available: steps.available,
        context,
        step_statuses: steps.statuses,
        steps: APPLICATION_PLAYBOOK_STEPS,
        generation: {
          enabled: false,
          reason: "Detailed generation is planned for Phase 2.",
          credit_costs: APPLICATION_PLAYBOOK_CREDIT_COSTS,
          action_labels: APPLICATION_PLAYBOOK_ACTION_LABELS
        }
      });
      return;
    }

    const body = parseJsonBody(await readRequestBody(req));
    const contextType = normalizeContextType(body.contextType || body.context_type);
    const contextId = cleanUuid(body.contextId || body.context_id);
    const stepKey = cleanStepKey(body.stepKey || body.step_key);
    const status = cleanStepStatus(body.status);

    if (!contextType || !contextId || !stepKey || !status) {
      sendJson(res, 400, {
        ok: false,
        error: "INVALID_PLAYBOOK_STEP_STATUS",
        message: "Choose a valid playbook context, step, and status."
      });
      return;
    }

    await readOwnedPlaybookContext(user.accessToken, user.id, contextType, contextId);
    const updated = await upsertStepStatus(user.id, contextType, contextId, stepKey, status);
    sendJson(res, 200, {
      ok: true,
      step_status: updated,
      message: "Playbook step updated."
    });
  } catch (error) {
    const statusCode = playbookStatusCode(error);
    sendJson(res, statusCode, {
      ok: false,
      error: playbookErrorCode(error, statusCode),
      message: playbookErrorMessage(error, statusCode)
    });
  }
}

async function readOwnedPlaybookContext(accessToken, userId, contextType, contextId) {
  const type = normalizeContextType(contextType);
  const id = cleanUuid(contextId);
  if (!type || !id) {
    const error = new Error("Invalid playbook context.");
    error.statusCode = 400;
    error.code = "INVALID_PLAYBOOK_CONTEXT";
    throw error;
  }

  if (type === "application") {
    const application = await readOwnedApplication(accessToken, userId, id);
    let scan = null;
    if (application?.scan_result_id) {
      scan = await readOwnedScan(accessToken, userId, application.scan_result_id).catch((error) => {
        if (error.statusCode === 404) return null;
        throw error;
      });
    }
    return {
      context_type: "application",
      context_id: application.id,
      application,
      scan
    };
  }

  const scan = await readOwnedScan(accessToken, userId, id);
  const application = await readApplicationByScan(accessToken, userId, id).catch((error) => {
    if (isMissingTableError(error)) return null;
    throw error;
  });
  return {
    context_type: "scan",
    context_id: scan.id,
    application,
    scan
  };
}

async function readOwnedScan(accessToken, userId, scanId) {
  const rows = await supabaseRest(accessToken, `scan_results?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(scanId)}&deleted_at=is.null&select=${SCAN_SELECT}&limit=1`);
  const scan = sanitizeScanContext(rows[0]);
  if (!scan) {
    const error = new Error("Scan history item was not found for this account.");
    error.statusCode = 404;
    error.code = "SCAN_NOT_FOUND";
    throw error;
  }
  return scan;
}

async function readOwnedApplication(accessToken, userId, applicationId) {
  const rows = await supabaseRest(accessToken, `applications?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(applicationId)}&deleted_at=is.null&select=${APPLICATION_SELECT}&limit=1`);
  const application = sanitizeApplicationContext(rows[0]);
  if (!application) {
    const error = new Error("Application was not found for this account.");
    error.statusCode = 404;
    error.code = "APPLICATION_NOT_FOUND";
    throw error;
  }
  return application;
}

async function readApplicationByScan(accessToken, userId, scanId) {
  const rows = await supabaseRest(accessToken, `applications?user_id=eq.${encodeValue(userId)}&scan_result_id=eq.${encodeValue(scanId)}&deleted_at=is.null&select=${APPLICATION_SELECT}&limit=1`);
  return sanitizeApplicationContext(rows[0]);
}

async function readStepStatuses(accessToken, userId, contextType, contextId) {
  try {
    const rows = await supabaseRest(
      accessToken,
      `application_playbook_steps?user_id=eq.${encodeValue(userId)}&context_type=eq.${encodeValue(contextType)}&context_id=eq.${encodeValue(contextId)}&select=${STEP_STATUS_SELECT}`
    );
    return {
      available: true,
      statuses: rows.map(sanitizeStepStatus).filter(Boolean)
    };
  } catch (error) {
    if (isMissingTableError(error)) return { available: false, statuses: [] };
    throw error;
  }
}

async function upsertStepStatus(userId, contextType, contextId, stepKey, status) {
  const rows = await supabaseRest(
    "",
    `application_playbook_steps?on_conflict=user_id,context_type,context_id,step_key&select=${STEP_STATUS_SELECT}`,
    {
      method: "POST",
      serviceRole: true,
      prefer: "resolution=merge-duplicates,return=representation",
      body: {
        user_id: userId,
        context_type: contextType,
        context_id: contextId,
        step_key: stepKey,
        status,
        updated_at: new Date().toISOString()
      }
    }
  );
  return sanitizeStepStatus(rows[0]);
}

function sanitizeScanContext(row) {
  if (!row || typeof row !== "object") return null;
  const result = row.result_json && typeof row.result_json === "object" ? row.result_json : {};
  const score = firstNumber(row.overall_score, result.overallScore, result.fitScore, result.score, result.scores?.overall, result.scores?.cvFit);
  const sourceUrl = cleanUrl(row.source_url || row.job_url);
  const keyRequirements = uniqueText([
    ...arrayOfText(result.topRequirements, 8),
    ...arrayOfText(result.keyRequirements, 8),
    ...arrayOfText(result.requiredSkills, 8),
    ...arrayOfText(result.jobRequirements, 8),
    ...arrayOfText(result.roleRequirements, 8),
    ...arrayOfText(result.requirements, 8),
    ...arrayOfText(result.skills, 8),
    ...arrayOfText(row.missing_skills, 8)
  ]).slice(0, 5);
  const tailoringAdvice = uniqueText([
    ...arrayOfText(row.tailoring_suggestions, 8),
    ...arrayOfText(result.tailoring_suggestions, 8),
    ...arrayOfText(result.cvImprovementSuggestions, 8),
    ...arrayOfText(result.briefTailoringPlan, 8),
    ...arrayOfText(result.cvPositioningBullets, 8),
    ...arrayOfText(result.cv_emphasis, 8),
    ...arrayOfText(result.cvEmphasis, 8),
    ...arrayOfText(result.application_strategy?.cv_bullet_ideas, 4),
    ...arrayOfText(result.applicationStrategyPlan?.applicationStrategy?.cvBulletIdeas, 4)
  ]).slice(0, 6);
  const biggestBlocker = firstText(
    result.biggestBlocker,
    result.biggest_blocker,
    result.biggest_rejection_risk?.risk,
    result.biggestRejectionRisk?.risk,
    result.rejectionRisk?.risk,
    firstTextFromArray(result.hardBlockers),
    firstTextFromArray(result.softRisks),
    firstTextFromArray(row.red_flags),
    firstTextFromArray(row.missing_skills)
  );
  return {
    id: cleanUuid(row.id),
    scan_type: cleanText(row.scan_type, 40),
    job_title: displayJobTitle(row, result),
    company: displayCompany(row, result),
    job_url: sourceUrl,
    source_url: sourceUrl,
    source_domain: cleanDomain(row.source_domain || domainFromUrl(sourceUrl)),
    verdict: cleanText(row.recommended_action || result.recommendedAction || result.decisionVerdict || result.overallVerdict || row.recommendation, 140),
    recommendation: cleanText(row.recommendation || result.recommendation || result.decision || "", 240),
    score,
    biggest_blocker: cleanText(biggestBlocker, 240),
    key_requirements: keyRequirements,
    matched_skills: arrayOfText(row.matched_skills, 8).slice(0, 6),
    missing_skills: arrayOfText(row.missing_skills, 8).slice(0, 6),
    tailoring_advice: tailoringAdvice,
    result_summary: cleanText(row.result_summary || result.summary || result.verdictExplanation || "", 900),
    scan_quality: cleanText(row.scan_quality || row.description_state || "", 80),
    application_strategy_summary: cleanText(result.applicationStrategyPlan?.summary || result.application_strategy?.summary || "", 500),
    created_at: row.created_at || null
  };
}

function sanitizeApplicationContext(row) {
  if (!row || typeof row !== "object") return null;
  const sourceUrl = cleanUrl(row.source_url);
  return {
    id: cleanUuid(row.id),
    scan_result_id: cleanUuid(row.scan_result_id),
    job_title: sanitizeJobTitle(cleanText(row.job_title, 240)) || "Untitled role",
    company: sanitizeCompanyName(cleanText(row.company, 180)),
    source_url: sourceUrl,
    source_domain: cleanDomain(row.source_domain || domainFromUrl(sourceUrl)),
    score: firstNumber(row.score),
    recommendation: cleanText(row.recommendation, 240),
    current_stage: cleanText(row.current_stage, 80),
    status: cleanText(row.status, 80),
    application_date: cleanDate(row.application_date),
    deadline: cleanDate(row.deadline),
    notes: cleanText(row.notes, 1200),
    next_step: cleanText(row.next_step, 500),
    next_step_date: cleanDate(row.next_step_date),
    created_at: row.created_at || null,
    updated_at: row.updated_at || null
  };
}

function sanitizeStepStatus(row) {
  if (!row || typeof row !== "object") return null;
  const stepKey = cleanStepKey(row.step_key);
  const status = cleanStepStatus(row.status);
  if (!stepKey || !status) return null;
  return {
    id: cleanUuid(row.id),
    context_type: normalizeContextType(row.context_type),
    context_id: cleanUuid(row.context_id),
    step_key: stepKey,
    status,
    updated_at: row.updated_at || null
  };
}

async function supabaseRest(accessToken, path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bearerToken = options.serviceRole ? serviceRoleKey : accessToken;
  const apiKey = options.serviceRole ? serviceRoleKey : config.anonKey;
  if (options.serviceRole && !serviceRoleKey) {
    const error = new Error("Server-side playbook writes are not configured.");
    error.statusCode = 503;
    error.code = "SERVICE_ROLE_UNAVAILABLE";
    throw error;
  }
  if (!bearerToken) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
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
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    throw error;
  }
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

function parseContextRequest(urlValue) {
  const url = new URL(urlValue || "/", "http://rolesift.local");
  const contextType = normalizeContextType(url.searchParams.get("contextType") || url.searchParams.get("context_type"));
  const contextId = cleanUuid(url.searchParams.get("contextId") || url.searchParams.get("context_id"));
  if (!contextType || !contextId) {
    const error = new Error("Choose a saved scan or application.");
    error.statusCode = 400;
    error.code = "INVALID_PLAYBOOK_CONTEXT";
    throw error;
  }
  return { contextType, contextId };
}

function parseJsonBody(text) {
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      const error = new Error("Playbook body must be a JSON object.");
      error.statusCode = 400;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.statusCode) throw error;
    const invalid = new Error("Playbook body must be valid JSON.");
    invalid.statusCode = 400;
    throw invalid;
  }
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error("Playbook payload is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function normalizeContextType(value) {
  const type = String(value || "").trim().toLowerCase();
  return VALID_CONTEXT_TYPES.has(type) ? type : "";
}

function cleanStepKey(value) {
  const key = String(value || "").trim().toLowerCase();
  return VALID_STEP_KEYS.has(key) ? key : "";
}

function cleanStepStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return VALID_STEP_STATUSES.has(status) ? status : "";
}

function displayJobTitle(row = {}, result = {}) {
  const title = [
    row.job_title,
    result.jobTitle,
    result.job_title,
    result.jobMetadata?.title,
    result.metadata?.title,
    result.role?.title
  ].map((value) => sanitizeJobTitle(cleanText(value, 240))).find(Boolean);
  return title || "Untitled role";
}

function displayCompany(row = {}, result = {}) {
  const company = [
    row.company,
    result.company,
    result.companyName,
    result.jobMetadata?.company,
    result.metadata?.company,
    result.role?.company
  ].map((value) => sanitizeCompanyName(cleanText(value, 180))).find(Boolean);
  return company || "";
}

function firstNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return Math.max(0, Math.min(100, Math.round(number)));
  }
  return null;
}

function firstText(...values) {
  return values.map((value) => cleanText(textFromValue(value), MAX_TEXT)).find(Boolean) || "";
}

function firstTextFromArray(value) {
  return arrayOfText(value, 1)[0] || "";
}

function arrayOfText(value, limit = 8) {
  const source = Array.isArray(value) ? value : value ? [value] : [];
  return source
    .flatMap((item) => {
      if (item && typeof item === "object") {
        return [
          item.point,
          item.label,
          item.title,
          item.summary,
          item.detail,
          item.requirement,
          item.skill,
          item.risk,
          item.text
        ];
      }
      return [item];
    })
    .map((item) => cleanText(item, 220))
    .filter(Boolean)
    .slice(0, limit);
}

function uniqueText(values = []) {
  const seen = new Set();
  return values.filter((value) => {
    const text = cleanText(value, 240);
    const key = text.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function textFromValue(value) {
  if (!value || typeof value !== "object") return value;
  return value.risk || value.title || value.label || value.summary || value.detail || value.point || value.text || "";
}

function cleanUuid(value) {
  const clean = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean) ? clean : "";
}

function cleanText(value, maxLength = MAX_TEXT) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, Math.max(1, maxLength));
}

function cleanDate(value) {
  const text = cleanText(value, 40);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function cleanUrl(value) {
  const text = cleanText(value, 2000);
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href.slice(0, 2000) : "";
  } catch {
    return "";
  }
}

function cleanDomain(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 180);
}

function domainFromUrl(value) {
  try {
    return new URL(value).hostname || "";
  } catch {
    return "";
  }
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data) {
  const message = cleanText(data?.message || data?.hint || data?.details || "Database request failed.", 240);
  return message || "Database request failed.";
}

function isMissingTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("not found");
}

function playbookStatusCode(error) {
  if ([400, 401, 404, 413, 424, 503].includes(error.statusCode)) return error.statusCode;
  if (isMissingTableError(error)) return 424;
  return 500;
}

function playbookErrorCode(error, statusCode) {
  if (statusCode === 400) return error.code || "INVALID_PLAYBOOK_REQUEST";
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 404) return error.code || "PLAYBOOK_CONTEXT_NOT_FOUND";
  if (statusCode === 413) return "PLAYBOOK_PAYLOAD_TOO_LARGE";
  if (statusCode === 424) return "PLAYBOOK_MIGRATION_REQUIRED";
  if (statusCode === 503) return error.code || "PLAYBOOK_SERVICE_UNAVAILABLE";
  return "APPLICATION_PLAYBOOK_ERROR";
}

function playbookErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in to open an Application Playbook.";
  if (statusCode === 404) return error.message || "That saved scan or application was not found for this account.";
  if (statusCode === 424) return "Apply the Application Playbook Supabase migration before saving playbook progress.";
  if (statusCode === 503) return error.message || "Application Playbook is not fully configured.";
  if (statusCode === 400 || statusCode === 413) return error.message || "Application Playbook input is invalid.";
  return "Could not load the Application Playbook.";
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, PATCH, OPTIONS");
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
  handleApplicationPlaybook,
  __test: {
    sanitizeScanContext,
    sanitizeApplicationContext,
    sanitizeStepStatus,
    normalizeContextType,
    cleanStepKey,
    cleanStepStatus,
    arrayOfText
  }
};
