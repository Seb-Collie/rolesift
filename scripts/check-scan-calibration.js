const fs = require("node:fs");
const path = require("node:path");
const { normalizeAnalysisResult } = require("../api/analyze-job");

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

includesAll(promptText, requiredCalibrationConcepts, "Shared prompt");
includesAll(apiText, requiredCalibrationConcepts, "API prompt");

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

console.log(`PASS scan calibration prompt/schema fixtures (${fixtures.length} cases).`);
