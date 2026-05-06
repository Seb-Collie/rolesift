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
        result: normalizeAnalysisResult(cachedScan.result_json, cachedScan.result_json?.analysisSource || "cache", input),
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
    return normalizeAnalysisResult(parsed, "openai", input);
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
    graduateFitBreakdownRules: promptInput.scanType === "quick" ? [] : graduateFitBreakdownRules(),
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
      "Quick Check purpose: fast triage only.",
      "Answer only: verdict, one-line summary, top 2 signals, biggest blocker, suggested next action, /100 score, and confidence.",
      "Do not include graduateFitBreakdown, screening_risks, cv_emphasis, recruiter questions, CV tailoring, competitiveness analysis, or application_strategy.",
      "Use visible job information only. Do not require or refer to saved CV/profile evidence."
    ];
  }
  if (scanType === "deep") {
    return [
      "Application Strategy purpose: premium application strategy and risk report in one model call.",
      "Include everything in Profile Match, then add a strategic application_strategy object with label, title, summary, time investment, steps, and useful recruiter questions.",
      "Use jobFitProfile.cv_facts as structured CV evidence and jobFitProfile.job_preferences as user-stated preferences when present. Do not require or repeat raw CV text.",
      "Risk areas to explicitly consider where evidence exists: vague role scope, unrealistic requirements, salary ambiguity, unpaid task/interview risk, seniority mismatch, scam/contact risk, contract ambiguity, visa/location ambiguity.",
      "Include likely screening risks that could cause the candidate to be deprioritised, but frame them as risks rather than certain rejection.",
      "Include CV emphasis points that tell the user what existing evidence to bring forward for this role. Do not generate a cover letter.",
      "Be detailed but compact. Prefer sharp bullets over paragraphs.",
      "Graduate Fit Breakdown cards must compare the saved profile against the job. Do not define the factor.",
      "Use the deepDive fields for premium detail. Do not duplicate the same point across multiple arrays."
    ];
  }
  return [
    "Profile Match purpose: apply/not-apply decision using the user's structured CV/profile evidence.",
    "Add CV-to-role match analysis, missing requirements versus CV evidence, transferable strengths, gaps to address, likely screening risks, CV emphasis points, tailored application angle, decision reasoning, and confidence.",
    "If jobFitProfile is present, use cv_facts as the source of education/experience/skills truth and job_preferences as the source of target roles, locations, work style, and right-to-work preferences. Do not ask for raw CV text.",
    "If job preferences are missing, continue using CV facts but say that adding preferences would make the scan more accurate.",
    "Include 2-4 likely screening risks and 3-5 CV emphasis points. Each must be specific to this profile and job.",
    "Graduate Fit Breakdown cards must compare the saved profile against the job. Do not define the factor.",
    "Do not produce application_strategy or the full Deep risk report unless scanType is deep."
  ];
}

