#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Shared = require("../src/lib/shared");
const Metadata = require("../src/lib/jobMetadata");
const ScanContext = require("../src/lib/scanContext");
const HostPermissions = require("../src/lib/hostPermissions");
const {
  loadHelper,
  makeDocument,
  makeLinkedInTwoPaneDocument,
  fakeElement,
  validDescription
} = require("./check-safe-current-job-scan");

const root = path.resolve(__dirname, "..");
const fixtureDir = path.join(root, "scripts", "fixtures", "production-extractor-routing");
const genericJobBoardsSource = fs.readFileSync(path.join(root, "src", "content", "extractors", "genericJobBoards.js"), "utf8");
const universalJobPostingSource = fs.readFileSync(path.join(root, "src", "content", "extractors", "universalJobPosting.js"), "utf8");
const contentIndexSource = fs.readFileSync(path.join(root, "src", "content", "index.js"), "utf8");
const requiredFixtures = [
  "linkedin-search-right-pane.html",
  "linkedin-hidden-stale-pane.html",
  "linkedin-collapsed-description.html",
  "linkedin-spa-transition.html",
  "brightnetwork-detail.html",
  "targetjobs-detail.html",
  "targetjobs-listing.html",
  "targetjobs-jsonld-noisy-dom.html",
  "gradcracker-detail.html",
  "milkround-generic-detail.html",
  "prospects-generic-detail.html",
  "multi-jsonld-current-plus-recommended.html",
  "generic-multi-frame-active-vs-recommendation.html",
  "embedded-ats-ccof-greenhouse.html",
  "embedded-ats-nasuni-greenhouse.html",
  "generic-job-advert-class.html",
  "smartrecruiters-microdata-location.html",
  "mixed-listing-with-detail-pane.html"
];

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

