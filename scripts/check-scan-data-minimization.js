#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Metadata = require("../src/lib/jobMetadata");
const Shared = require("../src/lib/shared");
const { buildScanEventPayload } = require("../api/scan-events");
const { validateAnalysisPayload } = require("../api/analyze-job");
const { buildScannerFailureRecord } = require("../api/scanner-event");

const ADVERT_SENTINEL = "CANONICAL_ADVERT_ONLY_7f31";
const DIAGNOSTIC_SENTINEL = "DIAGNOSTIC_SNIPPET_NEVER_SEND_9ab2";

main();

function main() {
  for (const debug of [false, true]) assertMinimizedPayload(debug);
  assertPrivacySafeTelemetry();
  assertScannerEndpointMinimizesInput();
  assertSelectedTextUsesBoundedMinimum();
  assertPopupDebugRedactsRawSnippets();
  assertNoPageWorldOrRawDebugChannels();
  console.log("PASS scanner data minimization checks");
}

function assertScannerEndpointMinimizesInput() {
  const rawSentinel = "ENDPOINT_RAW_PAGE_TEXT_MUST_NOT_SURVIVE";
  const event = buildScannerFailureRecord({
    stage: "extraction",
    errorCode: "NO_JOB_TEXT",
    sourceDomain: "targetjobs.co.uk",
    provider: "targetjobs",
    scanType: "full",
    requestId: "endpoint-test",
    jobChars: 654,
    rawText: rawSentinel,
    message: rawSentinel,
    sourceUrl: `https://targetjobs.co.uk/jobs/private?text=${rawSentinel}`
  }, "00000000-0000-4000-8000-000000000123");
  assert.equal(JSON.stringify(event).includes(rawSentinel), false);
  assert.deepEqual(Object.keys(event).sort(), ["errorCode", "metadata", "provider", "requestId", "scanType", "sourceDomain", "userId"]);
  assert.deepEqual(Object.keys(event.metadata).sort(), ["failedStage", "jobChars"]);
}

function assertSelectedTextUsesBoundedMinimum() {
  const client = loadApiClient(false, []);
  const selectedText = "Responsibilities include weekly reporting, stakeholder updates, and checking data quality. Requirements include Excel, clear writing, teamwork, and attention to detail. Hybrid role in London with mentoring and pension.";
  assert.ok(selectedText.length >= 120 && selectedText.length < 500);
  const payload = client.buildAnalysisPayload({
    title: "Selected job section",
    company: "",
    description: selectedText,
    rawText: selectedText,
    sourceUrl: "https://targetjobs.co.uk/jobs/selected-123",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    scanInputModeSource: "manual_paste_form",
    restrictedSource: true,
    extractionMethod: "manual_paste",
    extractorId: "manual-paste"
  }, { backendUrl: "https://rolesift.com" }, "quick", "selected-section-test");
  assert.equal(payload.scan_input_mode, "manual_paste");
  assert.equal(validateAnalysisPayload(payload).jobDescription, selectedText, "120–499 character user-provided paste must survive client and backend preflight");
}

function assertPopupDebugRedactsRawSnippets() {
  installPopupGlobals();
  const popup = require("../src/popup/popup");
  const sanitized = popup.sanitizeScannerDebugDetails({
    jobDescriptionPreview: ADVERT_SENTINEL,
    manualPastePreview: ADVERT_SENTINEL,
    fallbackPreview: DIAGNOSTIC_SENTINEL,
    selectedCandidate: { preview: DIAGNOSTIC_SENTINEL, reason: "low-confidence" },
    topCandidatePreviews: [ADVERT_SENTINEL, DIAGNOSTIC_SENTINEL],
    jobDescriptionLength: 725
  });
  assert.equal(JSON.stringify(sanitized).includes(ADVERT_SENTINEL), false, "popup debug state must not retain raw advert snippets");
  assert.equal(JSON.stringify(sanitized).includes(DIAGNOSTIC_SENTINEL), false, "popup debug state must not retain diagnostic snippets");
  assert.equal(sanitized.jobDescriptionPreview, "[redacted]");
  assert.equal(sanitized.manualPastePreview, "[redacted]");
  assert.equal(sanitized.fallbackPreview, "[redacted]");
  assert.equal(sanitized.selectedCandidate.preview, "[redacted]");
  assert.deepEqual(sanitized.topCandidatePreviews, []);
  assert.equal(sanitized.jobDescriptionLength, 725);
}