function graduateFitBreakdownRules() {
  return [
    "For every graduateFitBreakdown item, compare this specific applicant profile with this specific job listing.",
    "Do not define the factor. The card body must answer: how does this user compare to this job on this factor?",
    "Each summary/detail should mention at least one profile-side signal and one job-side signal where available.",
    "Use phrases like 'Your profile shows ... while the role asks for ...' or 'The listing expects ... but your profile only evidences ...'.",
    "If evidence is missing, say 'not visible' or 'not evidenced' rather than inventing details.",
    "Do not invent degrees, exact skills, employers, years of experience, work authorisation, location, deadline, salary, or application process details.",
    "If the deadline is not visible in the listing, say deadline not visible.",
    "If location or right-to-work is missing from the profile, say that it is missing.",
    "Keep each summary/detail to 1-2 short sentences.",
    "Bad example: 'Visible skills and CV/profile evidence matched against the role.'",
    "Good example: 'Your profile shows Excel, retail sales, and university projects, while the role asks for SQL, Python, and 1+ year analytics experience.'"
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
      listLimits: "topReasons max 2; flags max 2; positiveSignals max 2; missingInformation max 1; howToImproveFit max 1; questionsToAsk must be empty."
    };
  }
  if (normalizedScanType === "deep") {
    return {
      ...baseRules,
      listLimits: "topReasons max 3; screening_risks max 4; cv_emphasis max 5; application_strategy steps max 5; application_strategy recruiter_questions max 3; howToImproveFit max 4; flags max 5; positiveSignals max 4; missingInformation max 4; questionsToAsk max 5; CV arrays max 3 each; every deepDive array max 2 short items; granularScores max 6 numeric keys.",
      hardCap: "The complete JSON must fit comfortably under the output token limit. Prioritize specific useful bullets over exhaustive coverage."
    };
  }
  return {
    ...baseRules,
    listLimits: "topReasons max 3; screening_risks max 4; cv_emphasis max 5; howToImproveFit max 4; flags max 4; positiveSignals max 3; missingInformation max 3; questionsToAsk max 5; CV arrays max 3 each."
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
  const screeningRisks = input.scanType === "quick" ? [] : [
    !hasCv ? {
      risk: "Limited saved profile evidence",
      why_it_matters: "The scan cannot compare specific CV facts with the role until a structured profile is available.",
      severity: "medium",
      evidence: { profile: "No structured profile visible", job: "Role requirements need profile comparison" }
    } : null,
    !hasSalary ? {
      risk: "Salary is not visible",
      why_it_matters: "Hidden salary can make it harder to judge whether the application effort is worthwhile.",
      severity: "medium",
      evidence: { profile: "", job: "No clear salary range detected" }
    } : null,
    hasSuspiciousSignals ? {
      risk: "Application route needs verification",
      why_it_matters: "Suspicious contact or payment signals should be resolved before sharing personal details.",
      severity: "high",
      evidence: { profile: "", job: "Risk indicators detected in listing text" }
    } : null
  ].filter(Boolean);
  const cvEmphasis = input.scanType === "quick" ? [] : [
    hasCv ? {
      point: "Lead with the strongest matched profile evidence",
      reason: "The role should be assessed against proof already present in your structured profile, not generic claims.",
      source: "both"
    } : {
      point: "Complete your structured profile before relying on CV-specific guidance",
      reason: "Profile-aware tailoring needs saved education, experience, skills, and preferences.",
      source: "profile"
    },
    hasClearRole ? {
      point: "Mirror the clearest responsibility language from the job",
      reason: "The listing gives enough role scope to align your examples with likely first-90-day needs.",
      source: "job"
    } : null
  ].filter(Boolean);
  const applicationStrategy = input.scanType === "deep" ? {
    strategy_label: hasSuspiciousSignals ? "clarify_first" : overallVerdict === "apply" ? "light_tailor" : overallVerdict === "skip" ? "deprioritise" : "clarify_first",
    strategy_title: hasSuspiciousSignals ? "Verify the route before investing time" : overallVerdict === "apply" ? "Lightly tailor around matched evidence" : overallVerdict === "skip" ? "Deprioritise unless the blocker changes" : "Clarify the missing details first",
    summary: hasSuspiciousSignals ? "Resolve the risk signals before sharing personal details or spending time on a tailored application." : "Use the scan as a strategy guide, then tailor only around evidence you can honestly support.",
    recommended_time_investment: overallVerdict === "apply" ? "30-45 minutes if the role remains aligned." : "10-15 minutes to clarify first; invest more only if the answer improves.",
    steps: [
      "Check the missing salary, contract, seniority, or application-route details before tailoring heavily.",
      "If applying, lead with evidence that maps directly to the most visible job requirements.",
      "Stop if the employer cannot confirm salary, contract type, or official application route."
    ],
    recruiter_questions: unique(questionsToAsk).slice(0, 3)
  } : null;

  return normalizeAnalysisResult({
    overallVerdict,
    overallScore: average,
    confidence: "low",
    summary: "Placeholder backend analysis returned safely. W