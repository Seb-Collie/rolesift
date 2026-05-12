#!/usr/bin/env node

const assert = require("node:assert/strict");
const { validateAnalysisPayload } = require("../api/analyze-job");

main();

function main() {
  assertValidJobAccepted();
  assertTooShortRejectedBeforeModel();
  assertNonJobRejectedBeforeModel();
  assertListingRejectedBeforeModel();
  assertLongPayloadRejectedBeforeModel();

  console.log("PASS scan payload validation checks");
}

function assertValidJobAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    job_text: [
      "Graduate Product Analyst",
      "Company: Example Analytics",
      "Location: Manchester, hybrid",
      "About the role",
      "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
      "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
      "Requirements include analytical thinking, clear written communication, Excel, and willingness to learn SQL.",
      "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
      "Apply by 30 June 2026."
    ].join("\n")
  });
  assert.equal(input.scanType, "quick");
  assert.match(input.jobDescription, /Graduate Product Analyst/);
}

function assertTooShortRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    job_text: "Apply now"
  }, "NO_JOB_TEXT", 400);
}

function assertNonJobRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    job_text: [
      "About Example",
      repeated("We build useful software and publish company updates for customers around the world.", 10)
    ].join("\n")
  }, "JOB_TEXT_INVALID", 400);
}

function assertListingRejectedBeforeModel() {
  const listings = Array.from({ length: 12 }, (_, index) => [
    `Graduate Analyst ${index + 1}`,
    "London",
    "Apply"
  ].join("\n")).join("\n");
  assertRejectsPayload({
    scan_type: "quick",
    job_text: [
      "124 jobs found",
      listings
    ].join("\n")
  }, "JOB_LISTING_PAGE", 400);
}

function assertLongPayloadRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    job_text: [
      "Graduate Analyst",
      "Responsibilities include analysis and reporting.",
      "Requirements include communication and Excel.",
      repeated("A", 31_000)
    ].join("\n")
  }, "", 413);
}

function assertRejectsPayload(payload, code, statusCode) {
  try {
    validateAnalysisPayload(payload);
  } catch (error) {
    assert.equal(error.statusCode, statusCode);
    if (code) assert.equal(error.code, code);
    return;
  }
  throw new Error(`Expected payload to be rejected with ${code || statusCode}`);
}

function repeated(value, count) {
  return Array.from({ length: count }, () => value).join("\n");
}
