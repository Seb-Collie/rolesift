#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const DomainPolicy = require("../src/lib/domainPolicy");

const {
  SCAN_MODES,
  SOURCE_MODES,
  getScanModeForUrl,
  sourceModeForUrl
} = DomainPolicy;

main();

function main() {
  assertRestrictedDomainsUseManualMode();
  assertApprovedDomainsUseDirectMode();
  assertUnknownDomainsUseManualMode();
  assertSourceModeCannotUpgradeRestrictedDomains();
  assertSubdomainHandlingIsSafe();
  assertManifestsDoNotAutoInjectRestrictedDomains();
  assertManifestsUseActiveTabScriptingOnlyForRestrictedHosts();
  assertOverlayBrandAssetsAreAvailableWithoutPermanentHostAccess();
  assertRestrictedAndUnknownUiCannotInjectCaptureHelpers();

  console.log("PASS domain policy checks");
}

function assertOverlayBrandAssetsAreAvailableWithoutPermanentHostAccess() {
  const expectedResources = new Set([
    "src/assets/brand/rolesift-icon-128.png",
    "src/assets/brand/rolesift-logo.png",
    "src/assets/brand/rolesift-logo-light.png",
    "src/assets/brand/rolesift-logo-dark.png"
  ]);
  ["manifest.json", "manifest.private-test.json", "manifest.release.json"].forEach((manifestName) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", manifestName), "utf8"));
    const resourceRule = (manifest.web_accessible_resources || []).find((entry) =>
      (entry.resources || []).includes("src/assets/brand/rolesift-logo.png")
    );
    assert.ok(resourceRule, `${manifestName} must expose the overlay brand assets`);
    assert.deepEqual(new Set(resourceRule.resources || []), expectedResources, `${manifestName} must expose only the expected brand assets in this rule`);
    assert.equal(resourceRule.use_dynamic_url, true, `${manifestName} must use a per-session dynamic URL for web-accessible brand assets`);
    assert.equal((resourceRule.matches || []).includes("http://*/*"), true, `${manifestName} must render the overlay brand on user-invoked HTTP job pages`);
    assert.equal((resourceRule.matches || []).includes("https://*/*"), true, `${manifestName} must render the overlay brand on user-invoked HTTPS job pages`);
  });
}

function assertRestrictedAndUnknownUiCannotInjectCaptureHelpers() {
  const popup = fs.readFileSync(path.join(__dirname, "..", "src", "popup", "popup.js"), "utf8");
  const background = fs.readFileSync(path.join(__dirname, "..", "src", "background", "index.js"), "utf8");
  const popupHtml = fs.readFileSync(path.join(__dirname, "..", "src", "popup", "popup.html"), "utf8");
  assert.match(popup, /const SAFE_CURRENT_JOB_SCRIPT_FILES = \[\];/, "popup must not retain a restricted-site injection bundle");
  assert.match(background, /const SAFE_CURRENT_JOB_SCRIPT_FILES = \[\];/, "background must not retain a restricted-site injection bundle");
  assert.match(background, /validateExtensionScanSourcePolicy/, "background scan messages must pass the shared source-policy guard");
  assert.match(background, /Do not read, retain, or transmit selected text from restricted or unknown/, "restricted context-menu text must be discarded");
  assert.match(popupHtml, /Direct capture isn’t available on this site/, "paste mode must explain why direct capture is unavailable");
  assert.match(popupHtml, /id="manualJobText"[^>]*maxlength="30000"/, "paste input must enforce its maximum length in the UI");
  assert.match(popupHtml, /id="manualLocation"/, "location must remain optional manual metadata");
}

function assertRestrictedDomainsUseManualMode() {
  [
    "https://linkedin.com/jobs/view/123",
    "https://www.linkedin.com/jobs/view/123",
    "https://indeed.com/viewjob?jk=123",
    "https://uk.indeed.com/viewjob?jk=123",
    "https://glassdoor.com/job-listing/example",
    "https://glassdoor.co.uk/job-listing/example",
    "https://reed.co.uk/jobs/example/123",
    "https://www.reed.co.uk/jobs/example/123",
    "https://totaljobs.com/job/example",
    "https://www.totaljobs.com/job/example",
    "https://milkround.com/jobs/example",
    "https://www.milkround.com/jobs/example",
    "https://gradcracker.com/hub/example/job",
    "https://www.gradcracker.com/hub/example/job",
    "https://brightnetwork.co.uk/graduate-jobs/example",
    "https://www.brightnetwork.co.uk/graduate-jobs/example",
    "https://targetjobs.co.uk/jobs/example",
    "https://www.targetjobs.co.uk/jobs/example",
    "https://groupgti.com/jobs/example",
    "https://prospects.ac.uk/job-profiles/example",
    "https://www.prospects.ac.uk/job-profiles/example"
  ].forEach((url) => {
    const policy = getScanModeForUrl(url);
    assert.equal(policy.scanMode, SCAN_MODES.restrictedManualPaste, `${url} should require user-provided paste`);
    assert.equal(policy.restricted, true, `${url} should be marked restricted`);
    assert.equal(policy.manualRequired, true, `${url} should require manual paste`);
  });
}

