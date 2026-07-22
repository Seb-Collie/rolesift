const { getAuthenticatedUser, requireAccountEntitlement } = require("./scan-access");
const { getSupabasePublicConfig } = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { sanitizeCompanyName, sanitizeJobMetadata, sanitizeJobTitle } = require("../src/lib/jobMetadata");
const {
  APPLICATION_STAGES,
  getApplicationStageLabel,
  getApplicationStageTone,
  getApplicationStatusFromStage,
  normalizeApplicationStage,
  normalizeApplicationStatus
} = require("./application-stages");

const MAX_BODY_BYTES = 20_000;
const MAX_APPLICATION_ROWS = 100;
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
const SCAN_APPLICATION_SELECT = [
  "id",
  "job_title",
  "company",
  "job_url",
  "source_url",
  "source_domain",
  "overall_score",
  "recommendation",
  "recommended_action",
  "result_json",
  "deleted_at"
].join(",");

async function handleApplications(req, res) {
  setCorsHeaders(req, res, "GET, POST, PATCH, DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (!["GET", "POST", "PATCH", "DELETE"].includes(req.method)) {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "applications:ip",
    windowMs: 5 * 60_000,
    max: 80
  }))) return;

  try {
    const context = await getApplicationsContext(req);
    await requireAccountEntitlement(context.user, context.accessToken);
    if (!(await enforceRateLimit(req, res, {
      namespace: "applications:user",
      key: context.user.id,
      windowMs: 5 * 60_000,
      max: 80
    }))) return;

    const request = parseApplicationsRequest(req.url);
    if ((req.method === "PATCH" || req.method === "DELETE") && !request.id) {
      const error = new Error("Invalid application id.");
      error.statusCode = 400;
      error.code = "INVALID_APPLICATION_ID";
      throw error;
    }

    if (req.method === "GET") {
      const applications = await readApplications(context.accessToken, context.user.id, request.limit, request.offset);
      sendJson(res, 200, {
        ok: true,
        applications_available: applications.available,
        applications: applications.applications,
        has_more: applications.hasMore,
        next_offset: applications.nextOffset,
        stages: APPLICATION_STAGES
      });
      return;
    }

    if (req.method === "POST") {
      const input = parseJsonBody(await readRequestBody(req));
      const created = await createApplication(context.accessToken, context.user.id, input);
      sendJson(res, created.already_exists ? 200 : 201, {
        ok: true,
        application: created.application,
        already_exists: created.already_exists,
        message: created.already_exists ? "This scan is already in Applications." : "Added to Applications."
      });
      return;
    }

    if (req.method === "PATCH") {
      const input = parseJsonBody(await readRequestBody(req));
      const updated = await updateApplication(context.accessToken, context.user.id, request.id, input);
      sendJson(res, 200, {
        ok: true,
        application: updated,
        message: "Application updated."
      });
      return;
    }

    const archived = await archiveApplication(context.accessToken, context.user.id, request.id);
    sendJson(res, 200, {
      ok: true,
      deleted_application_id: archived.id,
      deleted_at: archived.deleted_at,
      message: "Application archived."
    });
  } catch (error) {
    const statusCode = applicationStatusCode(error);
    sendJson(res, statusCode, {
      ok: false,
      error: applicationErrorCode(error, statusCode),
      message: applicationErrorMessage(error, statusCode)
    });
  }
}

async function getApplicationsContext(req) {
  const user = await getAuthenticatedUser(req);
  return {
    user,
    accessToken: user.accessToken
  };
}

async function readApplications(accessToken, userId, limit = MAX_APPLICATION_ROWS, offset = 0) {
  try {
    const pageSize = clampLimit(limit);
    const rows = await supabaseRest(accessToken, applicationsListPath(userId, pageSize + 1, offset, { allowLookahead: true }));
    const hasMore = rows.length > pageSize;
    const applications = rows.slice(0, pageSize).map(sanitizeApplication).filter(Boolean);
    return {
      available: true,
      applications,
      hasMore,
      nextOffset: clampOffset(offset) + applications.length
    };
  } catch (error) {
    if (isMissingTableError(error)) return { available: false, applications: [], hasMore: false, nextOffset: 0 };
    throw error;
  }
}

