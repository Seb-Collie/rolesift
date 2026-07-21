#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  buildProviderPrompt,
  canonicalizeStructuredJobQuotes,
  canonicalizeStructuredRecommendedAction,
  reconcileStructuredProfileEligibility,
  repairStructuredScanSemantics,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { strategicInsightsForScan, validStructuredScanAnalysis } = require("./structured-scan-fixtures");
const {
  createScanPersistenceFetchMock,
  loadAnalyzeJobWithMockAuth,
  preserveEnv,
  restoreEnv,
  setSmokeSupabasePersistenceEnv,
  validJobText
} = require("./smoke-api");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertSemanticFixtures();
  assertProfileEligibilityReconciliation();
  assertDeterministicSemanticRepair();
  assertGroundingPromptContract();
  await assertLowLatencyModelControls();
  await assertUnsupportedQuoteRetries();
  await assertOldPipelineCacheCannotBypassValidation();
  await assertInvalidThenValidRetriesOnce();
  await assertPersistentRepairableCompletes();
  await assertPersistentInvalidRefundsWithoutSave();
  console.log("PASS structured scan semantic grounding, retry, and refund checks");
}

function assertProfileEligibilityReconciliation() {
  const workAuthorisationBlocker = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    hard_blockers: [{
      label: "Existing UK work authorisation is mandatory",
      evidence: "Applicants must already have unrestricted right to work in the United Kingdom.",
      severity: "high"
    }],
    recommended_action: "skip",
    uncertainty_flags: ["UK work authorisation must be checked", "Salary is not visible"]
  }));
  const ukProfileContext = {
    jobDescription: groundedJobText(),
    jobMetadata: { location: "London, ENG, GB" },
    jobFitProfile: {
      job_preferences: {
        work_authorisation_summary: "Authorised to work in the United Kingdom."
      }
    }
  };
  const reconciled = reconcileStructuredProfileEligibility(workAuthorisationBlocker, ukProfileContext);
  assert.deepEqual(reconciled.hard_blockers, []);
  assert.deepEqual(reconciled.uncertainty_flags, ["Salary is not visible"]);
  assert.notEqual(reconciled.recommended_action, "skip");

  const mismatchedCountry = reconcileStructuredProfileEligibility(workAuthorisationBlocker, {
    ...ukProfileContext,
    jobMetadata: { location: "Seattle, WA, United States" }
  });
  assert.equal(mismatchedCountry.hard_blockers.length, 1);
  assert.equal(mismatchedCountry.recommended_action, "skip");

  const citizenshipRequirement = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    hard_blockers: [{
      label: "British citizenship is mandatory for security vetting",
      evidence: "Applicants must already have unrestricted right to work in the United Kingdom.",
      severity: "high"
    }],
    recommended_action: "skip"
  }));
  const citizenshipReconciled = reconcileStructuredProfileEligibility(citizenshipRequirement, ukProfileContext);
  assert.equal(citizenshipReconciled.hard_blockers.length, 1);
  assert.equal(citizenshipReconciled.recommended_action, "skip");
}

