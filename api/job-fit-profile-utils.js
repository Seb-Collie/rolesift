const MAX_PROFILE_ARRAY_ITEMS = 20;
const MAX_PROFILE_TEXT_CHARS = 800;
const MAX_PROFILE_JSON_CHARS = 24_000;
const MAX_EXTRACTION_INPUT_CHARS = 45_000;

const SKILL_KEYWORDS = [
  "javascript", "typescript", "python", "java", "sql", "excel", "power bi", "tableau", "react",
  "node", "figma", "analytics", "data analysis", "research", "marketing", "seo", "crm", "salesforce",
  "communication", "presentation", "leadership", "customer service", "project management", "copywriting",
  "financial modelling", "accounting", "statistics", "stata", "spss", "market research", "social media",
  "content creation", "campaign management", "data visualisation", "public speaking", "teamwork"
];

const TOOL_KEYWORDS = [
  "excel", "power bi", "tableau", "salesforce", "hubspot", "figma", "jira", "notion", "miro", "google analytics",
  "python", "sql", "github", "git", "adobe", "canva", "wordpress", "rstudio", "google sheets",
  "microsoft office", "microsoft word", "microsoft powerpoint"
];

const INDUSTRY_KEYWORDS = [
  "finance", "consulting", "marketing", "media", "technology", "software", "data", "analytics", "sales",
  "operations", "retail", "healthcare", "education", "law", "public sector", "sustainability"
];

function extractJobFitProfile(rawText = "") {
  const text = cleanText(rawText).slice(0, MAX_EXTRACTION_INPUT_CHARS);
  const lower = text.toLowerCase();
  const lines = normaliseCvLines(text);
  const candidateName = candidateNameFromLines(lines);
  const warnings = sensitiveWarnings(text);
  const education = educationFromLines(lines, candidateName);
  const profile = sanitizeJobFitProfile({
    education_level: education.education_level || educationLevelFromText(lower),
    degree_subject: education.degree_subject,
    graduation_year: graduationYearFromText(text),
    education_summary: cleanProfileArray([education.education_line]),
    experience_summary: experienceSummaryFromLines(lines),
    skills: skillsFromText(lines, lower),
    tools_platforms: toolsFromText(lines, lower),
    leadership_examples: selectedLines(lines, /(captain|president|leader|led |managed|mentor|society|committee|team lead|club|student union|volunteer)/i, 5),
    commercial_experience: selectedLines(lines, /(sales|customer|client|revenue|commercial|campaign|marketing|business development|retail|brand|crm)/i, 5),
    project_experience: selectedLines(lines, /(project|dissertation|portfolio|built|created|developed|analysis|research|case study)/i, 6),
    certifications: selectedLines(lines, /(certificate|certification|certified|qualification|award|course)/i, 5),
    seniority_level: seniorityFromText(lower, education),
    missing_cv_context: missingCvContextFromProfile({ lower, education }),
    profile_completeness: "medium"
  });
  removeSingleLetterOnlyArrays(profile);
  profile.profile_completeness = profileCompleteness(profile);
  const quality = assessJobFitProfileQuality(profile, {
    candidateName,
    extractedTextLength: text.length
  });
  return {
    profile,
    warnings: Array.from(new Set([...warnings, ...quality.warnings])),
    quality
  };
}

function sanitizeJobFitProfile(input = {}) {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const rawCvFacts = raw.cv_facts && typeof raw.cv_facts === "object" && !Array.isArray(raw.cv_facts) ? raw.cv_facts : {};
  const rawPreferences = raw.job_preferences && typeof raw.job_preferences === "object" && !Array.isArray(raw.job_preferences) ? raw.job_preferences : {};
  const cvFacts = sanitizeCvFacts({ ...raw, ...rawCvFacts });
  const jobPreferences = sanitizeJobPreferences({ ...raw, ...rawPreferences });
  const profile = {
    ...cvFacts,
    target_roles: jobPreferences.target_roles,
    target_industries: jobPreferences.target_industries,
    target_locations: jobPreferences.target_locations,
    work_authorisation_summary: jobPreferences.work_authorisation_summary,
    role_preferences: {
      ...jobPreferences.role_preferences,
      remote: Boolean(jobPreferences.preferred_work_style.remote),
      hybrid: Boolean(jobPreferences.preferred_work_style.hybrid),
      onsite: Boolean(jobPreferences.preferred_work_style.onsite)
    },
    job_preferences: jobPreferences,
    cv_facts: cvFacts,
    source: cleanProfileText(raw.source || "mixed"),
    profile_status: cleanProfileText(raw.profile_status || profileStatus(cvFacts, jobPreferences)),
    preferences_completeness: preferencesCompleteness(jobPreferences),
    created_at: cleanProfileText(raw.created_at),
    updated_at: cleanProfileText(raw.updated_at)
  };
  profile.profile_completeness = profileCompleteness(profile);
  assertProfileSize(profile);
  return profile;
}

