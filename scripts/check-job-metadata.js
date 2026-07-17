#!/usr/bin/env node

const assert = require("node:assert/strict");
const Metadata = require("../src/lib/jobMetadata");
const { validateAnalysisPayload } = require("../api/analyze-job");

run();

function run() {
  testSanitizerRejectsPageChrome();
  testSanitizerKeepsRealMetadata();
  testServerPayloadMetadataNormalization();
  console.log("PASS job metadata checks");
}

function testSanitizerRejectsPageChrome() {
  assert.equal(Metadata.sanitizeJobTitle("0 notifications"), "");
  assert.equal(Metadata.sanitizeJobTitle("Jobs & opportunities"), "");
  assert.equal(Metadata.sanitizeJobTitle("Recommended jobs"), "");
  assert.equal(Metadata.sanitizeJobTitle("In-office expectations"), "");
  assert.equal(Metadata.sanitizeJobTitle("Pay and benefits"), "");
  assert.equal(Metadata.sanitizeJobTitle("Minimum requirements"), "");
  assert.equal(Metadata.firstUsefulJobTitle(["0 notifications", "Jobs & opportunities", "Graduate Product Analyst"]), "Graduate Product Analyst");
  assert.equal(Metadata.sanitizeCompanyName("Notifications"), "");
  assert.equal(Metadata.sanitizeCompanyName("Pay and benefits"), "");
  assert.equal(Metadata.sanitizeCompanyName("I'm interested"), "");
  assert.equal(Metadata.sanitizeCompanyName("Refer a friend"), "");
  assert.equal(Metadata.sanitizeCompanyName("Apply for this job"), "");
  assert.equal(Metadata.sanitizeCompanyName("Who we are"), "");
  assert.equal(Metadata.sanitizeCompanyName("Qualifications"), "");
  assert.equal(Metadata.sanitizeCompanyName("Requirements"), "");
}

function testSanitizerKeepsRealMetadata() {
  assert.equal(Metadata.sanitizeJobTitle("Sales Development Representative - LinkedIn"), "Sales Development Representative");
  assert.equal(Metadata.sanitizeJobTitle("Graduate Operations Analyst | targetjobs"), "Graduate Operations Analyst");
  assert.equal(Metadata.sanitizeCompanyName("TikTok"), "TikTok");
  assert.equal(Metadata.sanitizeCompanyName("Automated Creative"), "Automated Creative");
}

function testServerPayloadMetadataNormalization() {
  const payload = validateAnalysisPayload({
    job_text: validJobText(),
    scan_type: "quick",
    source_mode: "manual_paste",
    job_title: "0 notifications",
    company: "Notifications",
    processing_consent: true
  });
  assert.equal(payload.jobMetadata.title, "");
  assert.equal(payload.jobMetadata.company, "");

  const good = validateAnalysisPayload({
    job_text: validJobText(),
    scan_type: "quick",
    source_mode: "manual_paste",
    job_title: "Graduate Data Analyst",
    company: "Example Analytics",
    processing_consent: true
  });
  assert.equal(good.jobMetadata.title, "Graduate Data Analyst");
  assert.equal(good.jobMetadata.company, "Example Analytics");
}

function validJobText() {
  return [
    "About the role",
    "You will analyse product usage, build reports, and communicate findings to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
    "Requirements include analytical thinking, clear written communication, and willingness to learn SQL.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme."
  ].join("\n");
}
