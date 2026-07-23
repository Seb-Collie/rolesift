#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const DomainPolicy = require("../src/lib/domainPolicy");
const Metadata = require("../src/lib/jobMetadata");
const Shared = require("../src/lib/shared");
const ScanContext = require("../src/lib/scanContext");

const repoRoot = path.resolve(__dirname, "..");
const sourcePath = path.join(repoRoot, "src", "content", "currentJobScan.js");
const source = fs.readFileSync(sourcePath, "utf8");
const popupJs = fs.readFileSync(path.join(repoRoot, "src", "popup", "popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(repoRoot, "src", "popup", "popup.html"), "utf8");
const hostPermissionsJs = fs.readFileSync(path.join(repoRoot, "src", "lib", "hostPermissions.js"), "utf8");
const publicManifest = JSON.parse(fs.readFileSync(path.join(repoRoot, "manifest.json"), "utf8"));
const privateManifest = JSON.parse(fs.readFileSync(path.join(repoRoot, "manifest.private-test.json"), "utf8"));

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

async function main() {
  assertNoPageAutomation();
  assertRestrictedNoiseSelectorsPresent();
  assertReadinessAndExtractionStates();
  assertLinkedInCollectionActiveDetailScans();
  assertLinkedInRouteResolverAndDirectJobRequired();
  assertRuntimeInjectionDisabled();
  assertLeastPrivilegeManifestPermissions();
  assertTargetJobsRegressionExtraction();
  assertIndeedSelectedJobPaneExtraction();
  assertIndeedSecondSelectedJobBeatsFirstListingSchema();
  assertIndeedFirstAndLaterSelectionsUseMatchingVisiblePane();
  assertUnknownCareersPageExtraction();
  assertLeverPostingPageExtraction();
  await assertNonLinkedInSpaWaitsForExpandedContent();
  await assertGenericStablePartialContentKeepsPartialQuality();
  await assertNonLinkedInReadinessTimeoutFailsSafely();
  assertReadableEmbeddedAtsJobPostingScans();
  assertUnrelatedReadableEmbeddedFramesRejected();
  assertEmbeddedAtsJobPostingOnListingPageRejected();
  assertLinkedInSelectedVisibleCardParser();
  assertLinkedInSelectedCardLocationRejectsVerificationPollution();
  assertLinkedInSelectedCardCurrentJobIdMismatch();
  assertLinkedInChildFrameDescriptionCanExtractWithTopUrl();
  assertLinkedInFrameAggregationRelaxesAboutJobChildFrame();
  assertLinkedInFrameAggregationAcceptsIdentityBoundDirectChildFrame();
  assertLinkedInFrameAggregationBlocksContaminatedAboutJobChildFrame();
  assertLinkedInFrameAggregationDoesNotBlameUnrelatedIframe();
  await assertLinkedInIframeEvidenceShowsFrameAccessMessage();
  await assertLinkedInReadinessWaitRetriesFooterOnlyPage();
  await assertLinkedInReadinessWaitTimesOutFooterOnlyPage();
  await assertLinkedInReadinessWaitCompanyPromoOnlyUnavailable();
  await assertLinkedInDirectDelayedDescriptionInsertion();
  await assertLinkedInDirectNavigationCancelsReadiness();
  assertLinkedInDirectSpaUrlCannotRelabelStaleDom();
  assertLinkedInDirectPartialIdUpdateCannotRelabelStaleDescription();
  assertLinkedInDirectMixedHeaderAndNewDescriptionFailsClosed();
  assertLinkedInDirectMinorDescriptionMutationFailsClosed();
  assertLinkedInDirectOneFieldStaleHeaderNeverSettles();
  await assertLinkedInDirectTransitionRequiresStableAtomicSnapshot();
  await assertLinkedInDirectSharedHeaderFieldTransitionsSettleSafely();
  assertLinkedInAnchorOnlyNodeWalksToBoundedParent();
  assertChristianDiorAuthenticatedDirectLayoutScans();
  assertLinkedInDirectSingleColumnMainWorkspaceScans();
  assertLinkedInAuthenticatedDirectDescriptionWithoutAboutHeadingScans();
  assertLinkedInPublicGuestDirectPageBeatsSimilarSearches();
  assertLinkedInPublicGuestShortIdentityBoundDescriptionScans();
  assertLinkedInPublicGuestSparseIdentityBoundDescriptionScans();
  assertLinkedInPublicGuestSluggedDirectPageScans();
  await assertLinkedInLiberisPublicGuestDirectPageScans();
  assertLinkedInDirectMissingAboutFailsWithoutOpenLoop();
  assertLinkedInDirectHiddenAboutAnchorIgnored();
  assertLinkedInDirectHandoffBackToListUxState();
  assertLinkedInTwoPaneRightPanelOnly();
  assertLinkedInAboutJobStopsBeforeCompanyAndRecommendedModules();
  assertLinkedInBenefitsSentenceBeginningEmployeesIsPreserved();
  assertLinkedInBroadParentNarrowsToRightPanel();
  assertLinkedInSeparateHeaderAndDescriptionContainers();
  assertLinkedInUnfamiliarAboutAnchorExtraction();
  assertLinkedInVisibleTextNodeAnchorFindsPanelMissedByCandidates();
  assertLinkedInZeroSizeAnchorParentWithVisibleTextScans();
  assertLinkedInSplitNestedAboutAnchorScans();
  assertLinkedInSearchRightPanelVisibleAnchorScansInPlace();
  assertLinkedInFooterAboutJobAnchorIgnored();
  assertLinkedInViewportProbeFindsRightPanelAnchor();
  assertLinkedInPanelBoundProseWithoutOldMeaningfulGateScans();
  assertLinkedInActivePanelResolverRejectsStrongMissingHeaderBody();
  assertLinkedInHashedVisibleDetailPanelScans();
  assertLinkedInHeaderCandidateUsesGenericSiblingBody();
  assertLinkedInHiddenStalePanelIgnored();
  assertLinkedInSimultaneousOldAndNewVisiblePanelsUseUrlIdentity();
  assertLinkedInReverseTransitionKeepsShortActivePanelAtomic();
  assertLinkedInUrlAndVisiblePanelIdConflictFailsClosed();
  assertIndeedUrlCardPaneConflictFailsClosed();
  assertIndeedUrlCannotBindIdlessStalePane();
  assertGenericUrlCannotBindSoleIdlessStalePane();
  assertLinkedInHeaderWithoutDescriptionFailsSpecifically();
  assertLinkedInDiagnosticsAvailable();
  assertRuntimeScannerDebugPanelAvailable();
  assertLinkedInClearDescriptionWithoutAboutLabel();
  assertLinkedInCurrentJobIdDoesNotSelectLeftCard();
  assertLinkedInCompanyPromoExtractionRejected();
  assertLinkedInExactBaePromoAlumniExtractionRejected();
  assertLinkedInExactBaeCompanyCultureExtractionRejected();
  assertLinkedInExactHcaEmployerOverviewExtractionRejected();
  assertLinkedInExactArupEmployerOverviewExtractionRejected();
  assertLinkedInGenericEmployerOverviewExtractionRejected();
  assertLinkedInGenericCompanyPurposeExtractionRejected();
  assertLinkedInGenericCultureSectionExtractionRejected();
  assertLinkedInUnknownIdentityStrongRoleSpecRejected();
  assertLinkedInMixedEmployerOverviewWithWeakRoleDetailsRejected();
  assertLinkedInMixedEmployerOverviewWithStrongRoleDetailsRejectedWithoutAboutAnchor();
  assertLinkedInPromoCandidateContinuationSelectsValidJobBody();
  assertLinkedInCultureCandidateContinuationSelectsValidJobBody();
  assertLinkedInEmployerOverviewCandidateContinuationSelectsValidJobBody();
  assertLinkedInOpportunitySentenceStillAccepted();
  assertLinkedInCultureMentionLaterStillAccepted();
  assertLinkedInCollapsedAndContaminatedFixtures();
  assertLinkedInLongRightPanelBelowViewport();
  assertGenericMetadataUsesSelectedJobContext();
  assertGenericSectionHeadingsDoNotBecomeMetadata();
  assertGreenhouseDocumentTitleCompanyWinsOverSectionHeading();
  assertGreenhouseVisibleGlobalHeaderLocationExtracted();
  assertMissingGenericMetadataDoesNotUseDescriptionSentence();
  assertStructuredDataActiveJobScans();
  assertWorkdayBrandIdentityBeatsOpaqueLegalEntity();
  assertSingleUrlLessStaleStructuredListingRejected();
  assertSingleUrlLessStructuredDirectPageScans();
  assertMultipleStructuredJobsSelectActiveIdentity();
  assertMultipleStructuredJobsWithoutUrlsUseActiveTitle();
  assertStructuredDataGraphAndMalformedJsonLdScans();
  assertReadableDomTextCanBeBelowViewport();
  assertPopupCopyMatchesSafeScanMode();
  assertSidePanelTabContextCanBeResolved();
  assertNotificationChromeIsNotUsedAsTitle();
  assertReadinessMessageDoesNotExtract();
  await assertAsyncMessageListenerLifecycle();
  console.log("PASS safe current-job scan checks");
}

async function assertAsyncMessageListenerLifecycle() {
  const helper = loadHelper(makeLinkedInDirectSingleColumnDocument({
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)",
    description: christianDiorDescription()
  }), "https://www.linkedin.com/jobs/view/4433337420/");
  const listener = helper.__testMessageListener;
  assert.equal(typeof listener, "function", "safe helper should expose its installed listener to the deterministic harness");
  let responseCount = 0;
  const response = await new Promise((resolve, reject) => {
    const returned = listener({
      type: "ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8",
      requestId: "extract-dior-listener-1"
    }, {}, (value) => {
      responseCount += 1;
      resolve(value);
    });
    assert.equal(returned, true, "async extraction listener must keep the Chrome message channel open");
    setTimeout(() => reject(new Error("async extraction listener did not send a terminal response")), 2500);
  });
  assert.equal(response.ok, true);
  assert.equal(response.requestId, "extract-dior-listener-1");
  assert.equal(responseCount, 1, "one extraction request must produce exactly one terminal response");
  assert.equal(response.messageLifecycle.listenerInitialized, true);
  assert.equal(response.messageLifecycle.requestReceived, true);
  assert.equal(response.messageLifecycle.responseSent, true);
  assert.equal(response.messageLifecycle.terminalResponseCount, 1);
  assert.equal(response.messageLifecycle.terminalStatus, "success");

  const readinessReturned = listener({
    type: "ROLESIFT_GET_ACTIVE_JOB_READINESS_V8",
    requestId: "closed-channel-1"
  }, {}, () => {
    throw new Error("The message port closed before a response was received.");
  });
  assert.equal(readinessReturned, true);
  const closed = helper.getLastMessageLifecycle();
  assert.equal(closed.requestId, "closed-channel-1");
  assert.equal(closed.responseSent, false);
  assert.equal(closed.terminalResponseCount, 1);
  assert.equal(closed.terminalStatus, "channel_closed");
  assert.equal(closed.errorCode, "MESSAGE_CHANNEL_CLOSED");
}

function christianDiorDescription() {
  return [
    "About the job",
    "Position",
    "Christian Dior Couture offers more than a beautiful brand to our clients: we invite them to be part of the heritage, to share the passion for luxury and to be part of the Dior family.",
    "We look for the same desire in our employees, to have a natural enthusiasm and passion about being part of the House of Dior.",
    "We are currently seeking new resourceful, passionate and driven team members to work across our boutiques from July for a full-time (40 hours per week) two months internship in Retail.",
    "You will receive coaching to develop the highest standards of customer service, product training and the opportunity to learn from our experienced teams and develop your skills in a luxury environment.",
    "Job responsibilities",
    "Build and maintain strong relationships to ensure each client receives a consistent and professional service.",
    "Display a genuine passion for luxury and interest in the retail and fashion industries.",
    "Consistently maintain high standards, a drive to succeed and show motivation to deliver personal and team goals.",
    "Use your excellent organisational skills to support the team in the operational aspects of the department.",
    "Support the team in maintaining the highest standards of Visual Merchandising, housekeeping and Christian Dior standards within the department.",
    "Requirements include clear communication, attention to detail, reliability, confidence working with clients and colleagues, and motivation to learn throughout the placement.",
    "Applications should demonstrate interest in luxury retail, customer service and the heritage of Christian Dior Couture."
  ].join("\n\n");
}

function christianDiorExtractedDescription() {
  return christianDiorDescription().split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(1).join("\n");
}

function assertChristianDiorAuthenticatedDirectLayoutScans() {
  const description = christianDiorDescription();
  const fixture = makeLinkedInDirectSingleColumnDocument({
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)",
    description: [
      description,
      "More jobs like this",
      "Regional Training Specialist | Retail, product, excellence and client service",
      "Messaging Recruiter profile Christian Dior alumni",
      "Recommended jobs",
      "Footer Accessibility Help Center Privacy & Terms"
    ].join("\n\n")
  });
  const helper = loadHelper(fixture, "https://www.linkedin.com/jobs/view/4433337420/?trackingId=acceptance");
  const route = helper.resolveLinkedInJobRoute("https://www.linkedin.com/jobs/view/4433337420/?trackingId=acceptance");
  assert.equal(route.isDirectJobView, true);
  assert.equal(route.routeType, "direct_job");
  assert.equal(route.currentJobId, "4433337420");
  assert.equal(route.directJobOpenRequired, false);

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Christian Dior direct layout should scan");
  assert.equal(extracted.job.title, "Sales Internship, London UK (Full-time, Summer Seasonal)");
  assert.equal(extracted.job.company, "Christian Dior Couture");
  assert.equal(extracted.job.location, "London, England, United Kingdom (On-site)");
  assert.equal(extracted.job.currentJobIdFromUrl, "4433337420");
  assert.equal(extracted.job.description, christianDiorExtractedDescription());
  assert.equal(extracted.job.description.length, christianDiorExtractedDescription().length);
  assert.equal(extracted.job.description.includes("Regional Training Specialist"), false);
  assert.equal(extracted.job.description.includes("Messaging Recruiter"), false);
  assert.equal(extracted.job.description.includes("Recommended jobs"), false);
  assert.equal(extracted.job.description.includes("Accessibility Help Center"), false);
  assert.equal(extracted.readiness.directJobOpenRequired, false);
  assert.equal(extracted.readiness.fallbackSecondaryAction, "");
  assert.equal(extracted.job.backendCallAttempted, false);
}

async function assertLinkedInDirectDelayedDescriptionInsertion() {
  const common = {
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)"
  };
  const pending = makeLinkedInDirectSingleColumnDocument({ ...common, description: "" });
  const ready = makeLinkedInDirectSingleColumnDocument({ ...common, description: christianDiorDescription() });
  let inserted = false;
  const delayed = {
    get title() { return inserted ? ready.title : pending.title; },
    get readyState() { return "complete"; },
    get body() { return inserted ? ready.body : pending.body; },
    querySelector(selector) { return (inserted ? ready : pending).querySelector(selector); },
    querySelectorAll(selector) { return (inserted ? ready : pending).querySelectorAll(selector); },
    createTreeWalker(...args) { return (inserted ? ready : pending).createTreeWalker(...args); }
  };
  const helper = loadHelper(delayed, "https://www.linkedin.com/jobs/view/4433337420/");
  setTimeout(() => { inserted = true; }, 40);
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({ readinessWaitMaxMs: 500, readinessWaitPollMs: 50 });
  assert.equal(extracted.ok, true, extracted.error || "delayed direct description should resolve within the readiness bound");
  assert.equal(extracted.readiness.readinessWaitAttempted, true);
  assert.equal(extracted.readiness.readinessResolved, true);
  assert.equal(extracted.readiness.readinessRetryCount >= 1, true);
  assert.equal(extracted.job.description, christianDiorExtractedDescription());
}

async function assertLinkedInDirectNavigationCancelsReadiness() {
  const pending = makeLinkedInDirectSingleColumnDocument({
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)",
    description: ""
  });
  const helper = loadHelper(pending, "https://www.linkedin.com/jobs/view/4433337420/");
  const extraction = helper.extractCurrentJobForScanWithReadinessWait({ readinessWaitMaxMs: 500, readinessWaitPollMs: 50 });
  setTimeout(() => {
    helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
    helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  }, 20);
  const result = await extraction;
  assert.equal(result.ok, false);
  assert.equal(result.code, "ACTIVE_JOB_CHANGED");
  assert.equal(result.readiness.readinessCancelledByNavigation, true);
  assert.equal(result.backendCallAttempted, false);
  assert.equal(result.creditReservationReached, false);
  assert.equal(result.directJobOpenRequired, false);
}

function assertLinkedInDirectSpaUrlCannotRelabelStaleDom() {
  const initialUrl = "https://www.linkedin.com/jobs/view/4433337420/";
  const helper = loadHelper(makeLinkedInDirectSingleColumnDocument({
    title: "Sales Internship, London UK (Full-time, Summer Seasonal)",
    company: "Christian Dior Couture",
    location: "London, England, United Kingdom (On-site)",
    description: christianDiorDescription()
  }), initialUrl);
  const initial = helper.extractCurrentJobForScan();
  assert.equal(initial.ok, true, initial.error || "the initial full-navigation direct job should scan");

  helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
  helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  helper.__testWindow.location.search = "";
  assert.equal(helper.__testWindow.performance.getEntriesByType("navigation")[0].name, initialUrl);
  assert.equal(helper.resolveLinkedInJobRoute(initialUrl).currentJobId, "4433337420");
  const staleDirect = helper.extractLinkedInDirectJobFastPath();
  assert.equal(staleDirect.selectedIdentityConfirmed, false, JSON.stringify({
    currentJobIdFromUrl: staleDirect.currentJobIdFromUrl,
    activeDomJobId: staleDirect.activeDomJobId,
    navigationJobId: staleDirect.directIdentityNavigationJobId,
    artifactJobIds: staleDirect.directIdentityArtifactJobIds,
    candidateJobIds: staleDirect.directIdentityCandidateJobIds,
    conflictReason: staleDirect.selectedIdentityConflictReason
  }));
  assert.equal(staleDirect.selectedIdentityConflict, true);
  assert.match(staleDirect.selectedIdentityConflictReason, /direct-spa-header-still-stale|direct-spa-description-still-stale|direct-spa-navigation-not-yet-bound|direct-job-identity-unconfirmed/);
  const stale = helper.extractCurrentJobForScan();
  assert.equal(stale.ok, false, "a new direct URL must not relabel the still-mounted previous job DOM");
  assert.equal(stale.code, "JOB_SELECTION_UNCONFIRMED");
  assert.notEqual(stale.backendCallAttempted, true);
  assert.notEqual(stale.creditReservationReached, true);
}

function assertLinkedInDirectPartialIdUpdateCannotRelabelStaleDescription() {
  const common = {
    title: "Graduate Platform Engineer",
    company: "Example Systems",
    location: "London, United Kingdom",
    description: validDescription()
  };
  const oldDocument = makeLinkedInDirectSingleColumnDocument({ ...common, jobId: "4433337420" });
  const partialNewDocument = makeLinkedInDirectSingleColumnDocument({ ...common, jobId: "4433337421" });
  const mutable = makeMutableDocument([oldDocument, partialNewDocument]);
  const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
  const initial = helper.extractCurrentJobForScan();
  assert.equal(initial.ok, true, initial.error || "the initial direct job should establish transition identity");

  mutable.__showState(1);
  helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
  helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  helper.__testWindow.location.search = "";
  const partial = helper.extractLinkedInDirectJobFastPath();
  assert.equal(partial.activeDomJobId, "4433337421", "the partial SPA fixture should expose the new DOM job ID");
  assert.equal(partial.selectedIdentityConfirmed, false, "a new DOM ID must not validate the unchanged previous description");
  assert.equal(partial.selectedIdentityConflict, true);
  assert.equal(partial.selectedIdentityConflictReason, "direct-spa-header-still-stale");
  assert.equal(partial.directIdentityStalePriorDescription, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "JOB_SELECTION_UNCONFIRMED");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
}

function assertLinkedInDirectMixedHeaderAndNewDescriptionFailsClosed() {
  const oldDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Graduate Platform Engineer",
    company: "Old Systems",
    location: "London, United Kingdom",
    description: validDescription(),
    jobId: "4433337420"
  });
  const mixedDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Graduate Platform Engineer",
    company: "Old Systems",
    location: "London, United Kingdom",
    description: christianDiorDescription(),
    jobId: "4433337421"
  });
  const mutable = makeMutableDocument([oldDocument, mixedDocument]);
  const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
  assert.equal(helper.extractCurrentJobForScan().ok, true);

  mutable.__showState(1);
  helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
  helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  const mixed = helper.extractLinkedInDirectJobFastPath();
  assert.equal(mixed.selectedIdentityConfirmed, false, "a new description must not be paired with the previous job header");
  assert.equal(mixed.selectedIdentityConflictReason, "direct-spa-header-still-stale");
  assert.equal(mixed.directIdentityStalePriorHeader, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "JOB_SELECTION_UNCONFIRMED");
}

function assertLinkedInDirectMinorDescriptionMutationFailsClosed() {
  const oldDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Graduate Platform Engineer",
    company: "Old Systems",
    location: "London, United Kingdom",
    description: validDescription(),
    jobId: "4433337420"
  });
  const partialDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Graduate Product Engineer",
    company: "New Product Labs",
    location: "Bristol, United Kingdom",
    description: `${validDescription()}\nMinor live-region update.`,
    jobId: "4433337421"
  });
  const mutable = makeMutableDocument([oldDocument, partialDocument]);
  const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
  assert.equal(helper.extractCurrentJobForScan().ok, true);

  mutable.__showState(1);
  helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
  helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  const partial = helper.extractLinkedInDirectJobFastPath();
  assert.equal(partial.selectedIdentityConfirmed, false, "a trivial mutation must not make the previous description belong to the new job");
  assert.equal(partial.selectedIdentityConflictReason, "direct-spa-description-still-stale");
  assert.ok(partial.directIdentityDescriptionSimilarity >= 0.82);
}

function assertLinkedInDirectOneFieldStaleHeaderNeverSettles() {
  const cases = [
    {
      label: "stale company",
      oldTitle: "Graduate Platform Engineer",
      oldCompany: "Old Systems",
      domTitle: "Graduate Product Engineer",
      domCompany: "Old Systems",
      actualTitle: "Graduate Product Engineer",
      actualCompany: "New Product Labs"
    },
    {
      label: "stale title",
      oldTitle: "Graduate Analyst",
      oldCompany: "Old Analytics",
      domTitle: "Graduate Analyst",
      domCompany: "New Analytics",
      actualTitle: "Product Operations Associate",
      actualCompany: "New Analytics"
    }
  ];
  for (const testCase of cases) {
    const oldDocument = makeLinkedInDirectSingleColumnDocument({
      title: testCase.oldTitle,
      company: testCase.oldCompany,
      location: "London, United Kingdom",
      description: validDescription(),
      jobId: "4433337420"
    });
    const actualDescription = christianDiorDescription().replace(
      "About the job",
      `About the job\n${testCase.actualCompany} is hiring a ${testCase.actualTitle}.`
    );
    const partialDocument = makeLinkedInDirectSingleColumnDocument({
      title: testCase.domTitle,
      company: testCase.domCompany,
      location: "Bristol, United Kingdom",
      description: actualDescription,
      jobId: "4433337421",
      documentTitle: `${testCase.actualTitle} | ${testCase.actualCompany} | LinkedIn`
    });
    const mutable = makeMutableDocument([oldDocument, partialDocument]);
    const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
    assert.equal(helper.extractCurrentJobForScan().ok, true);
    mutable.__showState(1);
    helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
    helper.__testWindow.location.pathname = "/jobs/view/4433337421/";

    const partial = helper.extractLinkedInDirectJobFastPath();
    assert.equal(partial.selectedIdentityConfirmed, false, `${testCase.label} must remain unconfirmed`);
    assert.equal(partial.selectedIdentityConflictReason, "direct-spa-header-still-stale");
    assert.equal(partial.directIdentityStalePriorHeader, true);
    assert.equal(helper.__testWindow.__ROLESIFT_LINKEDIN_DIRECT_PENDING_IDENTITY_STATE__ || null, null, `${testCase.label} must not enter the timed acceptance path`);
  }
}

async function assertLinkedInDirectTransitionRequiresStableAtomicSnapshot() {
  const oldDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Graduate Platform Engineer",
    company: "Old Systems",
    location: "London, United Kingdom",
    description: validDescription(),
    jobId: "4433337420"
  });
  const newDocument = makeLinkedInDirectSingleColumnDocument({
    title: "Retail Operations Internship",
    company: "New Luxury House",
    location: "Bristol, United Kingdom",
    description: christianDiorDescription(),
    jobId: "4433337421"
  });
  const mutable = makeMutableDocument([oldDocument, newDocument]);
  const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
  assert.equal(helper.extractCurrentJobForScan().ok, true);

  mutable.__showState(1);
  helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
  helper.__testWindow.location.pathname = "/jobs/view/4433337421/";
  const immediate = helper.extractCurrentJobForScan();
  assert.equal(immediate.ok, false, "the first complete-looking SPA snapshot must wait for an identity quiet period");
  assert.equal(immediate.code, "JOB_SELECTION_UNCONFIRMED");

  const settled = await helper.extractCurrentJobForScanWithReadinessWait({ readinessWaitMaxMs: 1200, readinessWaitPollMs: 60 });
  assert.equal(settled.ok, true, settled.error || "an unchanged atomic identity snapshot should pass after the quiet period");
  assert.equal(settled.job.title, "Retail Operations Internship");
  assert.equal(settled.job.company, "New Luxury House");
  assert.equal(settled.job.providerJobId, "4433337421");
  assert.match(settled.job.description, /Christian Dior Couture offers/);
  assert.equal(settled.readiness.readinessWaitAttempted, true);
  assert.equal(settled.readiness.readinessResolved, true);
}

async function assertLinkedInDirectSharedHeaderFieldTransitionsSettleSafely() {
  const cases = [
    {
      label: "same employer",
      oldTitle: "Graduate Platform Engineer",
      oldCompany: "Shared Systems",
      newTitle: "Graduate Product Engineer",
      newCompany: "Shared Systems"
    },
    {
      label: "same title",
      oldTitle: "Graduate Analyst",
      oldCompany: "Old Analytics",
      newTitle: "Graduate Analyst",
      newCompany: "New Analytics"
    }
  ];
  for (const testCase of cases) {
    const mutable = makeMutableDocument([
      makeLinkedInDirectSingleColumnDocument({
        title: testCase.oldTitle,
        company: testCase.oldCompany,
        location: "London, United Kingdom",
        description: validDescription(),
        jobId: "4433337420"
      }),
      makeLinkedInDirectSingleColumnDocument({
        title: testCase.newTitle,
        company: testCase.newCompany,
        location: "Bristol, United Kingdom",
        description: christianDiorDescription().replace(
          "About the job",
          `About the job\n${testCase.newCompany} is hiring a ${testCase.newTitle}.`
        ),
        jobId: "4433337421",
        documentTitle: `${testCase.newTitle} | ${testCase.newCompany} | LinkedIn`
      })
    ]);
    const helper = loadHelper(mutable, "https://www.linkedin.com/jobs/view/4433337420/");
    assert.equal(helper.extractCurrentJobForScan().ok, true);
    mutable.__showState(1);
    helper.__testWindow.location.href = "https://www.linkedin.com/jobs/view/4433337421/";
    helper.__testWindow.location.pathname = "/jobs/view/4433337421/";

    const immediate = helper.extractCurrentJobForScan();
    assert.equal(immediate.ok, false, `${testCase.label} transition must not bypass the stability interval`);
    const settled = await helper.extractCurrentJobForScanWithReadinessWait({ readinessWaitMaxMs: 1500, readinessWaitPollMs: 60 });
    assert.equal(settled.ok, true, `${testCase.label} transition should settle after the longer partial-header quiet interval: ${JSON.stringify(settled.readiness || settled)}`);
    assert.equal(settled.job.title, testCase.newTitle);
    assert.equal(settled.job.company, testCase.newCompany);
    assert.equal(settled.job.providerJobId, "4433337421");
  }
}

function assertSidePanelTabContextCanBeResolved() {
  for (const manifest of [publicManifest, privateManifest]) {
    assert.equal((manifest.permissions || []).includes("tabs"), false, "side panel builds must not request browsing-history-wide tab metadata");
    assert.equal((manifest.permissions || []).includes("activeTab"), true, "side panel builds should classify only the tab covered by the user's extension action");
  }
  assert.match(popupJs, /policy\.scanMode !== RoleSiftDomainPolicy\.SCAN_MODES\.approvedDirect\) \{\s*return await safeCurrentJobFallbackContext\(tab, policy\);/, "restricted tabs should use URL-only sidebar context before the user scans");
  assert.doesNotMatch(popupJs, /safeReadinessTimer = setTimeout/, "restricted tabs should not poll opened job text before the user scans");
}

function assertPopupCopyMatchesSafeScanMode() {
  assert.match(popupHtml, /Direct capture isn’t available on this site/, "restricted and unknown sites should explain paste-only capture");
  assert.match(popupHtml, /RoleSift will only analyse text you provide/, "paste workflow should state its data boundary");
  assert.match(popupHtml, /id="manualJobText"[^>]*maxlength="30000"/, "manual job text should have a bounded length");
  assert.match(popupHtml, /id="manualJobTitle"[^>]*maxlength="300"/, "optional title should have a bounded length");
  assert.match(popupHtml, /id="manualCompany"[^>]*maxlength="300"/, "optional employer should have a bounded length");
  assert.match(popupHtml, /id="manualLocation"[^>]*maxlength="300"/, "optional location should have a bounded length");
  assert.match(popupJs, /if \(context\?\.manualRequired \|\| context\?\.manualOnly\) return true;/, "restricted and unknown contexts should always render paste mode");
  assert.match(popupJs, /if \(!isDirectScanAllowedUrl\(policySourceUrl\)\)/, "legacy extraction entry point should fail closed");
  assert.match(popupJs, /text\.length > MAX_MANUAL_SCAN_TEXT_CHARS/, "oversized paste should be rejected before submission");
  assert.match(popupJs, /manualScanInProgress \|\| currentJobScanInProgress \|\| activeManualScanRequestId/, "duplicate submissions should be blocked while a scan is active");
  assert.equal((privateManifest.permissions || []).includes("clipboardRead"), false, "private test build should not add clipboardRead permission silently");
  assert.equal((publicManifest.permissions || []).includes("clipboardRead"), false, "public build should not add clipboardRead permission silently");
}

