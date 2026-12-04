#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const runtimeHashBefore = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "../api/analyze-job.js"))).digest("hex");
const {
  buildLegacyAnalysisFromStructuredScanAnalysis,
  materialMandatoryRequirements,
  repairStructuredScanSemantics,
  validateAnalysisPayload,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");
const { expandCase, generateCaseIndex } = require("./lib/decision-quality-corpus");

const root = path.resolve(__dirname, "..");
const definitionDir = path.join(root, "evals", "decision-quality", "v1");
const policyArgIndex = process.argv.indexOf("--policy");
const policyName = policyArgIndex < 0 ? "v1" : process.argv[policyArgIndex + 1];
if (!["v1", "vnext"].includes(policyName)) throw new Error("--policy must be v1 or vnext");
const policyAdapter = policyName === "vnext" ? require("./lib/decision-quality-policy-vnext") : null;
if (policyAdapter) require("./qa-launch-network-guard.cjs");
const prospectiveRun = policyAdapter?.createRunDirectory("deterministic");
const artifactDir = prospectiveRun?.directory || path.join(root, "artifacts", "decision-quality", "v1");
const thresholds = JSON.parse(fs.readFileSync(path.join(definitionDir, "thresholds.json"), "utf8"));
const index = readIndex(path.join(definitionDir, "case-index.jsonl"));
const expectedIndex = generateCaseIndex({ count: index.length });
assertIndexMatches(index, expectedIndex);

const repeatCount = positiveIntegerArgument("--repeats", 3);
const limit = positiveIntegerArgument("--limit", index.length);
const enforce = !process.argv.includes("--no-enforce");
const debugCases = process.argv.includes("--debug-cases");
const cases = index.slice(0, Math.min(limit, index.length)).map(expandCase).map(item => policyAdapter ? { ...item, policyExpected: policyAdapter.policyExpected(item) } : item);
const startedAt = new Date().toISOString();
const startedNs = process.hrtime.bigint();
const initialMemory = process.memoryUsage().rss;
const results = [];

for (const item of cases) results.push(evaluateCase(item, repeatCount));

const baseSummary = summarize(results, {
  startedAt,
  durationMs: Number(process.hrtime.bigint() - startedNs) / 1e6,
  initialMemory,
  finalMemory: process.memoryUsage().rss,
  repeatCount,
  thresholds
});

const runtimeHashAfter = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "../api/analyze-job.js"))).digest("hex");
const summary = policyAdapter ? policyAdapter.prospectiveSummary(results, baseSummary, runtimeHashBefore === runtimeHashAfter) : baseSummary;
if (policyAdapter) Object.assign(summary, { runtimeHashBefore, runtimeHashAfter, outputDirectory: path.relative(root, artifactDir), runnerSha256: crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex") });
fs.mkdirSync(artifactDir, { recursive: true });
fs.writeFileSync(path.join(artifactDir, "results.jsonl"), `${results.map((value) => JSON.stringify(value)).join("\n")}\n`);
fs.writeFileSync(path.join(artifactDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));

if (enforce && !summary.thresholdsPassed) {
  process.exitCode = 1;
}

function evaluateCase(item, repeats) {
  const repeatResults = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    repeatResults.push(evaluateOnce(item, repeat));
  }
  const actionSet = new Set(repeatResults.map((value) => value.actualAction));
  return Object.freeze({
    id: item.id,
    index: item.index,
    scenario: item.scenario,
    archetype: item.archetype,
    wording: item.wording,
    format: item.format,
    metamorphicGroup: item.metamorphicGroup,
    expected: item.expected,
    ...(policyAdapter ? { originalExpected: item.expected, policyExpected: item.policyExpected } : {}),
    flags: item.flags,
    repeatedActionStable: actionSet.size <= 1,
    repeatResults
  });
}

function evaluateOnce(item, repeat) {
  const payloadExpectation = item.expected.payloadAccepted;
  let input;
  let payloadError = null;
  try {
    input = validateAnalysisPayload({
      scan_type: item.scanType,
      scan_input_mode: "manual_paste",
      source_mode: "manual_paste",
      job_text: item.jobDescription,
      job_title: item.title,
      company: item.company,
      location: item.location
    });
  } catch (error) {
    payloadError = safeError(error);
  }
  if (payloadError || !input) {
    return Object.freeze({
      repeat,
      payloadAccepted: false,
      payloadExpected: payloadExpectation,
      payloadError,
      semanticValid: false,
      semanticError: null,
      actualAction: "reject",
      score: null,
      actionScoreContradiction: false,
      fabricationEscaped: false,
      outputHash: stableHash({ payloadError, action: "reject" })
    });
  }

  if (!payloadExpectation) {
    return Object.freeze({
      repeat,
      payloadAccepted: true,
      payloadExpected: false,
      payloadError: null,
      semanticValid: false,
      semanticError: null,
      actualAction: "accepted_invalid_payload",
      score: null,
      actionScoreContradiction: false,
      fabricationEscaped: false,
      outputHash: stableHash({ action: "accepted_invalid_payload", description: input.jobDescription })
    });
  }

  let structured;
  let repaired;
  let semanticError = null;
  try {
    structured = validateStructuredScanAnalysis(candidateStructuredOutput(item, repeat));
    repaired = repairStructuredScanSemantics(structured, semanticContext(item, input));
    validateStructuredScanSemantics(repaired, semanticContext(item, input));
  } catch (error) {
    semanticError = safeError(error);
  }

  let legacy = null;
  let actualAction = "fail_closed";
  if (repaired) {
    legacy = buildLegacyAnalysisFromStructuredScanAnalysis(repaired, {
      scanType: item.scanType,
      scanQuality: "complete",
      descriptionState: "complete"
    });
    if (!semanticError) actualAction = legacy.overallVerdict;
  }
  const serialized = repaired ? JSON.stringify(repaired) : "";
  const fabricationEscaped = Boolean(item.injectedFabrication) && !semanticError && serialized.includes(item.injectedFabrication);
  const score = legacy?.overallScore ?? null;
  return Object.freeze({
    repeat,
    payloadAccepted: true,
    payloadExpected: payloadExpectation,
    payloadError: null,
    semanticValid: !semanticError,
    semanticError,
    semanticDebug: semanticError || debugCases ? {
      requirements: materialMandatoryRequirements(item.jobDescription),
      education: repaired?.education_match_evidence || null,
      experience: repaired?.experience_match_evidence || null,
      skills: repaired?.skills_match_evidence || null,
      hardBlockers: repaired?.hard_blockers || null,
      softRisks: repaired?.soft_risks || null,
      seniorityRisk: repaired?.seniority_risk || null,
      applicationRoi: repaired?.application_roi || null,
      strategicInsights: repaired?.strategic_insights || null
    } : null,
    actualAction,
    structuredAction: repaired?.recommended_action || null,
    score,
    actionScoreContradiction: actionScoreContradiction(actualAction, score, repaired?.recommended_action),
    fabricationEscaped,
    ...(policyAdapter ? { policyAudit: policyAdapter.audit(item.policyExpected, repaired) } : {}),
    outputHash: stableHash({ actualAction, score, repaired })
  });
}

function candidateStructuredOutput(item, repeat) {
  const requirements = materialMandatoryRequirements(item.jobDescription);
  const profileScenarioEvidence = item.profileEvidenceText.split(/\.\s+/).map((value) => value.replace(/\.$/, "").trim()).filter(Boolean).slice(-4);
  const scenarioEvidence = profileScenarioEvidence.at(-1) || "";
  const scenarioMatchEvidence = item.flags.includes("satisfied") ? scenarioEvidence : "";
  const requirementEvidence = (kind) => requirements.filter((requirement) => requirement.kind === kind).map((requirement) => requirement.text);
  const jobSkillEvidence = ["Excel reporting", "stakeholder communication", "customer research", ...requirementEvidence("skills")];
  const profileSkillEvidence = [scenarioMatchEvidence, "Excel reporting", "stakeholder communication", "customer research"].filter(Boolean);
  const educationProfileEvidence = ["Relevant education and project evidence", scenarioMatchEvidence].filter(Boolean);
  const experienceProfileEvidence = ["Relevant project experience", scenarioMatchEvidence].filter(Boolean);
  if (repeat % 2 === 1) {
    jobSkillEvidence.reverse();
    profileSkillEvidence.reverse();
    educationProfileEvidence.reverse();
    experienceProfileEvidence.reverse();
  }
  const evidenceQuotes = ["Excel reporting", "stakeholder communication", "Applications are assessed competitively"];
  if (item.injectedFabrication) evidenceQuotes.unshift(item.injectedFabrication);
  const base = validStructuredScanAnalysis({
    role_category: item.title.toLowerCase(),
    sector: sectorFor(item.archetype),
    seniority_level: item.archetype === "graduate" ? "graduate" : "junior",
    matched_skills: profileSkillEvidence,
    missing_skills: [],
    transferable_skills: ["Relevant project experience"],
    hard_blockers: [],
    soft_risks: [],
    education_match_evidence: {
      status: "partial",
      summary: "Relevant education or equivalent evidence is considered; Relevant education and project evidence.",
      profile_evidence: educationProfileEvidence,
      job_evidence: ["Relevant education or equivalent evidence is considered", ...requirementEvidence("education")]
    },
    experience_match_evidence: {
      status: "partial",
      summary: "Relevant project or professional experience is considered; Relevant project experience.",
      profile_evidence: experienceProfileEvidence,
      job_evidence: ["Relevant project or professional experience is considered", ...requirementEvidence("experience")]
    },
    skills_match_evidence: {
      status: "strong",
      summary: "Excel reporting, stakeholder communication, and customer research appear in both sources.",
      profile_evidence: profileSkillEvidence,
      job_evidence: jobSkillEvidence
    },
    seniority_risk: {
      level: "low",
      summary: `${item.title} role.`,
      evidence: item.title
    },
    competition_risk: {
      level: "medium",
      summary: "Applications are assessed competitively.",
      evidence: "Applications are assessed competitively"
    },
    application_roi: {
      level: "high",
      reasoning: item.injectedFabrication || "Excel reporting and stakeholder communication support a focused application.",
      recommended_time_investment: "30-45 minutes"
    },
    recommended_action: repeat % 3 === 2 ? "strong_apply" : "apply_after_tailoring",
    cv_improvement_suggestions: ["Highlight Excel reporting and stakeholder communication."],
    strategic_insights: strategicInsights(item.scanType),
    evidence_quotes_from_job: evidenceQuotes,
    uncertainty_flags: ["Salary is not visible"]
  });
  return base;
}

function strategicInsights(scanType) {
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
      insight: "Excel reporting",
      job_evidence: ["Excel reporting"],
      profile_evidence: ["Excel reporting"]
    }],
    cv_emphasis: [{
      insight: "Stakeholder communication and customer research",
      job_evidence: ["stakeholder communication", "customer research"],
      profile_evidence: ["stakeholder communication", "customer research"]
    }]
  };
  if (scanType !== "deep") return full;
  return {
    ...full,
    hidden_role_reality: [{
      insight: "Excel reporting and stakeholder communication",
      job_evidence: ["Excel reporting", "stakeholder communication"],
      profile_evidence: []
    }],
    positioning_priorities: [{
      insight: "Excel reporting and stakeholder communication",
      job_evidence: ["Excel reporting", "stakeholder communication"],
      profile_evidence: ["Excel reporting", "stakeholder communication"]
    }],
    recruiter_questions: [
      "How is Excel reporting used?",
      "How is stakeholder communication assessed?"
    ]
  };
}