function assertApprovedDomainsUseDirectMode() {
  [
    "https://rolesift.com/preview/index.html",
    "https://www.rolesift.com/employer/jobs/123",
    "http://localhost:4173/preview/index.html",
    "http://127.0.0.1:4173/preview/index.html"
  ].forEach((url) => {
    const policy = getScanModeForUrl(url);
    assert.equal(policy.scanMode, SCAN_MODES.approvedDirectScan, `${url} should be approved direct`);
    assert.equal(policy.approvedDirect, true, `${url} should be marked approved`);
  });
}

function assertUnknownDomainsUseManualMode() {
  [
    "https://example.com/careers/software-engineer",
    "https://jobs.example.org/roles/graduate-analyst",
    "not-a-url"
  ].forEach((url) => {
    const policy = getScanModeForUrl(url);
    assert.equal(policy.scanMode, SCAN_MODES.unknownManualPaste, `${url} should fail closed to manual paste`);
    assert.equal(policy.manualRequired, true, `${url} should require manual scan mode`);
  });
}

function assertSourceModeCannotUpgradeRestrictedDomains() {
  assert.equal(
    sourceModeForUrl("https://www.linkedin.com/jobs/view/123", SOURCE_MODES.approvedDirect),
    SOURCE_MODES.manualPaste
  );
  assert.equal(
    sourceModeForUrl("https://www.linkedin.com/jobs/view/123", SOURCE_MODES.userInitiatedExpandedCurrentJobScan),
    SOURCE_MODES.manualPaste
  );
  assert.equal(
    sourceModeForUrl("https://rolesift.com/employer/jobs/123", SOURCE_MODES.approvedDirect),
    SOURCE_MODES.approvedDirectScan
  );
}

function assertSubdomainHandlingIsSafe() {
  assert.equal(getScanModeForUrl("https://JOBS.LinkedIn.COM/view/123?x=1").scanMode, SCAN_MODES.restrictedManualPaste);
  assert.equal(getScanModeForUrl("https://linkedin.com.evil.test/jobs/123").scanMode, SCAN_MODES.unknownManualPaste);
  assert.equal(getScanModeForUrl("https://rolesift.com.evil.test/jobs/123").scanMode, SCAN_MODES.unknownManualPaste);
  assert.equal(getScanModeForUrl("https://partner.rolesift.com/jobs/123").scanMode, SCAN_MODES.approvedDirectScan);
}

function assertManifestsDoNotAutoInjectRestrictedDomains() {
  ["manifest.json", "manifest.private-test.json"].forEach((manifestName) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", manifestName), "utf8"));
    const patterns = [
      ...(manifest.host_permissions || []),
      ...((manifest.content_scripts || []).flatMap((script) => script.matches || []))
    ];
    for (const pattern of patterns) {
      const host = String(pattern || "").replace(/^\*:\/\/|^https?:\/\//, "").split("/")[0].replace(/^\*\./, "");
      if (!host) continue;
      const policy = DomainPolicy.getScanModeForDomain(host);
      assert.notEqual(policy.scanMode, SCAN_MODES.restrictedManualPaste, `${manifestName} must not request/inject restricted domain ${pattern}`);
    }
  });
}

function assertManifestsUseActiveTabScriptingOnlyForRestrictedHosts() {
  ["manifest.json", "manifest.private-test.json"].forEach((manifestName) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", manifestName), "utf8"));
    assert.equal((manifest.permissions || []).includes("activeTab"), true, `${manifestName} must request activeTab for user-initiated page scans`);
    assert.equal((manifest.permissions || []).includes("scripting"), true, `${manifestName} must request scripting for runtime extractor injection`);
    assert.equal((manifest.permissions || []).includes("history"), false, `${manifestName} must not request history permission`);
    assert.equal((manifest.permissions || []).includes("bookmarks"), false, `${manifestName} must not request bookmarks permission`);
    assert.equal((manifest.permissions || []).includes("debugger"), false, `${manifestName} must not request debugger permission`);
    assert.equal((manifest.permissions || []).includes("contextMenus"), false, `${manifestName} must not request contextMenus permission because restricted-page selection text must remain outside the extension boundary`);
    assert.equal((manifest.permissions || []).includes("tabs"), false, `${manifestName} must rely on user-invoked activeTab access instead of the browsing-history-sensitive tabs permission`);
    const broadPatterns = new Set(["<all_urls>", "http://*/*", "https://*/*", "*://*/*"]);
    for (const pattern of manifest.host_permissions || []) {
      assert.equal(broadPatterns.has(pattern), false, `${manifestName} must not request broad permanent host access ${pattern}`);
    }
    const optionalHosts = manifest.optional_host_permissions || [];
    assert.deepEqual(optionalHosts, [], `${manifestName} must not request optional host access for restricted or unknown sites`);
    assert.equal((manifest.host_permissions || []).some((pattern) => /linkedin\.com|indeed\.com|targetjobs\.co\.uk/i.test(pattern)), false, `${manifestName} must not include job boards in always-on host_permissions`);
    assert.equal(optionalHosts.includes("https://*.linkedin.com/*"), false, `${manifestName} must not request wildcard LinkedIn host access`);
  });
}
