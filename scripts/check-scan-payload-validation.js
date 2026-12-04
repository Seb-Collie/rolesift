#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { SCAN_ANALYSIS_PIPELINE_VERSION, validateAnalysisPayload, buildScanCacheKey, inspectCachedScanResult } = require("../api/analyze-job");
const { buildScanEventPayload } = require("../api/scan-events");
const DomainPolicy = require("../src/lib/domainPolicy");
const Metadata = require("../src/lib/jobMetadata");
const Shared = require("../src/lib/shared");
const ScanContext = require("../src/lib/scanContext");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assertFrontendLinkedInPayloadPreservesDescription();
  assertSelectedJobIdentitySurvivesPayloadCacheStorageAndRenderBoundaries();
  assertPersistedJobIdentityUrlDropsPrivateQueryData();
  assertFrontendDebugPayloadUsesCanonicalDescription();
  assertFrontendPlaceholderPayloadRejected();
  assertFrontendLinkedInPromoPayloadRejected();
  assertValidJobAccepted();
  assertTooShortRejectedBeforeModel();
  assertAutoCurrentJobTooShortRejectedBeforeModel();
  assertPlaceholderRejectedBeforeModel();
  assertNonJobRejectedBeforeModel();
  assertListingRejectedBeforeModel();
  assertFieldNameMismatchNormalisesToCanonicalDescription();
  assertLongPayloadRejectedBeforeModel();
  assertManualSourceMetadataAccepted();
  assertManualPasteCanonicalPayloadAccepted();
  assertManualPasteLinkedInRecommendedUrlAccepted();
  assertManualPasteLinkedInSearchUrlAccepted();
  assertManualPasteLinkedInEmployerOverviewRejectedByText();
  assertManualPasteLinkedInListingTextRejectedByText();
  assertManualPasteTwoFullListingsRejectedByText();
  assertManualPasteTwoUnlabelledAdvertsRejectedByText();
  assertManualPasteUncommonTwoAdvertsRejectedByText();
  assertManualPasteDashHeaderAdvertsRejectedByText();
  assertManualPasteTitleCompanyLocationAdvertsRejectedByText();
  assertManualPasteInlineFirstAdvertRejectedByText();
  assertSingleAdvertWithTitleCaseSectionsAccepted();
  assertManualInputModeCannotClaimDirectProvenance();
  assertUserSelectedDirectInputRemainsPrivate();
  assertConflictingSelectionMetadataCannotClaimShareableProvenance();
  assertManualPasteScanInputModeSourceAssertions();
  assertManualPasteDebugPayloadUsesCanonicalShape();
  assertManualUnknownSourceMetadataAccepted();
  assertExpandedRestrictedCurrentJobRejected();
  assertApprovedDirectSourceAccepted();
  assertRestrictedDirectSourceRejected();
  assertApprovedDirectRequiresTrustedUrl();
  assertLegacyRestrictedSourceWithoutModeRejected();
  assertLinkedInValidationRunsBeforeCreditReservation();
  assertPromptUsesValidatedJobDescription();
  assertBackendDebugRoundTripIsGated();
  assertScannerDebugCorsPreflightAllowsHeader();
  await assertImmediateTransportFailureIsNotPending();
  assertExtensionUsesBackendOnlyPersonalizedResultCache();
  assertBadBackendCachedScanCanBeBypassed();
  assertIdentityBearingRequestsRejectIdentitylessAndMismatchedCacheRows();
  assertRawJobTextIsNotPersisted();
  assertScanEventsKeepOnlySafeMetadata();

  console.log("PASS scan payload validation checks");
}

function assertIdentityBearingRequestsRejectIdentitylessAndMismatchedCacheRows() {
  const requestIdentity = { fingerprint: "identity_v2_selected_job", providerJobId: "selected-job-222" };
  const currentPipelineCache = {
    roleSiftMeta: { pipelineVersion: SCAN_ANALYSIS_PIPELINE_VERSION }
  };
  const missing = inspectCachedScanResult(currentPipelineCache, { jobIdentity: requestIdentity });
  assert.equal(missing.valid, false, "an identity-bearing request must not reuse an identity-less cache row");
  assert.equal(missing.reason, "CACHE_JOB_IDENTITY_MISSING");

  const mismatched = inspectCachedScanResult({
    roleSiftMeta: {
      pipelineVersion: SCAN_ANALYSIS_PIPELINE_VERSION,
      jobIdentity: { fingerprint: "identity_v2_other_job", providerJobId: "other-job-111" }
    }
  }, { jobIdentity: requestIdentity });
  assert.equal(mismatched.valid, false, "a cache row for another job must not be relabelled with the request identity");
  assert.equal(mismatched.reason, "CACHE_JOB_IDENTITY_MISMATCH");

  assert.throws(
    () => validateAnalysisPayload({
      scan_type: "quick",
      scan_input_mode: "manual_paste",
      source_mode: "manual_paste",
      job_title: "Graduate Product Analyst",
      company: "Example Analytics",
      job_text: [
        "Graduate Product Analyst at Example Analytics in London.",
        "Responsibilities include analysing product usage, building dashboards, researching customers, and presenting recommendations to stakeholders.",
        "Requirements include Excel, analytical thinking, written communication, teamwork, and willingness to learn SQL.",
        "Benefits include mentoring, hybrid work, pension, annual leave, and a graduate development programme."
      ].join("\n"),
      job_identity: { fingerprint: "identity_v2_tampered" }
    }),
    (error) => error.code === "JOB_IDENTITY_MISMATCH" && error.statusCode === 400,
    "a submitted fingerprint that does not match the canonical job content must be rejected"
  );
}

function assertFrontendLinkedInPayloadPreservesDescription() {
  const client = loadApiClient();
  const description = validLinkedInJobText();
  const payload = client.buildAnalysisPayload({
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    ...linkedInAboutAnchorEvidence({ routeType: "jobs-collections-recommended" })
  }, { backendUrl: "https://rolesift.com" }, "quick", "payload-test");
  assert.equal(payload.job_text, description);
  assert.equal(payload.jobDescription, undefined);
  assert.equal(payload.jobMetadata.title, "Sales Development Representative (SDR)");
  assert.equal(payload.jobMetadata.company, "Decagon");
  assertRejectsPayload(payload, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertSelectedJobIdentitySurvivesPayloadCacheStorageAndRenderBoundaries() {
  const expected = {
    providerJobId: "later999",
    title: "Graduate Customer Engineer",
    company: "Later Listing Cloud",
    sourceUrl: "https://uk.indeed.com/jobs?q=graduate&l=London&vjk=later999"
  };
  const description = [
    "The visibly selected later listing is a graduate customer engineering role.",
    "Responsibilities include troubleshooting APIs, preparing technical demonstrations, documenting integrations, and coordinating customer implementations.",
    "Requirements include clear communication, JavaScript fundamentals, HTTP knowledge, careful problem solving, teamwork, and willingness to learn cloud systems.",
    "Benefits include mentoring, hybrid work, a structured development programme, pension, and regular feedback from experienced engineers."
  ].join("\n\n");
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    ...expected,
    description,
    provider: "manual_paste",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste"
  }, { backendUrl: "https://rolesift.com" }, "quick", "identity-chain-later999");
  assert.equal(payload.provider_job_id, expected.providerJobId);
  assert.equal(payload.job_identity.providerJobId, expected.providerJobId);
  assert.equal(payload.jobMetadata.providerJobId, expected.providerJobId);
  assert.equal(payload.jobMetadata.title, expected.title);
  assert.equal(payload.jobMetadata.company, expected.company);
  assert.equal(payload.source_url, expected.sourceUrl);

  const normalized = validateAnalysisPayload(payload);
  assert.equal(normalized.jobMetadata.providerJobId, expected.providerJobId);
  assert.equal(normalized.jobMetadata.title, expected.title);
  assert.equal(normalized.jobMetadata.company, expected.company);
  assert.equal(normalized.sourceUrl, expected.sourceUrl);
  assert.equal(normalized.jobDescription, description);

  const cacheKey = buildScanCacheKey("identity-user", normalized);
  assert.equal(cacheKey.jobTitle, expected.title);
  assert.equal(cacheKey.company, expected.company);
  assert.match(cacheKey.sourceUrl, /vjk=later999/);
  const storedIdentity = {
    providerJobId: normalized.jobMetadata.providerJobId,
    title: cacheKey.jobTitle,
    company: cacheKey.company,
    sourceUrl: cacheKey.sourceUrl,
    cacheIdentity: cacheKey.jobFingerprint
  };
  const renderedContext = ScanContext.create({
    tabId: 7,
    url: storedIdentity.sourceUrl,
    requestId: payload.request_id,
    sourceRoute: "popup_manual_paste",
    job: {
      providerJobId: storedIdentity.providerJobId,
      title: storedIdentity.title,
      company: storedIdentity.company,
      description
    }
  });
  assert.equal(renderedContext.providerJobId, expected.providerJobId);
  assert.equal(renderedContext.title, expected.title);
  assert.equal(renderedContext.company, expected.company);
  assert.match(renderedContext.canonicalUrl, /vjk=later999/);
  assert.equal(typeof storedIdentity.cacheIdentity, "string");
  assert.equal(storedIdentity.cacheIdentity.length > 20, true);
}