function assertLegacyPopupCopyMatchesSafeScanMode() {
  const popupSource = `${popupHtml}\n${hostPermissionsJs}\n${popupJs}`;
  const oldDirectScanCopy = ["direct page", "scanning"].join(" ");
  const oldManualLabel = ["Manual", "mode"].join(" ");
  const oldPasteLabel = ["Paste job description", "instead"].join(" ");
  const staleVersion = ["v0", "1", "8"].join(".");
  assert.equal(popupSource.includes(oldDirectScanCopy), false, "popup should not describe restricted sites as unsupported direct scans");
  assert.equal(popupSource.includes(oldManualLabel), false, "popup should not show the old paste-mode label");
  assert.equal(popupSource.includes(oldPasteLabel), false, "popup should use opened job description text wording");
  assert.equal(popupSource.includes(staleVersion), false, "popup should not hardcode a stale footer version");
  assert.match(popupSource, /opened job description text/i, "popup should mention opened job description text");
  assert.match(popupSource, /active job posting/i, "popup should mention active job posting text");
  assert.match(popupSource, /Scan this job/, "primary restricted-site CTA should scan the active job posting");
  assert.equal(popupSource.includes("manualPasteButton"), false, "side panel should not render a second pasted-job scan button");
  assert.equal(popupSource.includes("manual-paste-cta"), false, "side panel should only use one primary scan CTA");
  assert.match(popupSource, /emptyManualScanButton/, "no-job sidebar state should offer a small manual scan option");
  assert.match(popupSource, /function openManualScanFallback/, "manual scan option should open the full manual fallback system");
  assert.match(popupSource, /SAFE_SCAN_PERMISSION_RATIONALE/, "sidebar should show a clear permission rationale before runtime injection");
  assert.match(popupSource, /Chrome may grant temporary active-tab access or ask for site permission/, "permission rationale should accurately describe activeTab and optional site permission scanning");
  assert.equal(popupSource.includes("temporary access to this job page"), false, "static permission copy should not imply only temporary page access when optional site permission can be requested");
  assert.match(popupSource, /manual-result-meta-row/, "scan result header should expose confidence and verdict context near the score");
  assert.match(popupSource, /role="tablist"/, "scan result section switches should expose a semantic tablist");
  assert.match(popupSource, /role="tab"[\s\S]*aria-selected=[\s\S]*aria-controls="manual-result-tabpanel"/, "scan result tabs should expose complete selection and panel relationships");
  assert.match(popupSource, /role="tabpanel"/, "scan result content should expose a semantic tab panel");
  assert.match(popupSource, /manual-result-note-success/, "scan history save confirmation should have a distinct status treatment");
  assert.match(popupSource, /focusManualResultPanel/, "dynamic scan result states should manage focus after rendering");
  assert.match(popupSource, /permissionsApi\.request\(\{\s*origins:\s*descriptor\.requestPatterns\s*\}\)/, "safe current-job scan should request bounded optional host access only after explicit user approval");
  assert.match(popupSource, /permissionsApi\.contains\(\{\s*origins:\s*descriptor\.requestPatterns\s*\}\)/, "safe current-job scan should check every justified persisted host before offering another request");
  assert.equal(popupSource.includes("https://*.linkedin.com/*"), false, "LinkedIn access should stay on the root and www job-page hosts rather than all LinkedIn subdomains");
  assert.equal(popupSource.includes("Allow site access for this scan"), false, "permission copy must not describe persistent optional access as single-scan access");
  assert.match(popupSource, /RoleSift can only scan normal web pages\. Paste the job description instead\./, "unsupported browser pages should show manual paste fallback copy");
  assert.match(popupSource, /const showManualFallback = manualMode;/, "paste fields should only show after explicit manual fallback mode");
  assert.match(popupSource, /showManualFallbackToggle = safeCurrentJobMode && !currentTabContext\?\.scanCurrentJobAvailable/, "manual paste should be a fallback toggle when direct safe scan is unavailable");
  assert.match(popupSource, /manualFallbackActive\) return true;[\s\S]*descriptionState === "collapsed_detected"\) return false/, "collapsed descriptions should only enter paste mode after the manual fallback is pressed");
  assert.match(popupSource, /scanCurrentJobAvailable\) return false/, "opened active job text should take precedence over paste fallback");
  assert.match(popupSource, /Scan this job/, "safe scan should be the standard restricted-site CTA");
  assert.doesNotMatch(popupSource, /!\s*currentJobAvailable/, "safe scan CTA should not be disabled by stale readiness");
  assert.doesNotMatch(popupSource, /if \(!currentTabContext\.scanCurrentJobAvailable\)/, "safe scan clicks should attempt extraction instead of returning before scan");
  assert.match(popupSource, /ROLESIFT_GET_ACTIVE_JOB_READINESS_V8/, "sidebar should use the latest versioned readiness message so stale injected helpers cannot answer");
  assert.match(popupSource, /ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8/, "sidebar should use the latest versioned extraction message so stale injected helpers cannot answer");
  assert.match(popupSource, /SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION = "active-job-visible-anchor-v1"/, "sidebar should reject responses from older active-job helpers");
  assert.match(popupSource, /LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE/, "sidebar should handle LinkedIn DOM-unavailable failures explicitly");
  assert.match(popupSource, /Paste job description/, "LinkedIn unavailable fallback should make manual paste the primary action");
  assert.match(popupSource, /clipboardPasteAvailable/, "sidebar should expose whether clipboard paste is available");
  const clipboardFallbackStart = popupSource.indexOf("async function pasteFromClipboardFallback()");
  const clipboardFallbackEnd = popupSource.indexOf("\nasync function loadInitialState()", clipboardFallbackStart);
  assert.notEqual(clipboardFallbackStart, -1, "sidebar should retain the clipboard-to-manual-form fallback");
  assert.notEqual(clipboardFallbackEnd, -1, "clipboard fallback should have a bounded source block for regression checks");
  const clipboardFallbackSource = popupSource.slice(clipboardFallbackStart, clipboardFallbackEnd);
  assert.doesNotMatch(
    clipboardFallbackSource,
    /startManualScan\s*\(/,
    "clipboard paste must not start or charge for a scan before the user reviews the text, tier, and credit cost"
  );
  assert.match(
    clipboardFallbackSource,
    /Review the job description, scan depth, and credit cost, then click Scan/,
    "clipboard paste should explain the explicit confirmation step"
  );
  assert.equal((privateManifest.permissions || []).includes("clipboardRead"), false, "private test build should not add clipboardRead permission silently");
  assert.equal((publicManifest.permissions || []).includes("clipboardRead"), false, "public build should not add clipboardRead permission silently");
  assert.match(popupSource, /Open full job page/, "sidebar should offer a user-triggered full LinkedIn job page action");
  assert.match(popupSource, /chrome\.tabs\.update\(tab\.id, \{ url \}\)/, "direct LinkedIn handoff should navigate only after an explicit popup button click");
  assert.match(popupSource, /LINKEDIN_DIRECT_JOB_HANDOFF_KEY/, "direct LinkedIn handoff should store original list navigation state");
  assert.match(popupSource, /Back to LinkedIn job list/, "direct LinkedIn job pages should offer a popup route back to the list");
  assert.doesNotMatch(popupSource, /title: "Full description needed"/, "safe scan failure should not duplicate the open-full-description rejection copy");
  assert.doesNotMatch(popupSource, /could not read enough active job posting text/i, "helper reachability failures should not be mislabeled as low page text");
}

function assertPopupFrameAwareExtractionWiring() {
  assert.match(popupJs, /allFrames\s*\?\s*\{\s*tabId,\s*allFrames:\s*true\s*\}\s*:\s*\{\s*tabId,\s*frameIds:\s*\[0\]\s*\}/, "popup should use a top-frame fast path before its accessible-frame fallback");
  assert.match(popupJs, /topFrameFastPathSelected/, "popup debug should prove whether the top-frame fast path resolved extraction");
  assert.match(popupJs, /topFrameFastPathSuppressedForEmbeddedAts:\s*supportedEmbeddedAtsDetected/, "a supported embedded ATS should suppress a generic employer-page fast-path result");
  assert.match(popupJs, /supportedEmbeddedAtsDetected[\s\S]*containsRequestedAccess\(chrome\.permissions,\s*embeddedPermissionDescriptor\)/, "embedded ATS fallback should check the complete least-privilege grant before frame injection");
  assert.match(popupJs, /frameAggregationStatus:\s*"blocked_embedded_ats_permission"/, "missing embedded ATS access should return a recoverable pre-backend permission state");
  assert.match(popupJs, /if \(topFrameFastPathEligible\)[\s\S]*attachFramePassDebug\(topFrameAggregation\.selected/, "a generic top-frame result should only win when no supported embedded ATS is present");
  assert.match(popupJs, /allFramesFallbackAttempted/, "popup should retain an explicit all-frame fallback for iframe-hosted descriptions");
  assert.match(popupJs, /rolesiftExtractCurrentJobFrame/, "popup should execute a frame-local extraction function");
  assert.match(popupJs, /aggregateLinkedInFrameExtractions/, "popup should aggregate frame extraction responses before scanning");
  assert.match(popupJs, /aggregateGenericFrameExtractions/, "popup should aggregate non-LinkedIn frame responses before scanning");
  assert.match(popupJs, /embeddedFrameOrigins/, "popup should discover bounded iframe origins without reading cross-origin frame content");
  assert.match(popupJs, /additionalOrigins:\s*embeddedFrameOrigins/, "embedded ATS recovery should pass discovered iframe origins into the centralized permission policy");
  assert.match(popupJs, /mergeLinkedInFrameExtractionWithSelectedCard/, "popup should merge selected-card identity with a valid frame description");
  assert.match(popupJs, /backendScanAttempted:\s*false/, "frame extraction must not call the backend directly");
  assert.match(popupJs, /frameResultCount/, "frame aggregation debug should expose frame result counts");
  assert.match(popupJs, /permissionModel:\s*"activeTab"/, "scanner debug should expose the activeTab permission model");
  assert.match(popupJs, /runtimeInjectionAttempted/, "scanner debug should expose runtime injection attempts");
  assert.match(popupJs, /runtimeInjectionSucceeded/, "scanner debug should expose runtime injection success");
  assert.match(popupJs, /manualPasteFallbackShown/, "scanner debug should expose manual paste fallback state");
  assert.match(popupJs, /backendCallAttempted:\s*false/, "frame extraction must not call the backend directly");
  assert.match(popupJs, /showFindOriginalListing/, "frame-access fallback should expose a find-original-listing recovery action");
  assert.doesNotMatch(popupJs, /\.click\(/, "popup frame recovery must not automate LinkedIn clicks");
  assert.doesNotMatch(popupJs, /scroll(?:To|By|IntoView)?\s*\(/, "popup frame recovery must not automate LinkedIn scrolling");
}

function assertLeastPrivilegeManifestPermissions() {
  for (const manifest of [publicManifest, privateManifest]) {
    assert.equal((manifest.permissions || []).includes("activeTab"), true, "manifest should include activeTab");
    assert.equal((manifest.permissions || []).includes("scripting"), true, "manifest should include scripting");
    assert.equal((manifest.permissions || []).includes("storage"), true, "manifest should keep storage for extension state");
    assert.equal((manifest.permissions || []).includes("history"), false, "manifest must not request history permission");
    assert.equal((manifest.permissions || []).includes("bookmarks"), false, "manifest must not request bookmarks permission");
    assert.equal((manifest.permissions || []).includes("debugger"), false, "manifest must not request debugger permission");
    const hostPatterns = [...(manifest.host_permissions || []), ...(manifest.optional_host_permissions || [])];
    assert.equal(hostPatterns.includes("<all_urls>"), false, "manifest must not request all URLs");
    assert.equal((manifest.host_permissions || []).includes("https://*/*"), false, "manifest must not request all HTTPS URLs as permanent access");
    assert.equal((manifest.host_permissions || []).includes("http://*/*"), false, "manifest must not request all HTTP URLs as permanent access");
    assert.deepEqual((manifest.optional_host_permissions || []), [], "manifest must not request optional access for restricted or unknown sites");
  }
  assert.equal(
    (privateManifest.host_permissions || []).includes("https://rolecheck-seven.vercel.app/*"),
    true,
    "private QA build should explicitly reach only the isolated acceptance backend"
  );
  assert.equal(
    (publicManifest.host_permissions || []).includes("https://rolecheck-seven.vercel.app/*"),
    false,
    "normal development/production manifest must not ship the isolated acceptance backend"
  );
  assert.equal(Shared.extensionAllowsDeveloperBackendControls(privateManifest), true, "private QA build should permit explicit backend switching");
}

function assertRuntimeInjectionDisabled() {
  assert.match(popupJs, /const SAFE_CURRENT_JOB_SCRIPT_FILES = \[\];/, "popup must not expose a legacy restricted-site injection bundle");
  assert.match(popupJs, /Direct capture isn’t available on this site/, "popup must route restricted and unknown sites to paste mode");
  assert.match(popupJs, /if \(!isDirectScanAllowedUrl\(policySourceUrl\)\)/, "legacy current-job entry point must fail closed through domain policy");
}

function assertRuntimeInjectionPermissionWiring() {
  assert.match(popupJs, /tryExtractActiveJobWithTemporaryAccess\(tab\.id,\s*targetUrl\)/, "scan click should trigger active-tab extraction");
  assert.match(popupJs, /function tryExtractActiveJobAcrossFrames/, "scan click should use runtime frame-aware injection");
  assert.match(popupJs, /runSafeCurrentJobExtractionPass\(tabId,\s*targetUrl,\s*\{\s*allFrames:\s*false/, "runtime injection should read the visible top frame without waiting for unrelated child frames");
  assert.match(popupJs, /runSafeCurrentJobExtractionPass\(tabId,\s*targetUrl,\s*\{\s*allFrames:\s*true/, "runtime injection should fall back to accessible child frames when the top frame has no valid job");
  assert.match(popupJs, /code:\s*"ACTIVE_TAB_ACCESS_FAILED"/, "host injection failure should return a controlled active-tab access error");
  assert.match(popupJs, /optionalHostPermissionRequired:\s*hostPermissionError[\s\S]*manualPasteFallbackShown:\s*true/, "host injection failure should show permission recovery and manual paste fallback instead of scanning");
  assert.match(popupJs, /job\.backendScanAttempted = true;[\s\S]*type:\s*"SCAN_JOB"/, "backend scan should be attempted only after a single validated popup payload is built");
  assert.match(popupJs, /requestOptionalHostPermissionAndRetry/, "popup should expose an explicit user-approved optional host permission retry");
  assert.match(popupJs, /RoleSiftHostPermissions\.requestPersistentAccess\(chrome\.permissions,\s*descriptor/, "popup should route permission requests through the checked persistent-access controller");
  assert.match(popupJs, /RoleSiftHostPermissions\.containsCurrentOrigin\(chrome\.permissions,\s*permissionDescriptor\)/, "popup should retain exact outer-host diagnostics");
  assert.match(popupJs, /RoleSiftHostPermissions\.containsRequestedAccess\(chrome\.permissions,\s*permissionDescriptor\)/, "popup should check every justified outer and embedded ATS host before rendering recovery UI");
  assert.match(popupJs, /hostPermissionRequired = reportedHostPermissionRequired && !requestedHostAccessGranted/, "a missing embedded ATS grant must remain recoverable even when the outer employer origin is already granted");
  assert.match(popupJs, /embeddedHostAccessRequired/, "embedded ATS permission recovery should be explicit in scanner diagnostics");
  assert.match(popupJs, /SAFE_SCAN_GRANTED_HOST_STILL_BLOCKED_MESSAGE/, "already-granted frame failures should use a safe fallback instead of repeating permission recovery");
  assert.match(popupJs, /data-manual-result-action="allow-site-permission"/, "permission fallback should offer an allow-scan button");
  assert.match(popupJs, /Always allow scans on/, "permission fallback should make the persistent scope clear");
  assert.match(popupJs, /SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE/, "host access errors should use a safe RoleSift message instead of raw Chrome errors");
  assert.match(popupJs, /injectionErrorCode:\s*hostPermissionError \? "HOST_PERMISSION_REQUIRED"/, "host permission failures should get a stable debug code");
  assert.match(popupJs, /optionalHostPermissionPatternForUrl[\s\S]*RoleSiftHostPermissions\.permissionDescriptorForUrl/, "permission fallback should use the centralized supported-provider scope resolver");
  assert.match(popupJs, /optionalHostPermissionGranted:\s*true[\s\S]*injectionRetriedAfterPermission:\s*true[\s\S]*startCurrentJobScan\(selectedScanType,\s*\{\s*retriedAfterPermission:\s*true/, "granted optional permission should retry injection once through the normal scan path");
  assert.match(popupJs, /optionalHostPermissionPatternForUrl/, "permission fallback should derive the current origin pattern");
  assert.doesNotMatch(popupJs, /ensureOptionalSafeScanHostAccess/, "popup should not use broad old optional-host access helper");
  assert.doesNotMatch(popupJs, /shouldRequestOptionalHostAccessAfterExtractionFailure/, "popup should not branch into the old optional permission helper");
}

function assertTargetJobsRegressionExtraction() {
  const description = [
    "About the role",
    "You will rotate through commercial analysis, client research, stakeholder meetings, and delivery planning for graduate customers.",
    "Responsibilities include preparing weekly reports, mapping market trends, coordinating interview schedules, and presenting findings to managers.",
    "Requirements include strong written communication, spreadsheet confidence, attention to detail, curiosity, and evidence of teamwork.",
    "The application process includes an online form, assessment task, and final interview with the hiring team."
  ].join("\n\n");
  const companyNode = fakeElement({ text: "Example Advisory" });
  const locationNode = fakeElement({ text: "London, United Kingdom" });
  const descriptionNode = fakeElement({ text: description, innerText: description, attrs: { class: "job-description" } });
  const helper = loadHelper(makeDocument({
    title: "Graduate Commercial Analyst",
    company: "Example Advisory",
    description,
    documentTitle: "Graduate Commercial Analyst | targetjobs",
    selectorMap: {
      ".company-name": [companyNode],
      ".job-location": [locationNode],
      "[class*='location' i]": [locationNode],
      ".job-description": [descriptionNode],
      "main": [descriptionNode],
      "article": [descriptionNode]
    },
    bodyText: `Graduate Commercial Analyst\nExample Advisory\nLondon, United Kingdom\n${description}`
  }), "https://targetjobs.co.uk/jobs/graduate-commercial-analyst-123");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "TargetJobs extraction should succeed");
  assert.equal(extracted.job.title, "Graduate Commercial Analyst");
  assert.equal(extracted.job.company, "Example Advisory");
  assert.equal(extracted.job.location, "London, United Kingdom");
  assert.equal(extracted.job.sourceSite, "targetjobs");
  assert.match(extracted.job.description, /stakeholder meetings/);
}

function assertIndeedSelectedJobPaneExtraction() {
  const title = "Full Stack Software Engineer";
  const company = "UNiDAYS";
  const description = [
    "A Software Engineer in UNiDAYS is a hands-on software development role focused on building reliable member products.",
    "You will design TypeScript services, work with product and engineering teams, review code, and improve production systems.",
    "In order to be your best self in this role, you will have strong JavaScript, TypeScript, testing, and communication skills.",
    "Experience with cloud services, APIs, observability, security, and continuous delivery is preferred.",
    "Benefits include hybrid work in London, mentoring, learning support, and a competitive salary."
  ].join("\n\n");
  const titleNode = fakeElement({ text: `${title}\n- job post` });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: "Hybrid work in London EC1Y 1AA" });
  const descriptionNode = fakeElement({
    text: description,
    innerText: description,
    attrs: { id: "jobDescriptionText", class: "jobsearch-JobComponent-description" },
    selectorMap: { "[data-testid='company-name']": [] }
  });
  const paneNode = fakeElement({
    text: `${title}\n${company}\n${description}`,
    attrs: { class: "jobsearch-JobComponent", "data-jk": "c72281f576b52058" }
  });
  const document = makeDocument({
    title: "graduate software engineer jobs in London",
    company: "Wrong search-card employer",
    description,
    documentTitle: "Graduate Software Engineer Job in London (with Salaries) | Indeed United Kingdom",
    descriptionSelector: "#jobDescriptionText",
    jobCards: 8,
    selectorMap: {
      "#jobDescriptionText": [descriptionNode],
      "#jobsearch-ViewjobPaneWrapper": [paneNode],
      ".jobsearch-JobComponent": [paneNode],
      "#jobsearch-ViewjobPaneWrapper [data-testid='jobsearch-JobInfoHeader-title']": [titleNode],
      ".jobsearch-JobComponent [data-testid='jobsearch-JobInfoHeader-title']": [titleNode],
      "[data-testid='jobsearch-JobInfoHeader-title']": [titleNode],
      "#jobsearch-ViewjobPaneWrapper [data-testid='company-name']": [companyNode],
      ".jobsearch-JobComponent [data-testid='company-name']": [companyNode],
      "[data-testid='company-name']": [companyNode],
      "[data-testid*='location' i]": [locationNode],
      "[class*='location' i]": [locationNode]
    },
    bodyText: `12 jobs found\n${title}\n${company}\n${description}\nSimilar jobs\nApply now`
  });
  const url = "https://uk.indeed.com/jobs?q=graduate+software+engineer&l=London&vjk=c72281f576b52058";
  const helper = loadHelper(document, url);
  assert.equal(helper.indeedCurrentJobTitle(document), title);
  assert.equal(helper.indeedCurrentJobCompany(document, descriptionNode), company);
  assert.equal(helper.isIndeedSelectedJobDetail(document, description, { provider: "indeed", selector: "#jobDescriptionText", url }), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Indeed selected job pane should scan even on the search route");
  assert.equal(extracted.job.provider, "indeed");
  assert.equal(extracted.job.title, title);
  assert.equal(extracted.job.company, company);
  assert.equal(extracted.job.location, "Hybrid work in London EC1Y 1AA");
  assert.match(extracted.job.description, /TypeScript services/);
}

function assertIndeedSecondSelectedJobBeatsFirstListingSchema() {
  const firstTitle = "Graduate Data Analyst";
  const firstCompany = "First Listing Analytics";
  const firstDescription = [
    "The first search result is a data analyst role that must never be scanned when another listing is selected.",
    "Responsibilities include building dashboards, preparing monthly reports, and maintaining reporting datasets.",
    "Requirements include Python, Excel, statistics, stakeholder communication, and prior analytics experience.",
    "Benefits include mentoring, hybrid work, and structured learning support for the analytics team."
  ].join("\n\n");
  const selectedTitle = "Graduate Platform Engineer";
  const selectedCompany = "Second Listing Systems";
  const selectedJobId = "second222";
  const selectedDescription = [
    "The visibly selected second search result is a graduate platform engineering role.",
    "You will build TypeScript services, improve deployment tooling, review code, and support production systems.",
    "Requirements include JavaScript, TypeScript, Git, testing, communication, and an interest in cloud infrastructure.",
    "Benefits include engineering mentoring, hybrid work in London, and a funded technical learning programme."
  ].join("\n\n");
  const firstHeading = fakeElement({ text: firstTitle, attrs: { tag: "h1" } });
  const selectedTitleNode = fakeElement({ text: `${selectedTitle}\n- job post` });
  const selectedCompanyNode = fakeElement({ text: selectedCompany });
  const selectedDescriptionNode = fakeElement({
    text: selectedDescription,
    innerText: selectedDescription,
    attrs: { id: "jobDescriptionText", class: "jobsearch-JobComponent-description" }
  });
  const selectedPane = fakeElement({
    text: `${selectedTitle}\n${selectedCompany}\n${selectedDescription}`,
    attrs: { id: "jobsearch-ViewjobPaneWrapper", "data-jk": selectedJobId },
    children: [selectedTitleNode, selectedCompanyNode, selectedDescriptionNode],
    selectorMap: {
      "[data-testid='jobsearch-JobInfoHeader-title']": [selectedTitleNode],
      "[data-testid='company-name']": [selectedCompanyNode],
      "#jobDescriptionText": [selectedDescriptionNode]
    }
  });
  const selectedCard = fakeElement({
    text: `${selectedTitle}\n${selectedCompany}`,
    attrs: { class: "job_seen_beacon is-selected", "data-jk": selectedJobId, "aria-selected": "true" }
  });
  const document = makeDocument({
    title: firstTitle,
    company: firstCompany,
    description: selectedDescription,
    documentTitle: "graduate technology jobs in London | Indeed United Kingdom",
    descriptionSelector: "#jobDescriptionText",
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: firstTitle,
      hiringOrganization: { "@type": "Organization", name: firstCompany },
      description: firstDescription
    }],
    selectorMap: {
      "h1": [firstHeading],
      "#jobDescriptionText": [selectedDescriptionNode],
      "#jobsearch-ViewjobPaneWrapper": [selectedPane],
      ".jobsearch-JobComponent": [selectedPane],
      "#jobsearch-ViewjobPaneWrapper [data-testid='jobsearch-JobInfoHeader-title']": [selectedTitleNode],
      ".jobsearch-JobComponent [data-testid='jobsearch-JobInfoHeader-title']": [selectedTitleNode],
      "[data-testid='jobsearch-JobInfoHeader-title']": [selectedTitleNode],
      "#jobsearch-ViewjobPaneWrapper [data-testid='company-name']": [selectedCompanyNode],
      ".jobsearch-JobComponent [data-testid='company-name']": [selectedCompanyNode],
      "[data-testid='company-name']": [selectedCompanyNode],
      "[aria-selected='true']": [selectedCard],
      "[data-jk]": [selectedCard, selectedPane]
    },
    jobCards: 3,
    bodyText: `3 jobs found\n${firstTitle}\n${firstCompany}\n${selectedTitle}\n${selectedCompany}\n${selectedDescription}`
  });
  const url = `https://uk.indeed.com/jobs?q=graduate+technology&l=London&vjk=${selectedJobId}`;
  const helper = loadHelper(document, url);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Indeed selected second listing should scan");
  assert.equal(extracted.job.title, selectedTitle, "the selected pane title must beat first-listing schema");
  assert.equal(extracted.job.company, selectedCompany, "the selected pane company must beat first-listing schema");
  assert.equal(extracted.job.providerJobId, selectedJobId, "the selected Indeed job key must survive extraction");
  assert.match(extracted.job.description, /visibly selected second search result/);
  assert.doesNotMatch(extracted.job.description, /first search result is a data analyst role/);
}

function assertIndeedFirstAndLaterSelectionsUseMatchingVisiblePane() {
  const panes = [
    indeedPaneFixture("first111", "Graduate Data Analyst", "First Listing Analytics", "The first visibly selected job focuses on dashboards, reporting, SQL, stakeholder communication, data quality, and analytical problem solving."),
    indeedPaneFixture("second222", "Graduate Platform Engineer", "Second Listing Systems", "The second job focuses on TypeScript services, deployment tooling, testing, cloud systems, code review, and production support."),
    indeedPaneFixture("later999", "Graduate Customer Engineer", "Later Listing Cloud", "The later visibly selected job focuses on customer troubleshooting, APIs, technical documentation, product demonstrations, and implementation support.")
  ];

  for (const selectedIndex of [0, 2]) {
    const selected = panes[selectedIndex];
    const document = makeIndeedSplitViewDocument(panes, selected);
    const url = `https://uk.indeed.com/jobs?q=graduate&l=London&vjk=${selected.jobId}`;
    const extracted = loadHelper(document, url).extractCurrentJobForScan();
    assert.equal(extracted.ok, true, extracted.error || `Indeed selection ${selectedIndex + 1} should scan`);
    assert.equal(extracted.job.title, selected.title);
    assert.equal(extracted.job.company, selected.company);
    assert.equal(extracted.job.providerJobId, selected.jobId);
    assert.match(extracted.job.description, new RegExp(selected.marker));
    for (const other of panes.filter((_, index) => index !== selectedIndex)) {
      assert.doesNotMatch(extracted.job.description, new RegExp(other.marker), "a non-selected visible pane must not contaminate the description");
    }
  }
}

function assertIndeedUrlCardPaneConflictFailsClosed() {
  const panes = [
    indeedPaneFixture("first111", "Graduate Data Analyst", "First Listing Analytics", "The first pane contains dashboard reporting and SQL requirements for a different listing."),
    indeedPaneFixture("second222", "Graduate Platform Engineer", "Second Listing Systems", "The URL-bound pane contains TypeScript services, deployment tooling, testing, and cloud requirements."),
    indeedPaneFixture("later999", "Graduate Customer Engineer", "Later Listing Cloud", "The selected-card pane contains customer troubleshooting, APIs, demonstrations, and documentation requirements.")
  ];
  const document = makeIndeedSplitViewDocument(panes, panes[2]);
  const extracted = loadHelper(document, "https://uk.indeed.com/jobs?q=graduate&l=London&vjk=second222").extractCurrentJobForScan();
  assert.equal(extracted.ok, false, "URL Job B, selected card Job C, and visible panes A/B/C must fail closed");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
}

function assertIndeedUrlCannotBindIdlessStalePane() {
  const stale = indeedPaneFixture(
    "old111",
    "Graduate Data Analyst",
    "Old Listing Analytics",
    "The still-mounted old pane contains dashboard reporting, SQL requirements, stakeholder updates, and data quality work."
  );
  const idlessPane = fakeElement({
    text: stale.paneNode.textContent,
    attrs: { id: "stale-idless-pane", class: "jobsearch-JobComponent" },
    children: [stale.titleNode, stale.companyNode, stale.descriptionNode],
    selectorMap: {
      "[data-testid='jobsearch-JobInfoHeader-title']": [stale.titleNode],
      "[data-testid='company-name']": [stale.companyNode],
      "#jobDescriptionText": [stale.descriptionNode]
    }
  });
  const document = makeDocument({
    title: stale.title,
    company: stale.company,
    description: stale.description,
    documentTitle: "graduate jobs in London | Indeed United Kingdom",
    descriptionSelector: "#jobDescriptionText",
    selectorMap: {
      "#jobsearch-ViewjobPaneWrapper": [idlessPane],
      ".jobsearch-JobComponent": [idlessPane],
      "#jobDescriptionText": [stale.descriptionNode],
      "[data-testid='jobsearch-JobInfoHeader-title']": [stale.titleNode],
      "[data-testid='company-name']": [stale.companyNode]
    },
    bodyText: idlessPane.textContent
  });
  const extracted = loadHelper(document, "https://uk.indeed.com/jobs?q=graduate&l=London&vjk=new222").extractCurrentJobForScan();
  assert.equal(extracted.ok, false, "Indeed URL Job B plus an ID-less stale pane for Job A must fail closed");
  assert.equal(extracted.code, "JOB_SELECTION_UNCONFIRMED");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
}

function assertGenericUrlCannotBindSoleIdlessStalePane() {
  const titleNode = fakeElement({ text: "Graduate Operations Analyst", attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: "Old Listing Operations", attrs: { class: "company-name" } });
  const description = [
    "This still-mounted old listing focuses on operations reporting, data quality, and stakeholder coordination.",
    "Responsibilities include preparing dashboards, documenting decisions, checking records, and following up on missing inputs.",
    "Requirements include Excel, clear communication, organisation, teamwork, analytical thinking, and attention to detail.",
    "Benefits include mentoring, hybrid work, structured onboarding, pension, and regular feedback from an experienced manager."
  ].join("\n\n");
  const descriptionNode = fakeElement({ text: description, innerText: description, attrs: { class: "job-description" } });
  const pane = fakeElement({
    text: `${titleNode.textContent}\n${companyNode.textContent}\n${description}`,
    attrs: { class: "job-detail active", role: "tabpanel" },
    children: [titleNode, companyNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[class*='company' i]": [companyNode],
      ".job-description": [descriptionNode],
      "[class*='job-description' i]": [descriptionNode]
    }
  });
  const selectorMap = {
    "[role='tabpanel']": [pane],
    "[class*='job-detail' i]": [pane],
    ".job-detail": [pane],
    ".job-description": [descriptionNode],
    "[class*='job-description' i]": [descriptionNode],
    "h1": [titleNode],
    "[class*='company' i]": [companyNode]
  };
  const document = {
    title: "Graduate Operations Analyst | Old Listing Operations",
    readyState: "complete",
    body: pane,
    querySelector(selector) { return firstSelected(selector, selectorMap) || null; },
    querySelectorAll(selector) { return selectedNodes(selector, selectorMap); }
  };
  const url = "https://careers.example/jobs?jobId=new222";
  const identity = loadHelper(document, url).resolveSelectedJobIdentity(document, url, "generic");
  assert.equal(identity.confirmed, false, "a sole ID-less generic pane must not be bound to a new URL job ID");
  assert.equal(identity.conflict, true);
  assert.equal(identity.conflictReason, "selected-detail-job-id-unconfirmed");
}

function indeedPaneFixture(jobId, title, company, marker) {
  const description = [
    marker,
    "Responsibilities include completing role-specific work, coordinating stakeholders, documenting decisions, and checking quality before delivery.",
    "Requirements include clear communication, organisation, attention to detail, teamwork, and willingness to learn relevant systems.",
    "Benefits include mentoring, hybrid work, structured development, pension, and regular feedback from an experienced manager."
  ].join("\n\n");
  const titleNode = fakeElement({ text: `${title} - job post` });
  const companyNode = fakeElement({ text: company });
  const descriptionNode = fakeElement({ text: description, innerText: description, attrs: { id: "jobDescriptionText" } });
  const paneNode = fakeElement({
    text: `${title}\n${company}\n${description}`,
    attrs: { id: `pane-${jobId}`, class: "jobsearch-JobComponent", "data-jk": jobId },
    children: [titleNode, companyNode, descriptionNode],
    selectorMap: {
      "[data-testid='jobsearch-JobInfoHeader-title']": [titleNode],
      "[data-testid='company-name']": [companyNode],
      "#jobDescriptionText": [descriptionNode]
    }
  });
  return { jobId, title, company, description, marker: marker.split(" ").slice(0, 5).join(" "), titleNode, companyNode, descriptionNode, paneNode };
}

function makeIndeedSplitViewDocument(panes, selected) {
  const selectedCard = fakeElement({
    text: `${selected.title}\n${selected.company}`,
    attrs: { class: "job_seen_beacon is-selected", "data-jk": selected.jobId, "aria-selected": "true" },
    children: [selected.titleNode, selected.companyNode],
    selectorMap: {
      "[data-testid='jobsearch-JobInfoHeader-title']": [selected.titleNode],
      "[data-testid='company-name']": [selected.companyNode]
    }
  });
  return makeDocument({
    title: "graduate jobs",
    company: "",
    description: selected.description,
    documentTitle: "graduate jobs in London | Indeed United Kingdom",
    descriptionSelector: "#jobDescriptionText",
    selectorMap: {
      "[aria-selected='true'][data-jk]": [selectedCard],
      "[data-jk][class*='selected' i]": [selectedCard],
      "#jobsearch-ViewjobPaneWrapper": panes.map((pane) => pane.paneNode),
      ".jobsearch-JobComponent": panes.map((pane) => pane.paneNode),
      "#jobDescriptionText": panes.map((pane) => pane.descriptionNode),
      "[data-testid='jobsearch-JobInfoHeader-title']": panes.map((pane) => pane.titleNode),
      "[data-testid='company-name']": panes.map((pane) => pane.companyNode),
      "[data-jk]": [selectedCard, ...panes.map((pane) => pane.paneNode)]
    },
    jobCards: panes.length,
    bodyText: panes.map((pane) => `${pane.title}\n${pane.company}\n${pane.description}`).join("\n")
  });
}

function assertUnknownCareersPageExtraction() {
  const description = [
    "About this job",
    "You will support product operations, speak with customers, document requirements, and coordinate delivery across sales and engineering.",
    "Responsibilities include writing process notes, tracking risks, preparing launch updates, and helping managers prioritise weekly work.",
    "We are looking for a graduate with strong communication, analytical thinking, organisation, and a willingness to learn new systems quickly.",
    "Benefits include hybrid working, structured onboarding, mentoring, and progression into operations or customer success roles."
  ].join("\n\n");
  const helper = loadHelper(makeDocument({
    title: "Graduate Operations Associate",
    company: "Northstar Labs",
    description,
    documentTitle: "Graduate Operations Associate - Northstar Labs",
    selectorMap: {
      ".company-name": [fakeElement({ text: "Northstar Labs" })],
      ".job-location": [fakeElement({ text: "Manchester, United Kingdom" })],
      ".job-description": [fakeElement({ text: description, innerText: description })],
      "main": [fakeElement({ text: description, innerText: description })],
      "article": [fakeElement({ text: description, innerText: description })]
    },
    bodyText: `Graduate Operations Associate\nNorthstar Labs\nManchester, United Kingdom\n${description}`
  }), "https://careers.northstarlabs.example/jobs/graduate-operations-associate");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "unknown careers page extraction should succeed");
  assert.equal(extracted.job.title, "Graduate Operations Associate");
  assert.match(extracted.job.description, /coordinate delivery/);
  assert.equal(extracted.job.sourceMode, "user_initiated_expanded_current_job_scan");
}

function assertLeverPostingPageExtraction() {
  const title = "Software Engineer - Apollo Platform";
  const description = [
    "A World-Changing Company",
    "The Role",
    "As a Software Engineer on the Apollo platform you will build software at scale for organisations around the world.",
    "Core Responsibilities",
    "Build and maintain highly available systems responsible for orchestration of software deployment across hundreds of production environments.",
    "Engage directly with other teams and customers to solve problems with a tight feedback loop.",
    "What We Value",
    "Experience developing and managing highly available distributed systems, containers, Kubernetes, monitoring, stability, and scalability.",
    "What We Require",
    "Strong coding skills, engineering judgement, communication, and experience delivering reliable production software.",
    "This full-time hybrid role is based in London, United Kingdom."
  ].join("\n");
  const titleNode = fakeElement({ text: title, attrs: { tag: "h2" } });
  const locationNode = fakeElement({
    text: "London, United Kingdom",
    attrs: { class: "sort-by-time posting-category location" }
  });
  const helper = loadHelper(makeDocument({
    title,
    company: "Palantir Technologies",
    description,
    documentTitle: `Palantir Technologies - ${title}`,
    descriptionSelector: ".posting-page .section-wrapper.page-full-width:not(.accent-section)",
    selectorMap: {
      "main": [],
      "[role='main']": [],
      "section": [],
      "h1": [],
      "[role='heading']": [],
      ".jobs-unified-top-card__job-title h1": [],
      ".job-details-jobs-unified-top-card__job-title": [],
      ".jobs-unified-top-card__job-title": [],
      ".jobs-details-top-card__job-title": [],
      ".posting-headline h2": [titleNode],
      ".jobs-unified-top-card__company-name a": [],
      ".job-details-jobs-unified-top-card__company-name": [],
      ".jobs-unified-top-card__company-name": [],
      ".jobs-details-top-card__company-url": [],
      "a[href*='/company/']": [],
      "[data-testid*='company' i]": [],
      ".company-name": [],
      ".employer-name": [],
      ".organisation-name": [],
      ".recruiter-name": [],
      "[class*='location' i]": [locationNode]
    },
    bodyText: `${title}\nLondon, United Kingdom\n${description}`
  }), "https://jobs.lever.co/palantir/f75cb0d2-6608-450b-848e-0f27937c930d");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Lever posting-page extraction should succeed");
  assert.equal(extracted.job.provider, "lever");
  assert.equal(extracted.job.title, title);
  assert.equal(extracted.job.company, "Palantir Technologies");
  assert.equal(extracted.job.location, "London, United Kingdom");
  assert.match(extracted.job.description, /Core Responsibilities/);
  assert.match(extracted.job.description, /What We Require/);
}

async function assertNonLinkedInSpaWaitsForExpandedContent() {
  const title = "Graduate Dynamic Analyst";
  const company = "Example Analytics";
  const partial = makeDocument({
    title,
    company,
    description: partialDynamicJobDescription(),
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\n${partialDynamicJobDescription()}`
  });
  const expanded = makeDocument({
    title,
    company,
    description: expandedDynamicJobDescription(),
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\n${expandedDynamicJobDescription()}`
  });
  const document = makeMutableDocument([partial, expanded]);
  const helper = loadHelper(document, "https://jobs.lever.co/example/graduate-dynamic-analyst");
  const initial = helper.extractCurrentJobForScan();
  assert.equal(initial.ok, true);
  assert.equal(initial.job.descriptionState, "unknown");
  assert.equal(initial.job.scanQuality, "partial_or_uncertain");
  setTimeout(() => document.__showState(1), 25);

  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 220,
    readinessWaitPollMs: 10,
    readinessQuietMs: 45
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.readinessWaitAttempted, true);
  assert.equal(extracted.readinessResolved, true);
  assert.equal(extracted.readinessResolvedReason, "expanded-job-content-ready");
  assert.equal(extracted.initialScanQuality, "partial_or_uncertain");
  assert.equal(extracted.postWaitScanQuality, "expanded_current_job");
  assert.equal(extracted.job.descriptionState, "expanded_likely");
  assert.equal(extracted.job.scanQuality, "expanded_current_job");
  assert.match(extracted.job.description, /application deadline/);

  const alreadyReady = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 220,
    readinessWaitPollMs: 10,
    readinessQuietMs: 45
  });
  assert.equal(alreadyReady.ok, true);
  assert.notEqual(alreadyReady.readinessWaitAttempted, true, "already-expanded pages should keep the immediate path");
}

async function assertGenericStablePartialContentKeepsPartialQuality() {
  const title = "Graduate Operations Coordinator";
  const company = "Northstar Labs";
  const description = partialDynamicJobDescription();
  const helper = loadHelper(makeDocument({
    title,
    company,
    description,
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\n${description}`
  }), "https://careers.northstarlabs.example/jobs/graduate-operations-coordinator");
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 180,
    readinessWaitPollMs: 10,
    readinessQuietMs: 35
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.readinessResolved, true);
  assert.equal(extracted.readinessResolvedReason, "stable-partial-job-content");
  assert.equal(extracted.readinessContentStable, true);
  assert.equal(extracted.job.descriptionState, "unknown");
  assert.equal(extracted.job.scanQuality, "partial_or_uncertain");
  assert.equal(extracted.readiness.descriptionState, "unknown");
  assert.equal(extracted.readiness.scanQuality, "partial_or_uncertain");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
}

async function assertNonLinkedInReadinessTimeoutFailsSafely() {
  const helper = loadHelper(makeDocument({
    title: "Graduate Loading Role",
    company: "Example Company",
    description: "Loading job details...",
    documentTitle: "Graduate Loading Role | Example Company",
    bodyText: "Graduate Loading Role Example Company Loading job details..."
  }), "https://example.wd3.myworkdayjobs.com/en-US/careers/job/loading-role");
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 45,
    readinessWaitPollMs: 10,
    readinessQuietMs: 25
  });
  assert.equal(extracted.ok, false);
  assert.equal(extracted.readinessWaitAttempted, true);
  assert.equal(extracted.readinessResolved, false);
  assert.equal(extracted.readinessResolvedReason, "job-content-stability-timeout");
  assert.equal(extracted.finalFailureAfterReadiness, true);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
}

function partialDynamicJobDescription() {
  return [
    "About the role",
    "You will support product operations, speak with customers, document requirements, and coordinate delivery across sales and engineering teams.",
    "Responsibilities include preparing weekly updates, maintaining trackers, checking data quality, and escalating delivery risks to stakeholders.",
    "Requirements include analytical thinking, clear written communication, spreadsheet confidence, organisation, and willingness to learn new systems."
  ].join("\n\n");
}

function expandedDynamicJobDescription() {
  return [
    partialDynamicJobDescription(),
    "You will also research recurring customer issues, summarise evidence for managers, and help improve the team processes used for launches and handovers.",
    "Benefits include structured onboarding, mentoring, hybrid working, pension, training, and a clear progression path into product operations.",
    "Location: London, hybrid. The role is full-time and has an application deadline of 30 June 2026."
  ].join("\n\n");
}

function assertWorkdayBrandIdentityBeatsOpaqueLegalEntity() {
  const description = [
    "G-Research is a leading quantitative research and technology firm.",
    validDescription(),
    "The role also requires practical business analytics experience, statistical modelling, SQL, Python, and communication with senior stakeholders."
  ].join("\n\n");
  const brandedLogo = fakeElement({ attrs: { tag: "img", alt: "G-Research" } });
  const careersHome = fakeElement({ attrs: { tag: "img", alt: " careers home" } });
  const helper = loadHelper(makeDocument({
    title: "Insight Analyst",
    company: "Alastair LLP",
    description,
    documentTitle: "Insight Analyst",
    bodyText: `Insight Analyst\nG-Research\n${description}`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: "Insight Analyst",
      hiringOrganization: { name: "Alastair LLP" },
      jobLocation: { address: { addressLocality: "London", addressCountry: "United Kingdom" } },
      description
    }],
    selectorMap: { "img[alt]": [careersHome, brandedLogo] }
  }), "https://gresearch.wd103.myworkdayjobs.com/g-research/job/London-UK/Insight-Analyst_R2570");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Workday JSON-LD job should scan");
  assert.equal(extracted.job.title, "Insight Analyst");
  assert.equal(extracted.job.company, "G-Research", "visible Workday employer brand must beat an opaque legal entity in JSON-LD");
}

function assertReadableEmbeddedAtsJobPostingScans() {
  const title = "Graduate Embedded Analyst";
  const company = "Example Analytics";
  const frameUrl = "https://careers.example.test/embedded/jobs/123456";
  const frameDocument = makeDocument({
    title,
    company,
    description: "Embedded job application",
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\n${validDescription()}`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title,
      url: frameUrl,
      hiringOrganization: { name: company },
      description: validDescription()
    }]
  });
  const frame = makeReadableIframe(frameDocument, frameUrl);
  const outerDocument = makeDocument({
    title,
    company,
    description: "Job application loading inside the embedded careers frame.",
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\nJob application`,
    selectorMap: { iframe: [frame] }
  });
  const outerUrl = "https://careers.example.test/jobs/graduate-embedded-analyst";
  const helper = loadHelper(outerDocument, outerUrl);
  const active = helper.extractActiveJobPosting(outerDocument, outerUrl);
  assert.equal(active.embeddedFrameUsed, true);
  assert.equal(active.extractionStrategy, "embedded_jsonld");
  assert.equal(active.embeddedFrameUrl, frameUrl);
  assert.equal(active.embeddedFrameIdentityScore >= 30, true);
  assert.equal(active.embeddedOuterIdentityScore >= 30, true);

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "positively identified readable embedded ATS job should scan");
  assert.equal(extracted.job.title, title);
  assert.equal(extracted.job.company, company);
  assert.equal(extracted.job.sourceUrl, outerUrl, "the outer current-job URL remains the scan source");
  assert.equal(extracted.job.embeddedFrameUsed, true);
  assert.match(extracted.job.description, /dashboard maintenance/);
}

function assertUnrelatedReadableEmbeddedFramesRejected() {
  const mismatchedFrameUrl = "https://careers.example.test/embedded/jobs/999999";
  const mismatchedFrameDocument = makeDocument({
    title: "Recommended Strategy Director",
    company: "Other Company",
    description: "Embedded recommended job",
    documentTitle: "Recommended Strategy Director | Other Company",
    bodyText: `Recommended Strategy Director\nOther Company\n${validDescription()}`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: "Recommended Strategy Director",
      url: mismatchedFrameUrl,
      hiringOrganization: { name: "Other Company" },
      description: validDescription()
    }]
  });
  const genericFrameUrl = "https://careers.example.test/widgets/company-profile";
  const genericFrameDocument = makeDocument({
    title: "Company profile",
    company: "Example Analytics",
    description: validDescription(),
    documentTitle: "Company profile",
    bodyText: validDescription()
  });
  const outerDocument = makeDocument({
    title: "Graduate Current Analyst",
    company: "Example Analytics",
    description: "The current job is still loading.",
    documentTitle: "Graduate Current Analyst | Example Analytics",
    bodyText: "Graduate Current Analyst Example Analytics Job loading",
    selectorMap: {
      iframe: [
        makeReadableIframe(mismatchedFrameDocument, mismatchedFrameUrl),
        makeReadableIframe(genericFrameDocument, genericFrameUrl)
      ]
    }
  });
  const outerUrl = "https://careers.example.test/jobs/graduate-current-analyst";
  const helper = loadHelper(outerDocument, outerUrl);
  const active = helper.extractActiveJobPosting(outerDocument, outerUrl);
  assert.equal(active.embeddedFrameUsed, undefined);
  assert.notEqual(active.jobTitle, "Recommended Strategy Director");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false, "mismatched structured and generic readable frames must remain fail-closed");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
}

function assertEmbeddedAtsJobPostingOnListingPageRejected() {
  const title = "Graduate Embedded Analyst";
  const company = "Example Analytics";
  const frameUrl = "https://careers.example.test/embedded/jobs/123456";
  const frameDocument = makeDocument({
    title,
    company,
    description: "Embedded job application",
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\n${validDescription()}`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title,
      url: frameUrl,
      hiringOrganization: { name: company },
      description: validDescription()
    }]
  });
  const listingText = "Search results Jobs found Filter by department Sort by Recommended jobs Similar jobs Apply now Apply now Apply now Apply now Apply now Apply now";
  const outerDocument = makeDocument({
    title,
    company,
    description: listingText,
    documentTitle: `${title} | Search jobs`,
    bodyText: listingText,
    jobCards: 6,
    selectorMap: { iframe: [makeReadableIframe(frameDocument, frameUrl)] }
  });
  const outerUrl = "https://careers.example.test/jobs/search";
  const helper = loadHelper(outerDocument, outerUrl);
  const active = helper.extractActiveJobPosting(outerDocument, outerUrl);
  assert.equal(active.embeddedFrameUsed, undefined, "listing classification must veto embedded candidates");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);

  const frameListingUrl = "https://careers.example.test/embedded/jobs/search?q=analyst";
  const frameListingDocument = makeDocument({
    title,
    company,
    description: listingText,
    documentTitle: `${title} | Search jobs`,
    bodyText: listingText,
    jobCards: 6,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title,
      url: frameListingUrl,
      hiringOrganization: { name: company },
      description: validDescription()
    }]
  });
  const directOuterDocument = makeDocument({
    title,
    company,
    description: "Job application loading inside the embedded careers frame.",
    documentTitle: `${title} | ${company}`,
    bodyText: `${title}\n${company}\nJob application`,
    selectorMap: { iframe: [makeReadableIframe(frameListingDocument, frameListingUrl)] }
  });
  const directHelper = loadHelper(directOuterDocument, "https://careers.example.test/jobs/graduate-embedded-analyst");
  const directActive = directHelper.extractActiveJobPosting();
  assert.equal(directActive.embeddedFrameUsed, undefined, "an embedded listing frame must not become the active posting");
  const directExtracted = directHelper.extractCurrentJobForScan();
  assert.equal(directExtracted.ok, false);
  assert.equal(directExtracted.backendCallAttempted, false);
  assert.equal(directExtracted.creditReservationReached, false);
  assert.equal(directExtracted.cost, 0);
}