function assertDeterministicSemanticRepair() {
  const jobDescription = groundedJobText();
  const profileEvidenceText = "Final-year business and analytics student. Customer-facing internship with basic CRM reporting. University analytics project. Presentation experience. Excel reporting. Stakeholder communication. Customer research.";
  const unsafe = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    matched_skills: ["Excel reporting", "invented Kubernetes administration"],
    evidence_quotes_from_job: ["analyse product usage", "communicate insight to stakeholders", "invented Kubernetes certification requirement"],
    soft_risks: [{
      label: "A full UK driving licence is mandatory",
      evidence: "Applicants must already have unrestricted right to work in the United Kingdom.",
      severity: "high"
    }]
  }));
  assertSemanticError(unsafe, {
    jobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  }, "UNGROUNDED_JOB_QUOTE");
  const repaired = repairStructuredScanSemantics(unsafe, {
    jobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  });
  assert.deepEqual(repaired.evidence_quotes_from_job, ["analyse product usage", "communicate insight to stakeholders"]);
  assert.deepEqual(repaired.matched_skills, ["Excel reporting"]);
  assert.equal(repaired.soft_risks[0].label, repaired.soft_risks[0].evidence);
  assert.equal(validateStructuredScanSemantics(repaired, {
    jobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  }), repaired);

  const metadataOnlyJobDescription = `${jobDescription}\nThis role is based at our London HQ.`;
  const metadataOnlyRisk = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    soft_risks: [{
      label: "London HQ",
      evidence: "London HQ",
      severity: "medium"
    }]
  }));
  assertSemanticError(metadataOnlyRisk, {
    jobDescription: metadataOnlyJobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  }, "RISK_ITEM_NOT_ACTIONABLE");
  const repairedMetadataOnlyRisk = repairStructuredScanSemantics(metadataOnlyRisk, {
    jobDescription: metadataOnlyJobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  });
  assert.deepEqual(repairedMetadataOnlyRisk.soft_risks, []);
  assert.equal(validateStructuredScanSemantics(repairedMetadataOnlyRisk, {
    jobDescription: metadataOnlyJobDescription,
    profileEvidenceText,
    scanType: "full",
    profilePresent: true
  }), repairedMetadataOnlyRisk);
}

