#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  REQUIRED_NODE_RANGE,
  releaseRuntimeStatus,
  assertReleaseRuntime
} = require("./release-runtime");
const {
  assertCleanReleaseSource,
  assertReleaseSourceUnchanged,
  readReleaseSourceState
} = require("./release-source-state");

const root = path.resolve(__dirname, "..");
const packageJson = require(path.join(root, "package.json"));
const buildInfo = require(path.join(root, "src", "lib", "buildInfo.js"));

assert.equal(REQUIRED_NODE_RANGE, packageJson.engines.node, "release runtime gate must match package.json engines.node");
for (const version of ["v22.0.0", "22.99.1"]) {
  assert.equal(releaseRuntimeStatus(version).ok, true, `${version} must be accepted for a public release`);
  assert.doesNotThrow(() => assertReleaseRuntime(version));
}
for (const version of ["v24.15.0", "v21.9.0", "v22", "not-a-version", "", null]) {
  assert.equal(releaseRuntimeStatus(version).ok, false, `${String(version)} must be rejected for a public release`);
  assert.throws(
    () => assertReleaseRuntime(version),
    (error) => error?.code === "UNSUPPORTED_RELEASE_RUNTIME" && /requires Node 22\.x/.test(error.message)
  );
}

assert.equal(
  buildInfo.packageVersion,
  packageJson.version,
  "src/lib/buildInfo.js packageVersion must match package.json version"
);

const packageSource = read("scripts/package-extension-release.js");
const reproducibilitySource = read("scripts/check-release-reproducibility.js");
const publicPreflightSource = read("scripts/public-launch-preflight.js");
assert.match(packageSource, /assertReleaseRuntime\(process\.version, "Public release packaging"\)/);
assert.match(packageSource, /assertCleanReleaseSource\(readReleaseSourceState\(rootDir\)\)/);
assert.match(packageSource, /assertReleaseSourceUnchanged\(sourceState, readReleaseSourceState\(rootDir\)\)/);
assert.match(reproducibilitySource, /assertReleaseRuntime\(process\.version, "Public release reproducibility check"\)/);
assert.match(publicPreflightSource, /assertReleaseRuntime\(process\.version, "Public production preflight"\)/);
assert.match(packageJson.scripts["preflight:release"], /^npm run verify:release-runtime && /);
assert.match(packageJson.scripts.test, /npm run test:stripe-webhook/, "the canonical test suite must include the isolated Stripe webhook contract");
assert.match(
  packageJson.scripts["preflight:release"],
  /npm test && npm run verify:supabase:local-postgres && npm run verify:migration-deployment/,
  "release preflight must run the explicitly disposable local Postgres credit/RLS suite before building artifacts"
);

const cleanState = readReleaseSourceState(root, (args) => {
  if (args[0] === "rev-parse") return { status: 0, stdout: "a".repeat(40) };
  return { status: 0, stdout: "" };
});
assert.deepEqual(cleanState, { commit: "a".repeat(40), dirty: false, gitAvailable: true });
assert.doesNotThrow(() => assertCleanReleaseSource(cleanState));

const dirtyState = readReleaseSourceState(root, (args) => {
  if (args[0] === "rev-parse") return { status: 0, stdout: "b".repeat(40) };
  return { status: 0, stdout: " M src/popup/popup.js\n?? untracked.txt\n" };
});
assert.throws(
  () => assertCleanReleaseSource(dirtyState),
  (error) => error?.code === "RELEASE_SOURCE_DIRTY" && /clean source tree/.test(error.message)
);
assert.throws(
  () => assertCleanReleaseSource({ commit: "", dirty: true, gitAvailable: false }),
  (error) => error?.code === "RELEASE_SOURCE_UNVERIFIED"
);
assert.doesNotThrow(() => assertReleaseSourceUnchanged(cleanState, { ...cleanState }));
assert.throws(
  () => assertReleaseSourceUnchanged(cleanState, { ...cleanState, dirty: true }),
  (error) => error?.code === "RELEASE_SOURCE_DIRTY"
);
assert.throws(
  () => assertReleaseSourceUnchanged(cleanState, { ...cleanState, commit: "c".repeat(40) }),
  (error) => error?.code === "RELEASE_SOURCE_CHANGED"
);

console.log("Release runtime and build marker contract checks passed.");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}
