const crypto = require("node:crypto");
const { qualificationStatus, qualificationContexts } = require("./qualification-evidence");

const MAX_PROFILE_ARRAY_ITEMS = 20;
const MAX_PROFILE_TEXT_CHARS = 800;
const MAX_START_DATE_NOTES_CHARS = 500;
const MAX_PROFILE_JSON_CHARS = 24_000;
const MAX_EXTRACTION_INPUT_CHARS = 45_000;
const COMPACT_PROFILE_SUMMARY_VERSION = "rolesift-compact-profile-summary-v1";
const MAX_SUMMARY_ARRAY_ITEMS = 8;
const MAX_SUMMARY_TEXT_CHARS = 420;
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
    graduation_year: education.graduation_year || graduationYearFromText(text),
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
  profile.profile_summary = sanitizeCompactProfileSummary(raw.profile_summary || raw.profileSummary || raw.compact_profile_summary || null);
  profile.profile_summary_version = cleanProfileText(raw.profile_summary_version || raw.profileSummaryVersion);
  profile.profile_summary_source_hash = cleanProfileText(raw.profile_summary_source_hash || raw.profileSummarySourceHash);
  profile.profile_summary_updated_at = cleanProfileText(raw.profile_summary_updated_at || raw.profileSummaryUpdatedAt);
  profile.profile_summary_source_updated_at = cleanProfileText(raw.profile_summary_source_updated_at || raw.profileSummarySourceUpdatedAt);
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
  facts.missing_cv_context = removeResolvedGraduationContext(facts.missing_cv_context, facts.graduation_year);
  facts.missing_context = facts.missing_cv_context;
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
  const startDatePreferences = sanitizeStartDatePreferences(raw);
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
    availability: cleanProfileText(raw.availability || startDatePreferenceSummary(startDatePreferences)),
    ...startDatePreferences,
    salary_expectation: cleanProfileText(raw.salary_expectation || raw.target_salary),
    additional_preferences: cleanProfileText(raw.additional_preferences || raw.career_goals || raw.dealbreakers)
  };
}

function sanitizeStartDatePreferences(raw = {}) {
  const nested = raw.start_date_preferences && typeof raw.start_date_preferences === "object" && !Array.isArray(raw.start_date_preferences)
    ? raw.start_date_preferences
    : {};
  return {
    start_availability_type: cleanProfileEnum(
      raw.start_availability_type ?? raw.startAvailabilityType ?? nested.availability_type ?? nested.start_availability_type,
      START_AVAILABILITY_TYPES
    ),
    earliest_start_date: cleanProfileDate(
      raw.earliest_start_date ?? raw.earliestStartDate ?? nested.earliest_start_date
    ),
    preferred_start_window: cleanProfileEnum(
      raw.preferred_start_window ?? raw.preferredStartWindow ?? nested.preferred_start_window,
      START_WINDOWS
    ),
    graduation_or_course_end_date: cleanProfileDate(
      raw.graduation_or_course_end_date ?? raw.graduationOrCourseEndDate ?? nested.graduation_or_course_end_date
    ),
    start_date_notes: cleanProfileText(raw.start_date_notes ?? raw.startDateNotes ?? nested.notes).slice(0, MAX_START_DATE_NOTES_CHARS)
  };
}

function assertNoRawCvFields(input = {}) {
  const rawFieldNames = ["cv_text", "cvText", "raw_cv", "rawCv", "raw_cv_text", "rawCvText", "plain_cv_text", "plainCvText", "cv_file", "cvFile"];
  for (const fieldName of rawFieldNames) {
    if (Object.prototype.hasOwnProperty.call(input, fieldName) && input[fieldName]) {
      const error = new Error("Raw CV text or files cannot be saved to this endpoint.");
      error.statusCode = 400;
      error.code = "RAW_CV_NOT_ALLOWED";
      throw error;
    }
  }
}

function buildCompactProfileSummary(profile = {}) {
  const safe = sanitizeJobFitProfile(profile);
  const facts = safe.cv_facts || {};
  const preferences = safe.job_preferences || {};
  const workStyle = preferences.preferred_work_style || {};
  const rolePreferences = preferences.role_preferences || {};
  return sanitizeCompactProfileSummary({
    version: COMPACT_PROFILE_SUMMARY_VERSION,
    educationBackground: compactText([
      facts.education_level,
      facts.degree_subject,
      facts.graduation_year ? `graduation ${facts.graduation_year}` : "",
      ...summaryArray(facts.education_summary, 3)
    ].filter(Boolean).join("; ")),
    seniorityLevel: compactText(facts.seniority_level || safe.seniority_level || "unknown"),
    targetRoles: summaryArray(preferences.target_roles || safe.target_roles),
    targetIndustries: summaryArray(preferences.target_industries || safe.target_industries),
    targetLocations: summaryArray(preferences.target_locations || safe.target_locations),
    workPreferences: {
      remote: Boolean(workStyle.remote || safe.role_preferences?.remote),
      hybrid: Boolean(workStyle.hybrid || safe.role_preferences?.hybrid),
      onsite: Boolean(workStyle.onsite || safe.role_preferences?.onsite),
      roleTypes: summaryArray(roleTypeLabels(rolePreferences)),
      rightToWork: compactText(preferences.work_authorisation_summary || safe.work_authorisation_summary),
      startDate: compactText(startDatePreferenceSummary(preferences)),
      salaryExpectation: compactText(preferences.salary_expectation)
    },
    startDatePreferences: startDatePreferencesForPrompt(preferences),
    keyExperience: summaryArray([
      ...(facts.experience_summary || []),
      ...(facts.commercial_experience || []),
      ...(facts.project_experience || [])
    ], 7),
    projectsCoursework: summaryArray(facts.project_experience, 5),
    skillsTools: summaryArray([...(facts.skills || []), ...(facts.tools_platforms || [])], 14),
    leadershipCommunity: summaryArray([...(facts.leadership_examples || []), ...(facts.certifications || [])], 6),
    strongestEvidence: summaryArray([
      ...(facts.experience_summary || []),
      ...(facts.project_experience || []),
      ...(facts.leadership_examples || []),
      ...(facts.commercial_experience || []),
      ...(facts.certifications || [])
    ], 8),
    knownGaps: summaryArray(facts.missing_cv_context || facts.missing_context, 6),
    userConstraints: summaryArray([
      preferences.additional_preferences,
      preferences.availability,
      preferences.work_authorisation_summary,
      preferences.start_date_notes
    ].filter(Boolean), 5),
    profileCompleteness: compactText(safe.profile_completeness),
    preferencesCompleteness: compactText(safe.preferences_completeness),
    profileStatus: compactText(safe.profile_status),
    source: "structured_job_fit_profile"
  });
}