function assertLinkedInSelectedVisibleCardParser() {
  const helper = loadHelper(makeLinkedInSelectedCardOnlyDocument({
    jobId: "4416085890",
    text: [
      "Graduate Sales Development Representative - London",
      "Leyton",
      "London, England, United Kingdom (Hybrid)",
      "Viewed · Promoted · Be an early applicant"
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4416085890&discover=recommended");
  const card = helper.extractLinkedInSelectedCardIdentity();
  assert.equal(card.selectedCardExtractionAttempted, true);
  assert.equal(card.selectedCardTitle, "Graduate Sales Development Representative - London");
  assert.equal(card.selectedCardCompany, "Leyton");
  assert.equal(card.selectedCardLocation, "London, England, United Kingdom (Hybrid)");
  assert.equal(card.selectedCardJobId, "4416085890");
  assert.equal(card.currentJobIdFromUrl, "4416085890");
  assert.equal(card.selectedCardCurrentJobIdMismatch, false);
}

function assertLinkedInSelectedCardLocationRejectsVerificationPollution() {
  const helper = loadHelper(makeLinkedInSelectedCardOnlyDocument({
    jobId: "4433890135",
    text: [
      "Graduate Sales Development Representative - London with verification",
      "Leyton",
      "Viewed · Promoted · Be an early applicant"
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135&discover=recommended");
  const card = helper.extractLinkedInSelectedCardIdentity();
  assert.equal(card.selectedCardTitle, "Graduate Sales Development Representative - London");
  assert.equal(card.selectedCardCompany, "Leyton");
  assert.equal(card.selectedCardLocation, "");
  assert.equal(card.selectedCardJobId, "4433890135");
}

function assertLinkedInSelectedCardCurrentJobIdMismatch() {
  const helper = loadHelper(makeLinkedInSelectedCardOnlyDocument({
    jobId: "4416085890",
    text: [
      "Graduate Sales Development Representative - London",
      "Leyton",
      "London, England, United Kingdom (Hybrid)"
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=9999999999&discover=recommended");
  const card = helper.extractLinkedInSelectedCardIdentity();
  assert.equal(card.selectedCardJobId, "4416085890");
  assert.equal(card.currentJobIdFromUrl, "9999999999");
  assert.equal(card.selectedCardCurrentJobIdMismatch, true);
  assert.equal((card.selectedCardRejectionReasons || []).includes("current-job-id-mismatch"), true);
}

function assertLinkedInChildFrameDescriptionCanExtractWithTopUrl() {
  const topUrl = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4416085890&discover=recommended";
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: "",
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London, United Kingdom",
    description: validDescription(),
    activeJobId: "4416085890"
  }), topUrl);
  const extracted = helper.extractCurrentJobForScan({ url: topUrl });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.company, "Example Analytics");
  assert.match(extracted.job.description, /Responsibilities include dashboard maintenance/);
}

function assertLinkedInFrameAggregationRelaxesAboutJobChildFrame() {
  const popup = loadPopupModule();
  const targetUrl = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135&discover=recommended";
  const aggregation = popup.aggregateLinkedInFrameExtractions([
    linkedInFrameResult({
      frameId: 0,
      isTopFrame: true,
      textContainsAboutJob: false,
      selectedCard: linkedInSelectedCardFixture()
    }),
    linkedInFrameResult({
      frameId: 21,
      isTopFrame: false,
      textContainsAboutJob: true,
      aboutJobBoundedText: [
        "About the job",
        "This graduate sales development representative role supports customer outreach, account research, prospect qualification, demo booking, CRM updates, and handover notes for account executives.",
        "Responsibilities include building target account lists, writing outbound emails, speaking with prospective customers, recording pipeline activity, and communicating next steps clearly.",
        "Requirements include strong communication, resilience, organisation, attention to detail, commercial curiosity, and interest in software sales or customer-facing work.",
        "Skills include stakeholder communication, written follow-up, CRM discipline, phone confidence, teamwork, and willingness to learn sales tools.",
        "More jobs",
        "Recommended jobs"
      ].join("\n"),
      rejectionReasons: ["about-the-job-anchor-missing", "not-active-right-column", "zero-size-candidate"]
    }),
    linkedInFrameResult({
      frameId: 22,
      isTopFrame: false,
      textContainsAboutJob: false,
      rejectionReasons: ["employer-overview-not-job-description"]
    })
  ], targetUrl);

  assert.equal(Boolean(aggregation.selected), true);
  assert.equal(aggregation.selected.ok, true);
  assert.equal(aggregation.selected.job.title, "Graduate Sales Development Representative - London");
  assert.equal(aggregation.selected.job.company, "Leyton");
  assert.equal(aggregation.selected.job.location, "");
  assert.equal(aggregation.selected.readiness.childFrameContainsAboutJob, true);
  assert.equal(aggregation.selected.readiness.currentJobIdFromUrl, "4433890135");
  assert.equal(aggregation.selected.readiness.selectedCardJobId, "4433890135");
  assert.equal(aggregation.selected.readiness.frameAggregationStatus, "selected_relaxed_about_job_frame");
  assert.equal(aggregation.selected.job.selectedExtractionPath, "linkedin_about_anchor_first");
  assert.equal(aggregation.selected.job.aboutTheJobFound, true);
  assert.equal(aggregation.selected.job.activeContainerType, "collection_right_detail_column");
  assert.equal(aggregation.selected.job.activePanelFound, true);
  assert.equal(aggregation.selected.readiness.finalMergedDescriptionLength > 0, true);
  assert.equal(aggregation.selected.readiness.backendScanAttempted, false);
  assert.equal(aggregation.selected.backendCallAttempted, false);
  assert.match(aggregation.selected.job.description, /Responsibilities include building target account lists/);
  assert.equal(/Recommended jobs|More jobs/.test(aggregation.selected.job.description), false);
}

function assertLinkedInFrameAggregationAcceptsIdentityBoundDirectChildFrame() {
  const popup = loadPopupModule();
  const targetUrl = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135&discover=recommended";
  const description = [
    "Responsibilities include researching accounts, preparing outreach, qualifying customer needs, booking meetings, and keeping CRM records accurate for the sales team.",
    "Requirements include strong written communication, resilience, organisation, attention to detail, and an interest in software sales and customer-facing work.",
    "The successful candidate will work with account executives, marketing colleagues, and product specialists to improve prospect handovers and weekly pipeline reporting.",
    "Experience in a university society, part-time role, internship, volunteering project, or other target-driven environment is welcome but not essential.",
    "This full-time position includes structured training, coaching, salary, commission, hybrid working, benefits, and a clear development route for an early-career applicant."
  ].join("\n\n");
  const aggregation = popup.aggregateLinkedInFrameExtractions([
    linkedInFrameResult({
      frameId: 0,
      isTopFrame: true,
      textContainsAboutJob: false,
      selectedCard: linkedInSelectedCardFixture()
    }),
    linkedInFrameResult({
      frameId: 31,
      isTopFrame: false,
      textContainsAboutJob: false,
      directDescriptionText: description,
      directDescriptionSelector: ".jobs-description-content__text",
      rejectionReasons: ["about-the-job-anchor-missing", "not-active-right-column"]
    })
  ], targetUrl);

  assert.equal(Boolean(aggregation.selected), true);
  assert.equal(aggregation.selected.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(aggregation.selected.job.aboutTheJobFound, false);
  assert.equal(aggregation.selected.job.activeContainerType, "collection_right_detail_column");
  assert.equal(aggregation.selected.job.currentJobIdFromUrl, "4433890135");
  assert.equal(aggregation.selected.job.roleSpecSignalScore >= 5, true);
  assert.equal(aggregation.selected.selectedFrameReason, "identity-bound-direct-description-child-frame");
  assert.match(aggregation.selected.job.description, /qualifying customer needs/);
  assert.equal(aggregation.selected.backendCallAttempted, false);
}

function assertLinkedInFrameAggregationBlocksContaminatedAboutJobChildFrame() {
  const popup = loadPopupModule();
  const targetUrl = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135&discover=recommended";
  const aggregation = popup.aggregateLinkedInFrameExtractions([
    linkedInFrameResult({
      frameId: 0,
      isTopFrame: true,
      textContainsAboutJob: false,
      selectedCard: linkedInSelectedCardFixture()
    }),
    linkedInFrameResult({
      frameId: 23,
      isTopFrame: false,
      textContainsAboutJob: true,
      aboutJobBoundedText: [
        "About the job",
        "Company overview",
        "Leyton is a growing organisation with a collaborative culture and employer brand story.",
        "Followers",
        "Company alumni work here"
      ].join("\n"),
      rejectionReasons: ["employer-overview-not-job-description", "not-active-right-column", "zero-size-candidate"]
    })
  ], targetUrl);

  assert.equal(Boolean(aggregation.selected), false);
  assert.equal(aggregation.blocked.code, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(aggregation.blocked.readiness.childFrameContainsAboutJob, true);
  assert.equal(aggregation.blocked.readiness.frameAggregationStatus, "blocked_no_valid_frame");
  assert.equal(aggregation.blocked.readiness.finalMergedDescriptionLength, 0);
  assert.equal(aggregation.blocked.readiness.backendScanAttempted, false);
  assert.equal(aggregation.blocked.backendCallAttempted, false);
  assert.equal(aggregation.blocked.creditReservationReached, false);
  assert.equal(aggregation.blocked.fallbackPrimaryAction, "open_full_job_page");
  assert.equal(aggregation.blocked.fallbackSecondaryAction, "paste_job_description");
  assert.equal(aggregation.blocked.directJobOpenRequired, true);
  assert.equal(aggregation.blocked.directJobUrl, "https://www.linkedin.com/jobs/view/4433890135/");
}

function assertLinkedInFrameAggregationDoesNotBlameUnrelatedIframe() {
  const popup = loadPopupModule();
  const targetUrl = "https://www.linkedin.com/jobs/view/4433890135/";
  const aggregation = popup.aggregateLinkedInFrameExtractions([
    linkedInFrameResult({
      frameId: 0,
      isTopFrame: true,
      textContainsAboutJob: false,
      selectedCard: linkedInSelectedCardFixture(),
      iframeProbeDetected: true,
      iframeProbeCount: 3
    })
  ], targetUrl);
  assert.equal(Boolean(aggregation.selected), false);
  assert.equal(aggregation.blocked.jobDescriptionUnavailableReason, "direct-description-container-unavailable");
  assert.notEqual(aggregation.blocked.error, "RoleSift found the job description in a frame Chrome could not read.");
}

async function assertLinkedInIframeEvidenceShowsFrameAccessMessage() {
  const helper = loadHelper(makeLinkedInIframeOnlyDocument(), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410135863&discover=recommended");
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 45,
    readinessWaitPollMs: 10
  });
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(extracted.iframeProbeDetected, true);
  assert.equal(extracted.readiness.iframeProbeDetected, true);
  assert.equal(extracted.error, "RoleSift can see that LinkedIn is displaying the job, but could not access the frame containing the job description. Try opening the full job page or paste the job description.");
  assert.equal(extracted.backendCallAttempted, false);
}

function assertNotificationChromeIsNotUsedAsTitle() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    description: validDescription(),
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    location: "Manchester, United Kingdom",
    documentTitle: "0 notifications | LinkedIn"
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.title, "Graduate Product Analyst");
  assert.equal(readiness.company, "Example Analytics");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Product Analyst");
  assert.notEqual(extracted.job.title, "0 notifications");
}

function assertNoPageAutomation() {
  assert.equal(source.includes(".click("), false, "safe current-job helper must not activate page controls");
  assert.equal(/scroll(?:To|By|IntoView)?\s*\(/.test(source), false, "safe current-job helper must not scroll the page");
  assert.equal(/location\.(?:assign|replace|href\s*=)/.test(source), false, "safe current-job helper must not navigate");
}

function assertRestrictedNoiseSelectorsPresent() {
  ["comment", "message", "recruiter", "profile", "recommend", "similar"].forEach((token) => {
    assert.match(source, new RegExp(`\\[class\\*='${token}' i\\]`), `${token} side sections should be removed before text extraction`);
    assert.match(source, new RegExp(`\\[id\\*='${token}' i\\]`), `${token} side sections should be removed before text extraction`);
  });
  assert.doesNotMatch(source, /\[(?:class|id)\*='advert' i\]/, "generic advert substring selectors must not remove real .job-advert containers");
  assert.match(source, /\.advertisement/, "explicit advertisement chrome should still be removed");
}

function assertReadinessAndExtractionStates() {
  const expanded = loadHelper(makeDocument({
    description: validDescription(),
    title: "Graduate Product Analyst",
    company: "Example Analytics"
  }));
  const expandedReadiness = expanded.getCurrentJobReadiness();
  assert.equal(expandedReadiness.descriptionState, "expanded_likely");
  assert.equal(expandedReadiness.canScanCurrentJob, true);
  const extracted = expanded.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.sourceMode, "user_initiated_expanded_current_job_scan");
  assert.equal(extracted.job.descriptionState, "expanded_likely");
  assert.equal(extracted.job.scanQuality, "expanded_current_job");
  assert.equal(extracted.job.extractionMethod, "user_initiated_expanded_dom");
  assert.match(extracted.job.description, /Responsibilities include dashboard maintenance/);
  assert.equal(extracted.job.description.includes("<html"), false);

  const collapsed = loadHelper(makeDocument({
    description: "About the role\nShort preview of the responsibilities. Read more to view the full advert.",
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    expansionButton: fakeElement({ text: "Read more", attrs: { "aria-expanded": "false" } })
  }));
  const collapsedReadiness = collapsed.getCurrentJobReadiness();
  assert.equal(collapsedReadiness.descriptionState, "collapsed_detected");
  assert.equal(collapsedReadiness.canScanCurrentJob, false);
  assert.match(collapsedReadiness.warning, /Open the full job description|LinkedIn job text|About the job/i);
  const collapsedExtract = collapsed.extractCurrentJobForScan();
  assert.equal(collapsedExtract.ok, false);
  assert.match(collapsedExtract.error, /Open the full job description|LinkedIn job text|About the job/i);

  const expandedWithControl = loadHelper(makeDocument({
    description: validDescription(),
    title: "Graduate Product Analyst",
    company: "Example Analytics",
    expansionButton: fakeElement({ text: "Read more", attrs: { "aria-expanded": "false" } })
  }));
  const expandedWithControlReadiness = expandedWithControl.getCurrentJobReadiness();
  assert.equal(expandedWithControlReadiness.descriptionState, "expanded_likely");
  assert.equal(expandedWithControlReadiness.canScanCurrentJob, true);

  const partialWithControl = loadHelper(makeDocument({
    description: [
      "About the job",
      "Overview:",
      "This associate role supports client research requests, coordinates expert calls, manages priorities, and communicates updates to clients.",
      "The team works in a hybrid full-time environment and needs strong organisation, curiosity, and clear written communication."
    ].join("\n\n"),
    title: "Associate, Client Service",
    company: "Guidepoint London",
    expansionButton: fakeElement({ text: "Read more", attrs: { "aria-expanded": "false" } }),
    jobCards: 6
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4399223954&discover=recommended");
  const partialWithControlReadiness = partialWithControl.getCurrentJobReadiness();
  assert.equal(partialWithControlReadiness.descriptionState, "collapsed_detected");
  assert.equal(partialWithControlReadiness.scanQuality, "partial_or_uncertain");
  assert.equal(partialWithControlReadiness.canScanCurrentJob, false);
  assert.match(partialWithControlReadiness.warning, /About the job/);
  const partialExtract = partialWithControl.extractCurrentJobForScan();
  assert.equal(partialExtract.ok, false);
  assert.equal(partialExtract.code, "LOW_CONFIDENCE_EXTRACTION");

  const linkedinProse = loadHelper(makeDocument({
    description: [
      "About the job",
      "Overview:",
      "The Client Service team connects Guidepoint's clients with subject-matter experts to make better business decisions. They take the time to understand each client's specific research needs and deliver experts close to the topic, often within hours.",
      "Play a vital role in Guidepoint's success.",
      "As an Associate on the Client Service team, you will support research projects, coordinate conversations, manage competing priorities, and communicate clearly with clients and internal teams.",
      "This full-time hybrid position is suited to someone organised, curious, and comfortable working quickly with stakeholders across different industries.",
      "Responsibilities include scoping client questions, tracking expert outreach, updating project records, and preparing clear handover notes under time pressure.",
      "Requirements include strong written communication, attention to detail, stakeholder confidence, and interest in business research or consulting."
    ].join("\n\n"),
    title: "Associate, Client Service",
    company: "Guidepoint London",
    jobCards: 6
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4399223954&discover=recommended");
  const linkedinProseReadiness = linkedinProse.getCurrentJobReadiness();
  assert.equal(linkedinProseReadiness.descriptionState, "expanded_likely");
  assert.equal(linkedinProseReadiness.canScanCurrentJob, true);

  const unknown = loadHelper(makeDocument({
    description: "Short role teaser. Read the full advert for more.",
    title: "Graduate Analyst",
    company: "Example Analytics"
  }));
  const unknownReadiness = unknown.getCurrentJobReadiness();
  assert.equal(unknownReadiness.descriptionState, "unknown");
  assert.equal(unknownReadiness.canScanCurrentJob, false);
  assert.match(unknownReadiness.warning, /Open the full job description|LinkedIn job description|About the job/i);

  const listing = loadHelper(makeDocument({
    description: Array.from({ length: 8 }, (_, index) => `Graduate Analyst ${index + 1}\nLondon\nApply`).join("\n"),
    title: "Jobs found",
    company: "",
    jobCards: 6
  }));
  const listingReadiness = listing.getCurrentJobReadiness();
  assert.equal(listingReadiness.descriptionState, "unknown");
  assert.equal(listingReadiness.canScanCurrentJob, false);
}

function assertLinkedInCollectionActiveDetailScans() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Sales Development Representative",
    company: "This Is Prime",
    location: "Central London | Hybrid Working",
    description: [
      "About the job",
      "Graduate Sales Development Representative",
      "Salary: GBP34,000 first year OTE GBP40,000-GBP50,000",
      "Location: Central London | Hybrid Working",
      validDescription()
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4415077371&discover=recommended");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.descriptionState, "expanded_likely");
  assert.equal(readiness.canScanCurrentJob, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /Responsibilities include|Salary:/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);

  const overviewHelper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Associate, Client Service",
    company: "Guidepoint London",
    location: "London, England, United Kingdom (Hybrid)",
    description: [
      "Role overview",
      "The Client Service team connects Guidepoint's clients with subject-matter experts so they can make better business decisions.",
      "Associates coordinate conversations, manage priorities, support research requests, and communicate updates across internal teams.",
      "This service role suits someone organised, curious, and comfortable moving quickly between client questions.",
      "You will learn how client research requests are scoped, identify the right experts to contact, document progress clearly, and help the team deliver accurate updates under deadline pressure.",
      "Requirements include strong written communication, attention to detail, confidence speaking with stakeholders, and an interest in business research, consulting, or client-facing work."
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4399223954&discover=recommended");
  const overviewReadiness = overviewHelper.getCurrentJobReadiness();
  assert.equal(overviewReadiness.canScanCurrentJob, true);
  assert.equal(overviewReadiness.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(overviewReadiness.directJobOpenRequired, false);
  assert.equal(overviewReadiness.directJobOpenIsOptional, false);
  const overviewExtracted = overviewHelper.extractCurrentJobForScan();
  assert.equal(overviewExtracted.ok, true);
  assert.equal(overviewExtracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.match(overviewExtracted.job.description, /Requirements include strong written communication/);
  assert.equal(overviewExtracted.job.description.includes("Top job picks for you"), false);

  const recommendationShellHelper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Entry Level SDR (HF1332962)",
    company: "Flourish",
    location: "London Area, United Kingdom",
    description: [
      "Entry Level SDR (HF1332962)",
      "Flourish",
      "London Area, United Kingdom",
      "GBP30,000-GBP35,000 + Uncapped Commission",
      "No Experience Needed | Full Training Included",
      "What You'll Be Doing",
      "Reaching out to potential customers by phone, email and LinkedIn. Figuring out what they need and qualifying opportunities. Booking meetings for the sales team.",
      "What They're Looking For",
      "Strong communicator. Positive energy and willingness to learn. Resilient, motivated and target-driven.",
      "You will receive structured coaching, practise commercial conversations, maintain accurate notes in the CRM, and work with account executives to understand which prospects are most relevant.",
      "The role is full-time in London with hybrid working, commission, progression support, and clear expectations around outreach quality, organisation, and customer follow-up."
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938");
  const recommendationExtracted = recommendationShellHelper.extractCurrentJobForScan();
  assert.equal(recommendationExtracted.ok, true);
  assert.equal(recommendationExtracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(recommendationExtracted.job.description.includes("Top job picks for you"), false);

  const feedHeadingHelper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Entry Level SDR (HF1332962)",
    company: "Flourish",
    location: "London Area, United Kingdom",
    documentTitle: "LinkedIn Jobs",
    description: [
      "Entry Level SDR (HF1332962)",
      "Flourish",
      "London Area, United Kingdom",
      "GBP30,000-GBP35,000 + Uncapped Commission",
      "No Experience Needed | Full Training Included",
      "What You'll Be Doing",
      "Reaching out to potential customers by phone, email and LinkedIn. Figuring out what they need and qualifying opportunities. Booking meetings for the sales team.",
      "What They're Looking For",
      "Strong communicator. Positive energy and willingness to learn. Resilient, motivated and target-driven.",
      "You will use CRM notes to track activity, follow a clear outbound process, and learn how to handle common customer questions with support from experienced team members.",
      "This full-time role includes training, hybrid working, commission, and progression for someone who can stay organised, communicate clearly, and keep improving their outreach."
    ].join("\n")
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938");
  const feedHeadingExtracted = feedHeadingHelper.extractCurrentJobForScan();
  assert.equal(feedHeadingExtracted.ok, true);
  assert.equal(feedHeadingExtracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(feedHeadingExtracted.job.description.includes("Top job picks for you"), false);

  const selectorOnlyFeedHelper = loadHelper(makeDocument({
    description: [
      "Top job picks for you",
      "436 results",
      "Sales & Business Development Graduate",
      "Mercer",
      "London, England, United Kingdom (Hybrid)",
      "Viewed Promoted Easy Apply",
      "Entry Level SDR (HF1332962)",
      "Flourish",
      "London, United Kingdom (On-site)",
      "Actively reviewing applicants Easy Apply",
      "Associate, Client Service",
      "Guidepoint London",
      "London, England, United Kingdom (Hybrid)",
      "Viewed Promoted Easy Apply",
      "Sales Trainee, Intern",
      "Tencent Cloud",
      "London, United Kingdom (On-site)",
      "Promoted Easy Apply"
    ].join("\n"),
    title: "Top job picks for you",
    company: "Jobs",
    documentTitle: "LinkedIn Jobs",
    descriptionSelector: ".jobs-details",
    jobCards: 6
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938");
  const selectorOnlyReadiness = selectorOnlyFeedHelper.getCurrentJobReadiness();
  assert.equal(selectorOnlyReadiness.canScanCurrentJob, false);
  const selectorOnlyExtracted = selectorOnlyFeedHelper.extractCurrentJobForScan();
  assert.equal(selectorOnlyExtracted.ok, false);
}

function assertLinkedInRouteResolverAndDirectJobRequired() {
  const helper = loadHelper(makeLinkedInFooterOnlyDocument(), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4416085890&discover=recommended");
  const route = helper.resolveLinkedInJobRoute("https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4416085890&discover=recommended");
  assert.equal(route.routeType, "jobs-collections-recommended");
  assert.equal(route.currentJobId, "4416085890");
  assert.equal(route.isDirectJobView, false);
  assert.equal(route.isCollectionOrSearchRoute, true);
  assert.equal(route.directJobUrl, "https://www.linkedin.com/jobs/view/4416085890/");

  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(readiness.directJobUrl, "https://www.linkedin.com/jobs/view/4416085890/");
  assert.equal(readiness.directJobOpenRequired, false);
  assert.equal(readiness.directJobOpenIsOptional, true);
  assert.equal(readiness.backendCallAttempted, false);
  assert.equal(readiness.cost, 0);
  assert.equal(readiness.onlyFooterCandidatesDetected, true);
  assert.equal(readiness.warning, "Could not confidently detect the LinkedIn 'About the job' section. Please paste the job description manually.");

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(extracted.directJobUrl, "https://www.linkedin.com/jobs/view/4416085890/");
  assert.equal(extracted.directJobOpenRequired, false);
  assert.equal(extracted.directJobOpenIsOptional, true);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.cost, 0);
  assert.equal(extracted.error, "Could not confidently detect the LinkedIn 'About the job' section. Please paste the job description manually.");

  const noCurrentJobHelper = loadHelper(makeLinkedInFooterOnlyDocument(), "https://www.linkedin.com/jobs/collections/recommended/?discover=recommended");
  const noCurrentJobExtracted = noCurrentJobHelper.extractCurrentJobForScan();
  assert.equal(noCurrentJobExtracted.ok, false);
  assert.equal(noCurrentJobExtracted.directJobUrl, undefined);
  assert.notEqual(noCurrentJobExtracted.code, "LINKEDIN_OPEN_DIRECT_JOB_REQUIRED");

  const zeroSizeHelper = loadHelper(makeLinkedInZeroSizePanelDocument(), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4416085890");
  const zeroReport = zeroSizeHelper.debugLinkedInExtraction();
  assert.equal(zeroReport.zeroSizeCandidateCount >= 1, true);
  assert.equal(zeroReport.activePanelFound, false);
  assert.equal(zeroReport.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
}

async function assertLinkedInReadinessWaitRetriesFooterOnlyPage() {
  const document = makeLinkedInDelayedDetailDocument();
  const helper = loadHelper(document, "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410135863&discover=recommended");
  const initial = helper.extractCurrentJobForScan();
  assert.equal(initial.ok, false);
  assert.equal(initial.code, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(initial.readiness.onlyFooterCandidatesDetected, true);
  setTimeout(() => document.__mountLinkedInDetail(), 25);

  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 250,
    readinessWaitPollMs: 20
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.readinessWaitAttempted, true);
  assert.equal(extracted.readinessResolved, true);
  assert.equal(extracted.initialOnlyFooterCandidatesDetected, true);
  assert.equal(extracted.postWaitAboutTheJobFound, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.match(extracted.job.description, /Responsibilities include maintaining dashboards/);
  assert.equal(extracted.job.description.includes("More jobs"), false);
}

async function assertLinkedInReadinessWaitTimesOutFooterOnlyPage() {
  const helper = loadHelper(makeLinkedInFooterOnlyDocument(), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410135863&discover=recommended");
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 45,
    readinessWaitPollMs: 10
  });
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(extracted.actionRequiredCode, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(extracted.error, "RoleSift could not find a visible job description on this page.");
  assert.equal(extracted.finalAutoScanState, "job_description_unavailable");
  assert.equal(extracted.fallbackPrimaryAction, "paste_job_description");
  assert.equal(extracted.fallbackSecondaryAction, "open_full_job_page");
  assert.equal(extracted.manualPasteCtaShown, true);
  assert.equal(extracted.directJobOpenIsOptional, true);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
  assert.equal(extracted.readiness.readinessWaitAttempted, true);
  assert.equal(extracted.readiness.readinessResolved, false);
  assert.equal(extracted.readiness.finalFailureAfterReadiness, true);
  assert.equal(extracted.readiness.postWaitOnlyFooterCandidatesDetected, true);
}

async function assertLinkedInReadinessWaitCompanyPromoOnlyUnavailable() {
  const helper = loadHelper(makeLinkedInCompanyPromoOnlyDocument(), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410135863&discover=recommended");
  const extracted = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 45,
    readinessWaitPollMs: 10
  });
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
  assert.equal(extracted.directJobOpenIsOptional, true);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
  assert.equal(extracted.readiness.fallbackPrimaryAction, "paste_job_description");
  assert.equal(extracted.readiness.finalAutoScanState, "job_description_unavailable");
  assert.equal((extracted.readiness.postWaitCandidateClassifications || []).some((item) => /company_promo|page_shell|zero_size/i.test(item)), true);
}

function assertLinkedInDirectSingleColumnMainWorkspaceScans() {
  const helper = loadHelper(makeLinkedInDirectSingleColumnDocument({
    title: "Entry-Level Sales Role",
    company: "Fresha",
    location: "London, England, United Kingdom",
    description: [
      "About the job",
      "Fresha is looking for an entry-level sales representative to support salons and wellness businesses across the UK.",
      "Responsibilities include prospecting new accounts, qualifying opportunities, booking demos, updating CRM records, and working with account executives on handover notes.",
      "Requirements include strong communication, resilience, attention to detail, curiosity, and interest in software sales or customer-facing work.",
      "Skills include organisation, outbound email, phone confidence, pipeline management, and willingness to learn tools such as Salesforce and HubSpot.",
      "This full-time London role offers structured training, salary, commission, benefits, hybrid working, and a clear graduate development path.",
      "The application process includes an initial screening call, a practical task, and a final interview with the sales leadership team.",
      "More jobs like this",
      "Graduate Account Executive",
      "Similar jobs"
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4402987230/");

  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, true);
  assert.equal(readiness.routeType, "direct_job");
  assert.equal(readiness.isDirectJobView, true);
  assert.equal(readiness.extractionMode, "linkedin_about_anchor_bounded");
  assert.equal(readiness.aboutAnchorSearchAttempted, true);
  assert.equal(readiness.directJobLayoutMode, "direct_job_about_anchor");
  assert.equal(readiness.activeContainerType, "direct_job_main_bounded_from_anchor");
  assert.equal(readiness.rightColumnRequired, false);
  assert.equal(readiness.rightColumnSkippedReason, "direct_job_anchor_first");
  assert.equal(readiness.aboutTheJobSearchScope, "about_job_bounded_parent");
  assert.equal(readiness.aboutTheJobFound, true);
  assert.match(readiness.aboutTheJobAnchorPath, /job-details|workspace/);
  assert.equal(readiness.aboutTheJobAnchorVisibility, "visible");
  assert.equal(readiness.aboutAnchorOnlyNodeTextLength >= 13, true);
  assert.match(readiness.aboutTheJobSelectedParentPath, /job-details|workspace/);
  assert.equal(readiness.aboutTheJobSelectedParentTextLength > readiness.aboutAnchorOnlyNodeTextLength, true);
  assert.match(readiness.aboutTheJobContainerTag, /^(?:main|section)$/);
  assert.equal(readiness.aboutTheJobContainerTextLength > 500, true);
  assert.equal(readiness.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(readiness.directJobOpenRequired, false);

  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(report.activeContainerType, "direct_job_main_bounded_from_anchor");
  assert.equal(report.rightColumnRequired, false);
  assert.equal(report.rightColumnSkippedReason, "direct_job_anchor_first");
  assert.equal(report.extraction.extractionMode, "linkedin_about_anchor_bounded");
  assert.equal(report.aboutTheJobFound, true);
  assert.equal(report.aboutTheJobAnchorVisibility, "visible");
  assert.equal(report.extraction.aboutTheJobSelectedParentTextLength > report.extraction.aboutAnchorOnlyNodeTextLength, true);
  assert.match(report.extraction.descriptionPreview, /entry-level sales representative|Responsibilities include/i);
  assert.equal(report.extraction.descriptionPreview.includes("Similar jobs"), false);

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(extracted.job.extractionMode, "linkedin_about_anchor_bounded");
  assert.equal(extracted.job.activeContainerType, "direct_job_main_bounded_from_anchor");
  assert.equal(extracted.job.rightColumnRequired, false);
  assert.equal(extracted.job.rightColumnSkippedReason, "direct_job_anchor_first");
  assert.equal(extracted.job.aboutTheJobFound, true);
  assert.equal(extracted.job.aboutTheJobAnchorVisibility, "visible");
  assert.equal(extracted.job.aboutTheJobSelectedParentTextLength > extracted.job.aboutAnchorOnlyNodeTextLength, true);
  assert.match(extracted.job.aboutTheJobContainerTag, /^(?:main|section)$/);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.match(extracted.job.description, /Responsibilities include prospecting new accounts/);
  assert.equal(/More jobs|Similar jobs|Graduate Account Executive/.test(extracted.job.description), false);
}

function assertLinkedInAuthenticatedDirectDescriptionWithoutAboutHeadingScans() {
  const helper = loadHelper(makeLinkedInDirectSingleColumnDocument({
    title: "Programme Support Specialist",
    company: "MJKDA Consulting",
    location: "New York, United States",
    description: [
      "Responsibilities include coordinating programme schedules, maintaining project records, preparing stakeholder updates, and following up on actions with delivery teams.",
      "Requirements include clear written communication, strong organisation, careful attention to detail, and confidence working with spreadsheets and shared reporting tools.",
      "The successful candidate will support client meetings, document decisions, identify missing inputs, and help managers keep several workstreams moving against agreed deadlines.",
      "Experience from an internship, university project, volunteering role, operations team, or customer-facing position is welcome, and structured onboarding will be provided.",
      "This full-time position offers salary, benefits, hybrid working, coaching, and a clear progression path for an early-career programme professional."
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4438360217/");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "direct identity-bound description should scan without an About heading");
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.publicGuestDirectJobEvidence, false);
  assert.equal(extracted.job.activeContainerType, "direct_job_main_container");
  assert.equal(extracted.job.aboutTheJobFound, false);
  assert.match(extracted.job.description, /coordinating programme schedules/);
}

function assertLinkedInPublicGuestDirectPageBeatsSimilarSearches() {
  const helper = loadHelper(
    makeLinkedInPublicGuestDirectDocument(),
    "https://www.linkedin.com/jobs/view/4398370231/"
  );
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "public LinkedIn guest job should scan");
  assert.equal(extracted.job.title, "Software Developer");
  assert.equal(extracted.job.company, "Example Consulting Inc.");
  assert.equal(extracted.job.location, "Albany, NY");
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.publicGuestDirectJobEvidence, true);
  assert.match(extracted.readiness.containerSelector, /show-more-less-html__markup/);
  assert.match(extracted.job.description, /transactional systems/);
  assert.equal(/Similar Searches|open jobs|J2EE Developer jobs/.test(extracted.job.description), false);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.equal(extracted.readiness.creditReservationReached, false);
}

function assertLinkedInPublicGuestShortIdentityBoundDescriptionScans() {
  const description = [
    "The position joins a small delivery team that helps partner organisations keep important work moving and communicates clearly when priorities change.",
    "Each week the person coordinates requests, prepares concise updates, checks information carefully, and supports colleagues as work moves from an initial question to a useful outcome.",
    "The work suits someone curious, organised, calm under pressure, and comfortable asking sensible questions when a brief is incomplete or a deadline changes.",
    "New joiners receive close guidance from senior colleagues and gradually take ownership of research notes, follow-up actions, meeting preparation, and clear handovers.",
    "Applicants should enjoy collaborative work, careful writing, practical problem solving, and learning how a professional services team delivers reliable work for its partners."
  ].join("\n\n");
  const helper = loadHelper(
    makeLinkedInPublicGuestDirectDocument({
      title: "Graduate Delivery Associate",
      company: "JSM Advisory",
      location: "London, United Kingdom",
      description
    }),
    "https://www.linkedin.com/jobs/view/4437729796/"
  );
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "identity-bound short direct description should scan");
  assert.equal(extracted.job.title, "Graduate Delivery Associate");
  assert.equal(extracted.job.company, "JSM Advisory");
  assert.equal(extracted.job.description.length >= 500, true);
  assert.equal(extracted.job.roleSpecSignalScore, 2);
  assert.equal(extracted.job.roleSpecSignalScore < 2.5, true);
  assert.equal(extracted.job.publicGuestDirectJobEvidence, true);
}

function assertLinkedInPublicGuestSparseIdentityBoundDescriptionScans() {
  const description = [
    "Aliquam tempus arcu dictum, pulvinar elit eu, auctor erat. In eget velit enim. Nunc auctor tortor quis urna dictum, a elementum mi congue.",
    "Etiam id auctor nunc. Integer ut erat blandit, vestibulum lectus ut, vehicula lectus. Morbi tincidunt sollicitudin erat sed adipiscing.",
    "Pellentesque et sapien interdum, fringilla nunc congue, facilisis nisl. Etiam id auctor nunc. Morbi tincidunt sollicitudin.",
    "Pellentesque et sapien interdum. Apply now!"
  ].join("\n\n");
  assert.equal(description.length >= 400 && description.length < 500, true);
  const helper = loadHelper(makeLinkedInPublicGuestDirectDocument({
    title: "Junior Backend Developer",
    company: "MJKD and Associates (MJKDA)",
    location: "Albany, New York Metropolitan Area",
    description
  }), "https://www.linkedin.com/jobs/view/4438360217/");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "exact identity-bound public description should scan even when the advert itself has sparse role vocabulary");
  assert.equal(extracted.job.publicGuestDirectJobEvidence, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.description.length >= 400 && extracted.job.description.length < 500, true);
  assert.equal(extracted.job.title, "Junior Backend Developer");
  assert.equal(extracted.job.company, "MJKD and Associates (MJKDA)");
}

function assertLinkedInPublicGuestSluggedDirectPageScans() {
  const sourceUrl = "https://www.linkedin.com/jobs/view/graduate-software-engineer-open-source-and-linux-at-example-4421815086";
  const helper = loadHelper(makeLinkedInPublicGuestDirectDocument({ location: "APJ" }), sourceUrl);
  const route = helper.resolveLinkedInJobRoute(sourceUrl);
  assert.equal(route.routeType, "direct_job");
  assert.equal(route.currentJobId, "4421815086");
  assert.equal(route.isDirectJobView, true);
  assert.equal(route.directJobUrl, "https://www.linkedin.com/jobs/view/4421815086/");

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "slugged public LinkedIn guest job should scan");
  assert.equal(extracted.job.title, "Software Developer");
  assert.equal(extracted.job.company, "Example Consulting Inc.");
  assert.equal(extracted.job.location, "APJ");
  assert.equal(extracted.job.sourceUrl, sourceUrl);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.publicGuestDirectJobEvidence, true);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.equal(extracted.readiness.creditReservationReached, false);
}

async function assertLinkedInLiberisPublicGuestDirectPageScans() {
  const sourceUrl = "https://uk.linkedin.com/jobs/view/software-engineer-at-liberis-4439279260";
  const description = liberisSoftwareEngineerDescription();
  const helper = loadHelper(makeLinkedInPublicGuestDirectDocument({
    title: "Software Engineer",
    company: "Liberis",
    location: "London, England, United Kingdom",
    description,
    similarJobText: [
      "Software Engineer - XBRL 2026",
      "Suade",
      "London, England, United Kingdom"
    ].join("\n")
  }), sourceUrl);

  const rawListValidation = helper.validateNoLeftListContamination({
    sourceUrl,
    routeType: "direct_job",
    isDirectJobView: true,
    publicGuestDirectJobEvidence: true,
    selectedExtractionPath: "linkedin_active_detail_panel",
    activeContainerType: "direct_job_main_container",
    jobTitle: "Software Engineer",
    companyName: "Liberis",
    jobDescription: description
  });
  assert.equal(rawListValidation.reasons.length, 0, "role-section headings inside the bounded Liberis advert must not be mistaken for unrelated job cards");

  const selectedCard = helper.extractLinkedInSelectedCardIdentity();
  assert.equal(selectedCard.selectedCardFound, false, "direct routes must not adopt an unrelated Similar Jobs card as active identity");
  assert.equal(selectedCard.currentJobIdFromUrl, "4439279260");
  assert.equal(selectedCard.selectedCardRejectionReasons.length, 1);
  assert.equal(selectedCard.selectedCardRejectionReasons[0], "direct-job-route-uses-top-card-identity");

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "the identity-bound Liberis public guest advert should scan");
  assert.equal(extracted.job.title, "Software Engineer");
  assert.equal(extracted.job.company, "Liberis");
  assert.equal(extracted.job.location, "London, England, United Kingdom");
  assert.equal(extracted.job.publicGuestDirectJobEvidence, true);
  assert.equal(extracted.job.currentJobIdFromUrl, "4439279260");
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.match(extracted.job.description, /What We Think You’ll Need/);
  assert.equal(extracted.job.description.includes("Software Engineer - XBRL 2026"), false);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.equal(extracted.job.creditReservationReached, false);

  const waited = await helper.extractCurrentJobForScanWithReadinessWait({
    readinessWaitMaxMs: 40,
    readinessWaitPollMs: 10
  });
  assert.equal(waited.ok, true, waited.error || "the ready direct guest advert must not be overwritten by the unavailable fallback");
  assert.equal(waited.readinessWaitAttempted, false);
  assert.equal(waited.readinessResolvedReason, "direct-job-fast-path-ready");
  assert.equal(waited.job.title, "Software Engineer");
  assert.equal(waited.job.company, "Liberis");

  const popup = loadPopupModule();
  const aggregation = popup.aggregateLinkedInFrameExtractions([{
    frameId: 0,
    result: {
      ...waited,
      frameContext: {
        isTopFrame: true,
        url: sourceUrl,
        documentReadyState: "complete",
        textContainsAboutJob: false,
        directDescriptionText: description,
        directDescriptionTextLength: description.length,
        directDescriptionSelector: ".show-more-less-html__markup",
        rawTextLength: description.length,
        iframeProbeDetected: false,
        iframeProbeCount: 0
      },
      selectedCard: {
        selectedCardExtractionAttempted: true,
        selectedCardTitle: "Software Engineer - XBRL 2026",
        selectedCardCompany: "Suade",
        selectedCardLocation: "London, England, United Kingdom",
        selectedCardJobId: "",
        currentJobIdFromUrl: "4439279260",
        selectedCardFound: true,
        selectedCardScore: 99
      }
    }
  }], sourceUrl);
  assert.equal(Boolean(aggregation.selected), true);
  assert.equal(aggregation.selected.job.title, "Software Engineer");
  assert.equal(aggregation.selected.job.company, "Liberis");
  assert.equal(aggregation.selected.readiness.selectedCardTitle, "");
  assert.equal(aggregation.selected.readiness.selectedCardCompany, "");
  assert.equal(aggregation.selected.readiness.frameAggregationStatus, "selected_valid_frame");
  assert.equal(aggregation.selected.job.backendCallAttempted, false);
}

function assertLinkedInAnchorOnlyNodeWalksToBoundedParent() {
  const body = [
    "About the job",
    "This operations role supports client reporting, customer updates, and weekly dashboard delivery.",
    "Responsibilities include coordinating stakeholder requests, maintaining accurate CRM records, preparing reports, and documenting changes for account teams.",
    "Requirements include written communication, Excel confidence, attention to detail, and experience in customer-facing or operations work.",
    "Skills include organisation, analysis, teamwork, prioritisation, and comfort learning tools such as Salesforce and HubSpot.",
    "This full-time London role includes salary, benefits, hybrid working, training, and progression for a graduate or entry-level candidate.",
    "More jobs like this",
    "Graduate Analyst",
    "Similar jobs"
  ].join("\n\n");
  const fixture = () => makeLinkedInDirectSingleColumnDocument({
    title: "Client Operations Associate",
    company: "Example Advisory",
    location: "London, England, United Kingdom",
    description: body,
    anchorOnlyAboutNode: true
  });
  const helper = loadHelper(fixture(), "https://www.linkedin.com/jobs/view/4415851314/");

  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, true);
  assert.equal(readiness.aboutTheJobFound, true);
  assert.equal(readiness.aboutAnchorOnlyNodeTextLength, 13);
  assert.equal(readiness.aboutTheJobSelectedParentTextLength > readiness.aboutAnchorOnlyNodeTextLength, true);
  assert.equal(readiness.extractedAboutJobLength >= 500, true);
  assert.equal(readiness.selectedExtractionPath, "linkedin_about_anchor_bounded");

  const extracted = loadHelper(fixture(), "https://www.linkedin.com/jobs/view/4415851314/").extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.aboutAnchorOnlyNodeTextLength, 13);
  assert.match(extracted.job.description, /Responsibilities include coordinating stakeholder requests/);
  assert.equal(/More jobs|Similar jobs|Graduate Analyst/.test(extracted.job.description), false);
}

function assertLinkedInDirectMissingAboutFailsWithoutOpenLoop() {
  const helper = loadHelper(makeLinkedInDirectSingleColumnDocument({
    title: "Entry-Level Sales Role",
    company: "Fresha",
    location: "London, England, United Kingdom",
    description: [
      "Role overview",
      "This role supports sales teams with customer research, CRM updates, and outbound prospecting.",
      "Responsibilities include pipeline updates, stakeholder communication, and weekly reporting.",
      "Requirements include organisation, written communication, and curiosity about software sales."
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4402987230/");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.routeType, "direct_job");
  assert.equal(readiness.isDirectJobView, true);
  assert.equal(readiness.directJobOpenRequired, false);
  assert.notEqual(readiness.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_REQUIRED");
  assert.equal(readiness.aboutTheJobFound, false);

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.notEqual(extracted.code, "LINKEDIN_OPEN_DIRECT_JOB_REQUIRED");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.cost, 0);
}

function assertLinkedInDirectHiddenAboutAnchorIgnored() {
  const helper = loadHelper(makeLinkedInDirectHiddenAboutAnchorDocument(), "https://www.linkedin.com/jobs/view/4402987230/");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.routeType, "direct_job");
  assert.equal(readiness.isDirectJobView, true);
  assert.equal(readiness.rightColumnRequired, false);
  assert.equal(readiness.directJobOpenRequired, false);
  assert.equal(readiness.aboutAnchorSearchAttempted, true);
  assert.equal(readiness.aboutTheJobFound, false);
  assert.equal(readiness.canScanCurrentJob, true);
  assert.equal(readiness.selectedExtractionPath, "linkedin_active_detail_panel");

  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.match(extracted.job.description, /Responsibilities include prospecting new accounts/);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.equal(extracted.job.cost, 0);
}

function assertLinkedInDirectHandoffBackToListUxState() {
  assert.match(popupHtml, /id="backToLinkedInListButton"/, "popup should render a direct-page back-to-list button");
  assert.match(popupJs, /saveLinkedInDirectJobHandoff\(/, "opening a direct job should store handoff state");
  assert.match(popupJs, /originalLinkedInListUrl/, "handoff state should include the original list URL");
  assert.match(popupJs, /backToLinkedInJobList\(/, "popup should navigate back to the stored list URL");
  assert.match(popupJs, /backToListAvailable/, "direct page context should expose back-to-list availability");
  assert.doesNotMatch(popupJs, /history\.back\(/, "popup should not rely on browser history for the back-to-list action");
}

function assertLinkedInTwoPaneRightPanelOnly() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Sales Development Representative (SDR)");
  assert.equal(extracted.job.company, "Decagon");
  assert.match(extracted.job.location, /London Area/);
  assert.match(extracted.job.description, /Responsibilities include|About Decagon/);
  for (const forbidden of ["Staffr", "Guidepoint London", "Tencent Cloud", "Mo\u00ebt Hennessy", "Top job picks for you", "Based on your profile"]) {
    assert.equal(extracted.job.description.includes(forbidden), false, `LinkedIn active description should not include ${forbidden}`);
  }
}

function assertLinkedInAboutJobStopsBeforeCompanyAndRecommendedModules() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London Area, United Kingdom",
    description: [
      "About the job",
      "Responsibilities include preparing weekly dashboards, coordinating stakeholder updates, documenting process changes, and checking data accuracy.",
      "Requirements include Excel, clear written communication, attention to detail, and comfort working with deadlines.",
      "Qualifications include a graduate degree or internship experience in operations, analytics, consulting, or a related business function.",
      "The successful candidate will manage recurring reporting cycles, follow up with colleagues on missing inputs, summarise operational risks, and keep project records clear for managers reviewing progress.",
      "About the company",
      "Example Analytics is a global organisation with shared values and a broad workplace culture.",
      "Recommended jobs",
      "People also viewed"
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4413906714");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.aboutJobStopBoundary, "About the company");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.description.includes("Example Analytics is a global organisation"), false);
  assert.equal(extracted.job.description.includes("Recommended jobs"), false);
}

function assertLinkedInBenefitsSentenceBeginningEmployeesIsPreserved() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Health Services Coordinator",
    company: "Broadview Health",
    location: "Albany, New York",
    description: [
      "About the job",
      "Responsibilities include coordinating patient service requests, maintaining accurate records, preparing weekly updates, and communicating follow-up actions to clinical and operational stakeholders.",
      "Requirements include clear written communication, attention to detail, confidence using spreadsheets, and experience supporting customers, colleagues, or community programmes.",
      "The successful candidate will manage recurring work, identify missing information, document decisions, and help the team deliver a reliable service across several active priorities.",
      "employees, including: Health, dental, and vision coverage; paid time off; retirement support; wellbeing resources; and structured professional development.",
      "This full-time role includes hybrid working, coaching, a competitive salary, and a clear progression path for someone beginning a career in health operations.",
      "Recommended jobs",
      "People also viewed"
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4428180361/");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.aboutJobStopBoundary, "Recommended jobs");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "benefits prose must not be mistaken for a module boundary");
  assert.match(extracted.job.description, /employees, including: Health, dental, and vision coverage/i);
  assert.match(extracted.job.description, /This full-time role includes hybrid working/);
}

function assertLinkedInBroadParentNarrowsToRightPanel() {
  const document = makeLinkedInTwoPaneDocument({
    leftText: `${linkedInLeftListText()}\n${linkedInLeftListText()}\n${linkedInLeftListText()}`,
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription(),
    directRightSelectors: false
  });
  const url = "https://www.linkedin.com/jobs/search/?currentJobId=12345";
  const helper = loadHelper(document, url);
  const located = helper.findLinkedInJobPostingContainer(document, url);
  assert.equal(Boolean(located.container), true);
  assert.match((located.container.root || located.container).id || located.path || located.selector || "", /active-job-details|job-details|jobs-search__job-details|jobs-details/);
  assert.doesNotMatch(located.path || located.selector || "", /^main$/);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Sales Development Representative (SDR)");
  assert.equal(extracted.job.company, "Decagon");
  assert.match(extracted.job.description, /Responsibilities include|About Decagon/);
  for (const forbidden of ["Staffr", "Guidepoint London", "Tencent Cloud", "Mo\u00ebt Hennessy", "Viewed", "Promoted"]) {
    assert.equal(extracted.job.description.includes(forbidden), false, `Broad parent narrowing should exclude ${forbidden}`);
  }
}

function assertLinkedInSeparateHeaderAndDescriptionContainers() {
  const document = makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription(),
    separateHeaderDescription: true,
    directRightSelectors: false
  });
  const helper = loadHelper(document, "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Sales Development Representative (SDR)");
  assert.equal(extracted.job.company, "Decagon");
  assert.match(extracted.job.description, /Responsibilities include|About Decagon/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInUnfamiliarAboutAnchorExtraction() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345";
  const document = makeLinkedInUnfamiliarAboutAnchorDocument({
    leftText: `${linkedInLeftListText()}\n${linkedInLeftListText()}`,
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription()
  });
  const helper = loadHelper(document, url);
  const debug = helper.debugLinkedInExtraction(document, url);
  assert.equal(debug.contentScriptLoaded, true);
  assert.equal(debug.provider, "linkedin");
  assert.equal(debug.aboutJobFound, true);
  assert.equal(debug.candidateCount > 0, true);
  assert.equal(debug.selectedContainerFound, true);
  assert.equal(debug.extraction.descriptionLength > 500, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Sales Development Representative (SDR)");
  assert.equal(extracted.job.company, "Decagon");
  assert.match(extracted.job.description, /Responsibilities include|About Decagon/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInVisibleTextNodeAnchorFindsPanelMissedByCandidates() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4402987230&discover=recommended";
  const document = makeLinkedInVisibleTextNodeOnlyRightPanelDocument();
  const helper = loadHelper(document, url);
  const report = helper.debugLinkedInExtraction(document, url);
  assert.equal(report.rawDocumentTextContainsAboutJob, true);
  assert.equal(report.treeWalkerTextContainsAboutJob, true);
  assert.equal(report.visibleTextNodeAboutJobCount >= 1, true);
  assert.equal(report.candidateDiscoveryCountBeforeFiltering <= 2, true);
  assert.equal(report.candidateDiscoveryCountAfterFiltering, 0);
  assert.equal(report.selectedContainerFound, true);
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.match(report.extraction.descriptionPreview, /AI-powered OS|Responsibilities include/i);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(extracted.job.directJobOpenIsOptional, false);
  assert.match(extracted.job.description, /Responsibilities include prospecting salons/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInZeroSizeAnchorParentWithVisibleTextScans() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4402987230&discover=recommended";
  const helper = loadHelper(makeLinkedInVisibleTextNodeOnlyRightPanelDocument({ zeroAnchorParent: true }), url);
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.visibleTextNodeAboutJobCount >= 1, true);
  assert.equal(report.selectedContainerFound, true);
  assert.equal((report.visibleAboutJobAnchors || []).some((anchor) => /visible-range|visible-nearby/.test(anchor.visibilityReason || "")), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /Requirements include clear communication/);
}

function assertLinkedInSplitNestedAboutAnchorScans() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4402987230&discover=recommended";
  const helper = loadHelper(makeLinkedInVisibleTextNodeOnlyRightPanelDocument({ splitAnchor: true }), url);
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.visibleTextNodeAboutJobCount >= 1, true);
  assert.equal((report.visibleAboutJobAnchors || []).some((anchor) => Number(anchor.textNodeCount || 0) >= 2), true);
  assert.equal(report.selectedContainerFound, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /Skills include organisation/);
}

function assertLinkedInSearchRightPanelVisibleAnchorScansInPlace() {
  const url = "https://www.linkedin.com/jobs/search/?currentJobId=4402987230&keywords=sales";
  const helper = loadHelper(makeLinkedInVisibleTextNodeOnlyRightPanelDocument(), url);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.routeType, "jobs-search");
  assert.equal(extracted.job.directJobOpenIsOptional, false);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.match(extracted.job.description, /booking demos/);
}

function assertLinkedInFooterAboutJobAnchorIgnored() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4402987230&discover=recommended";
  const helper = loadHelper(makeLinkedInFooterAboutJobAnchorDocument(), url);
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rawDocumentTextContainsAboutJob, true);
  assert.equal(report.visibleTextNodeAboutJobCount, 0);
  assert.equal((report.rejectedAboutJobAnchors || []).some((anchor) => /footer|navigation/i.test((anchor.reasons || []).join(" "))), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.cost, 0);
}

function assertLinkedInViewportProbeFindsRightPanelAnchor() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4402987230&discover=recommended";
  const document = makeLinkedInVisibleTextNodeOnlyRightPanelDocument({ viewportProbeOnly: true });
  const helper = loadHelper(document, url);
  const report = helper.debugLinkedInExtraction(document, url);
  assert.equal(report.visibleTextNodeAboutJobCount, 0);
  assert.equal(report.viewportRightPanelProbe.aboutJobAnchorCount >= 1, true);
  assert.equal(report.selectedContainerFound, true);
  assert.equal((report.elementFromPointSamples || []).some((sample) => /About the job|Fresha/i.test(sample.textPreview || "")), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /entry-level sales representative/);
}

function assertLinkedInPanelBoundProseWithoutOldMeaningfulGateScans() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930&discover=recommended";
  const helper = loadHelper(makeLinkedInUnfamiliarAboutAnchorDocument({
    leftText: linkedInLeftListText(),
    title: "Operations Coordinator",
    company: "Example Advisory",
    location: "London Area, United Kingdom",
    description: panelBoundReadableTextWithoutTidySignals()
  }), url);
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.helperVersion, "active-job-visible-anchor-v1");
  assert.equal(report.selectedContainerFound, true);
  assert.equal(report.finalFailureCode, "");
  assert.equal(report.extraction.title, "Operations Coordinator");
  assert.equal(report.extraction.company, "Example Advisory");
  assert.equal(report.extraction.descriptionPositiveReasons.includes("panel-bound-readable-prose"), true);
  assert.equal(report.extraction.descriptionLength >= 500, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Operations Coordinator");
  assert.equal(extracted.job.company, "Example Advisory");
  assert.match(extracted.job.description, /manage weekly onboarding plans/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInActivePanelResolverRejectsStrongMissingHeaderBody() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    description: decagonSdrDescription()
  }), "https://www.linkedin.com/jobs/search/?currentJobId=12345");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.primaryExtractorStatus, "accepted");
  assert.equal(report.extraction.fallbackExtractorStatus, "disabled");
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(report.extraction.broadDomFallbackUsed, false);
  assert.equal(report.extraction.aboutTheJobFound, true);
  assert.equal(report.extraction.extractedAboutJobLength >= 500, true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.match(extracted.job.description, /Responsibilities include/);
}

function assertLinkedInHashedVisibleDetailPanelScans() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930&discover=recommended";
  const document = makeLinkedInHashedDetailDocument({
    leftText: `${linkedInLeftListText()}\n${linkedInLeftListText()}`,
    title: "Client Operations Associate",
    company: "Example Advisory",
    location: "London Area, United Kingdom",
    description: readableLinkedInCurrentJobWithoutHeadingsText(),
    activeJobId: "4410613930"
  });
  const helper = loadHelper(document, url);
  const debug = helper.debugLinkedInExtraction(document, url);
  assert.equal(debug.helperVersion, "active-job-visible-anchor-v1");
  assert.equal(debug.routeType, "jobs-collections-recommended");
  assert.equal(debug.selectedContainerFound, true);
  assert.equal(debug.extraction.title, "Client Operations Associate");
  assert.equal(debug.extraction.company, "Example Advisory");
  assert.equal(debug.extraction.descriptionLength > 500, true);
  assert.equal(debug.extraction.descriptionPreview.includes("Top job picks for you"), false);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Client Operations Associate");
  assert.equal(extracted.job.company, "Example Advisory");
  assert.match(extracted.job.description, /support daily client operations/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInHeaderCandidateUsesGenericSiblingBody() {
  const url = "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930&discover=recommended";
  const helper = loadHelper(makeLinkedInHeaderOnlySelectorWithGenericBodyDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Client Success Associate",
    company: "Example Advisory",
    location: "London Area, United Kingdom",
    description: readableLinkedInCurrentJobWithoutHeadingsText(),
    activeJobId: "4410613930"
  }), url);
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.selectedContainerFound, true);
  assert.equal(report.extraction.title, "Graduate Client Success Associate");
  assert.equal(report.extraction.company, "Example Advisory");
  assert.equal(report.extraction.descriptionSourceCategory, "linkedin-about-the-job-anchor");
  assert.match(report.extraction.descriptionSourcePath, /_rightPane|_bodycopy/);
  assert.equal(report.extraction.descriptionPreview.includes("Top job picks for you"), false);
  assert.equal(report.extraction.descriptionPositiveReasons.includes("panel-bound-readable-prose"), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /support daily client operations/);
  assert.equal(extracted.job.description.includes("Apply\nSave"), false);
}

function assertLinkedInHiddenStalePanelIgnored() {
  const helper = loadHelper(makeLinkedInHashedDetailDocument({
    leftText: linkedInLeftListText(),
    title: "Visible Product Analyst",
    company: "Visible Analytics",
    location: "London Area, United Kingdom",
    description: readableLinkedInCurrentJobWithoutHeadingsText(),
    activeJobId: "4410613930",
    hiddenStalePanel: {
      title: "Stale Sales Representative",
      company: "Hidden Corp",
      location: "Manchester, United Kingdom",
      description: decagonSdrDescription(),
      activeJobId: "1111111111"
    }
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4410613930&discover=recommended");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Visible Product Analyst");
  assert.equal(extracted.job.company, "Visible Analytics");
  assert.equal(extracted.job.description.includes("Hidden Corp"), false);
  assert.equal(extracted.job.description.includes("Stale Sales Representative"), false);
}

function assertLinkedInUrlAndVisiblePanelIdConflictFailsClosed() {
  const helper = loadHelper(makeLinkedInHashedDetailDocument({
    leftText: linkedInLeftListText(),
    title: "Old Graduate Analyst",
    company: "Old Analytics",
    location: "London, United Kingdom",
    description: readableLinkedInCurrentJobWithoutHeadingsText(),
    activeJobId: "1111111111"
  }), "https://www.linkedin.com/jobs/search/?currentJobId=2222222222");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false, "URL Job B with only visible DOM Job A must fail closed");
  assert.equal(extracted.backendCallAttempted, false);
  assert.equal(extracted.creditReservationReached, false);
  assert.notEqual(extracted.job?.providerJobId, "1111111111", "the stale panel ID must never replace the URL-selected ID");
}

function assertLinkedInSimultaneousOldAndNewVisiblePanelsUseUrlIdentity() {
  const helper = loadHelper(makeLinkedInHashedDetailDocument({
    leftText: linkedInLeftListText(),
    title: "New Product Analyst",
    company: "New Analytics",
    location: "Bristol, United Kingdom",
    description: readableLinkedInCurrentJobWithoutHeadingsText(),
    activeJobId: "2222222222",
    hiddenStalePanel: {
      title: "Old Sales Analyst",
      company: "Old Commercial",
      location: "London, United Kingdom",
      description: decagonSdrDescription(),
      activeJobId: "1111111111"
    },
    stalePanelVisible: true
  }), "https://www.linkedin.com/jobs/search/?currentJobId=2222222222");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "the URL-bound new panel should win while the old panel remains mounted");
  assert.equal(extracted.job.title, "New Product Analyst");
  assert.equal(extracted.job.company, "New Analytics");
  assert.equal(extracted.job.providerJobId, "2222222222");
  assert.doesNotMatch(extracted.job.description, /Old Sales Analyst|Old Commercial|About Decagon/);
}

function assertLinkedInReverseTransitionKeepsShortActivePanelAtomic() {
  const activeDescription = [
    "About the job",
    "The reopened listing asks candidates to maintain outbound sales sequences, update CRM records, qualify leads, and prepare pipeline reports.",
    "Responsibilities include prospect research, weekly forecasting, stakeholder updates, and commercial administration.",
    "Requirements include communication, organisation, spreadsheet confidence, and interest in business development.",
    "This complete active panel is deliberately shorter than the legacy expanded-description threshold."
  ].join("\n");
  const helper = loadHelper(makeLinkedInHashedDetailDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Sales Analyst",
    company: "Old Commercial",
    location: "London, United Kingdom",
    description: activeDescription,
    activeJobId: "1111111111",
    hiddenStalePanel: {
      title: "Graduate Product Analyst",
      company: "New Analytics",
      location: "Bristol, United Kingdom",
      description: readableLinkedInCurrentJobWithoutHeadingsText(),
      activeJobId: "2222222222"
    },
    stalePanelVisible: true
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=1111111111");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "the reopened URL-bound panel should remain an atomic extraction root");
  assert.equal(extracted.job.title, "Graduate Sales Analyst");
  assert.equal(extracted.job.company, "Old Commercial");
  assert.equal(extracted.job.providerJobId, "1111111111");
  assert.match(extracted.job.description, /maintain outbound sales sequences/);
  assert.doesNotMatch(extracted.job.description, /Graduate Product Analyst|New Analytics|support daily client operations/);
}

function assertLinkedInHeaderWithoutDescriptionFailsSpecifically() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: "Apply\nSave\nHybrid\nFull-time"
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(readiness.directJobOpenIsOptional, true);
  assert.match(readiness.warning, /About the job|paste/i);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
}

function assertLinkedInDiagnosticsAvailable() {
  assert.match(source, /function debugLinkedInExtraction/, "safe helper should expose a LinkedIn extraction diagnostic function");
  assert.match(source, /__ROLESIFT_DEBUG_LINKEDIN_EXTRACTION/, "safe helper should install a developer debug command");
  assert.match(source, /ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_V4/, "safe helper should expose the latest diagnostic message type");
  assert.match(source, /RoleSift LinkedIn extraction debug/, "diagnostics should use the required debug group label");
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.contentScriptLoaded, true);
  assert.equal(report.helperVersion, "active-job-visible-anchor-v1");
  assert.equal(report.provider, "linkedin");
  assert.equal(report.currentJobId, "12345");
  assert.equal(report.aboutJobFound, true);
  assert.equal(report.documentContainsAboutJob, true);
  assert.equal(report.extractorFunctionCalled, true);
  assert.equal(report.selectedContainerFound, true);
  assert.match(report.selectedCandidatePath, /jobs-search__job-details|jobs-details|job-details/i);
  assert.equal(report.extraction.title, "Sales Development Representative (SDR)");
  assert.equal(report.extraction.company, "Decagon");
  assert.equal(report.extraction.descriptionLength > 500, true);
  assert.ok(Array.isArray(report.candidates));
  assert.equal(report.candidates.some((candidate) => candidate.shortPreview && candidate.shortPreview.length > 150), false);
  assert.equal(typeof report.extraction.roleSpecSignalScore, "number");
  assert.ok(Array.isArray(report.extraction.structuralJobBodyReasons));
  assert.match(report.extraction.moduleClassification, /job_body|unknown/);
  assert.ok(Array.isArray(report.extraction.candidateAcceptanceGates));
  assert.ok(Array.isArray(report.extraction.failedAcceptanceGates));
  assert.equal(typeof report.extraction.selectedCandidateWhy, "string");
  assert.equal(typeof report.candidates[0]?.domPathPreview, "string");
  assert.ok(Array.isArray(report.candidates[0]?.ancestorLabels));
}

function assertRuntimeScannerDebugPanelAvailable() {
  const popupSource = `${popupHtml}\n${popupJs}`;
  assert.doesNotMatch(popupHtml, /scannerDebugPanel|scannerDebugToggle|Scanner debug:/i, "scanner diagnostics must not appear in the user-facing sidebar UI");
  assert.match(popupSource, /localStorage\.getItem\("rolesift_debug_scanner"\) === "1"/, "scanner debug panel should be gated by the localStorage debug flag");
  assert.match(popupSource, /__ROLESIFT_SCANNER_DEBUG_STATE__/, "popup should publish central scanner debug state for runtime inspection");
  assert.match(popupSource, /scannerBuildMarker/, "debug panel should expose a build marker");
  assert.match(popupSource, /descriptionPreview[\s\S]*slice\(0, 120\)/, "frontend payload debug previews should be capped");
  assert.match(source, /ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT_V1/, "content helper should support the snapshot debug message");
  assert.match(source, /createLinkedInExtractionSnapshot/, "content helper should build safe LinkedIn extraction snapshots");
  assert.match(source, /replayLinkedInExtractionSnapshot/, "content helper should expose snapshot replay logic");
  assert.match(popupSource, /finalFailureCode/, "debug panel should expose the exact final failure code");
  assert.match(source, /__ROLESIFT_SCANNER_DEBUG_STATE__/, "content helper should publish scanner debug state when debug mode is enabled");
}

function assertLinkedInClearDescriptionWithoutAboutLabel() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: `${linkedInLeftListText()}\n${linkedInLeftListText()}`,
    title: "Customer Success Associate",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: [
      "Responsibilities",
      "You will support customers, coordinate implementation plans, communicate product updates, and work with engineering teams to resolve issues.",
      "Requirements",
      "The role needs strong written communication, curiosity, organisation, customer empathy, and the ability to learn technical product concepts quickly.",
      "Qualifications",
      "Graduate candidates with internship, support, operations, or sales experience are welcome. Benefits include coaching, hybrid working, and progression.",
      "You will manage customer notes, prepare internal updates, identify blockers early, and help the team deliver a consistent onboarding experience across several active accounts.",
      "The hiring manager is looking for someone who can prioritise tasks, ask clear questions, document decisions, and stay calm when implementation timelines change."
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/search/?currentJobId=12345");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.aboutTheJobFound, false);
  assert.match(extracted.job.description, /You will support customers/);
  assert.equal(extracted.job.description.includes("Top job picks for you"), false);
}

function assertLinkedInCurrentJobIdDoesNotSelectLeftCard() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: decagonSdrDescription(),
    activeJobId: "12345",
    leftCurrentJobCard: true,
    directRightSelectors: true
  }), "https://www.linkedin.com/jobs/search/?currentJobId=12345");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.company, "Decagon");
  assert.equal(extracted.job.description.includes("Guidepoint London"), false);
}

function assertLinkedInCompanyPromoExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: badLinkedInCompanyPromoText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4413906714&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.linkedInExtractionRejectedReason, "company_promo_or_recommended_content");
  assert.equal(report.extraction.contaminationReasons.includes("company_promo_or_recommended_content"), true);
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.code, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
}

function assertLinkedInExactBaePromoAlumniExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: exactBaePromoAlumniText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411324629&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.finalFailureCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("company_promo_or_recommended_content"), true);
  assert.equal(report.topRejectedCandidateReasons.includes("employee-count-near-start"), true);
  assert.equal(report.topRejectedCandidateReasons.includes("company-alumni-marker"), true);
  assert.match(report.topRejectedCandidatePreview, /BAE Systems10001\+ employees/);
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.notEqual(readiness.warning, "");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInExactBaeCompanyCultureExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: exactBaeCulturePromoText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411463110&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.finalFailureCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("company_promo_or_recommended_content"), true);
  assert.equal(report.topRejectedCandidateReasons.includes("linkedin-company-culture-block"), true);
  assert.equal(report.topRejectedCandidateReasons.includes("weak-job-signals-company-culture"), true);
  assert.equal(report.topCandidatePreviews.some((preview) => /A welcoming workplaceThis is a place/.test(preview)), true);
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.selectedExtractionPath, "rejected");
  assert.equal(readiness.topRejectedCandidateReasons.includes("linkedin-company-culture-block"), true);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInExactHcaEmployerOverviewExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: exactHcaEmployerOverviewText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("employer-overview-not-job-description"), true);
  assert.equal(report.topRejectedCandidateReasons.includes("weak-job-signals-employer-overview"), true);
  assert.equal(report.topCandidatePreviews.some((preview) => /Why choose HCA UK/.test(preview)), true);
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.selectedExtractionPath, "rejected");
  assert.equal(readiness.actionRequiredCode, "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInExactArupEmployerOverviewExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: exactArupEmployerOverviewText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("employer-overview-not-job-description"), true);
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInGenericEmployerOverviewExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: genericEmployerOverviewText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("employer-overview-not-job-description"), true);
  assert.equal(report.extraction.fallbackExtractorStatus, "disabled");
  assert.equal(report.extraction.selectedCandidateAccepted, false);
  assert.equal(report.extraction.selectedExtractionPath, "rejected");
  const readiness = helper.getCurrentJobReadiness();
  assert.equal(readiness.canScanCurrentJob, false);
  assert.equal(readiness.selectedExtractionPath, "rejected");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInGenericCompanyPurposeExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: genericCompanyPurposeText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("employer-overview-not-job-description"), true);
  assert.equal(report.extraction.selectedCandidateAccepted, false);
  assert.equal(report.extraction.selectedExtractionPath, "rejected");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInGenericCultureSectionExtractionRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: genericCompanyCultureText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.rejectedCandidateCount > 0, true);
  assert.equal(report.topRejectedCandidateReasons.includes("linkedin-company-culture-block"), true);
  assert.equal(report.extraction.selectedCandidateAccepted, false);
  assert.equal(report.extraction.selectedExtractionPath, "rejected");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInUnknownIdentityStrongRoleSpecRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: strongUnknownIdentityRoleSpecText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.fallbackExtractorStatus, "disabled");
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(report.extraction.broadDomFallbackUsed, false);
  assert.equal(report.extraction.title || "", "");
  assert.equal(report.extraction.company || "", "");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.equal(extracted.job.title, "Unknown role");
  assert.equal(extracted.job.company, "Unknown company");
  assert.match(extracted.job.description, /Responsibilities include/);
}

