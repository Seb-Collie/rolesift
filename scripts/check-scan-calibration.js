const fs = require("node:fs");
const path = require("node:path");
const { buildLegacyAnalysisFromStructuredScanAnalysis, buildProviderPrompt, normalizeAnalysisResult } = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

const repoRoot = path.resolve(__dirname, "..");
const promptPath = path.join(repoRoot, "src", "prompts", "jobAnalysisPrompt.js");
const apiPath = path.join(repoRoot, "api", "analyze-job.js");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function includesAll(source, snippets, label) {
  const lower = source.toLowerCase();
  for (const snippet of snippets) {
    assert(lower.includes(snippet.toLowerCase()), `${label} is missing calibration instruction: ${snippet}`);
  }
}

const promptText = fs.readFileSync(promptPath, "utf8");
const apiText = fs.readFileSync(apiPath, "utf8");

const requiredCalibrationConcepts = [
  "hard blockers",
  "strong requirements",
  "trainable gaps",
  "nice-to-have",
  "missing profile evidence",
  "Low Fit only",
  "student, graduate",
  "senior or specialist",
  "recruiter reality check",
  "right-to-work",
  "mandatory language"
];

assert(/server-side only/i.test(promptText), "Client prompt module should not expose raw scan prompt text.");
assert(!/Return this exact JSON structure|Applicant profile:|Job posting:/i.test(promptText), "Client prompt module must not expose the raw scan prompt.");
includesAll(apiText, requiredCalibrationConcepts, "API prompt");

const runtimePromptInput = {
  scanType: "full",
  jobDescription: "Graduate analyst role. Responsibilities include Excel reporting, stakeholder communication, and customer research. Requirements include a degree or equivalent experience and willingness to learn SQL. This is a permanent role based in London with structured training and mentoring for recent graduates.",
  jobFitProfile: {
    education_level: "Undergraduate degree",
    skills: ["Excel", "stakeholder communication"],
    experience_summary: ["University analytics project"]
  },
  jobMetadata: { title: "Graduate Analyst", company: "Example Co", location: "London" },
  preferences: {}
};
const runtimePrompt = JSON.parse(buildProviderPrompt(runtimePromptInput, runtimePromptInput));
assert(Array.isArray(runtimePrompt.calibrationInstructions), "Runtime prompt must include calibration instructions.");
includesAll(runtimePrompt.calibrationInstructions.join("\n"), requiredCalibrationConcepts, "runtime API prompt");