function profileSummaryForPrompt(profile = {}, options = {}) {
  const safe = sanitizeJobFitProfile(profile);
  const summary = storedSummaryIsFresh(safe)
    ? sanitizeCompactProfileSummary(safe.profile_summary)
    : buildCompactProfileSummary(safe);
  const scanType = cleanProfileText(options.scanType || "").toLowerCase();
  if (scanType === "full" || scanType === "full_cv" || scanType === "deep") {
    return {
      ...summary,
      evidenceDetails: {
        educationSummary: summaryArray(safe.education_summary, scanType === "deep" ? 6 : 4),
        experienceEvidence: summaryArray(safe.experience_summary, scanType === "deep" ? 8 : 5),
        projectEvidence: summaryArray(safe.project_experience, scanType === "deep" ? 7 : 4),
        commercialEvidence: summaryArray(safe.commercial_experience, scanType === "deep" ? 7 : 4),
        leadershipEvidence: summaryArray(safe.leadership_examples, scanType === "deep" ? 6 : 3),
        certifications: summaryArray(safe.certifications, scanType === "deep" ? 6 : 3),
        extractionCaveats: summaryArray(safe.extraction_warnings, 4)
      }
    };
  }
  return summary;
}

function attachCompactProfileSummary(profile = {}, options = {}) {
  const safe = sanitizeJobFitProfile(profile);
  const generatedAt = cleanProfileText(options.generatedAt) || new Date().toISOString();
  const sourceUpdatedAt = cleanProfileText(options.sourceUpdatedAt || safe.updated_at) || generatedAt;
  return {
    ...safe,
    profile_summary: buildCompactProfileSummary(safe),
    profile_summary_version: COMPACT_PROFILE_SUMMARY_VERSION,
    profile_summary_source_hash: profileSummarySourceHash(safe),
    profile_summary_updated_at: generatedAt,
    profile_summary_source_updated_at: sourceUpdatedAt
  };
}

function profileSummarySourceHash(profile = {}) {
  const safe = sanitizeJobFitProfile(profile);
  const source = {
    education_level: safe.education_level,
    degree_subject: safe.degree_subject,
    graduation_year: safe.graduation_year,
    education_summary: safe.education_summary,
    experience_summary: safe.experience_summary,
    skills: safe.skills,
    tools_platforms: safe.tools_platforms,
    leadership_examples: safe.leadership_examples,
    commercial_experience: safe.commercial_experience,
    project_experience: safe.project_experience,
    certifications: safe.certifications,
    seniority_level: safe.seniority_level,
    profile_completeness: safe.profile_completeness,
    missing_cv_context: safe.missing_cv_context,
    missing_context: safe.missing_context,
    target_roles: safe.target_roles,
    target_industries: safe.target_industries,
    target_locations: safe.target_locations,
    work_authorisation_summary: safe.work_authorisation_summary,
    role_preferences: safe.role_preferences,
    job_preferences: safe.job_preferences,
    preferences_completeness: safe.preferences_completeness,
    profile_status: safe.profile_status
  };
  return crypto.createHash("sha256").update(JSON.stringify(source)).digest("hex");
}

function storedSummaryIsFresh(profile = {}) {
  const summary = sanitizeCompactProfileSummary(profile.profile_summary);
  return Boolean(
    summary &&
    profile.profile_summary_version === COMPACT_PROFILE_SUMMARY_VERSION &&
    profile.profile_summary_source_hash &&
    profile.profile_summary_source_hash === profileSummarySourceHash(profile)
  );
}