function sanitizeCvFacts(input = {}) {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const facts = {
    education_level: cleanProfileText(raw.education_level),
    degree_subject: cleanProfileText(raw.degree_subject),
    graduation_year: graduationYear(raw.graduation_year),
    education_summary: cleanProfileArray(raw.education_summary),
    experience_summary: cleanProfileArray(raw.experience_summary),
    skills: cleanProfileArray(raw.skills, { allowSingleLetter: ["R", "C"] }),
    tools_platforms: cleanProfileArray(raw.tools_platforms, { allowSingleLetter: ["R", "C"] }),
    leadership_examples: cleanProfileArray(raw.leadership_examples),
    commercial_experience: cleanProfileArray(raw.commercial_experience),
    project_experience: cleanProfileArray(raw.project_experience),
    certifications: cleanProfileArray(raw.certifications),
    seniority_level: oneOf(raw.seniority_level, ["student", "recent_graduate", "entry_level", "experienced", "unknown"], "unknown"),
    profile_completeness: oneOf(raw.profile_completeness, ["low", "medium", "high"], "medium"),
    missing_cv_context: cleanProfileArray(raw.missing_cv_context || raw.missing_context),
    missing_context: cleanProfileArray(raw.missing_cv_context || raw.missing_context),
    extraction_warnings: cleanProfileArray(raw.extraction_warnings),
    unsupported_fields_removed: cleanProfileArray(raw.unsupported_fields_removed),
    field_confidence: sanitizeFieldConfidence(raw.field_confidence)
  };
  facts.profile_completeness = profileCompleteness(facts);
  return facts;
}

function sanitizeJobPreferences(input = {}) {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const rawStyle = raw.preferred_work_style && typeof raw.preferred_work_style === "object" && !Array.isArray(raw.preferred_work_style)
    ? raw.preferred_work_style
    : {};
  const rawRoles = raw.role_preferences && typeof raw.role_preferences === "object" && !Array.isArray(raw.role_preferences)
    ? raw.role_preferences
    : {};
  return {
    target_roles: cleanProfileArray(raw.target_roles),
    target_industries: cleanProfileArray(raw.target_industries),
    target_locations: cleanProfileArray(raw.target_locations),
    work_authorisation_summary: cleanProfileText(raw.work_authorisation_summary),
    preferred_work_style: {
      remote: Boolean(rawStyle.remote ?? raw.remote),
      hybrid: Boolean(rawStyle.hybrid ?? raw.hybrid),
      onsite: Boolean(rawStyle.onsite ?? raw.onsite)
    },
    role_preferences: {
      graduate_scheme: Boolean(rawRoles.graduate_scheme ?? raw.graduate_scheme),
      internship: Boolean(rawRoles.internship ?? raw.internship),
      entry_level: Boolean(rawRoles.entry_level ?? raw.entry_level),
      placement: Boolean(rawRoles.placement ?? raw.placement)
    },
    availability: cleanProfileText(raw.availability),
    salary_expectation: cleanProfileText(raw.salary_expectation || raw.target_salary),
    additional_preferences: cleanProfileText(raw.additional_preferences || raw.career_goals || raw.dealbreakers)
  };
}

function assertNoRawCvFields(input = {}) {
  const rawFieldNames = ["cv_text", "cvText", "raw_cv", "rawCv", "rawCvText", "plainCvText", "cv_file", "cvFile"];
  for (const fieldName of rawFieldNames) {
    if (Object.prototype.hasOwnProperty.call(input, fieldName) && input[fieldName]) {
      const error = new Error("Raw CV text or files cannot be saved to this endpoint.");
      error.statusCode = 400;
      error.code = "RAW_CV_NOT_ALLOWED";
      throw error;
    }
  }
}