function assertLinkedInMixedEmployerOverviewWithWeakRoleDetailsRejected() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "",
    company: "",
    location: "",
    documentTitle: "LinkedIn Jobs",
    description: mixedEmployerOverviewWithWeakRoleDetailsText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.fallbackExtractorStatus, "disabled");
  assert.equal(report.extraction.selectedCandidateAccepted, false);
  assert.equal(report.extraction.selectedExtractionPath, "rejected");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false);
  assert.equal(extracted.job, undefined);
}

function assertLinkedInMixedEmployerOverviewWithStrongRoleDetailsRejectedWithoutAboutAnchor() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Operations Analyst",
    company: "ExampleCorp",
    location: "London, United Kingdom",
    documentTitle: "LinkedIn Jobs",
    description: mixedEmployerOverviewWithStrongRoleDetailsText()
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.title, "Graduate Operations Analyst");
  assert.equal(report.extraction.company, "ExampleCorp");
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_active_detail_panel");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.selectedExtractionPath, "linkedin_active_detail_panel");
  assert.match(extracted.job.description, /Responsibilities include preparing weekly operations reports/);
}

function assertLinkedInPromoCandidateContinuationSelectsValidJobBody() {
  const document = makeLinkedInPromoThenValidDetailDocument({
    promoText: exactBaePromoAlumniText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London Area, United Kingdom",
    description: validDescription()
  });
  const helper = loadHelper(document, "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411324629&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(report.extraction.broadDomFallbackUsed, false);
  assert.equal(report.extraction.title, "Graduate Operations Analyst");
  assert.equal(report.extraction.company, "Example Analytics");
  assert.match(report.extraction.descriptionPreview, /analyse product usage|Responsibilities include/);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.description.includes("BAE Systems10001+ employees"), false);
}

