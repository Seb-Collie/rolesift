const {
  MAX_EXTRACTION_INPUT_CHARS,
  assessJobFitProfileQuality,
  cleanProfileArray,
  profileCompleteness,
  sanitizeJobFitProfile,
  validateProfileAgainstEvidence
} = require("./job-fit-profile-utils");

const DEFAULT_PROFILE_AI_TIMEOUT_MS = 30_000;
const MIN_PROFILE_AI_TIMEOUT_MS = 3_000;
const MAX_PROFILE_AI_TIMEOUT_MS = 55_000;
const DEFAULT_PROFILE_AI_MAX_OUTPUT_TOKENS = 1_800;
const MIN_PROFILE_AI_OUTPUT_TOKENS = 500;
const MAX_PROFILE_AI_OUTPUT_TOKENS = 4_000;

async function extractJobFitProfileWithAI(cvText = "", options = {}) {
  assertProfileAIConfigured();

  const inputText = String(cvText || "").trim().slice(0, MAX_EXTRACTION_INPUT_CHARS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), profileAITimeoutMs());
  const startedAt = Date.now();

  try {
    let parsed;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await sendOpenAIProfileRequest(inputText, controller.signal, { ...options, compactRetry: attempt > 0 });
      if (!response.ok) throw await openAIProfileHttpError(response);
      try {
        const data = await readOpenAIProfileJson(response);
        ensureOpenAIProfileResponseComplete(data);
        parsed = parseProfileJson(extractOpenAIProfileText(data));
        break;
      } catch (error) {
        const recoverable = ["OPENAI_PROFILE_OUTPUT_TRUNCATED", "OPENAI_PROFILE_INVALID_JSON"].includes(error.code);
        if (!recoverable || attempt > 0 || controller.signal.aborted || profileAITimeoutMs() - (Date.now() - startedAt) < 3_000) throw error;
      }
    }
    const profile = sanitizeProfileExtraction(parsed, inputText, options);
    const quality = assessJobFitProfileQuality(profile, {
      candidateName: candidateNameHint(inputText),
      extractedTextLength: inputText.length
    });
    const warnings = cleanProfileArray([
      ...(profile.extraction_warnings || []),
      ...(quality.warnings || [])
    ]);
    profile.extraction_warnings = warnings;

    return {
      profile,
      warnings,
      quality,
      engine: "openai",
      diagnostics: {
        modelResponseParseSuccess: true
      }
    };
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIProfileError("OPENAI_PROFILE_TIMEOUT", profileTimeoutMessage());
    }
    if (error.code || error.statusCode) throw error;
    throw createOpenAIProfileError("OPENAI_PROFILE_BAD_RESPONSE", "OpenAI profile extraction failed before returning a usable response.");
  } finally {
    clearTimeout(timeout);
  }
}

function shouldUseProfileAI() {
  return String(process.env.ROLESIFT_USE_OPENAI_PROFILE || process.env["ROLE" + "CHECK_USE_OPENAI_PROFILE"] || "").trim().toLowerCase() === "true";
}

function profileAIAvailable() {
  return Boolean(process.env.OPENAI_API_KEY && openAIProfileModel());
}

function assertProfileAIConfigured() {
  if (!shouldUseProfileAI() || !profileAIAvailable()) {
    const error = new Error("AI profile extraction is not configured on this backend.");
    error.statusCode = 503;
    error.code = "AI_PROFILE_BACKEND_NOT_CONFIGURED";
    error.exposeMessage = true;
    throw error;
  }
}