function profileSummaryForPrompt(profile = {}) {
  const safe = sanitizeJobFitProfile(profile);
  return {
    cv_facts: safe.cv_facts,
    job_preferences: safe.job_preferences,
    education_level: safe.education_level,
    degree_subject: safe.degree_subject,
    graduation_year: safe.graduation_year,
    education_summary: safe.education_summary,
    target_roles: safe.target_roles,
    target_industries: safe.target_industries,
    target_locations: safe.target_locations,
    work_authorisation_summary: safe.work_authorisation_summary,
    experience_summary: safe.experience_summary,
    skills: safe.skills,
    tools_platforms: safe.tools_platforms,
    leadership_examples: safe.leadership_examples,
    commercial_experience: safe.commercial_experience,
    project_experience: safe.project_experience,
    certifications: safe.certifications,
    role_preferences: safe.role_preferences,
    seniority_level: safe.seniority_level,
    profile_completeness: safe.profile_completeness,
    missing_cv_context: safe.missing_cv_context,
    missing_context: safe.missing_context,
    extraction_warnings: safe.extraction_warnings,
    unsupported_fields_removed: safe.unsupported_fields_removed,
    field_confidence: safe.field_confidence,
    preferences_completeness: safe.preferences_completeness,
    profile_status: safe.profile_status
  };
}

function cleanProfileText(value) {
  return redactSensitiveText(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_PROFILE_TEXT_CHARS);
}

function cleanProfileArray(value, options = {}) {
  const values = Array.isArray(value) ? value : String(value ?? "").split(/[,;\n]/);
  const allowSingleLetter = new Set((options.allowSingleLetter || []).map((item) => String(item).toUpperCase()));
  const result = [];
  const seen = new Set();
  for (const item of values
    .map(cleanProfileText)
    .map(normaliseProfileArrayItem)
    .filter((item) => isMeaningfulProfileArrayItem(item, allowSingleLetter))) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result.slice(0, MAX_PROFILE_ARRAY_ITEMS);
}

function normaliseProfileArrayItem(value) {
  const text = cleanProfileText(value)
    .replace(/^[•\-–—*]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (/^r$/i.test(text)) return "R";
  if (/^c$/i.test(text)) return "C";
  return text;
}

function isMeaningfulProfileArrayItem(item, allowSingleLetter = new Set()) {
  if (!item) return false;
  if (item.length === 1) return allowSingleLetter.has(item.toUpperCase());
  if (/^[^\w]+$/.test(item)) return false;
  if (/[A-Za-z0-9+/=_-]{80,}/.test(item.replace(/\s/g, ""))) return false;
  return true;
}

function sanitizeRolePreferences(value = {}) {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    graduate_scheme: Boolean(raw.graduate_scheme),
    internship: Boolean(raw.internship),
    entry_level: Boolean(raw.entry_level),
    remote: Boolean(raw.remote),
    hybrid: Boolean(raw.hybrid),
    onsite: Boolean(raw.onsite)
  };
}

function sanitizeFieldConfidence(value = {}) {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const allowed = new Set(["low", "medium", "high"]);
  const result = {};
  for (const [key, confidence] of Object.entries(raw)) {
    const cleanKey = String(key || "").replace(/[^\w.-]/g, "").slice(0, 80);
    const cleanConfidence = String(confidence || "").trim().toLowerCase();
    if (cleanKey && allowed.has(cleanConfidence)) result[cleanKey] = cleanConfidence;
  }
  return result;
}

function graduationYear(value) {
  if (value === undefined || value === null || value === "") return "";
  const text = String(value).trim();
  const match = text.match(/\b(20[0-4]\d)\b/);
  return match ? match[1] : text.slice(0, 20);
}

function assertProfileSize(profile) {
  const serialized = JSON.stringify(profile);
  if (serialized.length > MAX_PROFILE_JSON_CHARS) {
    const error = new Error("Extracted profile is too large to save.");
    error.statusCode = 413;
    error.code = "PROFILE_TOO_LARGE";
    throw error;
  }
}

function cleanText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function redactSensitiveText(value) {
  return String(value ?? "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "")
    .replace(/\b(?:\+?44\s?|0)(?:\d[\s-]?){9,11}\b/g, "")
    .replace(/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\