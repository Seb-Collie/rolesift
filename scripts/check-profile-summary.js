#!/usr/bin/env node

const {
  assertNoRawCvFields,
  attachCompactProfileSummary,
  buildCompactProfileSummary,
  profileSummaryForPrompt,
  profileSummarySourceHash,
  sanitizeJobFitProfile
} = require("../api/job-fit-profile-utils");

const profile = {
  cv_facts: {
    education_level: "BSc",
    degree_subject: "Business Analytics",
    graduation_year: "2026",
    education_summary: ["Final-year business analytics student"],
    experience_summary: [
      "Customer-facing internship using CRM reporting and Excel dashboards",
      "Part-time retail role with sales targets and customer service"
    ],
    skills: ["Excel", "SQL", "communication", "data analysis"],
    tools_platforms: ["Microsoft Excel", "CRM", "Power BI"],
    project_experience: ["Built a dashboard for a university market analysis project"],
    leadership_examples: ["Treasurer for student consulting society"],
    commercial_experience: ["Prepared competitor research for a student consultancy project"],
    missing_cv_context: ["Right-to-work evidence not stated"],
    seniority_level: "student"
  },
  job_preferences: {
    target_roles: ["Graduate analyst", "Consulting analyst"],
    target_industries: ["consulting", "technology"],
    target_locations: ["United Kingdom"],
    work_authorisation_summary: "Can work in the UK",
    preferred_work_style: { remote: false, hybrid: true, onsite: true },
    role_preferences: { graduate_scheme: true, entry_level: true },
    start_availability_type: "after_graduation",
    preferred_start_window: "graduate_scheme_intake",
    graduation_or_course_end_date: "2026-06-30"
  }
};

const checks = [];
function check(name, condition) {
  checks.push({ name, ok: Boolean(condition) });
}

for (const field of ["raw_cv_text", "rawCvText", "plain_cv_text", "plainCvText"]) {
  let rejection;
  try {
    assertNoRawCvFields({ consent_confirmed: true, profile_json: profile, [field]: "Synthetic CV text" });
  } catch (error) {
    rejection = error;
  }
  check(`${field} is rejected even with profile-storage consent`, rejection?.statusCode === 400 && rejection?.code === "RAW_CV_NOT_ALLOWED");
}
assertNoRawCvFields({ consent_confirmed: true, profile_json: profile });

const summary = buildCompactProfileSummary(profile);
const quickPromptProfile = profileSummaryForPrompt(profile, { scanType: "quick" });
const deepPromptProfile = profileSummaryForPrompt(profile, { scanType: "deep" });
const summarized = attachCompactProfileSummary(profile, { generatedAt: "2026-05-10T00:00:00.000Z" });
const freshPromptProfile = profileSummaryForPrompt(summarized, { scanType: "quick" });

check("compact summary is generated", summary && summary.version === "rolesift-compact-profile-summary-v1");
check("summary contains scan-relevant evidence", summary.skillsTools.includes("Excel") && summary.targetRoles.includes("Graduate analyst"));
check("quick prompt uses compact summary shape", quickPromptProfile && !quickPromptProfile.cv_facts && !quickPromptProfile.job_preferences);
check("deep prompt adds bounded evidence detail", deepPromptProfile?.evidenceDetails?.experienceEvidence?.length > 0);
check("compact prompt is shorter than sanitized full profile JSON", JSON.stringify(quickPromptProfile).length < JSON.stringify(sanitizeJobFitProfile(profile)).length);
check("summary source hash is stable", profileSummarySourceHash(profile) === profileSummarySourceHash(profile));
check("stored fresh summary can be reused", JSON.stringify(freshPromptProfile) === JSON.stringify(quickPromptProfile));

for (const result of checks) {
  console.log(`${result.ok ? "PASS" : "FAIL"} ${result.name}`);
}

const failures = checks.filter((result) => !result.ok);
if (failures.length) {
  console.error(`Profile summary check failed: ${failures.length} expectation(s) failed.`);
  process.exit(1);
}

console.log("Profile summary check passed.");
