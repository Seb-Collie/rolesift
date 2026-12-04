#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const ScanContext = require("../src/lib/scanContext");
const ScanLifecycle = require("../src/lib/scanLifecycle");

const root = path.resolve(__dirname, "..");
const popup = fs.readFileSync(path.join(root, "src/popup/popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "src/popup/popup.html"), "utf8");
const background = fs.readFileSync(path.join(root, "src/background/index.js"), "utf8");
const content = fs.readFileSync(path.join(root, "src/content/index.js"), "utf8");
const currentJobScan = fs.readFileSync(path.join(root, "src/content/currentJobScan.js"), "utf8");
const universal = fs.readFileSync(path.join(root, "src/content/extractors/universalJobPosting.js"), "utf8");

assertDelayedResponseRejectedAfterNavigation();
assertSameUrlJobReplacementRejected();
assertSameUrlVisibleJobReplacementRejectedByBackgroundLiveContext();
assertSameGenericIdentityChangedContentFailsClosed();
assertHarmlessDynamicContentDriftKeepsInlineResult();
assertHarmlessCanonicalUrlNormalizationPasses();
assertRequestIdentityCannotCrossResponses();
assertTabFrameAndWorkerRestartIsolation();
assertSidePanelSenderTabCannotReplaceActiveJobTab();
assertEmbeddedFrameReloadRetainsStrongJobIdentity();
assertPopupAndContentValidateBeforeRender();
assertFrameAndJsonLdSelectionUseActiveIdentity();
assertGreenhouseEmbedIdentityIsNarrowlyNormalized();
assertNavigationBeforeSubmissionStopsCurrentJobRequest();
assertSettledNavigationAndClosedTabUseSavedResultHandoff();
assertManualPasteSubmissionIsTabIndependent();
assertDuplicateRetriesAndOverlapsRemainIsolated();
assertRapidSelectionSequenceInvalidatesEveryEarlierJob();
assertSameRouteProviderIdChangeCannotReuseIdentity();
assertSameTitleAndCompanyVariantsRemainDistinct();
assertStaleCachedIdentityCannotRenderOnNewSelection();
assertScannerDebugLifecycleFieldsRemainAccurate();
assertHiddenPopupPaintWaitIsBounded();
assertResultUxContracts();

console.log("PASS popup scan context race checks");

function assertResultUxContracts() {
  assert.ok(popup.includes('Cached replay · ${currentAccountStatus?.scanQuota ? "0 scans" : "0 credits"} used'), "cached popup results must show zero usage in the account's unit");
  assert.match(popup, /role="tab"[\s\S]*aria-selected=[\s\S]*aria-controls="manual-result-tabpanel"/, "result sections must expose tab semantics");
  assert.match(popup, /\["ArrowLeft", "ArrowRight", "Home", "End"\]/, "result tabs must support keyboard navigation");
  assert.match(popup, /button\.tabIndex = isSelected \? 0 : -1/, "scan depth radios must use roving tabindex");
  assert.match(popup, /\["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"\]/, "scan depth radios must support arrow, Home, and End keys");
  assert.match(popup, /function scanDisplayLabel[\s\S]*Quick Check[\s\S]*Profile Match[\s\S]*Application Strategy/, "result tiers must use the public scan names");
  assert.match(popupHtml, /<strong>Quick Check<\/strong>/, "initial scan entry must use Quick Check");
  assert.doesNotMatch(popupHtml, /data-scan="(?:full|deep)"/, "deeper scans are offered only after a result");
  const manualScanSource = popup.slice(popup.indexOf("async function startManualScan"), popup.indexOf("function setManualScanBusy"));
  assert.match(manualScanSource, /SAVED_RESULT_HANDOFF_STATE[\s\S]*queueSavedScanHandoff/, "manual-paste scans must surface a settled identity-mismatch result through the saved-result handoff");
  assert.match(popup, /settlement\.state === "refunded"[\s\S]*fallbackActions: refundedSettlement[\s\S]*retryMode: "manual_paste"/, "refunded manual scans must explain settlement and offer a correct paste retry");
  const bodyIndex = popup.indexOf('id="manual-result-tabpanel"');
  const actionsIndex = popup.indexOf('class="manual-result-actions" aria-label="Scan actions"');
  assert.ok(bodyIndex >= 0 && actionsIndex > bodyIndex, "scan-management actions must follow the decision content");
}

function context(url, job, requestId = "scan-1") {
  return ScanContext.create({ tabId: 7, url, sourceRoute: "popup_current_job", requestId, job });
}

function assertSidePanelSenderTabCannotReplaceActiveJobTab() {
  assert.match(background, /const scanTarget = MessageSecurity\.scanContextTarget\(message, sender, authorization\.context\)/, "background scans must preserve the trusted popup's active-job tab instead of the side panel's launch tab");
  assert.match(background, /tabId:\s*scanTarget\.tabId,[\s\S]*frameId:\s*scanTarget\.frameId/, "scan identity must use the context-aware tab and frame binding");
  assert.doesNotMatch(background, /tabId:\s*Number\(sender\?\.tab\?\.id \|\| message\.scanContext\?\.tabId/, "a stale side-panel sender tab must not overwrite the active job tab");
}

function assertEmbeddedFrameReloadRetainsStrongJobIdentity() {
  const employerUrl = "https://www.ccof.org/about/careers/?gh_jid=5317103008";
  const job = {
    title: "Bilingual Certification Operations Assistant (Spanish)",
    company: "CCOF",
    description: "Certification responsibilities, Spanish language support, and organic program requirements. ".repeat(20)
  };
  const beforePermissionReload = ScanContext.create({
    tabId: 7,
    frameId: 38,
    url: employerUrl,
    sourceRoute: "popup_current_job",
    requestId: "embedded-reload",
    job
  });
  const afterPermissionReload = ScanContext.create({
    tabId: 7,
    frameId: 46,
    url: employerUrl,
    sourceRoute: "popup_current_job",
    requestId: "embedded-reload",
    job
  });
  assert.equal(ScanContext.matches(beforePermissionReload, afterPermissionReload), true, "an iframe's ephemeral Chrome frame ID may change when permission reloads the same exact embedded job");

  const changedContent = ScanContext.create({
    tabId: 7,
    frameId: 46,
    url: employerUrl,
    sourceRoute: "popup_current_job",
    requestId: "embedded-reload",
    job: { ...job, description: "A different job replaced the embedded posting. ".repeat(20) }
  });
  assert.equal(ScanContext.matches(beforePermissionReload, changedContent), false, "a frame ID change must remain stale when the visible job content hash changes");

  const weakGenericFrameChange = ScanContext.create({
    tabId: 7,
    frameId: 46,
    url: "https://jobs.example/careers",
    sourceRoute: "popup_current_job",
    requestId: "embedded-reload",
    job: { ...job, providerJobId: "" }
  });
  const weakGenericOriginal = ScanContext.create({
    tabId: 7,
    frameId: 38,
    url: "https://jobs.example/careers",
    sourceRoute: "popup_current_job",
    requestId: "embedded-reload",
    job: { ...job, providerJobId: "" }
  });
  assert.equal(ScanContext.matches(weakGenericOriginal, weakGenericFrameChange), false, "a generic frame change without a strong provider job ID must still fail closed");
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
  assert.match(background, /const completedContext = await validateLiveScanContext\(scanContext,\s*\{\s*requireVisibleContent:\s*true,\s*allowSameVisibleJob:\s*true,\s*job\s*\}\)/, "completed backend responses must require live visible-content validation with same-job DOM tolerance");
  assert.match(background, /allFrames\s*\?\s*\{\s*tabId:\s*Number\(tab\.id\),\s*allFrames:\s*true\s*\}\s*:\s*\{\s*tabId:\s*Number\(tab\.id\),\s*frameIds:\s*\[0\]\s*\}/s, "background live validation must re-read the top frame before its all-frame fallback");
  assert.match(background, /const matchesVisibleContext = options\.matchesVisibleContext \|\| ScanContext\.matches[\s\S]*allFrames:\s*false,[\s\S]*SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS[\s\S]*topFrameContexts\.some\(\(current\) => matchesVisibleContext\(expected, current\)\)/, "background live validation must accept a matching top-frame context without waiting for child frames");
  assert.match(background, /files:\s*SAFE_CURRENT_JOB_SCRIPT_FILES/, "background live validation must use the safe current-job helper bundle");
  assert.match(background, /func:\s*rolesiftReadLiveVisibleJobFrame/, "background live validation must re-read the visible job from the tab");
  assert.match(background, /allowSameVisibleJob[\s\S]*ScanContext\.resultPageMatches[\s\S]*liveContexts\.find\(\(current\) => matchesVisibleContext\(expected, current\)\)/, "post-response validation must tolerate only a strongly identified same visible job");
}

function assertHarmlessDynamicContentDriftKeepsInlineResult() {
  const url = "https://jobs.example/role/123";
  const started = context(url, {
    providerJobId: "123",
    title: "Graduate Analyst",
    company: "Example Analytics",
    location: "London",
    description: "Analyse customer usage and communicate insight. ".repeat(15)
  }, "dynamic-job");
  const rerendered = context(url, {
    providerJobId: "123",
    title: "Graduate Analyst",
    company: "Example Analytics",
    location: "London, UK",
    description: `${"Analyse customer usage and communicate insight. ".repeat(15)} Updated application controls.`
  }, "dynamic-job");
  assert.equal(ScanContext.matches(started, rerendered), false, "strict submission/cache identity must detect content drift");
  assert.equal(ScanContext.resultPageMatches(started, rerendered), false, "same-ID provider content drift must hand off rather than display an unproven current result");

  const genericStarted = context("https://careers.example/current", {
    title: "Graduate Analyst",
    company: "Example Analytics",
    description: "Analyse customer usage and communicate insight. ".repeat(15)
  }, "dynamic-generic");
  const genericRerendered = context("https://careers.example/current", {
    title: "Graduate Analyst",
    company: "Example Analytics",
    description: `${"Analyse customer usage and communicate insight. ".repeat(15)} Dynamic footer copy.`
  }, "dynamic-generic");
  assert.equal(ScanContext.resultPageMatches(genericStarted, genericRerendered), false, "a generic job without an immutable provider ID must fail closed when extracted content changes");

  const genericMetadataRerender = context("https://careers.example/current", {
    title: "Graduate Analyst",
    company: "Example Analytics",
    location: "London, United Kingdom",
    description: "Analyse customer usage and communicate insight. ".repeat(15)
  }, "dynamic-generic");
  assert.equal(ScanContext.resultPageMatches(genericStarted, genericMetadataRerender), true, "a generic job may tolerate display-metadata drift only while its content hash remains identical");

  const replaced = context(url, {
    providerJobId: "124",
    title: "Graduate Marketing Associate",
    company: "Example Analytics",
    description: "Plan campaigns and report channel performance. ".repeat(15)
  }, "dynamic-job");
  assert.equal(ScanContext.resultPageMatches(started, replaced), false, "a genuinely different job must still withhold the previous result");
  const reusedProviderId = context(url, {
    providerJobId: "123",
    title: "Graduate Analyst",
    company: "Example Analytics",
    location: "London",
    description: "A completely different job replaced the provider listing while its ID and labels were reused. ".repeat(12)
  }, "dynamic-job");
  assert.notEqual(started.contentHash, reusedProviderId.contentHash);
  assert.equal(ScanContext.resultPageMatches(started, reusedProviderId), false, "a provider ID and matching labels cannot override changed job content");
  assert.match(popup, /revalidateCurrentJobScanContext\(scanContext, \{ allowSameVisibleJob: true \}\)/, "the sidebar must use same-visible-job matching after completion");
  assert.match(content, /RoleSiftScanContext\.resultPageMatches\(scanContext, liveRenderContext\)/, "the expanded overlay must use same-visible-job matching after completion");
  assert.match(content, /state\.activeScanContext \|\| state\.resultScanContext[\s\S]*RoleSiftScanContext\.resultPageMatches\(pinnedContext, visibleContext\)/, "harmless DOM mutations must not clear an in-flight or displayed result");
}

function assertSameGenericIdentityChangedContentFailsClosed() {
  const identity = {
    tabId: 42,
    frameId: 0,
    url: "https://jobs.example.test/roles",
    sourceRoute: "popup_current_job",
    requestId: "same-generic-route"
  };
  const started = ScanContext.create({
    ...identity,
    job: {
      title: "Software Engineer",
      company: "Example Co",
      description: "Build customer-facing web applications, review TypeScript, and maintain frontend tests. ".repeat(10)
    }
  });
  const replaced = ScanContext.create({
    ...identity,
    job: {
      title: "Software Engineer",
      company: "Example Co",
      description: "Design distributed storage engines, tune database replication, and operate Kubernetes clusters. ".repeat(10)
    }
  });
  assert.notEqual(started.contentHash, replaced.contentHash, "the adversarial jobs must have distinct content identities");
  assert.equal(ScanContext.matches(started, replaced), false, "strict identity must reject materially changed content");
  assert.equal(ScanContext.resultPageMatches(started, replaced), false, "final result delivery must not accept changed generic job content");
  const formerCollisionA = "Build customer-facing web applications, review TypeScript, improve accessibility, and maintain frontend tests. Reference eda4b69c4bb355eb";
  const formerCollisionB = "Design distributed storage engines, tune database replication, and operate production Kubernetes clusters. Ops reference 5384a875584c88b0";
  assert.equal(formerCollisionA.length, formerCollisionB.length);
  assert.notEqual(ScanContext.contentHash(formerCollisionA), ScanContext.contentHash(formerCollisionB), "content identity must resist the reproduced 32-bit FNV collision");
  assert.match(ScanContext.contentHash(formerCollisionA), /^sha256_[a-f0-9]{64}_\d+$/);
  assert.equal(ScanContext.identityHash("abc"), `identity_v2_${crypto.createHash("sha256").update("abc", "utf8").digest("hex")}`);
  const malformedUnicode = "A\ud800B";
  assert.equal(ScanContext.identityHash(malformedUnicode), `identity_v2_${crypto.createHash("sha256").update(malformedUnicode, "utf8").digest("hex")}`, "browser and server identity hashes must normalize lone UTF-16 surrogates identically");
  assert.ok(background.indexOf('"../lib/scanContext.js"') < background.indexOf('"../lib/apiClient.js"'), "the worker must load the SHA-256 identity implementation before the API client");
  assert.ok(popupHtml.indexOf('src="../lib/scanContext.js"') < popupHtml.indexOf('src="popup.js"'), "the popup must load the SHA-256 identity implementation before it builds response fingerprints");
  assert.doesNotMatch(currentJobScan, /return `fnv1a_/, "security-relevant scan identity fallbacks must not silently downgrade to 32-bit FNV");
  assert.match(background, /allowSameVisibleJob[\s\S]*ScanContext\.resultPageMatches/, "background final delivery must use the content-bound result matcher");
  assert.match(popup, /allowSameVisibleJob[\s\S]*RoleSiftScanContext\.resultPageMatches/, "popup final delivery must use the content-bound result matcher");
  assert.match(content, /RoleSiftScanContext\.resultPageMatches\(scanContext, liveRenderContext\)/, "overlay final delivery must use the content-bound result matcher");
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

function assertTabFrameAndWorkerRestartIsolation() {
  const job = {
    title: "Graduate Analyst",
    company: "Example",
    description: "Analyse operational data, maintain reports, and communicate findings. ".repeat(14)
  };
  const started = ScanContext.create({
    tabId: 17,
    frameId: 0,
    url: "https://jobs.example.test/current",
    sourceRoute: "popup_current_job",
    requestId: "worker-restart",
    job
  });
  const restoredAfterWorkerRestart = ScanContext.create(JSON.parse(JSON.stringify(started)));
  assert.equal(ScanContext.matches(started, restoredAfterWorkerRestart), true, "a serialized exact context must remain valid after a worker restart");

  const anotherTab = ScanContext.create({ ...restoredAfterWorkerRestart, tabId: 18 });
  assert.equal(ScanContext.resultPageMatches(started, anotherTab), false, "the same job in another tab or window must not receive the original result");

  const anotherFrame = ScanContext.create({ ...restoredAfterWorkerRestart, frameId: 3 });
  assert.equal(ScanContext.resultPageMatches(started, anotherFrame), false, "a generic listing must not cross frames without a verified provider identity");

  const replacedAfterWorkerRestart = ScanContext.create({
    ...restoredAfterWorkerRestart,
    job: {
      ...job,
      description: "Own enterprise sales targets, negotiate contracts, and manage a regional account portfolio. ".repeat(14)
    },
    contentHash: ""
  });
  assert.equal(ScanContext.resultPageMatches(started, replacedAfterWorkerRestart), false, "restored pending identity must still reject replaced content after a worker restart");
}

function assertPopupAndContentValidateBeforeRender() {
  assert.match(content, /invalidateActiveScanForContextChange\(\)[\s\S]*lastKnownPageUrl = window\.location\.href/, "SPA URL changes should invalidate the active request immediately");
  assert.match(content, /scanContext,[\s\S]*job:\s*scanJob[\s\S]*RoleSiftScanContext\.resultPageMatches\(scanContext, liveRenderContext\)/, "content scans should submit strict identity and render only into the same visible job");
  assert.match(content, /RoleSiftScanContext\.matches\(scanContext, response\?\.scanContext/, "content rendering should require the echoed response context");
  assert.match(popup, /revalidateCurrentJobScanContext\(scanContext\)[\s\S]*type:\s*"SCAN_JOB",[\s\S]*scanContext/, "popup should re-extract and validate context before submission");
  assert.match(popup, /revalidateCurrentJobScanContext\(scanContext, \{ allowSameVisibleJob: true \}\)[\s\S]*RoleSiftScanContext\.matches\(scanContext, response\?\.scanContext/, "popup should re-extract the same visible job while still requiring an exact echoed response context");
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

function assertGreenhouseEmbedIdentityIsNarrowlyNormalized() {
  const employerPage = "https://www.ccof.org/about/careers/?gh_jid=5317103008";
  const embeddedFrame = "https://job-boards.greenhouse.io/embed/job_app?for=ccof&token=5317103008";
  assert.equal(ScanContext.providerJobId({}, employerPage), "5317103008");
  assert.equal(ScanContext.providerJobId({}, embeddedFrame), "5317103008");
  const affinity = ScanContext.candidateAffinity({ url: embeddedFrame, title: "Bilingual Certification Operations Assistant (Spanish)" }, {
    url: employerPage,
    contentHash: ""
  });
  assert.equal(affinity.conflict, false, "the real Greenhouse iframe token must match the employer page gh_jid");
  assert.ok(affinity.score >= 100, "a matching Greenhouse provider job ID must satisfy cross-origin frame identity");
  assert.equal(ScanContext.providerJobId({}, "https://jobs.example/embed/job_app?token=secret-value"), "", "unrelated token parameters must never become job identity");
  assert.equal(ScanContext.providerJobId({}, "https://job-boards.greenhouse.io/jobs?token=5317103008"), "", "Greenhouse token identity must be restricted to the embed endpoint");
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
  assert.deepEqual(Object.keys(minimalHandoff).sort(), ["completedAt", "creditsCharged", "jobIdentityFingerprint", "requestId", "scanResultId", "scanType", "userId"], "closed-tab recovery may persist identifiers, a one-way identity fingerprint, and cost metadata, never the personalised result or job text");
  assert.equal(minimalHandoff.jobIdentityFingerprint, "", "the handoff must never derive identity from the supplied result or title; only an explicit bounded fingerprint may be retained");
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

function assertRapidSelectionSequenceInvalidatesEveryEarlierJob() {
  const route = "https://uk.indeed.com/jobs?q=graduate&l=London";
  const jobs = ["first111", "second222", "later999"].map((providerJobId, index) => context(`${route}&vjk=${providerJobId}`, {
    providerJobId,
    title: `Graduate Role ${index + 1}`,
    company: `Employer ${index + 1}`,
    description: `Responsibilities and requirements for selected listing ${index + 1}. `.repeat(18)
  }, "rapid-selection"));

  for (let current = 1; current < jobs.length; current += 1) {
    for (let stale = 0; stale < current; stale += 1) {
      assert.equal(ScanContext.matches(jobs[stale], jobs[current]), false, `selection ${stale + 1} must be stale after selection ${current + 1}`);
      assert.equal(ScanContext.resultPageMatches(jobs[stale], jobs[current]), false, `an earlier result must not render after rapid selection ${current + 1}`);
    }
  }
  assert.equal(ScanContext.matches(jobs[2], jobs[2]), true, "only the final rapidly selected job may remain current");
}

function assertSameRouteProviderIdChangeCannotReuseIdentity() {
  const route = "https://www.linkedin.com/jobs/search/?keywords=graduate";
  const sharedJob = {
    title: "Graduate Analyst",
    company: "Example Analytics",
    description: "Analyse customer usage, maintain dashboards, and communicate findings. ".repeat(16)
  };
  const first = context(`${route}&currentJobId=111`, { ...sharedJob, providerJobId: "111" }, "same-route-id");
  const second = context(`${route}&currentJobId=222`, { ...sharedJob, providerJobId: "222" }, "same-route-id");
  assert.equal(ScanContext.matches(first, second), false, "a provider job ID change must invalidate an otherwise identical listing");
  assert.equal(ScanContext.resultPageMatches(first, second), false, "a result cannot cross a same-route provider job ID change");
}

function assertSameTitleAndCompanyVariantsRemainDistinct() {
  const base = {
    tabId: 7,
    url: "https://jobs.example.test/search?selected=role",
    sourceRoute: "popup_current_job",
    requestId: "identity-variants"
  };
  const description = "Responsibilities include reporting, stakeholder updates, analysis, and documentation. ".repeat(14);
  const baseline = ScanContext.create({ ...base, job: { providerJobId: "role-a", title: "Graduate Analyst", company: "Alpha Ltd", description } });
  const sameTitleDifferentCompany = ScanContext.create({ ...base, job: { providerJobId: "role-b", title: "Graduate Analyst", company: "Beta Ltd", description } });
  const sameCompanyDifferentTitle = ScanContext.create({ ...base, job: { providerJobId: "role-c", title: "Graduate Engineer", company: "Alpha Ltd", description } });
  const repost = ScanContext.create({ ...base, job: { providerJobId: "role-a-repost", title: "Graduate Analyst", company: "Alpha Ltd", description } });
  for (const variant of [sameTitleDifferentCompany, sameCompanyDifferentTitle, repost]) {
    assert.equal(ScanContext.matches(baseline, variant), false, "identity variants must not validate as the baseline job");
    assert.equal(ScanContext.resultPageMatches(baseline, variant), false, "identity variants must not receive the baseline rendered result");
  }
}

function assertStaleCachedIdentityCannotRenderOnNewSelection() {
  const cachedA = context("https://careers.example.test/jobs/analyst-a", {
    providerJobId: "analyst-a",
    title: "Graduate Analyst",
    company: "Example Analytics",
    description: "Job A responsibilities and requirements. ".repeat(18)
  }, "cached-a");
  const selectedB = context("https://careers.example.test/jobs/analyst-b", {
    providerJobId: "analyst-b",
    title: "Graduate Analyst",
    company: "Example Analytics",
    description: "Job B responsibilities and requirements. ".repeat(18)
  }, "cached-b");
  const cachedEnvelope = { scanContext: cachedA, result: settledResult("stored-a", "cached-a", 0) };
  assert.equal(ScanContext.matches(selectedB, cachedEnvelope.scanContext), false, "a stale cache envelope must fail strict selected-job validation");
  assert.equal(ScanContext.resultPageMatches(cachedEnvelope.scanContext, selectedB), false, "a stale cache envelope must be withheld from the newly selected job");
  assert.equal(ScanLifecycle.resultDeliveryState(false, cachedEnvelope.result), ScanLifecycle.SAVED_RESULT_HANDOFF_STATE, "a settled stale cache response may only become a saved-result handoff");
}

function assertScannerDebugLifecycleFieldsRemainAccurate() {
  const initial = ScanLifecycle.popupDebugEventPayload("scan-button-clicked", {
    scanButtonClicked: true,
    scanUserInitiated: true,
    activeTabAvailable: true,
    apiCallAttempted: false
  });
  const extracted = ScanLifecycle.popupDebugEventPayload("scan-payload-built", {
    contentScriptLoaded: true,
    extractorFunctionCalled: true,
    descriptionLength: 2010,
    apiCallAttempted: false
  });
  const submitted = ScanLifecycle.popupDebugEventPayload("scan-api-call-attempted", {
    apiCallAttempted: true
  });
  const postResponseRevalidation = {
    backendScanAttempted: false,
    activeTabAvailable: true,
    activeTabInjectionAttempted: true
  };
  let merged = ScanLifecycle.mergePopupDebugStage({}, initial);
  merged = ScanLifecycle.mergePopupDebugStage(merged, extracted);
  merged = ScanLifecycle.mergePopupDebugStage(merged, { ...submitted, backendScanAttempted: true });
  merged = ScanLifecycle.mergePopupDebugStage(merged, postResponseRevalidation);
  assert.equal(merged.scanButtonClicked, true, "later debug events must not erase the trusted scan click");
  assert.equal(merged.scanUserInitiated, true, "later debug events must not erase user initiation");
  assert.equal(merged.activeTabAvailable, true, "later debug events must not erase the active tab state");
  assert.equal(merged.contentScriptLoaded, true, "API diagnostics must preserve successful content-script loading");
  assert.equal(merged.extractorFunctionCalled, true, "API diagnostics must preserve successful extractor execution");
  assert.equal(merged.descriptionLength, 2010, "API diagnostics must preserve the extracted description length");
  assert.equal(merged.apiCallAttempted, true, "the terminal frontend diagnostic must show the backend call");
  assert.equal(merged.backendScanAttempted, true, "post-response context revalidation must not erase the completed backend attempt");
  assert.equal(Object.hasOwn(submitted, "scanButtonClicked"), false, "omitted lifecycle fields must remain sparse instead of becoming false");
  const explicitFailure = ScanLifecycle.popupDebugEventPayload("retry-failed", { contentScriptLoaded: false });
  assert.equal(explicitFailure.contentScriptLoaded, false, "an explicitly supplied false value must remain authoritative");
  assert.equal(ScanLifecycle.mergePopupDebugStage({}, explicitFailure).contentScriptLoaded, false, "an initial explicit failure must remain false");
  assert.match(popup, /RoleSiftScanLifecycle\.popupDebugEventPayload\(event, details\)/, "popup debug logging must use sparse lifecycle events");
}

function assertHiddenPopupPaintWaitIsBounded() {
  const waitForPaintSource = popup.slice(
    popup.indexOf("function waitForPaint"),
    popup.indexOf("function startScanLongRunningNotice")
  );
  assert.match(waitForPaintSource, /document\.visibilityState === "hidden"/, "a hidden popup or side panel must not wait for a suspended animation frame");
  assert.match(waitForPaintSource, /fallbackTimer = setTimeout\(finish/, "paint yielding must have a bounded timeout fallback");
  assert.match(waitForPaintSource, /requestAnimationFrame\(\(\) => setTimeout\(finish, 0\)\)/, "visible surfaces should still yield through the next animation frame");
}