const fixtures = [
  {
    name: "student SDR with missing CRM tool is not crushed by a trainable gap",
    input: {
      overallVerdict: "competitive_fit",
      overallScore: 68,
      confidence: "medium",
      calibration: {
        trainableGaps: ["CRM platform evidence is not visible."],
        transferableEvidence: ["Customer-facing society leadership and commercial coursework."],
        recruiterRealityCheck: [
          {
            gap: "CRM platform evidence",
            category: "trainable_gap",
            recruiterImpact: "low",
            reasoning: "For an entry-level SDR role, CRM tooling is usually teachable if sales motivation is evidenced.",
            mitigation: "Lead with customer-facing evidence and willingness to learn the CRM."
          }
        ]
      }
    },
    expect(result) {
      assert(result.fitBand === "Competitive Fit", "Expected Competitive Fit band for trainable SDR gap fixture.");
      assert(result.decisionVerdict === "apply", "Expected Competitive Fit to map to an apply/priority decision.");
      assert(result.trainableGaps.some((item) => /CRM/i.test(item)), "Expected CRM to remain a trainable gap.");
      assert(!result.hardBlockers.length, "Expected no hard blockers for missing CRM fixture.");
    }
  },
  {
    name: "mandatory right-to-work gap remains a hard blocker",
    input: {
      overallVerdict: "low_fit",
      overallScore: 22,
      confidence: "high",
      calibration: {
        hardBlockers: ["The listing requires existing UK right-to-work and the profile does not evidence it."],
        recruiterRealityCheck: [
          {
            gap: "Right-to-work evidence",
            category: "hard_blocker",
            recruiterImpact: "high",
            reasoning: "This can be an eligibility screen rather than a trainable skill.",
            mitigation: "Only apply if work authorisation is already true or sponsorship is explicitly available."
          }
        ]
      }
    },
    expect(result) {
      assert(result.fitBand === "Low Fit", "Expected Low Fit for hard blocker fixture.");
      assert(result.decisionVerdict === "skip", "Expected hard blocker fixture to map to skip.");
      assert(result.hardBlockers.some((item) => /right-to-work/i.test(item)), "Expected right-to-work hard blocker.");
    }
  },
  {
    name: "limited profile data lowers confidence without forcing low fit",
    input: {
      overallVerdict: "possible_fit",
      overallScore: 58,
      confidence: "low",
      calibration: {
        scoreRationale: "Fit is plausible but profile evidence is thin, so confidence is low.",
        trainableGaps: ["Exact analytics tool evidence is not visible."],
        transferableEvidence: ["Coursework suggests adjacent analytical ability."]
      }
    },
    expect(result) {
      assert(result.fitBand === "Possible Fit", "Expected Possible Fit for limited profile fixture.");
      assert(result.confidence === "low", "Expected limited profile fixture to keep low confidence.");
      assert(result.decisionVerdict === "maybe", "Expected possible fit to remain maybe, not skip.");
    }
  },
  {
    name: "student applying to senior role remains stricter",
    input: {
      overallVerdict: "stretch_fit",
      overallScore: 38,
      confidence: "medium",
      calibration: {
        strongRequirements: ["5+ years direct ownership experience."],
        hardBlockers: ["Seniority appears clearly above the saved profile level."],
        recruiterRealityCheck: [
          {
            gap: "5+ years senior ownership",
            category: "strong_requirement",
            recruiterImpact: "high",
            reasoning: "This is a real screening risk for a student profile.",
            mitigation: "Apply only with unusually strong adjacent evidence or a referral."
          }
        ]
      }
    },
    expect(result) {
      assert(result.fitBand === "Stretch Fit", "Expected Stretch Fit for seniority gap fixture.");
      assert(result.decisionVerdict === "maybe", "Expected Stretch Fit to be a conditional maybe rather than fake optimism.");
      assert(result.recruiterRealityCheck.some((item) => item.recruiterImpact === "high"), "Expected seniority recruiter impact to be preserved.");
    }
  }
];

for (const fixture of fixtures) {
  const result = normalizeAnalysisResult(fixture.input, "fixture", { scanType: "full" });
  fixture.expect(result);
}

const premiumLeakFixture = {
  overallVerdict: "possible_fit",
  overallScore: 61,
  lockedPreviews: [
    {
      title: "Model supplied locked detail",
      teaser: "This contains a specific recruiter risk that should not appear in Starter."
    }
  ],
  recruiter_red_flags: ["Specific recruiter red flag"],
  biggest_rejection_risk: {
    risk: "Specific rejection risk",
    reasoning: "Premium reasoning"
  },
  application_roi: {
    score: 8,
    reasoning: "Premium ROI reasoning"
  },
  screening_risks: [
    {
      risk: "Profile-aware screening risk",
      why_it_matters: "Premium risk detail"
    }
  ],
  cv_emphasis: [
    {
      point: "Profile-aware emphasis",
      reason: "Premium tailoring detail"
    }
  ],
  application_strategy: {
    summary: "Deep strategy summary",
    steps: ["Deep strategy step"],
    recruiter_questions: ["Deep recruiter question"]
  },
  pro_strategy: {
    hidden_role_reality: "Hidden role detail",
    tailoring_priority_heatmap: [
      {
        area: "CV area",
        reason: "Deep heatmap reason"
      }
    ]
  },
  deepDive: {
    expectationAudit: ["Deep expectation detail"],
    positioningStrategy: ["Deep positioning detail"]
  },
  tailoredOutreachMessage: "Deep outreach message",
  interviewPrep: ["Deep interview prep"],
  finalRecommendation: "Deep final recommendation"
};