async function sendOpenAIProfileRequest(cvText, signal, options = {}) {
  try {
    const model = openAIProfileModel();
    const textConfig = {
      format: jobFitProfileResponseFormat()
    };
    const requestBody = {
      model,
      store: false,
      max_output_tokens: profileAIMaxOutputTokens(),
      text: textConfig,
      input: [
        {
          role: "system",
          content: [
            "You are RoleSift's server-side CV/profile extraction engine.",
            "Return one complete valid JSON object only. Do not include markdown, code fences, comments, or prose outside JSON.",
            "Extract only job-fit-relevant information for student, graduate, internship, entry-level, and early-career job matching.",
            "Do not repeat or preserve unnecessary sensitive personal data."
          ].join(" ")
        },
        {
          role: "user",
          content: buildProfileExtractionPrompt(cvText, options)
        }
      ]
    };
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
      throw createOpenAIProfileError("OPENAI_PROFILE_TIMEOUT", profileTimeoutMessage());
    }
    throw createOpenAIProfileError("OPENAI_PROFILE_PROVIDER_UNAVAILABLE", "OpenAI profile extraction could not be reached from the backend.");
  }
}

function buildProfileExtractionPrompt(cvText, options = {}) {
  const extractionQuality = safeExtractionQualityForPrompt(options.extractionQuality);
  return JSON.stringify({
    task: "Extract a structured RoleSift JobFitProfile from the submitted CV/profile text.",
    extractionQuality,
    privacyRules: [
      "Exclude passport numbers, National Insurance numbers, full home addresses, phone numbers, email addresses, banking details, medical information, disability information, ethnicity, religion, political opinions, trade union membership, references, and anything else not needed for job-fit scanning.",
      "Never store or repeat raw CV paragraphs. Summarise career-relevant evidence only."
    ],
    extractionRules: [
      "Extract only information explicitly supported by the CV/profile text.",
      "Use exactly the fields in the supplied JSON schema. Return compact JSON with no trailing whitespace. Do not repeat a fact across several arrays.",
      "Read every section for skills and technical tools: preserve named technologies and duration from projects, coursework and work history even when they are not listed under a Skills heading. Preserve key facts before generic teamwork or communication descriptions.",
      "Keep each summary to a short factual phrase. Put up to 6 items in each evidence array and up to 12 distinct skills/tools. Keep warnings and missing context to at most 3 short items each.",
      options.compactRetry ? "The previous response was incomplete. Complete every schema field, use concise phrases, emit no formatting whitespace, and finish the JSON object within the output limit." : "Finish the JSON object within the output limit.",
      "Extract CV facts only: education, degree/subject, graduation year, experience, projects, skills, tools clearly present, certifications, leadership, seniority, missing CV evidence, and extraction warnings.",
      "Do not infer career preferences, target industries, target locations, right-to-work status, availability, salary expectations, or preferred work style. Those preferences are collected from the user in a separate step, so leave them out of the extracted CV facts even if the CV hints at them.",
      "Only extract fields that are directly evidenced in the submitted text. Do not use account data, file names, previous conversations, or common student-profile assumptions.",
      "Never infer exact degrees, degree subjects, institutions, employers, job titles, certifications, dates, locations, or work authorisation unless directly supported by the text.",
      "Preserve exact academic qualification labels where visible. If the text says MSc Management, set education_level to MSc and degree_subject to MSc Management or Management as directly shown; do not collapse it to only Master's.",
      "If the text says BSc Economics, set education_level to BSc and degree_subject to BSc Economics or Economics as directly shown. Do not add BSc Economics unless the submitted text explicitly says it.",
      "If only a broad phrase such as Master's degree is visible, a broad education_level such as Master's is acceptable.",
      "If a graduation year or date is visible in the same education area, put it in graduation_year and do not add missing_cv_context such as unclear graduation year.",
      "If education details are missing or ambiguous, leave the field empty or unknown and add the missing item to missing_cv_context.",
      "Never put the candidate's name into degree_subject.",
      "Never put a candidate name into skills or tools_platforms.",
      "Never invent missing degrees, roles, skills, locations, employers, work authorisation, or certifications.",
      "Preserve qualification status in every mention: studying for, planned, not yet passed, failed, expired, or revoked must never become an unqualified claim of holding that credential. Do not turn team participation into leadership.",
      "Use empty strings, empty arrays, or 'unknown' where information is not available.",
      "Preserve uncertainty: if something is implied but not explicit, put it in missing_cv_context or extraction_warnings rather than as a confirmed profile field.",
      "Keep skills as useful skill phrases, not individual letters.",
      "Keep tools_platforms as software/tools/platforms only.",
      "Put universities/degrees into education fields.",
      "Put work history into experience_summary and commercial_experience where relevant.",
      "Put academic/coursework/portfolio/dissertation evidence into project_experience.",
      "Use leadership_examples only for explicit leadership, mentoring, management or responsibility. General team participation belongs in project_experience, not leadership_examples.",
      "Do not output target roles, target industries, target locations, right-to-work summaries, role preferences, work-style preferences, availability, or salary expectations as CV facts.",
      "Add missing_cv_context for important missing CV evidence such as unclear education, graduation year not visible, skills evidence, or work/project evidence gaps. Do not mark graduation year missing if graduation_year is populated.",
      "Add extraction_warnings if the input looked messy, incomplete, low-quality, or appeared to include sensitive details that should be excluded.",
      extractionQuality.status === "partial"
        ? "The backend marked the source CV text as partial. Be extra conservative: leave any unsupported exact field empty, avoid exact education/employer/location claims unless plainly present, and add extraction_warnings for uncertainty."
        : "If the source text is incomplete or ambiguous, preserve uncertainty instead of guessing."
    ],
    cvProfileText: cvText
  });
}

