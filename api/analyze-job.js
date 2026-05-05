const crypto = require("node:crypto");
const { getSupabasePublicConfig } = require("./supabase-auth");
const { profileSummaryForPrompt, sanitizeJobFitProfile } = require("./job-fit-profile-utils");

const MAX_BODY_BYTES = 160_000;
const MAX_JOB_DESCRIPTION_CHARS = 30_000;
const MAX_CV_TEXT_CHARS = 45_000;
const MAX_CACHE_TEXT_CHARS = 500;
const SCAN_CACHE_DAYS = 30;
const DEFAULT_OPENAI_TIMEOUT_MS = 45_000;
const DEFAULT_OPENAI_TIMEOUTS_BY_SCAN = {
  quick: 20_000,
  full: 35_000,
  deep: 50_000
};
const MIN_OPENAI_TIMEOUT_MS = 3_000;
const MAX_OPENAI_TIMEOUT_MS = 55_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 1_200;
const DEFAULT_MAX_OUTPUT_TOKENS_BY_SCAN = {
  quick: 1_200,
  full: 2_400,
  deep: 4_000
};
const MIN_OPENAI_OUTPUT_TOKENS = 250;
const MAX_OPENAI_OUTPUT_TOKENS = 6_000;
const MAX_PROMPT_JOB_DESCRIPTION_CHARS = {
  quick: 8_000,
  full: 16_000,
  deep: 22_000
};
const MAX_PROMPT_CV_TEXT_CHARS = {
  quick: 0,
  full: 18_000,
  deep: 24_000
};
const ALLOWED_SCAN_TYPES = new Set(["quick", "full", "full_cv", "deep"]);
const SAFE_SERVER_ERROR_CODES = new Set([
  "AI_BACKEND_NOT_CONFIGURED",
  "OPENAI_AUTH_FAILED",
  "OPENAI_MODEL_NOT_FOUND",
  "OPENAI_RATE_LIMITED",
  "OPENAI_REQUEST_REJECTED",
  "OPENAI_PROVIDER_UNAVAILABLE",
  "OPENAI_PROVIDER_ERROR",
  "OPENAI_TIMEOUT",
  "OPENAI_NETWORK_ERROR",
  "OPENAI_BAD_RESPONSE",
  "OPENAI_EMPTY_RESPONSE",
  "OPENAI_INVALID_JSON",
  "OPENAI_OUTPUT_TRUNCATED"
]);
const {
  canRunScan,
  checkScanRateLimit,
  getCreditAllowance,
  getAuthenticatedUser,
  getScanCreditCost,
  normalizeScanType,
  recordSuccessfulScan
} = require("./scan-access");

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

async function handleAnalyzeJob(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  try {
    const user = await getAuthenticatedUser(req);
    const rawBody = await readRequestBody(req);
    const payload = parseJsonBody(rawBody);
    const input = validateAnalysisPayload(payload);
    const cacheKey = buildScanCacheKey(user.id, input);
    const cachedScan = await findCachedScanResult(user.accessToken, user.id, cacheKey);
    if (cachedScan) {
      const allowance = await getCreditAllowance(user, user.accessToken);
      sendJson(res, 200, {
        ok: true,
        cached: true,
        credits_charged: 0,
        scan_result_id: cachedScan.id,
        result: normalizeAnalysisResult(cachedScan.result_json, cachedScan.result_json?.analysisSource || "cache"),
        usage: usageSnapshot(allowance, input.scanType)
      });
      return;
    }

    const allowance = await canRunScan(user, user.accessToken, input.scanType);
    if (!allowance.allowed) {
      sendJson(res, scanBlockStatus(allowance), scanBlockPayload(allowance));
      return;
    }

    const rateLimit = checkScanRateLimit(user.id);
    if (!rateLimit.allowed) {
      sendJson(res, 429, {
        ok: false,
        error: "RATE_LIMITED",
        message: "Too many scan attempts. Please wait before trying again.",
        retryAfterSeconds: rateLimit.retryAfterSeconds
      });
      return;
    }

    const result = await analyzeJobServerSide(input);
    await recordSuccessfulScan(user.id, user.accessToken, null, input.scanType);
    const storedScan = await storeScanResult(user.accessToken, user.id, result, cacheKey, allowance.scanCreditCost);
    sendJson(res, 200, {
      ok: true,
      cached: false,
      credits_charged: allowance.scanCreditCost,
      cache_stored: Boolean(storedScan),
      scan_result_id: storedScan?.id || null,
      result,
      usage: usageAfterSuccessfulScan(allowance)
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    const payload = {
      ok: false,
      error: error.code || (status === 401 ? "AUTHENTICATION_REQUIRED" : status >= 500 ? "ANALYSIS_SERVICE_ERROR" : "ANALYSIS_REQUEST_FAILED"),
      message: safeErrorMessage(error, status),
      error_category: error.category || analysisErrorCategory(error.code, status, error.providerErrorType)
    };
    if (Number.isInteger(error.providerStatus)) payload.providerStatus = error.providerStatus;
    if (error.providerErrorType) payload.providerErrorType = error.providerErrorType;
    sendJson(res, status, payload);
  }
}

function scanBlockStatus(allowance) {
  if (allowance.reason === "SCAN_LIMIT_REACHED") return 402;
  if (allowance.reason === "EMAIL_CONFIRMATION_REQUIRED") return 403;
  if (allowance.reason === "SCAN_TYPE_NOT_ALLOWED") return 403;
  if (allowance.reason === "PRO_DEEP_LIMIT_REACHED" || allowance.reason === "DEEP_SCAN_LIMIT_REACHED") return 403;
  return 402;
}

function scanBlockPayload(allowance) {
  return {
    ok: false,
    error: allowance.error || allowance.reason || "SCAN_LIMIT_REACHED",
    message: allowance.message || "Scan is not available on your current plan.",
    currentPlan: allowance.currentPlan,
    emailConfirmed: allowance.emailConfirmed,
    creditsUsed: allowance.creditsUsed,
    creditsAllowed: allowance.creditsAllowed,
    creditsRemaining: allowance.creditsRemaining,
    scanCreditCost: allowance.scanCreditCost,
    scanType: allowance.scanType,
    allowedScanTypes: allowance.allowedScanTypes,
    deepScansUsed: allowance.deepScansUsed,
    deepScansAllowed: allowance.deepScansAllowed,
    deepScansRemaining: allowance.deepScansRemaining,
    scansUsed: allowance.scansUsed,
    scansAllowed: allowance.scansAllowed,
    scansRemaining: scansRemaining(allowance),
    upgradeUrl: "/site/pricing.html"
  };
}

function usageAfterSuccessfulScan(allowance) {
  return {
    currentPlan: allowance.currentPlan,
    creditsUsed: allowance.creditsUsed + allowance.scanCreditCost,
    creditsAllowed: allowance.creditsAllowed,
    creditsRemaining: allowance.creditsAllowed === null ? null : Math.max(0, allowance.creditsAllowed - allowance.creditsUsed - allowance.scanCreditCost),
    scanCreditCost: allowance.scanCreditCost,
    scanType: allowance.scanType,
    emailConfirmed: allowance.emailConfirmed,
    allowedScanTypes: allowance.allowedScanTypes,
    deepScansUsed: allowance.scanType === "deep" ? allowance.deepScansUsed + 1 : allowance.deepScansUsed,
    deepScansAllowed: allowance.deepScansAllowed,
    deepScansRemaining: allowance.deepScansAllowed === null
      ? null
      : Math.max(0, allowance.deepScansAllowed - allowance.deepScansUsed - (allowance.scanType === "deep" ? 1 : 0)),
    scansUsed: allowance.scansUsed + allowance.scanCreditCost,
    scansAllowed: allowance.scansAllowed,
    scansRemaining: allowance.creditsAllowed === null ? null : Math.max(0, allowance.creditsAllowed - allowance.creditsUsed - allowance.scanCreditCost),
    period: allowance.creditWindow
  };
}

function usageSnapshot(allowance, scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  return {
    currentPlan: allowance.currentPlan,
    creditsUsed: allowance.creditsUsed,
    creditsAllowed: allowance.creditsAllowed,
    creditsRemaining: allowance.creditsRemaining,
    scanCreditCost: 0,
    requestedScanCreditCost: getScanCreditCost(normalizedScanType),
    scanType: normalizedScanType,
    emailConfirmed: allowance.emailConfirmed,
    allowedScanTypes: allowance.allowedScanTypes,
    deepScansUsed: allowance.deepScansUsed,
    deepScansAllowed: allowance.deepScansAllowed,
    deepScansRemaining: allowance.deepScansRemaining,
    scansUsed: allowance.scansUsed,
    scansAllowed: allowance.scansAllowed,
    scansRemaining: allowance.scansRemaining,
    period: allowance.creditWindow
  };
}

function scansRemaining(allowance) {
  if (allowance.creditsAllowed === null) return null;
  return Math.max(0, allowance.creditsRemaining);
}

async function analyzeJobServerSide(input) {
  assertOpenAIConfigured(input.scanType);

  try {
    return await callOpenAIForAnalysis(input);
  } catch (error) {
    if (error.code || error.statusCode) throw error;
    throw createOpenAIError("OPENAI_PROVIDER_ERROR", "OpenAI analysis failed before returning a usable response.");
  }
}

function assertOpenAIConfigured(scanType = "full") {
  if (process.env.ROLECHECK_USE_OPENAI !== "true") {
    const error = new Error("AI analysis is disabled on this backend. Set ROLECHECK_USE_OPENAI=true server-side before running scans.");
    error.statusCode = 503;
    error.code = "AI_BACKEND_NOT_CONFIGURED";
    throw error;
  }

  if (!process.env.OPENAI_API_KEY || !openAIModelForScan(scanType)) {
    const error = new Error("AI backend is not configured. Set OPENAI_API_KEY and OPENAI_MODEL server-side before running scans.");
    error.statusCode = 503;
    error.code = "AI_BACKEND_NOT_CONFIGURED";
    throw error;
  }
}

async function callOpenAIForAnalysis(input) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), openAITimeoutMs(input.scanType));

  try {
    const response = await sendOpenAIRequest(input, controller.signal);

    if (!response.ok) {
      throw await openAIHttpError(response);
    }

    const data = await readOpenAIJson(response);
    ensureOpenAIResponseComplete(data);
    const text = extractResponseText(data);
    const parsed = parseModelJson(text);
    return normalizeAnalysisResult(parsed, "openai");
  } catch (error) {
    logOpenAIAnalysisFailure(input, error);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function sendOpenAIRequest(input, signal) {
  try {
    const model = openAIModelForScan(input.scanType);
    const textConfig = {
      format: { type: "json_object" }
    };
    const verbosity = verbosityForScan(input.scanType);
    if (verbosity) textConfig.verbosity = verbosity;
    const requestBody = {
      model,
      max_output_tokens: maxOutputTokensForScan(input.scanType),
      text: textConfig,
      input: [
        {
          role: "system",
          content: "You are RoleCheck. Return one complete valid JSON object only. Do not include markdown, code fences, comments, or prose outside JSON. Do not log or repeat sensitive personal data unnecessarily."
        },
        {
          role: "user",
          content: buildProviderPrompt(input)
        }
      ]
    };
    const reasoning = explicitReasoningConfigForModel(model, input.scanType);
    if (reasoning) requestBody.reasoning = reasoning;

    return await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal,
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIError("OPENAI_TIMEOUT", timeoutUserMessage());
    }
    throw createOpenAIError("OPENAI_NETWORK_ERROR", "OpenAI analysis could not be reached from the backend.");
  }
}