function assertLinkedInCultureCandidateContinuationSelectsValidJobBody() {
  const document = makeLinkedInPromoThenValidDetailDocument({
    promoText: exactBaeCulturePromoText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London Area, United Kingdom",
    description: validDescription()
  });
  const helper = loadHelper(document, "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4411463110&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(report.extraction.broadDomFallbackUsed, false);
  assert.equal(report.extraction.title, "Graduate Operations Analyst");
  assert.equal(report.extraction.company, "Example Analytics");
  assert.match(report.extraction.descriptionPreview, /analyse product usage|Responsibilities include/);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.description.includes("A welcoming workplaceThis is a place"), false);
}

function assertLinkedInEmployerOverviewCandidateContinuationSelectsValidJobBody() {
  const document = makeLinkedInPromoThenValidDetailDocument({
    promoText: exactHcaEmployerOverviewText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London Area, United Kingdom",
    description: validDescription()
  });
  const helper = loadHelper(document, "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4391741635&discover=recommended");
  const report = helper.debugLinkedInExtraction();
  assert.equal(report.extraction.selectedExtractionPath, "linkedin_about_anchor_bounded");
  assert.equal(report.extraction.broadDomFallbackUsed, false);
  assert.equal(report.extraction.title, "Graduate Operations Analyst");
  assert.equal(report.extraction.company, "Example Analytics");
  assert.match(report.extraction.descriptionPreview, /analyse product usage|Responsibilities include/);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.description.includes("Why choose HCA UK"), false);
}