function assertPersistedJobIdentityUrlDropsPrivateQueryData() {
  const client = loadApiClient();
  const description = validJobText();
  const payload = client.buildAnalysisPayload({
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    description,
    provider: "indeed",
    providerJobId: "selected123",
    sourceUrl: "https://uk.indeed.com/jobs?q=graduate&l=London&vjk=selected123&email=private%40example.com&token=secret&utm_source=test",
    sourceMode: "manual_paste",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste"
  }, { backendUrl: "https://rolesift.com" }, "quick", "identity-url-privacy");
  assert.equal(payload.job_identity.canonicalUrl, "https://uk.indeed.com/jobs?vjk=selected123");
  assert.doesNotMatch(JSON.stringify(payload.job_identity), /private%40example|secret|utm_source|[?&](?:q|l)=/i);
  const normalized = validateAnalysisPayload(payload);
  assert.equal(normalized.jobIdentity.canonicalUrl, payload.job_identity.canonicalUrl);
  assert.equal(normalized.jobIdentity.fingerprint, payload.job_identity.fingerprint);

  const greenhouse = client.buildJobIdentity({
    provider: "greenhouse",
    providerJobId: "5317103008",
    sourceUrl: "https://job-boards.greenhouse.io/embed/job_app?for=ccof&token=5317103008&email=private%40example.com",
    title: "Policy Director",
    company: "CCOF",
    description
  });
  assert.equal(greenhouse.canonicalUrl, "https://job-boards.greenhouse.io/embed/job_app?token=5317103008");
  const unrelatedToken = client.buildJobIdentity({
    providerJobId: "5317103008",
    sourceUrl: "https://careers.example/embed/job_app?token=5317103008&email=private%40example.com",
    title: "Policy Director",
    company: "CCOF",
    description
  });
  assert.equal(unrelatedToken.canonicalUrl, "https://careers.example/embed/job_app");
}

function assertFrontendDebugPayloadUsesCanonicalDescription() {
  const client = loadApiClient({ debug: true });
  const description = validLinkedInJobText();
  const payload = client.buildAnalysisPayload({
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/view/123",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    provider: "manual_paste",
    debugScanner: {
      enabled: true,
      build: {
        packageName: "rolesift-extension",
        packageVersion: "0.1.15",
        buildName: "private-test",
        buildId: "debug-test",
        popupBundleVersion: "popup-debug-v20"
      }
    }
  }, { backendUrl: "https://rolesift.com" }, "quick", "debug-payload");
  assert.equal(payload.debug_scanner, true);
  assert.equal(payload.debug_build_marker.buildId, "debug-test");
  assert.equal(payload.jobDescription, undefined);
  assert.equal(validateAnalysisPayload(payload).jobDescription, description);
}

function assertFrontendPlaceholderPayloadRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: repeated("Job posting details were not visible. Open the full job description.", 8),
    sourceUrl: "https://www.linkedin.com/jobs/view/123",
    sourceMode: "user_initiated_expanded_current_job_scan",
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorEvidence({ routeType: "jobs-collections-recommended" })
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description|About the job/);
}

function assertFrontendLinkedInPromoPayloadRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "",
    company: "",
    description: badLinkedInCompanyPromoText(),
    rawText: badLinkedInCompanyPromoText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4413906714&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin"
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);
}

function assertManualSourceMetadataAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.sourceDomain, "www.linkedin.com");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
  assert.equal(input.descriptionState, "manual_paste");
  assert.equal(input.scanQuality, "manual_paste");
  assert.equal(input.extractionMethod, "manual_paste");
  assert.equal(input.jobMetadata.title, "Graduate Product Analyst");
  assert.equal(input.jobMetadata.company, "Example Analytics");
}

function assertManualPasteCanonicalPayloadAccepted() {
  const client = loadApiClient();
  const description = validJobText();
  const payload = client.buildAnalysisPayload({
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/view/123",
    sourceMode: "manual_paste",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste"
  }, { backendUrl: "https://rolesift.com" }, "quick");
  assert.equal(payload.job_text, description);
  assert.equal(payload.source_mode, "manual_paste");
  assert.equal(validateAnalysisPayload(payload).jobDescription, description);
}

function assertManualPasteLinkedInRecommendedUrlAccepted() {
  const client = loadApiClient();
  const description = validConvertedManualPasteText();
  assert.equal(description.length > 3000, true);
  const payload = client.buildAnalysisPayload({
    title: "Associate GTM Engineer, Sales Development Representative",
    company: "Converted",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411665188&discover=recommended&discoveryOrigin=JOBS_HOME_JYMBII",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    scanInputModeSource: "manual_paste_form",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    extractorId: "manual-paste",
    provider: "manual_paste"
  }, { backendUrl: "https://rolesift.com" }, "quick");
  assert.equal(payload.scan_input_mode, "manual_paste");
  assert.equal(payload.source_mode, "manual_paste");
  assert.equal(payload.job_text, description);
  const input = validateAnalysisPayload(payload);
  assert.equal(input.scanInputMode, "manual_paste");
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.title, "Associate GTM Engineer, Sales Development Representative");
  assert.equal(input.jobMetadata.company, "Converted");
}

function assertManualPasteLinkedInSearchUrlAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/search/?keywords=sdr&location=London",
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    provider: "manual_paste",
    job_title: "Associate GTM Engineer, Sales Development Representative",
    company: "Converted",
    job_text: validConvertedManualPasteText()
  });
  assert.equal(input.scanInputMode, "manual_paste");
  assert.equal(input.sourceUrl.includes("/jobs/search/"), true);
  assert.equal(input.jobMetadata.company, "Converted");
}

function assertManualPasteLinkedInEmployerOverviewRejectedByText() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: genericEmployerOverviewText(),
    rawText: genericEmployerOverviewText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411665188",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    provider: "manual_paste"
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411665188",
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    provider: "manual_paste",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: genericEmployerOverviewText()
  }, "NO_JOB_TEXT", 400);
}

function assertManualPasteLinkedInListingTextRejectedByText() {
  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411665188",
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    provider: "manual_paste",
    job_text: manualPasteMultipleListingsText()
  }, "JOB_LISTING_PAGE", 400);
}

function assertManualPasteTwoFullListingsRejectedByText() {
  const twoListings = [
    "Graduate Product Analyst\nResponsibilities\nAnalyse product usage, build dashboards, research customers, and present weekly findings to stakeholders.\nRequirements\nStrong Excel, analytical thinking, clear writing, teamwork, and willingness to learn SQL.\nBenefits include mentoring, hybrid work, and a graduate development programme.\nApply now.",
    "Junior Platform Engineer\nResponsibilities\nSupport cloud services, investigate incidents, document fixes, improve tests, and collaborate with software engineers.\nRequirements\nJavaScript fundamentals, HTTP knowledge, careful debugging, communication, and willingness to learn Kubernetes.\nBenefits include structured onboarding, coaching, pension, and flexible work.\nApply now."
  ].join("\n\n");
  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: twoListings
  }, "JOB_LISTING_PAGE", 400);
}

function assertManualPasteTwoUnlabelledAdvertsRejectedByText() {
  const twoAdverts = [
    "Data Analyst\nExample Analytics\nLondon\nAnalyse product usage, build dashboards, research customer behaviour, prepare weekly reports, and explain findings to stakeholders. Strong Excel, analytical thinking, written communication, teamwork, and willingness to learn SQL are expected. The company offers mentoring, hybrid work, pension, and a graduate development programme.",
    "Platform Engineer\nExample Cloud\nManchester\nOwn distributed services, lead incident response, improve observability, review architecture, coach engineers, and operate production Kubernetes. Deep platform engineering, cloud infrastructure, networking, security, and database experience are expected. The company offers flexible work, pension, and technical leadership progression."
  ].join("\n\n");
  assert.equal(twoAdverts.length > 700, true);
  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: twoAdverts
  }, "JOB_LISTING_PAGE", 400);
}

function assertManualPasteUncommonTwoAdvertsRejectedByText() {
  for (const titles of [["Data Scientist", "Machine Learning Scientist"], ["Staff Nurse", "Mathematics Teacher"]]) {
    const twoAdverts = titles.map((title, index) => [
      title,
      index ? "Example Public Services" : "Example Research Group",
      index ? "Manchester" : "London",
      "The role works with customers, colleagues, and stakeholders to deliver a reliable service, maintain accurate records, solve day-to-day problems, communicate decisions, and improve team processes.",
      "Requirements include relevant experience, clear communication, careful judgement, collaborative working, attention to detail, and the ability to learn organisation-specific systems.",
      "Benefits include structured onboarding, pension, professional development, hybrid or on-site working as appropriate, and support from an experienced team. Apply now."
    ].join("\n")).join("\n\n");
    assertRejectsPayload({
      scan_type: "quick",
      scan_input_mode: "manual_paste",
      source_mode: "manual_paste",
      job_text: twoAdverts
    }, "JOB_LISTING_PAGE", 400);
  }
}

function assertManualPasteDashHeaderAdvertsRejectedByText() {
  const twoAdverts = [
    "Graduate Data Analyst — Example Analytics — London\nAnalyse product usage, build dashboards, research customer behaviour, prepare reports, and explain findings to stakeholders. Requirements include Excel, analytical thinking, written communication, teamwork, and willingness to learn SQL. Benefits include mentoring, hybrid work, pension, and a graduate development programme. Apply now.",
    "Senior Platform Engineer — Example Cloud — Manchester\nOwn distributed services, lead incident response, improve observability, review architecture, coach engineers, and operate production Kubernetes. Requirements include platform engineering, cloud infrastructure, networking, security, and database expertise. Benefits include flexible work, pension, and technical leadership progression. Apply now."
  ].join("\n\n");
  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: twoAdverts
  }, "JOB_LISTING_PAGE", 400);
}