async function createApplication(accessToken, userId, input = {}) {
  const scanResultId = cleanUuid(input.scan_result_id || input.scanResultId);
  if (!scanResultId) {
    return createManualApplication(accessToken, userId, input);
  }

  const existing = await readApplicationByScan(accessToken, userId, scanResultId);
  if (existing) {
    return { application: existing, already_exists: true };
  }

  const scan = await readOwnedScanForApplication(accessToken, userId, scanResultId);
  if (!scan) {
    const error = new Error("Scan history item was not found for this account.");
    error.statusCode = 404;
    error.code = "SCAN_NOT_FOUND";
    throw error;
  }

  try {
    const inserted = await insertApplication(accessToken, applicationRowFromScan(scan, userId));
    return { application: sanitizeApplication(inserted), already_exists: false };
  } catch (error) {
    if (isDuplicateApplicationError(error)) {
      const duplicate = await readApplicationByScan(accessToken, userId, scanResultId);
      if (duplicate) return { application: duplicate, already_exists: true };
    }
    throw error;
  }
}

async function createManualApplication(accessToken, userId, input = {}) {
  const row = applicationRowFromManual(input, userId);
  const inserted = await insertApplication(accessToken, row);
  return { application: sanitizeApplication(inserted), already_exists: false };
}

async function readApplicationByScan(accessToken, userId, scanResultId) {
  try {
    const rows = await supabaseRest(accessToken, applicationByScanPath(userId, scanResultId));
    return sanitizeApplication(rows[0]);
  } catch (error) {
    if (isMissingTableError(error)) {
      error.statusCode = 424;
      throw error;
    }
    throw error;
  }
}

async function readOwnedScanForApplication(accessToken, userId, scanResultId) {
  const rows = await supabaseRest(accessToken, scanForApplicationPath(userId, scanResultId));
  return rows[0] || null;
}

async function insertApplication(accessToken, row) {
  const rows = await supabaseRest(accessToken, `applications?select=${APPLICATION_SELECT}`, {
    method: "POST",
    serviceRole: true,
    prefer: "return=representation",
    body: row
  });
  return rows[0] || null;
}

async function updateApplication(accessToken, userId, applicationId, input = {}) {
  const patch = buildApplicationPatch(input);
  if (!Object.keys(patch).length) {
    const error = new Error("No application fields were provided.");
    error.statusCode = 400;
    error.code = "APPLICATION_UPDATE_EMPTY";
    throw error;
  }
  const rows = await supabaseRest(accessToken, applicationByIdPath(userId, applicationId), {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: patch
  });
  if (!rows[0]) {
    const error = new Error("Application was not found for this account.");
    error.statusCode = 404;
    error.code = "APPLICATION_NOT_FOUND";
    throw error;
  }
  return sanitizeApplication(rows[0]);
}

async function archiveApplication(accessToken, userId, applicationId) {
  const rows = await supabaseRest(accessToken, applicationArchivePath(userId, applicationId), {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: {
      status: "archived",
      deleted_at: new Date().toISOString()
    }
  });
  if (!rows[0]) {
    const error = new Error("Application was not found for this account.");
    error.statusCode = 404;
    error.code = "APPLICATION_NOT_FOUND";
    throw error;
  }
  return {
    id: cleanText(rows[0].id, 80),
    deleted_at: rows[0].deleted_at || null
  };
}

function applicationRowFromScan(scan = {}, userId = "") {
  const result = scan.result_json && typeof scan.result_json === "object" ? scan.result_json : {};
  const scores = result.scores && typeof result.scores === "object" ? result.scores : {};
  return {
    user_id: userId,
    scan_result_id: cleanUuid(scan.id),
    job_title: getDisplayJobTitle(scan, result),
    company: getDisplayCompany(scan, result),
    source_url: cleanUrl(scan.source_url || scan.job_url),
    source_domain: cleanDomain(scan.source_domain || domainFromUrl(scan.source_url || scan.job_url)),
    score: resolvedOverallScore(scan, result, scores),
    recommendation: cleanText(scan.recommended_action || scan.recommendation || result.recommendedAction || result.decisionVerdict || result.overallVerdict || result.recommendation, 240),
    current_stage: "applied",
    status: "active",
    application_date: todayIsoDate()
  };
}