function assertLinkedInOpportunitySentenceStillAccepted() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London, United Kingdom",
    description: [
      "About the job",
      "This is an opportunity to support a growing operations team while learning how client reporting, process improvement, and data quality work in practice.",
      "Responsibilities include preparing weekly dashboards, coordinating stakeholder updates, documenting process changes, and checking data accuracy.",
      "Requirements include Excel, clear written communication, attention to detail, and comfort working with deadlines.",
      "Qualifications include a graduate degree or internship experience in operations, analytics, consulting, or a related business function."
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4413906714");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.company, "Example Analytics");
  assert.match(extracted.job.description, /opportunity to support/);
}

function assertLinkedInCultureMentionLaterStillAccepted() {
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Graduate Operations Analyst",
    company: "Example Analytics",
    location: "London, United Kingdom",
    description: [
      "About the job",
      "Responsibilities include preparing weekly dashboards, coordinating stakeholder updates, documenting process changes, and checking data accuracy.",
      "Requirements include Excel, clear written communication, attention to detail, and comfort working with deadlines.",
      "The organisation also values inclusive culture and belonging, but this sits inside a full role specification rather than replacing the job advert.",
      "Qualifications include a graduate degree or internship experience in operations, analytics, consulting, or a related business function.",
      "The successful candidate will manage recurring reporting cycles, follow up with colleagues on missing inputs, summarise operational risks, and keep project records clear for managers reviewing progress."
    ].join("\n\n")
  }), "https://www.linkedin.com/jobs/view/4411463110");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Operations Analyst");
  assert.equal(extracted.job.company, "Example Analytics");
  assert.match(extracted.job.description, /inclusive culture/);
}

function assertLinkedInCollapsedAndContaminatedFixtures() {
  const collapsed = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: "About the job\nShort preview of the Decagon sales role. Read more to view the full advert.",
    collapsed: true
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const collapsedReadiness = collapsed.getCurrentJobReadiness();
  assert.equal(collapsedReadiness.canScanCurrentJob, false);
  assert.equal(collapsedReadiness.descriptionState, "collapsed_detected");

  const contaminated = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Top job picks for you",
    company: "Jobs",
    location: "",
    description: linkedInLeftListText(),
    includeRightPanel: false
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const contaminatedReadiness = contaminated.getCurrentJobReadiness();
  assert.equal(contaminatedReadiness.canScanCurrentJob, false);
  const contaminatedExtract = contaminated.extractCurrentJobForScan();
  assert.equal(contaminatedExtract.ok, false);
}

function assertLinkedInLongRightPanelBelowViewport() {
  const bottomMarker = "This final below-viewport paragraph explains the Decagon outbound qualification workflow and onboarding support.";
  const helper = loadHelper(makeLinkedInTwoPaneDocument({
    leftText: linkedInLeftListText(),
    title: "Sales Development Representative (SDR)",
    company: "Decagon",
    location: "London Area, United Kingdom",
    description: `${decagonSdrDescription()}\n\n${Array.from({ length: 18 }, (_, index) => `Additional active job paragraph ${index + 1}: you will prospect customers, qualify opportunities, partner with account executives, and learn technical product messaging.`).join("\n\n")}\n\n${bottomMarker}`,
    descriptionInnerText: ""
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=12345");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, new RegExp(bottomMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}

function assertGenericMetadataUsesSelectedJobContext() {
  const description = [
    "Job description",
    "You will triage support tickets, reproduce customer issues, document product behaviour, and share clear notes with engineering and success teams.",
    "Responsibilities include maintaining help-centre drafts, checking release notes, running simple SQL lookups with supervision, and spotting recurring customer pain points.",
    "Requirements include strong written communication, patience, curiosity about software products, attention to detail, and confidence asking careful follow-up questions.",
    "Benefits include mentoring, structured onboarding, hybrid working, and a clear progression path into product operations or customer success."
  ].join("\n");
  const chromeHeading = fakeElement({ text: "Synthetic generic job page", attrs: { tag: "h1" } });
  const titleNode = fakeElement({ text: "Graduate Support Analyst <script>bad()</script>", attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: "Pioneer SaaS <img src=x onerror=bad()>", attrs: { tag: "span", itemprop: "hiringOrganization", class: "company" } });
  const companyLocationHeader = "Pioneer SaaS - Leeds, hybrid";
  const descriptionNode = fakeElement({
    text: description,
    innerText: description,
    attrs: { tag: "section", class: "job-description" }
  });
  const article = fakeElement({
    text: ["Graduate Support Analyst", companyLocationHeader, description].join("\n"),
    innerText: ["Graduate Support Analyst", companyLocationHeader, description].join("\n"),
    attrs: { tag: "article", itemtype: "https://schema.org/JobPosting", class: "generic-detail" },
    children: [titleNode, companyNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[itemprop='hiringOrganization']": [companyNode],
      ".company": [companyNode],
      ".job-description": [descriptionNode],
      "[class*='job-description' i]": [descriptionNode],
      "section": [descriptionNode]
    }
  });
  const documentSelectorMap = {
    "h1": [chromeHeading, titleNode],
    "article": [article],
    "[itemtype*='JobPosting' i]": [article],
    ".job-description": [descriptionNode],
    "[class*='job-description' i]": [descriptionNode],
    "section": [descriptionNode]
  };
  const document = {
    title: "RoleSift Fixture - Generic Job Page",
    body: fakeElement({ text: ["Synthetic generic job page", article.textContent].join("\n"), children: [chromeHeading, article] }),
    createElement() {
      return {
        innerHTML: "",
        get textContent() {
          return this.innerHTML.replace(/<[^>]+>/g, " ");
        }
      };
    },
    querySelector(selector) {
      return firstSelected(selector, documentSelectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, documentSelectorMap);
    }
  };
  const helper = loadHelper(document, "https://jobs.example.test/graduate-support-analyst");
  const extracted = helper.extractCurrentJobForScan({
    document,
    url: "https://jobs.example.test/graduate-support-analyst"
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Support Analyst");
  assert.equal(extracted.job.company, "Pioneer SaaS");
  assert.equal(extracted.job.location, "Leeds, hybrid");
  assert.equal(extracted.job.description.includes("triage support tickets"), true);
}

function assertGenericSectionHeadingsDoNotBecomeMetadata() {
  const helper = loadHelper(
    makeGenericSectionHeadingDocument(),
    "https://payments.example/jobs/listing/backend-api-engineer-payouts/7369543"
  );
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "generic direct job should scan");
  assert.equal(extracted.job.title, "Backend / API Engineer, Payouts");
  assert.equal(extracted.job.company, "Example Payments");
  assert.notEqual(extracted.job.title, "In-office expectations");
  assert.notEqual(extracted.job.company, "Pay and benefits");
  assert.notEqual(extracted.job.company, "Global businesses");
  assert.match(extracted.job.description, /ergonomic APIs/);
  assert.equal(extracted.job.backendCallAttempted, false);
  assert.equal(extracted.readiness.creditReservationReached, false);
}

function assertGreenhouseDocumentTitleCompanyWinsOverSectionHeading() {
  const description = [
    "Software Engineer",
    "New York City",
    "The mission of a Software Engineer is to design and build capabilities that let users interact with their data.",
    "Qualifications",
    "Strong background in Computer Science and Mathematics.",
    "Familiarity with data structures, storage systems, cloud infrastructure",
    "Proficiency with Java, C++, Python, JavaScript, or similar languages is required.",
    "The role includes planning, prototyping, execution, shipping, and iteration with a collaborative product team."
  ].join("\n");
  const helper = loadHelper(makeDocument({
    description,
    title: "Software Engineer",
    company: "",
    documentTitle: "Job Application for Software Engineer at Job Corp"
  }), "https://job-boards.greenhouse.io/jobcorpsandbox/jobs/5829867002");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Greenhouse job should scan");
  assert.equal(extracted.job.title, "Software Engineer");
  assert.equal(extracted.job.company, "Job Corp");
  assert.notEqual(extracted.job.company, "Qualifications");
}

function assertGreenhouseVisibleGlobalHeaderLocationExtracted() {
  const title = "Integration Developer - Business Systems Analyst";
  const description = [
    "Here's a summary of the role:",
    "Design and support enterprise integration solutions that connect cloud and on-premises applications across the business.",
    "Responsibilities include building secure APIs, data transformations, and integration workflows using Boomi, Workato, and AWS.",
    "Requirements include five years of enterprise integration experience, JavaScript or Python, troubleshooting, and clear communication.",
    "Benefits include hybrid collaboration, training, annual leave, and health support."
  ].join("\n");
  const helper = loadHelper(makeDocument({
    description,
    title,
    company: "",
    documentTitle: `Job Application for ${title} at Diligent Corporation`,
    bodyText: ["Back to jobs", "New", title, "Bengaluru, Karnataka, India", "Apply", description].join("\n")
  }), "https://job-boards.greenhouse.io/diligentcorporation/jobs/6109099004");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, extracted.error || "Greenhouse job should scan");
  assert.equal(extracted.job.location, "Bengaluru, Karnataka, India");
}

function assertMissingGenericMetadataDoesNotUseDescriptionSentence() {
  const description = [
    "Job description",
    "You will maintain a weekly project tracker and prepare concise status notes for a small delivery team.",
    "Responsibilities include checking actions after meetings, updating spreadsheet fields, organising shared files, and asking stakeholders for missing information.",
    "Requirements include strong written communication, attention to detail, basic spreadsheet confidence, reliability, and willingness to learn project coordination practices.",
    "This entry-level role includes mentoring, hybrid working, structured onboarding, and a clear application deadline."
  ].join("\n");
  const descriptionNode = fakeElement({
    text: description,
    innerText: description,
    attrs: { tag: "section", class: "job-description" }
  });
  const article = fakeElement({
    text: description,
    innerText: description,
    attrs: { tag: "article", class: "generic-detail" },
    children: [descriptionNode],
    selectorMap: {
      ".job-description": [descriptionNode],
      "[class*='job-description' i]": [descriptionNode],
      "section": [descriptionNode]
    }
  });
  const documentSelectorMap = {
    "article": [article],
    ".job-description": [descriptionNode],
    "[class*='job-description' i]": [descriptionNode],
    "section": [descriptionNode]
  };
  const document = {
    title: "Careers page",
    body: fakeElement({ text: description, children: [article] }),
    createElement() {
      return {
        innerHTML: "",
        get textContent() {
          return this.innerHTML.replace(/<[^>]+>/g, " ");
        }
      };
    },
    querySelector(selector) {
      return firstSelected(selector, documentSelectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, documentSelectorMap);
    }
  };
  const helper = loadHelper(document, "https://jobs.example.test/missing-title-company");
  const extracted = helper.extractCurrentJobForScan({
    document,
    url: "https://jobs.example.test/missing-title-company"
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Unknown role");
  assert.equal(extracted.job.company, "Unknown company");
  assert.equal(extracted.job.location, "Unknown location");
  assert.equal(extracted.job.description.includes("weekly project tracker"), true);
}

function assertStructuredDataActiveJobScans() {
  const helper = loadHelper(makeDocument({
    description: "Graduate Product Analyst",
    title: "Graduate Product Analyst",
    company: "",
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: "Graduate Product Analyst",
      hiringOrganization: { "@type": "Organization", name: "Example Analytics" },
      jobLocation: {
        "@type": "Place",
        address: {
          addressLocality: "Manchester",
          addressCountry: "United Kingdom"
        }
      },
      description: [
        "<p>About the role</p>",
        "<p>You will analyse product usage, build weekly insight reports, and communicate findings to stakeholders.</p>",
        "<p>Responsibilities include dashboard maintenance, customer research, and experiment reporting.</p>",
        "<p>Requirements include analytical thinking, clear written communication, Excel, and willingness to learn SQL.</p>",
        "<p>Benefits include mentoring, hybrid working, pension, and a graduate development programme.</p>"
      ].join("")
    }]
  }), "https://boards.greenhouse.io/example/jobs/123");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Product Analyst");
  assert.equal(extracted.job.company, "Example Analytics");
  assert.match(extracted.job.location, /Manchester/);
  assert.match(extracted.job.description, /willingness to learn SQL/);
  assert.equal(extracted.job.scanQuality, "expanded_current_job");
}

function assertSingleUrlLessStaleStructuredListingRejected() {
  const staleDescription = Array.from(
    { length: 12 },
    (_, index) => `Recommended responsibility ${index + 1} covers unrelated leadership, strategy, requirements, and benefits.`
  ).join(" ");
  const helper = loadHelper(makeDocument({
    description: "Search jobs Filter by department Sort by Recommended jobs Similar jobs Apply now Apply now Apply now Apply now Apply now Apply now",
    title: "Search jobs",
    company: "",
    documentTitle: "Search jobs | Careers",
    bodyText: "Search results Jobs found Filter by department Sort by Recommended jobs Similar jobs",
    jobCards: 6,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: "Recommended Strategy Director",
      hiringOrganization: { name: "Other Company" },
      description: staleDescription
    }]
  }), "https://careers.example.test/jobs/search");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, false, "a single URL-less stale listing payload must not become the active job");
  assert.notEqual(extracted.job?.title, "Recommended Strategy Director");
  assert.equal(extracted.readiness?.backendCallAttempted, false);
  assert.equal(extracted.readiness?.creditReservationReached, false);
  assert.equal(extracted.cost, 0);
}

function assertSingleUrlLessStructuredDirectPageScans() {
  const activeTitle = "Graduate Evidence Analyst";
  const helper = loadHelper(makeDocument({
    description: "Direct job page fallback text.",
    title: activeTitle,
    company: "Example Analytics",
    documentTitle: `${activeTitle} | Example Analytics`,
    bodyText: `${activeTitle} Example Analytics ${validDescription()}`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: activeTitle,
      hiringOrganization: { name: "Example Analytics" },
      description: validDescription()
    }]
  }), "https://careers.example.test/jobs/graduate-evidence-analyst");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true, "a URL-less direct JobPosting with matching visible identity should still scan");
  assert.equal(extracted.job.title, activeTitle);
  assert.equal(extracted.job.company, "Example Analytics");
  assert.match(extracted.job.description, /dashboard maintenance/);
}

function assertMultipleStructuredJobsSelectActiveIdentity() {
  const activeUrl = "https://jobs.example.test/roles/active-123";
  const activeDescription = Array.from({ length: 8 }, (_, index) => `Active responsibility ${index + 1} covers analysis, evidence, stakeholder reporting, and graduate development.`).join(" ");
  const recommendedDescription = Array.from({ length: 18 }, (_, index) => `Recommended responsibility ${index + 1} covers unrelated leadership, strategy, requirements, and benefits.`).join(" ");
  const helper = loadHelper(makeDocument({
    description: "Active role page with recommended jobs below.",
    title: "Graduate Active Analyst",
    company: "Example Analytics",
    documentTitle: "Graduate Active Analyst | Example Analytics",
    bodyText: "Graduate Active Analyst current job Recommended jobs Similar jobs",
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "JobPosting",
          title: "Recommended Strategy Director",
          url: "https://jobs.example.test/roles/recommended-999",
          hiringOrganization: { name: "Other Company" },
          description: recommendedDescription
        },
        {
          "@type": "JobPosting",
          title: "Graduate Active Analyst",
          url: activeUrl,
          hiringOrganization: { name: "Example Analytics" },
          description: activeDescription
        }
      ]
    }]
  }), activeUrl);
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Graduate Active Analyst", "active structured job must beat richer recommended data");
  assert.equal(extracted.job.description.includes("Recommended responsibility"), false);
}

function assertMultipleStructuredJobsWithoutUrlsUseActiveTitle() {
  const activeTitle = "Graduate Evidence Analyst";
  const helper = loadHelper(makeDocument({
    description: "Current role and recommended jobs.",
    title: activeTitle,
    company: "Example Analytics",
    documentTitle: `${activeTitle} | Example Analytics`,
    bodyText: `${activeTitle} current role Recommended jobs Similar jobs`,
    jsonLdPostings: [{
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "JobPosting",
          title: "Recommended Strategy Director",
          hiringOrganization: { name: "Other Company" },
          description: Array.from({ length: 18 }, (_, index) => `Recommended duty ${index + 1} covers unrelated leadership and strategy requirements.`).join(" ")
        },
        {
          "@type": "JobPosting",
          title: activeTitle,
          hiringOrganization: { name: "Example Analytics" },
          description: Array.from({ length: 8 }, (_, index) => `Active duty ${index + 1} covers evidence analysis, reporting, communication, and requirements.`).join(" ")
        }
      ]
    }]
  }), "https://jobs.example.test/current-role");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, activeTitle, "unique active title must win when structured candidates omit URLs");
}

function assertStructuredDataGraphAndMalformedJsonLdScans() {
  const activeTitle = "Junior Operations Associate";
  const helper = loadHelper(makeDocument({
    description: "Fallback careers page text that should lose to structured JobPosting data.",
    title: activeTitle,
    company: "",
    documentTitle: `${activeTitle} | GraphCo`,
    jsonLdPostings: [
      "{ invalid json",
      {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            name: "GraphCo"
          },
          {
            "@type": ["Thing", "JobPosting"],
            title: activeTitle,
            hiringOrganization: { "@type": "Organization", name: "GraphCo" },
            employmentType: "FULL_TIME",
            jobLocation: {
              "@type": "Place",
              address: {
                addressLocality: "Bristol",
                addressCountry: "United Kingdom"
              }
            },
            description: [
              "<p>About the role</p>",
              "<p>You will coordinate operational requests, triage customer issues, and keep internal records accurate for the delivery team.</p>",
              "<p>Responsibilities include managing inbox workflows, preparing weekly service reports, checking data quality, and escalating urgent blockers.</p>",
              "<p>Requirements include careful written communication, spreadsheet confidence, prioritisation, and experience working with stakeholders.</p>",
              "<p>The role includes structured onboarding, mentoring, hybrid working, and regular feedback from experienced operations managers.</p>"
            ].join("")
          }
        ]
      }
    ]
  }), "https://jobs.ashbyhq.com/example/123");
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.equal(extracted.job.title, "Junior Operations Associate");
  assert.equal(extracted.job.company, "GraphCo");
  assert.match(extracted.job.location, /Bristol/);
  assert.match(extracted.job.description, /Employment type: FULL_TIME/);
  assert.equal(extracted.job.description.includes("Fallback careers page text"), false);
}