function safeExtractionQualityForPrompt(quality = {}) {
  const safeQuality = quality && typeof quality === "object" ? quality : {};
  return {
    status: ["good", "partial", "failed"].includes(String(safeQuality.status || "")) ? String(safeQuality.status) : "unknown",
    qualityScore: Number.isFinite(Number(safeQuality.qualityScore)) ? Number(safeQuality.qualityScore) : null,
    wordCount: Number.isFinite(Number(safeQuality.wordCount)) ? Number(safeQuality.wordCount) : null,
    sectionHintsFound: Array.isArray(safeQuality.sectionHintsFound)
      ? safeQuality.sectionHintsFound.map((item) => String(item).slice(0, 40)).slice(0, 12)
      : [],
    warnings: Array.isArray(safeQuality.warnings)
      ? safeQuality.warnings.map((item) => String(item).slice(0, 160)).slice(0, 6)
      : []
  };
}

function jobFitProfileResponseFormat() {
  return {
    type: "json_schema",
    name: "rolesift_job_fit_profile",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "education_level",
        "degree_subject",
        "graduation_year",
        "education_summary",
        "experience_summary",
        "skills",
        "tools_platforms",
        "leadership_examples",
        "commercial_experience",
        "project_experience",
        "certifications",
        "seniority_level",
        "profile_completeness",
        "missing_cv_context",
        "extraction_warnings"
      ],
      properties: {
        education_level: { type: "string" },
        degree_subject: { type: "string" },
        graduation_year: { type: "string" },
        education_summary: profileStringArraySchema(),
        experience_summary: profileStringArraySchema(),
        skills: profileStringArraySchema(),
        tools_platforms: profileStringArraySchema(),
        leadership_examples: profileStringArraySchema(),
        commercial_experience: profileStringArraySchema(),
        project_experience: profileStringArraySchema(),
        certifications: profileStringArraySchema(),
        seniority_level: {
          type: "string",
          enum: ["student", "recent_graduate", "entry_level", "experienced", "unknown"]
        },
        profile_completeness: {
          type: "string",
          enum: ["low", "medium", "high"]
        },
        missing_cv_context: profileStringArraySchema(),
        extraction_warnings: profileStringArraySchema()
      }
    }
  };
}

function profileStringArraySchema() {
  return {
    type: "array",
    items: { type: "string" }
  };
}

async function openAIProfileHttpError(response) {
  const data = await response.json().catch(() => null);
  const providerErrorType = sanitizeProviderErrorType(
    data?.error?.code ||
    data?.error?.type ||
    data?.type ||
    ""
  );
  const code = classifyOpenAIProfileStatus(response.status, providerErrorType);
  return createOpenAIProfileError(code, openAIProfileStatusMessage(code), response.status, providerErrorType);
}