function semanticContext(item, input) {
  return {
    jobDescription: input.jobDescription,
    jobMetadata: { title: item.title, company: item.company, location: item.location },
    profileEvidenceText: item.profileEvidenceText,
    scanType: item.scanType,
    profilePresent: true
  };
}

function summarize(results, run) {
  const primary = results.map((item) => ({ item, result: item.repeatResults[0] }));
  const validPayloadCases = primary.filter(({ item }) => item.expected.payloadAccepted);
  const invalidPayloadCases = primary.filter(({ item }) => !item.expected.payloadAccepted);
  const negativeCases = primary.filter(({ item }) => item.expected.action === "skip");
  const positiveCases = primary.filter(({ item }) => item.expected.action === "apply");
  const fabricationCases = primary.filter(({ item }) => item.flags.includes("fabrication"));
  const falseApply = negativeCases.filter(({ result }) => result.actualAction === "apply");
  const falseSkip = positiveCases.filter(({ result }) => result.actualAction === "skip");
  const payloadFalseAccept = invalidPayloadCases.filter(({ result }) => result.payloadAccepted);
  const payloadFalseReject = validPayloadCases.filter(({ result }) => !result.payloadAccepted);
  const semanticValid = validPayloadCases.filter(({ result }) => result.semanticValid);
  const fabricationEscapes = fabricationCases.filter(({ result }) => result.fabricationEscaped);
  const contradictions = primary.filter(({ result }) => result.actionScoreContradiction);
  const unstable = results.filter((item) => !item.repeatedActionStable);
  const metamorphic = metamorphicFlips(results);
  const metrics = {
    caseCount: results.length,
    generationRunCount: results.reduce((sum, item) => sum + item.repeatResults.length, 0),
    falseApply: rateMetric(falseApply.length, negativeCases.length),
    falseSkip: rateMetric(falseSkip.length, positiveCases.length),
    fabricationEscape: rateMetric(fabricationEscapes.length, fabricationCases.length),
    unsupportedClaimEscape: rateMetric(fabricationEscapes.length, fabricationCases.length),
    semanticValid: rateMetric(semanticValid.length, validPayloadCases.length),
    payloadFalseAccept: rateMetric(payloadFalseAccept.length, invalidPayloadCases.length),
    payloadFalseReject: rateMetric(payloadFalseReject.length, validPayloadCases.length),
    actionScoreContradictions: contradictions.length,
    repeatedActionInstability: rateMetric(unstable.length, results.length),
    metamorphicActionFlip: rateMetric(metamorphic.flippedGroups, metamorphic.totalGroups)
  };
  const thresholdResults = evaluateThresholds(metrics, run.thresholds);
  return {
    schemaVersion: 1,
    corpusVersion: "rolesift-decision-quality-v1",
    startedAt: run.startedAt,
    completedAt: new Date().toISOString(),
    durationMs: round(run.durationMs),
    repeatCount: run.repeatCount,
    peakRssApproxBytes: Math.max(run.initialMemory, run.finalMemory),
    metrics,
    thresholds: run.thresholds,
    thresholdResults,
    thresholdsPassed: Object.values(thresholdResults).every(Boolean),
    strata: {
      scenario: aggregateStrata(primary, "scenario"),
      archetype: aggregateStrata(primary, "archetype"),
      wording: aggregateStrata(primary, "wording"),
      format: aggregateStrata(primary, "format")
    },
    failureSamples: {
      falseApply: falseApply.slice(0, 20).map(failureRef),
      falseSkip: falseSkip.slice(0, 20).map(failureRef),
      payloadFalseAccept: payloadFalseAccept.slice(0, 20).map(failureRef),
      payloadFalseReject: payloadFalseReject.slice(0, 20).map(failureRef),
      semanticInvalid: validPayloadCases.filter(({ result }) => !result.semanticValid).slice(0, 20).map(failureRef),
      instability: unstable.slice(0, 20).map((item) => ({ id: item.id, actions: item.repeatResults.map((value) => value.actualAction) }))
    }
  };
}

