#!/usr/bin/env node

require("../src/lib/shared.js");

const Shared = globalThis.RoleSiftShared;

if (!Shared?.prepareJobTextForScan) {
  throw new Error("RoleSift shared extraction helpers were not available.");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function repeated(value, count) {
  return Array.from({ length: count }, () => value).join("\n");
}

function repeatedUnique(value, count) {
  return Array.from({ length: count }, (_, index) => `${value} ${index + 1}.`).join("\n");
}

const noisyLongJob = [
  repeated("Accept all cookies", 10),
  repeated("Recommended jobs", 8),
  "Graduate Software Analyst",
  "Company: Example Analytics",
  "Location: Newcastle, hybrid",
  "Salary: GBP 30,000",
  "About the role",
  repeatedUnique("You will support product analytics, stakeholder updates, and customer insight projects", 45),
  "Responsibilities",
  repeatedUnique("Analyse product usage, communicate findings, and support weekly reporting", 160),
  "Requirements",
  repeatedUnique("Strong analytical thinking, clear written communication, and willingness to learn SQL", 180),
  "Benefits",
  repeatedUnique("Training budget, mentoring, hybrid working, pension, and graduate development programme", 70),
  repeated("Similar jobs", 30)
].join("\n\n");

const preparedLongJob = Shared.prepareJobTextForScan({
  title: "Graduate Software Analyst",
  company: "Example Analytics",
  location: "Newcastle",
  salaryRange: "GBP 30,000",
  description: noisyLongJob,
  rawText: noisyLongJob,
  extractorId: "test-generic"
});

assert(preparedLongJob.text.length >= 40, "Long job extraction should keep enough text to scan.");
assert(preparedLongJob.text.length <= 28_000, "Long job extraction should stay within the scan text limit.");
assert(preparedLongJob.wasTruncated === true, "Long job extraction should mark truncated text.");
assert(/Responsibilities/i.test(preparedLongJob.text), "Long job extraction should preserve responsibilities.");
assert(/Requirements/i.test(preparedLongJob.text), "Long job extraction should preserve requirements.");
assert(!/Accept all cookies\nAccept all cookies/i.test(preparedLongJob.text), "Long job extraction should remove repeated cookie noise.");

const preparedNormalJob = Shared.prepareJobTextForScan({
  title: "Marketing Intern",
  company: "Example Studio",
  description: "Responsibilities include campaign support, reporting, and customer research. Requirements include clear communication and interest in marketing."
});

assert(preparedNormalJob.text.length >= 40, "Normal job extraction should produce scan-ready text.");
assert(preparedNormalJob.wasTruncated === false, "Normal job extraction should not be marked truncated.");

const preparedShortJob = Shared.prepareJobTextForScan({
  title: "Role",
  description: "Apply now"
});

assert(preparedShortJob.text.length < 40, "Short unusable job text should remain below scan threshold.");

console.log("PASS long-page extraction checks");
