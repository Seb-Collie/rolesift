const { extractBearerToken, getSupabasePublicConfig, requireSupabaseUser } = require("./supabase-auth");
const {
  COMPACT_PROFILE_SUMMARY_VERSION,
  attachCompactProfileSummary,
  assertNoRawCvFields,
  buildCompactProfileSummary,
  profileSummarySourceHash,
  sanitizeCompactProfileSummary,
  sanitizeJobFitProfile
} = require("./job-fit-profile-utils");

const MAX_ENCRYPTED_TEXT_CHARS = 120_000;
const MAX_TEXT_CHARS = 2_000;
const MAX_LONG_TEXT_CHARS = 5_000;
const MAX_START_DATE_NOTES_CHARS = 500;
const DEFAULT_SCAN_LIMIT = 50;
const ENCRYPTED_PAYLOAD_VERSIONS = new Set([
  "rolesift:v1",
  "rolesift-encrypted-payload-v1",
  "v1"
]);
const ENCRYPTED_PAYLOAD_ALGORITHMS = new Set(["aes-256-gcm"]);
const BASE64ISH_PATTERN = /^[A-Za-z0-9+/_-]+={0,2}$/;
const START_AVAILABILITY_TYPES = new Set([
  "available_immediately",
  "specific_date",
  "after_graduation",
  "flexible",
  "not_sure"
]);
const START_WINDOWS = new Set([
  "immediately",
  "within_1_month",
  "1_3_months",
  "3_6_months",
  "6_plus_months",
  "graduate_scheme_intake",
  "flexible"
]);

async function getUserProfile(req) {
  const { user } = await getDatabaseContext(req);
  const rows = await supabaseRest(req, `profiles?user_id=eq.${encodeValue(user.id)}&select=*&limit=1`);
  return rows[0] || null;
}

async function createUserProfileIfMissing(req) {
  const { user } = await getDatabaseContext(req);
  const existing = await getUserProfile(req);
  if (existing) return existing;

  try {
    const inserted = await supabaseRest(req, "profiles", {
      method: "POST",
      serviceRole: true,
      prefer: "return=representation",
      body: {
        user_id: user.id,
        email: cleanOptionalText(user.email, MAX_TEXT_CHARS)
      }
    });
    return inserted[0] || null;
  } catch (error) {
    if (error.statusCode === 409) return getUserProfile(req);
    throw error;
  }
}

async function getProfileSettings(req) {
  const profile = await createUserProfileIfMissing(req);
  return sanitizeProfileSettings(profile);
}

async function getProfileCompletionStatus(req) {
  const [settingsResult, profileResult] = await Promise.allSettled([
    getProfileSettings(req),
    getJobFitProfile(req)
  ]);

  if (settingsResult.status === "rejected") throw settingsResult.reason;

  if (profileResult.status === "rejected" && !isMissingTableError(profileResult.reason)) {
    throw profileResult.reason;
  }
  const jobFitProfile = profileResult.status === "fulfilled" ? profileResult.value : null;
  return assessProfileCompletion(settingsResult.value, jobFitProfile);
}

async function saveProfileSettings(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  await createUserProfileIfMissing(req);

  const payload = sanitizeProfileSettingsInput(input);
  const rows = await supabaseRest(req, `profiles?user_id=eq.${encodeValue(user.id)}`, {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: payload
  });
  return sanitizeProfileSettings(rows[0] || null);
}

async function saveCv(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  rejectRawSensitiveFields(input, ["cvText", "rawCvText", "plainCvText"]);

  const encryptedCvText = requiredEncryptedText(input.encryptedCvText || input.encrypted_cv_text, "encryptedCvText");
  const payload = {
    user_id: user.id,
    cv_name: cleanOptionalText(input.cvName || input.cv_name || "Primary CV", MAX_TEXT_CHARS),
    encrypted_cv_text: encryptedCvText,
    consent_given_at: input.consentGivenAt || input.consent_given_at || null
  };

  const rows = await supabaseRest(req, "cvs", {
    method: "POST",
    serviceRole: true,
    prefer: "return=representation",
    body: payload
  });
  return rows[0] || null;
}

async function getUserCv(req, cvId = "") {
  const { user } = await getDatabaseContext(req);
  const query = cvId
    ? `cvs?id=eq.${encodeValue(cvId)}&user_id=eq.${encodeValue(user.id)}&select=*&limit=1`
    : `cvs?user_id=eq.${encodeValue(user.id)}&select=*&order=created_at.desc&limit=1`;
  const rows = await supabaseRest(req, query);
  return rows[0] || null;
}

