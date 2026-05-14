function validStructuredScanAnalysis(overrides = {}) {
  return {
    schema_version: "rolesift_scan_analysis_evidence_v1",
    role_category: "product analyst",
    sector: "technology",
    seniority_level: "graduate",
    matched_skills: ["Excel reporting", "stakeholder communication", "customer research"],
    missing_skills: ["SQL"],
    transferable_skills: ["university analytics project", "presentation experience"],
    hard_blockers: [],
    soft_risks: [
      {
        label: "SQL is requested but not evidenced",
        evidence: "The job asks for willingness to learn SQL; the profile evidence focuses on Excel.",
        severity: "medium"
      }
    ],
    education_match_evidence: {
      status: "partial",
      summary: "The role is graduate-level and the profile has relevant education, but no exact subject requirement is visible.",
      profile_evidence: ["Recent graduate profile"],
      job_evidence: ["Graduate programme"]
    },
    experience_match_evidence: {
      status: "partial",
      summary: "The profile has adjacent project and communication evidence; the listing asks for product usage analysis.",
      profile_evidence: ["University analytics project", "Presentation experience"],
      job_evidence: ["Analyse product usage", "Communicate insight to stakeholders"]
    },
    skills_match_evidence: {
      status: "partial",
      summary: "Excel and communication match; SQL is a visible gap.",
      profile_evidence: ["Excel reporting", "Stakeholder communication"],
      job_evidence: ["Excel", "Willingness to learn SQL"]
    },
    seniority_risk: {
      level: "low",
      summary: "The listing reads as graduate or entry-level.",
      evidence: "Graduate development programme"
    },
    competition_risk: {
      level: "medium",
      summary: "The role may be competitive because it asks for analytical and stakeholder evidence.",
      evidence: "Graduate analyst role with clear development programme"
    },
    application_roi: {
      level: "medium",
      reasoning: "Worth a focused application if the CV highlights analytics and communication evidence.",
      recommended_time_investment: "30-45 minutes"
    },
    recommended_action: "apply_after_tailoring",
    cv_improvement_suggestions: [
      "Add a bullet proving analysis of product or customer data if accurate.",
      "Highlight Excel reporting and stakeholder communication near the top."
    ],
    evidence_quotes_from_job: [
      "analyse product usage",
      "communicate insight to stakeholders",
      "willingness to learn SQL"
    ],
    uncertainty_flags: ["Salary is not visible"],
    ...overrides
  };
}

module.exports = { validStructuredScanAnalysis };
