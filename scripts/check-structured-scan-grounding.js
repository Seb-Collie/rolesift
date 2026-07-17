#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  buildProviderPrompt,
  canonicalizeStructuredJobQuotes,
  canonicalizeStructuredRecommendedAction,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");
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
  assertGroundingPromptContract();
  await assertRepairableQuoteDoesNotRetry();
  await assertOldPipelineCacheCannotBypassValidation();
  await assertInvalidThenValidRetriesOnce();
  await assertPersistentInvalidRefundsWithoutSave();
  console.log("PASS structured scan semantic grounding, retry, and refund checks");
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
    "communicate insight to stakeholders"
  ]);
  assert.equal(validateStructuredScanSemantics(canonicalQuotes, {
    jobDescription,
    scanType: "full",
    profilePresent: true
  }), canonicalQuotes);

  const inventedJobEvidence = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    skills_match_evidence: {
      ...validStructuredScanAnalysis().skills_match_evidence,
      job_evidence: ["Kubernetes certification required"]
    }
  }));
  assertSemanticError(inventedJobEvidence, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");

  const inventedRiskEvidence = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    soft_risks: [{
      label: "Unsupported technical stack",
      evidence: "The job requires Python and Kubernetes production experience.",
      severity: "medium"
    }]
  }));
  const inventedRiskError = assertSemanticError(inventedRiskEvidence, { jobDescription, scanType: "full", profilePresent: true }, "UNGROUNDED_JOB_EVIDENCE");
  assert.deepEqual(inventedRiskError.semanticPaths, ["soft_risks[0].evidence"]);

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
  assert.equal(canonicalAction.recommended_action, "only_apply_if_time");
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
    const valid = validateStructuredScanAnalysis(validStructuredScanAnalysis());
    assert.equal(validateStructuredScanSemantics(valid, {
      jobDescription,
      scanType,
      profilePresent: true
    }), valid);
  }

  const normalizedQuote = validateStructuredScanAnalysis(validStructuredScanAnalysis({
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
  const valid = validStructuredScanAnalysis();
  const outcome = await runHandlerSequence([invalid, valid], "grounding-retry-success");
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 2);
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 1);
  assert.equal(outcome.harness.refundCalls.length, 0);
  assert.equal(outcome.harness.recordCalls.length, 1);
}

async function assertRepairableQuoteDoesNotRetry() {
  const base = validStructuredScanAnalysis();
  const repairable = validStructuredScanAnalysis({
    evidence_quotes_from_job: [
      ...base.evidence_quotes_from_job,
      "invented Kubernetes certification requirement"
    ]
  });
  const outcome = await runHandlerSequence([repairable], "grounding-quote-repair-success");
  assert.equal(outcome.response.status, 200);
  assert.equal(outcome.modelCalls, 1);
  assert.equal(outcome.harness.reserveCalls.length, 1);
  assert.equal(outcome.harness.settlementCalls.length, 1);
  assert.equal(outcome.harness.refundCalls.length, 0);
  assert.equal(outcome.harness.recordCalls.length, 1);
}

async function assertOldPipelineCacheCannotBypassValidation() {
  const outcome = await runHandlerSequence([validStructuredScanAnalysis()], "grounding-old-cache", {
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
  const invalid = readFixture("invented-job-quotes.json");
  const outcome = await runHandlerSequence([invalid, invalid, validStructuredScanAnalysis()], "grounding-retry-failure");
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
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY"
  ]);
  const originalFetch = global.fetch;
  let modelCalls = 0;
  try {
    process.env.ROLESIFT_USE_OPENAI = "true";
    delete process.env["ROLE" + "CHECK_USE_OPENAI"];
    process.env.OPENAI_API_KEY = "local-grounding-test-key";
    process.env.OPENAI_MODEL = "gpt-local-grounding-test";
    process.env.OPENAI_MODEL_QUICK = "gpt-local-grounding-test";
    setSmokeSupabasePersistenceEnv();
    const persistenceFetch = createScanPersistenceFetchMock({ idPrefix: requestId, ...persistenceConfig });
    global.fetch = async (url, options = {}) => {
      if (String(url || "").includes("api.openai.com")) {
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
      job_text: validJobText()
    });
    return { harness, modelCalls, response };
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
