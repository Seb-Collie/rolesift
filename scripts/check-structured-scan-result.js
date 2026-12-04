#!/usr/bin/env node

const assert = require("node:assert/strict");
const {
  buildStructuredScanPersistenceFields,
  buildLegacyAnalysisFromStructuredScanAnalysis,
  normalizeAnalysisResult,
  scanAnalysisResponseFormat,
  validateStructuredScanAnalysis
} = require("../api/analyze-job");
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");

main();

function main() {
  assertSchemaIsStrict();
  assertValidStructuredResultNormalizesForUi();
  assertStructuredPersistenceFields();
  assertInvalidStructuredResultFailsSafely();
  assertQuickUiCompatibility();
  assertDeepTierUsesModelStrategicEvidence();
  console.log("PASS structured scan result schema and compatibility checks");
}

function assertSchemaIsStrict() {
  const format = scanAnalysisResponseFormat();
  assert.equal(format.type, "json_schema");
  assert.equal(format.strict, true);
  assert.equal(format.schema.additionalProperties, false);
  assert.equal(format.schema.properties.recommended_action.enum.includes("strong_apply"), true);
  assert.equal(format.schema.properties.recommended_action.enum.includes("skip"), true);
  assert.deepEqual(format.schema.required.sort(), Object.keys(format.schema.properties).sort());
}

function assertValidStructuredResultNormalizesForUi() {
  const structured = validateStructuredScanAnalysis(validStructuredScanAnalysis());
  const legacy = buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType: "full" });
  const result = normalizeAnalysisResult(legacy, "fixture", { scanType: "full" });

  assert.equal(result.scanType, "full");
  assert.equal(result.structuredScanAnalysis.schema_version, "rolesift_scan_analysis_evidence_v2");
  assert.equal(result.structuredScanAnalysis.recommended_action, "apply_after_tailoring");
  assert.equal(Number.isFinite(result.overallScore), true);
  assert.equal(Number.isFinite(result.fitScore), true);
  assert.equal(Number.isFinite(result.roleSiftScoring.overall_score), true);
  assert.equal(result.overallScore, result.roleSiftScoring.overall_score);
  assert.match(result.recommendedNextStep, /tailor/i);
  assert.ok(result.summary);
  assert.ok(result.topReasons.length >= 1);
  assert.ok(result.cvFitNotes.matchedSkills.includes("Excel reporting"));
  assert.ok(result.plusAnalysis);
}

function assertDeepTierUsesModelStrategicEvidence() {
  const structured = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan("deep")
  }));
  const result = normalizeAnalysisResult(
    buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType: "deep" }),
    "fixture",
    { scanType: "deep" }
  );
  assert.match(result.proStrategy.hiddenRoleReality, /analysing product usage.*communicating insight/i);
  assert.ok(result.proStrategy.recruiterPriorities.some((item) => /presentation experience.*stakeholder communication/i.test(item)));
  assert.ok(result.applicationStrategyPlan.recruiter_questions.some((item) => /SQL is expected/i.test(item)));
}

function assertStructuredPersistenceFields() {
  const structured = validateStructuredScanAnalysis(validStructuredScanAnalysis());
  const legacy = buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType: "full" });
  const persisted = buildStructuredScanPersistenceFields(legacy);

  assert.equal(persisted.role_category, "product analyst");
  assert.equal(persisted.sector, "technology");
  assert.equal(persisted.seniority_level, "graduate");
  assert.equal(persisted.recommended_action, "apply_after_tailoring");
  assert.deepEqual(persisted.matched_skills, structured.matched_skills);
  assert.deepEqual(persisted.missing_skills, structured.missing_skills);
  assert.deepEqual(persisted.transferable_skills, structured.transferable_skills);
  assert.deepEqual(persisted.hard_blockers, structured.hard_blockers);
  assert.deepEqual(persisted.soft_risks, structured.soft_risks);
  assert.deepEqual(persisted.cv_improvement_suggestions, structured.cv_improvement_suggestions);
  assert.deepEqual(persisted.uncertainty_flags, structured.uncertainty_flags);
  assert.equal(Number.isFinite(persisted.overall_score), true);
  assert.equal(Number.isFinite(persisted.education_score), true);
  assert.equal(Number.isFinite(persisted.skills_score), true);
  assert.equal(Number.isFinite(persisted.experience_score), true);
  assert.equal(Number.isFinite(persisted.seniority_score), true);
  assert.equal(Number.isFinite(persisted.risk_score), true);
  assert.equal(Number.isFinite(persisted.application_roi_score), true);
  assert.equal(persisted.score_explanation_inputs.ruleset_version, "rolesift_scoring_rules_v1");
}

function assertInvalidStructuredResultFailsSafely() {
  const invalid = validStructuredScanAnalysis({
    recommended_action: "invented_score",
    overallScore: 99
  });
  assert.throws(
    () => validateStructuredScanAnalysis(invalid),
    (error) => error?.code === "OPENAI_SCHEMA_INVALID" && error?.statusCode === 502
  );
}

function assertQuickUiCompatibility() {
  const structured = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    recommended_action: "only_apply_if_time",
    hard_blockers: [
      {
        label: "Requires existing work authorisation",
        evidence: "The listing says applicants must already have the right to work.",
        severity: "high"
      }
    ]
  }));
  const legacy = buildLegacyAnalysisFromStructuredScanAnalysis(structured, { scanType: "quick" });
  const result = normalizeAnalysisResult(legacy, "fixture", { scanType: "quick" });

  assert.equal(result.scanType, "quick");
  assert.equal(result.plusAnalysis, null);
  assert.deepEqual(result.screeningRisks, []);
  assert.ok(result.verdictExplanation);
  assert.ok(result.recommendedNextStep);
  assert.equal(result.structuredScanAnalysis.recommended_action, "skip");
}