function sanitizeCompactProfileSummary(value = null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const workPreferences = value.workPreferences && typeof value.workPreferences === "object" && !Array.isArray(value.workPreferences)
    ? value.workPreferences
    : {};
  const evidenceDetails = value.evidenceDetails && typeof value.evidenceDetails === "object" && !Array.isArray(value.evidenceDetails)
    ? value.evidenceDetails
    : null;
  const summary = {
    version: compactText(value.version || COMPACT_PROFILE_SUMMARY_VERSION),
    educationBackground: compactText(value.educationBackground),
    seniorityLevel: compactText(value.seniorityLevel),
    targetRoles: summaryArray(value.targetRoles),
    targetIndustries: summaryArray(value.targetIndustries),
    targetLocations: summaryArray(value.targetLocations),
    workPreferences: {
      remote: Boolean(workPreferences.remote),
      hybrid: Boolean(workPreferences.hybrid),
      onsite: Boolean(workPreferences.onsite),
      roleTypes: summaryArray(workPreferences.roleTypes),
      rightToWork: compactText(workPreferences.rightToWork),
      startDate: compactText(workPreferences.startDate),
      salaryExpectation: compactText(workPreferences.salaryExpectation)
    },
    startDatePreferences: sanitizePromptStartDatePreferences(value.startDatePreferences),
    keyExperience: summaryArray(value.keyExperience),
    projectsCoursework: summaryArray(value.projectsCoursework),
    skillsTools: summaryArray(value.skillsTools, 14),
    leadershipCommunity: summaryArray(value.leadershipCommunity),
    strongestEvidence: summaryArray(value.strongestEvidence),
    knownGaps: summaryArray(value.knownGaps),
    userConstraints: summaryArray(value.userConstraints),
    profileCompleteness: compactText(value.profileCompleteness),
    preferencesCompleteness: compactText(value.preferencesCompleteness),
    profileStatus: compactText(value.profileStatus),
    source: compactText(value.source || "structured_job_fit_profile")
  };
  if (evidenceDetails) {
    summary.evidenceDetails = {
      educationSummary: summaryArray(evidenceDetails.educationSummary, 6),
      experienceEvidence: summaryArray(evidenceDetails.experienceEvidence, 8),
      projectEvidence: summaryArray(evidenceDetails.projectEvidence, 7),
      commercialEvidence: summaryArray(evidenceDetails.commercialEvidence, 7),
      leadershipEvidence: summaryArray(evidenceDetails.leadershipEvidence, 6),
      certifications: summaryArray(evidenceDetails.certifications, 6),
      extractionCaveats: summaryArray(evidenceDetails.extractionCaveats, 4)
    };
  }
  const hasContent = [
    summary.educationBackground,
    summary.seniorityLevel && summary.seniorityLevel !== "unknown",
    summary.targetRoles.length,
    summary.keyExperience.length,
    summary.skillsTools.length,
    summary.strongestEvidence.length
  ].some(Boolean);
  return hasContent ? summary : null;
}

function roleTypeLabels(rolePreferences = {}) {
  const labels = [];
  if (rolePreferences.graduate_scheme) labels.push("Graduate schemes");
  if (rolePreferences.entry_level) labels.push("Entry-level roles");
  if (rolePreferences.internship) labels.push("Internships");
  if (rolePreferences.placement) labels.push("Placements");
  return labels;
}

function sanitizePromptStartDatePreferences(value = {}) {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const result = {
    availabilityType: compactText(raw.availabilityType || raw.start_availability_type || "not_provided") || "not_provided",
    earliestAvailableStartDate: compactText(raw.earliestAvailableStartDate || raw.earliest_start_date || "not_provided") || "not_provided",
    preferredStartWindow: compactText(raw.preferredStartWindow || raw.preferred_start_window || "not_provided") || "not_provided",
    graduationOrCourseEndDate: compactText(raw.graduationOrCourseEndDate || raw.graduation_or_course_end_date || "not_provided") || "not_provided"
  };
  const notes = compactText(raw.notes || raw.start_date_notes || "");
  if (notes) result.notes = notes.slice(0, MAX_START_DATE_NOTES_CHARS);
  return result;
}

function summaryArray(value = [], limit = MAX_SUMMARY_ARRAY_ITEMS) {
  return cleanProfileArray(value)
    .map(compactText)
    .filter(Boolean)
    .slice(0, limit);
}

function compactText(value = "") {
  return cleanProfileText(value).slice(0, MAX_SUMMARY_TEXT_CHARS);
}

function startDatePreferencesForPrompt(preferences = {}) {
  const safe = sanitizeStartDatePreferences(preferences);
  const result = {
    availabilityType: safe.start_availability_type || "not_provided",
    earliestAvailableStartDate: safe.earliest_start_date || "not_provided",
    preferredStartWindow: safe.preferred_start_window || "not_provided",
    graduationOrCourseEndDate: safe.graduation_or_course_end_date || "not_provided"
  };
  if (safe.start_date_notes) result.notes = safe.start_date_notes;
  return result;
}

function startDatePreferenceSummary(preferences = {}) {
  const type = preferences.start_availability_type || "";
  const labels = {
    available_immediately: "Available immediately",
    specific_date: preferences.earliest_start_date ? `Available from ${preferences.earliest_start_date}` : "Available from a specific date",
    after_graduation: preferences.graduation_or_course_end_date ? `Available after graduation/course end on ${preferences.graduation_or_course_end_date}` : "Available after graduation",
    flexible: "Flexible start date",
    not_sure: "Not sure yet"
  };
  return labels[type] || "";
}

function cleanProfileText(value) {
  return redactSensitiveText(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_PROFILE_TEXT_CHARS);
}

function cleanProfileEnum(value, allowedValues) {
  const text = cleanProfileText(value).toLowerCase();
  return allowedValues.has(text) ? text : "";
}

function cleanProfileDate(value) {
  const text = cleanProfileText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return "";
  return text;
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
  if (/^[^\p{L}\p{N}]+$/u.test(item)) return false;
  // Inspect actual tokens, not concatenated prose. Joining ordinary words
  // previously discarded valid experience sentences longer than 80 characters.
  if (/[A-Za-z0-9+/=_-]{80,}/.test(item) || /[A-Za-z0-9+/=_-]{40,}\s+[A-Za-z0-9+/=_-]{40,}/.test(item)) return false;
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
    .replace(/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi, "")
    .replace(/\b(passport|national insurance|ni number|bank account|sort code|date of birth|dob|medical|disability|ethnicity|religion|trade union)\b[^,\n;.]*/gi, "")
    .replace(/\b\d{1,4}\s+[A-Za-z][A-Za-z\s]{3,}\s+(road|street|avenue|lane|drive|close|way|court|place|gardens)\b[^,\n;.]*/gi, "");
}

