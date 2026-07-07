#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ScanContext = require("../src/lib/scanContext");

const root = path.resolve(__dirname, "..");
const popup = fs.readFileSync(path.join(root, "src/popup/popup.js"), "utf8");
const background = fs.readFileSync(path.join(root, "src/background/index.js"), "utf8");
const content = fs.readFileSync(path.join(root, "src/content/index.js"), "utf8");
const currentJobScan = fs.readFileSync(path.join(root, "src/content/currentJobScan.js"), "utf8");
const universal = fs.readFileSync(path.join(root, "src/content/extractors/universalJobPosting.js"), "utf8");

assertDelayedResponseRejectedAfterNavigation();
assertSameUrlJobReplacementRejected();
assertSameUrlVisibleJobReplacementRejectedByBackgroundLiveContext();
assertHarmlessCanonicalUrlNormalizationPasses();
assertRequestIdentityCannotCrossResponses();
assertPopupAndContentValidateBeforeRender();
assertFrameAndJsonLdSelectionUseActiveIdentity();

console.log("PASS popup scan context race checks");

function context(url, job, requestId = "scan-1") {
  return ScanContext.create({ tabId: 7, url, sourceRoute: "popup_current_job", requestId, job });
}

function assertDelayedResponseRejectedAfterNavigation() {
  const jobA = { title: "Job A", company: "Example", description: "Role A responsibilities and requirements. ".repeat(12) };
  const jobB = { title: "Job B", company: "Example", description: "Role B responsibilities and requirements. ".repeat(12) };
  const started = context("https://www.linkedin.com/jobs/view/111", jobA);
  const navigated = context("https://www.linkedin.com/jobs/view/222", jobB);
  assert.equal(ScanContext.matches(started, navigated), false, "a delayed Job A response must fail after SPA navigation to Job B");
}

function assertSameUrlJobReplacementRejected() {
  const url = "https://jobs.example/apply/current";
  const started = context(url, { title: "Job A", company: "Example", description: "A".repeat(400) });
  const replaced = context(url, { title: "Job B", company: "Example", description: "B".repeat(400) });
  assert.equal(ScanContext.matches(started, replaced), false, "same-route SPA replacement must be caught by title/content identity");
}

function assertSameUrlVisibleJobReplacementRejectedByBackgroundLiveContext() {
  const url = "https://jobs.example/apply/current?utm_source=newsletter";
  const started = ScanContext.create({
    tabId: 7,
    frameId: 0,
    url,
    sourceRoute: "popup_current_job",
    requestId: "same-url-spa",
    job: {
      title: "Graduate Data Analyst",
      company: "Example Analytics",
      description: "Analyse customer usage, maintain dashboards, and communicate insight to product teams. ".repeat(8)
    }
  });
  const liveReplacement = ScanContext.create({
    tabId: 7,
    frameId: 0,
    url: "https://jobs.example/apply/current",
    sourceRoute: "popup_current_job",
    requestId: "same-url-spa",
    job: {
      title: "Graduate Marketing Associate",
      company: "Example Analytics",
      description: "Plan campaigns, write customer emails, and report channel performance to marketing leads. ".repeat(8)
    }
  });
  assert.equal(ScanContext.pageMatches(started, liveReplacement), true, "same canonical page can still pass URL-level checks");
  assert.equal(ScanContext.matches(started, liveReplacement), false, "background live content validation must reject changed title/content on the same canonical URL");
  assert.match(background, /const completedContext = await validateLiveScanContext\(scanContext,\s*\{\s*requireVisibleContent:\s*true,\s*job\s*\}\)/, "completed backend responses must require live visible-content validation");
  assert.match(background, /target:\s*\{\s*tabId:\s*Number\(tab\.id\),\s*allFrames:\s*true\s*\},\s*files:\s*SAFE_CURRENT_JOB_SCRIPT_FILES/s, "background live validation must use the safe current-job helper bundle");
  assert.match(background, /func:\s*rolesiftReadLiveVisibleJobFrame/, "background live validation must re-read the visible job from the tab");
  assert.match(background, /liveContexts\.find\(\(current\) => ScanContext\.matches\(expected,\s*current\)\)/, "background live validation must compare full scan identity, not just page URL");
}

function assertHarmlessCanonicalUrlNormalizationPasses() {
  const started = context("https://jobs.example/apply/current/?utm_source=newsletter&ref=feed", {
    title: "Graduate Analyst",
    company: "Example",
    description: "Requirements and responsibilities. ".repeat(20)
  });
  const normalized = context("https://jobs.example/apply/current", {
    title: "Graduate Analyst",
    company: "Example",
    description: "Requirements and responsibilities. ".repeat(20)
  });
  assert.equal(ScanContext.matches(started, normalized), true, "tracking params and trailing slash normalization must not mark the same visible job stale");
}

function assertRequestIdentityCannotCrossResponses() {
  const job = { title: "Analyst", company: "Example", description: "Requirements and responsibilities. ".repeat(15) };
  const first = context("https://jobs.example/123", job, "scan-a");
  const second = context("https://jobs.example/123", job, "scan-b");
  assert.equal(ScanContext.matches(first, second), false, "a response from request A must not satisfy request B");
}

function assertPopupAndContentValidateBeforeRender() {
  assert.match(content, /invalidateActiveScanForContextChange\(\)[\s\S]*lastKnownPageUrl = window\.location\.href/, "SPA URL changes should invalidate the active request immediately");
  assert.match(content, /scanContext,[\s\S]*job:\s*scanJob[\s\S]*RoleSiftScanContext\.matches\(scanContext, liveRenderContext\)/, "content scans should submit and revalidate the immutable context");
  assert.match(content, /RoleSiftScanContext\.matches\(scanContext, response\?\.scanContext/, "content rendering should require the echoed response context");
  assert.match(popup, /revalidateCurrentJobScanContext\(scanContext\)[\s\S]*type:\s*"SCAN_JOB",[\s\S]*scanContext/, "popup should re-extract and validate context before submission");
  assert.match(popup, /revalidateCurrentJobScanContext\(scanContext\)[\s\S]*RoleSiftScanContext\.matches\(scanContext, response\?\.scanContext/, "popup should re-extract and validate context before rendering");
}

function assertFrameAndJsonLdSelectionUseActiveIdentity() {
  const active = ScanContext.create({ url: "https://www.linkedin.com/jobs/view/111", title: "Active Analyst", contentHash: "" });
  const current = ScanContext.candidateAffinity({ url: "https://www.linkedin.com/jobs/view/111", title: "Active Analyst" }, active);
  const recommended = ScanContext.candidateAffinity({ url: "https://www.linkedin.com/jobs/view/222", title: "Recommended Director" }, active);
  assert.equal(current.conflict, false);
  assert.ok(current.score > recommended.score, "active job identity must outrank recommended content");
  assert.equal(recommended.conflict, true, "a conflicting recommended job ID must be rejected");
  assert.match(popup, /filter\(\(frame\) => frameMatchesTargetIdentity\(frame, targetUrl\)\)/, "frame aggregation should filter against the active target identity");
  assert.match(popup, /const topFrameDiff = Number\(Boolean\(b\.isTopFrame\)\)/, "valid active top-frame content should outrank unrelated child frames");
  assert.match(currentJobScan, /identityScore[\s\S]*identityConflict/, "current-job JSON-LD selection should rank active identity before completeness");
  assert.match(universal, /ambiguous-jobposting-identity/, "universal multi-JSON-LD extraction should reject identity ambiguity");
}
