#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ScanContext = require("../src/lib/scanContext");
const ScanLifecycle = require("../src/lib/scanLifecycle");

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
assertNavigationBeforeSubmissionStopsCurrentJobRequest();
assertSettledNavigationAndClosedTabUseSavedResultHandoff();
assertManualPasteSubmissionIsTabIndependent();
assertDuplicateRetriesAndOverlapsRemainIsolated();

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
  assert.match(background, /allFrames\s*\?\s*\{\s*tabId:\s*Number\(tab\.id\),\s*allFrames:\s*true\s*\}\s*:\s*\{\s*tabId:\s*Number\(tab\.id\),\s*frameIds:\s*\[0\]\s*\}/s, "background live validation must re-read the top frame before its all-frame fallback");
  assert.match(background, /allFrames:\s*false,[\s\S]*SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS[\s\S]*topFrameContexts\.some\(\(current\) => ScanContext\.matches\(expected, current\)\)/, "background live validation must accept a matching top-frame context without waiting for child frames");
  assert.match(background, /files:\s*SAFE_CURRENT_JOB_SCRIPT_FILES/, "background live validation must use the safe current-job helper bundle");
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

function settledResult(scanResultId, requestId, creditsCharged = 5) {
  return {
    roleSiftMeta: {
      scanResultId,
      requestId,
      settlementState: "saved",
      creditsCharged
    }
  };
}

function assertNavigationBeforeSubmissionStopsCurrentJobRequest() {
  const requestContext = context("https://jobs.example/role/a", {
    title: "Job A",
    company: "Example",
    description: "Job A responsibilities and requirements. ".repeat(12)
  }, "before-submit");
  const navigatedContext = context("https://jobs.example/role/b", {
    title: "Job B",
    company: "Example",
    description: "Job B responsibilities and requirements. ".repeat(12)
  }, "before-submit");
  assert.equal(ScanContext.matches(requestContext, navigatedContext), false);
  const preflightIndex = background.indexOf("validateLiveScanContext(scanContext)");
  const apiIndex = background.indexOf("ApiClient.analyzeJob(job");
  assert.ok(preflightIndex >= 0 && apiIndex > preflightIndex, "navigation must be rejected before backend submission");
  assert.match(popup, /const scanInFlight = Boolean\(activeManualScanRequestId\);[\s\S]*\(manualJobChanged \|\| staleManualResult\) && !scanInFlight/, "metadata hydration during an in-flight current-job scan must not discard the immutable scan context");
  assert.doesNotMatch(popup, /\(manualJobChanged \|\| staleManualResult\) && !submittedScanInFlight/, "pre-submit metadata refreshes must defer to the explicit scan-context revalidation instead of cancelling a valid scan");
  assert.match(popup, /if \(activeManualScanRequestId !== requestId\) return;[\s\S]*activePopupScanPhase = "submitted";[\s\S]*type: "SCAN_JOB"/, "current-job requests must remain cancellable until submission");
}

function assertSettledNavigationAndClosedTabUseSavedResultHandoff() {
  const result = settledResult("scan-a", "request-a", 5);
  const minimalHandoff = ScanLifecycle.createSavedResultHandoff({ scanResultId: "scan-a", requestId: "request-a", userId: "user-1", scanType: "full", creditsCharged: 5, completedAt: Date.now(), title: "must not persist", result });
  assert.deepEqual(Object.keys(minimalHandoff).sort(), ["completedAt", "creditsCharged", "requestId", "scanResultId", "scanType", "userId"], "closed-tab recovery may persist identifiers and cost metadata, never the personalised result or job text");
  assert.equal(ScanLifecycle.resultDeliveryState(false, result), ScanLifecycle.SAVED_RESULT_HANDOFF_STATE, "a settled response after navigation must be a saved-result handoff, not a failure");
  assert.match(background, /deliveryState === ScanLifecycle\.STALE_RESULT_STATE[\s\S]*staleScanContextResponse/, "only unsettled stale responses may use the zero-cost stale failure path");
  assert.match(background, /rememberSavedScanHandoff\([\s\S]*deliveryState === ScanLifecycle\.CURRENT_RESULT_STATE \? result : undefined/, "settled results must be remembered while stale results are withheld from the current page");
  assert.match(background, /savedResultHandoff,\s*credits:/, "every settled response must carry minimal handoff metadata for a last-moment client-side navigation race");
  assert.match(background, /savedScanHandoffs/, "saved handoff metadata must survive a closed result surface");
  assert.match(popup, /View saved result/, "the next popup must offer an explicit saved-result action");
  assert.match(content, /SAVED_RESULT_HANDOFF[\s\S]*View saved result/, "the overlay must offer history instead of presenting the prior job as current");
  assert.match(popup, /scan-history\.html#scan=/, "the handoff must deep-link to the exact private history result");
}

function assertManualPasteSubmissionIsTabIndependent() {
  const manual = ScanContext.create({
    tabId: 0,
    url: "https://jobs.example/role/a",
    sourceRoute: "popup_manual_paste",
    requestId: "manual-a",
    job: { title: "Pasted Job A", description: "Responsibilities and requirements. ".repeat(12) }
  });
  assert.equal(ScanLifecycle.isManualSubmission(manual), true);
  assert.match(background, /if \(manualSubmission\) return \{ ok: true, context: expected, identityScope: "submitted_payload" \}/, "background validation must bind manual scans to the submitted payload, not the later tab");
  assert.match(popup, /tabId: 0,[\s\S]*sourceRoute: pendingManualSelectionActive \? "popup_user_selected_section" : "popup_manual_paste"/, "manual paste must be submitted without tab identity");
  assert.doesNotMatch(popup.slice(popup.indexOf("async function startManualScan"), popup.indexOf("function setManualScanBusy")), /manualPasteInputsMatchScanContext/, "later edits or tab changes must not replace the immutable submitted paste");
}

function assertDuplicateRetriesAndOverlapsRemainIsolated() {
  const now = Date.now();
  const first = ScanLifecycle.createSavedResultHandoff({ scanResultId: "scan-a", requestId: "request-a", userId: "user-1", scanType: "full", creditsCharged: 5, completedAt: now });
  const duplicate = ScanLifecycle.createSavedResultHandoff({ scanResultId: "scan-a", requestId: "request-a-retry", userId: "user-1", scanType: "full", creditsCharged: 0, completedAt: now + 1 });
  const overlap = ScanLifecycle.createSavedResultHandoff({ scanResultId: "scan-b", requestId: "request-b", userId: "user-1", scanType: "quick", creditsCharged: 2, completedAt: now + 2 });
  const queue = ScanLifecycle.mergeSavedResultHandoffs([first], duplicate, { now: now + 2 });
  assert.equal(queue.length, 1, "a duplicate retry for the same saved scan must produce one handoff");
  assert.equal(queue[0].creditsCharged, 5, "a zero-charge duplicate retry must not erase the original settled credit cost");
  const overlappingQueue = ScanLifecycle.mergeSavedResultHandoffs(queue, overlap, { now: now + 2 });
  assert.deepEqual(overlappingQueue.map((item) => item.scanResultId), ["scan-b", "scan-a"], "overlapping jobs must retain separate saved-result identities");
  assert.equal(ScanContext.matches(context("https://jobs.example/a", { title: "A", description: "A".repeat(200) }, "request-a"), context("https://jobs.example/b", { title: "B", description: "B".repeat(200) }, "request-b")), false, "Job A can never validate as overlapping Job B");
}