async function deleteCv(req, cvId) {
  const { user } = await getDatabaseContext(req);
  const id = requiredId(cvId, "cvId");
  const rows = await supabaseRest(req, `cvs?id=eq.${encodeValue(id)}&user_id=eq.${encodeValue(user.id)}`, {
    method: "DELETE",
    prefer: "return=representation"
  });
  return rows[0] || null;
}

async function saveJobScan(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  rejectRawSensitiveFields(input, ["jobDescription", "rawJobDescription", "rawText"]);

  const encryptedJobDescription = requiredEncryptedText(
    input.encryptedJobDescription || input.encrypted_job_description,
    "encryptedJobDescription"
  );

  const rows = await supabaseRest(req, "job_scans", {
    method: "POST",
    serviceRole: true,
    prefer: "return=representation",
    body: {
      user_id: user.id,
      job_title: cleanOptionalText(input.jobTitle || input.job_title, MAX_TEXT_CHARS),
      company_name: cleanOptionalText(input.companyName || input.company_name, MAX_TEXT_CHARS),
      job_url: cleanOptionalText(input.jobUrl || input.job_url, MAX_TEXT_CHARS),
      encrypted_job_description: encryptedJobDescription,
      analysis_json: sanitizeJson(input.analysisJson || input.analysis_json || null)
    }
  });
  return rows[0] || null;
}

async function listJobScans(req, options = {}) {
  const { user } = await getDatabaseContext(req);
  const limit = clampInteger(options.limit || DEFAULT_SCAN_LIMIT, 1, 100);
  return supabaseRest(
    req,
    `job_scans?user_id=eq.${encodeValue(user.id)}&select=*&order=created_at.desc&limit=${limit}`
  );
}

async function deleteJobScan(req, scanId) {
  const { user } = await getDatabaseContext(req);
  const id = requiredId(scanId, "scanId");
  const rows = await supabaseRest(req, `job_scans?id=eq.${encodeValue(id)}&user_id=eq.${encodeValue(user.id)}`, {
    method: "DELETE",
    prefer: "return=representation"
  });
  return rows[0] || null;
}

async function recordUsageEvent(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  const eventType = cleanRequiredText(input.eventType || input.event_type, "eventType", MAX_TEXT_CHARS);
  const rows = await supabaseRest(req, "usage_events", {
    method: "POST",
    serviceRole: true,
    prefer: "return=representation",
    body: {
      user_id: user.id,
      event_type: eventType,
      scan_id: input.scanId || input.scan_id || null
    }
  });
  return rows[0] || null;
}

async function getSubscription(req) {
  const { user } = await getDatabaseContext(req);
  const rows = await supabaseRest(
    req,
    `subscriptions?user_id=eq.${encodeValue(user.id)}&select=id,user_id,status,plan,current_period_end,created_at,updated_at&limit=1`
  );
  return rows[0] || null;
}

async function getJobFitProfile(req) {
  const { user } = await getDatabaseContext(req);
  const basePath = `job_fit_profiles?user_id=eq.${encodeValue(user.id)}`;
  let rows;
  try {
    rows = await supabaseRest(
      req,
      `${basePath}&select=id,user_id,profile_json,profile_summary,profile_summary_version,profile_summary_source_hash,profile_summary_updated_at,profile_summary_source_updated_at,source,raw_cv_stored,consent_given_at,created_at,updated_at&limit=1`
    );
  } catch (error) {
    if (!profileSummaryColumnsMissing(error)) throw error;
    rows = await supabaseRest(
      req,
      `${basePath}&select=id,user_id,profile_json,source,raw_cv_stored,consent_given_at,created_at,updated_at&limit=1`
    );
  }
  return sanitizeJobFitProfileRow(rows[0] || null);
}

