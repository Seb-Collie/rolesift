#!/usr/bin/env node

const assert = require("node:assert/strict");
const { scoreStructuredScanEvidence } = require("../api/scan-scoring");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

main();

function main() {
  assertStrongMatchReturnsHighScore();
  assertPreferredSkillGapsDoNotOverPenalise();
  assertHardBlockerCapsScore();
  assertMandatoryMayOnlyBlockerIsNotDowngraded();
  assertUnknownCoreEvidenceCapsPositiveScore();
  assertSeniorityMismatchLowersScore();
  assertTransferableEvidenceImprovesScoreModestly();
  assertStableForSameInput();
  console.log("PASS deterministic scan scoring checks");
}

function assertStrongMatchReturnsHighScore() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    role_category: "data analyst",
    seniority_level: "graduate",
    matched_skills: ["SQL", "Excel", "Python", "dashboards", "stakeholder communication", "product analytics"],
    missing_skills: [],
    transferable_skills: ["analytics internship", "capstone data project"],
    soft_risks: [],
    education_match_evidence: match("strong"),
    experience_match_evidence: match("strong"),
    skills_match_evidence: match("strong"),
    seniority_risk: risk("low"),
    competition_risk: risk("low"),
    application_roi: roi("high"),
    recommended_action: "strong_apply",
    uncertainty_flags: []
  }));

  assert.ok(result.overall_score >= 80, `expected strong match score >= 80, got ${result.overall_score}`);
  assert.ok(result.skills_score >= 85, `expected high skills score, got ${result.skills_score}`);
  assert.equal(result.score_explanation_inputs.role_category_group, "technical");
}

function assertPreferredSkillGapsDoNotOverPenalise() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    matched_skills: ["Excel", "stakeholder communication", "customer research", "presentation"],
    missing_skills: ["Preferred: Tableau", "Nice to have: Salesforce exposure"],
    transferable_skills: ["university analytics project"],
    education_match_evidence: match("strong"),
    experience_match_evidence: match("partial"),
    skills_match_evidence: match("partial"),
    seniority_risk: risk("low"),
    competition_risk: risk("medium"),
    application_roi: roi("medium")
  }));

  assert.ok(result.skills_score >= 65, `preferred gaps should not crush skills score, got ${result.skills_score}`);
  assert.ok(result.overall_score >= 60, `preferred gaps should remain plausible, got ${result.overall_score}`);
  assert.equal(result.score_explanation_inputs.missing_skill_signals.preferred, 2);
}

function assertHardBlockerCapsScore() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    matched_skills: ["SQL", "Excel", "Python", "dashboards", "stakeholder communication"],
    missing_skills: [],
    soft_risks: [],
    hard_blockers: [
      {
        label: "Mandatory right-to-work requirement",
        evidence: "Applicants must already have unrestricted right to work.",
        severity: "high"
      }
    ],
    education_match_evidence: match("strong"),
    experience_match_evidence: match("strong"),
    skills_match_evidence: match("strong"),
    seniority_risk: risk("low"),
    competition_risk: risk("low"),
    application_roi: roi("high"),
    recommended_action: "strong_apply"
  }));

  assert.ok(result.overall_score <= 40, `hard blocker should cap final score, got ${result.overall_score}`);
  assert.equal(result.score_explanation_inputs.hard_blocker_cap.reason, "high_hard_blocker");
}

function assertMandatoryMayOnlyBlockerIsNotDowngraded() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    matched_skills: ["SQL", "Excel", "Python", "stakeholder communication"],
    missing_skills: [],
    hard_blockers: [{
      label: "Mandatory right-to-work requirement",
      evidence: "Applicants may only apply if they have unrestricted right to work.",
      severity: "high"
    }],
    soft_risks: [],
    education_match_evidence: match("strong"),
    experience_match_evidence: match("strong"),
    skills_match_evidence: match("strong"),
    seniority_risk: risk("low"),
    competition_risk: risk("low"),
    application_roi: roi("high")
  }));
  assert.ok(result.overall_score <= 40, `mandatory 'may only' wording must keep the hard-blocker cap, got ${result.overall_score}`);
  assert.equal(result.score_explanation_inputs.hard_blocker_cap.reason, "high_hard_blocker");
}

function assertUnknownCoreEvidenceCapsPositiveScore() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    matched_skills: ["Excel", "communication", "analysis"],
    missing_skills: [],
    transferable_skills: [],
    hard_blockers: [],
    soft_risks: [],
    education_match_evidence: match("unknown"),
    experience_match_evidence: match("unknown"),
    skills_match_evidence: match("unknown"),
    seniority_risk: risk("low"),
    competition_risk: risk("low"),
    application_roi: roi("high")
  }));
  assert.ok(result.overall_score <= 55, `unknown core evidence must not produce a confident Apply score, got ${result.overall_score}`);
  assert.equal(result.score_explanation_inputs.hard_blocker_cap.reason, "core_evidence_unknown_3");
}

function assertSeniorityMismatchLowersScore() {
  const result = scoreStructuredScanEvidence(validStructuredScanAnalysis({
    seniority_level: "senior",
    matched_skills: ["Excel", "stakeholder communication", "customer research"],
    education_match_evidence: match("strong"),
    experience_match_evidence: match("partial"),
    skills_match_evidence: match("partial"),
    seniority_risk: {
      level: "high",
      summary: "The role appears senior for a graduate profile.",
      evidence: "The listing asks for senior ownership and mentoring."
    },
    competition_risk: risk("medium"),
    application_roi: roi("medium")
  }));

  assert.ok(result.seniority_score <= 30, `seniority mismatch should be a strong penalty, got ${result.seniority_score}`);
  assert.ok(result.overall_score < 65, `seniority mismatch should lower overall score, got ${result.overall_score}`);
}

function assertTransferableEvidenceImprovesScoreModestly() {
  const base = validStructuredScanAnalysis({
    matched_skills: ["Excel", "stakeholder communication"],
    missing_skills: ["Direct product analytics experience"],
    transferable_skills: [],
    experience_match_evidence: match("weak"),
    skills_match_evidence: match("partial"),
    seniority_risk: risk("low"),
    competition_risk: risk("medium"),
    application_roi: roi("medium")
  });
  const withoutTransferable = scoreStructuredScanEvidence(base);
  const withTransferable = scoreStructuredScanEvidence({
    ...base,
    transferable_skills: ["student research project", "customer insights coursework"]
  });
  const delta = withTransferable.overall_score - withoutTransferable.overall_score;

  assert.ok(delta > 0, `transferable evidence should improve score, delta ${delta}`);
  assert.ok(delta <= 8, `transferable evidence should improve modestly, delta ${delta}`);
}

function assertStableForSameInput() {
  const input = validStructuredScanAnalysis();
  const first = scoreStructuredScanEvidence(input);
  const second = scoreStructuredScanEvidence(JSON.parse(JSON.stringify(input)));
  assert.deepEqual(second, first);
}

function match(status) {
  return {
    status,
    summary: `${status} match evidence`,
    profile_evidence: ["Profile evidence"],
    job_evidence: ["Job evidence"]
  };
}

function risk(level) {
  return {
    level,
    summary: `${level} risk summary`,
    evidence: `${level} risk evidence`
  };
}

function roi(level) {
  return {
    level,
    reasoning: `${level} ROI reasoning`,
    recommended_time_investment: "30 minutes"
  };
}
