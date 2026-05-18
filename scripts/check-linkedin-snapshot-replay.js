#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Metadata = require("../src/lib/jobMetadata");
const Shared = require("../src/lib/shared");

const repoRoot = path.resolve(__dirname, "..");
const fixtureDir = path.join(repoRoot, "scripts", "fixtures", "linkedin-snapshots");
const helper = loadHelper();

main();

function main() {
  const fixtureFiles = fs.readdirSync(fixtureDir)
    .filter((file) => file.endsWith(".json"))
    .sort();
  assert.ok(fixtureFiles.length >= 5, "LinkedIn snapshot replay fixtures should exist");
  fixtureFiles.forEach((file) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(fixtureDir, file), "utf8"));
    const result = helper.replayLinkedInExtractionSnapshot(fixture.snapshot || fixture);
    assert.equal(result.ok, fixture.expected.ok, `${file}: replay ok mismatch`);
    assert.equal(Boolean(result.backendCallAllowed), Boolean(fixture.expected.backendCallAllowed), `${file}: backend call decision mismatch`);
    if (fixture.expected.selectedCandidateId) {
      assert.equal(result.selectedCandidateId, fixture.expected.selectedCandidateId, `${file}: selected candidate mismatch`);
    }
    if (fixture.expected.actionRequiredCode) {
      assert.equal(result.actionRequiredCode, fixture.expected.actionRequiredCode, `${file}: action required mismatch`);
    }
    if (fixture.expected.directJobUrl) {
      assert.equal(result.directJobUrl, fixture.expected.directJobUrl, `${file}: direct job URL mismatch`);
    }
    if (fixture.expected.rejectionReasonIncludes) {
      assert.match(result.rejectionReasons.join(" "), new RegExp(fixture.expected.rejectionReasonIncludes), `${file}: expected rejection reason`);
    }
  });
  console.log("PASS LinkedIn snapshot replay checks");
}

function loadHelper() {
  const source = fs.readFileSync(path.join(repoRoot, "src", "content", "currentJobScan.js"), "utf8");
  const sandbox = {
    console,
    RoleSiftDomainPolicy: DomainPolicy,
    RoleSiftJobMetadata: Metadata,
    RoleSiftShared: Shared,
    location: {
      href: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411665188",
      pathname: "/jobs/collections/recommended/",
      search: "?currentJobId=4411665188"
    },
    innerWidth: 1365,
    innerHeight: 900,
    scrollX: 0,
    scrollY: 0,
    localStorage: {
      getItem() {
        return "";
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "src/content/currentJobScan.js" });
  assert.ok(sandbox.RoleSiftCurrentJobScan?.replayLinkedInExtractionSnapshot, "snapshot replay helper should be exported");
  return sandbox.RoleSiftCurrentJobScan;
}
