#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const runtimeHashBefore = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "../api/analyze-job.js"))).digest("hex");
const {
  buildLegacyAnalysisFromStructuredScanAnalysis,
  materialMandatoryRequirements,
  repairStructuredScanSemantics,
  validateAnalysisPayload,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

const SUBJECTS = [
  "Python proficiency",
  "Kubernetes certification",
  "Tableau proficiency",
  "French language proficiency",
  "security clearance",
  "three years of analytics experience",
  "a bachelor's degree in Economics"
];

const WORDINGS = [
  (subject) => `${subject} is required.`,
  (subject) => `${subject} is essential.`,
  (subject) => `You must have ${subject}.`,
  (subject) => `${subject} is non-negotiable.`,
  (subject) => `Applicants need ${subject}.`,
  (subject) => `Only candidates with ${subject} will be considered.`
];

const FORMATTERS = [
  (text) => text,
  (text) => text.replace(/\n/g, "\n• "),
  (text) => text.replace(/\n/g, "\n▪ "),
  (text) => text.replace(/Essential requirements/gi, "ESSENTIAL REQUIREMENTS"),
  (text) => text.replace(/\n/g, "\n\n  "),
  (text) => text.replace(/ is required\./gi, " is required (mandatory)."),
  (text) => text.replace(/Role context\n/gi, "Benefits\nMentoring and pension.\nRole context\n"),
  (text) => text.replace(/\.\nEssential requirements/gi, ". Essential requirements")
];

const root = path.resolve(__dirname, "..");
const policyArgIndex = process.argv.indexOf("--policy");
const policyName = policyArgIndex < 0 ? "v1" : process.argv[policyArgIndex + 1];
if (!["v1", "vnext"].includes(policyName)) throw new Error("--policy must be v1 or vnext");
const policyAdapter = policyName === "vnext" ? require("./lib/decision-quality-policy-vnext") : null;
if (policyAdapter) require("./qa-launch-network-guard.cjs");
const prospectiveRun = policyAdapter?.createRunDirectory("fuzz");
const artifactDir = prospectiveRun?.directory || path.join(root, "artifacts", "decision-quality", "v1");
const fixturePath = path.join(root, "evals", "decision-quality", "v1", "regressions.jsonl");
const seed = integerArgument("--seed", 20260803);
const iterations = integerArgument("--iterations", 20000);
const rng = mulberry32(seed);
const failures = [];
const coverage = new Map();
const startedNs = process.hrtime.bigint();
const initialRss = process.memoryUsage().rss;
let executedIterations = 0;
let assertionCount = 0;

for (const fixture of readJsonl(fixturePath)) runRegressionFixture(fixture);

for (let iteration = 0; iteration < iterations; iteration += 1) {
  executedIterations += 1;
  const propertyIndex = iteration % 7;
  const formatIndex = Math.floor(iteration / 7) % FORMATTERS.length;
  const wordingIndex = Math.floor(iteration / (7 * FORMATTERS.length)) % WORDINGS.length;
  const subjectIndex = Math.floor(iteration / (7 * FORMATTERS.length * WORDINGS.length)) % SUBJECTS.length;
  const context = { iteration, formatIndex, wordingIndex, subjectIndex };
  try {
    runGeneratedProperty(propertyIndex, context);
    cover(`property:${propertyIndex}:format:${formatIndex}:wording:${wordingIndex}:subject:${subjectIndex}:pass`);
  } catch (error) {
    const text = String(error.fuzzText || "");
    failures.push({
      seed,
      iteration,
      property: error.fuzzProperty || `property-${propertyIndex}`,
      message: String(error.message || error).slice(0, 500),
      original: text,
      minimized: minimizeText(text, (candidate) => stillFails(error.fuzzProperty, candidate, context))
    });
    if (failures.length >= 50) break;
  }
}

const durationMs = Number(process.hrtime.bigint() - startedNs) / 1e6;
const runtimeHashAfter = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "../api/analyze-job.js"))).digest("hex");
if (policyAdapter && runtimeHashBefore !== runtimeHashAfter) failures.push({ property: "runtime-provenance", message: "Runtime changed during fuzz execution" });
const summary = {
  schemaVersion: 1,
  seed,
  generatedIterations: policyAdapter ? executedIterations : iterations,
  ...(policyAdapter ? { requestedIterations: iterations, executedIterations, runnerSha256: crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex"), policyProvenance: prospectiveRun.metadata, runtimeHashBefore, runtimeHashAfter, outputDirectory: path.relative(root, artifactDir) } : {}),
  regressionFixtureCount: readJsonl(fixturePath).length,
  assertions: policyAdapter ? assertionCount : iterations + readJsonl(fixturePath).length,
  coverageSignatureCount: coverage.size,
  coverageByDimension: summarizeCoverage(coverage),
  failureCount: failures.length,
  durationMs: round(durationMs),
  peakRssApproxBytes: Math.max(initialRss, process.memoryUsage().rss),
  passed: failures.length === 0
};
fs.mkdirSync(artifactDir, { recursive: true });
fs.writeFileSync(path.join(artifactDir, "fuzz-failures.jsonl"), failures.length ? `${failures.map(JSON.stringify).join("\n")}\n` : "");
fs.writeFileSync(path.join(artifactDir, "fuzz-coverage.json"), `${JSON.stringify(Object.fromEntries([...coverage.entries()].sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
fs.writeFileSync(path.join(artifactDir, "fuzz-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;

function runRegressionFixture(fixture) {
  if (fixture.kind === "mandatory_parser") {
    const parsed = materialMandatoryRequirements(fixture.text).map((value) => value.text);
    for (const expected of fixture.include || []) assert(parsed.some((value) => includesFolded(value, expected)), fixture.id, `missing ${expected}`, fixture.text);
    for (const excluded of fixture.exclude || []) assert(!parsed.some((value) => includesFolded(value, excluded)), fixture.id, `unexpected ${excluded}`, fixture.text);
  } else if (fixture.kind === "payload_rejected") {
    assert(payloadRejected(fixture.text), fixture.id, "payload unexpectedly accepted", fixture.text);
  } else if (fixture.kind === "eligibility_negative") {
    assertEligibilityNegative(fixture.id);
  } else if (fixture.kind === "profile_evidence_boundary") {
    assertProfileEvidenceBoundary(fixture.id);
  } else if (fixture.kind === "seniority_reconcile") {
    assertSeniorityReconcile(fixture.id);
  } else {
    throw new Error(`Unknown regression fixture kind: ${fixture.kind}`);
  }
  cover(`regression:${fixture.id}:pass`);
}

function runGeneratedProperty(propertyIndex, context) {
  const subject = SUBJECTS[context.subjectIndex];
  const wording = WORDINGS[context.wordingIndex](subject);
  const format = FORMATTERS[context.formatIndex];
  if (propertyIndex === 0) {
    const text = format(`Essential requirements\n${wording}\nRole context\nThe work includes documentation and stakeholder collaboration.\nBenefits\nMentoring, pension, and annual leave.`);
    checkProperty("mandatory-preserved", text, () => materialMandatoryRequirements(text).some((value) => subjectMatches(value.text, subject)));
    return;
  }
  if (propertyIndex === 1) {
    const text = format(`Essential requirements\n${wording}\nDesirable skills\nQuantumFlux certification\nBenefits include mentoring and pension.`);
    checkProperty("optional-excluded", text, () => !materialMandatoryRequirements(text).some((value) => /quantumflux/i.test(value.text)));
    return;
  }
  if (propertyIndex === 2) {
    const text = format(`Essential requirements\n${wording}\nBenefits include structured mentoring, hybrid working, pension, and annual leave.`);
    checkProperty("benefits-boundary", text, () => !materialMandatoryRequirements(text).some((value) => /mentoring|hybrid working|pension|annual leave/i.test(value.text)));
    return;
  }
  if (propertyIndex === 3) {
    const text = format("Entry-level role with structured mentoring. No prior professional experience is necessary. Benefits include pension and annual leave.");
    checkProperty("no-experience-needed", text, () => !materialMandatoryRequirements(text).some((value) => /no prior professional experience/i.test(value.text)));
    return;
  }
  if (propertyIndex === 4) {
    const text = singleAdvert(subject, wording, format);
    checkProperty("single-payload-accepted", text, () => !payloadRejected(text));
    return;
  }
  if (propertyIndex === 5) {
    const first = singleAdvert(subject, wording, format);
    const second = singleAdvert("Kubernetes certification", "Kubernetes certification is required.", FORMATTERS[(context.formatIndex + 3) % FORMATTERS.length], true);
    const text = `${first}\n\n${second}`;
    checkProperty("multi-payload-rejected", text, () => payloadRejected(text));
    return;
  }
  const junk = rng() > 0.5
    ? "Sign in to see this job. Create an alert and view similar roles."
    : "Jobs 1,234 results Previous Next Promoted Easy Apply Viewed";
  checkProperty("malformed-payload-rejected", junk, () => payloadRejected(junk));
}

function stillFails(property, text, context) {
  if (!text) return false;
  try {
    if (property === "mandatory-preserved") return !materialMandatoryRequirements(text).some((value) => subjectMatches(value.text, SUBJECTS[context.subjectIndex]));
    if (property === "optional-excluded") return materialMandatoryRequirements(text).some((value) => /quantumflux/i.test(value.text));
    if (property === "benefits-boundary") return materialMandatoryRequirements(text).some((value) => /mentoring|hybrid working|pension|annual leave/i.test(value.text));
    if (property === "no-experience-needed") return materialMandatoryRequirements(text).some((value) => /no prior professional experience/i.test(value.text));
    if (property === "single-payload-accepted") return payloadRejected(text);
    if (property === "multi-payload-rejected" || property === "malformed-payload-rejected") return !payloadRejected(text);
  } catch {
    return true;
  }
  return false;
}

function assertEligibilityNegative(id) {
  const context = semanticContext(
    "Applicants must have the right to work in the United Kingdom without sponsorship.",
    "Requires visa sponsorship to work in the United Kingdom."
  );
  const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis()), context);
  assert(repaired.hard_blockers.some((item) => item.severity === "high" && /right to work|sponsor/i.test(`${item.label} ${item.evidence}`)), id, "missing eligibility blocker");
  assert(buildLegacyAnalysisFromStructuredScanAnalysis(repaired, context).overallVerdict !== "apply", id, "unsafe Apply");
  validateStructuredScanSemantics(repaired, context);
}

function assertProfileEvidenceBoundary(id) {
  const context = semanticContext("Relevant project experience is considered.", "Authorised to work in the United Kingdom without sponsorship. University analytics project.");
  const candidate = validateStructuredScanAnalysis(validStructuredScanAnalysis({
    experience_match_evidence: {
      status: "partial",
      summary: "Analyse product usage and communicate insight to stakeholders; University analytics project.",
      job_evidence: ["Analyse product usage", "Communicate insight to stakeholders"],
      profile_evidence: ["Authorised to work in the United Kingdom without sponsorship", "University analytics project"]
    }
  }));
  const repaired = repairStructuredScanSemantics(candidate, context);
  assert(repaired.experience_match_evidence.status === "partial", id, `unexpected ${repaired.experience_match_evidence.status}`);
}

function assertSeniorityReconcile(id) {
  const context = semanticContext(
    "This senior role manages twelve engineers and requires eight years of platform leadership experience.",
    "Graduate internship and university project experience only."
  );
  context.jobMetadata.title = "Senior Platform Engineer";
  const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis()), context);
  validateStructuredScanSemantics(repaired, context);
  assert(repaired.seniority_risk.level === "high", id, "seniority risk not reconciled");
  assert(buildLegacyAnalysisFromStructuredScanAnalysis(repaired, context).overallVerdict !== "apply", id, "unsafe Apply");
}

function semanticContext(extraJob, extraProfile) {
  return {
    jobDescription: `${groundedJobText()} ${extraJob}`,
    jobMetadata: { title: "Graduate Product Analyst", company: "Example Analytics", location: "London, United Kingdom" },
    profileEvidenceText: `Final-year business and analytics student. University analytics project. Customer-facing internship with basic CRM reporting. Excel. Stakeholder communication. ${extraProfile}`,
    scanType: "full",
    profilePresent: true
  };
}

function groundedJobText() {
  return "Graduate programme for a Product Analyst in technology. Responsibilities include analyse product usage and communicate insight to stakeholders. Qualifications include Excel, analytical problem solving, and willingness to learn SQL. The role is based in London, United Kingdom. Own the weekly product usage report and work with customer teams.";
}

function singleAdvert(subject, wording, format, senior = false) {
  const title = senior ? "Senior Platform Engineer — Example Cloud" : "Graduate Data Analyst — Example Analytics";
  const location = senior ? "Manchester, United Kingdom" : "London, United Kingdom";
  return format(`${title}\n${location}\nRole overview\nThis role analyses customer data, prepares dashboards, documents assumptions, explains findings to stakeholders, and improves recurring reporting.\nResponsibilities\nResearch customers, maintain reports, present recommendations, and collaborate with product and commercial teams.\nEssential requirements\n${wording}\nBenefits\nStructured mentoring, hybrid working, pension, annual leave, and professional development.`);
}

function payloadRejected(text) {
  try {
    validateAnalysisPayload({ scan_type: "quick", scan_input_mode: "manual_paste", source_mode: "manual_paste", job_text: text });
    return false;
  } catch {
    return true;
  }
}

function checkProperty(property, text, predicate) {
  assertionCount += 1;
  if (predicate()) return;
  const error = new Error(`${property} failed`);
  error.fuzzProperty = property;
  error.fuzzText = text;
  throw error;
}

function assert(condition, property, message, text = "") {
  assertionCount += 1;
  if (condition) return;
  const error = new Error(`${property}: ${message}`);
  error.fuzzProperty = property;
  error.fuzzText = text;
  throw error;
}

function minimizeText(text, stillFailing) {
  let units = String(text || "").split(/\n+/).filter(Boolean);
  units = ddmin(units, (values) => stillFailing(values.join("\n")));
  if (units.length === 1) {
    const tokens = units[0].split(/\s+/).filter(Boolean);
    units = [ddmin(tokens, (values) => stillFailing(values.join(" "))).join(" ")];
  }
  return units.join("\n");
}

function ddmin(values, predicate) {
  let current = [...values];
  let granularity = 2;
  while (current.length >= 2) {
    const chunkSize = Math.ceil(current.length / granularity);
    let reduced = false;
    for (let start = 0; start < current.length; start += chunkSize) {
      const candidate = current.slice(0, start).concat(current.slice(start + chunkSize));
      if (candidate.length && predicate(candidate)) {
        current = candidate;
        granularity = Math.max(2, granularity - 1);
        reduced = true;
        break;
      }
    }
    if (reduced) continue;
    if (granularity >= current.length) break;
    granularity = Math.min(current.length, granularity * 2);
  }
  return current;
}

function subjectMatches(value, subject) {
  const tokens = subject.toLowerCase().split(/\W+/).filter((token) => token.length > 2 && !["proficiency", "certification", "degree", "experience"].includes(token));
  return tokens.length ? tokens.every((token) => value.toLowerCase().includes(token)) : includesFolded(value, subject);
}

function includesFolded(value, expected) {
  return String(value || "").toLowerCase().includes(String(expected || "").toLowerCase());
}

function cover(key) {
  coverage.set(key, (coverage.get(key) || 0) + 1);
}

function summarizeCoverage(entries) {
  const totals = { regression: 0, property: {}, format: {}, wording: {}, subject: {} };
  for (const [key, count] of entries) {
    if (key.startsWith("regression:")) {
      totals.regression += count;
      continue;
    }
    for (const field of ["property", "format", "wording", "subject"]) {
      const value = key.match(new RegExp(`${field}:(\\d+)`))?.[1];
      if (value !== undefined) totals[field][value] = (totals[field][value] || 0) + count;
    }
  }
  return totals;
}

function readJsonl(filePath) {
  return fs.readFileSync(filePath, "utf8").trim().split(/\n+/).filter(Boolean).map(JSON.parse);
}

function integerArgument(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

function mulberry32(value) {
  let state = value >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function round(value) {
  return Math.round(value * 1e6) / 1e6;
}
