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
    target_roles: inferredRoles(lines, lower),
    target_industries: matchingKeywords(lower, INDUSTRY_KEYWORDS, 8),
    target_locations: inferredLocations(lines),
    work_authorisation_summary: workAuthorisationFromText(lines),
    experience_summary: experienceSummaryFromLines(lines),
    skills: skillsFromText(lines, lower),
    tools_platforms: toolsFromText(lines, lower),
    leadership_examples: selectedLines(lines, /(captain|president|leader|led |managed|mentor|society|committee|team lead|club|student union|volunteer)/i, 5),
    commercial_experience: selectedLines(lines, /(sales|customer|client|revenue|commercial|campaign|marketing|business development|retail|brand|crm)/i, 5),
    project_experience: selectedLines(lines, /(project|dissertation|portfolio|built|created|developed|analysis|research|case study)/i, 6),
    certifications: selectedLines(lines, /(certificate|certification|certified|qualification|award|course)/i, 5),
    role_preferences: rolePreferencesFromText(lower),
    seniority_level: seniorityFromText(lower, education),
    missing_context: missingContextFromProfile({ lower, education }),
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
  const profile = {
    education_level: cleanProfileText(raw.education_level),
    degree_subject: cleanProfileText(raw.degree_subject),
    graduation_year: graduationYear(raw.graduation_year),
    target_roles: cleanProfileArray(raw.target_roles),
    target_industries: cleanProfileArray(raw.target_industries),
    target_locations: cleanProfileArray(raw.target_locations),
    work_authorisation_summary: cleanProfileText(raw.work_authorisation_summary),
    experience_summary: cleanProfileArray(raw.experience_summary),
    skills: cleanProfileArray(raw.skills, { allowSingleLetter: ["R", "C"] }),
    tools_platforms: cleanProfileArray(raw.tools_platforms, { allowSingleLetter: ["R", "C"] }),
    leadership_examples: cleanProfileArray(raw.leadership_examples),
    commercial_experience: cleanProfileArray(raw.commercial_experience),
    project_experience: cleanProfileArray(raw.project_experience),
    certifications: cleanProfileArray(raw.certifications),
    role_preferences: sanitizeRolePreferences(raw.role_preferences),
    seniority_level: oneOf(raw.seniority_level, ["student", "recent_graduate", "entry_level", "experienced", "unknown"], "unknown"),
    profile_completeness: oneOf(raw.profile_completeness, ["low", "medium", "high"], "medium"),
    missing_context: cleanProfileArray(raw.missing_context),
    extraction_warnings: cleanProfileArray(raw.extraction_warnings),
    unsupported_fields_removed: cleanProfileArray(raw.unsupported_fields_removed),
    field_confidence: sanitizeFieldConfidence(raw.field_confidence)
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
    missing_context: safe.missing_context,
    extraction_warnings: safe.extraction_warnings,
    unsupported_fields_removed: safe.unsupported_fields_removed,
    field_confidence: safe.field_confidence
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
  return {
    education_level: educationLevelFromText(`${degreeLine || ""} ${universityLine || ""}`.toLowerCase()),
    degree_subject: degreeSubject,
    education_line: degreeLine || universityLine || ""
  };
}

function educationLevelFromText(lower) {
  if (lower.includes("phd") || lower.includes("doctorate")) return "Doctorate";
  if (/\b(msc|ma|mba|masters?|postgraduate)\b/.test(lower)) return "Masters";
  if (/\b(bsc|ba|beng|llb|bachelor|undergraduate|degree)\b/.test(lower)) return "Undergraduate degree";
  if (/\b(a levels?|college|sixth form)\b/.test(lower)) return "School or college";
  return "";
}

function degreeSubjectFromLine(line = "", candidateName = "") {
  const cleanLine = cleanProfileText(line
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

function missingContextFromProfile({ lower, education }) {
  const missing = [];
  if (!education?.degree_subject) missing.push("Education or degree subject");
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
  }
}

function assessJobFitProfileQuality(profile = {}, context = {}) {
  const warnings = [];
  const fieldsPopulatedCount = [
    profile.education_level,
    profile.degree_subject,
    profile.graduation_year,
    profile.work_authorisation_summary,
    profile.seniority_level && profile.seniority_level !== "unknown"
  ].filter(Boolean).length;
  const arrayFields = [
    profile.target_roles,
    profile.target_industries,
    profile.target_locations,
    profile.experience_summary,
    profile.skills,
    profile.tools_platforms,
    profile.leadership_examples,
    profile.commercial_experience,
    profile.project_experience,
    profile.certifications
  ];
  const arraysPopulatedCount = arrayFields.filter((items) => Array.isArray(items) && items.length).length;
  const singleLetterJunk = [...(profile.skills || []), ...(profile.tools_platforms || [])]
    .filter((item) => String(item || "").length === 1);
  if (resemblesCandidateName(profile.degree_subject, context.candidateName)) {
    warnings.push("Degree/subject looked like the candidate name and was left blank. Please add the actual degree subject if relevant.");
  }
  if (singleLetterJunk.length && (profile.skills || []).length + (profile.tools_platforms || []).length <= singleLetterJunk.length) {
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

  safe.certifications = filterSupportedArrayField(safe.certifications, sourceText, "certifications", removed);
  safe.target_locations = filterSupportedArrayField(safe.target_locations, sourceText, "target_locations", removed, { minRatio: 0.75 });

  if (safe.work_authorisation_summary && !workAuthorisationAppearsSupported(safe.work_authorisation_summary, sourceText)) {
    removed.push("work_authorisation_summary");
    safe.work_authorisation_summary = "";
  }

  safe.skills = filterUnsupportedSingleLetterItems(safe.skills, sourceText, "skills", removed);
  safe.tools_platforms = filterUnsupportedSingleLetterItems(safe.tools_platforms, sourceText, "tools_platforms", removed);

  if (removed.length) {
    warnings.push("Some fields were left blank or removed because they were not clearly supported by the CV text. You can add them manually if accurate.");
  }

  safe.unsupported_fields_removed = cleanProfileArray(removed);
  safe.extraction_warnings = cleanProfileArray(warnings);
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
  MAX_EXTRACTION_INPUT_CHARS,
  assessJobFitProfileQuality,
  assertNoRawCvFields,
  cleanProfileArray,
  extractJobFitProfile,
  fieldAppearsSupported,
  normaliseForEvidenceCheck,
  profileCompleteness,
  profileSummaryForPrompt,
  sanitiseUnsupportedProfileFields,
  sanitizeJobFitProfile,
  validateProfileAgainstEvidence
};