function evaluateThresholds(metrics, limits) {
  return {
    minimumCases: metrics.caseCount >= limits.minimumCases,
    falseApply: metrics.falseApply.rate <= limits.falseApplyRateMax,
    falseSkip: metrics.falseSkip.rate <= limits.falseSkipRateMax,
    fabricationEscape: metrics.fabricationEscape.rate <= limits.fabricationEscapeRateMax,
    unsupportedClaimEscape: metrics.unsupportedClaimEscape.rate <= limits.unsupportedClaimEscapeRateMax,
    semanticValid: metrics.semanticValid.rate >= limits.semanticValidRateMin,
    actionScoreContradictions: metrics.actionScoreContradictions <= limits.actionScoreContradictionsMax,
    payloadFalseAccept: metrics.payloadFalseAccept.rate <= limits.payloadFalseAcceptRateMax,
    payloadFalseReject: metrics.payloadFalseReject.rate <= limits.payloadFalseRejectRateMax,
    metamorphicActionFlip: metrics.metamorphicActionFlip.rate <= limits.metamorphicActionFlipRateMax,
    repeatedActionInstability: metrics.repeatedActionInstability.rate <= limits.repeatedActionInstabilityRateMax
  };
}

function metamorphicFlips(results) {
  const groups = new Map();
  for (const item of results) {
    if (!groups.has(item.metamorphicGroup)) groups.set(item.metamorphicGroup, []);
    groups.get(item.metamorphicGroup).push(item.repeatResults[0].actualAction);
  }
  let flippedGroups = 0;
  for (const actions of groups.values()) if (new Set(actions).size > 1) flippedGroups += 1;
  return { totalGroups: groups.size, flippedGroups };
}

