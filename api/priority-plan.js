const crypto = require("node:crypto");
const { getAuthenticatedUser, requireAccountEntitlement } = require("./scan-access");
const { getSupabasePublicConfig } = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");
const { createApplication, updateApplication } = require("./applications-data");
const {
  CATEGORY,
  PRIORITY_RANKING_VERSION,
  buildPriorityPlan,
  estimateEffortMinutes,
  rankPriorityRole
} = require("./priority-ranking");

const MAX_BODY_BYTES = 20_000;
const MAX_PLAN_ROLES = 200;
const DEFAULT_CAPACITY_MINUTES = 300;
const ROLE_SELECT = [
  "id", "source_scan_result_id", "application_id", "stable_job_key", "job_title", "employer", "location",
  "source_url", "source_domain", "source_mode", "deadline", "estimated_effort_minutes", "verification_effort_minutes",
  "effort_source", "eligibility_override", "eligibility_note", "application_status", "status_updated_at",
  "priority_category", "strongest_fit_evidence", "most_important_blocker", "ranking_reason_codes",
  "ranking_version", "ranking_updated_at", "created_at", "updated_at", "deleted_at"
].join(",");
const SCAN_SELECT = [
  "id", "job_fingerprint", "job_title", "company", "job_url", "source_url", "source_domain", "source_mode",
  "scan_quality", "overall_score", "recommended_action", "matched_skills", "hard_blockers", "soft_risks",
  "uncertainty_flags", "application_roi", "result_json", "created_at", "expires_at", "deleted_at"
].join(",");
const PLAN_STATUSES = new Set(["considering", "applied", "skipped", "withdrawn", "interview", "rejected", "offer"]);
const ELIGIBILITY_VALUES = new Set(["unknown", "eligible", "ineligible"]);

async function handlePriorityPlan(req, res) {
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
  if (!(await enforceRateLimit(req, res, { namespace: "priority-plan:ip", windowMs: 5 * 60_000, max: 100 }))) return;

  try {
    const user = await getAuthenticatedUser(req);
    await requireAccountEntitlement(user, user.accessToken);
    if (!(await enforceRateLimit(req, res, {
      namespace: "priority-plan:user",
      key: user.id,
      windowMs: 5 * 60_000,
      max: 100
    }))) return;

    const request = parsePriorityPlanRequest(req.url);
    if (req.method === "GET") {
      const payload = await readPriorityPlan(user.accessToken, user.id);
      sendJson(res, 200, { ok: true, plan_available: true, ...payload });
      return;
    }

    if (req.method === "POST") {
      const input = parseJsonBody(await readRequestBody(req));
      const created = await addScanToPriorityPlan(user.accessToken, user.id, input);
      const plan = await readPriorityPlan(user.accessToken, user.id);
      sendJson(res, created.already_exists ? 200 : 201, {
        ok: true,
        already_exists: created.already_exists,
        role: created.role,
        message: created.already_exists ? "This job is already in your Priority Plan." : "Added to your Priority Plan.",
        ...plan
      });
      return;
    }

    const input = req.method === "PATCH" ? parseJsonBody(await readRequestBody(req)) : {};
    if (req.method === "PATCH" && hasCapacityInput(input) && !request.id) {
      await savePriorityCapacity(user.id, cleanCapacity(input.weekly_capacity_minutes ?? input.capacity_minutes));
      const plan = await readPriorityPlan(user.accessToken, user.id);
      sendJson(res, 200, { ok: true, message: "Weekly capacity updated.", ...plan });
      return;
    }
    if (!request.id) throw httpError(400, "INVALID_PRIORITY_ROLE_ID", "Choose a valid Priority Plan role.");

    if (req.method === "PATCH") {
      const role = await updatePriorityRole(user.accessToken, user.id, request.id, input);
      const plan = await readPriorityPlan(user.accessToken, user.id);
      sendJson(res, 200, { ok: true, role, message: "Priority Plan updated.", ...plan });
      return;
    }

    const archived = await archivePriorityRole(user.id, request.id);
    sendJson(res, 200, { ok: true, deleted_role_id: archived.id, deleted_at: archived.deleted_at, message: "Removed from the active Priority Plan." });
  } catch (error) {
    const statusCode = priorityStatusCode(error);
    sendJson(res, statusCode, {
      ok: false,
      error: priorityErrorCode(error, statusCode),
      message: priorityErrorMessage(error, statusCode)
    });
  }
}