async function openAIHttpError(response) {
  const data = await response.json().catch(() => null);
  const providerErrorType = sanitizeProviderErrorType(
    data?.error?.code ||
    data?.error?.type ||
    data?.type ||
    ""
  );
  const code = classifyOpenAIStatus(response.status, providerErrorType);
  const requestId = sanitizeProviderErrorType(
    response.headers?.get?.("x-request-id") ||
    response.headers?.get?.("openai-request-id") ||
    data?.request_id ||
    ""
  );
  return createOpenAIError(code, openAIStatusMessage(code, response.status), response.status, providerErrorType, requestId);
}

async function readOpenAIJson(response) {
  try {
    return await response.json();
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIError("OPENAI_TIMEOUT", timeoutUserMessage());
    }
    throw createOpenAIError("OPENAI_BAD_RESPONSE", "OpenAI returned a response the backend could not parse.");
  }
}

function parseModelJson(text) {
  const candidate = extractJsonCandidate(text);
  try {
    return JSON.parse(candidate);
  } catch (error) {
    throw createOpenAIError("OPENAI_INVALID_JSON", "OpenAI returned analysis text that was not valid RoleCheck JSON.");
  }
}

function buildProviderPrompt(input) {
  const promptInput = promptSizedInput(input);
  return JSON.stringify({
    task: "Analyze this job posting for job quality and applicant fit.",
    scanType: promptInput.scanType,
    tierInstructions: scanTierInstructions(promptInput.scanType),
    outputRules: outputRulesForScan(promptInput.scanType),
    jobDescription: promptInput.jobDescription,
    jobFitProfile: promptInput.jobFitProfile || null,
    cvText: promptInput.jobFitProfile ? "" : promptInput.cvText || "",
    jobMetadata: promptInput.jobMetadata,
    preferences: promptInput.preferences,
    requiredJsonShape: analysisShape(promptInput.scanType)
  });
}

function promptSizedInput(input) {
  const scanType = normalizeScanType(input.scanType);
  return {
    ...input,
    scanType,
    jobDescription: trimForPrompt(input.jobDescription, MAX_PROMPT_JOB_DESCRIPTION_CHARS[scanType] || MAX_PROMPT_JOB_DESCRIPTION_CHARS.full),
    jobFitProfile: scanType === "quick" || !input.jobFitProfile ? null : profileSummaryForPrompt(input.jobFitProfile),
    cvText: scanType === "quick"
      ? ""
      : input.jobFitProfile
        ? ""
        : trimForPrompt(input.cvText || "", MAX_PROMPT_CV_TEXT_CHARS[scanType] || MAX_PROMPT_CV_TEXT_CHARS.full),
    jobMetadata: input.jobMetadata,
    preferences: input.preferences
  };
}