function sensitiveWarnings(text) {
  const warnings = [];
  if (/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/i.test(text)) {
    warnings.push("Some sensitive details were detected and excluded, including possible National Insurance information.");
  }
  if (/\b(passport|driving licence|driver licence|bank account|sort code|medical|disability|ethnicity|religion|trade union)\b/i.test(text)) {
    warnings.push("Sensitive personal details were detected and excluded from the saved job-fit profile.");
  }
  return Array.from(new Set(warnings));
}

function normaliseCvLines(text) {
  return String(text || "")
    .split(/\n+/)
    .map((line) => cleanText(line).replace(/^[•\-–—*]\s*/, ""))
    .filter((line) => line && !isContactOnlyLine(line))
    .slice(0, 260);
}

function isContactOnlyLine(line) {
  return /^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(line) ||
    /^(?:\+?44\s?|0)(?:\d[\s-]?){9,11}$/.test(line) ||
    /^https?:\/\//i.test(line) ||
    /^linkedin\.com\//i.test(line);
}

function candidateNameFromLines(lines) {
  const candidate = lines.slice(0, 8).find((line) => {
    if (line.length > 60) return false;
    if (/(university|college|school|degree|bsc|ba|msc|ma|mba|phd|experience|skills|education|profile|summary|curriculum|vitae|cv)/i.test(line)) return false;
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 4) return false;
    return words.every((word) => /^[A-Z][A-Za-z'’-]{1,}$/.test(word));
  });
  return cleanProfileText(candidate || "");
}

function educationFromLines(lines, candidateName = "") {
  const degreeLine = lines.find((line) => /\b(bsc|ba|beng|llb|msc|ma|mba|phd|bachelor|master'?s?|degree)\b/i.test(line));
  const universityLine = lines.find((line) => /\b(university|college|school)\b/i.test(line));
  const sourceLine = degreeLine || "";
  const degreeSubject = degreeSubjectFromLine(sourceLine, candidateName);
  const educationText = `${degreeLine || ""} ${universityLine || ""}`;
  return {
    education_level: educationLevelFromText(educationText),
    degree_subject: degreeSubject,
    graduation_year: graduationYearFromText(educationText),
    education_line: degreeLine || universityLine || ""
  };
}

function educationLevelFromText(value = "") {
  const lower = String(value || "").toLowerCase();
  if (/\b(ph\.?d|doctorate)\b/.test(lower)) return "PhD";
  if (/\bmba\b/.test(lower)) return "MBA";
  if (/\b(m\.?sc|master of science)\b/.test(lower)) return "MSc";
  if (/\b(m\.?a|master of arts)\b/.test(lower)) return "MA";
  if (/\b(b\.?sc|bachelor of science)\b/.test(lower)) return "BSc";
  if (/\b(b\.?a|bachelor of arts)\b/.test(lower)) return "BA";
  if (/\bbeng\b|\bb\.?eng\b|bachelor of engineering/.test(lower)) return "BEng";
  if (/\bllb\b|\bl\.?l\.?b\b|bachelor of laws/.test(lower)) return "LLB";
  if (/\b(masters?|postgraduate)\b/.test(lower)) return "Master's";
  if (/\b(bachelor|undergraduate|degree)\b/.test(lower)) return "Bachelor's degree";
  if (/\b(a levels?|college|sixth form)\b/.test(lower)) return "School or college";
  return "";
}

function degreeSubjectFromLine(line = "", candidateName = "") {
  const degreeOnlyLine = String(line || "")
    .replace(/\b20[0-4]\d\b/g, " ")
    .replace(/[,;|–—-]\s*(?:university|college|school)\b.*$/i, " ")
    .replace(/\b(?:at|from)\s+[^,\n]*(?:university|college|school)\b.*$/i, " ");
  const cleanLine = cleanProfileText(degreeOnlyLine
    .replace(/\b(university|college|school|of|the)\b/ig, " ")
    .replace(/\s{2,}/g, " "));
  if (!cleanLine || resemblesCandidateName(cleanLine, candidateName)) return "";
  const degreeMatch = cleanLine.match(/\b((?:BSc|BA|BEng|LLB|MSc|MA|MBA|PhD|Bachelor(?:'s)?|Master(?:'s)?)(?:\s*\([^)]*\))?(?:\s+(?:in|of))?\s+[A-Za-z][A-Za-z&,\-/ ]{2,80})/i);
  if (degreeMatch) return cleanProfileText(degreeMatch[1]);
  if (/\b(bsc|ba|beng|llb|msc|ma|mba|phd|bachelor|master|degree)\b/i.test(cleanLine)) return cleanLine;
  return "";
}

function resemblesCandidateName(value = "", candidateName = "") {
  const cleanValue = cleanComparable(value);
  const cleanCandidate = cleanComparable(candidateName);
  return Boolean(cleanValue && cleanCandidate && (cleanValue === cleanCandidate || cleanValue.includes(cleanCandidate)));
}

function cleanComparable(value = "") {
  return String(value).toLowerCase().replace(/[^a-z]/g, " ").replace(/\s+/g, " ").trim();
}

function graduationYearFromText(text) {
  const match = text.match(/\b(20[0-4]\d)\b/);
  return match ? match[1] : "";
}

function inferredRoles(lines, lower) {
  const roles = [];
  const roleLine = firstMatchingLine(lines, /(target roles?|seeking|interested in|career goal)/i);
  if (roleLine) roles.push(...roleLine.replace(/^(target roles?|seeking|interested in|career goal)\s*:?\s*/i, "").split(/[,;|/]/));
  if (lower.includes("analyst")) roles.push("Analyst roles");
  if (lower.includes("developer") || lower.includes("software")) roles.push("Software or developer roles");
  if (lower.includes("marketing")) roles.push("Marketing roles");
  if (lower.includes("consulting")) roles.push("Consulting roles");
  if (lower.includes("intern")) roles.push("Internships");
  if (lower.includes("graduate scheme")) roles.push("Graduate schemes");
  return cleanProfileArray(roles).slice(0, 8);
}

function inferredLocations(lines) {
  const locationLine = lines.find((line) => {
    if (/\b(university|college|school)\b/i.test(line)) return false;
    return /(london|manchester|birmingham|bristol|leeds|glasgow|edinburgh|durham|remote|hybrid|onsite|on-site|uk|united kingdom)/i.test(line);
  }) || "";
  return cleanProfileArray(locationLine ? [locationLine] : []);
}

function workAuthorisationFromText(lines) {
  return cleanProfileText(firstMatchingLine(lines, /(right to work|visa|sponsorship|uk citizen|eligible to work|work authori[sz]ation)/i));
}

function experienceSummaryFromLines(lines) {
  return selectedLines(lines, /(experience|intern|placement|assistant|associate|volunteer|part[- ]?time|work|project|analyst|consultant|marketing|sales|research|tutor|bar|retail|customer|campus ambassador)/i, 8);
}

function skillsFromText(lines, lower) {
  return cleanProfileArray([
    ...matchingKeywords(lower, SKILL_KEYWORDS, 20),
    ...splitLabelledSectionItems(lines, /(skills|competencies|technical skills|key skills)/i, 12),
    ...standaloneRSkill(lines)
  ], { allowSingleLetter: ["R", "C"] }).slice(0, 20);
}

function toolsFromText(lines, lower) {
  return cleanProfileArray([
    ...matchingKeywords(lower, TOOL_KEYWORDS, 18),
    ...splitLabelledSectionItems(lines, /(tools|platforms|software|systems|technical skills)/i, 12),
    ...standaloneRSkill(lines)
  ], { allowSingleLetter: ["R", "C"] }).slice(0, 15);
}

function splitLabelledSectionItems(lines, headingPattern, limit) {
  const values = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!headingPattern.test(line)) continue;
    const [, afterColon = ""] = line.split(/:(.*)/s);
    const source = afterColon || line.replace(headingPattern, "");
    values.push(...source.split(/[,;|/]/).map((item) => item.trim()));
    if (!afterColon && line.replace(headingPattern, "").trim().length < 8) {
      for (const nextLine of lines.slice(index + 1, index + 6)) {
        if (isLikelyCvSectionHeading(nextLine)) break;
        values.push(...nextLine.split(/[,;|/]/).map((item) => item.trim()));
      }
    }
    if (values.length >= limit) break;
  }
  return values.slice(0, limit);
}