function assertReadableDomTextCanBeBelowViewport() {
  const helper = loadHelper(makeDocument({
    description: validDescription(),
    descriptionInnerText: "",
    title: "Graduate Product Analyst",
    company: "Example Analytics"
  }));
  const extracted = helper.extractCurrentJobForScan();
  assert.equal(extracted.ok, true);
  assert.match(extracted.job.description, /Responsibilities include dashboard maintenance/);

  const linkedinDetailsHelper = loadHelper(makeDocument({
    description: [
      "About the job",
      "Entry Level SDR - London",
      "Ready to start a career in sales? Our client is looking for ambitious outgoing people to join their London SDR team.",
      "What You'll Be Doing",
      "Reaching out to potential customers by phone and email. Booking meetings for the sales team. Learning real sales skills.",
      "What They're Looking For",
      "Strong communicator. Positive energy and willingness to learn. Resilient, motivated and target-driven.",
      "You will maintain accurate CRM records, prepare follow-up notes, coordinate with account executives, and learn how to qualify prospects against clear customer need.",
      "This full-time role includes training, hybrid working, commission, coaching, and progression for someone organised, curious, and comfortable communicating with new people."
    ].join("\n"),
    title: "Entry Level SDR",
    company: "Flourish",
    descriptionSelector: ".jobs-details",
    jobCards: 6
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938");
  const linkedinDetailsReadiness = linkedinDetailsHelper.getCurrentJobReadiness();
  assert.equal(linkedinDetailsReadiness.canScanCurrentJob, true);

  const noisyCloneHelper = loadHelper(makeDocument({
    description: [
      "About the job",
      "Entry Level SDR - London",
      "Ready to start a career in sales? This active job posting includes customer outreach, booking meetings, communication, and training.",
      "The role is full-time in London with salary and commission, and it is aimed at motivated entry-level candidates.",
      "Responsibilities include researching prospects, sending thoughtful outreach, recording activity accurately, and working with the sales team to understand which leads are ready for a meeting.",
      "Requirements include clear communication, organisation, resilience, curiosity, and willingness to learn a structured sales process with regular coaching."
    ].join("\n"),
    cloneText: "",
    cloneInnerText: "",
    title: "Entry Level SDR",
    company: "Flourish",
    descriptionSelector: ".jobs-description__container"
  }), "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4407428938");
  const noisyCloneExtract = noisyCloneHelper.extractCurrentJobForScan();
  assert.equal(noisyCloneExtract.ok, true);
  assert.match(noisyCloneExtract.job.description, /Ready to start a career|Responsibilities include/);
}

function assertReadinessMessageDoesNotExtract() {
  assert.match(source, /"ROLESIFT_GET_ACTIVE_JOB_READINESS_V8"/, "latest versioned readiness message should be supported");
  assert.match(source, /"ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8"/, "latest versioned extraction message should be supported");
  assert.match(source, /"ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_V4"/, "latest versioned debug message should be supported");
  assert.doesNotMatch(source, /ROLESIFT_(?:GET|EXTRACT)_ACTIVE_JOB_[A-Z_]+_V[3-7]/, "retired helper message versions must not remain accepted");
  const handleStart = source.indexOf("function handleMessage");
  assert.notEqual(handleStart, -1, "message handler should exist");
  const handleSource = source.slice(handleStart, source.indexOf("function installLinkedInDebugCommand", handleStart));
  assert.match(handleSource, /READINESS_MESSAGE_TYPES\.has\(message\.type\)[\s\S]*respondOnce\(getCurrentJobReadiness\(\),\s*"success"\)/, "readiness messages should only call readiness detection and one terminal responder");
  assert.match(handleSource, /EXTRACTION_MESSAGE_TYPES\.has\(message\.type\)[\s\S]*extractCurrentJobForScanWithReadinessWait\(\)/, "extraction messages should wait and retry only after an explicit scan");
}

function loadHelper(document, url = "https://www.linkedin.com/jobs/view/123") {
  const listeners = [];
  const parsedUrl = new URL(url);
  const context = {
    console,
    URL,
    window: {
      document,
      URL,
      location: {
        href: url,
        pathname: parsedUrl.pathname,
        search: parsedUrl.search
      },
      innerWidth: 1400,
      innerHeight: 900,
	      RoleSiftDomainPolicy: DomainPolicy,
	      RoleSiftJobMetadata: Metadata,
	      RoleSiftShared: Shared,
	      RoleSiftScanContext: ScanContext,
	      setTimeout,
	      clearTimeout,
	      chrome: {
        runtime: {
          onMessage: {
            addListener(listener) {
              listeners.push(listener);
            }
          }
        }
      },
      getComputedStyle: () => ({ display: "block", visibility: "visible" })
    }
  };
  context.globalThis = context.window;
  vm.createContext(context);
  vm.runInContext(`window.performance = { getEntriesByType(type) { return type === "navigation" ? [{ name: ${JSON.stringify(url)}, type: "navigate" }] : []; } };`, context);
  vm.runInContext(source, context, { filename: sourcePath });
  assert.equal(listeners.length, 1, "safe helper should register one message listener");
  const helper = context.window.RoleSiftCurrentJobScan;
  Object.defineProperty(helper, "__testMessageListener", { value: listeners[0], enumerable: false });
  Object.defineProperty(helper, "__testWindow", { value: context.window, enumerable: false });
  return helper;
}

function loadPopupModule() {
  const previous = {
    document: global.document,
    window: global.window,
    navigator: global.navigator,
    chrome: global.chrome,
    localStorage: global.localStorage,
    RoleSiftShared: global.RoleSiftShared,
    RoleSiftDomainPolicy: global.RoleSiftDomainPolicy,
    RoleSiftScanContext: global.RoleSiftScanContext
  };
  const element = {
    hidden: false,
    disabled: false,
    textContent: "",
    value: "",
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    style: {},
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    focus() {}
  };
  try {
    global.document = {
      getElementById() { return element; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    global.window = { addEventListener() {}, location: { href: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135" } };
    global.navigator = {};
    global.chrome = {
      runtime: { getManifest: () => ({ permissions: [] }), onMessage: { addListener() {}, removeListener() {} } },
      tabs: {},
      scripting: {}
    };
    global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
    global.RoleSiftShared = Shared;
    global.RoleSiftDomainPolicy = DomainPolicy;
    global.RoleSiftScanContext = ScanContext;
    delete require.cache[require.resolve("../src/popup/popup")];
    return require("../src/popup/popup");
  } finally {
    global.document = previous.document;
    global.window = previous.window;
    global.navigator = previous.navigator;
    global.chrome = previous.chrome;
    global.localStorage = previous.localStorage;
    global.RoleSiftShared = previous.RoleSiftShared;
    global.RoleSiftDomainPolicy = previous.RoleSiftDomainPolicy;
    global.RoleSiftScanContext = previous.RoleSiftScanContext;
  }
}

function linkedInSelectedCardFixture() {
  return {
    selectedCardExtractionAttempted: true,
    selectedCardTitle: "Graduate Sales Development Representative - London",
    selectedCardCompany: "Leyton",
    selectedCardLocation: "",
    selectedCardJobId: "4433890135",
    currentJobIdFromUrl: "4433890135",
    selectedCardCurrentJobIdMismatch: false,
    selectedCardFound: true,
    selectedCardScore: 100
  };
}

function linkedInFrameResult({
  frameId,
  isTopFrame,
  textContainsAboutJob,
  aboutJobBoundedText = "",
  directDescriptionText = "",
  directDescriptionSelector = "",
  selectedCard = {},
  rejectionReasons = [],
  contaminationReasons = [],
  iframeProbeDetected = isTopFrame,
  iframeProbeCount = isTopFrame ? 2 : 0
} = {}) {
  return {
    frameId,
    result: {
      ok: false,
      code: "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE",
      frameContext: {
        isTopFrame,
        url: isTopFrame ? "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4433890135" : `https://www.linkedin.com/embed/jobs/frame-${frameId}`,
        documentReadyState: "complete",
        textContainsAboutJob,
        aboutJobBoundedText,
        aboutJobBoundedTextLength: aboutJobBoundedText.length,
        directDescriptionText,
        directDescriptionTextLength: directDescriptionText.length,
        directDescriptionSelector,
        rawTextLength: Math.max(aboutJobBoundedText.length, directDescriptionText.length, 250),
        iframeProbeDetected,
        iframeProbeCount
      },
      selectedCard,
      readiness: {
        confidenceReasons: rejectionReasons,
        frameAggregationRejectionReasons: rejectionReasons,
        topRejectedCandidateReasons: rejectionReasons,
        warnings: contaminationReasons,
        aboutTheJobFound: textContainsAboutJob,
        backendScanAttempted: false,
        backendCallAttempted: false,
        creditReservationReached: false
      },
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    }
  };
}

function makeDocument({ description, descriptionInnerText = description, title, company, documentTitle = title, expansionButton = null, jobCards = 0, descriptionSelector = "#job-details", cloneText = description, cloneInnerText = descriptionInnerText, jsonLdPostings = [], selectorMap = {}, bodyText = description }) {
  const cards = Array.from({ length: jobCards }, () => fakeElement({
    text: "Graduate Analyst\nExample Company\nLondon\nViewed Promoted Easy Apply",
    attrs: { class: "job-card-container" }
  }));
  const descriptionNode = fakeElement({
    text: description,
    innerText: descriptionInnerText,
    cloneText,
    cloneInnerText,
    attrs: { class: "jobs-search__job-details--container jobs-details", id: descriptionSelector === "#job-details" ? "job-details" : "" },
    children: expansionButton ? [expansionButton] : [],
    jobCards,
    selectorMap: {}
  });
  const titleNode = fakeElement({ text: title });
  const companyNode = fakeElement({ text: company });
  const scripts = jsonLdPostings.map((posting) => fakeElement({ text: typeof posting === "string" ? posting : JSON.stringify(posting) }));
  const defaultSelectorMap = {
    [descriptionSelector]: [descriptionNode],
    "#job-details": [descriptionNode],
    ".jobs-search__job-details--container": [descriptionNode],
    ".jobs-search__job-details": [descriptionNode],
    ".jobs-search__right-rail": [descriptionNode],
    ".jobs-details__main-content": [descriptionNode],
    ".jobs-details": [descriptionNode],
    ".job-view-layout": [descriptionNode],
    "main": [descriptionNode],
    "[role='main']": [descriptionNode],
    "section": [descriptionNode],
    "h1": [titleNode],
    "[role='heading']": [titleNode],
    ".jobs-unified-top-card__job-title h1": [titleNode],
    ".job-details-jobs-unified-top-card__job-title": [titleNode],
    ".jobs-unified-top-card__job-title": [titleNode],
    ".jobs-details-top-card__job-title": [titleNode],
    ".jobs-unified-top-card__company-name a": [companyNode],
    ".job-details-jobs-unified-top-card__company-name": [companyNode],
    ".jobs-unified-top-card__company-name": [companyNode],
    ".jobs-details-top-card__company-url": [companyNode],
    "a[href*='/company/']": [companyNode],
    "script[type='application/ld+json']": scripts
  };
  Object.assign(descriptionNode.selectorMap, defaultSelectorMap, selectorMap);
  const documentSelectorMap = { ...defaultSelectorMap, ...selectorMap };
  return {
    title: documentTitle,
    body: fakeElement({ text: bodyText }),
    createElement() {
      return {
        innerHTML: "",
        get textContent() {
          return this.innerHTML.replace(/<[^>]+>/g, " ");
        }
      };
    },
    querySelector(selector) {
      return firstSelected(selector, documentSelectorMap) || null;
    },
    querySelectorAll(selector) {
      if (selector.includes("job-card") || selector.includes("jobCard") || selector.includes("job-list") || selector.includes("results")) return cards;
      return selectedNodes(selector, documentSelectorMap);
    }
  };
}

function makeMutableDocument(states = []) {
  let current = states[0];
  return {
    get title() { return current?.title || ""; },
    get body() { return current?.body || null; },
    get documentElement() { return current?.documentElement || current?.body || null; },
    createElement(...args) { return current?.createElement?.(...args); },
    querySelector(...args) { return current?.querySelector?.(...args) || null; },
    querySelectorAll(...args) { return current?.querySelectorAll?.(...args) || []; },
    __showState(index) { current = states[index] || current; }
  };
}

function makeReadableIframe(document, url) {
  const frame = fakeElement({
    text: "",
    attrs: { tag: "iframe", src: url },
    rect: { left: 0, top: 120, width: 1100, height: 900 }
  });
  frame.src = url;
  frame.contentDocument = document;
  frame.contentWindow = { document, location: { href: url } };
  return frame;
}

function makeLinkedInTwoPaneDocument({
  leftText,
  title,
  company,
  location,
  description,
  descriptionInnerText = description,
  documentTitle = title,
  collapsed = false,
  includeRightPanel = true,
  directRightSelectors = true,
  separateHeaderDescription = false,
  activeJobId = "",
  leftCurrentJobCard = false,
  hiddenStaleText = ""
}) {
  const expansionButton = collapsed ? fakeElement({ text: "Read more", attrs: { "aria-expanded": "false", tag: "button" } }) : null;
  const titleNode = fakeElement({ text: title });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: location });
  const descriptionNode = fakeElement({
    text: description,
    innerText: descriptionInnerText,
    cloneText: description,
    cloneInnerText: descriptionInnerText,
    attrs: { id: "job-details", class: "jobs-description-content__text" },
    children: expansionButton ? [expansionButton] : []
  });
  const rightPanelText = [title, company, location, description].filter(Boolean).join("\n");
  const rightPanelMap = {
    "#job-details": [descriptionNode],
    ".jobs-description-content__text": [descriptionNode],
    ".jobs-description__content": [descriptionNode],
    ".jobs-box__html-content": [descriptionNode],
    ".jobs-description": [descriptionNode],
    "h1": [titleNode],
    "[role='heading']": [titleNode],
    ".jobs-unified-top-card__job-title h1": [titleNode],
    ".job-details-jobs-unified-top-card__job-title": [titleNode],
    ".jobs-unified-top-card__job-title": [titleNode],
    ".jobs-details-top-card__job-title": [titleNode],
    ".jobs-unified-top-card__company-name a": [companyNode],
    ".job-details-jobs-unified-top-card__company-name": [companyNode],
    ".jobs-unified-top-card__company-name": [companyNode],
    ".jobs-details-top-card__company-url": [companyNode],
    "a[href*='/company/']": [companyNode],
    ".jobs-unified-top-card__bullet": [locationNode],
    ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
    "[data-testid*='location' i]": [locationNode],
    "[class*='location' i]": [locationNode]
  };
  const headerNode = fakeElement({
    text: [title, company, location, "Apply", "Save"].filter(Boolean).join("\n"),
    attrs: { class: "job-details-jobs-unified-top-card jobs-unified-top-card", tag: "section", "data-job-id": activeJobId },
    selectorMap: rightPanelMap,
    rect: { left: 650, top: 0, width: 700, height: 280 }
  });
  const rightPanelChildren = separateHeaderDescription ? [headerNode, descriptionNode] : [];
  const rightPanel = fakeElement({
    text: rightPanelText,
    innerText: descriptionInnerText ? rightPanelText : "",
    cloneText: rightPanelText,
    cloneInnerText: descriptionInnerText ? rightPanelText : "",
    attrs: { class: "jobs-search__job-details--container jobs-details__main-content", id: "active-job-details", "data-job-id": activeJobId },
    children: [...rightPanelChildren, ...(expansionButton ? [expansionButton] : [])],
    selectorMap: separateHeaderDescription
      ? {
          ".job-details-jobs-unified-top-card": [headerNode],
          ".jobs-unified-top-card": [headerNode],
          ".job-details-jobs-unified-top-card__container": [headerNode],
          "#job-details": [descriptionNode],
          ".jobs-description-content__text": [descriptionNode],
          ".jobs-description-content": [descriptionNode],
          ".jobs-description": [descriptionNode],
          ".jobs-box__html-content": [descriptionNode],
          "section": [headerNode, descriptionNode]
        }
      : rightPanelMap,
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  });
  const hiddenStaleNode = hiddenStaleText ? fakeElement({
    text: hiddenStaleText,
    innerText: hiddenStaleText,
    attrs: { class: "jobs-search__job-details jobs-details__main-content", hidden: true, "aria-hidden": "true" },
    rect: { left: 650, top: 0, width: 700, height: 1000 }
  }) : null;
  const leftCards = Array.from({ length: 6 }, (_, index) => fakeElement({
    text: index === 0 && leftCurrentJobCard
      ? `Sales Development Representative (SDR)\nGuidepoint London\nLondon\nViewed Promoted Easy Apply`
      : `Recommended job ${index + 1}\nExample Employer ${index + 1}\nLondon\nViewed Promoted Easy Apply`,
    attrs: { class: "job-card-container", "data-job-id": index === 0 && leftCurrentJobCard ? activeJobId : String(index + 1) }
  }));
  const leftPanel = fakeElement({
    text: leftText,
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    jobCards: 6,
    children: leftCards,
    rect: { left: 0, top: 0, width: 420, height: 1200 }
  });
  const mainText = [leftText, rightPanelText].filter(Boolean).join("\n");
  const rightNodes = includeRightPanel ? [rightPanel] : [];
  const candidateRightNodes = [hiddenStaleNode, ...rightNodes].filter(Boolean);
  const documentRightNodes = directRightSelectors ? candidateRightNodes : [];
  const mainNode = fakeElement({
    text: mainText,
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel, ...candidateRightNodes],
    selectorMap: {
      ...rightPanelMap,
      ".jobs-search-results-list": [leftPanel],
      ".scaffold-layout__list": [leftPanel],
      ".jobs-search__job-details--container": candidateRightNodes,
      ".jobs-search__job-details": candidateRightNodes,
      ".jobs-details__main-content": candidateRightNodes,
      ".jobs-details": candidateRightNodes,
      ".job-view-layout": candidateRightNodes,
      ".job-details-jobs-unified-top-card": separateHeaderDescription ? [headerNode] : rightNodes,
      ".jobs-unified-top-card": separateHeaderDescription ? [headerNode] : rightNodes,
      "#job-details": separateHeaderDescription ? [descriptionNode] : rightNodes,
      ".jobs-description-content__text": separateHeaderDescription ? [descriptionNode] : rightNodes,
      ".jobs-description": separateHeaderDescription ? [descriptionNode] : rightNodes,
      "[class*='jobs-search__job-details' i]": candidateRightNodes,
      "[class*='jobs-details' i]": candidateRightNodes,
      "[class*='job-view-layout' i]": candidateRightNodes,
      "h1": includeRightPanel ? [titleNode] : [],
      "[role='heading']": includeRightPanel ? [titleNode] : []
    },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 1350, height: 1200 }
  });
  const selectorMap = {
    ".jobs-search__job-details--container": documentRightNodes,
    ".jobs-search__job-details": documentRightNodes,
    ".jobs-search__right-rail": documentRightNodes,
    ".jobs-details__main-content": documentRightNodes,
    ".jobs-details": documentRightNodes,
    ".job-view-layout": documentRightNodes,
    "[class*='jobs-search__job-details' i]": documentRightNodes,
    "[class*='jobs-details' i]": documentRightNodes,
    "[class*='job-view-layout' i]": documentRightNodes,
    "main [class*='jobs-details' i]": documentRightNodes,
    "main [class*='job-detail' i]": documentRightNodes,
    ".jobs-search-results-list": [leftPanel],
    ".jobs-search-results-list__list": [leftPanel],
    ".jobs-search-results__list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    ".jobs-search-two-pane__results": [leftPanel],
    "[class*='jobs-search-results' i]": [leftPanel],
    "[class*='scaffold-layout__list' i]": [leftPanel],
    "[class*='jobs-search-two-pane__results' i]": [leftPanel],
    "[class*='job-card-container' i]": leftCards,
    "main": [mainNode],
    "[role='main']": documentRightNodes,
    "section": documentRightNodes,
    "[hidden]": hiddenStaleNode ? [hiddenStaleNode] : [],
    "[aria-hidden='true']": hiddenStaleNode ? [hiddenStaleNode] : [],
    "h1": includeRightPanel ? [titleNode] : [],
    "[role='heading']": includeRightPanel ? [titleNode] : []
  };
  return makeDocument({
    description: includeRightPanel ? rightPanelText : leftText,
    descriptionInnerText: includeRightPanel ? (descriptionInnerText ? rightPanelText : "") : leftText,
    title,
    company,
    documentTitle,
    jobCards: 6,
    selectorMap,
    bodyText: mainText
  });
}

function makeLinkedInSelectedCardOnlyDocument({ jobId, text }) {
  const selectedCard = fakeElement({
    text,
    attrs: {
      class: "job-card-container jobs-search-results__list-item--active",
      "data-job-id": jobId,
      "aria-selected": "true"
    },
    rect: { left: 0, top: 120, width: 390, height: 160 }
  });
  const leftPanel = fakeElement({
    text,
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    children: [selectedCard],
    rect: { left: 0, top: 0, width: 420, height: 900 }
  });
  const mainNode = fakeElement({
    text,
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel],
    rect: { left: 0, top: 0, width: 1350, height: 900 }
  });
  const selectorMap = {
    "main": [mainNode],
    ".jobs-search-results-list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    "[aria-selected='true']": [selectedCard],
    "[class*='selected' i]": [selectedCard],
    "[class*='active' i]": [selectedCard],
    "[data-job-id]": [selectedCard],
    ".job-card-container": [selectedCard],
    "[class*='job-card' i]": [selectedCard]
  };
  return makeDocument({
    description: text,
    title: "",
    company: "",
    documentTitle: "LinkedIn Jobs",
    bodyText: text,
    selectorMap
  });
}

function makeLinkedInIframeOnlyDocument() {
  const iframe = fakeElement({
    text: "",
    attrs: { tag: "iframe", src: "https://www.linkedin.com/jobs/view/4410135863/" },
    rect: { left: 650, top: 0, width: 700, height: 900 }
  });
  const leftPanel = fakeElement({
    text: linkedInLeftListText(),
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    rect: { left: 0, top: 0, width: 420, height: 900 }
  });
  const mainNode = fakeElement({
    text: linkedInLeftListText(),
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel, iframe],
    rect: { left: 0, top: 0, width: 1350, height: 900 }
  });
  const selectorMap = {
    "main": [mainNode],
    "[role='main']": [mainNode],
    "iframe": [iframe],
    ".jobs-search-results-list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    "[class*='jobs-search-results' i]": [leftPanel],
    "[class*='scaffold-layout__list' i]": [leftPanel],
    "section": [],
    "#job-details": [],
    ".jobs-description-content__text": [],
    ".jobs-description-content": [],
    ".jobs-description": [],
    ".jobs-search__job-details--container": [],
    ".jobs-search__job-details": [],
    ".jobs-details__main-content": [],
    ".jobs-details": [],
    ".job-view-layout": []
  };
  return makeDocument({
    description: linkedInLeftListText(),
    title: "",
    company: "",
    documentTitle: "LinkedIn Jobs",
    bodyText: linkedInLeftListText(),
    selectorMap
  });
}

function makeLinkedInDirectSingleColumnDocument({
  title,
  company,
  location,
  description,
  jobId = "",
  documentTitle = `${title} | LinkedIn`,
  anchorOnlyAboutNode = false
}) {
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company, attrs: { tag: "a", href: "https://www.linkedin.com/company/fresha/" } });
  const locationNode = fakeElement({ text: location });
  const headerNode = fakeElement({
    text: [title, company, location, "Apply", "Save"].filter(Boolean).join("\n"),
    attrs: { class: "job-details-jobs-unified-top-card jobs-unified-top-card", tag: "section" },
    children: [titleNode, companyNode, locationNode],
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__job-title h1": [titleNode],
      ".job-details-jobs-unified-top-card__job-title": [titleNode],
      ".jobs-unified-top-card__job-title": [titleNode],
      ".jobs-details-top-card__job-title": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-details-top-card__company-url": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "[data-testid*='location' i]": [locationNode],
      "[class*='location' i]": [locationNode]
    },
    rect: { left: 0, top: 0, width: 1200, height: 260 }
  });
  const descriptionNode = fakeElement({
    text: description,
    innerText: description,
    cloneText: description,
    cloneInnerText: description,
    attrs: { id: "job-details", class: "jobs-description-content__text jobs-description", tag: "section" },
    children: anchorOnlyAboutNode ? [fakeElement({
      text: "About the job",
      attrs: { tag: "h2", class: "jobs-description__heading" },
      rect: { left: 75, top: 600, width: 580, height: 33 }
    })] : [],
    rect: { left: 0, top: 260, width: 900, height: 1100 }
  });
  const aboutAnchorNode = anchorOnlyAboutNode ? descriptionNode.children[0] : null;
  const mainText = [title, company, location, description].filter(Boolean).join("\n");
  const mainSelectorMap = {};
  const mainNode = fakeElement({
    text: mainText,
    innerText: mainText,
    cloneText: mainText,
    cloneInnerText: mainText,
    attrs: { id: "workspace", class: "workspace jobs-details job-view-layout jobs-details__main-content", tag: "main", role: "main", "data-job-id": jobId },
    children: [headerNode, descriptionNode],
    selectorMap: mainSelectorMap,
    rect: { left: 0, top: 0, width: 1280, height: 1600 }
  });
  Object.assign(mainSelectorMap, {
    ".job-details-jobs-unified-top-card": [headerNode],
    ".jobs-unified-top-card": [headerNode],
    ".job-details-jobs-unified-top-card__container": [headerNode],
    "#job-details": [descriptionNode],
    ".jobs-description-content__text": [descriptionNode],
    ".jobs-description__content": [descriptionNode],
    ".jobs-box__html-content": [descriptionNode],
	    ".jobs-description": [descriptionNode],
	    ".jobs-details__main-content": [mainNode],
    ".jobs-details": [mainNode],
    ".job-view-layout": [mainNode],
    "[class*='jobs-details' i]": [mainNode],
    "[class*='job-view-layout' i]": [mainNode],
	    "h1": [titleNode],
	    "h2": anchorOnlyAboutNode ? [aboutAnchorNode] : [],
	    "[role='heading']": [titleNode],
    "section": [headerNode, descriptionNode],
    "article": [mainNode],
    "div": [descriptionNode]
  });
  const selectorMap = {
    "main": [mainNode],
    "[role='main']": [mainNode],
    "article": [mainNode],
    "section": [headerNode, descriptionNode],
    "#workspace": [mainNode],
    "#job-details": [descriptionNode],
    ".jobs-description-content__text": [descriptionNode],
    ".jobs-description__content": [descriptionNode],
    ".jobs-box__html-content": [descriptionNode],
    ".jobs-description": [descriptionNode],
    ".jobs-details__main-content": [mainNode],
    ".jobs-details": [mainNode],
    ".job-view-layout": [mainNode],
    "[class*='jobs-details' i]": [mainNode],
    "[class*='job-view-layout' i]": [mainNode],
    ".job-details-jobs-unified-top-card": [headerNode],
    ".jobs-unified-top-card": [headerNode],
    "h1": [titleNode],
    "h2": anchorOnlyAboutNode ? [aboutAnchorNode] : [],
    "[role='heading']": [titleNode],
    ".jobs-unified-top-card__company-name a": [companyNode],
    "a[href*='/company/']": [companyNode]
  };
  return {
    title: documentTitle,
    readyState: "complete",
    body: mainNode,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker() {
      const nodes = anchorOnlyAboutNode
        ? [
            { nodeValue: "About the job", textContent: "About the job", parentElement: aboutAnchorNode, parentNode: aboutAnchorNode },
            { nodeValue: description, textContent: description, parentElement: descriptionNode, parentNode: descriptionNode }
          ]
        : [
            { nodeValue: description, textContent: description, parentElement: descriptionNode, parentNode: descriptionNode }
          ];
      let index = -1;
      return {
        nextNode() {
          index += 1;
          return nodes[index] || null;
        }
      };
    }
  };
}

function makeLinkedInPublicGuestDirectDocument({
  location = "Albany, NY",
  title = "Software Developer",
  company = "Example Consulting Inc.",
  description = "",
  similarJobText = ""
} = {}) {
  const resolvedDescription = description || [
    "Five years of experience developing, building, and testing Java applications using modern development environments and source control.",
    "Five years of experience working with enterprise Java frameworks, relational databases, messaging services, and application servers.",
    "The engineer will support analysis and design of multi-tiered transactional systems used by operational teams across the organisation.",
    "Experience includes diagnosing production issues, maintaining existing services, documenting technical decisions, and coordinating releases.",
    "The successful candidate will support end users, review system behaviour, write maintainable software, and communicate risks to delivery stakeholders.",
    "This is a full-time software position requiring careful testing, reliable change management, and collaboration with technical support colleagues."
  ].join("\n\n");
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1", class: "top-card-layout__title topcard__title" } });
  const companyNode = fakeElement({
    text: company,
    attrs: { tag: "a", class: "topcard__org-name-link", href: "https://www.linkedin.com/company/example-consulting/" }
  });
  const locationNode = fakeElement({
    text: location,
    attrs: { tag: "span", class: "topcard__flavor topcard__flavor--bullet" }
  });
  const headerNode = fakeElement({
    text: `${title}\n${company}\n${location}`,
    attrs: { tag: "section", class: "top-card-layout__card" },
    children: [titleNode, companyNode, locationNode],
    selectorMap: {
      ".top-card-layout__title": [titleNode],
      ".topcard__title": [titleNode],
      ".topcard__org-name-link": [companyNode],
      ".topcard__flavor-row .topcard__flavor--bullet": [locationNode],
      "a[href*='/company/']": [companyNode],
      "h1": [titleNode],
      "[role='heading']": [titleNode]
    },
    rect: { left: 60, top: 100, width: 735, height: 320 }
  });
  const descriptionNode = fakeElement({
    text: resolvedDescription.replace(/\s+/g, ""),
    innerText: resolvedDescription,
    cloneText: resolvedDescription.replace(/\s+/g, ""),
    cloneInnerText: resolvedDescription,
    attrs: { tag: "div", class: "show-more-less-html__markup show-more-less-html__markup--clamp-after-5" },
    rect: { left: 84, top: 440, width: 576, height: 420 }
  });
  const similarSearches = fakeElement({
    text: "Similar Searches\nJ2EE Developer jobs\n13,921 open jobs\nJava Developer jobs\n42,100 open jobs",
    attrs: { tag: "section", class: "aside-section-container similar-searches" },
    rect: { left: 850, top: 200, width: 380, height: 500 }
  });
  const similarJob = similarJobText ? fakeElement({
    text: similarJobText,
    attrs: { tag: "li", class: "job-card-container active similar-job-card" },
    rect: { left: 850, top: 720, width: 380, height: 180 }
  }) : null;
  const body = fakeElement({
    text: `${title}\n${company}\n${resolvedDescription}\n${similarSearches.textContent}${similarJob ? `\n${similarJob.textContent}` : ""}`,
    attrs: { "aria-hidden": "true" },
    children: [headerNode, descriptionNode, similarSearches, similarJob].filter(Boolean),
    rect: { left: 0, top: 0, width: 1280, height: 1400 }
  });
  const selectorMap = {
    ".top-card-layout__card": [headerNode],
    ".top-card-layout": [headerNode],
    ".top-card-layout__title": [titleNode],
    ".topcard__title": [titleNode],
    ".topcard__org-name-link": [companyNode],
    ".topcard__flavor-row .topcard__flavor--bullet": [locationNode],
    "a[href*='/company/']": [companyNode],
    ".show-more-less-html__markup": [descriptionNode],
    ".description__text.description__text--rich": [],
    "section.description .description__text": [],
    "main": [],
    "[role='main']": [],
    "section": [headerNode, similarSearches],
    "h1": [titleNode],
    "[role='heading']": [titleNode],
    "[class*='active' i]": similarJob ? [similarJob] : [],
    ".job-card-container": similarJob ? [similarJob] : [],
    "[class*='job-card' i]": similarJob ? [similarJob] : []
  };
  return {
    title: `${title} | LinkedIn`,
    readyState: "complete",
    body,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker() {
      return makeTextWalker([]);
    }
  };
}

function liberisSoftwareEngineerDescription() {
  return [
    "Some key info for you:",
    "We were founded in 2007 and have provided over $3bn of funding to small businesses so far.",
    "We have been named in CNBC & Statista Top 150 UK Fintechs for 2025 and are a global team with a dynamic presence in six locations.",
    "We are a thriving community of over 290 innovative minds representing more than 27 nationalities and experience from startups to global giants.",
    "Our Product & Engineering Team:",
    "Liberis is building the embedded finance platform that lets partners around the world offer innovative funding products to their small business customers.",
    "Engineering is going through an AI-first transformation, rethinking how teams are structured and how they ship. We empower teams to make decisions, move fast, and take responsibility for the solutions they deliver.",
    "The role:",
    "At Liberis, engineers solve real-world problems for small businesses, shaping products that unlock opportunity at scale. We are hiring across several teams and would love to discuss where you could make the biggest impact.",
    "You will start with an informal recruiter chat before discussing the teams that are hiring and which role could be the best fit. We want engineers who enjoy solving complex problems and taking ownership of what they deliver.",
    "The interview process:",
    "Screening call with Chess (Internal Recruiter) (30 mins)",
    "Video interview with the Hiring Manager (45 mins)",
    "In person code pairing interview with a member of Engineering team (1 hour)",
    "Video interview with the wider Liberis team (1 hour)",
    "What We Think You’ll Need",
    "Proven success writing code in two or more programming languages and a willingness to learn our stack, mostly C# .NET, Node and React.",
    "Requirements include experience developing APIs and services, understanding Agile methods, and resilience where requirements evolve and experimentation is required.",
    "Bonus points include cloud technologies, collaborative pairing methods, financial software, and Test Driven Development experience.",
    "There is an on-call element to this role, which the recruiter will outline at the screening stage.",
    "Our hybrid approach",
    "The hybrid policy requires team members to work in the office at least three days each week while retaining flexibility as a core part of the culture."
  ].join("\n\n");
}

function makeGenericSectionHeadingDocument() {
  const titleNode = fakeElement({ text: "Backend / API Engineer, Payouts", attrs: { tag: "h1" } });
  const inOfficeHeading = fakeElement({ text: "In-office expectations", attrs: { tag: "h1" } });
  const payHeading = fakeElement({ text: "Pay and benefits", attrs: { tag: "h1" } });
  const description = [
    "Who we are",
    "Example Payments builds financial infrastructure used by businesses to accept payments and manage money across markets.",
    "What you'll do",
    "You will build ergonomic APIs and reliable services that process money movement requests while collaborating with product and infrastructure teams.",
    "Responsibilities include designing backend systems, debugging production issues, reviewing code, documenting decisions, and mentoring engineers.",
    "Who you are",
    "Minimum requirements include software engineering experience, strong coding skills, clear communication, and comfort owning distributed systems.",
    "Preferred qualifications include experience with cloud services, containers, relational databases, GraphQL, and large-scale financial tracking.",
    "In-office expectations",
    "The team balances in-person collaboration with flexible working where the role and location allow it.",
    "Pay and benefits",
    "Benefits may include equity, retirement plans, health support, and wellness allowances."
  ].join("\n");
  const descriptionNode = fakeElement({
    text: description,
    innerText: description,
    attrs: { tag: "section", class: "job-description" },
    children: [inOfficeHeading, payHeading],
    selectorMap: { "h1": [inOfficeHeading, payHeading] }
  });
  const mainNode = fakeElement({
    text: description,
    innerText: description,
    attrs: { tag: "main", class: "job-detail" },
    children: [descriptionNode],
    selectorMap: {
      "h1": [inOfficeHeading, payHeading],
      ".job-description": [descriptionNode],
      "[class*='job-description' i]": [descriptionNode],
      "section": [descriptionNode]
    }
  });
  const brandMeta = fakeElement({ text: "", attrs: { tag: "meta", name: "twitter:site", content: "@example_payments" } });
  const noisyCompanyLink = fakeElement({ text: "Global businesses", attrs: { tag: "a", "data-testid": "company-nav-link" } });
  const selectorMap = {
    "h1": [titleNode, inOfficeHeading, payHeading],
    ".job-description": [descriptionNode],
    "[class*='job-description' i]": [descriptionNode],
    "main": [mainNode],
    "section": [descriptionNode],
    "meta[name='twitter:site']": [brandMeta],
    "[data-testid*='company' i]": [noisyCompanyLink]
  };
  return {
    title: "Backend / API Engineer, Payouts",
    body: fakeElement({ text: `Backend / API Engineer, Payouts\n${description}`, children: [titleNode, mainNode] }),
    createElement() {
      return {
        innerHTML: "",
        get textContent() {
          return this.innerHTML.replace(/<[^>]+>/g, " ");
        }
      };
    },
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function makeLinkedInDirectHiddenAboutAnchorDocument() {
  const title = "Entry-Level Sales Role";
  const company = "Fresha";
  const location = "London, England, United Kingdom";
  const visibleBody = [
    "Role overview",
    "Fresha is looking for an entry-level sales representative to support salons and wellness businesses across the UK.",
    "Responsibilities include prospecting new accounts, qualifying opportunities, booking demos, updating CRM records, and working with account executives on handover notes.",
    "Requirements include strong communication, resilience, attention to detail, curiosity, and interest in software sales.",
    "Skills include organisation, outbound email, phone confidence, pipeline management, and willingness to learn Salesforce and HubSpot."
  ].join("\n\n");
  const hiddenAnchor = fakeElement({
    text: "About the job",
    attrs: { hidden: true, tag: "span" },
    rect: { left: 0, top: 0, width: 0, height: 0 }
  });
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company, attrs: { tag: "a", href: "https://www.linkedin.com/company/fresha/" } });
  const locationNode = fakeElement({ text: location });
  const headerNode = fakeElement({
    text: [title, company, location].join("\n"),
    attrs: { class: "job-details-jobs-unified-top-card jobs-unified-top-card", tag: "section" },
    children: [titleNode, companyNode, locationNode],
    rect: { left: 0, top: 0, width: 1200, height: 260 }
  });
  const descriptionNode = fakeElement({
    text: visibleBody,
    innerText: visibleBody,
    cloneText: visibleBody,
    cloneInnerText: visibleBody,
    attrs: { id: "job-details", class: "jobs-description-content__text jobs-description", tag: "section" },
    children: [hiddenAnchor],
    rect: { left: 0, top: 260, width: 900, height: 900 }
  });
  const mainText = [title, company, location, visibleBody].join("\n");
  const mainNode = fakeElement({
    text: mainText,
    innerText: mainText,
    cloneText: mainText,
    cloneInnerText: mainText,
    attrs: { id: "workspace", class: "workspace jobs-details job-view-layout jobs-details__main-content", tag: "main", role: "main" },
    children: [headerNode, descriptionNode],
    rect: { left: 0, top: 0, width: 1280, height: 1300 }
  });
  const selectorMap = {
    "main": [mainNode],
    "[role='main']": [mainNode],
    "section": [headerNode, descriptionNode],
    "#workspace": [mainNode],
    "#job-details": [descriptionNode],
    ".jobs-description-content__text": [descriptionNode],
    ".jobs-description": [descriptionNode],
    ".jobs-details__main-content": [mainNode],
    ".jobs-details": [mainNode],
    ".job-view-layout": [mainNode],
    "h1": [titleNode],
    "[role='heading']": [titleNode],
    "span": [hiddenAnchor],
    "div": [descriptionNode],
    "a[href*='/company/']": [companyNode],
    ".jobs-unified-top-card__company-name a": [companyNode],
    ".jobs-unified-top-card__bullet": [locationNode],
    ".job-details-jobs-unified-top-card__primary-description-container": [locationNode]
  };
  return {
    title: `${title} | LinkedIn`,
    readyState: "complete",
    body: mainNode,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker() {
      const nodes = [
        { nodeValue: "About the job", textContent: "About the job", parentElement: hiddenAnchor, parentNode: hiddenAnchor }
      ];
      let index = -1;
      return {
        nextNode() {
          index += 1;
          return nodes[index] || null;
        }
      };
    }
  };
}