function applicationRowFromManual(input = {}, userId = "") {
  const metadata = sanitizeJobMetadata(input);
  if (!metadata.title) {
    const error = new Error("Enter a job title for this application.");
    error.statusCode = 400;
    error.code = "APPLICATION_TITLE_REQUIRED";
    throw error;
  }
  const stage = normalizeApplicationStage(input.current_stage || input.currentStage) || "applied";
  const derivedStatus = getApplicationStatusFromStage(stage);
  const status = derivedStatus !== "active" ? derivedStatus : normalizeApplicationStatus(input.status) || derivedStatus;
  const sourceUrl = cleanUrl(input.source_url || input.sourceUrl || input.job_url || input.jobUrl);
  return {
    user_id: userId,
    scan_result_id: null,
    job_title: metadata.title,
    company: metadata.company,
    source_url: sourceUrl,
    source_domain: cleanDomain(input.source_domain || input.sourceDomain || domainFromUrl(sourceUrl)),
    score: null,
    recommendation: "",
    current_stage: stage,
    status,
    application_date: cleanNullableDate(input.application_date || input.applicationDate || todayIsoDate()),
    deadline: cleanNullableDate(input.deadline),
    notes: cleanNullableText(input.notes, 4000),
    next_step: cleanNullableText(input.next_step ?? input.nextStep, 500),
    next_step_date: cleanNullableDate(input.next_step_date ?? input.nextStepDate)
  };
}

function buildApplicationPatch(input = {}) {
  const patch = {};
  if (Object.prototype.hasOwnProperty.call(input, "job_title") || Object.prototype.hasOwnProperty.call(input, "jobTitle")) {
    const title = sanitizeJobTitle(input.job_title ?? input.jobTitle);
    if (!title) {
      const error = new Error("Enter a valid job title for this application.");
      error.statusCode = 400;
      error.code = "APPLICATION_TITLE_REQUIRED";
      throw error;
    }
    patch.job_title = title;
  }
  if (Object.prototype.hasOwnProperty.call(input, "company") || Object.prototype.hasOwnProperty.call(input, "companyName")) {
    patch.company = sanitizeCompanyName(input.company ?? input.companyName) || null;
  }
  if (Object.prototype.hasOwnProperty.call(input, "source_url") || Object.prototype.hasOwnProperty.call(input, "sourceUrl") || Object.prototype.hasOwnProperty.call(input, "job_url") || Object.prototype.hasOwnProperty.call(input, "jobUrl")) {
    const sourceUrl = cleanUrl(input.source_url ?? input.sourceUrl ?? input.job_url ?? input.jobUrl);
    patch.source_url = sourceUrl || null;
    patch.source_domain = cleanDomain(input.source_domain ?? input.sourceDomain ?? domainFromUrl(sourceUrl)) || null;
  }
  if (Object.prototype.hasOwnProperty.call(input, "current_stage") || Object.prototype.hasOwnProperty.call(input, "currentStage")) {
    const stage = normalizeApplicationStage(input.current_stage ?? input.currentStage);
    if (!stage) {
      const error = new Error("Choose a valid application stage.");
      error.statusCode = 400;
      error.code = "INVALID_APPLICATION_STAGE";
      throw error;
    }
    patch.current_stage = stage;
    patch.status = getApplicationStatusFromStage(stage);
  }
  if (Object.prototype.hasOwnProperty.call(input, "notes")) patch.notes = cleanNullableText(input.notes, 4000);
  if (Object.prototype.hasOwnProperty.call(input, "next_step") || Object.prototype.hasOwnProperty.call(input, "nextStep")) {
    patch.next_step = cleanNullableText(input.next_step ?? input.nextStep, 500);
  }
  if (Object.prototype.hasOwnProperty.call(input, "next_step_date") || Object.prototype.hasOwnProperty.call(input, "nextStepDate")) {
    patch.next_step_date = cleanNullableDate(input.next_step_date ?? input.nextStepDate);
  }
  if (Object.prototype.hasOwnProperty.call(input, "deadline")) patch.deadline = cleanNullableDate(input.deadline);
  if (Object.prototype.hasOwnProperty.call(input, "application_date") || Object.prototype.hasOwnProperty.call(input, "applicationDate")) {
    patch.application_date = cleanNullableDate(input.application_date ?? input.applicationDate);
  }
  return patch;
}