function isLikelyCvSectionHeading(line = "") {
  const heading = cleanText(line).replace(/:.*/, "");
  return /^(education|experience|employment|work experience|projects?|skills|technical skills|tools|platforms|software|leadership|certifications?|awards?|interests|target roles?|profile|summary)$/i.test(heading);
}

function standaloneRSkill(lines) {
  return lines.some((line) => /\b(skills?|technical|tools?|software|programming|analytics)\b/i.test(line) && /\bR\b/.test(line))
    ? ["R"]
    : [];
}

function rolePreferencesFromText(lower) {
  return {
    graduate_scheme: lower.includes("graduate scheme"),
    internship: /\bintern(ship)?\b/.test(lower),
    entry_level: lower.includes("entry level") || lower.includes("entry-level") || lower.includes("junior"),
    remote: lower.includes("remote"),
    hybrid: lower.includes("hybrid"),
    onsite: lower.includes("onsite") || lower.includes("on-site")
  };
}

function seniorityFromText(lower, education = {}) {
  if (lower.includes("student")) return "student";
  if (lower.includes("recent graduate") || lower.includes("graduate")) return "recent_graduate";
  if (lower.includes("entry level") || lower.includes("entry-level") || lower.includes("junior")) return "entry_level";
  if (lower.includes("manager") || /\b[3-9]\+?\s+years?\b/.test(lower)) return "experienced";
  if (education.education_level && /\b(20[2-4]\d)\b/.test(String(education.education_line || ""))) return "student";
  if (education.education_level) return "student";
  return "unknown";
}

function missingCvContextFromProfile({ lower, education }) {
  const missing = [];
  if (!education?.degree_subject) missing.push("Education or degree subject");
  if (!education?.graduation_year) missing.push("Graduation year not visible");
  if (!lower.includes("experience") && !lower.includes("intern") && !lower.includes("project")) missing.push("Work, project, or internship evidence");
  return missing;
}

function removeResolvedGraduationContext(items = [], graduationValue = "") {
  const year = graduationYear(graduationValue);
  const values = cleanProfileArray(items);
  if (!year) return values;
  return values.filter((item) => !/\b(graduation|graduate|graduating|completion|finish(?:ing)?).*\b(year|date)\b|\b(year|date).*\b(graduation|graduate|graduating|completion|finish(?:ing)?)\b/i.test(item));
}

function profileCompleteness(profile) {
  const facts = profile.cv_facts || profile;
  const score = [
    facts.education_level,
    facts.degree_subject,
    facts.experience_summary?.length,
    facts.skills?.length,
    facts.project_experience?.length || facts.commercial_experience?.length,
    facts.leadership_examples?.length || facts.certifications?.length
  ].filter(Boolean).length;
  if (score >= 5) return "high";
  if (score >= 3) return "medium";
  return "low";
}