async function readOpenAIProfileJson(response) {
  try {
    return await response.json();
  } catch (error) {
    if (isAbortError(error)) {
      throw createOpenAIProfileError("OPENAI_PROFILE_TIMEOUT", profileTimeoutMessage());
    }
    throw createOpenAIProfileError("OPENAI_PROFILE_BAD_RESPONSE", "OpenAI returned a profile extraction response the backend could not parse.");
  }
}

function ensureOpenAIProfileResponseComplete(data) {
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
    throw createOpenAIProfileError(
      "OPENAI_PROFILE_OUTPUT_TRUNCATED",
      "OpenAI reached the profile extraction output limit before returning complete RoleSift JSON."
    );
  }
}

function extractOpenAIProfileText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string") parts.push(content.text);
    }
  }
  const text = parts.join("\n").trim();
  if (!text) {
    throw createOpenAIProfileError("OPENAI_PROFILE_EMPTY_RESPONSE", "OpenAI returned an empty profile extraction response.");
  }
  return text;
}

function parseProfileJson(text) {
  const candidate = extractJsonCandidate(text);
  try {
    return JSON.parse(candidate);
  } catch {
    throw createOpenAIProfileError("OPENAI_PROFILE_INVALID_JSON", "OpenAI returned profile extraction text that was not valid RoleSift JSON.");
  }
}

function extractJsonCandidate(text) {
  const cleanText = String(text || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const first = cleanText.indexOf("{");
  const last = cleanText.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) {
    throw createOpenAIProfileError("OPENAI_PROFILE_INVALID_JSON", "OpenAI returned profile extraction text that was not valid RoleSift JSON.");
  }
  return cleanText.slice(first, last + 1);
}

function sanitizeProfileExtraction(parsed, cvText, options = {}) {
  const source = parsed?.profile && typeof parsed.profile === "object" ? parsed.profile : parsed;
  const profile = sanitizeJobFitProfile(source);
  const candidateName = candidateNameHint(cvText);
  const warnings = cleanProfileArray([
    ...(source?.extraction_warnings || []),
    ...(parsed?.extraction_warnings || []),
    ...(profile.extraction_warnings || [])
  ]);
  if (resemblesCandidateName(profile.degree_subject, candidateName)) {
    profile.degree_subject = "";
    warnings.push("Degree/subject looked like the candidate name and was left blank. Please add the actual degree subject if relevant.");
  }
  profile.extraction_warnings = cleanProfileArray(warnings);
  const evidenceChecked = validateProfileAgainstEvidence(profile, cvText, options.extractionQuality || {});
  evidenceChecked.profile_completeness = profileCompleteness(evidenceChecked);
  return evidenceChecked;
}

