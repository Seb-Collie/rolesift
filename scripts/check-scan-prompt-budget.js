#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  MAX_PROMPT_JOB_DESCRIPTION_CHARS,
  SCAN_ANALYSIS_PIPELINE_VERSION,
  buildProviderPrompt,
  buildScanBillingFingerprint,
  buildScanCacheKey,
  cachedResultUsesCurrentPipeline,
  preparePromptInput
} = require("../api/analyze-job");
const { budgetJobDescriptionForPrompt } = require("../api/scan-prompt-budget");

main();

function main() {
  const fixturePath = path.join(__dirname, "fixtures", "scanner-analysis", "long-company-intro-late-requirements.txt");
  const template = fs.readFileSync(fixturePath, "utf8");
  const intro = "Example Systems builds dependable workflow software for organisations around the world. Its history, values, partnerships, community programmes, offices, and product philosophy provide general company background for prospective applicants.\n\n";
  const jobDescription = template.replace("{{REPEAT_COMPANY_INTRO_180}}", intro.repeat(100));
  assert.ok(jobDescription.length > MAX_PROMPT_JOB_DESCRIPTION_CHARS.deep);
  assert.ok(jobDescription.length < 30_000);

  const sentinels = [
    "Responsibilities",
    "Qualifications",
    "Requirements",
    "Applicants must already have unrestricted right to work in the United Kingdom.",
    "We cannot provide visa sponsorship for this role.",
    "Own the weekly product usage report",
    "analytical problem solving",
    "available to start in September"
  ];

  for (const scanType of ["quick", "full", "deep"]) {
    const first = budgetJobDescriptionForPrompt(jobDescription, scanType);
    const second = budgetJobDescriptionForPrompt(jobDescription, scanType);
    assert.equal(first, second, `${scanType} budgeting must be deterministic`);
    assert.ok(first.length <= MAX_PROMPT_JOB_DESCRIPTION_CHARS[scanType], `${scanType} exceeded its character budget`);
    for (const sentinel of sentinels) assert.ok(first.includes(sentinel), `${scanType} omitted ${sentinel}`);
    assert.equal(first.indexOf("Responsibilities") < first.indexOf("Requirements"), true);
    assert.equal(first.match(/Applicants must already have unrestricted right to work/g)?.length, 1);
    assert.equal(jobDescription.slice(0, MAX_PROMPT_JOB_DESCRIPTION_CHARS[scanType]).includes("visa sponsorship"), false);

    const input = analysisInput(jobDescription, scanType);
    const prepared = preparePromptInput(input);
    const parsedPrompt = JSON.parse(buildProviderPrompt(input, prepared));
    assert.equal(parsedPrompt.jobDescription, first);
  }

  const shortText = "Graduate analyst role. Responsibilities include weekly reporting. Requirements include Excel and communication. Applicants need the right to work in the UK.";
  assert.equal(budgetJobDescriptionForPrompt(shortText, "quick"), shortText);

  const unheaded = `${intro.repeat(100).replace(/\n/g, " ")} Applicants must already hold unrestricted right to work in the United Kingdom. Visa sponsorship is not available.`;
  const unheadedQuick = budgetJobDescriptionForPrompt(unheaded, "quick");
  assert.match(unheadedQuick, /unrestricted right to work in the United Kingdom/);
  assert.match(unheadedQuick, /Visa sponsorship is not available/);

  const cacheInput = analysisInput(jobDescription, "full");
  const cacheKey = buildScanCacheKey("user-a", cacheInput);
  assert.equal(buildScanCacheKey("user-a", cacheInput).jobFingerprint, cacheKey.jobFingerprint);
  assert.equal(typeof buildScanBillingFingerprint("user-a", cacheInput, cacheKey), "string");
  assert.equal(cachedResultUsesCurrentPipeline({ roleSiftMeta: { pipelineVersion: SCAN_ANALYSIS_PIPELINE_VERSION } }), true);
  assert.equal(cachedResultUsesCurrentPipeline({ roleSiftMeta: { pipelineVersion: "rolesift_scan_pipeline_v1" } }), false);
  assert.equal(cachedResultUsesCurrentPipeline({}), false);

  console.log("PASS section-aware scan prompt budgeting and pipeline cache version checks");
}

function analysisInput(jobDescription, scanType) {
  return {
    scanType,
    jobDescription,
    cvText: "",
    jobFitProfile: null,
    jobMetadata: {
      title: "Graduate Product Analyst",
      company: "Example Systems"
    },
    preferences: {},
    scanInputMode: "manual_paste",
    sourceMode: "manual_paste",
    sourceUrl: "https://example.test/jobs/graduate-product-analyst"
  };
}