function assertManualPasteTitleCompanyLocationAdvertsRejectedByText() {
  for (const [firstHeader, secondHeader] of [
    ["Graduate Data Analyst — Example Analytics\nLondon", "Senior Platform Engineer — Example Cloud\nManchester"],
    ["Graduate Data Analyst - Example Analytics\nLondon Area", "Senior Platform Engineer - Example Cloud\nManchester Area"],
    ["Graduate Data Analyst at Example Analytics\nLondon", "Senior Platform Engineer at Example Cloud\nManchester"],
    ["Graduate Data Analyst | Example Analytics\nLondon", "Senior Platform Engineer | Example Cloud\nManchester"],
    ["Graduate Data Analyst|Example Analytics\nLondon", "Senior Platform Engineer|Example Cloud\nManchester"],
    ["Graduate Data Analyst · Example Analytics\nLondon", "Senior Platform Engineer · Example Cloud\nManchester"],
    ["Graduate Data Analyst — Example Analytics\nLondon (Hybrid)", "Senior Platform Engineer — Example Cloud\nManchester (Hybrid)"],
    ["Graduate Data Analyst — Example Analytics\nLondon, UK (Hybrid)", "Senior Platform Engineer — Example Cloud\nManchester, UK (Hybrid)"],
    ["Graduate Data Analyst, Example Analytics\nLondon", "Senior Platform Engineer, Example Cloud\nManchester"],
    ["Graduate Data Analyst — Example Analytics\nOxford", "Senior Platform Engineer — Example Cloud\nCambridge"],
    ["Graduate Data Analyst — Example Analytics\nHybrid - London", "Senior Platform Engineer — Example Cloud\nHybrid - Manchester"],
    ["Title: Graduate Data Analyst\nCompany: Example Analytics\nLocation: London", "Title: Senior Platform Engineer\nCompany: Example Cloud\nLocation: Manchester"]
  ]) {
    const twoAdverts = [
      `${firstHeader}\nAnalyse product usage, build dashboards, research customer behaviour, prepare reports, and explain findings to stakeholders. Requirements include Excel, analytical thinking, written communication, teamwork, and willingness to learn SQL. Benefits include mentoring, hybrid work, pension, and a graduate development programme. Apply now.`,
      `${secondHeader}\nOwn distributed services, lead incident response, improve observability, review architecture, coach engineers, and operate production Kubernetes. Requirements include platform engineering, cloud infrastructure, networking, security, and database expertise. Benefits include flexible work, pension, and technical leadership progression. Apply now.`
    ].join("\n\n");
    assertRejectsPayload({
      scan_type: "quick",
      scan_input_mode: "manual_paste",
      source_mode: "manual_paste",
      job_text: twoAdverts
    }, "JOB_LISTING_PAGE", 400);
  }
}

function assertManualPasteInlineFirstAdvertRejectedByText() {
  const twoAdverts = [
    "Graduate Data Analyst — Example Analytics\nLondon This role analyses customer data, prepares dashboards, explains findings to stakeholders, and improves reporting. Responsibilities include research, documentation, and presentation. Role context Relevant project experience and Excel are considered. Benefits include mentoring, hybrid work, pension, and development support.",
    "Senior Platform Engineer — Example Cloud\nManchester\nOwn distributed services, lead incident response, improve observability, review architecture, coach engineers, and operate production Kubernetes. Essential requirements include platform engineering, cloud infrastructure, networking, security, and database expertise. Benefits include flexible work, pension, and technical leadership progression."
  ].join("\n\n");
  assertRejectsPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: twoAdverts
  }, "JOB_LISTING_PAGE", 400);
}

function assertSingleAdvertWithTitleCaseSectionsAccepted() {
  const singleAdvert = [
    "Graduate Data Analyst",
    "Example Analytics",
    "London",
    "Our Team And Culture",
    "You will join a supportive analytics team that works with product, customer, and operations colleagues. The team values careful reasoning, inclusive collaboration, clear communication, and continuous learning across a broad range of projects.",
    "Role Responsibilities",
    "Analyse product usage, build dashboards, research customer behaviour, prepare weekly reports, explain findings to stakeholders, document assumptions, and improve recurring reporting processes.",
    "Candidate Requirements",
    "Strong Excel, analytical thinking, clear writing, attention to detail, teamwork, and willingness to learn SQL. Previous project or internship experience is welcome but not essential.",
    "Application Process",
    "Apply with a CV and short statement. Benefits include mentoring, hybrid work, pension, professional development, and a structured graduate programme."
  ].join("\n");
  const input = validateAnalysisPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: singleAdvert
  });
  assert.match(input.jobDescription, /Our Team And Culture/);
  assert.match(input.jobDescription, /Application Process/);

  const commaValueAdvert = [
    "Graduate Data Analyst — Alpha Ltd",
    "London",
    "This graduate analyst role supports customer research, prepares recurring reports, explains trends to stakeholders, improves data quality, and works closely with product and commercial teams. The position includes structured mentoring, hybrid working, a salary of £30,000, pension, annual leave, and formal development support.",
    "We value curiosity, integrity",
    "Key Responsibilities",
    "Analyse customer and product data, build dashboards, document assumptions, prepare weekly reporting, and present recommendations to stakeholders. Requirements include Excel, analytical thinking, communication, teamwork, attention to detail, and willingness to learn SQL. Benefits include mentoring, hybrid work, pension, and a graduate development programme."
  ].join("\n");
  const commaValueInput = validateAnalysisPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: commaValueAdvert
  });
  assert.match(commaValueInput.jobDescription, /We value curiosity, integrity/);
  assert.match(commaValueInput.jobDescription, /Key Responsibilities/);
}

function assertManualInputModeCannotClaimDirectProvenance() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    scan_input_mode: "manual_paste",
    source_mode: "approved_direct_scan",
    source_url: "https://rolesift.com/jobs/graduate-product-analyst",
    description_state: "expanded_likely",
    scan_quality: "approved_direct",
    extraction_method: "structured_job_data",
    provider: "rolesift",
    job_text: validJobText()
  });
  assert.equal(input.scanInputMode, "manual_paste");
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
  assert.equal(input.descriptionState, "manual_paste");
  assert.equal(input.scanQuality, "manual_paste");
  assert.equal(input.extractionMethod, "manual_paste");
}

function assertUserSelectedDirectInputRemainsPrivate() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    scan_input_mode: "user_selected_section",
    source_mode: "approved_direct_scan",
    source_url: "https://rolesift.com/jobs/graduate-product-analyst",
    extraction_method: "user_selected_section",
    provider: "rolesift",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "approved_direct_scan");
  assert.equal(input.scanInputMode, "user_selected_section");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
  assert.equal(input.descriptionState, "unknown");
  assert.equal(input.scanQuality, "partial_or_uncertain");
  assert.equal(input.extractionMethod, "user_selected_section");
}

function assertConflictingSelectionMetadataCannotClaimShareableProvenance() {
  for (const conflict of [
    { extraction_method: "user_selected_section" },
    { extraction_method: "user-selected-section" },
    { extraction_method: "user selected section" },
    { provider: "user_selected_section" },
    { provider: "user-selected-section" },
    { selected_extraction_path: "user_selected_section" },
    { selected_extraction_path: "user-selected-section" },
    { selected_extraction_path: "user selected section" }
  ]) {
    const input = validateAnalysisPayload({
      scan_type: "quick",
      scan_input_mode: "structured_job_data",
      source_mode: "approved_direct_scan",
      source_url: "https://rolesift.com/jobs/graduate-product-analyst",
      extraction_method: "approved_direct_source",
      provider: "rolesift",
      job_text: validJobText(),
      ...conflict
    });
    assert.equal(input.scanInputMode, "user_selected_section");
    assert.equal(input.restrictedSource, true);
    assert.equal(input.eligibleForSharedJobInventory, false);
    assert.equal(input.extractionMethod, "user_selected_section");
  }
}

function assertManualPasteScanInputModeSourceAssertions() {
  const backgroundSource = fs.readFileSync(path.join(__dirname, "..", "src", "background", "index.js"), "utf8");
  const apiClientSource = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "apiClient.js"), "utf8");
  const backendSource = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  assert.match(backgroundSource, /function deriveScanInputMode/, "background should derive scanInputMode before validation");
  assert.match(backgroundSource, /manual_paste_text_validation/, "background debug should show manual paste skips route guards");
  assert.match(apiClientSource, /scan_input_mode:\s*scanInputMode/, "apiClient should send canonical scan_input_mode");
  assert.match(backendSource, /scanInputMode:\s*sourceMetadata\.scanInputMode/, "backend should keep scanInputMode on validated input");
  assert.match(backendSource, /routeGuardApplied:\s*input\.scanInputMode === "auto_current_job"/, "backend debug should expose route guard use by input mode");
}

function assertManualPasteDebugPayloadUsesCanonicalShape() {
  const client = loadApiClient({ debug: true });
  const description = validJobText();
  const payload = client.buildAnalysisPayload({
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    description,
    rawText: description,
    sourceUrl: "https://example.com/jobs/123",
    sourceMode: "manual_paste",
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    debugScanner: { enabled: true, build: { buildId: "manual-debug" } }
  }, { backendUrl: "https://rolesift.com" }, "full");
  assert.equal(payload.debug_scanner, true);
  assert.equal(payload.source_mode, "manual_paste");
  assert.equal(payload.job_text, description);
  assert.equal(validateAnalysisPayload(payload).debugScanner, true);
}

function assertManualUnknownSourceMetadataAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    source_url: "https://careers.example.com/jobs/graduate-analyst",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "manual_paste");
  assert.equal(input.sourceDomain, "careers.example.com");
  assert.equal(input.restrictedSource, true);
  assert.equal(input.eligibleForSharedJobInventory, false);
}

function assertExpandedRestrictedCurrentJobRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    job_text: validLinkedInJobText(),
    jobMetadata: linkedInAboutAnchorEvidence({
      title: "Graduate Product Analyst",
      company: "Example Analytics"
    })
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertApprovedDirectSourceAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_url: "https://rolesift.com/preview/index.html",
    job_text: validJobText()
  });
  assert.equal(input.sourceMode, "approved_direct_scan");
  assert.equal(input.sourceDomain, "rolesift.com");
  assert.equal(input.restrictedSource, false);
  assert.equal(input.eligibleForSharedJobInventory, true);
}

function assertRestrictedDirectSourceRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertApprovedDirectRequiresTrustedUrl() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "approved_direct_scan",
    source_domain: "rolesift.com",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertPartialRestrictedCurrentJobRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "collapsed_detected",
    scan_quality: "partial_or_uncertain",
    extraction_method: "user_initiated_expanded_dom",
    job_text: partialCurrentJobText()
  }, "SCAN_SOURCE_METADATA_INVALID", 400);
}

function assertPartialCurrentJobListingStillRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=123",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_text: Array.from({ length: 12 }, (_, index) => `Graduate Analyst ${index + 1}\nLondon\nApply`).join("\n")
  }, "NO_JOB_TEXT", 400);
}

function assertCurrentJobRecommendationsFeedRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_text: [
      "Top job picks for you",
      "436 results",
      "Sales & Business Development Graduate",
      "Mercer",
      "London, England, United Kingdom (Hybrid)",
      "Entry Level SDR (HF1332962)",
      "Flourish",
      "London, United Kingdom (On-site)",
      "Associate, Client Service",
      "Guidepoint London",
      "Sales Trainee, Intern",
      "Tencent Cloud"
    ].join("\n")
  }, "NO_JOB_TEXT", 400);
}

function assertLinkedInCompanyPromoCurrentJobRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4413906714&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "",
    company: "",
    job_text: badLinkedInCompanyPromoText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInExactBaePromoAlumniCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: exactBaePromoAlumniText(),
    rawText: exactBaePromoAlumniText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411324629&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorEvidence({ routeType: "jobs-collections-recommended" })
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411324629&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: exactBaePromoAlumniText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInExactBaeCompanyCultureCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: exactBaeCulturePromoText(),
    rawText: exactBaeCulturePromoText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411463110&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom"
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411463110&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: exactBaeCulturePromoText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInExactHcaEmployerOverviewCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: exactHcaEmployerOverviewText(),
    rawText: exactHcaEmployerOverviewText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: exactHcaEmployerOverviewText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInExactArupEmployerOverviewCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: exactArupEmployerOverviewText(),
    rawText: exactArupEmployerOverviewText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: exactArupEmployerOverviewText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInGenericEmployerOverviewCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: genericEmployerOverviewText(),
    rawText: genericEmployerOverviewText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: genericEmployerOverviewText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInGenericCompanyPurposeCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: genericCompanyPurposeText(),
    rawText: genericCompanyPurposeText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: genericCompanyPurposeText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInGenericCompanyCultureCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: genericCompanyCultureText(),
    rawText: genericCompanyCultureText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: genericCompanyCultureText()
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertLinkedInUnknownIdentityStrongRoleSpecCurrentJobRejected() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: strongUnknownIdentityRoleSpecText(),
    rawText: strongUnknownIdentityRoleSpecText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorEvidence()
  }, { backendUrl: "https://rolesift.com" }, "quick"), /LinkedIn 'About the job' section/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorPayloadEvidence(),
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: strongUnknownIdentityRoleSpecText()
  }, "NO_JOB_TEXT", 400, "missing_active_job_identity");
}

function assertLinkedInSafeLegacyFallbackDisabledForAutoCurrentJob() {
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Unknown role",
    company: "Unknown company",
    description: strongUnknownIdentityRoleSpecText(),
    rawText: strongUnknownIdentityRoleSpecText(),
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "safe_legacy_fallback",
    fallbackExtractorUsed: true,
    fallbackSourceType: "bounded-active-detail-text"
  }, { backendUrl: "https://rolesift.com" }, "quick"), /capture enough of the job description/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "safe_legacy_fallback",
    jobMetadata: {
      selectedExtractionPath: "safe_legacy_fallback",
      fallbackExtractorUsed: true
    },
    job_title: "Unknown role",
    company: "Unknown company",
    job_text: strongUnknownIdentityRoleSpecText()
  }, "NO_JOB_TEXT", 400, "legacy_fallback_disabled");
}

function assertLinkedInRecommendedCardCurrentJobRejected() {
  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/search/?currentJobId=4413906714",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_title: "",
    company: "",
    job_text: [
      "Recommended jobs",
      "People also viewed",
      "Graduate Business Analyst",
      "Mercer",
      "London Viewed Promoted Easy Apply",
      "Associate, Client Service",
      "Guidepoint London",
      "London Viewed Promoted Easy Apply",
      "Similar jobs",
      "Sales Trainee, Intern",
      "Tencent Cloud",
      "London Promoted Easy Apply"
    ].join("\n")
  }, "NO_JOB_TEXT", 400, "company_promo_or_recommended_content");
}

function assertReadableLinkedInMissingIdentityCurrentJobRejected() {
  const client = loadApiClient();
  const description = validLinkedInJobText();
  assert.throws(() => client.buildAnalysisPayload({
    title: "",
    company: "",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/view/4410613930",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorEvidence()
  }, { backendUrl: "https://rolesift.com" }, "quick"), /LinkedIn 'About the job' section/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/4410613930",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorPayloadEvidence(),
    job_title: "",
    company: "",
    job_text: description
  }, "NO_JOB_TEXT", 400, "missing_active_job_identity");
}

function assertValidLinkedInOpportunitySentenceAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/4413906714",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorPayloadEvidence(),
    job_title: "Graduate Operations Analyst",
    company: "Example Analytics",
    job_text: [
      "About the job",
      "This is an opportunity to support a growing operations team while learning how client reporting, process improvement, and data quality work in practice.",
      "Responsibilities include preparing weekly dashboards, coordinating stakeholder updates, documenting process changes, and checking data accuracy.",
      "Requirements include Excel, clear written communication, attention to detail, and comfort working with deadlines.",
      "Qualifications include a graduate degree or internship experience in operations, analytics, consulting, or a related business function.",
      "Employment type: Full-time",
      "Seniority level: Entry level"
    ].join("\n\n")
  });
  assert.equal(input.jobMetadata.title, "Graduate Operations Analyst");
  assert.equal(input.jobMetadata.company, "Example Analytics");
}

function assertReadableLinkedInCurrentJobWithoutHeadingsAccepted() {
  const description = readableLinkedInCurrentJobWithoutHeadingsText();
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    title: "Client Operations Associate",
    company: "Example Advisory",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorEvidence({ routeType: "jobs-collections-recommended" })
  }, {
    backendUrl: "https://rolesift.com",
    jobFitProfile: { summary: "Operations graduate with client support experience." }
  }, "quick");
  assert.equal(payload.job_text, description);

  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorPayloadEvidence({ route_type: "jobs-collections-recommended" }),
    job_title: "Client Operations Associate",
    company: "Example Advisory",
    job_text: description
  });
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.title, "Client Operations Associate");
}

function assertLinkedInActiveDetailPanelPayloadAccepted() {
  const description = linkedInActiveDetailPanelText();
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    title: "Customer Success Associate",
    company: "Decagon",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/search/?currentJobId=4410613930",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    ...linkedInAboutAnchorEvidence({
      selectedExtractionPath: "linkedin_active_detail_panel",
      aboutTheJobFound: false,
      routeType: "jobs-search",
      isDirectJobView: false,
      isCollectionOrSearchRoute: true,
      activeContainerType: "collection_right_detail_column",
      roleSpecSignalScore: 7
    })
  }, { backendUrl: "https://rolesift.com" }, "quick");
  assert.equal(payload.selected_extraction_path, "linkedin_active_detail_panel");
  assert.equal(payload.about_the_job_found, false);

  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/search/?currentJobId=4410613930",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    ...linkedInAboutAnchorPayloadEvidence({
      selected_extraction_path: "linkedin_active_detail_panel",
      about_the_job_found: false,
      route_type: "jobs-search",
      is_collection_or_search_route: true,
      active_container_type: "collection_right_detail_column",
      role_spec_signal_score: 7
    }),
    job_title: "Customer Success Associate",
    company: "Decagon",
    job_text: description
  });
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.title, "Customer Success Associate");
}