const quickTierResult = normalizeAnalysisResult(premiumLeakFixture, "fixture", { scanType: "quick" });
assert(quickTierResult.plusAnalysis === null, "Quick result must not expose Plus analysis.");
assert(quickTierResult.proStrategy === null, "Quick result must not expose Pro strategy.");
assert(quickTierResult.deepDive === null, "Quick result must not expose deep dive content.");
assert(!quickTierResult.screeningRisks.length, "Quick result must not expose screening risks.");
assert(!quickTierResult.cvEmphasis.length, "Quick result must not expose CV emphasis.");
assert(!quickTierResult.applicationStrategy.length, "Quick result must not expose strategy steps.");
assert(!quickTierResult.interviewPrep.length, "Quick result must not expose interview prep.");
assert(!quickTierResult.finalRecommendation, "Quick result must not expose final recommendation.");
assert(
  !quickTierResult.lockedPreviews.some((item) => /specific recruiter risk|model supplied/i.test(`${item.title} ${item.teaser}`)),
  "Quick locked previews must use safe built-in teaser copy, not model-supplied premium content."
);

const fullTierResult = normalizeAnalysisResult(premiumLeakFixture, "fixture", { scanType: "full" });
assert(fullTierResult.plusAnalysis && fullTierResult.plusAnalysis.recruiterRedFlags.length === 1, "Full result should retain Plus analysis.");
assert(fullTierResult.proStrategy === null, "Full result must not expose Pro strategy.");
assert(fullTierResult.deepDive === null, "Full result must not expose deep dive content.");
assert(!fullTierResult.applicationStrategy.length, "Full result must not expose deep strategy steps.");
assert(!fullTierResult.interviewPrep.length, "Full result must not expose interview prep.");
assert(!fullTierResult.finalRecommendation, "Full result must not expose final recommendation.");

const conservativeActionFixture = validStructuredScanAnalysis({
  matched_skills: ["SQL", "Excel", "Python", "dashboards", "stakeholder communication", "product analytics"],
  missing_skills: [],
  transferable_skills: ["Analytics internship"],
  hard_blockers: [],
  soft_risks: [],
  education_match_evidence: strongMatchEvidence("Relevant degree"),
  experience_match_evidence: strongMatchEvidence("Relevant internship"),
  skills_match_evidence: strongMatchEvidence("SQL and analytics evidence"),
  seniority_risk: { level: "low", summary: "The role is graduate-level.", evidence: "Graduate programme" },
  competition_risk: { level: "low", summary: "The evidence is competitive.", evidence: "Entry-level programme" },
  application_roi: { level: "high", reasoning: "The evidence is strong.", recommended_time_investment: "45 minutes" },
  recommended_action: "save_for_later",
  uncertainty_flags: []
});
const conservativeActionResult = buildLegacyAnalysisFromStructuredScanAnalysis(conservativeActionFixture, { scanType: "full" });
assert(conservativeActionResult.overallScore >= 80, "Strong grounded evidence must not be capped by the model action.");
assert(conservativeActionResult.overallVerdict === "apply", "Strong grounded evidence should produce the canonical Apply verdict.");
assert(conservativeActionResult.structuredScanAnalysis.recommended_action === "strong_apply", "The backend must replace a contradictory conservative model action.");
assert(/^Prioritise this/i.test(conservativeActionResult.recommendedNextStep), "Canonical verdict and next action must remain consistent.");

const completeExtractionResult = buildLegacyAnalysisFromStructuredScanAnalysis(conservativeActionFixture, {
  scanType: "full",
  scanQuality: "expanded_current_job",
  descriptionState: "expanded_current_job"
});
const partialExtractionResult = buildLegacyAnalysisFromStructuredScanAnalysis(conservativeActionFixture, {
  scanType: "full",
  scanQuality: "partial_or_uncertain",
  descriptionState: "partial_visible_fragment"
});
assert(completeExtractionResult.confidence === "high", "Complete grounded extraction should retain high confidence.");
assert(partialExtractionResult.confidence === "low", "Partial or uncertain extraction must cap confidence at low.");

console.log(`PASS scan calibration prompt/schema fixtures (${fixtures.length} cases + tier gating + conservative action consistency).`);

function strongMatchEvidence(signal) {
  return {
    status: "strong",
    summary: `${signal} is a strong match.`,
    profile_evidence: [signal],
    job_evidence: [signal]
  };
}