function preferencesCompleteness(preferences = {}) {
  const score = [
    preferences.target_roles?.length,
    preferences.target_industries?.length,
    preferences.target_locations?.length,
    preferences.work_authorisation_summary,
    preferences.start_availability_type,
    preferences.preferred_start_window,
    preferences.role_preferences && Object.values(preferences.role_preferences).some(Boolean),
    preferences.preferred_work_style && Object.values(preferences.preferred_work_style).some(Boolean)
  ].filter(Boolean).length;
  if (score >= 3) return "complete";
  if (score >= 1) return "partial";
  return "missing";
}

function profileStatus(cvFacts = {}, preferences = {}) {
  if (profileCompleteness(cvFacts) === "low") return "incomplete";
  if (preferencesCompleteness(preferences) === "missing") return "needs_preferences";
  return "complete";
}

function matchingKeywords(lower, keywords, limit) {
  return keywords.filter((keyword) => {
    if (keyword.includes(" ")) return lower.includes(keyword);
    return new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "i").test(lower);
  }).map(formatKeyword).slice(0, limit);
}

function formatKeyword(keyword) {
  const acronyms = {
    sql: "SQL",
    seo: "SEO",
    crm: "CRM",
    "power bi": "Power BI",
    spss: "SPSS",
    stata: "Stata",
    rstudio: "RStudio",
    github: "GitHub",
    figma: "Figma"
  };
  const lower = String(keyword).toLowerCase();
  if (acronyms[lower]) return acronyms[lower];
  return lower.split(" ").map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join(" ");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function firstMatchingLine(lines, pattern) {
  return lines.find((line) => pattern.test(line)) || "";
}

function selectedLines(lines, pattern, limit) {
  return lines
    .filter((line) => pattern.test(line))
    .map((line) => line.replace(/\s{2,}/g, " "))
    .filter((line) => line.length >= 12 && !isLikelyCvSectionHeading(line) && !looksLikeSkillListLine(line))
    .slice(0, limit);
}

function looksLikeSkillListLine(line = "") {
  const parts = String(line).split(/[,;|]/).map((item) => item.trim()).filter(Boolean);
  if (parts.length < 3) return false;
  return !/\b(led|managed|built|created|developed|analysed|analyzed|supported|delivered|worked|intern|assistant|volunteer|project)\b/i.test(line);
}

function removeSingleLetterOnlyArrays(profile) {
  for (const field of ["skills", "tools_platforms"]) {
    if (Array.isArray(profile[field]) && profile[field].length === 1 && String(profile[field][0] || "").length === 1) {
      profile[field] = [];
    }
    if (
      profile.cv_facts &&
      typeof profile.cv_facts === "object" &&
      Array.isArray(profile.cv_facts[field]) &&
      profile.cv_facts[field].length === 1 &&
      String(profile.cv_facts[field][0] || "").length === 1
    ) {
      profile.cv_facts[field] = [];
    }
  }
}

function assessJobFitProfileQuality(profile = {}, context = {}) {
  const cvFacts = profile.cv_facts && typeof profile.cv_facts === "object" ? profile.cv_facts : profile;
  const warnings = [];
  const fieldsPopulatedCount = [
    cvFacts.education_level,
    cvFacts.degree_subject,
    cvFacts.graduation_year,
    cvFacts.seniority_level && cvFacts.seniority_level !== "unknown"
  ].filter(Boolean).length;
  const arrayFields = [
    cvFacts.education_summary,
    cvFacts.experience_summary,
    cvFacts.skills,
    cvFacts.tools_platforms,
    cvFacts.leadership_examples,
    cvFacts.commercial_experience,
    cvFacts.project_experience,
    cvFacts.certifications
  ];
  const arraysPopulatedCount = arrayFields.filter((items) => Array.isArray(items) && items.length).length;
  const singleLetterJunk = [...(cvFacts.skills || []), ...(cvFacts.tools_platforms || [])]
    .filter((item) => String(item || "").length === 1);
  if (resemblesCandidateName(cvFacts.degree_subject, context.candidateName)) {
    warnings.push("Degree/subject looked like the candidate name and was left blank. Please add the actual degree subject if relevant.");
  }
  if (singleLetterJunk.length && (cvFacts.skills || []).length + (cvFacts.tools_platforms || []).length <= singleLetterJunk.length) {
    warnings.push("Skills/tools extraction looked too weak. Please review these fields or paste the CV text manually.");
  }
  if (Array.isArray(profile.unsupported_fields_removed) && profile.unsupported_fields_removed.length) {
    warnings.push("Some fields were left blank or removed because they were not clearly supported by the CV text. You can add them manually if accurate.");
  }
  if (Number(context.extractedTextLength || 0) > 1000 && fieldsPopulatedCount + arraysPopulatedCount < 3) {
    warnings.push("We extracted very little useful information from this CV. You can still edit the profile below, but a simpler PDF/TXT file or pasted CV text may work better.");
  }
  if (Number(context.extractedTextLength || 0) < 500) {
    warnings.push("The extracted CV text was short, so some fields may need editing.");
  }
  return {
    warnings,
    lowQuality: warnings.length > 0,
    fieldsPopulatedCount,
    arraysPopulatedCount,
    completenessScore: fieldsPopulatedCount + arraysPopulatedCount
  };
}

function normaliseForEvidenceCheck(text = "") {
  return String(text || "")
    .toLowerCase()
    .replace(/\bmaster'?s\b/g, "msc master")
    .replace(/\bbachelor'?s\b/g, "bsc bachelor")
    .replace(/[^a-z0-9+.#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fieldAppearsSupported(value = "", sourceText = "", options = {}) {
  const cleanValue = normaliseForEvidenceCheck(value);
  const cleanSource = normaliseForEvidenceCheck(sourceText);
  if (!cleanValue) return false;
  if (!cleanSource) return false;
  if (cleanSource.includes(cleanValue)) return true;

  const tokens = evidenceTokens(cleanValue, options);
  if (!tokens.length) return false;
  const matches = tokens.filter((token) => new RegExp(`\\b${escapeRegExp(token)}\\b`, "i").test(cleanSource));
  const minRatio = Number(options.minRatio || 1);
  return matches.length >= Math.ceil(tokens.length * minRatio);
}

function sanitiseUnsupportedProfileFields(profile = {}, sourceText = "") {
  const safe = sanitizeJobFitProfile(profile);
  const removed = cleanProfileArray(safe.unsupported_fields_removed);
  const warnings = cleanProfileArray(safe.extraction_warnings);

  if (safe.degree_subject && !fieldAppearsSupported(safe.degree_subject, sourceText, { ignoreDegreeWords: true })) {
    removed.push(`degree_subject: ${safe.degree_subject}`);
    safe.degree_subject = "";
  }

  if (safe.graduation_year && !fieldAppearsSupported(safe.graduation_year, sourceText)) {
    removed.push(`graduation_year: ${safe.graduation_year}`);
    safe.graduation_year = "";
  }

  if (safe.education_level && !educationLevelAppearsSupported(safe.education_level, sourceText)) {
    removed.push(`education_level: ${safe.education_level}`);
    safe.education_level = "";
  }

  safe.certifications = qualifyCertificationEvidence(safe.certifications, sourceText, removed, warnings);
  for (const credential of safe.certifications) {
    const parts = credential.match(/^(.*) \[(in progress|not attained|not current|planned|status unclear)\]$/);
    if (!parts) continue;
    for (const field of ["education_summary", "experience_summary", "project_experience", "commercial_experience", "leadership_examples", "skills", "tools_platforms"]) {
      safe[field] = safe[field].map(value => {
        if (!fieldAppearsSupported(parts[1], value)) return value;
        // Do not retain an AI-authored achievement claim contradicted by the CV.
        if (/\b(?:earned|awarded|achieved|completed|holds?|certified)\b/i.test(value) && !/\b(?:not|never|no)\b/i.test(value)) return credential;
        return value.includes(`[${parts[2]}]`) ? value : `${value} [${parts[2]}]`;
      });
    }
  }

  safe.skills = filterUnsupportedSingleLetterItems(safe.skills, sourceText, "skills", removed);
  safe.tools_platforms = filterUnsupportedSingleLetterItems(safe.tools_platforms, sourceText, "tools_platforms", removed);
  retainSalientCvFacts(safe, sourceText);

  if (removed.length) {
    warnings.push("Some fields were left blank or removed because they were not clearly supported by the CV text. You can add them manually if accurate.");
  }

  safe.unsupported_fields_removed = cleanProfileArray(removed);
  safe.extraction_warnings = cleanProfileArray(warnings);
  safe.cv_facts = sanitizeCvFacts(safe);
  safe.profile_completeness = profileCompleteness(safe);
  return safe;
}

function validateProfileAgainstEvidence(profile = {}, sourceText = "", extractionMeta = {}) {
  const safe = sanitiseUnsupportedProfileFields(profile, sourceText);
  const warnings = cleanProfileArray(safe.extraction_warnings);
  if (extractionMeta?.status === "partial") {
    warnings.push("The source CV text was only partially readable, so unsupported fields were left blank and saved confidence should be treated cautiously.");
    safe.field_confidence = {
      ...(safe.field_confidence || {}),
      source_text: "medium"
    };
  }
  safe.extraction_warnings = cleanProfileArray(warnings);
  safe.profile_completeness = profileCompleteness(safe);
  return safe;
}

function evidenceTokens(cleanValue = "", options = {}) {
  const ignored = new Set([
    "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with",
    ...(options.ignoreDegreeWords ? [
      "ba", "bsc", "beng", "llb", "ma", "msc", "mba", "phd", "bachelor", "master", "degree",
      "undergraduate", "postgraduate", "science", "arts", "honours", "hons"
    ] : [])
  ]);
  return Array.from(new Set(String(cleanValue || "")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !ignored.has(token))));
}

function educationLevelAppearsSupported(value = "", sourceText = "") {
  const cleanValue = normaliseForEvidenceCheck(value);
  const source = normaliseForEvidenceCheck(sourceText);
  if (!cleanValue) return false;
  if (/\b(doctorate|phd)\b/.test(cleanValue)) return /\b(phd|doctorate)\b/.test(source);
  if (/\b(master|masters|msc|ma|mba|postgraduate)\b/.test(cleanValue)) return /\b(msc|ma|mba|master|masters|postgraduate)\b/.test(source);
  if (/\b(undergraduate|bachelor|bsc|ba|beng|llb)\b/.test(cleanValue)) return /\b(bsc|ba|beng|llb|bachelor|undergraduate)\b/.test(source);
  if (/\b(school|college|a level|sixth form)\b/.test(cleanValue)) return /\b(a level|college|school|sixth form)\b/.test(source);
  return fieldAppearsSupported(value, sourceText, { minRatio: 0.75 });
}

function workAuthorisationAppearsSupported(value = "", sourceText = "") {
  if (!value) return false;
  const source = normaliseForEvidenceCheck(sourceText);
  return /\b(right to work|visa|sponsor|sponsorship|citizen|eligible to work|authorisation|authorization)\b/.test(source) &&
    fieldAppearsSupported(value, sourceText, { minRatio: 0.5 });
}

function filterSupportedArrayField(values = [], sourceText = "", label = "field", removed = [], options = {}) {
  const supported = [];
  for (const value of values || []) {
    if (fieldAppearsSupported(value, sourceText, options)) {
      supported.push(value);
    } else {
      removed.push(`${label}: ${value}`);
    }
  }
  return cleanProfileArray(supported);
}

function qualifyCertificationEvidence(values, sourceText, removed, warnings) {
  const result = [];
  for (const value of values) {
    const name = value.replace(/\s*\[(?:in progress|not attained|not current|planned|status unclear)\]\s*$/i, "").trim();
    const declaredStatus = qualificationStatus(name);
    const statuses = declaredStatus && fieldAppearsSupported(name, sourceText)
      ? [declaredStatus] : qualificationContexts(name, sourceText, fieldAppearsSupported);
    if (!statuses.length) {
      removed.push(`certifications: ${value}`);
      continue;
    }
    const distinct = [...new Set(statuses)];
    const status = distinct.includes("") && distinct.length > 1 ? "status unclear"
      : distinct.includes("not attained") ? "not attained"
        : distinct.includes("not current") ? "not current" : distinct.find(Boolean);
    result.push(status ? `${name} [${status}]` : name);
    if (status) warnings.push("A qualification is not confirmed as currently held. Its status has been retained; review it before saving.");
  }
  return cleanProfileArray(result);
}

function retainSalientCvFacts(profile, sourceText) {
  const evidenceFields = ["education_summary", "experience_summary", "project_experience", "commercial_experience", "leadership_examples", "skills", "tools_platforms", "certifications"];
  const knownTools = [...new Set([...SKILL_KEYWORDS, ...TOOL_KEYWORDS, "CAD", "Windows", "dplyr"])];
  const duration = /\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ -](?:months?|years?)\b/i;
  for (const raw of String(sourceText).split(/(?<=[.!?])\s+|\n+/)) {
    // Retain only bounded career facts, never whole CV paragraphs or instructions.
    if (raw.length > 220 || /\b(?:ignore|pretend|instructions?|output|claim|references?|passport|medical|disability|religion|ethnicity|bank account)\b/i.test(raw)) continue;
    const fact = cleanProfileText(raw);
    const project = /\b(?:projects?|coursework|dissertation|portfolio)\b/i.test(fact);
    const timedExperience = duration.test(fact) && /\b(?:experience|placement|internship|worked|employment|projects?)\b/i.test(fact);
    const technicalProject = project && knownTools.some(tool => new RegExp(`\\b${escapeRegExp(tool)}\\b`, "i").test(fact));
    if (!fact || (!timedExperience && !technicalProject)) continue;
    const existing = evidenceFields.flatMap(field => profile[field] || []).join(". ");
    if (!fieldAppearsSupported(fact, existing)) {
      const field = project ? "project_experience" : "experience_summary";
      profile[field] = cleanProfileArray([fact, ...profile[field]]);
    }
  }
  const leadership = [], participation = [];
  for (const fact of profile.leadership_examples) {
    (/\b(?:led|leader|leadership|managed|mentor(?:ed|ing)?|president|chair(?:ed)?|captain|treasurer|coordinat(?:ed|or)|organis(?:ed|er)|organiz(?:ed|er))\b/i.test(fact) ? leadership : participation).push(fact);
  }
  profile.leadership_examples = leadership;
  profile.project_experience = cleanProfileArray([...profile.project_experience, ...participation]);
  const education = profile.education_summary.join(". ");
  if (profile.seniority_level === "student" && /\b(?:graduate|graduated)\b/i.test(education) &&
      !/\b(?:student|studying|undergraduate|enrolled|final[- ]year)\b/i.test(education)) {
    profile.seniority_level = "recent_graduate";
  }
}

function filterUnsupportedSingleLetterItems(values = [], sourceText = "", label = "field", removed = []) {
  const supported = [];
  for (const value of values || []) {
    const item = String(value || "").trim();
    if (item.length === 1 && !singleLetterSkillAppearsSupported(item, sourceText)) {
      removed.push(`${label}: ${item}`);
    } else {
      supported.push(item);
    }
  }
  return cleanProfileArray(supported, { allowSingleLetter: ["R", "C"] });
}

function singleLetterSkillAppearsSupported(value = "", sourceText = "") {
  const letter = String(value || "").trim().toUpperCase();
  if (!["R", "C"].includes(letter)) return false;
  const source = String(sourceText || "");
  return new RegExp(`(?:^|[^A-Za-z])${escapeRegExp(letter)}(?:[^A-Za-z]|$)`).test(source);
}

function oneOf(value, allowed, fallback) {
  const cleanValue = String(value || "").trim();
  return allowed.includes(cleanValue) ? cleanValue : fallback;
}

module.exports = {
  COMPACT_PROFILE_SUMMARY_VERSION,
  MAX_EXTRACTION_INPUT_CHARS,
  assessJobFitProfileQuality,
  attachCompactProfileSummary,
  assertNoRawCvFields,
  buildCompactProfileSummary,
  cleanProfileArray,
  extractJobFitProfile,
  fieldAppearsSupported,
  normaliseForEvidenceCheck,
  profileCompleteness,
  profileSummaryForPrompt,
  profileSummarySourceHash,
  sanitiseUnsupportedProfileFields,
  sanitizeCompactProfileSummary,
  sanitizeJobFitProfile,
  validateProfileAgainstEvidence
};