async function readPriorityPlan(accessToken, userId) {
  const [settings, roles] = await Promise.all([
    readPrioritySettings(accessToken, userId),
    readPriorityRoles(accessToken, userId)
  ]);
  const [scans, recentScans] = await Promise.all([
    readOwnedScans(accessToken, userId, roles.map((role) => role.source_scan_result_id).filter(Boolean)),
    readOwnedRecentScans(accessToken, userId)
  ]);
  const scanById = new Map(scans.map((scan) => [scan.id, scan]));
  const capacityMinutes = cleanCapacity(settings?.weekly_capacity_minutes || DEFAULT_CAPACITY_MINUTES);
  const plan = buildPriorityPlan(roles.map((role) => ({ ...role, scan: scanById.get(role.source_scan_result_id) || {} })), {
    capacityMinutes
  });
  return {
    settings: { weekly_capacity_minutes: capacityMinutes, updated_at: settings?.updated_at || null },
    plan: stripInternalRankingFields(plan),
    candidate_scans: priorityCandidateScans(recentScans, roles)
  };
}

async function addScanToPriorityPlan(accessToken, userId, input = {}) {
  const scanResultId = cleanUuid(input.scan_result_id || input.scanResultId);
  if (!scanResultId) throw httpError(400, "SCAN_RESULT_REQUIRED", "Choose a completed RoleSift analysis to add.");
  const scan = await readOwnedScan(accessToken, userId, scanResultId);
  if (!scan || scan.deleted_at) throw httpError(404, "SCAN_NOT_FOUND", "That completed analysis was not found for this account.");

  const stableJobKey = stableJobKeyFromScan(scan);
  const existing = await readPriorityRoleByStableKey(accessToken, userId, stableJobKey);
  if (existing) {
    const mergedInput = { ...existing, scan };
    const ranked = rankPriorityRole(mergedInput);
    const patch = {
      source_scan_result_id: scan.id,
      job_title: ranked.job_title,
      employer: nullable(ranked.employer),
      location: nullable(ranked.location),
      source_url: nullable(ranked.source_url),
      source_domain: nullable(ranked.source_domain),
      source_mode: nullable(ranked.source_mode),
      strongest_fit_evidence: nullable(ranked.strongest_fit_evidence),
      most_important_blocker: nullable(ranked.most_important_blocker),
      priority_category: ranked.category,
      ranking_reason_codes: ranked.reason_codes,
      ranking_version: PRIORITY_RANKING_VERSION,
      ranking_updated_at: new Date().toISOString()
    };
    const updated = await patchPriorityRole(userId, existing.id, patch);
    await recordPriorityEvent(userId, existing.id, "recalculated", { source_scan_result_id: scan.id });
    return { role: updated, already_exists: true };
  }

  const estimate = effortEstimateFromScan(scan);
  const ranked = rankPriorityRole({
    scan,
    application_status: "considering",
    estimated_effort_minutes: estimate.minutes,
    verification_effort_minutes: 5,
    eligibility_override: "unknown"
  });
  const row = {
    user_id: userId,
    source_scan_result_id: scan.id,
    application_id: null,
    stable_job_key: stableJobKey,
    job_title: ranked.job_title,
    employer: nullable(ranked.employer),
    location: nullable(ranked.location),
    source_url: nullable(ranked.source_url),
    source_domain: nullable(ranked.source_domain),
    source_mode: nullable(ranked.source_mode),
    deadline: null,
    estimated_effort_minutes: ranked.estimated_effort_minutes,
    verification_effort_minutes: ranked.verification_effort_minutes,
    effort_source: estimate.source,
    eligibility_override: "unknown",
    eligibility_note: null,
    application_status: "considering",
    priority_category: ranked.category,
    strongest_fit_evidence: nullable(ranked.strongest_fit_evidence),
    most_important_blocker: nullable(ranked.most_important_blocker),
    ranking_reason_codes: ranked.reason_codes,
    ranking_version: PRIORITY_RANKING_VERSION,
    ranking_updated_at: new Date().toISOString()
  };
  try {
    const inserted = await insertPriorityRole(row);
    await recordPriorityEvent(userId, inserted.id, "added", { source_scan_result_id: scan.id });
    return { role: inserted, already_exists: false };
  } catch (error) {
    if (isDuplicateError(error)) {
      const duplicate = await readPriorityRoleByStableKey(accessToken, userId, stableJobKey);
      if (duplicate) return { role: duplicate, already_exists: true };
    }
    throw error;
  }
}