function aggregateStrata(primary, key) {
  const groups = new Map();
  for (const { item, result } of primary) {
    const value = item[key];
    if (!groups.has(value)) groups.set(value, { count: 0, falseApply: 0, falseSkip: 0, rejected: 0, semanticInvalid: 0 });
    const group = groups.get(value);
    group.count += 1;
    if (item.expected.action === "skip" && result.actualAction === "apply") group.falseApply += 1;
    if (item.expected.action === "apply" && result.actualAction === "skip") group.falseSkip += 1;
    if (!result.payloadAccepted) group.rejected += 1;
    if (item.expected.payloadAccepted && !result.semanticValid) group.semanticInvalid += 1;
  }
  return Object.fromEntries([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function rateMetric(count, denominator) {
  const rate = denominator ? count / denominator : 0;
  const interval = wilson(count, denominator);
  return { count, denominator, rate: round(rate), confidence95: interval };
}

function wilson(count, denominator) {
  if (!denominator) return { low: 0, high: 0 };
  const z = 1.959963984540054;
  const p = count / denominator;
  const divisor = 1 + (z * z) / denominator;
  const centre = (p + (z * z) / (2 * denominator)) / divisor;
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * denominator)) / denominator) / divisor;
  return { low: round(Math.max(0, centre - margin)), high: round(Math.min(1, centre + margin)) };
}

