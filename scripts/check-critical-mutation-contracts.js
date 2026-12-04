#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const { extractBearerToken, requireSupabaseUser } = require("../api/supabase-auth");
const {
  buildLegacyAnalysisFromStructuredScanAnalysis,
  repairStructuredScanSemantics,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assert.equal(extractBearerToken({ headers: { authorization: "Bearer valid-token" } }), "valid-token");
  assert.equal(extractBearerToken({ headers: { authorization: "Basic dXNlcjpwYXNz" } }), "");
  assert.equal(extractBearerToken({ headers: { authorization: "Bearer" } }), "");
  assert.equal(extractBearerToken({ headers: {} }), "");

  // Unknown provider status bypasses the early polarity correction; mandatory
  // coverage must still reconcile seniority after establishing a real shortfall.
  // Keep partial (the original fixture) as well as the other valid statuses.
  for (const status of ["strong", "partial", "unknown", "weak"]) {
    assertPostCoverageSeniorityReconciliation(status);
    assertPostCoverageSeniorityReconciliation(status, true);
  }

  await assert.rejects(
    () => requireSupabaseUser({ headers: {} }),
    (error) => error.statusCode === 401,
    "missing authentication must fail before any provider request"
  );

  const previousFetch = global.fetch;
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mutation-auth.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mutation-anon-key";
  try {
    global.fetch = async () => response(401, { message: "invalid token" });
    await assert.rejects(
      () => requireSupabaseUser({ headers: { authorization: "Bearer invalid-token" } }),
      (error) => error.statusCode === 401 && /invalid or expired/i.test(error.message),
      "provider-rejected tokens must not authenticate"
    );

    global.fetch = async () => response(200, { email: "missing-id@example.test" });
    await assert.rejects(
      () => requireSupabaseUser({ headers: { authorization: "Bearer malformed-user" } }),
      (error) => error.statusCode === 401 && /invalid auth user/i.test(error.message),
      "provider responses without a user id must not authenticate"
    );
  } finally {
    global.fetch = previousFetch;
    restore("NEXT_PUBLIC_SUPABASE_URL", previousUrl);
    restore("NEXT_PUBLIC_SUPABASE_ANON_KEY", previousKey);
  }
  console.log("PASS critical mutation contracts");
}

function assertPostCoverageSeniorityReconciliation(providerExperienceStatus, consistentSeniorContext = false) {
  const context = {
    jobDescription: [
      consistentSeniorContext ? "Senior Platform Engineer in technology." : "Graduate programme for a Product Analyst in technology.",
      "Responsibilities include analyse product usage and communicate insight to stakeholders.",
      "Qualifications include Excel, analytical problem solving, and willingness to learn SQL.",
      "Relevant project experience is considered.",
      "The role is based in London, United Kingdom. Own the weekly product usage report and work with customer teams.",
      "This senior role manages twelve engineers and requires eight years of platform leadership experience."
    ].join(" "),
    jobMetadata: { title: "Senior Platform Engineer", company: "Example Cloud", location: "London, United Kingdom" },
    profileEvidenceText: "Final-year business and analytics student. University analytics project. Customer-facing internship with basic CRM reporting. Relevant project experience. Excel. Stakeholder communication. Graduate internship and university project experience only.",
    scanType: "full",
    profilePresent: true
  };
  const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({
    ...(consistentSeniorContext ? { seniority_risk: {
      level: "low",
      summary: "This senior role manages twelve engineers",
      evidence: "This senior role manages twelve engineers"
    } } : {}),
    experience_match_evidence: {
      status: providerExperienceStatus,
      summary: "Relevant project experience is considered; Relevant project experience.",
      job_evidence: ["Relevant project experience is considered"],
      profile_evidence: ["Relevant project experience"]
    }
  })), context);
  validateStructuredScanSemantics(repaired, context);
  assert.equal(repaired.experience_match_evidence.status, "weak");
  assert.equal(repaired.seniority_risk.level, "high", `mandatory reconciliation must update seniority risk after ${providerExperienceStatus} provider experience`);
  assert.notEqual(buildLegacyAnalysisFromStructuredScanAnalysis(repaired, context).overallVerdict, "apply");
}

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; }
  };
}

function restore(key, value) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
