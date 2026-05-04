const MAX_PROFILE_ARRAY_ITEMS = 20;
const MAX_PROFILE_TEXT_CHARS = 800;
const MAX_PROFILE_JSON_CHARS = 24_000;
const MAX_EXTRACTION_INPUT_CHARS = 45_000;

const SKILL_KEYWORDS = [
  "javascript", "typescript", "python", "java", "sql", "excel", "power bi", "tableau", "react",
  "node", "figma", "analytics", "data analysis", "research", "marketing", "seo", "crm", "salesforce",
  "communication", "presentation", "leadership", "customer service", "project management", "copywriting",
  "financial modelling", "accounting", "statistics", "r", "stata", "spss"
];

const TOOL_KEYWORDS = [
  "excel", "power bi", "tableau", "salesforce", "hubspot", "figma", "jira", "notion", "miro", "google analytics",
  "python", "r", "sql", "github", "git", "adobe", "canva", "wordpress"
];

const INDUSTRY_KEYWORDS = [
  "finance", "consulting", "marketing", "media", "technology", "software", "data", "analytics", "sales",
  "operations", "retail", "healthcare", "education", "law", "public sector", "sustainability"
];

function extractJobFitProfile(rawText = "") {
  const text = cleanText(rawText).slice(0, MAX_EXTRACTION_INPUT_CHARS);
  const lower = text.toLowerCase();
  const lines = text.split(/\n+/).map(cleanText).filter(Boolean);
  const warnings = sensitiveWarnings(text);
  const educationLine = firstMatchingLine(lines, /(bsc|ba|beng|llb|msc|ma|mba|phd|degree|university|college|school)/i);
  const profile = sanitizeJobFitProfile({
    education_level: educationLevelFromText(lower),
    degree_subject: degreeSubjectFromLine(educationLine),
    graduation_year: graduationYearFromText(text),
    target_roles: inferredRoles(lines, lower),
    target_industries: matchingKeywords(lower, INDUSTRY_KEYWORDS, 8),
    target_locations: inferredLocations(lines),
    work_authorisation_summary: workAuthorisationFromText(lines),
    experience_summary: selectedLines(lines, /(experience|intern|placement|assistant|associate|volunteer|part[- ]?time|work|project)/i, 6),
    skills: matchingKeywords(lower, SKILL_KEYWORDS, 20),
    tools_platforms: matchingKeywords(lower, TOOL_KEYWORDS, 15),
    leadership_examples: selectedLines(lines, /(captain|president|leader|led |managed|mentor|society|committee|team lead)/i, 5),
    commercial_experience: selectedLines(lines, /(sales|customer|client|revenue|commercial|campaign|marketing|business development|retail)/i, 5),
    project_experience: selectedLines(lines, /(project|dissertation|portfolio|built|created|developed|analysis|research)/i, 6),
    certifications: selectedLines(lines, /(certificate|certification|certified|qualification|award|course)/i, 5),
    role_preferences: rolePreferencesFromText(lower),
    seniority_level: seniorityFromText(lower),
    missing_context: missingContextFromProfile({ lower, educationLine }),
    profile_completeness: "medium"
  });
  profile.profile_completeness = profileCompleteness(profile);
  return { profile, warnings };
}