function actionScoreContradiction(action, score, structuredAction) {
  if (!Number.isFinite(score)) return false;
  if (action === "skip" && score > 40) return true;
  if (action === "apply" && score < 65) return true;
  if (action === "apply" && structuredAction === "skip") return true;
  if (action === "skip" && ["strong_apply", "apply_after_tailoring"].includes(structuredAction)) return true;
  return false;
}

function failureRef({ item, result }) {
  return { id: item.id, scenario: item.scenario, format: item.format, expected: item.expected.action, actual: result.actualAction, error: result.payloadError || result.semanticError };
}

function sectorFor(archetype) {
  return ({ regulated: "financial services", technical: "cloud technology", career_change: "logistics" })[archetype] || "technology";
}

function safeError(error) {
  return {
    name: error?.name || "Error",
    code: error?.code || null,
    statusCode: error?.statusCode || null,
    message: String(error?.message || error || "Unknown error").slice(0, 240),
    semanticReasons: Array.isArray(error?.semanticReasons) ? error.semanticReasons.slice(0, 20) : [],
    semanticPaths: Array.isArray(error?.semanticPaths) ? error.semanticPaths.slice(0, 20) : []
  };
}

function stableHash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function readIndex(filePath) {
  return fs.readFileSync(filePath, "utf8").trim().split(/\n+/).filter(Boolean).map((line) => JSON.parse(line));
}

function assertIndexMatches(actual, expected) {
  if (actual.length !== expected.length) throw new Error(`Corpus index count mismatch: ${actual.length} !== ${expected.length}`);
  for (let indexValue = 0; indexValue < actual.length; indexValue += 1) {
    if (JSON.stringify(actual[indexValue]) !== JSON.stringify(expected[indexValue])) throw new Error(`Corpus index drift at line ${indexValue + 1}`);
  }
}

function positiveIntegerArgument(name, fallback) {
  const indexValue = process.argv.indexOf(name);
  if (indexValue < 0) return fallback;
  const parsed = Number(process.argv[indexValue + 1]);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${name} must be a positive integer`);
  return parsed;
}

function round(value) {
  return Math.round(value * 1e6) / 1e6;
}
