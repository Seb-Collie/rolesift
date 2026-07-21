(function () {
  const root = typeof window !== "undefined" ? window : globalThis;
  const DomainPolicy = root.RoleSiftDomainPolicy || {};
  const Shared = root.RoleSiftShared || {};
  const Metadata = root.RoleSiftJobMetadata || {};

  const HELPER_VERSION = "active-job-visible-anchor-v1";
  const READINESS_MESSAGE_TYPES = new Set([
    "ROLESIFT_GET_ACTIVE_JOB_READINESS_V8"
  ]);
  const EXTRACTION_MESSAGE_TYPES = new Set([
    "ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8"
  ]);
  const DEBUG_MESSAGE_TYPES = new Set([
    "ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_V4"
  ]);
  const SNAPSHOT_MESSAGE_TYPES = new Set([
    "ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT_V1"
  ]);
  const MIN_EXPANDED_DESCRIPTION_CHARS = 520;
  const MIN_MEDIUM_DESCRIPTION_CHARS = 260;
  const MIN_EXTRACTED_JOB_CHARS = 120;
  const LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS = 500;
  const LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS = 400;
  const MAX_DESCRIPTION_CHARS = 26_000;
  const LOW_CONFIDENCE_FALLBACK_MESSAGE = "Couldn\u2019t detect the job description. Open the full job description, then try again. If this site blocks detection, paste the job description manually.";
  const OPEN_ACTIVE_JOB_MESSAGE = "Open the full job description, then scan again.";
  const LINKEDIN_LIST_FALLBACK_MESSAGE = "RoleSift found LinkedIn job-list content instead of the opened job description. Click the job posting on the right, open the full description, then try again.";
  const LINKEDIN_ABOUT_JOB_MISSING_MESSAGE = "Could not confidently detect the LinkedIn 'About the job' section. Please paste the job description manually.";
  const LINKEDIN_OPEN_DIRECT_JOB_MESSAGE = "Open the full LinkedIn job page, then scan again.";
  const LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE = "RoleSift could not find a visible job description on this page.";
  const LINKEDIN_JOB_DESCRIPTION_FRAME_ACCESS_MESSAGE = "RoleSift can see that LinkedIn is displaying the job, but could not access the frame containing the job description. Try opening the full job page or paste the job description.";
  const LINKEDIN_JOB_DESCRIPTION_COMPANY_PROMO_MESSAGE = "RoleSift found employer/company information, but not the actual job description.";
  const LINKEDIN_OPEN_DIRECT_JOB_REQUIRED_CODE = "LINKEDIN_OPEN_DIRECT_JOB_REQUIRED";
  const LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE = "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL";
  const LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE = "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE";
  const LINKEDIN_NOT_FOUND_MESSAGE = LINKEDIN_ABOUT_JOB_MISSING_MESSAGE;
  const LINKEDIN_UNSAFE_ISOLATION_MESSAGE = "RoleSift found LinkedIn job text but could not safely isolate the active posting. Try opening the job in its own page, or paste manually.";
  const LINKEDIN_HEADER_NO_DESCRIPTION_MESSAGE = "RoleSift found the job header but not the opened job description. Open the full About the job section, then try again.";
  const LINKEDIN_DETAIL_READINESS_WAIT_MAX_MS = 3600;
  const LINKEDIN_DETAIL_READINESS_POLL_MS = 200;
  const LINKEDIN_DIRECT_FAST_READINESS_WAIT_MAX_MS = 1800;
  const LINKEDIN_DIRECT_FAST_READINESS_POLL_MS = 120;
  const LINKEDIN_DIRECT_IDENTITY_QUIET_MS = 300;
  const LINKEDIN_DIRECT_PARTIAL_HEADER_QUIET_MS = 600;
  const LINKEDIN_DIRECT_STALE_DESCRIPTION_SIMILARITY = 0.82;
  const NON_LINKEDIN_READINESS_WAIT_MAX_MS = 1200;
  const NON_LINKEDIN_READINESS_POLL_MS = 100;
  const NON_LINKEDIN_READINESS_QUIET_MS = 300;
  const LINKEDIN_DIRECT_FAST_MAX_HEADINGS = 240;
  const LINKEDIN_DIRECT_FAST_MAX_TEXT_NODES = 2400;
  const INITIAL_BROWSER_NAVIGATION_URL = (() => {
    try {
      return cleanText(root.performance?.getEntriesByType?.("navigation")?.[0]?.name || "");
    } catch {
      return "";
    }
  })();
  const READ_MORE_QUALITY_HINT = "If the job posting is not fully opened, press Read more first for a higher-quality scan.";
  const EXPANSION_LABEL_PATTERN = /\b(?:read more|show more|see more|show full description|view full description|more details|show more details|show job details)\b/i;
  const JOB_KEYWORD_PATTERN = /responsibilit|requirement|qualification|skills?|experience|salary|benefit|about (?:the )?(?:role|job)|job description|what you(?:'|\u2019)?ll do|what you will do|deadline|location|hybrid|remote|on-site|onsite|graduate|internship|placement|application/i;
  const LISTING_SIGNAL_PATTERN = /\b(?:jobs found|job alerts?|recommended jobs|similar jobs|similar searches|people also viewed|new jobs for you|search results|sort by|filter by)\b/i;
  const TITLE_HINT_PATTERN = /engineer|developer|analyst|consultant|associate|assistant|manager|designer|intern|internship|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|researcher|scientist|accountant|auditor|vacancy|role|representative|sales|sdr|business development|client service|customer service/i;
  const LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN = /^about\s+the\s+job$/i;
  const LINKEDIN_ABOUT_THE_JOB_TEXT_PATTERN = /(?:^|\n)\s*about\s+the\s+job\s*(?:\n|$)/i;
  const LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN = LINKEDIN_ABOUT_THE_JOB_TEXT_PATTERN;
  const LINKEDIN_ABOUT_JOB_PHRASE = "About the job";
  const LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD = "visible-text-node-anchor-v1";
  const LINKEDIN_ABOUT_JOB_SELECTED_PATH = "linkedin_about_the_job_anchor";
  const LINKEDIN_DIRECT_ABOUT_JOB_SELECTED_PATH = "linkedin_direct_about_job_anchor";
  const LINKEDIN_ABOUT_ANCHOR_FIRST_SELECTED_PATH = "linkedin_about_anchor_first";
  const LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH = "linkedin_about_anchor_bounded";
  const LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH = "linkedin_active_detail_panel";
  const LINKEDIN_ABOUT_JOB_STOP_BOUNDARY_PATTERN = /^(?:similar jobs(?:\b.*)?|similar searches(?:\b.*)?|recommended jobs(?:\b.*)?|people also viewed(?:\b.*)?|about the company(?:\b.*)?|company overview(?:\b.*)?|life at\b.*|meet the hiring team(?:\b.*)?|people you can reach out to(?:\b.*)?|more jobs(?:\b.*)?|see more jobs(?:\b.*)?|explore jobs(?:\b.*)?|people you may know(?:\b.*)?|company insights(?:\b.*)?|alumni|employees|followers|footer|get the app(?:\b.*)?|privacy\s*&\s*terms(?:\b.*)?)$/i;
  const LINKEDIN_DETAIL_SELECTOR_PATTERN = /(?:job-details|jobs-details|jobs-search__job-details|scaffold-layout__detail|jobdescription|job-description|description)/i;
  const LINKEDIN_LIST_SELECTOR_PATTERN = /(?:jobs-search-results|jobs-search-two-pane__results|scaffold-layout__list|job-card|job-list|results__list|job-card-container)/i;
  const LINKEDIN_LIST_CONTAMINATION_PATTERN = /\b(?:top job picks for you|based on your profile|jobs based on your profile|recommended jobs|similar jobs|similar searches|people also viewed|jobs you may be interested in|viewed\s*[·.]?\s*promoted|actively reviewing applicants|easy apply\s+save|company alumni work here)\b/i;
  const LINKEDIN_FOOTER_CHROME_PATTERN = /\b(?:accessibility|help center|privacy\s*&\s*terms|ad choices|advertising|business services|get the linkedin app)\b/i;
  const LINKEDIN_PROMO_FALLBACK_MESSAGE = "Could not confidently detect the active LinkedIn job posting. Please open the job detail panel and try again.";
  const LINKEDIN_ACTIVE_DETAIL_SELECTORS = [
    ".jobs-search__job-details--container",
    ".jobs-search__job-details--wrapper",
    ".jobs-search__job-details",
    ".jobs-search__right-rail",
    ".scaffold-layout__detail",
    ".jobs-details__main-content",
    ".jobs-details__main-content--single-pane",
    ".jobs-details",
    ".job-view-layout",
    ".job-view-layout.jobs-details",
    ".job-details-jobs-unified-top-card",
    ".job-details-jobs-unified-top-card__container",
    ".jobs-unified-top-card",
    ".jobs-description",
    ".jobs-description-content",
    ".jobs-box__html-content",
    "[class*='jobs-search__job-details' i]",
    "[class*='scaffold-layout__detail' i]",
    "[class*='jobs-details' i]",
    "[class*='job-view-layout' i]",
    "[class*='job-details-jobs-unified-top-card' i]",
    "[class*='jobs-unified-top-card' i]",
    "[class*='jobs-description' i]",
    "[class*='jobs-box__html-content' i]",
    "[data-job-id]",
    "main [class*='jobs-details' i]",
    "main [class*='job-detail' i]",
    "main",
    "[role='main']",
    "section"
  ];
  const LINKEDIN_LEFT_LIST_SELECTORS = [
    ".jobs-search-results-list",
    ".jobs-search-results-list__list",
    ".jobs-search-results__list",
    ".scaffold-layout__list",
    ".jobs-search-two-pane__results",
    "[class*='jobs-search-results' i]",
    "[class*='scaffold-layout__list' i]",
    "[class*='jobs-search-two-pane__results' i]",
    "[class*='job-card-container' i]",
    "[class*='job-card-list' i]",
    "[data-job-id][class*='job-card' i]"
  ];
	  const LINKEDIN_LOCATOR_CANDIDATE_SELECTORS = [
	    ...LINKEDIN_ACTIVE_DETAIL_SELECTORS,
	    "main#workspace",
	    "#workspace",
	    "main[role='main']",
	    "article",
	    "section",
	    "div[class*='jobs' i]",
    "div[class*='job' i]",
    "[data-test-job-details]",
    "[data-testid*='job-details' i]",
    "[id='job-details']",
    "[class*='description' i]"
  ];
	  const LINKEDIN_LOCATOR_CHILD_SELECTOR = [
	    "main#workspace",
	    "#workspace",
	    "main[role='main']",
	    ".jobs-search__job-details--container",
    ".jobs-search__job-details--wrapper",
    ".jobs-search__job-details",
    ".scaffold-layout__detail",
    ".jobs-details__main-content",
    ".jobs-details",
    ".job-view-layout",
    ".job-details-jobs-unified-top-card",
    ".jobs-unified-top-card",
    "#job-details",
    ".jobs-description-content__text",
    ".jobs-description-content",
    ".jobs-description",
	    ".jobs-box__html-content",
	    "main > div",
	    "main article",
	    "main section",
	    "article",
    "section",
    "div[class*='jobs' i]",
    "div[class*='job' i]",
    "[class*='description' i]"
  ].join(", ");
  const LINKEDIN_DETAIL_NOISE_SELECTORS = [
    ...LINKEDIN_LEFT_LIST_SELECTORS,
    "[class*='jobs-company' i]",
    "[class*='premium' i]",
    "[class*='job-fit' i]",
    "[class*='resume' i]",
    "[class*='match-details' i]",
    "[class*='similar-jobs' i]",
    "[class*='recommended' i]",
    "[aria-label*='Premium' i]"
  ];
  const LOCATION_LINE_PATTERN = /\b(?:remote|hybrid|on-site|onsite|london|manchester|birmingham|bristol|edinburgh|glasgow|leeds|cardiff|newcastle|uk|united kingdom|united states|new york|san francisco|berlin|paris|amsterdam|dublin|europe|emea)\b/i;
  const LOCATION_PROSE_PATTERN = /^(?:benefits?|responsibilit(?:y|ies)|requirements?|qualifications?|this\b|the\s+(?:role|job|position)\b|you\b|we\b|our\b)|\b(?:includes?|including|mentoring|onboarding|progression|application deadline)\b/i;
  const US_CITY_STATE_LOCATION_PATTERN = /^[A-Za-z][A-Za-z .'-]+,\s*[A-Z]{2}(?:,\s*(?:United States|USA|US))?$/;
  const GLOBAL_REGION_LOCATION_PATTERN = /^(?:APAC|APJ|EMEA|LATAM|AMER|Americas)$/i;
  const SALARY_LINE_PATTERN = /^(?:salary\s*:?\s*)?(?:GBP|£|\$|€)\s?[\d,]+|(?:[\d,]+\s?k\s?[-–]\s?[\d,]+\s?k)|\b(?:ote|commission|competitive salary)\b/i;

  const DESCRIPTION_SELECTORS = [
    ".posting-page .section-wrapper.page-full-width:not(.accent-section)",
    ".posting-page",
    "#job-details",
    ".jobs-description-content__text",
    ".jobs-description__content",
    ".jobs-box__html-content",
    ".jobs-description",
    ".jobs-description__container",
    ".jobs-description-content",
    ".jobs-box",
    ".jobs-details__main-content",
    ".jobs-details",
    ".scaffold-layout__detail",
    ".jobs-search__job-details--wrapper",
    ".jobs-search__job-details--container",
    ".jobs-search__job-details",
    ".jobsearch-jobDescriptionText",
    "#jobDescriptionText",
    "[data-testid='jobDescriptionText']",
    "[data-testid*='job-description' i]",
    "[data-testid*='description' i]",
    "[class*='job-description' i]",
    "[id*='job-description' i]",
    "[class*='jobDescription' i]",
    "[id*='jobDescription' i]",
    "[class*='job-detail' i]",
    "[id*='job-detail' i]",
    "[class*='vacancy-description' i]",
    "[class*='description' i]",
    "[id*='description' i]",
    "[itemtype*='JobPosting' i]",
    "[type*='JobPosting' i]",
    "article",
    "main",
    "[role='main']",
    "section"
  ];

  const TITLE_SELECTORS = [
    ".posting-headline h2",
    ".jobs-unified-top-card__job-title h1",
    ".job-details-jobs-unified-top-card__job-title",
    ".jobs-unified-top-card__job-title",
    ".jobs-details-top-card__job-title",
    "[data-testid*='title' i]",
    ".job-title",
    ".vacancy-title",
    "h1"
  ];

  const COMPANY_SELECTORS = [
    ".jobs-unified-top-card__company-name a",
    ".job-details-jobs-unified-top-card__company-name",
    ".jobs-unified-top-card__company-name",
    ".jobs-details-top-card__company-url",
    "a[href*='/company/']",
    "[data-testid*='company' i]",
    ".company-name",
    ".employer-name",
    ".organisation-name",
    ".recruiter-name"
  ];

  const NOISE_SELECTORS = [
    "script",
    "style",
    "noscript",
    "svg",
    "iframe",
    "canvas",
    "nav",
    "footer",
    "aside",
    "input",
    "textarea",
    "select",
    "option",
    "[hidden]",
    "[aria-hidden='true']",
    "[role='navigation']",
    "[role='contentinfo']",
    "[style*='display: none' i]",
    "[style*='display:none' i]",
    "[style*='visibility: hidden' i]",
    "[style*='visibility:hidden' i]",
    "[class*='cookie' i]",
    "[id*='cookie' i]",
    "[class*='banner' i]",
    "[id*='banner' i]",
    ".advertisement",
    "[aria-label*='advertisement' i]",
    "[data-ad]",
    "[class*='recommend' i]",
    "[id*='recommend' i]",
    "[class*='similar' i]",
    "[id*='similar' i]",
    "[class*='related' i]",
    "[id*='related' i]",
    "[class*='comment' i]",
    "[id*='comment' i]",
    "[class*='message' i]",
    "[id*='message' i]",
    "[class*='recruiter' i]",
    "[id*='recruiter' i]",
    "[class*='profile' i]",
    "[id*='profile' i]",
    "[class*='social' i]",
    "[class*='share' i]",
    "[data-rolesift-host='true']",
    "#rolesift-extension-root",
    "#rolesift-host"
  ];

  function isLinkedInAcceptedAboutJobPath(path = "") {
    return path === LINKEDIN_ABOUT_JOB_SELECTED_PATH ||
      path === LINKEDIN_DIRECT_ABOUT_JOB_SELECTED_PATH ||
      path === LINKEDIN_ABOUT_ANCHOR_FIRST_SELECTED_PATH ||
      path === LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH ||
      path === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH;
  }

  function linkedInLayoutMode(route = {}) {
    if (route.isDirectJobView) return "direct_job_about_anchor";
    if (route.isCollectionOrSearchRoute) return "collection_about_anchor";
    return "unknown";
  }

  function linkedInAnchorBoundedContainerType(route = {}) {
    if (route.isDirectJobView) return "direct_job_main_bounded_from_anchor";
    if (route.isCollectionOrSearchRoute) return "collection_detail_bounded_from_anchor";
    return "about_anchor_bounded_container";
  }

  function linkedInExtractionMode(route = {}) {
    return route.isDirectJobView || route.isCollectionOrSearchRoute
      ? "linkedin_about_anchor_bounded"
      : "linkedin_about_the_job_anchor";
  }

  function linkedInLegacyLayoutMode(route = {}) {
    if (route.isDirectJobView) return "direct_job_about_anchor";
    if (route.isCollectionOrSearchRoute) return "collection_right_column";
    return "unknown";
  }

  function linkedInRightColumnRequired(route = {}) {
    return Boolean(!route.isDirectJobView && route.isCollectionOrSearchRoute);
  }

  function linkedInRightColumnSkippedReason(route = {}) {
    return route.isDirectJobView ? "direct_job_anchor_first" : "";
  }

  function getCurrentJobReadiness(options = {}) {
    const doc = options.document || root.document;
    const url = currentUrl(options);
    const policy = DomainPolicy.getScanModeForUrl ? DomainPolicy.getScanModeForUrl(url) : null;
    const domain = policy?.domain || policy?.hostname || hostnameFromUrl(url);
    const safeBase = {
      ok: true,
      url,
      sourceUrl: url,
      domain,
      sourceDomain: domain,
      scanMode: policy?.scanMode || "",
      restricted: Boolean(policy?.restricted || !policy?.approvedDirect),
      approvedDirect: Boolean(policy?.approvedDirect),
      manualPasteAvailable: true
    };

    if (!doc?.querySelectorAll) {
      return readinessResult(safeBase, "unknown", false, OPEN_ACTIVE_JOB_MESSAGE);
    }

    const extracted = extractActiveJobPosting(doc, url);
    const source = {
      ...safeBase,
      helperVersion: HELPER_VERSION,
      title: extracted.jobTitle || "",
      company: extracted.companyName || "",
      location: extracted.location || "",
      provider: extracted.provider || detectProvider(url, doc),
      providerJobId: extracted.providerJobId || extracted.currentJobIdFromUrl || "",
      selectedIdentityConfirmed: Boolean(extracted.selectedIdentityConfirmed),
      selectedIdentitySignalCount: Number(extracted.selectedIdentitySignalCount || 0),
      selectedIdentityConflict: Boolean(extracted.selectedIdentityConflict),
      selectedIdentityConflictReason: extracted.selectedIdentityConflictReason || "",
      extractionIdentitySnapshot: currentJobIdentitySnapshot(extracted),
      confidence: extracted.confidence,
      confidenceReasons: extracted.confidenceReasons,
      warnings: extracted.warnings,
      descriptionLength: extracted.jobDescription.length,
      descriptionPreview: cleanText(extracted.jobDescription || "").slice(0, 150),
      containerSelector: extracted.containerSelector || "",
      embeddedFrameUsed: Boolean(extracted.embeddedFrameUsed),
      embeddedFrameUrl: extracted.embeddedFrameUrl || "",
      embeddedFrameIdentityScore: Number(extracted.embeddedFrameIdentityScore || 0),
      embeddedOuterIdentityScore: Number(extracted.embeddedOuterIdentityScore || 0),
      primaryExtractorStatus: extracted.primaryExtractorStatus || (isLinkedInAcceptedAboutJobPath(extracted.selectedExtractionPath) ? "accepted" : ""),
      primaryExtractorRejectionReason: extracted.primaryExtractorRejectionReason || "",
      fallbackExtractorStatus: extracted.fallbackExtractorStatus || (extracted.fallbackExtractorUsed ? "accepted" : (extracted.selectedExtractionPath === "rejected" ? "rejected" : "")),
      fallbackExtractorUsed: Boolean(extracted.fallbackExtractorUsed),
      broadDomFallbackUsed: Boolean(extracted.broadDomFallbackUsed),
      fallbackSourceType: extracted.fallbackSourceType || "",
      fallbackTextLength: extracted.fallbackTextLength || 0,
      fallbackPreview: extracted.fallbackPreview || "",
      fallbackPositiveReasons: extracted.fallbackPositiveReasons || [],
      fallbackNegativeReasons: extracted.fallbackNegativeReasons || [],
      fallbackContaminationReasons: extracted.fallbackContaminationReasons || [],
      selectedExtractionPath: extracted.selectedExtractionPath || "",
      scanInputMode: extracted.scanInputMode || "auto_current_job",
      routeType: extracted.routeType || "",
      currentJobIdFromUrl: extracted.currentJobIdFromUrl || "",
      directJobUrl: extracted.directJobUrl || "",
      directJobOpenRequired: Boolean(extracted.directJobOpenRequired),
      directJobOpenIsOptional: Boolean(extracted.directJobOpenIsOptional),
      directJobOpenReason: extracted.directJobOpenReason || "",
      isDirectJobView: Boolean(extracted.isDirectJobView),
      isCollectionOrSearchRoute: Boolean(extracted.isCollectionOrSearchRoute),
      extractionMode: extracted.extractionMode || "",
      directJobLayoutMode: extracted.directJobLayoutMode || "",
      activeContainerType: extracted.activeContainerType || "",
      rightColumnRequired: Boolean(extracted.rightColumnRequired),
      rightColumnSkippedReason: extracted.rightColumnSkippedReason || "",
      aboutTheJobSearchScope: extracted.aboutTheJobSearchScope || "",
      aboutAnchorSearchAttempted: Boolean(extracted.aboutAnchorSearchAttempted),
      onlyFooterCandidatesDetected: Boolean(extracted.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(extracted.zeroSizeCandidateCount || 0),
      actionRequiredCode: extracted.actionRequiredCode || "",
      userActionLabel: extracted.userActionLabel || "",
	      activeColumnFound: Boolean(extracted.activeColumnFound),
	      activeColumnReason: extracted.activeColumnReason || "",
	      activeColumnDomPathPreview: extracted.activeColumnDomPathPreview || "",
	      activeColumnTextLength: Number(extracted.activeColumnTextLength || 0),
	      documentContainsAboutJob: Boolean(extracted.documentContainsAboutJob),
	      aboutTheJobFound: Boolean(extracted.aboutTheJobFound),
      aboutTheJobAnchorPath: extracted.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: extracted.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: Number(extracted.extractedAboutJobLength || 0),
      extractedAboutJobPreview: extracted.extractedAboutJobPreview || "",
      aboutJobStopBoundary: extracted.aboutJobStopBoundary || "",
      titleFound: Boolean(extracted.titleFound || extracted.jobTitle),
      titleSource: extracted.titleSource || "",
      companyFound: Boolean(extracted.companyFound || extracted.companyName),
      companySource: extracted.companySource || "",
	      finalValidationLayer: extracted.finalValidationLayer || "",
	      finalValidationCode: extracted.finalValidationCode || "",
	      finalValidationReason: extracted.finalValidationReason || "",
	      candidateContainerCount: Number(extracted.candidateContainerCount || 0),
	      initialCandidateCount: Number(extracted.initialCandidateCount || 0),
	      initialOnlyFooterCandidatesDetected: Boolean(extracted.initialOnlyFooterCandidatesDetected),
	      initialDocumentContainsAboutJob: Boolean(extracted.initialDocumentContainsAboutJob),
	      readinessWaitAttempted: Boolean(extracted.readinessWaitAttempted),
	      readinessWaitReason: extracted.readinessWaitReason || "",
	      readinessWaitMaxMs: Number(extracted.readinessWaitMaxMs || 0),
	      readinessWaitElapsedMs: Number(extracted.readinessWaitElapsedMs || 0),
	      readinessRetryCount: Number(extracted.readinessRetryCount || 0),
	      readinessResolved: Boolean(extracted.readinessResolved),
	      readinessResolvedReason: extracted.readinessResolvedReason || "",
	      postWaitDocumentContainsAboutJob: Boolean(extracted.postWaitDocumentContainsAboutJob),
	      postWaitCandidateCount: Number(extracted.postWaitCandidateCount || 0),
        postWaitOnlyFooterCandidatesDetected: Boolean(extracted.postWaitOnlyFooterCandidatesDetected),
        postWaitActivePanelFound: Boolean(extracted.postWaitActivePanelFound),
        postWaitAboutTheJobFound: Boolean(extracted.postWaitAboutTheJobFound),
        postWaitCandidateClassifications: extracted.postWaitCandidateClassifications || [],
        finalFailureAfterReadiness: Boolean(extracted.finalFailureAfterReadiness),
        finalAutoScanState: extracted.finalAutoScanState || "extracted",
        fallbackPrimaryAction: extracted.fallbackPrimaryAction || "",
        fallbackSecondaryAction: extracted.fallbackSecondaryAction || "",
        jobDescriptionUnavailableReason: extracted.jobDescriptionUnavailableReason || "",
        clipboardPasteAvailable: Boolean(extracted.clipboardPasteAvailable),
        manualPasteCtaShown: Boolean(extracted.manualPasteCtaShown),
        backendCallAttempted: Boolean(extracted.backendCallAttempted),
      creditReservationReached: Boolean(extracted.creditReservationReached),
      cost: Number(extracted.cost || 0),
      rejectedCandidateCount: extracted.rejectedCandidateCount || 0,
      topRejectedCandidateReasons: extracted.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: extracted.topRejectedCandidatePreview || "",
      topCandidatePreviews: extracted.topCandidatePreviews || [],
      topCandidateScores: extracted.topCandidateScores || [],
      topCandidateTypes: extracted.topCandidateTypes || [],
      selectedCandidatePositiveReasons: extracted.selectedCandidatePositiveReasons || [],
      selectedCandidateNegativeReasons: extracted.selectedCandidateNegativeReasons || [],
      selectedCandidateRejectionReasons: extracted.selectedCandidateRejectionReasons || [],
      fallbackWeakRoleSpecSignalsDetected: Boolean(extracted.fallbackWeakRoleSpecSignalsDetected),
      employerOverviewDetected: Boolean(extracted.employerOverviewDetected),
      employerOverviewScore: Number(extracted.employerOverviewScore || 0),
      employerOverviewReasons: extracted.employerOverviewReasons || [],
      roleSpecSignalCount: Number(extracted.roleSpecSignalCount || 0),
      roleSpecSignalScore: Number(extracted.roleSpecSignalScore || 0),
      roleSpecSignals: extracted.roleSpecSignals || [],
      structuralJobBodyScore: Number(extracted.structuralJobBodyScore || 0),
      structuralJobBodyReasons: extracted.structuralJobBodyReasons || [],
      activePanelProximityScore: Number(extracted.activePanelProximityScore || 0),
      weakIdentityPenalty: Number(extracted.weakIdentityPenalty || 0),
      moduleClassification: extracted.moduleClassification || "",
      moduleContaminationScore: Number(extracted.moduleContaminationScore || 0),
      candidateAcceptanceGates: extracted.candidateAcceptanceGates || [],
      failedAcceptanceGates: extracted.failedAcceptanceGates || [],
      selectedCandidateAccepted: Boolean(extracted.selectedCandidateAccepted),
      selectedCandidateWhy: extracted.selectedCandidateWhy || ""
    };

    if (extracted.selectedIdentityConflict) {
      return readinessResult(
        source,
        "unknown",
        false,
        "RoleSift could not confirm which job is currently selected. Wait for the opened job panel to finish updating, then try again."
      );
    }

    if (!extracted.jobDescription) {
      return readinessResult(
        source,
        extracted.collapsedControlDetected ? "collapsed_detected" : "unknown",
        false,
        extractionFailureMessage(extracted)
      );
    }

    if (extracted.jobDescription.length < MIN_EXTRACTED_JOB_CHARS) {
      return readinessResult(
        source,
        extracted.collapsedControlDetected ? "collapsed_detected" : "unknown",
        false,
        extractionFailureMessage(extracted)
      );
    }

    if (extracted.confidenceReasons.includes("listing-page-signals")) {
      return readinessResult(source, "unknown", false, "Open one specific job advert before scanning. Search results are not scanned.");
    }

    if (extracted.confidence === "low") {
      return readinessResult(
        source,
        extracted.collapsedControlDetected ? "collapsed_detected" : "unknown",
        false,
        extractionFailureMessage(extracted)
      );
    }

    const quality = currentJobExtractionQuality(extracted);
    return readinessResult(
      source,
      quality.descriptionState,
      true,
      extracted.warnings.includes("read-more-for-quality") ? READ_MORE_QUALITY_HINT : "",
      quality.scanQuality
    );
  }

	  function extractCurrentJobForScan(options = {}) {
    const doc = options.document || root.document;
    const readiness = getCurrentJobReadiness({ ...options, document: doc });
    if (!readiness.canScanCurrentJob) {
      if (readiness.selectedIdentityConflict) {
        return {
          ok: false,
          code: "JOB_SELECTION_UNCONFIRMED",
          actionRequiredCode: "JOB_SELECTION_UNCONFIRMED",
          error: readiness.warning || "RoleSift could not confirm which job is currently selected. Wait for the opened job panel to finish updating, then try again.",
          backendCallAttempted: false,
          creditReservationReached: false,
          cost: 0,
          readiness
        };
      }
      if (readiness.actionRequiredCode === LINKEDIN_OPEN_DIRECT_JOB_REQUIRED_CODE || readiness.actionRequiredCode === LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE) {
        const optional = readiness.actionRequiredCode === LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE;
        return {
          ok: false,
          code: readiness.actionRequiredCode,
          actionRequiredCode: readiness.actionRequiredCode,
          error: readiness.warning || (optional ? LINKEDIN_ABOUT_JOB_MISSING_MESSAGE : LINKEDIN_OPEN_DIRECT_JOB_MESSAGE),
          directJobUrl: readiness.directJobUrl || "",
          directJobOpenRequired: !optional,
          directJobOpenIsOptional: optional,
          directJobOpenReason: readiness.directJobOpenReason || "",
          userActionLabel: readiness.userActionLabel || "Open full job page",
          backendCallAttempted: false,
          creditReservationReached: false,
          cost: 0,
          readiness
        };
      }
      const lowConfidence = readiness.confidence === "low";
      return {
        ok: false,
        code: lowConfidence
          ? "LOW_CONFIDENCE_EXTRACTION"
          : readiness.descriptionState === "collapsed_detected"
            ? "DESCRIPTION_COLLAPSED"
            : "DESCRIPTION_STATE_UNKNOWN",
        error: readiness.warning || OPEN_ACTIVE_JOB_MESSAGE,
        backendCallAttempted: false,
        creditReservationReached: false,
        cost: 0,
        readiness
      };
    }

    const sourceUrl = readiness.sourceUrl || currentUrl(options);
    const extracted = extractActiveJobPosting(doc, sourceUrl);
    const beforeIdentity = cleanText(readiness.extractionIdentitySnapshot || "");
    const afterIdentity = currentJobIdentitySnapshot(extracted);
    if (beforeIdentity && afterIdentity && beforeIdentity !== afterIdentity) {
      const error = "The active job changed while RoleSift was reading the page. Start the scan again for the currently visible job.";
      return {
        ok: false,
        code: "ACTIVE_JOB_CHANGED",
        actionRequiredCode: "ACTIVE_JOB_CHANGED",
        error,
        backendCallAttempted: false,
        creditReservationReached: false,
        cost: 0,
        readiness: {
          ...readiness,
          warning: error,
          canScanCurrentJob: false,
          scanCurrentJobAvailable: false,
          backendCallAttempted: false,
          creditReservationReached: false,
          cost: 0
        }
      };
    }
    const validation = validateExtractedJob(extracted);
    if (!validation.ok) {
      return {
        ok: false,
        code: validation.code,
        error: validation.message,
        readiness: {
          ...readiness,
          confidence: extracted.confidence,
          confidenceReasons: extracted.confidenceReasons,
          warnings: extracted.warnings
        }
      };
    }

    const description = limitText(extracted.jobDescription, MAX_DESCRIPTION_CHARS);
    const sourceDomain = readiness.sourceDomain || hostnameFromUrl(sourceUrl);
    const baseJob = Shared.makeExtractedJob
      ? Shared.makeExtractedJob({
          title: extracted.jobTitle || "",
          company: extracted.companyName || "",
          location: extracted.location || "",
          description,
          rawText: description,
          sourceUrl,
          applicationUrl: extracted.applicationUrl || sourceUrl,
          sourceSite: extracted.provider || sourceSiteFromDomain(sourceDomain),
          sourceLabel: sourceDomain,
          extractorId: "current-expanded-job",
          extractionConfidence: confidenceToNumeric(extracted.confidence),
          extractionWarnings: extracted.warnings,
          helperVersion: HELPER_VERSION,
          extractionVersion: HELPER_VERSION
        })
      : {
          title: extracted.jobTitle || "",
          company: extracted.companyName || "",
          location: extracted.location || "",
          description,
          rawText: description,
          sourceUrl,
          applicationUrl: extracted.applicationUrl || sourceUrl,
          extractorId: "current-expanded-job",
          helperVersion: HELPER_VERSION,
          extractionVersion: HELPER_VERSION
        };

    return {
      ok: true,
      helperVersion: HELPER_VERSION,
      readiness,
      job: {
        ...baseJob,
        sourceUrl,
        applicationUrl: extracted.applicationUrl || sourceUrl,
        sourceDomain,
        sourceMode: "user_initiated_expanded_current_job_scan",
        restrictedSource: true,
        eligibleForSharedJobInventory: false,
        descriptionState: readiness.descriptionState || "unknown",
        scanQuality: readiness.scanQuality || "partial_or_uncertain",
        extractionMethod: readiness.extractionMethod || "user_initiated_expanded_dom",
        extractorId: "current-expanded-job",
        provider: extracted.provider,
        providerJobId: extracted.providerJobId || extracted.currentJobIdFromUrl || "",
        selectedIdentityConfirmed: Boolean(extracted.selectedIdentityConfirmed),
        selectedIdentitySignalCount: Number(extracted.selectedIdentitySignalCount || 0),
        selectedIdentityConflict: Boolean(extracted.selectedIdentityConflict),
        selectedIdentityConflictReason: extracted.selectedIdentityConflictReason || "",
        confidence: extracted.confidence,
        confidenceReasons: extracted.confidenceReasons,
        warnings: extracted.warnings,
        embeddedFrameUsed: Boolean(extracted.embeddedFrameUsed),
        embeddedFrameUrl: extracted.embeddedFrameUrl || "",
        embeddedFrameIdentityScore: Number(extracted.embeddedFrameIdentityScore || 0),
        embeddedOuterIdentityScore: Number(extracted.embeddedOuterIdentityScore || 0),
        selectedExtractionPath: extracted.selectedExtractionPath || "",
        scanInputMode: extracted.scanInputMode || "auto_current_job",
        routeType: extracted.routeType || "",
        currentJobIdFromUrl: extracted.currentJobIdFromUrl || "",
        directJobUrl: extracted.directJobUrl || "",
        directJobOpenRequired: Boolean(extracted.directJobOpenRequired),
        directJobOpenIsOptional: Boolean(extracted.directJobOpenIsOptional),
        directJobOpenReason: extracted.directJobOpenReason || "",
        isDirectJobView: Boolean(extracted.isDirectJobView),
        isCollectionOrSearchRoute: Boolean(extracted.isCollectionOrSearchRoute),
        extractionMode: extracted.extractionMode || "",
        directJobLayoutMode: extracted.directJobLayoutMode || "",
        activeContainerType: extracted.activeContainerType || "",
        publicGuestDirectJobEvidence: extracted.publicGuestDirectJobEvidence === true,
        rightColumnRequired: Boolean(extracted.rightColumnRequired),
        rightColumnSkippedReason: extracted.rightColumnSkippedReason || "",
        aboutTheJobSearchScope: extracted.aboutTheJobSearchScope || "",
        aboutAnchorSearchAttempted: Boolean(extracted.aboutAnchorSearchAttempted),
        onlyFooterCandidatesDetected: Boolean(extracted.onlyFooterCandidatesDetected),
        zeroSizeCandidateCount: Number(extracted.zeroSizeCandidateCount || 0),
        actionRequiredCode: extracted.actionRequiredCode || "",
        userActionLabel: extracted.userActionLabel || "",
        activePanelFound: Boolean(extracted.activePanelFound || extracted.activeColumnFound),
	        activeColumnFound: Boolean(extracted.activeColumnFound),
	        activeColumnReason: extracted.activeColumnReason || "",
	        activeColumnDomPathPreview: extracted.activeColumnDomPathPreview || "",
	        activeColumnTextLength: Number(extracted.activeColumnTextLength || 0),
	        documentContainsAboutJob: Boolean(extracted.documentContainsAboutJob),
	        aboutTheJobFound: Boolean(extracted.aboutTheJobFound),
        aboutTheJobAnchorPath: extracted.aboutTheJobAnchorPath || "",
        aboutTheJobAnchorPreview: extracted.aboutTheJobAnchorPreview || "",
        aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || [],
        aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || 0),
        extractedAboutJobLength: Number(extracted.extractedAboutJobLength || 0),
        extractedAboutJobPreview: extracted.extractedAboutJobPreview || "",
        aboutJobStopBoundary: extracted.aboutJobStopBoundary || "",
        titleFound: Boolean(extracted.titleFound || extracted.jobTitle),
	        titleSource: extracted.titleSource || "",
	        companyFound: Boolean(extracted.companyFound || extracted.companyName),
	        companySource: extracted.companySource || "",
	        finalValidationLayer: extracted.finalValidationLayer || "",
	        finalValidationCode: extracted.finalValidationCode || "",
	        finalValidationReason: extracted.finalValidationReason || "",
	        candidateContainerCount: Number(extracted.candidateContainerCount || 0),
	        initialCandidateCount: Number(extracted.initialCandidateCount || 0),
	        initialOnlyFooterCandidatesDetected: Boolean(extracted.initialOnlyFooterCandidatesDetected),
	        initialDocumentContainsAboutJob: Boolean(extracted.initialDocumentContainsAboutJob),
	        readinessWaitAttempted: Boolean(extracted.readinessWaitAttempted),
	        readinessWaitReason: extracted.readinessWaitReason || "",
	        readinessWaitMaxMs: Number(extracted.readinessWaitMaxMs || 0),
	        readinessWaitElapsedMs: Number(extracted.readinessWaitElapsedMs || 0),
	        readinessRetryCount: Number(extracted.readinessRetryCount || 0),
	        readinessResolved: Boolean(extracted.readinessResolved),
	        readinessResolvedReason: extracted.readinessResolvedReason || "",
	        postWaitDocumentContainsAboutJob: Boolean(extracted.postWaitDocumentContainsAboutJob),
	        postWaitCandidateCount: Number(extracted.postWaitCandidateCount || 0),
	        postWaitOnlyFooterCandidatesDetected: Boolean(extracted.postWaitOnlyFooterCandidatesDetected),
	        postWaitActivePanelFound: Boolean(extracted.postWaitActivePanelFound),
	        postWaitAboutTheJobFound: Boolean(extracted.postWaitAboutTheJobFound),
	        finalFailureAfterReadiness: Boolean(extracted.finalFailureAfterReadiness),
	        backendCallAttempted: Boolean(extracted.backendCallAttempted),
        creditReservationReached: Boolean(extracted.creditReservationReached),
        cost: Number(extracted.cost || 0),
        primaryExtractorStatus: extracted.primaryExtractorStatus || "",
        primaryExtractorRejectionReason: extracted.primaryExtractorRejectionReason || "",
        fallbackExtractorStatus: extracted.fallbackExtractorStatus || "",
        fallbackExtractorUsed: Boolean(extracted.fallbackExtractorUsed),
        broadDomFallbackUsed: Boolean(extracted.broadDomFallbackUsed),
        fallbackSourceType: extracted.fallbackSourceType || "",
        fallbackPositiveReasons: extracted.fallbackPositiveReasons || [],
        fallbackNegativeReasons: extracted.fallbackNegativeReasons || [],
        fallbackContaminationReasons: extracted.fallbackContaminationReasons || [],
        rejectedCandidateCount: extracted.rejectedCandidateCount || 0,
        topRejectedCandidateReasons: extracted.topRejectedCandidateReasons || [],
        topRejectedCandidatePreview: extracted.topRejectedCandidatePreview || "",
        topCandidatePreviews: extracted.topCandidatePreviews || [],
        topCandidateScores: extracted.topCandidateScores || [],
        topCandidateTypes: extracted.topCandidateTypes || [],
        selectedCandidatePositiveReasons: extracted.selectedCandidatePositiveReasons || [],
        selectedCandidateNegativeReasons: extracted.selectedCandidateNegativeReasons || [],
        selectedCandidateRejectionReasons: extracted.selectedCandidateRejectionReasons || [],
        fallbackWeakRoleSpecSignalsDetected: Boolean(extracted.fallbackWeakRoleSpecSignalsDetected),
        employerOverviewDetected: Boolean(extracted.employerOverviewDetected),
        employerOverviewScore: Number(extracted.employerOverviewScore || 0),
        employerOverviewReasons: extracted.employerOverviewReasons || [],
        roleSpecSignalCount: Number(extracted.roleSpecSignalCount || 0),
        roleSpecSignalScore: Number(extracted.roleSpecSignalScore || 0),
        roleSpecSignals: extracted.roleSpecSignals || [],
        structuralJobBodyScore: Number(extracted.structuralJobBodyScore || 0),
        structuralJobBodyReasons: extracted.structuralJobBodyReasons || [],
        activePanelProximityScore: Number(extracted.activePanelProximityScore || 0),
        weakIdentityPenalty: Number(extracted.weakIdentityPenalty || 0),
        moduleClassification: extracted.moduleClassification || "",
        moduleContaminationScore: Number(extracted.moduleContaminationScore || 0),
        candidateAcceptanceGates: extracted.candidateAcceptanceGates || [],
        failedAcceptanceGates: extracted.failedAcceptanceGates || [],
        selectedCandidateAccepted: Boolean(extracted.selectedCandidateAccepted),
        selectedCandidateWhy: extracted.selectedCandidateWhy || ""
      }
	    };
	  }

	  async function extractCurrentJobForScanWithReadinessWait(options = {}) {
	    const doc = options.document || root.document;
	    const url = currentUrl(options);
	    const directRoute = detectLinkedInJobPage(url, doc) ? resolveLinkedInJobRoute(url) : null;
	    if (directRoute?.isDirectJobView) {
	      return extractLinkedInDirectJobForScanWithReadinessWait({ ...options, document: doc, url });
	    }
	    const initial = extractCurrentJobForScan({ ...options, document: doc });
	    if (shouldWaitForNonLinkedInJobDom(initial, doc, url, options)) {
	      return extractNonLinkedInJobForScanWithReadinessWait({ ...options, document: doc, url, initial });
	    }
	    if (!shouldWaitForLinkedInDetailDom(initial, doc, url, options)) return initial;

	    const initialSnapshot = linkedInReadinessDebugSnapshot(initial, doc, url);
	    const waitResult = await waitForLinkedInDetailDom({
	      document: doc,
	      url,
	      maxMs: options.readinessWaitMaxMs,
	      pollMs: options.readinessWaitPollMs,
	      reason: linkedInReadinessWaitReason(initial)
	    });
    const retried = extractCurrentJobForScan({ ...options, document: doc });
    const waitFields = buildLinkedInReadinessWaitFields(initialSnapshot, waitResult, retried, doc, url);
    updateScannerDebugState("content", waitFields);
    const withWaitFields = attachLinkedInReadinessWaitFields(retried, waitFields);
    return isLinkedInJobDescriptionUnavailableAfterReadiness(withWaitFields, waitFields, url)
      ? markLinkedInJobDescriptionUnavailable(withWaitFields, waitFields)
	      : withWaitFields;
  }

  async function extractNonLinkedInJobForScanWithReadinessWait(options = {}) {
    const doc = options.document || root.document;
    const url = options.url || currentUrl(options);
    const initial = options.initial || extractCurrentJobForScan({ ...options, document: doc, url });
    const waitResult = await waitForNonLinkedInJobDom({
      document: doc,
      url,
      initial,
      maxMs: options.readinessWaitMaxMs,
      pollMs: options.readinessWaitPollMs,
      quietMs: options.readinessQuietMs
    });
    if (waitResult.cancelledByNavigation) {
      const error = "The active job changed while RoleSift was checking the page. Start the scan again for the currently visible job.";
      const waitFields = buildNonLinkedInReadinessWaitFields(initial, null, waitResult);
      return attachLinkedInReadinessWaitFields({
        ...initial,
        ok: false,
        code: "ACTIVE_JOB_CHANGED",
        error,
        actionRequiredCode: "ACTIVE_JOB_CHANGED",
        backendCallAttempted: false,
        creditReservationReached: false,
        cost: 0,
        readiness: {
          ...(initial?.readiness || {}),
          warning: error,
          canScanCurrentJob: false,
          scanCurrentJobAvailable: false,
          backendCallAttempted: false,
          creditReservationReached: false,
          cost: 0
        }
      }, waitFields);
    }
    const retried = extractCurrentJobForScan({ ...options, document: doc, url });
    const waitFields = buildNonLinkedInReadinessWaitFields(initial, retried, waitResult);
    updateScannerDebugState("content", waitFields);
    return attachLinkedInReadinessWaitFields(retried, waitFields);
  }

  function shouldWaitForNonLinkedInJobDom(result = {}, doc = root.document, url = currentUrl(), options = {}) {
    if (options.skipNonLinkedInReadinessWait || options.skipReadinessWait) return false;
    if (!doc?.querySelectorAll || detectLinkedInJobPage(url, doc)) return false;
    if (!/^https?:\/\//i.test(String(url || ""))) return false;
    const readiness = result?.readiness || result || {};
    if (readiness.scanInputMode === "manual_paste" || result?.scanInputMode === "manual_paste") return false;
    if (readiness.confidenceReasons?.includes?.("listing-page-signals") || result?.code === "LISTING_PAGE") return false;
    if (readiness.descriptionState === "collapsed_detected" && result?.ok !== true) return false;
    return result?.ok !== true || readiness.scanQuality === "partial_or_uncertain";
  }

  async function waitForNonLinkedInJobDom(options = {}) {
    const doc = options.document || root.document;
    const url = options.url || currentUrl();
    const maxMs = Math.max(0, Number(options.maxMs ?? NON_LINKEDIN_READINESS_WAIT_MAX_MS));
    const pollMs = Math.max(10, Number(options.pollMs ?? NON_LINKEDIN_READINESS_POLL_MS));
    const quietMs = Math.max(pollMs, Number(options.quietMs ?? NON_LINKEDIN_READINESS_QUIET_MS));
    const startedAt = Date.now();
    const initialHref = normalizedReadinessUrl(url);
    let retryCount = 0;
    let observer = null;
    let timer = null;
    let deadlineTimer = null;
    let settled = false;
    let checkScheduled = false;
    let stableSignature = "";
    let stableSince = startedAt;

    const finish = (value) => ({
      maxMs,
      quietMs,
      elapsedMs: Math.max(0, Date.now() - startedAt),
      retryCount,
      ...value
    });
    const evaluate = () => {
      const currentHref = normalizedReadinessUrl(String(root.location?.href || url));
      if (initialHref && currentHref && currentHref !== initialHref) {
        return { resolved: false, resolvedReason: "navigation-changed", cancelledByNavigation: true, stable: false };
      }
      const extracted = extractCurrentJobForScan({ ...options, document: doc, url });
      const readiness = extracted?.readiness || {};
      if (extracted?.ok === true && readiness.scanQuality === "expanded_current_job") {
        return { resolved: true, resolvedReason: "expanded-job-content-ready", cancelledByNavigation: false, stable: true };
      }
      if (extracted?.ok !== true || readiness.scanQuality !== "partial_or_uncertain") {
        stableSignature = "";
        stableSince = Date.now();
        return { resolved: false, resolvedReason: "", cancelledByNavigation: false, stable: false };
      }
      const signature = nonLinkedInReadinessSignature(extracted);
      if (!signature || signature !== stableSignature) {
        stableSignature = signature;
        stableSince = Date.now();
      }
      const stableForMs = Math.max(0, Date.now() - stableSince);
      return stableForMs >= quietMs
        ? { resolved: true, resolvedReason: "stable-partial-job-content", cancelledByNavigation: false, stable: true, stableForMs }
        : { resolved: false, resolvedReason: "", cancelledByNavigation: false, stable: false, stableForMs };
    };

    const initial = evaluate();
    if (initial.resolved || initial.cancelledByNavigation || maxMs === 0) return finish(initial);
    return new Promise((resolve) => {
      const cleanup = () => {
        try { observer?.disconnect?.(); } catch {}
        try { if (timer) linkedInClearTimeout(timer); } catch {}
        try { if (deadlineTimer) linkedInClearTimeout(deadlineTimer); } catch {}
      };
      const complete = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(finish(value));
      };
      const check = () => {
        checkScheduled = false;
        if (settled) return;
        retryCount += 1;
        const evaluated = evaluate();
        if (evaluated.resolved || evaluated.cancelledByNavigation) {
          complete(evaluated);
          return;
        }
        if (Date.now() - startedAt >= maxMs) {
          complete({ resolved: false, resolvedReason: "job-content-stability-timeout", cancelledByNavigation: false, stable: false });
          return;
        }
        scheduleCheck();
      };
      const scheduleCheck = () => {
        if (settled || checkScheduled) return;
        checkScheduled = true;
        timer = linkedInSetTimeout(check, pollMs);
      };
      try {
        const Observer = root.MutationObserver || root.WebKitMutationObserver;
        const observedNode = doc?.body || doc?.documentElement || null;
        if (Observer && observedNode) {
          observer = new Observer(scheduleCheck);
          observer.observe(observedNode, { childList: true, subtree: true, characterData: true });
        }
      } catch {
        observer = null;
      }
      deadlineTimer = linkedInSetTimeout(() => complete({
        resolved: false,
        resolvedReason: "job-content-stability-timeout",
        cancelledByNavigation: false,
        stable: false
      }), maxMs);
      scheduleCheck();
    });
  }

  function normalizedReadinessUrl(value = "") {
    try {
      const parsed = new URL(value);
      parsed.hash = "";
      return parsed.toString();
    } catch {
      return cleanText(value);
    }
  }

  function nonLinkedInReadinessSignature(result = {}) {
    const readiness = result?.readiness || {};
    const job = result?.job || {};
    const text = cleanText(job.description || job.rawText || "");
    const sample = `${text.slice(0, 240)}|${text.slice(-240)}`;
    let hash = 2166136261;
    for (let index = 0; index < sample.length; index += 1) {
      hash ^= sample.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return [
      result?.ok === true ? "ok" : cleanText(result?.code || "pending"),
      cleanText(job.providerJobId || readiness.providerJobId || ""),
      cleanText(job.title || readiness.title || "").toLowerCase(),
      cleanText(job.company || readiness.company || "").toLowerCase(),
      text.length,
      (hash >>> 0).toString(36)
    ].join("|");
  }

  function currentJobIdentitySnapshot(extracted = {}) {
    const provider = cleanText(extracted.provider || "").toLowerCase();
    const providerJobId = cleanText(extracted.providerJobId || extracted.currentJobIdFromUrl || "");
    if (providerJobId) return `provider:${provider}:${providerJobId}`;
    const normalize = root.RoleSiftScanContext?.normalizeIdentityText;
    const title = typeof normalize === "function"
      ? normalize(extracted.jobTitle || extracted.title || "")
      : cleanText(extracted.jobTitle || extracted.title || "").toLowerCase();
    const company = typeof normalize === "function"
      ? normalize(extracted.companyName || extracted.company || "")
      : cleanText(extracted.companyName || extracted.company || "").toLowerCase();
    const description = cleanText(extracted.jobDescription || extracted.description || "");
    const contentHash = root.RoleSiftScanContext?.contentHash;
    const hash = typeof contentHash === "function"
      ? contentHash(description)
      : simpleIdentityContentHash(description);
    if (!title && !company && !description) return "";
    return `content:${provider}:${title}:${company}:${hash}`;
  }

  function simpleIdentityContentHash(value = "") {
    const text = cleanText(value).toLowerCase();
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16)}_${text.length}`;
  }

  function buildNonLinkedInReadinessWaitFields(initial = {}, retried = {}, waitResult = {}) {
    const initialReadiness = initial?.readiness || {};
    const postReadiness = retried?.readiness || {};
    return {
      readinessWaitAttempted: true,
      readinessWaitReason: "waiting-for-job-content-stability",
      readinessWaitMaxMs: Number(waitResult.maxMs || 0),
      readinessWaitElapsedMs: Number(waitResult.elapsedMs || 0),
      readinessRetryCount: Number(waitResult.retryCount || 0),
      readinessResolved: Boolean(waitResult.resolved),
      readinessResolvedReason: waitResult.resolvedReason || "",
      readinessCancelledByNavigation: Boolean(waitResult.cancelledByNavigation),
      readinessQuietMs: Number(waitResult.quietMs || 0),
      readinessContentStable: Boolean(waitResult.stable),
      initialDescriptionLength: Number(initialReadiness.descriptionLength || initial?.job?.description?.length || 0),
      initialScanQuality: initialReadiness.scanQuality || initial?.job?.scanQuality || "partial_or_uncertain",
      postWaitDescriptionLength: Number(postReadiness.descriptionLength || retried?.job?.description?.length || 0),
      postWaitScanQuality: postReadiness.scanQuality || retried?.job?.scanQuality || "partial_or_uncertain",
      finalFailureAfterReadiness: retried?.ok !== true,
      finalAutoScanState: retried?.ok === true ? "extracted" : "job_description_unavailable",
      backendCallAttempted: Boolean(retried?.backendCallAttempted || postReadiness.backendCallAttempted),
      creditReservationReached: Boolean(retried?.creditReservationReached || postReadiness.creditReservationReached),
      cost: Number(retried?.cost || postReadiness.cost || 0)
    };
  }

  async function extractLinkedInDirectJobForScanWithReadinessWait(options = {}) {
    const doc = options.document || root.document;
    const url = options.url || currentUrl(options);
    const route = resolveLinkedInJobRoute(url);
    const startedAt = Date.now();
    const initial = extractCurrentJobForScan({ ...options, document: doc, url });
    if (initial?.ok === true) {
      return attachLinkedInReadinessWaitFields(initial, {
        readinessWaitAttempted: false,
        readinessWaitReason: "direct-job-fast-path-ready",
        readinessWaitMaxMs: 0,
        readinessWaitElapsedMs: Math.max(0, Date.now() - startedAt),
        readinessRetryCount: 0,
        readinessResolved: true,
        readinessResolvedReason: "direct-job-fast-path-ready",
        finalFailureAfterReadiness: false,
        finalAutoScanState: "extracted",
        fallbackPrimaryAction: "",
        fallbackSecondaryAction: ""
      });
    }

    const waitResult = await waitForLinkedInDirectJobFastPath({
      document: doc,
      url,
      currentJobId: route.currentJobId,
      maxMs: options.readinessWaitMaxMs || LINKEDIN_DIRECT_FAST_READINESS_WAIT_MAX_MS,
      pollMs: options.readinessWaitPollMs || LINKEDIN_DIRECT_FAST_READINESS_POLL_MS
    });
    const retried = waitResult.cancelledByNavigation
      ? null
      : extractCurrentJobForScan({ ...options, document: doc, url });
    const waitFields = {
      initialCandidateCount: Number(initial?.readiness?.candidateContainerCount || 0),
      initialOnlyFooterCandidatesDetected: Boolean(initial?.readiness?.onlyFooterCandidatesDetected),
      initialDocumentContainsAboutJob: Boolean(initial?.readiness?.documentContainsAboutJob),
      readinessWaitAttempted: true,
      readinessWaitReason: "waiting-for-direct-job-semantic-content",
      readinessWaitMaxMs: Number(waitResult.maxMs || 0),
      readinessWaitElapsedMs: Number(waitResult.elapsedMs || 0),
      readinessRetryCount: Number(waitResult.retryCount || 0),
      readinessResolved: Boolean(waitResult.resolved),
      readinessResolvedReason: waitResult.resolvedReason || "",
      readinessCancelledByNavigation: Boolean(waitResult.cancelledByNavigation),
      postWaitDocumentContainsAboutJob: Boolean(retried?.readiness?.documentContainsAboutJob),
      postWaitCandidateCount: Number(retried?.readiness?.candidateContainerCount || 0),
      postWaitOnlyFooterCandidatesDetected: Boolean(retried?.readiness?.onlyFooterCandidatesDetected),
      postWaitActivePanelFound: Boolean(retried?.readiness?.activePanelFound || retried?.readiness?.activeColumnFound),
      postWaitAboutTheJobFound: Boolean(retried?.readiness?.aboutTheJobFound),
      finalFailureAfterReadiness: retried?.ok !== true,
      finalAutoScanState: retried?.ok === true ? "extracted" : "job_description_unavailable",
      fallbackPrimaryAction: retried?.ok === true ? "" : "paste_job_description",
      fallbackSecondaryAction: ""
    };
    updateScannerDebugState("content", waitFields);
    if (waitResult.cancelledByNavigation) {
      const error = "The active LinkedIn job changed while RoleSift was checking the page. Start the scan again for the currently visible job.";
      return {
        ...(initial || {}),
        ok: false,
        code: "ACTIVE_JOB_CHANGED",
        error,
        actionRequiredCode: "ACTIVE_JOB_CHANGED",
        userActionLabel: "Scan current job again",
        directJobOpenRequired: false,
        directJobOpenIsOptional: false,
        backendCallAttempted: false,
        creditReservationReached: false,
        cost: 0,
        readiness: {
          ...(initial?.readiness || {}),
          ...waitFields,
          warning: error,
          canScanCurrentJob: false,
          scanCurrentJobAvailable: false,
          backendCallAttempted: false,
          creditReservationReached: false,
          cost: 0
        }
      };
    }
    if (retried?.ok === true) return attachLinkedInReadinessWaitFields(retried, waitFields);
    return markLinkedInJobDescriptionUnavailable(attachLinkedInReadinessWaitFields(retried, waitFields), waitFields, url);
  }

  async function waitForLinkedInDirectJobFastPath(options = {}) {
    const doc = options.document || root.document;
    const url = options.url || currentUrl();
    const initialJobId = cleanText(options.currentJobId || currentJobIdFromUrl(url));
    const maxMs = Math.max(0, Number(options.maxMs || LINKEDIN_DIRECT_FAST_READINESS_WAIT_MAX_MS));
    const pollMs = Math.max(50, Number(options.pollMs || LINKEDIN_DIRECT_FAST_READINESS_POLL_MS));
    const startedAt = Date.now();
    let retryCount = 0;
    let observer = null;
    let timer = null;
    let deadlineTimer = null;
    let settled = false;
    let checkScheduled = false;

    const finish = (value) => ({
      maxMs,
      elapsedMs: Math.max(0, Date.now() - startedAt),
      retryCount,
      ...value
    });
    const evaluate = () => {
      const currentRoute = resolveLinkedInJobRoute(String(root.location?.href || url));
      if (initialJobId && currentRoute.currentJobId !== initialJobId) {
        return { resolved: false, resolvedReason: "navigation-changed", cancelledByNavigation: true };
      }
      const extracted = extractLinkedInDirectJobFastPath(doc, url);
      return extracted?.jobDescription && extracted?.selectedIdentityConfirmed
        ? { resolved: true, resolvedReason: "direct-job-semantic-content-ready", cancelledByNavigation: false }
        : { resolved: false, resolvedReason: "", cancelledByNavigation: false };
    };
    const initial = evaluate();
    if (initial.resolved || initial.cancelledByNavigation || maxMs === 0) return finish(initial);

    return new Promise((resolve) => {
      const cleanup = () => {
        try { observer?.disconnect?.(); } catch {}
        try { if (timer) linkedInClearTimeout(timer); } catch {}
        try { if (deadlineTimer) linkedInClearTimeout(deadlineTimer); } catch {}
      };
      const complete = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(finish(value));
      };
      const check = () => {
        checkScheduled = false;
        if (settled) return;
        retryCount += 1;
        const evaluated = evaluate();
        if (evaluated.resolved || evaluated.cancelledByNavigation) {
          complete(evaluated);
          return;
        }
        if (Date.now() - startedAt >= maxMs) {
          complete({ resolved: false, resolvedReason: "direct-job-semantic-content-timeout", cancelledByNavigation: false });
          return;
        }
        checkScheduled = true;
        timer = linkedInSetTimeout(check, pollMs);
      };
      const scheduleCheck = () => {
        if (settled || checkScheduled) return;
        checkScheduled = true;
        timer = linkedInSetTimeout(check, pollMs);
      };
      try {
        const Observer = root.MutationObserver || root.WebKitMutationObserver;
        const observedNode = doc?.body || doc?.documentElement || null;
        if (Observer && observedNode) {
          observer = new Observer(scheduleCheck);
          observer.observe(observedNode, { childList: true, subtree: true, characterData: true });
        }
      } catch {
        observer = null;
      }
      deadlineTimer = linkedInSetTimeout(() => complete({
        resolved: false,
        resolvedReason: "direct-job-semantic-content-timeout",
        cancelledByNavigation: false
      }), maxMs);
      scheduleCheck();
    });
  }

	  function shouldWaitForLinkedInDetailDom(result = {}, doc = root.document, url = currentUrl(), options = {}) {
	    if (options.skipLinkedInReadinessWait) return false;
	    if (!detectLinkedInJobPage(url, doc)) return false;
	    const provider = result?.readiness?.provider || result?.provider || detectProvider(url, doc);
	    if (provider !== "linkedin") return false;
	    if (result?.ok === true || result?.readiness?.canScanCurrentJob) return false;
	    const readiness = result?.readiness || result || {};
	    if (readiness.scanInputMode === "manual_paste" || result?.scanInputMode === "manual_paste") return false;
	    const route = resolveLinkedInJobRoute(url);
	    if (!route.isCollectionOrSearchRoute && !route.isDirectJobView) return false;
	    const combined = cleanText([
	      result.code,
	      result.actionRequiredCode,
	      readiness.actionRequiredCode,
	      readiness.finalValidationCode,
	      readiness.finalValidationReason,
	      readiness.warning,
	      readiness.activeColumnReason,
	      readiness.primaryExtractorRejectionReason
	    ].filter(Boolean).join(" "));
	    return Boolean(
	      readiness.onlyFooterCandidatesDetected ||
	      /LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL|about-the-job-anchor-missing|active-detail-container-missing|only-footer-candidates-detected|zero-size-candidates-ignored|page-shell|footer/i.test(combined)
	    );
	  }

	  function linkedInReadinessWaitReason(result = {}) {
	    const readiness = result?.readiness || result || {};
	    if (readiness.onlyFooterCandidatesDetected) return "only-footer-candidates-detected";
	    if (Number(readiness.zeroSizeCandidateCount || 0) > 0) return "zero-size-candidates-ignored";
	    return cleanText(readiness.finalValidationReason || readiness.directJobOpenReason || readiness.actionRequiredCode || result.code || "linkedin-detail-dom-missing").slice(0, 180);
	  }

	  function linkedInReadinessDebugSnapshot(result = {}, doc = root.document, url = currentUrl()) {
	    const readiness = result?.readiness || result || {};
	    const anchorDiagnostics = detectLinkedInJobPage(url, doc)
	      ? linkedInAboutAnchorSearchDiagnostics(doc, url)
	      : linkedInAboutAnchorSearchDiagnostics(doc, url, { skipViewportProbe: true });
	    return {
	      candidateCount: Number(readiness.candidateContainerCount || readiness.candidateCount || 0),
	      onlyFooterCandidatesDetected: Boolean(readiness.onlyFooterCandidatesDetected),
	      documentContainsAboutJob: Boolean(readiness.documentContainsAboutJob || anchorDiagnostics.visibleTextNodeAboutJobCount > 0 || anchorDiagnostics.viewportProbeAboutJobCount > 0 || linkedInAboutJobExistsInDocument(doc)),
	      rawDocumentTextContainsAboutJob: anchorDiagnostics.rawDocumentTextContainsAboutJob,
	      treeWalkerTextContainsAboutJob: anchorDiagnostics.treeWalkerTextContainsAboutJob,
	      visibleTextNodeAboutJobCount: anchorDiagnostics.visibleTextNodeAboutJobCount,
	      viewportProbeAboutJobCount: anchorDiagnostics.viewportProbeAboutJobCount,
	      activePanelFound: Boolean(readiness.activePanelFound || readiness.activeColumnFound),
	      aboutTheJobFound: Boolean(readiness.aboutTheJobFound),
	      routeType: readiness.routeType || linkedInRouteType(url)
	    };
	  }

	  function buildLinkedInReadinessWaitFields(initialSnapshot = {}, waitResult = {}, retried = {}, doc = root.document, url = currentUrl()) {
	    const readiness = retried?.readiness || retried || {};
	    const anchorDiagnostics = detectLinkedInJobPage(url, doc)
	      ? linkedInAboutAnchorSearchDiagnostics(doc, url)
	      : linkedInAboutAnchorSearchDiagnostics(doc, url, { skipViewportProbe: true });
	    const postDocumentContainsAboutJob = Boolean(readiness.documentContainsAboutJob || anchorDiagnostics.visibleTextNodeAboutJobCount > 0 || anchorDiagnostics.viewportProbeAboutJobCount > 0 || linkedInAboutJobExistsInDocument(doc));
	    const iframeEvidence = linkedInIframeEvidence(doc, anchorDiagnostics);
	    return {
	      initialCandidateCount: Number(initialSnapshot.candidateCount || 0),
	      initialOnlyFooterCandidatesDetected: Boolean(initialSnapshot.onlyFooterCandidatesDetected),
	      initialDocumentContainsAboutJob: Boolean(initialSnapshot.documentContainsAboutJob),
	      initialVisibleTextNodeAboutJobCount: Number(initialSnapshot.visibleTextNodeAboutJobCount || 0),
	      initialViewportProbeAboutJobCount: Number(initialSnapshot.viewportProbeAboutJobCount || 0),
	      readinessWaitAttempted: true,
	      readinessWaitReason: waitResult.reason || "waiting_for_linkedin_detail_dom",
	      readinessWaitMaxMs: Number(waitResult.maxMs || 0),
	      readinessWaitElapsedMs: Number(waitResult.elapsedMs || 0),
	      readinessRetryCount: Number(waitResult.retryCount || 0),
	      readinessResolved: Boolean(waitResult.resolved),
	      readinessResolvedReason: waitResult.resolvedReason || "",
	      postWaitDocumentContainsAboutJob: postDocumentContainsAboutJob,
	      postWaitRawDocumentTextContainsAboutJob: anchorDiagnostics.rawDocumentTextContainsAboutJob,
	      postWaitTreeWalkerTextContainsAboutJob: anchorDiagnostics.treeWalkerTextContainsAboutJob,
	      postWaitVisibleTextNodeAboutJobCount: anchorDiagnostics.visibleTextNodeAboutJobCount,
	      postWaitViewportProbeAboutJobCount: anchorDiagnostics.viewportProbeAboutJobCount,
	      postWaitVisibleAboutJobAnchors: anchorDiagnostics.visibleAboutJobAnchors,
	      postWaitRejectedAboutJobAnchors: anchorDiagnostics.rejectedAboutJobAnchors,
	      postWaitAnchorSearchMethod: anchorDiagnostics.anchorSearchMethod,
	      postWaitAnchorSearchRoot: anchorDiagnostics.anchorSearchRoot,
	      postWaitTextNodesScannedCount: anchorDiagnostics.textNodesScannedCount,
	      postWaitTextNodesVisibleCount: anchorDiagnostics.textNodesVisibleCount,
	      postWaitElementFromPointSamples: anchorDiagnostics.elementFromPointSamples,
	      postWaitViewportRightPanelProbe: anchorDiagnostics.viewportRightPanelProbe,
	      iframeProbeDetected: iframeEvidence.iframeProbeDetected,
	      iframeProbeCount: iframeEvidence.iframeProbeCount,
	      frameAwareExtractionAttempted: false,
	      allFramesInjectionEnabled: false,
	      frameResponsesReceived: false,
	      frameResponseCount: 0,
	      topFrameContainsAboutJob: postDocumentContainsAboutJob,
	      childFrameContainsAboutJob: false,
	      selectedFrameId: "",
	      selectedFrameUrl: "",
	      selectedFrameReason: "",
	      frameAggregationStatus: "",
	      frameAggregationRejectionReasons: [],
	      selectedCardExtractionAttempted: false,
	      selectedCardTitle: "",
	      selectedCardCompany: "",
	      selectedCardLocation: "",
	      selectedCardJobId: "",
	      currentJobIdFromUrl: readiness.currentJobIdFromUrl || currentJobIdFromUrl(url),
	      selectedCardCurrentJobIdMismatch: false,
	      finalMergedTitle: "",
	      finalMergedCompany: "",
	      finalMergedLocation: "",
	      finalMergedDescriptionLength: 0,
	      backendScanAttempted: false,
	      backendResolveAttempted: false,
	      recoveryUiShown: retried?.ok !== true,
	      postWaitCandidateCount: Number(readiness.candidateContainerCount || readiness.candidateCount || 0),
	      postWaitOnlyFooterCandidatesDetected: Boolean(readiness.onlyFooterCandidatesDetected),
	      postWaitActivePanelFound: Boolean(readiness.activePanelFound || readiness.activeColumnFound),
      postWaitAboutTheJobFound: Boolean(readiness.aboutTheJobFound),
      postWaitCandidateClassifications: classifyLinkedInPostWaitCandidates(readiness),
      finalFailureAfterReadiness: retried?.ok !== true,
      finalAutoScanState: retried?.ok === true ? "extracted" : "waiting_for_linkedin_dom",
      fallbackPrimaryAction: retried?.ok === true ? "" : "paste_job_description",
	      fallbackSecondaryAction: retried?.ok === true || resolveLinkedInJobRoute(url).isDirectJobView ? "" : "open_full_job_page",
      jobDescriptionUnavailableReason: "",
      clipboardPasteAvailable: false,
      manualPasteCtaShown: retried?.ok !== true,
      directJobOpenIsOptional: Boolean(retried?.directJobOpenIsOptional || readiness.directJobOpenIsOptional),
      backendCallAttempted: Boolean(retried?.backendCallAttempted || readiness.backendCallAttempted),
      creditReservationReached: Boolean(retried?.creditReservationReached || readiness.creditReservationReached),
	      cost: Number(retried?.cost || readiness.cost || 0)
	    };
	  }

	  function attachLinkedInReadinessWaitFields(result = {}, waitFields = {}) {
	    if (!result || typeof result !== "object") return result;
	    const next = { ...result, ...waitFields };
	    if (result.readiness && typeof result.readiness === "object") {
	      next.readiness = { ...result.readiness, ...waitFields };
	    }
	    if (result.job && typeof result.job === "object") {
	      next.job = { ...result.job, ...waitFields };
	    }
	    return next;
	  }

	  async function waitForLinkedInDetailDom(options = {}) {
	    const doc = options.document || root.document;
	    const url = options.url || currentUrl();
	    const maxMs = Math.max(0, Number(options.maxMs || LINKEDIN_DETAIL_READINESS_WAIT_MAX_MS));
	    const pollMs = Math.max(50, Number(options.pollMs || LINKEDIN_DETAIL_READINESS_POLL_MS));
	    const reason = options.reason || "waiting_for_linkedin_detail_dom";
	    const startedAt = Date.now();
	    let retryCount = 0;
	    let observer = null;
	    let timer = null;
	    let settled = false;

	    const finish = (value) => ({
	      reason,
	      maxMs,
	      elapsedMs: Math.max(0, Date.now() - startedAt),
	      retryCount,
	      ...value
	    });

	    const initial = evaluateLinkedInDetailDomReadiness(doc, url);
	    if (initial.resolved) return finish(initial);

	    return new Promise((resolve) => {
	      const cleanup = () => {
	        if (observer?.disconnect) {
	          try { observer.disconnect(); } catch {}
	        }
	        if (timer) {
	          try { linkedInClearTimeout(timer); } catch {}
	        }
	      };
	      const complete = (value) => {
	        if (settled) return;
	        settled = true;
	        cleanup();
	        resolve(finish(value));
	      };
	      const check = () => {
	        retryCount += 1;
	        const evaluated = evaluateLinkedInDetailDomReadiness(doc, url);
	        if (evaluated.resolved) {
	          complete(evaluated);
	          return;
	        }
	        if (Date.now() - startedAt >= maxMs) {
	          complete({
	            resolved: false,
	            resolvedReason: "",
	            lastReason: evaluated.lastReason || "linkedin-detail-dom-timeout"
	          });
	          return;
	        }
	        timer = linkedInSetTimeout(check, pollMs);
	      };

	      try {
	        const Observer = root.MutationObserver || root.WebKitMutationObserver;
	        const observedNode = doc?.body || doc?.documentElement || null;
	        if (Observer && observedNode) {
	          observer = new Observer(() => {
	            if (settled) return;
	            const evaluated = evaluateLinkedInDetailDomReadiness(doc, url);
	            if (evaluated.resolved) complete(evaluated);
	          });
	          observer.observe(observedNode, { childList: true, subtree: true, characterData: true });
	        }
	      } catch {
	        observer = null;
	      }
	      timer = linkedInSetTimeout(check, pollMs);
	    });
	  }

	  function evaluateLinkedInDetailDomReadiness(doc = root.document, url = currentUrl()) {
	    const route = resolveLinkedInJobRoute(url);
	    const currentJobId = route.currentJobId || currentJobIdFromUrl(url);
	    const anchor = findLinkedInAboutTheJobAnchor(doc, {
	      directJobView: route.isDirectJobView,
	      collectionOrSearchRoute: route.isCollectionOrSearchRoute
	    });
	    if (anchor.found) {
	      return { resolved: true, resolvedReason: "about-the-job-anchor-visible" };
	    }
	    const candidates = collectLinkedInActiveColumnCandidates(doc, { currentJobId, route });
	    const stats = linkedInCandidateStats(candidates);
	    const sizeable = candidates
	      .find((candidate) => {
	        const text = cleanText(candidate.text || "");
	        if (isLinkedInFooterOrPageChromeCandidate(candidate) || hasZeroSizeClientRect(candidate.node)) return false;
	        if (rejectLinkedInListContainer({ node: candidate.node, selector: candidate.selector || candidate.path || "", text }).rejected) return false;
	        if (candidate.aboutTheJobFound) return true;
	        if (candidate.activeContainerType && candidate.activeContainerType !== "rejected" && text.length >= 180) return true;
	        if (currentJobId && linkedInCandidateMatchesCurrentJobId(candidate.node, text, currentJobId) && text.length >= 180) return true;
	        return text.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS && linkedInRoleSpecSignalScore(text) >= 5;
	      });
	    if (sizeable) {
	      return {
	        resolved: true,
	        resolvedReason: sizeable.aboutTheJobFound
	          ? "about-the-job-anchor-in-candidate"
	          : "sizeable-linkedin-detail-candidate"
	      };
	    }
	    return {
	      resolved: false,
	      resolvedReason: "",
	      lastReason: stats.onlyFooterCandidatesDetected ? "only-footer-candidates-detected" : "linkedin-detail-dom-not-ready"
	    };
	  }

	  function linkedInSetTimeout(callback, delay) {
	    const fn = root.setTimeout || (typeof setTimeout === "function" ? setTimeout : null);
	    if (!fn) {
	      callback();
	      return null;
	    }
	    return fn(callback, delay);
	  }

	  function linkedInClearTimeout(timer) {
	    const fn = root.clearTimeout || (typeof clearTimeout === "function" ? clearTimeout : null);
	    if (fn && timer) fn(timer);
	  }

  function detectProvider(url = currentUrl(), doc = root.document) {
    const routedProvider = DomainPolicy.scannerProviderForUrl?.(url) || "";
    if (routedProvider && routedProvider !== "generic" && routedProvider !== "unknown") return routedProvider;
    const host = hostnameFromUrl(url);
    if (Metadata.extractJsonLdJobMetadata?.(doc)?.title) return "schema_job_posting";
    return host ? "generic" : "unknown";
  }

  function resolveSelectedJobIdentity(doc = root.document, url = currentUrl(), provider = detectProvider(url, doc)) {
    const cleanProvider = cleanText(provider || "").toLowerCase();
    if (cleanProvider === "indeed") return resolveIndeedSelectedJobIdentity(doc, url);
    if (cleanProvider === "linkedin") {
      const route = resolveLinkedInJobRoute(url);
      const selectedCard = extractLinkedInSelectedCardIdentity(doc, url) || {};
      const providerJobId = cleanText(route.currentJobId || selectedCard.selectedCardJobId || "");
      const conflict = Boolean(
        route.currentJobId &&
        selectedCard.selectedCardJobId &&
        route.currentJobId !== selectedCard.selectedCardJobId
      );
      return {
        provider: "linkedin",
        providerJobId,
        title: cleanText(selectedCard.selectedCardTitle || ""),
        company: cleanText(selectedCard.selectedCardCompany || ""),
        location: cleanText(selectedCard.selectedCardLocation || ""),
        selectedCardNode: null,
        detailNode: null,
        descriptionNode: null,
        applicationUrl: route.directJobUrl || url,
        signalCount: [providerJobId, selectedCard.selectedCardTitle, selectedCard.selectedCardCompany].filter(Boolean).length,
        confirmed: Boolean(providerJobId && !conflict),
        conflict,
        conflictReason: conflict ? "selected-card-job-id-mismatch" : ""
      };
    }
    return resolveGenericSelectedJobIdentity(doc, url, cleanProvider || "generic");
  }

  function resolveIndeedSelectedJobIdentity(doc = root.document, url = currentUrl()) {
    const urlJobId = providerJobIdFromUrl(url, "indeed");
    const selectedCards = visibleNodesForSelectors(doc, [
      "[aria-selected='true'][data-jk]",
      "[aria-current='true'][data-jk]",
      "[data-jk][class*='selected' i]",
      "[data-jk][class*='active' i]",
      "[data-jk][data-selected='true']"
    ])
      .filter(isExplicitlySelectedJobNode)
      .map((node) => selectedIdentityFromNode(node, "indeed"));
    const selectedCard = selectedCards
      .slice()
      .sort((a, b) => identityCandidateScore(b, urlJobId) - identityCandidateScore(a, urlJobId))[0] || null;
    const selectedCardJobId = cleanText(selectedCard?.providerJobId || "");
    const authoritativeJobId = cleanText(urlJobId || selectedCardJobId || "");
    const cardUrlConflict = Boolean(urlJobId && selectedCardJobId && urlJobId !== selectedCardJobId);
    const panes = visibleNodesForSelectors(doc, [
      "#jobsearch-ViewjobPaneWrapper",
      ".jobsearch-JobComponent",
      "[data-testid='jobsearch-ViewjobPane']",
      "[data-testid='jobsearch-JobInfoHeader']"
    ]).map((node) => {
      const descriptionNode = firstVisibleNode(node, [
        "#jobDescriptionText",
        ".jobsearch-jobDescriptionText",
        "[data-testid='jobDescriptionText']",
        "[data-testid*='job-description' i]"
      ]);
      const title = indeedTitleInScope(node);
      const company = indeedCompanyInScope(node);
      const providerJobId = providerJobIdFromNode(node, "indeed");
      let score = 0;
      if (descriptionNode) score += 120;
      if (title) score += 35;
      if (company) score += 15;
      if (authoritativeJobId && providerJobId === authoritativeJobId) score += 220;
      if (authoritativeJobId && providerJobId && providerJobId !== authoritativeJobId) score -= 400;
      if (selectedCard?.title && sameJobIdentityText(title, selectedCard.title)) score += 140;
      if (selectedCard?.company && sameJobIdentityText(company, selectedCard.company)) score += 45;
      if (selectedCardJobId && providerJobId === selectedCardJobId) score += 180;
      const rect = safeClientRect(node);
      if (rect && rect.width > 0 && rect.height > 0) score += 20;
      return { node, descriptionNode, title, company, providerJobId, score };
    });
    const matchingPanes = authoritativeJobId
      ? panes.filter((candidate) => candidate.providerJobId === authoritativeJobId)
      : [];
    const pane = (matchingPanes.length ? matchingPanes : panes).slice().sort((a, b) => b.score - a.score)[0] || null;
    const fallbackDescriptionNode = firstVisibleNode(doc, [
      "#jobDescriptionText",
      ".jobsearch-jobDescriptionText",
      "[data-testid='jobDescriptionText']",
      "[data-testid*='job-description' i]"
    ]);
    const providerJobId = cleanText(authoritativeJobId || pane?.providerJobId || "");
    const mismatches = [pane?.providerJobId]
      .filter(Boolean)
      .filter((value) => providerJobId && value !== providerJobId);
    const paneCardTitleConflict = Boolean(
      pane?.title && selectedCard?.title && !sameJobIdentityText(pane.title, selectedCard.title)
    );
    const paneCardCompanyConflict = Boolean(
      pane?.company && selectedCard?.company && !sameJobIdentityText(pane.company, selectedCard.company)
    );
    const ambiguousPanels = panes.length > 1 && !authoritativeJobId && !selectedCard?.title;
    const missingAuthoritativePane = Boolean(authoritativeJobId && panes.length && !matchingPanes.length && panes.some((candidate) => candidate.providerJobId));
    const paneBoundByProviderId = Boolean(authoritativeJobId && pane?.providerJobId === authoritativeJobId);
    const cardPaneTextBinding = Boolean(
      selectedCard?.node &&
      selectedCard?.title &&
      pane?.title &&
      sameJobIdentityText(selectedCard.title, pane.title) &&
      (!selectedCard?.company || !pane?.company || sameJobIdentityText(selectedCard.company, pane.company))
    );
    const paneBoundBySelectedCard = Boolean(
      authoritativeJobId &&
      selectedCardJobId === authoritativeJobId &&
      cardPaneTextBinding
    );
    const identityBindingConfirmed = Boolean(paneBoundByProviderId || paneBoundBySelectedCard);
    const missingIdentityBinding = Boolean(authoritativeJobId && pane?.node && !identityBindingConfirmed);
    const conflict = Boolean(
      cardUrlConflict ||
      mismatches.length ||
      missingAuthoritativePane ||
      missingIdentityBinding ||
      paneCardTitleConflict ||
      paneCardCompanyConflict ||
      ambiguousPanels
    );
    // Keep the selected detail root atomic. Once a visible pane is selected,
    // title, company and description must all come from that pane (with the
    // explicitly selected card used only as identity corroboration).
    const title = cleanText(pane?.title || (!pane ? selectedCard?.title || indeedCurrentJobTitle(doc) : ""));
    const company = cleanText(pane?.company || (!pane ? selectedCard?.company || indeedCurrentJobCompany(doc, fallbackDescriptionNode) : ""));
    const descriptionNode = pane?.descriptionNode || (!panes.length ? fallbackDescriptionNode : null);
    const descriptionLength = cleanText(descriptionNode?.innerText || descriptionNode?.textContent || "").length;
    const signalCount = [
      providerJobId,
      pane?.node,
      title,
      company,
      descriptionLength >= MIN_EXTRACTED_JOB_CHARS,
      identityBindingConfirmed,
      selectedCard?.providerJobId && selectedCard.providerJobId === providerJobId,
      selectedCard?.title && sameJobIdentityText(selectedCard.title, title)
    ].filter(Boolean).length;
    return {
      provider: "indeed",
      providerJobId,
      title,
      company,
      location: "",
      selectedCardNode: selectedCard?.node || null,
      detailNode: pane?.node || null,
      descriptionNode,
      applicationUrl: selectedIdentityApplicationUrl(pane?.node || selectedCard?.node, url, providerJobId),
      signalCount,
      confirmed: Boolean(!conflict && identityBindingConfirmed && pane?.node && title && descriptionLength >= MIN_EXTRACTED_JOB_CHARS && signalCount >= 4),
      conflict,
      conflictReason: cardUrlConflict
        ? "selected-card-job-id-mismatch"
        : mismatches.length || missingAuthoritativePane
          ? "provider-job-id-mismatch"
          : missingIdentityBinding
            ? "selected-detail-job-id-unconfirmed"
          : paneCardTitleConflict || paneCardCompanyConflict
            ? "selected-card-pane-identity-mismatch"
            : ambiguousPanels ? "multiple-visible-detail-panels" : ""
    };
  }

  function resolveGenericSelectedJobIdentity(doc = root.document, url = currentUrl(), provider = "generic") {
    const urlJobId = providerJobIdFromUrl(url, provider);
    const selected = visibleNodesForSelectors(doc, [
      "[aria-selected='true'][data-job-id]",
      "[aria-current='true'][data-job-id]",
      "[data-selected='true'][data-job-id]",
      "[class*='selected' i][data-job-id]",
      "[class*='active' i][data-job-id]",
      "[aria-selected='true'][data-requisition-id]",
      "[aria-current='true'][data-requisition-id]",
      "[aria-selected='true'][aria-controls]",
      "[aria-current][aria-controls]",
      "[data-selected='true'][aria-controls]",
      "[class*='selected' i][aria-controls]",
      "[class*='active' i][aria-controls]"
    ])
      .filter(isExplicitlySelectedJobNode)
      .map((node) => selectedIdentityFromNode(node, provider));
    const selectedCard = selected
      .slice()
      .sort((a, b) => identityCandidateScore(b, urlJobId) - identityCandidateScore(a, urlJobId))[0] || null;
    const selectedCardJobId = cleanText(selectedCard?.providerJobId || "");
    const providerJobId = cleanText(urlJobId || selectedCardJobId || "");
    const cardUrlConflict = Boolean(urlJobId && selectedCardJobId && urlJobId !== selectedCardJobId);
    const controlledNodes = genericControlledDetailNodes(doc, selectedCard?.node);
    const paneCandidates = genericVisibleDetailCandidates(doc, provider, providerJobId, selectedCard, controlledNodes);
    const splitOrListingRoute = genericSelectionConfirmationRequired(doc, url, selectedCard, paneCandidates);
    if (!splitOrListingRoute) {
      return {
        provider,
        providerJobId,
        title: "",
        company: "",
        location: "",
        selectedCardNode: null,
        detailNode: null,
        descriptionNode: null,
        applicationUrl: url,
        signalCount: providerJobId ? 1 : 0,
        requiresConfirmation: false,
        confirmed: false,
        conflict: false,
        conflictReason: ""
      };
    }
    const explicitSelectedPanes = paneCandidates.filter((candidate) => candidate.explicitlySelected || candidate.controlledByCard);
    const explicitPaneConflict = explicitSelectedPanes.some((candidate) =>
      providerJobId && candidate.providerJobId && candidate.providerJobId !== providerJobId
    );
    const exactPanes = providerJobId
      ? paneCandidates.filter((candidate) => candidate.providerJobId === providerJobId)
      : [];
    const controlledPanes = paneCandidates.filter((candidate) => candidate.controlledByCard);
    const titleMatchedPanes = selectedCard?.title
      ? paneCandidates.filter((candidate) => sameJobIdentityText(candidate.title, selectedCard.title))
      : [];
    const preferred = controlledPanes.length
      ? controlledPanes
      : exactPanes.length
        ? exactPanes
        : titleMatchedPanes.length === 1
          ? titleMatchedPanes
          : paneCandidates;
    const pane = preferred.slice().sort((a, b) => b.score - a.score)[0] || null;
    const ambiguousPane = Boolean(
      splitOrListingRoute &&
      paneCandidates.length > 1 &&
      !controlledPanes.length &&
      !exactPanes.length &&
      titleMatchedPanes.length !== 1 &&
      paneCandidates.length !== 1
    );
    const missingPane = Boolean(splitOrListingRoute && !pane);
    const paneIdConflict = Boolean(providerJobId && pane?.providerJobId && pane.providerJobId !== providerJobId);
    const paneCardTitleConflict = Boolean(
      pane?.title && selectedCard?.title && !sameJobIdentityText(pane.title, selectedCard.title)
    );
    const paneCardCompanyConflict = Boolean(
      pane?.company && selectedCard?.company && !sameJobIdentityText(pane.company, selectedCard.company)
    );
    const cardPaneTextBinding = Boolean(
      selectedCard?.node &&
      selectedCard?.title &&
      pane?.title &&
      sameJobIdentityText(selectedCard.title, pane.title) &&
      (!selectedCard?.company || !pane?.company || sameJobIdentityText(selectedCard.company, pane.company))
    );
    const identityBindingConfirmed = Boolean(
      pane?.controlledByCard ||
      providerJobId && pane?.providerJobId === providerJobId ||
      providerJobId && selectedCardJobId === providerJobId && cardPaneTextBinding
    );
    const missingIdentityBinding = Boolean(splitOrListingRoute && pane && !identityBindingConfirmed);
    const conflict = Boolean(
      cardUrlConflict ||
      explicitPaneConflict ||
      paneIdConflict ||
      missingIdentityBinding ||
      paneCardTitleConflict ||
      paneCardCompanyConflict ||
      ambiguousPane
    );
    const descriptionLength = cleanText(pane?.descriptionText || "").length;
    const signalCount = [
      providerJobId,
      selectedCard?.node,
      pane?.node,
      pane?.controlledByCard,
      identityBindingConfirmed,
      pane?.providerJobId && pane.providerJobId === providerJobId,
      pane?.title,
      pane?.company,
      descriptionLength >= MIN_EXTRACTED_JOB_CHARS
    ].filter(Boolean).length;
    return {
      provider,
      providerJobId,
      title: cleanText(pane?.title || (!pane ? selectedCard?.title || "" : "")),
      company: cleanText(pane?.company || (!pane ? selectedCard?.company || "" : "")),
      location: cleanText(pane?.location || ""),
      selectedCardNode: selectedCard?.node || null,
      detailNode: pane?.node || null,
      descriptionNode: pane?.descriptionNode || null,
      applicationUrl: pane?.applicationUrl || selectedIdentityApplicationUrl(selectedCard?.node, url, providerJobId),
      signalCount,
      requiresConfirmation: splitOrListingRoute,
      confirmed: Boolean(!conflict && !missingPane && pane && identityBindingConfirmed && descriptionLength >= MIN_EXTRACTED_JOB_CHARS),
      conflict: Boolean(conflict),
      conflictReason: cardUrlConflict
        ? "selected-card-job-id-mismatch"
        : explicitPaneConflict || paneIdConflict
          ? "selected-detail-job-id-mismatch"
          : missingIdentityBinding
            ? "selected-detail-job-id-unconfirmed"
          : paneCardTitleConflict || paneCardCompanyConflict
            ? "selected-card-pane-identity-mismatch"
            : ambiguousPane ? "multiple-visible-detail-panels" : missingPane ? "selected-detail-panel-missing" : ""
    };
  }

  function genericControlledDetailNodes(doc, selectedCardNode) {
    if (!selectedCardNode) return [];
    const ids = cleanText(selectedCardNode.getAttribute?.("aria-controls") || "")
      .split(/\s+/)
      .filter(Boolean);
    return ids.map((id) => genericNodeById(doc, id)).filter(Boolean);
  }

  function genericNodeById(doc, id = "") {
    const cleanId = cleanText(id);
    if (!cleanId) return null;
    try {
      const direct = doc?.getElementById?.(cleanId);
      if (direct) return direct;
    } catch {}
    const escaped = String(cleanId).replace(/([\\"'#.:\[\],>+~*^$|=()])/g, "\\$1");
    return safeQuery(doc, `#${escaped}`);
  }

  function genericVisibleDetailCandidates(doc, provider, authoritativeJobId, selectedCard, controlledNodes = []) {
    const nodes = visibleNodesForSelectors(doc, [
      "[role='tabpanel']",
      "[aria-labelledby][class*='job' i]",
      "[aria-labelledby][class*='detail' i]",
      "[data-job-id][class*='detail' i]",
      "[data-job-id][class*='description' i]",
      "[data-requisition-id][class*='detail' i]",
      "[data-requisition-id][class*='description' i]",
      "[data-selected='true'][class*='detail' i]",
      "[aria-current][class*='detail' i]",
      "[class*='selected' i][class*='detail' i]",
      "[class*='active' i][class*='detail' i]",
      "[class*='job-detail' i]",
      "[id*='job-detail' i]",
      ".job-detail",
      "#job-details",
      "[class*='job-description' i]",
      "[id*='job-description' i]",
      ".job-description",
      "[class*='vacancy-detail' i]",
      "[id*='vacancy-detail' i]",
      ".vacancy-description",
      ".job-advert",
      "[data-job-id]",
      "[data-requisition-id]"
    ]);
    const seen = new Set();
    const candidates = [...controlledNodes, ...nodes]
      .filter((node) => node && !seen.has(node) && !isHidden(node) && !hasZeroSizeClientRect(node))
      .map((node) => {
        seen.add(node);
        return genericDetailCandidate(node, provider, authoritativeJobId, selectedCard, controlledNodes.includes(node));
      })
      .filter(Boolean)
      .filter((candidate) => !genericLooksLikeJobCardOrList(candidate.node, candidate.descriptionText));
    return collapseGenericDetailCandidates(candidates);
  }

  function collapseGenericDetailCandidates(candidates = []) {
    const groups = [];
    for (const candidate of candidates) {
      const normalizedTitle = root.RoleSiftScanContext?.normalizeIdentityText?.(candidate.title || "") || cleanText(candidate.title || "").toLowerCase();
      const normalizedCompany = root.RoleSiftScanContext?.normalizeIdentityText?.(candidate.company || "") || cleanText(candidate.company || "").toLowerCase();
      const descriptionHash = root.RoleSiftScanContext?.contentHash?.(candidate.descriptionText || "") || simpleIdentityContentHash(candidate.descriptionText || "");
      const matching = groups.find((group) => {
        const first = group[0];
        if (candidate.providerJobId && first.providerJobId && candidate.providerJobId !== first.providerJobId) return false;
        if (candidate.descriptionNode && candidate.descriptionNode === first.descriptionNode) return true;
        const firstTitle = root.RoleSiftScanContext?.normalizeIdentityText?.(first.title || "") || cleanText(first.title || "").toLowerCase();
        const firstCompany = root.RoleSiftScanContext?.normalizeIdentityText?.(first.company || "") || cleanText(first.company || "").toLowerCase();
        const firstHash = root.RoleSiftScanContext?.contentHash?.(first.descriptionText || "") || simpleIdentityContentHash(first.descriptionText || "");
        return descriptionHash === firstHash &&
          (!normalizedTitle || !firstTitle || normalizedTitle === firstTitle) &&
          (!normalizedCompany || !firstCompany || normalizedCompany === firstCompany);
      });
      if (matching) matching.push(candidate);
      else groups.push([candidate]);
    }
    return groups.map((group) => group.slice().sort((a, b) =>
      Number(Boolean(b.controlledByCard)) - Number(Boolean(a.controlledByCard)) ||
      Number(Boolean(b.providerJobId)) - Number(Boolean(a.providerJobId)) ||
      Number(Boolean(b.title && b.company)) - Number(Boolean(a.title && a.company)) ||
      b.score - a.score
    )[0]);
  }

  function genericDetailCandidate(node, provider, authoritativeJobId, selectedCard, controlledByCard = false) {
    const description = genericDescriptionInScope(node);
    if (!description.node || description.text.length < MIN_EXTRACTED_JOB_CHARS) return null;
    const providerJobId = providerJobIdFromNode(node, provider);
    const title = usefulJobTitle(TITLE_SELECTORS.map((selector) => readFirstText(node, [selector])));
    const company = usefulCompanyName([
      ...COMPANY_SELECTORS,
      ".company",
      "[class~='company']"
    ].map((selector) => readFirstText(node, [selector])));
    const location = cleanLocation([
      readFirstText(node, ["[data-testid*='location' i]"]),
      readFirstText(node, ["[class*='location' i]"]),
      readFirstText(node, ["[id*='location' i]"]),
      readFirstText(node, ["[class*='workplace' i]"])
    ]);
    const applicationUrl = selectedIdentityApplicationUrl(node, currentUrl(), authoritativeJobId || providerJobId);
    const explicitlySelected = isExplicitlySelectedJobNode(node);
    const labelledByCard = genericPaneLabelledByCard(node, selectedCard?.node);
    let score = scoreDescriptionCandidate(description.text, description.selector, DESCRIPTION_SELECTORS.indexOf(description.selector));
    if (controlledByCard) score += 300;
    if (labelledByCard) score += 220;
    if (explicitlySelected) score += 160;
    if (authoritativeJobId && providerJobId === authoritativeJobId) score += 280;
    if (authoritativeJobId && providerJobId && providerJobId !== authoritativeJobId) score -= 500;
    if (selectedCard?.title && sameJobIdentityText(title, selectedCard.title)) score += 140;
    if (selectedCard?.company && sameJobIdentityText(company, selectedCard.company)) score += 45;
    if (title) score += 35;
    if (company) score += 15;
    if (applicationUrl && applicationUrl !== currentUrl()) score += 20;
    return {
      node,
      descriptionNode: description.node,
      descriptionText: description.text,
      descriptionSelector: description.selector,
      providerJobId,
      title,
      company,
      location,
      applicationUrl,
      controlledByCard: Boolean(controlledByCard || labelledByCard),
      explicitlySelected,
      score
    };
  }

  function genericDescriptionInScope(scope) {
    const candidates = [];
    DESCRIPTION_SELECTORS.forEach((selector, index) => {
      safeQueryAll(scope, selector).forEach((node) => {
        if (!node || isHidden(node) || hasZeroSizeClientRect(node)) return;
        const text = readNodeVisibleText(node);
        if (text.length < MIN_EXTRACTED_JOB_CHARS) return;
        candidates.push({ node, selector, text, score: scoreDescriptionCandidate(text, selector, index) });
      });
    });
    const rootText = readNodeVisibleText(scope);
    if (rootText.length >= MIN_EXTRACTED_JOB_CHARS) {
      candidates.push({ node: scope, selector: "selected-detail-root", text: rootText, score: scoreDescriptionCandidate(rootText, "selected-detail-root", DESCRIPTION_SELECTORS.length) });
    }
    return candidates.sort((a, b) => b.score - a.score || a.text.length - b.text.length)[0] || { node: null, selector: "", text: "", score: 0 };
  }

  function genericPaneLabelledByCard(pane, card) {
    const cardId = cleanText(card?.id || card?.getAttribute?.("id") || "");
    if (!pane || !cardId) return false;
    const labelledBy = cleanText(pane.getAttribute?.("aria-labelledby") || "").split(/\s+/);
    return labelledBy.includes(cardId);
  }

  function genericLooksLikeJobCardOrList(node, text = "") {
    const identity = cleanText([
      node?.id || node?.getAttribute?.("id") || "",
      node?.className || node?.getAttribute?.("class") || "",
      node?.getAttribute?.("role") || ""
    ].join(" "));
    if (/\b(?:job[-_ ]?card|job[-_ ]?list|results[-_ ]?list|search[-_ ]?results)\b/i.test(identity)) return true;
    const nestedCards = safeQueryAll(node, "[data-testid*='job-card' i], [class*='job-card' i], [class*='jobCard' i]").length;
    const applyCount = (cleanText(text).match(/\bapply(?: now)?\b/gi) || []).length;
    return nestedCards >= 2 || applyCount >= 4;
  }

  function genericSelectionConfirmationRequired(doc, url, selectedCard, paneCandidates = []) {
    if (selectedCard?.node) return true;
    const cardCount = safeQueryAll(doc, [
      "[data-testid*='job-card' i]",
      "[class*='job-card' i]",
      "[class*='jobCard' i]",
      "[class*='job-list' i] li",
      "[class*='results' i] article"
    ].join(", ")).filter((node) => !isHidden(node)).length;
    if (cardCount >= 2) return true;
    let path = "";
    let search = "";
    try {
      const parsed = new URL(url);
      path = parsed.pathname;
      search = parsed.search;
    } catch {}
    const listingRoute = /(?:^|\/)(?:search|results|browse|job-search|jobs|vacancies|careers|opportunities|open-positions)\/?$/i.test(path) ||
      /[?&](?:q|query|keyword|keywords|search|location|page|department|category|filter)=/i.test(search);
    return Boolean(listingRoute && paneCandidates.length);
  }

  function selectedIdentityFromNode(node, provider = "generic") {
    const rawText = String(node?.innerText || node?.textContent || "");
    const lines = rawText.split(/\n+/).map(cleanText).filter(Boolean);
    const title = usefulJobTitle([
      readFirstText(node, ["h1", "h2", "h3", "[data-testid*='title' i]", "[class*='title' i]"]),
      lines[0]
    ]);
    const company = usefulCompanyName([
      readFirstText(node, ["[data-testid*='company' i]", "[class*='company' i]", "[class*='employer' i]"]),
      lines.find((line) => line !== title)
    ]);
    return { node, providerJobId: providerJobIdFromNode(node, provider), title, company };
  }

  function isExplicitlySelectedJobNode(node) {
    if (!node) return false;
    const ariaSelected = cleanText(node.getAttribute?.("aria-selected") || "").toLowerCase();
    const ariaCurrent = cleanText(node.getAttribute?.("aria-current") || "").toLowerCase();
    const dataSelected = cleanText(node.getAttribute?.("data-selected") || "").toLowerCase();
    const className = cleanText(node.getAttribute?.("class") || node.className || "");
    return ariaSelected === "true" ||
      (ariaCurrent && ariaCurrent !== "false") ||
      dataSelected === "true" ||
      /(?:^|[\s_-])(?:is-)?selected(?:[\s_-]|$)/i.test(className) ||
      /(?:^|[\s_-])active(?:[\s_-]|$)/i.test(className);
  }

  function identityCandidateScore(candidate = {}, urlJobId = "") {
    let score = 0;
    if (candidate.providerJobId) score += 40;
    if (urlJobId && candidate.providerJobId === urlJobId) score += 200;
    if (urlJobId && candidate.providerJobId && candidate.providerJobId !== urlJobId) score -= 300;
    if (candidate.title) score += 20;
    if (candidate.company) score += 10;
    return score;
  }

  function visibleNodesForSelectors(scope, selectors = []) {
    const seen = new Set();
    return selectors.flatMap((selector) => safeQueryAll(scope, selector)).filter((node) => {
      if (!node || seen.has(node) || isHidden(node) || hasZeroSizeClientRect(node)) return false;
      seen.add(node);
      return true;
    });
  }

  function firstVisibleNode(scope, selectors = []) {
    return visibleNodesForSelectors(scope, selectors)[0] || null;
  }

  function providerJobIdFromUrl(url = currentUrl(), provider = "") {
    const fromShared = root.RoleSiftScanContext?.providerJobId?.({ provider }, url);
    return cleanText(fromShared || genericJobIdFromUrl(url));
  }

  function providerJobIdFromNode(node, provider = "generic") {
    if (!node) return "";
    const direct = [
      "data-job-id",
      "data-jk",
      "data-occludable-job-id",
      "data-requisition-id",
      "data-requisitionid",
      "data-external-job-id"
    ].map((name) => cleanText(node.getAttribute?.(name) || "")).find(Boolean);
    if (direct) return direct;
    const urlNodes = [node, ...safeQueryAll(node, "a[href], form[action]")].slice(0, 40);
    for (const candidate of urlNodes) {
      const href = cleanText(candidate?.href || candidate?.action || candidate?.getAttribute?.("href") || candidate?.getAttribute?.("action") || "");
      if (!href) continue;
      let absolute = href;
      try { absolute = new URL(href, currentUrl()).toString(); } catch {}
      const jobId = providerJobIdFromUrl(absolute, provider);
      if (jobId) return jobId;
    }
    return "";
  }

  function selectedIdentityApplicationUrl(node, fallbackUrl = currentUrl(), providerJobId = "") {
    const links = node ? safeQueryAll(node, "a[href]") : [];
    const matching = links.find((link) => {
      const href = cleanText(link?.href || link?.getAttribute?.("href") || "");
      return href && (!providerJobId || providerJobIdFromUrl(href) === providerJobId);
    });
    const href = cleanText(matching?.href || matching?.getAttribute?.("href") || "");
    try { return href ? new URL(href, fallbackUrl).toString() : fallbackUrl; } catch { return fallbackUrl; }
  }

  function indeedTitleInScope(scope) {
    return usefulJobTitle([
      readFirstText(scope, ["[data-testid='jobsearch-JobInfoHeader-title']"]),
      readFirstText(scope, [".jobsearch-JobInfoHeader-title"]),
      readFirstText(scope, ["h1"])
    ].map((title) => cleanText(title).replace(/\s*[-–—]\s*job post\s*$/i, "")));
  }

  function indeedCompanyInScope(scope) {
    return usefulCompanyName([
      readFirstText(scope, ["[data-testid='company-name']"]),
      readFirstText(scope, ["[class*='company' i]"])
    ]);
  }

  function extractActiveJobPosting(doc = root.document, url = currentUrl()) {
    const provider = detectProvider(url, doc);
    if (provider === "linkedin") return extractLinkedInActiveJobPosting(doc, url);
    const selectedIdentity = resolveSelectedJobIdentity(doc, url, provider);
    if (selectedIdentity.conflict) return selectedIdentityRejectionResult(provider, url, selectedIdentity);
    const structured = extractStructuredJobPosting(doc, url, { activeIdentity: selectedIdentity });
    const embedded = structured ? null : extractEmbeddedStructuredJobPosting(doc, url);
    if (embedded) {
      const scored = scoreExtractionConfidence({
        provider: embedded.provider,
        sourceUrl: url,
        jobTitle: embedded.jobTitle,
        companyName: embedded.companyName,
        location: embedded.location,
        jobDescription: embedded.jobDescription,
        selector: embedded.containerSelector,
        collapsedControlDetected: false,
        structured: true,
        listingPage: false
      });
      return {
        provider: embedded.provider,
        sourceUrl: url,
        applicationUrl: embedded.sourceUrl || embedded.frameUrl || url,
        providerJobId: embedded.providerJobId || selectedIdentity.providerJobId || "",
        jobTitle: embedded.jobTitle || null,
        companyName: embedded.companyName || null,
        location: embedded.location || null,
        jobDescription: embedded.jobDescription,
        confidence: scored.confidence,
        confidenceReasons: [...scored.confidenceReasons, "embedded-current-job-frame"],
        warnings: scored.warnings,
        collapsedControlDetected: false,
        containerSelector: embedded.containerSelector,
        extractionStrategy: "embedded_jsonld",
        embeddedFrameUsed: true,
        embeddedFrameUrl: embedded.frameUrl,
        embeddedFrameIdentityScore: embedded.frameIdentityScore,
        embeddedOuterIdentityScore: embedded.outerIdentityScore,
        selectedIdentityConfirmed: true,
        selectedIdentitySignalCount: Number(selectedIdentity.signalCount || 0) + 1,
        selectedIdentityConflict: false,
        selectedIdentityConflictReason: ""
      };
    }
    if (selectedIdentity.requiresConfirmation && !selectedIdentity.confirmed) {
      return selectedIdentityRejectionResult(provider, url, {
        ...selectedIdentity,
        conflictReason: selectedIdentity.conflictReason || "selected-job-identity-unconfirmed"
      });
    }
    const earlyTitle = usefulJobTitle([selectedIdentity.title, structured?.jobTitle, extractJobTitle(doc, provider)]);
    const descriptionResult = extractJobDescription(doc, provider, { title: earlyTitle, structured, selectedIdentity });
    const jobDescription = cleanJobText(descriptionResult.text || "");
    const scopedTitle = extractJobTitleNearDescription(descriptionResult.node, provider, jobDescription);
    const providerTitle = provider === "indeed" ? indeedCurrentJobTitle(doc) : "";
    const jobTitle = usefulJobTitle([
      selectedIdentity.title,
      structured?.jobTitle,
      providerTitle,
      scopedTitle,
      inferTitleFromActiveJobText(jobDescription),
      extractJobTitle(doc, provider, jobDescription)
    ]);
    const providerCompany = provider === "indeed" ? indeedCurrentJobCompany(doc, descriptionResult.node) : "";
    const companyName = usefulCompanyName([
      selectedIdentity.company,
      structured?.companyName,
      providerCompany,
      companyFromDocumentTitle(doc, jobTitle),
      extractCompanyNameNearDescription(descriptionResult.node, provider, jobDescription, jobTitle),
      extractCompanyName(doc, provider, jobDescription, jobTitle, descriptionResult.node),
      companyFromDocumentBranding(doc)
    ]);
    const location = cleanStructuredLocation(
      structured?.location ||
      extractLocation(doc, provider, jobDescription, descriptionResult.node, jobTitle, companyName)
    );
    const collapsedControlDetected = Boolean(descriptionResult.node && findCollapsedExpansionControl(descriptionResult.node));
    const scored = scoreExtractionConfidence({
      provider,
      sourceUrl: url,
      jobTitle,
      companyName,
      location,
      jobDescription,
      selector: descriptionResult.selector,
      collapsedControlDetected,
      structured: Boolean(structured),
      listingPage: Boolean(descriptionResult.listingPage)
    });

    return {
      provider,
      sourceUrl: url,
      applicationUrl: selectedIdentity.applicationUrl || structured?.sourceUrl || url,
      providerJobId: selectedIdentity.providerJobId || structured?.providerJobId || providerJobIdFromUrl(url, provider),
      jobTitle: jobTitle || null,
      companyName: companyName || null,
      location: location || null,
      jobDescription,
      confidence: scored.confidence,
      confidenceReasons: scored.confidenceReasons,
      warnings: scored.warnings,
      collapsedControlDetected,
      containerSelector: descriptionResult.selector || "",
      extractionStrategy: descriptionResult.strategy || "dom",
      selectedIdentityConfirmed: Boolean(selectedIdentity.confirmed),
      selectedIdentitySignalCount: Number(selectedIdentity.signalCount || 0),
      selectedIdentityConflict: false,
      selectedIdentityConflictReason: ""
    };
  }

  function selectedIdentityRejectionResult(provider, url, selectedIdentity = {}) {
    return {
      provider,
      sourceUrl: url,
      applicationUrl: selectedIdentity.applicationUrl || url,
      providerJobId: selectedIdentity.providerJobId || "",
      jobTitle: selectedIdentity.title || null,
      companyName: selectedIdentity.company || null,
      location: selectedIdentity.location || null,
      jobDescription: "",
      confidence: "low",
      confidenceReasons: ["selected-job-identity-conflict", selectedIdentity.conflictReason].filter(Boolean),
      warnings: ["selected-job-identity-conflict"],
      collapsedControlDetected: false,
      containerSelector: "",
      extractionStrategy: "identity-rejected",
      selectedIdentityConfirmed: false,
      selectedIdentitySignalCount: Number(selectedIdentity.signalCount || 0),
      selectedIdentityConflict: true,
      selectedIdentityConflictReason: selectedIdentity.conflictReason || "selected-job-identity-conflict"
    };
  }

  function extractEmbeddedStructuredJobPosting(doc = root.document, url = currentUrl()) {
    const outerBodyText = cleanText(doc?.body?.innerText || doc?.body?.textContent || "");
    if (looksLikeSearchResultsPage(doc, outerBodyText, { url })) return null;
    const candidates = [];
    safeQueryAll(doc, "iframe").slice(0, 16).forEach((frame, frameIndex) => {
      if (!frame || isHidden(frame)) return;
      let frameDoc = null;
      let frameUrl = "";
      try {
        frameDoc = frame.contentDocument || frame.contentWindow?.document || null;
      } catch {
        return;
      }
      try { frameUrl = cleanText(frame.contentWindow?.location?.href || ""); } catch {}
      frameUrl = frameUrl || cleanText(frame.src || frame.getAttribute?.("src") || url);
      if (!frameDoc?.querySelectorAll || !frameDoc?.body) return;
      const frameBodyText = cleanText(frameDoc.body?.innerText || frameDoc.body?.textContent || "");
      if (looksLikeSearchResultsPage(frameDoc, frameBodyText, { url: frameUrl })) return;
      readJsonLdJobPostings(frameDoc).forEach((posting) => {
        const candidate = structuredJobFromJsonLd(posting, frameUrl, frameDoc);
        if (!candidate) return;
        const frameIdentity = embeddedFrameJobAffinity(candidate, frameDoc, frameUrl);
        if (frameIdentity.conflict || frameIdentity.score <= 0) return;
        const outerIdentity = embeddedOuterJobAffinity(candidate, doc, url, frameUrl);
        if (outerIdentity.conflict || outerIdentity.score <= 0) return;
        candidates.push({
          ...candidate,
          provider: detectProvider(frameUrl, frameDoc),
          frameUrl,
          frameIndex,
          frameIdentityScore: frameIdentity.score,
          outerIdentityScore: outerIdentity.score,
          containerSelector: `iframe:nth-of-type(${frameIndex + 1}) script[type='application/ld+json']`
        });
      });
    });
    return candidates
      .sort((a, b) =>
        b.outerIdentityScore - a.outerIdentityScore ||
        b.frameIdentityScore - a.frameIdentityScore ||
        b.score - a.score
      )[0] || null;
  }

  function embeddedFrameJobAffinity(candidate = {}, frameDoc = null, frameUrl = "") {
    const frameTitle = activeDocumentJobTitle(frameDoc);
    const candidateTitle = cleanText(candidate.jobTitle || "");
    const declaredUrl = cleanText(candidate.declaredSourceUrl || "");
    const frameId = genericJobIdFromUrl(frameUrl);
    const candidateId = genericJobIdFromUrl(declaredUrl);
    if (frameId && candidateId && frameId !== candidateId) return { score: 0, conflict: true };
    let score = frameId && candidateId && frameId === candidateId ? 120 : 0;
    if (declaredUrl && sameCanonicalJobUrl(declaredUrl, frameUrl)) score += 80;
    if (frameTitle && candidateTitle) {
      if (sameJobIdentityText(frameTitle, candidateTitle)) score += 30;
      else return { score: 0, conflict: true };
    }
    return { score, conflict: false };
  }

  function embeddedOuterJobAffinity(candidate = {}, outerDoc = root.document, outerUrl = currentUrl(), frameUrl = "") {
    const outerTitle = activeDocumentJobTitle(outerDoc);
    const candidateTitle = cleanText(candidate.jobTitle || "");
    const candidateUrl = cleanText(candidate.declaredSourceUrl || frameUrl || "");
    const outerId = genericJobIdFromUrl(outerUrl);
    const candidateId = genericJobIdFromUrl(candidateUrl);
    if (outerId && candidateId && outerId !== candidateId) return { score: 0, conflict: true };
    let score = outerId && candidateId && outerId === candidateId ? 120 : 0;
    if (sameCanonicalJobUrl(outerUrl, candidateUrl)) score += 80;
    if (outerTitle && candidateTitle) {
      if (sameJobIdentityText(outerTitle, candidateTitle)) score += 30;
      else return { score: 0, conflict: true };
    }
    const outerCompany = usefulCompanyName(COMPANY_SELECTORS.flatMap((selector) =>
      safeQueryAll(outerDoc, selector).map((node) => node?.innerText || node?.textContent || "")
    ));
    if (outerCompany && candidate.companyName && sameJobIdentityText(outerCompany, candidate.companyName)) score += 10;
    return { score, conflict: false };
  }

  function activeDocumentJobTitle(doc = root.document) {
    return usefulJobTitle([
      ...safeQueryAll(doc, "h1").map((node) => node?.innerText || node?.textContent || ""),
      doc?.title || ""
    ]);
  }

  function sameCanonicalJobUrl(left = "", right = "") {
    const canonicalize = root.RoleSiftScanContext?.canonicalizeUrl;
    const leftUrl = typeof canonicalize === "function" ? canonicalize(left) : cleanText(left).replace(/#.*$/, "").replace(/\/$/, "");
    const rightUrl = typeof canonicalize === "function" ? canonicalize(right) : cleanText(right).replace(/#.*$/, "").replace(/\/$/, "");
    return Boolean(leftUrl && rightUrl && leftUrl === rightUrl);
  }

  function sameJobIdentityText(left = "", right = "") {
    const normalize = root.RoleSiftScanContext?.normalizeIdentityText;
    const leftText = typeof normalize === "function" ? normalize(left) : cleanText(left).toLowerCase();
    const rightText = typeof normalize === "function" ? normalize(right) : cleanText(right).toLowerCase();
    return Boolean(leftText && rightText && (
      leftText === rightText || leftText.startsWith(`${rightText} `) || rightText.startsWith(`${leftText} `)
    ));
  }

  function detectLinkedInJobPage(url = currentUrl(), doc = root.document) {
    const host = hostnameFromUrl(url);
    if (!/linkedin\.com$/i.test(host) && !host.endsWith(".linkedin.com")) return false;
    const path = (() => {
      try {
        return new URL(url || root.location?.href || "").pathname;
      } catch {
        return root.location?.pathname || "";
      }
    })();
    return /\/jobs\/(?:view|collections|search)\b/i.test(path) || /[?&]currentJobId=\d+/i.test(String(url || root.location?.href || ""));
  }

  function extractLinkedInDirectJobFastPath(doc = root.document, url = currentUrl()) {
    const route = resolveLinkedInJobRoute(url);
    if (!route.isDirectJobView) return null;
    const startedAt = Date.now();
    const anchor = findLinkedInDirectFastAboutAnchor(doc);
    const candidates = collectLinkedInDirectFastDescriptionCandidates(doc, anchor, route);
    const selected = candidates
      .filter((candidate) => !candidate.rejected)
      .sort((a, b) => b.score - a.score || a.sourceTextLength - b.sourceTextLength)[0] || null;
    const header = extractLinkedInDirectFastHeader(doc);
    const description = cleanJobText(selected?.description || "");
    const roleSpecSignals = linkedInRoleSpecSignals(description);
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(description);
    const employerOverview = linkedInEmployerOverviewAnalysis(description, header);
    const selectedPath = selected?.aboutTheJobFound
      ? LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH
      : LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH;
    const directIdentity = linkedInDirectIdentityBinding(doc, route, selected?.node || null, {
      title: header.jobTitle,
      company: header.companyName,
      description
    });
    const result = {
      provider: "linkedin",
      sourceUrl: url,
      providerJobId: route.currentJobId || "",
      activeDomJobId: directIdentity.activeDomJobId || "",
      activeJobIdFromDom: directIdentity.activeDomJobId || "",
      selectedIdentityConfirmed: Boolean(selected && directIdentity.confirmed),
      selectedIdentitySignalCount: [
        route.currentJobId,
        directIdentity.activeDomJobId,
        directIdentity.navigationJobId === route.currentJobId,
        directIdentity.artifactJobIds.includes(route.currentJobId),
        header.jobTitle,
        header.companyName,
        selected
      ].filter(Boolean).length,
      selectedIdentityConflict: Boolean(selected && !directIdentity.confirmed),
      selectedIdentityConflictReason: selected && !directIdentity.confirmed
        ? directIdentity.reason || "direct-job-identity-unconfirmed"
        : "",
      routeType: route.routeType,
      currentJobIdFromUrl: route.currentJobId,
      directJobUrl: route.directJobUrl,
      directJobOpenRequired: false,
      directJobOpenIsOptional: false,
      directJobOpenReason: "",
      isDirectJobView: true,
      isCollectionOrSearchRoute: false,
      extractionMode: "linkedin_about_anchor_bounded",
      directJobLayoutMode: "direct_job_about_anchor",
      activeContainerType: selected ? (selected.aboutTheJobFound ? "direct_job_main_bounded_from_anchor" : "direct_job_main_container") : "rejected",
      rightColumnRequired: false,
      rightColumnSkippedReason: "direct_job_anchor_first",
      aboutTheJobSearchScope: selected?.aboutTheJobFound ? "about_job_bounded_parent" : (selected?.path || anchor.path || "direct-job-fast-path"),
      aboutAnchorSearchAttempted: true,
      documentContainsAboutJob: Boolean(anchor.found || selected?.aboutTheJobFound),
      aboutTheJobFound: Boolean(selected?.aboutTheJobFound),
      aboutTheJobAnchorPath: anchor.path || (selected?.aboutTheJobFound ? selected.path : ""),
      aboutTheJobAnchorPreview: anchor.found || selected?.aboutTheJobFound ? LINKEDIN_ABOUT_JOB_PHRASE : "",
      aboutTheJobAnchorBoundingBox: anchor.boundingBox || (selected?.aboutTheJobFound ? safeClientRect(selected.node) : null),
      aboutTheJobAnchorVisibility: anchor.found || selected?.aboutTheJobFound ? "visible" : "not_found",
      aboutAnchorOnlyNodeTextLength: anchor.found || selected?.aboutTheJobFound ? LINKEDIN_ABOUT_JOB_PHRASE.length : 0,
      aboutTheJobSelectedParentPath: selected?.path || "",
      aboutTheJobSelectedParentTextLength: Number(selected?.sourceTextLength || 0),
      aboutTheJobParentCandidates: candidates.slice(0, 12).map((candidate) => ({
        path: candidate.path,
        textLength: candidate.sourceTextLength,
        extractedAfterAnchorLength: candidate.description.length,
        roleSpecSignalScore: candidate.roleSpecSignalScore,
        accepted: !candidate.rejected,
        reasons: candidate.reasons,
        rejectionReasons: candidate.rejectionReasons
      })),
      aboutTheJobContainerPath: selected?.path || "",
      aboutTheJobContainerTag: String(selected?.node?.tagName || selected?.node?.nodeName || "").toLowerCase(),
      aboutTheJobContainerTextLength: Number(selected?.sourceTextLength || 0),
      extractedAboutJobLength: description.length,
      extractedAboutJobPreview: description.slice(0, 150),
      aboutJobStopBoundary: selected?.stopBoundary || "",
      activeColumnFound: Boolean(selected),
      activePanelFound: Boolean(selected),
      activeColumnReason: selected ? "direct-job-semantic-fast-path" : "direct-job-semantic-description-missing",
      activeColumnDomPathPreview: selected?.path || "",
      activeColumnTextLength: Number(selected?.sourceTextLength || 0),
      candidateContainerCount: candidates.length,
      onlyFooterCandidatesDetected: false,
      zeroSizeCandidateCount: candidates.filter((candidate) => candidate.zeroSize).length,
      jobTitle: header.jobTitle || null,
      companyName: header.companyName || null,
      location: header.location || null,
      titleFound: Boolean(header.jobTitle),
      titleSource: header.titleSource || "",
      companyFound: Boolean(header.companyName),
      companySource: header.companySource || "",
      jobDescription: description,
      selectedExtractionPath: selected ? selectedPath : "rejected",
      scanInputMode: "auto_current_job",
      publicGuestDirectJobEvidence: Boolean(selected?.publicGuestDirectJobEvidence),
      roleSpecSignalCount: roleSpecSignals.length,
      roleSpecSignalScore,
      roleSpecSignals,
      employerOverviewDetected: employerOverview.score >= 4,
      employerOverviewScore: employerOverview.score || 0,
      employerOverviewReasons: employerOverview.reasons || [],
      collapsedControlDetected: Boolean(selected?.node && findCollapsedExpansionControl(selected.node)),
      containerSelector: selected?.selector || "",
      extractionStrategy: "bounded-direct-semantic",
      primaryExtractorStatus: selected ? "accepted" : "blocked",
      primaryExtractorRejectionReason: selected ? "" : "direct-job-semantic-description-missing",
      fallbackExtractorStatus: "not_needed",
      fallbackExtractorUsed: false,
      broadDomFallbackUsed: false,
      selectedCandidateAccepted: Boolean(selected),
      selectedCandidateWhy: selected ? "accepted-direct-job-semantic-fast-path" : "direct-job-semantic-description-missing",
      directFastPathAttempted: true,
      directFastPathDurationMs: Math.max(0, Date.now() - startedAt),
      directFastPathHeadingCount: Number(anchor.headingCount || 0),
      directFastPathTextNodesScanned: Number(anchor.textNodesScanned || 0),
      directIdentityNavigationJobId: directIdentity.navigationJobId || "",
      directIdentityArtifactJobIds: directIdentity.artifactJobIds,
      directIdentityCandidateJobIds: directIdentity.candidateJobIds,
      directIdentityPriorJobId: directIdentity.priorJobId || "",
      directIdentityDescriptionFingerprint: directIdentity.descriptionFingerprint || "",
      directIdentityStalePriorDescription: Boolean(directIdentity.stalePriorDescription),
      directIdentityStalePriorHeader: Boolean(directIdentity.stalePriorHeader),
      directIdentityDescriptionSimilarity: Number(directIdentity.descriptionSimilarity || 0),
      directIdentityTransitionStable: Boolean(directIdentity.transitionStable),
      directIdentityPartialHeaderTransition: Boolean(directIdentity.partialHeaderTransition),
      directIdentityPartialHeaderConfirmed: Boolean(directIdentity.partialHeaderConfirmed)
    };
    const validation = validateLinkedInExtraction(result);
    result.confidence = validation.ok ? "high" : "low";
    result.confidenceReasons = validation.ok
      ? ["direct-job-route", selected?.aboutTheJobFound ? "bounded-about-the-job-anchor" : "identity-bound-direct-description", "title-detected", "company-detected", "description-job-signals"]
      : validation.reasons;
    result.warnings = validation.warnings;
    result.finalValidationLayer = "content";
    result.finalValidationCode = validation.ok ? "accepted" : (validation.reasons[0] || "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE");
    result.finalValidationReason = validation.ok ? "direct-job-semantic-fast-path-accepted" : validation.reasons.join(", ");
    result.actionRequiredCode = validation.ok ? "" : LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE;
    result.userActionLabel = validation.ok ? "" : "Paste job description";
    result.finalAutoScanState = validation.ok ? "extracted" : "job_description_unavailable";
    result.fallbackPrimaryAction = validation.ok ? "" : "paste_job_description";
    result.fallbackSecondaryAction = "";
    result.jobDescriptionUnavailableReason = validation.ok ? "" : result.finalValidationReason;
    result.manualPasteCtaShown = !validation.ok;
    if (validation.ok && result.selectedIdentityConfirmed) {
      rememberLinkedInDirectIdentity(result);
    }
    return result;
  }

  function findLinkedInDirectFastAboutAnchor(doc = root.document) {
    const headings = safeQueryAll(doc, "h1, h2, h3, h4, [role='heading']").slice(0, LINKEDIN_DIRECT_FAST_MAX_HEADINGS);
    for (const node of headings) {
      const text = cleanText(node?.textContent || node?.innerText || "").replace(/\s+/g, " ");
      if (!LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(text) || isHidden(node)) continue;
      const rect = safeClientRect(node);
      if (rect && Number(rect.width || 0) <= 0 && Number(rect.height || 0) <= 0) continue;
      return {
        found: true,
        node,
        path: describeLinkedInNodePath(node, "direct-fast-about-anchor"),
        boundingBox: rect,
        visibility: "visible",
        headingCount: headings.length,
        textNodesScanned: 0
      };
    }
    const searchRoot = doc?.body || doc?.documentElement || null;
    let textNodesScanned = 0;
    try {
      const walker = doc?.createTreeWalker?.(searchRoot, 4);
      let textNode = walker?.nextNode?.() || null;
      while (textNode && textNodesScanned < LINKEDIN_DIRECT_FAST_MAX_TEXT_NODES) {
        textNodesScanned += 1;
        const text = cleanText(textNode?.nodeValue || textNode?.textContent || "").replace(/\s+/g, " ");
        if (LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(text)) {
          const node = linkedInNearestElement(textNode?.parentElement || textNode?.parentNode || textNode);
          if (node && !isHidden(node)) {
            const rect = safeClientRect(node);
            if (!rect || Number(rect.width || 0) > 0 || Number(rect.height || 0) > 0) {
              return {
                found: true,
                node,
                path: describeLinkedInNodePath(node, "direct-fast-about-text"),
                boundingBox: rect,
                visibility: "visible",
                headingCount: headings.length,
                textNodesScanned
              };
            }
          }
        }
        textNode = walker?.nextNode?.() || null;
      }
    } catch {
      // Known direct description selectors still provide a bounded fallback.
    }
    return {
      found: false,
      node: null,
      path: "",
      boundingBox: null,
      visibility: "not_found",
      headingCount: headings.length,
      textNodesScanned
    };
  }

  function collectLinkedInDirectFastDescriptionCandidates(doc = root.document, anchor = {}, route = {}) {
    const selectors = [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".jobs-description",
      ".show-more-less-html__markup",
      ".description__text.description__text--rich",
      "section.description .description__text"
    ];
    const sources = [];
    const seen = new Set();
    const add = (node, selector, depth = 0) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      sources.push({ node, selector, depth });
    };
    selectors.forEach((selector) => safeQueryAll(doc, selector).slice(0, 20).forEach((node) => add(node, selector)));
    let current = anchor.node || null;
    let depth = 0;
    while (current && depth <= 8) {
      add(current, "about-anchor-ancestor", depth);
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return sources.map((source) => scoreLinkedInDirectFastDescriptionCandidate(source, anchor, route));
  }

  function scoreLinkedInDirectFastDescriptionCandidate(source = {}, anchor = {}, route = {}) {
    const node = source.node;
    const zeroSize = hasZeroSizeClientRect(node);
    const identity = cleanText(`${source.selector || ""} ${classAndIdText(node)}`);
    const sourceText = limitText(cleanText(node?.innerText || node?.textContent || ""), MAX_DESCRIPTION_CHARS);
    const aboutPrepared = trimLinkedInAboutTheJobDescriptionText(sourceText, {});
    const aboutTheJobFound = Boolean(aboutPrepared.aboutSectionFound || (anchor.found && nodeContains(node, anchor.node)));
    const publicGuestDirectJobEvidence = /show-more-less-html|description__text/i.test(identity);
    const description = cleanJobText(aboutPrepared.text || ((LINKEDIN_DETAIL_SELECTOR_PATTERN.test(identity) || publicGuestDirectJobEvidence) ? sourceText : ""));
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(description);
    const rejectionReasons = [];
    const reasons = [];
    let score = 0;
    const hidden = publicGuestDirectJobEvidence ? !isVisiblyRenderedPublicGuestNode(node) : isHidden(node);
    if (zeroSize || hidden) rejectionReasons.push("hidden-or-zero-size-direct-description");
    if (/\b(?:msg-overlay|messaging|recruiter|profile-card|jobs-search-results|job-card-container|footer|navigation)\b/i.test(identity)) {
      rejectionReasons.push("sensitive-or-list-container");
    }
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(description) || looksLikeLinkedInLeftListText(description)) {
      rejectionReasons.push("recommended-or-list-contamination");
    }
    if (description.length < (publicGuestDirectJobEvidence ? LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS : LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS)) {
      rejectionReasons.push("description-below-backend-minimum");
    }
    if (roleSpecSignalScore < 3 && !publicGuestDirectJobEvidence) rejectionReasons.push("weak-role-spec-evidence");
    if (aboutTheJobFound) {
      score += 150;
      reasons.push("bounded-about-the-job-anchor");
    }
    if (LINKEDIN_DETAIL_SELECTOR_PATTERN.test(identity) || /show-more-less-html/i.test(identity)) {
      score += 80;
      reasons.push("known-direct-description-container");
    }
    score += Math.min(80, roleSpecSignalScore * 8);
    score += Math.min(60, description.length / 100);
    score -= Math.max(0, Number(source.depth || 0) - 4) * 8;
    return {
      ...source,
      path: describeLinkedInNodePath(node, source.selector || "direct-fast-description"),
      description,
      sourceTextLength: sourceText.length,
      roleSpecSignalScore,
      aboutTheJobFound,
      stopBoundary: aboutPrepared.stopBoundary || "",
      publicGuestDirectJobEvidence,
      zeroSize,
      score,
      rejected: rejectionReasons.length > 0,
      reasons,
      rejectionReasons
    };
  }

  function extractLinkedInDirectFastHeader(doc = root.document) {
    const title = firstLinkedInDirectFastText(doc, [
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title h1",
      ".jobs-unified-top-card__job-title",
      ".jobs-details-top-card__job-title",
      ".top-card-layout__title",
      ".topcard__title",
      "main h1",
      "h1"
    ], (value) => value.split(/\n+/).map(cleanText).filter(Boolean).length === 1 && Boolean(usefulJobTitle(value)) && !isLinkedInAboutTheJobAnchorText(value));
    const company = firstLinkedInDirectFastText(doc, [
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__company-name",
      ".jobs-details-top-card__company-url",
      ".topcard__org-name-link",
      "a[href*='/company/']"
    ], (value) => value.split(/\n+/).map(cleanText).filter(Boolean).length === 1 && Boolean(usefulCompanyName(value)));
    const location = firstLinkedInDirectFastText(doc, [
      ".job-details-jobs-unified-top-card__primary-description-container",
      ".jobs-unified-top-card__bullet",
      ".topcard__flavor-row .topcard__flavor--bullet",
      ".topcard__flavor--bullet",
      "[data-testid*='location' i]",
      "[class*='location' i]"
    ], (value) => value.split(/\n+/).map(cleanText).filter(Boolean).length === 1 && Boolean(cleanLocation(value)) && value.split(/\s+/).length <= 24);
    const headerNode = [
      ".job-details-jobs-unified-top-card",
      ".jobs-unified-top-card",
      ".top-card-layout__card",
      "main header"
    ].map((selector) => safeQuery(doc, selector)).find(Boolean) || null;
    const fallback = extractLinkedInHeaderFieldsFromText(limitText(cleanText(headerNode?.textContent || headerNode?.innerText || ""), 1400));
    return {
      jobTitle: usefulJobTitle([title.text, fallback.jobTitle]) || "",
      companyName: usefulCompanyName([company.text, fallback.companyName]) || "",
      location: cleanLocation(location.text || fallback.location || ""),
      titleSource: title.selector || (fallback.jobTitle ? "direct-job-header-text" : ""),
      companySource: company.selector || (fallback.companyName ? "direct-job-header-text" : "")
    };
  }

  function firstLinkedInDirectFastText(doc, selectors = [], predicate = () => true) {
    for (const selector of selectors) {
      for (const node of safeQueryAll(doc, selector).slice(0, 12)) {
        if (!node || isHidden(node)) continue;
        const text = limitText(cleanText(node?.textContent || node?.innerText || ""), 500);
        if (text && predicate(text, node)) return { text, node, selector };
      }
    }
    return { text: "", node: null, selector: "" };
  }

  function extractLinkedInActiveJobPosting(doc = root.document, url = currentUrl()) {
	    const directFastPath = extractLinkedInDirectJobFastPath(doc, url);
	    if (directFastPath) return directFastPath;
    const containerResult = findLinkedInJobPostingContainer(doc, url);
    const container = containerResult.container || null;
    const route = resolveLinkedInJobRoute(url);
    const routeType = route.routeType;
    const currentJobId = route.currentJobId;
    const directJobLayoutMode = linkedInLayoutMode(route);
    const rightColumnRequired = linkedInRightColumnRequired(route);
    const rightColumnSkippedReason = linkedInRightColumnSkippedReason(route);
    const baseDebug = {
      scanInputMode: "auto_current_job",
      routeType,
      currentJobIdFromUrl: currentJobId,
      directJobUrl: route.directJobUrl,
      directJobOpenRequired: false,
      directJobOpenIsOptional: false,
      directJobOpenReason: "",
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      extractionMode: linkedInExtractionMode(route),
      directJobLayoutMode,
      activeContainerType: containerResult.activeContainerType || "rejected",
      rightColumnRequired,
      rightColumnSkippedReason,
      aboutTheJobSearchScope: containerResult.aboutTheJobSearchScope || containerResult.path || containerResult.selector || "",
      aboutAnchorSearchAttempted: Boolean(containerResult.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(containerResult.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(containerResult.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(containerResult.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(containerResult.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: containerResult.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: containerResult.rejectedAboutJobAnchors || [],
      anchorSearchRoot: containerResult.anchorSearchRoot || "",
      anchorSearchMethod: containerResult.anchorSearchMethod || "",
      textNodesScannedCount: Number(containerResult.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(containerResult.textNodesVisibleCount || 0),
      elementFromPointSamples: containerResult.elementFromPointSamples || [],
      viewportRightPanelProbe: containerResult.viewportRightPanelProbe || {},
      onlyFooterCandidatesDetected: Boolean(containerResult.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(containerResult.zeroSizeCandidateCount || 0),
      actionRequiredCode: "",
      userActionLabel: "",
      activeColumnFound: Boolean(container),
      activePanelFound: Boolean(container),
      activeColumnReason: (containerResult.reasons || []).join(", "),
      activeColumnDomPathPreview: containerResult.path || containerResult.selector || "",
      activeColumnTextLength: Number(containerResult.textLength || containerResult.selectedCandidate?.textLength || 0),
      aboutTheJobFound: Boolean(containerResult.aboutTheJobFound),
      aboutTheJobAnchorPath: containerResult.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: containerResult.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: containerResult.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: containerResult.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(containerResult.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: containerResult.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(containerResult.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: containerResult.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: containerResult.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: containerResult.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(containerResult.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: 0,
      extractedAboutJobPreview: "",
      aboutJobStopBoundary: "",
      titleFound: false,
      titleSource: "",
      companyFound: false,
      companySource: "",
      roleSpecSignalScore: 0,
      roleSpecSignals: [],
      employerOverviewScore: 0,
      selectedExtractionPath: "rejected",
      broadDomFallbackUsed: false,
      finalValidationLayer: "content",
	      finalValidationCode: "ACTIVE_LINKEDIN_PANEL_NOT_FOUND",
	      finalValidationReason: [...new Set([...(containerResult.reasons || []), ...(containerResult.rejectionReasons || [])])].join(", "),
	      documentContainsAboutJob: Boolean(containerResult.aboutTheJobFound || Number(containerResult.visibleTextNodeAboutJobCount || 0) > 0 || Number(containerResult.viewportProbeAboutJobCount || 0) > 0 || linkedInAboutJobExistsInDocument(doc)),
	      candidateContainerCount: Number(containerResult.candidateContainerCount || 0),
	      initialCandidateCount: 0,
	      initialOnlyFooterCandidatesDetected: false,
	      initialDocumentContainsAboutJob: false,
	      readinessWaitAttempted: false,
	      readinessWaitReason: "",
	      readinessWaitMaxMs: 0,
	      readinessWaitElapsedMs: 0,
	      readinessRetryCount: 0,
	      readinessResolved: false,
	      readinessResolvedReason: "",
	      postWaitDocumentContainsAboutJob: false,
	      postWaitCandidateCount: 0,
      postWaitOnlyFooterCandidatesDetected: false,
      postWaitActivePanelFound: false,
      postWaitAboutTheJobFound: false,
      postWaitCandidateClassifications: [],
      finalFailureAfterReadiness: false,
      finalAutoScanState: "waiting_for_linkedin_dom",
      fallbackPrimaryAction: "paste_job_description",
      fallbackSecondaryAction: route.directJobUrl && !route.isDirectJobView ? "open_full_job_page" : "",
      jobDescriptionUnavailableReason: "",
      clipboardPasteAvailable: false,
      manualPasteCtaShown: true,
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
    const missingContainerFallback = {
      provider: "linkedin",
      sourceUrl: url,
      providerJobId: currentJobId || "",
      selectedIdentityConfirmed: false,
      selectedIdentitySignalCount: [currentJobId, containerResult.activeDomJobId].filter(Boolean).length,
      selectedIdentityConflict: Boolean(containerResult.activeJobIdMismatch),
      selectedIdentityConflictReason: containerResult.activeJobIdMismatch ? "active-job-id-mismatch" : "",
      jobTitle: null,
      companyName: null,
      location: null,
      jobDescription: "",
      confidence: "low",
      confidenceReasons: containerResult.reasons || ["active-detail-container-missing"],
      warnings: [...new Set(["linkedin-active-detail-container-missing", "about-the-job-anchor-missing", ...(containerResult.rejectionReasons || [])])],
      collapsedControlDetected: Boolean(containerResult.collapsedControlDetected),
      containerSelector: containerResult.selector || "",
      extractionStrategy: "linkedin-about-the-job-anchor",
      selectedExtractionPath: "rejected",
      broadDomFallbackUsed: false,
      primaryExtractorStatus: "rejected",
      primaryExtractorRejectionReason: [...new Set([...(containerResult.reasons || []), ...(containerResult.rejectionReasons || [])])].join(", "),
      fallbackExtractorStatus: "rejected",
      fallbackExtractorUsed: false,
      rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
      topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
      topCandidatePreviews: containerResult.topCandidatePreviews || [],
      topCandidateScores: containerResult.topCandidateScores || [],
      topCandidateTypes: containerResult.topCandidateTypes || [],
      selectedCandidatePositiveReasons: containerResult.selectedCandidate?.positiveReasons || [],
      selectedCandidateNegativeReasons: [],
      selectedCandidateRejectionReasons: containerResult.selectedCandidate?.rejectionReasons || [],
      fallbackWeakRoleSpecSignalsDetected: (containerResult.rejectionReasons || []).includes("weak-job-signals-employer-overview") || (containerResult.rejectionReasons || []).includes("weak-job-signals-company-culture"),
      employerOverviewDetected: (containerResult.rejectionReasons || []).includes("employer-overview-not-job-description"),
      employerOverviewReasons: (containerResult.rejectionReasons || []).includes("employer-overview-not-job-description") ? ["employer-overview-not-job-description"] : [],
      roleSpecSignalCount: 0,
      roleSpecSignals: [],
      selectedCandidateAccepted: false,
      ...baseDebug
    };
    if (shouldRequireLinkedInDirectJobOpen(route, containerResult, null)) {
      const directRequired = buildLinkedInDirectJobRequiredResult({
        url,
        route,
        containerResult,
        reason: directJobOpenReason(containerResult, null)
      });
      debugScanner("linkedin-direct-job-open-optional", {
        provider: "linkedin",
        strategy: "linkedin-about-anchor-bounded",
        routeType,
        urlPath: urlPathFromUrl(url),
        currentJobId,
        currentJobIdFromUrl: currentJobId,
        activeDomJobId: containerResult.activeDomJobId || "",
        activeJobIdFromDom: containerResult.activeDomJobId || "",
        activeJobIdMismatch: Boolean(containerResult.activeJobIdMismatch),
        ...directRequired,
        selector: containerResult.path || containerResult.selector || "",
        candidateSourceType: containerResult.candidateSourceType || "",
        candidateScore: Math.round(containerResult.score || 0),
        rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
        topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
        topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
        topCandidatePreviews: containerResult.topCandidatePreviews || [],
        topCandidateScores: containerResult.topCandidateScores || [],
        topCandidateTypes: containerResult.topCandidateTypes || [],
        candidates: containerResult.debugCandidates || []
      });
      return directRequired;
    }
    if (!container) {
      debugScanner("linkedin-extraction-missing", {
        provider: "linkedin",
        strategy: "linkedin-about-anchor-bounded",
        routeType,
        urlPath: urlPathFromUrl(url),
        currentJobId,
        currentJobIdFromUrl: currentJobId,
        directJobUrl: route.directJobUrl,
        directJobOpenRequired: false,
        directJobOpenReason: "",
        isDirectJobView: route.isDirectJobView,
        isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
        onlyFooterCandidatesDetected: Boolean(containerResult.onlyFooterCandidatesDetected),
        zeroSizeCandidateCount: Number(containerResult.zeroSizeCandidateCount || 0),
        activeDomJobId: containerResult.activeDomJobId || "",
        activeJobIdFromDom: containerResult.activeDomJobId || "",
        activeJobIdMismatch: Boolean(containerResult.activeJobIdMismatch),
        ...baseDebug,
        rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
        topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
        topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
        topCandidatePreviews: containerResult.topCandidatePreviews || [],
        topCandidateScores: containerResult.topCandidateScores || [],
        topCandidateTypes: containerResult.topCandidateTypes || [],
        aboutJobFound: false,
        aboutTheJobFound: false,
        selector: containerResult.path || containerResult.selector || "",
        activePanelDomPathPreview: containerResult.path || containerResult.selector || "",
        candidateSourceType: containerResult.candidateSourceType || "",
        candidateScore: Math.round(containerResult.score || 0),
        confidence: "low",
        reasons: containerResult.reasons || [],
        warnings: containerResult.rejectionReasons || [],
        finalFailureLayer: "content",
        finalFailureCode: "ACTIVE_LINKEDIN_PANEL_NOT_FOUND",
        finalFailureReason: [...new Set([...(containerResult.reasons || []), ...(containerResult.rejectionReasons || [])])].join(", "),
        candidates: containerResult.debugCandidates || []
      });
      return missingContainerFallback;
    }

    const extractedFromContainer = extractLinkedInJobFromContainer(container, url);
    const extractedForValidation = {
      ...extractedFromContainer,
      activeContainerType: containerResult.activeContainerType || "",
      publicGuestDirectJobEvidence: containerResult.publicGuestDirectJobEvidence === true,
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      currentJobIdFromUrl: currentJobId,
      activeDomJobId: containerResult.activeDomJobId || "",
      directJobUrl: route.directJobUrl
    };
    if (shouldRequireLinkedInDirectJobOpen(route, containerResult, extractedForValidation)) {
      const directRequired = buildLinkedInDirectJobRequiredResult({
        url,
        route,
        containerResult,
        extracted: extractedForValidation,
        reason: directJobOpenReason(containerResult, extractedForValidation)
      });
      debugScanner("linkedin-direct-job-open-optional", {
        provider: "linkedin",
        strategy: "linkedin-about-the-job-anchor",
        routeType,
        urlPath: urlPathFromUrl(url),
        currentJobId,
        currentJobIdFromUrl: currentJobId,
        activeDomJobId: containerResult.activeDomJobId || "",
        activeJobIdFromDom: containerResult.activeDomJobId || "",
        activeJobIdMismatch: Boolean(containerResult.activeJobIdMismatch),
        ...directRequired,
        selector: containerResult.path || containerResult.selector || "",
        candidateSourceType: containerResult.candidateSourceType || "",
        candidateScore: Math.round(containerResult.score || 0),
        rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
        topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
        topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
        topCandidatePreviews: containerResult.topCandidatePreviews || [],
        topCandidateScores: containerResult.topCandidateScores || [],
        topCandidateTypes: containerResult.topCandidateTypes || [],
        candidates: containerResult.debugCandidates || []
      });
      return directRequired;
    }
    const validation = validateLinkedInExtraction(extractedForValidation);
    const scored = scoreLinkedInExtractionConfidence({
      containerFound: true,
      selector: containerResult.selector,
      score: containerResult.score,
      jobTitle: extractedForValidation.jobTitle,
      companyName: extractedForValidation.companyName,
      location: extractedForValidation.location,
      jobDescription: extractedForValidation.jobDescription,
      aboutSectionFound: extractedForValidation.aboutSectionFound,
      collapsedControlDetected: extractedForValidation.collapsedControlDetected,
      contaminated: !validation.ok,
      contaminationReasons: validation.reasons
    });
    const broadDomFallbackUsed = false;
    const selectedPath = validation.ok && scored.confidence !== "low"
      ? linkedInSelectedExtractionPathForContainer(containerResult, route)
      : "rejected";
    const rejectionReason = validation.ok
      ? (scored.confidence === "low" ? scored.confidenceReasons.join(", ") : "")
      : validation.reasons.join(", ");
    const selectedExtraction = {
      ...extractedForValidation,
      confidence: scored.confidence,
      confidenceReasons: [...new Set([...(containerResult.reasons || []), ...scored.confidenceReasons])],
      warnings: [...new Set([...scored.warnings, ...validation.warnings])],
      extractionStrategy: "linkedin-about-anchor-bounded",
      extractionMode: linkedInExtractionMode(route),
      selectedExtractionPath: selectedPath,
      broadDomFallbackUsed,
      fallbackExtractorStatus: "disabled",
      fallbackExtractorUsed: false,
      fallbackSourceType: "",
      fallbackPositiveReasons: [],
      fallbackNegativeReasons: [],
      fallbackContaminationReasons: [],
      fallbackWeakRoleSpecSignalsDetected: !validation.ok && validation.reasons.includes("weak-role-spec-evidence"),
      employerOverviewDetected: Boolean(extractedFromContainer.employerOverviewDetected),
      employerOverviewScore: Number(extractedFromContainer.employerOverviewScore || 0),
      employerOverviewReasons: extractedFromContainer.employerOverviewReasons || [],
      roleSpecSignalCount: Number(extractedFromContainer.roleSpecSignalCount || 0),
      roleSpecSignalScore: Number(extractedFromContainer.roleSpecSignalScore || 0),
      roleSpecSignals: extractedFromContainer.roleSpecSignals || [],
      structuralJobBodyScore: extractedFromContainer.structuralJobBodyScore || 0,
      structuralJobBodyReasons: extractedFromContainer.structuralJobBodyReasons || [],
      activePanelProximityScore: extractedFromContainer.activePanelProximityScore || 0,
      weakIdentityPenalty: 0,
      moduleClassification: extractedFromContainer.moduleClassification || "",
      moduleContaminationScore: extractedFromContainer.moduleContaminationScore || 0,
      candidateAcceptanceGates: extractedFromContainer.candidateAcceptanceGates || [],
      failedAcceptanceGates: validation.reasons || [],
      selectedCandidateAccepted: selectedPath !== "rejected",
      selectedCandidateWhy: isLinkedInAcceptedAboutJobPath(selectedPath) ? linkedInSelectedCandidateWhy(selectedPath) : `rejected-${rejectionReason || "about-anchor-validation"}`,
      fallbackTextLength: 0,
      fallbackPreview: "",
      fallbackConfidenceScore: 0,
      primaryExtractorStatus: validation.ok && scored.confidence !== "low" ? "accepted" : "rejected",
      primaryExtractorRejectionReason: rejectionReason,
      scanInputMode: "auto_current_job",
      routeType,
      currentJobIdFromUrl: currentJobId,
      directJobUrl: route.directJobUrl,
      directJobOpenRequired: false,
      directJobOpenIsOptional: false,
      directJobOpenReason: "",
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      extractionMode: linkedInExtractionMode(route),
      directJobLayoutMode,
      activeContainerType: containerResult.activeContainerType || "rejected",
      rightColumnRequired,
      rightColumnSkippedReason,
      aboutTheJobSearchScope: containerResult.aboutTheJobSearchScope || containerResult.path || containerResult.selector || "",
      aboutAnchorSearchAttempted: Boolean(containerResult.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(containerResult.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(containerResult.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(containerResult.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(containerResult.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: containerResult.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: containerResult.rejectedAboutJobAnchors || [],
      anchorSearchRoot: containerResult.anchorSearchRoot || "",
      anchorSearchMethod: containerResult.anchorSearchMethod || "",
      textNodesScannedCount: Number(containerResult.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(containerResult.textNodesVisibleCount || 0),
      elementFromPointSamples: containerResult.elementFromPointSamples || [],
      viewportRightPanelProbe: containerResult.viewportRightPanelProbe || {},
      aboutTheJobAnchorBoundingBox: extractedFromContainer.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extractedFromContainer.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(extractedFromContainer.aboutAnchorOnlyNodeTextLength || containerResult.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: extractedFromContainer.aboutTheJobSelectedParentPath || containerResult.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(extractedFromContainer.aboutTheJobSelectedParentTextLength || containerResult.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: extractedFromContainer.aboutTheJobParentCandidates || containerResult.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: extractedFromContainer.aboutTheJobContainerPath || containerResult.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extractedFromContainer.aboutTheJobContainerTag || containerResult.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extractedFromContainer.aboutTheJobContainerTextLength || containerResult.aboutTheJobContainerTextLength || 0),
      onlyFooterCandidatesDetected: Boolean(containerResult.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(containerResult.zeroSizeCandidateCount || 0),
      actionRequiredCode: "",
      userActionLabel: "",
	      activeColumnFound: true,
	      activePanelFound: true,
	      activeColumnReason: (containerResult.reasons || []).join(", "),
	      activeColumnDomPathPreview: containerResult.path || containerResult.selector || "",
	      activeColumnTextLength: Number(containerResult.textLength || containerResult.selectedCandidate?.textLength || 0),
	      documentContainsAboutJob: Boolean(containerResult.aboutTheJobFound || Number(containerResult.visibleTextNodeAboutJobCount || 0) > 0 || Number(containerResult.viewportProbeAboutJobCount || 0) > 0 || linkedInAboutJobExistsInDocument(doc)),
	      candidateContainerCount: Number(containerResult.candidateContainerCount || 0),
	      finalValidationLayer: "content",
      finalValidationCode: selectedPath === "rejected" ? (validation.ok ? "LOW_CONFIDENCE_EXTRACTION" : "LINKEDIN_ABOUT_JOB_VALIDATION_FAILED") : "accepted",
      finalValidationReason: selectedPath === "rejected" ? rejectionReason : "",
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
    debugScanner("linkedin-extraction", {
      provider: "linkedin",
      strategy: "linkedin-about-the-job-anchor",
      selector: containerResult.path || containerResult.selector || "",
      activePanelDomPathPreview: containerResult.path || containerResult.selector || "",
      candidateSourceType: containerResult.candidateSourceType || "",
      candidateScore: Math.round(containerResult.score || 0),
      routeType,
      urlPath: urlPathFromUrl(url),
      currentJobId,
      currentJobIdFromUrl: currentJobId,
      directJobUrl: route.directJobUrl,
      directJobOpenRequired: false,
      directJobOpenIsOptional: false,
      directJobOpenReason: "",
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      extractionMode: linkedInExtractionMode(route),
      directJobLayoutMode,
      activeContainerType: containerResult.activeContainerType || "rejected",
      rightColumnRequired,
      rightColumnSkippedReason,
      aboutTheJobSearchScope: containerResult.aboutTheJobSearchScope || containerResult.path || containerResult.selector || "",
      aboutAnchorSearchAttempted: Boolean(containerResult.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(containerResult.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(containerResult.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(containerResult.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(containerResult.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: containerResult.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: containerResult.rejectedAboutJobAnchors || [],
      anchorSearchRoot: containerResult.anchorSearchRoot || "",
      anchorSearchMethod: containerResult.anchorSearchMethod || "",
      textNodesScannedCount: Number(containerResult.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(containerResult.textNodesVisibleCount || 0),
      elementFromPointSamples: containerResult.elementFromPointSamples || [],
      viewportRightPanelProbe: containerResult.viewportRightPanelProbe || {},
      onlyFooterCandidatesDetected: Boolean(containerResult.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(containerResult.zeroSizeCandidateCount || 0),
      actionRequiredCode: "",
      userActionLabel: "",
      activeDomJobId: containerResult.activeDomJobId || "",
      activeJobIdFromDom: containerResult.activeDomJobId || "",
      activeJobIdMismatch: Boolean(containerResult.activeJobIdMismatch),
      scanInputMode: "auto_current_job",
      activeColumnFound: true,
      activeColumnReason: selectedExtraction.activeColumnReason,
      activeColumnDomPathPreview: selectedExtraction.activeColumnDomPathPreview,
      activeColumnTextLength: selectedExtraction.activeColumnTextLength,
      aboutTheJobFound: Boolean(extractedFromContainer.aboutTheJobFound),
      aboutTheJobAnchorPath: extractedFromContainer.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: extractedFromContainer.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: extractedFromContainer.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extractedFromContainer.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(extractedFromContainer.aboutAnchorOnlyNodeTextLength || containerResult.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: extractedFromContainer.aboutTheJobSelectedParentPath || containerResult.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(extractedFromContainer.aboutTheJobSelectedParentTextLength || containerResult.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: extractedFromContainer.aboutTheJobParentCandidates || containerResult.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: extractedFromContainer.aboutTheJobContainerPath || containerResult.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extractedFromContainer.aboutTheJobContainerTag || containerResult.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extractedFromContainer.aboutTheJobContainerTextLength || containerResult.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: Number(extractedFromContainer.extractedAboutJobLength || 0),
      extractedAboutJobPreview: extractedFromContainer.extractedAboutJobPreview || "",
      aboutJobStopBoundary: extractedFromContainer.aboutJobStopBoundary || "",
      titleFound: Boolean(extractedFromContainer.jobTitle),
      titleSource: extractedFromContainer.titleSource || "",
      companyFound: Boolean(extractedFromContainer.companyName),
      companySource: extractedFromContainer.companySource || "",
      roleSpecSignalScore: Number(extractedFromContainer.roleSpecSignalScore || 0),
      roleSpecSignals: extractedFromContainer.roleSpecSignals || [],
      employerOverviewScore: Number(extractedFromContainer.employerOverviewScore || 0),
      finalValidationLayer: selectedExtraction.finalValidationLayer,
      finalValidationCode: selectedExtraction.finalValidationCode,
      finalValidationReason: selectedExtraction.finalValidationReason,
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0,
      rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
      topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
      titlePresent: Boolean(extractedFromContainer.jobTitle),
      companyPresent: Boolean(extractedFromContainer.companyName),
      locationPresent: Boolean(extractedFromContainer.location),
      descriptionLength: extractedFromContainer.jobDescription.length,
      descriptionPreview: extractedFromContainer.jobDescription.slice(0, 150),
      descriptionSourceSelector: extractedFromContainer.descriptionSourceSelector || "",
      descriptionSourcePath: extractedFromContainer.descriptionSourcePath || "",
      descriptionSourceCategory: extractedFromContainer.descriptionSourceCategory || "",
      descriptionRawLength: extractedFromContainer.descriptionRawLength || 0,
      descriptionCleanedLength: extractedFromContainer.descriptionCleanedLength || 0,
      descriptionPositiveScore: extractedFromContainer.descriptionPositiveScore || 0,
      descriptionPositiveReasons: extractedFromContainer.descriptionPositiveReasons || [],
      descriptionRejectionReasons: extractedFromContainer.descriptionRejectionReasons || [],
      descriptionCandidateCount: extractedFromContainer.descriptionCandidateCount || 0,
      descriptionCandidateTextLengths: extractedFromContainer.descriptionCandidateTextLengths || [],
      primaryExtractorStatus: validation.ok && scored.confidence !== "low" ? "accepted" : "rejected",
      primaryExtractorRejectionReason: validation.ok ? (scored.confidence === "low" ? scored.confidenceReasons.join(", ") : "") : validation.reasons.join(", "),
      fallbackExtractorStatus: "disabled",
      fallbackExtractorUsed: false,
      broadDomFallbackUsed,
      fallbackSourceType: "",
      fallbackTextLength: 0,
      fallbackPreview: "",
      fallbackPositiveReasons: [],
      fallbackNegativeReasons: [],
      fallbackContaminationReasons: [],
      fallbackWeakRoleSpecSignalsDetected: selectedExtraction.fallbackWeakRoleSpecSignalsDetected,
      employerOverviewDetected: selectedExtraction.employerOverviewDetected,
      employerOverviewScore: selectedExtraction.employerOverviewScore,
      employerOverviewReasons: selectedExtraction.employerOverviewReasons,
      roleSpecSignalCount: selectedExtraction.roleSpecSignalCount,
      roleSpecSignalScore: selectedExtraction.roleSpecSignalScore,
      roleSpecSignals: selectedExtraction.roleSpecSignals,
      structuralJobBodyScore: selectedExtraction.structuralJobBodyScore,
      structuralJobBodyReasons: selectedExtraction.structuralJobBodyReasons,
      activePanelProximityScore: selectedExtraction.activePanelProximityScore,
      weakIdentityPenalty: selectedExtraction.weakIdentityPenalty,
      moduleClassification: selectedExtraction.moduleClassification,
      moduleContaminationScore: selectedExtraction.moduleContaminationScore,
      candidateAcceptanceGates: selectedExtraction.candidateAcceptanceGates,
      failedAcceptanceGates: selectedExtraction.failedAcceptanceGates,
      selectedCandidateWhy: selectedExtraction.selectedCandidateWhy,
      selectedCandidateAccepted: selectedPath !== "rejected",
      topCandidatePreviews: containerResult.topCandidatePreviews || [],
      topCandidateScores: containerResult.topCandidateScores || [],
      topCandidateTypes: containerResult.topCandidateTypes || [],
      selectedCandidatePositiveReasons: containerResult.selectedCandidate?.positiveReasons || [],
      selectedCandidateNegativeReasons: selectedPath === "rejected" ? validation.reasons || [] : [],
      selectedCandidateRejectionReasons: containerResult.selectedCandidate?.rejectionReasons || validation.reasons || [],
      selectedExtractionPath: selectedPath,
      finalFailureLayer: selectedPath === "rejected" ? "content" : "",
      finalFailureCode: selectedPath === "rejected"
        ? (validation.ok ? "LOW_CONFIDENCE_EXTRACTION" : "LINKEDIN_ABOUT_JOB_VALIDATION_FAILED")
        : "",
      finalFailureReason: selectedPath === "rejected"
        ? rejectionReason
        : "",
      confidence: selectedExtraction.confidence,
      reasons: selectedExtraction.confidenceReasons,
      warnings: [...new Set([...(containerResult.rejectionReasons || []), ...selectedExtraction.warnings])],
      contaminated: selectedPath === "rejected" && !validation.ok,
      linkedInExtractionRejectedReason: selectedPath === "rejected" ? linkedInRejectedReasonFromReasons(validation.reasons, validation.warnings) : "",
      contaminationScore: validation.contaminationScore || 0,
      candidates: containerResult.debugCandidates || []
    });

    return buildScanPayloadFromSelectedContainer({
      ...selectedExtraction,
      providerJobId: currentJobId || "",
      activeDomJobId: containerResult.activeDomJobId || "",
      activeJobIdMismatch: Boolean(containerResult.activeJobIdMismatch),
      selectedIdentityConfirmed: Boolean(currentJobId && !containerResult.activeJobIdMismatch),
      selectedIdentitySignalCount: [currentJobId, containerResult.activeDomJobId, selectedExtraction.jobTitle, selectedExtraction.companyName].filter(Boolean).length,
      selectedIdentityConflict: Boolean(containerResult.activeJobIdMismatch),
      selectedIdentityConflictReason: containerResult.activeJobIdMismatch ? "active-job-id-mismatch" : "",
      containerSelector: containerResult.path || containerResult.selector || "",
      extractionStrategy: selectedExtraction.extractionStrategy,
      rejectedCandidateCount: containerResult.rejectedCandidateCount || 0,
      topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
      topCandidatePreviews: containerResult.topCandidatePreviews || [],
      topCandidateScores: containerResult.topCandidateScores || [],
      topCandidateTypes: containerResult.topCandidateTypes || [],
      selectedCandidatePositiveReasons: containerResult.selectedCandidate?.positiveReasons || [],
      selectedCandidateNegativeReasons: selectedPath === "rejected" ? validation.reasons || [] : [],
      selectedCandidateRejectionReasons: containerResult.selectedCandidate?.rejectionReasons || validation.reasons || [],
      broadDomFallbackUsed
    });
  }

  function shouldRequireLinkedInDirectJobOpen(route = {}, containerResult = {}, extracted = null) {
    if (!route.currentJobId || !route.isCollectionOrSearchRoute || route.isDirectJobView) return false;
    if (!containerResult?.container) return true;
    if (extracted &&
      extracted.aboutTheJobFound !== true &&
      extracted.aboutSectionFound !== true &&
      !isStrongLinkedInActiveDetailBody(extracted, cleanText(extracted.jobDescription || ""), Number(extracted.roleSpecSignalScore || 0))) return true;
    return false;
  }

  function directJobOpenReason(containerResult = {}, extracted = null) {
    const reasons = [
      ...(containerResult.reasons || []),
      ...(containerResult.rejectionReasons || [])
    ];
    if (!containerResult?.container) reasons.push("active-detail-container-missing");
    if (containerResult.onlyFooterCandidatesDetected) reasons.push("only-footer-candidates-detected");
    if (Number(containerResult.zeroSizeCandidateCount || 0) > 0) reasons.push("zero-size-candidates-ignored");
    if (extracted && extracted.aboutTheJobFound !== true && extracted.aboutSectionFound !== true) reasons.push("about-the-job-anchor-missing");
    return [...new Set(reasons.filter(Boolean))].join(", ") || "active-detail-container-or-about-anchor-missing";
  }

  function buildLinkedInDirectJobRequiredResult({ url = currentUrl(), route = {}, containerResult = {}, extracted = null, reason = "" } = {}) {
    const selectedText = cleanText(extracted?.jobDescription || "");
    const activePanelFound = Boolean(containerResult?.container);
    const aboutFound = Boolean(extracted?.aboutTheJobFound || extracted?.aboutSectionFound);
    const finalReason = reason || directJobOpenReason(containerResult, extracted);
    const onlyFooterCandidatesDetected = Boolean(
      containerResult.onlyFooterCandidatesDetected ||
      LINKEDIN_FOOTER_CHROME_PATTERN.test(cleanText(containerResult.topRejectedCandidatePreview || containerResult.selectedCandidate?.preview || ""))
    );
    return {
      provider: "linkedin",
      sourceUrl: url,
      providerJobId: route.currentJobId || "",
      selectedIdentityConfirmed: false,
      selectedIdentitySignalCount: [route.currentJobId, containerResult.activeDomJobId].filter(Boolean).length,
      selectedIdentityConflict: Boolean(containerResult.activeJobIdMismatch),
      selectedIdentityConflictReason: containerResult.activeJobIdMismatch ? "active-job-id-mismatch" : "",
      jobTitle: extracted?.jobTitle || null,
      companyName: extracted?.companyName || null,
      location: extracted?.location || null,
      jobDescription: "",
      confidence: "low",
      confidenceReasons: [...new Set([finalReason, ...(containerResult.reasons || [])].filter(Boolean))],
      warnings: [...new Set(["linkedin-open-direct-job-optional", ...(containerResult.rejectionReasons || [])])],
      collapsedControlDetected: Boolean(containerResult.collapsedControlDetected),
      containerSelector: containerResult.path || containerResult.selector || "",
      extractionStrategy: "linkedin-about-the-job-anchor",
      selectedExtractionPath: "rejected",
      broadDomFallbackUsed: false,
      primaryExtractorStatus: "blocked",
      primaryExtractorRejectionReason: finalReason,
      fallbackExtractorStatus: "disabled",
      fallbackExtractorUsed: false,
      rejectedCandidateCount: Number(containerResult.rejectedCandidateCount || 0),
      topRejectedCandidateReasons: containerResult.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: containerResult.topRejectedCandidatePreview || "",
      topCandidatePreviews: containerResult.topCandidatePreviews || [],
      topCandidateScores: containerResult.topCandidateScores || [],
      topCandidateTypes: containerResult.topCandidateTypes || [],
      selectedCandidatePositiveReasons: containerResult.selectedCandidate?.positiveReasons || [],
      selectedCandidateNegativeReasons: [finalReason].filter(Boolean),
      selectedCandidateRejectionReasons: containerResult.selectedCandidate?.rejectionReasons || containerResult.rejectionReasons || [],
      selectedCandidateAccepted: false,
      selectedCandidateWhy: `action-optional-${LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE.toLowerCase()}`,
      scanInputMode: "auto_current_job",
      routeType: route.routeType || linkedInRouteType(url),
      currentJobIdFromUrl: route.currentJobId || currentJobIdFromUrl(url),
      directJobUrl: route.directJobUrl || "",
      directJobOpenRequired: false,
      directJobOpenIsOptional: true,
      directJobOpenReason: finalReason,
      isDirectJobView: Boolean(route.isDirectJobView),
      isCollectionOrSearchRoute: Boolean(route.isCollectionOrSearchRoute),
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: "rejected",
      rightColumnRequired: linkedInRightColumnRequired(route),
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: containerResult.aboutTheJobSearchScope || containerResult.path || containerResult.selector || "",
      onlyFooterCandidatesDetected,
      zeroSizeCandidateCount: Number(containerResult.zeroSizeCandidateCount || 0),
      actionRequiredCode: LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE,
      userActionLabel: "Open full job page",
      activeColumnFound: activePanelFound,
      activePanelFound,
      activeColumnReason: finalReason,
      activeColumnDomPathPreview: containerResult.path || containerResult.selector || "",
      activeColumnTextLength: Number(containerResult.textLength || containerResult.selectedCandidate?.textLength || selectedText.length || 0),
      extractionMode: linkedInExtractionMode(route),
      aboutAnchorSearchAttempted: Boolean(containerResult.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(containerResult.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(containerResult.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(containerResult.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(containerResult.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: containerResult.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: containerResult.rejectedAboutJobAnchors || [],
      anchorSearchRoot: containerResult.anchorSearchRoot || "",
      anchorSearchMethod: containerResult.anchorSearchMethod || "",
      textNodesScannedCount: Number(containerResult.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(containerResult.textNodesVisibleCount || 0),
      elementFromPointSamples: containerResult.elementFromPointSamples || [],
      viewportRightPanelProbe: containerResult.viewportRightPanelProbe || {},
      aboutTheJobFound: aboutFound,
      aboutTheJobAnchorPath: extracted?.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: extracted?.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: extracted?.aboutTheJobAnchorBoundingBox || containerResult.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extracted?.aboutTheJobAnchorVisibility || containerResult.aboutTheJobAnchorVisibility || "",
      aboutTheJobContainerPath: extracted?.aboutTheJobContainerPath || containerResult.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extracted?.aboutTheJobContainerTag || containerResult.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extracted?.aboutTheJobContainerTextLength || containerResult.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: 0,
      extractedAboutJobPreview: "",
	      aboutJobStopBoundary: extracted?.aboutJobStopBoundary || "",
	      documentContainsAboutJob: Boolean(containerResult.aboutTheJobFound || aboutFound || Number(containerResult.visibleTextNodeAboutJobCount || 0) > 0 || Number(containerResult.viewportProbeAboutJobCount || 0) > 0),
	      candidateContainerCount: Number(containerResult.candidateContainerCount || 0),
	      initialCandidateCount: 0,
	      initialOnlyFooterCandidatesDetected: false,
	      initialDocumentContainsAboutJob: false,
	      readinessWaitAttempted: false,
	      readinessWaitReason: "",
	      readinessWaitMaxMs: 0,
	      readinessWaitElapsedMs: 0,
	      readinessRetryCount: 0,
	      readinessResolved: false,
	      readinessResolvedReason: "",
	      postWaitDocumentContainsAboutJob: false,
	      postWaitCandidateCount: 0,
      postWaitOnlyFooterCandidatesDetected: false,
      postWaitActivePanelFound: false,
      postWaitAboutTheJobFound: false,
      postWaitCandidateClassifications: [],
      finalFailureAfterReadiness: false,
      finalAutoScanState: "waiting_for_linkedin_dom",
      fallbackPrimaryAction: "paste_job_description",
      fallbackSecondaryAction: route.directJobUrl && !route.isDirectJobView ? "open_full_job_page" : "",
      jobDescriptionUnavailableReason: "",
      clipboardPasteAvailable: false,
      manualPasteCtaShown: true,
      titleFound: Boolean(extracted?.jobTitle),
      titleSource: extracted?.titleSource || "",
      companyFound: Boolean(extracted?.companyName),
      companySource: extracted?.companySource || "",
      roleSpecSignalCount: 0,
      roleSpecSignalScore: 0,
      roleSpecSignals: [],
      employerOverviewDetected: false,
      employerOverviewScore: 0,
      employerOverviewReasons: [],
      structuralJobBodyScore: 0,
      structuralJobBodyReasons: [],
      activePanelProximityScore: 0,
      moduleClassification: onlyFooterCandidatesDetected ? "page_shell" : "",
      moduleContaminationScore: 0,
      candidateAcceptanceGates: ["activeColumnFound", "aboutTheJobFound"],
      failedAcceptanceGates: ["directJobOpenOptional"],
      finalValidationLayer: "content",
      finalValidationCode: LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE,
      finalValidationReason: finalReason,
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
  }

  function linkedInSelectedExtractionPathForContainer(containerResult = {}, route = {}) {
    if (containerResult.candidateSourceType === "about-anchor-bounded" || /bounded_from_anchor/i.test(containerResult.activeContainerType || "")) {
      return LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH;
    }
    if (!containerResult.aboutTheJobFound) return LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH;
    if (route.isDirectJobView) return LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH;
    return LINKEDIN_ABOUT_JOB_SELECTED_PATH;
  }

  function linkedInSelectedCandidateWhy(path = "") {
    return path === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH
      ? "accepted-active-detail-panel"
      : "accepted-about-the-job-anchor";
  }

  function extractLinkedInJobFromContainer(container, url = currentUrl()) {
    const route = resolveLinkedInJobRoute(url);
    const region = normalizeLinkedInSelectedRegion(container);
    const header = extractLinkedInJobHeader(region);
    const body = extractLinkedInJobDescription(region, header);
    const jobDescription = cleanJobText(body.text || "");
    const roleSpecSignals = linkedInRoleSpecSignals(jobDescription);
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(jobDescription);
    const employerOverview = linkedInEmployerOverviewAnalysis(jobDescription, header);
    const moduleClassification = linkedInFallbackModuleClassification({
      description: jobDescription,
      result: header,
      roleSpecSignalScore,
      structuralJobBodyScore: body.structuralJobBodyScore || 0,
      activePanelProximityScore: body.activePanelProximityScore || 0,
      employerOverviewScore: employerOverview.score || 0
    });
    return {
      provider: "linkedin",
      sourceUrl: url,
      routeType: route.routeType || "",
      extractionMode: linkedInExtractionMode(route),
      selectedExtractionPath: body.aboutSectionFound ? LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH : LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH,
      jobTitle: header.jobTitle || null,
      companyName: header.companyName || null,
      location: header.location || null,
      jobDescription,
      aboutSectionFound: body.aboutSectionFound,
      aboutTheJobFound: body.aboutTheJobFound,
      aboutTheJobAnchorPath: body.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: body.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: body.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: body.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: body.aboutAnchorOnlyNodeTextLength || 0,
      aboutTheJobSelectedParentPath: body.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(body.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: body.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: body.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: body.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(body.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: jobDescription.length,
      extractedAboutJobPreview: jobDescription.slice(0, 150),
      aboutJobStopBoundary: body.aboutJobStopBoundary || "",
      titleFound: Boolean(header.jobTitle),
      titleSource: header.titleSource || (header.jobTitle ? "active-column-header" : ""),
      companyFound: Boolean(header.companyName),
      companySource: header.companySource || (header.companyName ? "active-column-header" : ""),
      descriptionSourceSelector: body.sourceSelector || "",
      descriptionSourcePath: body.sourcePath || "",
      descriptionSourceCategory: body.sourceCategory || "",
      descriptionRawLength: body.rawLength || 0,
      descriptionCleanedLength: jobDescription.length,
      descriptionPositiveScore: Math.round(body.score || 0),
      descriptionPositiveReasons: body.positiveReasons || [],
      descriptionRejectionReasons: body.rejectionReasons || [],
      descriptionCandidateCount: body.candidateCount || 0,
      descriptionCandidateTextLengths: body.candidateTextLengths || [],
      employerOverviewDetected: employerOverview.score >= 4,
      employerOverviewScore: employerOverview.score || 0,
      employerOverviewReasons: employerOverview.reasons || [],
      roleSpecSignalCount: roleSpecSignals.length,
      roleSpecSignalScore,
      roleSpecSignals,
      structuralJobBodyScore: body.structuralJobBodyScore || 0,
      structuralJobBodyReasons: body.structuralJobBodyReasons || [],
      activePanelProximityScore: body.activePanelProximityScore || 0,
      moduleClassification: moduleClassification.value || "",
      moduleContaminationScore: moduleClassification.penalty || 0,
      candidateAcceptanceGates: [
        "activeColumnFound",
        "aboutTheJobFound|strongActiveDetailPanel",
        "titleFound",
        "companyFound",
        "descriptionLength>=500",
        "roleSpecSignalScore>=3",
        "employerOverviewScore<4"
      ],
      collapsedControlDetected: Boolean(
        findCollapsedExpansionControl(region.root) ||
        findCollapsedExpansionControl(region.descriptionNode) ||
        findCollapsedExpansionControl(region.headerNode)
      )
    };
  }

  function validateLinkedInExtraction(result = {}) {
    const reasons = [];
    const warnings = [];
    const description = cleanText(result.jobDescription || "");
    const titlePresent = Boolean(cleanText(result.jobTitle || ""));
    const companyPresent = Boolean(cleanText(result.companyName || ""));
    const roleSpecSignalScore = Number(result.roleSpecSignalScore || linkedInRoleSpecSignalScore(description));
    const boundedBodyEvidence = Boolean(result.aboutTheJobFound || result.aboutSectionFound);
    const strongActiveDetailBody = isStrongLinkedInActiveDetailBody(result, description, roleSpecSignalScore);
    const identityBoundedAboutBody = Boolean(
      boundedBodyEvidence &&
      result.currentJobIdFromUrl &&
      result.activeDomJobId === result.currentJobIdFromUrl &&
      titlePresent &&
      companyPresent &&
      /(?:about_anchor_bounded_container|collection_detail_bounded_from_anchor|collection_right_detail_column)/i.test(result.activeContainerType || "") &&
      description.length >= MIN_MEDIUM_DESCRIPTION_CHARS &&
      roleSpecSignalScore >= 3
    );
    const strongAnchorBody = (/^(?:jobs-view|direct_job)$/i.test(result.routeType || "") || result.isCollectionOrSearchRoute === true || /jobs-(?:collections|search)/i.test(result.routeType || "")) &&
      result.selectedExtractionPath === LINKEDIN_ABOUT_ANCHOR_BOUNDED_SELECTED_PATH &&
      boundedBodyEvidence &&
      ((description.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS && roleSpecSignalScore >= 5) || identityBoundedAboutBody);
    const contamination = validateNoLeftListContamination(result);
    if (contamination.contaminated) {
      reasons.push(...contamination.reasons);
      warnings.push("left-list-contamination");
    }
    const promoContamination = linkedInPromoOrRecommendedContentAnalysis(result);
    if (promoContamination.contaminated) {
      reasons.push("company_promo_or_recommended_content", ...promoContamination.reasons);
      warnings.push("company-promo-or-recommended-content");
    }
    if (description.length < MIN_EXTRACTED_JOB_CHARS) {
      reasons.push("description-too-short");
    }
    if (!boundedBodyEvidence && !strongActiveDetailBody) {
      reasons.push("about-the-job-anchor-missing");
      warnings.push("about-the-job-anchor-missing");
    }
    if (!hasLinkedInPanelBoundReadableDescription(description, result) && !strongActiveDetailBody) {
      reasons.push("missing-active-job-description");
    }
    if (roleSpecSignalScore < 3 && !strongActiveDetailBody) {
      reasons.push("weak-role-spec-evidence");
    }
    if (description.length < MIN_EXPANDED_DESCRIPTION_CHARS && result.collapsedControlDetected) {
      reasons.push("collapsed-description");
      warnings.push("read-more-for-quality");
    } else if (description.length < LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS && !strongActiveDetailBody && !identityBoundedAboutBody) {
      reasons.push("description-below-backend-minimum");
      warnings.push("open-full-description");
    }
    if (!titlePresent && !strongAnchorBody && !strongActiveDetailBody) {
      reasons.push("missing-active-job-title");
    }
    if (!companyPresent && !strongAnchorBody && !strongActiveDetailBody) {
      reasons.push("missing-active-job-company");
    }
    return {
      ok: reasons.length === 0,
      reasons: [...new Set(reasons)],
      warnings: [...new Set(warnings)],
      contaminationScore: promoContamination.score || 0
    };
  }

  function isStrongLinkedInActiveDetailBody(result = {}, description = "", roleSpecSignalScore = 0) {
    const selectedPath = cleanText(result.selectedExtractionPath || "").toLowerCase();
    if (selectedPath !== LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH) return false;
    const text = cleanText(description || result.jobDescription || "");
    const activeContainerType = cleanText(result.activeContainerType || "").toLowerCase();
    const routeType = cleanText(result.routeType || "").toLowerCase();
    const roleScore = Number(roleSpecSignalScore || result.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
    const activePanelType = /(?:direct_job_main_container|collection_right_detail_column)/i.test(activeContainerType);
    const supportedRoute = /^(?:jobs-view|direct_job)$/.test(routeType) ||
      /^jobs-(?:collections|search|other)/i.test(routeType) ||
      result.isDirectJobView === true ||
      result.isCollectionOrSearchRoute === true ||
      /\/jobs\/(?:view|collections|search)\b/i.test(cleanText(result.sourceUrl || ""));
    const publicGuestDirectEvidence = result.publicGuestDirectJobEvidence === true &&
      /^(?:jobs-view|direct_job)$/.test(routeType) &&
      result.isDirectJobView === true &&
      Boolean(cleanText(result.jobTitle || "")) &&
      Boolean(cleanText(result.companyName || ""));
    const readableDescription = publicGuestDirectEvidence
      ? hasLinkedInIdentityBoundDirectReadableDescription(text, result)
      : hasLinkedInPanelBoundReadableDescription(text, result);
    return supportedRoute &&
      activePanelType &&
      readableDescription &&
      text.length >= (publicGuestDirectEvidence ? LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS : LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) &&
      (roleScore >= 5 || publicGuestDirectEvidence);
  }

  function evaluateSafeLinkedInLegacyFallback(result = {}, context = {}) {
    const description = cleanText(result.jobDescription || "");
    const fallbackTitle = cleanText(result.jobTitle || "");
    const fallbackCompany = cleanText(result.companyName || "");
    const weakFallbackIdentity = !fallbackTitle || !fallbackCompany || /^unknown (?:role|company)$/i.test(fallbackTitle) || /^unknown (?:role|company)$/i.test(fallbackCompany);
    const positiveReasons = [];
    const negativeReasons = [];
    const contaminationReasons = [];
    let confidenceScore = 0;

    if (!description) negativeReasons.push("fallback-empty-description");
    if (description.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) {
      confidenceScore += 3;
      positiveReasons.push("fallback-expanded-description-length");
    } else {
      negativeReasons.push("fallback-description-below-backend-minimum");
    }
    if (description.length > 12_000) {
      confidenceScore -= 3;
      negativeReasons.push("fallback-too-large-for-single-job");
    }
    if (hasMeaningfulLinkedInDescription(description)) {
      confidenceScore += 2;
      positiveReasons.push("fallback-meaningful-description");
    }
    if (hasLinkedInPanelBoundReadableDescription(description, result)) {
      confidenceScore += 3;
      positiveReasons.push("fallback-panel-bound-readable-prose");
    }
    if (hasReadableActiveLinkedInJobText(description, { selector: context.containerResult?.selector || result.containerSelector || "" })) {
      confidenceScore += 2;
      positiveReasons.push("fallback-readable-active-job-text");
    }
    const roleSignals = linkedInRoleSpecSignalCount(description);
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(description);
    if (roleSpecSignalScore >= 4) {
      confidenceScore += 2;
      positiveReasons.push("fallback-role-spec-signals");
    } else if (roleSpecSignalScore >= 2) {
      confidenceScore += 1;
      positiveReasons.push("fallback-light-role-spec-signals");
    } else {
      negativeReasons.push("fallback-weak-role-spec-signals");
    }
    if (weakFallbackIdentity && roleSpecSignalScore < 4) {
      negativeReasons.push("fallback-unknown-identity-weak-role-spec-signals");
    }

    const lines = description.split(/\n+/).map(cleanText).filter(Boolean);
    const sentenceCount = (description.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    if (sentenceCount >= 3 || longLineCount >= 3) {
      confidenceScore += 2;
      positiveReasons.push("fallback-coherent-prose");
    } else {
      negativeReasons.push("fallback-weak-prose-shape");
    }

    const titleLikeLines = lines.filter((line) => looksLikeLinkedInActiveTitleLine(line)).length;
    const shortLineRatio = lines.filter((line) => line.length <= 120).length / Math.max(1, lines.length);
    if (titleLikeLines >= 6 && shortLineRatio > 0.72 && longLineCount < 2) {
      negativeReasons.push("fallback-multiple-job-card-lines");
      contaminationReasons.push("multiple-unrelated-job-titles");
    }
    const promoStart = linkedInCompanyPromoStartAnalysis(description, result);
    const structuralJobBody = linkedInFallbackStructuralJobBodyAnalysis(result, context, description);
    const activePanelProximity = linkedInFallbackActivePanelProximityAnalysis(result, context);
    const employerOverview = linkedInEmployerOverviewAnalysis(description, result);
    const moduleClassification = linkedInFallbackModuleClassification({
      description,
      result,
      context,
      roleSpecSignalScore,
      structuralJobBodyScore: structuralJobBody.score,
      activePanelProximityScore: activePanelProximity.score,
      employerOverviewScore: employerOverview.score
    });
    const weakIdentityPenalty = weakFallbackIdentity ? (!fallbackTitle && !fallbackCompany ? 3 : 2) : 0;
    const minimumRoleSpecScore = !fallbackTitle && !fallbackCompany ? 4 : weakFallbackIdentity ? 3 : 2;
    const minimumBodyOrProximityScore = weakFallbackIdentity ? 3 : 2;
    positiveReasons.push(...structuralJobBody.reasons.map((reason) => `fallback-${reason}`));
    positiveReasons.push(...activePanelProximity.reasons.map((reason) => `fallback-${reason}`));
    if (moduleClassification.value === "job_body") positiveReasons.push("fallback-module-job-body");
    confidenceScore += Math.min(4, Math.floor(roleSpecSignalScore / 2));
    confidenceScore += Math.min(3, structuralJobBody.score);
    confidenceScore += Math.min(2, activePanelProximity.score);

    if (promoStart.contaminated) {
      negativeReasons.push(...promoStart.reasons.map((reason) => `fallback-${reason}`));
      contaminationReasons.push(...promoStart.reasons);
    }
    const employerOverviewDetected = employerOverview.score >= (weakFallbackIdentity ? 3 : 5);
    if (weakFallbackIdentity && employerOverviewDetected) {
      negativeReasons.push("fallback-employer-overview-not-job-description");
      contaminationReasons.push("employer-overview-not-job-description");
    }
    if (employerOverview.reasons.length) {
      negativeReasons.push(...employerOverview.reasons.map((reason) => `fallback-${reason}`));
      contaminationReasons.push(...employerOverview.reasons);
    }

    const listContamination = validateNoLeftListContamination(result);
    if (listContamination.contaminated) {
      negativeReasons.push(...listContamination.reasons.map((reason) => `fallback-${reason}`));
      contaminationReasons.push(...listContamination.reasons);
    }
    const promoContamination = linkedInPromoOrRecommendedContentAnalysis(result);
    const strongPromoReasons = (promoContamination.reasons || []).filter((reason) => !/^missing-title|^missing-company/.test(reason));
    if (promoContamination.contaminated && strongPromoReasons.length) {
      negativeReasons.push(...strongPromoReasons.map((reason) => `fallback-${reason}`));
      contaminationReasons.push(...strongPromoReasons);
    }
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(description)) {
      negativeReasons.push("fallback-recommended-or-similar-jobs-marker");
      contaminationReasons.push("recommended-or-similar-jobs-marker");
    }
    if (looksLikeLinkedInCompanyPromoStart(description)) {
      negativeReasons.push("fallback-company-promo-start");
      contaminationReasons.push("company-promo-start");
    }
    if (looksLikeLinkedInLeftListText(description)) {
      negativeReasons.push("fallback-left-list-text-pattern");
      contaminationReasons.push("left-list-text-pattern");
    }

    if (!fallbackTitle && !fallbackCompany) {
      positiveReasons.push("fallback-missing-title-company-tolerated-for-clean-single-job-text");
    }
    const candidateAcceptanceGates = [
      `roleSpecSignalScore>=${minimumRoleSpecScore}`,
      `structuralOrProximityScore>=${minimumBodyOrProximityScore}`,
      "employerOverviewScore-below-threshold",
      "moduleClassification-job-body-or-unknown",
      "no-module-contamination"
    ];
    const failedAcceptanceGates = [];
    if (roleSpecSignalScore < minimumRoleSpecScore) failedAcceptanceGates.push("roleSpecSignalScore");
    if ((structuralJobBody.score + activePanelProximity.score) < minimumBodyOrProximityScore) failedAcceptanceGates.push("structuralJobBodyScore");
    if (employerOverview.score >= (weakFallbackIdentity ? 3 : 5)) failedAcceptanceGates.push("employerOverviewScore");
    if (["employer_overview", "company_insights", "recommended_jobs"].includes(moduleClassification.value)) failedAcceptanceGates.push("moduleClassification");
    if (negativeReasons.some((reason) => /contamination|left-list|recommended|similar|job-card|company-promo|employer-overview|unknown-identity-weak-role-spec|too-large/i.test(reason))) {
      failedAcceptanceGates.push("moduleContaminationScore");
    }
    const acceptanceScore = structuralJobBody.score +
      roleSpecSignalScore +
      activePanelProximity.score +
      (weakFallbackIdentity ? 0 : 2) -
      employerOverview.score -
      moduleClassification.penalty -
      weakIdentityPenalty;
    const accepted = description.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS &&
      confidenceScore >= 6 &&
      failedAcceptanceGates.length === 0 &&
      acceptanceScore >= (weakFallbackIdentity ? 4 : 3);

    return {
      accepted,
      confidence: confidenceScore >= 9 ? "high" : "medium",
      confidenceScore,
      sourceType: "bounded-active-detail-text",
      textLength: description.length,
      preview: description.slice(0, 150),
      positiveReasons: [...new Set(positiveReasons)],
      negativeReasons: [...new Set(negativeReasons)],
      contaminationReasons: [...new Set(contaminationReasons)],
      fallbackWeakRoleSpecSignalsDetected: weakFallbackIdentity && roleSpecSignalScore < minimumRoleSpecScore,
      employerOverviewDetected,
      employerOverviewScore: employerOverview.score,
      employerOverviewReasons: employerOverview.reasons,
      roleSpecSignalCount: roleSignals,
      roleSpecSignalScore,
      roleSpecSignals: linkedInRoleSpecSignals(description),
      structuralJobBodyScore: structuralJobBody.score,
      structuralJobBodyReasons: structuralJobBody.reasons,
      activePanelProximityScore: activePanelProximity.score,
      weakIdentityPenalty,
      moduleClassification: moduleClassification.value,
      moduleContaminationScore: moduleClassification.penalty,
      candidateAcceptanceGates,
      failedAcceptanceGates,
      selectedCandidateWhy: accepted
        ? "accepted-positive-role-body-evidence"
        : `rejected-${failedAcceptanceGates.join("-") || "fallback-validation"}`
    };
  }

  function linkedInFallbackStructuralJobBodyAnalysis(result = {}, context = {}, description = "") {
    const reasons = [];
    let score = 0;
    const selector = cleanText(result.descriptionSourceSelector || result.containerSelector || context.containerResult?.selector || "");
    const category = cleanText(result.descriptionSourceCategory || "");
    const sourcePath = cleanText(result.descriptionSourcePath || context.containerResult?.path || "");
    if (/job-details|jobs-description|description-content|job-description/i.test(selector)) {
      score += 3;
      reasons.push("description-selector");
    }
    if (/stable-description-selector/i.test(category)) {
      score += 3;
      reasons.push("stable-description-category");
    } else if (/generic-panel-body/i.test(category)) {
      score += 2;
      reasons.push("generic-panel-body-category");
    } else if (/panel-fallback|original-candidate/i.test(category)) {
      score += 1;
      reasons.push(`${category}-category`);
    }
    if (result.aboutSectionFound || LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(description)) {
      score += 2;
      reasons.push("job-body-anchor");
    }
    if (hasLinkedInPanelBoundReadableDescription(description, result)) {
      score += 2;
      reasons.push("panel-bound-readable-prose");
    }
    if (/job-details|jobs-description|active-job-details/i.test(sourcePath)) {
      score += 1;
      reasons.push("job-body-path");
    }
    return { score, reasons: [...new Set(reasons)] };
  }

  function linkedInFallbackActivePanelProximityAnalysis(result = {}, context = {}) {
    const reasons = [];
    let score = 0;
    const containerResult = context.containerResult || {};
    const selector = cleanText(containerResult.selector || result.containerSelector || "");
    const sourceType = cleanText(containerResult.candidateSourceType || "");
    const containerReasons = Array.isArray(containerResult.reasons) ? containerResult.reasons : [];
    if (/jobs-search__job-details|jobs-details|job-view-layout|right-rail/i.test(selector)) {
      score += 2;
      reasons.push("active-detail-selector");
    }
    if (/active-detail-panel|job-detail|right-detail|description/i.test(sourceType)) {
      score += 1;
      reasons.push("active-detail-source-type");
    }
    if (containerReasons.some((reason) => /right-panel|active-detail|panel-bound|current-job-id-match|description-body/i.test(reason))) {
      score += 2;
      reasons.push("active-panel-reason");
    }
    if (containerResult.activeDomJobId || currentJobIdFromUrl(context.url || currentUrl())) {
      score += 1;
      reasons.push("current-job-context");
    }
    return { score, reasons: [...new Set(reasons)] };
  }

  function linkedInEmployerOverviewAnalysis(text = "", metadata = {}) {
    const cleanValue = cleanText(text);
    const openingText = cleanValue.slice(0, 700);
    const reasons = [];
    let score = 0;
    if (!openingText) return { score, reasons };
    const brandSignals = [
      ["employer-overview-opening", /\b(?:overview|why choose|who we are|about us|about the company|company overview)\b/i],
      ["purpose-values-culture", /\b(?:purpose|values|culture|mission|history|our people|belonging|inclusive workplace|inclusive culture|shared values)\b/i],
      ["employer-brand-copy", /\b(?:world-class|proud history|global organisation|collaborative approach|guiding how we shape|make a real difference|welcoming workplace)\b/i],
      ["company-profile-metadata", /\b(?:employees|followers|alumni|company insights?|life at|working at)\b/i]
    ].filter(([, pattern]) => pattern.test(openingText)).map(([label]) => label);
    const roleSpecScore = linkedInRoleSpecSignalScore(openingText);
    if (brandSignals.length >= 1) {
      score += brandSignals.length * 2;
      reasons.push(...brandSignals);
    }
    if (brandSignals.length >= 2 && roleSpecScore < 3) {
      score += 2;
      reasons.push("brand-signals-dominate-opening");
    }
    if (linkedInRoleSpecSignalScore(cleanValue) < 3 && cleanValue.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) {
      score += 1;
      reasons.push("weak-role-spec-for-long-text");
    }
    if (looksLikeLinkedInCompanyPromoStart(cleanValue)) {
      score += 2;
      reasons.push("company-promo-start");
    }
    const title = cleanText(metadata.jobTitle || metadata.title || "");
    const company = cleanText(metadata.companyName || metadata.company || "");
    if (title && company && roleSpecScore >= 6) score = Math.max(0, score - 4);
    if (roleSpecScore >= 10) score = Math.max(0, score - 2);
    return { score, reasons: [...new Set(reasons)] };
  }

  function linkedInFallbackModuleClassification(input = {}) {
    const text = cleanText(input.description || "");
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text) || looksLikeLinkedInLeftListText(text)) {
      return { value: "recommended_jobs", penalty: 8 };
    }
    if (input.employerOverviewScore >= 4) {
      return { value: "employer_overview", penalty: 6 };
    }
    if (/\b(?:employees|followers|alumni|company insights?|life at|working at)\b/i.test(text.slice(0, 700))) {
      return { value: "company_insights", penalty: 5 };
    }
    if (input.roleSpecSignalScore >= 3 && (input.structuralJobBodyScore + input.activePanelProximityScore) >= 2) {
      return { value: "job_body", penalty: 0 };
    }
    return { value: "unknown", penalty: 1 };
  }

  function buildScanPayloadFromSelectedContainer(result = {}) {
    return {
      provider: "linkedin",
      sourceUrl: result.sourceUrl || currentUrl(),
      providerJobId: result.providerJobId || result.currentJobIdFromUrl || "",
      selectedIdentityConfirmed: Boolean(result.selectedIdentityConfirmed),
      selectedIdentitySignalCount: Number(result.selectedIdentitySignalCount || 0),
      selectedIdentityConflict: Boolean(result.selectedIdentityConflict || result.activeJobIdMismatch),
      selectedIdentityConflictReason: result.selectedIdentityConflictReason || (result.activeJobIdMismatch ? "active-job-id-mismatch" : ""),
      jobTitle: result.jobTitle || null,
      companyName: result.companyName || null,
      location: result.location || null,
      jobDescription: result.jobDescription || "",
      confidence: result.confidence || "low",
      confidenceReasons: result.confidenceReasons || [],
      warnings: result.warnings || [],
      collapsedControlDetected: Boolean(result.collapsedControlDetected),
      containerSelector: result.containerSelector || "",
      extractionStrategy: result.extractionStrategy || "linkedin-active-detail",
      extractionMode: result.extractionMode || "",
      selectedExtractionPath: result.selectedExtractionPath || "",
      primaryExtractorStatus: result.primaryExtractorStatus || "",
      primaryExtractorRejectionReason: result.primaryExtractorRejectionReason || "",
      fallbackExtractorStatus: result.fallbackExtractorStatus || "",
      fallbackExtractorUsed: Boolean(result.fallbackExtractorUsed),
      fallbackSourceType: result.fallbackSourceType || "",
      fallbackTextLength: Number(result.fallbackTextLength || 0),
      fallbackPreview: result.fallbackPreview || "",
      fallbackPositiveReasons: result.fallbackPositiveReasons || [],
      fallbackNegativeReasons: result.fallbackNegativeReasons || [],
      fallbackContaminationReasons: result.fallbackContaminationReasons || [],
      fallbackConfidenceScore: Number(result.fallbackConfidenceScore || 0),
      rejectedCandidateCount: Number(result.rejectedCandidateCount || 0),
      topRejectedCandidateReasons: result.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: result.topRejectedCandidatePreview || "",
      topCandidatePreviews: result.topCandidatePreviews || [],
      topCandidateScores: result.topCandidateScores || [],
      topCandidateTypes: result.topCandidateTypes || [],
      selectedCandidatePositiveReasons: result.selectedCandidatePositiveReasons || [],
      selectedCandidateNegativeReasons: result.selectedCandidateNegativeReasons || [],
      selectedCandidateRejectionReasons: result.selectedCandidateRejectionReasons || [],
      broadDomFallbackUsed: Boolean(result.broadDomFallbackUsed),
      scanInputMode: result.scanInputMode || "auto_current_job",
      routeType: result.routeType || "",
      currentJobIdFromUrl: result.currentJobIdFromUrl || "",
      directJobUrl: result.directJobUrl || "",
      directJobOpenRequired: Boolean(result.directJobOpenRequired),
      directJobOpenIsOptional: Boolean(result.directJobOpenIsOptional),
      directJobOpenReason: result.directJobOpenReason || "",
      isDirectJobView: Boolean(result.isDirectJobView),
      isCollectionOrSearchRoute: Boolean(result.isCollectionOrSearchRoute),
      directJobLayoutMode: result.directJobLayoutMode || "",
      activeContainerType: result.activeContainerType || "",
      publicGuestDirectJobEvidence: result.publicGuestDirectJobEvidence === true,
      rightColumnRequired: Boolean(result.rightColumnRequired),
      rightColumnSkippedReason: result.rightColumnSkippedReason || "",
      aboutTheJobSearchScope: result.aboutTheJobSearchScope || "",
      onlyFooterCandidatesDetected: Boolean(result.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(result.zeroSizeCandidateCount || 0),
      actionRequiredCode: result.actionRequiredCode || "",
      userActionLabel: result.userActionLabel || "",
      activePanelFound: Boolean(result.activePanelFound || result.activeColumnFound),
      activeDomJobId: result.activeDomJobId || "",
      activeJobIdMismatch: Boolean(result.activeJobIdMismatch),
      activeColumnFound: Boolean(result.activeColumnFound),
      activeColumnReason: result.activeColumnReason || "",
      activeColumnDomPathPreview: result.activeColumnDomPathPreview || "",
      activeColumnTextLength: Number(result.activeColumnTextLength || 0),
      aboutTheJobFound: Boolean(result.aboutTheJobFound),
      aboutAnchorSearchAttempted: Boolean(result.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(result.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(result.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(result.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(result.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: result.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: result.rejectedAboutJobAnchors || [],
      anchorSearchRoot: result.anchorSearchRoot || "",
      anchorSearchMethod: result.anchorSearchMethod || "",
      textNodesScannedCount: Number(result.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(result.textNodesVisibleCount || 0),
      elementFromPointSamples: result.elementFromPointSamples || [],
      viewportRightPanelProbe: result.viewportRightPanelProbe || {},
      aboutTheJobAnchorPath: result.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: result.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: result.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: result.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(result.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: result.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(result.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: result.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: result.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: result.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(result.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: Number(result.extractedAboutJobLength || 0),
      extractedAboutJobPreview: result.extractedAboutJobPreview || "",
      aboutJobStopBoundary: result.aboutJobStopBoundary || "",
      titleFound: Boolean(result.titleFound || result.jobTitle),
      titleSource: result.titleSource || "",
      companyFound: Boolean(result.companyFound || result.companyName),
      companySource: result.companySource || "",
      finalValidationLayer: result.finalValidationLayer || "",
      finalValidationCode: result.finalValidationCode || "",
      finalValidationReason: result.finalValidationReason || "",
      backendCallAttempted: Boolean(result.backendCallAttempted),
      creditReservationReached: Boolean(result.creditReservationReached),
      cost: Number(result.cost || 0),
      fallbackWeakRoleSpecSignalsDetected: Boolean(result.fallbackWeakRoleSpecSignalsDetected),
      employerOverviewDetected: Boolean(result.employerOverviewDetected),
      employerOverviewScore: Number(result.employerOverviewScore || 0),
      employerOverviewReasons: result.employerOverviewReasons || [],
      roleSpecSignalCount: Number(result.roleSpecSignalCount || 0),
      roleSpecSignalScore: Number(result.roleSpecSignalScore || 0),
      roleSpecSignals: result.roleSpecSignals || [],
      structuralJobBodyScore: Number(result.structuralJobBodyScore || 0),
      structuralJobBodyReasons: result.structuralJobBodyReasons || [],
      activePanelProximityScore: Number(result.activePanelProximityScore || 0),
      weakIdentityPenalty: Number(result.weakIdentityPenalty || 0),
      moduleClassification: result.moduleClassification || "",
      moduleContaminationScore: Number(result.moduleContaminationScore || 0),
      candidateAcceptanceGates: result.candidateAcceptanceGates || [],
      failedAcceptanceGates: result.failedAcceptanceGates || [],
      selectedCandidateAccepted: Boolean(result.selectedCandidateAccepted),
      selectedCandidateWhy: result.selectedCandidateWhy || ""
    };
  }

  function normalizeLinkedInSelectedRegion(value) {
    if (value?.__rolesiftLinkedInRegion) return value;
    return {
      __rolesiftLinkedInRegion: true,
      root: value || null,
      headerNode: value || null,
      descriptionNode: value || null
    };
  }

  function createLinkedInSelectedRegion(candidate = {}, doc = root.document) {
    const candidateNode = candidate.node || null;
    const rootNode = resolveLinkedInActiveDetailPanel(candidateNode, doc) || candidateNode;
    const descriptionCandidate = findLinkedInDescriptionCandidate(rootNode, {}, { originalCandidateNode: candidateNode });
    const descriptionNode = descriptionCandidate.node || findLinkedInDescriptionNode(rootNode) || candidateNode || rootNode;
    const headerNode = findLinkedInAssociatedHeaderNode(rootNode, doc, descriptionNode) ||
      findLinkedInAssociatedHeaderNode(candidateNode, doc, descriptionNode) ||
      rootNode ||
      candidateNode;
    return {
      __rolesiftLinkedInRegion: true,
      root: rootNode,
      headerNode,
      descriptionNode,
      candidateNode
    };
  }

  function resolveLinkedInActiveDetailPanel(node, doc = root.document) {
    if (!node) return null;
    const candidates = [];
    const add = (candidate, selector = "") => {
      if (!candidate || isHidden(candidate) || candidates.includes(candidate)) return;
      const text = readLinkedInLocatorText(candidate);
      if (!text || text.length < MIN_EXTRACTED_JOB_CHARS) return;
      if (isLinkedInRootLikeContainer(candidate, selector)) return;
      if (rejectLinkedInListContainer({ node: candidate, text, selector }).rejected) return;
      candidates.push(candidate);
    };

    add(node, describeLinkedInNodePath(node));
    walkLinkedInAncestors(node, (ancestor) => add(ancestor, describeLinkedInNodePath(ancestor)), 5);
    LINKEDIN_ACTIVE_DETAIL_SELECTORS.forEach((selector) => {
      safeQueryAll(doc, selector).forEach((candidate) => {
        if (nodeContains(candidate, node) || nodeContains(node, candidate)) add(candidate, selector);
      });
    });

    const scored = candidates.map((candidate) => {
      const text = readLinkedInLocatorText(candidate);
      const headerEvidence = hasLinkedInHeaderEvidence(candidate, text) || Boolean(findLinkedInHeaderNode(candidate));
      const descriptionCandidate = findLinkedInDescriptionCandidate(candidate, {}, { originalCandidateNode: node });
      let score = Math.min(text.length, 10_000) / 100;
      const selectorText = describeLinkedInNodePath(candidate);
      if (LINKEDIN_DETAIL_SELECTOR_PATTERN.test(selectorText) || LINKEDIN_DETAIL_SELECTOR_PATTERN.test(classAndIdText(candidate))) score += 90;
      if (hasLinkedInRightPanelGeometry(candidate)) score += 40;
      if (headerEvidence) score += 45;
      if (descriptionCandidate.node) score += 65;
      if (descriptionCandidate.score >= 90) score += 35;
      if (node === candidate) score += 4;
      if (isLinkedInBroadStructuralContainer(candidate, selectorText, text)) score -= 80;
      return { node: candidate, score, textLength: text.length };
    }).sort((a, b) => {
      const scoreDiff = b.score - a.score;
      if (Math.abs(scoreDiff) > 20) return scoreDiff;
      return a.textLength - b.textLength;
    });

    return scored[0]?.node || node;
  }

  function isLinkedInListContainer(node, selector = "") {
    const nodeIdentity = classAndIdText(node);
    if (LINKEDIN_LIST_SELECTOR_PATTERN.test(selector) || LINKEDIN_LIST_SELECTOR_PATTERN.test(nodeIdentity)) return true;
    const text = cleanText(node?.innerText || node?.textContent || "");
    const cardCount = linkedInJobCardCount(node);
    const hasActiveAnchor = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text);
    const hasListChrome = LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text);
    const hasActiveDetail = hasActiveAnchor || (hasLinkedInActiveDetailSignals(text) && !hasListChrome);
    if (cardCount >= 4 && !hasActiveDetail) return true;
    if (hasListChrome && !hasActiveAnchor) return true;
    return false;
  }

  function classAndIdText(node) {
    if (!node) return "";
    return cleanText([
      node.id,
      node.className,
      node.getAttribute?.("id"),
      node.getAttribute?.("class")
    ].filter(Boolean).join(" "));
  }

  function hasLinkedInRightPanelGeometry(node) {
    try {
      const rect = node?.getBoundingClientRect?.();
      const viewportWidth = Number(root.innerWidth || root.document?.documentElement?.clientWidth || 0);
      if (!rect || !viewportWidth || rect.width <= 0) return false;
      return rect.left >= viewportWidth * 0.32 && rect.width >= viewportWidth * 0.25;
    } catch {
      return false;
    }
  }

  function linkedInJobCardCount(node) {
    return safeQueryAll(node, [
      "[data-job-id]",
      "[class*='job-card' i]",
      "[class*='jobCard' i]",
      "[class*='job-card-container' i]",
      "li[class*='job' i]"
    ].join(", ")).length;
  }

  function looksLikeLinkedInLeftListText(text = "") {
    const cleanValue = cleanText(text);
    if (!cleanValue) return false;
    const hasActiveAnchor = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanValue);
    const hasListChrome = LINKEDIN_LIST_CONTAMINATION_PATTERN.test(cleanValue);
    const hasActiveDetail = hasActiveAnchor || (hasLinkedInActiveDetailSignals(cleanValue) && !hasListChrome);
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const titleLikeLines = lines.filter((line) => looksLikeLinkedInActiveTitleLine(line)).length;
    const listLabelCount = (cleanValue.match(/\b(?:Viewed|Promoted|Easy Apply|Actively reviewing applicants|company alumni work here)\b/gi) || []).length;
    const shortLineRatio = lines.filter((line) => line.length <= 120).length / Math.max(1, lines.length);
    const longLineCount = lines.filter((line) => line.length >= 110).length;
    if (hasListChrome && titleLikeLines >= 2 && !hasActiveAnchor) return true;
    if (listLabelCount >= 4 && titleLikeLines >= 4 && shortLineRatio > 0.65 && longLineCount < 3) return true;
    if (/\b\d{2,}\s+results\b/i.test(cleanValue) && titleLikeLines >= 4 && !hasActiveDetail) return true;
    return false;
  }

  function linesBeforeLinkedInDescription(text = "") {
    const cleanValue = cleanText(text);
    const match = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.exec(cleanValue);
    const headerText = match ? cleanValue.slice(0, match.index) : cleanValue.slice(0, 1_200);
    return headerText.split(/\n+/).map(cleanText).filter(Boolean).slice(0, 24);
  }

  function isLinkedInUiLine(line = "") {
    const value = cleanText(line);
    if (!value) return true;
    if (/^(?:apply|apply now|easy apply|save|saved|share|show match details|tailor my resume|help me stand out|help me star|sign in|join now|premium|reactivate premium|promoted|viewed|message|open jobs|similar jobs|recommended jobs)$/i.test(value)) return true;
    if (/^How your profile and resume fit this job$/i.test(value)) return true;
    if (/^Get AI-powered advice/i.test(value)) return true;
    if (/^No response insights/i.test(value)) return true;
    if (/^Over \d+ people clicked apply/i.test(value)) return true;
    if (/^(?:Viewed|Promoted)(?:\s*[·.]\s*(?:Viewed|Promoted|Easy Apply))*$/i.test(value)) return true;
    return false;
  }

  function debugScanner(event, details = {}) {
    try {
      if (!isScannerDebugEnabled() || !root.console?.debug) return;
      const payload = {
        event,
        contentScriptLoaded: true,
        helperVersion: HELPER_VERSION,
        provider: details.provider || "",
        strategy: details.strategy || "",
        routeType: details.routeType || "",
        urlPath: details.urlPath || "",
        currentJobId: details.currentJobId || "",
        currentJobIdFromUrl: details.currentJobIdFromUrl || details.currentJobId || "",
        directJobUrl: details.directJobUrl || "",
        directJobOpenRequired: Boolean(details.directJobOpenRequired),
        directJobOpenIsOptional: Boolean(details.directJobOpenIsOptional),
        directJobOpenReason: details.directJobOpenReason || "",
        isDirectJobView: Boolean(details.isDirectJobView),
        isCollectionOrSearchRoute: Boolean(details.isCollectionOrSearchRoute),
        onlyFooterCandidatesDetected: Boolean(details.onlyFooterCandidatesDetected),
        zeroSizeCandidateCount: Number(details.zeroSizeCandidateCount || 0),
        actionRequiredCode: details.actionRequiredCode || "",
        userActionLabel: details.userActionLabel || "",
        scanInputMode: details.scanInputMode || "",
        activeColumnFound: Boolean(details.activeColumnFound),
        activeColumnReason: details.activeColumnReason || "",
        activeColumnTextLength: Number(details.activeColumnTextLength || 0),
        aboutTheJobFound: Boolean(details.aboutTheJobFound),
        aboutTheJobAnchorPath: details.aboutTheJobAnchorPath || "",
        aboutTheJobAnchorBoundingBox: details.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: details.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(details.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: details.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(details.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidateCount: Array.isArray(details.aboutTheJobParentCandidates) ? details.aboutTheJobParentCandidates.length : 0,
        aboutTheJobContainerPath: details.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: details.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(details.aboutTheJobContainerTextLength || 0),
        extractedAboutJobLength: Number(details.extractedAboutJobLength || 0),
        aboutJobStopBoundary: details.aboutJobStopBoundary || "",
        titleFound: Boolean(details.titleFound),
        titleSource: details.titleSource || "",
        companyFound: Boolean(details.companyFound),
        companySource: details.companySource || "",
        finalValidationLayer: details.finalValidationLayer || details.finalFailureLayer || "",
        finalValidationCode: details.finalValidationCode || details.finalFailureCode || "",
        finalValidationReason: details.finalValidationReason || details.finalFailureReason || "",
        backendCallAttempted: Boolean(details.backendCallAttempted),
        creditReservationReached: Boolean(details.creditReservationReached),
        cost: Number(details.cost || 0),
        finalAutoScanState: details.finalAutoScanState || "",
        fallbackPrimaryAction: details.fallbackPrimaryAction || "",
        fallbackSecondaryAction: details.fallbackSecondaryAction || "",
        postWaitCandidateClassifications: Array.isArray(details.postWaitCandidateClassifications) ? details.postWaitCandidateClassifications.slice(0, 8) : [],
        jobDescriptionUnavailableReason: details.jobDescriptionUnavailableReason || "",
        clipboardPasteAvailable: Boolean(details.clipboardPasteAvailable),
        manualPasteCtaShown: Boolean(details.manualPasteCtaShown),
        activeDomJobId: details.activeDomJobId || "",
        rejectedCandidateCount: Number(details.rejectedCandidateCount || 0),
        topRejectedCandidateReasons: Array.isArray(details.topRejectedCandidateReasons) ? details.topRejectedCandidateReasons.slice(0, 8) : [],
        aboutJobFound: Boolean(details.aboutJobFound),
        selector: details.selector || "",
        candidateSourceType: details.candidateSourceType || "",
        candidateScore: details.candidateScore || 0,
        candidateCount: Array.isArray(details.candidates) ? details.candidates.length : 0,
        titlePresent: Boolean(details.titlePresent),
        companyPresent: Boolean(details.companyPresent),
        locationPresent: Boolean(details.locationPresent),
        descriptionLength: Number(details.descriptionLength || 0),
        primaryExtractorStatus: details.primaryExtractorStatus || "",
        primaryExtractorRejectionReason: details.primaryExtractorRejectionReason || "",
        fallbackExtractorStatus: details.fallbackExtractorStatus || "",
        fallbackExtractorUsed: Boolean(details.fallbackExtractorUsed),
        fallbackSourceType: details.fallbackSourceType || "",
        fallbackTextLength: Number(details.fallbackTextLength || 0),
        fallbackPositiveReasons: Array.isArray(details.fallbackPositiveReasons) ? details.fallbackPositiveReasons.slice(0, 8) : [],
        fallbackNegativeReasons: Array.isArray(details.fallbackNegativeReasons) ? details.fallbackNegativeReasons.slice(0, 8) : [],
        fallbackContaminationReasons: Array.isArray(details.fallbackContaminationReasons) ? details.fallbackContaminationReasons.slice(0, 8) : [],
        broadDomFallbackUsed: Boolean(details.broadDomFallbackUsed),
        roleSpecSignalScore: Number(details.roleSpecSignalScore || 0),
        roleSpecSignals: Array.isArray(details.roleSpecSignals) ? details.roleSpecSignals.slice(0, 12) : [],
        employerOverviewScore: Number(details.employerOverviewScore || 0),
        selectedExtractionPath: details.selectedExtractionPath || "",
        finalFailureLayer: details.finalFailureLayer || "",
        finalFailureCode: details.finalFailureCode || "",
        finalFailureReason: details.finalFailureReason || "",
        confidence: details.confidence || "",
        reasons: Array.isArray(details.reasons) ? details.reasons.slice(0, 12) : [],
        warnings: Array.isArray(details.warnings) ? details.warnings.slice(0, 8) : [],
        contaminated: Boolean(details.contaminated),
        linkedInExtractionRejectedReason: details.linkedInExtractionRejectedReason || "",
        contaminationScore: Number(details.contaminationScore || 0),
        candidateDiagnosticCount: Array.isArray(details.candidates) ? details.candidates.length : 0
      };
      updateScannerDebugState("content", payload);
      root.console.debug("[RoleSift scanner]", payload);
    } catch {
      // Debugging must never affect scan behaviour.
    }
  }

  function isScannerDebugEnabled() {
    try {
      return root.__ROLESIFT_DEBUG_SCANNER__ === true;
    } catch {
      return false;
    }
  }

  function updateScannerDebugState(stage, details = {}) {
    try {
      if (!isScannerDebugEnabled()) return;
      const state = root.__ROLESIFT_SCANNER_DEBUG_STATE__ && typeof root.__ROLESIFT_SCANNER_DEBUG_STATE__ === "object"
        ? root.__ROLESIFT_SCANNER_DEBUG_STATE__
        : { stages: {} };
      const safeStage = cleanText(stage).slice(0, 40) || "content";
      const safeDetails = sanitizeScannerDebugDetails(details);
      state.enabled = true;
      state.stages = {
        ...(state.stages || {}),
        [safeStage]: {
          ...(state.stages?.[safeStage] || {}),
          ...safeDetails,
          updatedAt: new Date().toISOString()
        }
      };
      state.lastEvent = safeStage;
      state.updatedAt = new Date().toISOString();
      root.__ROLESIFT_SCANNER_DEBUG_STATE__ = state;
    } catch {
      // Debugging must never affect extraction.
    }
  }

  function sanitizeScannerDebugDetails(details = {}) {
    const source = details && typeof details === "object" && !Array.isArray(details) ? details : {};
    const next = {};
    for (const [key, value] of Object.entries(source)) {
      if (/preview/i.test(key)) next[key] = value ? "[redacted]" : "";
      else if (Array.isArray(value)) next[key] = value.map((item) => cleanText(item).slice(0, 150)).filter(Boolean).slice(0, 20);
      else if (typeof value === "boolean") next[key] = value;
      else if (typeof value === "number") next[key] = Number.isFinite(value) ? value : 0;
      else next[key] = cleanText(value).slice(0, 240);
    }
    return next;
  }

  function isLinkedInJobDescriptionUnavailableAfterReadiness(result = {}, waitFields = {}, url = currentUrl()) {
    if (!detectLinkedInJobPage(url)) return false;
    if (result?.ok === true) return false;
    if (waitFields.readinessWaitAttempted !== true || waitFields.readinessResolved === true) return false;
    if (Number(waitFields.postWaitVisibleTextNodeAboutJobCount || 0) > 0) return false;
    if (Number(waitFields.postWaitViewportProbeAboutJobCount || 0) > 0) return false;
    if (waitFields.postWaitDocumentContainsAboutJob || waitFields.postWaitAboutTheJobFound) return false;
    const route = resolveLinkedInJobRoute(url);
    if (!route.isCollectionOrSearchRoute && !route.isDirectJobView) return false;
    const readiness = result?.readiness || result || {};
    const classifications = classifyLinkedInPostWaitCandidates(readiness);
    const safeUnavailableClasses = classifications.length > 0 && classifications.every((item) =>
      /footer|page_shell|company_promo|recommended_jobs|similar_jobs|left_job_list|zero_size|hidden|list_card|unknown_rejected/i.test(item)
    );
    const combined = cleanText([
      result.code,
      result.actionRequiredCode,
      readiness.actionRequiredCode,
      readiness.finalValidationCode,
      readiness.finalValidationReason,
      readiness.primaryExtractorRejectionReason,
      ...(readiness.topRejectedCandidateReasons || []),
      ...(readiness.warnings || [])
    ].filter(Boolean).join(" "));
    return Boolean(
      waitFields.postWaitOnlyFooterCandidatesDetected ||
      safeUnavailableClasses ||
      /only-footer|page-shell|footer|company_promo|recommended|similar|zero-size|active-detail-container-missing|about-the-job-anchor-missing/i.test(combined)
    );
  }

  function markLinkedInJobDescriptionUnavailable(result = {}, waitFields = {}, url = currentUrl()) {
    const readiness = result?.readiness || {};
    const route = resolveLinkedInJobRoute(url || readiness.sourceUrl || result.directJobUrl || "");
    const reason = "post-wait-linkedin-detail-dom-unavailable";
    const message = linkedInUnavailableMessageForEvidence(waitFields);
    const unavailableFields = {
      code: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
      actionRequiredCode: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
      error: message,
      message,
      finalAutoScanState: "job_description_unavailable",
      fallbackPrimaryAction: "paste_job_description",
      fallbackSecondaryAction: !route.isDirectJobView && (result.directJobUrl || readiness.directJobUrl) ? "open_full_job_page" : "",
      jobDescriptionUnavailableReason: reason,
      clipboardPasteAvailable: false,
      manualPasteCtaShown: true,
      directJobOpenRequired: false,
      directJobOpenIsOptional: Boolean(result.directJobOpenIsOptional || readiness.directJobOpenIsOptional),
      directJobOpenReason: reason,
      userActionLabel: "Paste job description",
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0,
      finalFailureAfterReadiness: true,
      finalValidationCode: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
      finalValidationReason: reason,
      primaryExtractorStatus: "blocked",
      primaryExtractorRejectionReason: reason,
      selectedCandidateWhy: "job-description-unavailable-after-readiness",
      activeColumnReason: reason,
      ...waitFields,
      finalAutoScanState: "job_description_unavailable",
      fallbackPrimaryAction: "paste_job_description",
      fallbackSecondaryAction: !route.isDirectJobView && (result.directJobUrl || readiness.directJobUrl) ? "open_full_job_page" : "",
      jobDescriptionUnavailableReason: reason,
      clipboardPasteAvailable: false,
      manualPasteCtaShown: true,
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
    const next = {
      ...result,
      ...unavailableFields,
      directJobUrl: result.directJobUrl || readiness.directJobUrl || ""
    };
    next.readiness = {
      ...readiness,
      ...unavailableFields,
      directJobUrl: readiness.directJobUrl || result.directJobUrl || ""
    };
    return next;
  }

  function classifyLinkedInPostWaitCandidates(readiness = {}) {
    const values = [];
    const add = (value) => {
      const cleanValue = cleanText(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      if (cleanValue && !values.includes(cleanValue)) values.push(cleanValue);
    };
    if (readiness.onlyFooterCandidatesDetected || readiness.postWaitOnlyFooterCandidatesDetected) add("page_shell_footer");
    if (Number(readiness.zeroSizeCandidateCount || 0) > 0) add("zero_size");
    if (readiness.moduleClassification) add(readiness.moduleClassification);
    (readiness.topCandidateTypes || []).forEach(add);
    (readiness.topRejectedCandidateReasons || []).forEach((reason) => add(classifyLinkedInUnavailableReason(reason)));
    (readiness.topCandidatePreviews || []).forEach((preview) => add(classifyLinkedInUnavailablePreview(preview)));
    if (!values.length) add("unknown_rejected");
    return values.slice(0, 8);
  }

  function classifyLinkedInUnavailableReason(reason = "") {
    const value = cleanText(reason);
    if (/footer|page-shell|navigation/i.test(value)) return "page_shell_footer";
    if (/zero-size|hidden|not-visible/i.test(value)) return "zero_size_hidden";
    if (/company_promo|employer|company-culture|employee-count|alumni|followers|company-profile/i.test(value)) return "company_promo";
    if (/recommended|similar|left-list|job-card|list/i.test(value)) return "recommended_jobs";
    return value || "unknown_rejected";
  }

  function classifyLinkedInUnavailablePreview(preview = "") {
    const value = cleanText(preview);
    if (!value) return "";
    if (LINKEDIN_FOOTER_CHROME_PATTERN.test(value)) return "page_shell_footer";
    if (/\b(?:employees|followers|alumni|company overview|about the company)\b/i.test(value)) return "company_promo";
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(value) || /\b(?:similar jobs|recommended jobs|more jobs)\b/i.test(value)) return "recommended_jobs";
    return "";
  }

  function linkedInIframeEvidence(doc = root.document, anchorDiagnostics = {}) {
    const iframeCount = safeQueryAll(doc, "iframe").filter((frame) => !isHidden(frame)).length;
    const samples = Array.isArray(anchorDiagnostics.elementFromPointSamples)
      ? anchorDiagnostics.elementFromPointSamples
      : [];
    const sampleIframeCount = samples.filter((sample) =>
      /^iframe$/i.test(sample?.tag || sample?.tagName || "") ||
      /^iframe$/i.test(sample?.elementPath || "")
    ).length;
    return {
      iframeProbeDetected: iframeCount > 0 || sampleIframeCount > 0,
      iframeProbeCount: Math.max(iframeCount, sampleIframeCount)
    };
  }

  function linkedInUnavailableMessageForEvidence(fields = {}) {
    const classifications = fields.postWaitCandidateClassifications || fields.frameAggregationRejectionReasons || [];
    const combined = cleanText([
      fields.finalValidationReason,
      fields.primaryExtractorRejectionReason,
      fields.jobDescriptionUnavailableReason,
      ...(Array.isArray(classifications) ? classifications : [])
    ].filter(Boolean).join(" "));
    if (fields.iframeProbeDetected) return LINKEDIN_JOB_DESCRIPTION_FRAME_ACCESS_MESSAGE;
    if (/company_promo|employer|company-profile|employee-count|alumni|followers/i.test(combined)) {
      return LINKEDIN_JOB_DESCRIPTION_COMPANY_PROMO_MESSAGE;
    }
    return LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE;
  }

  function debugLinkedInExtraction(doc = root.document, url = currentUrl()) {
    const provider = detectProvider(url, doc);
    const route = resolveLinkedInJobRoute(url);
    const currentJobId = route.currentJobId;
    const candidates = provider === "linkedin" && detectLinkedInJobPage(url, doc)
      ? collectLinkedInActiveColumnCandidates(doc, { currentJobId, route })
      : [];
    const candidateStats = linkedInCandidateStats(candidates);
    const anchorDiagnostics = provider === "linkedin" && detectLinkedInJobPage(url, doc)
      ? linkedInAboutAnchorSearchDiagnostics(doc, url)
      : linkedInAboutAnchorSearchDiagnostics(doc, url, { skipViewportProbe: true });
    const candidateDiscoveryCountBeforeFiltering = candidates.length;
    const candidateDiscoveryCountAfterFiltering = candidates.filter((candidate) => !candidate.rejected).length;
    const filteredOutVisiblePanelReasons = linkedInFilteredOutVisiblePanelReasons(candidates);
    const located = provider === "linkedin"
      ? findLinkedInJobPostingContainer(doc, url)
      : { container: null, reasons: ["not-linkedin"] };
    const selectedCandidateIndex = selectedLinkedInCandidateIndex(candidates, located);
    const extractedRaw = located.container
      ? extractLinkedInJobFromContainer(located.container, url)
      : {
          jobTitle: null,
          companyName: null,
          location: null,
          jobDescription: "",
          confidence: "low",
          confidenceReasons: located.reasons || [],
          warnings: located.rejectionReasons || []
        };
    const extracted = {
      ...extractedRaw,
      activeContainerType: located.activeContainerType || "",
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      currentJobIdFromUrl: currentJobId,
      directJobUrl: route.directJobUrl
    };
    const validation = located.container ? validateLinkedInExtraction(extracted) : { ok: false, reasons: located.reasons || [], warnings: located.rejectionReasons || [] };
    const scored = located.container
      ? scoreLinkedInExtractionConfidence({
          containerFound: true,
          selector: located.selector,
          score: located.score,
          jobTitle: extracted.jobTitle,
          companyName: extracted.companyName,
          location: extracted.location,
          jobDescription: extracted.jobDescription,
          aboutSectionFound: extracted.aboutSectionFound,
          collapsedControlDetected: extracted.collapsedControlDetected,
          contaminated: !validation.ok,
          contaminationReasons: validation.reasons
        })
      : { confidence: "low", confidenceReasons: located.reasons || [], warnings: located.rejectionReasons || [] };
    const fallback = {
      accepted: false,
      sourceType: "",
      textLength: 0,
      preview: "",
      positiveReasons: [],
      negativeReasons: located.rejectionReasons || [],
      contaminationReasons: [],
      confidenceScore: 0,
      fallbackWeakRoleSpecSignalsDetected: validation.reasons?.includes("weak-role-spec-evidence") || false,
      employerOverviewDetected: extracted.employerOverviewDetected || false,
      employerOverviewScore: extracted.employerOverviewScore || 0,
      employerOverviewReasons: extracted.employerOverviewReasons || [],
      roleSpecSignalCount: extracted.roleSpecSignalCount || 0,
      roleSpecSignalScore: extracted.roleSpecSignalScore || 0,
      roleSpecSignals: extracted.roleSpecSignals || [],
      structuralJobBodyScore: extracted.structuralJobBodyScore || 0,
      structuralJobBodyReasons: extracted.structuralJobBodyReasons || [],
      activePanelProximityScore: extracted.activePanelProximityScore || 0,
      weakIdentityPenalty: 0,
      moduleClassification: extracted.moduleClassification || "",
      moduleContaminationScore: extracted.moduleContaminationScore || 0,
      candidateAcceptanceGates: extracted.candidateAcceptanceGates || [],
      failedAcceptanceGates: validation.reasons || [],
      selectedCandidateWhy: validation.ok ? linkedInSelectedCandidateWhy(extracted.selectedExtractionPath || linkedInSelectedExtractionPathForContainer(located, route)) : `rejected-${(validation.reasons || []).join("-") || "about-anchor-validation"}`
    };
    const selectedExtractionPath = located.container && validation.ok && scored.confidence !== "low"
      ? linkedInSelectedExtractionPathForContainer(located, route)
      : "rejected";
    const failureStatus = selectedExtractionPath === "rejected"
      ? linkedInDebugFailureStatus({ located, extracted, validation, scored })
      : { finalFailureLayer: "", finalFailureCode: "", finalFailureReason: "" };
    const aboutJobFound = Boolean(
      extracted.aboutTheJobFound ||
      extracted.aboutSectionFound ||
      anchorDiagnostics.visibleTextNodeAboutJobCount > 0 ||
      anchorDiagnostics.viewportProbeAboutJobCount > 0 ||
      linkedInAboutJobExistsInDocument(doc)
    );
    const directJobOpenOffered = shouldRequireLinkedInDirectJobOpen(route, located, located.container ? extracted : null);
    const directJobOpenReasonValue = directJobOpenOffered ? directJobOpenReason(located, located.container ? extracted : null) : "";
    const report = {
      contentScriptLoaded: true,
      helperVersion: HELPER_VERSION,
      url,
      provider,
      currentJobId: currentJobId || null,
      currentJobIdFromUrl: currentJobId || null,
      routeType: route.routeType,
      directJobUrl: route.directJobUrl,
      directJobOpenRequired: false,
      directJobOpenIsOptional: directJobOpenOffered,
      directJobOpenReason: directJobOpenReasonValue,
      isDirectJobView: route.isDirectJobView,
      isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
      extractionMode: linkedInExtractionMode(route),
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: located.activeContainerType || "rejected",
      rightColumnRequired: linkedInRightColumnRequired(route),
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: located.aboutTheJobSearchScope || located.path || located.selector || "",
      aboutAnchorSearchAttempted: Boolean(located.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: anchorDiagnostics.rawDocumentTextContainsAboutJob,
      treeWalkerTextContainsAboutJob: anchorDiagnostics.treeWalkerTextContainsAboutJob,
      visibleTextNodeAboutJobCount: anchorDiagnostics.visibleTextNodeAboutJobCount,
      visibleAboutJobAnchors: anchorDiagnostics.visibleAboutJobAnchors,
      rejectedAboutJobAnchors: anchorDiagnostics.rejectedAboutJobAnchors,
      anchorSearchRoot: anchorDiagnostics.anchorSearchRoot,
      anchorSearchMethod: anchorDiagnostics.anchorSearchMethod,
      textNodesScannedCount: anchorDiagnostics.textNodesScannedCount,
      textNodesVisibleCount: anchorDiagnostics.textNodesVisibleCount,
      candidateDiscoveryCountBeforeFiltering,
      candidateDiscoveryCountAfterFiltering,
      filteredOutVisiblePanelReasons,
      possibleRightPanelTextPreview: anchorDiagnostics.possibleRightPanelTextPreview,
      elementFromPointSamples: anchorDiagnostics.elementFromPointSamples,
      viewportRightPanelProbe: anchorDiagnostics.viewportRightPanelProbe,
      onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
      zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
      actionRequiredCode: directJobOpenOffered ? LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE : "",
      userActionLabel: directJobOpenOffered ? "Open full job page" : "",
      activeDomJobId: located.activeDomJobId || "",
      activeJobIdFromDom: located.activeDomJobId || "",
      activeJobIdMismatch: Boolean(located.activeJobIdMismatch),
      rejectedCandidateCount: located.rejectedCandidateCount || 0,
      topRejectedCandidateReasons: located.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: located.topRejectedCandidatePreview || "",
      topCandidatePreviews: topLinkedInCandidatePreviews(candidates),
      topCandidateScores: topLinkedInCandidateScores(candidates),
      topCandidateTypes: topLinkedInCandidateTypes(candidates),
      documentReadyState: cleanText(doc?.readyState || root.document?.readyState || ""),
      aboutJobFound,
      aboutTheJobFound: Boolean(extracted.aboutTheJobFound),
      aboutTheJobAnchorPath: extracted.aboutTheJobAnchorPath || located.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: extracted.aboutTheJobAnchorPreview || located.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || located.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || located.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || located.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || located.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || located.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || located.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || located.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || located.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || located.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: Number(extracted.extractedAboutJobLength || cleanText(extracted.jobDescription || "").length || 0),
      extractedAboutJobPreview: extracted.extractedAboutJobPreview || cleanText(extracted.jobDescription || "").slice(0, 150),
      aboutJobStopBoundary: extracted.aboutJobStopBoundary || "",
      documentContainsAboutJob: aboutJobFound,
      documentContainsJobDescription: documentContainsJobDescriptionAnchor(doc),
      extractorFunctionCalled: true,
      candidateCount: candidates.length,
      candidateTextLengths: candidates
        .slice()
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
        .map((candidate) => cleanText(candidate.text || "").length),
      candidates: detailedLinkedInCandidateSummaries(candidates),
      selectedCandidateIndex,
      selectedContainerFound: Boolean(located.container),
      activePanelFound: Boolean(located.container),
      activePanelReason: directJobOpenReasonValue || (located.reasons || []).join(", ") || "",
      activePanelTextLength: located.selectedCandidate?.textLength || 0,
      activePanelPreview: located.selectedCandidate?.preview || "",
      activePanelDomPathPreview: located.path || located.selector || "",
      selectedCandidatePath: located.path || located.selector || "",
      selectedContainerPath: located.path || located.selector || "",
      selectedContainerReason: (located.reasons || []).join(", ") || "",
      selectedCandidateType: located.candidateSourceType || "",
      selectedCandidate: located.selectedCandidate || null,
      extraction: {
        title: extracted.jobTitle || null,
        company: extracted.companyName || null,
        location: extracted.location || null,
        descriptionLength: cleanText(extracted.jobDescription || "").length,
        descriptionPreview: cleanText(extracted.jobDescription || "").slice(0, 150),
        descriptionSourceSelector: extracted.descriptionSourceSelector || "",
        descriptionSourcePath: extracted.descriptionSourcePath || "",
        descriptionSourceCategory: extracted.descriptionSourceCategory || "",
        descriptionRawLength: extracted.descriptionRawLength || 0,
        descriptionCleanedLength: extracted.descriptionCleanedLength || 0,
        descriptionPositiveScore: extracted.descriptionPositiveScore || 0,
        descriptionPositiveReasons: extracted.descriptionPositiveReasons || [],
        descriptionRejectionReasons: extracted.descriptionRejectionReasons || [],
        descriptionCandidateCount: extracted.descriptionCandidateCount || 0,
        descriptionCandidateTextLengths: extracted.descriptionCandidateTextLengths || [],
        descriptionFound: cleanText(extracted.jobDescription || "").length >= MIN_EXTRACTED_JOB_CHARS,
        showMoreDetected: Boolean(extracted.collapsedControlDetected),
        confidence: scored.confidence,
        rejectionReasons: [...new Set([...(located.rejectionReasons || []), ...(validation.reasons || [])])],
        contaminationReasons: [...new Set([...(validation.reasons || []), ...(validation.warnings || [])])],
        contaminationScore: validation.contaminationScore || 0,
        linkedInExtractionRejectedReason: selectedExtractionPath === "rejected" ? linkedInRejectedReasonFromReasons(validation.reasons, validation.warnings) : "",
        primaryExtractorStatus: validation.ok && scored.confidence !== "low" ? "accepted" : "rejected",
        primaryExtractorRejectionReason: validation.ok ? (scored.confidence === "low" ? scored.confidenceReasons.join(", ") : "") : validation.reasons.join(", "),
        fallbackExtractorStatus: "disabled",
        fallbackExtractorUsed: false,
        broadDomFallbackUsed: false,
        fallbackSourceType: fallback.sourceType || "",
        fallbackTextLength: fallback.textLength || 0,
        fallbackPreview: fallback.preview || "",
        fallbackPositiveReasons: fallback.positiveReasons || [],
        fallbackNegativeReasons: fallback.negativeReasons || [],
        fallbackContaminationReasons: fallback.contaminationReasons || [],
        fallbackConfidenceScore: fallback.confidenceScore || 0,
        fallbackWeakRoleSpecSignalsDetected: fallback.fallbackWeakRoleSpecSignalsDetected || false,
        employerOverviewDetected: fallback.employerOverviewDetected || false,
        employerOverviewScore: fallback.employerOverviewScore || 0,
        employerOverviewReasons: fallback.employerOverviewReasons || [],
        roleSpecSignalCount: fallback.roleSpecSignalCount || 0,
        roleSpecSignalScore: fallback.roleSpecSignalScore || 0,
        roleSpecSignals: fallback.roleSpecSignals || [],
        structuralJobBodyScore: fallback.structuralJobBodyScore || 0,
        structuralJobBodyReasons: fallback.structuralJobBodyReasons || [],
        activePanelProximityScore: fallback.activePanelProximityScore || 0,
        weakIdentityPenalty: fallback.weakIdentityPenalty || 0,
        moduleClassification: fallback.moduleClassification || "",
        moduleContaminationScore: fallback.moduleContaminationScore || 0,
        candidateAcceptanceGates: fallback.candidateAcceptanceGates || [],
        failedAcceptanceGates: fallback.failedAcceptanceGates || [],
        selectedCandidateAccepted: selectedExtractionPath !== "rejected",
        selectedCandidateWhy: isLinkedInAcceptedAboutJobPath(selectedExtractionPath) ? linkedInSelectedCandidateWhy(selectedExtractionPath) : fallback.selectedCandidateWhy || "",
        selectedCandidatePositiveReasons: located.selectedCandidate?.positiveReasons || [],
        selectedCandidateNegativeReasons: fallback.negativeReasons || [],
        selectedCandidateRejectionReasons: located.selectedCandidate?.rejectionReasons || validation.reasons || [],
        selectedExtractionPath,
        extractionMode: extracted.extractionMode || linkedInExtractionMode(route),
        aboutAnchorSearchAttempted: Boolean(extracted.aboutAnchorSearchAttempted || located.aboutAnchorSearchAttempted),
        aboutTheJobFound: Boolean(extracted.aboutTheJobFound),
        aboutTheJobAnchorPath: extracted.aboutTheJobAnchorPath || "",
        aboutTheJobAnchorPreview: extracted.aboutTheJobAnchorPreview || "",
        aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || located.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || located.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || located.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || located.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || located.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || located.aboutTheJobParentCandidates || [],
        aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || located.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || located.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || located.aboutTheJobContainerTextLength || 0),
        extractedAboutJobLength: extracted.extractedAboutJobLength || 0,
	        extractedAboutJobPreview: extracted.extractedAboutJobPreview || "",
	        aboutJobStopBoundary: extracted.aboutJobStopBoundary || "",
	        titleSource: extracted.titleSource || "",
	        companySource: extracted.companySource || ""
      }
    };
    report.finalFailureLayer = directJobOpenOffered ? "content" : failureStatus.finalFailureLayer;
    report.finalFailureCode = directJobOpenOffered ? LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE : failureStatus.finalFailureCode;
    report.finalFailureReason = directJobOpenOffered ? directJobOpenReasonValue : failureStatus.finalFailureReason;
    if (report.aboutJobFound && !report.selectedContainerFound) {
      report.selectedContainerReason = cleanText([
        report.selectedContainerReason,
        "About the job exists in page text, but no valid active container was selected."
      ].filter(Boolean).join(" "));
    }
    updateScannerDebugState("content", {
      contentScriptLoaded: report.contentScriptLoaded,
      helperVersion: report.helperVersion,
      currentUrl: report.url,
      providerDetected: report.provider,
      currentJobId: report.currentJobId || "",
      currentJobIdFromUrl: report.currentJobIdFromUrl || report.currentJobId || "",
      routeType: report.routeType || "",
      directJobUrl: report.directJobUrl || "",
      directJobOpenRequired: Boolean(report.directJobOpenRequired),
      directJobOpenIsOptional: Boolean(report.directJobOpenIsOptional),
      directJobOpenReason: report.directJobOpenReason || "",
      isDirectJobView: Boolean(report.isDirectJobView),
      isCollectionOrSearchRoute: Boolean(report.isCollectionOrSearchRoute),
      extractionMode: report.extractionMode || "",
      directJobLayoutMode: report.directJobLayoutMode || "",
      activeContainerType: report.activeContainerType || "",
      rightColumnRequired: Boolean(report.rightColumnRequired),
      rightColumnSkippedReason: report.rightColumnSkippedReason || "",
      aboutTheJobSearchScope: report.aboutTheJobSearchScope || "",
      aboutAnchorSearchAttempted: Boolean(report.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(report.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(report.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(report.visibleTextNodeAboutJobCount || 0),
      visibleAboutJobAnchors: report.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: report.rejectedAboutJobAnchors || [],
      anchorSearchRoot: report.anchorSearchRoot || "",
      anchorSearchMethod: report.anchorSearchMethod || "",
      textNodesScannedCount: Number(report.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(report.textNodesVisibleCount || 0),
      candidateDiscoveryCountBeforeFiltering: Number(report.candidateDiscoveryCountBeforeFiltering || 0),
      candidateDiscoveryCountAfterFiltering: Number(report.candidateDiscoveryCountAfterFiltering || 0),
      filteredOutVisiblePanelReasons: report.filteredOutVisiblePanelReasons || [],
      possibleRightPanelTextPreview: report.possibleRightPanelTextPreview || "",
      elementFromPointSamples: report.elementFromPointSamples || [],
      viewportRightPanelProbe: report.viewportRightPanelProbe || {},
      onlyFooterCandidatesDetected: Boolean(report.onlyFooterCandidatesDetected),
      zeroSizeCandidateCount: Number(report.zeroSizeCandidateCount || 0),
      actionRequiredCode: report.actionRequiredCode || "",
      userActionLabel: report.userActionLabel || "",
      activeDomJobId: report.activeDomJobId || "",
      activeJobIdFromDom: report.activeJobIdFromDom || report.activeDomJobId || "",
      activeJobIdMismatch: Boolean(report.activeJobIdMismatch),
      rejectedCandidateCount: report.rejectedCandidateCount,
      topRejectedCandidateReasons: report.topRejectedCandidateReasons,
      topRejectedCandidatePreview: report.topRejectedCandidatePreview,
      topCandidatePreviews: report.topCandidatePreviews,
      topCandidateScores: report.topCandidateScores,
      topCandidateTypes: report.topCandidateTypes,
      documentReadyState: report.documentReadyState,
      documentContainsAboutJob: report.documentContainsAboutJob,
      documentContainsJobDescription: report.documentContainsJobDescription,
      extractorFunctionCalled: true,
      candidateContainerCount: report.candidateCount,
      candidateTextLengths: report.candidateTextLengths,
      selectedCandidateFound: report.selectedContainerFound,
      activePanelFound: report.activePanelFound,
      activePanelReason: report.activePanelReason,
      activePanelTextLength: report.activePanelTextLength,
      activePanelPreview: report.activePanelPreview,
      activePanelDomPathPreview: report.activePanelDomPathPreview || "",
      activeColumnFound: report.activePanelFound,
      activeColumnReason: report.activePanelReason,
      activeColumnTextLength: report.activePanelTextLength,
      activeColumnDomPathPreview: report.activePanelDomPathPreview || "",
      aboutTheJobFound: Boolean(report.extraction.aboutTheJobFound),
      aboutTheJobAnchorPath: report.extraction.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: report.extraction.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: report.extraction.aboutTheJobAnchorBoundingBox || report.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: report.extraction.aboutTheJobAnchorVisibility || report.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(report.extraction.aboutAnchorOnlyNodeTextLength || report.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: report.extraction.aboutTheJobSelectedParentPath || report.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(report.extraction.aboutTheJobSelectedParentTextLength || report.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: report.extraction.aboutTheJobParentCandidates || report.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: report.extraction.aboutTheJobContainerPath || report.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: report.extraction.aboutTheJobContainerTag || report.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(report.extraction.aboutTheJobContainerTextLength || report.aboutTheJobContainerTextLength || 0),
      extractedAboutJobLength: report.extraction.extractedAboutJobLength || report.extraction.descriptionLength,
      extractedAboutJobPreview: report.extraction.extractedAboutJobPreview || report.extraction.descriptionPreview,
      aboutJobStopBoundary: report.extraction.aboutJobStopBoundary || "",
      selectedCandidatePath: report.selectedCandidatePath,
      candidateDomPathPreview: report.selectedCandidate?.domPathPreview || report.selectedCandidatePath || "",
      candidateNearbyHeading: report.selectedCandidate?.nearbyHeading || "",
      candidateAncestorLabels: report.selectedCandidate?.ancestorLabels || [],
      selectedCandidateReason: report.selectedContainerReason,
      selectedCandidateType: report.selectedCandidateType,
      selectedCandidatePositiveReasons: report.extraction.selectedCandidatePositiveReasons,
      selectedCandidateNegativeReasons: report.extraction.selectedCandidateNegativeReasons,
      selectedCandidateRejectionReasons: report.extraction.selectedCandidateRejectionReasons,
      selectedCandidateTag: report.selectedCandidate?.tag || "",
      selectedCandidateClassName: report.selectedCandidate?.className || "",
      selectedCandidateTextLength: report.selectedCandidate?.textLength || 0,
      selectedCandidatePreview: report.selectedCandidate?.preview || "",
      titleFound: Boolean(report.extraction.title),
      titleValue: report.extraction.title || "",
      titleSource: report.extraction.titleSource || (report.extraction.title ? "active-column-header" : ""),
      companyFound: Boolean(report.extraction.company),
      companyValue: report.extraction.company || "",
      companySource: report.extraction.companySource || (report.extraction.company ? "active-column-header" : ""),
      locationFound: Boolean(report.extraction.location),
      descriptionLength: report.extraction.descriptionLength,
      descriptionPreview: report.extraction.descriptionPreview,
      descriptionSourceSelector: report.extraction.descriptionSourceSelector,
      descriptionSourcePath: report.extraction.descriptionSourcePath,
      descriptionSourceCategory: report.extraction.descriptionSourceCategory,
      descriptionRawLength: report.extraction.descriptionRawLength,
      descriptionCleanedLength: report.extraction.descriptionCleanedLength,
      descriptionPositiveScore: report.extraction.descriptionPositiveScore,
      descriptionPositiveReasons: report.extraction.descriptionPositiveReasons,
      descriptionRejectionReasons: report.extraction.descriptionRejectionReasons,
      descriptionCandidateCount: report.extraction.descriptionCandidateCount,
      descriptionCandidateTextLengths: report.extraction.descriptionCandidateTextLengths,
      descriptionFound: report.extraction.descriptionFound,
      collapsedDescriptionDetected: report.extraction.showMoreDetected,
      showMoreDetected: report.extraction.showMoreDetected,
      primaryExtractorStatus: report.extraction.primaryExtractorStatus,
      primaryExtractorRejectionReason: report.extraction.primaryExtractorRejectionReason,
      fallbackExtractorStatus: report.extraction.fallbackExtractorStatus,
      fallbackExtractorUsed: report.extraction.fallbackExtractorUsed,
      broadDomFallbackUsed: Boolean(report.extraction.broadDomFallbackUsed),
      fallbackSourceType: report.extraction.fallbackSourceType,
      fallbackTextLength: report.extraction.fallbackTextLength,
      fallbackPreview: report.extraction.fallbackPreview,
      fallbackPositiveReasons: report.extraction.fallbackPositiveReasons,
      fallbackNegativeReasons: report.extraction.fallbackNegativeReasons,
      fallbackContaminationReasons: report.extraction.fallbackContaminationReasons,
      fallbackConfidenceScore: report.extraction.fallbackConfidenceScore,
      fallbackWeakRoleSpecSignalsDetected: report.extraction.fallbackWeakRoleSpecSignalsDetected,
      employerOverviewDetected: report.extraction.employerOverviewDetected,
      employerOverviewScore: report.extraction.employerOverviewScore,
      employerOverviewReasons: report.extraction.employerOverviewReasons,
      roleSpecSignalCount: report.extraction.roleSpecSignalCount,
      roleSpecSignalScore: report.extraction.roleSpecSignalScore,
      roleSpecSignals: report.extraction.roleSpecSignals,
      structuralJobBodyScore: report.extraction.structuralJobBodyScore,
      structuralJobBodyReasons: report.extraction.structuralJobBodyReasons,
      activePanelProximityScore: report.extraction.activePanelProximityScore,
      weakIdentityPenalty: report.extraction.weakIdentityPenalty,
      moduleClassification: report.extraction.moduleClassification,
      moduleContaminationScore: report.extraction.moduleContaminationScore,
      candidateAcceptanceGates: report.extraction.candidateAcceptanceGates,
      failedAcceptanceGates: report.extraction.failedAcceptanceGates,
      selectedCandidateAccepted: report.extraction.selectedCandidateAccepted,
      selectedCandidateWhy: report.extraction.selectedCandidateWhy,
      selectedExtractionPath: report.extraction.selectedExtractionPath,
      scanInputMode: "auto_current_job",
      confidence: report.extraction.confidence,
      rejectionReasons: report.extraction.rejectionReasons,
      contaminationReasons: report.extraction.contaminationReasons,
      contaminationScore: report.extraction.contaminationScore,
      linkedInExtractionRejectedReason: report.extraction.linkedInExtractionRejectedReason,
      contaminationDetected: Boolean(report.extraction.contaminationReasons?.length),
      broadDomFallbackUsed: Boolean(report.extraction.broadDomFallbackUsed),
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0,
      finalValidationLayer: report.finalFailureLayer || (isLinkedInAcceptedAboutJobPath(report.extraction.selectedExtractionPath) ? "content" : ""),
      finalValidationCode: report.finalFailureCode || (isLinkedInAcceptedAboutJobPath(report.extraction.selectedExtractionPath) ? "accepted" : ""),
      finalValidationReason: report.finalFailureReason || "",
      finalFailureLayer: report.finalFailureLayer,
      finalFailureCode: report.finalFailureCode,
      finalFailureReason: report.finalFailureReason,
      contentExtractorStatus: report.finalFailureCode ? "blocked" : "accepted"
    });
    return report;
  }

  function createLinkedInExtractionSnapshot(doc = root.document, url = currentUrl(), context = {}) {
    const route = resolveLinkedInJobRoute(url);
    const currentJobId = route.currentJobId;
    const candidates = detectLinkedInJobPage(url, doc)
      ? collectLinkedInActiveColumnCandidates(doc, { currentJobId, route })
      : [];
    const candidateStats = linkedInCandidateStats(candidates);
    const anchorDiagnostics = detectLinkedInJobPage(url, doc)
      ? linkedInAboutAnchorSearchDiagnostics(doc, url)
      : linkedInAboutAnchorSearchDiagnostics(doc, url, { skipViewportProbe: true });
    const candidateDiscoveryCountBeforeFiltering = candidates.length;
    const candidateDiscoveryCountAfterFiltering = candidates.filter((candidate) => !candidate.rejected).length;
    const filteredOutVisiblePanelReasons = linkedInFilteredOutVisiblePanelReasons(candidates);
    const located = detectLinkedInJobPage(url, doc)
      ? findLinkedInJobPostingContainer(doc, url)
      : { container: null, reasons: ["not-linkedin-job-page"], rejectionReasons: [] };
    const extracted = located.container
      ? extractLinkedInJobFromContainer(located.container, url)
      : { jobTitle: "", companyName: "", location: "", jobDescription: "" };
    const validation = located.container ? validateLinkedInExtraction(extracted) : { ok: false, reasons: located.reasons || [], warnings: located.rejectionReasons || [] };
    const selectedText = cleanText(extracted.jobDescription || "");
    const activePanelNode = located.container?.root || located.container || null;
    const activePanelCandidate = candidates.find((candidate) =>
      cleanText(candidate.path || candidate.selector || "") === cleanText(located.path || located.selector || "")
    ) || null;
    const activePanelCandidateId = linkedInSnapshotCandidateId(activePanelCandidate || located.selectedCandidate, activePanelCandidate ? candidates.indexOf(activePanelCandidate) : -1);
    const header = {
      jobTitle: extracted.jobTitle || "",
      companyName: extracted.companyName || "",
      location: extracted.location || ""
    };
    const directJobOpenOffered = shouldRequireLinkedInDirectJobOpen(route, located, located.container ? extracted : null);
    const snapshot = {
      schemaVersion: "rolesift_linkedin_extraction_snapshot_v1",
      build: {
        buildId: cleanText(context.buildId || ""),
        popupBundleVersion: cleanText(context.popupBundleVersion || ""),
        helperVersion: HELPER_VERSION
      },
      context: {
        sourceUrl: url,
        hostname: hostnameFromUrl(url),
        routeType: route.routeType,
        currentJobIdFromUrl: currentJobId,
        directJobUrl: route.directJobUrl,
        directJobOpenRequired: false,
        directJobOpenIsOptional: directJobOpenOffered,
        directJobOpenReason: directJobOpenOffered
          ? directJobOpenReason(located, located.container ? extracted : null)
          : "",
        isDirectJobView: route.isDirectJobView,
        isCollectionOrSearchRoute: route.isCollectionOrSearchRoute,
        directJobLayoutMode: linkedInLayoutMode(route),
        activeContainerType: located.activeContainerType || "rejected",
        rightColumnRequired: linkedInRightColumnRequired(route),
        rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
        aboutTheJobSearchScope: located.aboutTheJobSearchScope || located.path || located.selector || "",
        extractionMode: linkedInExtractionMode(route),
        aboutAnchorSearchAttempted: Boolean(located.aboutAnchorSearchAttempted),
        aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || located.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || located.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || located.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || located.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || located.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || located.aboutTheJobParentCandidates || [],
        aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || located.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || located.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || located.aboutTheJobContainerTextLength || 0),
        rawDocumentTextContainsAboutJob: anchorDiagnostics.rawDocumentTextContainsAboutJob,
        treeWalkerTextContainsAboutJob: anchorDiagnostics.treeWalkerTextContainsAboutJob,
        visibleTextNodeAboutJobCount: anchorDiagnostics.visibleTextNodeAboutJobCount,
        visibleAboutJobAnchors: anchorDiagnostics.visibleAboutJobAnchors,
        rejectedAboutJobAnchors: anchorDiagnostics.rejectedAboutJobAnchors,
        anchorSearchRoot: anchorDiagnostics.anchorSearchRoot,
        anchorSearchMethod: anchorDiagnostics.anchorSearchMethod,
        textNodesScannedCount: anchorDiagnostics.textNodesScannedCount,
        textNodesVisibleCount: anchorDiagnostics.textNodesVisibleCount,
        candidateDiscoveryCountBeforeFiltering,
        candidateDiscoveryCountAfterFiltering,
        filteredOutVisiblePanelReasons,
        possibleRightPanelTextPreview: anchorDiagnostics.possibleRightPanelTextPreview,
        elementFromPointSamples: anchorDiagnostics.elementFromPointSamples,
        viewportRightPanelProbe: anchorDiagnostics.viewportRightPanelProbe,
        onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
        zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
        actionRequiredCode: directJobOpenOffered
          ? LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE
          : "",
        userActionLabel: directJobOpenOffered ? "Open full job page" : "",
        timestamp: new Date().toISOString()
      },
      viewport: linkedInSnapshotViewport(doc),
      jobIdEvidence: linkedInSnapshotJobIdEvidence(doc, currentJobId),
      anchorSearchDiagnostics: anchorDiagnostics,
      candidateContainers: candidates
        .slice()
        .sort((a, b) => b.score - a.score)
        .slice(0, 20)
        .map((candidate, index) => linkedInSnapshotCandidate(candidate, index)),
      activePanelResolution: {
        activePanelFound: Boolean(located.container),
        activePanelCandidateId,
        activePanelReason: (located.reasons || []).join(", "),
        activePanelDomPathPreview: located.path || located.selector || "",
        activePanelTextLength: located.selectedCandidate?.textLength || cleanText(readLinkedInLocatorText(activePanelNode)).length || 0,
        activePanelPreview: located.selectedCandidate?.preview || cleanText(readLinkedInLocatorText(activePanelNode)).slice(0, 150),
        activePanelBoundingBox: safeBoundingBox(activePanelNode),
        activePanelConfidenceScore: Math.round(located.score || 0),
        onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
        zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
        candidateDiscoveryCountBeforeFiltering,
        candidateDiscoveryCountAfterFiltering,
        filteredOutVisiblePanelReasons,
        failedPanelCandidates: candidates
          .filter((candidate) => candidate.rejected)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map((candidate, index) => ({
            candidateId: linkedInSnapshotCandidateId(candidate, index),
            preview: cleanText(candidate.text || "").slice(0, 150),
            reasons: (candidate.rejectionReasons || candidate.reasons || []).slice(0, 8)
          }))
      },
      headerBodyExtraction: {
        titleCandidates: linkedInSnapshotTitleCandidates(activePanelNode || doc),
        companyCandidates: linkedInSnapshotCompanyCandidates(activePanelNode || doc),
        bodySectionCandidates: linkedInSnapshotBodyCandidates(activePanelNode, header),
        selectedTitle: header.jobTitle || "",
        selectedCompany: header.companyName || "",
        selectedBodyPreview: selectedText.slice(0, 150),
        selectedBodyLength: selectedText.length,
        roleSpecSignalScore: linkedInRoleSpecSignalScore(selectedText),
        roleSpecSignals: linkedInRoleSpecSignals(selectedText),
        employerOverviewScore: linkedInEmployerOverviewAnalysis(selectedText, header).score,
        employerOverviewReasons: linkedInEmployerOverviewAnalysis(selectedText, header).reasons,
        structuralJobBodyScore: linkedInFallbackStructuralJobBodyAnalysis(extracted, { containerResult: located }, selectedText).score,
        structuralJobBodyReasons: linkedInFallbackStructuralJobBodyAnalysis(extracted, { containerResult: located }, selectedText).reasons,
        aboutTheJobFound: Boolean(extracted.aboutTheJobFound),
        aboutTheJobAnchorPath: extracted.aboutTheJobAnchorPath || "",
        aboutTheJobAnchorPreview: extracted.aboutTheJobAnchorPreview || "",
        aboutTheJobAnchorBoundingBox: extracted.aboutTheJobAnchorBoundingBox || located.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: extracted.aboutTheJobAnchorVisibility || located.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(extracted.aboutAnchorOnlyNodeTextLength || located.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: extracted.aboutTheJobSelectedParentPath || located.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(extracted.aboutTheJobSelectedParentTextLength || located.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidates: extracted.aboutTheJobParentCandidates || located.aboutTheJobParentCandidates || [],
        aboutTheJobContainerPath: extracted.aboutTheJobContainerPath || located.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: extracted.aboutTheJobContainerTag || located.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(extracted.aboutTheJobContainerTextLength || located.aboutTheJobContainerTextLength || 0),
        extractedAboutJobLength: extracted.extractedAboutJobLength || selectedText.length,
        extractedAboutJobPreview: extracted.extractedAboutJobPreview || selectedText.slice(0, 150),
        aboutJobStopBoundary: extracted.aboutJobStopBoundary || "",
        selectedExtractionPath: validation.ok ? linkedInSelectedExtractionPathForContainer(located, route) : "rejected",
        finalValidationCode: validation.ok ? "accepted" : "LINKEDIN_ABOUT_JOB_VALIDATION_FAILED",
        finalValidationReason: validation.ok ? "" : [...new Set([...(validation.reasons || []), ...(validation.warnings || [])])].join(", ")
      },
      replay: replayLinkedInExtractionSnapshot({
        candidateContainers: candidates
          .slice()
          .sort((a, b) => b.score - a.score)
          .slice(0, 20)
          .map((candidate, index) => linkedInSnapshotCandidate(candidate, index)),
        activePanelResolution: {
          activePanelFound: Boolean(located.container),
          activePanelCandidateId
        },
        headerBodyExtraction: {
          selectedTitle: header.jobTitle || "",
          selectedCompany: header.companyName || "",
          selectedBodyLength: selectedText.length,
          roleSpecSignalScore: linkedInRoleSpecSignalScore(selectedText),
          structuralJobBodyScore: linkedInFallbackStructuralJobBodyAnalysis(extracted, { containerResult: located }, selectedText).score,
          employerOverviewScore: linkedInEmployerOverviewAnalysis(selectedText, header).score
        }
      })
    };
    return snapshot;
  }

  function linkedInSnapshotViewport(doc = root.document) {
    const scrollElement = doc?.scrollingElement || doc?.documentElement || doc?.body || {};
    return {
      width: Number(root.innerWidth || doc?.documentElement?.clientWidth || 0),
      height: Number(root.innerHeight || doc?.documentElement?.clientHeight || 0),
      scrollX: Number(root.scrollX || root.pageXOffset || 0),
      scrollY: Number(root.scrollY || root.pageYOffset || scrollElement.scrollTop || 0),
      visibleMainRegions: safeQueryAll(doc, "main, [role='main'], section")
        .filter((node) => node && !isHidden(node))
        .slice(0, 10)
        .map((node, index) => ({
          id: `main-${index + 1}`,
          tagName: String(node.tagName || node.nodeName || "").toLowerCase(),
          className: cleanText(node.className || node.getAttribute?.("class") || "").slice(0, 120),
          domPathPreview: describeLinkedInNodePath(node, "main-region"),
          boundingClientRect: safeBoundingBox(node),
          visible: isVisibleCandidateNode(node),
          scrollable: isScrollableNode(node)
        }))
    };
  }

  function linkedInSnapshotJobIdEvidence(doc = root.document, currentJobId = "") {
    const visibleJobHrefs = safeQueryAll(doc, "a[href*='/jobs/view/'], a[href*='currentJobId'], a[href*='/jobs/collections/']")
      .filter((node) => node && !isHidden(node))
      .slice(0, 40)
      .map((node, index) => {
        const href = cleanText(node.href || node.getAttribute?.("href") || "").slice(0, 220);
        return {
          id: `href-${index + 1}`,
          href,
          containsCurrentJobId: Boolean(currentJobId && href.includes(currentJobId)),
          textPreview: cleanText(node.innerText || node.textContent || "").slice(0, 150),
          domPathPreview: describeLinkedInNodePath(node, "job-link"),
          boundingClientRect: safeBoundingBox(node)
        };
      });
    const activeCardIndicators = safeQueryAll(doc, "[aria-current='true'], [aria-selected='true'], [class*='selected' i], [class*='active' i]")
      .filter((node) => node && !isHidden(node))
      .slice(0, 20)
      .map((node, index) => ({
        id: `active-card-${index + 1}`,
        activeDomJobId: activeLinkedInJobIdFromNode(node) || "",
        ariaCurrent: cleanText(node.getAttribute?.("aria-current") || ""),
        ariaSelected: cleanText(node.getAttribute?.("aria-selected") || ""),
        textPreview: readLinkedInLocatorText(node).slice(0, 150),
        domPathPreview: describeLinkedInNodePath(node, "active-card"),
        boundingClientRect: safeBoundingBox(node)
      }));
    const visibleJobIds = [...new Set([
      ...visibleJobHrefs.map((item) => {
        const match = item.href.match(/(?:currentJobId=|\/jobs\/view\/)(\d{4,})/i);
        return match?.[1] || "";
      }),
      ...activeCardIndicators.map((item) => item.activeDomJobId)
    ].filter(Boolean))].slice(0, 20);
    return {
      visibleJobHrefs,
      visibleJobIds,
      activeCardIndicators,
      currentJobIdMismatchFlags: currentJobId ? visibleJobIds.filter((id) => id && id !== currentJobId).slice(0, 10) : []
    };
  }

  function linkedInSnapshotCandidate(candidate = {}, index = 0) {
    const node = candidate.node || null;
    const text = cleanText(candidate.text || readLinkedInLocatorText(node) || "");
    const classification = classifyLinkedInSnapshotModule(candidate);
    return {
      candidateId: linkedInSnapshotCandidateId(candidate, index),
      candidateType: candidate.candidateSourceType || linkedInCandidateSourceType(node, candidate.selector, text),
      activeContainerType: candidate.activeContainerType || "",
      rightColumnRequired: Boolean(candidate.rightColumnRequired),
      rightColumnSkippedReason: candidate.rightColumnSkippedReason || "",
      tagName: String(node?.tagName || node?.nodeName || "").toLowerCase(),
      className: cleanText(node?.className || node?.getAttribute?.("class") || "").slice(0, 160),
      id: cleanText(node?.id || node?.getAttribute?.("id") || "").slice(0, 80),
      role: cleanText(node?.getAttribute?.("role") || "").slice(0, 80),
      ariaLabel: cleanText(node?.getAttribute?.("aria-label") || "").slice(0, 120),
      domPathPreview: candidate.path || describeLinkedInNodePath(node, candidate.selector || ""),
      boundingClientRect: safeBoundingBox(node),
      visible: isVisibleCandidateNode(node),
      scrollable: isScrollableNode(node),
      textLength: text.length,
      first150Chars: text.slice(0, 150),
      nearbyHeadingTextPreview: linkedInCandidateNearbyHeading(node),
      linkCount: safeQueryAll(node, "a[href]").length,
      buttonCount: safeQueryAll(node, "button, [role='button']").length,
      jobLinkCount: safeQueryAll(node, "a[href*='/jobs/view/'], a[href*='currentJobId']").length,
      moduleClassification: classification,
      roleSpecSignalScore: linkedInRoleSpecSignalScore(text),
      positiveRoleSignals: linkedInRoleSpecSignals(text),
      negativeSignals: snapshotNegativeSignals(candidate, text, classification),
      rejectionReasons: (candidate.rejectionReasons || []).slice(0, 10),
      positiveReasons: (candidate.reasons || []).filter((reason) => !/missing|uncertain|container|contamination|rejected|broad|too-many|left-list/i.test(reason)).slice(0, 10),
      score: Math.round(candidate.score || 0),
      acceptedByReplay: snapshotCandidateAccepted({
        moduleClassification: classification,
        roleSpecSignalScore: linkedInRoleSpecSignalScore(text),
        structuralJobBodyScore: snapshotStructuralScore(candidate, classification),
        visible: isVisibleCandidateNode(node),
        textLength: text.length,
        rejected: Boolean(candidate.rejected),
        jobLinkCount: safeQueryAll(node, "a[href*='/jobs/view/'], a[href*='currentJobId']").length
      }).accepted
    };
  }

  function linkedInSnapshotCandidateId(candidate = {}, index = 0) {
    const path = cleanText(candidate?.path || candidate?.domPathPreview || candidate?.selector || "");
    const basis = path || cleanText(candidate?.preview || candidate?.text || "").slice(0, 40) || `candidate-${index}`;
    let hash = 0;
    for (let i = 0; i < basis.length; i += 1) {
      hash = (hash * 31 + basis.charCodeAt(i)) >>> 0;
    }
    return `li-${hash.toString(16)}`;
  }

  function classifyLinkedInSnapshotModule(candidate = {}) {
    const node = candidate.node || null;
    const text = cleanText(candidate.text || readLinkedInLocatorText(node) || "");
    const identity = cleanText([candidate.selector || "", classAndIdText(node), node?.getAttribute?.("aria-label") || ""].join(" "));
    if (isLinkedInFooterOrPageChromeCandidate({ node, selector: candidate.selector || "", text })) return "page_shell";
    if (isLinkedInRootLikeContainer(node, candidate.selector || "") || isLinkedInBroadStructuralContainer(node, identity, text)) return "page_shell";
    if (rejectLinkedInListContainer({ node, text, selector: identity }).rejected || LINKEDIN_LIST_SELECTOR_PATTERN.test(identity)) return "left_job_list";
    if (/\b(?:recommended jobs|similar jobs|people also viewed|top job picks|jobs you may be interested in)\b/i.test(text) || /recommended|similar/i.test(identity)) return "recommended_jobs";
    if (/\b(?:employees|followers|alumni|company insights?|life at|working at)\b/i.test(text.slice(0, 700))) return "company_insights";
    const employerOverview = linkedInEmployerOverviewAnalysis(text, extractLinkedInHeaderFieldsFromText(text));
    if (employerOverview.score >= 4) return /brand|culture|life|about|company/i.test(identity) ? "employer_brand" : "company_overview";
    if (candidate.candidateSourceType === "active-detail-description" || /description|job-details/i.test(identity)) return "job_body";
    if (candidate.candidateSourceType === "active-detail-panel" || hasLinkedInRightPanelGeometry(node)) return "active_job_panel";
    if (hasLinkedInHeaderEvidence(node, text) && text.length < 1_000) return "job_header";
    return "unknown";
  }

  function snapshotStructuralScore(candidate = {}, classification = "") {
    let score = 0;
    if (["active_job_panel", "job_body"].includes(classification)) score += 3;
    if (candidate.candidateSourceType === "active-detail-panel") score += 2;
    if (candidate.candidateSourceType === "active-detail-description") score += 3;
    if ((candidate.reasons || []).some((reason) => /right-panel|active-detail|panel-bound|description-body|description-selector|current-job-id/i.test(reason))) score += 2;
    if ((candidate.reasons || []).some((reason) => /title-company-header-lines|active-header/i.test(reason))) score += 1;
    return score;
  }

  function snapshotNegativeSignals(candidate = {}, text = "", classification = "") {
    const signals = [];
    if (candidate.rejected) signals.push("candidate-rejected");
    if (["company_overview", "employer_brand", "company_insights", "recommended_jobs", "similar_jobs", "left_job_list", "page_shell"].includes(classification)) signals.push(`module-${classification}`);
    if (looksLikeLinkedInCompanyPromoStart(text)) signals.push("company-promo-start");
    if (looksLikeLinkedInLeftListText(text)) signals.push("left-list-text");
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text)) signals.push("list-contamination-marker");
    if (linkedInRoleSpecSignalScore(text) < 2) signals.push("weak-role-spec-signals");
    return [...new Set(signals)];
  }

  function linkedInSnapshotTitleCandidates(rootNode) {
    return [
      ".jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title",
      ".jobs-details-top-card__job-title",
      ".top-card-layout__title",
      ".topcard__title",
      "h1",
      "[role='heading']"
    ].flatMap((selector) => safeQueryAll(rootNode, selector).map((node) => ({ node, selector })))
      .filter((item) => item.node && !isHidden(item.node))
      .slice(0, 10)
      .map((item) => {
        const preview = cleanText(item.node.innerText || item.node.textContent || "").slice(0, 150);
        return {
          source: item.selector,
          path: describeLinkedInNodePath(item.node, item.selector),
          preview,
          score: usefulJobTitle(preview) ? 3 : 1
        };
      });
  }

  function linkedInSnapshotCompanyCandidates(rootNode) {
    return [
      ".jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name",
      ".jobs-details-top-card__company-url",
      "a[href*='/company/']"
    ].flatMap((selector) => safeQueryAll(rootNode, selector).map((node) => ({ node, selector })))
      .filter((item) => item.node && !isHidden(item.node))
      .slice(0, 10)
      .map((item) => {
        const preview = cleanText(item.node.innerText || item.node.textContent || "").slice(0, 150);
        return {
          source: item.selector,
          path: describeLinkedInNodePath(item.node, item.selector),
          preview,
          score: usefulCompanyName(preview) ? 3 : 1
        };
      });
  }

  function linkedInSnapshotBodyCandidates(rootNode, header = {}) {
    if (!rootNode) return [];
    const seen = new Set();
    const candidates = [];
    const add = (node, selector, category) => {
      if (!node || seen.has(node) || isHidden(node)) return;
      seen.add(node);
      const rawText = readLinkedInActiveContainerText(node);
      const prepared = trimLinkedInActiveDescriptionText(rawText, header);
      const scored = scoreLinkedInDescriptionBodyCandidate({
        node,
        selector,
        category,
        rawText,
        text: prepared.text,
        aboutSectionFound: prepared.aboutSectionFound,
        header,
        rootNode
      });
      candidates.push({
        source: selector,
        path: describeLinkedInNodePath(node, selector),
        category,
        preview: cleanText(prepared.text || rawText).slice(0, 150),
        textLength: cleanText(prepared.text || rawText).length,
        score: Math.round(scored.score || 0),
        positiveReasons: scored.positiveReasons || [],
        rejectionReasons: scored.rejectionReasons || [],
        moduleClassification: classifyLinkedInSnapshotModule({ node, selector, text: prepared.text || rawText })
      });
    };
    [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".jobs-description",
      ".jobs-description__container",
      ".jobs-description-content",
      "[class*='job-description' i]",
      "[id*='job-description' i]",
      "[class*='jobs-description' i]",
      "[class*='description' i]"
    ].forEach((selector) => safeQueryAll(rootNode, selector).forEach((node) => add(node, selector, "stable-description-selector")));
    safeQueryAll(rootNode, "section, article, div, p, ul, ol").forEach((node) => add(node, "section/article/div/p/ul/ol", "generic-panel-body"));
    return candidates.sort((a, b) => b.score - a.score).slice(0, 12);
  }

  function safeBoundingBox(node) {
    const rect = safeClientRect(node);
    if (!rect) return null;
    return {
      left: Math.round(rect.left || 0),
      top: Math.round(rect.top || 0),
      width: Math.round(rect.width || 0),
      height: Math.round(rect.height || 0)
    };
  }

  function isScrollableNode(node) {
    if (!node) return false;
    try {
      const computed = root.getComputedStyle?.(node);
      const overflow = `${computed?.overflow || ""} ${computed?.overflowY || ""} ${computed?.overflowX || ""}`;
      if (/(?:auto|scroll)/i.test(overflow)) return true;
      return Number(node.scrollHeight || 0) > Number(node.clientHeight || 0) + 20;
    } catch {
      return Number(node.scrollHeight || 0) > Number(node.clientHeight || 0) + 20;
    }
  }

  function snapshotCandidateAccepted(candidate = {}) {
    const reasons = [];
    const failedGates = [];
    if (!candidate.visible) failedGates.push("visible");
    if (candidate.textLength < MIN_EXTRACTED_JOB_CHARS) failedGates.push("textLength");
    if (candidate.rejected) failedGates.push("candidateRejected");
    if (["company_overview", "employer_brand", "company_insights", "recommended_jobs", "similar_jobs", "left_job_list", "page_shell"].includes(candidate.moduleClassification)) {
      failedGates.push("moduleClassification");
    }
    if (candidate.roleSpecSignalScore < 3) failedGates.push("roleSpecSignalScore");
    if (candidate.structuralJobBodyScore < 2) failedGates.push("structuralJobBodyScore");
    if (Number(candidate.jobLinkCount || 0) >= 4) failedGates.push("jobLinkCount");
    if (!failedGates.length) reasons.push("structural-role-body-positive-proof");
    return {
      accepted: failedGates.length === 0,
      reasons,
      failedGates
    };
  }

  function replayLinkedInExtractionSnapshot(snapshot = {}) {
    const candidates = Array.isArray(snapshot.candidateContainers) ? snapshot.candidateContainers : [];
    const activePanel = snapshot.activePanelResolution || {};
    const headerBody = snapshot.headerBodyExtraction || {};
    const context = snapshot.context || {};
    const currentJobId = cleanText(context.currentJobIdFromUrl || "");
    const routeType = cleanText(context.routeType || "");
    const isCollectionOrSearchRoute = context.isCollectionOrSearchRoute === true || /jobs-(?:collections|search|other)/i.test(routeType);
    const directJobUrl = cleanText(context.directJobUrl || (currentJobId ? `https://www.linkedin.com/jobs/view/${currentJobId}/` : ""));
    const enriched = candidates.map((candidate) => {
      const structuralJobBodyScore = Number(candidate.structuralJobBodyScore ?? (
        ["active_job_panel", "job_body"].includes(candidate.moduleClassification) ? 3 : candidate.moduleClassification === "job_header" ? 1 : 0
      ));
      const roleSpecSignalScore = Number(candidate.roleSpecSignalScore || 0);
      const decision = snapshotCandidateAccepted({
        ...candidate,
        structuralJobBodyScore,
        roleSpecSignalScore
      });
      return {
        ...candidate,
        structuralJobBodyScore,
        roleSpecSignalScore,
        replayAccepted: decision.accepted,
        replayReasons: decision.reasons,
        replayFailedGates: decision.failedGates
      };
    });
    const selected = enriched.find((candidate) => candidate.replayAccepted) || null;
    const directJobOpenOffered = Boolean(
      currentJobId &&
      isCollectionOrSearchRoute &&
      !activePanel.activePanelFound &&
      !(selected || (
        headerBody.aboutTheJobFound === true &&
        Number(headerBody.selectedBodyLength || 0) >= MIN_EXTRACTED_JOB_CHARS
      ))
    );
    const selectedBodyValid = Boolean(
      activePanel.activePanelFound &&
      headerBody.aboutTheJobFound === true &&
      Number(headerBody.selectedBodyLength || 0) >= MIN_EXTRACTED_JOB_CHARS &&
      Number(headerBody.roleSpecSignalScore || 0) >= 3 &&
      Number(headerBody.structuralJobBodyScore || 0) >= 2 &&
      Number(headerBody.employerOverviewScore || 0) < 4
    );
    return {
      ok: Boolean(selected || selectedBodyValid),
      selectedCandidateId: selected?.candidateId || activePanel.activePanelCandidateId || "",
      activePanelFound: Boolean(activePanel.activePanelFound),
      selectedCandidateModuleClassification: selected?.moduleClassification || "",
      selectedCandidateRoleSpecSignalScore: Number(selected?.roleSpecSignalScore || headerBody.roleSpecSignalScore || 0),
      selectedCandidateStructuralJobBodyScore: Number(selected?.structuralJobBodyScore || headerBody.structuralJobBodyScore || 0),
      selectedCandidateEmployerOverviewScore: Number(headerBody.employerOverviewScore || 0),
      rejectedCandidateCount: enriched.filter((candidate) => !candidate.replayAccepted).length,
      directJobOpenRequired: false,
      directJobOpenIsOptional: directJobOpenOffered,
      directJobUrl: directJobOpenOffered ? directJobUrl : "",
      actionRequiredCode: directJobOpenOffered ? LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE : "",
      userActionLabel: directJobOpenOffered ? "Open full job page" : "",
      rejectionReasons: selected || selectedBodyValid
        ? []
        : [...new Set([
            ...(directJobOpenOffered ? [LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE] : []),
            ...enriched.flatMap((candidate) => candidate.replayFailedGates || [])
          ])].slice(0, 12),
      backendCallAllowed: Boolean(!directJobOpenOffered && (selected || selectedBodyValid))
    };
  }

  function linkedInDebugFailureStatus({ located = {}, extracted = {}, validation = {}, scored = {} } = {}) {
    if (!located.container) {
      return {
        finalFailureLayer: "content",
        finalFailureCode: "ACTIVE_LINKEDIN_PANEL_NOT_FOUND",
        finalFailureReason: [...new Set([...(located.reasons || []), ...(located.rejectionReasons || [])])].join(", ")
      };
    }
    if (!validation.ok) {
      return {
        finalFailureLayer: "content",
        finalFailureCode: "LINKEDIN_ABOUT_JOB_VALIDATION_FAILED",
        finalFailureReason: [...new Set([...(validation.reasons || []), ...(validation.warnings || [])])].join(", ")
      };
    }
    if (scored.confidence === "low") {
      return {
        finalFailureLayer: "content",
        finalFailureCode: "LOW_CONFIDENCE_EXTRACTION",
        finalFailureReason: [...new Set([...(scored.confidenceReasons || []), ...(scored.warnings || [])])].join(", ")
      };
    }
    if (!cleanText(extracted.jobDescription || "")) {
      return {
        finalFailureLayer: "content",
        finalFailureCode: "DESCRIPTION_MISSING",
        finalFailureReason: "description-empty"
      };
    }
    return { finalFailureLayer: "", finalFailureCode: "", finalFailureReason: "" };
  }

  function documentContainsJobDescriptionAnchor(doc = root.document) {
    try {
      const text = cleanText(doc?.body?.textContent || doc?.body?.innerText || "");
      return /\b(?:job description|responsibilities|requirements|qualifications|what you(?:'|\u2019)?ll do)\b/i.test(text);
    } catch {
      return false;
    }
  }

  function linkedInRejectedReasonFromReasons(reasons = [], warnings = []) {
    const combined = [...(Array.isArray(reasons) ? reasons : []), ...(Array.isArray(warnings) ? warnings : [])].join(" ");
    if (/company_promo_or_recommended_content|company-promo|company-culture|welcoming-workplace|employer-overview|recommended|similar-jobs|left-list|job-card|company-promo-start/i.test(combined)) {
      return "company_promo_or_recommended_content";
    }
    return "";
  }

  function logLinkedInDebugReport(report) {
    try {
      if (!isScannerDebugEnabled() || !root.console?.groupCollapsed) return;
      root.console.groupCollapsed("RoleSift LinkedIn extraction debug");
      root.console.debug({
        provider: report?.provider || "linkedin",
        routeType: report?.route?.routeType || report?.extraction?.routeType || "",
        currentJobId: report?.route?.currentJobId || "",
        candidateCount: Array.isArray(report?.candidates) ? report.candidates.length : Number(report?.extraction?.candidateCount || 0),
        selectedExtractionPath: report?.extraction?.selectedExtractionPath || "",
        descriptionLength: Number(report?.extraction?.descriptionLength || report?.extraction?.extractedAboutJobLength || 0),
        rejectionReasonCount: Array.isArray(report?.extraction?.rejectionReasons) ? report.extraction.rejectionReasons.length : 0
      });
      root.console.groupEnd();
    } catch {
      // Debug output should never affect extraction.
    }
  }

  function selectedLinkedInCandidateIndex(candidates = [], located = {}) {
    const selectedPath = cleanText(located.path || located.selector || "");
    if (!selectedPath) return null;
    const index = candidates.findIndex((candidate) => cleanText(candidate.path || candidate.selector || "") === selectedPath);
    return index >= 0 ? index : null;
  }

  function detailedLinkedInCandidateSummaries(candidates = []) {
    return candidates
      .map((candidate, index) => ({ candidate, index }))
      .sort((a, b) => b.candidate.score - a.candidate.score)
      .slice(0, 20)
      .map(({ candidate, index }) => {
        const text = cleanText(candidate.text || "");
        const rect = safeClientRect(candidate.node);
        return {
          index,
          tag: String(candidate.node?.tagName || candidate.node?.nodeName || "").toLowerCase(),
          className: cleanText(candidate.node?.className || candidate.node?.getAttribute?.("class") || "", 160),
          id: cleanText(candidate.node?.id || candidate.node?.getAttribute?.("id") || "", 80),
          role: cleanText(candidate.node?.getAttribute?.("role") || "") || null,
          sourceType: candidate.candidateSourceType || linkedInCandidateSourceType(candidate.node, candidate.selector, text),
          activeContainerType: candidate.activeContainerType || "",
          rightColumnRequired: Boolean(candidate.rightColumnRequired),
          rightColumnSkippedReason: candidate.rightColumnSkippedReason || "",
          visible: isVisibleCandidateNode(candidate.node),
          activeDomJobId: activeLinkedInJobIdFromNode(candidate.node) || null,
          domPathPreview: cleanText(candidate.path || describeLinkedInNodePath(candidate.node, candidate.selector), 160),
          nearbyHeading: linkedInCandidateNearbyHeading(candidate.node),
          ancestorLabels: linkedInCandidateAncestorLabels(candidate.node),
          textLength: text.length,
          x: rect ? Math.round(rect.left) : null,
          y: rect ? Math.round(rect.top) : null,
          width: rect ? Math.round(rect.width) : null,
          height: rect ? Math.round(rect.height) : null,
          containsAboutJob: LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text),
          containsApply: /\b(?:Apply|Easy Apply)\b/i.test(text),
          containsSave: /\bSave\b/i.test(text),
          containsTopJobPicks: /\bTop job picks for you\b/i.test(text),
          repeatedViewedCount: (text.match(/\bViewed\b/gi) || []).length,
          repeatedPromotedCount: (text.match(/\bPromoted\b/gi) || []).length,
          likelyJobCardCount: linkedInJobCardCount(candidate.node),
          score: Math.round(candidate.score || 0),
          positiveReasons: (candidate.reasons || []).filter((reason) => !/missing|uncertain|container|contamination|rejected|broad|too-many|left-list/i.test(reason)).slice(0, 8),
          rejectionReasons: (candidate.rejected ? candidate.rejectionReasons : candidate.reasons || []).slice(0, 10),
          shortPreview: text.slice(0, 150)
        };
      });
  }

  function linkedInCandidateNearbyHeading(node) {
    if (!node) return "";
    const ownHeading = readFirstText(node, ["h1", "h2", "h3", "[role='heading']"]);
    if (ownHeading) return cleanText(ownHeading).slice(0, 120);
    let current = node.parentElement || node.parentNode;
    let depth = 0;
    while (current && depth < 4) {
      const heading = readFirstText(current, ["h1", "h2", "h3", "[role='heading']"]);
      if (heading) return cleanText(heading).slice(0, 120);
      current = current.parentElement || current.parentNode;
      depth += 1;
    }
    return "";
  }

  function linkedInCandidateAncestorLabels(node) {
    const labels = [];
    let current = node;
    let depth = 0;
    while (current && depth < 5) {
      const label = cleanText([
        current.getAttribute?.("aria-label") || "",
        current.getAttribute?.("data-test-id") || "",
        current.getAttribute?.("id") || "",
        current.getAttribute?.("class") || current.className || ""
      ].filter(Boolean).join(" "), 120);
      if (label) labels.push(label);
      current = current.parentElement || current.parentNode;
      depth += 1;
    }
    return labels.slice(0, 5);
  }

  function safeClientRect(node) {
    try {
      const rect = node?.getBoundingClientRect?.();
      if (!rect) return null;
      return {
        left: Number(rect.left || 0),
        top: Number(rect.top || 0),
        width: Number(rect.width || 0),
        height: Number(rect.height || 0)
      };
    } catch {
      return null;
    }
  }

  function hasZeroSizeClientRect(node) {
    const rect = safeClientRect(node);
    return Boolean(rect && Number(rect.width || 0) <= 0 && Number(rect.height || 0) <= 0);
  }

  function isVisibleCandidateNode(node) {
    return Boolean(node && !isHidden(node) && !hasZeroSizeClientRect(node));
  }

  function isVisiblyRenderedPublicGuestNode(node) {
    if (!node || node.hidden || node.getAttribute?.("aria-hidden") === "true" || hasZeroSizeClientRect(node)) return false;
    try {
      const computed = root.getComputedStyle?.(node);
      if (computed?.display === "none" || computed?.visibility === "hidden") return false;
    } catch {
      // A positive client rect remains the bounded fallback for lightweight fixtures.
    }
    return true;
  }

  function findLinkedInActiveJobContainer(doc = root.document, url = currentUrl()) {
    return findLinkedInJobPostingContainer(doc, url);
  }

  function findLinkedInJobPostingContainer(doc = root.document, url = currentUrl()) {
    if (!detectLinkedInJobPage(url, doc)) {
      return { container: null, selector: "", score: 0, reasons: ["not-linkedin-job-page"] };
    }

    const route = resolveLinkedInJobRoute(url);
    const currentJobId = route.currentJobId || currentJobIdFromUrl(url);
    const publicGuestDirect = findLinkedInPublicGuestDirectJobContainer(doc, url, route);
    if (publicGuestDirect.container) {
      return publicGuestDirect;
    }
    const identityBoundSdui = findLinkedInIdentityBoundSduiContainer(doc, url, route);
    if (identityBoundSdui.container) {
      return identityBoundSdui;
    }
    const anchorBounded = findLinkedInAboutAnchorBoundedContainer(doc, url, route);
    if (anchorBounded.container) {
      return anchorBounded;
    }
    const candidates = collectLinkedInActiveColumnCandidates(doc, { currentJobId, route });
    const candidateStats = linkedInCandidateStats(candidates);
    const viable = candidates
      .filter((candidate) => !candidate.rejected)
      .filter((candidate) => candidate.score >= 80)
      .filter((candidate) => candidate.activeContainerType === "direct_job_main_container" || !isLinkedInBroadStructuralContainer(candidate.node, candidate.selector, candidate.text));

    viable.sort((a, b) => {
      const aboutDiff = Number(Boolean(b.aboutTheJobFound)) - Number(Boolean(a.aboutTheJobFound));
      if (aboutDiff) return aboutDiff;
      const scoreDiff = b.score - a.score;
      if (scoreDiff) return scoreDiff;
      const typePriority = linkedInCandidatePriority(b) - linkedInCandidatePriority(a);
      if (typePriority) return typePriority;
      const depthDiff = (b.depth || 0) - (a.depth || 0);
      if (depthDiff) return depthDiff;
      return a.text.length - b.text.length;
    });

    const best = viable[0] || null;
    if (!best) {
      const strongest = candidates.slice().sort((a, b) => b.score - a.score)[0] || null;
      const activeDomJobId = activeLinkedInJobIdFromNode(strongest?.node);
      const strongestText = cleanText(strongest?.text || "");
      const strongestPromo = linkedInPromoOrRecommendedContentAnalysis({
        jobDescription: strongestText,
        jobTitle: "",
        companyName: ""
      });
      const reasons = strongest?.reasons?.length ? strongest.reasons : ["active-detail-container-missing"];
      const rejectionReasons = [...(strongest?.rejectionReasons || [])];
      if (strongestPromo.contaminated || looksLikeLinkedInCompanyPromoStart(strongestText)) {
        rejectionReasons.push("company_promo_or_recommended_content", ...strongestPromo.reasons);
      }
      if (!strongest?.aboutTheJobFound) {
        rejectionReasons.push("about-the-job-anchor-missing");
      }
      return {
        container: null,
        selector: strongest?.selector || "",
        path: strongest?.path || strongest?.selector || "",
        score: strongest?.score || 0,
        textLength: strongestText.length,
        candidateSourceType: strongest?.candidateSourceType || "",
        activeDomJobId,
        activeJobIdMismatch: Boolean(currentJobId && activeDomJobId && currentJobId !== activeDomJobId),
        directJobLayoutMode: linkedInLayoutMode(route),
        activeContainerType: "rejected",
        rightColumnRequired: linkedInRightColumnRequired(route),
        rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
        aboutTheJobSearchScope: anchorBounded.aboutTheJobSearchScope || strongest?.path || strongest?.selector || "",
        aboutAnchorSearchAttempted: Boolean(anchorBounded.aboutAnchorSearchAttempted),
        aboutTheJobFound: Boolean(anchorBounded.aboutTheJobFound || strongest?.aboutTheJobFound),
        aboutTheJobAnchorPath: anchorBounded.aboutTheJobAnchorPath || "",
        aboutTheJobAnchorPreview: anchorBounded.aboutTheJobAnchorPreview || "",
        aboutTheJobAnchorBoundingBox: anchorBounded.aboutTheJobAnchorBoundingBox || null,
        aboutTheJobAnchorVisibility: anchorBounded.aboutTheJobAnchorVisibility || "",
        aboutAnchorOnlyNodeTextLength: Number(anchorBounded.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: anchorBounded.aboutTheJobSelectedParentPath || "",
        aboutTheJobSelectedParentTextLength: Number(anchorBounded.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobParentCandidates: anchorBounded.aboutTheJobParentCandidates || [],
        aboutTheJobContainerPath: anchorBounded.aboutTheJobContainerPath || "",
        aboutTheJobContainerTag: anchorBounded.aboutTheJobContainerTag || "",
        aboutTheJobContainerTextLength: Number(anchorBounded.aboutTheJobContainerTextLength || 0),
        ...linkedInAnchorDiagnosticsFields(anchorBounded),
        reasons: [...new Set([...(anchorBounded.reasons || []), ...reasons])],
        rejectionReasons: [...new Set([...(anchorBounded.rejectionReasons || []), ...rejectionReasons])],
        collapsedControlDetected: Boolean(strongest?.node && findCollapsedExpansionControl(strongest.node)),
        selectedCandidate: summarizeLinkedInCandidate(strongest),
	        debugCandidates: summarizeLinkedInCandidates(candidates),
	        rejectedCandidateCount: candidates.filter((candidate) => candidate.rejected).length,
	        candidateContainerCount: candidates.length,
	        onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
        zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
        topRejectedCandidateReasons: topLinkedInRejectedCandidateReasons(candidates),
        topRejectedCandidatePreview: topLinkedInRejectedCandidatePreview(candidates),
        topCandidatePreviews: topLinkedInCandidatePreviews(candidates),
        topCandidateScores: topLinkedInCandidateScores(candidates),
        topCandidateTypes: topLinkedInCandidateTypes(candidates)
      };
    }
    const activeDomJobId = best.activeDomJobId || associatedLinkedInJobIdFromNode(best.node);
    return {
      container: {
        __rolesiftLinkedInRegion: true,
        root: best.node,
        headerNode: best.headerNode || best.node,
        descriptionNode: best.aboutAnchorNode || best.node,
        candidateNode: best.node
      },
      selector: best.selector,
      path: best.path || best.selector,
      score: best.score,
      textLength: cleanText(best.text || "").length,
      candidateSourceType: best.candidateSourceType || "",
      activeDomJobId,
      activeJobIdMismatch: Boolean(currentJobId && activeDomJobId && currentJobId !== activeDomJobId),
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: best.activeContainerType || "collection_right_detail_column",
      rightColumnRequired: linkedInRightColumnRequired(route),
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: best.activeContainerType === "direct_job_main_container" ? "direct_job_main_container" : (best.path || best.selector || ""),
      aboutAnchorSearchAttempted: Boolean(anchorBounded.aboutAnchorSearchAttempted),
      rawDocumentTextContainsAboutJob: Boolean(anchorBounded.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(anchorBounded.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(anchorBounded.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(anchorBounded.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: anchorBounded.visibleAboutJobAnchors || [],
      rejectedAboutJobAnchors: anchorBounded.rejectedAboutJobAnchors || [],
      anchorSearchRoot: anchorBounded.anchorSearchRoot || "",
      anchorSearchMethod: anchorBounded.anchorSearchMethod || "",
      textNodesScannedCount: Number(anchorBounded.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(anchorBounded.textNodesVisibleCount || 0),
      elementFromPointSamples: anchorBounded.elementFromPointSamples || [],
      viewportRightPanelProbe: anchorBounded.viewportRightPanelProbe || {},
      reasons: best.reasons,
      rejectionReasons: best.rejectionReasons || [],
      selectedCandidate: summarizeLinkedInCandidate(best),
	      debugCandidates: summarizeLinkedInCandidates(candidates),
	      rejectedCandidateCount: candidates.filter((candidate) => candidate.rejected).length,
	      candidateContainerCount: candidates.length,
	      onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
      zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
      topRejectedCandidateReasons: topLinkedInRejectedCandidateReasons(candidates),
      topRejectedCandidatePreview: topLinkedInRejectedCandidatePreview(candidates),
      topCandidatePreviews: topLinkedInCandidatePreviews(candidates),
      topCandidateScores: topLinkedInCandidateScores(candidates),
      topCandidateTypes: topLinkedInCandidateTypes(candidates)
    };
  }

  function findLinkedInIdentityBoundSduiContainer(doc = root.document, url = currentUrl(), route = resolveLinkedInJobRoute(url)) {
    const currentJobId = cleanText(route.currentJobId || "");
    const empty = (reason) => ({ container: null, reasons: reason ? [reason] : [] });
    if (!currentJobId || !route.isCollectionOrSearchRoute) return empty("not-identity-bound-sdui-route");

    const nodes = safeQueryAll(doc, "[id^='JobDetails_AboutTheJob_'], [componentkey^='JobDetails_AboutTheJob_']")
      .filter((node) => linkedInSemanticJobIdFromNode(node) === currentJobId)
      .filter((node) => isVisiblyRenderedPublicGuestNode(node));
    const candidates = nodes.map((node) => {
      const rawText = readLinkedInIdentityBoundSduiText(node);
      const prepared = trimLinkedInAboutTheJobDescriptionText(rawText, {});
      const description = cleanJobText(prepared.text || "");
      const roleSpecSignalScore = linkedInRoleSpecSignalScore(description);
      const contamination = rejectLinkedInListContainer({
        node,
        selector: "linkedin-sdui-identity-bound-about-job",
        text: description
      });
      return {
        node,
        rawText,
        description,
        roleSpecSignalScore,
        prepared,
        contamination,
        rejected: !prepared.aboutSectionFound ||
          description.length < MIN_MEDIUM_DESCRIPTION_CHARS ||
          roleSpecSignalScore < 3 ||
          contamination.rejected ||
          LINKEDIN_LIST_CONTAMINATION_PATTERN.test(description)
      };
    });
    const selected = candidates
      .filter((candidate) => !candidate.rejected)
      .sort((a, b) => b.roleSpecSignalScore - a.roleSpecSignalScore || b.description.length - a.description.length)[0] || null;
    if (!selected) return empty(nodes.length ? "identity-bound-sdui-description-rejected" : "identity-bound-sdui-description-missing");

    const semanticHeader = extractLinkedInIdentityBoundSduiHeader(doc, route);
    if (!semanticHeader.jobTitle || !semanticHeader.companyName) {
      return empty("identity-bound-sdui-header-missing");
    }
    const path = describeLinkedInNodePath(selected.node, "linkedin-sdui-identity-bound-about-job");
    const activeContainerType = linkedInAnchorBoundedContainerType(route);
    const selectedCandidate = {
      path,
      tag: String(selected.node?.tagName || selected.node?.nodeName || "").toLowerCase(),
      className: cleanText(selected.node?.className || "", 160),
      id: cleanText(selected.node?.id || "", 80),
      sourceType: "about-anchor-bounded",
      activeContainerType,
      visible: true,
      activeDomJobId: currentJobId,
      score: 280,
      textLength: selected.rawText.length,
      preview: selected.description.slice(0, 150),
      positiveReasons: ["identity-bound-sdui-about-job", "semantic-job-id-match"],
      rejectionReasons: []
    };
    return {
      container: {
        __rolesiftLinkedInRegion: true,
        root: selected.node,
        headerNode: semanticHeader.node,
        descriptionNode: selected.node,
        candidateNode: selected.node,
        semanticHeader,
        aboutAnchor: {
          found: true,
          node: selected.node,
          path,
          preview: LINKEDIN_ABOUT_JOB_PHRASE,
          boundingBox: safeClientRect(selected.node),
          visibility: "identity-bound-sdui-rendered",
          anchorSearchMethod: "linkedin-sdui-semantic-id"
        }
      },
      selector: "[id^='JobDetails_AboutTheJob_']",
      path,
      score: 280,
      textLength: selected.rawText.length,
      candidateSourceType: "about-anchor-bounded",
      activeDomJobId: currentJobId,
      activeJobIdMismatch: false,
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType,
      rightColumnRequired: false,
      rightColumnSkippedReason: "identity_bound_sdui_about_job",
      aboutTheJobSearchScope: "identity_bound_sdui_about_job",
      aboutAnchorSearchAttempted: true,
      aboutTheJobFound: true,
      aboutTheJobAnchorPath: path,
      aboutTheJobAnchorPreview: LINKEDIN_ABOUT_JOB_PHRASE,
      aboutTheJobAnchorBoundingBox: safeClientRect(selected.node),
      aboutTheJobAnchorVisibility: "identity-bound-sdui-rendered",
      aboutAnchorOnlyNodeTextLength: LINKEDIN_ABOUT_JOB_PHRASE.length,
      aboutTheJobSelectedParentPath: path,
      aboutTheJobSelectedParentTextLength: selected.rawText.length,
      aboutTheJobParentCandidates: [{
        path,
        textLength: selected.rawText.length,
        extractedAfterAnchorLength: selected.description.length,
        roleSpecSignalScore: selected.roleSpecSignalScore,
        accepted: true,
        reasons: ["identity-bound-sdui-about-job", "semantic-job-id-match"],
        rejectionReasons: []
      }],
      aboutTheJobContainerPath: path,
      aboutTheJobContainerTag: String(selected.node?.tagName || selected.node?.nodeName || "").toLowerCase(),
      aboutTheJobContainerTextLength: selected.rawText.length,
      reasons: ["identity-bound-sdui-about-job", "semantic-job-id-match"],
      rejectionReasons: [],
      selectedCandidate,
      debugCandidates: [selectedCandidate],
      rejectedCandidateCount: candidates.filter((candidate) => candidate.rejected).length,
      candidateContainerCount: candidates.length,
      onlyFooterCandidatesDetected: false,
      zeroSizeCandidateCount: 0,
      topRejectedCandidateReasons: [],
      topRejectedCandidatePreview: "",
      topCandidatePreviews: [selected.description.slice(0, 150)],
      topCandidateScores: [280],
      topCandidateTypes: ["about-anchor-bounded"]
    };
  }

  function readLinkedInIdentityBoundSduiText(node) {
    if (!node) return "";
    // Detached-clone textContent collapses the SDUI heading and first paragraph
    // into `About the jobJoin...`, which makes the exact semantic container miss
    // its own section boundary and fall through to the expensive generic scan.
    // This container is already identity-bound and rendered, so prefer its live
    // layout text and retain the clone-cleaned reader only as a fallback.
    const renderedText = limitText(cleanText(node.innerText || ""), MAX_DESCRIPTION_CHARS);
    return renderedText || readLinkedInActiveContainerText(node);
  }

  function extractLinkedInIdentityBoundSduiHeader(doc = root.document, route = resolveLinkedInJobRoute(currentUrl())) {
    const currentJobId = cleanText(route.currentJobId || "");
    if (!currentJobId) return { node: null, jobTitle: "", companyName: "", location: "" };
    const titleLinks = safeQueryAll(doc, "a[href*='/jobs/view/']")
      .filter((node) => resolveLinkedInJobRoute(node?.href || node?.getAttribute?.("href") || "").currentJobId === currentJobId)
      .filter((node) => !isHidden(node));
    const candidates = [];
    for (const titleNode of titleLinks) {
      const jobTitle = usefulJobTitle([titleNode?.innerText, titleNode?.textContent]);
      if (!jobTitle) continue;
      let current = titleNode;
      let depth = 0;
      while (current && depth <= 10 && !isLinkedInRootLikeContainer(current, "")) {
        const text = readLinkedInIdentityBoundSduiText(current);
        const companyNode = safeQueryAll(current, "a[href*='/company/']")
          .find((node) => usefulCompanyName([node?.innerText, node?.textContent]));
        const companyName = usefulCompanyName([companyNode?.innerText, companyNode?.textContent]);
        const location = cleanLocation(locationFromActiveText(text, jobTitle, companyName));
        const containsAboutJob = LINKEDIN_ABOUT_THE_JOB_TEXT_PATTERN.test(text);
        const listRejected = rejectLinkedInListContainer({ node: current, selector: "linkedin-sdui-header", text }).rejected;
        if (companyName && text.length >= 30 && text.length <= 1_800 && !containsAboutJob && !listRejected) {
          candidates.push({ node: current, jobTitle, companyName, location, textLength: text.length, depth });
        }
        current = current.parentElement || current.parentNode || null;
        depth += 1;
      }
    }
    return candidates
      .sort((a, b) => Number(Boolean(b.location)) - Number(Boolean(a.location)) || a.textLength - b.textLength || a.depth - b.depth)[0] ||
      { node: null, jobTitle: "", companyName: "", location: "" };
  }

  function findLinkedInPublicGuestDirectJobContainer(doc = root.document, url = currentUrl(), route = resolveLinkedInJobRoute(url)) {
    const empty = (reason) => ({ container: null, reasons: reason ? [reason] : [] });
    if (!route.isDirectJobView || !route.currentJobId) return empty("not-direct-job-view");
    const publicGuestHeaderNode = safeQuery(doc, ".top-card-layout__card") ||
      safeQuery(doc, ".top-card-layout") ||
      safeQuery(doc, ".topcard__content-left");
    const headerNode = publicGuestHeaderNode ||
      safeQuery(doc, ".job-details-jobs-unified-top-card") ||
      safeQuery(doc, ".jobs-unified-top-card") ||
      safeQuery(doc, ".jobs-details-top-card") ||
      safeQuery(doc, "header");
    const titleNode = safeQuery(headerNode || doc, ".top-card-layout__title") ||
      safeQuery(headerNode || doc, ".topcard__title") ||
      safeQuery(headerNode || doc, "h1");
    const companyNode = safeQuery(headerNode || doc, ".topcard__org-name-link") ||
      safeQuery(headerNode || doc, ".jobs-unified-top-card__company-name a") ||
      safeQuery(headerNode || doc, ".job-details-jobs-unified-top-card__company-name") ||
      safeQuery(headerNode || doc, ".jobs-unified-top-card__company-name") ||
      safeQuery(headerNode || doc, ".jobs-details-top-card__company-url") ||
      safeQueryAll(headerNode || doc, "a[href*='/company/']")
        .find((node) => usefulCompanyName([node?.innerText, node?.textContent]));
    const title = usefulJobTitle([titleNode?.innerText, titleNode?.textContent]);
    const company = usefulCompanyName([companyNode?.innerText, companyNode?.textContent]);
    if (!headerNode) return empty("public-guest-top-card-missing");
    if (!title) return empty("public-guest-title-missing");
    if (!company) return empty("public-guest-company-missing");
    if (!isVisiblyRenderedPublicGuestNode(headerNode)) return empty("public-guest-top-card-hidden");

    const descriptionSelectors = [
      ".show-more-less-html__markup",
      ".description__text.description__text--rich",
      "section.description .description__text",
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-description"
    ];
    const preparedDirectText = (node) => {
      const raw = readLinkedInActiveContainerText(node);
      const aboutPrepared = trimLinkedInAboutTheJobDescriptionText(raw, { jobTitle: title, companyName: company });
      const activePrepared = aboutPrepared.aboutSectionFound
        ? aboutPrepared
        : trimLinkedInActiveDescriptionText(raw, { jobTitle: title, companyName: company });
      return cleanText(activePrepared.text || "");
    };
    const descriptionMatch = descriptionSelectors
      .flatMap((selector) => safeQueryAll(doc, selector).map((node) => ({ node, selector })))
      .find(({ node }) => {
        const rawText = readLinkedInActiveContainerText(node);
        if (!publicGuestHeaderNode && LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(rawText)) return false;
        const text = preparedDirectText(node);
        return isVisiblyRenderedPublicGuestNode(node) &&
          text.length >= LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS &&
          hasLinkedInIdentityBoundDirectReadableDescription(text, { jobTitle: title, companyName: company }) &&
          !LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text) &&
          !looksLikeLinkedInLeftListText(text);
      });
    if (!descriptionMatch) return empty("public-guest-description-not-validated");

    const text = preparedDirectText(descriptionMatch.node);
    const directIdentity = linkedInDirectIdentityBinding(doc, route, descriptionMatch.node, {
      title,
      company,
      description: text
    });
    if (!directIdentity.confirmed) return empty(directIdentity.reason || "direct-job-identity-unconfirmed");
    const path = describeLinkedInNodePath(descriptionMatch.node, descriptionMatch.selector);
    const selectedCandidate = {
      path,
      tag: String(descriptionMatch.node?.tagName || descriptionMatch.node?.nodeName || "").toLowerCase(),
      className: cleanText(descriptionMatch.node?.className || "", 160),
      id: cleanText(descriptionMatch.node?.id || "", 80),
      sourceType: "active-detail-description",
      activeContainerType: "direct_job_main_container",
      visible: true,
      activeDomJobId: directIdentity.activeDomJobId,
      score: 220,
      textLength: text.length,
      preview: text.slice(0, 150),
      positiveReasons: ["public-guest-direct-job-description", "public-guest-top-card-identity"],
      rejectionReasons: []
    };
    return {
      container: {
        __rolesiftLinkedInRegion: true,
        root: descriptionMatch.node,
        headerNode,
        descriptionNode: descriptionMatch.node,
        candidateNode: descriptionMatch.node
      },
      selector: descriptionMatch.selector,
      path,
      score: 220,
      textLength: text.length,
      candidateSourceType: "active-detail-description",
      activeDomJobId: directIdentity.activeDomJobId,
      activeJobIdMismatch: false,
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: "direct_job_main_container",
      publicGuestDirectJobEvidence: Boolean(publicGuestHeaderNode),
      rightColumnRequired: false,
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: path,
      aboutAnchorSearchAttempted: false,
      aboutTheJobFound: false,
      reasons: ["public-guest-direct-job-description", "public-guest-top-card-identity", "current-job-id-from-direct-url"],
      rejectionReasons: [],
      collapsedControlDetected: Boolean(findCollapsedExpansionControl(descriptionMatch.node)),
      selectedCandidate,
      debugCandidates: [selectedCandidate],
      rejectedCandidateCount: 0,
      candidateContainerCount: 1,
      onlyFooterCandidatesDetected: false,
      zeroSizeCandidateCount: 0,
      topRejectedCandidateReasons: [],
      topRejectedCandidatePreview: "",
      topCandidatePreviews: [text.slice(0, 150)],
      topCandidateScores: [220],
      topCandidateTypes: ["active-detail-description"]
    };
  }

  function findLinkedInDirectAboutAnchorContainer(doc = root.document, url = currentUrl(), route = resolveLinkedInJobRoute(url)) {
    return findLinkedInAboutAnchorBoundedContainer(doc, url, route);
  }

  function findLinkedInAboutAnchorBoundedContainer(doc = root.document, url = currentUrl(), route = resolveLinkedInJobRoute(url)) {
    const anchor = findLinkedInAboutTheJobAnchor(doc, {
      directJobView: route.isDirectJobView,
      collectionOrSearchRoute: route.isCollectionOrSearchRoute
    });
    const anchorOnlyNodeTextLength = cleanText(anchor.node?.innerText || anchor.node?.textContent || "").length;
    const anchorDiagnostics = linkedInAnchorDiagnosticsFields(anchor);
    const base = {
      container: null,
      selector: "",
      path: "",
      score: 0,
      textLength: 0,
      candidateSourceType: "about-anchor-bounded",
      activeDomJobId: "",
      activeJobIdMismatch: false,
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: "rejected",
      rightColumnRequired: false,
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: "document",
      aboutAnchorSearchAttempted: true,
      aboutTheJobFound: Boolean(anchor.found),
      aboutTheJobAnchorPath: anchor.path || "",
      aboutTheJobAnchorPreview: anchor.preview || "",
      aboutTheJobAnchorBoundingBox: anchor.boundingBox || null,
      aboutTheJobAnchorVisibility: anchor.visibility || "",
      aboutAnchorOnlyNodeTextLength: anchorOnlyNodeTextLength,
      aboutTheJobSelectedParentPath: "",
      aboutTheJobSelectedParentTextLength: 0,
      aboutTheJobParentCandidates: [],
      aboutTheJobContainerPath: "",
      aboutTheJobContainerTag: "",
      aboutTheJobContainerTextLength: 0,
      ...anchorDiagnostics,
      reasons: anchor.found ? ["about-the-job-anchor-found"] : ["about-the-job-anchor-missing"],
      rejectionReasons: anchor.found ? [] : ["about-the-job-anchor-missing"],
	      selectedCandidate: null,
	      debugCandidates: [],
	      rejectedCandidateCount: 0,
	      candidateContainerCount: 0,
	      onlyFooterCandidatesDetected: false,
      zeroSizeCandidateCount: 0,
      topRejectedCandidateReasons: anchor.found ? [] : ["about-the-job-anchor-missing"],
      topRejectedCandidatePreview: "",
      topCandidatePreviews: [],
      topCandidateScores: [],
      topCandidateTypes: []
    };
    if (!anchor.found || !anchor.node) return base;

    const candidates = scoreLinkedInAboutAnchorParentCandidates(anchor, route);
    const accepted = candidates
      .filter((candidate) => !candidate.rejected)
      .sort((a, b) => {
        const lengthDiff = a.textLength - b.textLength;
        if (Math.abs(lengthDiff) > 160) return lengthDiff;
        return b.score - a.score;
      });
    const best = accepted[0] || null;
    const strongest = candidates.slice().sort((a, b) => b.score - a.score)[0] || null;
    const candidateStats = linkedInCandidateStats(candidates);
    if (!best) {
      return {
        ...base,
        selector: strongest?.selector || anchor.path || "",
        path: strongest?.path || anchor.path || "",
        score: strongest?.score || 0,
        textLength: strongest?.textLength || 0,
        aboutTheJobSearchScope: anchor.path || "document",
        aboutTheJobSelectedParentPath: strongest?.path || "",
        aboutTheJobSelectedParentTextLength: Number(strongest?.textLength || 0),
        aboutTheJobParentCandidates: summarizeLinkedInAboutAnchorParentCandidates(candidates),
        aboutTheJobContainerPath: strongest?.path || "",
        aboutTheJobContainerTag: strongest?.containerTag || "",
        aboutTheJobContainerTextLength: Number(strongest?.textLength || 0),
        ...anchorDiagnostics,
        reasons: [...new Set([...(strongest?.reasons || []), "about-the-job-anchor-found"])],
        rejectionReasons: [...new Set(strongest?.rejectionReasons || ["direct-about-anchor-container-missing"])],
        selectedCandidate: summarizeLinkedInCandidate(strongest),
	        debugCandidates: summarizeLinkedInCandidates(candidates),
	        rejectedCandidateCount: candidates.filter((candidate) => candidate.rejected).length,
	        candidateContainerCount: candidates.length,
	        onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
        zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
        topRejectedCandidateReasons: topLinkedInRejectedCandidateReasons(candidates),
        topRejectedCandidatePreview: topLinkedInRejectedCandidatePreview(candidates),
        topCandidatePreviews: topLinkedInCandidatePreviews(candidates),
        topCandidateScores: topLinkedInCandidateScores(candidates),
        topCandidateTypes: topLinkedInCandidateTypes(candidates)
      };
    }
    return {
      container: {
        __rolesiftLinkedInRegion: true,
        root: best.node,
        headerNode: best.headerNode || best.node,
        descriptionNode: anchor.node,
        candidateNode: best.node,
        aboutAnchor: {
          ...anchor,
          parentCandidates: summarizeLinkedInAboutAnchorParentCandidates(candidates),
          selectedParentPath: best.path || "",
          selectedParentTextLength: Number(best.textLength || 0)
        }
      },
      selector: best.selector,
      path: best.path,
      score: best.score,
      textLength: best.textLength,
      candidateSourceType: "about-anchor-bounded",
      activeDomJobId: activeLinkedInJobIdFromNode(best.node),
      activeJobIdMismatch: false,
      directJobLayoutMode: linkedInLayoutMode(route),
      activeContainerType: linkedInAnchorBoundedContainerType(route),
      rightColumnRequired: false,
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      aboutTheJobSearchScope: "about_job_bounded_parent",
      aboutAnchorSearchAttempted: true,
      aboutTheJobFound: true,
      aboutTheJobAnchorPath: anchor.path || "",
      aboutTheJobAnchorPreview: anchor.preview || "",
      aboutTheJobAnchorBoundingBox: anchor.boundingBox || null,
      aboutTheJobAnchorVisibility: anchor.visibility || "",
      aboutAnchorOnlyNodeTextLength: anchorOnlyNodeTextLength,
      aboutTheJobSelectedParentPath: best.path || "",
      aboutTheJobSelectedParentTextLength: Number(best.textLength || 0),
      aboutTheJobParentCandidates: summarizeLinkedInAboutAnchorParentCandidates(candidates),
      aboutTheJobContainerPath: best.path || "",
      aboutTheJobContainerTag: best.containerTag || "",
      aboutTheJobContainerTextLength: Number(best.textLength || 0),
      ...anchorDiagnostics,
      reasons: best.reasons,
      rejectionReasons: best.rejectionReasons || [],
      selectedCandidate: summarizeLinkedInCandidate(best),
	      debugCandidates: summarizeLinkedInCandidates(candidates),
	      rejectedCandidateCount: candidates.filter((candidate) => candidate.rejected).length,
	      candidateContainerCount: candidates.length,
	      onlyFooterCandidatesDetected: candidateStats.onlyFooterCandidatesDetected,
      zeroSizeCandidateCount: candidateStats.zeroSizeCandidateCount,
      topRejectedCandidateReasons: topLinkedInRejectedCandidateReasons(candidates),
      topRejectedCandidatePreview: topLinkedInRejectedCandidatePreview(candidates),
      topCandidatePreviews: topLinkedInCandidatePreviews(candidates),
      topCandidateScores: topLinkedInCandidateScores(candidates),
      topCandidateTypes: topLinkedInCandidateTypes(candidates)
    };
  }

  function scoreLinkedInAboutAnchorParentCandidates(anchor = {}, route = {}) {
    const candidates = [];
    const seen = new Set();
    let current = anchor.node || null;
    let depth = 0;
    while (current && depth <= 24) {
      if (current.nodeType === 1 && !seen.has(current)) {
        seen.add(current);
        const tagName = String(current.tagName || current.nodeName || "").toLowerCase();
        if (!isLinkedInRootLikeContainer(current, "") && tagName !== "body" && tagName !== "html") {
          candidates.push(scoreLinkedInAboutAnchorParentCandidate(current, anchor, route, depth));
        }
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return candidates;
  }

  function scoreLinkedInAboutAnchorParentCandidate(node, anchor = {}, route = {}, depth = 0) {
    const path = describeLinkedInNodePath(node, "about-anchor-parent-candidate");
    const text = readLinkedInActiveContainerText(node);
    const header = extractLinkedInHeaderFieldsFromText(text);
    const prepared = trimLinkedInAboutTheJobDescriptionText(text, header);
    const bodyText = cleanJobText(prepared.text || "");
    const anchorTextLength = cleanText(anchor.node?.innerText || anchor.node?.textContent || "").length;
    const roleSignals = linkedInRoleSpecSignals(bodyText);
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(bodyText);
    const rect = safeClientRect(node);
    const tagName = String(node?.tagName || node?.nodeName || "").toLowerCase();
    const identity = cleanText([path, classAndIdText(node), node?.getAttribute?.("role") || ""].join(" "));
    const directContainerSignal = /^(?:main|article|section)$/i.test(tagName) ||
      /\b(?:workspace|jobs-details|job-view-layout|jobs-description|main-content|job-details)\b/i.test(identity);
    const footerChrome = isLinkedInFooterOrPageChromeCandidate({ node, selector: path, text });
    const bodyListRejection = rejectLinkedInListContainer({ node, selector: path, text: bodyText });
    const employerOverview = linkedInEmployerOverviewAnalysis(bodyText, header);
    const linkCount = safeQueryAll(node, "a").length;
    const buttonCount = safeQueryAll(node, "button, [role='button']").length;
    const interactiveCount = linkCount + buttonCount;
    const jobLinkCount = safeQueryAll(node, "a[href*='/jobs/view/'], a[href*='currentJobId'], [data-job-id], [data-occludable-job-id]").length;
    const jobCardCount = linkedInJobCardCount(node);
    const anchorNodeLooksStandalone = anchorTextLength <= 80 && isLinkedInAboutTheJobAnchorText(cleanText(anchor.node?.innerText || anchor.node?.textContent || ""));
    const anchorOnlyNode = (node === anchor.node && anchorNodeLooksStandalone) ||
      (anchorTextLength <= 80 && text.length <= Math.max(24, anchorTextLength + 24));
    const reasons = ["about-anchor-bounded-parent"];
    const rejectionReasons = [];
    const activeDomJobId = associatedLinkedInJobIdFromNode(node);
    const activeJobIdMismatch = Boolean(route.currentJobId && activeDomJobId && route.currentJobId !== activeDomJobId);
    const explicitJobIds = linkedInExplicitJobIdsWithinNode(node);
    const detailPanelCount = safeQueryAll(node, ".jobs-search__job-details--container, .jobs-search__job-details, .jobs-details[data-job-id], [class*='jobs-search__job-details' i][data-job-id]")
      .filter((candidate) => !isHidden(candidate)).length;
    const multipleJobIdentities = explicitJobIds.length > 1 || (route.isCollectionOrSearchRoute && detailPanelCount > 1);
    const currentJobIdMatch = Boolean(route.currentJobId && activeDomJobId === route.currentJobId);
    const minimumBoundedDescriptionChars = currentJobIdMatch
      ? MIN_MEDIUM_DESCRIPTION_CHARS
      : LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS;
    const broadCollectionRoot = Boolean(
      route.isCollectionOrSearchRoute &&
      isLinkedInBroadStructuralContainer(node, path, text)
    );
    let score = Math.min(bodyText.length, 9_000) / 90 + roleSpecSignalScore * 18;

    if (activeJobIdMismatch) {
      score -= 500;
      rejectionReasons.push("active-job-id-mismatch");
    }

    if (multipleJobIdentities) {
      score -= 700;
      rejectionReasons.push("multiple-job-identities-in-container");
    }

    if (broadCollectionRoot) {
      score -= 500;
      rejectionReasons.push("page-shell-container");
    }

    if (anchorOnlyNode) {
      score -= 160;
      rejectionReasons.push("anchor-only-node-not-container");
    }
    if (prepared.aboutSectionFound) {
      score += 70;
      reasons.push("about-the-job-anchor-found");
    } else {
      score -= 100;
      rejectionReasons.push("about-the-job-anchor-missing-in-container");
    }
    if (bodyText.length >= minimumBoundedDescriptionChars) {
      score += 35;
      reasons.push(currentJobIdMatch ? "identity-bound-about-job-body" : "bounded-about-job-body");
    } else {
      score -= 70;
      rejectionReasons.push("description-below-backend-minimum");
    }
    if (roleSpecSignalScore >= 5) {
      score += 40;
      reasons.push("strong-role-spec-signals-after-anchor");
    } else if (roleSpecSignalScore >= 3) {
      score += 18;
      reasons.push("role-spec-signals-after-anchor");
    } else {
      score -= 60;
      rejectionReasons.push("weak-role-spec-evidence-after-anchor");
    }
    if (directContainerSignal) {
      score += 18;
      reasons.push("direct-job-container-signal");
    }
    if (rect && rect.height >= 350) {
      score += 10;
      reasons.push("large-bounded-content-area");
    }
    if (prepared.stopBoundary) {
      reasons.push("stop-boundary-applied");
    }
    if (footerChrome || /^(?:footer|nav)$/i.test(tagName)) {
      score -= 180;
      rejectionReasons.push("footer-or-navigation-container");
    }
    if (jobCardCount >= 4 && !prepared.stopBoundary && roleSpecSignalScore < 6) {
      score -= 130;
      rejectionReasons.push("unbounded-job-card-container");
    }
    if (bodyListRejection.rejected || looksLikeLinkedInLeftListText(bodyText)) {
      score -= 160;
      rejectionReasons.push("about-body-list-contamination", ...bodyListRejection.reasons);
    }
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(bodyText)) {
      score -= 130;
      rejectionReasons.push("recommended-or-similar-jobs-marker");
    }
    if (employerOverview.score >= 4 && roleSpecSignalScore < 5) {
      score -= 110;
      rejectionReasons.push("employer-overview-only", ...employerOverview.reasons);
    }
    if ((interactiveCount >= 35 || jobLinkCount >= 6) && !prepared.stopBoundary && roleSpecSignalScore < 6) {
      score -= 60;
      rejectionReasons.push("mostly-links-or-buttons");
    }
    if (!bodyText && prepared.stopBoundary) {
      rejectionReasons.push("stop-boundary-before-useful-body");
    }

    const rejected = rejectionReasons.length > 0 || score < 90;
    return {
      node,
      selector: "about-anchor-parent-candidate",
      path,
      text,
      depth,
      score,
      rejected,
      rejectionReasons: [...new Set(rejectionReasons)],
      reasons: [...new Set(reasons)],
      aboutTheJobFound: prepared.aboutSectionFound,
      aboutAnchorNode: anchor.node || null,
      headerNode: findLinkedInAssociatedHeaderNode(node, root.document, anchor.node) || node,
      candidateSourceType: "about-anchor-bounded",
      activeContainerType: linkedInAnchorBoundedContainerType(route),
      rightColumnRequired: false,
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route),
      textLength: text.length,
      containerTag: tagName,
      extractedAfterAnchorLength: bodyText.length,
      extractedAfterAnchorPreview: bodyText.slice(0, 150),
      linkCount,
      buttonCount,
      jobLinkCount,
      roleSpecSignalScore,
      roleSpecSignals: roleSignals,
      positiveReasons: [...new Set(reasons)],
      negativeReasons: [],
      aboutJobStopBoundary: prepared.stopBoundary || "",
      activeDomJobId,
      activeJobIdMismatch,
      explicitJobIds,
      multipleJobIdentities
    };
  }

  function summarizeLinkedInAboutAnchorParentCandidates(candidates = []) {
    return candidates
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((candidate) => ({
        path: candidate.path || "",
        textLength: Number(candidate.textLength || 0),
        extractedAfterAnchorLength: Number(candidate.extractedAfterAnchorLength || 0),
        roleSpecSignalScore: Number(candidate.roleSpecSignalScore || 0),
        linkCount: Number(candidate.linkCount || 0),
        jobLinkCount: Number(candidate.jobLinkCount || 0),
        buttonCount: Number(candidate.buttonCount || 0),
        stopBoundary: candidate.aboutJobStopBoundary || "",
        accepted: !candidate.rejected,
        reasons: (candidate.reasons || []).slice(0, 8),
        rejectionReasons: (candidate.rejectionReasons || []).slice(0, 8)
      }));
  }

  function collectLinkedInActiveColumnCandidates(doc = root.document, options = {}) {
	    const selectors = [
	      "main#workspace",
	      "#workspace",
	      "main[role='main']",
	      ".jobs-search__job-details--container",
      ".jobs-search__job-details--wrapper",
      ".jobs-search__job-details",
      ".jobs-search__right-rail",
      ".scaffold-layout__detail",
      ".jobs-details__main-content",
      ".jobs-details__main-content--single-pane",
      ".jobs-details",
      ".job-view-layout",
      ".job-view-layout.jobs-details",
      "[class*='jobs-search__job-details' i]",
      "[class*='scaffold-layout__detail' i]",
      "[class*='jobs-details' i]",
      "[class*='job-view-layout' i]",
      "main [class*='jobs-details' i]",
	      "main [class*='job-detail' i]",
	      "main > div",
	      "main article",
	      "main section",
	      "main div[class*='description' i]",
	      "section[class*='jobs' i]",
	      "article[class*='jobs' i]",
	      "[data-job-id]",
      "[data-occludable-job-id]",
      "main",
      "[role='main']",
      ".scaffold-layout"
    ];
    const candidates = [];
    const seen = new Set();
    const addCandidate = (node, selector, index = 0, depth = 0, parentPath = "") => {
      if (!node || seen.has(node) || isHidden(node) || isLinkedInRootLikeContainer(node, selector)) return;
      seen.add(node);
      const text = readLinkedInActiveContainerText(node);
      if (!text || text.length < 60) return;
      const path = describeLinkedInNodePath(node, selector, parentPath);
      const scored = scoreLinkedInActiveColumnCandidate({ node, selector, index, text, path, currentJobId: options.currentJobId, route: options.route || {} });
      const candidate = {
        node,
        selector,
        text,
        path,
        depth,
        candidateSourceType: linkedInCandidateSourceType(node, selector, text),
        ...scored
      };
      candidates.push(candidate);
      if (isLinkedInBroadStructuralContainer(node, selector, text) && depth < 2 && candidates.length < 120) {
        safeQueryAll(node, LINKEDIN_LOCATOR_CHILD_SELECTOR).forEach((child, childIndex) => {
          addCandidate(child, `${selector} > ${LINKEDIN_LOCATOR_CHILD_SELECTOR}`, childIndex, depth + 1, path);
        });
      }
      return candidate;
    };
    selectors.forEach((selector, index) => {
      safeQueryAll(doc, selector).forEach((node) => addCandidate(node, selector, index));
    });
    if (options.currentJobId) {
      [
        `[data-job-id='${options.currentJobId}']`,
        `[data-occludable-job-id='${options.currentJobId}']`,
        `[href*='${options.currentJobId}']`
      ].forEach((selector, selectorIndex) => {
        safeQueryAll(doc, selector).forEach((node) => {
          addCandidate(node, selector, selectorIndex);
          walkLinkedInAncestors(node, (ancestor, depth) => {
            addCandidate(ancestor, `ancestor:${selector}`, selectorIndex + depth);
          }, 3);
        });
      });
    }
    return candidates;
  }

  function scoreLinkedInActiveColumnCandidate(candidate = {}) {
    const node = candidate.node;
    const selector = candidate.selector || "";
    const route = candidate.route || {};
    const text = cleanText(candidate.text || "");
    const identity = `${selector} ${classAndIdText(node)}`;
    const reasons = [];
    const rejectionReasons = [];
    const aboutAnchor = findLinkedInAboutTheJobAnchor(node);
    const headerNode = findLinkedInHeaderNode(node) || findLinkedInGenericHeaderNode(node, aboutAnchor.node || null);
    const headerFields = extractLinkedInHeaderFieldsFromText(readLinkedInActiveContainerText(headerNode || node));
    const rightGeometry = hasLinkedInRightPanelGeometry(node);
    const detailSelector = LINKEDIN_DETAIL_SELECTOR_PATTERN.test(identity) || /scaffold-layout__detail|right-rail|selected-posting|activeLinkedInDetail|currentJob/i.test(identity);
    const currentJobIdMatch = candidate.currentJobId && linkedInCandidateMatchesCurrentJobId(node, text, candidate.currentJobId);
    const activeDomJobId = associatedLinkedInJobIdFromNode(node);
    const activeJobIdMismatch = Boolean(candidate.currentJobId && activeDomJobId && candidate.currentJobId !== activeDomJobId);
    const directUrlJobIdEvidence = Boolean(route.isDirectJobView && candidate.currentJobId);
    const roleSpecSignalScore = linkedInRoleSpecSignalScore(text);
    const directJobMainCandidate = isLinkedInDirectJobMainCandidate({
      node,
      selector,
      text,
      route,
      aboutAnchor,
      headerFields,
      roleSpecSignalScore,
      currentJobIdEvidence: Boolean(currentJobIdMatch || directUrlJobIdEvidence)
    });
    const rightColumnRequired = linkedInRightColumnRequired(route);
    const listRejection = rejectLinkedInListContainer({ node, selector, text });
    const strongAboutColumn = aboutAnchor.found && (rightGeometry || detailSelector || currentJobIdMatch || directJobMainCandidate);
    const rootLike = isLinkedInBroadStructuralContainer(node, selector, text);
    const footerChrome = isLinkedInFooterOrPageChromeCandidate({ node, selector, text });
    const zeroSize = hasZeroSizeClientRect(node);
    const rect = safeClientRect(node);
    let score = Math.min(text.length, 10_000) / 120;

    if (activeJobIdMismatch) {
      score -= 500;
      rejectionReasons.push("active-job-id-mismatch");
    }

    if (rightGeometry) {
      score += 55;
      reasons.push("right-column-geometry");
    }
    if (detailSelector) {
      score += 55;
      reasons.push("active-detail-selector");
    }
    if (currentJobIdMatch) {
      score += 35;
      reasons.push("current-job-id-match");
    } else if (directUrlJobIdEvidence && directJobMainCandidate) {
      score += 24;
      reasons.push("current-job-id-from-direct-url");
    }
    if (headerFields.jobTitle) {
      score += 24;
      reasons.push("title-near-column-top");
    }
    if (headerFields.companyName || headerFields.location) {
      score += 18;
      reasons.push("company-location-near-title");
    }
    if (aboutAnchor.found) {
      score += 70;
      reasons.push("about-the-job-anchor-in-active-column");
    }
    if (directJobMainCandidate) {
      score += 65;
      reasons.push("direct-job-main-container");
      reasons.push("right-column-skipped-direct-job-view");
    } else if (!rightColumnRequired) {
      reasons.push("right-column-not-required");
    }
    if (rect && rect.height >= 500) {
      score += 12;
      reasons.push("tall-scrollable-detail-panel");
    }
    if (text.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) {
      score += 12;
      reasons.push("expanded-active-column-text");
    }
    if (rightColumnRequired && !rightGeometry && !detailSelector && !currentJobIdMatch) {
      score -= 80;
      rejectionReasons.push("not-active-right-column");
    }
    if (listRejection.rejected && !strongAboutColumn) {
      score -= 180;
      rejectionReasons.push(...listRejection.reasons);
    } else if (listRejection.rejected) {
      reasons.push("bounded-about-anchor-with-list-descendants");
    }
    if (rootLike && !directJobMainCandidate) {
      score -= 180;
      rejectionReasons.push("page-shell-container");
    }
    if (footerChrome) {
      score -= 240;
      rejectionReasons.push("page-shell-footer");
    }
    if (zeroSize) {
      score -= 240;
      rejectionReasons.push("zero-size-candidate");
    }
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text) && !aboutAnchor.found) {
      score -= 140;
      rejectionReasons.push("recommended-or-similar-jobs-marker");
    }
    if (!aboutAnchor.found) {
      rejectionReasons.push("about-the-job-anchor-missing");
    }
    const promo = linkedInPromoOrRecommendedContentAnalysis({
      jobDescription: text,
      jobTitle: headerFields.jobTitle,
      companyName: headerFields.companyName
    });
    if (promo.contaminated && !aboutAnchor.found) {
      score -= 120;
      rejectionReasons.push("company_promo_or_recommended_content", ...promo.reasons);
    }
    const rejected = score < 80 || rejectionReasons.some((reason) => /left-list|recommended|similar|page-shell|not-active-right-column|zero-size|active-job-id-mismatch/i.test(reason));
    return {
      score,
      reasons: [...new Set(reasons)],
      rejected,
      rejectionReasons: [...new Set(rejectionReasons)],
      aboutTheJobFound: aboutAnchor.found,
      aboutAnchorNode: aboutAnchor.node,
      headerNode,
      activeDomJobId,
      activeJobIdMismatch,
      activeContainerType: directJobMainCandidate ? "direct_job_main_container" : (rightGeometry || detailSelector || currentJobIdMatch ? "collection_right_detail_column" : "rejected"),
      rightColumnRequired,
      rightColumnSkippedReason: linkedInRightColumnSkippedReason(route)
    };
  }

  function isLinkedInDirectJobMainCandidate({
    node,
    selector = "",
    text = "",
    route = {},
    aboutAnchor = {},
    headerFields = {},
    roleSpecSignalScore = 0,
    currentJobIdEvidence = false
  } = {}) {
    if (!route.isDirectJobView) return false;
    if (!aboutAnchor.found) return false;
    if (!currentJobIdEvidence) return false;
    const cleanValue = cleanText(text);
    if (cleanValue.length < LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) return false;
    if (roleSpecSignalScore < 5) return false;
    const tagName = String(node?.tagName || node?.nodeName || "").toLowerCase();
    const role = cleanText(node?.getAttribute?.("role") || "");
    const identity = cleanText([selector, classAndIdText(node), role].join(" "));
    const directContainerSignal =
      /^(?:main|article)$/i.test(tagName) ||
      role === "main" ||
      /\b(?:workspace|jobs-details|job-view-layout|jobs-description|main-content|job-details)\b/i.test(identity);
    const hasHeaderEvidence = Boolean(headerFields.jobTitle && (headerFields.companyName || headerFields.location));
    return directContainerSignal && hasHeaderEvidence;
  }

  function topLinkedInCandidatePreviews(candidates = []) {
    return candidates
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((candidate) => cleanText(candidate.text || "").slice(0, 150));
  }

  function topLinkedInCandidateScores(candidates = []) {
    return candidates
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((candidate) => Math.round(candidate.score || 0));
  }

  function topLinkedInCandidateTypes(candidates = []) {
    return candidates
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((candidate) => candidate.candidateSourceType || linkedInCandidateSourceType(candidate.node, candidate.selector, candidate.text || ""));
  }

  function linkedInCandidateStats(candidates = []) {
    const list = Array.isArray(candidates) ? candidates : [];
    const footerCount = list.filter((candidate) => isLinkedInFooterOrPageChromeCandidate(candidate)).length;
    const zeroSizeCandidateCount = list.filter((candidate) => hasZeroSizeClientRect(candidate.node)).length;
    const onlyFooterOrShell = list.length > 0 && footerCount > 0 && list.every((candidate) => {
      if (isLinkedInFooterOrPageChromeCandidate(candidate)) return true;
      const reasons = [...(candidate.rejectionReasons || []), ...(candidate.reasons || [])].join(" ");
      return Boolean(candidate.rejected && /page-shell|footer|zero-size|not-active-right-column/i.test(reasons));
    });
    return {
      onlyFooterCandidatesDetected: onlyFooterOrShell,
      zeroSizeCandidateCount
    };
  }

  function isLinkedInFooterOrPageChromeCandidate(candidate = {}) {
    const node = candidate.node || null;
    const selector = cleanText(candidate.selector || candidate.path || "");
    const text = cleanText(candidate.text || readLinkedInLocatorText(node) || "");
    const tagName = String(node?.tagName || node?.nodeName || "").toLowerCase();
    const role = cleanText(node?.getAttribute?.("role") || "");
    const identity = cleanText([selector, classAndIdText(node), role].join(" "));
    if (tagName === "footer" || role === "contentinfo" || /\b(?:footer|global-footer|site-footer)\b/i.test(identity)) return true;
    return text.length > 0 && text.length < 400 && LINKEDIN_FOOTER_CHROME_PATTERN.test(text) && !LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text);
  }

  function topLinkedInRejectedCandidateReasons(candidates = []) {
    const reasons = candidates
      .filter((candidate) => candidate.rejected)
      .sort((a, b) => b.score - a.score)
      .flatMap((candidate) => candidate.rejectionReasons || candidate.reasons || [])
      .filter(Boolean);
    const unique = [...new Set(reasons)];
    const priority = unique.filter((reason) => /company_promo_or_recommended_content|company-culture|welcoming-workplace|employer-overview|weak-job-signals-company-culture|weak-job-signals-employer-overview|employee-count|alumni|recommended|similar|left-list/i.test(reason));
    const rest = unique.filter((reason) => !priority.includes(reason));
    return [...priority, ...rest].slice(0, 12);
  }

  function topLinkedInRejectedCandidatePreview(candidates = []) {
    const candidate = candidates
      .filter((item) => item.rejected)
      .sort((a, b) => b.score - a.score)[0] || null;
    return cleanText(candidate?.text || "").slice(0, 150);
  }

  function collectLinkedInContainerCandidates(doc = root.document, options = {}) {
    const candidates = [];
    const seen = new Set();
    const addCandidate = (node, selector, index, depth = 0, parentPath = "") => {
      if (!node || seen.has(node) || isHidden(node)) return null;
      seen.add(node);
      const text = readLinkedInLocatorText(node);
      if (!text || text.length < 60) return null;
      const path = describeLinkedInNodePath(node, selector, parentPath);
      const scored = scoreLinkedInContainer({ node, text, selector, index, depth, path, currentJobId: options.currentJobId });
      const candidate = {
        node,
        selector,
        text,
        depth,
        path,
        candidateSourceType: linkedInCandidateSourceType(node, selector, text),
        ...scored
      };
      candidates.push(candidate);
      if ((candidate.rejected || candidate.reasons.includes("broad-structural-container")) && depth < 3 && candidates.length < 180) {
        safeQueryAll(node, LINKEDIN_LOCATOR_CHILD_SELECTOR).forEach((child, childIndex) => {
          addCandidate(child, `${selector} > ${LINKEDIN_LOCATOR_CHILD_SELECTOR}`, childIndex, depth + 1, path);
        });
      }
      return candidate;
    };

    LINKEDIN_LOCATOR_CANDIDATE_SELECTORS.forEach((selector, index) => {
      safeQueryAll(doc, selector).forEach((node) => addCandidate(node, selector, index, 0, ""));
    });
    collectLinkedInDescriptionAnchorCandidates(doc).forEach((node, index) => {
      addCandidate(node, "text-anchor:description", index, 0, "");
      walkLinkedInAncestors(node, (ancestor, depth) => {
        addCandidate(ancestor, "ancestor:text-anchor:description", index + depth, depth, "");
      });
    });
    if (options.currentJobId) {
      [
        `[data-job-id='${options.currentJobId}']`,
        `[data-occludable-job-id='${options.currentJobId}']`,
        `[href*='${options.currentJobId}']`
      ].forEach((selector, selectorIndex) => {
        safeQueryAll(doc, selector).forEach((node, nodeIndex) => {
          addCandidate(node, selector, selectorIndex + nodeIndex, 0, "");
          walkLinkedInAncestors(node, (ancestor, depth) => {
            addCandidate(ancestor, `ancestor:${selector}`, selectorIndex + nodeIndex + depth, depth, "");
          }, 3);
        });
      });
    }
    return candidates;
  }

  function hasViableLinkedInPanelDescription(candidate = {}) {
    const text = cleanText(candidate.text || "");
    const header = extractLinkedInHeaderFieldsFromText(text);
    if (
      hasMeaningfulLinkedInDescription(text) &&
      hasLinkedInStructuralActivePanelEvidence(candidate) &&
      linkedInEmployerOverviewAnalysis(text, header).score < 4
    ) {
      return true;
    }
    const body = findLinkedInDescriptionCandidate(candidate.node, header, { originalCandidateNode: candidate.node });
    if (!body?.text || body.rejected) return false;
    if (header.jobTitle && header.companyName && hasLinkedInPanelBoundReadableDescription(body.text, header)) return true;
    const structuralScore = snapshotStructuralScore(candidate, classifyLinkedInSnapshotModule(candidate));
    const roleScore = linkedInRoleSpecSignalScore(body.text);
    return structuralScore >= 3 &&
      roleScore >= 6 &&
      hasLinkedInPanelBoundReadableDescription(body.text, header) &&
      linkedInEmployerOverviewAnalysis(body.text, header).score < 4;
  }

  function hasLinkedInStructuralActivePanelEvidence(candidate = {}) {
    const node = candidate.node || null;
    const text = cleanText(candidate.text || "");
    const selector = cleanText(candidate.selector || "");
    const sourceType = candidate.candidateSourceType || linkedInCandidateSourceType(node, selector, text);
    const reasons = Array.isArray(candidate.reasons) ? candidate.reasons : [];
    if (!node || isHidden(node)) return false;
    if (isLinkedInRootLikeContainer(node, selector)) return false;
    if (rejectLinkedInListContainer({ node, text, selector }).rejected) return false;
    if (["active-detail-panel", "active-detail-description", "description-anchor"].includes(sourceType) &&
        (hasLinkedInRightPanelGeometry(node) || LINKEDIN_DETAIL_SELECTOR_PATTERN.test(`${selector} ${classAndIdText(node)}`))) {
      return true;
    }
    if (hasLinkedInRightPanelGeometry(node) &&
        (hasLinkedInHeaderEvidence(node, text) || reasons.some((reason) => /active-header|title-company-header|nearby-active-header/i.test(reason))) &&
        (reasons.some((reason) => /description-body|panel-bound-description|about-job-section|meaningful-description/i.test(reason)) || linkedInRoleSpecSignalScore(text) >= 4)) {
      return true;
    }
    if (reasons.some((reason) => /current-job-id-match/i.test(reason)) &&
        reasons.some((reason) => /active-header|title-company-header|description-body|panel-bound-description/i.test(reason))) {
      return true;
    }
    return false;
  }

  function scoreLinkedInActiveContainer(node, text = "", selector = "", index = 0) {
    return scoreLinkedInContainer({ node, text, selector, index, depth: 0, path: selector });
  }

  function scoreLinkedInContainer(candidate = {}) {
    const node = candidate.node;
    const selector = candidate.selector || "";
    const index = Number(candidate.index || 0);
    const cleanValue = cleanText(candidate.text || "");
    const lower = cleanValue.toLowerCase();
    const reasons = [];
    const rejection = rejectLinkedInListContainer({ node, text: cleanValue, selector });
    const broadStructural = isLinkedInBroadStructuralContainer(node, selector, cleanValue);
    const headerFields = extractLinkedInHeaderFieldsFromText(cleanValue);
    const promoStart = linkedInCompanyPromoStartAnalysis(cleanValue, headerFields);
    const weakPromoIdentity = !headerFields.jobTitle ||
      !headerFields.companyName ||
      /^unknown (?:role|company)$/i.test(headerFields.jobTitle) ||
      /^unknown (?:role|company)$/i.test(headerFields.companyName);
    const promoRejected = promoStart.contaminated && weakPromoIdentity;
    const headerEvidence = hasLinkedInHeaderEvidence(node, cleanValue);
    const associatedHeaderEvidence = headerEvidence || Boolean(findLinkedInAssociatedHeaderNode(node, root.document, findLinkedInDescriptionNode(node) || node));
    const titleCompanyHeaderEvidence = Boolean(headerFields.jobTitle && headerFields.companyName);
    const shouldScoreDescription = titleCompanyHeaderEvidence ||
      headerEvidence ||
      associatedHeaderEvidence ||
      hasLinkedInRightPanelGeometry(node) ||
      LINKEDIN_DETAIL_SELECTOR_PATTERN.test(`${selector} ${classAndIdText(node)}`);
    const descriptionCandidate = shouldScoreDescription
      ? findLinkedInDescriptionCandidate(node, headerFields, { originalCandidateNode: node })
      : emptyLinkedInDescriptionCandidate("missing-title-company-for-body-score");
    const panelBoundDescription = Boolean(
      descriptionCandidate?.text &&
      !descriptionCandidate.rejected &&
      hasLinkedInPanelBoundReadableDescription(descriptionCandidate.text, headerFields)
    );
    let score = Math.min(cleanValue.length, 8_000) / 100;
    score += Math.max(0, LINKEDIN_LOCATOR_CANDIDATE_SELECTORS.length - index) * 2;

    if (LINKEDIN_DETAIL_SELECTOR_PATTERN.test(selector) || LINKEDIN_DETAIL_SELECTOR_PATTERN.test(classAndIdText(node))) {
      score += 150;
      reasons.push("linkedin-detail-selector");
    }
    if (/scaffold-layout__detail|right-rail|job-view-layout/i.test(selector) || /scaffold-layout__detail|right-rail|job-view-layout/i.test(classAndIdText(node))) {
      score += 90;
      reasons.push("right-detail-structure");
    }
    if (hasLinkedInRightPanelGeometry(node)) {
      score += 45;
      reasons.push("right-panel-geometry");
    }
    if (safeQuery(node, "h1, [role='heading']")) {
      score += 35;
      reasons.push("active-title-heading");
    }
    if (headerEvidence) {
      score += 48;
      reasons.push("active-header-evidence");
    } else if (associatedHeaderEvidence) {
      score += 34;
      reasons.push("nearby-active-header-evidence");
    } else {
      score -= 28;
      reasons.push("header-uncertain");
    }
    if (titleCompanyHeaderEvidence) {
      score += 55;
      reasons.push("title-company-header-lines");
    }
    if (readFirstText(node, [".jobs-unified-top-card__company-name", ".job-details-jobs-unified-top-card__company-name", "a[href*='/company/']"])) {
      score += 24;
      reasons.push("active-company-near-heading");
    }
    if (readFirstText(node, [".jobs-unified-top-card__bullet", ".job-details-jobs-unified-top-card__primary-description-container", "[class*='location' i]"])) {
      score += 18;
      reasons.push("active-location-near-heading");
    }
    if (LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanValue)) {
      score += 90;
      reasons.push("about-job-section");
    }
    if (/responsibilit|requirement|qualification|skills?|experience|about decagon|about the company/i.test(cleanValue)) {
      score += 55;
      reasons.push("description-section-signals");
    }
    if (/salary|benefit|location|hybrid|remote|on-site|onsite|full-time|part-time/i.test(cleanValue)) {
      score += 25;
      reasons.push("job-meta-signals");
    }
    if (/\b(?:Apply|Easy Apply)\b/i.test(cleanValue) && /\bSave\b/i.test(cleanValue)) {
      score += 18;
      reasons.push("active-apply-save-controls");
    }
    if (cleanValue.length >= MIN_EXPANDED_DESCRIPTION_CHARS) {
      score += 45;
      reasons.push("expanded-description-length");
    }
    if (hasMeaningfulLinkedInDescription(cleanValue)) {
      score += 45;
      reasons.push("meaningful-description-section");
    }
    if (panelBoundDescription) {
      score += 82;
      reasons.push("panel-bound-description-candidate");
    } else if (descriptionCandidate?.text && descriptionCandidate.score >= 70 && !descriptionCandidate.rejected) {
      score += 36;
      reasons.push("description-body-candidate");
    }
    if (candidate.currentJobId && !broadStructural && !LINKEDIN_LIST_SELECTOR_PATTERN.test(selector) && linkedInCandidateMatchesCurrentJobId(node, cleanValue, candidate.currentJobId)) {
      score += 42;
      reasons.push("current-job-id-match");
    }
    if (broadStructural) {
      score -= 70;
      reasons.push("broad-structural-container");
    }
    if (rejection.rejected) {
      score -= 420;
      reasons.push(...rejection.reasons);
    }
    if (promoRejected) {
      score -= 420;
      reasons.push("company_promo_or_recommended_content", ...promoStart.reasons);
    } else if (promoStart.contaminated) {
      score -= 90;
      reasons.push(...promoStart.reasons);
    }
    if (!hasMeaningfulLinkedInDescription(cleanValue) && !panelBoundDescription) {
      score -= 120;
      reasons.push("missing-meaningful-description");
    }
    if (lower.length > 18_000) {
      score -= 80;
      reasons.push("too-large-for-single-job");
    }
    return {
      score,
      reasons: [...new Set(reasons)],
      rejected: rejection.rejected || promoRejected,
      rejectionReasons: [...new Set([...rejection.reasons, ...(promoRejected ? ["company_promo_or_recommended_content", ...promoStart.reasons] : [])])]
    };
  }

  function rejectLinkedInListContainer(candidate = {}) {
    const node = candidate.node;
    const selector = candidate.selector || "";
    const text = cleanText(candidate.text || "");
    const classText = classAndIdText(node);
    const reasons = [];
    const cardCount = linkedInJobCardCount(node);
    const viewedCount = (text.match(/\bViewed\b/gi) || []).length;
    const promotedCount = (text.match(/\bPromoted\b/gi) || []).length;
    const easyApplyCount = (text.match(/\bEasy Apply\b/gi) || []).length;
    const salaryCount = (text.match(/(?:£|\$|€|GBP)\s?[\d,]+/gi) || []).length;
    const titleLikeCount = text.split(/\n+/).map(cleanText).filter((line) => looksLikeLinkedInActiveTitleLine(line)).length;
    const hasActiveAnchor = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text);

    if (LINKEDIN_LIST_SELECTOR_PATTERN.test(selector) || LINKEDIN_LIST_SELECTOR_PATTERN.test(classText)) reasons.push("left-list-container");
    if (/\bTop job picks for you\b/i.test(text)) reasons.push("top-job-picks-list");
    if (/\bBased on your profile\b/i.test(text)) reasons.push("profile-based-recommendation-list");
    if (cardCount > 3) reasons.push("too-many-job-card-descendants");
    if (viewedCount + promotedCount >= 4) reasons.push("repeated-viewed-promoted-labels");
    if (easyApplyCount >= 5) reasons.push("repeated-easy-apply-controls");
    if (salaryCount >= 4 && titleLikeCount >= 4) reasons.push("multiple-salary-snippets");
    if (titleLikeCount >= 6 && (viewedCount + promotedCount + easyApplyCount >= 3)) reasons.push("multiple-unrelated-job-titles");
    if (looksLikeLinkedInLeftListText(text)) reasons.push("left-list-text-pattern");
    if (hasActiveAnchor && reasons.length && (cardCount > 3 || LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text))) reasons.push("too-broad-left-and-detail");

    return {
      rejected: reasons.length > 0,
      reasons: [...new Set(reasons)]
    };
  }

  function collectLinkedInDescriptionAnchorCandidates(doc = root.document) {
    const nodes = [];
    const seen = new Set();
    const selector = [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description-content",
      ".jobs-description",
      ".jobs-box__html-content",
      "[class*='description' i]",
      "h2",
      "h3",
      "h4",
      "p",
      "span",
      "strong",
      "li",
      "section",
      "article",
      "div"
    ].join(", ");
    safeQueryAll(doc, selector).forEach((node) => {
      if (!node || seen.has(node) || isHidden(node)) return;
      const text = readLinkedInLocatorText(node);
      if (!LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text) && !hasLinkedInActiveDetailSignals(text)) return;
      seen.add(node);
      nodes.push(node);
      linkedInNearbyAnchorNodes(node).forEach((nearby) => {
        if (!nearby || seen.has(nearby) || isHidden(nearby)) return;
        const nearbyText = readLinkedInLocatorText(nearby);
        if (!LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(nearbyText) && !hasLinkedInActiveDetailSignals(nearbyText)) return;
        seen.add(nearby);
        nodes.push(nearby);
      });
    });
    collectLinkedInTextWalkerAnchors(doc).forEach((node) => {
      if (!node || seen.has(node) || isHidden(node)) return;
      seen.add(node);
      nodes.push(node);
      linkedInNearbyAnchorNodes(node).forEach((nearby) => {
        if (!nearby || seen.has(nearby) || isHidden(nearby)) return;
        const nearbyText = readLinkedInLocatorText(nearby);
        if (!LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(nearbyText) && !hasLinkedInActiveDetailSignals(nearbyText)) return;
        seen.add(nearby);
        nodes.push(nearby);
      });
    });
    return nodes.slice(0, 80);
  }

  function linkedInNearbyAnchorNodes(node) {
    const nodes = [];
    const parent = node?.parentElement || node?.parentNode || null;
    const grandparent = parent?.parentElement || parent?.parentNode || null;
    if (parent) nodes.push(parent);
    if (grandparent) nodes.push(grandparent);
    const siblings = parent ? Array.from(parent.children || []) : [];
    const index = siblings.indexOf(node);
    if (index >= 0) {
      nodes.push(...siblings.slice(Math.max(0, index - 2), index + 5));
    }
    return nodes.filter(Boolean);
  }

  function collectLinkedInTextWalkerAnchors(doc = root.document) {
    return findVisibleTextAnchors(doc, LINKEDIN_ABOUT_JOB_PHRASE, {
      source: "legacy_text_walker",
      disableViewportProbe: true
    }).anchors.map((anchor) => anchor.node).filter(Boolean).slice(0, 80);
  }

  function findVisibleTextAnchors(rootNode = root.document, phrase = LINKEDIN_ABOUT_JOB_PHRASE, options = {}) {
    const doc = linkedInDocumentForRoot(rootNode);
    const searchRoot = linkedInAnchorSearchRoot(rootNode, doc);
    const result = {
      anchors: [],
      rejected: [],
      rawDocumentTextContainsAboutJob: linkedInRawDocumentTextContainsAboutJob(doc),
      treeWalkerTextContainsAboutJob: false,
      anchorSearchRoot: linkedInAnchorSearchRootLabel(searchRoot, doc),
      anchorSearchMethod: LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
      textNodesScannedCount: 0,
      textNodesVisibleCount: 0
    };
    if (!searchRoot) {
      result.rejected.push({
        path: "",
        preview: "",
        reasons: ["missing-anchor-search-root"],
        visibility: "missing"
      });
      return result;
    }

    const textNodes = collectLinkedInAnchorTextNodes(searchRoot, doc, options);
    const visibleEntries = [];
    const maxNodes = Math.max(0, Number(options.maxTextNodes || 7000));
    for (const textNode of textNodes.slice(0, maxNodes || textNodes.length)) {
      result.textNodesScannedCount += 1;
      const text = cleanText(textNode?.nodeValue || textNode?.textContent || "");
      if (!text) continue;
      if (linkedInTextContainsPhrase(text, phrase)) result.treeWalkerTextContainsAboutJob = true;
      const visibility = linkedInTextNodeVisibility(textNode, doc);
      if (!visibility.visible) {
        if (linkedInTextContainsPhrase(text, phrase)) {
          result.rejected.push(linkedInRejectedAnchorSummary(visibility.element, text, [visibility.reason || "text-node-not-visible"], visibility));
        }
        continue;
      }
      result.textNodesVisibleCount += 1;
      visibleEntries.push({ textNode, text, element: visibility.element, visibility });
    }

    const seen = new Set();
    const addAnchor = (entry, text, joinedEntries = []) => {
      const elements = [entry, ...joinedEntries].map((item) => item.element).filter(Boolean);
      const anchorNode = linkedInCommonAncestorElement(elements) || entry.element;
      if (!anchorNode) return;
      const key = `${describeLinkedInNodePath(anchorNode, "visible-about-job-anchor")}:${cleanText(text).toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      const contextText = cleanText(readLinkedInLocatorText(anchorNode) || text || phrase);
      const contextRejection = linkedInAboutAnchorContextRejection(anchorNode, contextText);
      if (contextRejection.rejected) {
        result.rejected.push(linkedInRejectedAnchorSummary(anchorNode, contextText, contextRejection.reasons, entry.visibility));
        return;
      }
      const exact = isLinkedInAboutTheJobAnchorText(text);
      const line = cleanText(text).split(/\n+/).map(cleanText).find((item) => isLinkedInAboutTheJobAnchorText(item));
      const boundingBox = entry.visibility?.boundingBox || safeClientRect(anchorNode);
      const anchor = {
        found: true,
        node: anchorNode,
        path: describeLinkedInNodePath(anchorNode, "visible-about-job-anchor"),
        preview: exact ? cleanText(text).slice(0, 150) : line ? line.slice(0, 150) : LINKEDIN_ABOUT_JOB_PHRASE,
        boundingBox,
        visibility: "visible",
        visibilityReason: entry.visibility?.reason || "visible",
        source: options.source || "tree_walker",
        anchorSearchMethod: LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
        textNodeCount: Math.max(1, joinedEntries.length + 1),
        reasons: [
          ...linkedInAboutAnchorConfidenceReasons(anchorNode, contextText, { exact, line, options }),
          "visible-text-node-anchor",
          options.source === "viewport_probe" ? "viewport-probe-anchor" : "",
          hasLinkedInRightPanelGeometry(anchorNode) || linkedInRectLooksRightPanel(boundingBox, doc) ? "right-panel-geometry-preference" : ""
        ].filter(Boolean)
      };
      result.anchors.push(anchor);
    };

    visibleEntries.forEach((entry, index) => {
      if (linkedInTextContainsPhrase(entry.text, phrase)) addAnchor(entry, entry.text);
      let combined = entry.text;
      const joined = [];
      for (let offset = 1; offset <= 5 && index + offset < visibleEntries.length; offset += 1) {
        const next = visibleEntries[index + offset];
        if (!linkedInTextEntriesAreNearby(entry, next)) break;
        combined = cleanText(`${combined} ${next.text}`);
        joined.push(next);
        if (linkedInTextContainsPhrase(combined, phrase)) {
          result.treeWalkerTextContainsAboutJob = true;
          addAnchor(entry, combined, joined);
          break;
        }
      }
    });

    result.anchors.sort((a, b) => {
      const scoreDiff = linkedInAboutAnchorScore(b) - linkedInAboutAnchorScore(a);
      if (Math.abs(scoreDiff) > 20) return scoreDiff;
      const rightDiff = Number(linkedInRectLooksRightPanel(b.boundingBox, doc)) - Number(linkedInRectLooksRightPanel(a.boundingBox, doc));
      if (rightDiff) return rightDiff;
      return cleanText(readLinkedInLocatorText(a.node)).length - cleanText(readLinkedInLocatorText(b.node)).length;
    });
    return result;
  }

  function linkedInDocumentForRoot(rootNode) {
    if (rootNode?.nodeType === 9 || rootNode?.body || rootNode?.documentElement) return rootNode;
    return rootNode?.ownerDocument || root.document || null;
  }

  function linkedInAnchorSearchRoot(rootNode, doc) {
    if (!rootNode) return doc?.body || doc?.documentElement || doc || null;
    if (rootNode.nodeType === 9 || rootNode.body || rootNode.documentElement) return rootNode.body || rootNode.documentElement || rootNode;
    return rootNode;
  }

  function linkedInAnchorSearchRootLabel(searchRoot, doc) {
    if (!searchRoot) return "";
    if (doc && searchRoot === doc.body) return "document.body";
    if (doc && searchRoot === doc.documentElement) return "document.documentElement";
    return describeLinkedInNodePath(searchRoot, "anchor-search-root");
  }

  function collectLinkedInAnchorTextNodes(searchRoot, doc, options = {}) {
    const nodes = [];
    try {
      const walker = doc?.createTreeWalker?.(searchRoot, 4);
      if (walker) {
        let textNode = walker.nextNode?.();
        while (textNode && nodes.length < 9000) {
          nodes.push(textNode);
          textNode = walker.nextNode?.();
        }
        if (nodes.length || !options.allowRootTextFallback) return nodes;
      }
    } catch {
      // Fall through to the lightweight DOM walker used by the test harness.
    }
    collectLinkedInFallbackTextNodes(searchRoot, nodes, 0, {
      ...options,
      documentBody: doc?.body || null,
      documentElement: doc?.documentElement || null
    });
    return nodes;
  }

  function collectLinkedInFallbackTextNodes(node, nodes = [], depth = 0, options = {}) {
    if (!node || depth > 80 || nodes.length >= 9000) return nodes;
    if (node.nodeType === 3) {
      nodes.push(node);
      return nodes;
    }
    const children = Array.from(node.childNodes || node.children || []);
    if (children.length) {
      children.forEach((child) => collectLinkedInFallbackTextNodes(child, nodes, depth + 1, options));
      return nodes;
    }
    const text = cleanText(node.innerText || node.textContent || "");
    const tagName = String(node.tagName || node.nodeName || "").toLowerCase();
    const isDocumentShell = /^(?:html|body)$/i.test(tagName) || node.body || node.documentElement || node === options.documentBody || node === options.documentElement;
    if (text && (!isDocumentShell || options.allowRootTextFallback)) {
      nodes.push({
        nodeType: 3,
        nodeValue: text,
        textContent: text,
        parentElement: node,
        parentNode: node,
        getBoundingClientRect: node.getBoundingClientRect ? () => node.getBoundingClientRect() : undefined
      });
    }
    return nodes;
  }

  function linkedInTextContainsPhrase(text = "", phrase = LINKEDIN_ABOUT_JOB_PHRASE) {
    const phrasePattern = new RegExp(`\\b${cleanText(phrase).split(/\s+/).map(escapeRegExp).join("\\s+")}\\b`, "i");
    return phrasePattern.test(cleanText(text).replace(/\s+/g, " "));
  }

  function escapeRegExp(value = "") {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function linkedInRawDocumentTextContainsAboutJob(doc = root.document) {
    const body = doc?.body || doc?.documentElement || doc || {};
    return linkedInTextContainsPhrase(body.innerText || "", LINKEDIN_ABOUT_JOB_PHRASE) ||
      linkedInTextContainsPhrase(body.textContent || "", LINKEDIN_ABOUT_JOB_PHRASE);
  }

  function linkedInTextNodeVisibility(textNode, doc = root.document) {
    const element = linkedInNearestElement(textNode?.parentElement || textNode?.parentNode || textNode);
    if (!element) return { visible: false, reason: "missing-parent-element", element: null, boundingBox: null };
    if (linkedInElementHiddenForAnchorSearch(element)) {
      return { visible: false, reason: "hidden-by-style-or-ancestor", element, boundingBox: safeClientRect(element) };
    }
    const rangeRect = linkedInTextNodeRangeRect(textNode, doc);
    const fallbackRect = rangeRect || linkedInNearestRenderedRect(element);
    if (!fallbackRect || Number(fallbackRect.width || 0) <= 0 || Number(fallbackRect.height || 0) <= 0) {
      return { visible: false, reason: "no-rendered-text-box", element, boundingBox: fallbackRect || safeClientRect(element) };
    }
    if (!linkedInRectIntersectsVisibleArea(fallbackRect, element, doc)) {
      return { visible: false, reason: "outside-visible-viewport-or-scroll-container", element, boundingBox: fallbackRect };
    }
    const hit = linkedInElementFromPointSupportsRect(fallbackRect, element, doc);
    return {
      visible: true,
      reason: hit ? "visible-range-element-from-point" : rangeRect ? "visible-range-rect" : "visible-nearby-rendered-box",
      element,
      boundingBox: fallbackRect
    };
  }

  function linkedInNearestElement(node) {
    let current = node || null;
    let depth = 0;
    while (current && depth < 8) {
      if (current.nodeType === 1 || current.tagName || current.getBoundingClientRect) return current;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return null;
  }

  function linkedInElementHiddenForAnchorSearch(element) {
    if (!element || isHidden(element)) return true;
    let current = element;
    let depth = 0;
    while (current && current.nodeType === 1 && depth < 12) {
      const style = current.getAttribute?.("style") || "";
      if (/opacity\s*:\s*0(?:[;\s]|$)/i.test(style)) return true;
      try {
        const computed = root.getComputedStyle?.(current);
        if (computed && Number.parseFloat(computed.opacity || "1") <= 0.01) return true;
      } catch {
        // Ignore computed-style lookup failures on lightweight test nodes.
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  }

  function linkedInTextNodeRangeRect(textNode, doc = root.document) {
    try {
      if (typeof textNode?.getBoundingClientRect === "function") return linkedInDomRectToClientRect(textNode.getBoundingClientRect());
      const range = doc?.createRange?.();
      if (!range) return null;
      range.selectNodeContents?.(textNode);
      const rect = linkedInDomRectToClientRect(range.getBoundingClientRect?.());
      range.detach?.();
      return rect;
    } catch {
      return null;
    }
  }

  function linkedInDomRectToClientRect(rect) {
    if (!rect) return null;
    return {
      left: Number(rect.left || 0),
      top: Number(rect.top || 0),
      width: Number(rect.width || 0),
      height: Number(rect.height || 0)
    };
  }

  function linkedInNearestRenderedRect(element) {
    const rect = safeClientRect(element);
    if (rect && (rect.width > 0 || rect.height > 0)) return rect;
    const childRect = linkedInFirstRenderedDescendantRect(element, 0);
    if (childRect) return childRect;
    let current = element?.parentElement || element?.parentNode || null;
    let depth = 0;
    while (current && depth < 4) {
      const parentRect = safeClientRect(current);
      if (parentRect && parentRect.width > 0 && parentRect.height > 0) return parentRect;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return rect;
  }

  function linkedInFirstRenderedDescendantRect(node, depth = 0) {
    if (!node || depth > 4) return null;
    const children = Array.from(node.children || node.childNodes || []);
    for (const child of children.slice(0, 24)) {
      const rect = safeClientRect(child);
      if (rect && rect.width > 0 && rect.height > 0 && !linkedInElementHiddenForAnchorSearch(child)) return rect;
      const nested = linkedInFirstRenderedDescendantRect(child, depth + 1);
      if (nested) return nested;
    }
    return null;
  }

  function linkedInRectIntersectsVisibleArea(rect, element, doc = root.document) {
    const viewportWidth = Number(root.innerWidth || doc?.documentElement?.clientWidth || 0);
    const viewportHeight = Number(root.innerHeight || doc?.documentElement?.clientHeight || 0);
    if (!viewportWidth || !viewportHeight) return true;
    const right = Number(rect.left || 0) + Number(rect.width || 0);
    const bottom = Number(rect.top || 0) + Number(rect.height || 0);
    if (right >= 0 && bottom >= 0 && Number(rect.left || 0) <= viewportWidth && Number(rect.top || 0) <= viewportHeight) return true;
    let current = element?.parentElement || element?.parentNode || null;
    let depth = 0;
    while (current && depth < 8) {
      if (isScrollableNode(current) && !isHidden(current)) {
        const scrollRect = safeClientRect(current);
        if (scrollRect) {
          const scrollRight = scrollRect.left + scrollRect.width;
          const scrollBottom = scrollRect.top + scrollRect.height;
          if (right >= scrollRect.left && bottom >= scrollRect.top && rect.left <= scrollRight && rect.top <= scrollBottom) return true;
        }
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  }

  function linkedInElementFromPointSupportsRect(rect, element, doc = root.document) {
    try {
      const fn = doc?.elementFromPoint || root.document?.elementFromPoint;
      if (!fn) return false;
      const viewportWidth = Number(root.innerWidth || doc?.documentElement?.clientWidth || 0);
      const viewportHeight = Number(root.innerHeight || doc?.documentElement?.clientHeight || 0);
      if (!viewportWidth || !viewportHeight) return false;
      const x = Math.max(0, Math.min(viewportWidth - 1, Number(rect.left || 0) + Number(rect.width || 0) / 2));
      const y = Math.max(0, Math.min(viewportHeight - 1, Number(rect.top || 0) + Number(rect.height || 0) / 2));
      const hit = fn.call(doc, x, y);
      return Boolean(hit && (nodeContains(element, hit) || nodeContains(hit, element) || hit === element));
    } catch {
      return false;
    }
  }

  function linkedInTextEntriesAreNearby(first, second) {
    if (!first || !second) return false;
    if (linkedInCommonAncestorElement([first.element, second.element])) return true;
    const firstRect = first.visibility?.boundingBox || safeClientRect(first.element);
    const secondRect = second.visibility?.boundingBox || safeClientRect(second.element);
    if (!firstRect || !secondRect) return true;
    return Math.abs(Number(secondRect.top || 0) - Number(firstRect.top || 0)) <= 80;
  }

  function linkedInCommonAncestorElement(elements = []) {
    const [first, ...rest] = elements.filter(Boolean);
    if (!first) return null;
    const ancestors = [];
    let current = first;
    let depth = 0;
    while (current && depth < 12) {
      ancestors.push(current);
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return ancestors.find((ancestor) => rest.every((element) => nodeContains(ancestor, element))) || first;
  }

  function linkedInRectLooksRightPanel(rect, doc = root.document) {
    const viewportWidth = Number(root.innerWidth || doc?.documentElement?.clientWidth || 0);
    if (!rect || !viewportWidth || Number(rect.width || 0) <= 0) return false;
    return Number(rect.left || 0) >= viewportWidth * 0.32;
  }

  function linkedInRejectedAnchorSummary(node, text = "", reasons = [], visibility = {}) {
    return {
      path: describeLinkedInNodePath(node, "rejected-visible-about-job-anchor"),
      preview: cleanText(text).slice(0, 150),
      visibility: visibility?.reason || "rejected",
      boundingBox: visibility?.boundingBox || safeClientRect(node),
      reasons: [...new Set(reasons.filter(Boolean))].slice(0, 8)
    };
  }

  function linkedInAboutAnchorSummary(anchor = {}) {
    return {
      path: anchor.path || describeLinkedInNodePath(anchor.node, "visible-about-job-anchor"),
      preview: cleanText(anchor.preview || readLinkedInLocatorText(anchor.node) || "").slice(0, 150),
      boundingBox: anchor.boundingBox || safeClientRect(anchor.node),
      visibility: anchor.visibility || "",
      visibilityReason: anchor.visibilityReason || "",
      source: anchor.source || "",
      anchorSearchMethod: anchor.anchorSearchMethod || LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
      textNodeCount: Number(anchor.textNodeCount || 1),
      reasons: (anchor.reasons || []).slice(0, 8)
    };
  }

  function linkedInAnchorDiagnosticsFields(anchor = {}) {
    return {
      rawDocumentTextContainsAboutJob: Boolean(anchor.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(anchor.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: Number(anchor.visibleTextNodeAboutJobCount || 0),
      viewportProbeAboutJobCount: Number(anchor.viewportProbeAboutJobCount || 0),
      visibleAboutJobAnchors: anchor.visibleAboutJobAnchors || (anchor.found ? [linkedInAboutAnchorSummary(anchor)] : []),
      rejectedAboutJobAnchors: anchor.rejectedAboutJobAnchors || [],
      anchorSearchRoot: anchor.anchorSearchRoot || "",
      anchorSearchMethod: anchor.anchorSearchMethod || "",
      textNodesScannedCount: Number(anchor.textNodesScannedCount || 0),
      textNodesVisibleCount: Number(anchor.textNodesVisibleCount || 0),
      elementFromPointSamples: anchor.elementFromPointSamples || [],
      viewportRightPanelProbe: anchor.viewportRightPanelProbe || { points: [], reason: "", aboutJobAnchorCount: 0, samples: [] }
    };
  }

  function probeLinkedInViewportForAboutAnchors(doc = root.document, url = currentUrl()) {
    const viewportWidth = Number(root.innerWidth || doc?.documentElement?.clientWidth || 0);
    const viewportHeight = Number(root.innerHeight || doc?.documentElement?.clientHeight || 900);
    const points = [];
    const samples = [];
    const anchors = [];
    const rejected = [];
    const seenElements = new Set();
    const seenAnchors = new Set();
    const fn = doc?.elementFromPoint || root.document?.elementFromPoint;
    if (!fn || !viewportWidth || !viewportHeight) {
      return {
        points,
        samples,
        anchors,
        rejected,
        reason: "elementFromPoint-unavailable"
      };
    }
    [0.6, 0.68, 0.75, 0.82, 0.88].forEach((xRatio) => {
      [0.24, 0.34, 0.44, 0.56, 0.72, 0.88].forEach((yRatio) => {
        points.push({
          x: Math.round(viewportWidth * xRatio),
          y: Math.round(viewportHeight * yRatio)
        });
      });
    });
    for (const point of points) {
      let element = null;
      try {
        element = fn.call(doc, point.x, point.y);
      } catch {
        element = null;
      }
      const sample = {
        x: point.x,
        y: point.y,
        elementPath: describeLinkedInNodePath(element, "viewport-probe"),
        tag: String(element?.tagName || element?.nodeName || "").toLowerCase(),
        className: cleanText(element?.className || element?.getAttribute?.("class") || "").slice(0, 120),
        textPreview: cleanText(readLinkedInLocatorText(element)).slice(0, 180)
      };
      samples.push(sample);
      let current = element;
      let depth = 0;
      while (current && depth <= 8) {
        if (!seenElements.has(current)) {
          seenElements.add(current);
          const found = findVisibleTextAnchors(current, LINKEDIN_ABOUT_JOB_PHRASE, {
            source: "viewport_probe",
            disableViewportProbe: true,
            document: doc,
            allowRootTextFallback: true
          });
          found.rejected.forEach((item) => rejected.push(item));
          found.anchors.forEach((anchor) => {
            const key = anchor.path || describeLinkedInNodePath(anchor.node, "viewport-probe-anchor");
            if (seenAnchors.has(key)) return;
            seenAnchors.add(key);
            anchors.push(anchor);
          });
        }
        current = current.parentElement || current.parentNode || null;
        depth += 1;
      }
    }
    return {
      points,
      samples: samples.slice(0, 40),
      anchors,
      rejected,
      reason: anchors.length ? "viewport-probe-about-anchor-found" : "viewport-probe-no-about-anchor"
    };
  }

  function linkedInAboutAnchorSearchDiagnostics(doc = root.document, url = currentUrl(), options = {}) {
    const visibleSearch = findVisibleTextAnchors(doc, LINKEDIN_ABOUT_JOB_PHRASE, {
      source: "tree_walker",
      disableViewportProbe: true
    });
    const shouldProbe = detectLinkedInJobPage(url, doc) && options.skipViewportProbe !== true;
    const probe = shouldProbe ? probeLinkedInViewportForAboutAnchors(doc, url) : {
      points: [],
      samples: [],
      anchors: [],
      rejected: [],
      reason: shouldProbe ? "" : "viewport-probe-skipped"
    };
    const visibleAnchors = [...visibleSearch.anchors, ...probe.anchors];
    const rejectedAnchors = [...visibleSearch.rejected, ...probe.rejected];
    return {
      rawDocumentTextContainsAboutJob: Boolean(visibleSearch.rawDocumentTextContainsAboutJob),
      treeWalkerTextContainsAboutJob: Boolean(visibleSearch.treeWalkerTextContainsAboutJob),
      visibleTextNodeAboutJobCount: visibleSearch.anchors.length,
      viewportProbeAboutJobCount: probe.anchors.length,
      visibleAboutJobAnchors: visibleAnchors.map(linkedInAboutAnchorSummary).slice(0, 12),
      rejectedAboutJobAnchors: rejectedAnchors.slice(0, 16),
      anchorSearchRoot: visibleSearch.anchorSearchRoot,
      anchorSearchMethod: probe.points.length
        ? `${LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD}+viewport-probe`
        : LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
      textNodesScannedCount: visibleSearch.textNodesScannedCount,
      textNodesVisibleCount: visibleSearch.textNodesVisibleCount,
      possibleRightPanelTextPreview: linkedInPossibleRightPanelTextPreview(doc, probe.samples),
      elementFromPointSamples: probe.samples,
      viewportRightPanelProbe: {
        points: probe.points,
        reason: probe.reason,
        aboutJobAnchorCount: probe.anchors.length,
        samples: probe.samples.slice(0, 20)
      }
    };
  }

  function linkedInPossibleRightPanelTextPreview(doc = root.document, samples = []) {
    const samplePreview = samples
      .map((sample) => cleanText(sample.textPreview || ""))
      .find((text) => /\babout\s+the\s+job\b|responsibilit|requirement|qualification|skills?|experience/i.test(text));
    if (samplePreview) return samplePreview.slice(0, 220);
    const candidates = safeQueryAll(doc, [
      ".jobs-search__job-details",
      ".jobs-search__right-rail",
      ".scaffold-layout__detail",
      ".jobs-details",
      "[class*='jobs-details' i]",
      "[class*='job-detail' i]",
      "main",
      "[role='main']",
      "section",
      "article",
      "div"
    ].join(", "))
      .filter((node) => node && !isHidden(node) && hasLinkedInRightPanelGeometry(node))
      .map((node) => cleanText(readLinkedInLocatorText(node)))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    return cleanText(candidates[0] || "").slice(0, 220);
  }

  function linkedInFilteredOutVisiblePanelReasons(candidates = []) {
    return (Array.isArray(candidates) ? candidates : [])
      .filter((candidate) => candidate?.rejected)
      .filter((candidate) => candidate.node && !isHidden(candidate.node) && !hasZeroSizeClientRect(candidate.node))
      .filter((candidate) => hasLinkedInRightPanelGeometry(candidate.node) || /detail|right|jobs/i.test(`${candidate.selector || ""} ${candidate.path || ""} ${classAndIdText(candidate.node)}`))
      .slice(0, 10)
      .map((candidate) => ({
        path: candidate.path || candidate.selector || describeLinkedInNodePath(candidate.node, "filtered-visible-panel"),
        preview: cleanText(candidate.text || readLinkedInLocatorText(candidate.node)).slice(0, 150),
        reasons: [...new Set([...(candidate.rejectionReasons || []), ...(candidate.reasons || [])])].slice(0, 8),
        boundingBox: safeBoundingBox(candidate.node)
      }));
  }

  function selectLinkedInAboutAnchorCandidate(candidates = []) {
    const anchored = candidates
      .filter((candidate) => candidate && !candidate.rejected)
      .filter((candidate) => !isLinkedInRootLikeContainer(candidate.node, candidate.selector))
      .filter((candidate) => !rejectLinkedInListContainer(candidate).rejected)
      .filter((candidate) => LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(candidate.text) || hasLinkedInActiveDetailSignals(candidate.text))
      .filter((candidate) => candidate.text.length >= MIN_EXTRACTED_JOB_CHARS)
      .filter((candidate) => hasMeaningfulLinkedInDescription(candidate.text))
      .sort((a, b) => {
        const scoreDiff = b.score - a.score;
        if (Math.abs(scoreDiff) > 25) return scoreDiff;
        const anchorPriorityA = String(a.selector || "").includes("text-anchor") ? 1 : 0;
        const anchorPriorityB = String(b.selector || "").includes("text-anchor") ? 1 : 0;
        if (anchorPriorityA !== anchorPriorityB) return anchorPriorityB - anchorPriorityA;
        const depthDiff = (b.depth || 0) - (a.depth || 0);
        if (depthDiff) return depthDiff;
        return a.text.length - b.text.length;
      });
    return anchored[0] || null;
  }

  function linkedInAboutJobExistsInDocument(doc = root.document) {
    try {
      const visible = findVisibleTextAnchors(doc, LINKEDIN_ABOUT_JOB_PHRASE, {
        source: "document_contains_about_job",
        disableViewportProbe: true
      });
      if (visible.anchors.length > 0) return true;
      return safeQueryAll(doc, "h1, h2, h3, h4, [role='heading'], strong, span, p, div")
        .some((node) => {
          if (!node || isHidden(node)) return false;
          const text = cleanText(node.innerText || node.textContent || "");
          return LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(text) ||
            text.split(/\n+/).map(cleanText).some((line) => LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(line));
        });
    } catch {
      return false;
    }
  }

  function walkLinkedInAncestors(node, visitor, maxDepth = 6) {
    let current = node?.parentElement || node?.parentNode || null;
    let depth = 1;
    while (current && depth <= maxDepth && !isLinkedInRootLikeContainer(current, "")) {
      visitor(current, depth);
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
  }

  function findLinkedInDescriptionNode(rootNode) {
    if (!rootNode) return null;
    const directSelectors = [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".jobs-description",
      ".jobs-description__container",
      ".jobs-description-content",
      "[class*='job-description' i]",
      "[id*='job-description' i]",
      "[class*='description' i]"
    ];
    const direct = directSelectors
      .flatMap((selector) => safeQueryAll(rootNode, selector).map((node) => ({ node, selector })))
      .filter((candidate) => candidate.node && !isHidden(candidate.node))
      .map((candidate) => ({
        ...candidate,
        text: readLinkedInLocatorText(candidate.node)
      }))
      .filter((candidate) => hasMeaningfulLinkedInDescription(candidate.text) || hasLinkedInPanelBoundReadableDescription(candidate.text))
      .sort((a, b) => scoreLinkedInDescriptionBodyCandidate(b).score - scoreLinkedInDescriptionBodyCandidate(a).score)[0]?.node || null;
    if (direct) return direct;
    if (hasMeaningfulLinkedInDescription(readLinkedInLocatorText(rootNode))) return rootNode;
    return null;
  }

  function findLinkedInDescriptionCandidate(rootNode, header = {}, options = {}) {
    if (!rootNode) return emptyLinkedInDescriptionCandidate("missing-root");
    const candidates = [];
    const seen = new Set();
    const addCandidate = (node, selector = "", category = "generic") => {
      if (!node || seen.has(node) || isHidden(node)) return;
      seen.add(node);
      const rawText = readLinkedInActiveContainerText(node);
      const prepared = trimLinkedInActiveDescriptionText(rawText, header);
      const scored = scoreLinkedInDescriptionBodyCandidate({
        node,
        selector,
        category,
        rawText,
        text: prepared.text,
        aboutSectionFound: prepared.aboutSectionFound,
        header,
        rootNode
      });
      candidates.push({
        node,
        selector,
        category,
        path: describeLinkedInNodePath(node, selector),
        rawText,
        text: prepared.text,
        aboutSectionFound: prepared.aboutSectionFound,
        ...scored
      });
    };

    [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      ".jobs-description",
      ".jobs-description__container",
      ".jobs-description-content",
      "[class*='job-description' i]",
      "[id*='job-description' i]",
      "[class*='jobs-description' i]",
      "[class*='description' i]"
    ].forEach((selector) => {
      safeQueryAll(rootNode, selector).forEach((node) => addCandidate(node, selector, "stable-description-selector"));
    });

    safeQueryAll(rootNode, "section, article, div, p, ul, ol").forEach((node) => {
      addCandidate(node, "section/article/div/p/ul/ol", "generic-panel-body");
    });

    if (options.originalCandidateNode && nodeContains(rootNode, options.originalCandidateNode)) {
      addCandidate(options.originalCandidateNode, "original-selected-candidate", "original-candidate");
    }
    addCandidate(rootNode, "active-detail-panel", "panel-fallback");

    const accepted = candidates
      .filter((candidate) => !candidate.rejected)
      .filter((candidate) => candidate.text.length >= MIN_EXTRACTED_JOB_CHARS)
      .sort((a, b) => {
        const scoreDiff = b.score - a.score;
        if (Math.abs(scoreDiff) > 18) return scoreDiff;
        const categoryPriority = linkedInDescriptionCategoryPriority(b.category) - linkedInDescriptionCategoryPriority(a.category);
        if (categoryPriority) return categoryPriority;
        return b.text.length - a.text.length;
      });

    const sortedCandidates = candidates.sort((a, b) => b.score - a.score);
    const selected = accepted[0] || sortedCandidates[0] || emptyLinkedInDescriptionCandidate("no-description-candidate");
    return {
      ...selected,
      candidateCount: candidates.length,
      candidateTextLengths: sortedCandidates
        .slice(0, 8)
        .map((candidate) => cleanText(candidate.text || candidate.rawText || "").length)
    };
  }

  function emptyLinkedInDescriptionCandidate(reason = "") {
    return {
      node: null,
      selector: "",
      category: "",
      path: "",
      rawText: "",
      text: "",
      aboutSectionFound: false,
      score: 0,
      rejected: true,
      positiveReasons: [],
      rejectionReasons: reason ? [reason] : [],
      candidateCount: 0,
      candidateTextLengths: []
    };
  }

  function linkedInDescriptionCategoryPriority(category = "") {
    if (category === "stable-description-selector") return 4;
    if (category === "generic-panel-body") return 3;
    if (category === "original-candidate") return 2;
    if (category === "panel-fallback") return 1;
    return 0;
  }

  function scoreLinkedInDescriptionBodyCandidate(candidate = {}) {
    const node = candidate.node || null;
    const selector = candidate.selector || "";
    const category = candidate.category || "";
    const rawText = cleanText(candidate.rawText || candidate.text || "");
    const text = cleanText(candidate.text || rawText);
    const positiveReasons = [];
    const rejectionReasons = [];
    let score = 0;

    if (!node) rejectionReasons.push("missing-description-node");
    if (!text) rejectionReasons.push("empty-description-text");
    if (node && isHidden(node)) rejectionReasons.push("hidden-description-node");
    if (category === "stable-description-selector") {
      score += 55;
      positiveReasons.push("stable-description-selector");
    }
    if (category === "generic-panel-body") {
      score += 24;
      positiveReasons.push("generic-panel-body");
    }
    if (category === "original-candidate") {
      score += 12;
      positiveReasons.push("original-selected-candidate");
    }
    if (category === "panel-fallback") {
      score += 5;
      positiveReasons.push("panel-fallback");
    }
    if (text.length >= MIN_EXPANDED_DESCRIPTION_CHARS) {
      score += 45;
      positiveReasons.push("expanded-description-length");
    } else if (text.length >= MIN_MEDIUM_DESCRIPTION_CHARS) {
      score += 24;
      positiveReasons.push("medium-description-length");
    } else if (text.length >= MIN_EXTRACTED_JOB_CHARS) {
      score += 10;
      positiveReasons.push("minimum-description-length");
    } else {
      score -= 55;
      rejectionReasons.push("description-too-short");
    }
    if (candidate.aboutSectionFound || LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text)) {
      score += 40;
      positiveReasons.push("description-anchor");
    }
    const roleSpecSignals = linkedInRoleSpecSignalCount(text);
    if (roleSpecSignals >= 3) {
      score += 45;
      positiveReasons.push("strong-role-spec-signals");
    } else if (roleSpecSignals >= 1) {
      score += 20;
      positiveReasons.push("role-spec-signals");
    }
    if (hasLinkedInPanelBoundReadableDescription(text, candidate.header || {})) {
      score += 38;
      positiveReasons.push("panel-bound-readable-prose");
    }
    if (JOB_KEYWORD_PATTERN.test(text) || hasLinkedInActiveDetailSignals(text)) {
      score += 20;
      positiveReasons.push("job-description-language");
    }
    if (looksLikeLinkedInLeftListText(text)) {
      score -= 120;
      rejectionReasons.push("left-list-text-pattern");
    }
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text)) {
      score -= 105;
      rejectionReasons.push("recommended-or-similar-jobs-marker");
    }
    if (linkedInJobCardCount(node) >= 3) {
      score -= 95;
      rejectionReasons.push("too-many-job-card-descendants");
    }
    const employerOverview = linkedInEmployerOverviewAnalysis(text, candidate.header || {});
    if (employerOverview.score >= 4 && linkedInRoleSpecSignalScore(text) < 4) {
      score -= 120;
      rejectionReasons.push("employer-overview-module", ...employerOverview.reasons);
    }
    if (looksLikeLinkedInCompanyPromoStart(text)) {
      score -= 95;
      rejectionReasons.push("company-promo-start");
    }
    if (looksLikeLinkedInHeaderOnlyText(text, candidate.header || {})) {
      score -= 85;
      rejectionReasons.push("header-only-description-candidate");
    }
    const buttonLinkCount = safeQueryAll(node, "button, a, [role='button']").length;
    if (buttonLinkCount >= 10 && text.length < MIN_EXPANDED_DESCRIPTION_CHARS) {
      score -= 35;
      rejectionReasons.push("button-link-heavy-short-block");
    }
    if (rawText.length > 16_000 || text.length > 16_000) {
      score -= 35;
      rejectionReasons.push("too-large-for-description-body");
    }
    const rejected = rejectionReasons.some((reason) =>
      /left-list|recommended|job-card|company-promo|employer-overview|header-only|hidden|empty|missing/.test(reason)
    ) || score < 45;
    return {
      score,
      rejected,
      positiveReasons: [...new Set(positiveReasons)],
      rejectionReasons: [...new Set(rejectionReasons)]
    };
  }

  function findLinkedInAssociatedHeaderNode(rootNode, doc = root.document, descriptionNode = null) {
    const direct = findLinkedInHeaderNode(rootNode);
    if (direct) return direct;
    const nearest = findLinkedInHeaderNearDescription(descriptionNode || rootNode);
    if (nearest) return nearest;
    const genericNearest = findLinkedInGenericHeaderNearDescription(descriptionNode || rootNode, doc);
    if (genericNearest) return genericNearest;
    const detailAncestors = [];
    walkLinkedInAncestors(descriptionNode || rootNode, (ancestor) => {
      detailAncestors.push(ancestor);
    }, 5);
    for (const ancestor of detailAncestors) {
      if (rejectLinkedInListContainer({ node: ancestor, text: readLinkedInLocatorText(ancestor), selector: describeLinkedInNodePath(ancestor) }).rejected) continue;
      const header = findLinkedInHeaderNode(ancestor);
      if (header) return header;
      const generic = findLinkedInGenericHeaderNode(ancestor, descriptionNode || rootNode);
      if (generic) return generic;
    }
    const activeHeaders = [
      ".jobs-unified-top-card",
      ".job-details-jobs-unified-top-card",
      ".job-details-jobs-unified-top-card__container",
      "[class*='jobs-unified-top-card' i]",
      "[class*='job-details-jobs-unified-top-card' i]"
    ].flatMap((selector) => safeQueryAll(doc, selector));
    return activeHeaders.find((node) => {
      if (!node || isHidden(node)) return false;
      if (rejectLinkedInListContainer({ node, text: readLinkedInLocatorText(node), selector: describeLinkedInNodePath(node) }).rejected) return false;
      return hasLinkedInHeaderEvidence(node, readLinkedInLocatorText(node));
    }) || null;
  }

  function findLinkedInHeaderNearDescription(descriptionNode) {
    if (!descriptionNode) return null;
    const parent = descriptionNode.parentElement || descriptionNode.parentNode || null;
    const siblings = [
      ...(parent ? Array.from(parent.children || []) : []),
      ...(parent?.parentElement ? Array.from(parent.parentElement.children || []) : [])
    ];
    return siblings.find((node) => {
      if (!node || node === descriptionNode || isHidden(node)) return false;
      return hasLinkedInHeaderEvidence(node, readLinkedInLocatorText(node));
    }) || null;
  }

  function findLinkedInGenericHeaderNearDescription(descriptionNode, doc = root.document) {
    if (!descriptionNode) return null;
    const parent = descriptionNode.parentElement || descriptionNode.parentNode || null;
    const grandparent = parent?.parentElement || parent?.parentNode || null;
    const nearbyNodes = [
      ...(parent ? Array.from(parent.children || []) : []),
      ...(grandparent ? Array.from(grandparent.children || []) : []),
      ...["header", "section", "h1", "[role='heading']"].flatMap((selector) => safeQueryAll(doc, selector))
    ];
    return nearbyNodes
      .filter((node) => node && node !== descriptionNode && !nodeContains(node, descriptionNode) && !isHidden(node))
      .filter((node) => !rejectLinkedInListContainer({ node, text: readLinkedInLocatorText(node), selector: describeLinkedInNodePath(node) }).rejected)
      .map((node) => {
        const text = readLinkedInLocatorText(node);
        const fields = extractLinkedInHeaderFieldsFromText(text);
        if (!fields.jobTitle || !(fields.companyName || fields.location)) return null;
        const rect = safeClientRect(node);
        const descriptionRect = safeClientRect(descriptionNode);
        let score = 0;
        if (fields.jobTitle) score += 4;
        if (fields.companyName) score += 4;
        if (fields.location) score += 1;
        if (rect && descriptionRect && rect.left >= descriptionRect.left - 120 && rect.top <= descriptionRect.top + 120) score += 3;
        if (text.length <= 900) score += 2;
        if (safeQuery(node, "h1, [role='heading']")) score += 2;
        return { node, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)[0]?.node || null;
  }

  function findLinkedInGenericHeaderNode(rootNode, descriptionNode = null) {
    if (!rootNode || isHidden(rootNode)) return null;
    if (descriptionNode && nodeContains(rootNode, descriptionNode) && readLinkedInLocatorText(rootNode).length > 1_200) return null;
    const directFields = extractLinkedInHeaderFieldsFromText(readLinkedInLocatorText(rootNode));
    if (directFields.jobTitle && (directFields.companyName || directFields.location)) return rootNode;
    return ["header", "section", "h1", "[role='heading']"]
      .map((selector) => safeQuery(rootNode, selector))
      .find((node) => {
        if (!node || isHidden(node)) return false;
        const fields = extractLinkedInHeaderFieldsFromText(readLinkedInLocatorText(node));
        return Boolean(fields.jobTitle && (fields.companyName || fields.location));
      }) || null;
  }

  function findLinkedInHeaderNode(rootNode) {
    if (!rootNode) return null;
    if (hasLinkedInHeaderEvidence(rootNode, readLinkedInLocatorText(rootNode))) return rootNode;
    return [
      ".jobs-unified-top-card",
      ".job-details-jobs-unified-top-card",
      ".job-details-jobs-unified-top-card__container",
      "[class*='jobs-unified-top-card' i]",
      "[class*='job-details-jobs-unified-top-card' i]",
      "header",
      "section"
    ].map((selector) => safeQuery(rootNode, selector)).find((node) =>
      node && hasLinkedInHeaderEvidence(node, readLinkedInLocatorText(node))
    ) || null;
  }

  function readLinkedInLocatorText(node) {
    return limitText(cleanText(node?.innerText || node?.textContent || ""), MAX_DESCRIPTION_CHARS);
  }

  function linkedInCandidateMatchesCurrentJobId(node, text = "", currentJobId = "") {
    const id = cleanText(currentJobId);
    if (!id) return false;
    if (cleanText(node?.getAttribute?.("data-job-id") || "") === id) return true;
    if (cleanText(node?.getAttribute?.("data-occludable-job-id") || "") === id) return true;
    if (String(node?.getAttribute?.("href") || "").includes(id)) return true;
    return String(text || "").includes(id);
  }

  function hasMeaningfulLinkedInDescription(text = "") {
    const cleanValue = cleanText(text);
    if (cleanValue.length < MIN_EXTRACTED_JOB_CHARS) return false;
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(cleanValue) || looksLikeLinkedInLeftListText(cleanValue)) return false;
    if (!LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanValue) && !hasLinkedInActiveDetailSignals(cleanValue)) return false;
    const proseLineCount = cleanValue.split(/\n+/).map(cleanText).filter((line) => line.length >= 70).length;
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    return cleanValue.length >= MIN_MEDIUM_DESCRIPTION_CHARS || proseLineCount >= 2 || sentenceCount >= 3;
  }

  function hasLinkedInPanelBoundReadableDescription(text = "", header = {}) {
    const cleanValue = cleanText(text);
    if (cleanValue.length < MIN_EXTRACTED_JOB_CHARS) return false;
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(cleanValue) || looksLikeLinkedInLeftListText(cleanValue)) return false;
    const companyPromoStart = linkedInCompanyPromoStartAnalysis(cleanValue, header);
    if (companyPromoStart.contaminated && linkedInRoleSpecSignalScore(cleanValue) < 6) return false;
    if (looksLikeLinkedInHeaderOnlyText(cleanValue, header)) return false;
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    const bodyLineCount = lines.filter((line) => {
      if (isLinkedInUiLine(line)) return false;
      if (line === cleanText(header.jobTitle || "") || line === cleanText(header.companyName || "")) return false;
      return line.length >= 35;
    }).length;
    const roleSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|what you will do|duties|day[- ]to[- ]day/i,
      /requirement|qualification|skills?|experience|person specification|candidate/i,
      /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time/i,
      /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i,
      /\byou will\b|\bwe are looking\b|\bwe(?:'|\u2019)?re looking\b|\bthe successful candidate\b|\bsupport(?:s|ed|ing)?\b|\bmanage(?:s|d|ing)?\b|\bdeliver(?:s|ing)?\b/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    const hasReadableShape = sentenceCount >= 2 || longLineCount >= 2 || bodyLineCount >= 3;
    if (cleanValue.length >= MIN_EXPANDED_DESCRIPTION_CHARS && roleSignals >= 1 && hasReadableShape) return true;
    return cleanValue.length >= MIN_MEDIUM_DESCRIPTION_CHARS && roleSignals >= 2 && hasReadableShape;
  }

  function hasLinkedInIdentityBoundDirectReadableDescription(text = "", header = {}) {
    const cleanValue = cleanText(text);
    if (cleanValue.length < LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS) return false;
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(cleanValue) || looksLikeLinkedInLeftListText(cleanValue)) return false;
    if (linkedInCompanyPromoStartAnalysis(cleanValue, header).contaminated) return false;
    if (looksLikeLinkedInHeaderOnlyText(cleanValue, header)) return false;
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    const bodyLineCount = lines.filter((line) => !isLinkedInUiLine(line) && line.length >= 35).length;
    return sentenceCount >= 3 || longLineCount >= 2 || bodyLineCount >= 3;
  }

  function looksLikeLinkedInCompanyPromoStart(text = "") {
    return linkedInCompanyPromoStartAnalysis(text).contaminated;
  }

  function linkedInCompanyPromoStartAnalysis(text = "", metadata = {}) {
    const firstText = cleanText(text).slice(0, 600);
    const openingText = firstText.slice(0, 360);
    const title = cleanText(metadata.jobTitle || metadata.title || "");
    const company = cleanText(metadata.companyName || metadata.company || "");
    const weakIdentity = !title || !company || /^unknown (?:role|company)$/i.test(title) || /^unknown (?:role|company)$/i.test(company);
    const reasons = [];
    let score = 0;
    if (!firstText) return { contaminated: false, score: 0, reasons };
    const roleSignals = linkedInRoleSpecSignalCount(firstText);
    if (/\bthe opportunity for challenge and innovation\b/i.test(firstText)) {
      score += 5;
      reasons.push("company-promo-opportunity-copy");
    }
    if (/(?:^|[^\p{L}\p{N}])\d[\d,]*(?:\+| plus)?\s*employees\b/iu.test(firstText) || /\bemployees\s*[·•]/i.test(firstText)) {
      score += 4;
      reasons.push("employee-count-near-start");
    }
    if (/(?:^|[^\p{L}\p{N}])\d[\d,.]*\s*followers\b/iu.test(firstText)) {
      score += 4;
      reasons.push("follower-count-near-start");
    }
    if (/\bcompany\s+alumni(?:\s+work\s+here)?/i.test(firstText) || /\balumni\s+work\s+here/i.test(firstText)) {
      score += 4;
      reasons.push("company-alumni-marker");
    }
    const cultureOpeningPatterns = [
      /\ba welcoming workplace\b/i,
      /\bwelcoming workplace\b/i,
      /\bthis is a place where you(?:'|\u2019)?ll be able to make a real difference\b/i,
      /\bthis is a place\b/i,
      /\binclusive cult(?:ure)?\b/i
    ];
    const cultureOpeningHits = cultureOpeningPatterns.filter((pattern) => pattern.test(openingText)).length;
    if (cultureOpeningHits > 0) {
      score += cultureOpeningHits >= 2 ? 5 : 4;
      reasons.push("linkedin-company-culture-block");
      reasons.push("welcoming-workplace-company-copy");
    }
    const employerOverviewPatterns = [
      /\bwhy choose\b/i,
      /\bwhy choose hca uk\b/i,
      /\bwe do incredible things\b/i,
      /\bworld-class sites\b/i,
      /\bour purpose\b/i,
      /\bshared values\b/i,
      /\bcollaborative approach\b/i,
      /\bguiding how we shape\b/i,
      /\bwho we are\b/i,
      /\boverview\s*[A-Z][\s\S]{0,80}\b(?:purpose|shared values|collaborative approach)\b/i
    ];
    const employerOverviewHits = employerOverviewPatterns.filter((pattern) => pattern.test(openingText)).length;
    if (employerOverviewHits > 0) {
      score += employerOverviewHits >= 2 ? 5 : 4;
      reasons.push("employer-overview-not-job-description");
    }
    if (/\b(?:life at|working at|about us|company overview|our culture|our people|belonging|diversity and inclusion)\b/i.test(openingText)) {
      score += 3;
      reasons.push("company-profile-section-marker");
    }
    if (/\bcompany\b/i.test(firstText) && /\b(?:employees|followers|alumni)\b/i.test(firstText)) {
      score += 2;
      reasons.push("company-profile-metadata-near-start");
    }
    if (weakIdentity && cultureOpeningHits > 0 && roleSignals < 2) {
      score += 2;
      reasons.push("weak-job-signals-company-culture");
    }
    if (weakIdentity && employerOverviewHits > 0 && roleSignals < 2) {
      score += 2;
      reasons.push("weak-job-signals-employer-overview");
    }
    if (roleSignals >= 2 && !weakIdentity) score = Math.max(0, score - 4);
    return {
      contaminated: score >= (weakIdentity ? 4 : 7),
      score,
      reasons: [...new Set(reasons)]
    };
  }

  function looksLikeLinkedInHeaderOnlyText(text = "", header = {}) {
    const cleanValue = cleanText(text);
    if (!cleanValue) return true;
    if (cleanValue.length >= MIN_MEDIUM_DESCRIPTION_CHARS) return false;
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const title = cleanText(header.jobTitle || "");
    const company = cleanText(header.companyName || "");
    const hasHeader = Boolean(title && cleanValue.includes(title)) || Boolean(company && cleanValue.includes(company));
    const bodyLikeLines = lines.filter((line) =>
      line.length >= 45 &&
      !isLinkedInUiLine(line) &&
      line !== title &&
      line !== company &&
      !isLocationLine(line)
    );
    const roleSignals = linkedInRoleSpecSignalCount(cleanValue);
    return hasHeader && bodyLikeLines.length < 2 && roleSignals < 1;
  }

  function hasLinkedInHeaderEvidence(node, text = "") {
    const genericFields = extractLinkedInHeaderFieldsFromText(text);
    if (genericFields.jobTitle && (genericFields.companyName || genericFields.location)) return true;
    const directTitle = usefulJobTitle([
      readFirstText(node, [
        ".jobs-unified-top-card__job-title h1",
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        ".jobs-details-top-card__job-title",
        "h1",
        "[role='heading']"
      ]),
      inferTitleFromActiveJobText(linesBeforeLinkedInDescription(text).join("\n"))
    ]);
    if (!directTitle) return false;
    const directCompany = usefulCompanyName([
      readFirstText(node, [".jobs-unified-top-card__company-name a"]),
      readFirstText(node, [".job-details-jobs-unified-top-card__company-name"]),
      readFirstText(node, [".jobs-unified-top-card__company-name"]),
      readFirstText(node, [".jobs-details-top-card__company-url"]),
      readFirstText(node, ["a[href*='/company/']"]),
      companyFromActiveText(linesBeforeLinkedInDescription(text).join("\n"), directTitle)
    ]);
    const directLocation = cleanLocation([
      readFirstText(node, [".jobs-unified-top-card__bullet"]),
      readFirstText(node, [".job-details-jobs-unified-top-card__primary-description-container"]),
      readFirstText(node, ["[class*='location' i]"]),
      locationFromActiveText(linesBeforeLinkedInDescription(text).join("\n"), directTitle, directCompany)
    ]);
    return Boolean(directCompany || directLocation);
  }

  function extractLinkedInHeaderFieldsFromText(text = "") {
    const lines = String(text || "")
      .split(/\n+/)
      .map(cleanText)
      .filter(Boolean)
      .filter((line) => !isLinkedInUiLine(line))
      .filter((line) => !looksLikeLinkedInCollectionChrome(line))
      .slice(0, 18);
    if (!lines.length) return { jobTitle: "", companyName: "", location: "" };
    const titleIndex = lines.findIndex((line) => looksLikeLinkedInActiveTitleLine(line));
    const jobTitle = usefulJobTitle(titleIndex >= 0 ? lines[titleIndex] : "");
    const afterTitle = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 8) : lines.slice(0, 8);
    const companyName = usefulCompanyName([
      companyFromActiveText(lines.join("\n"), jobTitle),
      afterTitle.find((line) => isPlausibleCompanyLine(line, jobTitle))
    ]);
    const location = cleanLocation([
      afterTitle.find((line) => line !== companyName && isLocationLine(line)),
      locationFromActiveText(lines.join("\n"), jobTitle, companyName)
    ]);
    return {
      jobTitle,
      companyName,
      location,
      titleSource: jobTitle ? "active-column-header" : "",
      companySource: companyName ? "active-column-header" : ""
    };
  }

  function linkedInCandidatePriority(candidate = {}) {
    let priority = 0;
    const sourceType = candidate.candidateSourceType || linkedInCandidateSourceType(candidate.node, candidate.selector, candidate.text);
    if (sourceType === "active-detail-panel") priority += 6;
    if (sourceType === "active-detail-description") priority += 4;
    if (sourceType === "description-anchor") priority += 3;
    if ((candidate.reasons || []).includes("title-company-header-lines")) priority += 5;
    if ((candidate.reasons || []).includes("active-header-evidence")) priority += 3;
    if ((candidate.reasons || []).includes("nearby-active-header-evidence")) priority += 2;
    if ((candidate.reasons || []).includes("current-job-id-match")) priority += 1;
    if (candidate.rejected) priority -= 12;
    return priority;
  }

  function linkedInCandidateSourceType(node, selector = "", text = "") {
    const identity = `${selector} ${classAndIdText(node)}`;
    if (LINKEDIN_LIST_SELECTOR_PATTERN.test(identity)) return "list-or-card";
    if (/scaffold-layout__detail|right-rail|job-view-layout|jobs-search__job-details|jobs-details/i.test(identity)) return "active-detail-panel";
    if (/description|job-details/i.test(identity)) return "active-detail-description";
    if (/ancestor:text-anchor|text-anchor/i.test(selector)) return "description-anchor";
    if (LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanText(text))) return "description-anchor";
    return "generic-visible-candidate";
  }

  function activeLinkedInJobIdFromNode(node) {
    if (!node) return "";
    const semantic = linkedInSemanticJobIdFromNode(node);
    if (semantic) return semantic;
    const direct = cleanText(node.getAttribute?.("data-job-id") || node.getAttribute?.("data-occludable-job-id") || "");
    if (/^\d{4,}$/.test(direct)) return direct;
    const nested = safeQuery(node, "[data-job-id], [data-occludable-job-id]");
    const nestedId = cleanText(nested?.getAttribute?.("data-job-id") || nested?.getAttribute?.("data-occludable-job-id") || "");
    if (/^\d{4,}$/.test(nestedId)) return nestedId;
    const href = cleanText(node.getAttribute?.("href") || safeQuery(node, "a[href*='/jobs/view/'], a[href*='currentJobId']")?.getAttribute?.("href") || "");
    return (href.match(/(?:currentJobId=|\/jobs\/view\/)(\d{4,})/i) || [])[1] || "";
  }

  function associatedLinkedInJobIdFromNode(node) {
    if (!node) return "";
    const own = activeLinkedInJobIdFromNode(node);
    if (own) return own;
    let current = node.parentElement || node.parentNode || null;
    let depth = 0;
    while (current && depth < 8) {
      const direct = cleanText(
        current.getAttribute?.("data-job-id") ||
        current.getAttribute?.("data-occludable-job-id") ||
        ""
      );
      if (/^\d{4,}$/.test(direct)) return direct;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return "";
  }

  function linkedInExplicitJobIdsWithinNode(node) {
    if (!node) return [];
    const ids = new Set();
    const add = (value) => {
      const cleanValue = cleanText(value || "");
      if (/^\d{4,}$/.test(cleanValue)) ids.add(cleanValue);
    };
    add(node.getAttribute?.("data-job-id"));
    add(node.getAttribute?.("data-occludable-job-id"));
    add(linkedInSemanticJobIdFromNode(node));
    for (const candidate of safeQueryAll(node, "[data-job-id], [data-occludable-job-id]")) {
      add(candidate.getAttribute?.("data-job-id"));
      add(candidate.getAttribute?.("data-occludable-job-id"));
    }
    return [...ids];
  }

  function linkedInSemanticJobIdFromNode(node) {
    if (!node) return "";
    const identity = cleanText([
      node.id || node.getAttribute?.("id") || "",
      node.getAttribute?.("componentkey") || ""
    ].join(" "));
    return identity.match(/(?:^|\s)JobDetails_AboutTheJob_(\d{4,})(?:\s|$)/i)?.[1] || "";
  }

  function linkedInDirectIdentityBinding(doc = root.document, route = resolveLinkedInJobRoute(currentUrl()), candidateNode = null, evidence = {}) {
    const currentJobId = cleanText(route.currentJobId || "");
    if (!route.isDirectJobView || !currentJobId) {
      return {
        confirmed: false,
        reason: "direct-job-id-missing",
        activeDomJobId: "",
        navigationJobId: "",
        artifactJobIds: [],
        candidateJobIds: []
      };
    }

    const candidateIds = new Set(linkedInExplicitJobIdsWithinNode(candidateNode));
    const associatedId = associatedLinkedInJobIdFromNode(candidateNode);
    if (associatedId) candidateIds.add(associatedId);

    const artifactIds = new Set();
    for (const node of safeQueryAll(doc, [
      "link[rel='canonical']",
      "meta[property='og:url']",
      "meta[name='twitter:url']",
      "meta[property='al:android:url']",
      "meta[property='al:ios:url']"
    ].join(", "))) {
      const value = cleanText(node?.href || node?.content || node?.getAttribute?.("href") || node?.getAttribute?.("content") || "");
      if (!value) continue;
      const id = resolveLinkedInJobRoute(value).currentJobId || providerJobIdFromUrl(value, "linkedin");
      if (id) artifactIds.add(id);
    }

    let navigationJobId = "";
    try {
      const navigationUrl = INITIAL_BROWSER_NAVIGATION_URL;
      navigationJobId = navigationUrl
        ? resolveLinkedInJobRoute(navigationUrl).currentJobId || providerJobIdFromUrl(navigationUrl, "linkedin")
        : "";
    } catch {
      navigationJobId = "";
    }

    const candidateJobIds = [...candidateIds];
    const artifactJobIds = [...artifactIds];
    const descriptionFingerprint = directJobDescriptionFingerprint(evidence.description || "");
    const descriptionSignature = directJobDescriptionSimilaritySignature(evidence.description || "");
    const normalizeIdentity = root.RoleSiftScanContext?.normalizeIdentityText;
    const currentTitle = typeof normalizeIdentity === "function"
      ? cleanText(normalizeIdentity(evidence.title || ""))
      : cleanText(evidence.title || "").toLowerCase();
    const currentCompany = typeof normalizeIdentity === "function"
      ? cleanText(normalizeIdentity(evidence.company || ""))
      : cleanText(evidence.company || "").toLowerCase();
    const prior = root.__ROLESIFT_LINKEDIN_DIRECT_IDENTITY_STATE__ && typeof root.__ROLESIFT_LINKEDIN_DIRECT_IDENTITY_STATE__ === "object"
      ? root.__ROLESIFT_LINKEDIN_DIRECT_IDENTITY_STATE__
      : null;
    const priorJobId = cleanText(prior?.jobId || "");
    const priorTitle = cleanText(prior?.normalizedTitle || prior?.title || "").toLowerCase();
    const priorCompany = cleanText(prior?.normalizedCompany || prior?.company || "").toLowerCase();
    const priorDescriptionFingerprint = cleanText(prior?.descriptionFingerprint || "");
    const descriptionSimilarity = directJobDescriptionSignatureSimilarity(prior?.descriptionSignature, descriptionSignature);
    const priorSameCurrentJob = Boolean(priorJobId && priorJobId === currentJobId);
    const transitionFromPriorJob = Boolean(priorJobId && priorJobId !== currentJobId);
    const titleMatchesPrior = Boolean(currentTitle && priorTitle && currentTitle === priorTitle);
    const companyMatchesPrior = Boolean(currentCompany && priorCompany && currentCompany === priorCompany);
    const partialHeaderTransition = Boolean(
      transitionFromPriorJob &&
      currentTitle && currentCompany && priorTitle && priorCompany &&
      titleMatchesPrior !== companyMatchesPrior
    );
    const sharedHeaderValue = titleMatchesPrior ? currentTitle : companyMatchesPrior ? currentCompany : "";
    const headerArtifactEvidence = linkedInDirectHeaderArtifactEvidence(doc, currentTitle, currentCompany);
    const descriptionConfirmsSharedHeader = Boolean(
      sharedHeaderValue && normalizedIdentityPhrasePresent(evidence.description || "", sharedHeaderValue)
    );
    const partialHeaderConfirmed = Boolean(
      partialHeaderTransition &&
      headerArtifactEvidence.fullIdentityConfirmed &&
      descriptionConfirmsSharedHeader
    );
    const stalePriorHeader = Boolean(
      transitionFromPriorJob &&
      (
        !currentTitle || !currentCompany || !priorTitle || !priorCompany ||
        titleMatchesPrior && companyMatchesPrior ||
        partialHeaderTransition && !partialHeaderConfirmed
      )
    );
    const stalePriorDescription = Boolean(
      transitionFromPriorJob &&
      (
        !priorDescriptionFingerprint ||
        !descriptionFingerprint ||
        priorDescriptionFingerprint === descriptionFingerprint ||
        descriptionSimilarity >= LINKEDIN_DIRECT_STALE_DESCRIPTION_SIMILARITY
      )
    );
    const candidateConflict = candidateJobIds.some((id) => id !== currentJobId);
    const artifactConflict = artifactJobIds.some((id) => id !== currentJobId);
    const candidateMatch = candidateJobIds.includes(currentJobId);
    const artifactMatch = artifactJobIds.includes(currentJobId);
    const fullNavigationMatch = navigationJobId === currentJobId;
    const spaNavigation = Boolean(navigationJobId && navigationJobId !== currentJobId);
    const transitionSnapshotKey = [currentJobId, currentTitle, currentCompany, descriptionFingerprint].join("|");
    const transitionQuietMs = partialHeaderTransition
      ? LINKEDIN_DIRECT_PARTIAL_HEADER_QUIET_MS
      : LINKEDIN_DIRECT_IDENTITY_QUIET_MS;
    let transitionStable = false;
    if (spaNavigation && transitionFromPriorJob && !stalePriorHeader && !stalePriorDescription && (candidateMatch || artifactMatch)) {
      const now = Date.now();
      const pending = root.__ROLESIFT_LINKEDIN_DIRECT_PENDING_IDENTITY_STATE__;
      if (pending?.snapshotKey === transitionSnapshotKey && Number(pending.firstSeenAt || 0) > 0) {
        transitionStable = now - Number(pending.firstSeenAt) >= transitionQuietMs;
      } else {
        try {
          root.__ROLESIFT_LINKEDIN_DIRECT_PENDING_IDENTITY_STATE__ = {
            snapshotKey: transitionSnapshotKey,
            firstSeenAt: now,
            requiredQuietMs: transitionQuietMs
          };
        } catch {
          // If transition stability cannot be remembered, remain fail-closed.
        }
      }
    } else if (!spaNavigation || priorSameCurrentJob) {
      try { root.__ROLESIFT_LINKEDIN_DIRECT_PENDING_IDENTITY_STATE__ = null; } catch {}
    }
    const spaTransitionBound = Boolean(
      spaNavigation &&
      (candidateMatch || artifactMatch) &&
      (priorSameCurrentJob || (transitionFromPriorJob && !stalePriorHeader && !stalePriorDescription && transitionStable))
    );
    const nonNavigationArtifactBound = Boolean(!navigationJobId && (candidateMatch || artifactMatch));
    const confirmed = Boolean(
      !candidateConflict &&
      !artifactConflict &&
      !stalePriorHeader &&
      !stalePriorDescription &&
      (
        fullNavigationMatch && (!artifactJobIds.length || artifactMatch) ||
        spaTransitionBound ||
        nonNavigationArtifactBound
      )
    );
    const activeDomJobId = candidateMatch
      ? currentJobId
      : confirmed && fullNavigationMatch
        ? currentJobId
        : candidateJobIds[0] || artifactJobIds[0] || navigationJobId || "";
    const reason = confirmed
      ? ""
      : candidateConflict
        ? "direct-description-job-id-mismatch"
        : artifactConflict
          ? "direct-document-job-id-mismatch"
          : stalePriorHeader
            ? "direct-spa-header-still-stale"
          : stalePriorDescription
            ? "direct-spa-description-still-stale"
          : spaNavigation && transitionFromPriorJob && !transitionStable
            ? "direct-spa-identity-not-stable"
          : navigationJobId && navigationJobId !== currentJobId
            ? "direct-spa-navigation-not-yet-bound"
            : "direct-job-identity-unconfirmed";
    return {
      confirmed,
      reason,
      activeDomJobId,
      navigationJobId,
      artifactJobIds,
      candidateJobIds,
      priorJobId,
      descriptionFingerprint,
      descriptionSimilarity,
      stalePriorDescription,
      stalePriorHeader,
      partialHeaderTransition,
      partialHeaderConfirmed,
      transitionStable
    };
  }

  function linkedInDirectHeaderArtifactEvidence(doc, normalizedTitle = "", normalizedCompany = "") {
    const texts = [cleanText(doc?.title || "")];
    for (const node of safeQueryAll(doc, [
      "meta[property='og:title']",
      "meta[name='twitter:title']",
      "meta[property='og:description']",
      "meta[name='description']"
    ].join(", "))) {
      texts.push(cleanText(node?.content || node?.getAttribute?.("content") || ""));
    }
    return {
      fullIdentityConfirmed: texts.some((text) =>
        normalizedIdentityPhrasePresent(text, normalizedTitle) &&
        normalizedIdentityPhrasePresent(text, normalizedCompany)
      )
    };
  }

  function normalizedIdentityPhrasePresent(text = "", normalizedPhrase = "") {
    const normalizeIdentity = root.RoleSiftScanContext?.normalizeIdentityText;
    const normalizedText = typeof normalizeIdentity === "function"
      ? cleanText(normalizeIdentity(text))
      : cleanText(text).toLowerCase();
    const phrase = typeof normalizeIdentity === "function"
      ? cleanText(normalizeIdentity(normalizedPhrase))
      : cleanText(normalizedPhrase).toLowerCase();
    return Boolean(phrase && normalizedText && (` ${normalizedText} `).includes(` ${phrase} `));
  }

  function directJobDescriptionFingerprint(description = "") {
    const text = cleanText(description || "");
    if (!text) return "";
    const sharedHash = root.RoleSiftScanContext?.contentHash;
    if (typeof sharedHash === "function") return cleanText(sharedHash(text));
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16).padStart(8, "0")}_${text.length}`;
  }

  function directJobDescriptionSimilaritySignature(description = "") {
    const words = cleanText(description || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((word) => word.length > 1);
    if (!words.length) return [];
    const hashes = new Set();
    const width = words.length >= 3 ? 3 : 1;
    for (let index = 0; index <= words.length - width; index += 1) {
      const shingle = words.slice(index, index + width).join(" ");
      let hash = 2166136261;
      for (let offset = 0; offset < shingle.length; offset += 1) {
        hash ^= shingle.charCodeAt(offset);
        hash = Math.imul(hash, 16777619);
      }
      hashes.add((hash >>> 0).toString(36));
    }
    return [...hashes].sort().slice(0, 1024);
  }

  function directJobDescriptionSignatureSimilarity(left = [], right = []) {
    if (!Array.isArray(left) || !Array.isArray(right) || !left.length || !right.length) return 0;
    const leftSet = new Set(left);
    const rightSet = new Set(right);
    let intersection = 0;
    for (const value of leftSet) {
      if (rightSet.has(value)) intersection += 1;
    }
    const union = leftSet.size + rightSet.size - intersection;
    return union > 0 ? intersection / union : 0;
  }

  function rememberLinkedInDirectIdentity(result = {}) {
    const jobId = cleanText(result.currentJobIdFromUrl || result.providerJobId || result.activeDomJobId || "");
    const descriptionFingerprint = directJobDescriptionFingerprint(result.jobDescription || "");
    if (!jobId || !descriptionFingerprint) return;
    try {
      const normalizeIdentity = root.RoleSiftScanContext?.normalizeIdentityText;
      const title = cleanText(result.jobTitle || "");
      const company = cleanText(result.companyName || "");
      root.__ROLESIFT_LINKEDIN_DIRECT_IDENTITY_STATE__ = {
        jobId,
        title,
        company,
        normalizedTitle: typeof normalizeIdentity === "function" ? cleanText(normalizeIdentity(title)) : title.toLowerCase(),
        normalizedCompany: typeof normalizeIdentity === "function" ? cleanText(normalizeIdentity(company)) : company.toLowerCase(),
        descriptionFingerprint,
        descriptionSignature: directJobDescriptionSimilaritySignature(result.jobDescription || ""),
        rememberedAt: Date.now()
      };
      root.__ROLESIFT_LINKEDIN_DIRECT_PENDING_IDENTITY_STATE__ = null;
    } catch {
      // Identity transition memory is a fail-closed enhancement; DOM IDs still bind the active job.
    }
  }

  function extractLinkedInSelectedCardIdentity(doc = root.document, url = currentUrl()) {
    const route = resolveLinkedInJobRoute(url);
    const currentJobId = route.currentJobId || currentJobIdFromUrl(url);
    if (route.isDirectJobView) {
      return {
        selectedCardExtractionAttempted: true,
        selectedCardTitle: "",
        selectedCardCompany: "",
        selectedCardLocation: "",
        selectedCardJobId: "",
        currentJobIdFromUrl: currentJobId,
        selectedCardCurrentJobIdMismatch: false,
        selectedCardFound: false,
        selectedCardConfidence: "none",
        selectedCardRejectionReasons: ["direct-job-route-uses-top-card-identity"]
      };
    }
    const candidates = collectLinkedInSelectedCardCandidates(doc, currentJobId);
    const best = candidates[0] || null;
    if (!best) {
      return {
        selectedCardExtractionAttempted: true,
        selectedCardTitle: "",
        selectedCardCompany: "",
        selectedCardLocation: "",
        selectedCardJobId: "",
        currentJobIdFromUrl: currentJobId,
        selectedCardCurrentJobIdMismatch: false,
        selectedCardFound: false,
        selectedCardConfidence: "none",
        selectedCardRejectionReasons: ["selected-card-not-found"]
      };
    }
    const parsed = parseLinkedInSelectedCardText(best.text);
    const selectedCardJobId = activeLinkedInJobIdFromNode(best.node);
    const mismatch = Boolean(currentJobId && selectedCardJobId && currentJobId !== selectedCardJobId);
    return {
      selectedCardExtractionAttempted: true,
      selectedCardTitle: parsed.title,
      selectedCardCompany: parsed.company,
      selectedCardLocation: parsed.location,
      selectedCardJobId,
      currentJobIdFromUrl: currentJobId,
      selectedCardCurrentJobIdMismatch: mismatch,
      selectedCardFound: Boolean(parsed.title || parsed.company || parsed.location || selectedCardJobId),
      selectedCardConfidence: parsed.title && parsed.company ? (mismatch ? "conflict" : "high") : "partial",
      selectedCardSource: best.source,
      selectedCardPath: describeLinkedInNodePath(best.node, "selected-job-card"),
      selectedCardTextPreview: best.text.slice(0, 180),
      selectedCardScore: Math.round(best.score),
      selectedCardRejectionReasons: mismatch ? ["current-job-id-mismatch"] : []
    };
  }

  function collectLinkedInSelectedCardCandidates(doc = root.document, currentJobId = "") {
    const selectors = [
      "[aria-selected='true']",
      "[aria-current='true']",
      "[class*='selected' i]",
      "[class*='active' i]",
      "[data-job-id]",
      "[data-occludable-job-id]",
      "a[href*='/jobs/view/']",
      "a[href*='currentJobId']",
      ".job-card-container",
      "[class*='job-card' i]"
    ];
    const seen = new Set();
    const candidates = [];
    const addNode = (node, source) => {
      if (!node || seen.has(node) || isHidden(node)) return;
      seen.add(node);
      const card = linkedInClosestJobCardNode(node);
      const target = card || node;
      if (!target || seen.has(target) && target !== node) return;
      seen.add(target);
      const text = readLinkedInLocatorText(target);
      if (text.length < 20 || text.length > 1_200) return;
      const parsed = parseLinkedInSelectedCardText(text);
      const jobId = activeLinkedInJobIdFromNode(target);
      const rect = safeClientRect(target);
      const identity = cleanText([source, classAndIdText(target), target.getAttribute?.("role") || ""].join(" "));
      let score = 0;
      if (/aria-selected|aria-current|selected|active/i.test(identity)) score += 45;
      if (currentJobId && jobId === currentJobId) score += 35;
      if (parsed.title) score += 28;
      if (parsed.company) score += 16;
      if (parsed.location) score += 10;
      if (rect && Number(rect.width || 0) > 0 && Number(rect.height || 0) > 0) score += 8;
      if (rect && Number(rect.left || 0) < Math.max(620, Number(root.innerWidth || 1200) * 0.55)) score += 10;
      if (/\b(?:viewed|promoted|easy apply|applicant|reposted)\b/i.test(text)) score += 8;
      if (LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(text)) score -= 90;
      if (LINKEDIN_DETAIL_SELECTOR_PATTERN.test(identity)) score -= 40;
      if (looksLikeLinkedInCollectionChrome(text) && !parsed.title) score -= 30;
      candidates.push({ node: target, text, score, source, parsed });
    };
    selectors.forEach((selector) => safeQueryAll(doc, selector).forEach((node) => addNode(node, selector)));
    return candidates
      .filter((candidate) => candidate.score >= 35)
      .sort((a, b) => b.score - a.score || b.text.length - a.text.length)
      .slice(0, 10);
  }

  function linkedInClosestJobCardNode(node) {
    let current = node;
    let depth = 0;
    while (current && depth < 6) {
      const identity = classAndIdText(current);
      if (
        activeLinkedInJobIdFromNode(current) ||
        /\b(?:job-card|jobs-search-results|scaffold-layout__list)\b/i.test(identity) ||
        current.getAttribute?.("aria-selected") === "true" ||
        current.getAttribute?.("aria-current") === "true"
      ) {
        return current;
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return node;
  }

  function parseLinkedInSelectedCardText(text = "") {
    const lines = String(text || "")
      .split(/\n+/)
      .map(cleanText)
      .filter(Boolean)
      .filter((line) => !isLinkedInUiLine(line))
      .filter((line) => !/^(?:viewed|promoted|easy apply|actively recruiting|be an early applicant|reposted|responses managed|save|apply)\b/i.test(line))
      .slice(0, 10);
    const titleIndex = lines.findIndex((line) => looksLikeLinkedInActiveTitleLine(line));
    const jobTitle = cleanSelectedCardTitle(usefulJobTitle(titleIndex >= 0 ? lines[titleIndex] : lines[0] || ""));
    const afterTitle = titleIndex >= 0 ? lines.slice(titleIndex + 1) : lines.slice(1);
    const companyName = usefulCompanyName(afterTitle.find((line) => isPlausibleCompanyLine(line, jobTitle)) || "");
    const location = cleanLocation(afterTitle.find((line) => isSelectedCardLocationLine(line, { jobTitle, companyName })) || "");
    return { title: jobTitle, company: companyName, location };
  }

  function cleanSelectedCardTitle(value = "") {
    return cleanText(String(value || "").replace(/\s+with\s+verification\b.*$/i, ""));
  }

  function isSelectedCardLocationLine(line = "", { jobTitle = "", companyName = "" } = {}) {
    const value = cleanText(line, 180);
    if (!value || value === companyName || value === jobTitle) return false;
    if (jobTitle && value.includes(jobTitle)) return false;
    if (companyName && value.includes(companyName)) return false;
    if (/\bwith\s+verification\b|\bverified\b/i.test(value)) return false;
    if (value.split(/\s+/).length > 14) return false;
    return isLocationLine(value);
  }

  function resolveLinkedInJobRoute(url = currentUrl()) {
    const fallbackValue = String(url || root.location?.href || "");
    let parsed = null;
    try {
      parsed = new URL(fallbackValue || root.location?.href || "");
    } catch {
      parsed = null;
    }
    const pathname = parsed?.pathname || root.location?.pathname || fallbackValue;
    const routeType = classifyLinkedInJobRouteType(pathname);
    const queryJobId = parsed
      ? (parsed.searchParams.get("currentJobId") || parsed.searchParams.get("currentJobID") || parsed.searchParams.get("current_job_id") || "")
      : (fallbackValue.match(/[?&](?:currentJobId|currentJobID|current_job_id)=(\d{4,})/i)?.[1] || "");
    const pathJobId = linkedInJobIdFromViewPath(pathname) || linkedInJobIdFromViewPath(fallbackValue);
    const currentJobId = /^\d{4,}$/.test(queryJobId) ? queryJobId : pathJobId;
    const isDirectJobView = Boolean(pathJobId);
    const hasCurrentJobId = /^\d{4,}$/.test(currentJobId);
    const collectionOrSearchPath = /\/jobs\/(?:collections|search)\b/i.test(pathname) || (/\/jobs\//i.test(pathname) && !isDirectJobView && hasCurrentJobId);
    return {
      routeType,
      currentJobId,
      isDirectJobView,
      isCollectionOrSearchRoute: Boolean(collectionOrSearchPath),
      directJobUrl: hasCurrentJobId ? `https://www.linkedin.com/jobs/view/${currentJobId}/` : "",
      directJobOpenRequired: Boolean(!isDirectJobView && collectionOrSearchPath && hasCurrentJobId)
    };
  }

  function classifyLinkedInJobRouteType(path = "") {
    if (/\/jobs\/view\//i.test(path)) return "direct_job";
    if (/\/jobs\/collections\/recommended/i.test(path)) return "jobs-collections-recommended";
    if (/\/jobs\/collections/i.test(path)) return "jobs-collections";
    if (/\/jobs\/search/i.test(path)) return "jobs-search";
    if (/\/jobs\//i.test(path)) return "jobs-other";
    return "other";
  }

  function linkedInRouteType(url = currentUrl()) {
    try {
      const path = new URL(url || root.location?.href || "").pathname;
      return classifyLinkedInJobRouteType(path) || "other";
    } catch {
      const value = String(url || root.location?.href || "");
      return classifyLinkedInJobRouteType(value) || "other";
    }
  }

  function currentJobIdFromUrl(url = currentUrl()) {
    try {
      const parsed = new URL(url || root.location?.href || "");
      const current = parsed.searchParams.get("currentJobId") || parsed.searchParams.get("currentJobID") || "";
      if (/^\d{4,}$/.test(current)) return current;
      return linkedInJobIdFromViewPath(parsed.pathname);
    } catch {
      const value = String(url || root.location?.href || "");
      const queryMatch = value.match(/[?&]currentJobId=(\d+)/i);
      return queryMatch?.[1] || linkedInJobIdFromViewPath(value);
    }
  }

  function linkedInJobIdFromViewPath(value = "") {
    return String(value || "")
      .match(/\/jobs\/view\/(?:[^/?#]*-)?(\d{4,})(?=\/?(?:[?#]|$))/i)?.[1] || "";
  }

  function urlPathFromUrl(url = currentUrl()) {
    try {
      return new URL(url || root.location?.href || "").pathname;
    } catch {
      return root.location?.pathname || "";
    }
  }

  function isLinkedInBroadStructuralContainer(node, selector = "", text = "") {
    if (isLinkedInRootLikeContainer(node, selector)) return true;
    const classText = classAndIdText(node);
    if (/scaffold-layout(?!__detail)|jobs-search-two-pane/i.test(classText)) return true;
    const cleanValue = cleanText(text);
    if (!LINKEDIN_LIST_CONTAMINATION_PATTERN.test(cleanValue) || !LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanValue)) return false;
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const aboutIndex = lines.findIndex((line) => LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(line));
    const listIndex = lines.findIndex((line) => LINKEDIN_LIST_CONTAMINATION_PATTERN.test(line));
    return listIndex >= 0 && (aboutIndex < 0 || listIndex < aboutIndex);
  }

  function isLinkedInRootLikeContainer(node, selector = "") {
    const name = String(node?.tagName || node?.nodeName || "").toLowerCase();
    if (/^(?:html|body)$/i.test(name)) return true;
    return /^(?:html|body)$/i.test(cleanText(selector));
  }

  function describeLinkedInNodePath(node, selector = "", parentPath = "") {
    const parts = [];
    const name = String(node?.tagName || node?.nodeName || "").toLowerCase();
    if (name && name !== "undefined") parts.push(name);
    if (node?.id) parts.push(`#${String(node.id).slice(0, 60)}`);
    const classes = classAndIdText(node)
      .split(/\s+/)
      .filter(Boolean)
      .filter((item) => !item.startsWith("#"))
      .slice(0, 4)
      .map((item) => `.${item.replace(/^\./, "")}`);
    parts.push(...classes);
    const self = parts.length ? parts.join("") : selector;
    return cleanText([parentPath, self || selector].filter(Boolean).join(" > "), 240);
  }

  function summarizeLinkedInCandidates(candidates = []) {
    return candidates
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((candidate) => ({
        path: candidate.path || candidate.selector || "",
        sourceType: candidate.candidateSourceType || linkedInCandidateSourceType(candidate.node, candidate.selector, candidate.text),
        activeContainerType: candidate.activeContainerType || "",
        visible: isVisibleCandidateNode(candidate.node),
        activeDomJobId: activeLinkedInJobIdFromNode(candidate.node) || "",
        score: Math.round(candidate.score || 0),
        textLength: cleanText(candidate.text || "").length,
        preview: cleanText(candidate.text || "").slice(0, 150),
        rejected: Boolean(candidate.rejected),
        reasons: (candidate.rejected ? candidate.rejectionReasons : candidate.reasons || []).slice(0, 6)
      }));
  }

  function summarizeLinkedInCandidate(candidate = null) {
    if (!candidate?.node) return null;
    const text = cleanText(candidate.text || readLinkedInLocatorText(candidate.node) || "");
    return {
      path: candidate.path || candidate.selector || describeLinkedInNodePath(candidate.node, candidate.selector || ""),
      tag: String(candidate.node?.tagName || candidate.node?.nodeName || "").toLowerCase(),
      className: cleanText(candidate.node?.className || candidate.node?.getAttribute?.("class") || "", 160),
      id: cleanText(candidate.node?.id || candidate.node?.getAttribute?.("id") || "", 80),
      sourceType: candidate.candidateSourceType || linkedInCandidateSourceType(candidate.node, candidate.selector, text),
      activeContainerType: candidate.activeContainerType || "",
      visible: isVisibleCandidateNode(candidate.node),
      activeDomJobId: activeLinkedInJobIdFromNode(candidate.node) || "",
      score: Math.round(candidate.score || 0),
      textLength: text.length,
      preview: text.slice(0, 150),
      positiveReasons: (candidate.reasons || []).filter((reason) => !/missing|uncertain|container|contamination|rejected|broad|too-many|left-list/i.test(reason)).slice(0, 8),
      rejectionReasons: (candidate.rejected ? candidate.rejectionReasons : candidate.reasons || []).slice(0, 10)
    };
  }

  function extractLinkedInJobHeader(container) {
    const region = normalizeLinkedInSelectedRegion(container);
    if (region.semanticHeader?.jobTitle && region.semanticHeader?.companyName) {
      return {
        jobTitle: cleanText(region.semanticHeader.jobTitle),
        companyName: cleanText(region.semanticHeader.companyName),
        location: cleanLocation(region.semanticHeader.location || ""),
        titleSource: "linkedin-sdui-semantic-job-link",
        companySource: "linkedin-sdui-semantic-company-link"
      };
    }
    const headerRoot = region.headerNode || region.root || region.descriptionNode;
    const fallbackRoot = region.root || headerRoot;
    const containerText = cleanText(readLinkedInActiveContainerText(headerRoot) || readLinkedInActiveContainerText(fallbackRoot));
    const beforeAbout = linesBeforeLinkedInDescription(containerText);
    const headerText = beforeAbout.join("\n");
    const genericHeader = extractLinkedInHeaderFieldsFromText(headerText);
    const headingCandidate = readFirstText(headerRoot, [
      ".jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title",
      ".jobs-details-top-card__job-title",
      "h1",
      "[role='heading']"
    ]);
    const headingText = usefulJobTitle([inferTitleFromActiveJobText(headingCandidate), headingCandidate]);
    const jobTitle = usefulJobTitle([
      headingText,
      genericHeader.jobTitle,
      beforeAbout.find((line) => looksLikeLinkedInActiveTitleLine(line)),
      inferTitleFromActiveJobText(headerText)
    ]);

    const companyCandidate = readFirstText(headerRoot, [
      ".jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name",
      ".jobs-details-top-card__company-url",
      ".topcard__org-name-link",
      "a[href*='/company/']"
    ]);
    const companyDirect = usefulCompanyName([
      companyFromActiveText(companyCandidate, jobTitle),
      companyCandidate,
      readFirstText(headerRoot, [".jobs-unified-top-card__company-name a"]),
      readFirstText(headerRoot, [".job-details-jobs-unified-top-card__company-name"]),
      readFirstText(headerRoot, [".jobs-unified-top-card__company-name"]),
      readFirstText(headerRoot, [".jobs-details-top-card__company-url"]),
      readFirstText(headerRoot, ["a[href*='/company/']"])
    ]);
    const companyName = usefulCompanyName([
      companyDirect,
      genericHeader.companyName,
      companyFromActiveText(headerText, jobTitle)
    ]);

    const locationDirect = cleanLocation([
      readFirstText(headerRoot, [".topcard__flavor-row .topcard__flavor--bullet"]),
      readFirstText(headerRoot, [".jobs-unified-top-card__bullet"]),
      readFirstText(headerRoot, [".job-details-jobs-unified-top-card__primary-description-container"]),
      readFirstText(headerRoot, ["[data-testid*='location' i]"]),
      readFirstText(headerRoot, ["[class*='location' i]"])
    ]);
    const location = cleanLocation([
      locationDirect,
      genericHeader.location,
      locationFromActiveText(headerText, jobTitle, companyName)
    ]);

    return { jobTitle, companyName, location };
  }

  function extractLinkedInJobDescription(container, header = {}) {
    const region = normalizeLinkedInSelectedRegion(container);
    const rootNode = region.root || region.descriptionNode || region.candidateNode;
    const anchor = region.aboutAnchor?.found ? region.aboutAnchor : findLinkedInAboutTheJobAnchor(rootNode);
    const identityBoundSdui = Boolean(
      region.semanticHeader?.jobTitle &&
      region.semanticHeader?.companyName &&
      region.aboutAnchor?.visibility === "identity-bound-sdui-rendered"
    );
    const rawText = identityBoundSdui
      ? readLinkedInIdentityBoundSduiText(rootNode)
      : readLinkedInActiveContainerText(rootNode);
    const aboutPrepared = trimLinkedInAboutTheJobDescriptionText(rawText, header);
    const activePrepared = aboutPrepared.aboutSectionFound ? aboutPrepared : trimLinkedInActiveDescriptionText(rawText, header);
    const prepared = aboutPrepared.aboutSectionFound ? aboutPrepared : activePrepared;
    const text = prepared.text;
    const aboutSectionFound = Boolean(aboutPrepared.aboutSectionFound);
    const sourceCategory = aboutSectionFound ? "linkedin-about-the-job-anchor" : "linkedin-active-detail-panel";
    const sourceSelector = aboutSectionFound ? "about-the-job-anchor" : "active-detail-panel";
    const structural = linkedInFallbackStructuralJobBodyAnalysis({
      aboutSectionFound,
      descriptionSourceSelector: sourceSelector,
      descriptionSourcePath: anchor.path || describeLinkedInNodePath(rootNode, "active-detail-panel")
    }, { containerResult: { selector: anchor.path || "" } }, text);
    const activePanel = linkedInFallbackActivePanelProximityAnalysis({
      containerSelector: describeLinkedInNodePath(rootNode, "active-detail-panel")
    }, { containerResult: { selector: describeLinkedInNodePath(rootNode, "active-detail-panel"), reasons: [aboutSectionFound ? "active-detail-about-the-job-anchor" : "active-detail-panel-prose"] } });
    const positiveReasons = [
      aboutSectionFound ? "about-the-job-anchor" : "active-detail-panel-prose",
      text.length >= LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS ? "expanded-description-length" : "",
      linkedInRoleSpecSignalScore(text) >= 3 ? "role-spec-signals" : "",
      hasLinkedInPanelBoundReadableDescription(text, header) ? "panel-bound-readable-prose" : ""
    ].filter(Boolean);
    const rejectionReasons = [];
    if (!aboutSectionFound) rejectionReasons.push("about-the-job-anchor-missing");
    if (!text) rejectionReasons.push("empty-description-text");
    if (text.length < LINKEDIN_BACKEND_MIN_DESCRIPTION_CHARS) rejectionReasons.push("description-below-backend-minimum");
    return {
      text,
      aboutSectionFound,
      aboutTheJobFound: aboutSectionFound,
      aboutTheJobAnchorPath: anchor.path || "",
      aboutTheJobAnchorPreview: anchor.preview || "",
      aboutTheJobAnchorBoundingBox: anchor.boundingBox || null,
      aboutTheJobAnchorVisibility: anchor.visibility || "",
      aboutAnchorOnlyNodeTextLength: cleanText(anchor.node?.innerText || anchor.node?.textContent || "").length,
      aboutTheJobSelectedParentPath: region.aboutAnchor?.selectedParentPath || describeLinkedInNodePath(rootNode, "active-detail-panel"),
      aboutTheJobSelectedParentTextLength: Number(region.aboutAnchor?.selectedParentTextLength || cleanText(rawText).length),
      aboutTheJobParentCandidates: region.aboutAnchor?.parentCandidates || [],
      aboutTheJobContainerPath: describeLinkedInNodePath(rootNode, "active-detail-panel"),
      aboutTheJobContainerTag: String(rootNode?.tagName || rootNode?.nodeName || "").toLowerCase(),
      aboutTheJobContainerTextLength: cleanText(rawText).length,
      aboutJobStopBoundary: prepared.stopBoundary || "",
      sourceSelector,
      sourcePath: anchor.path || describeLinkedInNodePath(rootNode, "active-detail-panel"),
      sourceCategory,
      rawLength: cleanText(rawText).length,
      score: aboutSectionFound ? 120 : 70,
      positiveReasons,
      rejectionReasons,
      candidateCount: 1,
      candidateTextLengths: [text.length],
      structuralJobBodyScore: structural.score,
      structuralJobBodyReasons: structural.reasons,
      activePanelProximityScore: activePanel.score
    };
  }

  function readLinkedInActiveContainerText(node) {
    if (!node) return "";
    const originalText = limitText(cleanText(node.innerText || node.textContent || ""), MAX_DESCRIPTION_CHARS);
    try {
      const clone = node.cloneNode(true);
      clone.querySelectorAll([...NOISE_SELECTORS, ...LINKEDIN_DETAIL_NOISE_SELECTORS].join(", ")).forEach((child) => child.remove());
      const cleanedText = limitText(cleanText(clone.innerText || clone.textContent || ""), MAX_DESCRIPTION_CHARS);
      return cleanedText || originalText;
    } catch {
      return originalText;
    }
  }

  function trimLinkedInActiveDescriptionText(text = "", header = {}) {
    const cleanValue = cleanText(text);
    if (!cleanValue) return { text: "", aboutSectionFound: false, stopBoundary: "" };
    const aboutMatch = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.exec(cleanValue);
    const aboutSectionFound = Boolean(aboutMatch);
    let startIndex = aboutMatch ? aboutMatch.index : -1;
    if (startIndex < 0 && header.jobTitle) {
      const titleIndex = cleanValue.toLowerCase().indexOf(header.jobTitle.toLowerCase());
      if (titleIndex >= 0) startIndex = titleIndex;
    }
    const sliced = startIndex >= 0 ? cleanValue.slice(startIndex) : cleanValue;
    const title = cleanText(header.jobTitle || "");
    const company = cleanText(header.companyName || "");
    const location = cleanText(header.location || "");
    const lines = [];
    let stopBoundary = "";
    for (const line of splitLinkedInAboutJobBodyLines(sliced)) {
      if (LINKEDIN_ABOUT_JOB_STOP_BOUNDARY_PATTERN.test(line)) {
        stopBoundary = line;
        break;
      }
      if (isLinkedInUiLine(line) || looksLikeLinkedInCollectionChrome(line)) continue;
      if (title && line === title) continue;
      if (company && line === company) continue;
      if (location && line === location) continue;
      lines.push(line);
    }
    return {
      text: cleanText(lines.join("\n")),
      aboutSectionFound,
      stopBoundary
    };
  }

  function trimLinkedInAboutTheJobDescriptionText(text = "", header = {}) {
    const cleanValue = cleanText(text);
    if (!cleanValue) return { text: "", aboutSectionFound: false, stopBoundary: "" };
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const aboutIndex = lines.findIndex((line) => isLinkedInAboutTheJobAnchorText(line));
    const fallbackAboutMatch = aboutIndex < 0 ? cleanValue.match(/\babout\s+the\s+job\b/i) : null;
    if (aboutIndex < 0 && !fallbackAboutMatch) return { text: "", aboutSectionFound: false, stopBoundary: "" };
    const title = cleanText(header.jobTitle || "");
    const company = cleanText(header.companyName || "");
    const location = cleanText(header.location || "");
    const bodyLines = [];
    let stopBoundary = "";
    const afterAnchorText = aboutIndex >= 0
      ? lines.slice(aboutIndex + 1).join("\n")
      : cleanValue.slice((fallbackAboutMatch?.index || 0) + fallbackAboutMatch[0].length);
    const sourceLines = splitLinkedInAboutJobBodyLines(afterAnchorText);
    for (const line of sourceLines) {
      if (LINKEDIN_ABOUT_JOB_STOP_BOUNDARY_PATTERN.test(line)) {
        stopBoundary = line;
        break;
      }
      if (isLinkedInUiLine(line) || looksLikeLinkedInCollectionChrome(line)) continue;
      if (title && line === title) continue;
      if (company && line === company) continue;
      if (location && line === location) continue;
      bodyLines.push(line);
    }
    return {
      text: cleanText(bodyLines.join("\n")),
      aboutSectionFound: true,
      stopBoundary
    };
  }

  function splitLinkedInAboutJobBodyLines(text = "") {
    return cleanText(text)
      .split(/\n+|(?=More jobs\b)|(?=Similar jobs\b)|(?=People also viewed\b)|(?=Recommended jobs\b)|(?=See more jobs\b)|(?=About the company\b)|(?=Company overview\b)|(?=Life at\b)|(?=Meet the hiring team\b)|(?=Company insights\b)|(?=Footer\b)|(?=Get the app\b)|(?=Privacy & Terms\b)/i)
      .map(cleanText)
      .filter(Boolean);
  }

  function isLinkedInAboutTheJobAnchorText(text = "") {
    const value = cleanText(text).replace(/\s+/g, " ");
    return LINKEDIN_ABOUT_THE_JOB_ANCHOR_PATTERN.test(value);
  }

  function findLinkedInAboutTheJobAnchor(rootNode = root.document, options = {}) {
    if (!rootNode) return { found: false, node: null, path: "", preview: "", boundingBox: null, visibility: "missing", reasons: ["missing-root"] };
    const doc = options.document || linkedInDocumentForRoot(rootNode);
    const url = options.url || currentUrl();
    const visibleSearch = findVisibleTextAnchors(rootNode, LINKEDIN_ABOUT_JOB_PHRASE, {
      source: "tree_walker",
      disableViewportProbe: true,
      document: doc
    });
    let matches = [...visibleSearch.anchors];
    let viewportProbe = null;
    if (!matches.length && options.disableViewportProbe !== true && detectLinkedInJobPage(url, doc)) {
      viewportProbe = probeLinkedInViewportForAboutAnchors(doc, url);
      matches = [...viewportProbe.anchors];
    }
    if (matches.length) {
      matches.sort((a, b) => {
        const scoreDiff = linkedInAboutAnchorScore(b) - linkedInAboutAnchorScore(a);
        if (Math.abs(scoreDiff) > 20) return scoreDiff;
        const rightDiff = Number(linkedInRectLooksRightPanel(b.boundingBox, doc)) - Number(linkedInRectLooksRightPanel(a.boundingBox, doc));
        if (rightDiff) return rightDiff;
        return cleanText(readLinkedInLocatorText(a.node)).length - cleanText(readLinkedInLocatorText(b.node)).length;
      });
      const best = matches[0];
      return {
        ...best,
        rawDocumentTextContainsAboutJob: visibleSearch.rawDocumentTextContainsAboutJob,
        treeWalkerTextContainsAboutJob: visibleSearch.treeWalkerTextContainsAboutJob,
        visibleTextNodeAboutJobCount: visibleSearch.anchors.length,
        viewportProbeAboutJobCount: viewportProbe?.anchors?.length || 0,
        visibleAboutJobAnchors: matches.map(linkedInAboutAnchorSummary).slice(0, 12),
        rejectedAboutJobAnchors: [...visibleSearch.rejected, ...(viewportProbe?.rejected || [])].slice(0, 16),
        anchorSearchRoot: visibleSearch.anchorSearchRoot,
        anchorSearchMethod: best.anchorSearchMethod || LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
        textNodesScannedCount: visibleSearch.textNodesScannedCount,
        textNodesVisibleCount: visibleSearch.textNodesVisibleCount,
        elementFromPointSamples: viewportProbe?.samples || [],
        viewportRightPanelProbe: viewportProbe ? {
          points: viewportProbe.points,
          reason: viewportProbe.reason,
          aboutJobAnchorCount: viewportProbe.anchors.length,
          samples: viewportProbe.samples.slice(0, 20)
        } : { points: [], reason: "viewport-probe-not-needed", aboutJobAnchorCount: 0, samples: [] }
      };
    }
    const selectors = [
      "h1",
      "h2",
      "h3",
      "h4",
      "[role='heading']",
      "strong",
      "span",
      "p",
      "div",
      "section",
      "article"
    ].join(", ");
    const candidates = [rootNode, ...safeQueryAll(rootNode, selectors), ...collectLinkedInTextWalkerAnchors(rootNode)];
    const seen = new Set();
    const selectorMatches = [];
    const rejected = [...visibleSearch.rejected, ...(viewportProbe?.rejected || [])];
    for (const node of candidates) {
      if (!node || seen.has(node)) continue;
      seen.add(node);
      const visibility = linkedInAboutAnchorVisibility(node);
      const text = cleanText(node.innerText || node.textContent || "");
      if (visibility !== "visible") {
        if (/\babout\s+the\s+job\b/i.test(text)) rejected.push(linkedInRejectedAnchorSummary(node, text, [visibility], { reason: visibility, boundingBox: safeClientRect(node) }));
        continue;
      }
      if (!text || !/\babout\s+the\s+job\b/i.test(text)) continue;
      const line = text.split(/\n+/).map(cleanText).find((item) => isLinkedInAboutTheJobAnchorText(item));
      const exact = isLinkedInAboutTheJobAnchorText(text);
      const preview = exact ? text.slice(0, 150) : line ? line.slice(0, 150) : "About the job";
      const contextRejection = linkedInAboutAnchorContextRejection(node, text);
      if (contextRejection.rejected) {
        rejected.push(linkedInRejectedAnchorSummary(node, text, contextRejection.reasons, { reason: "context-rejected", boundingBox: safeClientRect(node) }));
        continue;
      }
      selectorMatches.push({
        found: true,
        node,
        path: describeLinkedInNodePath(node, "about-the-job-anchor"),
        preview,
        boundingBox: safeClientRect(node),
        visibility,
        source: "selector_fallback",
        anchorSearchMethod: "selector-fallback-after-visible-text-node-search",
        reasons: linkedInAboutAnchorConfidenceReasons(node, text, { exact, line, options })
      });
    }
    selectorMatches.sort((a, b) => {
      const scoreDiff = linkedInAboutAnchorScore(b) - linkedInAboutAnchorScore(a);
      if (Math.abs(scoreDiff) > 20) return scoreDiff;
      return cleanText(a.node?.innerText || a.node?.textContent || "").length - cleanText(b.node?.innerText || b.node?.textContent || "").length;
    });
    if (selectorMatches[0]) {
      return {
        ...selectorMatches[0],
        rawDocumentTextContainsAboutJob: visibleSearch.rawDocumentTextContainsAboutJob,
        treeWalkerTextContainsAboutJob: visibleSearch.treeWalkerTextContainsAboutJob,
        visibleTextNodeAboutJobCount: visibleSearch.anchors.length,
        viewportProbeAboutJobCount: viewportProbe?.anchors?.length || 0,
        visibleAboutJobAnchors: selectorMatches.map(linkedInAboutAnchorSummary).slice(0, 12),
        rejectedAboutJobAnchors: rejected.slice(0, 16),
        anchorSearchRoot: visibleSearch.anchorSearchRoot,
        anchorSearchMethod: "selector-fallback-after-visible-text-node-search",
        textNodesScannedCount: visibleSearch.textNodesScannedCount,
        textNodesVisibleCount: visibleSearch.textNodesVisibleCount,
        elementFromPointSamples: viewportProbe?.samples || [],
        viewportRightPanelProbe: viewportProbe ? {
          points: viewportProbe.points,
          reason: viewportProbe.reason,
          aboutJobAnchorCount: viewportProbe.anchors.length,
          samples: viewportProbe.samples.slice(0, 20)
        } : { points: [], reason: "viewport-probe-not-needed", aboutJobAnchorCount: 0, samples: [] }
      };
    }
    return {
      found: false,
      node: null,
      path: "",
      preview: "",
      boundingBox: null,
      visibility: "not_found",
      reasons: ["about-the-job-anchor-missing"],
      rawDocumentTextContainsAboutJob: visibleSearch.rawDocumentTextContainsAboutJob,
      treeWalkerTextContainsAboutJob: visibleSearch.treeWalkerTextContainsAboutJob,
      visibleTextNodeAboutJobCount: visibleSearch.anchors.length,
      viewportProbeAboutJobCount: viewportProbe?.anchors?.length || 0,
      visibleAboutJobAnchors: [],
      rejectedAboutJobAnchors: rejected.slice(0, 16),
      anchorSearchRoot: visibleSearch.anchorSearchRoot,
      anchorSearchMethod: viewportProbe ? `${LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD}+viewport-probe` : LINKEDIN_VISIBLE_ANCHOR_SEARCH_METHOD,
      textNodesScannedCount: visibleSearch.textNodesScannedCount,
      textNodesVisibleCount: visibleSearch.textNodesVisibleCount,
      elementFromPointSamples: viewportProbe?.samples || [],
      viewportRightPanelProbe: viewportProbe ? {
        points: viewportProbe.points,
        reason: viewportProbe.reason,
        aboutJobAnchorCount: viewportProbe.anchors.length,
        samples: viewportProbe.samples.slice(0, 20)
      } : { points: [], reason: "viewport-probe-not-run", aboutJobAnchorCount: 0, samples: [] }
    };
  }

  function linkedInAboutAnchorVisibility(node) {
    if (!node) return "missing";
    if (isHidden(node)) return "hidden";
    const rect = linkedInNearestRenderedRect(node);
    if (!rect || Number(rect.width || 0) <= 0 || Number(rect.height || 0) <= 0) return "zero_size";
    return "visible";
  }

  function linkedInAboutAnchorConfidenceReasons(node, text = "", context = {}) {
    const tagName = String(node?.tagName || node?.nodeName || "").toLowerCase();
    const identity = cleanText([classAndIdText(node), node?.getAttribute?.("role") || ""].join(" "));
    const reasons = [];
    if (context.exact) reasons.push("exact-anchor-text");
    else if (context.line) reasons.push("line-anchor-text");
    else reasons.push("plain-text-anchor");
    if (/^h[1-4]$/i.test(tagName) || node?.getAttribute?.("role") === "heading") reasons.push("heading-anchor");
    if (hasLinkedInContentAncestor(node)) reasons.push("inside-main-workspace-content");
    if (/\b(?:jobs-description|jobs-details|workspace|job-view-layout)\b/i.test(identity)) reasons.push("job-detail-identity");
    if (cleanText(text).length <= 80) reasons.push("compact-anchor-node");
    return [...new Set(reasons)];
  }

  function linkedInAboutAnchorScore(anchor = {}) {
    const reasons = anchor.reasons || [];
    let score = 0;
    if (reasons.includes("exact-anchor-text")) score += 40;
    if (reasons.includes("line-anchor-text")) score += 30;
    if (reasons.includes("heading-anchor")) score += 18;
    if (reasons.includes("inside-main-workspace-content")) score += 14;
    if (reasons.includes("job-detail-identity")) score += 12;
    if (reasons.includes("compact-anchor-node")) score += 8;
    if (reasons.includes("visible-text-node-anchor")) score += 18;
    if (reasons.includes("right-panel-geometry-preference")) score += 16;
    if (reasons.includes("viewport-probe-anchor")) score += 12;
    return score;
  }

  function linkedInAboutAnchorContextRejection(node, text = "") {
    const reasons = [];
    let current = node;
    let depth = 0;
    while (current && depth <= 5) {
      const tagName = String(current.tagName || current.nodeName || "").toLowerCase();
      const identity = cleanText([classAndIdText(current), current.getAttribute?.("role") || ""].join(" "));
      if (/^(?:footer|nav)$/i.test(tagName) || /\b(?:footer|global-nav|navigation|msg-overlay|messaging|profile)\b/i.test(identity)) {
        reasons.push("footer-nav-or-sensitive-context");
      }
      if (LINKEDIN_LIST_SELECTOR_PATTERN.test(identity) || /\bjob-card-container\b/i.test(identity)) {
        reasons.push("list-card-context");
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    if (isLinkedInFooterOrPageChromeCandidate({ node, text, selector: "about-anchor" })) reasons.push("footer-page-chrome");
    return { rejected: reasons.length > 0, reasons: [...new Set(reasons)] };
  }

  function hasLinkedInContentAncestor(node) {
    let current = node;
    let depth = 0;
    while (current && depth <= 6) {
      const tagName = String(current.tagName || current.nodeName || "").toLowerCase();
      const role = cleanText(current.getAttribute?.("role") || "");
      const identity = classAndIdText(current);
      if (/^(?:main|article|section)$/i.test(tagName) || role === "main" || /\b(?:workspace|jobs-details|job-view-layout|jobs-description|main-content|job-details)\b/i.test(identity)) return true;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  }

  function scoreLinkedInExtractionConfidence(result = {}) {
    const text = cleanText(result.jobDescription || "");
    const confidenceReasons = [];
    const warnings = [];
    let score = 0;
    if (result.containerFound) {
      score += 3;
      confidenceReasons.push("active-detail-container-found");
    }
    if (result.selector && LINKEDIN_DETAIL_SELECTOR_PATTERN.test(result.selector)) {
      score += 2;
      confidenceReasons.push("active-detail-selector");
    }
    if (result.jobTitle) {
      score += 1;
      confidenceReasons.push("title-detected");
    } else {
      warnings.push("title-uncertain");
    }
    if (result.companyName) {
      score += 1;
      confidenceReasons.push("company-detected");
    } else {
      warnings.push("company-uncertain");
    }
    if (result.location) confidenceReasons.push("location-detected");
    if (result.aboutSectionFound) {
      score += 2;
      confidenceReasons.push("about-job-section");
    }
    if (text.length >= MIN_EXPANDED_DESCRIPTION_CHARS) {
      score += 2;
      confidenceReasons.push("expanded-description-length");
    } else if (text.length >= MIN_MEDIUM_DESCRIPTION_CHARS) {
      score += 1;
      confidenceReasons.push("medium-description-length");
    }
    if (JOB_KEYWORD_PATTERN.test(text) || hasLinkedInActiveDetailSignals(text)) {
      score += 2;
      confidenceReasons.push("description-job-signals");
    }
    if (result.collapsedControlDetected && text.length < MIN_EXPANDED_DESCRIPTION_CHARS) {
      warnings.push("read-more-for-quality");
      confidenceReasons.push("collapsed-control-detected");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (result.contaminated) {
      confidenceReasons.push(...result.contaminationReasons);
      warnings.push("left-list-contamination");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (text.length < MIN_EXTRACTED_JOB_CHARS) {
      confidenceReasons.push("description-too-short");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (score >= 9) return { confidence: "high", confidenceReasons, warnings };
    if (score >= 6 && text.length >= MIN_MEDIUM_DESCRIPTION_CHARS) return { confidence: "medium", confidenceReasons, warnings };
    return { confidence: "low", confidenceReasons, warnings };
  }

  function validateNoLeftListContamination(result = {}) {
    const text = cleanText(result.jobDescription || "");
    const reasons = [];
    if (LINKEDIN_LIST_CONTAMINATION_PATTERN.test(text)) reasons.push("left-list-labels-detected");
    if (looksLikeLinkedInLeftListText(text)) reasons.push("multiple-left-list-job-cards");
    const activeFields = [result.jobTitle, result.companyName].map((value) => cleanText(value).toLowerCase()).filter(Boolean);
    const titleLikeLines = text.split(/\n+/).map(cleanText).filter((line) => looksLikeLinkedInActiveTitleLine(line));
    const unrelatedTitleCount = titleLikeLines.filter((line) => !activeFields.some((field) => line.toLowerCase().includes(field))).length;
    if (unrelatedTitleCount >= 4 && !isIdentityBoundLinkedInPublicGuestDirectDescription(result, text)) {
      reasons.push("multiple-unrelated-job-titles");
    }
    return {
      contaminated: reasons.length > 0,
      reasons
    };
  }

  function isIdentityBoundLinkedInPublicGuestDirectDescription(result = {}, text = "") {
    const description = cleanText(text || result.jobDescription || "");
    const sourceUrl = cleanText(result.sourceUrl || "");
    const route = resolveLinkedInJobRoute(sourceUrl);
    const directRoute = result.isDirectJobView === true &&
      /^(?:jobs-view|direct_job)$/i.test(cleanText(result.routeType || route.routeType || ""));
    const identityBoundContainer = result.publicGuestDirectJobEvidence === true &&
      cleanText(result.selectedExtractionPath || "").toLowerCase() === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH &&
      cleanText(result.activeContainerType || "").toLowerCase() === "direct_job_main_container";
    return directRoute &&
      identityBoundContainer &&
      Boolean(cleanText(result.jobTitle || "")) &&
      Boolean(cleanText(result.companyName || "")) &&
      description.length >= LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS &&
      !LINKEDIN_LIST_CONTAMINATION_PATTERN.test(description) &&
      !looksLikeLinkedInLeftListText(description);
  }

  function linkedInPromoOrRecommendedContentAnalysis(result = {}) {
    const text = cleanText([
      result.jobDescription || "",
      result.location || ""
    ].filter(Boolean).join("\n"));
    const firstText = text.slice(0, 600);
    const title = cleanText(result.jobTitle || "");
    const company = cleanText(result.companyName || "");
    const titleMissing = !title || /^unknown role$/i.test(title);
    const companyMissing = !company || /^unknown company$/i.test(company);
    const reasons = [];
    let score = 0;

    if (!text) return { contaminated: false, score: 0, reasons: [] };
    if (titleMissing && companyMissing) {
      score += 3;
      reasons.push("missing-title-and-company");
    } else if (titleMissing || companyMissing) {
      score += 1;
      reasons.push(titleMissing ? "missing-title" : "missing-company");
    }
    if (/\bthe opportunity for challenge and innovation\b/i.test(firstText)) {
      score += 5;
      reasons.push("company-promo-opportunity-copy");
    }
    const promoStart = linkedInCompanyPromoStartAnalysis(text, { jobTitle: title, companyName: company });
    score += promoStart.score;
    reasons.push(...promoStart.reasons);
    if (/\b(?:recommended jobs|similar jobs|people also viewed|jobs you may be interested in|top job picks for you)\b/i.test(text)) {
      score += 5;
      reasons.push("recommended-or-similar-jobs-marker");
    }
    if (looksLikeLinkedInLeftListText(text)) {
      score += 5;
      reasons.push("recommended-card-list-text");
    }

    const strongRoleSignals = linkedInRoleSpecSignalCount(text);
    if (strongRoleSignals >= 2 && title && company) score = Math.max(0, score - 4);
    if (strongRoleSignals >= 3) score = Math.max(0, score - 2);

    return {
      contaminated: score >= 5,
      score,
      reasons: [...new Set(reasons)]
    };
  }

  function linkedInRoleSpecSignalCount(text = "") {
    return linkedInRoleSpecSignals(text).length;
  }

  function linkedInRoleSpecSignalScore(text = "") {
    return linkedInRoleSpecSignalDetails(text).reduce((sum, signal) => sum + signal.weight, 0);
  }

  function linkedInRoleSpecSignals(text = "") {
    return linkedInRoleSpecSignalDetails(text).map((signal) => signal.label);
  }

  function linkedInRoleSpecSignalDetails(text = "") {
    const cleanValue = cleanText(text);
    return [
      { label: "about-the-job", weight: 1.5, pattern: /\babout the job\b/i },
      { label: "about-the-role", weight: 1.5, pattern: /\babout the role\b/i },
      { label: "role-overview", weight: 1.5, pattern: /\brole overview\b/i },
      { label: "job-description", weight: 1.5, pattern: /\bjob description\b/i },
      { label: "responsibilities", weight: 2, pattern: /\bresponsibilit|key responsibilities/i },
      { label: "what-youll-do", weight: 2, pattern: /\bwhat you(?:'|\u2019)?ll do\b/i },
      { label: "what-you-will-do", weight: 2, pattern: /\bwhat you will do\b/i },
      { label: "duties", weight: 2, pattern: /\bduties\b|\bday[- ]to[- ]day\b/i },
      { label: "requirements", weight: 2, pattern: /\brequirements?|essential criteria\b/i },
      { label: "qualifications", weight: 2, pattern: /\bqualifications?\b/i },
      { label: "minimum-qualifications", weight: 2, pattern: /\bminimum qualifications?\b/i },
      { label: "preferred-qualifications", weight: 2, pattern: /\bpreferred qualifications?\b/i },
      { label: "skills", weight: 1.5, pattern: /\bskills?\b/i },
      { label: "experience", weight: 1.5, pattern: /\bexperience\b/i },
      { label: "candidate-profile", weight: 1.5, pattern: /\bcandidate profile\b|\bmust have\b|\bnice to have\b/i },
      { label: "employment-type", weight: 1, pattern: /\bemployment type\b|\bfull-time\b|\bpart-time\b/i },
      { label: "seniority-level", weight: 1, pattern: /\bseniority level\b|\bentry level\b/i },
      { label: "job-function", weight: 1, pattern: /\bjob function\b|\bteam\b|\bfunction\b|\breporting to\b/i },
      { label: "contract-type", weight: 1, pattern: /\bcontract type\b|\bcontract\b/i },
      { label: "salary", weight: 1, pattern: /\bsalary\b|\bcompensation\b|\bbenefits?\b/i },
      { label: "location", weight: 1, pattern: /\blocation\b|\bremote\b|\bhybrid\b|\bon-site\b|\bonsite\b/i },
      { label: "application-process", weight: 1, pattern: /\bapplication process\b|\bapply\b|\bdeadline\b|\bclosing date\b/i },
      { label: "working-context", weight: 1.5, pattern: /\byou will\b|\bwe are looking\b|\bthe successful candidate\b|\bworking hours\b|\bstart date\b/i },
      { label: "tools-technologies", weight: 1, pattern: /\btools?\b|\btechnolog(?:y|ies)\b|\bprocess(?:es)?\b|\bsystems?\b|\bsoftware\b/i },
      { label: "industries", weight: 0.5, pattern: /\bindustries\b/i }
    ].filter((signal) => signal.pattern.test(cleanValue)).map(({ label, weight }) => ({ label, weight }));
  }

  function extractJobTitle(doc = root.document, provider = detectProvider(), text = "") {
    const textTitle = inferTitleFromActiveJobText(text);
    const directTitle = usefulJobTitle(TITLE_SELECTORS.map((selector) => readFirstText(doc, [selector])));
    const documentTitle = titleFromDocument(doc);
    if (provider === "indeed") {
      return usefulJobTitle([
        indeedCurrentJobTitle(doc),
        directTitle,
        textTitle,
        documentTitle
      ]);
    }
    return provider === "linkedin"
      ? usefulJobTitle([textTitle, directTitle, documentTitle])
      : usefulJobTitle([directTitle, textTitle, documentTitle]);
  }

  function extractCompanyName(doc = root.document, provider = detectProvider(), text = "", title = "", node = null) {
    const indeedCompany = provider === "indeed" ? indeedCurrentJobCompany(doc, node) : "";
    const microdataCompany = companyFromJobMicrodata(node) || companyFromJobMicrodata(doc);
    const textCompany = companyFromActiveText(text, title);
    const scopedCompany = usefulCompanyName(COMPANY_SELECTORS.map((selector) => readFirstText(node, [selector])));
    const directCompany = usefulCompanyName(COMPANY_SELECTORS.map((selector) => readFirstText(doc, [selector])));
    const documentTitleCompany = companyFromDocumentTitle(doc, title);
    return provider === "linkedin"
      ? usefulCompanyName([textCompany, scopedCompany, directCompany])
      : usefulCompanyName([indeedCompany, microdataCompany, scopedCompany, documentTitleCompany, companyFromDocumentBranding(doc), textCompany, directCompany]);
  }

  function indeedCurrentJobTitle(doc = root.document) {
    const titles = [
      "#jobsearch-ViewjobPaneWrapper [data-testid='jobsearch-JobInfoHeader-title']",
      ".jobsearch-JobComponent [data-testid='jobsearch-JobInfoHeader-title']",
      "[data-testid='jobsearch-JobInfoHeader-title']",
      ".jobsearch-JobInfoHeader-title"
    ].map((selector) => readFirstText(doc, [selector]))
      .map((title) => cleanText(title).replace(/\s*[-–—]\s*job post\s*$/i, ""));
    return usefulJobTitle(titles);
  }

  function indeedCurrentJobCompany(doc = root.document, descriptionNode = null) {
    const scoped = usefulCompanyName([
      readFirstText(descriptionNode, ["[data-testid='company-name']"]),
      readFirstText(descriptionNode, ["[class*='company' i]"])
    ]);
    return usefulCompanyName([
      scoped,
      readFirstText(doc, ["#jobsearch-ViewjobPaneWrapper [data-testid='company-name']"]),
      readFirstText(doc, [".jobsearch-JobComponent [data-testid='company-name']"]),
      readFirstText(doc, ["[data-testid='company-name']"])
    ]);
  }

  function companyFromJobMicrodata(scope = null) {
    if (!scope) return "";
    const organizationNode = safeQuery(scope, "[itemprop='hiringOrganization']");
    if (!organizationNode) return "";
    const nameNode = safeQuery(organizationNode, "[itemprop='name']");
    return usefulCompanyName([
      nameNode?.getAttribute?.("content"),
      nameNode?.content,
      nameNode?.innerText,
      nameNode?.textContent,
      organizationNode?.getAttribute?.("content")
    ]);
  }

  function companyFromDocumentTitle(doc = root.document, title = "") {
    const pageTitle = cleanText(doc?.title || "", 260);
    const jobTitle = cleanText(title || "", 180);
    if (!pageTitle || !jobTitle) return "";

    const applicationPrefix = `Job Application for ${jobTitle} at `;
    if (pageTitle.toLowerCase().startsWith(applicationPrefix.toLowerCase())) {
      return usefulCompanyName(pageTitle.slice(applicationPrefix.length).replace(/\s+[|–—-]\s+(?:Greenhouse|Lever|Ashby|Workable).*$/i, ""));
    }

    const titlePrefix = `${jobTitle} at `;
    if (pageTitle.toLowerCase().startsWith(titlePrefix.toLowerCase())) {
      return usefulCompanyName(pageTitle.slice(titlePrefix.length).replace(/\s+[|–—-]\s+(?:Greenhouse|Lever|Ashby|Workable|Careers?|Jobs?).*$/i, ""));
    }
    const companyFirstSeparator = [" - ", " | ", " – ", " — "].find((separator) =>
      pageTitle.toLowerCase().endsWith(`${separator}${jobTitle}`.toLowerCase())
    );
    if (companyFirstSeparator) {
      return usefulCompanyName(pageTitle.slice(0, -(`${companyFirstSeparator}${jobTitle}`.length)));
    }
    return "";
  }

  function companyFromDocumentBranding(doc = root.document) {
    const metaValues = [
      ["meta[property='og:site_name']", false],
      ["meta[name='application-name']", false],
      ["meta[name='twitter:site']", true]
    ].map(([selector, stripHandle]) => {
      const node = safeQuery(doc, selector);
      const content = cleanText(node?.getAttribute?.("content") || node?.content || "");
      if (!stripHandle) return content;
      const handle = content.replace(/^@/, "").replace(/[_-]+/g, " ").trim();
      return /^[a-z0-9 ]+$/i.test(handle)
        ? handle.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
        : handle;
    });
    return usefulCompanyName(metaValues);
  }

  function extractJobDescription(doc = root.document, provider = detectProvider(), options = {}) {
    const structured = options.structured || null;
    const selectedIdentity = options.selectedIdentity || null;
    if (selectedIdentity?.descriptionNode && !selectedIdentity.conflict) {
      const selectedText = readNodeVisibleText(selectedIdentity.descriptionNode);
      if (selectedText.length >= MIN_EXTRACTED_JOB_CHARS) {
        return {
          text: selectedText,
          node: selectedIdentity.descriptionNode,
          selector: provider === "indeed" ? "#jobsearch-ViewjobPaneWrapper #jobDescriptionText" : "selected-job-detail-description",
          strategy: "selected-identity-dom",
          listingPage: false
        };
      }
    }
    if (structured?.jobDescription && structured.jobDescription.length >= MIN_MEDIUM_DESCRIPTION_CHARS) {
      return {
        text: structured.jobDescription,
        node: null,
        selector: "script[type='application/ld+json']",
        strategy: "jsonld",
        listingPage: false
      };
    }

    const title = usefulJobTitle([options.title, extractJobTitle(doc, provider)]);
    const candidate = findBestDescriptionCandidate(doc, { title, provider });
    const listingPage = candidate.node
      ? looksLikeSearchResultsPage(doc, candidate.text, { selector: candidate.selector, provider, url: currentUrl() })
      : false;
    return {
      text: candidate.text || "",
      node: candidate.node || null,
      selector: candidate.selector || "",
      strategy: "dom",
      listingPage
    };
  }

  function extractLocation(doc = root.document, provider = detectProvider(), text = "", node = null, title = "", company = "") {
    const selectors = [
      "[data-testid*='location' i]",
      "[class*='location' i]",
      "[id*='location' i]",
      "[class*='workplace' i]",
      ".jobs-unified-top-card__bullet",
      ".job-details-jobs-unified-top-card__primary-description-container"
    ];
    const scopedMicrodata = locationFromJobMicrodata(node);
    if (scopedMicrodata) return scopedMicrodata;
    const scoped = selectors.map((selector) => readFirstText(node, [selector])).find(isLocationLine) || "";
    if (scoped) return scoped;
    const directMicrodata = locationFromJobMicrodata(doc);
    if (directMicrodata) return directMicrodata;
    const direct = selectors.map((selector) => readFirstText(doc, [selector])).find(isLocationLine) || "";
    if (direct) return direct;
    const providerHeader = locationFromProviderHeader(doc, provider, title, company);
    if (providerHeader) return providerHeader;
    const activeLocation = locationFromActiveText(text, title, company);
    if (["generic", "unknown"].includes(String(provider || "").toLowerCase()) && (
      /[<>]/.test(activeLocation) ||
      LOCATION_PROSE_PATTERN.test(activeLocation) ||
      activeLocation.split(/\s+/).length > 12
    )) return "";
    return activeLocation;
  }

  function locationFromProviderHeader(doc = root.document, provider = "", title = "", company = "") {
    const normalizedProvider = String(provider || "").toLowerCase();
    if (!["greenhouse", "generic", "unknown"].includes(normalizedProvider)) return "";
    const lines = String(doc?.body?.innerText || doc?.body?.textContent || "")
      .split(/\n+/)
      .map((line) => cleanText(line, 180))
      .filter(Boolean);
    const cleanTitle = cleanText(title, 180).toLowerCase();
    const titleIndex = cleanTitle
      ? lines.findIndex((line) => line.toLowerCase() === cleanTitle)
      : -1;
    if (titleIndex < 0) return "";
    const candidate = lines
      .slice(titleIndex + 1, titleIndex + 6)
      .map((line) => locationFromHeaderLine(line, company))
      .find(Boolean);
    return candidate || "";
  }

  function locationFromHeaderLine(line = "", company = "") {
    const text = cleanText(line, 180);
    if (!text || /^(?:new|apply|apply now|back to jobs|share)$/i.test(text)) return "";
    const cleanCompany = cleanText(company, 180);
    if (cleanCompany && text.toLowerCase() === cleanCompany.toLowerCase()) return "";

    let candidate = text;
    if (cleanCompany && text.toLowerCase().startsWith(cleanCompany.toLowerCase())) {
      const remainder = text.slice(cleanCompany.length);
      const delimitedLocation = remainder.match(/^\s*(?:[-–—|·•,:])\s*(.+)$/);
      if (!delimitedLocation) return "";
      candidate = cleanText(delimitedLocation[1], 180);
    }

    if (/[<>]/.test(candidate) || LOCATION_PROSE_PATTERN.test(candidate) || candidate.split(/\s+/).length > 12) return "";
    if (!isLocationLine(candidate) && !isPlausibleCommaSeparatedHeaderLocation(candidate)) return "";
    return cleanStructuredLocation(candidate);
  }

  function isPlausibleCommaSeparatedHeaderLocation(value = "") {
    const text = cleanText(value, 180);
    if (!text || text.length > 140 || /\d|https?:|@|[;:]/i.test(text)) return false;
    if (JOB_KEYWORD_PATTERN.test(text) || /\b(?:apply|responsibilit|requirement|qualification|experience|salary|benefit|working hours)\b/i.test(text)) return false;
    const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) return false;
    return parts.every((part) => part.length >= 2 && part.length <= 60 && /^[A-Za-zÀ-ÖØ-öø-ÿ .'-]+$/.test(part));
  }

  function locationFromJobMicrodata(scope = null) {
    if (!scope) return "";
    const locationNode = safeQuery(scope, "[itemprop='jobLocation']");
    if (!locationNode) return "";
    const formattedNode = safeQuery(locationNode, "[formattedaddress]");
    const formatted = cleanText(formattedNode?.getAttribute?.("formattedaddress") || "", 180);
    const addressPart = (itemprop) => {
      const node = safeQuery(locationNode, `[itemprop='${itemprop}']`);
      return cleanText(node?.getAttribute?.("content") || node?.content || node?.innerText || node?.textContent || "", 80);
    };
    const locality = addressPart("addressLocality");
    const region = addressPart("addressRegion");
    const country = addressPart("addressCountry");
    const composed = [locality, region, country].filter(Boolean).join(", ");
    return cleanStructuredLocation(formatted || composed || locality);
  }

  function cleanStructuredLocation(value = "") {
    const text = cleanText(value, 180);
    if (!text || SALARY_LINE_PATTERN.test(text)) return "";
    if (/^(?:apply|apply now|refer a friend|share this job|job location|unknown location)$/i.test(text)) return "";
    return text;
  }

  function extractJobTitleNearDescription(node = null, provider = detectProvider(), text = "") {
    const context = scopedJobContextNode(node);
    if (!context) return "";
    const scopedTitle = usefulJobTitle(TITLE_SELECTORS.map((selector) => readFirstText(context, [selector])));
    return usefulJobTitle([
      scopedTitle,
      inferTitleFromActiveJobText(cleanText(`${scopedTitle}\n${text || ""}`))
    ]);
  }

  function extractCompanyNameNearDescription(node = null, provider = detectProvider(), text = "", title = "") {
    const context = scopedJobContextNode(node);
    if (!context) return "";
    const scopedSelectors = [
      "[itemprop='hiringOrganization']",
      "[itemprop='hiringOrganization'] [itemprop='name']",
      ".company",
      ...COMPANY_SELECTORS
    ];
    const scopedCompany = usefulCompanyName(scopedSelectors.map((selector) => readFirstText(context, [selector])));
    return usefulCompanyName([
      scopedCompany,
      companyFromActiveText(text, title)
    ]);
  }

  function scopedJobContextNode(node = null) {
    let current = node && node.nodeType === 1 ? node : node?.parentElement || null;
    let fallback = current;
    let jobLikeFallback = current;
    let depth = 0;
    while (current && depth < 8) {
      const tagName = String(current.tagName || current.nodeName || "").toLowerCase();
      const role = cleanText(current.getAttribute?.("role") || "");
      const identity = classAndIdText(current);
      const itemType = cleanText(current.getAttribute?.("itemtype") || current.getAttribute?.("type") || "");
      if (
        tagName === "article" ||
        tagName === "main" ||
        role === "main" ||
        /JobPosting/i.test(itemType)
      ) {
        return current;
      }
      if (/\b(?:job-detail|job-description|vacancy|posting|generic-detail|about-role)\b/i.test(identity)) {
        jobLikeFallback = current;
      }
      fallback = current;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return jobLikeFallback || fallback;
  }

  function cleanJobText(rawText = "") {
    const prepared = Shared.prepareJobAdvertBody
      ? Shared.prepareJobAdvertBody(rawText, { maxChars: MAX_DESCRIPTION_CHARS })
      : { text: cleanText(rawText) };
    return limitText(prepared.text || rawText, MAX_DESCRIPTION_CHARS);
  }

  function scoreExtractionConfidence(extracted = {}) {
    const text = cleanText(extracted.jobDescription || "");
    const confidenceReasons = [];
    const warnings = [];
    let score = 0;

    if (extracted.structured) {
      score += 3;
      confidenceReasons.push("structured-job-posting");
    }
    if (extracted.selector && /job-details|jobdescription|job-description|description|posting|vacancy/i.test(extracted.selector)) {
      score += 2;
      confidenceReasons.push("job-detail-container");
    }
    if (text.length >= MIN_MEDIUM_DESCRIPTION_CHARS) {
      score += 2;
      confidenceReasons.push("description-length-medium");
    }
    if (text.length >= MIN_EXPANDED_DESCRIPTION_CHARS) {
      score += 2;
      confidenceReasons.push("description-length-expanded");
    }
    if (text.length >= 1_200) {
      score += 1;
      confidenceReasons.push("description-length-long");
    }
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
      /requirement|qualification|person specification|skills?|experience/i,
      /salary|benefit|location|hybrid|remote|on-site|onsite|deadline|application/i,
      /about the job|about the role|role overview|overview|job description/i,
      /clients?|customers?|team|stakeholders?|associate|representative|service|sales/i
    ].filter((pattern) => pattern.test(text)).length;
    if (sectionSignals >= 2) {
      score += 2;
      confidenceReasons.push("job-section-signals");
    }
    if (extracted.jobTitle) {
      score += 1;
      confidenceReasons.push("title-detected");
    } else {
      warnings.push("title-uncertain");
    }
    if (extracted.companyName) {
      score += 1;
      confidenceReasons.push("company-detected");
    } else {
      warnings.push("company-uncertain");
    }
    if (extracted.location) confidenceReasons.push("location-detected");
    if (extracted.collapsedControlDetected && text.length < MIN_EXPANDED_DESCRIPTION_CHARS) {
      warnings.push("read-more-for-quality");
      confidenceReasons.push("collapsed-control-detected");
      return { confidence: "low", confidenceReasons, warnings };
    } else if (extracted.collapsedControlDetected) {
      warnings.push("read-more-for-quality");
    }
    if (extracted.listingPage) {
      confidenceReasons.push("listing-page-signals");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (tooRepetitive(text)) {
      confidenceReasons.push("repetitive-text");
      score -= 3;
    }
    if (text.length < MIN_EXTRACTED_JOB_CHARS) {
      confidenceReasons.push("description-too-short");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (!JOB_KEYWORD_PATTERN.test(text) && sectionSignals < 2) {
      confidenceReasons.push("missing-job-keywords");
      return { confidence: "low", confidenceReasons, warnings };
    }
    if (score >= 8 && text.length >= MIN_EXPANDED_DESCRIPTION_CHARS) {
      return { confidence: "high", confidenceReasons, warnings };
    }
    if (score >= 5 && text.length >= MIN_MEDIUM_DESCRIPTION_CHARS) {
      return { confidence: "medium", confidenceReasons, warnings };
    }
    return { confidence: "low", confidenceReasons, warnings };
  }

  function validateExtractedJob(extracted = {}) {
    if (extracted.selectedIdentityConflict) {
      return {
        ok: false,
        code: "JOB_SELECTION_UNCONFIRMED",
        message: "RoleSift could not confirm which job is currently selected. Wait for the opened job panel to finish updating, then try again."
      };
    }
    if (extracted.confidenceReasons?.includes("listing-page-signals")) {
      return {
        ok: false,
        code: "LISTING_PAGE",
        message: "Open one specific job advert before scanning. Search results are not scanned."
      };
    }
    if (!extracted.jobDescription || extracted.jobDescription.length < MIN_EXTRACTED_JOB_CHARS) {
      return { ok: false, code: "NO_JOB_TEXT", message: OPEN_ACTIVE_JOB_MESSAGE };
    }
    if (extracted.confidence === "low") {
      return { ok: false, code: "LOW_CONFIDENCE_EXTRACTION", message: extractionFailureMessage(extracted) };
    }
    return { ok: true };
  }

  function extractionFailureMessage(extracted = {}) {
    if (extracted.actionRequiredCode === LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE || extracted.code === LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE) {
      return LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE;
    }
    if (extracted.actionRequiredCode === LINKEDIN_OPEN_DIRECT_JOB_REQUIRED_CODE || extracted.directJobOpenRequired === true) {
      return LINKEDIN_OPEN_DIRECT_JOB_MESSAGE;
    }
    if (extracted.actionRequiredCode === LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE || extracted.directJobOpenIsOptional === true) {
      return LINKEDIN_ABOUT_JOB_MISSING_MESSAGE;
    }
    const reasons = new Set([
      ...(Array.isArray(extracted.confidenceReasons) ? extracted.confidenceReasons : []),
      ...(Array.isArray(extracted.warnings) ? extracted.warnings : [])
    ]);
    if (extracted.provider === "linkedin") {
      if (
        reasons.has("about-the-job-anchor-missing") ||
        reasons.has("about-job-exists-but-no-active-container-selected") ||
        reasons.has("active-description-anchor-rejected")
      ) {
        return LINKEDIN_ABOUT_JOB_MISSING_MESSAGE;
      }
      if (
        reasons.has("company_promo_or_recommended_content") ||
        reasons.has("company-promo-opportunity-copy") ||
        reasons.has("linkedin-company-culture-block") ||
        reasons.has("weak-job-signals-company-culture") ||
        reasons.has("welcoming-workplace-company-copy") ||
        reasons.has("employee-count-near-start") ||
        reasons.has("recommended-or-similar-jobs-marker")
      ) {
        return LINKEDIN_PROMO_FALLBACK_MESSAGE;
      }
      if (
        reasons.has("header-found-description-missing") ||
        reasons.has("missing-active-job-description") ||
        reasons.has("missing-active-job-title") ||
        reasons.has("missing-active-job-company") ||
        reasons.has("missing-meaningful-description") ||
        reasons.has("description-too-short") ||
        reasons.has("description-below-backend-minimum") ||
        reasons.has("collapsed-description") ||
        reasons.has("open-full-description")
      ) {
        return LINKEDIN_HEADER_NO_DESCRIPTION_MESSAGE;
      }
      if (
        reasons.has("left-list-contamination") ||
        reasons.has("left-list-container") ||
        reasons.has("too-broad-left-and-detail") ||
        reasons.has("left-list-labels-detected") ||
        reasons.has("multiple-left-list-job-cards")
          ) {
        return LINKEDIN_LIST_FALLBACK_MESSAGE;
      }
      return LINKEDIN_NOT_FOUND_MESSAGE;
    }
    return extracted.collapsedControlDetected ? OPEN_ACTIVE_JOB_MESSAGE : LOW_CONFIDENCE_FALLBACK_MESSAGE;
  }

  function extractStructuredJobPosting(doc = root.document, url = currentUrl(), options = {}) {
    const postings = readJsonLdJobPostings(doc);
    if (!postings.length) return null;
    const bodyText = cleanText(doc?.body?.innerText || doc?.body?.textContent || "");
    const listingPage = looksLikeSearchResultsPage(doc, bodyText, { url });
    const candidates = postings
      .map((posting) => structuredJobFromJsonLd(posting, url, doc, options))
      .filter(Boolean)
      .filter((candidate) => !candidate.identityConflict)
      .sort((a, b) => b.identityScore - a.identityScore || b.score - a.score);
    const best = candidates[0] || null;
    if (!best || best.identityScore <= 0) return null;
    if (listingPage && best.identityScore < 30) return null;
    return best;
  }

  function readJsonLdJobPostings(doc = root.document) {
    return safeQueryAll(doc, "script[type='application/ld+json']")
      .flatMap((node) => parseJson(node.textContent || ""))
      .flatMap(flattenJsonLd)
      .filter(isJobPostingSchema);
  }

  function structuredJobFromJsonLd(posting, url = currentUrl(), doc = root.document, options = {}) {
    const jobTitle = usefulJobTitle([readSchemaText(posting.title || posting.name)]);
    let companyName = usefulCompanyName([
      readSchemaText(posting.hiringOrganization?.name),
      readSchemaText(posting.organization?.name),
      readSchemaText(posting.employerOverview?.name)
    ]);
    const location = cleanStructuredLocation(locationFromSchema(posting.jobLocation || posting.applicantLocationRequirements));
    const descriptionParts = [
      htmlToText(posting.description),
      readSchemaText(posting.responsibilities),
      readSchemaText(posting.qualifications),
      readSchemaText(posting.skills),
      readSchemaText(posting.experienceRequirements),
      readSchemaText(posting.educationRequirements),
      readSchemaText(posting.incentiveCompensation),
      readSchemaText(posting.benefits),
      readSchemaText(posting.jobBenefits),
      posting.validThrough ? `Deadline: ${cleanText(posting.validThrough)}` : "",
      posting.employmentType ? `Employment type: ${readSchemaText(posting.employmentType)}` : ""
    ].filter(Boolean);
    const jobDescription = cleanJobText(descriptionParts.join("\n\n"));
    if (detectProvider(url) === "workday") {
      companyName = usefulCompanyName([companyFromWorkdayBranding(doc, jobDescription), companyName]);
    }
    if (!jobTitle || jobDescription.length < MIN_MEDIUM_DESCRIPTION_CHARS) return null;
    let score = 0;
    if (jobTitle) score += 2;
    if (companyName) score += 1;
    if (location) score += 1;
    if (jobDescription.length >= MIN_EXPANDED_DESCRIPTION_CHARS) score += 2;
    if (JOB_KEYWORD_PATTERN.test(jobDescription)) score += 2;
    const declaredSourceUrl = cleanText(posting.url || posting.sameAs || "");
    const sourceUrl = declaredSourceUrl || cleanText(url);
    const providerJobId = cleanText(
      readSchemaText(posting.identifier?.value || posting.identifier || posting.jobId || posting.requisitionId || "") ||
      providerJobIdFromUrl(declaredSourceUrl, detectProvider(url, doc))
    );
    const identity = structuredJobIdentityAffinity({ sourceUrl: declaredSourceUrl, providerJobId, jobTitle, companyName }, doc, url, options.activeIdentity || null);
    return {
      provider: detectProvider(url),
      sourceUrl,
      providerJobId,
      jobTitle,
      companyName,
      location,
      jobDescription,
      score,
      declaredSourceUrl,
      identityScore: identity.score,
      identityConflict: identity.conflict
    };
  }

  function companyFromWorkdayBranding(doc = root.document, jobDescription = "") {
    const description = cleanText(jobDescription).toLowerCase();
    return usefulCompanyName(
      safeQueryAll(doc, "img[alt]")
        .map((node) => cleanText(node?.getAttribute?.("alt") || node?.alt || ""))
        .filter((value) => value && value.length <= 80 && !/^(?:careers?\s*home|home|logo|company logo|image)$/i.test(value))
        .filter((value) => description.includes(value.toLowerCase()))
    );
  }

  function structuredJobIdentityAffinity(candidate = {}, doc = root.document, activeUrl = currentUrl(), activeIdentity = null) {
    if (root.RoleSiftScanContext?.candidateAffinity) {
      const title = usefulJobTitle([
        ...safeQueryAll(doc, "h1").map((node) => node?.innerText || node?.textContent || ""),
        doc?.title || ""
      ]);
      return root.RoleSiftScanContext.candidateAffinity(candidate, {
        url: activeIdentity?.applicationUrl || activeUrl,
        providerJobId: activeIdentity?.providerJobId || providerJobIdFromUrl(activeUrl, detectProvider(activeUrl, doc)),
        title: activeIdentity?.title || title,
        company: activeIdentity?.company || "",
        contentHash: ""
      });
    }
    const cleanUrl = (value) => {
      try {
        const parsed = new URL(String(value || ""), activeUrl);
        parsed.hash = "";
        return parsed.toString().replace(/\/$/, "");
      } catch {
        return "";
      }
    };
    const active = cleanUrl(activeUrl);
    const target = cleanUrl(candidate.sourceUrl);
    const activeId = genericJobIdFromUrl(active);
    const targetId = genericJobIdFromUrl(target);
    if (activeId && targetId && activeId !== targetId) return { score: 0, conflict: true };
    let score = active && target && active === target ? 100 : activeId && targetId && activeId === targetId ? 120 : 0;
    const pageTitle = usefulJobTitle([...safeQueryAll(doc, "h1").map((node) => node?.innerText || node?.textContent || ""), doc?.title || ""]);
    if (pageTitle && candidate.jobTitle && cleanText(pageTitle).toLowerCase() === cleanText(candidate.jobTitle).toLowerCase()) score += 30;
    return { score, conflict: Boolean(active && target && active !== target && !score) };
  }

  function genericJobIdFromUrl(value = "") {
    try {
      const parsed = new URL(value);
      return cleanText(root.RoleSiftScanContext?.providerJobId?.({}, value) || parsed.pathname.match(/\/(\d{5,})(?:\/|$)/)?.[1] || "");
    } catch {
      return "";
    }
  }

  function parseJson(value) {
    try {
      return [JSON.parse(String(value || ""))];
    } catch {
      return [];
    }
  }

  function flattenJsonLd(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
    if (typeof value !== "object") return [];
    return [
      value,
      ...flattenJsonLd(value["@graph"]),
      ...flattenJsonLd(value.mainEntity),
      ...flattenJsonLd(value.itemListElement),
      ...flattenJsonLd(value.hasPart),
      ...flattenJsonLd(value.item)
    ];
  }

  function isJobPostingSchema(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const type = value["@type"] || value.type;
    const types = Array.isArray(type) ? type : [type];
    return types.some((item) => String(item || "").toLowerCase() === "jobposting");
  }

  function htmlToText(value) {
    const source = String(value || "");
    if (!source) return "";
    try {
      if (root.document?.createElement) {
        const element = root.document.createElement("div");
        element.innerHTML = source;
        return cleanText(element.textContent || "");
      }
    } catch {
      // Fall through to lightweight tag stripping.
    }
    return cleanText(source.replace(/<[^>]+>/g, " "));
  }

  function readSchemaText(value) {
    if (Array.isArray(value)) return cleanText(value.map(readSchemaText).filter(Boolean).join("\n"));
    if (value && typeof value === "object") return cleanText(value.name || value.text || value.value || value.description || "");
    return cleanText(value || "");
  }

  function locationFromSchema(value) {
    if (Array.isArray(value)) return value.map(locationFromSchema).filter(Boolean).join("; ");
    if (!value || typeof value !== "object") return cleanText(value || "");
    const address = value.address || value;
    if (typeof address === "string") return cleanText(address);
    return cleanText([
      address.streetAddress,
      address.addressLocality,
      address.addressRegion,
      address.postalCode,
      address.addressCountry?.name || address.addressCountry,
      value.name
    ].filter(Boolean).join(", "));
  }

  function companyFromActiveText(text = "", title = "") {
    const lines = String(text || "").split(/\n+/).map(cleanText).filter(Boolean);
    const labelled = lines.find((line) => /^company\s*:|^employer\s*:/i.test(line));
    if (labelled) {
      const value = labelled.replace(/^(?:company|employer)\s*:\s*/i, "");
      if (isPlausibleCompanyLine(value, title)) return value;
    }
    const titleIndex = title ? lines.findIndex((line) => line === title || line.includes(title)) : -1;
    const nearby = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 8) : lines.slice(0, 10);
    const aboutCompany = nearby.map(companyFromAboutLine).find(Boolean);
    if (aboutCompany) return aboutCompany;
    if (title && titleIndex < 0) return "";
    return usefulCompanyName(nearby.find((line) => isPlausibleCompanyLine(line, title)) || "");
  }

  function companyFromAboutLine(line = "") {
    const value = cleanText(line, 160);
    const match = value.match(/^about\s+(?!the\b)([A-Z][A-Za-z0-9&.' -]{1,80})$/i);
    if (!match) return "";
    const company = cleanText(match[1]);
    return isPlausibleCompanyLine(company, "") ? company : "";
  }

  function isPlausibleCompanyLine(line = "", title = "") {
    const value = cleanText(line, 160);
    if (!value || value === title) return false;
    if (Metadata.isUsefulCompanyName && !Metadata.isUsefulCompanyName(value)) return false;
    if (isLocationLine(value) || SALARY_LINE_PATTERN.test(value)) return false;
    if (/^(?:about\b|about the role|about the job|role overview|overview|job description|job details|responsibilities|requirements|benefits|what you(?:'|\u2019)?ll do|what they(?:'|\u2019)?re looking for)$/i.test(value)) return false;
    if (/^(?:viewed|promoted|easy apply|actively reviewing applicants|over \d+ people clicked apply|reposted|responses managed|save|apply|show match details|tailor my resume|help me star|no experience needed|full training included)$/i.test(value)) return false;
    if (JOB_KEYWORD_PATTERN.test(value) && value.length > 36) return false;
    if (value.split(/\s+/).length > 8) return false;
    return true;
  }

  function locationFromActiveText(text = "", title = "", company = "") {
    const lines = String(text || "").split(/\n+/).map(cleanText).filter(Boolean);
    const titleIndex = title ? lines.findIndex((line) => line === title || line.includes(title)) : -1;
    const start = titleIndex >= 0 ? titleIndex + 1 : 0;
    const nearby = lines.slice(start, start + 10).filter((line) => line !== company);
    return cleanLocation([nearby.find(isLocationLine) || lines.find(isLocationLine) || ""]);
  }

  function isLocationLine(value = "") {
    const text = cleanText(value, 180);
    if (!text || text.length > 180) return false;
    if (SALARY_LINE_PATTERN.test(text)) return false;
    if (/^(?:hybrid|remote|on-site|onsite|full-time|part-time|contract|permanent)$/i.test(text)) return false;
    return LOCATION_LINE_PATTERN.test(text) || US_CITY_STATE_LOCATION_PATTERN.test(text) || GLOBAL_REGION_LOCATION_PATTERN.test(text);
  }

  function cleanLocation(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    const value = list.map((item) => cleanText(item, 180)).find((item) => item && isLocationLine(item)) || "";
    return value
      ? cleanText(value.replace(/\s*[·•]\s*(?:reposted|\d+\s+(?:hour|day|week|month|year)|over\s+\d+|responses|applicants?|people clicked apply|promoted|no response).*$/i, "")).slice(0, 180)
      : "";
  }

  function tooRepetitive(text = "") {
    const lines = String(text || "").split(/\n+/).map(cleanText).filter((line) => line.length >= 20);
    if (lines.length < 8) return false;
    const unique = new Set(lines.map((line) => line.toLowerCase()));
    return unique.size / lines.length < 0.35;
  }

  function confidenceToNumeric(confidence = "") {
    if (confidence === "high") return 0.92;
    if (confidence === "medium") return 0.76;
    return 0.35;
  }

  function currentJobExtractionQuality(extracted = {}) {
    const text = cleanText(extracted.jobDescription || "");
    const readMoreWarning = extracted.warnings?.includes?.("read-more-for-quality");
    const completeStructuredPosting = extracted.confidenceReasons?.includes?.("structured-job-posting") &&
      extracted.confidence !== "low" &&
      text.length >= MIN_MEDIUM_DESCRIPTION_CHARS;
    const incomplete = readMoreWarning || (!completeStructuredPosting && (
      extracted.confidence !== "high" || text.length < MIN_EXPANDED_DESCRIPTION_CHARS
    ));
    return incomplete
      ? { descriptionState: "unknown", scanQuality: "partial_or_uncertain" }
      : { descriptionState: "expanded_likely", scanQuality: "expanded_current_job" };
  }

  function readinessResult(source, descriptionState, canScanCurrentJob, warning, quality = "") {
    const scanQuality = quality || (canScanCurrentJob && descriptionState === "expanded_likely" ? "expanded_current_job" : "partial_or_uncertain");
    return {
      ...source,
      helperVersion: HELPER_VERSION,
      descriptionState,
      description_state: descriptionState,
      scanQuality,
      scan_quality: scanQuality,
      extractionMethod: canScanCurrentJob ? "user_initiated_expanded_dom" : "",
      extraction_method: canScanCurrentJob ? "user_initiated_expanded_dom" : "",
      canScanCurrentJob: Boolean(canScanCurrentJob),
      scanCurrentJobAvailable: Boolean(canScanCurrentJob),
      warning: cleanText(warning || "")
    };
  }

  function findBestDescriptionCandidate(doc, options = {}) {
    const candidates = [];
    DESCRIPTION_SELECTORS.forEach((selector, index) => {
      safeQueryAll(doc, selector).forEach((node) => {
        if (!node || isHidden(node)) return;
        const text = activeJobTextFromCandidate(readNodeVisibleText(node), { ...options, selector });
        if (!text || text.length < 80) return;
        candidates.push({
          node,
          selector,
          text,
          score: scoreDescriptionCandidate(text, selector, index)
        });
      });
    });
    candidates.sort((a, b) => b.score - a.score || b.text.length - a.text.length);
    return candidates[0] || { node: null, selector: "", text: "", score: 0 };
  }

  function scoreDescriptionCandidate(text, selector, index) {
    const lower = String(text || "").toLowerCase();
    let score = Math.min(text.length, 9_000) / 100;
    score += Math.max(0, DESCRIPTION_SELECTORS.length - index) * 2;
    if (/job-details|jobdescription|job-description|description/i.test(selector)) score += 85;
    if (/responsibilit|what you(?:'|\u2019)?ll do|you will|duties/.test(lower)) score += 55;
    if (/requirement|qualification|skills?|experience/.test(lower)) score += 55;
    if (/salary|benefit|location|hybrid|remote|on-site|onsite|deadline|application/.test(lower)) score += 30;
    const openedLinkedInDetail = hasActiveJobDetailText(lower, { selector }) || looksLikeLinkedInOpenedJobText(text, false, { selector }) || hasReadableActiveLinkedInJobText(text, { selector });
    if (LISTING_SIGNAL_PATTERN.test(lower) && !openedLinkedInDetail) score -= 80;
    if (openedLinkedInDetail) score += 80;
    if ((lower.match(/\bapply\b/g) || []).length >= 6) score -= 35;
    return score;
  }

  function readNodeVisibleText(node) {
    if (!node) return "";
    const originalText = limitText(cleanText(node.innerText || node.textContent || ""), MAX_DESCRIPTION_CHARS);
    let clone;
    try {
      clone = node.cloneNode(true);
      clone.querySelectorAll(NOISE_SELECTORS.join(", ")).forEach((child) => child.remove());
      const cleanedText = limitText(cleanText(clone.innerText || clone.textContent || ""), MAX_DESCRIPTION_CHARS);
      if (shouldUseOriginalTextFallback(cleanedText, originalText)) return originalText;
      return cleanedText;
    } catch {
      return originalText;
    }
  }

  function shouldUseOriginalTextFallback(cleanedText, originalText) {
    const cleaned = cleanText(cleanedText);
    const original = cleanText(originalText);
    if (original.length < MIN_EXTRACTED_JOB_CHARS || cleaned.length >= MIN_EXTRACTED_JOB_CHARS) return false;
    if (!isLinkedInActiveJobUrl()) return false;
    if (!LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(original) && !JOB_KEYWORD_PATTERN.test(original)) return false;
    return true;
  }

  function findCollapsedExpansionControl(container) {
    const controls = safeQueryAll(container, "button, [role='button'], a");
    return controls.find((control) => {
      if (isHidden(control)) return false;
      const label = cleanText([
        control.getAttribute?.("aria-label"),
        control.getAttribute?.("title"),
        control.innerText
      ].filter(Boolean).join(" "));
      if (!EXPANSION_LABEL_PATTERN.test(label)) return false;
      const expanded = String(control.getAttribute?.("aria-expanded") || "").toLowerCase();
      const pressed = String(control.getAttribute?.("aria-pressed") || "").toLowerCase();
      return expanded !== "true" && pressed !== "true";
    }) || null;
  }

  function hasExpandedJobText(text, options = {}) {
    const cleanValue = cleanText(text);
    const collapsedControl = Boolean(options.collapsedControl);
    if (looksLikeLinkedInOpenedJobText(cleanValue, collapsedControl, options)) return true;
    if (cleanValue.length < MIN_EXPANDED_DESCRIPTION_CHARS || !JOB_KEYWORD_PATTERN.test(cleanValue)) return false;
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
      /requirement|qualification|person specification|skills?|experience/i,
      /salary|benefit|location|hybrid|remote|on-site|onsite|deadline|application/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    return sectionSignals >= 2;
  }

  function hasScannableActiveJobText(text, options = {}) {
    const cleanValue = cleanText(text);
    if (cleanValue.length < MIN_EXTRACTED_JOB_CHARS) return false;
    if (looksLikeLinkedInOpenedJobText(cleanValue, false, options)) return true;
    if (hasReadableActiveLinkedInJobText(cleanValue, options)) return true;
    return JOB_KEYWORD_PATTERN.test(cleanValue) && !LISTING_SIGNAL_PATTERN.test(cleanValue);
  }

  function looksLikeLinkedInOpenedJobText(text, collapsedControl, options = {}) {
    if (!isLinkedInActiveJobUrl()) return false;
    const cleanValue = cleanText(text);
    const lower = cleanValue.toLowerCase();
    if (!hasLinkedInActiveJobMarker(cleanValue, options)) return false;
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const paragraphCount = cleanValue.split(/\n{2,}|\n(?=[A-Z][^:\n]{0,80}:)/).map(cleanText).filter((line) => line.length >= 40).length;
    const proseSignals = [
      /\boverview\b/,
      /\bclient service\b|\bclients?\b|\bcustomers?\b/,
      /\bteam\b|\brole\b|\bposition\b|\bassociate\b|\brepresentative\b/,
      /\bconnects?\b|\bdeliver\b|\bmanage\b|\bsupport\b|\bresearch\b|\bunderstand\b/,
      /\bfull-time\b|\bhybrid\b|\blocation\b|\bapply\b/
    ].filter((pattern) => pattern.test(lower)).length;
    const minimumLength = collapsedControl ? MIN_EXPANDED_DESCRIPTION_CHARS : 360;
    return cleanValue.length >= minimumLength && sentenceCount >= 3 && paragraphCount >= 2 && proseSignals >= 3;
  }

  function hasReadableActiveLinkedInJobText(text, options = {}) {
    if (!hasLinkedInActiveJobMarker(text, options)) return false;
    const cleanValue = cleanText(text);
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    const titleLikeLines = lines.filter((line) =>
      line.length >= 10 &&
      line.length <= 110 &&
      TITLE_HINT_PATTERN.test(line) &&
      !/responsibilit|requirement|qualification|benefit|about the role|about the job|role overview|job description/i.test(line)
    ).length;
    const shortLineRatio = lines.filter((line) => line.length <= 120).length / Math.max(1, lines.length);
    const proseSignals = [
      /\bclients?\b|\bcustomers?\b|\bstakeholders?\b|\bteam\b/i,
      /\bconnects?\b|\bdeliver(?:s|ing)?\b|\bmanage(?:s|d|ing)?\b|\bsupport(?:s|ed|ing)?\b/i,
      /\bresearch\b|\banalys(?:e|is|ing)\b|\bcoordinate(?:s|d|ing)?\b|\bcommunicat(?:e|es|ed|ing|ion)\b/i,
      /\brole\b|\bposition\b|\bassociate\b|\brepresentative\b|\bservice\b|\bsales\b/i,
      /\bfull-time\b|\bpart-time\b|\bhybrid\b|\bremote\b|\blocation\b|\bapply\b/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    const listingDominated = titleLikeLines >= 6 && shortLineRatio > 0.72 && longLineCount < 2;
    if (listingDominated) return false;
    if (JOB_KEYWORD_PATTERN.test(cleanValue) && (sentenceCount >= 1 || longLineCount >= 1)) return true;
    return cleanValue.length >= 180 && proseSignals >= 2 && (sentenceCount >= 2 || longLineCount >= 2);
  }

  function hasLinkedInActiveJobMarker(text, options = {}) {
    if (!isLinkedInActiveJobUrl()) return false;
    const cleanValue = cleanText(text);
    if (cleanValue.length < MIN_EXTRACTED_JOB_CHARS) return false;
    if (LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.test(cleanValue)) return true;
    return hasLinkedInDetailSelectorTextEvidence(cleanValue, options);
  }

  function hasLinkedInDetailSelectorTextEvidence(text, options = {}) {
    if (!LINKEDIN_DETAIL_SELECTOR_PATTERN.test(options.selector || "")) return false;
    const cleanValue = cleanText(text);
    if (looksLikeLinkedInCollectionChrome(cleanValue.slice(0, 1_200)) && !hasLinkedInActiveDetailSignals(cleanValue)) return false;
    const lines = cleanValue.split(/\n+/).map(cleanText).filter(Boolean);
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    const titleLikeLines = lines.filter((line) => looksLikeLinkedInActiveTitleLine(line)).length;
    const applyCount = (cleanValue.match(/\bapply(?: now| today)?\b/gi) || []).length;
    const proseSignals = [
      /\bclients?\b|\bcustomers?\b|\bstakeholders?\b|\bteam\b/i,
      /\bconnects?\b|\bdeliver(?:s|ing)?\b|\bmanage(?:s|d|ing)?\b|\bsupport(?:s|ed|ing)?\b/i,
      /\bresearch\b|\banalys(?:e|is|ing)\b|\bcoordinate(?:s|d|ing)?\b|\bcommunicat(?:e|es|ed|ing|ion)\b/i,
      /\brole\b|\bposition\b|\bassociate\b|\brepresentative\b|\bservice\b|\bsales\b/i,
      /\bfull-time\b|\bpart-time\b|\bhybrid\b|\bremote\b|\blocation\b|\bsalary\b|\bcommission\b/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    const listingDominated = titleLikeLines >= 5 && applyCount >= 4 && longLineCount < 2;
    if (listingDominated) return false;
    return proseSignals >= 3 && (sentenceCount >= 2 || longLineCount >= 2);
  }

  function hasLinkedInActiveDetailSignals(text = "") {
    const value = cleanText(text);
    return [
      /responsibilit|what you(?:'|\u2019)?ll do|what you will do|duties/i,
      /requirement|qualification|person specification|skills?|experience/i,
      /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time|commission/i,
      /clients?|customers?|team|stakeholders?|associate|representative|service|sales/i,
      /\byou will\b|\bthe work involves\b|\bhiring manager\b|\bsupport(?:s|ed|ing)?\b|\bresearch\b|\bcoordinate(?:s|d|ing)?\b|\bcommunicat(?:e|es|ed|ing|ion)\b/i
    ].filter((pattern) => pattern.test(value)).length >= 2;
  }

  function looksLikeSearchResultsPage(doc, candidateText, options = {}) {
    const text = cleanText(candidateText || "");
    const lower = text.toLowerCase();
    const pageUrl = cleanText(options.url || root.location?.href || "");
    let path = String(root.location?.pathname || "").toLowerCase();
    let search = String(root.location?.search || "");
    try {
      const parsed = new URL(pageUrl);
      path = parsed.pathname.toLowerCase();
      search = parsed.search;
    } catch {
      const match = pageUrl.match(/^https?:\/\/[^/?#]+([^?#]*)(\?[^#]*)?/i);
      if (match) {
        path = String(match[1] || "/").toLowerCase();
        search = String(match[2] || "");
      }
    }
    const listingPath = /(?:^|\/)(?:search|results|browse|job-search|jobs|vacancies|careers|opportunities|open-positions)(?:\/)?$/i.test(path);
    const listingQuery = /[?&](?:q|query|keyword|keywords|search|location|page|radius|department|category|filter|sort)=/i.test(search);
    const titleLikeLines = text.split(/\n+/).filter((line) =>
      line.length >= 10 &&
      line.length <= 110 &&
      TITLE_HINT_PATTERN.test(line) &&
      !/responsibilit|requirement|qualification|benefit|about the role|job description/i.test(line)
    ).length;
    const applyCount = (text.match(/\bapply(?: now| today)?\b/gi) || []).length;
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
      /requirement|qualification|person specification|skills?/i,
      /about the role|role overview|job description/i
    ].filter((pattern) => pattern.test(text)).length;
    const cardCount = safeQueryAll(doc, [
      "[data-testid*='job-card' i]",
      "[class*='job-card' i]",
      "[class*='jobCard' i]",
      "[class*='job-list' i] li",
      "[class*='results' i] article"
    ].join(", ")).length;

    if (isIndeedSelectedJobDetail(doc, text, { ...options, url: pageUrl })) return false;
    if (hasActiveJobDetailText(lower, options) || looksLikeLinkedInOpenedJobText(text, false, options) || hasReadableActiveLinkedInJobText(text, options)) return false;

    return Boolean(
      LISTING_SIGNAL_PATTERN.test(text) && sectionSignals < 2 ||
      (cardCount >= 4 && sectionSignals < 2) ||
      ((listingPath || listingQuery) && titleLikeLines >= 4 && sectionSignals < 2) ||
      (applyCount >= 6 && titleLikeLines >= 6 && sectionSignals < 2)
    );
  }

  function isIndeedSelectedJobDetail(doc, candidateText = "", options = {}) {
    const pageUrl = cleanText(options.url || root.location?.href || "");
    const provider = cleanText(options.provider || detectProvider(pageUrl, doc)).toLowerCase();
    if (provider !== "indeed") return false;
    const knownDescription = /(?:^|#|\.)job(?:search-)?(?:job)?description(?:text)?/i.test(options.selector || "") ||
      Boolean(safeQuery(doc, "#jobDescriptionText"));
    const title = indeedCurrentJobTitle(doc);
    const description = cleanText(candidateText || "");
    let selectedJobId = "";
    try {
      selectedJobId = cleanText(new URL(pageUrl).searchParams.get("vjk") || "");
    } catch {
      selectedJobId = "";
    }
    const selectedPane = Boolean(
      safeQuery(doc, "#jobsearch-ViewjobPaneWrapper") ||
      safeQuery(doc, ".jobsearch-JobComponent")
    );
    return Boolean(
      knownDescription &&
      title &&
      description.length >= MIN_MEDIUM_DESCRIPTION_CHARS &&
      (selectedJobId || selectedPane)
    );
  }

  function activeJobTextFromCandidate(text, options = {}) {
    const cleanValue = cleanText(text);
    if (!cleanValue || !isLinkedInActiveJobUrl()) return cleanValue;
    const match = LINKEDIN_ACTIVE_JOB_ANCHOR_PATTERN.exec(cleanValue);
    if (match) return trimLinkedInActiveDetailText(cleanValue, match.index, options);
    const titleIndex = lastUsefulTitleIndex(cleanValue, options.title);
    if (titleIndex > 0 && looksLikeLinkedInCollectionChrome(cleanValue.slice(0, titleIndex))) {
      return trimLinkedInActiveDetailText(cleanValue, -1, options);
    }
    return cleanValue;
  }

  function trimLinkedInActiveDetailText(text, anchorIndex, options = {}) {
    const cleanValue = cleanText(text);
    const titleIndex = lastUsefulTitleIndex(cleanValue, options.title);
    const usableTitleIndex = titleIndex >= 0 && (
      anchorIndex < 0 ||
      titleIndex <= anchorIndex && anchorIndex - titleIndex <= 1_600
    ) ? titleIndex : -1;
    const inferredTitleIndex = shouldIncludeLinkedInTopCardBeforeAnchor(cleanValue, anchorIndex)
      ? findLikelyLinkedInActiveTitleStart(cleanValue, anchorIndex)
      : -1;
    const startCandidates = [anchorIndex, usableTitleIndex, inferredTitleIndex].filter((index) => Number.isInteger(index) && index >= 0);
    const start = startCandidates.length ? Math.min(...startCandidates) : -1;
    if (start < 0) return cleanValue;
    return cleanValue.slice(start).trim();
  }

  function lastUsefulTitleIndex(text, title = "") {
    const cleanTitle = cleanText(title);
    if (cleanTitle.length < 6) return -1;
    if (looksLikeLinkedInCollectionChrome(cleanTitle)) return -1;
    const lowerText = String(text || "").toLowerCase();
    const lowerTitle = cleanTitle.toLowerCase();
    let index = -1;
    let searchFrom = 0;
    while (searchFrom < lowerText.length) {
      const next = lowerText.indexOf(lowerTitle, searchFrom);
      if (next < 0) break;
      index = next;
      searchFrom = next + Math.max(1, lowerTitle.length);
    }
    return index;
  }

  function findLikelyLinkedInActiveTitleStart(text, anchorIndex = -1) {
    if (!isLinkedInActiveJobUrl() || anchorIndex < 0) return -1;
    const searchStart = Math.max(0, anchorIndex - 2_400);
    const prefix = text.slice(searchStart, anchorIndex);
    if (!looksLikeLinkedInCollectionChrome(prefix)) return -1;
    const lines = [];
    const pattern = /[^\n]+/g;
    let match;
    while ((match = pattern.exec(prefix))) {
      const line = cleanText(match[0]);
      if (!line || !looksLikeLinkedInActiveTitleLine(line)) continue;
      lines.push({ line, index: searchStart + match.index });
    }
    return lines.length ? lines[lines.length - 1].index : -1;
  }

  function shouldIncludeLinkedInTopCardBeforeAnchor(text, anchorIndex = -1) {
    if (anchorIndex < 0) return false;
    const anchorText = cleanText(String(text || "").slice(anchorIndex, anchorIndex + 120));
    return !/^(?:about the job|about the role|role overview|overview|job description|job details)\b/i.test(anchorText);
  }

  function looksLikeLinkedInActiveTitleLine(line = "") {
    const value = cleanText(line);
    if (value.length < 8 || value.length > 120) return false;
    if (looksLikeLinkedInCollectionChrome(value)) return false;
    if (/^(?:about the job|about the role|role overview|overview|job description|job details|responsibilities|requirements|what you(?:'|\u2019)?ll|what they(?:'|\u2019)?re looking)/i.test(value)) return false;
    if (/^(?:viewed|promoted|easy apply|actively reviewing applicants|over \d+ people clicked apply|reposted|responses managed|save|apply|show match details|tailor my resume|help me star)$/i.test(value)) return false;
    if (/\bapply\b/i.test(value)) return false;
    if (/[.!?]$/.test(value) && value.split(/\s+/).length > 6) return false;
    if (/^(?:this|the|you|we|our)\b/i.test(value) && value.split(/\s+/).length > 5) return false;
    if (/^(?:hybrid|remote|on-site|onsite|full-time|part-time|contract|permanent)$/i.test(value)) return false;
    if (/^(?:£|gbp|\$|€)\s?\d/i.test(value)) return false;
    if (/\b(?:united kingdom|london|england|remote|hybrid working)\b/i.test(value) && !TITLE_HINT_PATTERN.test(value)) return false;
    if (/\b(?:experience needed|training included|applicants?|people clicked apply|response insights)\b/i.test(value)) return false;
    return TITLE_HINT_PATTERN.test(value) || /\b[A-Z]{2,5}\b/.test(value);
  }

  function inferTitleFromActiveJobText(text = "") {
    const lines = String(text || "").split(/\n+/).map(cleanText).filter(Boolean).slice(0, 10);
    return usefulJobTitle(lines.find((line) => looksLikeLinkedInActiveTitleLine(line)) || "");
  }

  function looksLikeLinkedInCollectionChrome(text = "") {
    const value = cleanText(text);
    return /\b(?:top job picks|recommended jobs|jobs based on your profile|search results|\d{2,}\s+results|promoted|easy apply|company alumni work here)\b/i.test(value);
  }

  function hasActiveJobDetailText(lowerText, options = {}) {
    const lower = String(lowerText || "").toLowerCase();
    if (!hasLinkedInActiveJobMarker(lower, options)) return false;
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/,
      /requirement|qualification|person specification|skills?/,
      /salary|benefit|location|hybrid|remote|on-site|onsite|application/,
      /about the job|about the role|role overview|overview|job description/,
      /clients?|customers?|team|stakeholders?|associate|representative|service|sales/
    ].filter((pattern) => pattern.test(lower)).length;
    return sectionSignals >= 2 && lower.length >= MIN_EXTRACTED_JOB_CHARS;
  }

  function isLinkedInActiveJobUrl() {
    const url = currentUrl();
    return detectLinkedInJobPage(url);
  }

  function readJobTitle(doc) {
    const candidates = TITLE_SELECTORS
      .map((selector) => readFirstText(doc, [selector]))
      .concat(titleFromDocument(doc));
    return usefulJobTitle(candidates);
  }

  function readCompany(doc, text, title) {
    const direct = usefulCompanyName(COMPANY_SELECTORS.map((selector) => readFirstText(doc, [selector])));
    if (direct) return direct;
    const lines = String(text || "").split(/\n+/).map(cleanText).filter(Boolean);
    const titleIndex = title ? lines.findIndex((line) => line === title || line.includes(title)) : -1;
    const nearby = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 8) : lines.slice(0, 10);
    return usefulCompanyName(nearby.find((line) => /limited|ltd|llp|plc|group|company|bank|agency|consulting|technology|solutions|university|council/i.test(line)) || "");
  }

  function readFirstText(doc, selectors) {
    for (const selector of selectors) {
      const node = safeQuery(doc, selector);
      const text = node && !isHidden(node) ? cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function titleFromDocument(doc) {
    return cleanText(doc?.title || "").replace(/\s+[-|].*$/, "");
  }

  function usefulJobTitle(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    const cleaned = list.map(cleanMetadataLabel);
    if (Metadata.firstUsefulJobTitle) return Metadata.firstUsefulJobTitle(cleaned);
    return cleaned.find(Boolean) || "";
  }

  function usefulCompanyName(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    const cleaned = list.map(cleanMetadataLabel);
    if (Metadata.firstUsefulCompanyName) return Metadata.firstUsefulCompanyName(cleaned);
    return cleaned.find(Boolean) || "";
  }

  function cleanMetadataLabel(value = "") {
    return cleanText(value)
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
      .replace(/<[^>]{0,240}>/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function safeQuery(rootNode, selector) {
    try {
      return rootNode?.querySelector?.(selector) || null;
    } catch {
      return null;
    }
  }

  function safeQueryAll(rootNode, selector) {
    try {
      return Array.from(rootNode?.querySelectorAll?.(selector) || []);
    } catch {
      return [];
    }
  }

  function nodeContains(parent, child) {
    if (!parent || !child) return false;
    if (parent === child) return true;
    try {
      if (parent.contains?.(child)) return true;
    } catch {
      // Parent traversal below is the fallback for lightweight test nodes.
    }
    let current = child.parentElement || child.parentNode || null;
    let depth = 0;
    while (current && depth < 12) {
      if (current === parent) return true;
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  }

  function isHidden(node) {
    let current = node;
    let depth = 0;
    while (current && current.nodeType === 1 && depth < 12) {
      if (current.hidden || current.getAttribute?.("aria-hidden") === "true") return true;
      const style = current.getAttribute?.("style") || "";
      if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return true;
      try {
        const computed = root.getComputedStyle?.(current);
        if (computed?.display === "none" || computed?.visibility === "hidden") return true;
      } catch {
        // Ignore computed-style lookup failures on lightweight test nodes.
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return false;
  }

  function currentUrl(options = {}) {
    return cleanText(options.url || root.location?.href || "");
  }

  function hostnameFromUrl(value) {
    if (DomainPolicy.hostnameFromUrl) return DomainPolicy.hostnameFromUrl(value);
    try {
      return new URL(value || "").hostname.toLowerCase();
    } catch {
      return "";
    }
  }

  function sourceSiteFromDomain(domain) {
    const cleanDomain = String(domain || "").replace(/^www\./i, "").toLowerCase();
    const provider = DomainPolicy.scannerProviderForUrl?.(`https://${cleanDomain}/`) || "";
    if (provider && provider !== "generic" && provider !== "unknown") return provider;
    if (DomainPolicy.domainMatches?.(cleanDomain, "reed.co.uk")) return "reed";
    if (cleanDomain) return cleanDomain.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "unknown";
    return "unknown";
  }

  function cleanText(value) {
    if (Shared.cleanText) return Shared.cleanText(value);
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  function limitText(value, maxChars) {
    const text = cleanText(value);
    return text.length > maxChars ? text.slice(0, maxChars).trim() : text;
  }

  function handleMessage(message, sender, sendResponse) {
    if (!message?.type) return false;
    const requestId = cleanText(message.requestId || `listener_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);
    const requestReceivedAt = new Date().toISOString();
    const lifecycle = {
      requestId,
      requestIdGenerated: !cleanText(message.requestId || ""),
      listenerInitialized: true,
      requestReceived: true,
      requestReceivedAt,
      messageType: cleanText(message.type),
      frameUrl: currentUrl(),
      responseSerialized: false,
      responseSent: false,
      terminalResponseCount: 0,
      terminalStatus: "pending",
      errorCode: ""
    };
    root.__ROLESIFT_CURRENT_JOB_SCAN_LAST_MESSAGE_LIFECYCLE__ = lifecycle;
    let terminalResponseSent = false;
    const respondOnce = (payload = {}, terminalStatus = "success") => {
      if (terminalResponseSent) return false;
      terminalResponseSent = true;
      lifecycle.responseSerialized = true;
      lifecycle.terminalResponseCount = 1;
      lifecycle.terminalStatus = terminalStatus;
      lifecycle.errorCode = terminalStatus === "success" ? "" : cleanText(payload?.code || "MESSAGE_RESPONSE_FAILED");
      lifecycle.responseSentAt = new Date().toISOString();
      const response = {
        ...payload,
        requestId,
        messageLifecycle: { ...lifecycle, responseSent: true }
      };
      try {
        sendResponse(response);
        lifecycle.responseSent = true;
        return true;
      } catch (error) {
        lifecycle.responseSent = false;
        lifecycle.terminalStatus = "channel_closed";
        lifecycle.errorCode = "MESSAGE_CHANNEL_CLOSED";
        lifecycle.errorMessage = cleanText(error?.message || "The extension message channel closed before the response was delivered.").slice(0, 240);
        return false;
      }
    };
    if (READINESS_MESSAGE_TYPES.has(message.type)) {
      respondOnce(getCurrentJobReadiness(), "success");
      return true;
    }
    if (EXTRACTION_MESSAGE_TYPES.has(message.type)) {
      lifecycle.readinessStarted = true;
      lifecycle.readinessStartedAt = new Date().toISOString();
      extractCurrentJobForScanWithReadinessWait()
        .then((result) => {
          lifecycle.readinessFinished = true;
          lifecycle.extractorFinished = true;
          respondOnce(result, result?.ok === true ? "success" : "failure");
        })
        .catch((error) => {
          lifecycle.readinessFinished = true;
          lifecycle.extractorFinished = false;
          respondOnce({
            ok: false,
            code: "CURRENT_JOB_EXTRACTION_FAILED",
            error: cleanText(error?.message || "Could not extract the active job."),
            backendCallAttempted: false,
            creditReservationReached: false,
            cost: 0
          }, "error");
        });
      return true;
    }
    if (DEBUG_MESSAGE_TYPES.has(message.type)) {
      if (!message.devDebug && !isScannerDebugEnabled()) {
        respondOnce({ ok: false, error: "LinkedIn extraction debug is disabled." }, "failure");
        return true;
      }
      respondOnce({
        ok: true,
        debug: debugLinkedInExtraction()
      }, "success");
      return true;
    }
    if (SNAPSHOT_MESSAGE_TYPES.has(message.type)) {
      if (!message.devDebug && !isScannerDebugEnabled()) {
        respondOnce({ ok: false, error: "LinkedIn extraction snapshot is disabled." }, "failure");
        return true;
      }
      respondOnce({
        ok: true,
        snapshot: createLinkedInExtractionSnapshot(root.document, currentUrl(), message.build || {})
      }, "success");
      return true;
    }
    return false;
  }

  function installLinkedInDebugCommand() {
    try {
      root.__ROLESIFT_DEBUG_LINKEDIN_EXTRACTION = () => {
        const report = debugLinkedInExtraction(root.document, currentUrl());
        logLinkedInDebugReport(report);
        return report;
      };
      root.__ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT = () => createLinkedInExtractionSnapshot(root.document, currentUrl());
    } catch {
      // Debug command installation is best-effort only.
    }
  }

  try {
    const previousListener = root.__ROLESIFT_CURRENT_JOB_SCAN_MESSAGE_LISTENER__;
    if (previousListener && root.chrome?.runtime?.onMessage?.removeListener) {
      root.chrome.runtime.onMessage.removeListener(previousListener);
    }
    root.chrome?.runtime?.onMessage?.addListener?.(handleMessage);
    root.__ROLESIFT_CURRENT_JOB_SCAN_MESSAGE_LISTENER__ = handleMessage;
  } catch {
    // Readiness/extraction can still be exercised by tests through the exported API.
  }
  installLinkedInDebugCommand();

  root.RoleSiftCurrentJobScan = {
    cleanJobText,
    buildScanPayloadFromSelectedContainer,
    createLinkedInExtractionSnapshot,
    detectLinkedInJobPage,
    detectProvider,
    extractActiveJobPosting,
    extractCompanyName,
    extractLinkedInJobFromContainer,
    extractLinkedInJobDescription,
    extractLinkedInJobHeader,
    extractLinkedInDirectJobFastPath,
    getLastMessageLifecycle: () => ({ ...(root.__ROLESIFT_CURRENT_JOB_SCAN_LAST_MESSAGE_LIFECYCLE__ || {}) }),
    extractJobDescription,
    extractJobTitle,
    extractLocation,
    getCurrentJobReadiness,
    extractCurrentJobForScan,
    extractCurrentJobForScanWithReadinessWait,
    extractLinkedInSelectedCardIdentity,
    debugLinkedInExtraction,
    findLinkedInActiveJobContainer,
    findLinkedInPublicGuestDirectJobContainer,
    findLinkedInJobPostingContainer,
    findBestDescriptionCandidate,
    findCollapsedExpansionControl,
    indeedCurrentJobCompany,
    indeedCurrentJobTitle,
    isIndeedSelectedJobDetail,
    looksLikeSearchResultsPage,
    rejectLinkedInListContainer,
    replayLinkedInExtractionSnapshot,
    resolveSelectedJobIdentity,
    resolveLinkedInJobRoute,
    scoreLinkedInContainer,
    scoreLinkedInExtractionConfidence,
    scoreExtractionConfidence,
    validateLinkedInExtraction,
    validateNoLeftListContamination,
    validateExtractedJob
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.RoleSiftCurrentJobScan;
  }
})();