function assertLinkedInPublicGuestDirectJobPayloadAccepted() {
  const description = linkedInPublicGuestDirectText();
  const sourceUrl = "https://www.linkedin.com/jobs/view/4398370231/";
  const evidence = {
    selectedExtractionPath: "linkedin_active_detail_panel",
    aboutTheJobFound: false,
    aboutAnchorSearchAttempted: false,
    routeType: "direct_job",
    currentJobIdFromUrl: "4398370231",
    directJobUrl: sourceUrl,
    isDirectJobView: true,
    isCollectionOrSearchRoute: false,
    activeContainerType: "direct_job_main_container",
    publicGuestDirectJobEvidence: true,
    activePanelFound: true,
    activeColumnFound: true,
    roleSpecSignalScore: 1,
    roleSpecSignals: ["job-function"],
    employerOverviewScore: 0
  };
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    title: "Software Developer",
    company: "Example Consulting Inc.",
    location: "Albany, NY",
    description,
    rawText: description,
    sourceUrl,
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    scanInputMode: "auto_current_job",
    fallbackExtractorUsed: false,
    broadDomFallbackUsed: false,
    ...evidence
  }, { backendUrl: "https://rolesift.com" }, "quick");
  assert.equal(payload.public_guest_direct_job_evidence, true);
  assert.equal(payload.jobMetadata.publicGuestDirectJobEvidence, true);

  const input = validateAnalysisPayload(payload);
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.title, "Software Developer");
  assert.equal(input.jobMetadata.company, "Example Consulting Inc.");
  assert.equal(input.jobMetadata.publicGuestDirectJobEvidence, true);

  const spoofedSearchEvidence = {
    ...evidence,
    routeType: "jobs-search",
    currentJobIdFromUrl: "",
    directJobUrl: "",
    isDirectJobView: false,
    isCollectionOrSearchRoute: true
  };
  assert.throws(() => client.buildAnalysisPayload({
    title: "Software Developer",
    company: "Example Consulting Inc.",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/search/?currentJobId=4398370231",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    scanInputMode: "auto_current_job",
    ...spoofedSearchEvidence
  }, { backendUrl: "https://rolesift.com" }, "quick"), /Could not confidently detect|capture enough/);

  assertRejectsPayloadWithReason({
    ...payload,
    source_url: "https://www.linkedin.com/jobs/search/?currentJobId=4398370231",
    route_type: "jobs-search",
    current_job_id_from_url: "",
    direct_job_url: "",
    is_direct_job_view: false,
    is_collection_or_search_route: true,
    jobMetadata: {
      ...payload.jobMetadata,
      sourceUrl: "https://www.linkedin.com/jobs/search/?currentJobId=4398370231",
      routeType: "jobs-search",
      currentJobIdFromUrl: "",
      directJobUrl: "",
      isDirectJobView: false,
      isCollectionOrSearchRoute: true
    }
  }, "NO_JOB_TEXT", 400, "linkedin_about_job_anchor_missing");
}

function assertLinkedInSparsePublicGuestDirectJobPayloadAccepted() {
  const description = [
    "Aliquam tempus arcu dictum, pulvinar elit eu, auctor erat. In eget velit enim. Nunc auctor tortor quis urna dictum, a elementum mi congue.",
    "Etiam id auctor nunc. Integer ut erat blandit, vestibulum lectus ut, vehicula lectus. Morbi tincidunt sollicitudin erat sed adipiscing.",
    "Pellentesque et sapien interdum, fringilla nunc congue, facilisis nisl. Etiam id auctor nunc. Morbi tincidunt sollicitudin.",
    "Pellentesque et sapien interdum. Apply now!"
  ].join("\n\n");
  const sourceUrl = "https://www.linkedin.com/jobs/view/4438360217/";
  const evidence = {
    selectedExtractionPath: "linkedin_active_detail_panel",
    aboutTheJobFound: false,
    routeType: "direct_job",
    currentJobIdFromUrl: "4438360217",
    directJobUrl: sourceUrl,
    isDirectJobView: true,
    isCollectionOrSearchRoute: false,
    activeContainerType: "direct_job_main_container",
    publicGuestDirectJobEvidence: true,
    activePanelFound: true,
    activeColumnFound: true,
    roleSpecSignalScore: 0
  };
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    title: "Junior Backend Developer",
    company: "MJKD and Associates (MJKDA)",
    description,
    rawText: description,
    sourceUrl,
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    ...evidence
  }, { backendUrl: "https://rolesift.com" }, "quick");
  assert.equal(payload.job_text.length >= 400 && payload.job_text.length < 500, true);
  const input = validateAnalysisPayload({
    ...payload,
    scan_type: "quick"
  });
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.publicGuestDirectJobEvidence, true);
}

function assertLinkedInWeakActiveDetailPanelPayloadRejected() {
  const weakText = repeated("Company overview. We value teamwork and innovation.", 20);
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Customer Success Associate",
    company: "Decagon",
    description: weakText,
    rawText: weakText,
    sourceUrl: "https://www.linkedin.com/jobs/search/?currentJobId=4410613930",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    ...linkedInAboutAnchorEvidence({
      selectedExtractionPath: "linkedin_active_detail_panel",
      aboutTheJobFound: false,
      routeType: "jobs-search",
      isCollectionOrSearchRoute: true,
      activeContainerType: "collection_right_detail_column",
      roleSpecSignalScore: 1
    })
  }, { backendUrl: "https://rolesift.com" }, "quick"), /Could not confidently detect|capture enough/);
}

function assertLinkedInSpoofMissingActivePanelRejected() {
  const description = validLinkedInJobText();
  const client = loadApiClient();
  assert.throws(() => client.buildAnalysisPayload({
    title: "Client Operations Associate",
    company: "Example Advisory",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    selectedExtractionPath: "linkedin_about_the_job_anchor",
    aboutTheJobFound: false,
    activePanelFound: false,
    activeColumnFound: false,
    roleSpecSignalScore: 8
  }, { backendUrl: "https://rolesift.com" }, "quick"), /LinkedIn 'About the job' section/);

  assertRejectsPayloadWithReason({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "linkedin_about_the_job_anchor",
    about_the_job_found: false,
    active_panel_found: false,
    active_column_found: false,
    job_title: "Client Operations Associate",
    company: "Example Advisory",
    job_text: description
  }, "NO_JOB_TEXT", 400, "linkedin_active_panel_missing");
}

function assertValidLinkedInDirectJobViewPayloadAccepted() {
  const description = validLinkedInJobText();
  const client = loadApiClient();
  const payload = client.buildAnalysisPayload({
    title: "Client Operations Associate",
    company: "Example Advisory",
    location: "London, England, United Kingdom",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/view/4410613930/",
    sourceMode: "user_initiated_expanded_current_job_scan",
    restrictedSource: true,
    descriptionState: "expanded_likely",
    scanQuality: "expanded_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    provider: "linkedin",
    ...linkedInAboutAnchorEvidence({
      selectedExtractionPath: "linkedin_about_anchor_bounded",
      extractionMode: "linkedin_about_anchor_bounded",
      routeType: "direct_job",
      isDirectJobView: true,
      isCollectionOrSearchRoute: false,
      directJobLayoutMode: "direct_job_about_anchor",
      activeContainerType: "direct_job_main_bounded_from_anchor",
      rightColumnRequired: false,
      rightColumnSkippedReason: "direct_job_anchor_first",
      aboutTheJobSearchScope: "about_job_bounded_parent",
      aboutAnchorSearchAttempted: true,
      aboutTheJobAnchorPath: "main#workspace section#job-details h2",
      aboutTheJobAnchorPreview: "About the job",
      aboutTheJobAnchorVisibility: "visible",
      aboutAnchorOnlyNodeTextLength: 13,
      aboutTheJobSelectedParentPath: "main#workspace section#job-details",
      aboutTheJobSelectedParentTextLength: 1400,
      aboutTheJobContainerPath: "main#workspace section#job-details",
      aboutTheJobContainerTag: "section",
      aboutTheJobContainerTextLength: 1400,
      extractedAboutJobLength: description.length,
      currentJobIdFromUrl: "4410613930"
    })
  }, {
    backendUrl: "https://rolesift.com",
    jobFitProfile: { summary: "Operations graduate with client support experience." }
  }, "quick");
  assert.equal(payload.jobMetadata.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(payload.jobMetadata.extractionMode, "linkedin_about_anchor_bounded");
  assert.equal(payload.jobMetadata.activeContainerType, "direct_job_main_bounded_from_anchor");
  assert.equal(payload.jobMetadata.aboutAnchorSearchAttempted, true);
  assert.equal(payload.jobMetadata.aboutAnchorOnlyNodeTextLength, 13);
  assert.equal(payload.jobMetadata.aboutTheJobSelectedParentTextLength, 1400);
  const input = validateAnalysisPayload(payload);
  assert.equal(input.jobDescription, description);
  assert.equal(input.jobMetadata.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(input.jobMetadata.extractionMode, "linkedin_about_anchor_bounded");
  assert.equal(input.jobMetadata.activeContainerType, "direct_job_main_bounded_from_anchor");
}

function assertLinkedInDirectJobViewListSpoofRejected() {
  const spoofText = [
    "About the job",
    "More jobs like this",
    "Graduate Analyst",
    "Example Employer",
    "London, England, United Kingdom",
    "Viewed Promoted Easy Apply",
    "Similar jobs",
    "Sales Development Representative",
    "Another Employer",
    "London, United Kingdom",
    "Viewed Promoted Easy Apply",
    repeated("Recommended jobs\nAnalyst\nCompany\nViewed Promoted Easy Apply", 8)
  ].join("\n");
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/4410613930/",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    selected_extraction_path: "linkedin_about_anchor_bounded",
    extraction_mode: "linkedin_about_anchor_bounded",
    about_the_job_found: true,
    active_panel_found: true,
    active_column_found: true,
    route_type: "jobs-view",
    is_direct_job_view: true,
    direct_job_layout_mode: "direct_job_about_anchor",
    active_container_type: "direct_job_main_bounded_from_anchor",
    right_column_required: false,
    right_column_skipped_reason: "direct_job_anchor_first",
    about_the_job_search_scope: "about_job_bounded_parent",
    about_anchor_search_attempted: true,
    about_anchor_only_node_text_length: 13,
    about_the_job_selected_parent_path: "main#workspace section#job-details",
    about_the_job_selected_parent_text_length: 1400,
    about_the_job_anchor_visibility: "visible",
    role_spec_signal_score: 8,
    job_title: "Client Operations Associate",
    company: "Example Advisory",
    job_text: spoofText
  }, "JOB_LISTING_PAGE", 400);
}