function trimForPrompt(value, maxChars) {
  const text = cleanText(value || "");
  if (!maxChars || text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n[RoleCheck note: input was trimmed to stay within the scan tier token budget.]`;
}

function scanTierInstructions(scanType = "full") {
  if (scanType === "quick") {
    return [
      "Quick scan purpose: fast triage only.",
      "Keep output concise: verdict, /100 score, top 3 reasons, major red flags, basic score breakdown, and 2-3 recruiter questions.",
      "Do not write long explanations, CV tailoring, cover-note strategy, or deep risk report sections.",
      "Set Full/Deep-only arrays to empty arrays when not useful."
    ];
  }
  if (scanType === "deep") {
    return [
      "Deep scan purpose: premium application and risk report in one model call.",
      "Include everything in Full + CV, then add detailed red-flag/risk assessment, application strategy, negotiation questions, effort-worthiness, decision summary, and what would change the recommendation.",
      "Use jobFitProfile.cv_facts as structured CV evidence and jobFitProfile.job_preferences as user-stated preferences when present. Do not require or repeat raw CV text.",
      "Risk areas to explicitly consider where evidence exists: vague role scope, unrealistic requirements, salary ambiguity, unpaid task/interview risk, seniority mismatch, scam/contact risk, contract ambiguity, visa/location ambiguity.",
      "Be detailed but compact. Prefer sharp bullets over paragraphs.",
      "Use the deepDive fields for premium detail. Do not duplicate the same point across multiple arrays."
    ];
  }
  return [
    "Full + CV scan purpose: apply/not-apply decision using the user's structured CV/profile evidence.",
    "Add CV-to-role match analysis, missing requirements versus CV evidence, transferable strengths, gaps to address, CV positioning bullets, tailored application angle, 5 recruiter/interview questions, decision reasoning, and confidence.",
    "If jobFitProfile is present, use cv_facts as the source of education/experience/skills truth and job_preferences as the source of target roles, locations, work style, and right-to-work preferences. Do not ask for raw CV text.",
    "If job preferences are missing, continue using CV facts but say that adding preferences would make the scan more accurate.",
    "Do not produce the full Deep risk report unless scanType is deep."
  ];
}

function outputRulesForScan(scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  const baseRules = {
    strict: "Return one complete valid JSON object only. No markdown, no code fences, no prose before or after JSON.",
    style: "Use short student-friendly phrases. Do not write paragraphs inside list items.",
    optionalFields: "If evidence is weak or not visible, use an empty array or short 'Not visible' text rather than filling space.",
    maxSentenceChars: normalizedScanType === "deep" ? 150 : 120
  };
  if (normalizedScanType === "quick") {
    return {
      ...baseRules,
      listLimits: "topReasons max 3; flags max 3; positiveSignals max 2; missingInformation max 2; questionsToAsk max 3; howToImproveFit max 2."
    };
  }
  if (normalizedScanType === "deep") {
    return {
      ...baseRules,
      listLimits: "topReasons max 3; howToImproveFit max 4; flags max 5; positiveSignals max 4; missingInformation max 4; questionsToAsk max 5; CV arrays max 3 each; every deepDive array max 2 short items; granularScores max 6 numeric keys.",
      hardCap: "The complete JSON must fit comfortably under the output token limit. Prioritize specific useful bullets over exhaustive coverage."
    };
  }
  return {
    ...baseRules,
    listLimits: "topReasons max 3; howToImproveFit max 4; flags max 4; positiveSignals max 3; missingInformation max 3; questionsToAsk max 5; CV arrays max 3 each."
  };
}

function extractResponseText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string") parts.push(content.text);
    }
  }
  const text = parts.join("\n").trim();
  if (!text) {
    throw createOpenAIError("OPENAI_EMPTY_RESPONSE", "OpenAI returned an empty analysis response.");
  }
  return text;
}

function ensureOpenAIResponseComplete(data) {
  const status = String(data?.status || "").toLowerCase();
  const incompleteReason = String(data?.incomplete_details?.reason || "").toLowerCase();
  const outputStatuses = Array.isArray(data?.output)
    ? data.output.map((item) => String(item?.status || "").toLowerCase()).filter(Boolean)
    : [];
  if (
    status === "incomplete" ||
    outputStatuses.includes("incomplete") ||
    incompleteReason.includes("max_output") ||
    incompleteReason.includes("length")
  ) {
    throw createOpenAIError(
      "OPENAI_OUTPUT_TRUNCATED",
      "OpenAI reached the scan output limit before returning complete RoleCheck JSON. Please try again with a shorter job description or CV."
    );
  }
}

function verbosityForScan(scanType = "full") {
  const scanEnvKey = {
    quick: "OPENAI_VERBOSITY_QUICK",
    full: "OPENAI_VERBOSITY_FULL",
    deep: "OPENAI_VERBOSITY_DEEP"
  }[normalizeScanType(scanType)];
  const configured = String(process.env[scanEnvKey] || process.env.OPENAI_VERBOSITY || "").trim().toLowerCase();
  if (["low", "medium", "high"].includes(configured)) return configured;
  return "";
}

function explicitReasoningConfigForModel(model, scanType = "full") {
  const cleanModel = String(model || "").toLowerCase();
  const supportsReasoningConfig = /^(gpt-5|o[0-9]|o\d|o-series)/.test(cleanModel);
  if (!supportsReasoningConfig) return null;
  const effort = reasoningEffortForModel(cleanModel, scanType);
  return effort ? { effort } : null;
}

function reasoningEffortForModel(model, scanType = "full") {
  const scanEnvKey = {
    quick: "OPENAI_REASONING_EFFORT_QUICK",
    full: "OPENAI_REASONING_EFFORT_FULL",
    deep: "OPENAI_REASONING_EFFORT_DEEP"
  }[normalizeScanType(scanType)];
  const configured = normalizeReasoningEffort(
    process.env[scanEnvKey] || process.env.OPENAI_REASONING_EFFORT || ""
  );
  return configured || "";
}

function normalizeReasoningEffort(value) {
  const cleanValue = String(value || "").trim().toLowerCase();
  if (["minimal", "low", "medium", "high"].includes(cleanValue)) return cleanValue;
  return "";
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error("Request body is too large.");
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

function parseJsonBody(rawBody) {
  try {
    return rawBody ? JSON.parse(rawBody) : {};
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function validateAnalysisPayload(payload) {
  const body = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const rawScanType = cleanText(body.scan_type || body.scanType || "full").toLowerCase();
  const scanType = normalizeScanType(rawScanType);
  const jobDescription = cleanText(body.job_text || body.jobDescription || body.job?.description || body.job?.rawText || "");
  const jobFitProfile = sanitizeIncomingJobFitProfile(body.job_fit_profile ?? body.jobFitProfile ?? body.profile?.jobFitProfile ?? null);
  const cvText = jobFitProfile
    ? ""
    : cleanText(body.cv_text ?? body.cvText ?? body.profile?.cvText ?? "");

  if (!ALLOWED_SCAN_TYPES.has(rawScanType)) {
    const error = new Error("scan_type must be one of: quick, full_cv, full, or deep.");
    error.statusCode = 400;
    throw error;
  }

  if (jobDescription.length < 40) {
    const error = new Error("job_text must be at least 40 characters.");
    error.statusCode = 400;
    error.code = "NO_JOB_TEXT";
    throw error;
  }

  if (jobDescription.length > MAX_JOB_DESCRIPTION_CHARS) {
    const error = new Error(`job_text must be ${MAX_JOB_DESCRIPTION_CHARS} characters or fewer.`);
    error.statusCode = 413;
    throw error;
  }

  if (cvText && cvText.length > MAX_CV_TEXT_CHARS) {
    const error = new Error(`cv_text must be ${MAX_CV_TEXT_CHARS} characters or fewer.`);
    error.statusCode = 413;
    throw error;
  }

  if (cvText && body.processing_consent !== true && body.processingConsent !== true) {
    const error = new Error("Please confirm you understand how your CV/profile information will be processed before continuing.");
    error.statusCode = 400;
    error.code = "CV_PROCESSING_CONSENT_REQUIRED";
    throw error;
  }

  if (scanType !== "quick" && !jobFitProfile && !cvText) {
    const error = new Error("Complete your profile before using Full + CV or Deep scans.");
    error.statusCode = 400;
    error.code = "PROFILE_REQUIRED";
    throw error;
  }

  return {
    scanType,
    scanCreditCost: getScanCreditCost(scanType),
    jobDescription,
    cvText,
    jobFitProfile,
    jobMetadata: sanitizeRecord(body.jobMetadata || {}),
    preferences: sanitizeRecord(body.preferences || {})
  };
}

function sanitizeIncomingJobFitProfile(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const profile = sanitizeJobFitProfile(value.profile_json || value.profileJson || value);
  const serialized = JSON.stringify(profile);
  return serialized === JSON.stringify(sanitizeJobFitProfile({})) ? null : profile;
}

function buildScanCacheKey(userId, input) {
  const jobUrl = normalizeUrlForFingerprint(
    input.jobMetadata?.sourceUrl ||
    input.jobMetadata?.jobUrl ||
    input.jobMetadata?.applicationUrl ||
    ""
  );
  const jobTitle = normalizeFingerprintText(input.jobMetadata?.title || "");
  const company = normalizeFingerprintText(input.jobMetadata?.company || "");
  const jobTextHash = sha256(normalizeFingerprintText(input.jobDescription || ""));
  const cvFingerprint = input.scanType === "quick"
    ? "none"
    : input.jobFitProfile
      ? sha256(normalizeFingerprintText(JSON.stringify(input.jobFitProfile)))
      : input.cvText
        ? sha256(normalizeFingerprintText(input.cvText))
        : "no_profile";

  return {
    scanType: normalizeScanType(input.scanType),
    jobFingerprint: sha256([
      userId,
      jobUrl,
      jobTitle,
      company,
      jobTextHash
    ].join("|")),
    cvFingerprint,
    jobUrl: cleanCacheText(jobUrl),
    jobTitle: cleanCacheText(input.jobMetadata?.title || ""),
    company: cleanCacheText(input.jobMetadata?.company || "")
  };
}

async function findCachedScanResult(accessToken, userId, cacheKey) {
  const query = new URLSearchParams({
    user_id: `eq.${userId}`,
    scan_type: `eq.${cacheKey.scanType}`,
    job_fingerprint: `eq.${cacheKey.jobFingerprint}`,
    cv_fingerprint: `eq.${cacheKey.cvFingerprint}`,
    expires_at: `gt.${new Date().toISOString()}`,
    select: "id,result_json,credits_charged,created_at,expires_at",
    order: "created_at.desc",
    limit: "1"
  });

  try {
    const rows = await supabaseCacheRest(accessToken, `scan_results?${query.toString()}`);
    return rows[0] || null;
  } catch (error) {
    if (isCacheUnavailableError(error)) return null;
    return null;
  }
}

async function storeScanResult(accessToken, userId, result, cacheKey, creditsCharged) {
  const payload = {
    user_id: userId,
    scan_type: cacheKey.scanType,
    job_fingerprint: cacheKey.jobFingerprint,
    job_url: cacheKey.jobUrl,
    job_title: cacheKey.jobTitle,
    company: cacheKey.company,
    cv_fingerprint: cacheKey.cvFingerprint,
    result_json: result,
    credits_charged: Math.max(0, Number(creditsCharged || 0)),
    expires_at: cacheExpiresAt()
  };

  try {
    const rows = await supabaseCacheRest(accessToken, "scan_results", {
      method: "POST",
      prefer: "return=representation",
      serviceRole: true,
      body: payload
    });
    return rows[0] || null;
  } catch (error) {
    if (error.statusCode === 409) {
      return findCachedScanResult(accessToken, userId, cacheKey);
    }
    if (isCacheUnavailableError(error)) return null;
    return null;
  }
}

async function supabaseCacheRest(accessToken, path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured || !accessToken) {
    const error = new Error("Scan result cache is not configured.");
    error.statusCode = config.configured ? 401 : 503;
    throw error;
  }
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (options.serviceRole && !serviceRoleKey) {
    const error = new Error("Scan result cache service role is not configured.");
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
  const data = text ? parseSupabaseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeSupabaseCacheError(data));
    error.statusCode = response.status;
    throw error;
  }
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

function parseSupabaseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Scan result cache response was not valid JSON.");
    error.statusCode = 502;
    throw error;
  }
}

function safeSupabaseCacheError(data) {
  if (!data || typeof data !== "object") return "Scan result cache request failed.";
  return data.message || data.hint || "Scan result cache request failed.";
}

function isCacheUnavailableError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    error?.statusCode === 406 ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("schema cache") ||
    message.includes("scan result cache");
}

function cacheExpiresAt() {
  return new Date(Date.now() + SCAN_CACHE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function normalizeUrlForFingerprint(value) {
  const rawValue = cleanText(value);
  if (!rawValue) return "";
  try {
    const url = new URL(rawValue);
    url.hash = "";
    const removableParams = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "trk"];
    removableParams.forEach((param) => url.searchParams.delete(param));
    url.searchParams.sort();
    return url.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return normalizeFingerprintText(rawValue);
  }
}

function normalizeFingerprintText(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s:/?&=.+#-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function cleanCacheText(value) {
  return cleanText(value).slice(0, MAX_CACHE_TEXT_CHARS);
}

function buildPlaceholderAnalysis(input, source) {
  const text = `${input.jobDescription}\n${Object.values(input.jobMetadata || {}).join("\n")}`;
  const lower = text.toLowerCase();
  const hasSalary = /(?:£|gbp|salary|compensation)\s?[\d,]{2,}/i.test(text) || /competitive salary/i.test(text);
  const hasContract = /(full[- ]time|part[- ]time|permanent|contract|freelance|fixed[- ]term)/i.test(text);
  const hasCv = Boolean(input.jobFitProfile || input.cvText);
  const hasFlexibility = /(remote|hybrid|flexible|work from home)/i.test(text);
  const hasSuspiciousSignals = /(whatsapp|telegram|upfront fee|training fee|crypto|payment to apply|urgent hiring)/i.test(lower);
  const hasClearRole = /(responsibilities|requirements|about the job|you will|what you'll do)/i.test(text);

  const scores = {
    cvFit: hasCv ? 68 : 50,
    salaryRealism: hasSalary ? 72 : 42,
    contractClarity: hasContract ? 76 : 46,
    scamRisk: hasSuspiciousSignals ? 38 : 86,
    careerValue: hasClearRole ? 66 : 52,
    commuteFlexibility: hasFlexibility ? 78 : 56,
    roleExpectationClarity: hasClearRole ? 72 : 50
  };

  const flags = [];
  const missingInformation = [];
  const questionsToAsk = [
    "What does success look like in the first 90 days?",
    "What is the approved salary range for this role?"
  ];
  const positiveSignals = [];

  if (!hasSalary) {
    flags.push(flag("medium", "salary", "Salary is missing or unclear", "Ask for the approved salary range before investing serious application time."));
    missingInformation.push("Salary range");
  } else {
    positiveSignals.push("Salary information appears to be present.");
  }

  if (!hasContract) {
    flags.push(flag("medium", "contract", "Contract type needs confirmation", "The listing should clearly state whether the role is permanent, fixed-term, contract, or freelance."));
    missingInformation.push("Contract type");
    questionsToAsk.push("Is this role permanent, fixed-term, contract, or freelance?");
  } else {
    positiveSignals.push("Contract language appears to be present.");
  }

  if (hasSuspiciousSignals) {
    flags.push(flag("high", "scam", "Risk indicators detected", "Verify the employer identity and official application route before sharing personal details."));
    questionsToAsk.push("Can you confirm the official company domain and application process?");
  }

  if (hasFlexibility) positiveSignals.push("Remote, hybrid, or flexible working is mentioned.");
  if (!hasCv) missingInformation.push("CV/profile text for fit comparison");

  const average = Math.round(Object.values(scores).reduce((sum, value) => sum + value, 0) / Object.values(scores).length);
  const overallVerdict = hasSuspiciousSignals ? "high_risk" : average >= 74 ? "apply" : average < 52 ? "skip" : "maybe";

  return normalizeAnalysisResult({
    overallVerdict,
    overallScore: average,
    confidence: "low",
    summary: "Placeholder backend analysis returned safely. Wire ROLECHECK_USE_OPENAI, OPENAI_API_KEY, and OPENAI_MODEL server-side for model-backed analysis.",
    scores,
    flags,
    positiveSignals,
    missingInformation,
    questionsToAsk: unique(questionsToAsk).slice(0, input.scanType === "deep" ? 8 : 4),
    cvFitNotes: {
      matchedSkills: [],
      missingSkills: [],
      seniorityAssessment: hasCv ? "CV fit is estimated from provided structured profile evidence." : "CV fit is provisional because no profile evidence was supplied.",
      applicationAdvice: overallVerdict === "high_risk"
        ? "Verify the employer and route before applying."
        : "Use this placeholder result for UI testing, then connect the server-side model route."
    },
    deepDive: input.scanType === "deep" ? {
      expectationAudit: [
        hasClearRole ? "The role contains some responsibility language." : "Role expectations need more detail before a confident application."
      ],
      careerValueRead: [
        "Career value is estimated from listing clarity, flexibility, and apparent scope."
      ],
      riskReview: [
        hasSuspiciousSignals ? "Risk indicators should be resolved first." : "No major risk indicators were detected by placeholder checks."
      ],
      applicationStrategy: [
        "Clarify salary, contract type, and first-90-day expectations before tailoring a full application."
      ],
    } : null
  }, source);
}

function normalizeAnalysisResult(result, source) {
  const safeResult = result && typeof result === "object" ? result : {};
  const overallScore = clampNumber(safeResult.overallScore ?? safeResult.fitScore, 0, 100, 50);
  const overallVerdict = oneOf(safeResult.overallVerdict, ["apply", "maybe", "skip", "high_risk"], decisionToVerdict(safeResult.decision));
  const scamSafety = clampNumber(safeResult.scores?.scamRisk ?? (100 - clampNumber(safeResult.riskScore, 0, 100, 50)), 0, 100, 50);
  return {
    fitScore: overallScore,
    riskScore: clampNumber(safeResult.riskScore ?? (100 - scamSafety), 0, 100, 50),
    decision: verdictToDecision(overallVerdict),
    overallVerdict,
    overallScore,
    decisionVerdict: decisionVerdictFromResult(safeResult, overallVerdict, overallScore),
    decisionLabel: verdictToDecision(decisionVerdictFromResult(safeResult, overallVerdict, overallScore)),
    verdictExplanation: decisionExplanation(safeResult, decisionVerdictFromResult(safeResult, overallVerdict, overallScore)),
    recommendedNextStep: recommendedNextStepFromResult(safeResult, decisionVerdictFromResult(safeResult, overallVerdict, overallScore)),
    confidence: oneOf(safeResult.confidence, ["low", "medium", "high"], "low"),
    confidenceLevel: normalizeConfidenceLevel(safeResult.confidenceLevel || safeResult.confidence || safeResult.shouldApply?.confidence),
    summary: cleanText(safeResult.summary || "Analysis completed."),
    scores: {
      cvFit: clampNumber(safeResult.scores?.cvFit, 0, 100, 50),
      salaryRealism: clampNumber(safeResult.scores?.salaryRealism, 0, 100, 50),
      contractClarity: clampNumber(safeResult.scores?.contractClarity, 0, 100, 50),
      scamRisk: scamSafety,
      careerValue: clampNumber(safeResult.scores?.careerValue, 0, 100, 50),
      commuteFlexibility: clampNumber(safeResult.scores?.commuteFlexibility, 0, 100, 50),
      roleExpectationClarity: clampNumber(safeResult.scores?.roleExpectationClarity, 0, 100, 50)
    },
    flags: Array.isArray(safeResult.flags) ? safeResult.flags.slice(0, 12) : [],
    topReasons: topReasonsFromResult(safeResult, {
      overallVerdict,
      overallScore,
      scamSafety
    }),
    biggestBlocker: biggestBlockerFromResult(safeResult),
    howToImproveFit: improvementSuggestionsFromResult(safeResult),
    timeWorthiness: timeWorthinessFromVerdict(decisionVerdictFromResult(safeResult, overallVerdict, overallScore)),
    estimatedTimeSaved: estimatedTimeSavedFromVerdict(decisionVerdictFromResult(safeResult, overallVerdict, overallScore)),
    graduateFitBreakdown: graduateFitBreakdownFromResult(safeResult),
    positiveSignals: arrayOfText(safeResult.positiveSignals, 12),
    missingInformation: arrayOfText(safeResult.missingInformation, 12),
    questionsToAsk: arrayOfText(safeResult.questionsToAsk, 10),
    cvFitNotes: {
      matchedSkills: arrayOfText(safeResult.cvFitNotes?.matchedSkills, 10),
      missingSkills: arrayOfText(safeResult.cvFitNotes?.missingSkills, 10),
      seniorityAssessment: cleanText(safeResult.cvFitNotes?.seniorityAssessment || ""),
      applicationAdvice: cleanText(safeResult.cvFitNotes?.applicationAdvice || "")
    },
    cvEvidence: arrayOfText(safeResult.cvEvidence, 10),
    missingRequirements: arrayOfText(safeResult.missingRequirements, 10),
    transferableStrengths: arrayOfText(safeResult.transferableStrengths, 10),
    weaknessesToAddress: arrayOfText(safeResult.weaknessesToAddress, 10),
    cvPositioningBullets: arrayOfText(safeResult.cvPositioningBullets, 8),
    applicationAngle: cleanText(safeResult.applicationAngle || ""),
    shouldApply: normalizeShouldApply(safeResult.shouldApply, verdictToDecision(overallVerdict), safeResult.confidence),
    matchedStrengths: arrayOfText(safeResult.matchedStrengths, 12),
    cvGaps: arrayOfText(safeResult.cvGaps, 12),
    jobRedFlags: arrayOfText(safeResult.jobRedFlags, 12),
    companyConcerns: arrayOfText(safeResult.companyConcerns, 12),
    hiddenDangers: arrayOfText(safeResult.hiddenDangers, 12),
    likelyApplicationProcess: arrayOfText(safeResult.likelyApplicationProcess, 12),
    applicationStrategy: arrayOfText(safeResult.applicationStrategy, 12),
    tailoredOutreachMessage: cleanText(safeResult.tailoredOutreachMessage || ""),
    interviewPrep: arrayOfText(safeResult.interviewPrep, 12),
    finalRecommendation: cleanText(safeResult.finalRecommendation || ""),
    deepDive: normalizeDeepDive(safeResult.deepDive),
    analysisSource: source
  };
}

function normalizeShouldApply(value, fallbackDecision, fallbackConfidence) {
  const source = value && typeof value === "object" ? value : {};
  return {
    decision: verdictToDecision(decisionToVerdict(source.decision || fallbackDecision || "maybe")),
    reasoning: cleanText(source.reasoning || ""),
    confidence: oneOf(source.confidence, ["low", "medium", "high"], oneOf(fallbackConfidence, ["low", "medium", "high"], "low"))
  };
}

function normalizeDeepDive(value) {
  if (!value || typeof value !== "object") return null;
  return {
    expectationAudit: arrayOfText(value.expectationAudit, 10),
    careerValueRead: arrayOfText(value.careerValueRead, 10),
    riskReview: arrayOfText(value.riskReview, 12),
    applicationStrategy: arrayOfText(value.applicationStrategy, 12),
    compensationRisks: arrayOfText(value.compensationRisks, 8),
    interviewRisks: arrayOfText(value.interviewRisks, 8),
    negotiationQuestions: arrayOfText(value.negotiationQuestions, 10),
    effortWorthiness: cleanText(value.effortWorthiness || ""),
    decisionSummary: cleanText(value.decisionSummary || ""),
    whatWouldChangeRecommendation: arrayOfText(value.whatWouldChangeRecommendation, 8),
    positioningStrategy: arrayOfText(value.positioningStrategy, 8),
    doNotEmphasise: arrayOfText(value.doNotEmphasise, 8),
    granularScores: sanitizeScoreRecord(value.granularScores || {})
  };
}

function decisionVerdictFromResult(result, fallbackVerdict, fallbackScore) {
  const direct = cleanText(result.decisionVerdict || result.overallVerdict || "").toLowerCase();
  if (direct === "apply" || direct === "strong_fit" || direct === "high_potential") return "apply";
  if (direct === "maybe" || direct === "partial_fit" || direct === "needs_review") return "maybe";
  if (["skip", "avoid", "high_risk", "high risk", "poor_fit", "low_potential"].includes(direct)) return "skip";

  const decision = cleanText(result.decision || result.shouldApply?.decision || "").toLowerCase();
  if (decision.includes("high potential") || decision.includes("strong fit")) return "apply";
  if (decision.includes("needs review") || decision.includes("partial fit")) return "maybe";
  if (decision.includes("low potential") || decision.includes("poor fit")) return "skip";
  if (isConditionalApplyDecision(decision)) return "maybe";
  if (isNegativeApplyDecision(decision) || decision.includes("skip") || decision.includes("avoid")) return "skip";
  if (decision.includes("apply")) return "apply";
  if (decision.includes("maybe")) return "maybe";

  if (fallbackVerdict === "high_risk") return "skip";
  if (["apply", "maybe", "skip"].includes(fallbackVerdict)) return fallbackVerdict;
  const score = Number(fallbackScore ?? result.overallScore ?? result.fitScore);
  if (Number.isFinite(score)) {
    if (score >= 75) return "apply";
    if (score >= 50) return "maybe";
    return "skip";
  }
  return "maybe";
}

function decisionExplanation(result, verdict) {
  const direct = cleanText(result.verdictExplanation || "");
  if (direct) return direct.slice(0, 220);
  const summary = cleanText(result.summary || result.shouldApply?.reasoning || "");
  if (summary) return summary.slice(0, 220);
  return {
    apply: "This role looks promising based on your profile and the available job information.",
    maybe: "This role may be worth considering, but there are gaps or uncertainties to check before investing time.",
    skip: "This role may not be the best use of application time unless you can address the main blocker."
  }[verdict] || "Use this scan to decide whether the role deserves a full application.";
}

function recommendedNextStepFromResult(result, verdict) {
  const direct = cleanText(result.recommendedNextStep || result.nextStep || "");
  if (direct) return sentenceLimit(direct, 160);
  const blocker = biggestBlockerFromResult(result);
  if (verdict === "apply") return "Prioritise this, but tailor the first CV/profile evidence to the role rather than sending a generic version.";
  if (verdict === "skip") return "Deprioritise this for now unless new information directly fixes the blocker.";
  return `Check this before investing in the full application: ${sentenceLimit(blocker, 95)}`;
}

function normalizeConfidenceLevel(value) {
  const cleanValue = cleanText(value).toLowerCase();
  if (cleanValue === "high") return "High";
  if (cleanValue === "low") return "Low";
  return "Medium";
}

function topReasonsFromResult(result, context = {}) {
  const verdict = decisionVerdictFromResult(result, context.overallVerdict, context.overallScore);
  const existing = arrayOfText(result.topReasons, 3).map((reason) => sentenceLimit(reason, 130));
  if (existing.length >= 3) return existing;
  const scores = result.scores || {};
  const flags = Array.isArray(result.flags) ? result.flags : [];
  const positives = arrayOfText(result.positiveSignals, 4);
  const reasons = [...existing];
  if (Number(scores.cvFit) >= 70 || context.overallScore >= 75) reasons.push("Your profile appears to match the visible role requirements.");
  if (Number(scores.cvFit) < 50) reasons.push("The CV-to-role fit looks weak for the time a tailored application would take.");
  if (Number(scores.salaryRealism) < 55) reasons.push("Salary or compensation detail is too unclear for confident prioritisation.");
  if (Number(scores.roleExpectationClarity) >= 70) reasons.push("The role expectations are clear enough to tailor a focused application.");
  if (flags[0]?.title) reasons.push(cleanText(flags[0].title));
  reasons.push(...positives);
  return unique([...reasons, ...fallbackReasonsForVerdict(verdict)]).slice(0, 3);
}

function biggestBlockerFromResult(result) {
  const direct = cleanText(result.biggestBlocker || "");
  if (direct) return direct;
  const flags = Array.isArray(result.flags) ? result.flags : [];
  const highFlag = flags.find((flagItem) => flagItem?.severity === "high") || flags[0];
  if (highFlag?.title || highFlag?.detail) return cleanText(`${highFlag.title || "Risk flag"}: ${highFlag.detail || "Check this before applying."}`);
  const missing = arrayOfText(result.missingRequirements || result.cvGaps || result.missingInformation, 1);
  if (missing[0]) return `Missing evidence or information: ${missing[0]}.`;
  const lowest = lowestScore(result.scores || {});
  if (lowest) return `${lowest.label} is the weakest signal in this scan.`;
  return "No single blocker stands out, but the application still needs tailored evidence.";
}

function improvementSuggestionsFromResult(result) {
  const direct = arrayOfText(result.howToImproveFit, 4);
  if (direct.length) return direct;
  const suggestions = [];
  const positioning = arrayOfText(result.cvPositioningBullets, 3);
  const gaps = arrayOfText(result.missingRequirements || result.cvGaps || result.weaknessesToAddress, 3);
  const questions = arrayOfText(result.questionsToAsk, 2);
  suggestions.push(...positioning);
  if (gaps.length) suggestions.push(`Add or highlight evidence for: ${gaps.slice(0, 2).join(", ")}.`);
  if (questions.length) suggestions.push(`Ask before applying: ${questions[0]}`);
  if (!suggestions.length) suggestions.push("Clarify the biggest unknown first, then decide whether the role deserves a tailored application.");
  return unique(suggestions).slice(0, 4);
}

function timeWorthinessFromVerdict(verdict) {
  return {
    apply: "Worth prioritising",
    maybe: "Worth checking first",
    skip: "Lower priority"
  }[verdict] || "Worth checking first";
}

function estimatedTimeSavedFromVerdict(verdict) {
  return {
    apply: {
      range: "0-15 minutes",
      minutesLow: 0,
      minutesHigh: 15,
      copy: "Time saved by confirming this is worth prioritising."
    },
    maybe: {
      range: "20-40 minutes",
      minutesLow: 20,
      minutesHigh: 40,
      copy: "Time saved by clarifying what to fix before you tailor."
    },
    skip: {
      range: "45-75 minutes",
      minutesLow: 45,
      minutesHigh: 75,
      copy: "Time saved if you deprioritise this application."
    }
  }[verdict] || {
    range: "20-40 minutes",
    minutesLow: 20,
    minutesHigh: 40,
    copy: "Time saved by clarifying what to fix before you tailor."
  };
}

function isConditionalApplyDecision(decision) {
  return /(?:apply only if|only apply if|apply if|worth applying if|maybe apply)/i.test(decision);
}

function isNegativeApplyDecision(decision) {
  if (/(?:not suitable|not a fit|not recommended|poor fit|low value)/i.test(decision)) return true;
  return /(?:do not|don't|not worth|should not|shouldn't|not recommended|avoid|skip|no)\s+(?:\w+\s+){0,4}apply/i.test(decision) ||
    /(?:do not|don't|should not|shouldn't)\s+(?:spend|waste|start)/i.test(decision);
}

function fallbackReasonsForVerdict(verdict) {
  return {
    apply: [
      "The fit signal is strong enough to justify prioritising this role.",
      "The visible listing quality looks clear enough to tailor against.",
      "No single blocker outweighs the likely value of applying."
    ],
    maybe: [
      "There is enough signal to investigate, but not enough for a blind long application.",
      "One blocker should be clarified before tailoring.",
      "A short recruiter question may save a full application."
    ],
    skip: [
      "The likely application effort is higher than the visible fit.",
      "The scan found fit, clarity, or risk signals that reduce application value.",
      "Only revisit this role if new information improves the case."
    ]
  }[verdict] || [
    "The role needs more evidence before it deserves a full application.",
    "Clarify the biggest unknown before spending time applying.",
    "Use this scan as a decision gate, not a generic match score."
  ];
}

function graduateFitBreakdownFromResult(result) {
  const scores = result.scores || {};
  const existing = Array.isArray(result.graduateFitBreakdown) ? result.graduateFitBreakdown : [];
  if (existing.length) {
    return existing.slice(0, 9).map((item) => ({
      label: cleanText(item.label),
      value: cleanText(item.value),
      detail: cleanText(item.detail || "")
    })).filter((item) => item.label && item.value);
  }
  return [
    fitCriterion("Experience fit", scoreLabel(scores.cvFit), "Does your profile show enough evidence for the stated requirements?"),
    fitCriterion("Degree / subject relevance", "Not specified", "Checks whether the listing names a subject, degree, or evidence route."),
    fitCriterion("Skills match", scoreLabel(scores.cvFit), "Visible skills and CV/profile evidence matched against the role."),
    fitCriterion("Seniority fit", scoreLabel(scores.cvFit), "Flags junior roles that read mid-level, or entry profiles facing senior expectations."),
    fitCriterion("Application effort", applicationEffortLabel(decisionVerdictFromResult(result)), "Whether this deserves a tailored application or a quick recruiter question first."),
    fitCriterion("Competitiveness", competitivenessLabel(scores, decisionVerdictFromResult(result)), "A practical read on how hard this may be for a student or graduate applicant."),
    fitCriterion("Location / right-to-work", scoreLabel(scores.commuteFlexibility), "Uses visible location, flexibility, visa, and right-to-work signals where present."),
    fitCriterion("Deadline urgency", "Not visible", "RoleCheck only marks this when the listing exposes a deadline signal."),
    fitCriterion("Transferable fit", transferableFitLabel(result), "Whether coursework, projects, placements, societies, or part-time experience can bridge gaps.")
  ];
}

function fitCriterion(label, value, detail) {
  return { label, value, detail };
}

function scoreLabel(value) {
  const score = Number(value);
  if (!Number.isFinite(score)) return "Unknown";
  if (score >= 75) return "Strong";
  if (score >= 50) return "Okay";
  return "Weak";
}

function applicationEffortLabel(verdict) {
  return {
    apply: "Worth prioritising",
    maybe: "Clarify first",
    skip: "Lower priority"
  }[verdict] || "Clarify first";
}

function competitivenessLabel(scores, verdict) {
  const blended = averageNumbers([scores.cvFit, scores.careerValue, scores.roleExpectationClarity]);
  if (verdict === "apply" && blended >= 70) return "Manageable";
  if (verdict === "skip" || blended < 50) return "High";
  return "Medium";
}

function transferableFitLabel(result) {
  if (arrayOfText(result.transferableStrengths, 1).length) return "Usable";
  if (arrayOfText(result.cvFitNotes?.matchedSkills || result.matchedStrengths, 1).length) return "Some evidence";
  return "Needs proof";
}

function lowestScore(scores) {
  const labels = {
    cvFit: "CV fit",
    salaryRealism: "Salary realism",
    contractClarity: "Contract clarity",
    scamRisk: "Safety",
    careerValue: "Career value",
    commuteFlexibility: "Location/flexibility",
    roleExpectationClarity: "Role clarity"
  };
  return Object.entries(labels)
    .map(([key, label]) => ({ key, label, value: Number(scores[key]) }))
    .filter((item) => Number.isFinite(item.value))
    .sort((a, b) => a.value - b.value)[0] || null;
}

function averageNumbers(values) {
  const cleanValues = values.map(Number).filter(Number.isFinite);
  if (!cleanValues.length) return 0;
  return cleanValues.reduce((sum, value) => sum + value, 0) / cleanValues.length;
}

function sanitizeScoreRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return {};
  return Object.fromEntries(
    Object.entries(record)
      .slice(0, 12)
      .map(([key, value]) => [cleanText(key).slice(0, 40), clampNumber(value, 0, 100, 50)])
      .filter(([key]) => Boolean(key))
  );
}

function decisionToVerdict(decision) {
  const cleanDecision = String(decision || "").trim().toLowerCase();
  if (cleanDecision === "yes" || cleanDecision === "apply" || cleanDecision === "strong_fit" || cleanDecision === "high_potential" || cleanDecision === "high potential") return "apply";
  if (cleanDecision === "no" || cleanDecision === "skip" || cleanDecision === "poor_fit" || cleanDecision === "low_potential" || cleanDecision === "low potential") return "skip";
  if (cleanDecision === "partial_fit" || cleanDecision === "needs_review" || cleanDecision === "needs review") return "maybe";
  return "maybe";
}

function verdictToDecision(verdict) {
  return {
    apply: "High Potential",
    maybe: "Needs Review",
    skip: "Low Potential",
    high_risk: "Low Potential"
  }[verdict] || "Needs Review";
}

function analysisShape(scanType = "full") {
  const shape = {
    decisionVerdict: "apply | maybe | skip",
    decisionLabel: "High Potential | Needs Review | Low Potential",
    verdictExplanation: "One short sentence explaining the decision.",
    recommendedNextStep: "One practical next action for the applicant.",
    overallVerdict: "apply | maybe | skip | high_risk",
    overallScore: 0,
    confidence: "low | medium | high",
    confidenceLevel: "High | Medium | Low",
    summary: "",
    scores: {
      cvFit: 0,
      salaryRealism: 0,
      contractClarity: 0,
      scamRisk: 0,
      careerValue: 0,
      commuteFlexibility: 0,
      roleExpectationClarity: 0
    },
    flags: [],
    topReasons: [],
    biggestBlocker: "",
    howToImproveFit: [],
    timeWorthiness: "Worth the time | Only worth it if you tailor properly | Probably not worth the time",
    estimatedTimeSaved: {
      range: "45-75 minutes",
      minutesLow: 45,
      minutesHigh: 75,
      copy: ""
    },
    graduateFitBreakdown: [
      { label: "Experience fit", value: "Strong | Okay | Weak", detail: "" },
      { label: "Degree / subject relevance", value: "Strong | Okay | Weak | Not specified", detail: "" },
      { label: "Skills match", value: "Strong | Okay | Weak", detail: "" },
      { label: "Seniority fit", value: "Strong | Okay | Weak", detail: "" },
      { label: "Application effort", value: "Worth tailoring | Clarify first | Avoid long form", detail: "" },
      { label: "Competitiveness", value: "Manageable | Medium | High", detail: "" },
      { label: "Location / right-to-work", value: "Strong | Okay | Weak | Check details", detail: "" },
      { label: "Deadline urgency", value: "Urgent | Soon | Not visible", detail: "" },
      { label: "Transferable fit", value: "Usable | Some evidence | Needs proof", detail: "" }
    ],
    positiveSignals: [],
    missingInformation: [],
    questionsToAsk: [],
    cvFitNotes: {
      matchedSkills: [],
      missingSkills: [],
      seniorityAssessment: "",
      applicationAdvice: ""
    },
    cvEvidence: [],
    missingRequirements: [],
    transferableStrengths: [],
    weaknessesToAddress: [],
    cvPositioningBullets: [],
    applicationAngle: "",
    shouldApply: {
      decision: "High Potential | Needs Review | Low Potential",
      reasoning: "",
      confidence: "low | medium | high"
    },
    deepDive: {
      expectationAudit: [],
      careerValueRead: [],
      riskReview: [],
      applicationStrategy: [],
      compensationRisks: [],
      interviewRisks: [],
      negotiationQuestions: [],
      effortWorthiness: "low | medium | high",
      decisionSummary: "High Potential | Needs Review | Low Potential",
      whatWouldChangeRecommendation: [],
      positioningStrategy: [],
      doNotEmphasise: [],
      granularScores: {}
    }
  };
  const normalizedScanType = normalizeScanType(scanType);
  if (normalizedScanType === "quick") {
    delete shape.cvEvidence;
    delete shape.missingRequirements;
    delete shape.transferableStrengths;
    delete shape.weaknessesToAddress;
    delete shape.cvPositioningBullets;
    delete shape.applicationAngle;
    delete shape.shouldApply;
    delete shape.deepDive;
  } else if (normalizedScanType === "full") {
    delete shape.deepDive;
  }
  return shape;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function safeErrorMessage(error, status) {
  if (SAFE_SERVER_ERROR_CODES.has(error.code)) return error.message;
  if (status === 413) return "This job page is too long to analyse. Try Quick scan or paste a shorter job description manually.";
  if (status >= 500) return "Analysis service error.";
  return error.message;
}

function createOpenAIError(code, message, providerStatus, providerErrorType, providerRequestId) {
  const error = new Error(message);
  error.statusCode = 502;
  error.code = code;
  error.category = analysisErrorCategory(code, 502, providerErrorType);
  if (Number.isInteger(providerStatus)) error.providerStatus = providerStatus;
  if (providerErrorType) error.providerErrorType = providerErrorType;
  if (providerRequestId) error.providerRequestId = providerRequestId;
  return error;
}

function classifyOpenAIStatus(status, providerErrorType = "") {
  if (status === 401 || status === 403) return "OPENAI_AUTH_FAILED";
  if (status === 404 || providerErrorType === "model_not_found") return "OPENAI_MODEL_NOT_FOUND";
  if (status === 429) return "OPENAI_RATE_LIMITED";
  if (status >= 500) return "OPENAI_PROVIDER_UNAVAILABLE";
  if (status >= 400) return "OPENAI_REQUEST_REJECTED";
  return "OPENAI_PROVIDER_ERROR";
}

function openAIStatusMessage(code, status) {
  return {
    OPENAI_AUTH_FAILED: "OpenAI rejected the server credentials or model access. Check OPENAI_API_KEY server-side.",
    OPENAI_MODEL_NOT_FOUND: "OpenAI could not find or access the configured OPENAI_MODEL.",
    OPENAI_RATE_LIMITED: "OpenAI rate-limited the backend request. Try again shortly.",
    OPENAI_REQUEST_REJECTED: "OpenAI rejected the backend analysis request. Check the configured model and scan request settings.",
    OPENAI_PROVIDER_UNAVAILABLE: "OpenAI returned a temporary provider error.",
    OPENAI_PROVIDER_ERROR: "OpenAI analysis failed before returning a usable response.",
    OPENAI_OUTPUT_TRUNCATED: "OpenAI reached the scan output limit before returning complete RoleCheck JSON."
  }[code] || `OpenAI request failed with provider status ${status}.`;
}

function timeoutUserMessage() {
  return "The scan took too long. Please try again with a shorter job description or CV.";
}

function analysisErrorCategory(code = "", status = 500, providerErrorType = "") {
  const cleanCode = String(code || "");
  const cleanProviderType = String(providerErrorType || "").toLowerCase();
  if (cleanCode === "PROFILE_REQUIRED") return "profile_required";
  if (status === 413 || cleanCode === "OPENAI_OUTPUT_TRUNCATED" || /context|length|max.*token|too_large|payload/.test(cleanProviderType)) return "payload_too_large";
  if (cleanCode === "AI_BACKEND_NOT_CONFIGURED" || cleanCode === "OPENAI_AUTH_FAILED") return "authentication/config";
  if (cleanCode === "OPENAI_RATE_LIMITED") return "rate_limit";
  if (cleanCode === "OPENAI_MODEL_NOT_FOUND") return "model_unavailable";
  if (cleanCode === "OPENAI_TIMEOUT") return "timeout";
  if (/content|safety|policy|moderation|blocked/.test(cleanProviderType)) return "safety_rejection";
  if (cleanCode === "OPENAI_REQUEST_REJECTED" || (status >= 400 && status < 500)) return "invalid_request";
  if (cleanCode.startsWith("OPENAI_")) return "unknown";
  return status >= 500 ? "unknown" : "invalid_request";
}

function logOpenAIAnalysisFailure(input = {}, error = {}) {
  if (!String(error?.code || "").startsWith("OPENAI_") && error?.code !== "AI_BACKEND_NOT_CONFIGURED") return;
  const diagnostic = {
    scanType: normalizeScanType(input.scanType),
    jobTextLength: String(input.jobDescription || "").length,
    cvTextLength: String(input.cvText || "").length,
    profilePresent: Boolean(input.jobFitProfile),
    model: openAIModelForScan(input.scanType),
    providerStatus: Number.isInteger(error.providerStatus) ? error.providerStatus : null,
    providerErrorType: error.providerErrorType || "",
    errorCode: error.code || "",
    errorCategory: error.category || analysisErrorCategory(error.code, error.statusCode, error.providerErrorType),
    providerRequestId: error.providerRequestId || ""
  };
  console.warn("RoleCheck OpenAI analysis failed", diagnostic);
}

function sanitizeProviderErrorType(value) {
  const cleanValue = String(value || "").trim();
  return /^[a-zA-Z0-9_.-]{1,80}$/.test(cleanValue) ? cleanValue : "";
}

function isAbortError(error) {
  return error?.name === "AbortError" || String(error?.message || "").toLowerCase().includes("aborted");
}

function openAITimeoutMs(scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  const envKey = {
    quick: "OPENAI_TIMEOUT_QUICK_MS",
    full: "OPENAI_TIMEOUT_FULL_MS",
    deep: "OPENAI_TIMEOUT_DEEP_MS"
  }[normalizedScanType];
  const tierDefault = DEFAULT_OPENAI_TIMEOUTS_BY_SCAN[normalizedScanType] || DEFAULT_OPENAI_TIMEOUT_MS;
  const configured = envNumber(process.env[envKey], envNumber(process.env.OPENAI_TIMEOUT_MS, tierDefault));
  return clampInteger(configured, MIN_OPENAI_TIMEOUT_MS, MAX_OPENAI_TIMEOUT_MS, tierDefault);
}

function openAIModelForScan(scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  const specificModel = {
    quick: process.env.OPENAI_MODEL_QUICK,
    full: process.env.OPENAI_MODEL_FULL,
    deep: process.env.OPENAI_MODEL_DEEP
  }[normalizedScanType];
  return String(specificModel || process.env.OPENAI_MODEL || "").trim();
}

function maxOutputTokensForScan(scanType = "full") {
  const normalizedScanType = normalizeScanType(scanType);
  const envKey = {
    quick: "OPENAI_MAX_OUTPUT_QUICK_TOKENS",
    full: "OPENAI_MAX_OUTPUT_FULL_TOKENS",
    deep: "OPENAI_MAX_OUTPUT_DEEP_TOKENS"
  }[normalizedScanType];
  const tierDefault = DEFAULT_MAX_OUTPUT_TOKENS_BY_SCAN[normalizedScanType] || DEFAULT_MAX_OUTPUT_TOKENS;
  const configured = envNumber(process.env[envKey], envNumber(process.env.OPENAI_MAX_OUTPUT_TOKENS, tierDefault));
  return clampInteger(configured, MIN_OPENAI_OUTPUT_TOKENS, MAX_OPENAI_OUTPUT_TOKENS, tierDefault);
}

function envNumber(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.round(numeric)));
}

function extractJsonCandidate(text) {
  const cleanTextValue = cleanText(text);
  const fenced = cleanTextValue.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) return fenced[1].trim();
  const balancedJson = extractBalancedJsonObject(cleanTextValue);
  if (balancedJson) return balancedJson;
  const firstBrace = cleanTextValue.indexOf("{");
  const lastBrace = cleanTextValue.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleanTextValue.slice(firstBrace, lastBrace + 1).trim();
  }
  return cleanTextValue;
}

function extractBalancedJsonObject(text) {
  const source = String(text || "");
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (start === -1) {
      if (char === "{") {
        start = index;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1).trim();
    }
  }

  return "";
}

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLECHECK_ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length && configured.includes(origin)) return origin;
  if (/^chrome-extension:\/\//.test(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return "";
}

function sanitizeRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return {};
  return Object.fromEntries(
    Object.entries(record)
      .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value) || Array.isArray(value))
      .map(([key, value]) => [key, Array.isArray(value) ? value.map(cleanText).filter(Boolean).slice(0, 30) : cleanText(value)])
  );
}

function cleanText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function arrayOfText(value, limit) {
  return Array.isArray(value) ? value.map(cleanText).filter(Boolean).slice(0, limit) : [];
}

function sentenceLimit(value, maxLength) {
  const text = cleanText(value);
  if (!maxLength || text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trim()}...`;
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function flag(severity, category, title, detail) {
  return { severity, category, title, detail };
}

module.exports = {
  handleAnalyzeJob,
  validateAnalysisPayload,
  buildPlaceholderAnalysis,
  normalizeAnalysisResult,
  setCorsHeaders
};