function assertMinimizedPayload(debug) {
  const logs = [];
  const client = loadApiClient(debug, logs);
  const description = validJobText(`${ADVERT_SENTINEL} Responsibilities include reporting and stakeholder communication.`);
  const payload = client.buildAnalysisPayload({
    title: "Graduate Operations Analyst",
    company: "Example Operations",
    location: "London, United Kingdom",
    description,
    rawText: description,
    sourceUrl: "https://targetjobs.co.uk/jobs/graduate-operations-123",
    sourceMode: "user_initiated_expanded_current_job_scan",
    scanInputMode: "auto_current_job",
    scanInputModeSource: "current_job_helper",
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "structured_job_posting",
    aboutTheJobAnchorPreview: DIAGNOSTIC_SENTINEL,
    extractedAboutJobPreview: DIAGNOSTIC_SENTINEL,
    topCandidatePreviews: [DIAGNOSTIC_SENTINEL],
    topRejectedCandidatePreview: DIAGNOSTIC_SENTINEL,
    selectedCandidatePreview: DIAGNOSTIC_SENTINEL,
    fallbackPreview: DIAGNOSTIC_SENTINEL,
    aboutTheJobAnchorBoundingBox: { left: 1, top: 2, width: 3, height: 4, raw: DIAGNOSTIC_SENTINEL },
    aboutTheJobParentCandidates: [{ preview: DIAGNOSTIC_SENTINEL }],
    debugScanner: debug
  }, { backendUrl: "https://rolesift.com" }, "full", "minimize-test");

  const advertPaths = findValuePaths(payload, ADVERT_SENTINEL);
  assert.deepEqual(advertPaths, ["job_text"], "canonical advert text must occur exactly once in the API payload");
  assert.deepEqual(findValuePaths(payload, DIAGNOSTIC_SENTINEL), [], "diagnostic snippets must not enter the API payload");
  assert.equal(payload.jobDescription, undefined, "legacy duplicate job text must be removed");
  assert.equal(payload.cv_text, "", "the extension must not send raw CV text");
  assert.equal(payload.job_fit_profile, null, "the extension must not send a client-authored profile summary");
  const forbiddenPaths = allPaths(payload).filter((item) => /preview|bounding.?box|parentCandidates/i.test(item));
  assert.deepEqual(forbiddenPaths, [], `diagnostic payload fields must be absent: ${forbiddenPaths.join(", ")}`);
  assert.equal(JSON.stringify(logs).includes(ADVERT_SENTINEL), false, "logs must not contain raw advert text");
  assert.equal(JSON.stringify(logs).includes(DIAGNOSTIC_SENTINEL), false, "logs must not contain diagnostic snippets");
}

function assertPrivacySafeTelemetry() {
  const event = buildScanEventPayload({
    userId: "00000000-0000-4000-8000-000000000123",
    eventType: "scan_failed",
    errorCode: "NO_JOB_TEXT",
    sourceDomain: "targetjobs.co.uk",
    scanType: "full",
    metadata: {
      failedStage: "extraction",
      jobChars: 420,
      rawText: ADVERT_SENTINEL,
      preview: DIAGNOSTIC_SENTINEL,
      url: "https://targetjobs.co.uk/jobs/private-query"
    }
  });
  const serialized = JSON.stringify(event);
  assert.equal(serialized.includes(ADVERT_SENTINEL), false);
  assert.equal(serialized.includes(DIAGNOSTIC_SENTINEL), false);
  assert.equal(serialized.includes("private-query"), false);
  assert.equal(event.metadata.failedStage, "extraction");
  assert.equal(event.metadata.jobChars, 420);
}

function assertNoPageWorldOrRawDebugChannels() {
  const content = fs.readFileSync(path.join(__dirname, "..", "src", "content", "index.js"), "utf8");
  const current = fs.readFileSync(path.join(__dirname, "..", "src", "content", "currentJobScan.js"), "utf8");
  const background = fs.readFileSync(path.join(__dirname, "..", "src", "background", "index.js"), "utf8");
  assert.doesNotMatch(content, /rolesift:analytics/);
  assert.doesNotMatch(current, /ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_REQUEST/);
  assert.doesNotMatch(current, /localStorage\?\.getItem\?\.\("rolesift_debug_scanner"\)/);
  assert.match(background, /MAX_SCANNER_FAILURE_EVENTS = 50/);
  assert.match(background, /sourceDomain[\s\S]*jobChars/);
}

function loadApiClient(debug, logs) {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "apiClient.js"), "utf8");
  const debugConsole = { debug: (...args) => logs.push(args), log: (...args) => logs.push(args), warn: (...args) => logs.push(args), error: (...args) => logs.push(args) };
  const context = {
    console: debugConsole,
    window: {
      console: debugConsole,
      RoleSiftShared: Shared,
      RoleSiftDomainPolicy: DomainPolicy,
      RoleSiftJobMetadata: Metadata,
      RoleSiftScanContext: require("../src/lib/scanContext"),
      RoleSiftBuildInfo: {},
      localStorage: { getItem: () => debug ? "1" : "" }
    },
    self: {}
  };
  context.globalThis = context.window;
  vm.runInNewContext(source, context, { filename: "src/lib/apiClient.js" });
  return context.window.RoleSiftApiClient;
}

function installPopupGlobals() {
  global.document = { getElementById: () => null };
  global.window = { RoleSiftBuildInfo: {} };
  global.navigator = {};
  global.RoleSiftShared = Shared;
  global.RoleSiftDomainPolicy = DomainPolicy;
  global.RoleSiftJobMetadata = Metadata;
  global.RoleSiftScanContext = require("../src/lib/scanContext");
  global.chrome = {};
}

function validJobText(extra) {
  return [
    "About the role", extra,
    "You will analyse operational data, prepare weekly reports, investigate issues, and communicate clear recommendations to stakeholders.",
    "Responsibilities include maintaining dashboards, documenting processes, coordinating follow-up actions, and checking data quality.",
    "Requirements include Excel, analytical thinking, clear written communication, teamwork, organisation, and attention to detail.",
    "The role is full-time and hybrid in London. Benefits include mentoring, pension, training, and a structured graduate development programme."
  ].join("\n\n").repeat(2);
}

function findValuePaths(value, needle, pathParts = []) {
  const matches = [];
  if (typeof value === "string" && value.includes(needle)) matches.push(pathParts.join("."));
  else if (Array.isArray(value)) value.forEach((item, index) => matches.push(...findValuePaths(item, needle, [...pathParts, String(index)])));
  else if (value && typeof value === "object") Object.entries(value).forEach(([key, item]) => matches.push(...findValuePaths(item, needle, [...pathParts, key])));
  return matches.sort();
}

function allPaths(value, pathParts = []) {
  if (!value || typeof value !== "object") return [];
  const paths = [];
  for (const [key, item] of Object.entries(value)) {
    const next = [...pathParts, key];
    paths.push(next.join("."));
    paths.push(...allPaths(item, next));
  }
  return paths;
}
