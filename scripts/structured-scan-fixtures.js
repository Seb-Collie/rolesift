function validStructuredScanAnalysis(overrides = {}) {
  return {
    schema_version: "rolesift_scan_analysis_evidence_v2",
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
        evidence: "willingness to learn SQL",
        severity: "medium"
      }
    ],
    education_match_evidence: {
      status: "partial",
      summary: "Graduate programme; Final-year business and analytics student.",
      profile_evidence: ["Final-year business and analytics student"],
      job_evidence: ["Graduate programme"]
    },
    experience_match_evidence: {
      status: "partial",
      summary: "Analyse product usage and communicate insight to stakeholders; University analytics project and Customer-facing internship with basic CRM reporting.",
      profile_evidence: ["University analytics project", "Customer-facing internship with basic CRM reporting"],
      job_evidence: ["Analyse product usage", "Communicate insight to stakeholders"]
    },
    skills_match_evidence: {
      status: "partial",
      summary: "Excel, Stakeholder communication, and Willingness to learn SQL.",
      profile_evidence: ["Excel", "Stakeholder communication"],
      job_evidence: ["Excel", "Willingness to learn SQL"]
    },
    seniority_risk: {
      level: "low",
      summary: "Graduate programme.",
      evidence: "Graduate programme"
    },
    competition_risk: {
      level: "medium",
      summary: "Graduate programme.",
      evidence: "Graduate programme"
    },
    application_roi: {
      level: "medium",
      reasoning: "Analytics and communication evidence support a focused application.",
      recommended_time_investment: "30-45 minutes"
    },
    recommended_action: "apply_after_tailoring",
    cv_improvement_suggestions: [
      "Add a bullet proving analysis of product or customer data if accurate.",
      "Highlight Excel reporting and stakeholder communication near the top."
    ],
    strategic_insights: strategicInsightsForScan("full"),
    evidence_quotes_from_job: [
      "analyse product usage",
      "communicate insight to stakeholders",
      "willingness to learn SQL"
    ],
    uncertainty_flags: ["Salary is not visible"],
    ...overrides
  };
}

function strategicInsightsForScan(scanType = "full") {
  const empty = {
    screening_risks: [],
    cv_emphasis: [],
    hidden_role_reality: [],
    positioning_priorities: [],
    recruiter_questions: []
  };
  if (scanType === "quick") return empty;
  const full = {
    ...empty,
    screening_risks: [{
      insight: "Willingness to learn SQL should be supported by the University analytics project.",
      job_evidence: ["willingness to learn SQL"],
      profile_evidence: ["University analytics project"]
    }],
    cv_emphasis: [{
      insight: "Emphasise the University analytics project and Stakeholder communication for communicate insight to stakeholders.",
      job_evidence: ["communicate insight to stakeholders"],
      profile_evidence: ["University analytics project", "Stakeholder communication"]
    }]
  };
  if (scanType !== "deep") return full;
  return {
    ...full,
    hidden_role_reality: [{
      insight: "The role combines analysing product usage with communicating insight to stakeholders.",
      job_evidence: ["analyse product usage", "communicate insight to stakeholders"],
      profile_evidence: []
    }],
    positioning_priorities: [{
      insight: "Lead with Presentation experience and Stakeholder communication when showing how you can communicate insight to stakeholders.",
      job_evidence: ["communicate insight to stakeholders"],
      profile_evidence: ["Presentation experience", "Stakeholder communication"]
    }],
    recruiter_questions: [
      "How much SQL is expected on day one?",
      "What does success look like in the first three months?"
    ]
  };
}

module.exports = { strategicInsightsForScan, validStructuredScanAnalysis };
