#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const definitionDir = path.join(root, "evals", "decision-quality", "v1");
const artifactDir = path.join(root, "artifacts", "decision-quality", "v1");
const budgets = readJson(path.join(definitionDir, "performance-budgets.json"));
const sources = {
  decisionQuality: readJson(path.join(artifactDir, "summary.json")),
  fuzz: readJson(path.join(artifactDir, "fuzz-summary.json")),
  mutation: readJson(path.join(artifactDir, "mutation-summary.json")),
  databaseChaos: readJson(path.join(artifactDir, "database-chaos-summary.json")),
  extensionEndurance: readJson(path.join(artifactDir, "extension-endurance-summary.json"))
};
const checks = [];

minimum("decisionQuality.caseCount", sources.decisionQuality.metrics?.caseCount, budgets.decisionQuality.minimumCases);
minimum("decisionQuality.generationRunCount", sources.decisionQuality.metrics?.generationRunCount, budgets.decisionQuality.minimumGenerationRuns);
maximum("decisionQuality.durationMs", sources.decisionQuality.durationMs, budgets.decisionQuality.durationMsMax, "ms");
maximum("decisionQuality.peakRssApproxBytes", sources.decisionQuality.peakRssApproxBytes, budgets.decisionQuality.peakRssBytesMax, "bytes");
truthy("decisionQuality.thresholdsPassed", sources.decisionQuality.thresholdsPassed);

minimum("fuzz.generatedIterations", sources.fuzz.generatedIterations, budgets.fuzz.minimumIterations);
maximum("fuzz.durationMs", sources.fuzz.durationMs, budgets.fuzz.durationMsMax, "ms");
maximum("fuzz.peakRssApproxBytes", sources.fuzz.peakRssApproxBytes, budgets.fuzz.peakRssBytesMax, "bytes");
truthy("fuzz.passed", sources.fuzz.passed);

minimum("mutation.mutationCount", sources.mutation.mutationCount, budgets.mutation.minimumMutations);
maximum("mutation.durationMs", sources.mutation.durationMs, budgets.mutation.durationMsMax, "ms");
truthy("mutation.passed", sources.mutation.passed);

minimum("databaseChaos.rounds", sources.databaseChaos.rounds, budgets.databaseChaos.minimumRounds);
maximum("databaseChaos.durationMs", sources.databaseChaos.durationMs, budgets.databaseChaos.durationMsMax, "ms");
equals("databaseChaos.status", sources.databaseChaos.status, "passed");

minimum("extensionEndurance.lifecycleCycles", sources.extensionEndurance.lifecycleCycles, budgets.extensionEndurance.minimumLifecycleCycles);
minimum("extensionEndurance.fixtureExecutions", sources.extensionEndurance.fixtureExecutions, budgets.extensionEndurance.minimumFixtureExecutions);
maximum("extensionEndurance.durationMs", sources.extensionEndurance.durationMs, budgets.extensionEndurance.durationMsMax, "ms");
maximum("extensionEndurance.popupHeapBytes", sources.extensionEndurance.lifecycle?.maxPopupHeapBytes, budgets.extensionEndurance.popupHeapBytesMax, "bytes");
maximum("extensionEndurance.fixtureHeapBytes", sources.extensionEndurance.fixture?.maxHeapBytes, budgets.extensionEndurance.fixtureHeapBytesMax, "bytes");
maximum("extensionEndurance.fixtureRoundMeanMs", sources.extensionEndurance.fixture?.roundDurationMs?.mean, budgets.extensionEndurance.fixtureRoundMeanMsMax, "ms");
equals("extensionEndurance.status", sources.extensionEndurance.status, "passed");

const summary = {
  schemaVersion: 1,
  status: checks.every((check) => check.passed) ? "passed" : "failed",
  budgets,
  checks,
  baselines: {
    decisionQuality: pick(sources.decisionQuality, ["durationMs", "peakRssApproxBytes"]),
    fuzz: pick(sources.fuzz, ["durationMs", "peakRssApproxBytes"]),
    mutation: pick(sources.mutation, ["durationMs"]),
    databaseChaos: pick(sources.databaseChaos, ["durationMs"]),
    extensionEndurance: {
      durationMs: sources.extensionEndurance.durationMs,
      maxPopupHeapBytes: sources.extensionEndurance.lifecycle?.maxPopupHeapBytes,
      maxFixtureHeapBytes: sources.extensionEndurance.fixture?.maxHeapBytes,
      fixtureRoundMeanMs: sources.extensionEndurance.fixture?.roundDurationMs?.mean
    }
  }
};

fs.writeFileSync(path.join(artifactDir, "performance-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
if (summary.status !== "passed") process.exitCode = 1;

function readJson(file) {
  if (!fs.existsSync(file)) throw new Error(`Required reliability artifact is missing: ${path.relative(root, file)}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function minimum(name, actual, expected) {
  const value = Number(actual);
  checks.push({ name, comparator: ">=", actual: value, budget: expected, passed: Number.isFinite(value) && value >= expected });
}

function maximum(name, actual, expected, unit) {
  const value = Number(actual);
  checks.push({ name, comparator: "<=", actual: value, budget: expected, unit, passed: Number.isFinite(value) && value <= expected });
}

function truthy(name, actual) {
  checks.push({ name, comparator: "===", actual: Boolean(actual), budget: true, passed: actual === true });
}

function equals(name, actual, expected) {
  checks.push({ name, comparator: "===", actual, budget: expected, passed: actual === expected });
}

function pick(value, keys) {
  return Object.fromEntries(keys.map((key) => [key, value?.[key]]));
}
