#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { assertReleaseRuntime } = require("./release-runtime");

const root = path.resolve(__dirname, "..");
const packageScript = path.join(root, "scripts", "package-extension-release.js");
const zipPath = path.join(root, "dist", "rolesift-release.zip");

assertReleaseRuntime(process.version, "Public release reproducibility check");

const first = buildAndHash();
const second = buildAndHash();
assert.equal(second, first, "Release ZIP must be byte-for-byte reproducible from the same source state");
console.log(`Release package reproducibility passed: ${first}`);

function buildAndHash() {
  const result = spawnSync(process.execPath, [packageScript], { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  return crypto.createHash("sha256").update(fs.readFileSync(zipPath)).digest("hex");
}