function assertLegacyRestrictedSourceWithoutModeRejected() {
  assertRejectsPayload({
    scan_type: "quick",
    source_url: "https://www.linkedin.com/jobs/view/123",
    job_text: validJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertRawJobTextIsNotPersisted() {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  const storeStart = source.indexOf("async function storeScanResult");
  assert.notEqual(storeStart, -1, "storeScanResult should exist");
  const storeEnd = source.indexOf("async function saveScanHistory", storeStart);
  assert.notEqual(storeEnd, -1, "storeScanResult source slice should be bounded");
  const storeSource = source.slice(storeStart, storeEnd);
  assert.match(storeSource, /job_description_hash:/, "scan history should keep a job text hash for cache matching");
  [
    "job_text:",
    "jobDescription:",
    "job_description:",
    "descriptionText:",
    "rawText:",
    "rawExtractedText:",
    "page_html:",
    "html:"
  ].forEach((field) => {
    assert.equal(storeSource.includes(field), false, `scan history must not persist raw field ${field}`);
  });
}

function assertScanEventsKeepOnlySafeMetadata() {
  const payload = buildScanEventPayload({
    userId: "00000000-0000-4000-8000-000000000001",
    scanId: "00000000-0000-4000-8000-000000000002",
    requestId: "scan_request_safe",
    eventType: "payload_validated",
    provider: "openai",
    sourceDomain: "https://www.linkedin.com/jobs/view/123",
    scanType: "full_cv",
    metadata: {
      jobChars: 1234,
      cvChars: 0,
      sourceMode: "manual_paste",
      model: "gpt-smoke",
      statusCode: 200,
      jobText: "RAW JOB DESCRIPTION MUST NOT PERSIST",
      cvText: "RAW CV MUST NOT PERSIST",
      profileJson: { name: "Private Person" },
      prompt: "MODEL PROMPT MUST NOT PERSIST",
      response: "MODEL RESPONSE MUST NOT PERSIST",
      sourceUrl: "https://www.linkedin.com/jobs/view/123"
    }
  });
  assert.equal(payload.event_type, "payload_validated");
  assert.equal(payload.scan_level, "full");
  assert.equal(payload.source_domain, "www.linkedin.com");
  assert.deepEqual(Object.keys(payload.metadata).sort(), ["cvChars", "jobChars", "model", "sourceMode", "statusCode"]);
  const serialized = JSON.stringify(payload);
  assert.doesNotMatch(serialized, /RAW JOB DESCRIPTION|RAW CV|MODEL PROMPT|MODEL RESPONSE|Private Person|sourceUrl/);
}

function assertPromptUsesValidatedJobDescription() {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  assert.match(source, /function preparePromptInput\(input\)[\s\S]*invalidJobDescriptionReason\(promptInput\.jobDescription,\s*promptInput\)/, "prompt preflight should re-check the budgeted job description");
  assert.match(source, /const preparedPromptInput = timedSyncStage\(timing, "promptPreflightMs"[\s\S]*const allowance =/, "prompt preflight should run before credit allowance and reservation");
  assert.match(source, /function buildProviderPrompt\(input, preparedPromptInput[\s\S]*preparedPromptInput \|\| preparePromptInput\(input\)/, "final prompt build should consume or defensively rebuild preflight input");
  assert.match(source, /jobDescription:\s*promptInput\.jobDescription/, "model prompt should use the canonical validated jobDescription field");
  assert.doesNotMatch(source, /jobDescription:\s*['"`]Job posting details were not visible/, "prompt must not insert a placeholder as jobDescription");
  assert.match(source, /debugScanPayloadStage\("final-model-input"/, "backend should expose development-only final model input diagnostics");
  assert.match(source, /debugScanPayloadStage\("saved-scan-history"/, "backend should expose development-only scan-history diagnostics");
}

function assertBackendDebugRoundTripIsGated() {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  const clientSource = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "apiClient.js"), "utf8");
  assert.match(clientSource, /"X-RoleSift-Debug-Scanner": "1"/, "frontend should send an explicit scanner debug header only in debug mode");
  assert.match(source, /function shouldIncludeScannerDebug\(req\)[\s\S]*NODE_ENV === "production"[\s\S]*x-rolesift-debug-scanner/, "backend scanner debug must be explicit and disabled in production");
  assert.match(source, /debugScanner: scannerDebug/, "backend responses should include scanner debug only through the gated debug payload");
  assert.match(source, /recordScannerDebugStage\(req, timing, "backend"/, "backend should record received payload diagnostics");
  assert.match(source, /recordScannerDebugStage\(\{ headers: \{ "x-rolesift-debug-scanner": input\.debugScanner/, "model stage should only record when the explicit debug flag reached validation");
  assert.match(source, /scanHistorySaveSucceeded:\s*Boolean\(storedScan\?\.id\)/, "backend scanner debug should state whether scan history save succeeded");
  assert.match(source, /rawJobDescriptionPersisted:\s*false/, "persistence diagnostics should state raw job text is not stored");
}

function assertScannerDebugCorsPreflightAllowsHeader() {
  const { setCorsHeaders } = require("../api/analyze-job");
  const headers = new Map();
  setCorsHeaders({ headers: { origin: "" } }, {
    setHeader(name, value) {
      headers.set(String(name).toLowerCase(), String(value));
    }
  });
  assert.match(headers.get("access-control-allow-headers") || "", /(?:^|,\s*)X-RoleSift-Debug-Scanner(?:,|$)/i, "scanner-debug requests must pass CORS preflight");
}

async function assertImmediateTransportFailureIsNotPending() {
  let fetchCalls = 0;
  const client = loadApiClient({
    fetch: async () => {
      fetchCalls += 1;
      throw new TypeError("Failed to fetch");
    }
  });
  const description = validJobText();
  await assert.rejects(
    () => client.analyzeJob({
      title: "Graduate Product Analyst",
      company: "Example Analytics",
      description,
      rawText: description,
      sourceUrl: "https://example.com/jobs/graduate-product-analyst",
      sourceMode: "manual_paste",
      scanInputMode: "manual_paste",
      descriptionState: "manual_paste",
      scanQuality: "manual_paste",
      extractionMethod: "manual_paste",
      provider: "manual_paste"
    }, { backendUrl: "https://rolesift.example" }, "quick", "test-token", "transport-failure"),
    (error) => {
      assert.equal(error.code, "SCAN_TRANSPORT_FAILED");
      assert.equal(error.details?.settlement_state, "not_started");
      assert.equal(error.details?.reconciliation_required, false);
      return true;
    }
  );
  assert.equal(fetchCalls, 1, "a response-less fetch/CORS failure must not retry the POST or claim pending work");
}

function assertLinkedInValidationRunsBeforeCreditReservation() {
  const source = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  const validationIndex = source.indexOf("validateAnalysisPayload(payload)");
  const creditIndex = source.indexOf("reserveScanCredits(user.id");
  assert.notEqual(source.indexOf("invalidLinkedInCurrentJobPayloadReason"), -1, "backend should validate LinkedIn current-job contamination");
  assert.notEqual(validationIndex, -1, "backend should validate payloads before running scans");
  assert.notEqual(creditIndex, -1, "backend should reserve credits only after validation");
  assert.equal(validationIndex < creditIndex, true, "payload validation should run before credit reservation");
}

function assertExtensionUsesBackendOnlyPersonalizedResultCache() {
  const backgroundSource = fs.readFileSync(path.join(__dirname, "..", "src", "background", "index.js"), "utf8");
  const popupSource = fs.readFileSync(path.join(__dirname, "..", "src", "popup", "popup.js"), "utf8");
  assert.doesNotMatch(backgroundSource, /cached\.result|\[STORAGE_KEYS\.cache\]:\s*nextCache|isRecentCachedScan/, "extension must not reuse or persist personalized scan results locally");
  assert.match(backgroundSource, /clearScannerLocalResultCache\(\)\.catch/, "background startup should purge legacy scanner result caches");
  assert.match(backgroundSource, /Auth\.getAccessToken[\s\S]*validateLiveScanContext[\s\S]*ApiClient\.analyzeJob/, "backend scans should authenticate and validate immutable context before API submission");
  assert.match(backgroundSource, /const scanContext = ScanContext\.create[\s\S]*scanJob\([\s\S]{0,500}scanContext/, "background scan messages should carry immutable scan context alongside the payload");
  assert.match(backgroundSource, /reconcilingPendingScan\?\.scanContext[\s\S]*reconcilePending: Boolean\(reconcilingPendingScan\)/, "same-ID pending recovery must use the background-owned immutable context snapshot");
  assert.match(backgroundSource, /function looksLikeReadableCurrentJobScanText/, "background validation should recognise readable current-job detail text before blocking weak heading structure");
  assert.match(backgroundSource, /invalidScanJobDescriptionReason[\s\S]*looksLikeReadableCurrentJobScanText/, "background validation should use readable current-job detection");
  assert.match(backgroundSource, /invalidLinkedInCurrentJobPayloadReason/, "background validation should reject contaminated LinkedIn current-job payloads before backend calls");
  assert.match(backgroundSource, /company_promo_or_recommended_content/, "background diagnostics should expose the LinkedIn promo/recommended-content rejection reason");
  assert.match(popupSource, /\["Backend call",\s*boolDebug\(background\.backendCallAttempted\)\]/, "sidebar debug panel should show whether backend was actually called");
  assert.match(popupSource, /if \(!response\?\.ok\)[\s\S]*recordResponseScannerDebug\(response\)/, "current-job failures should preserve background scanner debug details instead of replacing them with zeros");
}

function assertBadBackendCachedScanCanBeBypassed() {
  const client = loadApiClient();
  const description = validLinkedInJobText();
  const payload = client.buildAnalysisPayload({
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    description,
    rawText: description,
    sourceUrl: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste",
    restrictedSource: true,
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    cacheBypass: true,
    cacheBypassReason: "cached_missing_job_details"
  }, { backendUrl: "https://rolesift.com" }, "quick", "cache-bypass-test");
  assert.equal(payload.cache_bypass, true);
  assert.equal(validateAnalysisPayload(payload).cacheBypass, true);

  const backgroundSource = fs.readFileSync(path.join(__dirname, "..", "src", "background", "index.js"), "utf8");
  const backendSource = fs.readFileSync(path.join(__dirname, "..", "api", "analyze-job.js"), "utf8");
  const popupSource = fs.readFileSync(path.join(__dirname, "..", "src", "popup", "popup.js"), "utf8");
  assert.match(backgroundSource, /firstMeta\.cached && cachedScanLooksLikeMissingJobDetails\(firstResult\)[\s\S]*cacheBypass:\s*true/, "extension should retry once with backend cache bypass when a cached result is visibly missing job details");
  assert.match(backgroundSource, /CACHED_SCAN_STALE_JOB_TEXT/, "extension should block stale cached missing-detail scans if the backend cannot refresh them");
  assert.match(backendSource, /if \(input\.cacheBypass\)[\s\S]*cacheBypass:\s*true[\s\S]*else \{[\s\S]*findCachedScanResult/, "backend should skip scan-result cache lookup when cache_bypass is explicit");
  assert.match(popupSource, /\["Backend cache",\s*boolDebug\(background\.backendCacheHit\)\]/, "debug panel should expose backend cache hits");
  assert.match(popupSource, /\["Retry bypass",\s*boolDebug\(background\.cacheBypassRetried\)\]/, "debug panel should expose cache-bypass retries");
  assert.match(popupSource, /\["Backend debug",\s*boolDebug\(background\.backendDebugReturned \|\| backend\.routeHit\)\]/, "debug panel should show when backend debug was unavailable rather than implying zero backend text");
}

function assertValidJobAccepted() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: [
      "Graduate Product Analyst",
      "Company: Example Analytics",
      "Location: Manchester, hybrid",
      "About the role",
      "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
      "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
      "Requirements include analytical thinking, clear written communication, Excel, and willingness to learn SQL.",
      "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
      "Apply by 30 June 2026."
    ].join("\n")
  });
  assert.equal(input.scanType, "quick");
  assert.match(input.jobDescription, /Graduate Product Analyst/);
}

function assertTooShortRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: "Apply now"
  }, "NO_JOB_TEXT", 400);
}

function assertAutoCurrentJobTooShortRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "user_initiated_expanded_current_job_scan",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "expanded_likely",
    scan_quality: "expanded_current_job",
    extraction_method: "user_initiated_expanded_dom",
    job_text: partialCurrentJobText()
  }, "DIRECT_SCAN_SOURCE_NOT_APPROVED", 400);
}

function assertPlaceholderRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    source_url: "https://www.linkedin.com/jobs/view/123",
    description_state: "manual_paste",
    scan_quality: "manual_paste",
    extraction_method: "manual_paste",
    job_text: [
      "Job posting details were not visible.",
      "No job description found.",
      repeated("Open the full job description before scanning.", 20)
    ].join("\n")
  }, "NO_JOB_TEXT", 400);
}

function assertNonJobRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: [
      "About Example",
      repeated("We build useful software and publish company updates for customers around the world.", 10)
    ].join("\n")
  }, "JOB_TEXT_INVALID", 400);
}

