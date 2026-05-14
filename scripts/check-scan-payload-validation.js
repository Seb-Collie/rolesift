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
  assertManualSourceMetadataAccepted();
  assertManualUnknownSourceMetadataAccepted();
  assertExpandedRestrictedCurrentJobAccepted();
  assertApprovedDirectSourceAccepted();
  assertRestrictedDirectSourceRejected();
  assertApprovedDirectRequiresTrustedUrl();
  assertCollapsedRestrictedCurrentJobRejected();
  assertLegacyRestrictedSourceWithoutModeRejected();

  console.log("PASS scan payload validation checks");
}

function assertManualSourceMetadataAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.sourceDomain, "www.linkedin.com");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
  assert.equal(input.descriptionState, "manual_paste");
  assert.equal(input.scanQuality, "manual_paste");
  assert.equal(input.extractionMethod, "manual_paste");
}

function assertManualUnknownSourceMetadataAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    source_url: "https://careers.example.com/jobs/graduate-analyst",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.sourceDomain, "careers.example.com");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
}

function assertExpandedRestrictedCurrentJobAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "user_initiated_expanded_current_job_scan");
  assert.equal(input.sourceDomain, "www.linkedin.com");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
  assert.equal(input.descriptionState, "expanded_likely");
  assert.equal(input.scanQuality, "expanded_current_job");
  assert.equal(input.extractionMethod, "user_initiated_expanded_dom");
}

function assertApprovedDirectSourceAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_url: "https://rolesift.com/preview/index.html",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "approved_direct_scan");
  assert.equal(input.sourceDomain, "rolesift.com");
  assert.equal(input.restrictedSource, false);
  assert.equal(input.eligibleForSharedJobInventory, true);
}

function assertRestrictedDirectSourceRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertApprovedDirectRequiresTrustedUrl() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_domain: "rolesift.com",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertCollapsedRestrictedCurrentJobRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "collapsed_detected",
    scan_quality: "partial_or_uncertain",
    extraction_method: "user_initiated_expanded_dom",
    job_text: validJobText()
  }, "SCAN_SOURCE_METADATA_INVALID", 400);
}

function assertLegacyRestrictedSourceWithoutModeRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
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

function validJobText() {
  return [
    "Graduate Product Analyst",
    "Company: Example Analytics",
    "Location: Manchester, hybrid",
    "About the role",
    "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
    "Requirements include analytical thinking, clear written communication, Excel, and willingness to learn SQL.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
    "Apply by 30 June 2026."
  ].join("\n");
}
