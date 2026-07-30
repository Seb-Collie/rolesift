#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const storeScreenshotNames = [
  "01-before-decision",
  "02-scan-mode-selection",
  "03-quick-check-result",
  "04-profile-match-result",
  "05-application-strategy-result"
];

function pngDimensions(file) {
  const buffer = fs.readFileSync(file);
  assert.ok(buffer.length >= 24, `${file} is too small to be a PNG`);
  assert.deepEqual(
    [...buffer.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
    `${file} must have a valid PNG signature`
  );
  assert.equal(buffer.toString("ascii", 12, 16), "IHDR", `${file} must start with a PNG IHDR chunk`);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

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

const screenshotRoot = path.join(root, "chrome-web-store-assets", "screenshots");
const storeReadyRoot = path.join(screenshotRoot, "store-ready");
const storeReadyPngs = fs.readdirSync(storeReadyRoot).filter((file) => file.endsWith(".png")).sort();
assert.deepEqual(
  storeReadyPngs,
  storeScreenshotNames.map((name) => `${name}.png`),
  "Store-ready directory must contain only the five named screenshot PNGs"
);
for (const name of storeScreenshotNames) {
  const svg = read(`chrome-web-store-assets/screenshots/${name}.svg`);
  assert.match(svg, /<svg\b[^>]*\bwidth="1280"[^>]*\bheight="800"[^>]*\bviewBox="0 0 1280 800"/);
  assert.doesNotMatch(svg, /\b20-second\b/i, `${name} must not make an unverified timing claim`);
  const dimensions = pngDimensions(path.join(storeReadyRoot, `${name}.png`));
  assert.deepEqual(dimensions, { width: 1280, height: 800 }, `${name}.png must be 1280 x 800`);
}
const pasteFlowScreenshot = read("chrome-web-store-assets/screenshots/01-before-decision.svg");
assert.match(pasteFlowScreenshot, /Paste the full job description/);
assert.match(pasteFlowScreenshot, /Direct capture isn’t available on this site/);
assert.match(pasteFlowScreenshot, /Nothing runs until you click Scan/);

const rls = read("scripts/test-supabase-rls-postgres.js");
assert.match(rls, /user_a|user a/i);
assert.match(rls, /user_b|user b/i);

console.log(`Release acceptance contract inventory passed (${Object.keys(requiredCoverage).length} areas); browser and Postgres scenarios must still be executed separately.`);