function assertListingRejectedBeforeModel() {
  const listings = Array.from({ length: 12 }, (_, index) => [
    `Graduate Analyst ${index + 1}`,
    "London",
    "Apply"
  ].join("\n")).join("\n");
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: [
      "124 jobs found",
      listings
    ].join("\n")
  }, "JOB_LISTING_PAGE", 400);
}

function assertFieldNameMismatchNormalisesToCanonicalDescription() {
  const input = validateAnalysisPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    source_url: "https://careers.example.com/jobs/graduate-analyst",
    extractedText: validJobText(),
    job_text: "Apply now"
  });
  assert.equal(input.jobDescription, validJobText());
}

function assertLongPayloadRejectedBeforeModel() {
  assertRejectsPayload({
    scan_type: "quick",
    source_mode: "manual_paste",
    scan_input_mode: "manual_paste",
    job_text: [
      "Graduate Analyst",
      "Responsibilities include analysis and reporting.",
      "Requirements include communication and Excel.",
      repeated("A", 31_000)
    ].join("\n")
  }, "", 413);
}

function assertRejectsPayload(payload, code, statusCode) {
  try {
    validateAnalysisPayload(payload);
  } catch (error) {
    assert.equal(error.statusCode, statusCode);
    if (code) assert.equal(error.code, code);
    return;
  }
  throw new Error(`Expected payload to be rejected with ${code || statusCode}`);
}

function assertRejectsPayloadWithReason(payload, code, statusCode, validationReason) {
  try {
    validateAnalysisPayload(payload);
  } catch (error) {
    assert.equal(error.statusCode, statusCode);
    assert.equal(error.code, code);
    assert.equal(error.validationReason, validationReason);
    assert.equal(error.linkedInExtractionRejectedReason, validationReason);
    assert.equal(Array.isArray(error.linkedInContaminationReasons), true);
    if (!/^linkedin_(?:about_job_anchor_missing|active_panel_missing|open_direct_job_required)$/i.test(validationReason)) {
      assert.equal(error.linkedInContaminationReasons.length > 0, true);
    }
    return;
  }
  throw new Error(`Expected payload to be rejected with ${validationReason}`);
}

function repeated(value, count) {
  return Array.from({ length: count }, () => value).join("\n");
}

function linkedInAboutAnchorEvidence(overrides = {}) {
  return {
    selectedExtractionPath: "linkedin_about_the_job_anchor",
    aboutTheJobFound: true,
    broadDomFallbackUsed: false,
    fallbackExtractorUsed: false,
    scanInputMode: "auto_current_job",
    activePanelFound: true,
    activeColumnFound: true,
    routeType: "jobs-view",
    roleSpecSignalScore: 6,
    roleSpecSignals: ["responsibilities", "requirements"],
    employerOverviewScore: 0,
    ...overrides
  };
}

function linkedInAboutAnchorPayloadEvidence(overrides = {}) {
  return {
    selected_extraction_path: "linkedin_about_the_job_anchor",
    about_the_job_found: true,
    broad_dom_fallback_used: false,
    fallback_extractor_used: false,
    scan_input_mode: "auto_current_job",
    active_panel_found: true,
    active_column_found: true,
    role_spec_signal_score: 6,
    employer_overview_score: 0,
    ...overrides
  };
}

function loadApiClient(options = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "apiClient.js"), "utf8");
  const context = {
    console,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    AbortController,
    setTimeout,
    clearTimeout,
    window: {
      RoleSiftShared: Shared,
      RoleSiftDomainPolicy: DomainPolicy,
      RoleSiftJobMetadata: Metadata,
      RoleSiftScanContext: ScanContext,
      RoleSiftBuildInfo: {
        packageName: "rolesift-extension",
        packageVersion: "0.1.15",
        buildName: "test",
        buildId: "test-build",
        popupBundleVersion: "popup-debug-v20"
      },
      localStorage: { getItem: (key) => options.debug && key === "rolesift_debug_scanner" ? "1" : "" }
    },
    self: {}
  };
  context.globalThis = context.window;
  vm.runInNewContext(source, context, { filename: "src/lib/apiClient.js" });
  return context.window.RoleSiftApiClient;
}

function validJobText() {
  return [
    "Graduate Product Analyst",
    "Company: Example Analytics",
    "Location: Manchester, hybrid",
    "About the role",
    "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
    "Requirements include analytical thinking, clear written communication, Excel, and willingness to learn SQL.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
    "Apply by 30 June 2026."
  ].join("\n");
}

function validConvertedManualPasteText() {
  return [
    "Associate GTM Engineer, Sales Development Representative London Area, United Kingdom · 1 week ago · Over 100 applicants",
    "Converted",
    "About the role",
    "Converted is hiring an Associate GTM Engineer, Sales Development Representative to support outbound sales development, customer research, and go-to-market experiments for a growing software team.",
    "You will research target accounts, identify relevant contacts, prepare outreach sequences, qualify inbound and outbound opportunities, and work closely with account executives on pipeline creation.",
    "Responsibilities include writing personalised emails, maintaining CRM records, booking discovery calls, documenting customer pain points, and reporting weekly progress to the commercial team.",
    "You will collaborate with product and marketing colleagues to understand buyer personas, improve messaging, test new segments, and share feedback from prospects.",
    "Requirements include strong written communication, curiosity about software, confidence speaking with customers, attention to detail, and the ability to manage a structured prospecting workflow.",
    "Experience with HubSpot, Salesforce, Apollo, LinkedIn Sales Navigator, spreadsheets, or sales automation tools is helpful, but a strong learning mindset is more important.",
    "The role is full-time and hybrid in London, with structured onboarding, coaching from senior GTM leaders, clear progression into sales or revenue operations, and a competitive package.",
    repeated("The successful candidate will manage outreach tasks, qualify customer needs, coordinate follow-up actions, maintain accurate CRM notes, and use feedback to improve the sales development process.", 10)
  ].join("\n\n");
}

