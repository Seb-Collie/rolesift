const crypto = require("node:crypto");
const { getSupabasePublicConfig } = require("./supabase-auth");

const MAX_BODY_BYTES = 160_000;
const MAX_JOB_DESCRIPTION_CHARS = 30_000;
const MAX_CV_TEXT_CHARS = 45_000;
const MAX_CACHE_TEXT_CHARS = 500;
const SCAN_CACHE_DAYS = 30;
const DEFAULT_OPENAI_TIMEOUT_MS = 8_000;
const MIN_OPENAI_TIMEOUT_MS = 3_000;
const MAX_OPENAI_TIMEOUT_MS = 25_000;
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
  "OPENAI_INVALID_JSON"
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
      message: safeErrorMessage(error, status)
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
  const timeout = setTimeout(() => controller.abort(), openAITimeoutMs());

  try {
    const response = await sendOpenAIRequest(input, controller.signal);

    if (!response.ok) {
      throw await openAIHttpError(response);
    }

    const data = await readOpenAIJson(response);
    const text = extractResponseText(data);
    const parsed = parseModelJson(text);
    return normalizeAnalysisResult(parsed, "openai");
  } finally {
    clearTimeout(timeout);
  }
}

async function sendOpenAIRequest(input, signal) {
  try {
    return await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal,
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: openAIModelForScan(input.scanType),
        max_output_tokens: maxOutputTokensForScan(input.scanType),
        input: [
          {
            role: "system",
            content: "You are RoleCheck. Return strict JSON only. Do not include markdown. Do not log or repeat sensitive personal data unnecessarily."
          },
          {
            role: "user",
            content: buildProviderPrompt(input)
          }
        ]
      })
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIError("OPENAI_TIMEOUT", "OpenAI analysis timed out before a usable response was returned.");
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
  return createOpenAIError(code, openAIStatusMessage(code, response.status), response.status, providerErrorType);
}

async function readOpenAIJson(response) {
  try {
    return await response.json();
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIError("OPENAI_TIMEOUT", "OpenAI analysis timed out before a usable response was returned.");
    }
    throw createOpenAIError("OPENAI_BAD_RESPONSE", "OpenAI returned a response the backend could not parse.");
  }
}

function parseModelJson(text) {
  const candidate = extractJsonCandidate(text);
  try {
    return JSON.parse(candidate);
  } catch {
    throw createOpenAIError("OPENAI_INVALID_JSON", "OpenAI returned analysis text that was not valid RoleCheck JSON.");
  }
}

function buildProviderPrompt(input) {
  return JSON.stringify({
    task: "Analyze this job posting for job quality and applicant fit.",
    scanType: input.scanType,
    tierInstructions: scanTierInstructions(input.scanType),
    jobDescription: input.jobDescription,
    cvText: input.cvText || "",
    jobMetadata: input.jobMetadata,
    preferences: input.preferences,
    requiredJsonShape: analysisShape()
  });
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
      "Risk areas to explicitly consider where evidence exists: vague role scope, unrealistic requirements, salary ambiguity, unpaid task/interview risk, seniority mismatch, scam/contact risk, contract ambiguity, visa/location ambiguity.",
      "Be detailed but compact. Prefer sharp bullets over paragraphs."
    ];
  }
  return [
    "Full + CV scan purpose: apply/not-apply decision using the user's CV/profile text.",
    "Add CV-to-role match analysis, missing requirements versus CV evidence, transferable strengths, gaps to address, CV positioning bullets, tailored application angle, 5 recruiter/interview questions, decision reasoning, and confidence.",
    "Do not produce the full Deep risk report unless scanType is deep."
  ];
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
  const cvText = cleanText(body.cv_text ?? body.cvText ?? body.profile?.cvText ?? "");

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

  return {
    scanType,
    scanCreditCost: getScanCreditCost(scanType),
    jobDescription,
    cvText,
    jobMetadata: sanitizeRecord(body.jobMetadata || {}),
    preferences: sanitizeRecord(body.preferences || {})
  };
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
    : input.cvText
      ? sha256(normalizeFingerprintText(input.cvText))
      : "no_cv";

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
  const hasCv = Boolean(input.cvText);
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
      seniorityAssessment: hasCv ? "CV fit is estimated from provided profile text." : "CV fit is provisional because no CV text was supplied.",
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
    confidence: oneOf(safeResult.confidence, ["low", "medium", "high"], "low"),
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
    topReasons: arrayOfText(safeResult.topReasons, 5),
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
    decision: cleanText(source.decision || fallbackDecision || "Maybe"),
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
  if (cleanDecision === "yes" || cleanDecision === "apply") return "apply";
  if (cleanDecision === "no" || cleanDecision === "skip") return "skip";
  return "maybe";
}

function verdictToDecision(verdict) {
  return {
    apply: "Apply",
    maybe: "Maybe",
    skip: "Skip",
    high_risk: "Skip"
  }[verdict] || "Maybe";
}

function analysisShape() {
  return {
    overallVerdict: "apply | maybe | skip | high_risk",
    overallScore: 0,
    confidence: "low | medium | high",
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
      decision: "Apply | Maybe | Skip",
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
      decisionSummary: "Apply now | Apply only if X | Skip",
      whatWouldChangeRecommendation: [],
      positioningStrategy: [],
      doNotEmphasise: [],
      granularScores: {}
    }
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function safeErrorMessage(error, status) {
  if (SAFE_SERVER_ERROR_CODES.has(error.code)) return error.message;
  if (status >= 500) return "Analysis service error.";
  return error.message;
}

function createOpenAIError(code, message, providerStatus, providerErrorType) {
  const error = new Error(message);
  error.statusCode = 502;
  error.code = code;
  if (Number.isInteger(providerStatus)) error.providerStatus = providerStatus;
  if (providerErrorType) error.providerErrorType = providerErrorType;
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
    OPENAI_REQUEST_REJECTED: "OpenAI rejected the backend analysis request.",
    OPENAI_PROVIDER_UNAVAILABLE: "OpenAI returned a temporary provider error.",
    OPENAI_PROVIDER_ERROR: "OpenAI analysis failed before returning a usable response."
  }[code] || `OpenAI request failed with provider status ${status}.`;
}

function sanitizeProviderErrorType(value) {
  const cleanValue = String(value || "").trim();
  return /^[a-zA-Z0-9_.-]{1,80}$/.test(cleanValue) ? cleanValue : "";
}

function isAbortError(error) {
  return error?.name === "AbortError" || String(error?.message || "").toLowerCase().includes("aborted");
}

function openAITimeoutMs() {
  const configured = Number(process.env.OPENAI_TIMEOUT_MS || DEFAULT_OPENAI_TIMEOUT_MS);
  if (!Number.isFinite(configured)) return DEFAULT_OPENAI_TIMEOUT_MS;
  return Math.max(MIN_OPENAI_TIMEOUT_MS, Math.min(MAX_OPENAI_TIMEOUT_MS, Math.round(configured)));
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
  return {
    quick: 700,
    full: 1300,
    deep: 2100
  }[normalizeScanType(scanType)] || 1300;
}

function extractJsonCandidate(text) {
  const cleanTextValue = cleanText(text);
  const fenced = cleanTextValue.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = cleanTextValue.indexOf("{");
  const lastBrace = cleanTextValue.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleanTextValue.slice(firstBrace, lastBrace + 1).trim();
  }
  return cleanTextValue;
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
