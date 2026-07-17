#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Shared = require("../src/lib/shared");
const Metadata = require("../src/lib/jobMetadata");
const ScanContext = require("../src/lib/scanContext");
const {
  loadHelper,
  makeDocument,
  makeLinkedInTwoPaneDocument,
  fakeElement,
  validDescription
} = require("./check-safe-current-job-scan");

const root = path.resolve(__dirname, "..");
const fixtureDir = path.join(root, "scripts", "fixtures", "production-extractor-routing");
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
  assertLegacyLinkedInFence();
  assertUxWiring(popup);
  await assertSafeProductionInjection(popup);
  await assertTopFrameFastPathSurvivesHungChildFrame(popup);

  for (const filename of requiredFixtures) {
    const fixture = readFixture(filename);
    await runFixture(popup, fixture, filename);
  }
  console.log(`PASS production extractor routing (${requiredFixtures.length} fixtures)`);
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

function installPopupGlobals() {
  global.document = { getElementById: () => null };
  global.window = { RoleSiftBuildInfo: {} };
  global.navigator = {};
  global.RoleSiftShared = Shared;
  global.RoleSiftDomainPolicy = DomainPolicy;
  global.RoleSiftJobMetadata = Metadata;
  global.RoleSiftScanContext = ScanContext;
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
  assert.match(popup, /async function startCurrentJobScan[\s\S]*scanBlockInfo\(normalizedScanType, currentAccountStatus\)[\s\S]*return;/);
  assert.match(background, /preserveManualSelectionForFallback[\s\S]*chrome\.storage\.session\.set/);
  assert.match(popup, /GET_PENDING_MANUAL_SELECTION[\s\S]*Selected job text is ready to review/);
  assert.match(content, /catch \(error\) \{[\s\S]*RUNTIME_MESSAGE_FAILED[\s\S]*render\(\{ reason: "runtime_message_failed"/);
  assert.doesNotMatch(content, /dispatchEvent\(new CustomEvent\("rolesift:analytics"/);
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
  const startSource = popup.slice(popup.indexOf("async function startCurrentJobScan"), popup.indexOf("async function tryExtractActiveJobWithTemporaryAccess"));
  assert.ok(startSource.indexOf("scanBlockInfo(normalizedScanType, currentAccountStatus)") < startSource.indexOf("tryExtractActiveJobWithTemporaryAccess"), "credit block must precede page injection/extraction");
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
    scripting: {
      async executeScript(spec) {
        const targetedFrames = spec.target?.allFrames
          ? frames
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
      ".company-name": microdataOnly ? [] : [companyNode],
      "[itemprop='hiringOrganization']": microdataOnly ? [hiringOrganizationNode] : [],
      ".job-location": microdataOnly ? [] : [locationNode],
      "[class*='location' i]": microdataOnly ? [] : [locationNode],
      "[itemprop='jobLocation']": microdataOnly ? [microdataLocationNode] : [],
      ...detailSelectorMap,
      "article": [descriptionNode],
      "main": [descriptionNode]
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