function manualPasteMultipleListingsText() {
  return [
    "Top job picks for you",
    "436 results",
    "Associate GTM Engineer",
    "Converted",
    "London Area, United Kingdom",
    "Viewed Promoted Easy Apply",
    "Sales Development Representative",
    "Example SaaS",
    "London, England, United Kingdom",
    "Viewed Promoted Easy Apply",
    "Graduate Business Analyst",
    "Example Analytics",
    "Manchester, United Kingdom",
    "Viewed Promoted Easy Apply",
    "Client Service Associate",
    "Guidepoint",
    "London, England, United Kingdom",
    "Viewed Promoted Easy Apply",
    "Recommended jobs",
    "People also viewed"
  ].join("\n");
}

function validLinkedInJobText() {
  return [
    "About the job",
    "About Decagon",
    "Decagon is building customer support technology for modern enterprises and works with fast-growing teams that need clear, reliable product support.",
    "As a Sales Development Representative, you will research target accounts, contact potential customers, qualify opportunities, and work closely with account executives.",
    "Responsibilities include outbound prospecting, writing thoughtful emails, booking meetings, learning the product story, and updating customer relationship records accurately.",
    "Requirements include strong communication, curiosity, resilience, organisation, and an interest in software, artificial intelligence, and customer operations.",
    "Benefits include structured onboarding, coaching from senior sales leaders, progression opportunities, hybrid working, and a collaborative team environment."
  ].join("\n\n");
}

function readableLinkedInCurrentJobWithoutHeadingsText() {
  return [
    "About the job",
    "You will support daily client operations and research customer questions across several live workflows.",
    "The work involves preparing notes, tracking follow-up actions, improving internal documents, and communicating progress clearly to colleagues.",
    "You will manage small pieces of work from request through completion, keep records accurate, and help identify where processes can be clearer.",
    "This suits someone organised, curious, comfortable with ambiguity, and willing to learn how advisory projects move from initial question to useful output.",
    "The hiring manager is looking for careful judgement, written clarity, good spreadsheet habits, and the confidence to ask sensible questions when priorities change.",
    "Over time the person will support more complex research requests, prepare client-ready summaries, and coordinate handovers between analysts and senior stakeholders."
  ].join("\n\n");
}

function linkedInActiveDetailPanelText() {
  return [
    "Responsibilities",
    "You will support customers, coordinate implementation plans, communicate product updates, and work with engineering teams to resolve issues.",
    "Requirements",
    "The role needs strong written communication, curiosity, organisation, customer empathy, and the ability to learn technical product concepts quickly.",
    "Qualifications",
    "Graduate candidates with internship, support, operations, or sales experience are welcome. Benefits include coaching, hybrid working, and progression.",
    "You will manage customer notes, prepare internal updates, identify blockers early, and help the team deliver a consistent onboarding experience across several active accounts.",
    "The hiring manager is looking for someone who can prioritise tasks, ask clear questions, document decisions, and stay calm when implementation timelines change."
  ].join("\n\n");
}

function linkedInPublicGuestDirectText() {
  return [
    "Five years of experience developing, building, and testing Java applications using modern development environments and source control.",
    "Five years of experience working with enterprise Java frameworks, relational databases, messaging services, and application servers.",
    "The engineer will support analysis and design of multi-tiered transactional systems used by operational teams across the organisation.",
    "Experience includes diagnosing production issues, maintaining existing services, documenting technical decisions, and coordinating releases.",
    "The successful candidate will support end users, review system behaviour, write maintainable software, and communicate risks to delivery stakeholders.",
    "This is a full-time software position requiring careful testing, reliable change management, and collaboration with technical support colleagues."
  ].join("\n\n");
}

function badLinkedInCompanyPromoText() {
  return [
    "the opportunity for challenge and innovation?BAE Systems10001+ employees · London Area, United Kingdom40 company alumni work here",
    "A welcoming workplace. This is a place where inclusive culture helps people make a real difference.",
    "The company encourages people to navigate through ambiguity, support the team, and bring diverse skills, abilities, and perspectives.",
    "Recommended jobs",
    "Similar jobs",
    "People also viewed"
  ].join("\n");
}

function exactBaePromoAlumniText() {
  return [
    "BAE Systems10001+ employees · London Area, United Kingdom40 company alumni work hereA welcoming workplaceThis is a place where inclusive culture helps people make a real difference.",
    "The company encourages people to navigate through ambiguity, support a team, and bring diverse skills, abilities, and perspectives.",
    "Life at BAE Systems includes community stories, employee networks, company overview details, and general workplace values.",
    "This content describes the employer profile, not the active role responsibilities, requirements, qualifications, skills, duties, or application process.",
    "A welcoming workplace appears before any role specification and the selected text does not contain a clear job advert."
  ].join("\n\n");
}

function exactBaeCulturePromoText() {
  return [
    "A welcoming workplaceThis is a place where you\u2019ll be able to make a real difference. You\u2019ll be part of an inclusive culture that values diverse perspectives and helps colleagues feel supported.",
    "Our people share stories about belonging, curiosity, community, and making work meaningful across the organisation.",
    "Life at BAE Systems includes employee networks, community stories, social impact, volunteering, and general workplace values.",
    "This company profile copy describes the employer and culture, not the active advert.",
    "A welcoming workplace appears before any role specification and the selected text does not contain a clear job advert."
  ].join("\n\n");
}

function exactHcaEmployerOverviewText() {
  return [
    "Why choose HCA UKWe do incredible things, day in day out. At each of our world-class sites across the UK, we deliver care with compassion and attention.",
    "Our purpose, shared values, and collaborative approach guide how our people work together and support patients.",
    "Who we are is shaped by our people, our culture, and our commitment to quality across hospitals, clinics, and specialist services.",
    "This employer overview describes the organisation and its values, but it does not show the specific advert details needed for a reliable scan."
  ].join("\n\n");
}

function exactArupEmployerOverviewText() {
  return [
    "OverviewArup\u2019s purpose, shared values and collaborative approach has set us apart for over 75 years, guiding how we shape a better world.",
    "Our people work across disciplines and locations to create positive outcomes for clients, communities, and the environment.",
    "Working at Arup means joining a culture built on trust, belonging, creativity, and long-term thinking.",
    "This employer overview does not include a visible job title or the specific advert details needed for a reliable scan."
  ].join("\n\n");
}

function genericEmployerOverviewText() {
  return [
    "Why choose ExampleCorp We are a global organisation with a proud history, shared values, inclusive culture and world-class teams.",
    "Our people work together across locations to build trusted relationships and support communities with care and consistency.",
    "We believe in belonging, collaboration, and making a positive difference through the way our organisation operates every day.",
    "The page highlights employee stories, internal communities, leadership principles, and the broader workplace experience across the organisation.",
    "This section describes the employer brand and workplace, but it does not contain the active advert body."
  ].join("\n\n");
}

function genericCompanyPurposeText() {
  return [
    "Overview ExampleCorp\u2019s purpose, values and collaborative approach guide how we shape a better future for clients and communities.",
    "Our history is built on long-term thinking, creativity, and trusted relationships across many countries and business areas.",
    "The company brings together people from different backgrounds to create an inclusive workplace and positive impact.",
    "The section introduces the organisation, its heritage, its people, its leadership principles, and the communities it hopes to serve.",
    "This overview is company information, not a specific advert with tasks, criteria, working details, or application steps."
  ].join("\n\n");
}

function genericCompanyCultureText() {
  return [
    "A welcoming workplace. This is a place where you can make a difference and belong as part of an inclusive culture.",
    "Our people share ideas, support one another, and build a community that values curiosity, kindness, and long-term growth.",
    "Working at ExampleCorp means joining a broad organisation with strong values and a focus on collaboration.",
    "The page highlights employee stories, belonging groups, social impact, recognition, and the broader workplace experience across the organisation.",
    "This culture section does not show the actual job body for the selected posting."
  ].join("\n\n");
}

function strongUnknownIdentityRoleSpecText() {
  return [
    "About the job",
    "You will coordinate daily implementation tasks, update project trackers, prepare notes for stakeholders, and keep customer handovers moving.",
    "Responsibilities include checking data quality, documenting process changes, arranging follow-up actions, and escalating blockers to the team lead.",
    "Requirements include strong written communication, spreadsheet confidence, attention to detail, and experience supporting clients or internal teams.",
    "The role involves hybrid working in London, full-time hours, structured onboarding, and regular collaboration with operations and product colleagues.",
    "The successful candidate will be comfortable prioritising requests, asking clear questions, and improving repeatable workflows over time."
  ].join("\n\n");
}

function partialCurrentJobText() {
  return [
    "Role overview",
    "The Client Service team connects Guidepoint's clients with subject-matter experts so they can make better business decisions.",
    "Associates coordinate conversations, manage priorities, support research requests, and communicate updates across internal teams.",
    "This service role suits someone organised, curious, and comfortable moving quickly between client questions."
  ].join("\n");
}