async function updatePriorityRole(accessToken, userId, roleId, input = {}) {
  const existing = await readPriorityRoleById(accessToken, userId, roleId);
  if (!existing) throw httpError(404, "PRIORITY_ROLE_NOT_FOUND", "That role is no longer in your Priority Plan.");
  const inputPatch = buildPriorityRoleInputPatch(input);
  if (!Object.keys(inputPatch).length) throw httpError(400, "PRIORITY_ROLE_UPDATE_EMPTY", "No Priority Plan changes were provided.");
  const scan = existing.source_scan_result_id ? await readOwnedScan(accessToken, userId, existing.source_scan_result_id) : null;
  const merged = { ...existing, ...inputPatch, scan: scan || {} };
  const ranked = rankPriorityRole(merged);
  const patch = {
    ...inputPatch,
    priority_category: ranked.category,
    strongest_fit_evidence: nullable(ranked.strongest_fit_evidence),
    most_important_blocker: nullable(ranked.most_important_blocker),
    ranking_reason_codes: ranked.reason_codes,
    ranking_version: PRIORITY_RANKING_VERSION,
    ranking_updated_at: new Date().toISOString()
  };
  if (inputPatch.application_status && inputPatch.application_status !== existing.application_status) {
    patch.status_updated_at = new Date().toISOString();
    const applicationId = await syncRoleTrackerStatus(accessToken, userId, existing, inputPatch.application_status);
    if (applicationId) patch.application_id = applicationId;
  }
  const updated = await patchPriorityRole(userId, roleId, patch);
  const statusChanged = inputPatch.application_status && inputPatch.application_status !== existing.application_status;
  await recordPriorityEvent(userId, roleId, statusChanged ? "status_changed" : inputPatch.eligibility_override ? "fact_confirmed" : "updated", {
    ...(statusChanged ? { from_status: existing.application_status, to_status: inputPatch.application_status } : {}),
    changed_fields: Object.keys(inputPatch)
  }, existing.application_status, inputPatch.application_status || existing.application_status);
  return updated;
}

async function syncRoleTrackerStatus(accessToken, userId, role, status) {
  if (status === "considering" || status === "skipped") return role.application_id || "";
  const stage = {
    applied: "applied",
    interview: "interview_1",
    rejected: "rejected",
    offer: "offer",
    withdrawn: "withdrawn"
  }[status];
  if (!stage || !role.source_scan_result_id) return role.application_id || "";
  let applicationId = cleanUuid(role.application_id);
  if (!applicationId) {
    const created = await createApplication(accessToken, userId, { scan_result_id: role.source_scan_result_id });
    applicationId = cleanUuid(created?.application?.id);
  }
  if (applicationId && stage !== "applied") await updateApplication(accessToken, userId, applicationId, { current_stage: stage });
  return applicationId;
}

function buildPriorityRoleInputPatch(input = {}) {
  const patch = {};
  if (hasOwn(input, "deadline")) patch.deadline = cleanNullableDate(input.deadline);
  if (hasOwn(input, "estimated_effort_minutes")) {
    patch.estimated_effort_minutes = boundedInteger(input.estimated_effort_minutes, 5, 480, "Application effort must be between 5 and 480 minutes.");
    patch.effort_source = "user";
  }
  if (hasOwn(input, "verification_effort_minutes")) {
    patch.verification_effort_minutes = boundedInteger(input.verification_effort_minutes, 1, 60, "Verification effort must be between 1 and 60 minutes.");
  }
  if (hasOwn(input, "eligibility_override")) {
    const value = String(input.eligibility_override || "").trim().toLowerCase();
    if (!ELIGIBILITY_VALUES.has(value)) throw httpError(400, "INVALID_ELIGIBILITY_OVERRIDE", "Choose eligible, ineligible, or unknown.");
    patch.eligibility_override = value;
  }
  if (hasOwn(input, "eligibility_note")) patch.eligibility_note = cleanNullableText(input.eligibility_note, 500);
  if (hasOwn(input, "application_status")) {
    const value = String(input.application_status || "").trim().toLowerCase();
    if (!PLAN_STATUSES.has(value)) throw httpError(400, "INVALID_PRIORITY_STATUS", "Choose a valid application status.");
    patch.application_status = value;
  }
  return patch;
}

