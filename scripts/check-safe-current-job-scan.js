#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Metadata = require("../src/lib/jobMetadata");
const Shared = require("../src/lib/shared");

const repoRoot = path.resolve(__dirname, "..");
const sourcePath = path.join(repoRoot, "src", "content", "currentJobScan.js");
const source = fs.readFileSync(sourcePath, "utf8");

main();

function main() {
  assertNoPageAutomation();
  assertReadinessAndExtractionStates();
  assertNotificationChromeIsNotUsedAsTitle();
  assertReadinessMessageDoesNotExtract();
  console.log("PASS safe current-job scan checks");
}

function assertNotificationChromeIsNotUsedAsTitle() {
  const helper = loadHelper(makeDocument({
    description: validDescription(),
    title: "0 notifications",
    company: "Example Analytics",
    documentTitle: "Graduate Product Analyst - LinkedIn"
  }));
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.title, "Graduate Product Analyst");
  assert.equal(readiness.company, "Example Analytics");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Product Analyst");
  assert.notEqual(extracted.job.title, "0 notifications");
}

function assertNoPageAutomation() {
  assert.equal(source.includes(".click("), false, "safe current-job helper must not activate page controls");
  assert.equal(/scroll(?:To|By|IntoView)?\s*\(/.test(source), false, "safe current-job helper must not scroll the page");
  assert.equal(/location\.(?:assign|replace|href\s*=)/.test(source), false, "safe current-job helper must not navigate");
}

function assertReadinessAndExtractionStates() {
  const expanded = loadHelper(makeDocument({
    description: validDescription(),
    title: "Graduate Product Analyst",
    company: "Example Analytics"
  }));
  const expandedReadiness = expanded.getCurrentJobReadiness();
  assert.equal(expandedReadiness.descriptionState, "expanded_likely");
  assert.equal(expandedReadiness.canScanCurrentJob, true);
  const extracted = expanded.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.sourceMode, "user_initiated_expanded_current_job_scan");
  assert.equal(extracted.job.descriptionState, "expanded_likely");
  assert.equal(extracted.job.scanQuality, "expanded_current_job");
  assert.equal(extracted.job.extractionMethod, "user_initiated_expanded_dom");
  assert.match(extracted.job.description, /Responsibilities include dashboard maintenance/);
  assert.equal(extracted.job.description.includes("<html"), false);

  const collapsed = loadHelper(makeDocument({
    description: validDescription(),
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    expansionButton: fakeElement({ text: "Read more", attrs: { "aria-expanded": "false" } })
  }));
  const collapsedReadiness = collapsed.getCurrentJobReadiness();
  assert.equal(collapsedReadiness.descriptionState, "collapsed_detected");
  assert.equal(collapsedReadiness.canScanCurrentJob, false);
  assert.equal(collapsed.extractCurrentJobForScan().ok, false);

  const unknown = loadHelper(makeDocument({
    description: "Short role teaser. Read the full advert for more.",
    title: "Graduate Analyst",
    company: "Example Analytics"
  }));
  const unknownReadiness = unknown.getCurrentJobReadiness();
  assert.equal(unknownReadiness.descriptionState, "unknown");
  assert.equal(unknownReadiness.canScanCurrentJob, false);

  const listing = loadHelper(makeDocument({
    description: Array.from({ length: 8 }, (_, index) => `Graduate Analyst ${index + 1}\nLondon\nApply`).join("\n"),
    title: "Jobs found",
    company: "",
    jobCards: 6
  }));
  const listingReadiness = listing.getCurrentJobReadiness();
  assert.equal(listingReadiness.descriptionState, "unknown");
  assert.equal(listingReadiness.canScanCurrentJob, false);
}

function assertReadinessMessageDoesNotExtract() {
  const readinessBranch = extractBranchBody("ROLESIFT_GET_CURRENT_JOB_READINESS");
  assert.match(readinessBranch, /sendResponse\(getCurrentJobReadiness\(\)\)/, "readiness message should only call readiness detection");
  assert.doesNotMatch(readinessBranch, /extractCurrentJobForScan/, "readiness message must not perform scan extraction");
}

function extractBranchBody(messageType) {
  const marker = `message.type === "${messageType}"`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `${messageType} handler should exist`);
  const branchOpen = source.indexOf("{", start);
  assert.notEqual(branchOpen, -1, `${messageType} handler should have a block`);
  let depth = 0;
  for (let index = branchOpen; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(branchOpen + 1, index);
    }
  }
  assert.fail(`${messageType} handler block should close`);
}

function loadHelper(document) {
  const listeners = [];
  const context = {
    console,
    window: {
      document,
      location: {
        href: "https://www.linkedin.com/jobs/view/123",
        pathname: "/jobs/view/123",
        search: ""
      },
      RoleSiftDomainPolicy: DomainPolicy,
      RoleSiftJobMetadata: Metadata,
      RoleSiftShared: Shared,
      chrome: {
        runtime: {
          onMessage: {
            addListener(listener) {
              listeners.push(listener);
            }
          }
        }
      },
      getComputedStyle: () => ({ display: "block", visibility: "visible" })
    }
  };
  context.globalThis = context.window;
  vm.runInNewContext(source, context, { filename: sourcePath });
  assert.equal(listeners.length, 1, "safe helper should register one message listener");
  return context.window.RoleSiftCurrentJobScan;
}

function makeDocument({ description, title, company, documentTitle = title, expansionButton = null, jobCards = 0 }) {
  const descriptionNode = fakeElement({
    text: description,
    children: expansionButton ? [expansionButton] : []
  });
  const titleNode = fakeElement({ text: title });
  const companyNode = fakeElement({ text: company });
  const cards = Array.from({ length: jobCards }, () => fakeElement({ text: "Graduate Analyst\nApply" }));
  return {
    title: documentTitle,
    querySelector(selector) {
      if (selector === "h1") return titleNode;
      if (selector.includes("company")) return companyNode;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "#job-details") return [descriptionNode];
      if (selector.includes("job-card") || selector.includes("jobCard") || selector.includes("job-list") || selector.includes("results")) return cards;
      if (selector === "h1") return [titleNode];
      if (selector.includes("company")) return [companyNode];
      return [];
    }
  };
}

function fakeElement({ text = "", attrs = {}, children = [] } = {}) {
  return {
    nodeType: 1,
    hidden: false,
    innerText: text,
    textContent: text,
    getAttribute(name) {
      return attrs[name] || "";
    },
    querySelectorAll(selector) {
      if (selector.includes("button") || selector.includes("[role='button']") || selector.includes("a")) return children;
      return [];
    },
    cloneNode() {
      return fakeElement({ text, attrs, children });
    },
    remove() {}
  };
}

function validDescription() {
  return [
    "About the role",
    "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, experiment reporting, and explaining product trends.",
    "Requirements include analytical thinking, clear written communication, Excel, SQL willingness, and attention to detail.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
    "Location: Manchester, hybrid. Salary is competitive. Apply by 30 June 2026."
  ].join("\n").repeat(3);
}
