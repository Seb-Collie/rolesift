#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ScanContext = require("../src/lib/scanContext");

const root = path.resolve(__dirname, "..");
const background = fs.readFileSync(path.join(root, "src/background/index.js"), "utf8");
const analyzeJob = fs.readFileSync(path.join(root, "api/analyze-job.js"), "utf8");

assertNoExtensionLocalPersonalizedResultReuse();
assertAuthenticationAndContextValidationPrecedeSubmission();
assertLegacyResultCachesArePurgedAtPrivacyBoundaries();
assertBackendCacheIsUserAndTrustedProfileScoped();
assertImmutableContextSeparatesJobContent();

console.log("PASS extension scan cache isolation checks");

function assertNoExtensionLocalPersonalizedResultReuse() {
  assert.doesNotMatch(background, /cached\.result/, "a local result must never be returned for a later scan");
  assert.doesNotMatch(background, /getStoredValue\(STORAGE_KEYS\.cache/, "scanner result cache must not be read");
  assert.doesNotMatch(background, /chrome\.storage\.local\.set\(\{[^}]*\[STORAGE_KEYS\.cache\]/s, "personalized scanner results must not be written locally");
  assert.match(background, /backend-user-profile-cache-only/, "diagnostics should identify the backend as the only personalized result cache");
}

function assertAuthenticationAndContextValidationPrecedeSubmission() {
  const authIndex = background.indexOf('timedBackgroundStage(timing, "authMs"');
  const contextIndex = background.indexOf("validateLiveScanContext(scanContext)");
  const apiIndex = background.indexOf("ApiClient.analyzeJob(job");
  assert.ok(authIndex >= 0 && contextIndex > authIndex && apiIndex > contextIndex, "authentication and live context validation must happen before API submission");
  assert.match(background, /const completedContext = await validateLiveScanContext\(scanContext,\s*\{\s*requireVisibleContent:\s*true,\s*job\s*\}\)/, "live visible job context must be checked again after the response");
  assert.match(background, /liveContexts\.find\(\(current\) => ScanContext\.matches\(expected,\s*current\)\)/, "post-response validation must compare full visible job identity");
  assert.match(background, /authenticatedScanUserId[\s\S]*completedAuthIdentity[\s\S]*SCAN_IDENTITY_CHANGED/, "an in-flight response must be rejected after logout, user change, or profile-generation change");
}

function assertLegacyResultCachesArePurgedAtPrivacyBoundaries() {
  assert.match(background, /clearScannerLocalResultCache\(\)\.catch/, "service-worker startup should purge legacy results");
  assert.match(background, /clearExtensionSessionState[\s\S]*clearScannerLocalResultCache\(\)/, "logout/session clearing should purge legacy results");
  assert.match(background, /message\.type === "SAVE_PROFILE"[\s\S]*clearScannerLocalResultCache\(\)/, "profile replacement should purge legacy results");
  assert.match(background, /message\.type === "SYNC_SITE_PROFILE_CONTEXT"[\s\S]*clearScannerLocalResultCache\(\)/, "trusted profile sync should purge legacy results");
  assert.match(background, /STORAGE_KEYS\.cache,[\s\S]*LEGACY_STORAGE_KEYS\[STORAGE_KEYS\.cache\]/, "both current and legacy cache keys should be removed");
}

function assertBackendCacheIsUserAndTrustedProfileScoped() {
  assert.match(analyzeJob, /jobFingerprint:\s*sha256\(\[\s*userId,/, "backend job fingerprints must include authenticated user ID");
  assert.match(analyzeJob, /const trustedProfileRevision[\s\S]*const cvFingerprint = input\.jobFitProfile[\s\S]*profileSummaryForPrompt/, "backend cache must fingerprint the trusted profile summary and revision");
  assert.match(analyzeJob, /user_id:\s*`eq\.\$\{userId\}`[\s\S]*cv_fingerprint:\s*`eq\.\$\{cacheKey\.cvFingerprint\}`/, "backend cache lookup must filter by user and profile fingerprint");
}

function assertImmutableContextSeparatesJobContent() {
  const base = {
    tabId: 17,
    url: "https://jobs.example/role/123?utm_source=test",
    sourceRoute: "content_overlay",
    requestId: "scan-a"
  };
  const jobA = { title: "Analyst", company: "Example", description: "A".repeat(300) };
  const jobB = { title: "Analyst", company: "Example", description: "B".repeat(300) };
  const contextA = ScanContext.create({ ...base, job: jobA });
  const contextB = ScanContext.create({ ...base, job: jobB });
  assert.equal(Object.isFrozen(contextA), true, "scan context should be immutable");
  assert.equal(contextA.canonicalUrl, "https://jobs.example/role/123", "tracking parameters should not alter canonical identity");
  assert.notEqual(contextA.contentHash, contextB.contentHash, "different job payloads need different content hashes");
  assert.equal(ScanContext.matches(contextA, contextB), false, "Job A payload must not validate as Job B");
}
