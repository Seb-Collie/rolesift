#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  CORPUS_VERSION,
  DEFAULT_CASE_COUNT,
  DEFAULT_SEED,
  expandCase,
  generateCaseIndex
} = require("./lib/decision-quality-corpus");

const root = path.resolve(__dirname, "..");
const definitionDir = path.join(root, "evals", "decision-quality", "v1");
const artifactDir = path.join(root, "artifacts", "decision-quality", "v1");
const indexPath = path.join(definitionDir, "case-index.jsonl");
const manifestPath = path.join(definitionDir, "manifest.json");
const expandedPath = path.join(artifactDir, "corpus.jsonl");

const index = generateCaseIndex({ count: DEFAULT_CASE_COUNT, seed: DEFAULT_SEED });
const indexText = `${index.map((entry) => JSON.stringify(entry)).join("\n")}\n`;
const expandedText = `${index.map((entry) => JSON.stringify(expandCase(entry))).join("\n")}\n`;
const manifest = {
  schemaVersion: 1,
  corpusVersion: CORPUS_VERSION,
  caseCount: index.length,
  seed: DEFAULT_SEED,
  indexSha256: sha256(indexText),
  expandedSha256: sha256(expandedText),
  generatedBy: "scripts/generate-decision-quality-corpus.js"
};

fs.mkdirSync(definitionDir, { recursive: true });
fs.mkdirSync(artifactDir, { recursive: true });

if (process.argv.includes("--verify")) {
  assertExact(indexPath, indexText);
  assertExact(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
} else {
  fs.writeFileSync(indexPath, indexText);
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
fs.writeFileSync(expandedPath, expandedText);

console.log(JSON.stringify({ ...manifest, expandedPath: path.relative(root, expandedPath) }, null, 2));

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function assertExact(filePath, expected) {
  if (!fs.existsSync(filePath)) throw new Error(`Missing versioned corpus file: ${path.relative(root, filePath)}`);
  const actual = fs.readFileSync(filePath, "utf8");
  if (actual !== expected) throw new Error(`Versioned corpus drift: ${path.relative(root, filePath)}`);
}