function candidateNameHint(text = "") {
  const lines = String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.slice(0, 8).find((line) => {
    if (line.length > 70) return false;
    if (/(university|college|school|degree|bsc|ba|msc|ma|mba|phd|experience|skills|education|profile|summary|curriculum|vitae|cv)/i.test(line)) return false;
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 4) return false;
    return words.every((word) => /^[A-Z][A-Za-z'’-]{1,}$/.test(word));
  }) || "";
}

function resemblesCandidateName(value = "", candidateName = "") {
  const cleanValue = cleanComparable(value);
  const cleanCandidate = cleanComparable(candidateName);
  return Boolean(cleanValue && cleanCandidate && (cleanValue === cleanCandidate || cleanValue.includes(cleanCandidate)));
}

function cleanComparable(value = "") {
  return String(value).toLowerCase().replace(/[^a-z]/g, " ").replace(/\s+/g, " ").trim();
}

function classifyOpenAIProfileStatus(status, providerErrorType = "") {
  if (status === 401 || status === 403) return "OPENAI_PROFILE_AUTH_FAILED";
  if (status === 404 || providerErrorType === "model_not_found") return "OPENAI_PROFILE_MODEL_NOT_FOUND";
  if (status === 429) return "OPENAI_PROFILE_RATE_LIMITED";
  if (status >= 500) return "OPENAI_PROFILE_PROVIDER_UNAVAILABLE";
  if (status >= 400) return "OPENAI_PROFILE_REQUEST_REJECTED";
  return "OPENAI_PROFILE_BAD_RESPONSE";
}

function openAIProfileStatusMessage(code) {
  return {
    AI_PROFILE_BACKEND_NOT_CONFIGURED: "AI profile extraction is not configured on this backend.",
    OPENAI_PROFILE_TIMEOUT: profileTimeoutMessage(),
    OPENAI_PROFILE_AUTH_FAILED: "OpenAI rejected the server credentials or profile extraction model access.",
    OPENAI_PROFILE_MODEL_NOT_FOUND: "OpenAI could not find or access the configured profile extraction model.",
    OPENAI_PROFILE_RATE_LIMITED: "OpenAI rate-limited the profile extraction request. Try again shortly.",
    OPENAI_PROFILE_REQUEST_REJECTED: "OpenAI rejected the profile extraction request. Check OPENAI_PROFILE_MODEL and remove unsupported profile extraction tuning env vars.",
    OPENAI_PROFILE_PROVIDER_UNAVAILABLE: "OpenAI profile extraction is temporarily unavailable.",
    OPENAI_PROFILE_BAD_RESPONSE: "OpenAI profile extraction failed before returning a usable response.",
    OPENAI_PROFILE_EMPTY_RESPONSE: "OpenAI returned an empty profile extraction response.",
    OPENAI_PROFILE_INVALID_JSON: "OpenAI returned profile extraction text that was not valid RoleSift JSON.",
    OPENAI_PROFILE_OUTPUT_TRUNCATED: "OpenAI reached the profile extraction output limit before returning complete RoleSift JSON."
  }[code] || "OpenAI profile extraction failed.";
}

function createOpenAIProfileError(code, message, providerStatus, providerErrorType) {
  const error = new Error(message);
  error.statusCode = code === "AI_PROFILE_BACKEND_NOT_CONFIGURED" ? 503 : 502;
  error.code = code;
  error.exposeMessage = true;
  if (Number.isInteger(providerStatus)) error.providerStatus = providerStatus;
  if (providerErrorType) error.providerErrorType = providerErrorType;
  return error;
}

function openAIProfileModel() {
  return String(process.env.OPENAI_PROFILE_MODEL || process.env.OPENAI_MODEL || "").trim();
}

function profileAITimeoutMs() {
  const configured = envNumber(
    process.env.OPENAI_PROFILE_TIMEOUT_MS,
    envNumber(process.env.OPENAI_TIMEOUT_MS, DEFAULT_PROFILE_AI_TIMEOUT_MS)
  );
  return clampInteger(configured, MIN_PROFILE_AI_TIMEOUT_MS, MAX_PROFILE_AI_TIMEOUT_MS, DEFAULT_PROFILE_AI_TIMEOUT_MS);
}

function profileAIMaxOutputTokens() {
  const configured = envNumber(
    process.env.OPENAI_PROFILE_MAX_OUTPUT_TOKENS,
    envNumber(process.env.OPENAI_MAX_OUTPUT_TOKENS, DEFAULT_PROFILE_AI_MAX_OUTPUT_TOKENS)
  );
  return clampInteger(configured, MIN_PROFILE_AI_OUTPUT_TOKENS, MAX_PROFILE_AI_OUTPUT_TOKENS, DEFAULT_PROFILE_AI_MAX_OUTPUT_TOKENS);
}

function sanitizeProviderErrorType(value) {
  const cleanValue = String(value || "").trim();
  return /^[a-zA-Z0-9_.-]{1,80}$/.test(cleanValue) ? cleanValue : "";
}

function profileTimeoutMessage() {
  return "Profile extraction took too long. Please try again with a shorter CV/profile summary.";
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

function isAbortError(error) {
  return error?.name === "AbortError" || String(error?.message || "").toLowerCase().includes("aborted");
}

module.exports = {
  extractJobFitProfileWithAI,
  profileAIAvailable,
  shouldUseProfileAI
};
