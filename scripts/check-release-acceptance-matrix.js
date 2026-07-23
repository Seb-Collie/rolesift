#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const requiredCoverage = {
  signup: ["scripts/check-acquisition-config.js", "scripts/check-invite-codes.js"],
  onboarding: ["scripts/check-site-auth-flow.js", "scripts/check-profile-extraction-entitlement.js"],
  extensionAuthAndExpiry: ["scripts/check-site-auth-flow.js", "scripts/check-auth-timeouts.js", "scripts/check-extension-message-boundaries.js"],
  tiersAndCredits: ["scripts/check-scan-credit-costs.js", "scripts/check-structured-scan-result.js", "scripts/test-credit-ledger-postgres.js"],
  providerAndEmbeddedFixtures: ["scripts/check-production-extractor-routing.js", "scripts/check-universal-job-extraction.js"],
  manualPasteAndPermissions: ["scripts/check-domain-policy.js", "scripts/check-host-permission-flow.js"],
  navigationDuplicateRetryCache: ["scripts/check-popup-scan-context-race.js", "scripts/check-extension-scan-cache-isolation.js", "scripts/check-scan-cache-repair.js"],
  networkModelAndRefund: ["scripts/check-scan-timeout-boundaries.js", "scripts/check-structured-scan-grounding.js", "scripts/test-scan-settlement-postgres.js"],
  twoUserIsolation: ["scripts/test-supabase-rls-postgres.js"]
};

for (const [area, files] of Object.entries(requiredCoverage)) {
  for (const file of files) assert.ok(fs.existsSync(path.join(root, file)), `${area} coverage is missing ${file}`);
}

const harness = read("scripts/fixtures/scanner-agent-browser/scanner-fixture-harness.js");
for (const field of [
  "evidenceType", "user", "tabFrameIdentity", "canonicalUrl", "providerJobId",
  "contentHash", "tier", "resultId", "settlementOutcome"
]) assert.match(harness, new RegExp(`\\b${field}\\b`), `fixture evidence must capture ${field}`);
assert.match(harness, /not-submitted-fixture/, "fixture evidence must not imply a real charge/result");

const releaseGuide = read("release/chrome-web-store-0.1.38/upload-and-verification.md");
assert.match(releaseGuide, /fixture\/unpacked evidence, never Store acceptance/i);
assert.match(releaseGuide, /fresh Chrome profile/i);

const releaseManifest = JSON.parse(read("manifest.release.json"));
const permissionExplanations = read("release/chrome-web-store-0.1.38/permission-explanations.md");
for (const permission of releaseManifest.permissions || []) {
  assert.match(
    permissionExplanations,
    new RegExp(`\`${permission}\``),
    `Store permission explanations must cover requested permission ${permission}`
  );
}
for (const absentPermission of ["tabs", "contextMenus", "clipboardRead", "clipboardWrite"]) {
  assert.doesNotMatch(
    permissionExplanations,
    new RegExp(`^- \`${absentPermission}\`:`, "m"),
    `Store permission explanations must not claim absent permission ${absentPermission}`
  );
}
for (const hostPermission of releaseManifest.host_permissions || []) {
  assert.match(
    permissionExplanations,
    new RegExp(hostPermission.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    `Store permission explanations must cover requested host ${hostPermission}`
  );
}
assert.doesNotMatch(
  permissionExplanations,
  /Optional `http:\/\/\*\/\*`|Optional `https:\/\/\*\/\*`/,
  "Store permission explanations must not claim broad optional host access"
);

const rls = read("scripts/test-supabase-rls-postgres.js");
assert.match(rls, /user_a|user a/i);
assert.match(rls, /user_b|user b/i);

console.log(`Release acceptance matrix coverage passed (${Object.keys(requiredCoverage).length} areas).`);