async function archivePriorityRole(userId, roleId) {
  const rows = await supabaseRest("", priorityRoleByIdPath(userId, roleId, "id,deleted_at"), {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: { deleted_at: new Date().toISOString() }
  });
  if (!rows[0]) throw httpError(404, "PRIORITY_ROLE_NOT_FOUND", "That role is no longer in your Priority Plan.");
  await recordPriorityEvent(userId, roleId, "archived", {});
  return rows[0];
}

async function readPrioritySettings(accessToken, userId) {
  const rows = await supabaseRest(accessToken, `priority_plan_settings?user_id=eq.${encodeValue(userId)}&select=weekly_capacity_minutes,updated_at&limit=1`);
  return rows[0] || null;
}

async function savePriorityCapacity(userId, capacityMinutes) {
  await supabaseRest("", "priority_plan_settings?on_conflict=user_id", {
    method: "POST",
    serviceRole: true,
    prefer: "resolution=merge-duplicates,return=minimal",
    body: { user_id: userId, weekly_capacity_minutes: capacityMinutes }
  });
}

async function readPriorityRoles(accessToken, userId) {
  return supabaseRest(accessToken, `priority_plan_roles?user_id=eq.${encodeValue(userId)}&deleted_at=is.null&select=${ROLE_SELECT}&order=created_at.desc&limit=${MAX_PLAN_ROLES}`);
}

async function readPriorityRoleById(accessToken, userId, roleId) {
  const rows = await supabaseRest(accessToken, priorityRoleByIdPath(userId, roleId));
  return rows[0] || null;
}

async function readPriorityRoleByStableKey(accessToken, userId, stableJobKey) {
  const rows = await supabaseRest(accessToken, `priority_plan_roles?user_id=eq.${encodeValue(userId)}&stable_job_key=eq.${encodeValue(stableJobKey)}&deleted_at=is.null&select=${ROLE_SELECT}&limit=1`);
  return rows[0] || null;
}

async function readOwnedScan(accessToken, userId, scanResultId) {
  const rows = await supabaseRest(accessToken, `scan_results?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(scanResultId)}&deleted_at=is.null&select=${SCAN_SELECT}&limit=1`);
  return rows[0] || null;
}

async function readOwnedScans(accessToken, userId, scanIds) {
  const ids = [...new Set(scanIds.map(cleanUuid).filter(Boolean))];
  if (!ids.length) return [];
  return supabaseRest(accessToken, `scan_results?user_id=eq.${encodeValue(userId)}&id=in.(${ids.map(encodeValue).join(",")})&deleted_at=is.null&select=${SCAN_SELECT}&limit=${MAX_PLAN_ROLES}`);
}

async function readOwnedRecentScans(accessToken, userId) {
  return supabaseRest(accessToken, `scan_results?user_id=eq.${encodeValue(userId)}&deleted_at=is.null&select=${SCAN_SELECT}&order=created_at.desc&limit=20`);
}

function priorityCandidateScans(scans = [], roles = []) {
  const activeKeys = new Set(roles.map((role) => role.stable_job_key).filter(Boolean));
  const activeScanIds = new Set(roles.map((role) => role.source_scan_result_id).filter(Boolean));
  return scans
    .filter((scan) => !activeScanIds.has(scan.id) && !activeKeys.has(stableJobKeyFromScan(scan)))
    .slice(0, 8)
    .map((scan) => ({
      id: cleanUuid(scan.id),
      job_title: safeCandidateText(scan.job_title, 240) || "Untitled role",
      company: safeCandidateText(scan.company, 180) || "Unknown company",
      overall_score: Number.isFinite(Number(scan.overall_score)) ? Math.max(0, Math.min(100, Math.round(Number(scan.overall_score)))) : null,
      recommended_action: safeCandidateText(scan.recommended_action, 120),
      created_at: scan.created_at || null
    }));
}