function makeLinkedInFooterOnlyDocument() {
  const footer = fakeElement({
    text: "AboutAccessibilityHelp CenterPrivacy & TermsAd ChoicesAdvertisingBusiness ServicesGet the LinkedIn appMore",
    attrs: { tag: "footer", role: "contentinfo", class: "global-footer" },
    rect: { left: 0, top: 900, width: 1200, height: 80 }
  });
  const selectorMap = {
    "main": [footer],
    "[role='main']": [footer],
    "section": [footer],
    ".scaffold-layout": [footer]
  };
  return {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: footer,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function makeLinkedInCompanyPromoOnlyDocument() {
  const promo = fakeElement({
    text: [
      "HCA Healthcare UK",
      "1001-5000 employees",
      "Hospitals and Health Care",
      "Overview",
      "We do incredible things for patients across our world-class sites.",
      "Our purpose and shared values guide how we shape a collaborative workplace.",
      "Followers",
      "Company alumni work here"
    ].join("\n"),
    attrs: { tag: "section", class: "org-company-card company-overview" },
    rect: { left: 680, top: 80, width: 0, height: 0 }
  });
  const footer = fakeElement({
    text: "AboutAccessibilityHelp CenterPrivacy & TermsAd ChoicesAdvertisingBusiness ServicesGet the LinkedIn appMore",
    attrs: { tag: "footer", role: "contentinfo", class: "global-footer" },
    rect: { left: 0, top: 900, width: 1200, height: 80 }
  });
  const selectorMap = {
    "main": [promo, footer],
    "[role='main']": [promo],
    "section": [promo],
    ".scaffold-layout": [promo, footer]
  };
  return {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: promo,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function makeLinkedInDelayedDetailDocument() {
  const footer = fakeElement({
    text: "AboutAccessibilityHelp CenterPrivacy & TermsAd ChoicesAdvertisingBusiness ServicesGet the LinkedIn appMore",
    attrs: { tag: "footer", role: "contentinfo", class: "global-footer" },
    rect: { left: 0, top: 900, width: 1200, height: 80 }
  });
  const title = "Graduate Operations Analyst";
  const company = "Example Analytics";
  const location = "London, England, United Kingdom";
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company, attrs: { tag: "a", href: "https://www.linkedin.com/company/example-analytics/" } });
  const locationNode = fakeElement({ text: location });
  const headerNode = fakeElement({
    text: [title, company, location].join("\n"),
    attrs: { class: "jobs-unified-top-card" },
    children: [titleNode, companyNode, locationNode],
    rect: { left: 650, top: 80, width: 620, height: 180 }
  });
  const body = [
    "About the job",
    "Responsibilities include maintaining dashboards, coordinating weekly reporting, updating project trackers, preparing stakeholder notes, and documenting operational changes.",
    "Requirements include Excel, communication, attention to detail, confidence working with deadlines, and experience supporting project or operations teams.",
    "Skills include organisation, analysis, stakeholder management, written communication, and comfort learning tools such as Salesforce, Tableau, and Google Sheets.",
    "This full-time London role offers hybrid working, salary, benefits, training, and progression for an early-career analyst.",
    "More jobs",
    "Recommended jobs",
    "Graduate Account Executive"
  ].join("\n");
  const descriptionNode = fakeElement({
    text: body,
    attrs: { class: "jobs-description-content__text jobs-description", id: "job-details", tag: "section" },
    rect: { left: 650, top: 260, width: 620, height: 900 }
  });
  const detail = fakeElement({
    text: [title, company, location, body].join("\n"),
    attrs: { class: "jobs-search__job-details--container jobs-details", id: "active-job-details" },
    children: [headerNode, descriptionNode],
    rect: { left: 640, top: 0, width: 700, height: 1200 }
  });
  const selectorMap = {
    "main": [footer],
    "[role='main']": [footer],
    "section": [footer],
    ".scaffold-layout": [footer]
  };
  const document = {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: footer,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker() {
      const nodes = document.body === detail
        ? [{ nodeValue: "About the job", textContent: "About the job", parentElement: descriptionNode, parentNode: descriptionNode }]
        : [];
      let index = -1;
      return {
        nextNode() {
          index += 1;
          return nodes[index] || null;
        }
      };
    },
    __mountLinkedInDetail() {
      document.body = detail;
      selectorMap.main = [detail];
      selectorMap["[role='main']"] = [detail];
      selectorMap["main#workspace"] = [detail];
      selectorMap[".jobs-search__job-details--container"] = [detail];
      selectorMap[".jobs-search__job-details"] = [detail];
      selectorMap[".jobs-details"] = [detail];
      selectorMap[".jobs-description-content__text"] = [descriptionNode];
      selectorMap[".jobs-description"] = [descriptionNode];
      selectorMap["#job-details"] = [descriptionNode];
      selectorMap.section = [descriptionNode];
      selectorMap.h1 = [titleNode];
      selectorMap["[role='heading']"] = [titleNode];
      selectorMap.div = [detail, descriptionNode];
      selectorMap["a[href*='/company/']"] = [companyNode];
    }
  };
  return document;
}

function makeLinkedInZeroSizePanelDocument() {
  const panel = fakeElement({
    text: [
      "About the job",
      "Responsibilities include coordinating dashboards, updating stakeholders, and documenting operational changes.",
      "Requirements include Excel, communication, attention to detail, and comfort working with deadlines.",
      "Qualifications include internship experience, analytical thinking, and strong written communication."
    ].join("\n"),
    attrs: { class: "jobs-search__job-details--container jobs-details", id: "active-job-details" },
    rect: { left: 650, top: 0, width: 0, height: 0 }
  });
  const selectorMap = {
    ".jobs-search__job-details--container": [panel],
    ".jobs-search__job-details": [panel],
    ".jobs-details": [panel],
    "[class*='jobs-search__job-details' i]": [panel],
    "[class*='jobs-details' i]": [panel],
    "main": [panel],
    "[role='main']": [panel],
    "section": [panel]
  };
  return {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: panel,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function makeLinkedInVisibleTextNodeOnlyRightPanelDocument({ splitAnchor = false, zeroAnchorParent = false, viewportProbeOnly = false } = {}) {
  const title = "Entry-Level Sales Role";
  const company = "Fresha";
  const location = "London, England, United Kingdom";
  const description = freshaSalesDescription();
  const leftPanel = fakeElement({
    text: linkedInLeftListText(),
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    rect: { left: 0, top: 0, width: 420, height: 1100 },
    jobCards: 6
  });
  const footer = fakeElement({
    text: "AboutAccessibilityHelp CenterPrivacy & TermsAd ChoicesAdvertisingBusiness ServicesGet the LinkedIn appMore",
    attrs: { tag: "footer", role: "contentinfo", class: "global-footer" },
    rect: { left: 0, top: 900, width: 1200, height: 80 }
  });
  const promo = fakeElement({
    text: "Fresha company overview\n1001-5000 employees\nBeauty and wellness software\nFollowers",
    attrs: { tag: "section", class: "company-overview employer-card" },
    rect: { left: 700, top: 80, width: 520, height: 220 }
  });
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" }, rect: { left: 700, top: 180, width: 500, height: 44 } });
  const companyNode = fakeElement({ text: company, attrs: { tag: "a", href: "https://www.linkedin.com/company/fresha/" }, rect: { left: 700, top: 130, width: 140, height: 24 } });
  const locationNode = fakeElement({ text: location, rect: { left: 700, top: 236, width: 480, height: 22 } });
  const spanAbout = fakeElement({ text: "About", attrs: { tag: "span" }, rect: { left: 700, top: 520, width: 82, height: 30 } });
  const spanTheJob = fakeElement({ text: " the job", attrs: { tag: "span" }, rect: { left: 782, top: 520, width: 110, height: 30 } });
  const aboutHeading = fakeElement({
    text: "About the job",
    attrs: { tag: "h2", class: "jobs-description__heading" },
    children: splitAnchor ? [spanAbout, spanTheJob] : [],
    rect: zeroAnchorParent
      ? { left: 700, top: 520, width: 0, height: 0 }
      : { left: 700, top: 520, width: 220, height: 34 }
  });
  const descriptionText = [title, company, location, description].join("\n");
  const descriptionNode = fakeElement({
    text: descriptionText,
    innerText: descriptionText,
    cloneText: descriptionText,
    cloneInnerText: descriptionText,
    attrs: { id: "job-details", class: "xYz_bodycopy", tag: "section" },
    children: [aboutHeading],
    rect: { left: 680, top: 500, width: 650, height: 900 },
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      "h2": [aboutHeading],
      ".jobs-unified-top-card__company-name a": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode]
    }
  });
  const rightPanelText = [title, company, location, description].join("\n");
  const rightPanel = fakeElement({
    text: rightPanelText,
    innerText: rightPanelText,
    cloneText: rightPanelText,
    cloneInnerText: rightPanelText,
    attrs: { class: "hashed-right-pane", id: "right-detail-panel", "data-job-id": "4402987230" },
    children: [titleNode, companyNode, locationNode, descriptionNode],
    rect: { left: 650, top: 80, width: 700, height: 1250 },
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      "h2": [aboutHeading],
      "#job-details": [descriptionNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "section": [descriptionNode]
    }
  });
  const mainText = [linkedInLeftListText(), rightPanelText].join("\n");
  const mainNode = fakeElement({
    text: mainText,
    innerText: mainText,
    attrs: { tag: "main", class: "scaffold-layout jobs-search-two-pane" },
    children: [leftPanel, rightPanel],
    rect: { left: 0, top: 0, width: 1380, height: 1300 }
  });
  const shellNode = fakeElement({
    text: [footer.textContent, promo.textContent].join("\n"),
    attrs: { tag: "main", class: "scaffold-layout page-shell" },
    children: [footer, promo],
    rect: { left: 0, top: 0, width: 1380, height: 1000 }
  });
  const selectorMap = {
    "main": [footer, promo],
    "[role='main']": [promo],
    "section": [promo],
    ".scaffold-layout": [footer, promo],
    ".jobs-search-results-list": [leftPanel],
    ".scaffold-layout__list": [leftPanel]
  };
  const bodyNode = viewportProbeOnly ? shellNode : mainNode;
  const treeNodes = splitAnchor
    ? [
        fakeTextNode("About", spanAbout),
        fakeTextNode(" the job", spanTheJob),
        fakeTextNode(description, descriptionNode)
      ]
    : [
        fakeTextNode("About the job", aboutHeading, zeroAnchorParent ? { left: 700, top: 520, width: 220, height: 34 } : null),
        fakeTextNode(description, descriptionNode)
      ];
  const contains = (parent, child) => {
    if (!parent || !child) return false;
    if (parent === child) return true;
    let current = child.parentElement || child.parentNode || null;
    let depth = 0;
    while (current && depth < 20) {
      if (current === parent) return true;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  };
  return {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: bodyNode,
    documentElement: fakeElement({ text: bodyNode.textContent, rect: { left: 0, top: 0, width: 1400, height: 900 } }),
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      if (selector.includes("job-card") || selector.includes("jobCard") || selector.includes("job-list") || selector.includes("data-job-id")) return [];
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker(rootNode) {
      if (viewportProbeOnly) return makeTextWalker([]);
      return makeTextWalker(treeNodes.filter((node) => contains(rootNode, node.parentElement)));
    },
    elementFromPoint(x, y) {
      if (!viewportProbeOnly) return null;
      if (x >= 650 && y >= 450) return descriptionNode;
      if (x >= 650) return rightPanel;
      return shellNode;
    }
  };
}

function makeLinkedInFooterAboutJobAnchorDocument() {
  const footer = fakeElement({
    text: "About the job\nPrivacy & Terms\nAccessibility\nAdvertising\nBusiness Services",
    attrs: { tag: "footer", role: "contentinfo", class: "global-footer" },
    rect: { left: 0, top: 100, width: 1200, height: 120 }
  });
  const selectorMap = {
    "main": [footer],
    "[role='main']": [footer],
    "section": [footer],
    "footer": [footer],
    ".scaffold-layout": [footer]
  };
  return {
    title: "LinkedIn Jobs",
    readyState: "complete",
    body: footer,
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    },
    createTreeWalker() {
      return makeTextWalker([fakeTextNode("About the job", footer)]);
    }
  };
}

function makeLinkedInPromoThenValidDetailDocument({ promoText, title, company, location, description }) {
  const promoNode = fakeElement({
    text: promoText,
    attrs: { class: "jobs-search__job-details--container jobs-details__main-content", tag: "section" },
    rect: { left: 650, top: 0, width: 700, height: 900 }
  });
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: location });
  const descriptionNode = fakeElement({
    text: description,
    attrs: { id: "job-details", class: "jobs-description-content__text", tag: "div" },
    rect: { left: 650, top: 320, width: 700, height: 900 }
  });
  const validPanelText = [title, company, location, description].join("\n");
  const validPanel = fakeElement({
    text: validPanelText,
    attrs: { class: "jobs-search__job-details--container jobs-details__main-content", tag: "section" },
    children: [titleNode, companyNode, locationNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-details-top-card__company-url": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "[class*='location' i]": [locationNode],
      "#job-details": [descriptionNode],
      ".jobs-description-content__text": [descriptionNode],
      ".jobs-description": [descriptionNode],
      "div": [descriptionNode]
    },
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  });
  const leftPanel = fakeElement({
    text: linkedInLeftListText(),
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 420, height: 1200 }
  });
  const mainNode = fakeElement({
    text: [linkedInLeftListText(), promoText, validPanelText].join("\n"),
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel, promoNode, validPanel],
    selectorMap: {
      ".jobs-search-results-list": [leftPanel],
      ".scaffold-layout__list": [leftPanel],
      ".jobs-search__job-details--container": [promoNode, validPanel],
      ".jobs-details__main-content": [promoNode, validPanel],
      ".jobs-details": [promoNode, validPanel],
      "section": [promoNode, validPanel],
      "h1": [titleNode],
      "[role='heading']": [titleNode]
    },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 1350, height: 1200 }
  });
  const selectorMap = {
    ".jobs-search-results-list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    "[class*='jobs-search-results' i]": [leftPanel],
    "[class*='scaffold-layout__list' i]": [leftPanel],
    ".jobs-search__job-details--container": [promoNode, validPanel],
    ".jobs-search__job-details": [promoNode, validPanel],
    ".jobs-search__right-rail": [promoNode, validPanel],
    ".jobs-details__main-content": [promoNode, validPanel],
    ".jobs-details": [promoNode, validPanel],
    "[class*='jobs-details' i]": [promoNode, validPanel],
    "main": [mainNode],
    "[role='main']": [mainNode],
    "section": [promoNode, validPanel],
    "h1": [titleNode],
    "[role='heading']": [titleNode]
  };
  return makeDocument({
    description: validPanelText,
    title,
    company,
    documentTitle: "LinkedIn Jobs",
    selectorMap,
    bodyText: mainNode.textContent
  });
}

function makeLinkedInUnfamiliarAboutAnchorDocument({ leftText, title, company, location, description }) {
  const titleNode = fakeElement({ text: title });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: location });
  const descriptionNode = fakeElement({
    text: description,
    attrs: { class: "ember-view narrative-copy", tag: "div" },
    rect: { left: 700, top: 380, width: 620, height: 900 }
  });
  const rightPanel = fakeElement({
    text: [title, company, location, "Apply", "Save", description].filter(Boolean).join("\n"),
    attrs: { class: "ember-view selected-posting-pane", id: "selected-posting", tag: "section" },
    children: [descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-details-top-card__company-url": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "[class*='location' i]": [locationNode],
      "div": [descriptionNode]
    },
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  });
  const leftPanel = fakeElement({
    text: leftText,
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 420, height: 1200 }
  });
  const mainNode = fakeElement({
    text: [leftText, rightPanel.textContent].join("\n"),
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel, rightPanel],
    selectorMap: {
      "section": [rightPanel],
      "div": [leftPanel, rightPanel, descriptionNode],
      "h1": [titleNode],
      "[role='heading']": [titleNode]
    },
    rect: { left: 0, top: 0, width: 1350, height: 1200 }
  });
  return makeDocument({
    description: rightPanel.textContent,
    title,
    company,
    documentTitle: "LinkedIn Jobs",
    selectorMap: {
      "#job-details": [],
      ".jobs-search__job-details--container": [],
      ".jobs-search__job-details": [],
      ".jobs-search__right-rail": [],
      ".jobs-details__main-content": [],
      ".jobs-details": [],
      ".job-view-layout": [],
      ".jobs-description-content__text": [],
      ".jobs-description": [],
      ".jobs-search-results-list": [leftPanel],
      ".scaffold-layout__list": [leftPanel],
      "[class*='jobs-search-results' i]": [leftPanel],
      "[class*='scaffold-layout__list' i]": [leftPanel],
      "main": [mainNode],
      "section": [rightPanel],
      "div": [leftPanel, rightPanel, descriptionNode],
      "h1": [titleNode],
      "[role='heading']": [titleNode]
    },
    bodyText: mainNode.textContent
  });
}

function makeLinkedInHashedDetailDocument({
  leftText,
  title,
  company,
  location,
  description,
  activeJobId = "",
  hiddenStalePanel = null,
  stalePanelVisible = false
}) {
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: location });
  const headerText = [title, company, location, "Apply", "Save"].filter(Boolean).join("\n");
  const headerNode = fakeElement({
    text: headerText,
    attrs: { class: "_2ab1c _9ef03", tag: "section", "data-job-id": activeJobId },
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      "[class*='location' i]": [locationNode]
    },
    rect: { left: 650, top: 20, width: 700, height: 220 }
  });
  const descriptionNode = fakeElement({
    text: description,
    attrs: { class: "_905c4fe2 _81f0ce2b _4904c7ef _3d7860a2", tag: "div" },
    rect: { left: 650, top: 300, width: 700, height: 900 }
  });
  const rightPanelText = [headerText, description].filter(Boolean).join("\n");
  const rightPanel = fakeElement({
    text: rightPanelText,
    attrs: { class: "_visibleLinkedInPane _currentJob", tag: "section", "data-job-id": activeJobId },
    children: [headerNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      "[class*='location' i]": [locationNode],
      "section": [headerNode],
      "div": [headerNode, descriptionNode]
    },
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  });
  const hiddenPanel = hiddenStalePanel ? fakeElement({
    text: [
      hiddenStalePanel.title,
      hiddenStalePanel.company,
      hiddenStalePanel.location,
      hiddenStalePanel.description
    ].filter(Boolean).join("\n"),
    attrs: {
      class: "jobs-details__main-content jobs-search__job-details--container",
      tag: "section",
      ...(stalePanelVisible ? {} : { style: "display: none", hidden: true, "aria-hidden": "true" }),
      "data-job-id": hiddenStalePanel.activeJobId || ""
    },
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  }) : null;
  const leftCards = Array.from({ length: 6 }, (_, index) => fakeElement({
    text: `Recommended job ${index + 1}\nExample Employer ${index + 1}\nLondon\nViewed Promoted Easy Apply`,
    attrs: { class: "job-card-container", "data-job-id": String(index + 1) }
  }));
  const leftPanel = fakeElement({
    text: leftText,
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    children: leftCards,
    jobCards: 6,
    rect: { left: 0, top: 0, width: 420, height: 1200 }
  });
  const mainChildren = [leftPanel, hiddenPanel, rightPanel].filter(Boolean);
  const mainNode = fakeElement({
    text: [leftText, hiddenPanel?.textContent || "", rightPanelText].filter(Boolean).join("\n"),
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: mainChildren,
    selectorMap: {
      ".jobs-search-results-list": [leftPanel],
      ".scaffold-layout__list": [leftPanel],
      ".jobs-details__main-content": hiddenPanel ? [hiddenPanel] : [],
      ".jobs-search__job-details--container": hiddenPanel ? [hiddenPanel] : [],
      "section": [headerNode, rightPanel, ...(hiddenPanel ? [hiddenPanel] : [])],
      "div": [leftPanel, rightPanel, headerNode, descriptionNode],
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      "[class*='location' i]": [locationNode]
    },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 1350, height: 1200 }
  });
  const selectorMap = {
    ".jobs-search-results-list": [leftPanel],
    ".jobs-search-results-list__list": [leftPanel],
    ".jobs-search-results__list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    ".jobs-search-two-pane__results": [leftPanel],
    "[class*='jobs-search-results' i]": [leftPanel],
    "[class*='scaffold-layout__list' i]": [leftPanel],
    "[class*='jobs-search-two-pane__results' i]": [leftPanel],
    "[class*='job-card-container' i]": leftCards,
    ".jobs-details__main-content": hiddenPanel ? [hiddenPanel] : [],
    ".jobs-search__job-details--container": hiddenPanel ? [hiddenPanel] : [],
    "[class*='jobs-details' i]": hiddenPanel ? [hiddenPanel] : [],
    "main": [mainNode],
    "[role='main']": [mainNode],
    "section": [headerNode, rightPanel, ...(hiddenPanel ? [hiddenPanel] : [])],
    "div": [leftPanel, rightPanel, headerNode, descriptionNode],
    "h1": [titleNode],
    "[role='heading']": [titleNode],
    ".jobs-unified-top-card__company-name a": [companyNode],
    ".job-details-jobs-unified-top-card__company-name": [companyNode],
    ".jobs-unified-top-card__company-name": [companyNode],
    ".jobs-unified-top-card__bullet": [locationNode],
    "[class*='location' i]": [locationNode]
  };
  return {
    title: "LinkedIn Jobs",
    body: fakeElement({ text: mainNode.textContent }),
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function makeLinkedInHeaderOnlySelectorWithGenericBodyDocument({
  leftText,
  title,
  company,
  location,
  description,
  activeJobId = ""
}) {
  const titleNode = fakeElement({ text: title, attrs: { tag: "h1" } });
  const companyNode = fakeElement({ text: company });
  const locationNode = fakeElement({ text: location });
  const headerNode = fakeElement({
    text: [title, company, location, "Apply", "Save"].filter(Boolean).join("\n"),
    attrs: { class: "job-details-jobs-unified-top-card jobs-unified-top-card", tag: "section", "data-job-id": activeJobId },
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-details-top-card__company-url": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "[class*='location' i]": [locationNode]
    },
    rect: { left: 650, top: 0, width: 700, height: 240 }
  });
  const descriptionNode = fakeElement({
    text: description,
    attrs: { class: "_bodycopy _hashed _visible", tag: "div" },
    rect: { left: 650, top: 320, width: 700, height: 840 }
  });
  const rightPanel = fakeElement({
    text: [headerNode.textContent, description].filter(Boolean).join("\n"),
    attrs: { class: "_rightPane _activeLinkedInDetail", tag: "section" },
    children: [headerNode, descriptionNode],
    selectorMap: {
      "h1": [titleNode],
      "[role='heading']": [titleNode],
      ".job-details-jobs-unified-top-card": [headerNode],
      ".jobs-unified-top-card": [headerNode],
      ".jobs-unified-top-card__company-name a": [companyNode],
      ".job-details-jobs-unified-top-card__company-name": [companyNode],
      ".jobs-unified-top-card__company-name": [companyNode],
      ".jobs-details-top-card__company-url": [companyNode],
      "a[href*='/company/']": [companyNode],
      ".jobs-unified-top-card__bullet": [locationNode],
      ".job-details-jobs-unified-top-card__primary-description-container": [locationNode],
      "[class*='location' i]": [locationNode],
      "section": [headerNode],
      "div": [headerNode, descriptionNode]
    },
    rect: { left: 650, top: 0, width: 700, height: 1200 }
  });
  const leftPanel = fakeElement({
    text: leftText,
    attrs: { class: "jobs-search-results-list scaffold-layout__list" },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 420, height: 1200 }
  });
  const mainNode = fakeElement({
    text: [leftText, rightPanel.textContent].filter(Boolean).join("\n"),
    attrs: { class: "scaffold-layout jobs-search-two-pane", tag: "main" },
    children: [leftPanel, rightPanel],
    selectorMap: {
      ".jobs-search-results-list": [leftPanel],
      ".scaffold-layout__list": [leftPanel],
      ".job-details-jobs-unified-top-card": [headerNode],
      ".jobs-unified-top-card": [headerNode],
      [`[data-job-id='${activeJobId}']`]: [headerNode],
      "section": [headerNode, rightPanel],
      "div": [leftPanel, rightPanel, headerNode, descriptionNode],
      "h1": [titleNode],
      "[role='heading']": [titleNode]
    },
    jobCards: 6,
    rect: { left: 0, top: 0, width: 1350, height: 1200 }
  });
  const selectorMap = {
    ".jobs-search-results-list": [leftPanel],
    ".jobs-search-results-list__list": [leftPanel],
    ".jobs-search-results__list": [leftPanel],
    ".scaffold-layout__list": [leftPanel],
    ".jobs-search-two-pane__results": [leftPanel],
    "[class*='jobs-search-results' i]": [leftPanel],
    "[class*='scaffold-layout__list' i]": [leftPanel],
    "[class*='jobs-search-two-pane__results' i]": [leftPanel],
    "[class*='job-card-container' i]": [],
    ".job-details-jobs-unified-top-card": [headerNode],
    ".jobs-unified-top-card": [headerNode],
    ".job-details-jobs-unified-top-card__container": [headerNode],
    [`[data-job-id='${activeJobId}']`]: [headerNode],
    "main": [mainNode],
    "[role='main']": [mainNode],
    "section": [headerNode, rightPanel],
    "div": [leftPanel, rightPanel, headerNode, descriptionNode],
    "h1": [titleNode],
    "[role='heading']": [titleNode]
  };
  return {
    title: "LinkedIn Jobs",
    body: fakeElement({ text: mainNode.textContent }),
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      return selectedNodes(selector, selectorMap);
    }
  };
}

function fakeElement({ text = "", innerText = text, cloneText = text, cloneInnerText = innerText, attrs = {}, children = [], selectorMap = {}, jobCards = 0, rect = null } = {}) {
  const cardNodes = Array.from({ length: jobCards }, (_, index) => fakeElement({
    text: `Job card ${index + 1}\nEmployer ${index + 1}\nViewed Promoted Easy Apply`,
    attrs: { class: "job-card-container", "data-job-id": String(index + 1) }
  }));
  const element = {
    nodeType: 1,
    hidden: Boolean(attrs.hidden),
    id: attrs.id || "",
    className: attrs.class || "",
    tagName: String(attrs.tag || "div").toUpperCase(),
    nodeName: String(attrs.tag || "div").toUpperCase(),
    parentElement: null,
    parentNode: null,
    children,
    selectorMap,
    innerText,
    textContent: text,
    getAttribute(name) {
      return attrs[name] || "";
    },
    querySelector(selector) {
      return firstSelected(selector, selectorMap) || null;
    },
    querySelectorAll(selector) {
      const mapped = selectedNodes(selector, selectorMap);
      if (mapped.length) return mapped;
      if (selector.includes("button") || selector.includes("[role='button']") || selector.includes("a")) {
        return children.filter((child) =>
          child.getAttribute?.("aria-expanded") ||
          child.getAttribute?.("role") === "button" ||
          String(child.tagName || "").toLowerCase() === "button"
        );
      }
      if (selector.includes("section") || selector.includes("article") || selector.includes("div") || selector.includes("description")) {
        return children.filter((child) => !child.getAttribute?.("aria-expanded") && child.getAttribute?.("role") !== "button");
      }
      if (selector.includes("job-card") || selector.includes("jobCard") || selector.includes("job-list") || selector.includes("data-job-id")) return cardNodes;
      return [];
    },
    getBoundingClientRect() {
      return rect || { left: 650, top: 0, width: 640, height: 1000 };
    },
	    cloneNode() {
	      const clonedChildren = children.map((child) => child?.cloneNode?.() || child);
	      return fakeElement({ text: cloneText, innerText: cloneInnerText, cloneText, cloneInnerText, attrs, children: clonedChildren, selectorMap, jobCards, rect });
	    },
    remove() {}
  };
  [...children, ...cardNodes].forEach((child) => {
    if (!child) return;
    child.parentElement = element;
    child.parentNode = element;
  });
  return element;
}

function fakeTextNode(text, parent, rect = null) {
  return {
    nodeType: 3,
    nodeValue: text,
    textContent: text,
    parentElement: parent,
    parentNode: parent,
    getBoundingClientRect() {
      return rect || parent?.getBoundingClientRect?.() || { left: 650, top: 0, width: 640, height: 28 };
    }
  };
}

function makeTextWalker(nodes = []) {
  let index = -1;
  return {
    nextNode() {
      index += 1;
      return nodes[index] || null;
    }
  };
}

function firstSelected(selector, selectorMap) {
  return selectedNodes(selector, selectorMap)[0] || null;
}

function selectedNodes(selector, selectorMap = {}) {
  const results = [];
  const seen = new Set();
  for (const [key, nodes] of Object.entries(selectorMap)) {
    if (!selectorMatches(selector, key)) continue;
    const list = Array.isArray(nodes) ? nodes : [nodes].filter(Boolean);
    for (const node of list) {
      if (!node || seen.has(node)) continue;
      seen.add(node);
      results.push(node);
    }
  }
  return results;
}

function selectorMatches(selector = "", key = "") {
  if (!selector || !key) return false;
  if (selector === key) return true;
  const parts = selector.split(",").map((part) => part.trim());
  if (parts.includes(key)) return true;
  if (key.includes("*=") || key.includes("[") || key.includes(" ")) return selector.includes(key);
  return parts.some((part) => part === key || part.includes(key));
}

function linkedInLeftListText() {
  return [
    "Top job picks for you",
    "Based on your profile, preferences, and activity like applies, searches, and saves",
    "439 results",
    "Staffr",
    "London Area, United Kingdom (On-site)",
    "Viewed Promoted Easy Apply",
    "Associate, Client Service",
    "Guidepoint London",
    "London, England, United Kingdom (Hybrid)",
    "Viewed Promoted Easy Apply",
    "Sales Trainee, Intern",
    "Tencent Cloud",
    "London, United Kingdom (On-site)",
    "Promoted Easy Apply",
    "Marketing Graduate",
    "Mo\u00ebt Hennessy",
    "London, United Kingdom",
    "Viewed Promoted Easy Apply"
  ].join("\n");
}

function freshaSalesDescription() {
  return [
    "About the job",
    "The AI-powered OS for beauty, wellness and self-care",
    "About Fresha",
    "Fresha is the AI-powered operating system for the global beauty, wellness and self-care industry, connecting salons and barbers to spas, medspas, fitness studios and clients.",
    "Fresha is looking for an entry-level sales representative to support salons and wellness businesses across the UK as they adopt modern booking, payments, customer engagement and marketplace tools.",
    "Responsibilities include prospecting salons, qualifying opportunities, booking demos, updating CRM records, preparing clear handover notes, following up with owners, and working with account executives to keep pipeline data accurate.",
    "Requirements include clear communication, resilience, curiosity, organisation, attention to detail, phone confidence, and interest in software sales, customer-facing work or commercial problem solving.",
    "Skills include organisation, outbound email, discovery questions, stakeholder communication, pipeline management, written follow-up, and willingness to learn tools such as Salesforce, HubSpot and LinkedIn Sales Navigator.",
    "This full-time London role offers salary, commission, structured training, benefits, hybrid working and a clear progression path for someone ready to build a career in sales."
  ].join("\n\n");
}

function decagonSdrDescription() {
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
    "You will coordinate daily implementation tasks, update project trackers, prepare notes for stakeholders, and keep customer handovers moving.",
    "Responsibilities include checking data quality, documenting process changes, arranging follow-up actions, and escalating blockers to the team lead.",
    "Requirements include strong written communication, spreadsheet confidence, attention to detail, and experience supporting clients or internal teams.",
    "The role involves hybrid working in London, full-time hours, structured onboarding, and regular collaboration with operations and product colleagues.",
    "The successful candidate will be comfortable prioritising requests, asking clear questions, and improving repeatable workflows over time."
  ].join("\n\n");
}

function mixedEmployerOverviewWithWeakRoleDetailsText() {
  return [
    "Why choose ExampleCorp We are a global organisation with shared values, inclusive culture, and world-class teams across many locations.",
    "Our people work together with purpose, belonging, creativity, and a commitment to making a positive difference every day.",
    "You will join a supportive workplace with opportunities to grow and contribute to the organisation.",
    "This page content is still mostly company information and does not show the selected advert details."
  ].join("\n\n");
}

function mixedEmployerOverviewWithStrongRoleDetailsText() {
  return [
    "ExampleCorp is a collaborative organisation with a practical culture focused on customer outcomes.",
    "Responsibilities include preparing weekly operations reports, coordinating stakeholder updates, documenting process improvements, and checking data quality.",
    "Requirements include Excel, clear written communication, attention to detail, and experience supporting customers, operations teams, or consulting projects.",
    "The role involves full-time hybrid working in London, regular reporting to an operations manager, and collaboration with product and customer teams.",
    "Qualifications include a graduate degree or internship experience, with nice to have experience using SQL, CRM systems, or workflow tools."
  ].join("\n\n");
}

function readableLinkedInCurrentJobWithoutHeadingsText() {
  return [
    "About the job",
    "You will support daily client operations and research customer questions across several live workflows.",
    "The work involves preparing notes, tracking follow-up actions, improving internal documents, and communicating progress clearly to colleagues.",
    "Responsibilities include coordinating stakeholder updates, checking data quality, preparing client-ready summaries, and documenting next steps.",
    "Requirements include strong written communication, spreadsheet confidence, attention to detail, and experience supporting customers or internal teams.",
    "You will manage small pieces of work from request through completion, keep records accurate, and help identify where processes can be clearer.",
    "This suits someone organised, curious, comfortable with ambiguity, and willing to learn how advisory projects move from initial question to useful output.",
    "The hiring manager is looking for careful judgement, written clarity, good spreadsheet habits, and the confidence to ask sensible questions when priorities change.",
    "Over time the person will support more complex research requests, prepare client-ready summaries, and coordinate handovers between analysts and senior stakeholders."
  ].join("\n\n");
}

function panelBoundReadableTextWithoutTidySignals() {
  return [
    "About the job",
    "You will manage weekly onboarding plans for new accounts and keep each handover moving from request to completion with clear notes.",
    "You will manage shared trackers, check that required documents are ready, and keep the next action visible for colleagues who rely on the same workflow.",
    "Responsibilities include preparing onboarding notes, coordinating stakeholder updates, checking data quality, and documenting each completed handover.",
    "Requirements include clear written communication, strong organisation, attention to detail, and confidence using spreadsheets or shared workflow tools.",
    "You will manage competing requests with calm judgement, ask clear questions when priorities change, and keep written updates concise enough for busy readers.",
    "You will manage small improvements to templates and records so recurring tasks become easier to repeat and easier for another person to pick up.",
    "You will manage routine reporting packs, compare details carefully before sending updates, and make sure each completed item has a useful audit trail.",
    "You will manage your own queue while learning how the wider operation works, building confidence with practical administration and careful decision making."
  ].join("\n\n");
}

function validDescription() {
  return [
    "About the job",
    "You will analyse product usage, build weekly reports, and communicate insight to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, experiment reporting, and explaining product trends.",
    "Requirements include analytical thinking, clear written communication, Excel, SQL willingness, and attention to detail.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
    "Location: Manchester, hybrid. Salary is competitive. Apply by 30 June 2026."
  ].join("\n").repeat(3);
}

module.exports = {
  loadHelper,
  makeDocument,
  makeLinkedInTwoPaneDocument,
  fakeElement,
  validDescription
};