function assertSemanticFixtures() {
  const jobDescription = groundedJobText();
  const empty = validateStructuredScanAnalysis(readFixture("empty-structured-evidence.json"));
  assertSemanticError(empty, { jobDescription, scanType: "full", profilePresent: true }, "EMPTY_EVIDENCE");

  const invented = validateStructuredScanAnalysis(readFixture("invented-job-quotes.json"));
  const inventedQuoteError = assertSemanticError(invented, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_QUOTE");
  assert.ok(inventedQuoteError.semanticPaths.some((path) => /^evidence_quotes_from_job\[\d+\]$/.test(path)));

  const repairableQuotes = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    evidence_quotes_from_job: [
      "analyse product usage",
      "invented Kubernetes certification requirement",
      "communicate insight to stakeholders",
      "ANALYSE PRODUCT USAGE"
    ]
  }));
  assertSemanticError(repairableQuotes, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_QUOTE");
  const canonicalQuotes = canonicalizeStructuredJobQuotes(repairableQuotes, jobDescription);
  assert.deepEqual(canonicalQuotes.evidence_quotes_from_job, [
    "analyse product usage",
    "invented Kubernetes certification requirement",
    "communicate insight to stakeholders"
  ]);
  assertSemanticError(canonicalQuotes, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_QUOTE");

  const inventedJobEvidence = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    skills_match_evidence: {
      ...validStructuredScanAnalysis().skills_match_evidence,
      job_evidence: ["Kubernetes certification required"]
    }
  }));
  assertSemanticError(inventedJobEvidence, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");

  const groundedProfileText = "Final-year business and analytics student. Customer-facing internship with basic CRM reporting. University analytics project. Presentation experience. Excel reporting. Stakeholder communication. Customer research.";
  const inventedProfileEvidence = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    education_match_evidence: {
      ...validStructuredScanAnalysis().education_match_evidence,
      profile_evidence: ["Oxford PhD in machine learning"]
    },
    experience_match_evidence: {
      ...validStructuredScanAnalysis().experience_match_evidence,
      profile_evidence: ["Ten years at Google"]
    }
  }));
  const inventedProfileError = assertSemanticError(inventedProfileEvidence, {
    jobDescription,
    profileEvidenceText: groundedProfileText,
    scanType: "full",
    profilePresent: true
  }, "UNGROUNDED_PROFILE_EVIDENCE");
  assert.ok(inventedProfileError.semanticPaths.includes("education_match_evidence.profile_evidence[0]"));
  assert.ok(inventedProfileError.semanticPaths.includes("experience_match_evidence.profile_evidence[0]"));

  const inventedRiskEvidence = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    soft_risks: [{
      label: "Unsupported technical stack",
      evidence: "The job requires Python and Kubernetes production experience.",
      severity: "medium"
    }]
  }));
  const inventedRiskError = assertSemanticError(inventedRiskEvidence, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");
  assert.deepEqual(inventedRiskError.semanticPaths, ["soft_risks[0].evidence", "soft_risks[0].label"]);

  const mismatchedBlockerLabel = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    hard_blockers: [{
      label: "A full UK driving licence is mandatory",
      evidence: "Applicants must already have unrestricted right to work in the United Kingdom.",
      severity: "high"
    }],
    recommended_action: "skip",
    application_roi: {
      level: "low",
      reasoning: "Applicants must already have unrestricted right to work in the United Kingdom.",
      recommended_time_investment: "0 minutes"
    }
  }));
  const mismatchedBlockerError = assertSemanticError(mismatchedBlockerLabel, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }, "RISK_LABEL_EVIDENCE_MISMATCH");
  assert.ok(mismatchedBlockerError.semanticPaths.includes("hard_blockers[0].label"));

  const unknownWithoutFlags = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    education_match_evidence: { status: "unknown", summary: "Education is unknown.", profile_evidence: [], job_evidence: [] },
    experience_match_evidence: { status: "unknown", summary: "Experience is unknown.", profile_evidence: [], job_evidence: [] },
    skills_match_evidence: { status: "unknown", summary: "Skills are unknown.", profile_evidence: [], job_evidence: [] },
    uncertainty_flags: []
  }));
  assertSemanticError(unknownWithoutFlags, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }, "MISSING_UNCERTAINTY_FLAGS");

  const metadataGroundedLocation = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    soft_risks: [{
      label: "Location may not match the saved preference",
      evidence: "Albany, NY",
      severity: "medium"
    }]
  }));
  assertSemanticError(metadataGroundedLocation, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }, "UNGROUNDED_JOB_EVIDENCE");
  assert.equal(validateStructuredScanSemantics(metadataGroundedLocation, {
    jobDescription,
    jobMetadata: { title: "Software Developer", company: "JSM Consulting Inc.", location: "Albany, NY" },
    scanType: "full",
    profilePresent: true
  }), metadataGroundedLocation);

  const inventedInferredBlocker = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    hard_blockers: [{
      label: "Mandatory Kubernetes certification",
      evidence: "Likely requires Kubernetes certification and five years of production experience.",
      severity: "high"
    }],
    recommended_action: "skip",
    application_roi: {
      level: "low",
      reasoning: "Likely not worth applying because the invented Kubernetes requirement is unmet.",
      recommended_time_investment: "0 minutes"
    }
  }));
  assertSemanticError(inventedInferredBlocker, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");

  const groundedInferredRisk = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    soft_risks: [{
      label: "SQL is not yet evidenced",
      evidence: "Likely a gap because the listing asks for willingness to learn SQL.",
      severity: "medium"
    }]
  }));
  assert.equal(validateStructuredScanSemantics(groundedInferredRisk, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }), groundedInferredRisk);

  const inventedInferredRoi = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    application_roi: {
      level: "high",
      reasoning: "Likely high ROI because the role offers a 10000 joining bonus and relocation package.",
      recommended_time_investment: "60 minutes"
    }
  }));
  assertSemanticError(inventedInferredRoi, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");

  const inventedRoiReasoning = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    application_roi: {
      ...validStructuredScanAnalysis().application_roi,
      reasoning: "The role offers visa sponsorship and a 10000 joining bonus, so it is a high ROI application."
    }
  }));
  const inventedRoiError = assertSemanticError(inventedRoiReasoning, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");
  assert.deepEqual(inventedRoiError.semanticPaths, ["application_roi.reasoning"]);

  const contradictory = validateStructuredScanAnalysis(readFixture("contradictory-recommendation.json"));
  assertSemanticError(contradictory, { jobDescription, scanType: "full", profilePresent: true }, "ACTION_BLOCKER_CONTRADICTION");

  const repairableActionContradiction = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    hard_blockers: [{
      label: "Existing UK work authorisation is mandatory",
      evidence: "Applicants must already have unrestricted right to work in the United Kingdom.",
      severity: "high"
    }],
    recommended_action: "strong_apply"
  }));
  assertSemanticError(repairableActionContradiction, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }, "ACTION_BLOCKER_CONTRADICTION");
  const canonicalAction = canonicalizeStructuredRecommendedAction(repairableActionContradiction);
  assert.equal(canonicalAction.recommended_action, "skip");
  assert.equal(validateStructuredScanSemantics(canonicalAction, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }), canonicalAction);
  assert.equal(canonicalizeStructuredRecommendedAction(validStructuredScanAnalysis()).recommended_action, "apply_after_tailoring");

  const markedInference = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    competition_risk: {
      level: "medium",
      summary: "The role may be competitive.",
      evidence: "Inference: graduate programme and product analyst work may attract competition."
    },
    application_roi: {
      ...validStructuredScanAnalysis().application_roi,
      reasoning: "Inference: worth a focused application because the job asks candidates to analyse product usage and communicate insight to stakeholders."
    }
  }));
  assert.equal(validateStructuredScanSemantics(markedInference, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }), markedInference);

  for (const scanType of ["quick", "full", "deep"]) {
    const valid = validateStructuredScanAnalysis(validStructuredScanAnalysis({
      strategic_insights: strategicInsightsForScan(scanType)
    }));
    assert.equal(validateStructuredScanSemantics(valid, {
      jobDescription,
      scanType,
      profilePresent: true
    }), valid);
  }

  const normalizedQuote = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan("deep"),
    evidence_quotes_from_job: [
      "  ANALYSE   PRODUCT USAGE ",
      "COMMUNICATE INSIGHT TO STAKEHOLDERS",
      "WILLINGNESS TO LEARN SQL"
    ]
  }));
  assert.equal(validateStructuredScanSemantics(normalizedQuote, {
    jobDescription,
    scanType: "deep",
    profilePresent: true
  }), normalizedQuote);
}

