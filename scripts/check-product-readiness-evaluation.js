#!/usr/bin/env node

const assert = require("node:assert/strict");
const {
  buildLegacyAnalysisFromStructuredScanAnalysis,
  normalizeAnalysisResult
} = require("../api/analyze-job");
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");

const cases = [
  scenario("strong match", strongEvidence(), (result) => {
    assert.ok(result.overallScore >= 80);
    assert.equal(result.overallVerdict, "apply");
  }),
  scenario("moderate match", {
    education_match_evidence: match("partial"), experience_match_evidence: match("partial"), skills_match_evidence: match("partial"),
    competition_risk: risk("medium"), application_roi: roi("medium")
  }, (result) => assert.ok(["apply", "maybe"].includes(result.overallVerdict))),
  scenario("weak match", {
    matched_skills: ["communication"], missing_skills: ["Required: SQL", "Required: Python", "Required: commercial analytics"], transferable_skills: [],
    education_match_evidence: match("weak"), experience_match_evidence: match("weak"), skills_match_evidence: match("weak"),
    seniority_risk: risk("medium"), competition_risk: risk("high"), application_roi: roi("low")
  }, (result) => {
    assert.notEqual(result.overallVerdict, "apply");
    assert.ok(result.overallScore < 50);
  }),
  scenario("wrong location", {
    hard_blockers: [blocker("Mandatory London attendance conflicts with location", "Must work from the London office five days per week")]
  }, assertSkipWithCap),
  scenario("visa ambiguity", {
    soft_risks: [{ label: "Sponsorship is not stated", evidence: "Applicants must have the right to work", severity: "unknown" }],
    uncertainty_flags: ["Whether visa sponsorship is available is not visible"]
  }, (result) => {
    assert.notEqual(result.confidence, "high");
    assert.notEqual(result.overallVerdict, "skip");
  }),
  scenario("mandatory qualification absent", {
    hard_blockers: [blocker("Mandatory professional qualification is absent", "ACA qualification is mandatory")]
  }, assertSkipWithCap),
  scenario("preferred skill gap", {
    missing_skills: ["Preferred: Tableau", "Nice to have: Salesforce"],
    soft_risks: [{ label: "Preferred tooling is not evidenced", evidence: "Tableau is preferred", severity: "low" }]
  }, (result) => assert.notEqual(result.overallVerdict, "skip")),
  scenario("salary and contract missing", {
    soft_risks: [
      { label: "Salary is not visible", evidence: "Competitive package", severity: "medium" },
      { label: "Contract type is not visible", evidence: "Join our analyst team", severity: "medium" }
    ],
    uncertainty_flags: ["Salary is not visible", "Contract type is not visible"]
  }, (result) => assert.notEqual(result.overallVerdict, "skip")),
  scenario("senior role for graduate", {
    seniority_level: "senior", seniority_risk: risk("high"), experience_match_evidence: match("weak"),
    hard_blockers: [blocker("Senior ownership exceeds the graduate profile", "Requires seven years of team leadership")],
    application_roi: roi("low")
  }, assertSkipWithCap),
  scenario("incomplete extraction", {}, (result) => {
    assert.equal(result.confidence, "low");
  }, { scanQuality: "partial_or_uncertain", descriptionState: "partial_visible_fragment" }),
  scenario("competitive but worthwhile", {
    ...strongEvidence(), competition_risk: risk("high"), application_roi: roi("high"),
    uncertainty_flags: ["Applicant volume is not visible"]
  }, (result) => assert.ok(result.overallScore >= 65)),
  scenario("suspicious listing", {
    hard_blockers: [blocker("Upfront payment request is unsafe", "Candidates must pay an upfront training fee")],
    soft_risks: [{ label: "Off-platform contact request", evidence: "Contact the recruiter on Telegram", severity: "high" }],
    application_roi: roi("low")
  }, assertSkipWithCap)
];

for (const item of cases) {
  const structured = validStructuredScanAnalysis(item.overrides);
  const result = buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType: "full", ...item.context });
  item.assertResult(result);
}

assertTierValueDifferentiation();
console.log(`PASS product-readiness recommendation evaluation (${cases.length} scenarios + tier differentiation)`);

function scenario(name, overrides, assertResult, context = {}) {
  return { name, overrides, assertResult, context };
}

function strongEvidence() {
  return {
    matched_skills: ["SQL", "Excel", "Python", "dashboards", "stakeholder communication", "product analytics"],
    missing_skills: [], transferable_skills: ["analytics internship", "capstone data project"],
    hard_blockers: [], soft_risks: [], uncertainty_flags: [],
    education_match_evidence: match("strong"), experience_match_evidence: match("strong"), skills_match_evidence: match("strong"),
    seniority_risk: risk("low"), competition_risk: risk("low"), application_roi: roi("high")
  };
}

function match(status) {
  return { status, summary: `${status} match`, profile_evidence: ["Profile evidence"], job_evidence: ["Job evidence"] };
}

function risk(level) {
  return { level, summary: `${level} risk`, evidence: `${level} risk evidence` };
}

function roi(level) {
  return { level, reasoning: `${level} application return`, recommended_time_investment: level === "low" ? "0-10 minutes" : "30-45 minutes" };
}

function blocker(label, evidence) {
  return { label, evidence, severity: "high" };
}

function assertSkipWithCap(result) {
  assert.equal(result.overallVerdict, "skip");
  assert.ok(result.overallScore <= 40);
  assert.equal(result.structuredScanAnalysis.recommended_action, "skip");
}

function assertTierValueDifferentiation() {
  const base = validStructuredScanAnalysis();
  const results = {};
  for (const scanType of ["quick", "full", "deep"]) {
    const structured = validStructuredScanAnalysis({
      ...base,
      strategic_insights: strategicInsightsForScan(scanType)
    });
    results[scanType] = normalizeAnalysisResult(
      buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType }),
      "evaluation",
      { scanType }
    );
  }
  assert.equal(results.quick.plusAnalysis, null);
  assert.ok(results.full.plusAnalysis);
  assert.equal(results.full.proStrategy, null);
  assert.ok(results.deep.plusAnalysis);
  assert.match(results.deep.proStrategy.hiddenRoleReality, /analysing product usage.*communicating insight/i);
  assert.ok(results.deep.proStrategy.recruiterPriorities.some((item) => /presentation experience.*stakeholder communication/i.test(item)));
}