async function main() {
  installPopupGlobals();
  const popup = require("../src/popup/popup");
  assert.deepEqual(popup.SAFE_CURRENT_JOB_SCRIPT_FILES, [
    "src/lib/domainPolicy.js", "src/lib/jobMetadata.js", "src/lib/shared.js",
    "src/lib/scanContext.js", "src/content/currentJobScan.js"
  ], "restricted production scans must inject only the current-job stack");
  assert.equal(popup.SAFE_CURRENT_JOB_SCRIPT_FILES.some((file) => popup.FULL_CONTENT_SCRIPT_FILES.includes(file) && /extractors\//.test(file)), false);

  assertDeterministicRouting();
  assertLegacyExtractorIdentityAlignment();
  assertLegacyLinkedInFence();
  assertUxWiring(popup);
  await assertSafeProductionInjection(popup);
  await assertTopFrameFastPathSurvivesHungChildFrame(popup);
  await assertEmbeddedAtsSuppressesTopFrameFastPath(popup);
  await assertEmbeddedFrameUsesItsOwnProviderUrl(popup);
  await assertEmbeddedAtsChildWinsAfterPermission(popup);
  await assertLinkedInSduiIdentityBoundDescription(popup);
  await assertAllFrameFallbackKeepsValidFrameWhenSiblingHasNoResponse(popup);
  await assertZeroFrameResponsesFailExplicitly(popup);

  for (const filename of requiredFixtures) {
    const fixture = readFixture(filename);
    await runFixture(popup, fixture, filename);
  }
  console.log(`PASS production extractor routing (${requiredFixtures.length} fixtures)`);
}

async function assertLinkedInSduiIdentityBoundDescription(popup) {
  const jobId = "4379662791";
  const url = `https://www.linkedin.com/jobs/search-results/?currentJobId=${jobId}&keywords=software%20engineer`;
  const title = "Software Engineer, New Grad";
  const company = "Deliveroo";
  const location = "London, England, United Kingdom";
  const description = ensureBackendLength([
    "About the job",
    "Join our engineering team to build and operate production services that support customers, riders, and partners.",
    "Responsibilities include shipping readable code, improving service architecture, owning features, collaborating with engineering teams, and maintaining reliable systems.",
    "Requirements include a computer science degree, software development experience, relational database knowledge, problem solving, communication, and authorisation to work in the United Kingdom.",
    "Benefits include mentoring, structured development, hybrid working, and the opportunity to solve meaningful problems at scale."
  ].join("\n\n"));
  const titleNode = fakeElement({
    text: title,
    attrs: { tag: "a", href: `https://www.linkedin.com/jobs/view/${jobId}/?alternateChannel=search` }
  });
  const companyNode = fakeElement({
    text: company,
    attrs: { tag: "a", href: "https://www.linkedin.com/company/deliveroo/life/" }
  });
  const headerNode = fakeElement({
    text: `${company}\n${title}\n${location} · Reposted 1 week ago\nFull-time\nApply\nSave`,
    children: [companyNode, titleNode],
    selectorMap: { "a[href*='/company/']": [companyNode], "a[href*='/jobs/view/']": [titleNode] },
    rect: { left: 360, top: 180, width: 700, height: 260 }
  });
  const descriptionNode = fakeElement({
    text: description,
    attrs: {
      id: `JobDetails_AboutTheJob_${jobId}`,
      componentkey: `JobDetails_AboutTheJob_${jobId}`
    },
    rect: { left: 360, top: 859, width: 700, height: 980 }
  });
  // LinkedIn's detached SDUI clone collapses structural line breaks in
  // textContent; the live rendered innerText retains the About-the-job boundary.
  descriptionNode.textContent = description.replace(/\s+/g, "");
  descriptionNode.cloneNode = () => {
    const clone = fakeElement({ text: "" });
    clone.innerText = "";
    clone.textContent = description.replace(/\s+/g, "");
    return clone;
  };
  const selectorMap = {
    "a[href*='/jobs/view/']": [titleNode],
    "[id^='JobDetails_AboutTheJob_'], [componentkey^='JobDetails_AboutTheJob_']": [descriptionNode],
    "main": [headerNode],
    "[role='main']": [headerNode]
  };
  const doc = {
    title: `${title} | ${company} | LinkedIn`,
    body: fakeElement({ text: `${headerNode.textContent}\n${description}` }),
    querySelector(selector) { return selectorMap[selector]?.[0] || null; },
    querySelectorAll(selector) { return selectorMap[selector] || []; }
  };
  const response = await executeIntegratedProductionRoute(popup, [
    { doc, frameId: 0, isTopFrame: true, url }
  ], url);
  assert.equal(response?.ok, true, response?.error || JSON.stringify(response));
  assert.equal(response.job.currentJobIdFromUrl, jobId);
  assert.equal(response.job.title, title);
  assert.equal(response.job.company, company);
  assert.equal(response.job.location, location);
  assert.match(response.job.description, /Responsibilities include shipping readable code/);
  assert.equal(response.job.aboutTheJobAnchorVisibility, "identity-bound-sdui-rendered");
  assert.equal(response.job.backendCallAttempted, false);
  assert.equal(response.job.creditReservationReached, false);
}

function assertLegacyExtractorIdentityAlignment() {
  assert.match(
    genericJobBoardsSource,
    /RoleSiftCurrentJobScan[\s\S]*extractActiveJobPosting[\s\S]*resolveCurrentJobSelection/,
    "legacy generic extraction must consume the safe current-job resolver when it is available"
  );
  assert.match(
    genericJobBoardsSource,
    /RoleSiftExtractors\.resolveCurrentJobSelection\s*=\s*resolveCurrentJobSelection/,
    "legacy extractors must expose one shared selected-job resolver"
  );
  assert.match(
    universalJobPostingSource,
    /RoleSiftExtractors\?\.resolveCurrentJobSelection/,
    "universal extraction must consume the shared selected-job resolver"
  );
  assert.match(
    contentIndexSource,
    /extractGenericJobBoard\(\{ resolvedSelection \}\)[\s\S]*extractJsonLdJobPosting\(\{ resolvedSelection \}\)[\s\S]*extractUniversalDomJob\(\{ resolvedSelection \}\)/,
    "the approved-direct overlay must pass one resolved selection to every legacy fallback extractor"
  );
  assert.match(
    contentIndexSource,
    /resolvedSelection\.ambiguous[\s\S]*code:\s*"JOB_IDENTITY_AMBIGUOUS"/,
    "the approved-direct overlay must fail closed when selected-job identity is ambiguous"
  );
  const retrySource = contentIndexSource.slice(
    contentIndexSource.indexOf("async function prepareCurrentJobForScan"),
    contentIndexSource.indexOf("function prepareJobObjectForScan")
  );
  assert.ok(
    retrySource.indexOf("resultPageMatches(expectedContext, candidateContext)") < retrySource.indexOf("if (candidateLength > bestLength)"),
    "legacy retry identity validation must run before content-length comparison"
  );
}

async function assertAllFrameFallbackKeepsValidFrameWhenSiblingHasNoResponse(popup) {
  const url = "https://www.linkedin.com/jobs/view/4433337420/";
  const doc = buildLinkedInDocument({
    kind: "linkedin-detail",
    url,
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)",
    activeJobId: "4433337420"
  }, [
    "About the job",
    "Christian Dior Couture invites interns to learn from experienced retail teams while supporting clients across London boutiques.",
    "Responsibilities include building client relationships, maintaining professional service, supporting merchandising and operational standards, and recording follow-up actions.",
    "Requirements include organisation, communication, attention to detail, passion for luxury retail, teamwork, resilience, and motivation to learn throughout the placement.",
    validDescription()
  ].join("\n"));
  const valid = await executeProductionFrame(popup, doc, url, 0, true, url);
  let injectionCount = 0;
  let extractionCount = 0;
  global.chrome = {
    scripting: {
      async executeScript(spec) {
        if (spec.files) {
          injectionCount += 1;
          return injectionCount === 1
            ? [{ frameId: 0, result: null }]
            : [{ frameId: 0, result: null }, { frameId: 2, result: null }];
        }
        extractionCount += 1;
        if (extractionCount === 1) return [];
        if (spec.target?.frameIds?.[0] === 0) return [valid];
        return [];
      }
    }
  };
  const response = await popup.tryExtractActiveJobAcrossFrames(7, url);
  assert.equal(response.ok, true, response.error || "one valid frame must survive a sibling with no response");
  assert.equal(response.job.title, "Sales Internship, London UK (Full-time, Summer Seasonal)");
  assert.equal(response.job.currentJobIdFromUrl, "4433337420");
  assert.equal(response.allFramesTerminalResponseCount, 1);
  assert.equal(response.allFramesTimeoutCount, 1);
  assert.equal(response.allFramesErrorCount, 0);
  assert.equal(response.allFramesFallbackAttempted, true);
}

async function assertZeroFrameResponsesFailExplicitly(popup) {
  const url = "https://www.linkedin.com/jobs/view/4433337420/";
  global.chrome = {
    scripting: {
      async executeScript(spec) {
        if (spec.files) {
          return spec.target?.allFrames
            ? [{ frameId: 0, result: null }, { frameId: 2, result: null }]
            : [{ frameId: 0, result: null }];
        }
        return [];
      }
    }
  };
  const response = await popup.tryExtractActiveJobAcrossFrames(7, url);
  assert.equal(response.ok, false);
  assert.equal(response.code, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(response.backendCallAttempted, false);
  assert.equal(response.creditReservationReached, false);
  assert.equal(response.cost, 0);
  assert.equal(response.directJobOpenRequired, false);
}

async function assertSafeProductionInjection(popup) {
  for (const url of [
    "https://www.linkedin.com/jobs/search/?currentJobId=123",
    "https://targetjobs.co.uk/jobs/graduate-analyst-456",
    "https://jobs.example.test/current-501"
  ]) {
    const calls = [];
    global.chrome = {
      scripting: {
        async executeScript(spec) {
          calls.push(spec);
          throw new Error("fixture-injection-stop");
        }
      }
    };
    const response = await popup.tryExtractActiveJobAcrossFrames(7, url);
    assert.equal(response.ok, false);
    assert.deepEqual(calls[0].files, popup.SAFE_CURRENT_JOB_SCRIPT_FILES, `${url} must inject the safe current-job stack`);
    assert.equal(calls[0].files.some((file) => /content\/extractors\//.test(file) || file.endsWith("src/content/index.js")), false, "third-party route must not inject the legacy overlay stack");
  }
}

async function assertTopFrameFastPathSurvivesHungChildFrame(popup) {
  const url = "https://www.linkedin.com/jobs/view/4435659890/";
  const description = [
    "About the job",
    "Overall Purpose",
    "Support Global Markets Sales and Structuring activities through control reporting, stakeholder coordination, and financial monitoring.",
    "Main Responsibilities include risk assessments, management information, operational incident follow-up, and business continuity planning.",
    "Required Skills include analytical ability, attention to detail, confidentiality, organisation, and Microsoft Office experience.",
    validDescription()
  ].join("\n");
  const doc = buildLinkedInDocument({
    kind: "linkedin-detail",
    url,
    title: "Intern – UK Business Management Sales & Structuring",
    company: "Natixis Corporate & Investment Banking",
    location: "London Area, United Kingdom",
    activeJobId: "4435659890"
  }, description);
  const topFrameResult = await executeProductionFrame(popup, doc, url, 0, true, url);
  const calls = [];
  global.chrome = {
    scripting: {
      async executeScript(spec) {
        calls.push(spec);
        if (spec.target?.allFrames) return new Promise(() => {});
        assert.deepEqual(spec.target?.frameIds, [0], "the first production extraction pass must target only the top frame");
        if (spec.files) return [{ frameId: 0, result: null }];
        return [topFrameResult];
      }
    }
  };
  let timeoutId;
  const response = await Promise.race([
    popup.tryExtractActiveJobAcrossFrames(7, url),
    new Promise((resolve) => {
      timeoutId = setTimeout(() => resolve({ timedOut: true }), 1200);
    })
  ]).finally(() => clearTimeout(timeoutId));
  assert.equal(response?.timedOut, undefined, "a hung child frame must not delay a valid visible top-frame job");
  assert.equal(response?.ok, true);
  assert.equal(response.job.title, "Intern – UK Business Management Sales & Structuring");
  assert.equal(response.job.currentJobIdFromUrl, "4435659890");
  assert.equal(response.topFrameFastPathSelected, true);
  assert.equal(response.allFramesFallbackAttempted, false);
  assert.equal(calls.some((spec) => spec.target?.allFrames), false, "valid top-frame extraction must not start the hung all-frame pass");
}

async function assertEmbeddedAtsSuppressesTopFrameFastPath(popup) {
  const url = "https://www.ccof.org/about/careers/?gh_jid=5317103008";
  const marketingText = [
    "Work at CCOF",
    "Our Mission, Vision, and Values",
    "Join a collaborative organisation supporting organic certification and sustainable agriculture.",
    "Benefits include holidays, flexible paid time off, staff celebrations, remote work, and a cohesive staff culture.",
    validDescription()
  ].join("\n");
  const iframe = fakeElement({ attrs: { src: "https://job-boards.greenhouse.io/embed/job_app?for=ccof&token=5317103008" } });
  const doc = makeDocument({
    title: "Work at CCOF",
    company: "Our Mission, Vision, and Values",
    description: marketingText,
    bodyText: marketingText,
    selectorMap: { "iframe[src]": [iframe], "iframe": [iframe] }
  });
  const topFrameResult = await executeProductionFrame(popup, doc, url, 0, true, url);
  assert.equal(topFrameResult?.result?.ok, false, "the shared resolver must reject the employer-marketing top frame before embedded ATS fallback");
  assert.equal(topFrameResult?.result?.code, "JOB_SELECTION_UNCONFIRMED");
  assert.equal(topFrameResult?.result?.backendCallAttempted, false);
  let allFramesStarted = false;
  global.chrome = {
    permissions: {
      async contains() {
        return false;
      }
    },
    scripting: {
      async executeScript(spec) {
        if (spec.target?.allFrames) allFramesStarted = true;
        if (spec.files) return [{ frameId: 0, result: null }];
        return [topFrameResult];
      }
    }
  };
  const response = await popup.tryExtractActiveJobAcrossFrames(7, url);
  assert.equal(response.ok, false);
  assert.equal(response.code, "ACTIVE_TAB_ACCESS_FAILED");
  assert.equal(response.backendCallAttempted, false);
  assert.equal(response.topFrameFastPathSuppressedForEmbeddedAts, true);
  assert.deepEqual(response.embeddedFrameOrigins, ["https://job-boards.greenhouse.io"]);
  assert.equal(allFramesStarted, false, "missing embedded ATS permission should be recovered before all-frame injection");
}

async function assertEmbeddedFrameUsesItsOwnProviderUrl(popup) {
  const outerUrl = "https://www.ccof.org/about/careers/?gh_jid=5317103008";
  const frameUrl = "https://job-boards.greenhouse.io/embed/job_app?for=ccof&validityToken=test-secret&token=5317103008";
  const doc = makeDocument({ bodyText: validDescription() });
  let observedUrl = "";
  const frameWindow = {
    location: { href: frameUrl },
    RoleSiftCurrentJobScan: {
      extractLinkedInSelectedCardIdentity() { return {}; },
      async extractCurrentJobForScanWithReadinessWait(options = {}) {
        observedUrl = options.url || "";
        return { ok: false, code: "TEST_COMPLETE", readiness: {}, job: null };
      }
    }
  };
  frameWindow.top = {};
  global.window = frameWindow;
  global.document = doc;
  await popup.rolesiftExtractCurrentJobFrame(outerUrl, "active-job-visible-anchor-v1", "test-request");
  assert.equal(observedUrl, frameUrl, "embedded extraction must classify the child document by its own provider URL");
}

async function assertEmbeddedAtsChildWinsAfterPermission(popup) {
  const outerUrl = "https://www.ccof.org/about/careers/?gh_jid=5317103008";
  const frameUrl = "https://job-boards.greenhouse.io/embed/job_app?for=ccof&validityToken=test-secret&token=5317103008";
  const marketingText = [
    "Work at CCOF",
    "Our Mission, Vision, and Values",
    "Join a collaborative organisation supporting organic certification and sustainable agriculture.",
    "Benefits include holidays, flexible paid time off, staff celebrations, remote work, and a cohesive staff culture.",
    validDescription()
  ].join("\n");
  const iframe = fakeElement({ attrs: { src: frameUrl } });
  const outer = makeDocument({
    title: "Work at CCOF",
    company: "Our Mission, Vision, and Values",
    description: marketingText,
    bodyText: marketingText,
    selectorMap: { "iframe[src]": [iframe], "iframe": [iframe] }
  });
  const child = buildGenericDocument({
    kind: "embedded-multi-frame",
    title: "Bilingual Certification Operations Assistant (Spanish)",
    company: "CCOF",
    location: "Remote - in the United States"
  }, ensureBackendLength([
    "CCOF advances organic agriculture for a healthy world.",
    "The assistant reviews certification applications, maintains accurate records, and communicates with Spanish-speaking clients.",
    "Candidates must be fluent in English and Spanish, organised, detail-oriented, and authorised to work in the United States.",
    validDescription()
  ].join("\n")));
  const outerProof = await executeProductionFrame(popup, outer, outerUrl, 0, true, outerUrl);
  const childProof = await executeProductionFrame(popup, child, outerUrl, 2, false, frameUrl);
  assert.equal(childProof?.result?.ok, true, JSON.stringify(childProof?.result || {}));
  const directAggregation = popup.aggregateGenericFrameExtractions([outerProof, childProof], outerUrl);
  assert.equal(directAggregation.selected?.job?.title, "Bilingual Certification Operations Assistant (Spanish)", JSON.stringify(directAggregation.debug || {}));
  const response = await executeIntegratedProductionRoute(popup, [
    { doc: outer, frameId: 0, isTopFrame: true, url: outerUrl },
    { doc: child, frameId: 2, isTopFrame: false, url: frameUrl }
  ], outerUrl);
  assert.equal(response?.ok, true, response?.error || "matching embedded ATS child should be selected");
  assert.equal(response.topFrameFastPathSuppressedForEmbeddedAts, true, JSON.stringify({
    topFrameFastPathSelected: response.topFrameFastPathSelected,
    topFrameFastPathSuppressedForEmbeddedAts: response.topFrameFastPathSuppressedForEmbeddedAts,
    embeddedFrameOrigins: response.embeddedFrameOrigins,
    allFramesFallbackAttempted: response.allFramesFallbackAttempted,
    selectedFrameId: response.job?.selectedFrameId,
    selectedFrameUrl: response.job?.selectedFrameUrl
  }));
  assert.equal(response.job.title, "Bilingual Certification Operations Assistant (Spanish)");
  assert.equal(response.job.company, "CCOF");
  assert.equal(response.job.selectedFrameId, "2");
  assert.match(response.job.selectedFrameUrl, /token=5317103008/);
  assert.doesNotMatch(response.job.selectedFrameUrl, /validityToken/i, "ephemeral Greenhouse tokens must not enter diagnostics");
  assert.doesNotMatch(response.job.description || "", /Our Mission, Vision, and Values/);
}

function installPopupGlobals() {
  global.document = { getElementById: () => null };
  global.window = { RoleSiftBuildInfo: {} };
  global.navigator = {};
  global.RoleSiftShared = Shared;
  global.RoleSiftDomainPolicy = DomainPolicy;
  global.RoleSiftJobMetadata = Metadata;
  global.RoleSiftScanContext = ScanContext;
  global.RoleSiftHostPermissions = HostPermissions;
  global.chrome = {};
}

function assertDeterministicRouting() {
  const cases = [
    ["https://www.linkedin.com/jobs/view/1", "linkedin"],
    ["https://evil.example/link?next=linkedin.com/jobs/view/1", "generic"],
    ["https://notlinkedin.com/jobs/view/1", "generic"],
    ["https://www.targetjobs.co.uk/jobs/1", "targetjobs"],
    ["https://targetjobs.co.uk.example.test/jobs/1", "generic"],
    ["https://www.brightnetwork.co.uk/graduate-jobs/example/1", "brightnetwork"],
    ["https://www.gradcracker.com/hub/example/graduate-job/1", "gradcracker"],
    ["https://www.milkround.com/jobs/graduate-analyst", "generic"],
    ["https://www.prospects.ac.uk/employer-profiles/example/jobs/graduate-analyst", "generic"],
    ["http://localhost:4173/linkedin.com/jobs/view/1", "generic"]
  ];
  for (const [url, expected] of cases) {
    assert.equal(DomainPolicy.scannerProviderForUrl(url), expected, `provider route for ${url}`);
    assert.equal(DomainPolicy.scannerProviderForUrl(url), expected, "provider route must be stable across calls");
  }
  for (const url of [
    "https://www.brightnetwork.co.uk/graduate-jobs/example/1",
    "https://www.targetjobs.co.uk/jobs/1",
    "https://www.gradcracker.com/hub/example/graduate-job/1",
    "https://www.milkround.com/jobs/graduate-analyst",
    "https://www.prospects.ac.uk/employer-profiles/example/jobs/graduate-analyst"
  ]) {
    const policy = DomainPolicy.getScanModeForUrl(url);
    assert.equal(policy.restricted, true, `${url} should remain a restricted user-triggered scan source`);
    assert.equal(policy.approvedDirect, false, `${url} should not use approved-direct overlay scanning`);
  }
}

function assertLegacyLinkedInFence() {
  const source = fs.readFileSync(path.join(root, "src", "content", "extractors", "linkedinJobs.js"), "utf8");
  for (const url of ["https://targetjobs.co.uk/jobs/1", "http://localhost:4173/linkedin-fixture"]) {
    let visibleTextReads = 0;
    const parsed = new URL(url);
    const context = {
      window: {
        RoleSiftDomainPolicy: DomainPolicy,
        RoleSiftJobMetadata: Metadata,
        RoleSiftShared: {
          ...Shared,
          getVisibleText() { visibleTextReads += 1; return "About the job Apply Easy Apply"; }
        }
      },
      document: { body: {}, querySelector: () => null, querySelectorAll: () => [] },
      location: { href: url, pathname: parsed.pathname }
    };
    vm.runInNewContext(source, context, { filename: "linkedinJobs.js" });
    assert.equal(context.window.RoleSiftExtractors.extractLinkedInJob(), null);
    assert.equal(visibleTextReads, 0, "LinkedIn DOM logic must not run on a non-LinkedIn host");
  }
}

function assertUxWiring(popupHooks) {
  const popup = fs.readFileSync(path.join(root, "src", "popup", "popup.js"), "utf8");
  const background = fs.readFileSync(path.join(root, "src", "background", "index.js"), "utf8");
  const content = fs.readFileSync(path.join(root, "src", "content", "index.js"), "utf8");
  assert.doesNotMatch(popup, /scanBlocked\.code !== "SCAN_LIMIT_REACHED"/);
  assert.doesNotMatch(popup, /block && block\.code !== "SCAN_LIMIT_REACHED"/);
  assert.match(popup, /async function startCurrentJobScan[\s\S]*scanBlockInfo\(normalizedScanType, currentAccountStatus,[\s\S]*allowCachedReplay:[\s\S]*return;/);
  assert.match(background, /preserveManualSelectionForFallback[\s\S]*chrome\.storage\.session\.set/);
  assert.match(popup, /GET_PENDING_MANUAL_SELECTION[\s\S]*Selected job text is ready to review/);
  assert.match(content, /catch \(error\) \{[\s\S]*RUNTIME_MESSAGE_FAILED[\s\S]*render\(\{ reason: "runtime_message_failed"/);
  assert.doesNotMatch(content, /dispatchEvent\(new CustomEvent\("rolesift:analytics"/);
  assert.match(content, /window\.RoleSiftPreview\) return `\/\$\{String\(path/, "preview assets must resolve from the site root");
  const resultBody = content.match(/return `\n\s*\$\{renderVerdict\(\)\}[\s\S]*?<p class="rc-meta">/)?.[0] || "";
  assert.ok(resultBody.indexOf("renderTabContent") < resultBody.indexOf("renderValidationFeedback"), "decision content must render before optional feedback");
  assert.match(content, /\["quick", "Quick Check", "Fast triage"[\s\S]*\["full", "Profile Match"[\s\S]*\["deep", "Application Strategy"/, "overlay scan controls must use the public scan names");
  assert.match(content, /\.rc-panel-body \{ min-height: 0; flex: 1 1 auto; overflow-y: auto;/, "long overlay results must retain a usable flex scroll range");
  assert.match(content, /rc-choice-row" role="radiogroup"[\s\S]*role="radio" aria-checked=/, "pre-scan decision controls must expose radio selection semantics");
  assert.match(content, /rc-scan-types" role="radiogroup"[\s\S]*role="radio" aria-checked=/, "overlay scan tiers must expose radio selection semantics");
  const exhausted = popupHooks.scanBlockInfo("quick", {
    ok: true,
    plan: "free",
    profile_complete: true,
    allowed_scan_types: ["quick"],
    credit_allowance: 8,
    credits_remaining: 0,
    scan_costs: { quick: 1, full_cv: 2, deep: 4 }
  });
  assert.equal(exhausted.code, "SCAN_LIMIT_REACHED", "trusted zero-credit state must block before extraction");
  const cachedReplay = popupHooks.scanBlockInfo("quick", {
    ok: true,
    plan: "free",
    profile_complete: true,
    allowed_scan_types: ["quick"],
    credit_allowance: 8,
    credits_remaining: 0,
    scan_costs: { quick: 1, full_cv: 2, deep: 4 }
  }, { allowCachedReplay: true });
  assert.equal(cachedReplay, null, "an explicit replay may reach the zero-cost backend cache lookup at zero credits");
  const unavailableDeep = popupHooks.scanBlockInfo("deep", {
    ok: true,
    plan: "beta",
    profile_complete: true,
    allowed_scan_types: ["quick", "full_cv"],
    credit_allowance: 336,
    credits_remaining: 289,
    scan_costs: { quick: 2, full_cv: 5, deep: 10 }
  });
  assert.equal(unavailableDeep.code, "SCAN_TYPE_NOT_ALLOWED");
  assert.equal(
    popupHooks.scanSelectionBlockStatusText(unavailableDeep),
    "This invite-access account is not approved for this scan level. Choose an included scan type or upgrade your plan."
  );
  assert.match(popup, /function selectScanType[\s\S]*scanSelectionBlockStatusText\(block\)[\s\S]*scanSelectionBlockStatusActive = true/, "selecting an unavailable tier must show its exact entitlement reason");
  assert.match(popup, /action === "rescan"[\s\S]*startCurrentJobScan\([\s\S]*allowCachedReplay:\s*true[\s\S]*startManualScan\([\s\S]*allowCachedReplay:\s*true/, "only the explicit re-scan action should request cached-replay access");
  const startSource = popup.slice(popup.indexOf("async function startCurrentJobScan"), popup.indexOf("async function tryExtractActiveJobWithTemporaryAccess"));
  assert.ok(startSource.indexOf("scanBlockInfo(normalizedScanType, currentAccountStatus") < startSource.indexOf("tryExtractActiveJobWithTemporaryAccess"), "initial-scan credit block must precede page injection/extraction");
}

function readFixture(filename) {
  const html = fs.readFileSync(path.join(fixtureDir, filename), "utf8");
  const match = html.match(/<script id="rolesift-fixture" type="application\/json">([\s\S]*?)<\/script>/i);
  assert.ok(match, `${filename} must contain a fixture model`);
  return { html, model: JSON.parse(match[1]) };
}

async function runFixture(popup, fixture, filename) {
  const { model, html } = fixture;
  if (model.kind === "multi-frame") return runMultiFrameFixture(popup, model);
  if (model.kind === "embedded-multi-frame") return runEmbeddedMultiFrameFixture(popup, model);
  if (model.kind === "linkedin-spa") return runSpaFixture(popup, model);

  const doc = buildDocument(model, html);
  const response = await executeIntegratedProductionRoute(popup, [{ doc, frameId: 0, isTopFrame: true, url: model.url }], model.url);

  if (model.expected === "blocked") {
    assert.equal(response.ok, false, `${filename} must not produce a selected job`);
    return;
  }
  assert.ok(response?.ok, `${filename} should produce a selected production-route result: ${JSON.stringify(response)}`);
  assert.equal(response.job.title, model.title, `${filename} title`);
  if (model.company) assert.equal(response.job.company, model.company, `${filename} company`);
  if (model.location) assert.equal(response.job.location, model.location, `${filename} location`);
  assert.doesNotMatch(response.job.description || response.job.rawText || "", /Recommended Senior Director|Recommended role content|Sales Manager — OtherCo|Stale Sales Manager/);
}

async function runMultiFrameFixture(popup, model) {
  const active = buildGenericDocument(model, ensureBackendLength(model.activeDescription));
  const recommendedModel = { ...model, url: model.recommendedUrl, title: model.recommendedTitle, company: model.recommendedCompany };
  const recommended = buildGenericDocument(recommendedModel, ensureBackendLength(model.recommendedDescription));
  const response = await executeIntegratedProductionRoute(popup, [
    { doc: active, frameId: 0, isTopFrame: true, url: model.url },
    { doc: recommended, frameId: 2, isTopFrame: false, url: model.recommendedUrl }
  ], model.url);
  assert.ok(response?.ok);
  assert.equal(response.job.title, model.title);
  assert.doesNotMatch(response.job.description || "", /Recommended role content/);
}

async function runEmbeddedMultiFrameFixture(popup, model) {
  const outer = makeDocument({
    title: model.outerTitle || "Careers",
    company: model.company,
    bodyText: model.outerText || "Careers Open positions View our current opportunities and apply through the embedded job board."
  });
  const frameModel = { ...model, url: model.frameUrl };
  const frame = buildGenericDocument(frameModel, ensureBackendLength(model.activeDescription));
  const outerProof = await executeProductionFrame(popup, outer, model.url, 0, true, model.url);
  const childProof = await executeProductionFrame(popup, frame, model.url, 2, false, model.frameUrl);
  assert.ok(childProof?.result?.ok, `embedded child frame extraction failed: ${JSON.stringify(childProof?.result)}`);
  const aggregation = popup.aggregateGenericFrameExtractions([outerProof, childProof], model.url);
  const response = aggregation.selected;
  assert.ok(response?.ok, `${model.url} embedded ATS frame should be selected: ${JSON.stringify(aggregation)}`);
  assert.equal(response.job.title, model.title);
  assert.equal(response.job.company, model.company);
  assert.equal(response.job.location, model.location);
  assert.equal(response.job.selectedFrameId, "2");
  assert.doesNotMatch(response.job.description || "", /View our current opportunities|Recommended role content/);
}

async function runSpaFixture(popup, model) {
  const previousModel = { ...model, url: model.previousUrl, title: model.previousTitle, company: model.previousCompany, activeJobId: model.previousJobId };
  const oldDoc = buildLinkedInDocument(previousModel, ensureBackendLength(model.previousDescription));
  const newDoc = buildLinkedInDocument(model, ensureBackendLength(sectionText(readFixture("linkedin-spa-transition.html").html)));
  const response = await executeIntegratedProductionRoute(popup, [
    { doc: oldDoc, frameId: 1, isTopFrame: false, url: model.previousUrl },
    { doc: newDoc, frameId: 0, isTopFrame: true, url: model.url }
  ], model.url);
  assert.ok(response?.ok);
  assert.equal(response.job.title, model.title);
  assert.notEqual(response.job.title, previousModel.title);
}

async function executeIntegratedProductionRoute(popup, frames, targetUrl) {
  global.chrome = {
    permissions: {
      async contains() {
        return true;
      }
    },
    scripting: {
      async executeScript(spec) {
        const requestedFrameIds = Array.isArray(spec.target?.frameIds)
          ? new Set(spec.target.frameIds.map(Number))
          : null;
        const targetedFrames = spec.target?.allFrames
          ? frames
          : requestedFrameIds
            ? frames.filter((frame) => requestedFrameIds.has(Number(frame.frameId)))
            : frames.filter((frame) => Number(frame.frameId) === 0);
        if (spec.files) {
          assert.deepEqual(spec.files, popup.SAFE_CURRENT_JOB_SCRIPT_FILES);
          return targetedFrames.map((frame) => ({ frameId: frame.frameId, result: null }));
        }
        assert.equal(spec.func, popup.rolesiftExtractCurrentJobFrame, "production route must execute the exported popup frame wrapper");
        const results = [];
        for (const frame of targetedFrames) {
          results.push(await executeProductionFrame(popup, frame.doc, targetUrl, frame.frameId, frame.isTopFrame, frame.url));
        }
        return results;
      }
    }
  };
  return popup.tryExtractActiveJobAcrossFrames(7, targetUrl);
}

async function executeProductionFrame(popup, doc, targetUrl, frameId, isTopFrame, frameUrl = targetUrl) {
  const helper = loadHelper(doc, frameUrl);
  const parsed = new URL(frameUrl);
  const frameWindow = {
    RoleSiftCurrentJobScan: helper,
    location: { href: frameUrl, pathname: parsed.pathname, search: parsed.search }
  };
  frameWindow.top = isTopFrame ? frameWindow : {};
  global.window = frameWindow;
  global.document = doc;
  const value = await popup.rolesiftExtractCurrentJobFrame(targetUrl, "active-job-visible-anchor-v1");
  return { frameId, result: value };
}

function buildDocument(model, html) {
  const fixtureDescription = sectionText(html) || validDescription();
  const description = model.expected === "success" ? ensureBackendLength(fixtureDescription) : fixtureDescription;
  if (model.kind.startsWith("linkedin")) return buildLinkedInDocument(model, description, model.kind === "linkedin-collapsed", html);
  if (model.kind === "listing") return makeDocument({
    description: stripHtml(html), title: model.title, company: "", bodyText: stripHtml(html), jobCards: 6
  });
  const jsonLdPostings = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].map((match) => {
    const posting = JSON.parse(match[1]);
    if (posting?.description) posting.description = ensureBackendLength(posting.description);
    return posting;
  });
  return buildGenericDocument(model, description, jsonLdPostings, html);
}

function buildLinkedInDocument(model, description, collapsed = false, html = "") {
  const hiddenMatch = html.match(/<section\s+hidden[^>]*>([\s\S]*?)<\/section>/i);
  return makeLinkedInTwoPaneDocument({
    leftText: tagText(html, "aside") || "Similar jobs\nRecommended Sales Manager\nOtherCo\nEasy Apply",
    title: model.title,
    company: model.company,
    location: model.location,
    description,
    collapsed,
    activeJobId: model.activeJobId || "123",
    leftCurrentJobCard: false,
    hiddenStaleText: hiddenMatch ? stripHtml(hiddenMatch[1]) : ""
  });
}

function buildGenericDocument(model, description, jsonLdPostings = [], html = "") {
  const titleNode = fakeElement({ text: model.title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: model.company });
  const locationNode = fakeElement({ text: model.location });
  const organizationNameNode = fakeElement({ attrs: { tag: "meta", content: model.company } });
  const hiringOrganizationNode = fakeElement({
    attrs: { tag: "div", itemprop: "hiringOrganization" },
    children: [organizationNameNode],
    selectorMap: { "[itemprop='name']": [organizationNameNode] }
  });
  const formattedLocationNode = fakeElement({
    attrs: { tag: "spl-job-location", formattedaddress: model.location }
  });
  const addressLocalityNode = fakeElement({ attrs: { tag: "meta", content: model.addressLocality || "London" } });
  const addressRegionNode = fakeElement({ attrs: { tag: "meta", content: model.addressRegion || "" } });
  const addressCountryNode = fakeElement({ attrs: { tag: "meta", content: model.addressCountry || "United Kingdom" } });
  const microdataLocationNode = fakeElement({
    attrs: { tag: "li", itemprop: "jobLocation" },
    children: [formattedLocationNode, addressLocalityNode, addressRegionNode, addressCountryNode],
    selectorMap: {
      "[formattedaddress]": [formattedLocationNode],
      "[itemprop='addressLocality']": [addressLocalityNode],
      "[itemprop='addressRegion']": [addressRegionNode],
      "[itemprop='addressCountry']": [addressCountryNode]
    }
  });
  const advertOnly = model.kind === "job-advert";
  const microdataOnly = model.kind === "smartrecruiters-microdata";
  const descriptionNode = fakeElement({ text: description, innerText: description, attrs: { class: advertOnly ? "job-advert" : "job-description" } });
  const activeJobId = model.kind === "mixed" ? String(model.activeJobId || "active-job") : "";
  const selectedCard = model.kind === "mixed" ? fakeElement({
    text: `${model.title}\n${model.company}`,
    attrs: {
      id: "selected-customer-analyst",
      class: "job-card is-selected",
      "data-job-id": activeJobId,
      "aria-selected": "true",
      "aria-controls": "active-customer-analyst-detail"
    },
    children: [titleNode, companyNode],
    selectorMap: { "h3": [titleNode], ".company-name": [companyNode] }
  }) : null;
  const activeDetail = model.kind === "mixed" ? fakeElement({
    text: `${model.title}\n${model.company}\n${model.location}\n${description}`,
    attrs: {
      id: "active-customer-analyst-detail",
      class: "job-detail active",
      "data-job-id": activeJobId,
      "aria-labelledby": "selected-customer-analyst"
    },
    children: [titleNode, companyNode, locationNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      ".company-name": [companyNode],
      ".job-location": [locationNode],
      "[class*='location' i]": [locationNode],
      ".job-description": [descriptionNode],
      "article": [descriptionNode]
    }
  }) : null;
  const detailSelectorMap = advertOnly ? { ".job-advert": [descriptionNode] } : { ".job-description": [descriptionNode] };
  const listingCards = model.kind === "mixed" ? Math.max(2, (tagText(html, "aside").match(/Apply/gi) || []).length) : 0;
  return makeDocument({
    description,
    descriptionSelector: advertOnly ? ".job-advert" : ".job-description",
    title: model.title,
    company: model.company,
    documentTitle: model.title,
    jsonLdPostings,
    selectorMap: {
      "h1": [titleNode],
      ".company-name": microdataOnly ? [] : [companyNode],
      "[itemprop='hiringOrganization']": microdataOnly ? [hiringOrganizationNode] : [],
      ".job-location": microdataOnly ? [] : [locationNode],
      "[class*='location' i]": microdataOnly ? [] : [locationNode],
      "[itemprop='jobLocation']": microdataOnly ? [microdataLocationNode] : [],
      ...detailSelectorMap,
      "article": activeDetail ? [selectedCard, descriptionNode] : [descriptionNode],
      "main": activeDetail ? [activeDetail] : [descriptionNode],
      "#active-customer-analyst-detail": activeDetail ? [activeDetail] : [],
      "[aria-selected='true'][data-job-id]": selectedCard ? [selectedCard] : [],
      "[class*='selected' i][data-job-id]": selectedCard ? [selectedCard] : [],
      "[data-job-id][class*='detail' i]": activeDetail ? [activeDetail] : [],
      "[class*='job-detail' i]": activeDetail ? [activeDetail] : [],
      ".job-detail": activeDetail ? [activeDetail] : []
    },
    jobCards: listingCards,
    bodyText: `${tagText(html, "aside")}\n${model.title}\n${model.company}\n${model.location}\n${description}`
  });
}

function tagText(html, tag) {
  const match = String(html || "").match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? stripHtml(match[1]) : "";
}

function sectionText(html) {
  const matches = [...html.matchAll(/<(?:section|article)[^>]*(?:id="job-details"|class="[^"]*job-description[^"]*")[^>]*>([\s\S]*?)<\/(?:section|article)>/gi)];
  return matches.length ? stripHtml(matches[matches.length - 1][1]) : "";
}

function stripHtml(value) {
  return String(value || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function ensureBackendLength(value) {
  const text = String(value || "").trim();
  if (!text || text.length >= 560) return text;
  return Array.from({ length: Math.ceil(560 / Math.max(1, text.length)) }, () => text).join("\n");
}