function assertGroundingPromptContract() {
  const input = {
    scanType: "quick",
    jobDescription: groundedJobText(),
    jobFitProfile: { profileStatus: "complete" },
    cvText: "",
    jobMetadata: { title: "Product Analyst", company: "Example Company", location: "London" },
    preferences: {}
  };
  const prompt = JSON.parse(buildProviderPrompt(input, input, {
    retryReasonCodes: ["UNGROUNDED_JOB_EVIDENCE", "ACTION_SCORE_CONTRADICTION"]
  }));
  assert.match(prompt.outputRules.groundedEvidence, /every job_evidence item/i);
  assert.match(prompt.outputRules.groundedEvidence, /seniority_risk\.evidence/i);
  assert.match(prompt.outputRules.groundedEvidence, /competition_risk\.evidence/i);
  assert.match(prompt.outputRules.groundedEvidence, /application_roi\.reasoning/i);
  assert.match(prompt.outputRules.groundedEvidence, /exact title, company, or location/i);
  assert.match(prompt.outputRules.groundedEvidence, /never append paraphrase/i);
  assert.match(prompt.outputRules.groundedProfileEvidence, /every profile_evidence item/i);
  assert.match(prompt.outputRules.groundedProfileEvidence, /matched skill must be visible in both/i);
  assert.match(prompt.outputRules.quoteLimit, /exact substrings copied from jobDescription/i);
  assert.match(prompt.outputRules.quoteLimit, /never put jobMetadata/i);
  assert.match(prompt.outputRules.profilePresence, /never claim that no profile or CV evidence was provided/i);
  assert.ok(prompt.evidenceClassificationInstructions.some((line) => /only_apply_if_time as the conservative fallback/i.test(line)));
  assert.ok(prompt.validationRetryInstructions.some((line) => /every job_evidence item/i.test(line)));
  assert.ok(prompt.validationRetryInstructions.some((line) => /application_roi\.reasoning/i.test(line)));
  assert.ok(prompt.validationRetryInstructions.some((line) => /never append paraphrase/i.test(line)));
  assert.ok(prompt.validationRetryInstructions.some((line) => /only_apply_if_time as the conservative fallback/i.test(line)));
}