function sanitizeApplication(row) {
  if (!row || typeof row !== "object") return null;
  const stage = normalizeApplicationStage(row.current_stage) || "applied";
  const status = normalizeApplicationStatus(row.status) || getApplicationStatusFromStage(stage);
  return {
    id: cleanText(row.id, 80),
    scan_result_id: cleanUuid(row.scan_result_id),
    job_title: sanitizeJobTitle(row.job_title) || "Untitled role",
    company: sanitizeCompanyName(row.company),
    source_url: cleanUrl(row.source_url),
    source_domain: cleanDomain(row.source_domain || domainFromUrl(row.source_url)),
    score: clampScore(row.score),
    recommendation: cleanText(row.recommendation || "", 240),
    current_stage: stage,
    stage_label: getApplicationStageLabel(stage),
    stage_tone: getApplicationStageTone(stage),
    status,
    application_date: cleanDate(row.application_date),
    deadline: cleanDate(row.deadline),
    notes: cleanText(row.notes || "", 4000),
    next_step: cleanText(row.next_step || "", 500),
    next_step_date: cleanDate(row.next_step_date),
    created_at: row.created_at || null,
    updated_at: row.updated_at || null
  };
}

function applicationsListPath(userId, limit = MAX_APPLICATION_ROWS, offset = 0, options = {}) {
  const boundedLimit = options.allowLookahead
    ? Math.max(1, Math.min(MAX_APPLICATION_ROWS + 1, Math.round(Number(limit) || MAX_APPLICATION_ROWS)))
    : clampLimit(limit);
  return `applications?user_id=eq.${encodeValue(userId)}&deleted_at=is.null&select=${APPLICATION_SELECT}&order=created_at.desc&limit=${boundedLimit}&offset=${clampOffset(offset)}`;
}

function applicationByScanPath(userId, scanResultId) {
  const id = cleanUuid(scanResultId);
  if (!id) return "applications?limit=0";
  return `applications?user_id=eq.${encodeValue(userId)}&scan_result_id=eq.${encodeValue(id)}&deleted_at=is.null&select=${APPLICATION_SELECT}&limit=1`;
}

function applicationByIdPath(userId, applicationId) {
  const id = cleanUuid(applicationId);
  if (!id) return "applications?limit=0";
  return `applications?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=${APPLICATION_SELECT}`;
}

function applicationArchivePath(userId, applicationId) {
  const id = cleanUuid(applicationId);
  if (!id) return "applications?limit=0";
  return `applications?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=id,deleted_at`;
}

