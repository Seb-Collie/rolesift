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

  console.log("PASS domain policy checks");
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
    assert.equal(policy.scanMode, SCAN_MODES.restrictedExpandedCurrentJobScan, `${url} should be restricted safe current-job scan`);
    assert.equal(policy.restricted, true, `${url} should be marked restricted`);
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
    assert.equal(policy.scanMode, SCAN_MODES.unknownManualOrExpandedScanDefault, `${url} should default to safe manual/current-job mode`);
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
    SOURCE_MODES.userInitiatedExpandedCurrentJobScan
  );
  assert.equal(
    sourceModeForUrl("https://rolesift.com/employer/jobs/123", SOURCE_MODES.approvedDirect),
    SOURCE_MODES.approvedDirectScan
  );
}

function assertSubdomainHandlingIsSafe() {
  assert.equal(getScanModeForUrl("https://jobs.linkedin.com/view/123").scanMode, SCAN_MODES.restrictedExpandedCurrentJobScan);
  assert.equal(getScanModeForUrl("https://linkedin.com.evil.test/jobs/123").scanMode, SCAN_MODES.unknownManualOrExpandedScanDefault);
  assert.equal(getScanModeForUrl("https://rolesift.com.evil.test/jobs/123").scanMode, SCAN_MODES.unknownManualOrExpandedScanDefault);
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
      assert.notEqual(policy.scanMode, SCAN_MODES.restrictedExpandedCurrentJobScan, `${manifestName} must not request/inject restricted domain ${pattern}`);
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
    const broadPatterns = new Set(["<all_urls>", "http://*/*", "https://*/*", "*://*/*"]);
    for (const pattern of manifest.host_permissions || []) {
      assert.equal(broadPatterns.has(pattern), false, `${manifestName} must not request broad permanent host access ${pattern}`);
    }
    const optionalHosts = manifest.optional_host_permissions || [];
    assert.deepEqual(optionalHosts.sort(), ["http://*/*", "https://*/*"], `${manifestName} should support user-approved current-site host access only as optional permissions`);
    assert.equal((manifest.host_permissions || []).some((pattern) => /linkedin\.com|indeed\.com|targetjobs\.co\.uk/i.test(pattern)), false, `${manifestName} must not include job boards in always-on host_permissions`);
    assert.equal(optionalHosts.includes("https://*.linkedin.com/*"), false, `${manifestName} must not request wildcard LinkedIn host access`);
  });
}
