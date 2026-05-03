const MAX_BODY_BYTES = 160_000;
const MAX_JOB_DESCRIPTION_CHARS = 30_000;
const MAX_CV_TEXT_CHARS = 45_000;
const ALLOWED_SCAN_TYPES = new Set(["quick", "full", "full_cv", "deep"]);
const {
  canRunScan,
  checkScanRateLimit,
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
    sendJson(res, 200, {
      ok: true,
      result,
      usage: usageAfterSuccessfulScan(allowance)
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    sendJson(res, status, {
      ok: false,
      error: error.code || (status === 401 ? "AUTHENTICATION_REQUIRED" : status >= 500 ? "ANALYSIS_SERVICE_ERROR" : "ANALYSIS_REQUEST_FAILED"),
      message: safeErrorMessage(error, status)
    });
  }
}

function scanBlockStatus(allowance) {
  if (allowance.reason === "SCAN_LIMIT_REACHED") return 402;
  if (allowance.reason === "EMAIL_CONFIRMATION_REQUIRED") return 403;
  if (allowance.reason === "SCAN_TYPE_NOT_ALLOWED") return 403;
  if (allowance.reason === "DEEP_SCAN_LIMIT_REACHED") return 403;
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

function scansRemaining(allowance) {
  if (allowance.creditsAllowed === null) return null;
  return Math.max(0, allowance.creditsRemaining);
}

async function analyzeJobServerSide(input) {
  assertOpenAIConfigured();

  try {
    return await callOpenAIForAnalysis(input);
  } catch {
    const error = new Error("AI provider failed.");
    error.statusCode = 502;
    throw error;
  }
}

function assertOpenAIConfigured() {
  if (process.env.ROLECHECK_USE_OPENAI !== "true") {
    const error = new Error("AI analysis is disabled on this backend. Set ROLECHECK_USE_OPENAI=true server-side before running scans.");
    error.statusCode = 503;
    error.code = "AI_BACKEND_NOT_CONFIGURED";
    throw error;
  }

  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) {
    const error = new Error("AI backend is not configured. Set OPENAI_API_KEY and OPENAI_MODEL server-side before running scans.");
    error.statusCode = 503;
    error.code = "AI_BACKEND_NOT_CONFIGURED";
    throw error;
  }
}

async function callOpenAIForAnalysis(input) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL,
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

    if (!response.ok) {
      const error = new Error("OpenAI request failed.");
      error.statusCode = 502;
      throw error;
    }

    const data = await response.json();
    const text = extractResponseText(data);
    const parsed = JSON.parse(text);
    return normalizeAnalysisResult(parsed, "openai");
  } finally {
    clearTimeout(timeout);
  }
}

function buildProviderPrompt(input) {
  return JSON.stringify({
    task: "Analyze this job posting for job quality and applicant fit.",
    scanType: input.scanType,
    jobDescription: input.jobDescription,
    cvText: input.cvText || "",
    jobMetadata: input.jobMetadata,
    preferences: input.preferences,
    requiredJsonShape: analysisShape()
  });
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
  if (!text) throw new Error("Empty model response.");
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
      pricing: {
        estimatedBackendCost: "placeholder",
        consumerCreditCharge: "10 credits",
        profitabilityNote: "Placeholder mode does not call a paid model."
      }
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
    positiveSignals: arrayOfText(safeResult.positiveSignals, 12),
    missingInformation: arrayOfText(safeResult.missingInformation, 12),
    questionsToAsk: arrayOfText(safeResult.questionsToAsk, 10),
    cvFitNotes: {
      matchedSkills: arrayOfText(safeResult.cvFitNotes?.matchedSkills, 10),
      missingSkills: arrayOfText(safeResult.cvFitNotes?.missingSkills, 10),
      seniorityAssessment: cleanText(safeResult.cvFitNotes?.seniorityAssessment || ""),
      applicationAdvice: cleanText(safeResult.cvFitNotes?.applicationAdvice || "")
    },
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
    deepDive: safeResult.deepDive || null,
    analysisSource: source
  };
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
    positiveSignals: [],
    missingInformation: [],
    questionsToAsk: [],
    cvFitNotes: {
      matchedSkills: [],
      missingSkills: [],
      seniorityAssessment: "",
      applicationAdvice: ""
    },
    deepDive: null
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function safeErrorMessage(error, status) {
  if (error.code === "AI_BACKEND_NOT_CONFIGURED") return error.message;
  if (status >= 500) return "Analysis service error.";
  return error.message;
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