async function assertInvalidThenValidRetriesOnce() {
  const invalid = readFixture("empty-structured-evidence.json");
  const valid = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
  const outcome = await runHandlerSequence([invalid, valid], "grounding-retry-success");
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 2);
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 1);
  assert.equal(outcome.harness.refundCalls.length, 0);
  assert.equal(outcome.harness.recordCalls.length, 1);
}

async function assertLowLatencyModelControls() {
  const valid = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
  const outcome = await runHandlerSequence([valid], "grounding-low-latency-controls", {
    model: "gpt-5.4-mini"
  });
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 1);
  assert.equal(outcome.modelRequests[0]?.reasoning?.effort, "none", "Quick should request no reasoning by default on models with current low-latency controls");
  assert.equal(outcome.modelRequests[0]?.text?.verbosity, "low", "Quick should request low verbosity by default");
  const analyzeSource = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  assert.match(analyzeSource, /normalizeScanType\(scanType\) === "quick" \? "none" : "low"/, "Full and Deep should default to low reasoning while Quick uses none");
  assert.match(analyzeSource, /normalizeScanType\(scanType\) === "deep" \? "medium" : "low"/, "Deep may retain medium verbosity while Quick and Full stay concise");
}

async function assertUnsupportedQuoteRetries() {
  const base = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
  const repairable = validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan("quick"),
    evidence_quotes_from_job: [
      ...base.evidence_quotes_from_job,
      "invented Kubernetes certification requirement"
    ]
  });
  const valid = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
  const outcome = await runHandlerSequence([repairable, valid], "grounding-quote-repair-success");
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 1, "repairable grounding drift should not require a second provider round trip");
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 1);
  assert.equal(outcome.harness.refundCalls.length, 0);
  assert.equal(outcome.harness.recordCalls.length, 1);
}

async function assertPersistentRepairableCompletes() {
  const base = validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") });
  const repairable = validStructuredScanAnalysis({
    strategic_insights: strategicInsightsForScan("quick"),
    evidence_quotes_from_job: [
      ...base.evidence_quotes_from_job,
      "invented Kubernetes certification requirement"
    ]
  });
  const outcome = await runHandlerSequence([repairable, repairable], "grounding-deterministic-repair-success");
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 1, "deterministic semantic repair should complete on the first model response");
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 1);
  assert.equal(outcome.harness.refundCalls.length, 0);
  assert.equal(outcome.harness.recordCalls.length, 1);
}

async function assertOldPipelineCacheCannotBypassValidation() {
  const outcome = await runHandlerSequence([validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") })], "grounding-old-cache", {
    ignoreQueryFilters: true,
    cachedRows: [{
      id: "old-pipeline-result",
      result_json: {
        overallScore: 99,
        summary: "Old unvalidated result",
        roleSiftMeta: { pipelineVersion: "rolesift_scan_pipeline_v1" }
      },
      deleted_at: null,
      expires_at: "2099-01-01T00:00:00.000Z"
    }]
  });
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.response.json.cached, false);
  assert.equal(outcome.response.json.credits_charged, 0);
  assert.equal(outcome.response.json.repair?.applied, true);
  assert.equal(outcome.response.json.repair?.invalid_scan_result_id, "old-pipeline-result");
  assert.equal(outcome.modelCalls, 1);
  assert.equal(outcome.harness.reserveCalls.length, 0);
  assert.equal(outcome.harness.settlementCalls.length, 0);
  assert.equal(outcome.harness.repairReserveCalls.length, 1);
  assert.equal(outcome.harness.repairSettlementCalls.length, 1);
}