function safeCandidateText(value, limit) {
  return String(value || "").trim().slice(0, limit);
}

async function insertPriorityRole(row) {
  const rows = await supabaseRest("", `priority_plan_roles?select=${ROLE_SELECT}`, {
    method: "POST",
    serviceRole: true,
    prefer: "return=representation",
    body: row
  });
  return rows[0] || null;
}

async function patchPriorityRole(userId, roleId, patch) {
  const rows = await supabaseRest("", priorityRoleByIdPath(userId, roleId), {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: patch
  });
  if (!rows[0]) throw httpError(404, "PRIORITY_ROLE_NOT_FOUND", "That role is no longer in your Priority Plan.");
  return rows[0];
}

async function recordPriorityEvent(userId, roleId, eventType, changes = {}, fromStatus = null, toStatus = null) {
  await supabaseRest("", "priority_plan_events", {
    method: "POST",
    serviceRole: true,
    prefer: "return=minimal",
    body: {
      user_id: userId,
      priority_plan_role_id: roleId,
      event_type: eventType,
      from_status: fromStatus || null,
      to_status: toStatus || null,
      changes: sanitizeEventChanges(changes)
    }
  });
}

function stableJobKeyFromScan(scan = {}) {
  const result = scan.result_json && typeof scan.result_json === "object" ? scan.result_json : {};
  const identity = result.roleSiftMeta?.jobIdentity || result.jobIdentity || {};
  const provider = cleanKeyPart(identity.provider);
  const providerJobId = cleanKeyPart(identity.providerJobId || identity.provider_job_id);
  if (provider && providerJobId) return `provider:${provider}:${providerJobId}`.slice(0, 255);
  const canonical = canonicalJobUrl(identity.canonicalUrl || scan.source_url || scan.job_url);
  if (canonical) return `url_sha256:${sha256(canonical)}`;
  const fingerprint = cleanKeyPart(scan.job_fingerprint || identity.fingerprint);
  if (fingerprint) return `scan:${fingerprint}`.slice(0, 255);
  return `scan_id:${cleanUuid(scan.id)}`;
}

function canonicalJobUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol)) return "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|referrer$|trk$|tracking|source$)/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase();
    return url.toString();
  } catch {
    return "";
  }
}

function effortEstimateFromScan(scan = {}) {
  const result = scan.result_json && typeof scan.result_json === "object" ? scan.result_json : {};
  const roi = scan.application_roi && typeof scan.application_roi === "object" ? scan.application_roi : result.applicationROI || result.applicationRoi || {};
  const raw = roi.recommended_time_investment || roi.recommendedTimeInvestment || roi.estimatedEffort || "";
  return {
    minutes: estimateEffortMinutes(raw, scan.recommended_action || result.recommendedAction),
    source: raw ? "scan_estimate" : "default"
  };
}

function stripInternalRankingFields(plan = {}) {
  const cleanRole = (role) => {
    const { ranking_weight, confirmed_hard_blockers, material_uncertainties, hard_blockers, soft_risks, uncertainty_flags, ...safe } = role;
    return safe;
  };
  return {
    ...plan,
    ordered_actions: (plan.ordered_actions || []).map(cleanRole),
    outside_capacity: (plan.outside_capacity || []).map(cleanRole),
    active_roles: (plan.active_roles || []).map(cleanRole),
    completed_roles: (plan.completed_roles || []).map(cleanRole),
    categories: Object.fromEntries(Object.entries(plan.categories || {}).map(([key, roles]) => [key, roles.map(cleanRole)]))
  };
}

function priorityRoleByIdPath(userId, roleId, select = ROLE_SELECT) {
  const id = cleanUuid(roleId);
  if (!id) return "priority_plan_roles?limit=0";
  return `priority_plan_roles?user_id=eq.${encodeValue(userId)}&id=eq.${encodeValue(id)}&deleted_at=is.null&select=${select}`;
}

