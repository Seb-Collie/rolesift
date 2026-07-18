#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ScanContext = require("../src/lib/scanContext");
const { buildScanCacheKey } = require("../api/analyze-job");

const root = path.resolve(__dirname, "..");
const background = fs.readFileSync(path.join(root, "src/background/index.js"), "utf8");
const analyzeJob = fs.readFileSync(path.join(root, "api/analyze-job.js"), "utf8");

assertNoExtensionLocalPersonalizedResultReuse();
assertAuthenticationAndContextValidationPrecedeSubmission();
assertLegacyResultCachesArePurgedAtPrivacyBoundaries();
assertBackendCacheIsUserAndTrustedProfileScoped();
assertImmutableContextSeparatesJobContent();
assertRecommendationMetadataSeparatesIdentity();
assertProviderJobIdSeparatesOtherwiseIdenticalListings();
assertSameTitleAndCompanyVariantsSeparateCacheIdentity();
assertSensitiveUrlParametersAreNotPersisted();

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
  assert.match(background, /const completedContext = await validateLiveScanContext\(scanContext,\s*\{\s*requireVisibleContent:\s*true,\s*allowSameVisibleJob:\s*true,\s*job\s*\}\)/, "live visible job context must be checked again after the response");
  assert.match(background, /allowSameVisibleJob[\s\S]*ScanContext\.resultPageMatches[\s\S]*liveContexts\.find\(\(current\) => matchesVisibleContext\(expected, current\)\)/, "post-response validation must preserve strong job identity while tolerating harmless DOM drift");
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

function assertRecommendationMetadataSeparatesIdentity() {
  const base = {
    tabId: 17,
    url: "https://jobs.example/role/123",
    sourceRoute: "popup_current_job",
    requestId: "metadata-identity"
  };
  const sharedJob = {
    title: "Graduate Analyst",
    company: "Example",
    description: "Analyse customer data and communicate findings. ".repeat(12)
  };
  const london = ScanContext.create({ ...base, job: { ...sharedJob, location: "London", salary: "£30,000", contractType: "Permanent", workplaceType: "Hybrid" } });
  const newYork = ScanContext.create({ ...base, job: { ...sharedJob, location: "New York", salary: "$70,000", contractType: "Permanent", workplaceType: "On-site" } });
  assert.equal(ScanContext.matches(london, newYork), false, "location/salary/workplace changes must invalidate a live scan context");

  const cacheInput = {
    scanType: "quick",
    sourceUrl: base.url,
    jobDescription: sharedJob.description,
    jobMetadata: { title: sharedJob.title, company: sharedJob.company, location: "London", salary: "£30,000", contractType: "Permanent", workplaceType: "Hybrid", providerJobId: "123" }
  };
  const londonKey = buildScanCacheKey("user-1", cacheInput);
  const changedMetadataKey = buildScanCacheKey("user-1", {
    ...cacheInput,
    jobMetadata: { ...cacheInput.jobMetadata, location: "New York", salary: "$70,000", workplaceType: "On-site" }
  });
  assert.notEqual(londonKey.jobFingerprint, changedMetadataKey.jobFingerprint, "recommendation-affecting metadata must invalidate backend cache identity");
}

function assertProviderJobIdSeparatesOtherwiseIdenticalListings() {
  const shared = {
    scanType: "quick",
    sourceUrl: "https://uk.indeed.com/jobs?q=graduate&l=London",
    jobDescription: "Analyse customer data, maintain dashboards, and communicate findings. ".repeat(12),
    jobMetadata: { title: "Graduate Analyst", company: "Example Analytics", location: "London" }
  };
  const first = buildScanCacheKey("user-1", { ...shared, jobMetadata: { ...shared.jobMetadata, providerJobId: "first111" } });
  const second = buildScanCacheKey("user-1", { ...shared, jobMetadata: { ...shared.jobMetadata, providerJobId: "second222" } });
  const later = buildScanCacheKey("user-1", { ...shared, jobMetadata: { ...shared.jobMetadata, providerJobId: "later999" } });
  assert.equal(new Set([first.jobFingerprint, second.jobFingerprint, later.jobFingerprint]).size, 3, "provider job IDs must separate first, second, and later listings even when visible text and route are otherwise identical");
}

function assertSameTitleAndCompanyVariantsSeparateCacheIdentity() {
  const base = {
    scanType: "quick",
    sourceUrl: "https://jobs.example.test/search?selected=role",
    jobDescription: "Responsibilities include analysis, reporting, documentation, and stakeholder communication. ".repeat(12)
  };
  const variants = [
    { providerJobId: "role-a", title: "Graduate Analyst", company: "Alpha Ltd" },
    { providerJobId: "role-b", title: "Graduate Analyst", company: "Beta Ltd" },
    { providerJobId: "role-c", title: "Graduate Engineer", company: "Alpha Ltd" },
    { providerJobId: "role-a-repost", title: "Graduate Analyst", company: "Alpha Ltd" }
  ].map((jobMetadata) => buildScanCacheKey("user-1", { ...base, jobMetadata }));
  assert.equal(new Set(variants.map((key) => key.jobFingerprint)).size, variants.length, "same-title, same-company, and repost variants must all receive distinct cache identities");
}

function assertSensitiveUrlParametersAreNotPersisted() {
  const key = buildScanCacheKey("user-1", {
    scanType: "quick",
    sourceUrl: "https://jobs.example/role/123?jobId=ABC123&token=secret-token&email=person%40example.com&utm_source=newsletter#private",
    jobDescription: "Analyse customer data and communicate findings. ".repeat(12),
    jobMetadata: { title: "Graduate Analyst", company: "Example" }
  });
  assert.match(key.sourceUrl, /jobId=ABC123/);
  assert.doesNotMatch(key.sourceUrl, /secret-token|person%40example|utm_source|private/i);
  assert.doesNotMatch(key.jobUrl, /secret-token|person%40example|utm_source|private/i);
}