function scanForApplicationPath(userId, scanResultId) {
  const id = cleanUuid(scanResultId);
  if (!id) return "scan_results?limit=0";
  return `scan_results?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=${SCAN_APPLICATION_SELECT}&limit=1`;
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
    const error = new Error("Server-side application writes are not configured.");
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

function parseApplicationsRequest(urlValue) {
  try {
    const url = new URL(urlValue || "/", "http://rolesift.local");
    return {
      id: cleanUuid(url.searchParams.get("id")),
      limit: clampLimit(url.searchParams.get("limit")),
      offset: clampOffset(url.searchParams.get("offset"))
    };
  } catch {
    return { id: "", limit: MAX_APPLICATION_ROWS, offset: 0 };
  }
}

function clampOffset(value) {
  const offset = Number.parseInt(value, 10);
  if (!Number.isFinite(offset) || offset < 0) return 0;
  return Math.min(offset, 10_000);
}

function parseJsonBody(text) {
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      const error = new Error("Application body must be a JSON object.");
      error.statusCode = 400;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.statusCode) throw error;
    const invalid = new Error("Application body must be valid JSON.");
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
        const error = new Error("Application payload is too large.");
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

function getDisplayJobTitle(row = {}, result = {}) {
  const title = [
    row.job_title,
    result.jobTitle,
    result.job_title,
    result.jobMetadata?.title,
    result.metadata?.title,
    result.role?.title
  ].map((value) => sanitizeJobTitle(cleanText(value, 240))).find(isMeaningfulJobTitle);
  return title || "Untitled role";
}

function getDisplayCompany(row = {}, result = {}) {
  const company = [
    row.company,
    result.company,
    result.companyName,
    result.jobMetadata?.company,
    result.metadata?.company,
    result.role?.company
  ].map((value) => sanitizeCompanyName(cleanText(value, 180))).find(isMeaningfulCompany);
  return company || "";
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
  const text = cleanText(value, 240);
  if (!text) return false;
  const lower = text.toLowerCase();
  if (!sanitizeJobTitle(text)) return false;
  if (["unknown role", "current job", "detected job", "pasted job description", "untitled role", "untitled scan"].includes(lower)) return false;
  if (text.length > 180) return false;
  return !(/\b(?:responsibilities|requirements|qualifications|benefits|salary|about the role|job description)\b/i.test(text) && text.length > 90);
}

function isMeaningfulCompany(value) {
  const text = cleanText(value, 180);
  if (!text) return false;
  return Boolean(sanitizeCompanyName(text)) && !["unknown company", "unknown employer", "company"].includes(text.toLowerCase()) && text.length <= 140;
}

function cleanText(value, maxLength = 500) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, Math.max(1, maxLength));
}

function cleanNullableText(value, maxLength) {
  const text = cleanText(value, maxLength);
  return text || null;
}

function cleanUuid(value) {
  const clean = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean) ? clean : "";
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

function clampScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function cleanDate(value) {
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

function cleanNullableDate(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = cleanDate(value);
  if (date) return date;
  const error = new Error("Date fields must use YYYY-MM-DD format.");
  error.statusCode = 400;
  error.code = "INVALID_APPLICATION_DATE";
  throw error;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function clampLimit(value) {
  const limit = Number(value || MAX_APPLICATION_ROWS);
  if (!Number.isFinite(limit)) return MAX_APPLICATION_ROWS;
  return Math.max(1, Math.min(MAX_APPLICATION_ROWS, Math.round(limit)));
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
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

function isDuplicateApplicationError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 409 ||
    message.includes("duplicate key") ||
    message.includes("applications_user_scan_result_active_uidx");
}

function applicationStatusCode(error) {
  if ([400, 401, 403, 404, 409, 413, 424, 503].includes(error.statusCode)) return error.statusCode;
  if (isMissingTableError(error)) return 424;
  return 500;
}

function applicationErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 403) return error.code || "APPLICATION_FORBIDDEN";
  if (statusCode === 404) return error.code || "APPLICATION_NOT_FOUND";
  if (statusCode === 424) return "APPLICATIONS_MIGRATION_REQUIRED";
  if (statusCode === 400) return error.code || "INVALID_APPLICATION_REQUEST";
  if (statusCode === 413) return "APPLICATION_PAYLOAD_TOO_LARGE";
  return error.code || "APPLICATIONS_ERROR";
}

function applicationErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in to manage applications.";
  if (statusCode === 403) return error.message || "Invite access is required to manage applications.";
  if (statusCode === 424) return "Apply the applications Supabase migration before using the Applications tracker.";
  if (statusCode === 400 || statusCode === 404 || statusCode === 413) return error.message || "Application request is invalid.";
  return "Could not manage applications.";
}

function setCorsHeaders(req, res, methods) {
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
  createApplication,
  handleApplications,
  updateApplication,
  __test: {
    applicationByIdPath,
    applicationByScanPath,
    applicationRowFromManual,
    applicationRowFromScan,
    applicationsListPath,
    buildApplicationPatch,
    getDisplayCompany,
    getDisplayJobTitle,
    resolvedOverallScore,
    sanitizeApplication,
    scanForApplicationPath
  }
};