async function saveJobFitProfile(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  assertNoRawCvFields(input);

  if (input.consent_confirmed !== true && input.consentConfirmed !== true) {
    const error = new Error("Consent is required before saving a job-fit profile.");
    error.statusCode = 400;
    throw error;
  }

  await recordConsent(req, {
    consentType: "profile_storage_consent",
    consentVersion: input.consent_version || input.consentVersion || "2026-05-05",
    consentText: input.consent_text || input.consentText || "I agree that RoleSift can save my reviewed CV details and job search preferences as my structured job-fit profile for future scans. I can delete it later.",
    source: input.source_context || input.sourceContext || "job_fit_profile_save"
  });

  const profileJson = sanitizeJobFitProfile(input.profile_json || input.profileJson || input.profile || {});
  const summarizedProfile = attachCompactProfileSummary(profileJson);
  const payload = {
    user_id: user.id,
    profile_json: profileJson,
    profile_summary: summarizedProfile.profile_summary,
    profile_summary_version: summarizedProfile.profile_summary_version,
    profile_summary_source_hash: summarizedProfile.profile_summary_source_hash,
    profile_summary_updated_at: summarizedProfile.profile_summary_updated_at,
    profile_summary_source_updated_at: summarizedProfile.profile_summary_source_updated_at,
    source: cleanJobFitProfileSource(input.source || "cv_extraction"),
    raw_cv_stored: false,
    consent_given_at: new Date().toISOString()
  };

  let rows;
  try {
    rows = await supabaseRest(req, "job_fit_profiles?on_conflict=user_id", {
      method: "POST",
      serviceRole: true,
      prefer: "resolution=merge-duplicates,return=representation",
      body: payload
    });
  } catch (error) {
    if (!profileSummaryColumnsMissing(error)) throw error;
    const fallbackPayload = { ...payload };
    delete fallbackPayload.profile_summary;
    delete fallbackPayload.profile_summary_version;
    delete fallbackPayload.profile_summary_source_hash;
    delete fallbackPayload.profile_summary_updated_at;
    delete fallbackPayload.profile_summary_source_updated_at;
    rows = await supabaseRest(req, "job_fit_profiles?on_conflict=user_id", {
      method: "POST",
      serviceRole: true,
      prefer: "resolution=merge-duplicates,return=representation",
      body: fallbackPayload
    });
  }
  return sanitizeJobFitProfileRow(rows[0] || null);
}

async function deleteJobFitProfile(req) {
  const { user } = await getDatabaseContext(req);
  const rows = await safeDeleteOwnedRows(req, "job_fit_profiles", user.id);
  return {
    job_fit_profiles_deleted: rows.length
  };
}

async function recordConsent(req, input = {}) {
  const { user } = await getDatabaseContext(req);
  const payload = {
    user_id: user.id,
    consent_type: cleanRequiredText(input.consentType || input.consent_type, "consentType", MAX_TEXT_CHARS),
    consent_text: cleanRequiredText(input.consentText || input.consent_text, "consentText", 10_000),
    consent_version: cleanOptionalText(input.consentVersion || input.consent_version, MAX_TEXT_CHARS),
    source: cleanOptionalText(input.source || input.source_context, MAX_TEXT_CHARS),
    consent_given_at: input.consentGivenAt || input.consent_given_at || undefined
  };
  const rows = await insertConsentRecord(req, payload);
  return rows[0] || null;
}

async function insertConsentRecord(req, payload) {
  try {
    return await supabaseRest(req, "consent_records", {
      method: "POST",
      serviceRole: true,
      prefer: "return=representation",
      body: payload
    });
  } catch (error) {
    if (!consentContextMigrationLikelyRequired(error)) throw error;
    const fallbackPayload = { ...payload };
    delete fallbackPayload.consent_version;
    delete fallbackPayload.source;
    return supabaseRest(req, "consent_records", {
      method: "POST",
      serviceRole: true,
      prefer: "return=representation",
      body: fallbackPayload
    });
  }
}

function consentContextMigrationLikelyRequired(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("consent_version") ||
    (message.includes("source") && message.includes("schema cache")) ||
    (message.includes("column") && message.includes("consent_records"));
}