function parsePriorityPlanRequest(requestUrl) {
  const parsed = new URL(requestUrl || "/api/priority-plan", "http://127.0.0.1");
  return { id: cleanUuid(parsed.searchParams.get("id")) };
}

function hasCapacityInput(input) {
  return hasOwn(input, "weekly_capacity_minutes") || hasOwn(input, "capacity_minutes");
}

function cleanCapacity(value) {
  return boundedInteger(value, 30, 2400, "Weekly capacity must be between 30 and 2,400 minutes.");
}

function boundedInteger(value, min, max, message) {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < min || number > max) throw httpError(400, "INVALID_PRIORITY_VALUE", message);
  return number;
}

function cleanNullableDate(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(new Date(`${text}T00:00:00Z`).getTime())) throw httpError(400, "INVALID_DEADLINE", "Deadline must use YYYY-MM-DD.");
  return text;
}

function cleanNullableText(value, limit) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (text.length > limit) throw httpError(400, "PRIORITY_TEXT_TOO_LONG", `Text must be ${limit} characters or fewer.`);
  return text;
}

function cleanUuid(value) {
  const text = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(text) ? text : "";
}

function cleanKeyPart(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9_.:-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 180);
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function sanitizeEventChanges(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return JSON.parse(JSON.stringify(source, (key, item) => {
    if (/job_text|description|prompt|cv|token|profile/i.test(key)) return undefined;
    if (typeof item === "string") return item.slice(0, 500);
    return item;
  }));
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object || {}, key);
}

function nullable(value) {
  const text = String(value || "").trim();
  return text || null;
}

function encodeValue(value) {
  return encodeURIComponent(String(value || ""));
}

function isDuplicateError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.code === "23505" || message.includes("duplicate key") || message.includes("unique constraint");
}

function isMissingTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("schema cache") || message.includes("does not exist") || message.includes("could not find the table");
}

function priorityStatusCode(error) {
  if (isMissingTableError(error)) return 424;
  const status = Number(error?.statusCode || 500);
  return [400, 401, 403, 404, 409, 413, 429, 502, 503, 504].includes(status) ? status : 500;
}

function priorityErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  if (statusCode === 424) return "PRIORITY_PLAN_MIGRATION_REQUIRED";
  if (statusCode >= 500) return "PRIORITY_PLAN_ERROR";
  return error?.code || "PRIORITY_PLAN_ERROR";
}

function priorityErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in to use your Priority Plan.";
  if (statusCode === 424) return "Priority Plan storage is being prepared. Apply the latest database migration and retry.";
  if (statusCode >= 500) return "Could not update your Priority Plan.";
  return error?.message || "Could not update your Priority Plan.";
}

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(httpError(413, "PRIORITY_PLAN_BODY_TOO_LARGE", "Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJsonBody(text) {
  try {
    const value = text ? JSON.parse(text) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw httpError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

async function supabaseRest(accessToken, path, options = {}) {
  const config = getSupabasePublicConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const token = options.serviceRole ? serviceKey : accessToken;
  if (!config.url || !token || (options.serviceRole && !serviceKey)) throw httpError(503, "SUPABASE_NOT_CONFIGURED", "Database access is not configured.");
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: options.serviceRole ? serviceKey : config.anonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {})
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
  });
  const text = await response.text();
  let data = [];
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text }; }
  }
  if (!response.ok) {
    const error = new Error(data?.message || data?.error || `Supabase request failed (${response.status}).`);
    error.statusCode = response.status;
    error.code = data?.code || "SUPABASE_REQUEST_FAILED";
    throw error;
  }
  return Array.isArray(data) ? data : data ? [data] : [];
}

function setCorsHeaders(req, res, methods) {
  const allowedOrigin = allowedCorsOrigin(req.headers.origin || "");
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

module.exports = {
  handlePriorityPlan,
  __test: {
    buildPriorityRoleInputPatch,
    canonicalJobUrl,
    effortEstimateFromScan,
    parsePriorityPlanRequest,
    priorityErrorCode,
    priorityErrorMessage,
    priorityCandidateScans,
    priorityRoleByIdPath,
    stableJobKeyFromScan,
    stripInternalRankingFields
  }
};