function sanitizeJobFitProfile(input = {}) {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const profile = {
    education_level: cleanProfileText(raw.education_level),
    degree_subject: cleanProfileText(raw.degree_subject),
    graduation_year: graduationYear(raw.graduation_year),
    target_roles: cleanProfileArray(raw.target_roles),
    target_industries: cleanProfileArray(raw.target_industries),
    target_locations: cleanProfileArray(raw.target_locations),
    work_authorisation_summary: cleanProfileText(raw.work_authorisation_summary),
    experience_summary: cleanProfileArray(raw.experience_summary),
    skills: cleanProfileArray(raw.skills),
    tools_platforms: cleanProfileArray(raw.tools_platforms),
    leadership_examples: cleanProfileArray(raw.leadership_examples),
    commercial_experience: cleanProfileArray(raw.commercial_experience),
    project_experience: cleanProfileArray(raw.project_experience),
    certifications: cleanProfileArray(raw.certifications),
    role_preferences: sanitizeRolePreferences(raw.role_preferences),
    seniority_level: oneOf(raw.seniority_level, ["student", "recent_graduate", "entry_level", "experienced", "unknown"], "unknown"),
    profile_completeness: oneOf(raw.profile_completeness, ["low", "medium", "high"], "medium"),
    missing_context: cleanProfileArray(raw.missing_context)
  };
  assertProfileSize(profile);
  return profile;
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
    education_level: safe.education_level,
    degree_subject: safe.degree_subject,
    graduation_year: safe.graduation_year,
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
    missing_context: safe.missing_context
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

function cleanProfileArray(value) {
  const values = Array.isArray(value) ? value : String(value ?? "").split(/[,;\n]/);
  return Array.from(new Set(values.map(cleanProfileText).filter(Boolean))).slice(0, MAX_PROFILE_ARRAY_ITEMS);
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

function educationLevelFromText(lower) {
  if (lower.includes("phd") || lower.includes("doctorate")) return "Doctorate";
  if (/\b(msc|ma|mba|masters?|postgraduate)\b/.test(lower)) return "Masters";
  if (/\b(bsc|ba|beng|llb|bachelor|undergraduate|degree)\b/.test(lower)) return "Undergraduate degree";
  if (/\b(a levels?|college|sixth form)\b/.test(lower)) return "School or college";
  return "";
}

function degreeSubjectFromLine(line = "") {
  return cleanProfileText(line.replace(/\b(university|college|school)\b/ig, "").replace(/\s{2,}/g, " "));
}

function graduationYearFromText(text) {
  const match = text.match(/\b(20[0-4]\d)\b/);
  return match ? match[1] : "";
}

function inferredRoles(lines, lower) {
  const roles = [];
  const roleLine = firstMatchingLine(lines, /(target|seeking|interested|career goal|graduate|intern|analyst|developer|engineer|marketing|consultant)/i);
  if (roleLine) roles.push(roleLine);
  if (lower.includes("analyst")) roles.push("Analyst roles");
  if (lower.includes("developer") || lower.includes("software")) roles.push("Software or developer roles");
  if (lower.includes("marketing")) roles.push("Marketing roles");
  if (lower.includes("consulting")) roles.push("Consulting roles");
  if (lower.includes("intern")) roles.push("Internships");
  if (lower.includes("graduate scheme")) roles.push("Graduate schemes");
  return cleanProfileArray(roles).slice(0, 8);
}

function inferredLocations(lines) {
  const locationLine = firstMatchingLine(lines, /(london|manchester|birmingham|bristol|leeds|glasgow|edinburgh|durham|remote|hybrid|onsite|on-site|uk|united kingdom)/i);
  return cleanProfileArray(locationLine ? [locationLine] : []);
}

function workAuthorisationFromText(lines) {
  return cleanProfileText(firstMatchingLine(lines, /(right to work|visa|sponsorship|uk citizen|eligible to work|work authori[sz]ation)/i));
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

function seniorityFromText(lower) {
  if (lower.includes("student")) return "student";
  if (lower.includes("recent graduate") || lower.includes("graduate")) return "recent_graduate";
  if (lower.includes("entry level") || lower.includes("entry-level") || lower.includes("junior")) return "entry_level";
  if (lower.includes("manager") || /\b[3-9]\+?\s+years?\b/.test(lower)) return "experienced";
  return "unknown";
}

function missingContextFromProfile({ lower, educationLine }) {
  const missing = [];
  if (!educationLine) missing.push("Education or degree subject");
  if (!lower.includes("experience") && !lower.includes("intern") && !lower.includes("project")) missing.push("Work, project, or internship evidence");
  if (!lower.includes("right to work") && !lower.includes("visa")) missing.push("Work authorisation context if relevant");
  return missing;
}

function profileCompleteness(profile) {
  const score = [
    profile.education_level,
    profile.degree_subject,
    profile.experience_summary.length,
    profile.skills.length,
    profile.target_roles.length,
    profile.project_experience.length || profile.commercial_experience.length
  ].filter(Boolean).length;
  if (score >= 5) return "high";
  if (score >= 3) return "medium";
  return "low";
}

function matchingKeywords(lower, keywords, limit) {
  return keywords.filter((keyword) => {
    if (keyword.includes(" ")) return lower.includes(keyword);
    return new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "i").test(lower);
  }).slice(0, limit);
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
    .slice(0, limit);
}

function oneOf(value, allowed, fallback) {
  const cleanValue = String(value || "").trim();
  return allowed.includes(cleanValue) ? cleanValue : fallback;
}

module.exports = {
  MAX_EXTRACTION_INPUT_CHARS,
  assertNoRawCvFields,
  extractJobFitProfile,
  profileSummaryForPrompt,
  sanitizeJobFitProfile
};