async function exportUserData(req) {
  const { user } = await getDatabaseContext(req);
  const [
    profiles,
    cvs,
    jobScans,
    usageEvents,
    subscriptions,
    consentRecords,
    scanResults,
    scanCreditEvents,
    jobFitProfiles,
    applications,
    priorityPlanSettings,
    priorityPlanRoles,
    priorityPlanEvents,
    applicationPlaybookSteps,
    scanValidationEvents,
    betaFeedback,
    betaTrials,
    inviteCodeRedemptions,
    scanEvents,
    operationalErrorEvents,
    stripeWebhookEvents,
    extensionAuthCodeExchanges,
    betaAccess,
    accountDeletionRequests
  ] = await Promise.all([
    safeReadOwnedRows(req, "profiles", user.id, true),
    safeReadOwnedRows(req, "cvs", user.id, true),
    safeReadOwnedRows(req, "job_scans", user.id, true),
    safeReadOwnedRows(req, "usage_events", user.id, true),
    safeReadOwnedRows(req, "subscriptions", user.id, true),
    safeReadOwnedRows(req, "consent_records", user.id, true),
    safeReadOwnedRows(req, "scan_results", user.id, true),
    safeReadOwnedRows(req, "scan_credit_events", user.id, true),
    safeReadOwnedRows(req, "job_fit_profiles", user.id, true),
    safeReadOwnedRows(req, "applications", user.id, true),
    safeReadOwnedRows(req, "priority_plan_settings", user.id, true),
    safeReadOwnedRows(req, "priority_plan_roles", user.id, true),
    safeReadOwnedRows(req, "priority_plan_events", user.id, true),
    safeReadOwnedRows(req, "application_playbook_steps", user.id, true),
    safeReadOwnedRows(req, "scan_validation_events", user.id, true),
    safeReadBetaFeedbackRows(req, user),
    safeReadOwnedRows(req, "beta_trials", user.id, true),
    safeReadOwnedRows(req, "invite_code_redemptions", user.id, true),
    safeReadOwnedRows(req, "scan_events", user.id, true),
    safeReadOwnedRows(req, "operational_error_events", user.id, true),
    safeReadOwnedRows(req, "stripe_webhook_events", user.id, true),
    safeReadOwnedRows(req, "extension_auth_code_exchanges", user.id, true),
    safeReadEmailRows(req, "beta_access", user.email),
    safeReadSubjectRows(req, "account_deletion_requests", user.id)
  ]);

  return {
    exported_at: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email || ""
    },
    tables: {
      profiles,
      cvs,
      job_scans: jobScans,
      usage_events: usageEvents,
      subscriptions,
      consent_records: consentRecords,
      scan_results: scanResults,
      scan_credit_events: scanCreditEvents,
      job_fit_profiles: jobFitProfiles,
      applications,
      priority_plan_settings: priorityPlanSettings,
      priority_plan_roles: priorityPlanRoles,
      priority_plan_events: priorityPlanEvents,
      application_playbook_steps: applicationPlaybookSteps,
      scan_validation_events: scanValidationEvents,
      beta_feedback: betaFeedback,
      beta_trials: betaTrials,
      invite_code_redemptions: inviteCodeRedemptions,
      scan_events: scanEvents,
      operational_error_events: operationalErrorEvents,
      stripe_webhook_events: stripeWebhookEvents,
      extension_auth_code_exchanges: extensionAuthCodeExchanges,
      beta_access: betaAccess,
      account_deletion_requests: accountDeletionRequests
    },
    notes: [
      "Export includes rows associated with the authenticated user, including service-held operational and billing metadata.",
      "Stripe customer/subscription and account-deletion workflow records are exported as stored metadata only.",
      "Scan credit events are exported for account transparency but are not deleted by scan-history privacy controls because they enforce billing and allowance integrity.",
      "Applications tracker rows are exported but remain separate from scan-history deletion unless archived from the Applications page.",
      "Priority Plan settings, role snapshots, and outcome events are exported. Deleting scan history removes their source links but preserves the user's plan until roles are archived.",
      "Raw CV text and raw job descriptions should not exist in this MVP schema; encrypted columns are included if present.",
      "job_fit_profiles contains reviewed structured profile data only and should not contain the original CV."
    ]
  };
}

async function deleteScanHistory(req) {
  const { user } = await getDatabaseContext(req);
  const usageEvents = await safeDeleteOwnedRows(req, "usage_events", user.id);
  const scanResults = await safeDeleteOwnedRows(req, "scan_results", user.id);
  const jobScans = await safeDeleteOwnedRows(req, "job_scans", user.id);

  return {
    usage_events_deleted: usageEvents.length,
    scan_results_deleted: scanResults.length,
    job_scans_deleted: jobScans.length,
    scan_credit_events_deleted: 0,
    subscriptions_deleted: 0
  };
}

async function deleteProfileData(req) {
  const { user } = await getDatabaseContext(req);
  const cvs = await safeDeleteOwnedRows(req, "cvs", user.id);
  const consentRecords = await safeDeleteOwnedRows(req, "consent_records", user.id);
  const jobFitProfiles = await safeDeleteOwnedRows(req, "job_fit_profiles", user.id);
  const profiles = await supabaseRest(req, `profiles?user_id=eq.${encodeValue(user.id)}`, {
    method: "PATCH",
    serviceRole: true,
    prefer: "return=representation",
    body: emptyProfileSettingsPayload()
  });

  return {
    profile_preferences_cleared: profiles.length,
    cvs_deleted: cvs.length,
    job_fit_profiles_deleted: jobFitProfiles.length,
    consent_records_deleted: consentRecords.length,
    subscriptions_deleted: 0
  };
}