async function assertPersistentInvalidRefundsWithoutSave() {
  const invalid = readFixture("empty-structured-evidence.json");
  const outcome = await runHandlerSequence([invalid, invalid, validStructuredScanAnalysis({ strategic_insights: strategicInsightsForScan("quick") })], "grounding-retry-failure");
  assert.equal(outcome.response.status, 502);
  assert.equal(outcome.response.json.error, "OPENAI_SEMANTIC_INVALID");
  assert.equal(outcome.response.json.settlement_state, "refunded");
  assert.equal(outcome.modelCalls, 2);
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 0);
  assert.equal(outcome.harness.refundCalls.length, 1);
  assert.equal(outcome.harness.recordCalls.length, 0);
}

async function runHandlerSequence(modelResults, requestId, persistenceConfig = {}) {
  const harness = loadAnalyzeJobWithMockAuth();
  const env = preserveEnv([
    "ROLESIFT_USE_OPENAI",
    "ROLE" + "CHECK_USE_OPENAI",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "OPENAI_MODEL_QUICK",
    "OPENAI_REASONING_EFFORT",
    "OPENAI_REASONING_EFFORT_QUICK",
    "OPENAI_VERBOSITY",
    "OPENAI_VERBOSITY_QUICK",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  let modelCalls = 0;
  const modelRequests = [];
  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    delete process.env["ROLE" + "CHECK_USE_OPENAI"];
    process.env.OPENAI_API_KEY = "local-grounding-test-key";
    const model = persistenceConfig.model || "gpt-local-grounding-test";
    process.env.OPENAI_MODEL = model;
    process.env.OPENAI_MODEL_QUICK = model;
    delete process.env.OPENAI_REASONING_EFFORT;
    delete process.env.OPENAI_REASONING_EFFORT_QUICK;
    delete process.env.OPENAI_VERBOSITY;
    delete process.env.OPENAI_VERBOSITY_QUICK;
    setSmokeSupabasePersistenceEnv();
    const { model: _model, ...persistenceOptions } = persistenceConfig;
    const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: requestId, ...persistenceOptions });
    global.fetch = async (url, options = {}) => {
      if (String(url || "").includes("api.openai.com")) {
        modelRequests.push(JSON.parse(options.body || "{}"));
        const result = modelResults[Math.min(modelCalls, modelResults.length - 1)];
        modelCalls += 1;
        return {
          ok: true,
          json: async () => ({ output_text: JSON.stringify(result) })
        };
      }
      return persistenceFetch(url, options) || originalFetch(url, options);
    };

    const response = await harness.postAnalyze({
      request_id: requestId,
      scan_type: "quick",
      source_mode: "manual_paste",
      scan_input_mode: "manual_paste",
      job_text: validJobText()
    });
    return { harness, modelCalls, modelRequests, response };
  } finally {
    global.fetch = originalFetch;
    restoreEnv(env);
    harness.restore();
  }
}

function assertSemanticError(structured, context, reason) {
  let captured = null;
  assert.throws(
    () => validateStructuredScanSemantics(structured, context),
    (error) => {
      captured = error;
      return error?.code === "OPENAI_SEMANTIC_INVALID" && error?.semanticReasons?.includes(reason);
    }
  );
  return captured;
}

function groundedJobText() {
  return [
    "Graduate programme for a Product Analyst in technology.",
    "Responsibilities include analyse product usage and communicate insight to stakeholders.",
    "Qualifications include Excel, analytical problem solving, and willingness to learn SQL.",
    "Applicants must already have unrestricted right to work in the United Kingdom.",
    "We cannot provide visa sponsorship for this role.",
    "Own the weekly product usage report and work with customer teams."
  ].join(" ");
}

function readFixture(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "scanner-analysis", name), "utf8"));
}