async function getDatabaseContext(req) {
  const token = extractBearerToken(req);
  if (!token) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }
  const user = await requireSupabaseUser(req);
  return { token, user };
}

async function safeReadOwnedRows(req, tableName, userId, serviceRole = false) {
  try {
    return supabaseRest(req, `${tableName}?user_id=eq.${encodeValue(userId)}&select=*`, { serviceRole });
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function safeReadEmailRows(req, tableName, email) {
  if (!email) return [];
  try {
    return supabaseRest(req, `${tableName}?email=eq.${encodeValue(String(email).trim().toLowerCase())}&select=*`, { serviceRole: true });
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function safeReadSubjectRows(req, tableName, subjectId) {
  try {
    return supabaseRest(req, `${tableName}?subject_id=eq.${encodeValue(subjectId)}&select=*`, { serviceRole: true });
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function safeReadBetaFeedbackRows(req, user) {
  const [owned, emailMatched] = await Promise.all([
    safeReadOwnedRows(req, "beta_feedback", user.id, true),
    safeReadEmailRows(req, "beta_feedback", user.email)
  ]);
  const rows = new Map();
  for (const row of [...owned, ...emailMatched]) rows.set(row?.id || JSON.stringify(row), row);
  return [...rows.values()];
}

async function safeDeleteOwnedRows(req, tableName, userId) {
  try {
    return supabaseRest(req, `${tableName}?user_id=eq.${encodeValue(userId)}`, {
      method: "DELETE",
      prefer: "return=representation"
    });
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

function isMissingTableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache");
}

function profileSummaryColumnsMissing(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("profile_summary") ||
    message.includes("profile summary") ||
    message.includes("schema cache") ||
    message.includes("column") && message.includes("job_fit_profiles");
}

async function supabaseRest(req, path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error("Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const accessToken = extractBearerToken(req);
  if (!accessToken) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (options.serviceRole && !serviceRoleKey) {
    const error = new Error("Server-side Supabase service role is not configured.");
    error.statusCode = 503;
    throw error;
  }
  const bearerToken = options.serviceRole ? serviceRoleKey : accessToken;
  const apiKey = options.serviceRole ? serviceRoleKey : config.anonKey;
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

function rejectRawSensitiveFields(input, fieldNames) {
  for (const fieldName of fieldNames) {
    if (Object.prototype.hasOwnProperty.call(input, fieldName) && input[fieldName]) {
      const error = new Error(`${fieldName} must be encrypted server-side before storage.`);
      error.statusCode = 400;
      throw error;
    }
  }
}

function requiredEncryptedText(value, fieldName) {
  const text = normalizeEncryptedPayloadText(value, fieldName);
  if (!isValidEncryptedPayloadEnvelope(text)) {
    const error = new Error(`${fieldName} must be a valid RoleSift encrypted payload envelope.`);
    error.statusCode = 400;
    error.code = "INVALID_ENCRYPTED_PAYLOAD";
    throw error;
  }
  return text;
}

function normalizeEncryptedPayloadText(value, fieldName) {
  if (value === undefined || value === null || value === "") {
    const error = new Error(`${fieldName} is required.`);
    error.statusCode = 400;
    throw error;
  }

  let text;
  if (typeof value === "object" && !Array.isArray(value)) {
    text = JSON.stringify(value);
  } else {
    text = String(value).trim();
  }

  if (!text) {
    const error = new Error(`${fieldName} is required.`);
    error.statusCode = 400;
    throw error;
  }
  if (text.length > MAX_ENCRYPTED_TEXT_CHARS) {
    const error = new Error(`Text field exceeds ${MAX_ENCRYPTED_TEXT_CHARS} characters.`);
    error.statusCode = 413;
    throw error;
  }
  return text;
}

function isValidEncryptedPayloadEnvelope(value) {
  const text = typeof value === "string"
    ? value.trim()
    : value && typeof value === "object" && !Array.isArray(value)
      ? JSON.stringify(value)
      : "";
  if (!text || text.length > MAX_ENCRYPTED_TEXT_CHARS) return false;
  if (text.startsWith("{")) return isValidJsonEncryptedEnvelope(text);
  return isValidCompactEncryptedEnvelope(text);
}

function isValidJsonEncryptedEnvelope(text) {
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch {
    return false;
  }
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return false;

  const allowedKeys = new Set([
    "version",
    "v",
    "algorithm",
    "alg",
    "iv",
    "nonce",
    "ciphertext",
    "ct",
    "tag",
    "authTag",
    "keyId",
    "kid",
    "createdAt"
  ]);
  if (Object.keys(envelope).some((key) => !allowedKeys.has(key))) return false;

  const version = cleanEnvelopeValue(envelope.version ?? envelope.v).toLowerCase();
  const algorithm = cleanEnvelopeValue(envelope.algorithm ?? envelope.alg).toLowerCase();
  const iv = cleanEnvelopeValue(envelope.iv ?? envelope.nonce);
  const ciphertext = cleanEnvelopeValue(envelope.ciphertext ?? envelope.ct);
  const tag = cleanEnvelopeValue(envelope.tag ?? envelope.authTag);

  return ENCRYPTED_PAYLOAD_VERSIONS.has(version) &&
    ENCRYPTED_PAYLOAD_ALGORITHMS.has(algorithm) &&
    hasDecodedBytes(iv, 12) &&
    hasDecodedBytes(ciphertext, 16) &&
    hasDecodedBytes(tag, 16);
}

function isValidCompactEncryptedEnvelope(text) {
  const dotParts = text.split(".");
  if (dotParts.length === 5 && dotParts[0] === "rsenc" && dotParts[1] === "v1") {
    return hasDecodedBytes(dotParts[2], 12) &&
      hasDecodedBytes(dotParts[3], 16) &&
      hasDecodedBytes(dotParts[4], 16);
  }

  const colonParts = text.split(":");
  if (
    colonParts.length === 6 &&
    colonParts[0] === "rolesift" &&
    colonParts[1] === "v1" &&
    ENCRYPTED_PAYLOAD_ALGORITHMS.has(colonParts[2].toLowerCase())
  ) {
    return hasDecodedBytes(colonParts[3], 12) &&
      hasDecodedBytes(colonParts[4], 16) &&
      hasDecodedBytes(colonParts[5], 16);
  }

  return false;
}

function cleanEnvelopeValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function hasDecodedBytes(value, minimumBytes) {
  const text = cleanEnvelopeValue(value);
  if (!text || !BASE64ISH_PATTERN.test(text)) return false;
  try {
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return Buffer.from(padded, "base64").length >= minimumBytes;
  } catch {
    return false;
  }
}

function cleanRequiredText(value, fieldName, maxLength) {
  const text = cleanOptionalText(value, maxLength);
  if (!text) {
    const error = new Error(`${fieldName} is required.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function cleanOptionalText(value, maxLength) {
  if (value === undefined || value === null) return "";
  const text = String(value).trim();
  if (text.length > maxLength) {
    const error = new Error(`Text field exceeds ${maxLength} characters.`);
    error.statusCode = 413;
    throw error;
  }
  return text;
}

function sanitizeJson(value) {
  if (value === undefined) return null;
  if (value === null) return null;
  try {
    JSON.stringify(value);
  } catch {
    const error = new Error("analysisJson must be JSON serializable.");
    error.statusCode = 400;
    throw error;
  }
  return value;
}

function sanitizeJobFitProfileRow(row) {
  if (!row || typeof row !== "object") return null;
  const profileJson = sanitizeJobFitProfile(row.profile_json || {});
  const summarySourceHash = profileSummarySourceHash(profileJson);
  const storedSummary = sanitizeCompactProfileSummary(row.profile_summary);
  const summaryFresh = Boolean(storedSummary && row.profile_summary_source_hash === summarySourceHash);
  const summary = summaryFresh
    ? storedSummary
    : buildCompactProfileSummary(profileJson);
  return {
    id: row.id || null,
    user_id: row.user_id || null,
    profile_json: profileJson,
    profile_summary: summary,
    profile_summary_version: summaryFresh ? row.profile_summary_version || COMPACT_PROFILE_SUMMARY_VERSION : COMPACT_PROFILE_SUMMARY_VERSION,
    profile_summary_source_hash: summarySourceHash,
    profile_summary_updated_at: summaryFresh ? row.profile_summary_updated_at || row.updated_at || null : null,
    profile_summary_source_updated_at: row.profile_summary_source_updated_at || row.updated_at || null,
    source: cleanJobFitProfileSource(row.source || "cv_extraction"),
    raw_cv_stored: false,
    consent_given_at: row.consent_given_at || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null
  };
}

function assessProfileCompletion(settings = {}, jobFitProfileRow = null) {
  const safeSettings = sanitizeProfileSettings(settings || {});
  const hasStructuredProfile = Boolean(jobFitProfileRow?.profile_json);
  const profile = hasStructuredProfile ? sanitizeJobFitProfile(jobFitProfileRow.profile_json || {}) : null;
  const hasCvEvidence = hasStructuredCvEvidence(profile);
  const hasPreferences = hasUsableJobPreferences(safeSettings, profile);
  const missingFields = [];

  if (!hasStructuredProfile) {
    missingFields.push("structured_profile");
  } else if (!hasCvEvidence) {
    missingFields.push("cv_evidence");
  }
  if (!hasPreferences) missingFields.push("job_preferences");

  const profileComplete = missingFields.length === 0;
  return {
    ok: true,
    profileComplete,
    setupRequired: !profileComplete,
    setupUrl: "/site/setup.html",
    profileMissingFields: missingFields,
    profileStatus: profileComplete ? "complete" : "incomplete",
    profileUpdatedAt: jobFitProfileRow?.updated_at || safeSettings.updated_at || null
  };
}

function hasStructuredCvEvidence(profile = null) {
  if (!profile || typeof profile !== "object") return false;
  const facts = profile.cv_facts && typeof profile.cv_facts === "object" ? profile.cv_facts : profile;
  const completeness = String(profile.profile_completeness || facts.profile_completeness || "").toLowerCase();
  if (["medium", "high"].includes(completeness)) return true;

  const evidenceScore = [
    facts.education_level,
    facts.degree_subject,
    facts.graduation_year,
    arrayHasItems(facts.education_summary),
    arrayHasItems(facts.experience_summary),
    arrayHasItems(facts.skills),
    arrayHasItems(facts.tools_platforms),
    arrayHasItems(facts.project_experience) || arrayHasItems(facts.commercial_experience),
    arrayHasItems(facts.leadership_examples) || arrayHasItems(facts.certifications)
  ].filter(Boolean).length;
  return evidenceScore >= 3;
}

function hasUsableJobPreferences(settings = {}, profile = null) {
  const preferences = profile?.job_preferences && typeof profile.job_preferences === "object"
    ? profile.job_preferences
    : {};
  const completeness = String(profile?.preferences_completeness || preferences.preferences_completeness || "").toLowerCase();
  if (["partial", "complete"].includes(completeness)) return true;

  return Boolean(
    arrayHasItems(preferences.target_roles) ||
    arrayHasItems(preferences.target_industries) ||
    arrayHasItems(preferences.target_locations) ||
    preferences.work_authorisation_summary ||
    preferences.start_availability_type ||
    preferences.preferred_start_window ||
    preferences.additional_preferences ||
    objectHasTruthyValue(preferences.role_preferences) ||
    objectHasTruthyValue(preferences.preferred_work_style) ||
    safeSettingsText(settings.target_roles) ||
    safeSettingsText(settings.career_goals)
  );
}

function arrayHasItems(value) {
  return Array.isArray(value) && value.some((item) => String(item || "").trim());
}

function objectHasTruthyValue(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.values(value).some(Boolean));
}

function safeSettingsText(value) {
  return String(value || "").trim();
}

function cleanJobFitProfileSource(value) {
  const source = cleanOptionalText(value, 40);
  return source === "manual" ? "manual" : "cv_extraction";
}

function sanitizeProfileSettings(profile) {
  const safe = profile && typeof profile === "object" ? profile : {};
  return {
    display_name: cleanOptionalText(safe.display_name, 80),
    target_roles: cleanOptionalText(safe.target_roles, MAX_LONG_TEXT_CHARS),
    target_salary: cleanOptionalInteger(safe.target_salary),
    location: cleanOptionalText(safe.location, MAX_TEXT_CHARS),
    remote_preference: cleanOptionalText(safe.remote_preference, MAX_TEXT_CHARS),
    contract_preference: cleanOptionalText(safe.contract_preference, MAX_TEXT_CHARS),
    skills: cleanOptionalText(safe.skills, MAX_LONG_TEXT_CHARS),
    dealbreakers: cleanOptionalText(safe.dealbreakers, MAX_LONG_TEXT_CHARS),
    career_goals: cleanOptionalText(safe.career_goals, MAX_LONG_TEXT_CHARS),
    start_availability_type: safeOptionalEnum(safe.start_availability_type, START_AVAILABILITY_TYPES),
    earliest_start_date: cleanOptionalDate(safe.earliest_start_date, "earliest_start_date") || "",
    preferred_start_window: safeOptionalEnum(safe.preferred_start_window, START_WINDOWS),
    graduation_or_course_end_date: cleanOptionalDate(safe.graduation_or_course_end_date, "graduation_or_course_end_date") || "",
    start_date_notes: cleanOptionalText(safe.start_date_notes, MAX_START_DATE_NOTES_CHARS),
    updated_at: safe.updated_at || null
  };
}

function sanitizeProfileSettingsInput(input) {
  const payload = {
    display_name: cleanOptionalText(input.display_name ?? input.displayName, 80),
    target_roles: cleanOptionalText(input.target_roles ?? input.targetRoles, MAX_LONG_TEXT_CHARS),
    target_salary: cleanOptionalInteger(input.target_salary ?? input.targetSalary),
    location: cleanOptionalText(input.location, MAX_TEXT_CHARS),
    remote_preference: cleanOptionalText(input.remote_preference ?? input.remotePreference, MAX_TEXT_CHARS),
    contract_preference: cleanOptionalText(input.contract_preference ?? input.contractPreference, MAX_TEXT_CHARS),
    skills: cleanOptionalText(input.skills, MAX_LONG_TEXT_CHARS),
    dealbreakers: cleanOptionalText(input.dealbreakers, MAX_LONG_TEXT_CHARS),
    career_goals: cleanOptionalText(input.career_goals ?? input.careerGoals, MAX_LONG_TEXT_CHARS),
    start_availability_type: cleanOptionalEnum(
      input.start_availability_type ?? input.startAvailabilityType,
      START_AVAILABILITY_TYPES,
      "start_availability_type"
    ),
    earliest_start_date: cleanOptionalDate(input.earliest_start_date ?? input.earliestStartDate, "earliest_start_date"),
    preferred_start_window: cleanOptionalEnum(
      input.preferred_start_window ?? input.preferredStartWindow,
      START_WINDOWS,
      "preferred_start_window"
    ),
    graduation_or_course_end_date: cleanOptionalDate(
      input.graduation_or_course_end_date ?? input.graduationOrCourseEndDate,
      "graduation_or_course_end_date"
    ),
    start_date_notes: cleanOptionalText(input.start_date_notes ?? input.startDateNotes, MAX_START_DATE_NOTES_CHARS)
  };

  rejectRawSensitiveFields(input, ["cvText", "rawCvText", "plainCvText", "cv_text", "raw_cv_text"]);
  validateStartDateSettings(payload);
  return payload;
}

function emptyProfileSettingsPayload() {
  return {
    display_name: "",
    target_roles: "",
    target_salary: null,
    location: "",
    remote_preference: "",
    contract_preference: "",
    skills: "",
    dealbreakers: "",
    career_goals: "",
    start_availability_type: null,
    earliest_start_date: null,
    preferred_start_window: null,
    graduation_or_course_end_date: null,
    start_date_notes: ""
  };
}

function cleanOptionalInteger(value) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000) {
    const error = new Error("target_salary must be a positive whole number.");
    error.statusCode = 400;
    throw error;
  }
  return number;
}

function cleanOptionalEnum(value, allowedValues, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim().toLowerCase();
  if (!allowedValues.has(text)) {
    const error = new Error(`${fieldName} is not a supported value.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function safeOptionalEnum(value, allowedValues) {
  if (value === undefined || value === null || value === "") return "";
  const text = String(value).trim().toLowerCase();
  return allowedValues.has(text) ? text : "";
}

function cleanOptionalDate(value, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const error = new Error(`${fieldName} must be a valid date in YYYY-MM-DD format.`);
    error.statusCode = 400;
    throw error;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    const error = new Error(`${fieldName} must be a real calendar date.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function validateStartDateSettings(payload) {
  if (payload.start_availability_type === "specific_date" && !payload.earliest_start_date) {
    const error = new Error("earliest_start_date is required when availability is set to a specific date.");
    error.statusCode = 400;
    throw error;
  }
}

function requiredId(value, fieldName) {
  const text = cleanRequiredText(value, fieldName, MAX_TEXT_CHARS);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
    const error = new Error(`${fieldName} must be a valid UUID.`);
    error.statusCode = 400;
    throw error;
  }
  return text;
}

function clampInteger(value, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

module.exports = {
  assessProfileCompletion,
  getUserProfile,
  createUserProfileIfMissing,
  getProfileSettings,
  getProfileCompletionStatus,
  saveProfileSettings,
  saveCv,
  getUserCv,
  deleteCv,
  saveJobScan,
  listJobScans,
  deleteJobScan,
  recordUsageEvent,
  getSubscription,
  getJobFitProfile,
  saveJobFitProfile,
  deleteJobFitProfile,
  recordConsent,
  exportUserData,
  deleteScanHistory,
  deleteProfileData,
  isValidEncryptedPayloadEnvelope
};
