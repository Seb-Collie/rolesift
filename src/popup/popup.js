const accountNameEl = document.getElementById("accountName");
const accountStateEl = document.getElementById("accountState");
const planBadgeEl = document.getElementById("planBadge");
const creditsRemaining = document.getElementById("creditsRemaining");
const creditsPlan = document.getElementById("creditsPlan");
const statusEl = document.getElementById("status");
const authStatusEl = document.getElementById("authStatus");
const loginButton = document.getElementById("loginButton");
const logoutButton = document.getElementById("logoutButton");
const pricingButton = document.getElementById("pricingButton");
const dashboardButton = document.getElementById("dashboardButton");
const editProfileButton = document.getElementById("editProfileButton");
const statusPill = document.getElementById("statusPill");
const signedOutPanel = document.getElementById("signedOutPanel");
const connectionPanel = document.getElementById("connectionPanel");
const connectionTitle = connectionPanel?.querySelector("h2");
const connectionMessage = document.getElementById("connectionMessage");
const connectionSettingsButton = document.getElementById("connectionSettingsButton");
const connectionPricingButton = document.getElementById("connectionPricingButton");
const profileSetupPanel = document.getElementById("profileSetupPanel");
const signedInSummary = document.getElementById("signedInSummary");
const noJobPanel = document.getElementById("noJobPanel");
const scanPanel = document.getElementById("scanPanel");
const scanButton = document.getElementById("scanButton");
const privacyNoticeButton = document.getElementById("privacyNoticeButton");
const backToLinkedInListButton = document.getElementById("backToLinkedInListButton");
const manualFallbackToggle = document.getElementById("manualFallbackToggle");
const scannerDebugPanel = document.getElementById("scannerDebugPanel");
const privateScanNotice = document.getElementById("privateScanNotice");
const privateScanStatus = document.getElementById("privateScanStatus");
const jobContextCard = scanPanel?.querySelector(".job-card");
const jobSummary = document.getElementById("jobSummary");
const manualScanFields = document.getElementById("manualScanFields");
const manualJobText = document.getElementById("manualJobText");
const manualJobTitle = document.getElementById("manualJobTitle");
const manualCompany = document.getElementById("manualCompany");
const manualLocation = document.getElementById("manualLocation");
const manualJobUrl = document.getElementById("manualJobUrl");
const manualResultPanel = document.getElementById("manualResultPanel");
const openPanelButton = document.getElementById("openPanel");
const emptyManualScanButton = document.getElementById("emptyManualScanButton");
const scanHeading = scanPanel?.querySelector(".scan-heading");
const scanDepthActions = scanPanel?.querySelector(".actions");
const scanLinkRow = scanPanel?.querySelector(".link-row");
const noJobTitle = noJobPanel?.querySelector("h2");
const noJobBody = noJobPanel?.querySelector("p");
const noJobMicrocopy = noJobPanel?.querySelector(".microcopy");
const versionLine = document.getElementById("versionLine");
const scannerDebugToggle = document.getElementById("scannerDebugToggle");

const DEFAULT_APP_URL = RoleSiftShared.PRODUCTION_APP_URL || "https://rolesift.com";
const NON_JOB_PAGE_MESSAGE = "This page does not look like a single job posting. Open a specific job advert and try again.";
const LISTING_PAGE_MESSAGE = "This looks like a list of jobs rather than one job posting. Open an individual job advert to scan it.";
const WEAK_EXTRACTION_MESSAGE = "We could not extract enough job details from this page. Try opening the full job advert.";
const OPEN_ACTIVE_JOB_MESSAGE = "Open the active job posting text, then scan again.";
const READ_MORE_QUALITY_HINT = "If the job posting is not fully opened, press Read more first for a higher-quality scan.";
const SAFE_SCAN_PERMISSION_RATIONALE = "RoleSift reads the visible job description only after you click Scan. Chrome may grant temporary active-tab access or ask for site permission, which you can revoke in extension settings.";
const SAFE_SCAN_HOST_PERMISSION_MESSAGE = "RoleSift needs Chrome site permission to read the visible job description on this page. Access stays enabled for this site until you revoke it, but RoleSift only reads the page after you click Scan.";
const SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE = "RoleSift needs your permission to scan this site. Allow persistent site access, or paste the description manually.";
const SAFE_SCAN_GRANTED_HOST_STILL_BLOCKED_MESSAGE = "Chrome still blocked part of this page even though site access is enabled. Open the full job page or paste the description manually.";
const SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION = "active-job-visible-anchor-v1";
const SAFE_CURRENT_JOB_READINESS_MESSAGE = "ROLESIFT_GET_ACTIVE_JOB_READINESS_V8";
const SAFE_CURRENT_JOB_EXTRACT_MESSAGE = "ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8";
const SAFE_CURRENT_JOB_DEBUG_MESSAGE = "ROLESIFT_DEBUG_LINKEDIN_EXTRACTION_V4";
const SAFE_CURRENT_JOB_SNAPSHOT_MESSAGE = "ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT_V1";
const POPUP_BUNDLE_VERSION = "popup-debug-v27";
const LINKEDIN_OPEN_DIRECT_JOB_REQUIRED_CODE = "LINKEDIN_OPEN_DIRECT_JOB_REQUIRED";
const LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE = "LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL";
const LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE = "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE";
const LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE = "RoleSift could not find a visible job description on this page.";
const LINKEDIN_JOB_DESCRIPTION_FRAME_ACCESS_MESSAGE = "RoleSift can see that LinkedIn is displaying the job, but could not access the frame containing the job description. Try opening the full job page or paste the job description.";
const LINKEDIN_JOB_DESCRIPTION_COMPANY_PROMO_MESSAGE = "RoleSift found employer/company information, but not the actual job description.";
const LINKEDIN_ABOUT_JOB_SELECTED_PATHS = new Set(["linkedin_about_the_job_anchor", "linkedin_direct_about_job_anchor", "linkedin_about_anchor_first", "linkedin_about_anchor_bounded", "linkedin_active_detail_panel"]);
const LINKEDIN_DIRECT_JOB_HANDOFF_KEY = "rolesift_linkedin_direct_job_handoff";
const MIN_MANUAL_SCAN_TEXT_CHARS = 120;
const MAX_MANUAL_SCAN_TEXT_CHARS = 30_000;
const EXTENSION_RUNTIME_UNAVAILABLE_CODE = "EXTENSION_RUNTIME_UNAVAILABLE";
const EXTENSION_RUNTIME_UNAVAILABLE_MESSAGE = "RoleSift was updated or its background service stopped. Close this scanner panel and open it again.";
const SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS = 4500;
const SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS = 9500;
const SCAN_LONG_RUNNING_NOTICE_MS = 12000;
const SCAN_LOADING_TITLE = "Building Your Fit Report…";
const SCAN_LOADING_SUBTITLE = "RoleSift is reading the visible job description, comparing it with your profile, and preparing your decision summary.";
const SCAN_LOADING_STEPS = [
  "Reading the visible job description",
  "Checking requirements and blockers",
  "Comparing against your profile",
  "Building your RoleSift report"
];
// Approved-direct RoleSift/local preview overlay only. This stack is not evidence
// for, and must never be injected by, the third-party production scanner route.
const FULL_CONTENT_SCRIPT_FILES = [
  "src/lib/domainPolicy.js",
  "src/lib/jobMetadata.js",
  "src/lib/shared.js",
  "src/lib/scanContext.js",
  "src/lib/scanLifecycle.js",
  "src/content/extractors/googleJobs.js",
  "src/content/extractors/genericJobBoards.js",
  "src/content/extractors/universalJobPosting.js",
  "src/content/extractors/genericSelection.js",
  "src/content/index.js"
];
// Legacy third-party DOM extraction is intentionally unreachable under the
// restricted/unknown paste-only policy and is excluded from release packages.
const SAFE_CURRENT_JOB_SCRIPT_FILES = [];
let currentProfile = null;
let currentAuth = null;
let currentAccountStatus = null;
let currentAllowance = null;
let backendAvailable = false;
let currentBackendError = "";
let currentBackendMessage = "";
let currentBackendStatusCode = 0;
let accountStatusRefreshing = false;
let accountStatusCached = false;
let requiresLogin = false;
let requiresBackend = false;
let selectedScanType = "quick";
let scanSelectionBlockStatusActive = false;
let currentTabContext = { detected: false };
let activeTabId = 0;
let activeTabUrl = "";
let activeContextSignature = "";
let manualScanInProgress = false;
let currentJobScanInProgress = false;
let manualFallbackActive = false;
let pendingManualSelectionActive = false;
let pendingDirectJobUrl = "";
let pendingBackToLinkedInListUrl = "";
let pendingOptionalHostPermissionPattern = "";
let pendingOptionalHostPermissionDescriptor = null;
let pendingOptionalHostAccessPrechecked = false;
let manualResultState = null;
let manualResultActiveTab = "decision";
let activeManualScanRequestId = "";
let activePopupScanPhase = "";
let pendingPopupScanRetry = null;
let savedScanHandoffs = [];
let savedScanHandoffState = null;
let scanLongRunningTimer = null;
let scanLoadingLongRunning = false;
let refreshTimer = null;
let safeReadinessTimer = null;
let accountRefreshTimer = null;
let authFlowInProgress = false;
let scannerDebugState = createInitialScannerDebugState();

if (!(typeof module !== "undefined" && module.exports)) init();

function init() {
  renderExtensionVersion();
  publishScannerDebugState();
  renderLoadingShell();
  bindPopupControls();
  bindPopupRefreshListeners();
  loadInitialState().catch((error) => {
    renderUnavailableState(accountStatusErrorCopy(error?.code || "", error?.message || "Could not load RoleSift status."));
  });
}

function renderExtensionVersion() {
  if (!versionLine) return;
  try {
    const version = chrome.runtime?.getManifest?.().version;
    if (version) versionLine.textContent = `v${version}`;
  } catch {
    // Keep the HTML fallback if the manifest is not available in a test harness.
  }
}

function createInitialScannerDebugState() {
  return {
    enabled: false,
    build: scannerBuildMarker(),
    stages: {},
    lastEvent: "",
    updatedAt: ""
  };
}

function scannerBuildMarker() {
  const buildInfo = window.RoleSiftBuildInfo || {};
  let manifest = {};
  let loadedExtensionUrl = "";
  try {
    manifest = chrome.runtime?.getManifest?.() || {};
    loadedExtensionUrl = chrome.runtime?.getURL?.("") || "";
  } catch {
    // Keep the source marker in non-extension test harnesses.
  }
  return {
    packageName: buildInfo.packageName || manifest.name || "rolesift-extension",
    packageVersion: buildInfo.packageVersion || manifest.version || "",
    buildName: buildInfo.buildName || "source-dev",
    buildId: buildInfo.buildId || "source-dev",
    buildTimestamp: buildInfo.buildTimestamp || "",
    helperVersion: "",
    popupBundleVersion: buildInfo.popupBundleVersion || POPUP_BUNDLE_VERSION,
    loadedExtensionUrl
  };
}

function resetScannerDebugState() {
  scannerDebugState = createInitialScannerDebugState();
  publishScannerDebugState();
  renderScannerDebugPanel();
}

function publishScannerDebugState() {
  try {
    scannerDebugState.enabled = isPopupScannerDebugEnabled();
    scannerDebugState.build = {
      ...scannerBuildMarker(),
      ...(scannerDebugState.build || {})
    };
    window.__ROLESIFT_SCANNER_DEBUG_STATE__ = scannerDebugState;
  } catch {
    // Diagnostics must not affect normal popup operation.
  }
}

function recordScannerDebugStage(stage, details = {}) {
  if (!isPopupScannerDebugEnabled()) {
    renderScannerDebugPanel();
    return;
  }
  const safeStage = cleanDebugValue(stage, 40) || "unknown";
  const safeDetails = sanitizeScannerDebugDetails(details);
  const previousStage = scannerDebugState.stages?.[safeStage] || {};
  const mergedStage = safeStage === "frontend"
    ? RoleSiftScanLifecycle.mergePopupDebugStage(previousStage, safeDetails)
    : { ...previousStage, ...safeDetails };
  scannerDebugState.stages = {
    ...(scannerDebugState.stages || {}),
    [safeStage]: {
      ...mergedStage,
      updatedAt: new Date().toISOString()
    }
  };
  scannerDebugState.lastEvent = safeStage;
  scannerDebugState.updatedAt = new Date().toISOString();
  if (safeDetails.helperVersion) {
    scannerDebugState.build.helperVersion = safeDetails.helperVersion;
  }
  publishScannerDebugState();
  logScannerDebugStage(safeStage, safeDetails);
  renderScannerDebugPanel();
}

function sanitizeScannerDebugDetails(details = {}) {
  const source = details && typeof details === "object" && !Array.isArray(details) ? details : {};
  const next = {};
  for (const [key, value] of Object.entries(source)) {
    if (/descriptionPreview|preview/i.test(key)) {
      next[key] = Array.isArray(value) ? [] : value ? "[redacted]" : "";
    } else if (Array.isArray(value)) {
      next[key] = value.map((item) => cleanDebugValue(item, 120)).filter(Boolean).slice(0, 20);
    } else if (/descriptionLength|TextLength|RawLength|CleanedLength|Score|candidateContainerCount|candidateCount|cost|statusCode/i.test(key)) {
      next[key] = Number(value || 0);
    } else if (/keys|warnings|Reasons|rejectionReasons|contaminationReasons/i.test(key)) {
      next[key] = [];
    } else if (typeof value === "boolean") {
      next[key] = value;
    } else if (typeof value === "number") {
      next[key] = Number.isFinite(value) ? value : 0;
    } else if (value && typeof value === "object") {
      next[key] = sanitizeNestedDebugObject(value);
    } else {
      next[key] = cleanDebugValue(value, 240);
    }
  }
  return next;
}

function sanitizeNestedDebugObject(value = {}) {
  const next = {};
  for (const [key, item] of Object.entries(value || {})) {
    if (/preview/i.test(key)) next[key] = Array.isArray(item) ? [] : item ? "[redacted]" : "";
    else if (Array.isArray(item)) next[key] = item.map((entry) => cleanDebugValue(entry, 120)).filter(Boolean).slice(0, 20);
    else if (typeof item === "boolean") next[key] = item;
    else if (typeof item === "number") next[key] = Number.isFinite(item) ? item : 0;
    else next[key] = cleanDebugValue(item, 180);
  }
  return next;
}

function cleanDebugValue(value, maxLength = 160) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, Math.max(1, Number(maxLength || 160)));
}

function logScannerDebugStage(stage, details = {}) {
  try {
    if (!console?.debug) return;
    console.groupCollapsed?.("RoleSift scanner debug");
    console.debug({ stage, ...details });
    console.groupEnd?.();
  } catch {
    // Debugging must never affect scan behaviour.
  }
}

function renderScannerDebugPanel() {
  if (!scannerDebugPanel) return;
  renderScannerDebugToggle();
  if (!isPopupScannerDebugEnabled()) {
    scannerDebugPanel.hidden = true;
    return;
  }
  publishScannerDebugState();
  const stages = scannerDebugState.stages || {};
  const content = stages.content || {};
  const frontend = stages.frontend || {};
  const background = stages.background || {};
  const backend = stages.backend || {};
  const model = stages.model || {};
  const build = scannerDebugState.build || scannerBuildMarker();
  const currentUrl = content.currentUrl || frontend.sourceUrl || activeTabUrl || currentTabContext?.url || "";
  const buildLabel = [
    build.packageName,
    build.packageVersion ? `v${build.packageVersion}` : "",
    build.buildName || "",
    build.buildId || "",
    build.buildTimestamp || ""
  ].filter(Boolean).join(" · ");
  const rows = [
    ["Build marker", buildLabel],
    ["Popup/helper", `${build.popupBundleVersion || POPUP_BUNDLE_VERSION}${build.helperVersion ? ` / ${build.helperVersion}` : ""}`],
    ["Extension URL", build.loadedExtensionUrl || ""],
    ["Final layer", content.finalFailureLayer || background.finalValidationLayer || backend.finalValidationLayer || ""],
    ["Final code", content.finalFailureCode || background.returnedErrorCode || backend.errorCode || ""],
    ["Final reason", content.finalFailureReason || frontend.error || backend.validationReason || ""],
    ["Scan input mode", frontend.scanInputMode || background.scanInputMode || content.scanInputMode || ""],
    ["Input mode source", frontend.scanInputModeSource || background.scanInputModeSource || ""],
    ["Validation profile", frontend.validationProfile || background.validationProfile || ""],
    ["Route guard", boolDebug(frontend.routeGuardApplied || background.routeGuardApplied)],
    ["Route guard skipped", frontend.routeGuardSkippedReason || background.routeGuardSkippedReason || ""],
    ["Content helper required", boolDebug(frontend.contentHelperRequired || background.contentHelperRequired)],
    ["Content helper reason", frontend.contentHelperSkippedReason || background.contentHelperSkippedReason || ""],
    ["Manual paste chars", frontend.manualPasteTextLength || background.manualPasteTextLength || 0],
    ["Manual paste preview", frontend.manualPastePreview || background.manualPastePreview || ""],
    ["Manual paste signals", (frontend.manualPasteJobSignals || background.manualPasteJobSignals || []).join(", ")],
    ["Manual paste rejected", (frontend.manualPasteRejectedReasons || background.manualPasteRejectedReasons || []).join(", ")],
    ["Content status", content.contentExtractorStatus || ""],
    ["Primary extractor", content.primaryExtractorStatus || ""],
    ["Primary rejected", content.primaryExtractorRejectionReason || ""],
    ["Fallback status", content.fallbackExtractorStatus || ""],
    ["Fallback used", boolDebug(content.fallbackExtractorUsed)],
    ["Broad DOM fallback", boolDebug(content.broadDomFallbackUsed)],
    ["Fallback source", content.fallbackSourceType || ""],
    ["Fallback chars", content.fallbackTextLength || 0],
    ["Fallback preview", content.fallbackPreview || ""],
    ["Fallback positive", (content.fallbackPositiveReasons || []).join(", ")],
    ["Fallback negative", (content.fallbackNegativeReasons || []).join(", ")],
    ["Fallback contamination", (content.fallbackContaminationReasons || []).join(", ")],
    ["Fallback weak role", boolDebug(content.fallbackWeakRoleSpecSignalsDetected || frontend.fallbackWeakRoleSpecSignalsDetected)],
    ["Active column", boolDebug(content.activeColumnFound || background.activeColumnFound)],
    ["Active column reason", content.activeColumnReason || background.activeColumnReason || ""],
    ["Active column path", content.activeColumnDomPathPreview || background.activeColumnDomPathPreview || ""],
    ["Active column chars", content.activeColumnTextLength || background.activeColumnTextLength || 0],
    ["Extraction mode", content.extractionMode || background.extractionMode || frontend.extractionMode || ""],
    ["About search tried", boolDebug(content.aboutAnchorSearchAttempted || background.aboutAnchorSearchAttempted || frontend.aboutAnchorSearchAttempted)],
    ["About the job", boolDebug(content.aboutTheJobFound || background.aboutTheJobFound || frontend.aboutTheJobFound)],
    ["About anchor path", content.aboutTheJobAnchorPath || background.aboutTheJobAnchorPath || ""],
    ["About anchor preview", content.aboutTheJobAnchorPreview || background.aboutTheJobAnchorPreview || ""],
    ["About anchor visible", content.aboutTheJobAnchorVisibility || background.aboutTheJobAnchorVisibility || frontend.aboutTheJobAnchorVisibility || ""],
    ["About anchor node chars", content.aboutAnchorOnlyNodeTextLength || background.aboutAnchorOnlyNodeTextLength || frontend.aboutAnchorOnlyNodeTextLength || 0],
    ["About selected parent", content.aboutTheJobSelectedParentPath || background.aboutTheJobSelectedParentPath || frontend.aboutTheJobSelectedParentPath || ""],
    ["About selected parent chars", content.aboutTheJobSelectedParentTextLength || background.aboutTheJobSelectedParentTextLength || frontend.aboutTheJobSelectedParentTextLength || 0],
    ["About container path", content.aboutTheJobContainerPath || background.aboutTheJobContainerPath || frontend.aboutTheJobContainerPath || ""],
    ["About container", content.aboutTheJobContainerTag || background.aboutTheJobContainerTag || frontend.aboutTheJobContainerTag || ""],
    ["About container chars", content.aboutTheJobContainerTextLength || background.aboutTheJobContainerTextLength || frontend.aboutTheJobContainerTextLength || 0],
    ["About body chars", content.extractedAboutJobLength || background.extractedAboutJobLength || 0],
    ["About body preview", content.extractedAboutJobPreview || background.extractedAboutJobPreview || ""],
    ["About stop", content.aboutJobStopBoundary || background.aboutJobStopBoundary || ""],
    ["Title source", content.titleSource || background.titleSource || ""],
    ["Company source", content.companySource || background.companySource || ""],
    ["Employer overview", boolDebug(content.employerOverviewDetected || frontend.employerOverviewDetected)],
    ["Employer reasons", (content.employerOverviewReasons || frontend.employerOverviewReasons || []).join(", ")],
    ["Role spec count", content.roleSpecSignalCount || frontend.roleSpecSignalCount || 0],
    ["Role spec score", content.roleSpecSignalScore || frontend.roleSpecSignalScore || 0],
    ["Role spec signals", (content.roleSpecSignals || frontend.roleSpecSignals || []).join(", ")],
    ["Structural body", content.structuralJobBodyScore || 0],
    ["Structural reasons", (content.structuralJobBodyReasons || []).join(", ")],
    ["Panel proximity", content.activePanelProximityScore || 0],
    ["Weak identity penalty", content.weakIdentityPenalty || 0],
    ["Module class", content.moduleClassification || ""],
    ["Module contamination", content.moduleContaminationScore || 0],
    ["Acceptance gates", (content.candidateAcceptanceGates || []).join(", ")],
    ["Failed gates", (content.failedAcceptanceGates || []).join(", ")],
    ["Selected why", content.selectedCandidateWhy || ""],
    ["Selected path", content.selectedExtractionPath || ""],
    ["Selected accepted", boolDebug(content.selectedCandidateAccepted)],
    ["Rejected candidates", content.rejectedCandidateCount || 0],
    ["Top candidate previews", (content.topCandidatePreviews || frontend.topCandidatePreviews || []).join(" | ")],
    ["Top candidate scores", (content.topCandidateScores || frontend.topCandidateScores || []).join(", ")],
    ["Top candidate types", (content.topCandidateTypes || frontend.topCandidateTypes || []).join(", ")],
    ["Top rejected reasons", (content.topRejectedCandidateReasons || []).join(", ")],
    ["Top rejected preview", content.topRejectedCandidatePreview || ""],
    ["Frontend contamination", boolDebug(frontend.frontendContaminationDetected || content.contaminationDetected)],
    ["Frontend contam score", frontend.frontendContaminationScore || content.contaminationScore || 0],
    ["Frontend contam reasons", (frontend.frontendContaminationReasons || content.contaminationReasons || []).join(", ")],
    ["Frontend weak signals", boolDebug(frontend.frontendWeakJobSignalsDetected)],
    ["Frontend weak reasons", (frontend.frontendWeakJobSignalReasons || []).join(", ")],
    ["Background status", background.backgroundValidationResult || ""],
    ["API status", frontend.frontendValidationResult || ""],
    ["Content loaded", boolDebug(content.contentScriptLoaded)],
    ["Provider", content.providerDetected || frontend.provider || ""],
    ["Current URL", debugUrlSummary(currentUrl)],
    ["Route type", content.routeType || ""],
    ["LinkedIn job id", content.currentJobIdFromUrl || content.currentJobId || ""],
    ["Direct job URL", content.directJobUrl || frontend.directJobUrl || background.directJobUrl || ""],
    ["Direct open required", boolDebug(content.directJobOpenRequired || frontend.directJobOpenRequired || background.directJobOpenRequired)],
    ["Direct open optional", boolDebug(content.directJobOpenIsOptional || frontend.directJobOpenIsOptional || background.directJobOpenIsOptional)],
    ["Direct open reason", content.directJobOpenReason || frontend.directJobOpenReason || background.directJobOpenReason || ""],
    ["Direct job view", boolDebug(content.isDirectJobView || background.isDirectJobView)],
    ["Collection/search route", boolDebug(content.isCollectionOrSearchRoute || background.isCollectionOrSearchRoute)],
    ["Only footer candidates", boolDebug(content.onlyFooterCandidatesDetected || background.onlyFooterCandidatesDetected)],
    ["Zero-size candidates", content.zeroSizeCandidateCount || background.zeroSizeCandidateCount || 0],
    ["Initial candidates", content.initialCandidateCount || 0],
    ["Initial footer only", boolDebug(content.initialOnlyFooterCandidatesDetected)],
    ["Initial about text", boolDebug(content.initialDocumentContainsAboutJob)],
    ["Readiness wait", boolDebug(content.readinessWaitAttempted)],
    ["Readiness reason", content.readinessWaitReason || ""],
    ["Readiness elapsed", content.readinessWaitElapsedMs || 0],
    ["Readiness retries", content.readinessRetryCount || 0],
    ["Readiness resolved", boolDebug(content.readinessResolved)],
    ["Readiness resolved reason", content.readinessResolvedReason || ""],
    ["Post-wait about text", boolDebug(content.postWaitDocumentContainsAboutJob)],
    ["Post-wait candidates", content.postWaitCandidateCount || 0],
    ["Post-wait footer only", boolDebug(content.postWaitOnlyFooterCandidatesDetected)],
    ["Post-wait panel", boolDebug(content.postWaitActivePanelFound)],
    ["Post-wait about", boolDebug(content.postWaitAboutTheJobFound)],
    ["Post-wait classes", (content.postWaitCandidateClassifications || frontend.postWaitCandidateClassifications || []).join(", ")],
    ["Final after readiness", boolDebug(content.finalFailureAfterReadiness)],
    ["Auto scan state", content.finalAutoScanState || frontend.finalAutoScanState || ""],
    ["Fallback primary", content.fallbackPrimaryAction || frontend.fallbackPrimaryAction || ""],
    ["Fallback secondary", content.fallbackSecondaryAction || frontend.fallbackSecondaryAction || ""],
    ["Unavailable reason", content.jobDescriptionUnavailableReason || frontend.jobDescriptionUnavailableReason || ""],
    ["Clipboard paste", boolDebug(content.clipboardPasteAvailable || frontend.clipboardPasteAvailable)],
    ["Manual paste CTA", boolDebug(content.manualPasteCtaShown || frontend.manualPasteCtaShown)],
    ["Action required", content.actionRequiredCode || frontend.actionRequiredCode || background.actionRequiredCode || ""],
    ["User action", content.userActionLabel || frontend.userActionLabel || background.userActionLabel || ""],
    ["Active DOM id", content.activeJobIdFromDom || content.activeDomJobId || ""],
    ["Active ID mismatch", boolDebug(content.activeJobIdMismatch)],
    ["Candidates", content.candidateContainerCount || content.candidateCount || 0],
    ["Candidate lengths", (content.candidateTextLengths || []).join(", ")],
    ["Active panel", boolDebug(content.activePanelFound || content.selectedCandidateFound)],
    ["Active reason", content.activePanelReason || content.selectedCandidateReason || ""],
    ["Active chars", content.activePanelTextLength || content.selectedCandidateTextLength || 0],
    ["Active preview", content.activePanelPreview || content.selectedCandidatePreview || ""],
    ["Active panel path", content.activePanelDomPathPreview || ""],
    ["Title found", boolDebug(content.titleFound)],
    ["Title value", content.titleValue || ""],
    ["Title source", content.titleSource || ""],
    ["Company found", boolDebug(content.companyFound)],
    ["Company value", content.companyValue || ""],
    ["Company source", content.companySource || ""],
    ["Selected container", content.selectedCandidatePath || content.selectedContainerPath || ""],
    ["Candidate type", content.selectedCandidateType || ""],
    ["Candidate positive", (content.selectedCandidatePositiveReasons || frontend.selectedCandidatePositiveReasons || []).join(", ")],
    ["Candidate negative", (content.selectedCandidateNegativeReasons || frontend.selectedCandidateNegativeReasons || []).join(", ")],
    ["Candidate rejected", (content.selectedCandidateRejectionReasons || frontend.selectedCandidateRejectionReasons || []).join(", ")],
    ["Candidate tag", content.selectedCandidateTag || ""],
    ["Candidate classes", content.selectedCandidateClassName || ""],
    ["Candidate path preview", content.candidateDomPathPreview || ""],
    ["Candidate nearby heading", content.candidateNearbyHeading || ""],
    ["Candidate ancestors", (content.candidateAncestorLabels || []).join(" | ")],
    ["Candidate chars", content.selectedCandidateTextLength || 0],
    ["Candidate preview", content.selectedCandidatePreview || ""],
    ["Body source", content.descriptionSourceCategory || ""],
    ["Body selector", content.descriptionSourceSelector || ""],
    ["Body path", content.descriptionSourcePath || ""],
    ["Body raw chars", content.descriptionRawLength || 0],
    ["Body clean chars", content.descriptionCleanedLength || 0],
    ["Body score", content.descriptionPositiveScore || 0],
    ["Body positive", (content.descriptionPositiveReasons || []).join(", ")],
    ["Body rejected", (content.descriptionRejectionReasons || []).join(", ")],
    ["Body candidates", content.descriptionCandidateCount || 0],
    ["Body lengths", (content.descriptionCandidateTextLengths || []).join(", ")],
    ["Description found", boolDebug(content.descriptionFound)],
    ["Collapsed", boolDebug(content.collapsedDescriptionDetected || content.showMoreDetected)],
    ["Extractor chars", content.descriptionLength || 0],
    ["Frontend chars", frontend.jobDescriptionLength || frontend.descriptionLength || 0],
    ["Background chars", background.canonicalDescriptionLength || 0],
    ["Local cache", boolDebug(background.localCacheHit)],
    ["Backend call", boolDebug(background.backendCallAttempted)],
    ["Validation layer", background.finalValidationLayer || backend.finalValidationLayer || ""],
    ["Credit reached", boolDebug(background.creditReservationReached || backend.creditValidationReached)],
    ["Backend cache", boolDebug(background.backendCacheHit)],
    ["Retry bypass", boolDebug(background.cacheBypassRetried)],
    ["Backend debug", boolDebug(background.backendDebugReturned || backend.routeHit)],
    ["Backend chars", backend.jobDescriptionLength || 0],
    ["Model chars", model.finalJobDescriptionLength || 0],
    ["Latest result", latestDebugResult(stages)],
    ["Placeholder", boolDebug(content.placeholderDetected || frontend.placeholderDetected || background.placeholderDetected || backend.placeholderDetected || model.placeholderTextDetectedInModelInput)],
    ["Contamination", boolDebug(content.contaminationDetected || frontend.contaminationDetected || background.contaminationDetected || backend.contaminationDetected)]
  ];
  scannerDebugPanel.hidden = false;
  const debugJson = scannerDebugJson();
  scannerDebugPanel.innerHTML = `
    <div class="scanner-debug-heading">
      <h2>RoleSift scanner debug</h2>
      <div class="scanner-debug-actions">
        <button type="button" class="scanner-debug-copy" data-scanner-debug-action="copy-linkedin-snapshot">Copy LinkedIn extraction snapshot</button>
        <button type="button" class="scanner-debug-copy" data-scanner-debug-action="copy-json">Copy debug JSON</button>
      </div>
    </div>
    <div class="scanner-debug-grid">
      ${rows.map(([label, value]) => `
        <div class="scanner-debug-row">
          <span>${escapeHtml(label)}</span>
          <code>${escapeHtml(String(value ?? ""))}</code>
        </div>
      `).join("")}
    </div>
    <textarea class="scanner-debug-json" readonly aria-label="Scanner debug JSON">${escapeHtml(debugJson)}</textarea>
  `;
}

function scannerDebugJson() {
  try {
    return JSON.stringify(scannerDebugState || {}, null, 2);
  } catch {
    return "{}";
  }
}

function renderScannerDebugToggle() {
  if (!scannerDebugToggle) return;
  const enabled = isPopupScannerDebugEnabled();
  scannerDebugToggle.textContent = enabled ? "Scanner debug: on" : "Scanner debug: off";
  scannerDebugToggle.setAttribute("aria-pressed", enabled ? "true" : "false");
  scannerDebugToggle.classList.toggle("is-active", enabled);
}

function toggleScannerDebugMode() {
  const nextEnabled = !isPopupScannerDebugEnabled();
  try {
    if (nextEnabled) localStorage.setItem("rolesift_debug_scanner", "1");
    else localStorage.removeItem("rolesift_debug_scanner");
  } catch {
    // Debug mode is best-effort only.
  }
  if (nextEnabled) resetScannerDebugState();
  else {
    publishScannerDebugState();
    renderScannerDebugPanel();
  }
  renderScannerDebugToggle();
}

async function copyScannerDebugJson() {
  const json = scannerDebugJson();
  try {
    await navigator.clipboard?.writeText(json);
    recordScannerDebugStage("frontend", { debugJsonCopied: true });
  } catch {
    const textarea = scannerDebugPanel?.querySelector(".scanner-debug-json");
    try {
      textarea?.select?.();
      document.execCommand?.("copy");
      recordScannerDebugStage("frontend", { debugJsonCopied: true, debugJsonCopyFallback: true });
    } catch {
      recordScannerDebugStage("frontend", { debugJsonCopied: false });
    }
  }
  renderScannerDebugPanel();
}

async function copyLinkedInExtractionSnapshot() {
  let snapshot = null;
  try {
    const tab = await getActiveWebTab();
    if (!tab?.id) throw new Error("No active web tab found.");
    await ensureSafeCurrentJobScript(tab.id);
    const response = await promiseWithTimeout(
      chrome.tabs.sendMessage(tab.id, {
        type: SAFE_CURRENT_JOB_SNAPSHOT_MESSAGE,
        devDebug: true,
        build: scannerBuildMarker()
      }),
      3500,
      null
    );
    if (!response?.ok || !response.snapshot) {
      throw new Error(response?.error || "LinkedIn extraction snapshot was not available.");
    }
    snapshot = {
      ...response.snapshot,
      build: {
        ...(response.snapshot.build || {}),
        ...scannerBuildMarker()
      }
    };
    await navigator.clipboard?.writeText(JSON.stringify(snapshot, null, 2));
    recordScannerDebugStage("frontend", {
      linkedInSnapshotCopied: true,
      linkedInSnapshotCandidateCount: Number(snapshot.candidateContainers?.length || 0),
      linkedInSnapshotActivePanelFound: Boolean(snapshot.activePanelResolution?.activePanelFound)
    });
  } catch (error) {
    recordScannerDebugStage("frontend", {
      linkedInSnapshotCopied: false,
      linkedInSnapshotCopyError: error?.message || "Could not copy LinkedIn extraction snapshot."
    });
  }
  renderScannerDebugPanel();
}

function latestDebugResult(stages = {}) {
  const values = [
    stages.content?.finalFailureCode,
    stages.background?.returnedErrorCode,
    stages.backend?.validationResult,
    stages.frontend?.frontendValidationResult,
    stages.content?.confidence,
    scannerDebugState.lastEvent
  ].map((value) => cleanDebugValue(value, 80)).filter(Boolean);
  return values[0] || "";
}

function boolDebug(value) {
  if (value === true) return "true";
  if (value === false) return "false";
  return "";
}

function debugUrlSummary(value = "") {
  try {
    const parsed = new URL(String(value || ""));
    return `${parsed.hostname}${parsed.pathname}${parsed.search ? parsed.search.slice(0, 80) : ""}`;
  } catch {
    return cleanDebugValue(value, 180);
  }
}

function recordContentDebugReport(report = {}) {
  if (!report || typeof report !== "object") return;
  const extraction = report.extraction || {};
  recordScannerDebugStage("content", {
    contentScriptLoaded: Boolean(report.contentScriptLoaded),
    helperVersion: report.helperVersion || "",
    currentUrl: report.url || "",
    providerDetected: report.provider || "",
    currentJobId: report.currentJobId || "",
    routeType: report.routeType || "",
    directJobUrl: report.directJobUrl || "",
    directJobOpenRequired: Boolean(report.directJobOpenRequired),
    directJobOpenIsOptional: Boolean(report.directJobOpenIsOptional),
    directJobOpenReason: report.directJobOpenReason || "",
    isDirectJobView: Boolean(report.isDirectJobView),
    isCollectionOrSearchRoute: Boolean(report.isCollectionOrSearchRoute),
    directJobLayoutMode: report.directJobLayoutMode || "",
    activeContainerType: report.activeContainerType || "",
    rightColumnRequired: Boolean(report.rightColumnRequired),
    rightColumnSkippedReason: report.rightColumnSkippedReason || "",
    aboutTheJobSearchScope: report.aboutTheJobSearchScope || "",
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
	    initialCandidateCount: Number(report.initialCandidateCount || 0),
	    initialOnlyFooterCandidatesDetected: Boolean(report.initialOnlyFooterCandidatesDetected),
	    initialDocumentContainsAboutJob: Boolean(report.initialDocumentContainsAboutJob),
	    readinessWaitAttempted: Boolean(report.readinessWaitAttempted),
	    readinessWaitReason: report.readinessWaitReason || "",
	    readinessWaitMaxMs: Number(report.readinessWaitMaxMs || 0),
	    readinessWaitElapsedMs: Number(report.readinessWaitElapsedMs || 0),
	    readinessRetryCount: Number(report.readinessRetryCount || 0),
	    readinessResolved: Boolean(report.readinessResolved),
	    readinessResolvedReason: report.readinessResolvedReason || "",
	    postWaitDocumentContainsAboutJob: Boolean(report.postWaitDocumentContainsAboutJob),
	    postWaitCandidateCount: Number(report.postWaitCandidateCount || 0),
    postWaitOnlyFooterCandidatesDetected: Boolean(report.postWaitOnlyFooterCandidatesDetected),
    postWaitActivePanelFound: Boolean(report.postWaitActivePanelFound),
    postWaitAboutTheJobFound: Boolean(report.postWaitAboutTheJobFound),
    postWaitCandidateClassifications: report.postWaitCandidateClassifications || [],
    finalFailureAfterReadiness: Boolean(report.finalFailureAfterReadiness),
    finalAutoScanState: report.finalAutoScanState || "",
    fallbackPrimaryAction: report.fallbackPrimaryAction || "",
    fallbackSecondaryAction: report.fallbackSecondaryAction || "",
    jobDescriptionUnavailableReason: report.jobDescriptionUnavailableReason || "",
    clipboardPasteAvailable: Boolean(report.clipboardPasteAvailable),
    manualPasteCtaShown: Boolean(report.manualPasteCtaShown),
    actionRequiredCode: report.actionRequiredCode || "",
    userActionLabel: report.userActionLabel || "",
    activeDomJobId: report.activeDomJobId || "",
    documentReadyState: report.documentReadyState || "",
    documentContainsAboutJob: Boolean(report.aboutJobFound || report.documentContainsAboutJob),
    documentContainsJobDescription: Boolean(report.documentContainsJobDescription),
    extractorFunctionCalled: Boolean(report.extractorFunctionCalled ?? true),
    candidateContainerCount: Number(report.candidateCount || 0),
    candidateTextLengths: report.candidateTextLengths || [],
    activePanelFound: Boolean(report.activePanelFound || report.selectedContainerFound),
    activePanelReason: report.activePanelReason || report.selectedContainerReason || "",
    activePanelTextLength: Number(report.activePanelTextLength || report.selectedCandidate?.textLength || 0),
    activePanelPreview: report.activePanelPreview || report.selectedCandidate?.preview || "",
    rejectedCandidateCount: Number(report.rejectedCandidateCount || 0),
    topRejectedCandidateReasons: report.topRejectedCandidateReasons || [],
    topRejectedCandidatePreview: report.topRejectedCandidatePreview || "",
    selectedCandidateFound: Boolean(report.selectedContainerFound),
    selectedCandidatePath: report.selectedCandidatePath || report.selectedContainerPath || "",
    selectedCandidateReason: report.selectedContainerReason || "",
    selectedCandidateType: report.selectedCandidateType || "",
    selectedCandidateTag: report.selectedCandidate?.tag || "",
    selectedCandidateClassName: report.selectedCandidate?.className || "",
    selectedCandidateTextLength: Number(report.selectedCandidate?.textLength || 0),
    selectedCandidatePreview: report.selectedCandidate?.preview || "",
    titleFound: Boolean(extraction.title),
    titleValue: extraction.title || "",
    titleSource: extraction.title ? "active-panel-header" : "",
    companyFound: Boolean(extraction.company),
    companyValue: extraction.company || "",
    companySource: extraction.company ? "active-panel-header" : "",
    locationFound: Boolean(extraction.location),
    descriptionLength: Number(extraction.descriptionLength || 0),
    descriptionPreview: extraction.descriptionPreview ? "[redacted]" : "",
    descriptionSourceSelector: extraction.descriptionSourceSelector || "",
    descriptionSourcePath: extraction.descriptionSourcePath || "",
    descriptionSourceCategory: extraction.descriptionSourceCategory || "",
    descriptionRawLength: Number(extraction.descriptionRawLength || 0),
    descriptionCleanedLength: Number(extraction.descriptionCleanedLength || 0),
    descriptionPositiveScore: Number(extraction.descriptionPositiveScore || 0),
    descriptionPositiveReasons: extraction.descriptionPositiveReasons || [],
    descriptionRejectionReasons: extraction.descriptionRejectionReasons || [],
    descriptionCandidateCount: Number(extraction.descriptionCandidateCount || 0),
    descriptionCandidateTextLengths: extraction.descriptionCandidateTextLengths || [],
    descriptionFound: Boolean(extraction.descriptionFound || Number(extraction.descriptionLength || 0) >= 120),
    activeColumnFound: Boolean(report.activeColumnFound || extraction.activeColumnFound || report.activePanelFound),
    activeColumnReason: report.activeColumnReason || report.activePanelReason || extraction.activeColumnReason || "",
    activeColumnDomPathPreview: report.activeColumnDomPathPreview || report.activePanelDomPathPreview || extraction.activeColumnDomPathPreview || "",
    activeColumnTextLength: Number(report.activeColumnTextLength || report.activePanelTextLength || extraction.activeColumnTextLength || 0),
    extractionMode: report.extractionMode || extraction.extractionMode || "",
    aboutAnchorSearchAttempted: Boolean(report.aboutAnchorSearchAttempted || extraction.aboutAnchorSearchAttempted),
    aboutTheJobFound: Boolean(report.aboutTheJobFound || extraction.aboutTheJobFound),
    aboutTheJobAnchorPath: report.aboutTheJobAnchorPath || extraction.aboutTheJobAnchorPath || "",
    aboutTheJobAnchorPreview: report.aboutTheJobAnchorPreview || extraction.aboutTheJobAnchorPreview || "",
    aboutTheJobAnchorBoundingBox: report.aboutTheJobAnchorBoundingBox || extraction.aboutTheJobAnchorBoundingBox || null,
    aboutTheJobAnchorVisibility: report.aboutTheJobAnchorVisibility || extraction.aboutTheJobAnchorVisibility || "",
    aboutAnchorOnlyNodeTextLength: Number(report.aboutAnchorOnlyNodeTextLength || extraction.aboutAnchorOnlyNodeTextLength || 0),
    aboutTheJobSelectedParentPath: report.aboutTheJobSelectedParentPath || extraction.aboutTheJobSelectedParentPath || "",
    aboutTheJobSelectedParentTextLength: Number(report.aboutTheJobSelectedParentTextLength || extraction.aboutTheJobSelectedParentTextLength || 0),
    aboutTheJobParentCandidates: report.aboutTheJobParentCandidates || extraction.aboutTheJobParentCandidates || [],
    aboutTheJobContainerPath: report.aboutTheJobContainerPath || extraction.aboutTheJobContainerPath || "",
    aboutTheJobContainerTag: report.aboutTheJobContainerTag || extraction.aboutTheJobContainerTag || "",
    aboutTheJobContainerTextLength: Number(report.aboutTheJobContainerTextLength || extraction.aboutTheJobContainerTextLength || 0),
    extractedAboutJobLength: Number(report.extractedAboutJobLength || extraction.extractedAboutJobLength || 0),
    extractedAboutJobPreview: report.extractedAboutJobPreview || extraction.extractedAboutJobPreview || "",
    aboutJobStopBoundary: report.aboutJobStopBoundary || extraction.aboutJobStopBoundary || "",
    titleSource: report.titleSource || extraction.titleSource || "",
    companySource: report.companySource || extraction.companySource || "",
    collapsedDescriptionDetected: Boolean(extraction.showMoreDetected),
    showMoreDetected: Boolean(extraction.showMoreDetected),
    primaryExtractorStatus: extraction.primaryExtractorStatus || "",
    primaryExtractorRejectionReason: extraction.primaryExtractorRejectionReason || "",
    fallbackExtractorStatus: extraction.fallbackExtractorStatus || "",
    fallbackExtractorUsed: Boolean(extraction.fallbackExtractorUsed),
    fallbackSourceType: extraction.fallbackSourceType || "",
    fallbackTextLength: Number(extraction.fallbackTextLength || 0),
    fallbackPreview: extraction.fallbackPreview || "",
    fallbackPositiveReasons: extraction.fallbackPositiveReasons || [],
    fallbackNegativeReasons: extraction.fallbackNegativeReasons || [],
    fallbackContaminationReasons: extraction.fallbackContaminationReasons || [],
    fallbackConfidenceScore: Number(extraction.fallbackConfidenceScore || 0),
    selectedExtractionPath: extraction.selectedExtractionPath || "",
    confidence: extraction.confidence || "",
    warnings: report.warnings || extraction.warnings || [],
    rejectionReasons: extraction.rejectionReasons || [],
    contaminationReasons: extraction.contaminationReasons || [],
    contaminationDetected: Boolean((extraction.contaminationReasons || []).length),
    frontendContaminationDetected: Boolean((extraction.contaminationReasons || []).length),
    frontendContaminationScore: Number(extraction.contaminationScore || 0),
    frontendContaminationReasons: extraction.contaminationReasons || [],
    finalFailureLayer: report.finalFailureLayer || "",
    finalFailureCode: report.finalFailureCode || "",
    finalFailureReason: report.finalFailureReason || "",
    contentExtractorStatus: report.finalFailureCode ? "blocked" : "accepted"
  });
}

function recordContentDebugFromBlockedExtraction(extracted = {}, targetUrl = "", message = "") {
  const readiness = extracted?.readiness || {};
  recordScannerDebugStage("content", {
    contentScriptLoaded: String(extracted?.code || "") !== "ACTIVE_TAB_ACCESS_FAILED",
    helperVersion: extracted?.helperVersion || readiness.helperVersion || "",
    currentUrl: readiness.sourceUrl || targetUrl || "",
    providerDetected: readiness.provider || readiness.sourceDomain || "",
    extractorFunctionCalled: Boolean(extracted),
    titleFound: Boolean(readiness.title || readiness.jobTitle),
    titleValue: readiness.title || readiness.jobTitle || "",
    titleSource: readiness.titleSource || "",
    companyFound: Boolean(readiness.company || readiness.companyName),
    companyValue: readiness.company || readiness.companyName || "",
    companySource: readiness.companySource || "",
    locationFound: Boolean(readiness.location),
    descriptionLength: Number(readiness.descriptionLength || 0),
    descriptionPreview: readiness.descriptionPreview ? "[redacted]" : "",
    routeType: readiness.routeType || "",
    currentJobIdFromUrl: readiness.currentJobIdFromUrl || "",
    directJobUrl: readiness.directJobUrl || extracted?.directJobUrl || "",
    directJobOpenRequired: Boolean(readiness.directJobOpenRequired || extracted?.directJobOpenRequired),
    directJobOpenIsOptional: Boolean(readiness.directJobOpenIsOptional || extracted?.directJobOpenIsOptional),
    directJobOpenReason: readiness.directJobOpenReason || extracted?.directJobOpenReason || "",
    isDirectJobView: Boolean(readiness.isDirectJobView),
    isCollectionOrSearchRoute: Boolean(readiness.isCollectionOrSearchRoute),
    directJobLayoutMode: readiness.directJobLayoutMode || "",
    activeContainerType: readiness.activeContainerType || "",
    rightColumnRequired: Boolean(readiness.rightColumnRequired),
    rightColumnSkippedReason: readiness.rightColumnSkippedReason || "",
    aboutTheJobSearchScope: readiness.aboutTheJobSearchScope || "",
	    onlyFooterCandidatesDetected: Boolean(readiness.onlyFooterCandidatesDetected),
	    zeroSizeCandidateCount: Number(readiness.zeroSizeCandidateCount || 0),
	    initialCandidateCount: Number(readiness.initialCandidateCount || extracted?.initialCandidateCount || 0),
	    initialOnlyFooterCandidatesDetected: Boolean(readiness.initialOnlyFooterCandidatesDetected || extracted?.initialOnlyFooterCandidatesDetected),
	    initialDocumentContainsAboutJob: Boolean(readiness.initialDocumentContainsAboutJob || extracted?.initialDocumentContainsAboutJob),
	    readinessWaitAttempted: Boolean(readiness.readinessWaitAttempted || extracted?.readinessWaitAttempted),
	    readinessWaitReason: readiness.readinessWaitReason || extracted?.readinessWaitReason || "",
	    readinessWaitMaxMs: Number(readiness.readinessWaitMaxMs || extracted?.readinessWaitMaxMs || 0),
	    readinessWaitElapsedMs: Number(readiness.readinessWaitElapsedMs || extracted?.readinessWaitElapsedMs || 0),
	    readinessRetryCount: Number(readiness.readinessRetryCount || extracted?.readinessRetryCount || 0),
	    readinessResolved: Boolean(readiness.readinessResolved || extracted?.readinessResolved),
	    readinessResolvedReason: readiness.readinessResolvedReason || extracted?.readinessResolvedReason || "",
	    postWaitDocumentContainsAboutJob: Boolean(readiness.postWaitDocumentContainsAboutJob || extracted?.postWaitDocumentContainsAboutJob),
    postWaitCandidateCount: Number(readiness.postWaitCandidateCount || extracted?.postWaitCandidateCount || 0),
    postWaitOnlyFooterCandidatesDetected: Boolean(readiness.postWaitOnlyFooterCandidatesDetected || extracted?.postWaitOnlyFooterCandidatesDetected),
    postWaitActivePanelFound: Boolean(readiness.postWaitActivePanelFound || extracted?.postWaitActivePanelFound),
    postWaitAboutTheJobFound: Boolean(readiness.postWaitAboutTheJobFound || extracted?.postWaitAboutTheJobFound),
    postWaitCandidateClassifications: readiness.postWaitCandidateClassifications || extracted?.postWaitCandidateClassifications || [],
    permissionModel: readiness.permissionModel || extracted?.permissionModel || "activeTab",
    permissionMode: readiness.permissionMode || extracted?.permissionMode || "activeTab",
    scanUserInitiated: readiness.scanUserInitiated !== undefined ? Boolean(readiness.scanUserInitiated) : true,
    activeTabAvailable: readiness.activeTabAvailable !== undefined ? Boolean(readiness.activeTabAvailable) : Boolean(extracted?.activeTabAvailable),
    activeTabInjectionAttempted: Boolean(readiness.activeTabInjectionAttempted || extracted?.activeTabInjectionAttempted),
    activeTabInjectionSucceeded: Boolean(readiness.activeTabInjectionSucceeded || extracted?.activeTabInjectionSucceeded),
    runtimeInjectionAttempted: Boolean(readiness.runtimeInjectionAttempted || extracted?.runtimeInjectionAttempted),
    runtimeInjectionSucceeded: Boolean(readiness.runtimeInjectionSucceeded || extracted?.runtimeInjectionSucceeded),
    allFramesInjectionAttempted: Boolean(readiness.allFramesInjectionAttempted || extracted?.allFramesInjectionAttempted),
    frameResultCount: Number(readiness.frameResultCount || extracted?.frameResultCount || readiness.frameResponseCount || extracted?.frameResponseCount || 0),
    pageAccessGranted: Boolean(readiness.pageAccessGranted || extracted?.pageAccessGranted),
    injectionMode: readiness.injectionMode || extracted?.injectionMode || "runtime_scripting",
    injectionErrorCode: readiness.injectionErrorCode || extracted?.injectionErrorCode || "",
    injectionErrorMessage: readiness.injectionErrorMessage || extracted?.injectionErrorMessage || "",
    permissionOrInjectionError: readiness.permissionOrInjectionError || extracted?.permissionOrInjectionError || "",
    optionalHostPermissionRequired: Boolean(readiness.optionalHostPermissionRequired || extracted?.optionalHostPermissionRequired),
    optionalHostPermissionPattern: readiness.optionalHostPermissionPattern || extracted?.optionalHostPermissionPattern || "",
    optionalHostPermissionRequested: Boolean(readiness.optionalHostPermissionRequested || extracted?.optionalHostPermissionRequested),
    optionalHostPermissionGranted: Boolean(readiness.optionalHostPermissionGranted || extracted?.optionalHostPermissionGranted),
    injectionRetriedAfterPermission: Boolean(readiness.injectionRetriedAfterPermission || extracted?.injectionRetriedAfterPermission),
    manualPasteFallbackShown: Boolean(readiness.manualPasteFallbackShown || extracted?.manualPasteFallbackShown || readiness.manualPasteCtaShown || extracted?.manualPasteCtaShown),
    scanHistorySaveAttempted: false,
    scanHistorySaveSucceeded: false,
    frameAwareExtractionAttempted: Boolean(readiness.frameAwareExtractionAttempted || extracted?.frameAwareExtractionAttempted),
    allFramesInjectionEnabled: Boolean(readiness.allFramesInjectionEnabled || extracted?.allFramesInjectionEnabled),
    frameResponsesReceived: Boolean(readiness.frameResponsesReceived || extracted?.frameResponsesReceived),
    frameResponseCount: Number(readiness.frameResponseCount || extracted?.frameResponseCount || 0),
    topFrameContainsAboutJob: Boolean(readiness.topFrameContainsAboutJob || extracted?.topFrameContainsAboutJob),
    childFrameContainsAboutJob: Boolean(readiness.childFrameContainsAboutJob || extracted?.childFrameContainsAboutJob),
    iframeProbeDetected: Boolean(readiness.iframeProbeDetected || extracted?.iframeProbeDetected),
    iframeProbeCount: Number(readiness.iframeProbeCount || extracted?.iframeProbeCount || 0),
    selectedFrameId: readiness.selectedFrameId || extracted?.selectedFrameId || "",
    selectedFrameUrl: readiness.selectedFrameUrl || extracted?.selectedFrameUrl || "",
    selectedFrameReason: readiness.selectedFrameReason || extracted?.selectedFrameReason || "",
    frameAggregationStatus: readiness.frameAggregationStatus || extracted?.frameAggregationStatus || "",
    frameAggregationRejectionReasons: readiness.frameAggregationRejectionReasons || extracted?.frameAggregationRejectionReasons || [],
    selectedCardExtractionAttempted: Boolean(readiness.selectedCardExtractionAttempted || extracted?.selectedCardExtractionAttempted),
    selectedCardTitle: readiness.selectedCardTitle || extracted?.selectedCardTitle || "",
    selectedCardCompany: readiness.selectedCardCompany || extracted?.selectedCardCompany || "",
    selectedCardLocation: readiness.selectedCardLocation || extracted?.selectedCardLocation || "",
    selectedCardJobId: readiness.selectedCardJobId || extracted?.selectedCardJobId || "",
    selectedCardCurrentJobIdMismatch: Boolean(readiness.selectedCardCurrentJobIdMismatch || extracted?.selectedCardCurrentJobIdMismatch),
    finalMergedTitle: readiness.finalMergedTitle || extracted?.finalMergedTitle || "",
    finalMergedCompany: readiness.finalMergedCompany || extracted?.finalMergedCompany || "",
    finalMergedLocation: readiness.finalMergedLocation || extracted?.finalMergedLocation || "",
    finalMergedDescriptionLength: Number(readiness.finalMergedDescriptionLength || extracted?.finalMergedDescriptionLength || 0),
    backendScanAttempted: Boolean(readiness.backendScanAttempted || extracted?.backendScanAttempted),
    backendResolveAttempted: Boolean(readiness.backendResolveAttempted || extracted?.backendResolveAttempted),
    recoveryUiShown: Boolean(readiness.recoveryUiShown || extracted?.recoveryUiShown),
    finalFailureAfterReadiness: Boolean(readiness.finalFailureAfterReadiness || extracted?.finalFailureAfterReadiness),
    finalAutoScanState: readiness.finalAutoScanState || extracted?.finalAutoScanState || "",
    fallbackPrimaryAction: readiness.fallbackPrimaryAction || extracted?.fallbackPrimaryAction || "",
    fallbackSecondaryAction: readiness.fallbackSecondaryAction || extracted?.fallbackSecondaryAction || "",
    jobDescriptionUnavailableReason: readiness.jobDescriptionUnavailableReason || extracted?.jobDescriptionUnavailableReason || "",
    clipboardPasteAvailable: clipboardPasteAvailable(),
    manualPasteCtaShown: Boolean(readiness.manualPasteCtaShown || extracted?.manualPasteCtaShown),
    actionRequiredCode: readiness.actionRequiredCode || extracted?.actionRequiredCode || "",
    userActionLabel: readiness.userActionLabel || extracted?.userActionLabel || "",
    activeColumnFound: Boolean(readiness.activeColumnFound),
    activeColumnReason: readiness.activeColumnReason || "",
    activeColumnDomPathPreview: readiness.activeColumnDomPathPreview || "",
    activeColumnTextLength: Number(readiness.activeColumnTextLength || 0),
    extractionMode: readiness.extractionMode || "",
    aboutAnchorSearchAttempted: Boolean(readiness.aboutAnchorSearchAttempted),
    aboutTheJobFound: Boolean(readiness.aboutTheJobFound),
    aboutTheJobAnchorPath: readiness.aboutTheJobAnchorPath || "",
    aboutTheJobAnchorPreview: readiness.aboutTheJobAnchorPreview || "",
    aboutTheJobAnchorBoundingBox: readiness.aboutTheJobAnchorBoundingBox || null,
    aboutTheJobAnchorVisibility: readiness.aboutTheJobAnchorVisibility || "",
    aboutAnchorOnlyNodeTextLength: Number(readiness.aboutAnchorOnlyNodeTextLength || 0),
    aboutTheJobSelectedParentPath: readiness.aboutTheJobSelectedParentPath || "",
    aboutTheJobSelectedParentTextLength: Number(readiness.aboutTheJobSelectedParentTextLength || 0),
    aboutTheJobParentCandidates: readiness.aboutTheJobParentCandidates || [],
    aboutTheJobContainerPath: readiness.aboutTheJobContainerPath || "",
    aboutTheJobContainerTag: readiness.aboutTheJobContainerTag || "",
    aboutTheJobContainerTextLength: Number(readiness.aboutTheJobContainerTextLength || 0),
    extractedAboutJobLength: Number(readiness.extractedAboutJobLength || 0),
    extractedAboutJobPreview: readiness.extractedAboutJobPreview || "",
    aboutJobStopBoundary: readiness.aboutJobStopBoundary || "",
    rejectedCandidateCount: Number(readiness.rejectedCandidateCount || 0),
    topRejectedCandidateReasons: readiness.topRejectedCandidateReasons || [],
    topRejectedCandidatePreview: readiness.topRejectedCandidatePreview || "",
    confidence: readiness.confidence || "",
    rejectionReasons: readiness.confidenceReasons || [],
    contaminationReasons: readiness.warnings || [],
    frontendContaminationDetected: Boolean((readiness.warnings || []).length),
    frontendContaminationReasons: readiness.warnings || [],
    primaryExtractorStatus: readiness.primaryExtractorStatus || "",
    primaryExtractorRejectionReason: readiness.primaryExtractorRejectionReason || "",
    fallbackExtractorStatus: readiness.fallbackExtractorStatus || "",
    fallbackExtractorUsed: Boolean(readiness.fallbackExtractorUsed),
    fallbackSourceType: readiness.fallbackSourceType || "",
    fallbackTextLength: Number(readiness.fallbackTextLength || 0),
    fallbackPreview: readiness.fallbackPreview || "",
    fallbackPositiveReasons: readiness.fallbackPositiveReasons || [],
    fallbackNegativeReasons: readiness.fallbackNegativeReasons || [],
    fallbackContaminationReasons: readiness.fallbackContaminationReasons || [],
    selectedExtractionPath: readiness.selectedExtractionPath || "rejected",
    finalFailureLayer: "content",
    finalFailureCode: extracted?.code || "",
    finalFailureReason: message || extracted?.error || "",
    contentExtractorStatus: "blocked"
  });
}

function isAcceptedLinkedInAboutJobPath(path = "") {
  return LINKEDIN_ABOUT_JOB_SELECTED_PATHS.has(RoleSiftShared.cleanText(path).toLowerCase());
}

function linkedInUnavailableMessageForExtraction(extracted = {}, fallback = "") {
  const readiness = extracted?.readiness || {};
  const reasons = [
    extracted?.jobDescriptionUnavailableReason,
    readiness.jobDescriptionUnavailableReason,
    readiness.finalValidationReason,
    readiness.primaryExtractorRejectionReason,
    ...(readiness.frameAggregationRejectionReasons || []),
    ...(readiness.postWaitCandidateClassifications || []),
    ...(readiness.warnings || []),
    ...(readiness.topRejectedCandidateReasons || [])
  ].filter(Boolean).join(" ");
  if (readiness.iframeProbeDetected || extracted?.iframeProbeDetected) return LINKEDIN_JOB_DESCRIPTION_FRAME_ACCESS_MESSAGE;
  if (/company_promo|employer|company-profile|employee-count|alumni|followers/i.test(reasons)) {
    return LINKEDIN_JOB_DESCRIPTION_COMPANY_PROMO_MESSAGE;
  }
  const raw = RoleSiftShared.cleanText(fallback || extracted?.message || extracted?.error || "");
  if (raw && !/LinkedIn has not made the job description available/i.test(raw)) return raw;
  return LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE;
}

function linkedInRecoveryIdentityText(extracted = {}) {
  const readiness = extracted?.readiness || {};
  const title = RoleSiftShared.cleanText(readiness.selectedCardTitle || readiness.finalMergedTitle || "");
  const company = RoleSiftShared.cleanText(readiness.selectedCardCompany || readiness.finalMergedCompany || "");
  const location = RoleSiftShared.cleanText(readiness.selectedCardLocation || readiness.finalMergedLocation || "");
  if (!title && !company && !location) return "";
  const role = [title, company ? `at ${company}` : "", location].filter(Boolean).join(", ").replace(", at ", " at ");
  return `RoleSift can see the selected role, but could not access the full LinkedIn job description. I found this role: ${role}.`;
}

function detectLinkedInFrontendContamination(description = "", job = {}) {
  const source = `${job.sourceUrl || job.applicationUrl || ""} ${job.sourceDomain || ""}`;
  const sourceMode = RoleSiftShared.cleanText(job.sourceMode || job.source_mode || "").toLowerCase();
  if (!/linkedin\.com/i.test(source) || sourceMode !== RoleSiftDomainPolicy.SOURCE_MODES.userInitiatedExpandedCurrentJobScan) {
    return { detected: false, score: 0, reasons: [] };
  }
  const text = RoleSiftShared.cleanText(description || "");
  const firstText = text.slice(0, 600);
  const openingText = firstText.slice(0, 360);
  const title = RoleSiftShared.cleanText(job.title || job.jobTitle || "");
  const company = RoleSiftShared.cleanText(job.company || job.companyName || "");
  const weakIdentity = !title || !company || /^unknown (?:role|company)$/i.test(title) || /^unknown (?:role|company)$/i.test(company);
  const reasons = [];
  let score = 0;
  const roleSignals = linkedInFrontendRoleSpecSignalCount(firstText);
  const roleSpecSignalScore = Math.max(Number(job.roleSpecSignalScore || 0), linkedInFrontendRoleSpecSignalScore(text));
  if (/(?:^|[^\p{L}\p{N}])\d[\d,]*(?:\+| plus)?\s*employees\b/iu.test(firstText) || /\bemployees\s*[·•]/i.test(firstText)) {
    score += 4;
    reasons.push("employee-count-near-start");
  }
  if (/\bcompany\s+alumni(?:\s+work\s+here)?/i.test(firstText) || /\balumni\s+work\s+here/i.test(firstText)) {
    score += 4;
    reasons.push("company-alumni-marker");
  }
  if (/\bcompany\b/i.test(firstText) && /\b(?:employees|followers|alumni)\b/i.test(firstText)) {
    score += 2;
    reasons.push("company-profile-metadata-near-start");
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
  if (weakIdentity && cultureOpeningHits > 0 && roleSpecSignalScore < 4) {
    score += 2;
    reasons.push("weak-job-signals-company-culture");
  }
  if (weakIdentity && employerOverviewHits > 0 && roleSpecSignalScore < 4) {
    score += 2;
    reasons.push("weak-job-signals-employer-overview");
  }
  if (job.selectedExtractionPath === "safe_legacy_fallback" || job.fallbackExtractorUsed === true || job.broadDomFallbackUsed === true) {
    score += 5;
    reasons.push("legacy-fallback-disabled");
  }
  if (!isAcceptedLinkedInAboutJobPath(job.selectedExtractionPath) || job.aboutTheJobFound !== true) {
    score += 5;
    reasons.push("linkedin-about-job-anchor-missing");
  }
  if (weakIdentity && job.selectedExtractionPath === "safe_legacy_fallback" && roleSpecSignalScore < 4) {
    score += 4;
    reasons.push("weak-role-spec-safe-legacy-fallback");
  }
  const failedAcceptanceGates = Array.isArray(job.failedAcceptanceGates) ? job.failedAcceptanceGates : [];
  if (
    weakIdentity &&
    job.selectedExtractionPath === "safe_legacy_fallback" &&
    failedAcceptanceGates.some((gate) => /roleSpecSignalScore|structuralJobBodyScore|employerOverviewScore|moduleClassification/i.test(String(gate)))
  ) {
    score += 4;
    reasons.push("failed-positive-proof-acceptance-gates");
  }
  if (
    weakIdentity &&
    job.selectedExtractionPath === "safe_legacy_fallback" &&
    /^(?:employer_overview|company_insights|recommended_jobs)$/i.test(String(job.moduleClassification || ""))
  ) {
    score += 4;
    reasons.push(`module-classification-${job.moduleClassification}`);
  }
  if (/\b(?:recommended jobs|similar jobs|people also viewed|jobs you may be interested in|top job picks for you)\b/i.test(text)) {
    score += 5;
    reasons.push("recommended-or-similar-jobs-marker");
  }
  if (roleSignals >= 2 && !weakIdentity) score = Math.max(0, score - 4);
  if (roleSignals >= 3) score = Math.max(0, score - 2);
  const threshold = weakIdentity ? 4 : 7;
  return {
    detected: score >= threshold,
    score,
    reasons: [...new Set(reasons)],
    weakJobSignalsDetected: weakIdentity && roleSpecSignalScore < 4,
    weakJobSignalReasons: weakIdentity && roleSpecSignalScore < 4 ? ["unknown-title-company", "weak-role-spec-signals"] : [],
    employerOverviewDetected: employerOverviewHits > 0,
    employerOverviewReasons: employerOverviewHits > 0 ? ["employer-overview-not-job-description"] : [],
    roleSpecSignalCount: roleSignals,
    roleSpecSignalScore,
    roleSpecSignals: linkedInFrontendRoleSpecSignals(firstText)
  };
}

function linkedInFrontendRoleSpecSignalCount(text = "") {
  return linkedInFrontendRoleSpecSignals(text).length;
}

function linkedInFrontendRoleSpecSignalScore(text = "") {
  return linkedInFrontendRoleSpecSignalDetails(text).reduce((sum, signal) => sum + signal.weight, 0);
}

function linkedInFrontendRoleSpecSignals(text = "") {
  return linkedInFrontendRoleSpecSignalDetails(text).map((signal) => signal.label);
}

function linkedInFrontendRoleSpecSignalDetails(text = "") {
  const cleanValue = RoleSiftShared.cleanText(text || "");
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
    { label: "skills", weight: 1.5, pattern: /\bskills?\b/i },
    { label: "experience", weight: 1.5, pattern: /\bexperience\b/i },
    { label: "candidate-profile", weight: 1.5, pattern: /\bcandidate profile\b|\bmust have\b|\bnice to have\b/i },
    { label: "employment-type", weight: 1, pattern: /\bemployment type\b|\bfull-time\b|\bpart-time\b/i },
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

function scannerDebugEnvelope() {
  return {
    enabled: isPopupScannerDebugEnabled(),
    build: scannerBuildMarker(),
    requestedAt: new Date().toISOString()
  };
}

function recordResponseScannerDebug(response = {}) {
  if (!isPopupScannerDebugEnabled()) return;
  const meta = response?.result?.roleSiftMeta || response?.result?.["role" + "CheckMeta"] || {};
  const scannerDebug = response?.scannerDebug || meta.scannerDebug || null;
  if (scannerDebug?.background) recordScannerDebugStage("background", scannerDebug.background);
  if (scannerDebug?.backend) recordScannerDebugStage("backend", scannerDebug.backend);
  if (scannerDebug?.model) recordScannerDebugStage("model", scannerDebug.model);
  if (scannerDebug?.persistence) recordScannerDebugStage("persistence", scannerDebug.persistence);
  if (!scannerDebug) {
    recordScannerDebugStage("background", {
      backendCallAttempted: Boolean(response?.backendScan),
      backendCacheHit: Boolean(response?.backendScan && response?.cached),
      backendDebugReturned: false,
      cost: Number(response?.cost || 0),
      returnedErrorCode: response?.code || "",
      backgroundValidationResult: response?.ok ? "accepted" : response?.code || ""
    });
  }
}

function bindPopupControls() {
  document.getElementById("optionsButton").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });
  connectionSettingsButton?.addEventListener("click", () => {
    if (isInviteAccessBlocked()) {
      openInviteAccessPage();
      return;
    }
    chrome.runtime.openOptionsPage();
  });

  openPanelButton?.addEventListener("click", () => {
    sendToActiveTab({ type: "OPEN_PANEL" });
  });

  scanButton.addEventListener("click", () => startSelectedScan());
  privacyNoticeButton?.addEventListener("click", () => {
    chrome.tabs.create({ url: `${appBaseUrl()}/site/privacy-policy.html` });
  });
  backToLinkedInListButton?.addEventListener("click", () => {
    const url = currentTabContext?.backToListUrl || pendingBackToLinkedInListUrl || "";
    backToLinkedInJobList(url).catch((error) => {
      statusEl.textContent = error?.message || "Could not return to the LinkedIn job list.";
    });
  });
  manualFallbackToggle?.addEventListener("click", () => {
    if (manualFallbackActive) {
      manualFallbackActive = false;
      statusEl.textContent = "";
      renderPopupState();
      return;
    }
    openManualScanFallback();
  });
  scannerDebugToggle?.addEventListener("click", toggleScannerDebugMode);
  scannerDebugPanel?.addEventListener("click", (event) => {
    const action = event.target.closest("[data-scanner-debug-action]")?.dataset?.scannerDebugAction || "";
    if (action === "copy-json") copyScannerDebugJson();
    if (action === "copy-linkedin-snapshot") copyLinkedInExtractionSnapshot();
  });
  emptyManualScanButton?.addEventListener("click", openManualScanFallback);
  loginButton.addEventListener("click", openLoginPage);
  logoutButton?.addEventListener("click", logoutFromPopup);
  document.querySelectorAll("#pricingButton, #signedOutPricingButton, #connectionPricingButton").forEach((button) => {
    button.addEventListener("click", openPricingPage);
  });
  document.querySelectorAll("#dashboardButton, #signedOutDashboardButton, #connectionDashboardButton, #emptyDashboardButton").forEach((button) => {
    button.addEventListener("click", openDashboardPage);
  });
  document.querySelectorAll("#profileDashboardButton").forEach((button) => {
    button.addEventListener("click", openDashboardPage);
  });
  document.querySelectorAll("#editProfileButton, #emptyProfileButton").forEach((button) => {
    button.addEventListener("click", openProfilePage);
  });
  document.getElementById("finishProfileButton")?.addEventListener("click", openProfilePage);
  document.getElementById("refreshProfileButton")?.addEventListener("click", () => {
    statusEl.textContent = "Refreshing profile status…";
    refreshAccountStatus().then(() => renderPopupState()).catch(() => {
      statusEl.textContent = "Could not refresh profile status. Try again.";
    });
  });

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", () => selectScanType(button.dataset.scan));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      const choices = Array.from(document.querySelectorAll("[data-scan]")).filter((choice) => !choice.disabled);
      if (!choices.length) return;
      event.preventDefault();
      const currentIndex = Math.max(0, choices.indexOf(button));
      const nextIndex = event.key === "Home"
        ? 0
        : event.key === "End"
          ? choices.length - 1
          : (currentIndex + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + choices.length) % choices.length;
      const nextChoice = choices[nextIndex];
      selectScanType(nextChoice.dataset.scan);
      nextChoice.focus();
    });
  });
  manualJobText?.addEventListener("input", () => {
    pendingManualSelectionActive = false;
    clearManualResultState({ clearInputs: false });
    statusEl.textContent = "";
    renderScanSelection();
  });
  manualJobTitle?.addEventListener("input", () => {
    clearManualResultState({ clearInputs: false });
    renderScanSelection();
  });
  manualCompany?.addEventListener("input", () => {
    clearManualResultState({ clearInputs: false });
    renderScanSelection();
  });
  manualLocation?.addEventListener("input", () => {
    clearManualResultState({ clearInputs: false });
    renderScanSelection();
  });
  manualJobUrl?.addEventListener("input", () => {
    clearManualResultState({ clearInputs: false });
    renderScanSelection();
  });
  manualResultPanel?.addEventListener("click", (event) => {
    const tabButton = event.target.closest("[data-manual-result-tab]");
    if (tabButton) {
      manualResultActiveTab = tabButton.dataset.manualResultTab || "decision";
      if (manualResultState) {
        renderManualScanResult(manualResultState.result, manualResultState.response, { preserveFocus: true });
        focusManualResultTab(manualResultActiveTab);
      }
      return;
    }

    const actionButton = event.target.closest("[data-manual-result-action]");
    if (!actionButton) return;
    handleManualResultAction(actionButton.dataset.manualResultAction || "");
  });
  manualResultPanel?.addEventListener("keydown", (event) => {
    const tabButton = event.target.closest("[data-manual-result-tab]");
    if (!tabButton || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = Array.from(manualResultPanel.querySelectorAll("[data-manual-result-tab]"));
    if (!tabs.length) return;
    event.preventDefault();
    const currentIndex = Math.max(0, tabs.indexOf(tabButton));
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    manualResultActiveTab = nextTab?.dataset?.manualResultTab || "decision";
    if (manualResultState) {
      renderManualScanResult(manualResultState.result, manualResultState.response, { preserveFocus: true });
      focusManualResultTab(manualResultActiveTab);
    }
  });
}

function openManualScanFallback() {
  manualFallbackActive = true;
  const url = currentTabContext?.url || activeTabUrl || "";
  const policy = scanPolicyForUrl(url);
  currentTabContext = {
    ...currentTabContext,
    detected: false,
    reachable: Boolean(currentTabContext?.reachable),
    url,
    domain: currentTabContext?.domain || policy.domain || policy.hostname || RoleSiftDomainPolicy.hostnameFromUrl(url || ""),
    scanMode: currentTabContext?.scanMode || policy.scanMode || "",
    safeCurrentJobMode: false,
    manualOnly: true,
    manualRequired: true,
    scanCurrentJobAvailable: false,
    canScanCurrentJob: false,
    warning: ""
  };
  if (manualJobUrl && !manualJobUrl.value && url) manualJobUrl.value = url;
  statusEl.textContent = "";
  clearManualResultState({ clearInputs: false });
  renderPopupState();
  manualJobText?.focus();
}

function clipboardPasteAvailable() {
  const manifest = typeof chrome !== "undefined" ? chrome.runtime?.getManifest?.() : null;
  const declared = Boolean(manifest?.permissions?.includes("clipboardRead"));
  return Boolean(declared && navigator?.clipboard?.readText);
}

async function pasteFromClipboardFallback() {
  if (!clipboardPasteAvailable()) {
    openManualScanFallback();
    statusEl.textContent = "Paste the job description into the box, then scan.";
    return;
  }
  try {
    const text = RoleSiftShared.cleanText(await navigator.clipboard.readText());
    openManualScanFallback();
    if (manualJobText) manualJobText.value = text;
    renderScanSelection();
    if (text.length >= MIN_MANUAL_SCAN_TEXT_CHARS) {
      statusEl.textContent = "Clipboard text is ready. Review the job description, scan depth, and credit cost, then click Scan.";
      manualJobText?.focus();
      return;
    }
    statusEl.textContent = "Clipboard text was too short. Paste the full job description to scan.";
  } catch {
    openManualScanFallback();
    statusEl.textContent = "Could not read the clipboard. Paste the job description into the box, then scan.";
  }
}

async function loadInitialState() {
  let bootstrap = null;
  try {
    bootstrap = await sendRuntimeMessageWithTimeout({ type: "GET_BOOTSTRAP" }, 2500);
  } catch (error) {
    renderUnavailableState(accountStatusErrorCopy(error?.code || "", error?.message || "Could not load RoleSift status."));
    return;
  }

  if (!bootstrap?.ok) {
    renderUnavailableState(accountStatusErrorCopy(bootstrap?.code || "", bootstrap?.error || "Could not load RoleSift status."));
    return;
  }

  applyBootstrapState(bootstrap);
  renderAllAccountState();
  refreshAccountStatusSoon(bootstrap.backendRefreshing ? 250 : 900);

  currentTabContext = await loadActiveTabScanContext();
  activeContextSignature = scanContextSignature(currentTabContext);
  await applyPendingManualSelectionFallback();
  await hydratePendingPopupScanRetry();
  renderPopupState();
  if (pendingPopupScanRetry?.requestId) renderPendingPopupScanState();
}

async function rememberPendingPopupScanRetry({ requestId, scanType, mode, job = {}, scanContext = {} } = {}) {
  const response = await sendRuntimeMessageWithTimeout({
    type: "REMEMBER_PENDING_SCAN",
    pending: { requestId, scanType, mode, job, scanContext, sourceRoute: mode }
  }, 1200, null).catch(() => null);
  pendingPopupScanRetry = response?.pending || { requestId, scanType, mode };
  return pendingPopupScanRetry;
}

async function clearPendingPopupScanRetry(requestId = "") {
  if (requestId && pendingPopupScanRetry?.requestId && pendingPopupScanRetry.requestId !== requestId) return;
  await sendRuntimeMessageWithTimeout({ type: "CLEAR_PENDING_SCAN", requestId }, 1200, null).catch(() => null);
  pendingPopupScanRetry = null;
}

async function hydratePendingPopupScanRetry() {
  const response = await sendRuntimeMessageWithTimeout({ type: "GET_PENDING_SCAN" }, 1200, null).catch(() => null);
  const pending = response?.pending || null;
  if (!pending?.requestId) return;
  pendingPopupScanRetry = pending;
  selectedScanType = normalizeScanType(pending.scanType || selectedScanType);
  if (pending.mode === "manual_paste") {
    openManualScanFallback();
    const manualJob = pending.manualJob || {};
    if (manualJobText) manualJobText.value = RoleSiftShared.cleanText(manualJob.text || "");
    if (manualJobUrl) manualJobUrl.value = RoleSiftShared.cleanText(manualJob.url || "");
    if (manualJobTitle) manualJobTitle.value = RoleSiftShared.cleanText(manualJob.title || "");
    if (manualCompany) manualCompany.value = RoleSiftShared.cleanText(manualJob.company || "");
    if (manualLocation) manualLocation.value = RoleSiftShared.cleanText(manualJob.location || "");
  }
}

function renderPendingPopupScanState() {
  renderManualResult({
    ok: false,
    title: "Scan status not confirmed",
    message: "This scan may still complete. Credit settlement is not confirmed yet.",
    helpText: "Check this scan again with the same request before starting another scan.",
    retryPendingScan: true
  });
}

async function applyPendingManualSelectionFallback() {
  let response = null;
  try {
    response = await sendRuntimeMessageWithTimeout({ type: "GET_PENDING_MANUAL_SELECTION" }, 900, null);
  } catch {
    return;
  }
  const selection = response?.ok ? response.selection : null;
  const text = RoleSiftShared.cleanText(selection?.text || "");
  if (!text) return;
  pendingManualSelectionActive = true;
  openManualScanFallback();
  if (manualJobText) manualJobText.value = text;
  if (manualJobUrl && selection.sourceUrl) manualJobUrl.value = selection.sourceUrl;
  statusEl.textContent = "Selected job text is ready to review. Scan when you are ready.";
  renderScanSelection();
}

function renderLoadingShell() {
  currentProfile = {};
  currentAuth = {};
  currentAccountStatus = null;
  currentAllowance = null;
  backendAvailable = true;
  currentBackendError = "ACCOUNT_STATUS_REFRESHING";
  currentBackendMessage = "Checking account status.";
  currentBackendStatusCode = 0;
  accountStatusRefreshing = true;
  accountStatusCached = false;
  accountNameEl.textContent = "Checking account";
  accountStateEl.textContent = "Checking account…";
  setPlanBadge("Checking", "blocked");
  creditsRemaining.textContent = "-- / --";
  creditsPlan.textContent = "Checking account";
  statusEl.textContent = "";
  statusPill.textContent = "Checking";
  renderScanButtons(null, false, false);
  renderPopupState();
}

function applyBootstrapState(bootstrap) {
  currentProfile = bootstrap.profile || {};
  currentAuth = bootstrap.auth || {};
  savedScanHandoffs = Array.isArray(bootstrap.savedScanHandoffs) ? bootstrap.savedScanHandoffs : [];
  savedScanHandoffState = savedScanHandoffs[0] || null;
  applyBackendState(bootstrap);
}

function applyBackendState(state = {}) {
  currentAccountStatus = state.accountStatus?.ok ? state.accountStatus : null;
  currentAllowance = state.scanAllowance || allowanceFromAccountStatus(currentAccountStatus);
  backendAvailable = Boolean(state.backendAvailable);
  currentBackendError = state.backendError || "";
  currentBackendMessage = state.backendMessage || "";
  currentBackendStatusCode = Number(state.backendStatusCode || 0);
  accountStatusRefreshing = Boolean(state.backendRefreshing);
  accountStatusCached = Boolean(state.accountStatusCached);
  if (state.profile) currentProfile = state.profile;
  if (state.auth) currentAuth = state.auth;
}

function renderAllAccountState() {
  renderAccount(currentAuth, currentAccountStatus, backendAvailable);
  renderCredits(currentAuth, currentAccountStatus, backendAvailable);
  renderAuthStatus(currentAuth, currentAccountStatus, backendAvailable);
}

function refreshAccountStatusSoon(delayMs = 0) {
  clearTimeout(accountRefreshTimer);
  accountRefreshTimer = setTimeout(() => {
    refreshAccountStatus().catch(() => {});
  }, Math.max(0, Number(delayMs || 0)));
}

async function refreshAccountStatus() {
  if (!currentAuth?.authenticated) return;
  const response = await sendRuntimeMessageWithTimeout({ type: "REFRESH_ACCOUNT_STATUS" }, 6500);
  if (!response?.ok) {
    currentBackendError = response?.code || "REQUEST_TIMEOUT";
    currentBackendMessage = response?.error || "Account status refresh failed.";
    backendAvailable = currentBackendError !== "BACKEND_UNAVAILABLE";
    currentAccountStatus = null;
    currentAllowance = null;
    accountStatusRefreshing = false;
    accountStatusCached = false;
    renderAllAccountState();
    return;
  }
  applyBackendState(response);
  renderAllAccountState();
}

async function sendRuntimeMessageWithTimeout(message, timeoutMs = 4000) {
  try {
    return await promiseWithTimeout(chrome.runtime.sendMessage(message), timeoutMs, {
      ok: false,
      code: "REQUEST_TIMEOUT",
      error: "RoleSift took too long to respond."
    });
  } catch (error) {
    if (!isExtensionRuntimeUnavailableError(error)) throw error;
    const runtimeError = new Error(EXTENSION_RUNTIME_UNAVAILABLE_MESSAGE);
    runtimeError.code = EXTENSION_RUNTIME_UNAVAILABLE_CODE;
    throw runtimeError;
  }
}

function isExtensionRuntimeUnavailableError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  return (
    message.includes("receiving end does not exist") ||
    message.includes("could not establish connection") ||
    message.includes("extension context invalidated") ||
    message.includes("extension context was invalidated") ||
    message.includes("the message port closed before a response was received")
  );
}

async function loadActiveTabScanContext() {
  let tab = null;
  let policy = null;
  try {
    tab = await getActiveWebTab();
    if (!tab?.id) return { detected: false, reachable: false };
    activeTabId = tab.id;
    activeTabUrl = tab.url || tab.pendingUrl || "";
    if (!activeTabUrl) return { detected: false, reachable: false };
    if (/^https?:\/\/(?:chrome\.google\.com|chromewebstore\.google\.com)\//i.test(activeTabUrl)) {
      return {
        detected: false,
        reachable: false,
        url: activeTabUrl,
        manualRequired: false,
        rejectionCode: "UNSUPPORTED_PAGE",
        rejectionReason: "RoleSift can only scan normal web pages. Paste the job description instead."
      };
    }
    if (!/^https?:\/\//i.test(activeTabUrl)) {
      return {
        detected: false,
        reachable: false,
        url: activeTabUrl,
        manualRequired: false,
        rejectionCode: "UNSUPPORTED_PAGE",
        rejectionReason: "RoleSift can only scan normal web pages. Paste the job description instead."
      };
    }
    policy = scanPolicyForUrl(activeTabUrl);
    if (policy.scanMode !== RoleSiftDomainPolicy.SCAN_MODES.approvedDirect) {
      return await safeCurrentJobFallbackContext(tab, policy);
    }
    let response;
    try {
      response = await promiseWithTimeout(chrome.tabs.sendMessage(tab.id, { type: "GET_SCAN_CONTEXT" }), 900, null);
      if (!response) throw new Error("Content script did not respond before timeout.");
    } catch {
      if (!isDirectScanAllowedUrl(tab.url)) return { detected: false, reachable: false };
      await promiseWithTimeout(chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: FULL_CONTENT_SCRIPT_FILES
      }), 1800, null);
      response = await promiseWithTimeout(chrome.tabs.sendMessage(tab.id, { type: "GET_SCAN_CONTEXT" }), 1200, null);
    }
    return {
      detected: Boolean(response?.detected),
      reachable: Boolean(response?.ok),
      url: tab.url || "",
      domain: policy.domain || policy.hostname || "",
      scanMode: policy.scanMode,
      manualRequired: false,
      restricted: false,
      title: cleanDisplayName(response?.title || ""),
      company: cleanDisplayName(response?.company || ""),
      location: cleanDisplayName(response?.location || ""),
      hasSelection: Boolean(response?.hasSelection),
      rejectionCode: cleanDisplayName(response?.rejectionCode || ""),
      rejectionReason: String(response?.rejectionReason || "").replace(/\s+/g, " ").trim().slice(0, 240)
    };
  } catch {
    const fallbackUrl = activeTabUrl || tab?.url || "";
    const fallbackPolicy = policy || scanPolicyForUrl(fallbackUrl);
    if (/^https?:\/\//i.test(fallbackUrl) && fallbackPolicy.scanMode !== RoleSiftDomainPolicy.SCAN_MODES.approvedDirect) {
      return await safeCurrentJobFallbackContext({ ...(tab || {}), url: fallbackUrl }, fallbackPolicy);
    }
    return { detected: false, reachable: false };
  }
}

async function getActiveWebTab() {
  const queries = [
    { active: true, currentWindow: true },
    { active: true, lastFocusedWindow: true }
  ];
  let fallbackTab = null;
  for (const query of queries) {
    try {
      const [tab] = await chrome.tabs.query(query);
      if (!fallbackTab && tab) fallbackTab = tab;
      if (isUsableWebTab(tab)) return tab;
    } catch {
      // Try the next query shape supported by the current browser surface.
    }
  }
  const backgroundTab = await getBackgroundActiveWebTab();
  if (backgroundTab) return backgroundTab;
  try {
    const tabs = await chrome.tabs.query({ active: true });
    const webTab = (tabs || []).find(isUsableWebTab);
    if (webTab) return webTab;
    if (!fallbackTab && tabs?.[0]) fallbackTab = tabs[0];
  } catch {
    // Fall through to the best tab we saw, if any.
  }
  return fallbackTab;
}

async function getBackgroundActiveWebTab() {
  try {
    const response = await sendRuntimeMessageWithTimeout({ type: "GET_ACTIVE_TAB_CONTEXT" }, 900, null);
    if (!response?.ok || !response.url) return null;
    const tab = {
      id: Number(response.tabId || 0),
      windowId: Number(response.windowId || 0),
      url: response.url
    };
    return isUsableWebTab(tab) ? tab : null;
  } catch {
    return null;
  }
}

function isUsableWebTab(tab = {}) {
  const url = String(tab?.url || tab?.pendingUrl || "");
  return /^https?:\/\//i.test(url) && !/^https?:\/\/(?:chrome\.google\.com|chromewebstore\.google\.com)\//i.test(url);
}

async function safeCurrentJobFallbackContext(tab = {}, policy = {}) {
  const url = tab.url || tab.pendingUrl || "";
  return {
    detected: false,
    reachable: false,
    url,
    domain: policy.domain || policy.hostname || "",
    scanMode: policy.scanMode,
    safeCurrentJobMode: false,
    manualRequired: true,
    manualOnly: true,
    restricted: Boolean(policy.restricted),
    scanCurrentJobAvailable: false,
    canScanCurrentJob: false,
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    warning: "Direct capture isn’t available on this site. Paste the full job description to analyse it."
  };
}

function isExpectedSafeCurrentJobHelper(response = {}) {
  return Boolean(response?.ok && response.helperVersion === SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION);
}

async function ensureSafeCurrentJobScript(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.url || !isDirectScanAllowedUrl(tab.url)) {
    const error = new Error("Direct page capture is not approved for this site. Paste the job description instead.");
    error.code = "DIRECT_SCAN_SOURCE_NOT_APPROVED";
    throw error;
  }
  try {
    const response = await promiseWithTimeout(
      chrome.tabs.sendMessage(tabId, { type: SAFE_CURRENT_JOB_READINESS_MESSAGE }),
      700,
      null
    );
    if (isExpectedSafeCurrentJobHelper(response)) return;
    if (response?.ok) {
      recordScannerDebugStage("frontend", {
        staleHelperVersion: response.helperVersion || "",
        requiredHelperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION
      });
    }
  } catch {
    // The safe helper may not be present on this active tab yet.
  }
  await promiseWithTimeout(chrome.scripting.executeScript({
    target: { tabId },
    files: SAFE_CURRENT_JOB_SCRIPT_FILES
  }), 6000, null);
  try {
    const response = await promiseWithTimeout(
      chrome.tabs.sendMessage(tabId, { type: SAFE_CURRENT_JOB_READINESS_MESSAGE }),
      1400,
      null
    );
    if (isExpectedSafeCurrentJobHelper(response)) return;
    if (response?.ok) {
      recordScannerDebugStage("frontend", {
        staleHelperVersion: response.helperVersion || "",
        requiredHelperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION
      });
    }
  } catch {
    // The caller will attempt extraction and show a safe fallback if the page cannot be reached.
  }
}

function isDirectScanAllowedUrl(url = "") {
  const value = String(url || "");
  if (!/^https?:\/\//i.test(value)) return false;
  if (/^https?:\/\/(?:chrome\.google\.com|chromewebstore\.google\.com)\//i.test(value)) return false;
  return scanPolicyForUrl(value).scanMode === RoleSiftDomainPolicy?.SCAN_MODES?.approvedDirect;
}

function scanPolicyForUrl(url = "") {
  if (!RoleSiftDomainPolicy?.getScanModeForUrl || !RoleSiftDomainPolicy?.SCAN_MODES?.unknownManualOrExpandedScanDefault) {
    return {
      scanMode: "unknown_manual_or_expanded_scan_default",
      hostname: "",
      domain: "",
      restricted: false,
      approvedDirect: false,
      manualRequired: true
    };
  }
  return RoleSiftDomainPolicy.getScanModeForUrl(url);
}

function bindPopupRefreshListeners() {
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "ROLESIFT_JOB_CONTEXT_CHANGED") {
      scheduleContextRefresh("content_job_context_changed");
    }
    if (message?.type === "ROLESIFT_ACCOUNT_STATUS_UPDATED" && message.state) {
      applyBackendState(message.state);
      renderAllAccountState();
    }
  });

  chrome.tabs.onActivated.addListener(() => {
    scheduleContextRefresh("active_tab_changed");
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (activeTabId && tabId !== activeTabId) return;
    if (changeInfo.url || changeInfo.status === "complete") {
      scheduleContextRefresh(changeInfo.url ? "active_tab_url_changed" : "active_tab_loaded");
    }
  });
}

function scheduleContextRefresh(reason) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshActiveTabContext(reason).catch(() => {});
  }, 250);
}

async function refreshActiveTabContext(reason = "refresh") {
  if (requiresLogin || requiresBackend) return;
  const previousSignature = activeContextSignature;
  const previousManualKey = manualScanContextKey(currentTabContext);
  statusPill.textContent = "Refreshing";
  const nextContext = await loadActiveTabScanContext();
  const nextSignature = scanContextSignature(nextContext);
  const nextManualKey = manualScanContextKey(nextContext);
  const manualJobChanged = Boolean(previousManualKey && nextManualKey && previousManualKey !== nextManualKey);
  const staleManualResult = Boolean(
    manualResultState?.contextKey &&
    nextManualKey &&
    manualResultState.contextKey !== nextManualKey
  );
  const scanInFlight = Boolean(activeManualScanRequestId);
  if ((manualJobChanged || staleManualResult) && !scanInFlight) {
    clearManualResultState({ clearInputs: true, sourceUrl: nextContext.url || activeTabUrl || "" });
  }
  if (manualJobChanged || contextSourceKey(currentTabContext) !== contextSourceKey(nextContext)) {
    manualFallbackActive = false;
  }
  if (nextContext?.safeCurrentJobMode && nextContext?.scanCurrentJobAvailable) {
    manualFallbackActive = false;
  }
  currentTabContext = nextContext;
  activeContextSignature = nextSignature;
  renderPopupState();
  if (nextSignature !== previousSignature) {
    statusEl.textContent = nextContext.detected ? "Updated to the active job posting." : "";
  } else if (reason === "active_tab_loaded") {
    statusEl.textContent = "";
  }
}

function scanContextSignature(context = {}) {
  return [
    context.url || activeTabUrl || "",
    context.scanMode || "",
    context.detected ? "detected" : "missing",
    context.safeCurrentJobMode ? "safe-current" : "",
    context.manualRequired ? "manual" : "direct",
    context.descriptionState || "",
    context.scanCurrentJobAvailable ? "expanded" : "",
    context.title || "",
    context.company || "",
    context.location || "",
    context.hasSelection ? "selection" : ""
  ].join("|");
}

function contextSourceKey(context = {}) {
  return [
    context.url || activeTabUrl || "",
    context.domain || "",
    context.scanMode || "",
    context.safeCurrentJobMode ? "safe-current" : "direct"
  ].join("|");
}

function renderPopupState() {
  const signedIn = Boolean(currentAuth?.authenticated);
  const accountReady = Boolean(currentAccountStatus?.ok);
  const checkingAccount = isAccountChecking();
  const inviteAccessBlocked = isInviteAccessBlocked();
  const blocked = signedIn && (!currentProfile?.backendUrl || !backendAvailable || !accountReady || inviteAccessBlocked);
  const profileSetupRequired = signedIn && accountReady && accountRequiresSetup(currentAccountStatus);
  const safeCurrentJobMode = Boolean(currentTabContext?.safeCurrentJobMode);
  const jobDetected = Boolean(currentTabContext?.detected);
  const manualMode = shouldUseManualScanMode(currentTabContext);
  const showManualFallback = manualMode;
  const canScanInPopup = jobDetected || manualMode || safeCurrentJobMode;
  const manualResultViewActive = manualScanInProgress || currentJobScanInProgress || Boolean(manualResultState) || Boolean(savedScanHandoffState);
  const showManualFallbackToggle = safeCurrentJobMode && !currentTabContext?.scanCurrentJobAvailable;
  const showBackToLinkedInList = safeCurrentJobMode && Boolean(currentTabContext?.backToListAvailable && currentTabContext?.backToListUrl);

  setVisibility(signedOutPanel, !signedIn && !checkingAccount);
  setVisibility(connectionPanel, signedIn && blocked && !checkingAccount);
  setVisibility(profileSetupPanel, signedIn && !blocked && profileSetupRequired && !checkingAccount);
  setVisibility(signedInSummary, (checkingAccount || signedIn && !blocked) && !manualResultViewActive);
  setVisibility(noJobPanel, signedIn && !blocked && !profileSetupRequired && !canScanInPopup && !checkingAccount);
  setVisibility(scanPanel, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount);
  setVisibility(privateScanNotice, signedIn && !blocked && !profileSetupRequired && safeCurrentJobMode && !checkingAccount && !manualResultViewActive);
  setVisibility(jobContextCard, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive && !safeCurrentJobMode);
  setVisibility(manualScanFields, signedIn && !blocked && !profileSetupRequired && showManualFallback && !checkingAccount && !manualResultViewActive);
  setVisibility(scanHeading, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive);
  setVisibility(scanDepthActions, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive);
  setVisibility(scanButton, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive);
  setVisibility(backToLinkedInListButton, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive && showBackToLinkedInList);
  setVisibility(manualFallbackToggle, signedIn && !blocked && !profileSetupRequired && showManualFallbackToggle && !checkingAccount && !manualResultViewActive);
  setVisibility(scanLinkRow, signedIn && !blocked && !profileSetupRequired && canScanInPopup && !checkingAccount && !manualResultViewActive);
  setVisibility(openPanelButton, signedIn && !blocked && !profileSetupRequired && jobDetected && !manualMode && !safeCurrentJobMode && !checkingAccount && !manualResultViewActive);
  if (!manualMode && !safeCurrentJobMode && manualResultPanel) clearManualResultState({ clearInputs: false });
  authStatusEl.hidden = true;
  if (logoutButton) logoutButton.hidden = !signedIn || checkingAccount;

  if (checkingAccount) {
    statusPill.textContent = "Checking";
    document.body.dataset.popupState = "checking";
  } else if (!signedIn) {
    statusPill.textContent = authFlowInProgress ? "Signing in" : "Signed out";
    document.body.dataset.popupState = "signed-out";
  } else if (blocked) {
    if (inviteAccessBlocked) {
      statusPill.textContent = "Access code";
      if (connectionTitle) connectionTitle.textContent = "Access code required";
      connectionMessage.textContent = currentAccountStatus?.private_beta_message || "This signed-in account does not have invite access yet.";
      if (connectionSettingsButton) connectionSettingsButton.textContent = "Apply access code";
      if (connectionPricingButton) connectionPricingButton.hidden = true;
      document.body.dataset.popupState = "invite-access";
    } else {
      statusPill.textContent = "Needs attention";
      if (connectionTitle) connectionTitle.textContent = "RoleSift needs reconnecting";
      connectionMessage.textContent = currentBackendError === "ACCOUNT_STATUS_ERROR"
        ? accountStatusErrorMessage()
        : currentProfile?.backendUrl
          ? backendUnavailableMessage()
          : "Open Settings to confirm the backend connection.";
      if (connectionSettingsButton) connectionSettingsButton.textContent = "Open settings";
      if (connectionPricingButton) connectionPricingButton.hidden = false;
      document.body.dataset.popupState = "blocked";
    }
  } else if (profileSetupRequired) {
    statusPill.textContent = "Finish setup";
    document.body.dataset.popupState = "profile-setup";
  } else if (canScanInPopup) {
    statusPill.textContent = safeCurrentJobMode ? "Private scan" : manualMode ? "Paste scan" : "Ready";
    if (safeCurrentJobMode) renderPrivateScanCopy(currentTabContext);
    if (jobSummary) jobSummary.textContent = manualMode ? manualModeLabel(currentTabContext) : detectedJobLabel(currentTabContext);
    if ((manualMode || safeCurrentJobMode) && manualJobUrl && !manualJobUrl.value && currentTabContext?.url) {
      manualJobUrl.value = currentTabContext.url;
    }
    document.body.dataset.popupState = manualResultViewActive ? "manual-result" : "ready";
  } else {
    statusPill.textContent = "Ready";
    renderNoJobCopy(currentTabContext);
    document.body.dataset.popupState = "no-job";
  }

  if (manualResultViewActive) {
    if (manualScanInProgress || currentJobScanInProgress) renderManualLoadingResult();
    else if (manualResultState) renderManualScanResult(manualResultState.result, manualResultState.response);
    else if (savedScanHandoffState) renderSavedScanHandoff(savedScanHandoffState);
  } else if ((manualMode || safeCurrentJobMode) && manualResultPanel?.dataset.resultMode !== "inline") {
    setVisibility(manualResultPanel, false);
  }

  renderScanSelection();
  scheduleSafeReadinessPolling();
  renderScannerDebugPanel();
}

function shouldUseManualScanMode(context = {}) {
  if (context?.manualRequired || context?.manualOnly) return true;
  if (manualFallbackActive) return true;
  return false;
}

function renderPrivateScanCopy(context = {}) {
  const domain = cleanDisplayName(context.domain || RoleSiftDomainPolicy.hostnameFromUrl(context.url || activeTabUrl) || "this site");
  const title = cleanDisplayName(context.title || "");
  const company = cleanDisplayName(context.company || "");
  const label = title && company ? `${title} · ${company}` : title || domain;
  if (privateScanNotice?.querySelector("h2")) privateScanNotice.querySelector("h2").textContent = "Scan opened job description";
  if (privateScanStatus) {
    if (context.scanCurrentJobAvailable) {
      privateScanStatus.textContent = label
        ? `Ready to scan ${label}. Open the full job description first for the most accurate scan.`
        : "Open the full job description first for the most accurate scan.";
    } else if (context.descriptionState === "collapsed_detected") {
      privateScanStatus.textContent = `${READ_MORE_QUALITY_HINT} ${SAFE_SCAN_PERMISSION_RATIONALE}`;
    } else {
      privateScanStatus.textContent = `${READ_MORE_QUALITY_HINT} ${SAFE_SCAN_PERMISSION_RATIONALE}`;
    }
  }
  if (manualFallbackToggle) {
    manualFallbackToggle.textContent = manualFallbackActive ? "Hide manual scan" : "Manual scan";
  }
}

function scheduleSafeReadinessPolling() {
  clearTimeout(safeReadinessTimer);
}

function renderNoJobCopy(context = {}) {
  const code = String(context.rejectionCode || "").toUpperCase();
  const reason = context.rejectionReason || "";
  if (code === "UNSUPPORTED_PAGE") {
    if (noJobTitle) noJobTitle.textContent = "Paste the job description";
    if (noJobBody) noJobBody.textContent = reason || "RoleSift can only scan normal web pages. Paste the job description instead.";
    if (noJobMicrocopy) noJobMicrocopy.textContent = "Extension pages, files, browser settings, and web store pages cannot be scanned.";
    return;
  }
  if (code === "LISTING_PAGE") {
    if (noJobTitle) noJobTitle.textContent = "Open one job advert";
    if (noJobBody) noJobBody.textContent = reason || LISTING_PAGE_MESSAGE;
    if (noJobMicrocopy) noJobMicrocopy.textContent = "Search results and lists are not scanned.";
    return;
  }
  if (code === "WEAK_EXTRACTION") {
    if (noJobTitle) noJobTitle.textContent = "Open the full advert";
    if (noJobBody) noJobBody.textContent = reason || WEAK_EXTRACTION_MESSAGE;
    if (noJobMicrocopy) noJobMicrocopy.textContent = "RoleSift needs the actual job details before scanning.";
    return;
  }
  if (noJobTitle) noJobTitle.textContent = "Open a specific job advert";
  if (noJobBody) noJobBody.textContent = reason || NON_JOB_PAGE_MESSAGE;
  if (noJobMicrocopy) noJobMicrocopy.textContent = "Open an individual job posting to scan.";
}

function setVisibility(element, visible) {
  if (element) element.hidden = !visible;
}

function detectedJobLabel(context = {}) {
  const title = cleanDisplayName(context.title || "");
  const company = cleanDisplayName(context.company || "");
  if (title && company) return `${title} · ${company}`;
  if (title) return title;
  if (context.hasSelection) return "Selected job text detected. Review before scanning.";
  return "Review detected listing before scanning.";
}

function manualModeLabel(context = {}) {
  const domain = cleanDisplayName(context.domain || RoleSiftDomainPolicy.hostnameFromUrl(context.url || activeTabUrl) || "this site");
  if (context.restricted) return `Direct capture isn’t available on ${domain}. Copy the full job description and paste it below.`;
  return `${domain || "This site"} hasn’t been approved for direct capture. Paste the full job description below.`;
}

function selectScanType(scanType) {
  selectedScanType = normalizeScanType(scanType);
  const block = scanBlockInfo(selectedScanType, currentAccountStatus);
  if (block) {
    statusEl.textContent = scanSelectionBlockStatusText(block);
    scanSelectionBlockStatusActive = true;
  } else if (scanSelectionBlockStatusActive) {
    statusEl.textContent = "";
    scanSelectionBlockStatusActive = false;
  }
  renderScanSelection();
}

function scanSelectionBlockStatusText(block = {}) {
  return [block.message, block.helpText]
    .map((value) => RoleSiftShared.cleanText(value || ""))
    .filter(Boolean)
    .join(" ");
}

function renderScanSelection() {
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const isSelected = normalizeScanType(button.dataset.scan) === selectedScanType;
    button.classList.toggle("primary", isSelected);
    button.setAttribute("aria-checked", isSelected ? "true" : "false");
    button.tabIndex = isSelected ? 0 : -1;
  });
  const safeCurrentJobMode = Boolean(currentTabContext?.safeCurrentJobMode);
  const manualMode = shouldUseManualScanMode(currentTabContext);
  const accountBlocked = isAccountChecking() || requiresLogin || requiresBackend || !currentAccountStatus || accountRequiresSetup(currentAccountStatus);
  const scanBlocked = scanBlockInfo(selectedScanType, currentAccountStatus);
  const pastedChars = RoleSiftShared.cleanText(manualJobText?.value || "").length;
  if (scanButton) {
    const cost = scanCost(selectedScanType, currentAccountStatus);
    const betaSuffix = selectedScanType === "deep" ? betaApplicationStrategySuffix(currentAccountStatus) : "";
    if (manualMode) {
      scanButton.textContent = manualScanInProgress ? "Scanning…" : `Scan pasted job — ${cost} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}${betaSuffix}`;
      scanButton.disabled = accountBlocked || Boolean(scanBlocked) || manualScanInProgress || pastedChars < MIN_MANUAL_SCAN_TEXT_CHARS;
    } else if (safeCurrentJobMode) {
      scanButton.textContent = currentJobScanInProgress ? "Scanning…" : `Scan this job — ${cost} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}${betaSuffix}`;
      scanButton.disabled = accountBlocked || Boolean(scanBlocked) || currentJobScanInProgress;
    } else {
      scanButton.textContent = `${manualMode ? "Scan pasted job" : "Scan this job"} — ${cost} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}${betaSuffix}`;
      scanButton.disabled = accountBlocked || Boolean(scanBlocked) || manualScanInProgress;
    }
    if (selectedScanType !== "quick" && !manualScanInProgress && !currentJobScanInProgress) {
      scanButton.textContent = `${scanDisplayLabel(selectedScanType)} — ${cost} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}${betaSuffix}`;
    }
  }
}

function startSelectedScan() {
  handleScanClick(selectedScanType);
}

function renderAccount(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  const accountReady = Boolean(accountStatus?.ok);
  const displayName = cleanDisplayName(accountStatus?.user?.display_name || auth?.displayName);

  if (isAccountChecking()) {
    accountNameEl.textContent = signedIn ? (displayName || "Signed in") : "Checking account";
    accountStateEl.textContent = "Checking account…";
    setPlanBadge(accountStatus?.planDisplayName || "Checking", accountReady ? "paid" : "blocked");
    return;
  }

  accountNameEl.textContent = signedIn ? (displayName || "Signed in") : "Not signed in";
  accountStateEl.textContent = accountStateLabel(signedIn, accountReady, backendReady);

  if (!signedIn) {
    setPlanBadge("Unknown", "blocked");
    return;
  }

  if (!accountReady) {
    setPlanBadge("Unavailable", "blocked");
    return;
  }

  const plan = normalizePlan(accountStatus.planKey || accountStatus.plan);
  setPlanBadge(accountStatus.planDisplayName || formatPlanName(plan), plan === "free" ? "free" : "paid");
}

function renderCredits(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  const accountReady = Boolean(accountStatus?.ok);

  creditsRemaining.classList.remove("scan-statement");

  if (isAccountChecking()) {
    if (accountReady) {
      const allowance = creditAllowance(accountStatus);
      const remaining = creditsLeft(accountStatus);
      creditsRemaining.textContent = allowance === null ? "Unlimited" : `${remaining} / ${allowance}`;
      creditsPlan.textContent = "Refreshing account";
    } else {
      creditsRemaining.textContent = "-- / --";
      creditsPlan.textContent = "Checking account";
    }
    return;
  }

  if (!signedIn) {
    creditsRemaining.textContent = "-- / --";
    creditsPlan.textContent = "Sign in required";
    return;
  }

  if (!currentProfile?.backendUrl) {
    creditsRemaining.textContent = "-- / --";
    creditsPlan.textContent = "Backend URL missing";
    return;
  }

  if (!backendReady || !accountReady) {
    creditsRemaining.textContent = "-- / --";
    creditsPlan.textContent = currentBackendError === "ACCOUNT_STATUS_ERROR"
      ? "Account status error"
      : currentBackendError === "AUTHENTICATION_REQUIRED"
        ? "Sign in required"
        : "Backend unavailable";
    return;
  }

  const allowance = creditAllowance(accountStatus);
  const remaining = creditsLeft(accountStatus);
  if (allowance === null) {
    creditsRemaining.textContent = "Unlimited";
    creditsPlan.textContent = `${accountStatus.planDisplayName || formatPlanName(accountStatus.planKey || accountStatus.plan)} plan`;
    return;
  }

  creditsRemaining.textContent = `${remaining} / ${allowance}`;
  creditsPlan.textContent = accountStatus?.scanQuota ? "scans this billing period" : accountStatus?.beta_active
    ? `Early access ends in ${Number(accountStatus.beta_days_remaining || 0)}d`
    : `${creditWindowLabel(creditWindowFromAccountStatus(accountStatus))} credits`;
}

function renderAuthStatus(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  const accountReady = Boolean(accountStatus?.ok);
  const checkingAccount = isAccountChecking();
  requiresLogin = !signedIn && !checkingAccount;
  requiresBackend = signedIn && !checkingAccount && (!currentProfile?.backendUrl || !backendReady || !accountReady);

  const remaining = accountStatus ? creditsLeft(accountStatus) : null;
  const hasNoCredits = signedIn && accountReady && remaining === 0;
  const hasSomeInsufficientScans = signedIn && accountReady && hasInsufficientScan(accountStatus);
  const needsEmailConfirmation = signedIn && accountReady && requiresConfirmedEmail(accountStatus);
  const profileSetupRequired = signedIn && accountReady && accountRequiresSetup(accountStatus);
  const inviteAccessBlocked = signedIn && accountReady && accountStatus?.private_beta_blocked;

  if (checkingAccount) {
    authStatusEl.textContent = "Checking account…";
  } else if (!signedIn) {
    authStatusEl.textContent = "Sign in to start scanning jobs.";
  } else if (!currentProfile?.backendUrl) {
    authStatusEl.textContent = "Set your backend URL in Settings.";
  } else if (currentBackendError === "ACCOUNT_STATUS_ERROR") {
    authStatusEl.textContent = accountStatusErrorMessage();
  } else if (requiresBackend) {
    authStatusEl.textContent = backendUnavailableMessage();
  } else if (inviteAccessBlocked) {
    authStatusEl.textContent = accountStatus.private_beta_message || "This signed-in account does not have invite access yet.";
  } else if (needsEmailConfirmation) {
    authStatusEl.textContent = "Please confirm your email before using free scans.";
  } else if (profileSetupRequired) {
    authStatusEl.textContent = "Complete your profile to start scanning.";
  } else if (hasNoCredits) {
    authStatusEl.textContent = accountStatus?.scanQuota ? "No scans remaining this billing period." : "No credits remaining.";
  } else if (hasSomeInsufficientScans) {
    authStatusEl.textContent = "Some scans need a higher plan or more credits.";
  } else {
    authStatusEl.textContent = "";
  }

  loginButton.hidden = !requiresLogin;
  loginButton.disabled = authFlowInProgress;
  loginButton.textContent = authFlowInProgress ? "Opening secure login…" : "Log in / Create account";
  const showPricing = !inviteAccessBlocked && (
    hasNoCredits ||
    hasSomeInsufficientScans && !needsEmailConfirmation && !profileSetupRequired
  );
  pricingButton.hidden = !showPricing;
  renderScanButtons(accountStatus, signedIn, backendReady);
  renderPopupState();
}

function renderScanButtons(accountStatus, signedIn, backendReady) {
  const accountReady = Boolean(accountStatus?.ok);
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const scanType = button.dataset.scan;
    const block = scanBlockInfo(scanType, accountStatus);
    const unavailableState = !signedIn || !backendReady || !currentProfile?.backendUrl || !accountReady || accountRequiresSetup(accountStatus);
    const blockedByState = unavailableState || Boolean(block);
    button.disabled = unavailableState;
    button.classList.toggle("insufficient", signedIn && accountReady && Boolean(block));
    button.classList.toggle("blocked", signedIn && blockedByState);
    button.title = scanButtonTitle(scanType, signedIn, backendReady, accountStatus);
  });

  document.querySelectorAll("[data-scan-cost]").forEach((label) => {
    label.textContent = `${scanCost(label.dataset.scanCost, accountStatus)} ${accountStatus?.scanQuota ? "scan" : "credits"}`;
  });
}

function handleScanClick(scanType) {
  const scanTypeButton = document.querySelector(`[data-scan="${scanType}"]`);
  if (manualScanInProgress || currentJobScanInProgress || activeManualScanRequestId) {
    statusEl.textContent = "Scan already in progress.";
    return;
  }
  if (isAccountChecking()) {
    statusEl.textContent = "Checking account status. Try again in a moment.";
    return;
  }
  if (requiresLogin) {
    statusEl.textContent = "Log in to scan this job.";
    if (!shouldUseManualScanMode(currentTabContext) && !currentTabContext?.safeCurrentJobMode) {
      sendToActiveTab({
        type: "OPEN_OVERLAY_STATUS",
        status: {
          state: "error",
          code: "AUTHENTICATION_REQUIRED",
          message: "Log in to scan this job.",
          helpText: "Open RoleSift login, then return to this job page."
        }
      });
    }
    openLoginPage();
    return;
  }

  if (requiresBackend || !currentAccountStatus) {
    const message = currentBackendError === "ACCOUNT_STATUS_ERROR"
      ? accountStatusErrorMessage()
      : currentProfile?.backendUrl
        ? backendUnavailableMessage()
        : "Set your backend URL in Settings.";
    statusEl.textContent = message;
    if (!shouldUseManualScanMode(currentTabContext) && !currentTabContext?.safeCurrentJobMode) {
      sendToActiveTab({
        type: "OPEN_OVERLAY_STATUS",
        status: {
          state: "error",
          code: currentProfile?.backendUrl ? currentBackendError || "BACKEND_UNAVAILABLE" : "BACKEND_URL_MISSING",
          message,
          helpText: "Open Extension Settings to confirm the backend connection."
        }
      });
    }
    return;
  }

  const block = scanBlockInfo(scanType, currentAccountStatus);
  if (block) {
    statusEl.textContent = block.message;
    pricingButton.hidden = !block.showPricing;
    if (!shouldUseManualScanMode(currentTabContext) && !currentTabContext?.safeCurrentJobMode) {
      sendToActiveTab({
        type: "OPEN_OVERLAY_STATUS",
        status: {
          state: "error",
          code: block.code,
          message: block.message,
          helpText: block.helpText,
          setupUrl: block.setupUrl || "",
          upgradeUrl: block.showPricing ? "/site/pricing.html" : ""
        }
      });
    }
    return;
  }

  if (shouldUseManualScanMode(currentTabContext)) {
    startManualScan(scanType).catch((error) => {
      activeManualScanRequestId = "";
      manualScanInProgress = false;
      setManualScanBusy(false, scanType);
      renderPopupState();
      statusEl.textContent = error?.message || "Could not scan the pasted job text.";
    });
    return;
  }

  if (currentTabContext?.safeCurrentJobMode) {
    startCurrentJobScan(scanType).catch((error) => {
      activeManualScanRequestId = "";
      currentJobScanInProgress = false;
      setCurrentJobScanBusy(false, scanType);
      renderPopupState();
      statusEl.textContent = error?.message || "Could not scan the active job posting.";
    });
    return;
  }

  scanTypeButton?.classList.add("is-loading");
  setDirectScanLaunchBusy(true, scanType);
  sendToActiveTab({ type: "OPEN_OVERLAY_AND_START_SCAN", scanType })
    .catch((error) => {
      statusEl.textContent = error?.message || "Open a specific job advert and try again.";
    })
    .finally(() => {
      scanTypeButton?.classList.remove("is-loading");
      setDirectScanLaunchBusy(false, scanType);
    });
}

async function startCurrentJobScan(scanType, options = {}) {
  const normalizedScanType = normalizeScanType(scanType);
  if (manualScanInProgress || currentJobScanInProgress || activeManualScanRequestId) return;
  const retryRequestId = RoleSiftShared.cleanText(options.requestId || "");
  if (pendingPopupScanRetry && pendingPopupScanRetry.requestId !== retryRequestId) {
    statusEl.textContent = "Check the pending scan status before starting another scan.";
    return;
  }
  const policySourceUrl = currentTabContext?.url || activeTabUrl || "";
  if (!isDirectScanAllowedUrl(policySourceUrl)) {
    openManualScanFallback();
    statusEl.textContent = "Direct capture isn’t available on this site. Paste the full job description instead.";
    return;
  }
  const accessBlock = scanBlockInfo(normalizedScanType, currentAccountStatus, {
    allowCachedReplay: Boolean(options.allowCachedReplay)
  });
  if (accessBlock) {
    statusEl.textContent = accessBlock.message;
    pricingButton.hidden = !accessBlock.showPricing;
    renderPopupState();
    return;
  }
  clearManualResultState({ clearInputs: false, resetScanType: false });
  selectedScanType = normalizedScanType;
  currentJobScanInProgress = true;
  manualResultActiveTab = "decision";
  const requestId = retryRequestId || createPopupRequestId();
  activeManualScanRequestId = requestId;
  activePopupScanPhase = "preparing";
  startScanLongRunningNotice(requestId);
  setCurrentJobScanBusy(true, normalizedScanType);
  statusEl.textContent = "";
  renderPopupState();
  await waitForPaint();

  const tab = await getActiveWebTab();
  if (!tab?.id) {
    activeManualScanRequestId = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    renderPopupState();
    statusEl.textContent = "No active tab found.";
    return;
  }
  if (!currentTabContext?.safeCurrentJobMode || isDirectScanAllowedUrl(tab.url || "")) {
    activeManualScanRequestId = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    renderPopupState();
    statusEl.textContent = "Private scan is only used for opened job description text on third-party job sites.";
    return;
  }
  const targetUrl = tab.url || activeTabUrl || currentTabContext?.url || "";
  if (isPopupScannerDebugEnabled()) resetScannerDebugState();
  recordScannerDebugStage("frontend", {
    scanButtonClicked: true,
    activeTabIdPresent: Boolean(tab.id),
    permissionModel: "activeTab",
    permissionMode: "activeTab",
    scanUserInitiated: true,
    activeTabAvailable: Boolean(tab.id),
    activeTabInjectionAttempted: false,
    activeTabInjectionSucceeded: false,
    runtimeInjectionAttempted: false,
    runtimeInjectionSucceeded: false,
    allFramesInjectionAttempted: false,
    frameResultCount: 0,
    pageAccessGranted: false,
    injectionErrorCode: "",
    injectionErrorMessage: "",
    permissionOrInjectionError: "",
    optionalHostPermissionRequired: false,
    optionalHostPermissionPattern: options.optionalHostPermissionPattern || "",
    optionalHostPermissionRequested: Boolean(options.retriedAfterPermission),
    optionalHostPermissionGranted: Boolean(options.retriedAfterPermission),
    injectionRetriedAfterPermission: Boolean(options.retriedAfterPermission),
    manualPasteFallbackShown: false,
    backendScanAttempted: false,
    scanHistorySaveAttempted: false,
    scanHistorySaveSucceeded: false,
    currentUrl: targetUrl,
    sourceUrl: targetUrl,
    provider: RoleSiftDomainPolicy.hostnameFromUrl(targetUrl || ""),
    scanDepth: normalizedScanType,
    extractionMessageSent: false,
    extractionResponseReceived: false,
    apiCallAttempted: false
  });
  debugPopupScanner("scan-button-clicked", {
    scanButtonClicked: true,
    currentUrl: targetUrl,
    providerDetected: RoleSiftDomainPolicy.hostnameFromUrl(targetUrl || ""),
    apiCallAttempted: false
  });
  let extracted = await tryExtractActiveJobWithTemporaryAccess(tab.id, targetUrl);
  if (activeManualScanRequestId !== requestId) return;

  if (!extracted?.ok || !extracted.job) {
    const rawMessage = extracted?.error || "RoleSift could not reach the active job text reader on this page.";
    const responseCode = String(extracted?.code || extracted?.actionRequiredCode || "").toUpperCase();
    const embeddedFrameOrigins = [
      ...(Array.isArray(extracted?.embeddedFrameOrigins) ? extracted.embeddedFrameOrigins : []),
      ...(Array.isArray(extracted?.readiness?.embeddedFrameOrigins) ? extracted.readiness.embeddedFrameOrigins : [])
    ];
    const permissionDescriptor = RoleSiftHostPermissions.permissionDescriptorForUrl(targetUrl, RoleSiftDomainPolicy, {
      additionalOrigins: embeddedFrameOrigins
    });
    const embeddedHostAccessRequired = permissionDescriptor.embeddedOriginPatterns.length > 0;
    const reportedHostPermissionRequired = Boolean(
      extracted?.optionalHostPermissionRequired ||
      extracted?.readiness?.optionalHostPermissionRequired ||
      embeddedHostAccessRequired
    );
    let currentHostAccessGranted = false;
    let requestedHostAccessGranted = false;
    if (reportedHostPermissionRequired && permissionDescriptor.originPattern) {
      try {
        currentHostAccessGranted = await RoleSiftHostPermissions.containsCurrentOrigin(chrome.permissions, permissionDescriptor);
        requestedHostAccessGranted = await RoleSiftHostPermissions.containsRequestedAccess(chrome.permissions, permissionDescriptor);
      } catch {
        currentHostAccessGranted = false;
        requestedHostAccessGranted = false;
      }
    }
    const hostPermissionRequired = reportedHostPermissionRequired && !requestedHostAccessGranted;
    const hostAccessStillBlocked = reportedHostPermissionRequired && requestedHostAccessGranted;
    const hostPermissionCanPrompt = hostPermissionRequired && !options.retriedAfterPermission;
    const optionalHostPermissionPattern = permissionDescriptor.requestPattern || extracted?.optionalHostPermissionPattern || extracted?.readiness?.optionalHostPermissionPattern || optionalHostPermissionPatternForUrl(targetUrl);
    const jobDescriptionUnavailable = responseCode === LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE ||
      String(extracted?.readiness?.actionRequiredCode || "").toUpperCase() === LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE;
    const message = hostPermissionRequired
      ? SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE
      : hostAccessStillBlocked
        ? SAFE_SCAN_GRANTED_HOST_STILL_BLOCKED_MESSAGE
        : jobDescriptionUnavailable ? linkedInUnavailableMessageForExtraction(extracted, rawMessage) : rawMessage;
    recordPreBackendScannerFailure({
      stage: hostPermissionRequired ? "permission" : "extraction",
      errorCode: responseCode || (hostPermissionRequired ? "HOST_PERMISSION_REQUIRED" : "NO_JOB_TEXT"),
      sourceUrl: targetUrl,
      provider: RoleSiftDomainPolicy.scannerProviderForUrl(targetUrl),
      scanType: normalizedScanType,
      requestId
    });
    const directJobOpenRequired = responseCode === LINKEDIN_OPEN_DIRECT_JOB_REQUIRED_CODE ||
      Boolean(extracted?.directJobOpenRequired || extracted?.readiness?.directJobOpenRequired);
    const directJobOpenIsOptional = responseCode === LINKEDIN_OPEN_DIRECT_JOB_OPTIONAL_CODE ||
      (!directJobOpenRequired && Boolean(extracted?.directJobOpenIsOptional || extracted?.readiness?.directJobOpenIsOptional));
    const directJobOpenOffered = directJobOpenRequired || directJobOpenIsOptional;
    const directJobUrl = directJobOpenOffered ? (extracted?.directJobUrl || extracted?.readiness?.directJobUrl || "") : "";
    const fallbackPrimaryAction = hostPermissionCanPrompt
      ? "allow_scan_on_site"
      : (extracted?.fallbackPrimaryAction || extracted?.readiness?.fallbackPrimaryAction || (directJobOpenRequired && directJobUrl ? "open_full_job_page" : "paste_job_description"));
    const fallbackSecondaryAction = extracted?.fallbackSecondaryAction || extracted?.readiness?.fallbackSecondaryAction || (directJobOpenOffered && fallbackPrimaryAction !== "open_full_job_page" ? "open_full_job_page" : "");
    const linkedInActiveJobMessage = /opened LinkedIn job description|LinkedIn job-list content|LinkedIn job text|job header/i.test(message);
    const frontendValidationResult = (extracted?.readiness?.warnings || []).some((reason) => /company_promo|company-promo|employee-count|alumni|company-profile|recommended|similar/i.test(reason))
      ? "company_promo_or_recommended_content"
      : extracted?.code || "rejected";
    recordScannerDebugStage("frontend", {
      frontendValidationResult,
      directJobUrl,
      directJobOpenRequired,
      directJobOpenIsOptional,
      directJobOpenReason: extracted?.directJobOpenReason || extracted?.readiness?.directJobOpenReason || "",
      actionRequiredCode: extracted?.actionRequiredCode || extracted?.readiness?.actionRequiredCode || "",
      userActionLabel: extracted?.userActionLabel || extracted?.readiness?.userActionLabel || "",
      directJobLayoutMode: extracted?.readiness?.directJobLayoutMode || "",
      activeContainerType: extracted?.readiness?.activeContainerType || "",
      rightColumnRequired: Boolean(extracted?.readiness?.rightColumnRequired),
      rightColumnSkippedReason: extracted?.readiness?.rightColumnSkippedReason || "",
      aboutTheJobSearchScope: extracted?.readiness?.aboutTheJobSearchScope || "",
      extractionMode: extracted?.readiness?.extractionMode || "",
      aboutAnchorSearchAttempted: Boolean(extracted?.readiness?.aboutAnchorSearchAttempted),
      aboutTheJobFound: Boolean(extracted?.readiness?.aboutTheJobFound),
      aboutTheJobAnchorPath: extracted?.readiness?.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: extracted?.readiness?.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: extracted?.readiness?.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: extracted?.readiness?.aboutTheJobAnchorVisibility || "",
      aboutAnchorOnlyNodeTextLength: Number(extracted?.readiness?.aboutAnchorOnlyNodeTextLength || 0),
      aboutTheJobSelectedParentPath: extracted?.readiness?.aboutTheJobSelectedParentPath || "",
      aboutTheJobSelectedParentTextLength: Number(extracted?.readiness?.aboutTheJobSelectedParentTextLength || 0),
      aboutTheJobParentCandidates: extracted?.readiness?.aboutTheJobParentCandidates || [],
      aboutTheJobContainerPath: extracted?.readiness?.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: extracted?.readiness?.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(extracted?.readiness?.aboutTheJobContainerTextLength || 0),
      originalLinkedInListUrlStored: Boolean(currentTabContext?.originalLinkedInListUrlStored),
      backToListAvailable: Boolean(currentTabContext?.backToListAvailable),
      permissionModel: extracted?.readiness?.permissionModel || extracted?.permissionModel || "activeTab",
      permissionMode: extracted?.readiness?.permissionMode || extracted?.permissionMode || "activeTab",
      scanUserInitiated: extracted?.readiness?.scanUserInitiated !== undefined ? Boolean(extracted.readiness.scanUserInitiated) : true,
      activeTabAvailable: extracted?.readiness?.activeTabAvailable !== undefined ? Boolean(extracted.readiness.activeTabAvailable) : Boolean(tab.id),
      runtimeInjectionAttempted: Boolean(extracted?.readiness?.runtimeInjectionAttempted || extracted?.runtimeInjectionAttempted),
      runtimeInjectionSucceeded: Boolean(extracted?.readiness?.runtimeInjectionSucceeded || extracted?.runtimeInjectionSucceeded),
      allFramesInjectionAttempted: Boolean(extracted?.readiness?.allFramesInjectionAttempted || extracted?.allFramesInjectionAttempted),
      frameResultCount: Number(extracted?.readiness?.frameResultCount || extracted?.frameResultCount || extracted?.readiness?.frameResponseCount || extracted?.frameResponseCount || 0),
      pageAccessGranted: Boolean(extracted?.readiness?.pageAccessGranted || extracted?.pageAccessGranted),
      injectionMode: extracted?.readiness?.injectionMode || extracted?.injectionMode || "runtime_scripting",
      activeTabInjectionAttempted: Boolean(extracted?.readiness?.activeTabInjectionAttempted || extracted?.activeTabInjectionAttempted),
      activeTabInjectionSucceeded: Boolean(extracted?.readiness?.activeTabInjectionSucceeded || extracted?.activeTabInjectionSucceeded),
      injectionErrorCode: extracted?.readiness?.injectionErrorCode || extracted?.injectionErrorCode || "",
      injectionErrorMessage: extracted?.readiness?.injectionErrorMessage || extracted?.injectionErrorMessage || "",
      permissionOrInjectionError: extracted?.readiness?.permissionOrInjectionError || extracted?.permissionOrInjectionError || "",
      optionalHostPermissionRequired: hostPermissionRequired,
      optionalHostPermissionPattern,
      currentHostPermissionAlreadyGranted: currentHostAccessGranted,
      requestedHostPermissionsAlreadyGranted: requestedHostAccessGranted,
      embeddedHostAccessRequired,
      embeddedFrameOrigins: permissionDescriptor.embeddedOriginPatterns,
      hostAccessStillBlocked,
      optionalHostPermissionScope: permissionDescriptor.scope,
      optionalHostPermissionProvider: permissionDescriptor.provider,
      optionalHostPermissionRequested: Boolean(extracted?.readiness?.optionalHostPermissionRequested || extracted?.optionalHostPermissionRequested || options.retriedAfterPermission),
      optionalHostPermissionGranted: Boolean(extracted?.readiness?.optionalHostPermissionGranted || extracted?.optionalHostPermissionGranted || options.retriedAfterPermission),
      injectionRetriedAfterPermission: Boolean(extracted?.readiness?.injectionRetriedAfterPermission || extracted?.injectionRetriedAfterPermission || options.retriedAfterPermission),
      manualPasteFallbackShown: true,
      scanHistorySaveAttempted: false,
      scanHistorySaveSucceeded: false,
      frameAwareExtractionAttempted: Boolean(extracted?.readiness?.frameAwareExtractionAttempted || extracted?.frameAwareExtractionAttempted),
      allFramesInjectionEnabled: Boolean(extracted?.readiness?.allFramesInjectionEnabled || extracted?.allFramesInjectionEnabled),
      frameResponsesReceived: Boolean(extracted?.readiness?.frameResponsesReceived || extracted?.frameResponsesReceived),
      frameResponseCount: Number(extracted?.readiness?.frameResponseCount || extracted?.frameResponseCount || 0),
      topFrameContainsAboutJob: Boolean(extracted?.readiness?.topFrameContainsAboutJob || extracted?.topFrameContainsAboutJob),
      childFrameContainsAboutJob: Boolean(extracted?.readiness?.childFrameContainsAboutJob || extracted?.childFrameContainsAboutJob),
      iframeProbeDetected: Boolean(extracted?.readiness?.iframeProbeDetected || extracted?.iframeProbeDetected),
      iframeProbeCount: Number(extracted?.readiness?.iframeProbeCount || extracted?.iframeProbeCount || 0),
      selectedFrameId: extracted?.readiness?.selectedFrameId || extracted?.selectedFrameId || "",
      selectedFrameUrl: extracted?.readiness?.selectedFrameUrl || extracted?.selectedFrameUrl || "",
      selectedFrameReason: extracted?.readiness?.selectedFrameReason || extracted?.selectedFrameReason || "",
      frameAggregationStatus: extracted?.readiness?.frameAggregationStatus || extracted?.frameAggregationStatus || "",
      frameAggregationRejectionReasons: extracted?.readiness?.frameAggregationRejectionReasons || extracted?.frameAggregationRejectionReasons || [],
      selectedCardExtractionAttempted: Boolean(extracted?.readiness?.selectedCardExtractionAttempted || extracted?.selectedCardExtractionAttempted),
      selectedCardTitle: extracted?.readiness?.selectedCardTitle || extracted?.selectedCardTitle || "",
      selectedCardCompany: extracted?.readiness?.selectedCardCompany || extracted?.selectedCardCompany || "",
      selectedCardLocation: extracted?.readiness?.selectedCardLocation || extracted?.selectedCardLocation || "",
      selectedCardJobId: extracted?.readiness?.selectedCardJobId || extracted?.selectedCardJobId || "",
      currentJobIdFromUrl: extracted?.readiness?.currentJobIdFromUrl || extracted?.currentJobIdFromUrl || "",
      selectedCardCurrentJobIdMismatch: Boolean(extracted?.readiness?.selectedCardCurrentJobIdMismatch || extracted?.selectedCardCurrentJobIdMismatch),
      finalMergedTitle: extracted?.readiness?.finalMergedTitle || extracted?.finalMergedTitle || "",
      finalMergedCompany: extracted?.readiness?.finalMergedCompany || extracted?.finalMergedCompany || "",
      finalMergedLocation: extracted?.readiness?.finalMergedLocation || extracted?.finalMergedLocation || "",
      finalMergedDescriptionLength: Number(extracted?.readiness?.finalMergedDescriptionLength || extracted?.finalMergedDescriptionLength || 0),
      backendScanAttempted: Boolean(extracted?.readiness?.backendScanAttempted || extracted?.backendScanAttempted),
      backendResolveAttempted: Boolean(extracted?.readiness?.backendResolveAttempted || extracted?.backendResolveAttempted),
      recoveryUiShown: true,
      finalAutoScanState: extracted?.finalAutoScanState || extracted?.readiness?.finalAutoScanState || (jobDescriptionUnavailable ? "job_description_unavailable" : ""),
      fallbackPrimaryAction,
      fallbackSecondaryAction,
      postWaitCandidateClassifications: extracted?.postWaitCandidateClassifications || extracted?.readiness?.postWaitCandidateClassifications || [],
      jobDescriptionUnavailableReason: extracted?.jobDescriptionUnavailableReason || extracted?.readiness?.jobDescriptionUnavailableReason || "",
      clipboardPasteAvailable: clipboardPasteAvailable(),
      manualPasteCtaShown: true,
      frontendContaminationDetected: frontendValidationResult === "company_promo_or_recommended_content",
      frontendContaminationReasons: extracted?.readiness?.warnings || [],
      apiCallAttempted: false
    });
    recordContentDebugFromBlockedExtraction(extracted, targetUrl, message);
    debugPopupScanner("extraction-blocked", {
      contentScriptLoaded: String(extracted?.code || "") !== "ACTIVE_TAB_ACCESS_FAILED",
      extractorFunctionCalled: Boolean(extracted),
      currentUrl: targetUrl,
      confidence: extracted?.readiness?.confidence || "",
      directJobOpenRequired,
      directJobOpenIsOptional,
      directJobUrl,
      rejectionReasons: extracted?.readiness?.confidenceReasons || [],
      contaminationReasons: extracted?.readiness?.warnings || [],
      finalAutoScanState: extracted?.finalAutoScanState || extracted?.readiness?.finalAutoScanState || (jobDescriptionUnavailable ? "job_description_unavailable" : ""),
      fallbackPrimaryAction: extracted?.fallbackPrimaryAction || extracted?.readiness?.fallbackPrimaryAction || "",
      fallbackSecondaryAction: extracted?.fallbackSecondaryAction || extracted?.readiness?.fallbackSecondaryAction || "",
      postWaitCandidateClassifications: extracted?.postWaitCandidateClassifications || extracted?.readiness?.postWaitCandidateClassifications || [],
      jobDescriptionUnavailableReason: extracted?.jobDescriptionUnavailableReason || extracted?.readiness?.jobDescriptionUnavailableReason || "",
      clipboardPasteAvailable: clipboardPasteAvailable(),
      manualPasteCtaShown: true,
      permissionModel: extracted?.readiness?.permissionModel || extracted?.permissionModel || "activeTab",
      scanUserInitiated: true,
      activeTabAvailable: Boolean(tab.id),
      activeTabInjectionAttempted: Boolean(extracted?.readiness?.activeTabInjectionAttempted || extracted?.activeTabInjectionAttempted),
      activeTabInjectionSucceeded: Boolean(extracted?.readiness?.activeTabInjectionSucceeded || extracted?.activeTabInjectionSucceeded),
      runtimeInjectionAttempted: Boolean(extracted?.readiness?.runtimeInjectionAttempted || extracted?.runtimeInjectionAttempted),
      runtimeInjectionSucceeded: Boolean(extracted?.readiness?.runtimeInjectionSucceeded || extracted?.runtimeInjectionSucceeded),
      allFramesInjectionAttempted: Boolean(extracted?.readiness?.allFramesInjectionAttempted || extracted?.allFramesInjectionAttempted),
      frameResultCount: Number(extracted?.readiness?.frameResultCount || extracted?.frameResultCount || extracted?.readiness?.frameResponseCount || extracted?.frameResponseCount || 0),
      pageAccessGranted: Boolean(extracted?.readiness?.pageAccessGranted || extracted?.pageAccessGranted),
      injectionErrorCode: extracted?.readiness?.injectionErrorCode || extracted?.injectionErrorCode || "",
      injectionErrorMessage: extracted?.readiness?.injectionErrorMessage || extracted?.injectionErrorMessage || "",
      permissionOrInjectionError: extracted?.readiness?.permissionOrInjectionError || extracted?.permissionOrInjectionError || "",
      optionalHostPermissionRequired: hostPermissionRequired,
      optionalHostPermissionPattern,
      currentHostPermissionAlreadyGranted: currentHostAccessGranted,
      requestedHostPermissionsAlreadyGranted: requestedHostAccessGranted,
      embeddedHostAccessRequired,
      embeddedFrameOrigins: permissionDescriptor.embeddedOriginPatterns,
      hostAccessStillBlocked,
      optionalHostPermissionScope: permissionDescriptor.scope,
      optionalHostPermissionProvider: permissionDescriptor.provider,
      optionalHostPermissionRequested: Boolean(extracted?.readiness?.optionalHostPermissionRequested || extracted?.optionalHostPermissionRequested),
      optionalHostPermissionGranted: Boolean(extracted?.readiness?.optionalHostPermissionGranted || extracted?.optionalHostPermissionGranted),
      injectionRetriedAfterPermission: Boolean(extracted?.readiness?.injectionRetriedAfterPermission || extracted?.injectionRetriedAfterPermission),
      finalFailureLayer: "content",
      finalFailureCode: extracted?.code || "",
      finalFailureReason: message,
      contentExtractorStatus: "blocked",
      finalPayloadKeys: [],
      apiCallAttempted: false,
      error: message
    });
    statusEl.textContent = "";
    activeManualScanRequestId = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    currentTabContext = {
      ...currentTabContext,
      ...(extracted?.readiness || {}),
      scanCurrentJobAvailable: false,
      canScanCurrentJob: false,
      originalLinkedInListUrl: currentTabContext?.originalLinkedInListUrl || "",
      originalLinkedInListUrlStored: Boolean(currentTabContext?.originalLinkedInListUrlStored),
      backToListAvailable: Boolean(currentTabContext?.backToListAvailable),
      backToListUrl: currentTabContext?.backToListUrl || "",
      descriptionState: extracted?.readiness?.descriptionState || currentTabContext.descriptionState || "unknown",
      finalAutoScanState: extracted?.finalAutoScanState || extracted?.readiness?.finalAutoScanState || (jobDescriptionUnavailable ? "job_description_unavailable" : ""),
      fallbackPrimaryAction,
      fallbackSecondaryAction,
      jobDescriptionUnavailableReason: extracted?.jobDescriptionUnavailableReason || extracted?.readiness?.jobDescriptionUnavailableReason || "",
      clipboardPasteAvailable: clipboardPasteAvailable(),
      manualPasteCtaShown: true,
      warning: jobDescriptionUnavailable || directJobOpenRequired ? message : linkedInActiveJobMessage ? message : READ_MORE_QUALITY_HINT
    };
    renderPopupState();
    renderManualResult({
      ok: false,
      title: hostPermissionRequired ? "Permission needed to scan this site" : hostAccessStillBlocked ? "Chrome blocked part of this page" : jobDescriptionUnavailable ? "LinkedIn job description unavailable" : directJobOpenRequired ? "Open full LinkedIn job page" : linkedInActiveJobMessage || directJobOpenIsOptional ? "LinkedIn job description not found" : "Couldn\u2019t detect the job description",
      message: message || "Open the full job description, then try again.",
      helpText: hostPermissionRequired ? SAFE_SCAN_HOST_PERMISSION_MESSAGE : linkedInRecoveryIdentityText(extracted) || (directJobOpenRequired ? "Open the full LinkedIn job page to scan the selected role. Manual paste is still available." : directJobOpenIsOptional || jobDescriptionUnavailable ? "Paste the job description to scan it. Opening the full LinkedIn job page is optional." : "If this site blocks detection, paste the job description manually."),
      fallbackActions: !directJobOpenRequired,
      directJobOpenIsOptional,
      directJobUrl,
      backToListUrl: currentTabContext?.backToListUrl || "",
      clipboardPasteAvailable: clipboardPasteAvailable(),
      fallbackPrimaryAction,
      fallbackSecondaryAction,
      allowSitePermission: hostPermissionCanPrompt,
      optionalHostPermissionPattern,
      optionalHostPermissionDescriptor: permissionDescriptor,
      optionalHostAccessPrechecked: reportedHostPermissionRequired,
      manualPasteCtaShown: true
    });
    return;
  }

  const requestContextKey = manualScanContextKey(currentTabContext);
  const sourceUrl = RoleSiftShared.cleanText(extracted.job.sourceUrl || tab.url || activeTabUrl || "");
  const sourceDomain = RoleSiftDomainPolicy.hostnameFromUrl(sourceUrl || activeTabUrl || "");
  const job = {
    ...extracted.job,
    sourceUrl,
    applicationUrl: sourceUrl,
    sourceDomain,
    sourceMode: RoleSiftDomainPolicy.SOURCE_MODES.userInitiatedExpandedCurrentJobScan,
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: extracted.job.descriptionState || extracted.job.description_state || extracted.readiness?.descriptionState || "unknown",
    scanQuality: extracted.job.scanQuality || extracted.job.scan_quality || extracted.readiness?.scanQuality || "partial_or_uncertain",
    extractionMethod: extracted.job.extractionMethod || extracted.job.extraction_method || "user_initiated_expanded_dom",
    permissionMode: extracted.job.permissionMode || extracted.job.permissionModel || extracted.readiness?.permissionMode || "activeTab",
    permissionModel: extracted.job.permissionModel || extracted.readiness?.permissionModel || "activeTab",
    scanUserInitiated: extracted.job.scanUserInitiated !== undefined ? Boolean(extracted.job.scanUserInitiated) : true,
    activeTabAvailable: extracted.job.activeTabAvailable !== undefined ? Boolean(extracted.job.activeTabAvailable) : Boolean(tab.id),
    activeTabInjectionAttempted: Boolean(extracted.job.activeTabInjectionAttempted || extracted.readiness?.activeTabInjectionAttempted),
    activeTabInjectionSucceeded: Boolean(extracted.job.activeTabInjectionSucceeded || extracted.readiness?.activeTabInjectionSucceeded),
    runtimeInjectionAttempted: Boolean(extracted.job.runtimeInjectionAttempted || extracted.readiness?.runtimeInjectionAttempted),
    runtimeInjectionSucceeded: Boolean(extracted.job.runtimeInjectionSucceeded || extracted.readiness?.runtimeInjectionSucceeded),
    allFramesInjectionAttempted: Boolean(extracted.job.allFramesInjectionAttempted || extracted.readiness?.allFramesInjectionAttempted),
    frameResultCount: Number(extracted.job.frameResultCount || extracted.readiness?.frameResultCount || extracted.job.frameResponseCount || extracted.readiness?.frameResponseCount || 0),
    pageAccessGranted: Boolean(extracted.job.pageAccessGranted || extracted.readiness?.pageAccessGranted),
    injectionMode: extracted.job.injectionMode || extracted.readiness?.injectionMode || "runtime_scripting",
    injectionErrorCode: extracted.job.injectionErrorCode || extracted.readiness?.injectionErrorCode || "",
    injectionErrorMessage: extracted.job.injectionErrorMessage || extracted.readiness?.injectionErrorMessage || "",
    permissionOrInjectionError: extracted.job.permissionOrInjectionError || extracted.readiness?.permissionOrInjectionError || "",
    optionalHostPermissionRequired: Boolean(extracted.job.optionalHostPermissionRequired || extracted.readiness?.optionalHostPermissionRequired),
    optionalHostPermissionPattern: extracted.job.optionalHostPermissionPattern || extracted.readiness?.optionalHostPermissionPattern || "",
    optionalHostPermissionRequested: Boolean(extracted.job.optionalHostPermissionRequested || extracted.readiness?.optionalHostPermissionRequested),
    optionalHostPermissionGranted: Boolean(extracted.job.optionalHostPermissionGranted || extracted.readiness?.optionalHostPermissionGranted),
    injectionRetriedAfterPermission: Boolean(extracted.job.injectionRetriedAfterPermission || extracted.readiness?.injectionRetriedAfterPermission),
    manualPasteFallbackShown: false,
    backendScanAttempted: false,
    scanHistorySaveAttempted: false,
    scanHistorySaveSucceeded: false,
    ...(isPopupScannerDebugEnabled() ? { debugScanner: scannerDebugEnvelope() } : {})
  };
  const scanContext = RoleSiftScanContext.create({
    tabId: tab.id,
    frameId: Number(job.selectedFrameId || extracted.readiness?.selectedFrameId || 0),
    url: sourceUrl,
    sourceRoute: "popup_current_job",
    requestId,
    job
  });
  const canonicalDescription = RoleSiftShared.cleanText(job.description || job.rawText || "");
  const frontendContamination = detectLinkedInFrontendContamination(canonicalDescription, job);
  if (frontendContamination.detected) {
    recordPreBackendScannerFailure({
      stage: "validation",
      errorCode: "JOB_TEXT_INVALID",
      sourceUrl,
      provider: job.provider || sourceDomain,
      scanType: normalizedScanType,
      requestId,
      jobChars: canonicalDescription.length
    });
    recordScannerDebugStage("frontend", {
      extractionResponseReceived: true,
      responseKeys: Object.keys(extracted || {}).sort(),
      normalisedPayloadKeys: Object.keys(job).sort(),
      jobTitle: job.title || job.jobTitle || "",
      companyName: job.company || job.companyName || "",
      provider: job.provider || sourceDomain,
      sourceUrl,
      scanDepth: normalizedScanType,
      jobDescriptionLength: canonicalDescription.length,
      jobDescriptionPreview: canonicalDescription ? "[redacted]" : "",
      frontendValidationResult: "company_promo_or_recommended_content",
      frontendContaminationDetected: true,
      frontendContaminationScore: frontendContamination.score,
      frontendContaminationReasons: frontendContamination.reasons,
      frontendWeakJobSignalsDetected: Boolean(frontendContamination.weakJobSignalsDetected),
      frontendWeakJobSignalReasons: frontendContamination.weakJobSignalReasons || [],
      employerOverviewDetected: Boolean(frontendContamination.employerOverviewDetected),
      employerOverviewReasons: frontendContamination.employerOverviewReasons || [],
      roleSpecSignalCount: frontendContamination.roleSpecSignalCount || 0,
      roleSpecSignalScore: frontendContamination.roleSpecSignalScore || 0,
      roleSpecSignals: frontendContamination.roleSpecSignals || [],
      selectedExtractionPath: job.selectedExtractionPath || extracted.readiness?.selectedExtractionPath || "",
      candidateCount: Number(extracted.readiness?.candidateCount || 0),
      rejectedCandidateCount: Number(job.rejectedCandidateCount || extracted.readiness?.rejectedCandidateCount || 0),
      topCandidatePreviews: job.topCandidatePreviews || extracted.readiness?.topCandidatePreviews || [],
      topCandidateScores: job.topCandidateScores || extracted.readiness?.topCandidateScores || [],
      topCandidateTypes: job.topCandidateTypes || extracted.readiness?.topCandidateTypes || [],
      topRejectedCandidateReasons: job.topRejectedCandidateReasons || extracted.readiness?.topRejectedCandidateReasons || [],
      topRejectedCandidatePreview: job.topRejectedCandidatePreview || extracted.readiness?.topRejectedCandidatePreview || "",
      selectedCandidatePositiveReasons: job.selectedCandidatePositiveReasons || extracted.readiness?.selectedCandidatePositiveReasons || [],
      selectedCandidateNegativeReasons: job.selectedCandidateNegativeReasons || extracted.readiness?.selectedCandidateNegativeReasons || [],
      selectedCandidateRejectionReasons: job.selectedCandidateRejectionReasons || extracted.readiness?.selectedCandidateRejectionReasons || [],
      directJobLayoutMode: job.directJobLayoutMode || extracted.readiness?.directJobLayoutMode || "",
      activeContainerType: job.activeContainerType || extracted.readiness?.activeContainerType || "",
      rightColumnRequired: Boolean(job.rightColumnRequired || extracted.readiness?.rightColumnRequired),
      rightColumnSkippedReason: job.rightColumnSkippedReason || extracted.readiness?.rightColumnSkippedReason || "",
      aboutTheJobSearchScope: job.aboutTheJobSearchScope || extracted.readiness?.aboutTheJobSearchScope || "",
      extractionMode: job.extractionMode || extracted.readiness?.extractionMode || "",
      aboutAnchorSearchAttempted: Boolean(job.aboutAnchorSearchAttempted || extracted.readiness?.aboutAnchorSearchAttempted),
      aboutTheJobFound: Boolean(job.aboutTheJobFound || extracted.readiness?.aboutTheJobFound),
      aboutTheJobAnchorPath: job.aboutTheJobAnchorPath || extracted.readiness?.aboutTheJobAnchorPath || "",
      aboutTheJobAnchorPreview: job.aboutTheJobAnchorPreview || extracted.readiness?.aboutTheJobAnchorPreview || "",
      aboutTheJobAnchorBoundingBox: job.aboutTheJobAnchorBoundingBox || extracted.readiness?.aboutTheJobAnchorBoundingBox || null,
      aboutTheJobAnchorVisibility: job.aboutTheJobAnchorVisibility || extracted.readiness?.aboutTheJobAnchorVisibility || "",
      aboutTheJobContainerPath: job.aboutTheJobContainerPath || extracted.readiness?.aboutTheJobContainerPath || "",
      aboutTheJobContainerTag: job.aboutTheJobContainerTag || extracted.readiness?.aboutTheJobContainerTag || "",
      aboutTheJobContainerTextLength: Number(job.aboutTheJobContainerTextLength || extracted.readiness?.aboutTheJobContainerTextLength || 0),
      originalLinkedInListUrlStored: Boolean(currentTabContext?.originalLinkedInListUrlStored),
      backToListAvailable: Boolean(currentTabContext?.backToListAvailable),
      permissionModel: job.permissionModel || extracted.readiness?.permissionModel || "activeTab",
      permissionMode: job.permissionMode || extracted.readiness?.permissionMode || "activeTab",
      scanUserInitiated: job.scanUserInitiated !== undefined ? Boolean(job.scanUserInitiated) : true,
      activeTabAvailable: job.activeTabAvailable !== undefined ? Boolean(job.activeTabAvailable) : Boolean(tab.id),
      runtimeInjectionAttempted: Boolean(job.runtimeInjectionAttempted || extracted.readiness?.runtimeInjectionAttempted),
      runtimeInjectionSucceeded: Boolean(job.runtimeInjectionSucceeded || extracted.readiness?.runtimeInjectionSucceeded),
      allFramesInjectionAttempted: Boolean(job.allFramesInjectionAttempted || extracted.readiness?.allFramesInjectionAttempted),
      frameResultCount: Number(job.frameResultCount || extracted.readiness?.frameResultCount || job.frameResponseCount || extracted.readiness?.frameResponseCount || 0),
      pageAccessGranted: Boolean(job.pageAccessGranted || extracted.readiness?.pageAccessGranted),
      injectionMode: job.injectionMode || extracted.readiness?.injectionMode || "runtime_scripting",
      permissionOrInjectionError: job.permissionOrInjectionError || extracted.readiness?.permissionOrInjectionError || "",
      manualPasteFallbackShown: true,
      scanHistorySaveAttempted: false,
      scanHistorySaveSucceeded: false,
      finalFailureLayer: "frontend",
      finalFailureCode: "LINKEDIN_FRONTEND_CONTAMINATION",
      finalFailureReason: frontendContamination.reasons.join(", "),
      apiCallAttempted: false
    });
    activeManualScanRequestId = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    renderPopupState();
    renderManualResult({
      ok: false,
      title: "Job description not captured",
      message: "The detected LinkedIn text looked like company information rather than the active job description.",
      helpText: "Open the full job description, then try again, or paste it manually.",
      fallbackActions: true
    });
    return;
  }
  recordScannerDebugStage("frontend", {
    extractionResponseReceived: true,
    responseKeys: Object.keys(extracted || {}).sort(),
    normalisedPayloadKeys: Object.keys(job).sort(),
    jobTitle: job.title || job.jobTitle || "",
    companyName: job.company || job.companyName || "",
    provider: job.provider || sourceDomain,
    sourceUrl,
    scanDepth: normalizedScanType,
    jobDescriptionLength: canonicalDescription.length,
    jobDescriptionPreview: canonicalDescription ? "[redacted]" : "",
    frontendValidationResult: canonicalDescription.length >= 500 ? "ready" : "weak_or_short",
    frontendWeakJobSignalsDetected: false,
    frontendWeakJobSignalReasons: [],
    employerOverviewDetected: false,
    employerOverviewReasons: [],
    roleSpecSignalCount: frontendContamination.roleSpecSignalCount || 0,
    roleSpecSignalScore: frontendContamination.roleSpecSignalScore || 0,
    roleSpecSignals: frontendContamination.roleSpecSignals || [],
    frontendContaminationDetected: false,
    frontendContaminationReasons: [],
    selectedExtractionPath: job.selectedExtractionPath || extracted.readiness?.selectedExtractionPath || "",
    rejectedCandidateCount: Number(job.rejectedCandidateCount || extracted.readiness?.rejectedCandidateCount || 0),
    topCandidatePreviews: job.topCandidatePreviews || extracted.readiness?.topCandidatePreviews || [],
    topCandidateScores: job.topCandidateScores || extracted.readiness?.topCandidateScores || [],
    topCandidateTypes: job.topCandidateTypes || extracted.readiness?.topCandidateTypes || [],
    topRejectedCandidateReasons: job.topRejectedCandidateReasons || extracted.readiness?.topRejectedCandidateReasons || [],
    topRejectedCandidatePreview: job.topRejectedCandidatePreview || extracted.readiness?.topRejectedCandidatePreview || "",
    selectedCandidatePositiveReasons: job.selectedCandidatePositiveReasons || extracted.readiness?.selectedCandidatePositiveReasons || [],
    selectedCandidateNegativeReasons: job.selectedCandidateNegativeReasons || extracted.readiness?.selectedCandidateNegativeReasons || [],
    selectedCandidateRejectionReasons: job.selectedCandidateRejectionReasons || extracted.readiness?.selectedCandidateRejectionReasons || [],
    directJobLayoutMode: job.directJobLayoutMode || extracted.readiness?.directJobLayoutMode || "",
    activeContainerType: job.activeContainerType || extracted.readiness?.activeContainerType || "",
    rightColumnRequired: Boolean(job.rightColumnRequired || extracted.readiness?.rightColumnRequired),
    rightColumnSkippedReason: job.rightColumnSkippedReason || extracted.readiness?.rightColumnSkippedReason || "",
    aboutTheJobSearchScope: job.aboutTheJobSearchScope || extracted.readiness?.aboutTheJobSearchScope || "",
    extractionMode: job.extractionMode || extracted.readiness?.extractionMode || "",
    aboutAnchorSearchAttempted: Boolean(job.aboutAnchorSearchAttempted || extracted.readiness?.aboutAnchorSearchAttempted),
    aboutTheJobFound: Boolean(job.aboutTheJobFound || extracted.readiness?.aboutTheJobFound),
    aboutTheJobAnchorPath: job.aboutTheJobAnchorPath || extracted.readiness?.aboutTheJobAnchorPath || "",
    aboutTheJobAnchorPreview: job.aboutTheJobAnchorPreview || extracted.readiness?.aboutTheJobAnchorPreview || "",
    aboutTheJobAnchorBoundingBox: job.aboutTheJobAnchorBoundingBox || extracted.readiness?.aboutTheJobAnchorBoundingBox || null,
    aboutTheJobAnchorVisibility: job.aboutTheJobAnchorVisibility || extracted.readiness?.aboutTheJobAnchorVisibility || "",
    aboutTheJobContainerPath: job.aboutTheJobContainerPath || extracted.readiness?.aboutTheJobContainerPath || "",
    aboutTheJobContainerTag: job.aboutTheJobContainerTag || extracted.readiness?.aboutTheJobContainerTag || "",
    aboutTheJobContainerTextLength: Number(job.aboutTheJobContainerTextLength || extracted.readiness?.aboutTheJobContainerTextLength || 0),
    permissionModel: job.permissionModel || extracted.readiness?.permissionModel || "activeTab",
    permissionMode: job.permissionMode || extracted.readiness?.permissionMode || "activeTab",
    scanUserInitiated: job.scanUserInitiated !== undefined ? Boolean(job.scanUserInitiated) : true,
    activeTabAvailable: job.activeTabAvailable !== undefined ? Boolean(job.activeTabAvailable) : Boolean(tab.id),
    activeTabInjectionAttempted: Boolean(job.activeTabInjectionAttempted || extracted.readiness?.activeTabInjectionAttempted),
    activeTabInjectionSucceeded: Boolean(job.activeTabInjectionSucceeded || extracted.readiness?.activeTabInjectionSucceeded),
    runtimeInjectionAttempted: Boolean(job.runtimeInjectionAttempted || extracted.readiness?.runtimeInjectionAttempted),
    runtimeInjectionSucceeded: Boolean(job.runtimeInjectionSucceeded || extracted.readiness?.runtimeInjectionSucceeded),
    allFramesInjectionAttempted: Boolean(job.allFramesInjectionAttempted || extracted.readiness?.allFramesInjectionAttempted),
    frameResultCount: Number(job.frameResultCount || extracted.readiness?.frameResultCount || job.frameResponseCount || extracted.readiness?.frameResponseCount || 0),
    pageAccessGranted: Boolean(job.pageAccessGranted || extracted.readiness?.pageAccessGranted),
    injectionMode: job.injectionMode || extracted.readiness?.injectionMode || "runtime_scripting",
    injectionErrorCode: job.injectionErrorCode || extracted.readiness?.injectionErrorCode || "",
    injectionErrorMessage: job.injectionErrorMessage || extracted.readiness?.injectionErrorMessage || "",
    permissionOrInjectionError: job.permissionOrInjectionError || extracted.readiness?.permissionOrInjectionError || "",
    optionalHostPermissionRequired: Boolean(job.optionalHostPermissionRequired || extracted.readiness?.optionalHostPermissionRequired),
    optionalHostPermissionPattern: job.optionalHostPermissionPattern || extracted.readiness?.optionalHostPermissionPattern || "",
    optionalHostPermissionRequested: Boolean(job.optionalHostPermissionRequested || extracted.readiness?.optionalHostPermissionRequested),
    optionalHostPermissionGranted: Boolean(job.optionalHostPermissionGranted || extracted.readiness?.optionalHostPermissionGranted),
    injectionRetriedAfterPermission: Boolean(job.injectionRetriedAfterPermission || extracted.readiness?.injectionRetriedAfterPermission),
    manualPasteFallbackShown: Boolean(job.manualPasteFallbackShown || extracted.readiness?.manualPasteFallbackShown),
    scanHistorySaveAttempted: false,
    scanHistorySaveSucceeded: false,
    frameAwareExtractionAttempted: Boolean(job.frameAwareExtractionAttempted || extracted.readiness?.frameAwareExtractionAttempted),
    allFramesInjectionEnabled: Boolean(job.allFramesInjectionEnabled || extracted.readiness?.allFramesInjectionEnabled),
    frameResponsesReceived: Boolean(job.frameResponsesReceived || extracted.readiness?.frameResponsesReceived),
    frameResponseCount: Number(job.frameResponseCount || extracted.readiness?.frameResponseCount || 0),
    topFrameContainsAboutJob: Boolean(job.topFrameContainsAboutJob || extracted.readiness?.topFrameContainsAboutJob),
    childFrameContainsAboutJob: Boolean(job.childFrameContainsAboutJob || extracted.readiness?.childFrameContainsAboutJob),
    iframeProbeDetected: Boolean(job.iframeProbeDetected || extracted.readiness?.iframeProbeDetected),
    iframeProbeCount: Number(job.iframeProbeCount || extracted.readiness?.iframeProbeCount || 0),
    selectedFrameId: job.selectedFrameId || extracted.readiness?.selectedFrameId || "",
    selectedFrameUrl: job.selectedFrameUrl || extracted.readiness?.selectedFrameUrl || "",
    selectedFrameReason: job.selectedFrameReason || extracted.readiness?.selectedFrameReason || "",
    frameAggregationStatus: job.frameAggregationStatus || extracted.readiness?.frameAggregationStatus || "",
    frameAggregationRejectionReasons: job.frameAggregationRejectionReasons || extracted.readiness?.frameAggregationRejectionReasons || [],
    selectedCardExtractionAttempted: Boolean(job.selectedCardExtractionAttempted || extracted.readiness?.selectedCardExtractionAttempted),
    selectedCardTitle: job.selectedCardTitle || extracted.readiness?.selectedCardTitle || "",
    selectedCardCompany: job.selectedCardCompany || extracted.readiness?.selectedCardCompany || "",
    selectedCardLocation: job.selectedCardLocation || extracted.readiness?.selectedCardLocation || "",
    selectedCardJobId: job.selectedCardJobId || extracted.readiness?.selectedCardJobId || "",
    currentJobIdFromUrl: job.currentJobIdFromUrl || extracted.readiness?.currentJobIdFromUrl || "",
    selectedCardCurrentJobIdMismatch: Boolean(job.selectedCardCurrentJobIdMismatch || extracted.readiness?.selectedCardCurrentJobIdMismatch),
    finalMergedTitle: job.finalMergedTitle || extracted.readiness?.finalMergedTitle || "",
    finalMergedCompany: job.finalMergedCompany || extracted.readiness?.finalMergedCompany || "",
    finalMergedLocation: job.finalMergedLocation || extracted.readiness?.finalMergedLocation || "",
    finalMergedDescriptionLength: Number(job.finalMergedDescriptionLength || extracted.readiness?.finalMergedDescriptionLength || 0),
    originalLinkedInListUrlStored: Boolean(currentTabContext?.originalLinkedInListUrlStored),
    backToListAvailable: Boolean(currentTabContext?.backToListAvailable),
    apiCallAttempted: false
  });
  debugPopupScanner("scan-payload-built", {
    contentScriptLoaded: true,
    extractorFunctionCalled: true,
    currentUrl: sourceUrl,
    finalPayloadKeys: Object.keys(job).sort(),
    titleFound: Boolean(job.title || job.jobTitle),
    companyFound: Boolean(job.company || job.companyName),
    locationFound: Boolean(job.location),
    descriptionLength: RoleSiftShared.cleanText(job.description || job.rawText || "").length,
    descriptionPreview: RoleSiftShared.cleanText(job.description || job.rawText || "") ? "[redacted]" : "",
    confidence: job.confidence || "",
    permissionModel: job.permissionModel || "activeTab",
    scanUserInitiated: Boolean(job.scanUserInitiated),
    activeTabAvailable: Boolean(job.activeTabAvailable),
    activeTabInjectionAttempted: Boolean(job.activeTabInjectionAttempted),
    activeTabInjectionSucceeded: Boolean(job.activeTabInjectionSucceeded),
    runtimeInjectionAttempted: Boolean(job.runtimeInjectionAttempted),
    runtimeInjectionSucceeded: Boolean(job.runtimeInjectionSucceeded),
    allFramesInjectionAttempted: Boolean(job.allFramesInjectionAttempted),
    frameResultCount: Number(job.frameResultCount || job.frameResponseCount || 0),
    pageAccessGranted: Boolean(job.pageAccessGranted),
    injectionErrorCode: job.injectionErrorCode || "",
    injectionErrorMessage: job.injectionErrorMessage || "",
    optionalHostPermissionRequired: Boolean(job.optionalHostPermissionRequired),
    optionalHostPermissionPattern: job.optionalHostPermissionPattern || "",
    optionalHostPermissionRequested: Boolean(job.optionalHostPermissionRequested),
    optionalHostPermissionGranted: Boolean(job.optionalHostPermissionGranted),
    injectionRetriedAfterPermission: Boolean(job.injectionRetriedAfterPermission),
    apiCallAttempted: false
  });

  let response;
  try {
    if (!await revalidateCurrentJobScanContext(scanContext)) {
      discardPopupStaleScan(requestId, normalizedScanType, false);
      return;
    }
    if (activeManualScanRequestId !== requestId) return;
    activePopupScanPhase = "submitted";
    job.backendScanAttempted = true;
    recordScannerDebugStage("frontend", {
      backendScanAttempted: true,
      apiCallAttempted: true,
      scanHistorySaveAttempted: false,
      scanHistorySaveSucceeded: false
    });
    debugPopupScanner("scan-api-call-attempted", {
      currentUrl: sourceUrl,
      backendScanAttempted: true,
      permissionModel: job.permissionModel || "activeTab",
      activeTabInjectionAttempted: Boolean(job.activeTabInjectionAttempted),
      activeTabInjectionSucceeded: Boolean(job.activeTabInjectionSucceeded),
      optionalHostPermissionRequested: Boolean(job.optionalHostPermissionRequested),
      optionalHostPermissionGranted: Boolean(job.optionalHostPermissionGranted),
      injectionRetriedAfterPermission: Boolean(job.injectionRetriedAfterPermission),
      scanHistorySaveAttempted: false,
      scanHistorySaveSucceeded: false,
      apiCallAttempted: true,
      finalPayloadKeys: Object.keys(job).sort()
    });
    response = await sendRuntimeMessageWithTimeout({
      type: "SCAN_JOB",
      scanContext,
      job,
      scanType: normalizedScanType,
      requestId
    }, 90_000);
  } catch (error) {
    if (activeManualScanRequestId !== requestId) return;
    recordPreBackendScannerFailure({
      stage: "runtime_message",
      errorCode: "RUNTIME_MESSAGE_FAILED",
      sourceUrl,
      provider: job.provider || sourceDomain,
      scanType: normalizedScanType,
      requestId,
      jobChars: canonicalDescription.length
    });
    activeManualScanRequestId = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    renderPopupState();
    renderManualResult({
      ok: false,
      title: "Scan could not finish",
      message: error?.message || "Could not scan the active job posting."
    });
    return;
  }

  if (activeManualScanRequestId !== requestId) return;
  if (response?.code === "REQUEST_TIMEOUT") {
    activeManualScanRequestId = "";
    activePopupScanPhase = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    await rememberPendingPopupScanRetry({ requestId, scanType: normalizedScanType, mode: "current_job", job, scanContext });
    renderPopupState();
    renderManualResult({
      ok: false,
      title: "Scan status not confirmed",
      message: "RoleSift stopped waiting, but this scan may still complete. Credit settlement is not confirmed yet.",
      helpText: "Check this scan again with the same request before starting another scan.",
      retryPendingScan: true
    });
    return;
  }
  if (response?.deliveryState === RoleSiftScanLifecycle.SAVED_RESULT_HANDOFF_STATE && response?.savedResultHandoff) {
    activeManualScanRequestId = "";
    activePopupScanPhase = "";
    currentJobScanInProgress = false;
    setCurrentJobScanBusy(false, normalizedScanType);
    await clearPendingPopupScanRetry(requestId);
    queueSavedScanHandoff(response.savedResultHandoff);
    statusEl.textContent = "";
    renderPopupState();
    return;
  }
  const currentJobContextValid = await revalidateCurrentJobScanContext(scanContext, { allowSameVisibleJob: true });
  if (activeManualScanRequestId !== requestId) return;
  if (!RoleSiftScanContext.matches(scanContext, response?.scanContext || {}) ||
      !popupResponseIdentityMatches(response, scanContext, job) ||
      !currentJobContextValid) {
    if (response?.savedResultHandoff) {
      activeManualScanRequestId = "";
      activePopupScanPhase = "";
      currentJobScanInProgress = false;
      setCurrentJobScanBusy(false, normalizedScanType);
      queueSavedScanHandoff(response.savedResultHandoff);
      statusEl.textContent = "";
      renderPopupState();
      return;
    }
    discardPopupStaleScan(requestId, normalizedScanType, false);
    return;
  }
  activeManualScanRequestId = "";
  activePopupScanPhase = "";
  currentJobScanInProgress = false;
  setCurrentJobScanBusy(false, normalizedScanType);

  if (!response?.ok) {
    const message = response?.error || "Could not scan the active job posting.";
    const settlement = RoleSiftScanLifecycle.settlementStatus(response);
    const pendingSettlement = settlement.pending;
    const retainedPendingSettlement = pendingPopupScanRetry?.requestId === requestId && !settlement.terminal;
    const reconciliationPending = pendingSettlement || retainedPendingSettlement;
    const refundedSettlement = settlement.state === "refunded" || settlement.state === "stale_refunded";
    const transportStartError = ["SCAN_TRANSPORT_FAILED", "BACKEND_UNAVAILABLE"].includes(String(response?.code || ""));
    const payloadQualityError = ["NO_JOB_TEXT", "JOB_LISTING_PAGE", "JOB_TEXT_INVALID", "CACHED_SCAN_STALE_JOB_TEXT"].includes(String(response.code || ""));
    if (pendingSettlement) await rememberPendingPopupScanRetry({ requestId: response?.requestId || requestId, scanType: normalizedScanType, mode: "current_job", job, scanContext });
    else if (settlement.terminal) await clearPendingPopupScanRetry(requestId);
    recordResponseScannerDebug(response);
    statusEl.textContent = message;
    renderPopupState();
    renderManualResult({
      ok: false,
      title: reconciliationPending ? "Scan status not confirmed" : transportStartError ? "Scan could not start" : payloadQualityError ? "Job description not captured" : "Scan could not finish",
      message,
      helpText: response?.helpText || "",
      fallbackActions: payloadQualityError || refundedSettlement,
      retryMode: "current_job",
      retryPendingScan: reconciliationPending
    });
    return;
  }
  recordResponseScannerDebug(response);
  await clearPendingPopupScanRetry(requestId);

  if (response.accountStatus?.ok || response.serverUsage) {
    applyBackendState({
      accountStatus: response.accountStatus || currentAccountStatus,
      scanAllowance: response.serverUsage || currentAllowance,
      backendAvailable: true
    });
    renderAllAccountState();
  } else {
    refreshAccountStatusSoon(500);
  }

  manualResultState = {
    result: response.result || {},
    response,
    scanType: normalizedScanType,
    job,
    contextKey: requestContextKey,
    mode: "current_job"
  };
  acknowledgeSavedScanHandoff(response?.result?.roleSiftMeta?.scanResultId || response?.result?.["role" + "CheckMeta"]?.scanResultId || "");
  statusEl.textContent = "";
  renderPopupState();
}

function recordPreBackendScannerFailure(event = {}) {
  sendRuntimeMessageWithTimeout({
    type: "RECORD_SCANNER_FAILURE",
    event: {
      stage: event.stage || "validation",
      errorCode: event.errorCode || "RUNTIME_MESSAGE_FAILED",
      sourceUrl: event.sourceUrl || activeTabUrl || "",
      provider: event.provider || RoleSiftDomainPolicy.scannerProviderForUrl(event.sourceUrl || activeTabUrl || ""),
      scanType: event.scanType || selectedScanType || "full",
      requestId: event.requestId || "",
      jobChars: Number(event.jobChars || 0)
    }
  }, 2500, null).catch(() => {});
}

async function tryExtractActiveJobWithTemporaryAccess(tabId, targetUrl = "") {
  return tryExtractActiveJobAcrossFrames(tabId, targetUrl || activeTabUrl || "");
}

async function tryExtractActiveJobAcrossFrames(tabId, targetUrl = "") {
  const routedProvider = RoleSiftDomainPolicy.scannerProviderForUrl(targetUrl || activeTabUrl || "");
  const provider = routedProvider === "linkedin" ? "linkedin" : "generic";
  const extractionRequestId = `extract_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const baseDebug = activeTabPermissionDebugFields({
    activeTabAvailable: Boolean(tabId),
    activeTabInjectionAttempted: true,
    runtimeInjectionAttempted: true,
    allFramesInjectionAttempted: false
  });
  try {
    const topFramePass = await runSafeCurrentJobExtractionPass(tabId, targetUrl, {
      allFrames: false,
      extractTimeoutMs: SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS,
      requestId: extractionRequestId
    });
    const topFrameAggregation = provider === "linkedin"
      ? aggregateLinkedInFrameExtractions(topFramePass.frameResults, targetUrl)
      : aggregateGenericFrameExtractions(topFramePass.frameResults, targetUrl);
    const topFrameEmbeddedOrigins = Array.isArray(topFrameAggregation?.debug?.embeddedFrameOrigins)
      ? topFrameAggregation.debug.embeddedFrameOrigins
      : [];
    const embeddedPermissionDescriptor = RoleSiftHostPermissions.permissionDescriptorForUrl(
      targetUrl,
      RoleSiftDomainPolicy,
      { additionalOrigins: topFrameEmbeddedOrigins }
    );
    const supportedEmbeddedAtsDetected = embeddedPermissionDescriptor.embeddedOriginPatterns.length > 0;
    const supportedEmbeddedAtsAccessGranted = supportedEmbeddedAtsDetected
      ? await RoleSiftHostPermissions.containsRequestedAccess(chrome.permissions, embeddedPermissionDescriptor)
      : true;
    const topFrameFastPathEligible = Boolean(topFrameAggregation.selected && !supportedEmbeddedAtsDetected);
    const topFrameDebug = {
      topFrameFastPathAttempted: true,
      topFrameFastPathSelected: topFrameFastPathEligible,
      topFrameFastPathSuppressedForEmbeddedAts: supportedEmbeddedAtsDetected,
      supportedEmbeddedAtsAccessGranted,
      topFrameInjectionFrameCount: topFramePass.injectionFrameCount,
      topFrameInjectionTimedOut: topFramePass.injectionTimedOut,
      topFrameResponseCount: topFramePass.frameResults.length,
      topFrameExtractionTimedOut: topFramePass.extractionTimedOut,
      extractionRequestId,
      topFrameTerminalStatus: topFramePass.frameExecutions[0]?.terminalStatus || "missing",
      topFrameExecutionDurationMs: Number(topFramePass.frameExecutions[0]?.durationMs || 0),
      allFramesInjectionAttempted: false,
      allFramesInjectionEnabled: false,
      allFramesFallbackAttempted: false,
      allFramesFallbackTimedOut: false
    };
    recordScannerDebugStage("frontend", {
      ...baseDebug,
      activeTabInjectionSucceeded: true,
      runtimeInjectionSucceeded: true,
      pageAccessGranted: true,
      frameAwareExtractionAttempted: true,
      allFramesInjectionEnabled: false,
      extractionMessageSent: true,
      frameResultCount: topFramePass.frameResults.length,
      ...(topFrameAggregation.debug || {}),
      ...topFrameDebug
    });
    if (supportedEmbeddedAtsDetected && !supportedEmbeddedAtsAccessGranted) {
      const debug = activeTabPermissionDebugFields({
        ...baseDebug,
        ...(topFrameAggregation.debug || {}),
        ...topFrameDebug,
        activeTabInjectionSucceeded: true,
        runtimeInjectionSucceeded: true,
        pageAccessGranted: true,
        frameAwareExtractionAttempted: true,
        optionalHostPermissionRequired: true,
        optionalHostPermissionPattern: embeddedPermissionDescriptor.outerOriginPattern,
        embeddedHostAccessRequired: true,
        embeddedFrameOrigins: topFrameEmbeddedOrigins,
        manualPasteFallbackShown: true,
        frameAggregationStatus: "blocked_embedded_ats_permission",
        frameAggregationRejectionReasons: ["supported-embedded-ats-permission-required"]
      });
      recordScannerDebugStage("frontend", debug);
      return {
        ok: false,
        code: "ACTIVE_TAB_ACCESS_FAILED",
        error: SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE,
        backendCallAttempted: false,
        creditReservationReached: false,
        cost: 0,
        embeddedFrameOrigins: topFrameEmbeddedOrigins,
        ...debug,
        readiness: {
          ...debug,
          warning: SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE,
          scanCurrentJobAvailable: false,
          canScanCurrentJob: false
        }
      };
    }
    if (topFrameFastPathEligible) {
      return attachFramePassDebug(topFrameAggregation.selected, topFrameDebug);
    }

    const allFramesPass = await runSafeCurrentJobExtractionPass(tabId, targetUrl, {
      allFrames: true,
      extractTimeoutMs: SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS,
      requestId: extractionRequestId
    });
    const aggregation = provider === "linkedin"
      ? aggregateLinkedInFrameExtractions(allFramesPass.frameResults, targetUrl)
      : aggregateGenericFrameExtractions(allFramesPass.frameResults, targetUrl);
    const fallbackDebug = {
      ...topFrameDebug,
      topFrameFastPathSelected: false,
      allFramesInjectionAttempted: true,
      allFramesInjectionEnabled: true,
      allFramesFallbackAttempted: true,
      allFramesFallbackInjectionTimedOut: allFramesPass.injectionTimedOut,
      allFramesFallbackTimedOut: allFramesPass.injectionTimedOut || allFramesPass.extractionTimedOut,
      allFramesInjectionFrameCount: allFramesPass.injectionFrameCount,
      allFramesTerminalResponseCount: allFramesPass.frameExecutions.filter((item) => item.terminalStatus === "response").length,
      allFramesTimeoutCount: allFramesPass.frameExecutions.filter((item) => item.terminalStatus === "timeout").length,
      allFramesErrorCount: allFramesPass.frameExecutions.filter((item) => item.terminalStatus === "error").length
    };
    recordScannerDebugStage("frontend", {
      ...baseDebug,
      activeTabInjectionSucceeded: true,
      runtimeInjectionSucceeded: true,
      pageAccessGranted: true,
      frameResultCount: allFramesPass.frameResults.length,
      ...(aggregation.debug || {}),
      ...fallbackDebug
    });
    if (aggregation.selected) return attachFramePassDebug(aggregation.selected, fallbackDebug);
    if (aggregation.blocked) return attachFramePassDebug(aggregation.blocked, fallbackDebug);
  } catch (error) {
    const injectionErrorMessage = error?.message || "frame-aware extraction failed";
    const hostPermissionError = isHostPermissionInjectionError(error);
    const optionalHostPermissionPattern = hostPermissionError ? optionalHostPermissionPatternForUrl(targetUrl || activeTabUrl || "") : "";
    const debug = activeTabPermissionDebugFields({
      activeTabAvailable: Boolean(tabId),
      activeTabInjectionAttempted: true,
      activeTabInjectionSucceeded: false,
      runtimeInjectionAttempted: true,
      runtimeInjectionSucceeded: false,
      allFramesInjectionAttempted: true,
      allFramesInjectionEnabled: false,
      pageAccessGranted: false,
      injectionErrorCode: hostPermissionError ? "HOST_PERMISSION_REQUIRED" : "RUNTIME_INJECTION_FAILED",
      injectionErrorMessage,
      permissionOrInjectionError: injectionErrorMessage,
      optionalHostPermissionRequired: hostPermissionError,
      optionalHostPermissionPattern,
      optionalHostPermissionRequested: false,
      optionalHostPermissionGranted: false,
      injectionRetriedAfterPermission: false,
      manualPasteFallbackShown: true,
      frameAggregationStatus: "failed",
      frameAggregationRejectionReasons: [injectionErrorMessage]
    });
    recordScannerDebugStage("frontend", {
      ...debug,
      frameAwareExtractionAttempted: true
    });
    return {
      ok: false,
      code: "ACTIVE_TAB_ACCESS_FAILED",
      error: hostPermissionError
        ? SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE
        : injectionErrorMessage || "Chrome did not allow access to this active job page.",
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0,
      ...debug,
      readiness: {
        ...debug,
        helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
        warning: hostPermissionError
          ? SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE
          : injectionErrorMessage || "Chrome did not allow access to this active job page.",
        scanCurrentJobAvailable: false,
        canScanCurrentJob: false
      }
    };
  }
  const debug = activeTabPermissionDebugFields({
    activeTabAvailable: Boolean(tabId),
    activeTabInjectionAttempted: true,
    activeTabInjectionSucceeded: true,
    runtimeInjectionAttempted: true,
    runtimeInjectionSucceeded: true,
    allFramesInjectionAttempted: true,
    pageAccessGranted: true,
    manualPasteFallbackShown: true,
    frameAggregationStatus: "blocked_no_frame_result",
    frameAggregationRejectionReasons: ["no-frame-extraction-result"]
  });
  return {
    ok: false,
    code: "ACTIVE_JOB_EXTRACTION_TIMEOUT",
    error: "RoleSift is still waiting for the opened job description. Make sure the job detail panel is visible, then try again or paste the description manually.",
    backendCallAttempted: false,
    creditReservationReached: false,
    cost: 0,
    ...debug,
    readiness: {
      ...debug,
      helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
      warning: "RoleSift is still waiting for the opened job description. Make sure the job detail panel is visible, then try again or paste the description manually.",
      scanCurrentJobAvailable: false,
      canScanCurrentJob: false
    }
  };
}

async function runSafeCurrentJobExtractionPass(tabId, targetUrl = "", options = {}) {
  const allFrames = Boolean(options.allFrames);
  const requestId = RoleSiftShared.cleanText(options.requestId || "");
  const target = allFrames ? { tabId, allFrames: true } : { tabId, frameIds: [0] };
  const timeoutMs = Number(options.extractTimeoutMs || SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS);
  if (SAFE_CURRENT_JOB_SCRIPT_FILES.length === 0) {
    const startedAt = Date.now();
    const direct = await promiseWithTimeout(chrome.scripting.executeScript({
      target,
      func: rolesiftExtractCurrentJobFrame,
      args: [targetUrl, SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION, requestId]
    }), timeoutMs, null);
    if (!Array.isArray(direct)) {
      return { frameResults: [], frameExecutions: [], injectionFrameCount: 0, injectionTimedOut: false, extractionTimedOut: true };
    }
    const attempts = direct.map((entry) => ({
      frameId: Number(entry?.frameId || 0),
      result: entry?.result || null,
      terminalStatus: entry?.result ? "response" : "timeout",
      responseReceived: Boolean(entry?.result),
      durationMs: Math.max(0, Date.now() - startedAt),
      errorCode: entry?.result ? "" : "FRAME_EXTRACTION_TIMEOUT"
    }));
    return framePassResult(attempts, direct.length, false);
  }
  const injected = await promiseWithTimeout(chrome.scripting.executeScript({
    target,
    files: SAFE_CURRENT_JOB_SCRIPT_FILES
  }), 6000, null);
  if (!Array.isArray(injected)) {
    return { frameResults: [], frameExecutions: [], injectionFrameCount: 0, injectionTimedOut: true, extractionTimedOut: false };
  }
  const frameIds = [...new Set(injected.map((entry) => Number(entry?.frameId)).filter(Number.isFinite))];
  if (!frameIds.length && !allFrames) frameIds.push(0);
  const attempts = await Promise.all(frameIds.map(async (frameId) => {
    const startedAt = Date.now();
    try {
      const response = await promiseWithTimeout(chrome.scripting.executeScript({
        target: { tabId, frameIds: [frameId] },
        func: rolesiftExtractCurrentJobFrame,
        args: [targetUrl, SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION, requestId]
      }), timeoutMs, null);
      const result = Array.isArray(response) ? response[0] || null : null;
      return {
        frameId,
        result,
        terminalStatus: result ? "response" : "timeout",
        responseReceived: Boolean(result),
        durationMs: Math.max(0, Date.now() - startedAt),
        errorCode: result ? "" : "FRAME_EXTRACTION_TIMEOUT"
      };
    } catch (error) {
      return {
        frameId,
        result: null,
        terminalStatus: "error",
        responseReceived: false,
        durationMs: Math.max(0, Date.now() - startedAt),
        errorCode: RoleSiftShared.cleanText(error?.code || "FRAME_EXTRACTION_ERROR"),
        errorMessage: RoleSiftShared.cleanText(error?.message || "Frame extraction failed.").slice(0, 240)
      };
    }
  }));
  return framePassResult(attempts, injected.length, false);
}

function framePassResult(attempts, injectionFrameCount, injectionTimedOut) {
  const frameResults = attempts
    .filter((attempt) => attempt.result)
    .map((attempt) => ({
      ...attempt.result,
      frameId: attempt.frameId,
      result: {
        ...(attempt.result?.result || {}),
        frameId: attempt.frameId,
        responseReceivedByPopup: true,
        popupResponseReceivedAt: new Date().toISOString()
      }
    }));
  return {
    frameResults,
    frameExecutions: attempts.map(({ result, ...attempt }) => attempt),
    injectionFrameCount,
    injectionTimedOut,
    extractionTimedOut: attempts.some((attempt) => attempt.terminalStatus === "timeout")
  };
}

function attachFramePassDebug(extracted = {}, fields = {}) {
  return {
    ...extracted,
    ...fields,
    readiness: { ...(extracted.readiness || {}), ...fields },
    job: extracted.job ? { ...extracted.job, ...fields } : extracted.job
  };
}

async function rolesiftExtractCurrentJobFrame(targetUrl, requiredHelperVersion, requestId) {
  const clean = (value) => String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const boundedAboutJobText = (value) => {
    const lines = String(value || "")
      .replace(/\u00a0/g, " ")
      .split(/\n+/)
      .map((line) => clean(line))
      .filter(Boolean);
    const start = lines.findIndex((line) => /^about\s+the\s+job$/i.test(line) || /\babout\s+the\s+job\b/i.test(line));
    if (start < 0) return "";
    const selected = [];
    for (const line of lines.slice(start)) {
      if (
        selected.length > 1 &&
        /^(?:more jobs|recommended jobs?|similar jobs?|people also viewed|jobs you may be interested in|company overview|about the company|privacy|terms|accessibility|help center|advertising|business services|get the linkedin app)\b/i.test(line)
      ) {
        break;
      }
      selected.push(line);
      if (selected.join("\n").length >= 6000) break;
    }
    return clean(selected.join("\n"));
  };
  const receivedAt = new Date().toISOString();
  const startedAt = Date.now();
  const directDescriptionSelectors = [
    ".show-more-less-html__markup",
    ".description__text.description__text--rich",
    "section.description .description__text",
    "#job-details",
    ".jobs-description-content__text",
    ".jobs-description__content",
    ".jobs-description"
  ];
  const directDescriptionMatch = directDescriptionSelectors
    .map((selector) => ({ selector, node: document?.querySelector?.(selector) || null }))
    .find(({ node }) => clean(node?.textContent || node?.innerText || "").length >= 400) || null;
  const frameDirectDescriptionText = directDescriptionMatch
    ? clean(directDescriptionMatch.node?.textContent || directDescriptionMatch.node?.innerText || "")
    : "";
  const api = window.RoleSiftCurrentJobScan || null;
  const isTopFrame = window.top === window;
  const embeddedFrameOrigins = isTopFrame
    ? [...new Set([...document.querySelectorAll("iframe[src]")]
        .slice(0, 20)
        .map((frame) => {
          try {
            const parsed = new URL(String(frame.src || frame.getAttribute("src") || ""), window.location.href);
            return parsed.protocol === "https:" ? parsed.origin : "";
          } catch {
            return "";
          }
        })
        .filter(Boolean))]
    : [];
  if (!api?.extractCurrentJobForScanWithReadinessWait) {
    return {
      ok: false,
      helperVersion: "",
      code: "FRAME_HELPER_UNAVAILABLE",
      error: "RoleSift frame helper was not available.",
      requestId,
      executionLifecycle: {
        listenerInitialized: false,
        requestReceived: true,
        requestReceivedAt: receivedAt,
        extractorStarted: false,
        terminalStatus: "helper_unavailable",
        durationMs: Math.max(0, Date.now() - startedAt)
      },
      frameContext: {
        isTopFrame,
        url: String(window.location?.href || ""),
        documentReadyState: String(document?.readyState || ""),
        textContainsAboutJob: /\babout\s+the\s+job\b/i.test(frameDirectDescriptionText),
        aboutJobBoundedText: boundedAboutJobText(frameDirectDescriptionText),
        aboutJobBoundedTextLength: boundedAboutJobText(frameDirectDescriptionText).length,
        directDescriptionText: frameDirectDescriptionText,
        directDescriptionTextLength: frameDirectDescriptionText.length,
        directDescriptionSelector: directDescriptionMatch?.selector || "",
        rawTextLength: frameDirectDescriptionText.length,
        iframeProbeDetected: Boolean(document?.querySelector?.("iframe")),
        iframeProbeCount: Number(document?.querySelectorAll?.("iframe")?.length || 0),
        embeddedFrameOrigins
      },
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
  }
  const selectedCard = api.extractLinkedInSelectedCardIdentity?.(document, targetUrl) || {};
  const frameUrl = String(window.location?.href || "");
  const result = await api.extractCurrentJobForScanWithReadinessWait({
    // Provider-specific extraction must follow the document being inspected.
    // `targetUrl` is the outer active-tab identity and can differ for an
    // embedded Greenhouse, Lever, or Workday job frame.
    url: frameUrl || targetUrl,
    readinessWaitMaxMs: isTopFrame ? 1800 : 2200,
    readinessWaitPollMs: 120
  });
  const resultDescription = clean(result?.job?.description || result?.job?.rawText || "");
  const frameAboutJobText = boundedAboutJobText(resultDescription || frameDirectDescriptionText);
  const frameContext = {
    isTopFrame,
    url: String(window.location?.href || ""),
    documentReadyState: String(document?.readyState || ""),
    textContainsAboutJob: Boolean(result?.readiness?.aboutTheJobFound || result?.job?.aboutTheJobFound || /\babout\s+the\s+job\b/i.test(frameDirectDescriptionText)),
    aboutJobBoundedText: frameAboutJobText,
    aboutJobBoundedTextLength: frameAboutJobText.length,
    directDescriptionText: frameDirectDescriptionText,
    directDescriptionTextLength: frameDirectDescriptionText.length,
    directDescriptionSelector: directDescriptionMatch?.selector || "",
    rawTextLength: Math.max(resultDescription.length, frameDirectDescriptionText.length),
    iframeProbeDetected: Boolean(document?.querySelector?.("iframe")),
    iframeProbeCount: Number(document?.querySelectorAll?.("iframe")?.length || 0),
    embeddedFrameOrigins
  };
  return {
    ...result,
    helperVersion: result?.helperVersion || result?.readiness?.helperVersion || requiredHelperVersion,
    requestId,
    executionLifecycle: {
      listenerInitialized: true,
      requestReceived: true,
      requestReceivedAt: receivedAt,
      extractorStarted: true,
      extractorStartedAt: receivedAt,
      extractorFinished: true,
      extractorFinishedAt: new Date().toISOString(),
      responseSerialized: true,
      terminalStatus: result?.ok === true ? "success" : "failure",
      durationMs: Math.max(0, Date.now() - startedAt),
      errorCode: result?.ok === true ? "" : clean(result?.code || result?.actionRequiredCode || "EXTRACTION_FAILED")
    },
    frameContext,
    selectedCard,
    backendCallAttempted: false,
    creditReservationReached: false,
    cost: 0
  };
}

function activeTabPermissionDebugFields(overrides = {}) {
  return {
    permissionModel: "activeTab",
    permissionMode: "activeTab",
    scanUserInitiated: true,
    activeTabAvailable: false,
    activeTabInjectionAttempted: false,
    activeTabInjectionSucceeded: false,
    runtimeInjectionAttempted: false,
    runtimeInjectionSucceeded: false,
    allFramesInjectionAttempted: false,
    allFramesInjectionEnabled: false,
    frameResultCount: 0,
    pageAccessGranted: false,
    injectionMode: "runtime_scripting",
    injectionErrorCode: "",
    injectionErrorMessage: "",
    permissionOrInjectionError: "",
    optionalHostPermissionRequired: false,
    optionalHostPermissionPattern: "",
    optionalHostPermissionRequested: false,
    optionalHostPermissionGranted: false,
    injectionRetriedAfterPermission: false,
    manualPasteFallbackShown: false,
    backendScanAttempted: false,
    backendResolveAttempted: false,
    scanHistorySaveAttempted: false,
    scanHistorySaveSucceeded: false,
    ...overrides
  };
}

function aggregateGenericFrameExtractions(frameResults = [], targetUrl = "") {
  const frames = (Array.isArray(frameResults) ? frameResults : [])
    .map(normalizeSafeCurrentJobFrameExtraction)
    .filter(Boolean);
  const topFrame = frames.find((frame) => frame.isTopFrame) || null;
  const validFrames = frames
    .filter(isValidGenericFrameExtraction)
    .filter((frame) => frameMatchesTargetIdentity(frame, targetUrl))
    .sort((a, b) => compareGenericFrameExtractions(a, b, targetUrl));
  const selectedFrame = validFrames[0] || null;
  const iframeDetected = frames.some((frame) => frame.iframeProbeDetected) ||
    frames.some((frame) => frame.isTopFrame && Number(frame.iframeProbeCount || 0) > 0);
  const embeddedFrameOrigins = [...new Set(frames.flatMap((frame) => frame.embeddedFrameOrigins || []))].slice(0, 20);
  const debugBase = activeTabPermissionDebugFields({
    activeTabAvailable: true,
    activeTabInjectionAttempted: true,
    activeTabInjectionSucceeded: true,
    runtimeInjectionAttempted: true,
    runtimeInjectionSucceeded: true,
    allFramesInjectionAttempted: true,
    allFramesInjectionEnabled: true,
    pageAccessGranted: true,
    frameAwareExtractionAttempted: true,
    frameResponsesReceived: frames.length > 0,
    frameResponseCount: frames.length,
    frameResultCount: frames.length,
    topFrameContainsAboutJob: Boolean(topFrame?.textContainsAboutJob),
    childFrameContainsAboutJob: frames.some((frame) => !frame.isTopFrame && frame.textContainsAboutJob),
    iframeProbeDetected: iframeDetected,
    iframeProbeCount: Math.max(0, ...frames.map((frame) => Number(frame.iframeProbeCount || 0))),
    embeddedFrameOrigins,
    backendScanAttempted: false,
    backendResolveAttempted: false,
    recoveryUiShown: false
  });
  if (selectedFrame?.raw?.ok && selectedFrame.raw.job) {
    const description = RoleSiftShared.cleanText(selectedFrame.raw.job.description || selectedFrame.raw.job.rawText || "");
    const fields = {
      ...debugBase,
      selectedFrameId: String(selectedFrame.frameId),
      selectedFrameUrl: safeFrameDebugUrl(selectedFrame.url),
      selectedFrameReason: selectedFrame.selectedExtractionPath || "valid-frame-description",
      frameAggregationStatus: "selected_valid_frame",
      frameAggregationRejectionReasons: [],
      finalMergedTitle: selectedFrame.title || "",
      finalMergedCompany: selectedFrame.company || "",
      finalMergedLocation: selectedFrame.location || "",
      finalMergedDescriptionLength: description.length
    };
    return {
      selected: mergeGenericFrameExtractionWithPermissionFields(selectedFrame.raw, selectedFrame, targetUrl, fields),
      debug: fields
    };
  }
  const rejectionReasons = genericFrameAggregationRejectionReasons(frames);
  const fields = {
    ...debugBase,
    selectedFrameId: "",
    selectedFrameUrl: "",
    selectedFrameReason: "",
    frameAggregationStatus: "blocked_no_valid_frame",
    frameAggregationRejectionReasons: rejectionReasons,
    finalMergedTitle: "",
    finalMergedCompany: "",
    finalMergedLocation: "",
    finalMergedDescriptionLength: 0,
    manualPasteFallbackShown: true,
    recoveryUiShown: true
  };
  return {
    blocked: {
      ok: false,
      helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
      code: "NO_USABLE_ACTIVE_JOB_DESCRIPTION",
      error: "RoleSift could not extract a visible job description from this page. Paste the job description instead.",
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0,
      ...fields,
      readiness: {
        ...fields,
        helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
        sourceUrl: targetUrl,
        warning: "RoleSift could not extract a visible job description from this page. Paste the job description instead.",
        scanCurrentJobAvailable: false,
        canScanCurrentJob: false
      }
    },
    debug: fields
  };
}

function normalizeSafeCurrentJobFrameExtraction(entry = {}) {
  const raw = entry?.result || entry;
  if (!raw || typeof raw !== "object") return null;
  const frameContext = raw.frameContext || {};
  const readiness = raw.readiness || {};
  const job = raw.job || {};
  const description = RoleSiftShared.cleanText(job.description || job.rawText || "");
  return {
    raw,
    frameId: Number(entry.frameId ?? raw.frameId ?? frameContext.frameId ?? 0),
    isTopFrame: Boolean(frameContext.isTopFrame),
    url: frameContext.url || readiness.url || readiness.sourceUrl || job.sourceUrl || "",
    documentReadyState: frameContext.documentReadyState || "",
    textContainsAboutJob: Boolean(frameContext.textContainsAboutJob || readiness.aboutTheJobFound || job.aboutTheJobFound),
    aboutJobBoundedText: RoleSiftShared.cleanText(frameContext.aboutJobBoundedText || ""),
    aboutJobBoundedTextLength: Number(frameContext.aboutJobBoundedTextLength || RoleSiftShared.cleanText(frameContext.aboutJobBoundedText || "").length || 0),
    rawTextLength: Number(frameContext.rawTextLength || 0),
    visibleTextNodeCount: Number(readiness.visibleTextNodeAboutJobCount || readiness.postWaitVisibleTextNodeAboutJobCount || 0),
    candidateCount: Number(readiness.candidateContainerCount || readiness.candidateCount || readiness.postWaitCandidateCount || 0),
    selectedExtractionPath: job.selectedExtractionPath || readiness.selectedExtractionPath || "",
    title: job.title || job.jobTitle || readiness.title || readiness.jobTitle || "",
    company: job.company || job.companyName || readiness.company || readiness.companyName || "",
    location: job.location || readiness.location || "",
    descriptionLength: description.length,
    descriptionPreview: description ? "[redacted]" : "",
    confidence: job.confidence || readiness.confidence || "",
    rejectionReasons: [
      ...(readiness.confidenceReasons || []),
      ...(readiness.frameAggregationRejectionReasons || []),
      ...(readiness.topRejectedCandidateReasons || [])
    ],
    contaminationReasons: [...(job.warnings || []), ...(readiness.warnings || [])],
    iframeProbeDetected: Boolean(frameContext.iframeProbeDetected || readiness.iframeProbeDetected),
    iframeProbeCount: Number(frameContext.iframeProbeCount || readiness.iframeProbeCount || 0),
    embeddedFrameOrigins: [...new Set([
      ...(Array.isArray(frameContext.embeddedFrameOrigins) ? frameContext.embeddedFrameOrigins : []),
      ...(Array.isArray(readiness.embeddedFrameOrigins) ? readiness.embeddedFrameOrigins : [])
    ])].slice(0, 20)
  };
}

function isValidGenericFrameExtraction(frame = {}) {
  if (!frame.raw?.ok || !frame.raw?.job) return false;
  if (frame.descriptionLength < MIN_MANUAL_SCAN_TEXT_CHARS) return false;
  if (/company_promo|employer-overview|recommended|similar|page_shell_footer/i.test([...(frame.contaminationReasons || []), ...(frame.rejectionReasons || [])].join(" "))) return false;
  return true;
}

function compareGenericFrameExtractions(a = {}, b = {}, targetUrl = "") {
  const embeddedAtsDiff = embeddedAtsTargetAffinity(b, targetUrl) - embeddedAtsTargetAffinity(a, targetUrl);
  if (embeddedAtsDiff) return embeddedAtsDiff;
  const identityDiff = frameTargetAffinity(b, targetUrl) - frameTargetAffinity(a, targetUrl);
  if (identityDiff) return identityDiff;
  const topFrameDiff = Number(Boolean(b.isTopFrame)) - Number(Boolean(a.isTopFrame));
  if (topFrameDiff) return topFrameDiff;
  const confidenceRank = { high: 3, medium: 2, low: 1 };
  const confidenceDiff = (confidenceRank[b.confidence] || 0) - (confidenceRank[a.confidence] || 0);
  if (confidenceDiff) return confidenceDiff;
  return b.descriptionLength - a.descriptionLength;
}

function embeddedAtsTargetAffinity(frame = {}, targetUrl = "") {
  if (frame.isTopFrame) return 0;
  const provider = RoleSiftDomainPolicy.scannerProviderForUrl(frame.url || "");
  if (!new Set(["greenhouse", "lever", "workday"]).has(provider)) return 0;
  const targetId = RoleSiftScanContext.providerJobId({}, targetUrl);
  const frameId = RoleSiftScanContext.providerJobId({}, frame.url || "");
  return targetId && frameId && targetId === frameId ? 1000 : 0;
}

function safeFrameDebugUrl(value = "") {
  try {
    const parsed = new URL(String(value || ""));
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(?:validityToken|signature|sig|nonce)$/i.test(key)) parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

function frameTargetAffinity(frame = {}, targetUrl = "") {
  const active = RoleSiftScanContext.create({ url: targetUrl, contentHash: "" });
  const affinity = RoleSiftScanContext.candidateAffinity({
    url: frame.url,
    title: frame.title,
    company: frame.company
  }, active);
  if (affinity.conflict) return -1000;
  return affinity.score + (frame.isTopFrame ? 20 : 0);
}

function frameMatchesTargetIdentity(frame = {}, targetUrl = "") {
  const target = RoleSiftScanContext.create({ url: targetUrl, contentHash: "" });
  const candidate = RoleSiftScanContext.create({ url: frame.url, title: frame.title, company: frame.company, contentHash: "" });
  if (target.providerJobId && candidate.providerJobId && target.providerJobId !== candidate.providerJobId) return false;
  if (candidate.canonicalUrl && target.canonicalUrl !== candidate.canonicalUrl &&
      !(target.providerJobId && candidate.providerJobId && target.providerJobId === candidate.providerJobId)) return false;
  if (frame.isTopFrame) return Boolean(candidate.canonicalUrl);
  return frameTargetAffinity(frame, targetUrl) >= 80;
}

function mergeGenericFrameExtractionWithPermissionFields(extracted = {}, frame = {}, targetUrl = "", fields = {}) {
  const job = extracted.job || {};
  const readiness = extracted.readiness || {};
  return {
    ...extracted,
    ok: true,
    helperVersion: extracted.helperVersion || SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
    readiness: { ...readiness, ...fields },
    job: {
      ...job,
      sourceUrl: targetSafeSourceUrl(targetUrl || job.sourceUrl || readiness.sourceUrl || activeTabUrl),
      applicationUrl: targetSafeSourceUrl(targetUrl || job.applicationUrl || job.sourceUrl || readiness.sourceUrl || activeTabUrl),
      ...fields
    }
  };
}

function genericFrameAggregationRejectionReasons(frames = []) {
  const reasons = [];
  if (!frames.length) reasons.push("no-frame-responses");
  if (!frames.some((frame) => frame.descriptionLength >= MIN_MANUAL_SCAN_TEXT_CHARS)) reasons.push("no-valid-description-text");
  frames.flatMap((frame) => [...(frame.rejectionReasons || []), ...(frame.contaminationReasons || [])])
    .slice(0, 12)
    .forEach((reason) => {
      const cleanReason = RoleSiftShared.cleanText(reason || "");
      if (cleanReason && !reasons.includes(cleanReason)) reasons.push(cleanReason);
    });
  return reasons.slice(0, 16);
}

function aggregateLinkedInFrameExtractions(frameResults = [], targetUrl = "") {
  const frames = (Array.isArray(frameResults) ? frameResults : [])
    .map(normalizeLinkedInFrameExtraction)
    .filter(Boolean);
  const topFrame = frames.find((frame) => frame.isTopFrame) || null;
  const selectedCard = bestLinkedInSelectedCard(frames, targetUrl);
  const currentJobId = selectedCard.currentJobIdFromUrl || resolveLinkedInJobRoute(targetUrl).currentJobId || "";
  const mismatch = Boolean(selectedCard.selectedCardJobId && currentJobId && selectedCard.selectedCardJobId !== currentJobId);
  const validFrames = frames
    .filter(isValidLinkedInFrameExtraction)
    .filter((frame) => frameMatchesTargetIdentity(frame, targetUrl))
    .sort((a, b) => compareLinkedInFrameExtractions(a, b, targetUrl));
  const selectedFrame = validFrames[0] || null;
  const iframeDetected = frames.some((frame) => frame.iframeProbeDetected) ||
    frames.some((frame) => frame.isTopFrame && Number(frame.iframeProbeCount || 0) > 0);
  const childContainsAbout = frames.some((frame) => !frame.isTopFrame && frame.textContainsAboutJob);
  const childContainsDirectDescription = frames.some((frame) => !frame.isTopFrame && frame.directDescriptionTextLength >= 500);
  const provenFrameDescriptionEvidence = childContainsAbout || childContainsDirectDescription;
  const debugBase = {
    ...activeTabPermissionDebugFields({
      activeTabAvailable: true,
      activeTabInjectionAttempted: true,
      activeTabInjectionSucceeded: true,
      runtimeInjectionAttempted: true,
      runtimeInjectionSucceeded: true,
      allFramesInjectionAttempted: true,
      allFramesInjectionEnabled: true,
      pageAccessGranted: true,
      frameResultCount: frames.length
    }),
    frameAwareExtractionAttempted: true,
    allFramesInjectionEnabled: true,
    frameResponsesReceived: frames.length > 0,
    frameResponseCount: frames.length,
    topFrameContainsAboutJob: Boolean(topFrame?.textContainsAboutJob),
    childFrameContainsAboutJob: childContainsAbout,
    childFrameContainsDirectDescription: childContainsDirectDescription,
    iframeProbeDetected: iframeDetected,
    iframeProbeCount: Math.max(0, ...frames.map((frame) => Number(frame.iframeProbeCount || 0))),
    selectedCardExtractionAttempted: frames.some((frame) => frame.selectedCardExtractionAttempted),
    selectedCardTitle: selectedCard.selectedCardTitle || "",
    selectedCardCompany: selectedCard.selectedCardCompany || "",
    selectedCardLocation: selectedCard.selectedCardLocation || "",
    selectedCardJobId: selectedCard.selectedCardJobId || "",
    currentJobIdFromUrl: currentJobId,
    selectedCardCurrentJobIdMismatch: mismatch,
    backendResolveAttempted: false
  };
  if (selectedFrame?.raw?.ok && selectedFrame.raw.job) {
    const selected = mergeLinkedInFrameExtractionWithSelectedCard(selectedFrame.raw, selectedCard, {
      mismatch,
      currentJobId,
      frame: selectedFrame,
      targetUrl,
      debugBase
    });
    if (selected) {
      return {
        selected,
        debug: {
          ...debugBase,
          selectedFrameId: String(selectedFrame.frameId),
          selectedFrameUrl: selectedFrame.url,
          selectedFrameReason: selectedFrame.selectedExtractionPath || "valid-frame-description",
          frameAggregationStatus: "selected_valid_frame",
          frameAggregationRejectionReasons: [],
          finalMergedTitle: selected.job?.title || "",
          finalMergedCompany: selected.job?.company || "",
          finalMergedLocation: selected.job?.location || "",
          finalMergedDescriptionLength: RoleSiftShared.cleanText(selected.job?.description || selected.job?.rawText || "").length,
          backendScanAttempted: false,
          recoveryUiShown: false
        }
      };
    }
  }
  const relaxedSelected = relaxedLinkedInAboutJobFrameFallback(frames, selectedCard, {
    currentJobId,
    targetUrl,
    debugBase
  });
  if (relaxedSelected) {
    return {
      selected: relaxedSelected,
      debug: {
        ...debugBase,
        selectedFrameId: relaxedSelected.selectedFrameId || "",
        selectedFrameUrl: relaxedSelected.selectedFrameUrl || "",
        selectedFrameReason: relaxedSelected.selectedFrameReason || "",
        frameAggregationStatus: relaxedSelected.frameAggregationStatus || "selected_relaxed_about_job_frame",
        frameAggregationRejectionReasons: [],
        finalMergedTitle: relaxedSelected.job?.title || "",
        finalMergedCompany: relaxedSelected.job?.company || "",
        finalMergedLocation: relaxedSelected.job?.location || "",
        finalMergedDescriptionLength: RoleSiftShared.cleanText(relaxedSelected.job?.description || "").length,
        backendScanAttempted: false,
        recoveryUiShown: false
      }
    };
  }
  const rejectionReasons = linkedInFrameAggregationRejectionReasons(frames, mismatch);
  const message = linkedInUnavailableMessageForFrameAggregation({ iframeDetected: provenFrameDescriptionEvidence, rejectionReasons });
  const route = resolveLinkedInJobRoute(targetUrl);
  const directJobUrl = route.directJobUrl;
  const directJobPagePrimary = Boolean(directJobUrl && !route.isDirectJobView);
  const blocked = {
    ok: false,
    helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
    code: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
    actionRequiredCode: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
    error: message,
    message,
    finalAutoScanState: selectedCard.selectedCardFound ? "selected_card_identity_only" : "job_description_unavailable",
    fallbackPrimaryAction: directJobPagePrimary ? "open_full_job_page" : "paste_job_description",
    fallbackSecondaryAction: directJobPagePrimary ? "paste_job_description" : "",
    fallbackTertiaryAction: "find_original_listing",
    jobDescriptionUnavailableReason: provenFrameDescriptionEvidence ? "frame-access-or-frame-extraction-unavailable" : "direct-description-container-unavailable",
    directJobUrl,
    directJobOpenIsOptional: !directJobPagePrimary,
    directJobOpenRequired: directJobPagePrimary,
    backendCallAttempted: false,
    creditReservationReached: false,
    cost: 0,
    readiness: {
      helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
      sourceUrl: targetUrl,
      provider: "linkedin",
      warning: message,
      descriptionState: "unknown",
      scanQuality: "partial_or_uncertain",
      scanCurrentJobAvailable: false,
      canScanCurrentJob: false,
      actionRequiredCode: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
      finalValidationCode: LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_CODE,
      finalValidationReason: rejectionReasons.join(", "),
      frameAggregationRejectionReasons: rejectionReasons,
      recoveryUiShown: true,
      fallbackPrimaryAction: directJobPagePrimary ? "open_full_job_page" : "paste_job_description",
      fallbackSecondaryAction: directJobPagePrimary ? "paste_job_description" : "",
      directJobUrl,
      directJobOpenIsOptional: !directJobPagePrimary,
      directJobOpenRequired: directJobPagePrimary,
      ...debugBase,
      selectedFrameId: "",
      selectedFrameUrl: "",
      selectedFrameReason: "",
      frameAggregationStatus: "blocked_no_valid_frame",
      finalMergedTitle: selectedCard.selectedCardTitle || "",
      finalMergedCompany: selectedCard.selectedCardCompany || "",
      finalMergedLocation: selectedCard.selectedCardLocation || "",
      finalMergedDescriptionLength: 0,
      manualPasteFallbackShown: true,
      backendScanAttempted: false
    }
  };
  return {
    blocked,
    debug: {
      ...debugBase,
      selectedFrameId: "",
      selectedFrameUrl: "",
      selectedFrameReason: "",
      frameAggregationStatus: "blocked_no_valid_frame",
      frameAggregationRejectionReasons: rejectionReasons,
      finalMergedTitle: selectedCard.selectedCardTitle || "",
      finalMergedCompany: selectedCard.selectedCardCompany || "",
      finalMergedLocation: selectedCard.selectedCardLocation || "",
      finalMergedDescriptionLength: 0,
      backendScanAttempted: false,
      manualPasteFallbackShown: true,
      recoveryUiShown: true
    }
  };
}

function normalizeLinkedInFrameExtraction(entry = {}) {
  const raw = entry?.result || entry;
  if (!raw || typeof raw !== "object") return null;
  const frameContext = raw.frameContext || {};
  const readiness = raw.readiness || {};
  const job = raw.job || {};
  const selectedCard = raw.selectedCard || {};
  const description = RoleSiftShared.cleanText(job.description || job.rawText || "");
  return {
    raw,
    frameId: Number(entry.frameId ?? raw.frameId ?? frameContext.frameId ?? 0),
    isTopFrame: Boolean(frameContext.isTopFrame),
    url: frameContext.url || readiness.url || readiness.sourceUrl || job.sourceUrl || "",
    documentReadyState: frameContext.documentReadyState || "",
    textContainsAboutJob: Boolean(frameContext.textContainsAboutJob || readiness.aboutTheJobFound || job.aboutTheJobFound),
    aboutJobBoundedText: RoleSiftShared.cleanText(frameContext.aboutJobBoundedText || ""),
    aboutJobBoundedTextLength: Number(frameContext.aboutJobBoundedTextLength || RoleSiftShared.cleanText(frameContext.aboutJobBoundedText || "").length || 0),
    directDescriptionText: RoleSiftShared.cleanText(frameContext.directDescriptionText || ""),
    directDescriptionTextLength: Number(frameContext.directDescriptionTextLength || RoleSiftShared.cleanText(frameContext.directDescriptionText || "").length || 0),
    directDescriptionSelector: RoleSiftShared.cleanText(frameContext.directDescriptionSelector || ""),
    rawTextLength: Number(frameContext.rawTextLength || 0),
    visibleTextNodeCount: Number(readiness.visibleTextNodeAboutJobCount || readiness.postWaitVisibleTextNodeAboutJobCount || 0),
    candidateCount: Number(readiness.candidateContainerCount || readiness.candidateCount || readiness.postWaitCandidateCount || 0),
    selectedExtractionPath: job.selectedExtractionPath || readiness.selectedExtractionPath || "",
    title: job.title || job.jobTitle || readiness.title || readiness.jobTitle || "",
    company: job.company || job.companyName || readiness.company || readiness.companyName || "",
    location: job.location || readiness.location || "",
    descriptionLength: description.length,
    descriptionPreview: description ? "[redacted]" : "",
    confidence: job.confidence || readiness.confidence || "",
    rejectionReasons: [
      ...(readiness.confidenceReasons || []),
      ...(readiness.frameAggregationRejectionReasons || []),
      ...(readiness.topRejectedCandidateReasons || [])
    ],
    contaminationReasons: [...(job.warnings || []), ...(readiness.warnings || [])],
    iframeProbeDetected: Boolean(frameContext.iframeProbeDetected || readiness.iframeProbeDetected),
    iframeProbeCount: Number(frameContext.iframeProbeCount || readiness.iframeProbeCount || 0),
    selectedCardExtractionAttempted: Boolean(selectedCard.selectedCardExtractionAttempted),
    selectedCard
  };
}

function isValidLinkedInFrameExtraction(frame = {}) {
  if (!frame.raw?.ok || !frame.raw?.job) return false;
  if (frame.descriptionLength < MIN_MANUAL_SCAN_TEXT_CHARS) return false;
  if (!isAcceptedLinkedInAboutJobPath(frame.selectedExtractionPath)) return false;
  if (/company_promo|employer-overview|recommended|similar|page_shell_footer/i.test([...(frame.contaminationReasons || []), ...(frame.rejectionReasons || [])].join(" "))) return false;
  return true;
}

function relaxedLinkedInAboutJobFrameFallback(frames = [], selectedCard = {}, context = {}) {
  const currentJobId = RoleSiftShared.cleanText(context.currentJobId || "");
  if (!currentJobId || !selectedCard.selectedCardJobId || selectedCard.selectedCardJobId !== currentJobId) return null;
  if (!selectedCard.selectedCardTitle || !selectedCard.selectedCardCompany) return null;
  const candidates = frames
    .filter((frame) => !frame.isTopFrame && (frame.textContainsAboutJob || frame.directDescriptionTextLength >= 500))
    .map((frame) => {
      const directSelectorBound = !frame.textContainsAboutJob && frame.directDescriptionTextLength >= 500 && Boolean(frame.directDescriptionSelector);
      const description = cleanupRelaxedLinkedInFrameDescription(directSelectorBound ? frame.directDescriptionText : frame.aboutJobBoundedText || "");
      const rejectionReasons = relaxedLinkedInFrameFallbackRejectionReasons(description, frame, { directSelectorBound });
      return { frame, description, directSelectorBound, rejectionReasons };
    })
    .filter((candidate) => !candidate.rejectionReasons.length)
    .sort((a, b) => b.description.length - a.description.length);
  const selected = candidates[0] || null;
  if (!selected) return null;
  const route = resolveLinkedInJobRoute(context.targetUrl || activeTabUrl || "");
  const selectedExtractionPath = selected.directSelectorBound ? "linkedin_active_detail_panel" : "linkedin_about_anchor_first";
  const activeContainerType = route.isDirectJobView ? "direct_job_main_container" : "collection_right_detail_column";
  const roleSpecSignalScore = linkedInFrontendRoleSpecSignalScore(selected.description);
  const fields = {
    ...context.debugBase,
    selectedFrameId: String(selected.frame.frameId ?? ""),
    selectedFrameUrl: selected.frame.url || "",
    selectedFrameReason: selected.directSelectorBound ? "identity-bound-direct-description-child-frame" : "relaxed-about-job-child-frame-boundary",
    frameAggregationStatus: "selected_relaxed_about_job_frame",
    frameAggregationRejectionReasons: [],
    selectedCardCurrentJobIdMismatch: false,
    finalMergedTitle: selectedCard.selectedCardTitle || "",
    finalMergedCompany: selectedCard.selectedCardCompany || "",
    finalMergedLocation: selectedCard.selectedCardLocation || "",
    finalMergedDescriptionLength: selected.description.length,
    currentJobIdFromUrl: currentJobId,
    routeType: route.routeType || "",
    isDirectJobView: Boolean(route.isDirectJobView),
    isCollectionOrSearchRoute: Boolean(route.isCollectionOrSearchRoute),
    activeContainerType,
    activePanelFound: true,
    activeColumnFound: true,
    aboutTheJobFound: !selected.directSelectorBound,
    roleSpecSignalScore,
    backendScanAttempted: false,
    recoveryUiShown: false
  };
  const job = {
    title: selectedCard.selectedCardTitle || "",
    company: selectedCard.selectedCardCompany || "",
    location: selectedCard.selectedCardLocation || "",
    description: selected.description,
    rawText: selected.description,
    sourceUrl: targetSafeSourceUrl(context.targetUrl || selected.frame.url || activeTabUrl),
    applicationUrl: targetSafeSourceUrl(context.targetUrl || selected.frame.url || activeTabUrl),
    provider: "linkedin",
    sourceMode: "user_initiated_expanded_current_job_scan",
    selectedExtractionPath,
    scanInputMode: "auto_current_job",
    extractionMethod: "user_initiated_expanded_dom",
    restrictedSource: true,
    confidence: "medium",
    warnings: [],
    ...fields
  };
  return {
    ok: true,
    helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
    job,
    backendCallAttempted: false,
    creditReservationReached: false,
    cost: 0,
    readiness: {
      ...fields,
      helperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
      sourceUrl: context.targetUrl || activeTabUrl || "",
      provider: "linkedin",
      scanCurrentJobAvailable: true,
      canScanCurrentJob: true,
      descriptionState: "expanded_likely",
      scanQuality: "expanded_current_job",
      warning: ""
    },
    ...fields
  };
}

function cleanupRelaxedLinkedInFrameDescription(value = "") {
  const lines = RoleSiftShared.cleanText(value || "")
    .split(/\n+/)
    .map((line) => RoleSiftShared.cleanText(line))
    .filter(Boolean);
  const cleaned = [];
  for (const line of lines) {
    if (
      cleaned.length > 1 &&
      /^(?:more jobs|recommended jobs?|similar jobs?|people also viewed|jobs you may be interested in|company overview|about the company|privacy|terms|accessibility|help center|advertising|business services|get the linkedin app)\b/i.test(line)
    ) {
      break;
    }
    cleaned.push(line);
  }
  return RoleSiftShared.cleanText(cleaned.join("\n"));
}

function relaxedLinkedInFrameFallbackRejectionReasons(description = "", frame = {}, options = {}) {
  const reasons = [];
  const text = RoleSiftShared.cleanText(description || "");
  const combined = [...(frame.rejectionReasons || []), ...(frame.contaminationReasons || [])].join(" ");
  if (text.length < MIN_MANUAL_SCAN_TEXT_CHARS) reasons.push("relaxed-about-job-description-too-short");
  if (!/\babout\s+the\s+job\b/i.test(text) && !options.directSelectorBound) reasons.push("relaxed-about-job-boundary-missing");
  if (options.directSelectorBound && !linkedInFrameTextLooksLikeRoleDescription(text)) reasons.push("direct-description-role-evidence-missing");
  if (/company_promo|company-promo|recommended|similar|page_shell_footer|page-shell-footer|left-list/i.test(combined)) {
    reasons.push("relaxed-about-job-contaminated-frame");
  }
  if (/^(?:about\s+the\s+company|company overview|overview|who we are|why join us)\b/i.test(text.replace(/^about\s+the\s+job\s*/i, "").trim())) {
    reasons.push("employer-overview-not-job-description");
  }
  if (/\b(?:privacy|terms|accessibility|help center|advertising|business services|get the linkedin app)\b/i.test(text) && text.length < 700) {
    reasons.push("page-shell-footer");
  }
  if (/\b(?:recommended jobs?|similar jobs?|people also viewed|jobs you may be interested in)\b/i.test(text) && !/\b(?:responsibilities|requirements|qualifications|skills|experience|you will|we are looking|role)\b/i.test(text)) {
    reasons.push("recommended-or-similar-jobs-marker");
  }
  return [...new Set(reasons)];
}

function linkedInFrameTextLooksLikeRoleDescription(value = "") {
  const text = RoleSiftShared.cleanText(value || "");
  const sentenceCount = (text.match(/[.!?](?:\s|$)/g) || []).length;
  const roleSignals = [
    /responsibilit|duties|what you(?:'|’)ll do|you will/i,
    /requirements?|qualifications?|skills?|experience/i,
    /team|customers?|clients?|stakeholders?|role|position/i,
    /salary|benefits?|full-time|part-time|hybrid|remote|location/i
  ].filter((pattern) => pattern.test(text)).length;
  return text.length >= 500 && sentenceCount >= 2 && roleSignals >= 2 &&
    !/\b(?:recommended jobs?|similar jobs?|people also viewed)\b/i.test(text.slice(0, 500));
}

function compareLinkedInFrameExtractions(a = {}, b = {}, targetUrl = "") {
  const identityDiff = frameTargetAffinity(b, targetUrl) - frameTargetAffinity(a, targetUrl);
  if (identityDiff) return identityDiff;
  const topFrameDiff = Number(Boolean(b.isTopFrame)) - Number(Boolean(a.isTopFrame));
  if (topFrameDiff) return topFrameDiff;
  const aboutDiff = Number(Boolean(b.textContainsAboutJob)) - Number(Boolean(a.textContainsAboutJob));
  if (aboutDiff) return aboutDiff;
  const pathDiff = Number(b.selectedExtractionPath === "linkedin_about_anchor_bounded") - Number(a.selectedExtractionPath === "linkedin_about_anchor_bounded");
  if (pathDiff) return pathDiff;
  const confidenceRank = { high: 3, medium: 2, low: 1 };
  return (confidenceRank[b.confidence] || 0) - (confidenceRank[a.confidence] || 0) || b.descriptionLength - a.descriptionLength;
}

function bestLinkedInSelectedCard(frames = [], targetUrl = "") {
  const activeJobId = resolveLinkedInJobRoute(targetUrl).currentJobId || "";
  return frames
    .map((frame) => frame.selectedCard || {})
    .filter((card) => card.selectedCardFound || card.selectedCardTitle || card.selectedCardCompany || card.selectedCardLocation || card.selectedCardJobId)
    .filter((card) => !activeJobId || String(card.selectedCardJobId || "") === String(activeJobId))
    .sort((a, b) => Number(b.selectedCardScore || 0) - Number(a.selectedCardScore || 0))[0] || {
      selectedCardExtractionAttempted: frames.some((frame) => frame.selectedCardExtractionAttempted),
      selectedCardTitle: "",
      selectedCardCompany: "",
      selectedCardLocation: "",
      selectedCardJobId: "",
      currentJobIdFromUrl: activeJobId,
      selectedCardCurrentJobIdMismatch: false,
      selectedCardFound: false
    };
}

function mergeLinkedInFrameExtractionWithSelectedCard(extracted = {}, selectedCard = {}, context = {}) {
  const job = extracted.job || {};
  const readiness = extracted.readiness || {};
  const description = RoleSiftShared.cleanText(job.description || job.rawText || "");
  const hasIdentity = Boolean(job.title && (job.company || job.location));
  if (context.mismatch && !hasIdentity) return null;
  const mergedTitle = job.title || selectedCard.selectedCardTitle || "";
  const mergedCompany = job.company || selectedCard.selectedCardCompany || "";
  const mergedLocation = job.location || selectedCard.selectedCardLocation || "";
  const fields = {
    ...context.debugBase,
    selectedFrameId: String(context.frame?.frameId ?? ""),
    selectedFrameUrl: context.frame?.url || "",
    selectedFrameReason: context.frame?.selectedExtractionPath || "valid-frame-description",
    frameAggregationStatus: "selected_valid_frame",
    frameAggregationRejectionReasons: [],
    selectedCardCurrentJobIdMismatch: Boolean(context.mismatch),
    finalMergedTitle: mergedTitle,
    finalMergedCompany: mergedCompany,
    finalMergedLocation: mergedLocation,
    finalMergedDescriptionLength: description.length,
    backendScanAttempted: false,
    recoveryUiShown: false
  };
  return {
    ...extracted,
    ok: true,
    helperVersion: extracted.helperVersion || SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION,
    readiness: { ...readiness, ...fields },
    job: {
      ...job,
      title: mergedTitle,
      company: mergedCompany,
      location: mergedLocation,
      sourceUrl: targetSafeSourceUrl(context.targetUrl || job.sourceUrl || readiness.sourceUrl || activeTabUrl),
      applicationUrl: targetSafeSourceUrl(context.targetUrl || job.applicationUrl || job.sourceUrl || readiness.sourceUrl || activeTabUrl),
      ...fields
    }
  };
}

function linkedInFrameAggregationRejectionReasons(frames = [], mismatch = false) {
  const reasons = [];
  if (!frames.length) reasons.push("no-frame-responses");
  if (mismatch) reasons.push("current-job-id-mismatch");
  if (!frames.some((frame) => frame.descriptionLength >= MIN_MANUAL_SCAN_TEXT_CHARS)) reasons.push("no-valid-description-text");
  if (!frames.some((frame) => frame.textContainsAboutJob)) reasons.push("about-the-job-anchor-missing");
  frames.flatMap((frame) => [...(frame.rejectionReasons || []), ...(frame.contaminationReasons || [])])
    .slice(0, 12)
    .forEach((reason) => {
      const cleanReason = RoleSiftShared.cleanText(reason || "");
      if (cleanReason && !reasons.includes(cleanReason)) reasons.push(cleanReason);
    });
  return reasons.slice(0, 16);
}

function linkedInUnavailableMessageForFrameAggregation({ iframeDetected = false, rejectionReasons = [] } = {}) {
  const combined = rejectionReasons.join(" ");
  if (iframeDetected) return LINKEDIN_JOB_DESCRIPTION_FRAME_ACCESS_MESSAGE;
  if (/company_promo|employer|company-profile|employee-count|alumni|followers/i.test(combined)) {
    return LINKEDIN_JOB_DESCRIPTION_COMPANY_PROMO_MESSAGE;
  }
  return LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE_MESSAGE;
}

function targetSafeSourceUrl(value = "") {
  const url = RoleSiftShared.cleanText(value || "");
  return url || activeTabUrl || currentTabContext?.url || "";
}

function isHostPermissionInjectionError(error) {
  const message = String(error?.message || error || "");
  return /cannot access contents of url|extension manifest must request permission|missing host permission|cannot access a chrome|not allowed to access/i.test(message);
}

function optionalHostPermissionPatternForUrl(url = "") {
  return RoleSiftHostPermissions.permissionDescriptorForUrl(url, RoleSiftDomainPolicy).requestPattern;
}

async function readSafeCurrentJobDebug(tabId) {
  try {
    const response = await promiseWithTimeout(
      chrome.tabs.sendMessage(tabId, { type: SAFE_CURRENT_JOB_DEBUG_MESSAGE, devDebug: true }),
      2500,
      null
    );
    if (response?.debug?.helperVersion && response.debug.helperVersion !== SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION) {
      recordScannerDebugStage("frontend", {
        staleDebugHelperVersion: response.debug.helperVersion,
        requiredHelperVersion: SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION
      });
      return null;
    }
    if (response?.debug) {
      console.groupCollapsed?.("RoleSift LinkedIn extraction debug");
      console.debug?.({
        helperVersion: response.debug.helperVersion || "",
        provider: response.debug.provider || "",
        descriptionLength: Number(response.debug.descriptionLength || 0),
        candidateCount: Number(response.debug.candidateCount || 0),
        warningCount: Array.isArray(response.debug.warnings) ? response.debug.warnings.length : 0
      });
      console.groupEnd?.();
    }
    return response;
  } catch {
    return null;
  }
}

function waitForPaint(timeoutMs = 100) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(fallbackTimer);
      resolve();
    };
    const fallbackTimer = setTimeout(finish, Math.max(0, Number(timeoutMs) || 0));
    if (document.visibilityState === "hidden" || typeof requestAnimationFrame !== "function") {
      setTimeout(finish, 0);
      return;
    }
    requestAnimationFrame(() => setTimeout(finish, 0));
  });
}

function startScanLongRunningNotice(requestId) {
  clearScanLongRunningNotice();
  scanLongRunningTimer = setTimeout(() => {
    if (!requestId || activeManualScanRequestId !== requestId) return;
    scanLoadingLongRunning = true;
    renderPopupState();
  }, SCAN_LONG_RUNNING_NOTICE_MS);
}

function clearScanLongRunningNotice() {
  if (scanLongRunningTimer) clearTimeout(scanLongRunningTimer);
  scanLongRunningTimer = null;
  scanLoadingLongRunning = false;
}

function isPopupScannerDebugEnabled() {
  try {
    return localStorage.getItem("rolesift_debug_scanner") === "1";
  } catch {
    return false;
  }
}

function debugPopupScanner(event, details = {}) {
  try {
    if (!isPopupScannerDebugEnabled() || !console?.debug) return;
    const payload = RoleSiftScanLifecycle.popupDebugEventPayload(event, details);
    recordScannerDebugStage("frontend", payload);
    console.debug("[RoleSift scanner popup]", payload);
  } catch {
    // Debugging must never affect scan behaviour.
  }
}

async function startManualScan(scanType, options = {}) {
  const normalizedScanType = normalizeScanType(scanType);
  if (manualScanInProgress || currentJobScanInProgress || activeManualScanRequestId) return;
  const retryRequestId = RoleSiftShared.cleanText(options.requestId || "");
  if (pendingPopupScanRetry && pendingPopupScanRetry.requestId !== retryRequestId) {
    statusEl.textContent = "Check the pending scan status before starting another scan.";
    return;
  }
  const accessBlock = scanBlockInfo(normalizedScanType, currentAccountStatus, {
    allowCachedReplay: Boolean(options.allowCachedReplay)
  });
  if (accessBlock) {
    statusEl.textContent = accessBlock.message;
    pricingButton.hidden = !accessBlock.showPricing;
    renderPopupState();
    return;
  }
  const text = RoleSiftShared.cleanText(manualJobText?.value || "");
  clearManualResultState({ clearInputs: false, resetScanType: false });
  selectedScanType = normalizedScanType;
  if (isPopupScannerDebugEnabled()) resetScannerDebugState();
  recordScannerDebugStage("frontend", {
    scanButtonClicked: true,
    activeTabIdPresent: Boolean(activeTabId),
    sourceUrl: RoleSiftShared.cleanText(manualJobUrl?.value || activeTabUrl || ""),
    provider: pendingManualSelectionActive ? "user_selected_section" : "manual_paste",
    scanInputMode: pendingManualSelectionActive ? "user_selected_section" : "manual_paste",
    scanInputModeSource: pendingManualSelectionActive ? "context_menu_selection" : "manual_paste_form",
    contentHelperRequired: false,
    contentHelperSkippedReason: "manual_paste",
    routeGuardApplied: false,
    routeGuardSkippedReason: "manual_paste_text_validation",
    validationProfile: "manual_paste",
    scanDepth: normalizedScanType,
    jobDescriptionLength: text.length,
    jobDescriptionPreview: text ? "[redacted]" : "",
    manualPasteTextLength: text.length,
    manualPastePreview: text ? "[redacted]" : "",
    frontendValidationResult: text.length >= MIN_MANUAL_SCAN_TEXT_CHARS ? "ready" : "too_short",
    apiCallAttempted: false
  });
  if (text.length < MIN_MANUAL_SCAN_TEXT_CHARS) {
    statusEl.textContent = `Paste at least ${MIN_MANUAL_SCAN_TEXT_CHARS} characters from the job description before scanning.`;
    renderManualResult({
      ok: false,
      title: "More job detail needed",
      message: "Paste the main job advert text, including responsibilities and requirements."
    });
    manualJobText?.focus();
    return;
  }
  if (text.length > MAX_MANUAL_SCAN_TEXT_CHARS) {
    statusEl.textContent = `Job descriptions must be ${MAX_MANUAL_SCAN_TEXT_CHARS.toLocaleString()} characters or fewer.`;
    renderManualResult({
      ok: false,
      title: "Job description is too long",
      message: "Shorten the pasted text to the role description, responsibilities, requirements, and key employment details."
    });
    manualJobText?.focus();
    return;
  }

  manualScanInProgress = true;
  manualResultActiveTab = "decision";
  const requestId = retryRequestId || createPopupRequestId();
  activeManualScanRequestId = requestId;
  activePopupScanPhase = "preparing";
  startScanLongRunningNotice(requestId);
  setManualScanBusy(true, normalizedScanType);
  statusEl.textContent = "";
  renderPopupState();
  await waitForPaint();

  const sourceUrl = RoleSiftShared.cleanText(manualJobUrl?.value || activeTabUrl || "");
  const policy = scanPolicyForUrl(sourceUrl || activeTabUrl || "");
  const sourceDomain = policy.domain || RoleSiftDomainPolicy.hostnameFromUrl(sourceUrl || activeTabUrl || "");
  const requestContextKey = manualScanContextKey(currentTabContext) || manualScanContextKey({ url: sourceUrl || activeTabUrl || "", domain: sourceDomain });
  const title = RoleSiftShared.cleanText(manualJobTitle?.value || "Pasted job description");
  const company = RoleSiftShared.cleanText(manualCompany?.value || "");
  const location = RoleSiftShared.cleanText(manualLocation?.value || "");
  const job = {
    ...RoleSiftShared.makeExtractedJob({
    title,
    company,
    location,
    description: text,
    rawText: text,
    applicationUrl: sourceUrl,
    sourceUrl,
    sourceMode: RoleSiftDomainPolicy.SOURCE_MODES.manualPaste,
    scanInputMode: pendingManualSelectionActive ? "user_selected_section" : "manual_paste",
    scanInputModeSource: pendingManualSelectionActive ? "context_menu_selection" : "manual_paste_form",
    sourceDomain,
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    extractorId: "manual-paste"
    }),
    sourceMode: RoleSiftDomainPolicy.SOURCE_MODES.manualPaste,
    scanInputMode: pendingManualSelectionActive ? "user_selected_section" : "manual_paste",
    scanInputModeSource: pendingManualSelectionActive ? "context_menu_selection" : "manual_paste_form",
    sourceDomain,
    restrictedSource: true,
    eligibleForSharedJobInventory: false,
    descriptionState: "manual_paste",
    scanQuality: "manual_paste",
    extractionMethod: "manual_paste",
    ...(isPopupScannerDebugEnabled() ? { debugScanner: scannerDebugEnvelope() } : {})
  };
  const scanContext = RoleSiftScanContext.create({
    tabId: 0,
    url: sourceUrl,
    sourceRoute: pendingManualSelectionActive ? "popup_user_selected_section" : "popup_manual_paste",
    requestId,
    job
  });
  recordScannerDebugStage("frontend", {
    normalisedPayloadKeys: Object.keys(job).sort(),
    jobTitle: job.title || "",
    companyName: job.company || "",
    provider: "manual_paste",
    scanInputMode: "manual_paste",
    scanInputModeSource: "manual_paste_form",
    contentHelperRequired: false,
    contentHelperSkippedReason: "manual_paste",
    routeGuardApplied: false,
    routeGuardSkippedReason: "manual_paste_text_validation",
    validationProfile: "manual_paste",
    sourceUrl,
    scanDepth: normalizedScanType,
    jobDescriptionLength: text.length,
    jobDescriptionPreview: text ? "[redacted]" : "",
    manualPasteTextLength: text.length,
    manualPastePreview: text ? "[redacted]" : "",
    frontendValidationResult: "ready",
    apiCallAttempted: false
  });

  let response;
  try {
    if (activeManualScanRequestId !== requestId) return;
    activePopupScanPhase = "submitted";
    recordScannerDebugStage("frontend", {
      apiCallAttempted: true
    });
    response = await sendRuntimeMessageWithTimeout({
      type: "SCAN_JOB",
      scanContext,
      job,
      scanType: normalizedScanType,
      requestId
    }, 90_000);
  } catch (error) {
    if (activeManualScanRequestId !== requestId) return;
    activeManualScanRequestId = "";
    manualScanInProgress = false;
    setManualScanBusy(false, normalizedScanType);
    renderPopupState();
    renderManualResult({
      ok: false,
      title: "Scan could not finish",
      message: error?.message || "Could not scan the pasted job text."
    });
    return;
  }

  if (activeManualScanRequestId !== requestId) return;
  if (response?.code === "REQUEST_TIMEOUT") {
    activeManualScanRequestId = "";
    activePopupScanPhase = "";
    manualScanInProgress = false;
    setManualScanBusy(false, normalizedScanType);
    await rememberPendingPopupScanRetry({ requestId, scanType: normalizedScanType, mode: "manual_paste", job, scanContext });
    renderPopupState();
    renderManualResult({
      ok: false,
      title: "Scan status not confirmed",
      message: "RoleSift stopped waiting, but this scan may still complete. Credit settlement is not confirmed yet.",
      helpText: "Check this scan again with the same request before starting another scan.",
      retryPendingScan: true
    });
    return;
  }
  if (response?.deliveryState === RoleSiftScanLifecycle.SAVED_RESULT_HANDOFF_STATE && response?.savedResultHandoff) {
    activeManualScanRequestId = "";
    activePopupScanPhase = "";
    manualScanInProgress = false;
    setManualScanBusy(false, normalizedScanType);
    await clearPendingPopupScanRetry(requestId);
    queueSavedScanHandoff(response.savedResultHandoff);
    statusEl.textContent = "";
    renderPopupState();
    return;
  }
  if (!RoleSiftScanContext.matches(scanContext, response?.scanContext || {}) ||
      !popupResponseIdentityMatches(response, scanContext, job)) {
    discardPopupStaleScan(requestId, normalizedScanType, true);
    return;
  }
  activeManualScanRequestId = "";
  activePopupScanPhase = "";

  manualScanInProgress = false;
  setManualScanBusy(false, normalizedScanType);
  if (!response?.ok) {
    const message = response?.error || "Could not scan the pasted job text.";
    const settlement = RoleSiftScanLifecycle.settlementStatus(response);
    const pendingSettlement = settlement.pending;
    const retainedPendingSettlement = pendingPopupScanRetry?.requestId === requestId && !settlement.terminal;
    const reconciliationPending = pendingSettlement || retainedPendingSettlement;
    const refundedSettlement = settlement.state === "refunded" || settlement.state === "stale_refunded";
    const transportStartError = ["SCAN_TRANSPORT_FAILED", "BACKEND_UNAVAILABLE"].includes(String(response?.code || ""));
    if (pendingSettlement) await rememberPendingPopupScanRetry({ requestId: response?.requestId || requestId, scanType: normalizedScanType, mode: "manual_paste", job, scanContext });
    else if (settlement.terminal) await clearPendingPopupScanRetry(requestId);
    statusEl.textContent = message;
    renderPopupState();
    renderManualResult({
      ok: false,
      title: reconciliationPending ? "Scan status not confirmed" : transportStartError ? "Scan could not start" : "Scan could not finish",
      message,
      helpText: response?.helpText || "",
      fallbackActions: refundedSettlement,
      retryMode: "manual_paste",
      retryPendingScan: reconciliationPending
    });
    recordScannerDebugStage("background", {
      returnedErrorCode: response?.code || "SCAN_FAILED",
      backgroundValidationResult: response?.code || "",
      backendCallAttempted: Boolean(response?.backendScan),
      cost: Number(response?.cost || 0)
    });
    return;
  }
  recordResponseScannerDebug(response);
  await clearPendingPopupScanRetry(requestId);

  if (response.accountStatus?.ok || response.serverUsage) {
    applyBackendState({
      accountStatus: response.accountStatus || currentAccountStatus,
      scanAllowance: response.serverUsage || currentAllowance,
      backendAvailable: true
    });
    renderAllAccountState();
  } else {
    refreshAccountStatusSoon(500);
  }

  manualResultState = {
    result: response.result || {},
    response,
    scanType: normalizedScanType,
    job,
    contextKey: requestContextKey,
    mode: "manual_paste"
  };
  acknowledgeSavedScanHandoff(response?.result?.roleSiftMeta?.scanResultId || response?.result?.["role" + "CheckMeta"]?.scanResultId || "");
  statusEl.textContent = "";
  renderPopupState();
}

function setManualScanBusy(isBusy, scanType) {
  if (!isBusy) clearScanLongRunningNotice();
  if (!scanButton || !shouldUseManualScanMode(currentTabContext)) return;
  scanButton.disabled = Boolean(isBusy);
  scanButton.classList.toggle("is-loading", Boolean(isBusy));
  scanButton.setAttribute("aria-busy", isBusy ? "true" : "false");
  scanButton.textContent = isBusy ? "Scanning…" : `Scan pasted job — ${scanCost(scanType, currentAccountStatus)} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}`;
}

function setCurrentJobScanBusy(isBusy, scanType) {
  if (!scanButton) return;
  if (!isBusy) clearScanLongRunningNotice();
  scanButton.disabled = Boolean(isBusy);
  scanButton.classList.toggle("is-loading", Boolean(isBusy));
  scanButton.setAttribute("aria-busy", isBusy ? "true" : "false");
  scanButton.textContent = isBusy ? "Scanning…" : `Scan this job — ${scanCost(scanType, currentAccountStatus)} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}`;
}

function setDirectScanLaunchBusy(isBusy, scanType) {
  if (!scanButton) return;
  scanButton.disabled = Boolean(isBusy);
  scanButton.classList.toggle("is-loading", Boolean(isBusy));
  scanButton.setAttribute("aria-busy", isBusy ? "true" : "false");
  scanButton.textContent = isBusy ? "Opening scan…" : `Scan this job — ${scanCost(scanType, currentAccountStatus)} ${currentAccountStatus?.scanQuota ? "scan" : "credits"}`;
}

function handleManualResultAction(action) {
  if (action === "upgrade-full" || action === "upgrade-deep") {
    const target = action === "upgrade-full" ? "full" : "deep";
    if (!manualResultState?.result || RoleSiftShared.SCAN_COSTS[target] <= RoleSiftShared.SCAN_COSTS[manualResultState.scanType]) return;
    const block = scanBlockInfo(target, currentAccountStatus);
    if (block) { statusEl.textContent = scanSelectionBlockStatusText(block); return; }
    const cost = scanCost(target, currentAccountStatus);
    if (!window.confirm(currentAccountStatus?.scanQuota ? `${scanDisplayLabel(target)} — 1 scan from your monthly allowance. Continue?` : `${scanDisplayLabel(target)} — up to ${cost} credits. Eligible same-job upgrades cost only the difference. Continue?`)) return;
    const scan = manualResultState.mode === "current_job" ? startCurrentJobScan(target) : startManualScan(target);
    scan.catch(error => {
      manualScanInProgress = false;
      currentJobScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || "Could not start deeper analysis.";
    });
    return;
  }
  if (action === "retry-pending-scan") {
    const pending = pendingPopupScanRetry;
    if (!pending?.requestId) return;
    const retry = pending.mode === "manual_paste"
      ? startManualScan(pending.scanType, { allowCachedReplay: true, requestId: pending.requestId })
      : startCurrentJobScan(pending.scanType, { allowCachedReplay: true, requestId: pending.requestId });
    retry.catch((error) => {
      manualScanInProgress = false;
      currentJobScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || "Could not check the pending scan status.";
    });
    return;
  }
  if (action === "retry-manual-paste") {
    clearManualResultState({ clearInputs: false, resetScanType: false });
    renderPopupState();
    startManualScan(selectedScanType, { allowCachedReplay: true }).catch((error) => {
      manualScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || "Could not retry the pasted job scan.";
    });
    return;
  }
  if (action === "add-to-priority-plan") {
    const scanResultId = manualResultState?.result?.roleSiftMeta?.scanResultId || manualResultState?.response?.scan_result_id || "";
    openPriorityPlanPage(scanResultId);
    return;
  }
  if (action === "view-saved-result") {
    const scanResultId = savedScanHandoffState?.scanResultId || "";
    if (scanResultId) openSavedScanResult(scanResultId);
    acknowledgeSavedScanHandoff(scanResultId);
    return;
  }
  if (action === "dismiss-saved-result") {
    acknowledgeSavedScanHandoff(savedScanHandoffState?.scanResultId || "");
    return;
  }
  if (action === "scan-another") {
    clearManualResultState({ clearInputs: true, sourceUrl: currentTabContext?.url || activeTabUrl || "" });
    renderPopupState();
    statusEl.textContent = currentTabContext?.safeCurrentJobMode
      ? "Open another active job posting, then scan again."
      : "Open the next job posting to scan.";
    if (manualFallbackActive || !currentTabContext?.safeCurrentJobMode) manualJobText?.focus();
    return;
  }
  if (action === "edit-paste") {
    manualFallbackActive = true;
    clearManualResultState({ clearInputs: false });
    renderPopupState();
    statusEl.textContent = "";
    manualJobText?.focus();
    return;
  }
  if (action === "paste-manually") {
    manualFallbackActive = true;
    clearManualResultState({ clearInputs: false });
    renderPopupState();
    statusEl.textContent = "";
    manualJobText?.focus();
    return;
  }
  if (action === "paste-from-clipboard") {
    pasteFromClipboardFallback().catch((error) => {
      statusEl.textContent = error?.message || "Could not paste from the clipboard.";
    });
    return;
  }
  if (action === "allow-site-permission") {
    requestOptionalHostPermissionAndRetry().catch((error) => {
      currentJobScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE;
    });
    return;
  }
  if (action === "open-direct-linkedin-job") {
    openDirectLinkedInJobPage(pendingDirectJobUrl).catch((error) => {
      statusEl.textContent = error?.message || "Could not open the full LinkedIn job page.";
    });
    return;
  }
  if (action === "back-to-linkedin-list") {
    backToLinkedInJobList(pendingBackToLinkedInListUrl || currentTabContext?.backToListUrl || "").catch((error) => {
      statusEl.textContent = error?.message || "Could not return to the LinkedIn job list.";
    });
    return;
  }
  if (action === "try-current-job") {
    clearManualResultState({ clearInputs: false, resetScanType: false });
    renderPopupState();
    startCurrentJobScan(selectedScanType).catch((error) => {
      currentJobScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || "Could not scan this job.";
    });
    return;
  }
  if (action === "rescan") {
    const rescan = manualResultState?.mode === "current_job"
      ? startCurrentJobScan(manualResultState?.scanType || selectedScanType, { allowCachedReplay: true })
      : startManualScan(manualResultState?.scanType || selectedScanType, { allowCachedReplay: true });
    rescan.catch((error) => {
      manualScanInProgress = false;
      currentJobScanInProgress = false;
      renderPopupState();
      statusEl.textContent = error?.message || "Could not re-scan this job.";
    });
    return;
  }
  if (action === "open-dashboard") {
    openDashboardPage();
    return;
  }
  if (action === "edit-profile") {
    openProfilePage();
  }
}

async function requestOptionalHostPermissionAndRetry() {
  const url = currentTabContext?.url || activeTabUrl || "";
  if (!isDirectScanAllowedUrl(url)) {
    openManualScanFallback();
    statusEl.textContent = "Direct capture isn’t available on this site. Paste the full job description instead.";
    return;
  }
  const descriptor = pendingOptionalHostPermissionDescriptor || RoleSiftHostPermissions.permissionDescriptorForUrl(url, RoleSiftDomainPolicy);
  const pattern = pendingOptionalHostPermissionPattern || descriptor.requestPattern || optionalHostPermissionPatternForUrl(url);
  if (!pattern || !descriptor.requestPatterns?.length || !chrome.permissions?.request) {
    recordScannerDebugStage("frontend", {
      optionalHostPermissionRequired: true,
      optionalHostPermissionPattern: pattern,
      optionalHostPermissionRequested: false,
      optionalHostPermissionGranted: false,
      manualPasteFallbackShown: true,
      backendScanAttempted: false,
      apiCallAttempted: false
    });
    renderManualResult({
      ok: false,
      title: "Paste the job description",
      message: SAFE_SCAN_HOST_PERMISSION_FALLBACK_MESSAGE,
      helpText: "Chrome did not offer a site permission prompt for this page.",
      fallbackActions: true,
      clipboardPasteAvailable: clipboardPasteAvailable(),
      manualPasteCtaShown: true
    });
    return;
  }
  statusEl.textContent = SAFE_SCAN_HOST_PERMISSION_MESSAGE;
  recordScannerDebugStage("frontend", {
    optionalHostPermissionRequired: true,
    optionalHostPermissionPattern: pattern,
    optionalHostPermissionRequested: true,
    optionalHostPermissionGranted: false,
    backendScanAttempted: false,
    apiCallAttempted: false
  });
  let access = { granted: false, requested: false, alreadyGranted: false };
  try {
    access = await RoleSiftHostPermissions.requestPersistentAccess(chrome.permissions, descriptor, {
      precheckedCurrentOriginAccess: pendingOptionalHostAccessPrechecked ? false : undefined
    });
  } catch (error) {
    recordScannerDebugStage("frontend", {
      optionalHostPermissionRequired: true,
      optionalHostPermissionPattern: pattern,
      optionalHostPermissionRequested: true,
      optionalHostPermissionGranted: false,
      injectionRetriedAfterPermission: false,
      permissionOrInjectionError: error?.message || "Chrome permission request failed.",
      manualPasteFallbackShown: true,
      backendScanAttempted: false,
      apiCallAttempted: false
    });
  }
  if (!access.granted) {
    statusEl.textContent = "";
    recordScannerDebugStage("frontend", {
      optionalHostPermissionRequired: true,
      optionalHostPermissionPattern: pattern,
      optionalHostPermissionRequested: Boolean(access.requested),
      optionalHostPermissionGranted: false,
      injectionRetriedAfterPermission: false,
      manualPasteFallbackShown: true,
      backendScanAttempted: false,
      apiCallAttempted: false
    });
    renderManualResult({
      ok: false,
      title: "Paste the job description",
      message: "RoleSift was not allowed to scan this site.",
      helpText: "No credits were used. Paste the job description manually to scan it.",
      fallbackActions: true,
      clipboardPasteAvailable: clipboardPasteAvailable(),
      manualPasteCtaShown: true
    });
    return;
  }
  recordScannerDebugStage("frontend", {
    optionalHostPermissionRequired: true,
    optionalHostPermissionPattern: pattern,
    optionalHostPermissionRequested: Boolean(access.requested),
    optionalHostPermissionGranted: true,
    optionalHostPermissionAlreadyGranted: Boolean(access.alreadyGranted),
    injectionRetriedAfterPermission: true,
    manualPasteFallbackShown: false,
    backendScanAttempted: false,
    apiCallAttempted: false
  });
  clearManualResultState({ clearInputs: false });
  renderPopupState();
  await startCurrentJobScan(selectedScanType, { retriedAfterPermission: true, optionalHostPermissionPattern: pattern });
}

function clearManualResultState({ clearInputs = false, sourceUrl = "", resetScanType = true } = {}) {
  if (resetScanType) selectedScanType = "quick";
  clearScanLongRunningNotice();
  manualScanInProgress = false;
  currentJobScanInProgress = false;
  manualResultState = null;
  manualResultActiveTab = "decision";
  activeManualScanRequestId = "";
  pendingDirectJobUrl = "";
  pendingBackToLinkedInListUrl = "";
  pendingOptionalHostPermissionPattern = "";
  pendingOptionalHostPermissionDescriptor = null;
  pendingOptionalHostAccessPrechecked = false;
  if (manualResultPanel) {
    manualResultPanel.hidden = true;
    manualResultPanel.innerHTML = "";
    manualResultPanel.className = "manual-result";
    delete manualResultPanel.dataset.resultMode;
  }
  if (!clearInputs) return;
  pendingManualSelectionActive = false;
  if (manualJobText) manualJobText.value = "";
  if (manualJobTitle) manualJobTitle.value = "";
  if (manualCompany) manualCompany.value = "";
  if (manualLocation) manualLocation.value = "";
  if (manualJobUrl) manualJobUrl.value = sourceUrl || "";
}

async function openDirectLinkedInJobPage(url = "") {
  if (!isSafeLinkedInDirectJobUrl(url)) {
    throw new Error("RoleSift could not identify the full LinkedIn job page URL.");
  }
  const tab = await getActiveWebTab();
  if (!tab?.id) throw new Error("No active tab found.");
  const currentRoute = resolveLinkedInJobRoute(tab.url || activeTabUrl || currentTabContext?.url || "");
  const targetRoute = resolveLinkedInJobRoute(url);
  const originalListUrl = isSafeLinkedInListUrl(currentRoute.url)
    ? currentRoute.url
    : isSafeLinkedInListUrl(currentTabContext?.originalLinkedInListUrl)
      ? currentTabContext.originalLinkedInListUrl
      : "";
  let originalLinkedInListUrlStored = false;
  if (originalListUrl && targetRoute.currentJobId) {
    originalLinkedInListUrlStored = await saveLinkedInDirectJobHandoff({
      originalLinkedInListUrl: originalListUrl,
      currentJobId: targetRoute.currentJobId,
      directJobUrl: targetRoute.directJobUrl || url
    });
  }
  statusEl.textContent = "Opening full LinkedIn job page…";
  await chrome.tabs.update(tab.id, { url });
  clearManualResultState({ clearInputs: false });
  currentTabContext = {
    ...currentTabContext,
    url,
    safeCurrentJobMode: true,
    scanCurrentJobAvailable: false,
    canScanCurrentJob: false,
    originalLinkedInListUrl: originalListUrl,
    originalLinkedInListUrlStored,
    backToListAvailable: Boolean(originalListUrl),
    backToListUrl: originalListUrl,
    warning: "Open the full LinkedIn job page, then scan again."
  };
  renderPopupState();
}

function isSafeLinkedInDirectJobUrl(url = "") {
  try {
    const parsed = new URL(String(url || ""));
    const host = parsed.hostname.toLowerCase();
    return parsed.protocol === "https:" &&
      (host === "linkedin.com" || host.endsWith(".linkedin.com")) &&
      /^\/jobs\/view\/(?:[^/?#]*-)?\d{4,}\/?$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function resolveLinkedInJobRoute(url = "") {
  const result = {
    url: RoleSiftShared.cleanText(url || ""),
    routeType: "unknown",
    currentJobId: "",
    isDirectJobView: false,
    isCollectionOrSearchRoute: false,
    directJobUrl: ""
  };
  try {
    const parsed = new URL(String(url || ""));
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" || (host !== "linkedin.com" && !host.endsWith(".linkedin.com"))) return result;
    const directMatch = parsed.pathname.match(/^\/jobs\/view\/(?:[^/?#]*-)?(\d{4,})\/?$/i);
    const queryJobId = RoleSiftShared.cleanText(parsed.searchParams.get("currentJobId") || parsed.searchParams.get("current_job_id") || "");
    const pathJobId = directMatch?.[1] || "";
    const currentJobId = pathJobId || (/^\d{4,}$/.test(queryJobId) ? queryJobId : "");
    const collectionOrSearch = /^\/jobs\/(?:collections|search|recommended|jobs)/i.test(parsed.pathname) ||
      (parsed.pathname.startsWith("/jobs/") && !directMatch && Boolean(currentJobId));
    result.currentJobId = currentJobId;
    result.isDirectJobView = Boolean(directMatch);
    result.isCollectionOrSearchRoute = Boolean(collectionOrSearch);
    result.routeType = directMatch
      ? "direct_job"
      : /^\/jobs\/search\/?/i.test(parsed.pathname)
        ? "jobs-search"
        : /^\/jobs\/collections\/recommended\/?/i.test(parsed.pathname)
          ? "jobs-collections-recommended"
          : collectionOrSearch
            ? "jobs-collection-or-search"
            : "unknown";
    result.directJobUrl = currentJobId ? `https://www.linkedin.com/jobs/view/${currentJobId}/` : "";
    return result;
  } catch {
    return result;
  }
}

function isSafeLinkedInListUrl(url = "") {
  const route = resolveLinkedInJobRoute(url);
  return Boolean(route.url && route.isCollectionOrSearchRoute && !route.isDirectJobView && route.currentJobId);
}

async function saveLinkedInDirectJobHandoff(handoff = {}) {
  const originalLinkedInListUrl = RoleSiftShared.cleanText(handoff.originalLinkedInListUrl || "");
  const currentJobId = RoleSiftShared.cleanText(handoff.currentJobId || "");
  const directJobUrl = RoleSiftShared.cleanText(handoff.directJobUrl || "");
  if (!isSafeLinkedInListUrl(originalLinkedInListUrl) || !isSafeLinkedInDirectJobUrl(directJobUrl) || !currentJobId) return false;
  try {
    const storage = chrome.storage?.session || chrome.storage?.local;
    if (!storage?.set) return false;
    await storage.set({
      [LINKEDIN_DIRECT_JOB_HANDOFF_KEY]: {
        originalLinkedInListUrl,
        currentJobId,
        directJobUrl,
        storedAt: new Date().toISOString()
      }
    });
    return true;
  } catch {
    return false;
  }
}

async function loadLinkedInDirectJobHandoff() {
  try {
    const storage = chrome.storage?.session || chrome.storage?.local;
    if (!storage?.get) return null;
    const data = await storage.get(LINKEDIN_DIRECT_JOB_HANDOFF_KEY);
    const value = data?.[LINKEDIN_DIRECT_JOB_HANDOFF_KEY];
    if (!value || typeof value !== "object") return null;
    if (!isSafeLinkedInListUrl(value.originalLinkedInListUrl) || !isSafeLinkedInDirectJobUrl(value.directJobUrl)) return null;
    return value;
  } catch {
    return null;
  }
}

async function clearLinkedInDirectJobHandoff() {
  try {
    const storage = chrome.storage?.session || chrome.storage?.local;
    if (storage?.remove) await storage.remove(LINKEDIN_DIRECT_JOB_HANDOFF_KEY);
  } catch {
    // Navigation state is convenience-only; failure should not block scanning.
  }
}

async function enrichLinkedInHandoffContext(context = {}) {
  const route = resolveLinkedInJobRoute(context.url || activeTabUrl || "");
  const handoff = await loadLinkedInDirectJobHandoff();
  const handoffMatchesDirectPage = Boolean(
    route.isDirectJobView &&
    handoff?.currentJobId &&
    route.currentJobId === handoff.currentJobId &&
    isSafeLinkedInListUrl(handoff.originalLinkedInListUrl)
  );
  return {
    ...context,
    routeType: context.routeType || route.routeType,
    currentJobIdFromUrl: context.currentJobIdFromUrl || route.currentJobId,
    directJobUrl: context.directJobUrl || route.directJobUrl,
    isDirectJobView: Boolean(context.isDirectJobView || route.isDirectJobView),
    isCollectionOrSearchRoute: Boolean(context.isCollectionOrSearchRoute || route.isCollectionOrSearchRoute),
    originalLinkedInListUrl: handoffMatchesDirectPage ? handoff.originalLinkedInListUrl : "",
    originalLinkedInListUrlStored: handoffMatchesDirectPage,
    backToListAvailable: handoffMatchesDirectPage,
    backToListUrl: handoffMatchesDirectPage ? handoff.originalLinkedInListUrl : ""
  };
}

async function backToLinkedInJobList(url = "") {
  const targetUrl = isSafeLinkedInListUrl(url) ? url : "";
  if (!targetUrl) throw new Error("RoleSift could not identify the original LinkedIn job list.");
  const tab = await getActiveWebTab();
  if (!tab?.id) throw new Error("No active tab found.");
  statusEl.textContent = "Opening LinkedIn job list…";
  await chrome.tabs.update(tab.id, { url: targetUrl });
  await clearLinkedInDirectJobHandoff();
  clearManualResultState({ clearInputs: false });
  currentTabContext = {
    ...currentTabContext,
    url: targetUrl,
    originalLinkedInListUrl: "",
    originalLinkedInListUrlStored: false,
    backToListAvailable: false,
    backToListUrl: ""
  };
  renderPopupState();
}

async function revalidateCurrentJobScanContext(expected = {}, options = {}) {
  const tab = await getActiveWebTab();
  if (!tab?.id || !RoleSiftScanContext.pageMatches(expected, { tabId: tab.id, url: tab.url || "" })) return false;
  const extracted = await tryExtractActiveJobWithTemporaryAccess(tab.id, tab.url || "");
  if (!extracted?.ok || !extracted.job) return false;
  const current = RoleSiftScanContext.create({
    tabId: tab.id,
    frameId: Number(extracted.job.selectedFrameId || extracted.readiness?.selectedFrameId || 0),
    url: extracted.job.sourceUrl || tab.url || "",
    sourceRoute: "popup_current_job",
    requestId: expected.requestId,
    job: extracted.job
  });
  return options.allowSameVisibleJob
    ? RoleSiftScanContext.resultPageMatches(expected, current)
    : RoleSiftScanContext.matches(expected, current);
}

function popupResponseIdentityMatches(response = {}, scanContext = {}, job = {}) {
  if (!response?.backendScan || response?.ok !== true || !response?.result) return true;
  const returned = response.jobIdentity ||
    response.result?.roleSiftMeta?.jobIdentity ||
    response.result?.["role" + "CheckMeta"]?.jobIdentity || {};
  const returnedFingerprint = String(returned.fingerprint || "").trim();
  if (!returnedFingerprint) return false;
  const provider = RoleSiftShared.cleanText(job.provider || job.sourceSite || "").toLowerCase().slice(0, 80);
  const providerJobId = RoleSiftShared.cleanText(scanContext.providerJobId || RoleSiftScanContext.providerJobId(job, scanContext.canonicalUrl || "")).slice(0, 160);
  const canonicalUrl = popupIdentityCanonicalUrl(scanContext.canonicalUrl || job.sourceUrl || job.applicationUrl || "", providerJobId);
  const title = RoleSiftShared.cleanText(scanContext.title || job.title || job.jobTitle || "").slice(0, 300);
  const company = RoleSiftShared.cleanText(scanContext.company || job.company || job.companyName || "").slice(0, 300);
  const contentHash = RoleSiftShared.cleanText(scanContext.contentHash || RoleSiftScanContext.contentHash(job)).slice(0, 120);
  const expectedFingerprint = popupIdentityHash([
    1,
    provider,
    providerJobId,
    canonicalUrl,
    title.toLowerCase(),
    company.toLowerCase(),
    contentHash
  ].join("|"));
  return returnedFingerprint === expectedFingerprint;
}

function popupIdentityHash(value = "") {
  return RoleSiftScanContext.identityHash(value);
}

function popupIdentityCanonicalUrl(value = "", acceptedProviderJobId = "") {
  try {
    const url = new URL(String(value || ""));
    if (!/^https?:$/.test(url.protocol)) return "";
    url.username = "";
    url.password = "";
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
    const host = url.hostname;
    const accepted = RoleSiftShared.cleanText(acceptedProviderJobId || "");
    for (const [key, item] of [...url.searchParams.entries()]) {
      const name = String(key || "").toLowerCase();
      const exactIdentity = accepted && RoleSiftShared.cleanText(item || "") === accepted;
      let allowedName = false;
      if (host === "linkedin.com" || host.endsWith(".linkedin.com")) allowedName = new Set(["currentjobid", "jobid"]).has(name);
      else if (host === "indeed.com" || host.endsWith(".indeed.com")) allowedName = new Set(["jk", "vjk", "fromjk"]).has(name);
      else if (host === "greenhouse.io" || host.endsWith(".greenhouse.io")) allowedName = name === "gh_jid" || (name === "token" && /^\/embed\/job_app\/?$/i.test(url.pathname));
      else if (host === "workday.com" || host.endsWith(".workday.com") || host === "myworkdayjobs.com" || host.endsWith(".myworkdayjobs.com")) allowedName = new Set(["requisitionid", "requisition_id", "reqid", "jobreqid"]).has(name);
      else allowedName = new Set(["currentjobid", "jobid", "job_id"]).has(name);
      const allowed = exactIdentity && allowedName;
      if (!allowed) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return "";
  }
}

function discardPopupStaleScan(requestId, scanType, manual, message = "The active job changed. Start a new scan for this job.") {
  if (activeManualScanRequestId && activeManualScanRequestId !== requestId) return;
  activeManualScanRequestId = "";
  activePopupScanPhase = "";
  manualScanInProgress = false;
  currentJobScanInProgress = false;
  clearScanLongRunningNotice();
  if (manual) setManualScanBusy(false, scanType);
  else setCurrentJobScanBusy(false, scanType);
  clearManualResultState({ clearInputs: false });
  statusEl.textContent = message;
  renderPopupState();
}

function manualScanContextKey(context = {}) {
  const contextUrl = RoleSiftScanContext.canonicalizeUrl(context.url || activeTabUrl || "");
  const providerJobId = RoleSiftScanContext.providerJobId(context, contextUrl);
  const parts = [
    contextUrl,
    providerJobId,
    context.domain || "",
    context.scanMode || "",
    context.title || "",
    context.company || ""
  ].filter(Boolean);
  return parts.length ? parts.join("|") : "";
}

function renderManualLoadingResult() {
  if (!manualResultPanel) return;
  const firstStep = currentJobScanInProgress ? SCAN_LOADING_STEPS[0] : "Checking the pasted job details";
  const steps = [firstStep, ...SCAN_LOADING_STEPS.slice(1)];
  const loadingNote = scanLoadingLongRunning
    ? "Still working. Larger job descriptions and account refreshes can take a little longer; RoleSift will recover cleanly if the scan cannot finish."
    : "Hang tight. If this page blocks extraction, RoleSift will show a retry or paste option.";
  manualResultPanel.hidden = false;
  manualResultPanel.className = "manual-result manual-result-view manual-result-loading-view";
  manualResultPanel.dataset.resultMode = "full";
  manualResultPanel.setAttribute("tabindex", "-1");
  manualResultPanel.innerHTML = `
    <section class="manual-result-loading" aria-live="polite">
      <div class="manual-loading-top">
        <span class="manual-spinner" aria-hidden="true"></span>
        <div class="manual-loading-copy">
          <strong>${escapeHtml(SCAN_LOADING_TITLE)}</strong>
          <p>${escapeHtml(SCAN_LOADING_SUBTITLE)}</p>
        </div>
      </div>
      <ul class="manual-loading-steps" aria-label="Scan steps">
        ${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
      </ul>
      <p class="manual-loading-note ${scanLoadingLongRunning ? "is-long-running" : ""}">${escapeHtml(loadingNote)}</p>
    </section>
  `;
  focusManualResultPanel({ preventRepeat: true });
}

function queueSavedScanHandoff(handoff = {}) {
  if (!handoff?.scanResultId) return;
  savedScanHandoffs = [handoff, ...savedScanHandoffs.filter((item) => item?.scanResultId !== handoff.scanResultId)];
  savedScanHandoffState = savedScanHandoffs[0] || null;
}

function renderSavedScanHandoff(handoff = {}) {
  if (!manualResultPanel || !handoff?.scanResultId) return;
  const credits = Math.max(0, Number(handoff.creditsCharged || 0));
  manualResultPanel.hidden = false;
  manualResultPanel.className = "manual-result manual-result-view manual-result-saved-handoff";
  manualResultPanel.dataset.resultMode = "inline";
  manualResultPanel.setAttribute("tabindex", "-1");
  manualResultPanel.innerHTML = `
    <div class="manual-result-inline-head">
      <span>Saved result</span>
      <strong>Your scan finished after the job page changed</strong>
    </div>
    <p class="manual-result-primary-copy">The result was saved successfully${currentAccountStatus?.scanQuota ? " and used 1 scan" : credits ? ` and used ${credits} credits` : ""}. It is not being shown as the current job result.</p>
    <p>Open the exact saved result from your private scan history.</p>
    <div class="manual-result-actions">
      <button type="button" class="manual-primary-action" data-manual-result-action="view-saved-result">View saved result</button>
      <button type="button" data-manual-result-action="dismiss-saved-result">Dismiss</button>
    </div>
  `;
  focusManualResultPanel({ preventRepeat: true });
}

function acknowledgeSavedScanHandoff(scanResultId = "") {
  const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  if (!cleanScanResultId) return;
  savedScanHandoffs = savedScanHandoffs.filter((handoff) => handoff?.scanResultId !== cleanScanResultId);
  savedScanHandoffState = savedScanHandoffs[0] || null;
  sendRuntimeMessageWithTimeout({
    type: "ACK_SAVED_SCAN_HANDOFF",
    scanResultId: cleanScanResultId
  }, 2500, null).catch(() => {});
  renderPopupState();
}

function renderManualScanResult(result = {}, response = {}, options = {}) {
  if (!manualResultPanel) return;
  const scanType = normalizeScanType(manualResultState?.scanType || result.scanType || selectedScanType);
  const job = manualResultState?.job || {};
  const enrichedResult = enrichManualResult(result, job, scanType);
  const verdict = manualDecisionVerdict(enrichedResult);
  const verdictClass = ["apply", "maybe", "skip", "high_risk"].includes(verdict) ? verdict : "maybe";
  const decisionLabel = manualDecisionLabel(enrichedResult);
  const score = manualOverallScore(enrichedResult);
  const fitBand = enrichedResult.fitBand || (RoleSiftShared.getFitBand ? RoleSiftShared.getFitBand(enrichedResult, verdict) : "");
  const confidence = manualConfidenceLabel(enrichedResult, job);
  const jobContext = manualResultJobContext(job);
  const tabs = manualResultTabs(enrichedResult, scanType);
  if (!tabs.some((tab) => tab.id === manualResultActiveTab)) manualResultActiveTab = "decision";

  manualResultPanel.hidden = false;
  manualResultPanel.className = "manual-result manual-result-view";
  manualResultPanel.dataset.resultMode = "full";
  manualResultPanel.setAttribute("tabindex", "-1");
  manualResultPanel.innerHTML = `
    <section class="manual-result-hero manual-result-${verdictClass}">
      <div class="manual-result-hero-copy">
        <span class="manual-result-kicker">${escapeHtml(scanDisplayLabel(scanType))}${response.cached ? " · Cached" : ""}</span>
        <h2 id="manualResultHeading">${escapeHtml(decisionLabel)}</h2>
        ${fitBand ? `<p class="manual-result-fit-band">${escapeHtml(fitBand)}</p>` : ""}
        ${jobContext ? `<p class="manual-result-job-context">${escapeHtml(jobContext)}</p>` : ""}
        ${response.cached ? `<p class="manual-result-cache-status">Cached replay · ${currentAccountStatus?.scanQuota ? "0 scans" : "0 credits"} used</p>` : ""}
        <div class="manual-result-meta-row" aria-label="Scan summary">
          <span>${escapeHtml(confidence)}</span>
          <span>${escapeHtml(verdictSummaryLabel(verdict))}</span>
        </div>
      </div>
      ${Number.isFinite(score) ? `
        <strong class="manual-result-score" aria-label="Compatibility score ${Math.round(score)} out of 100">
          <span>${Math.round(score)}</span>
          <small>/100</small>
          <b>compatibility</b>
        </strong>
      ` : ""}
    </section>

    <div class="manual-result-tabs" role="tablist" aria-label="Report sections">
      ${tabs.map((tab) => `
        <button
          type="button"
          id="manual-result-tab-${escapeHtml(tab.id)}"
          class="${manualResultActiveTab === tab.id ? "active" : ""}"
          data-manual-result-tab="${escapeHtml(tab.id)}"
          role="tab"
          aria-selected="${manualResultActiveTab === tab.id ? "true" : "false"}"
          aria-controls="manual-result-tabpanel"
          tabindex="${manualResultActiveTab === tab.id ? "0" : "-1"}"
        >${escapeHtml(tab.label)}</button>
      `).join("")}
    </div>

    <div id="manual-result-tabpanel" class="manual-result-body" role="tabpanel" aria-labelledby="manual-result-tab-${escapeHtml(manualResultActiveTab)}">
      ${renderManualResultTabContent(enrichedResult, response, scanType)}
    </div>

    <div class="manual-result-actions" aria-label="Optional deeper analysis">
      ${["full", "deep"].filter(type => RoleSiftShared.SCAN_COSTS[type] > RoleSiftShared.SCAN_COSTS[scanType] && !scanBlockInfo(type, currentAccountStatus)).map(type => `<button type="button" data-manual-result-action="upgrade-${type}">${escapeHtml(scanDisplayLabel(type))} — ${currentAccountStatus?.scanQuota ? "1 scan" : `up to ${scanCost(type, currentAccountStatus)} credits`}</button>`).join("")}
    </div>
    <div class="manual-result-actions" aria-label="Scan actions">
      ${(() => {
        const scanResultId = enrichedResult?.roleSiftMeta?.scanResultId || response?.scan_result_id || "";
        return scanResultId ? `<button type="button" class="manual-primary-action" data-manual-result-action="add-to-priority-plan">Add to Priority Plan</button>` : "";
      })()}
      <button type="button" class="manual-primary-action" data-manual-result-action="scan-another">Scan another job</button>
      <button type="button" data-manual-result-action="edit-paste">${manualResultState?.mode === "current_job" ? "Paste instead" : "Edit pasted text"}</button>
      <button type="button" data-manual-result-action="rescan">Re-scan</button>
    </div>

    <div class="manual-result-footer-actions">
      <button type="button" data-manual-result-action="open-dashboard">Open dashboard</button>
      <button type="button" data-manual-result-action="edit-profile">Edit profile</button>
    </div>
  `;
  if (!options.preserveFocus) focusManualResultPanel({ preventRepeat: true });
}

function renderManualResult(state = {}) {
  if (!manualResultPanel) return;
  const bullets = Array.isArray(state.bullets) ? state.bullets.filter(Boolean) : [];
  pendingDirectJobUrl = isSafeLinkedInDirectJobUrl(state.directJobUrl) ? state.directJobUrl : "";
  pendingBackToLinkedInListUrl = isSafeLinkedInListUrl(state.backToListUrl || currentTabContext?.backToListUrl)
    ? (state.backToListUrl || currentTabContext?.backToListUrl)
    : "";
  const showClipboardPaste = Boolean(state.clipboardPasteAvailable && clipboardPasteAvailable());
  const directJobPrimary = Boolean(pendingDirectJobUrl && state.fallbackPrimaryAction === "open_full_job_page");
  const pasteButton = state.allowSitePermission
    ? `<button type="button" data-manual-result-action="paste-manually">Paste job description</button>`
    : `<button type="button" class="manual-primary-action" data-manual-result-action="paste-manually">Paste job description</button>`;
  const secondaryPasteButton = `<button type="button" data-manual-result-action="paste-manually">Paste job description</button>`;
  const clipboardButton = showClipboardPaste
    ? `<button type="button" data-manual-result-action="paste-from-clipboard">Paste from clipboard</button>`
    : "";
  const permissionTargetLabel = state.optionalHostPermissionDescriptor?.supportedProvider
    ? state.optionalHostPermissionDescriptor.providerLabel
    : "this site";
  const allowSitePermissionButton = state.allowSitePermission
    ? `<button type="button" class="manual-primary-action" data-manual-result-action="allow-site-permission">Always allow scans on ${escapeHtml(permissionTargetLabel)}</button>`
    : "";
  pendingOptionalHostPermissionPattern = state.allowSitePermission
    ? RoleSiftShared.cleanText(state.optionalHostPermissionPattern || optionalHostPermissionPatternForUrl(currentTabContext?.url || activeTabUrl || ""))
    : "";
  pendingOptionalHostPermissionDescriptor = state.allowSitePermission
    ? (state.optionalHostPermissionDescriptor || RoleSiftHostPermissions.permissionDescriptorForUrl(currentTabContext?.url || activeTabUrl || "", RoleSiftDomainPolicy))
    : null;
  pendingOptionalHostAccessPrechecked = Boolean(state.allowSitePermission && state.optionalHostAccessPrechecked);
  manualResultPanel.hidden = false;
  manualResultPanel.className = `manual-result ${state.ok === false ? "manual-result-error" : ""}`.trim();
  manualResultPanel.dataset.resultMode = "inline";
  manualResultPanel.setAttribute("tabindex", "-1");
  manualResultPanel.innerHTML = `
    <div class="manual-result-inline-head">
      <span>${escapeHtml(manualFallbackStateLabel(state))}</span>
      <strong>${escapeHtml(state.title || "Manual scan mode")}</strong>
    </div>
    ${state.message ? `<p class="manual-result-primary-copy">${escapeHtml(state.message)}</p>` : ""}
    ${state.helpText ? `<p>${escapeHtml(state.helpText)}</p>` : ""}
    ${state.meta ? `<p class="manual-result-note">${escapeHtml(state.meta)}</p>` : ""}
    ${bullets.length ? `<ul class="manual-result-next-steps">${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
    ${state.retryPendingScan ? `
      <div class="manual-result-actions">
        <button type="button" class="manual-primary-action" data-manual-result-action="retry-pending-scan">Check scan status</button>
      </div>
    ` : directJobPrimary ? `
      <div class="manual-result-actions">
        <button type="button" class="manual-primary-action" data-manual-result-action="open-direct-linkedin-job">Open full job page</button>
        ${secondaryPasteButton}
        ${clipboardButton}
        ${pendingBackToLinkedInListUrl ? `<button type="button" data-manual-result-action="back-to-linkedin-list">Back to LinkedIn job list</button>` : ""}
      </div>
    ` : pendingDirectJobUrl && state.directJobOpenIsOptional ? `
      <div class="manual-result-actions">
        ${pasteButton}
        ${clipboardButton}
        <button type="button" data-manual-result-action="open-direct-linkedin-job">Open full job page</button>
        ${pendingBackToLinkedInListUrl ? `<button type="button" data-manual-result-action="back-to-linkedin-list">Back to LinkedIn job list</button>` : ""}
      </div>
    ` : pendingDirectJobUrl ? `
      <div class="manual-result-actions">
        <button type="button" class="manual-primary-action" data-manual-result-action="open-direct-linkedin-job">Open full job page</button>
        <button type="button" data-manual-result-action="paste-manually">Paste manually</button>
      </div>
    ` : state.fallbackActions ? `
      <div class="manual-result-actions">
        ${allowSitePermissionButton}
        ${pasteButton}
        ${clipboardButton}
        <button type="button" data-manual-result-action="${state.retryMode === "manual_paste" ? "retry-manual-paste" : "try-current-job"}">Try again</button>
        ${pendingBackToLinkedInListUrl ? `<button type="button" data-manual-result-action="back-to-linkedin-list">Back to LinkedIn job list</button>` : ""}
      </div>
    ` : pendingBackToLinkedInListUrl ? `
      <div class="manual-result-actions">
        <button type="button" class="manual-primary-action" data-manual-result-action="back-to-linkedin-list">Back to LinkedIn job list</button>
        <button type="button" data-manual-result-action="paste-manually">Paste job description</button>
      </div>
    ` : ""}
  `;
  focusManualResultPanel({ preventRepeat: true });
}

function focusManualResultPanel({ preventRepeat = false } = {}) {
  if (!manualResultPanel || manualResultPanel.hidden) return;
  const activeElement = document.activeElement;
  if (preventRepeat && activeElement && manualResultPanel.contains(activeElement)) return;
  window.requestAnimationFrame(() => {
    if (!manualResultPanel || manualResultPanel.hidden) return;
    manualResultPanel.focus({ preventScroll: true });
  });
}

function focusManualResultTab(tabId = "") {
  if (!manualResultPanel || manualResultPanel.hidden) return;
  window.requestAnimationFrame(() => {
    const button = Array.from(manualResultPanel.querySelectorAll("[data-manual-result-tab]"))
      .find((candidate) => candidate.dataset.manualResultTab === tabId);
    button?.focus({ preventScroll: true });
  });
}

function enrichManualResult(result = {}, job = {}, scanType = "full") {
  const safeResult = result && typeof result === "object" && !Array.isArray(result) ? result : {};
  const baseResult = { ...safeResult, scanType: safeResult.scanType || scanType };
  try {
    if (RoleSiftShared.enrichDecisionAnalysis) {
      return RoleSiftShared.enrichDecisionAnalysis(baseResult, job, currentProfile || {});
    }
  } catch {
    // Fall through to the raw result if enrichment cannot run in the popup context.
  }
  return baseResult;
}

function manualResultTabs(result = {}, scanType = "full") {
  const tabs = [
    { id: "decision", label: "Decision", available: true },
    { id: "fit", label: "Fit", available: manualResultHasFit(result) },
    { id: "profile", label: "Profile", available: manualResultHasProfile(result) },
    { id: "strategy", label: "Strategy", available: normalizeScanType(scanType) === "deep" || manualResultHasStrategy(result) },
    { id: "questions", label: "Questions", available: manualResultHasQuestions(result) }
  ].filter((tab) => tab.available);
  return tabs.length ? tabs : [{ id: "decision", label: "Decision", available: true }];
}

function renderManualResultTabContent(result = {}, response = {}, scanType = "full") {
  if (manualResultActiveTab === "fit") return renderManualFitTab(result);
  if (manualResultActiveTab === "profile") return renderManualProfileTab(result, scanType);
  if (manualResultActiveTab === "strategy") return renderManualStrategyTab(result);
  if (manualResultActiveTab === "questions") return renderManualQuestionsTab(result);
  return renderManualDecisionTab(result, response);
}

function renderManualDecisionTab(result = {}, response = {}) {
  const verdict = manualDecisionVerdict(result);
  const blocker = result.biggestBlocker || RoleSiftShared.getBiggestBlocker?.(result, verdict) || "";
  const summary = firstResultText(
    result.summary,
    result.verdictExplanation,
    result.final_decision?.reasoning,
    result.shouldApply?.reasoning
  );
  const meta = result.roleSiftMeta || result["role" + "CheckMeta"] || {};
  const scanQuality = meta.scanQuality || manualResultState?.job?.scanQuality || "";
  const historySaved = Boolean(meta.scanResultId || response.scan_result_id);
  const improvements = normaliseResultList(
    result.howToImproveFit ||
      RoleSiftShared.buildHowToImproveFit?.(result, verdict, blocker) ||
      result.briefTailoringPlan,
    4
  );
  const cautions = normaliseResultList(
    result.summaryCautions ||
      result.summary_cautions ||
      RoleSiftShared.buildSummaryCautions?.(result, verdict, blocker) ||
      (blocker ? [blocker] : []),
    4
  );
  const topReasons = normaliseResultList(result.topReasons || RoleSiftShared.buildTopReasons?.(result, verdict), 4);

  return `
    <section class="manual-result-section">
      ${renderManualTextCard("Suggested next step", result.recommendedNextStep || RoleSiftShared.getRecommendedNextStep?.(result, verdict) || "Review the strongest signal before deciding.", "manual-next-step-card")}
      ${blocker ? renderManualTextCard("Biggest blocker", blocker, "manual-warning-card", "Check before applying") : ""}
      ${topReasons.length ? renderManualListCard("Key reasons", topReasons) : ""}
      ${summary ? renderManualTextCard("Why this verdict", summary) : ""}
      ${cautions.length ? renderManualListCard("Red flags / missing requirements", cautions, "manual-warning-card") : ""}
      ${improvements.length ? renderManualListCard("What to tailor", improvements) : ""}
      <div class="manual-value-grid manual-supporting-metrics">
        ${renderManualValue("Time-worthiness", result.timeWorthiness || RoleSiftShared.getTimeWorthiness?.(verdict) || "Worth checking")}
        ${renderManualValue("Confidence", result.confidenceLevel || RoleSiftShared.getConfidenceLevel?.(result, manualResultState?.job || {}) || result.confidence || "Medium")}
      </div>
      ${scanQuality && scanQuality !== "expanded_current_job" && scanQuality !== "manual_paste" ? `<p class="manual-result-note manual-result-note-warning">Scan quality warning: this active job posting text may be incomplete. Paste the opened job description text if the result looks thin.</p>` : ""}
      ${historySaved ? `<p class="manual-result-note manual-result-note-success">Saved to your private scan history.</p>` : ""}
      ${response.cached ? `<p class="manual-result-note">This result came from a matching cached scan.</p>` : ""}
    </section>
  `;
}

function renderManualFitTab(result = {}) {
  const scores = result.scores || {};
  const scoreRows = manualScoreRows(scores);
  const breakdown = Array.isArray(result.graduateFitBreakdown)
    ? result.graduateFitBreakdown
    : RoleSiftShared.buildGraduateFitBreakdown?.(result, manualResultState?.job || {}, currentProfile || {}, manualDecisionVerdict(result)) || [];
  const positives = normaliseResultList(result.positiveSignals, 5);
  const missing = normaliseResultList(result.missingInformation || result.missingRequirements, 6);

  return `
    <section class="manual-result-section">
      ${breakdown.length ? `
        <div class="manual-fit-grid">
          ${breakdown.slice(0, 8).map((item) => {
            const isObject = item && typeof item === "object" && !Array.isArray(item);
            const factor = isObject ? firstResultText(item.factor, item.label, item.name, item.title) : "Fit factor";
            const status = isObject ? firstResultText(item.status, item.value, item.rating) : "Unknown";
            const summary = isObject ? firstResultText(item.summary, item.detail, item.description) || formatResultItem(item) : formatResultItem(item);
            return `
              <article>
                <span>${escapeHtml(factor || "Fit factor")}</span>
                <strong>${escapeHtml(status || "Unknown")}</strong>
                <small>${escapeHtml(summary || "Not enough evidence was available to compare this factor.")}</small>
              </article>
            `;
          }).join("")}
        </div>
      ` : ""}
      ${scoreRows.length ? `
        <div class="manual-score-card">
          <h3>Score breakdown</h3>
          ${scoreRows.map(([label, value]) => `
            <div class="manual-score-row">
              <span>${escapeHtml(label)}</span>
              <div><i style="width:${Math.max(0, Math.min(100, Number(value)))}%; background:${scoreColor(value)}"></i></div>
              <strong>${Math.round(Number(value))}</strong>
            </div>
          `).join("")}
        </div>
      ` : ""}
      ${positives.length ? renderManualListCard("Positive signals", positives) : ""}
      ${missing.length ? renderManualListCard("Missing information", missing, "manual-warning-card") : ""}
      ${renderManualFlags(result)}
    </section>
  `;
}

function renderManualProfileTab(result = {}, scanType = "full") {
  const notes = result.cvFitNotes || {};
  const matchedSkills = normaliseResultList(notes.matchedSkills, 10);
  const missingSkills = normaliseResultList(notes.missingSkills || result.missingRequirements, 8);
  const cvEvidence = normaliseResultList(result.cvEvidence, 5);
  const positioning = normaliseResultList(result.cvPositioningBullets, 5);
  const transferable = normaliseResultList(result.transferableStrengths, 5);
  return `
    <section class="manual-result-section">
      ${renderManualPlusAnalysis(result)}
      ${renderManualTextCard("Profile vs job", firstResultText(notes.applicationAdvice, notes.seniorityAssessment, result.shouldApply?.reasoning, result.summary) || "RoleSift compared your saved profile with the pasted job information.")}
      ${matchedSkills.length ? renderManualTagCard("Matched skills", matchedSkills) : ""}
      ${missingSkills.length ? renderManualListCard("Gaps to address", missingSkills, "manual-warning-card") : ""}
      ${cvEvidence.length ? renderManualListCard("CV evidence", cvEvidence) : ""}
      ${transferable.length ? renderManualListCard("Transferable strengths", transferable) : ""}
      ${positioning.length ? renderManualListCard("CV positioning", positioning) : ""}
      ${renderManualScreeningRisks(result)}
      ${renderManualCvEmphasis(result)}
      ${normalizeScanType(scanType) === "quick" && result.lockedPreviews?.length ? renderManualLockedPreviews(result.lockedPreviews) : ""}
    </section>
  `;
}

function renderManualStrategyTab(result = {}) {
  return `
    <section class="manual-result-section">
      ${renderManualApplicationStrategy(result)}
      ${renderManualProStrategy(result)}
      ${renderManualDeepDive(result)}
      ${!manualResultHasStrategy(result) ? renderManualTextCard("Strategy", "No separate strategy details were returned for this scan.") : ""}
    </section>
  `;
}

function renderManualQuestionsTab(result = {}) {
  const notes = result.cvFitNotes || {};
  const strategy = result.applicationStrategyPlan || result.application_strategy || {};
  const questions = normaliseResultList([
    ...normaliseResultList(result.questionsToAsk, 10),
    ...normaliseResultList(strategy.recruiter_questions || strategy.recruiterQuestions, 5)
  ], 12).filter((question, index, all) => all.indexOf(question) === index);
  const notesText = [notes.seniorityAssessment, notes.applicationAdvice].map(cleanResultText).filter(Boolean);
  return `
    <section class="manual-result-section">
      ${questions.length ? renderManualListCard("Questions to ask", questions) : renderManualTextCard("Questions to ask", "No specific questions were returned for this scan.")}
      ${notesText.length ? renderManualListCard("CV fit notes", notesText) : ""}
      ${renderManualScreeningRisks(result)}
    </section>
  `;
}

function renderManualPlusAnalysis(result = {}) {
  const plus = result.plusAnalysis;
  if (!plus || typeof plus !== "object") return "";
  const redFlags = normaliseResultList(plus.recruiterRedFlags, 4);
  const roleTags = normaliseResultList(plus.roleStyleMatch?.tags, 6);
  const emphasis = normaliseResultList(plus.whatToEmphasise, 5);
  return `
    <div class="manual-tier-extra">
      <h3>Profile Match · Fit + Risk Analysis</h3>
      ${redFlags.length ? renderManualListCard("Recruiter red flags", redFlags, "manual-warning-card") : ""}
      ${plus.biggestRejectionRisk ? renderManualTextCard("Biggest rejection risk", formatResultItem(plus.biggestRejectionRisk), "manual-warning-card") : ""}
      ${plus.effortRecommendation ? renderManualTextCard("Effort recommendation", effortRecommendationLabel(plus.effortRecommendation)) : ""}
      ${plus.applicationRoi ? renderManualTextCard("Application ROI", applicationRoiLabel(plus.applicationRoi)) : ""}
      ${roleTags.length ? renderManualTagCard("Role style match", roleTags, plus.roleStyleMatch?.summary || "") : ""}
      ${emphasis.length ? renderManualListCard("What to emphasise", emphasis) : ""}
    </div>
  `;
}

function renderManualApplicationStrategy(result = {}) {
  const strategy = result.applicationStrategyPlan || result.application_strategy;
  if (!strategy || typeof strategy !== "object") return "";
  const steps = normaliseResultList(strategy.steps, 6);
  const questions = normaliseResultList(strategy.recruiter_questions || strategy.recruiterQuestions, 4);
  return `
    <div class="manual-tier-extra">
      <h3>Application strategy</h3>
      ${renderManualTextCard(strategy.strategy_title || strategy.strategyTitle || strategyTitleLabel(strategy.strategy_label || strategy.strategyLabel), firstResultText(strategy.summary, strategy.recommended_time_investment, strategy.recommendedTimeInvestment) || "Use this strategy when deciding whether to apply.")}
      ${steps.length ? renderManualListCard("Steps", steps) : ""}
      ${questions.length ? renderManualListCard("Recruiter questions", questions) : ""}
    </div>
  `;
}

function renderManualProStrategy(result = {}) {
  const pro = result.proStrategy;
  if (!pro || typeof pro !== "object") return "";
  const priorities = normaliseResultList(pro.recruiterPriorities, 5);
  const shortlist = normaliseResultList(pro.shortlistReasons, 4);
  const rejected = normaliseResultList(pro.rejectionReasons, 4);
  const heatmap = Array.isArray(pro.tailoringPriorityHeatmap) ? pro.tailoringPriorityHeatmap : [];
  const bullets = normaliseResultList(pro.applicationStrategy?.cvBulletIdeas, 4);
  return `
    <div class="manual-tier-extra">
      <h3>Pro · Full Application Strategy</h3>
      ${pro.hiddenRoleReality ? renderManualTextCard("Hidden role reality", pro.hiddenRoleReality) : ""}
      ${priorities.length ? renderManualListCard("What the recruiter cares about", priorities) : ""}
      ${shortlist.length ? renderManualListCard("Why you could get shortlisted", shortlist) : ""}
      ${rejected.length ? renderManualListCard("Why you could get rejected", rejected, "manual-warning-card") : ""}
      ${heatmap.length ? `
        <div class="manual-fit-grid manual-heatmap-grid">
          ${heatmap.slice(0, 6).map((item) => `
            <article>
              <span>${escapeHtml(item.priority || "Important")}</span>
              <strong>${escapeHtml(item.area || "Profile area")}</strong>
              <small>${escapeHtml(item.reason || "Strengthen this if accurate.")}</small>
            </article>
          `).join("")}
        </div>
      ` : ""}
      ${pro.mostImportantMissingCvLine ? renderManualTextCard("Most important missing CV line", pro.mostImportantMissingCvLine, "manual-warning-card") : ""}
      ${pro.applicationStrategy?.positioningAngle ? renderManualTextCard("Positioning angle", pro.applicationStrategy.positioningAngle) : ""}
      ${bullets.length ? renderManualListCard("CV bullet ideas", bullets) : ""}
    </div>
  `;
}

function renderManualDeepDive(result = {}) {
  const deepDive = result.deepDive;
  if (!deepDive || typeof deepDive !== "object") return "";
  const groups = [
    ["Expectation audit", deepDive.expectationAudit],
    ["Career value read", deepDive.careerValueRead],
    ["Risk review", deepDive.riskReview],
    ["Compensation risks", deepDive.compensationRisks],
    ["Interview / task risks", deepDive.interviewRisks],
    ["Negotiation questions", deepDive.negotiationQuestions],
    ["What would change this", deepDive.whatWouldChangeRecommendation],
    ["Positioning strategy", deepDive.positioningStrategy],
    ["Do not emphasise", deepDive.doNotEmphasise]
  ];
  return `
    <div class="manual-tier-extra">
      <h3>Deep detail</h3>
      ${deepDive.decisionSummary ? renderManualTextCard("Decision summary", deepDive.decisionSummary) : ""}
      ${groups.map(([title, items]) => {
        const list = normaliseResultList(items, 8);
        return list.length ? renderManualListCard(title, list) : "";
      }).join("")}
    </div>
  `;
}

function renderManualScreeningRisks(result = {}) {
  const risks = Array.isArray(result.screeningRisks)
    ? result.screeningRisks
    : Array.isArray(result.screening_risks)
      ? result.screening_risks
      : [];
  if (!risks.length) return "";
  return `
    <div class="manual-tier-extra">
      <h3>Likely screening risks</h3>
      ${risks.slice(0, 4).map((risk) => {
        const isObject = risk && typeof risk === "object" && !Array.isArray(risk);
        const title = isObject ? firstResultText(risk.risk, risk.title, risk.point, risk.requirement) : formatResultItem(risk);
        const detail = isObject ? firstResultText(risk.why_it_matters, risk.whyItMatters, risk.summary, risk.detail, risk.reason) : "";
        const severity = isObject ? cleanResultText(risk.severity || "medium") : "medium";
        return renderManualTextCard(title || "Visible screening risk", detail || formatResultItem(risk), "manual-warning-card", `${severity} risk`);
      }).join("")}
    </div>
  `;
}

function renderManualCvEmphasis(result = {}) {
  const points = Array.isArray(result.cvEmphasis)
    ? result.cvEmphasis
    : Array.isArray(result.cv_emphasis)
      ? result.cv_emphasis
      : [];
  if (!points.length) return "";
  return `
    <div class="manual-tier-extra">
      <h3>What to emphasise in your CV/application</h3>
      ${points.slice(0, 5).map((item) => {
        const isObject = item && typeof item === "object" && !Array.isArray(item);
        const title = isObject ? firstResultText(item.point, item.title, item.requirement) : formatResultItem(item);
        const detail = isObject ? firstResultText(item.reason, item.summary, item.detail) : "";
        return renderManualTextCard(title || "Evidence to emphasise", detail || formatResultItem(item), "", emphasisSourceLabel(isObject ? item.source : ""));
      }).join("")}
    </div>
  `;
}

function renderManualLockedPreviews(previews = []) {
  const items = normaliseResultList(previews, 5);
  if (!items.length) return "";
  return renderManualListCard("Unlocked in deeper scans", items, "manual-locked-card");
}

function renderManualFlags(result = {}) {
  const flags = Array.isArray(result.flags) ? result.flags : [];
  if (!flags.length) return "";
  return `
    <div class="manual-tier-extra">
      <h3>Risk flags</h3>
      ${flags.slice(0, 5).map((flag) => renderManualTextCard(
        flag.title || "Risk flag",
        flag.detail || flag.reason || "Check this before applying.",
        flag.severity === "high" ? "manual-danger-card" : "manual-warning-card",
        [flag.category, flag.severity].filter(Boolean).join(" · ")
      )).join("")}
    </div>
  `;
}

function renderManualValue(label, value, detail = "") {
  return `
    <article>
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value || "Not visible")}</strong>
      ${detail ? `<small>${escapeHtml(detail)}</small>` : ""}
    </article>
  `;
}

function renderManualTextCard(title, body, className = "", meta = "") {
  const text = cleanResultText(body);
  if (!title && !text) return "";
  return `
    <article class="manual-mini-card ${escapeHtml(className)}">
      <h3>${escapeHtml(title || "Scan detail")}</h3>
      ${text ? `<p>${escapeHtml(text)}</p>` : ""}
      ${meta ? `<span>${escapeHtml(meta)}</span>` : ""}
    </article>
  `;
}

function renderManualListCard(title, items = [], className = "") {
  const list = normaliseResultList(items, 8);
  if (!list.length) return "";
  return `
    <article class="manual-mini-card ${escapeHtml(className)}">
      <h3>${escapeHtml(title)}</h3>
      <ul>${list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </article>
  `;
}

function renderManualTagCard(title, tags = [], detail = "") {
  const cleanTags = normaliseResultList(tags, 12);
  if (!cleanTags.length && !detail) return "";
  return `
    <article class="manual-mini-card">
      <h3>${escapeHtml(title)}</h3>
      ${detail ? `<p>${escapeHtml(detail)}</p>` : ""}
      ${cleanTags.length ? `<div class="manual-tags">${cleanTags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
    </article>
  `;
}

function manualResultHasFit(result = {}) {
  return Boolean(
    result.scores && Object.keys(result.scores).length ||
    Array.isArray(result.graduateFitBreakdown) && result.graduateFitBreakdown.length ||
    Array.isArray(result.flags) && result.flags.length ||
    Array.isArray(result.positiveSignals) && result.positiveSignals.length
  );
}

function manualResultHasProfile(result = {}) {
  return Boolean(
    result.plusAnalysis ||
    result.cvFitNotes ||
    Array.isArray(result.screeningRisks) && result.screeningRisks.length ||
    Array.isArray(result.cvEmphasis) && result.cvEmphasis.length ||
    Array.isArray(result.cvEvidence) && result.cvEvidence.length ||
    Array.isArray(result.cvPositioningBullets) && result.cvPositioningBullets.length ||
    result.applicationAngle ||
    result.shouldApply?.reasoning
  );
}

function manualResultHasStrategy(result = {}) {
  return Boolean(
    result.applicationStrategyPlan ||
    result.application_strategy ||
    result.proStrategy ||
    result.deepDive
  );
}

function manualResultHasQuestions(result = {}) {
  const strategy = result.applicationStrategyPlan || result.application_strategy || {};
  return Boolean(
    Array.isArray(result.questionsToAsk) && result.questionsToAsk.length ||
    Array.isArray(strategy.recruiter_questions) && strategy.recruiter_questions.length ||
    Array.isArray(strategy.recruiterQuestions) && strategy.recruiterQuestions.length ||
    result.cvFitNotes?.applicationAdvice ||
    result.cvFitNotes?.seniorityAssessment
  );
}

function manualDecisionVerdict(result = {}) {
  return RoleSiftShared.getDecisionVerdict ? RoleSiftShared.getDecisionVerdict(result) : "maybe";
}

function manualDecisionLabel(result = {}) {
  const verdict = manualDecisionVerdict(result);
  return cleanDisplayName(
    (RoleSiftShared.getDecisionLabel ? RoleSiftShared.getDecisionLabel(verdict) : "") ||
    result.decisionLabel ||
    result.final_decision?.decision ||
    result.shouldApply?.decision ||
    result.decision ||
    "Scan result ready"
  );
}

function manualOverallScore(result = {}) {
  const value = Number(result.overallScore ?? result.fitScore ?? result.score ?? result.scores?.overall ?? result.scores?.overallFit);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : NaN;
}

function manualScoreRows(scores = {}) {
  return [
    ["CV Match", scores.cvFit],
    ["Salary Realism", scores.salaryRealism],
    ["Contract Clarity", scores.contractClarity],
    ["Scam Safety", scores.scamRisk],
    ["Career Value", scores.careerValue],
    ["Commute/Flex", scores.commuteFlexibility],
    ["Role Clarity", scores.roleExpectationClarity]
  ].filter(([, value]) => Number.isFinite(Number(value)));
}

function scanDisplayLabel(scanType = "full") {
  return {
    quick: "Quick Check",
    full: "Profile Match",
    deep: "Application Strategy"
  }[normalizeScanType(scanType)] || "Profile Match";
}

function manualConfidenceLabel(result = {}, job = {}) {
  const confidence = firstResultText(
    result.confidenceLevel,
    RoleSiftShared.getConfidenceLevel?.(result, job),
    result.confidence
  );
  const clean = cleanDisplayName(confidence || "Medium");
  return /confidence/i.test(clean) ? clean : `${clean} confidence`;
}

function manualResultJobContext(job = {}) {
  const title = cleanDisplayName(job.title || job.jobTitle || "");
  const company = cleanDisplayName(job.company || job.companyName || "");
  const location = cleanDisplayName(job.location || job.jobLocation || "");
  const titleLine = [title, company].filter(Boolean).join(" at ");
  return [titleLine, location].filter(Boolean).join(" · ");
}

function verdictSummaryLabel(verdict = "") {
  return {
    apply: "Worth applying",
    maybe: "Review before applying",
    skip: "Probably skip",
    high_risk: "High risk"
  }[String(verdict || "").toLowerCase()] || "Review before applying";
}

function manualFallbackStateLabel(state = {}) {
  if (state.allowSitePermission) return "Permission Needed";
  if (state.ok === false) return "Scan Needs Attention";
  if (state.directJobUrl) return "Next Step";
  return "Fallback Available";
}

function effortRecommendationLabel(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return formatResultItem(value);
  return [
    value.level ? `${value.level} effort` : "",
    value.recommended_time_investment || value.recommendedTimeInvestment || "",
    value.reasoning || value.reason || ""
  ].filter(Boolean).join(" - ");
}

function applicationRoiLabel(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return formatResultItem(value);
  const score = Number(value.score ?? value.value);
  const scoreLabel = Number.isFinite(score) ? `${Math.round(score)}/10` : "";
  return [scoreLabel, value.reasoning || value.reason || value.summary || ""].filter(Boolean).join(" - ");
}

function strategyTitleLabel(value = "") {
  return {
    quick_apply: "Quick apply with light tailoring",
    light_tailor: "Lightly tailor before applying",
    tailor_heavily: "Tailor heavily if this is a priority role",
    clarify_first: "Clarify key uncertainty first",
    deprioritise: "Deprioritise unless the blocker changes"
  }[String(value || "").toLowerCase()] || "Application strategy";
}

function emphasisSourceLabel(value = "") {
  const source = String(value || "both").toLowerCase();
  if (source === "profile") return "Based on saved profile";
  if (source === "job") return "Based on pasted job text";
  return "Based on profile + pasted job text";
}

function normaliseResultList(value, limit = 8) {
  const source = Array.isArray(value) ? value : value === null || value === undefined || value === "" ? [] : [value];
  return source
    .flatMap((item) => Array.isArray(item) ? item : [item])
    .map(formatResultItem)
    .filter(Boolean)
    .slice(0, limit);
}

function formatResultItem(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return cleanResultText(value);
  if (Array.isArray(value)) return value.map(formatResultItem).filter(Boolean).join(", ");
  if (typeof value !== "object") return cleanResultText(value);

  const title = firstResultText(value.point, value.title, value.risk, value.requirement, value.factor, value.name, value.text);
  const detail = firstResultText(value.why_it_matters, value.whyItMatters, value.reasoning, value.reason, value.teaser, value.summary, value.detail, value.description);
  const evidence = formatEvidenceText(value.evidence || value);
  const meta = [
    value.severity ? `Severity: ${cleanResultText(value.severity)}` : "",
    value.confidence ? `Confidence: ${cleanResultText(value.confidence)}` : "",
    value.source ? `Source: ${cleanResultText(value.source)}` : "",
    evidence
  ].filter(Boolean).join(". ");
  const main = title && detail && title !== detail ? `${title} - ${detail}` : title || detail;

  if (main && meta) return `${main}. ${meta}`;
  if (main) return main;
  if (meta) return meta;
  return "";
}

function formatEvidenceText(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const profile = firstResultText(value.profile, value.profileEvidence);
  const job = firstResultText(value.job, value.jobEvidence);
  return [
    profile ? `Profile: ${profile}` : "",
    job ? `Job: ${job}` : ""
  ].filter(Boolean).join(". ");
}

function firstResultText(...values) {
  for (const value of values) {
    const text = cleanResultText(value);
    if (text && text !== "[object Object]") return text;
  }
  return "";
}

function cleanResultText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return "";
  return String(value)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function scoreColor(value) {
  const score = Number(value);
  if (score >= 78) return "#54b883";
  if (score >= 55) return "#f4c64f";
  return "#ef6b6b";
}

function createPopupRequestId() {
  return `popup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_.:-]/g, "");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderUnavailableState(message) {
  currentProfile = {};
  currentAuth = {};
  currentAccountStatus = null;
  currentAllowance = null;
  backendAvailable = false;
  currentBackendError = "";
  currentBackendMessage = "";
  currentBackendStatusCode = 0;
  requiresLogin = true;
  requiresBackend = true;

  accountNameEl.textContent = "Not signed in";
  accountStateEl.textContent = "Status unavailable";
  setPlanBadge("Unknown", "blocked");
  creditsRemaining.textContent = "-- / --";
  creditsPlan.textContent = "Backend unavailable";
  authStatusEl.textContent = message;
  loginButton.hidden = false;
  pricingButton.hidden = true;
  renderScanButtons(null, false, false);
  renderPopupState();
}

function canUseScanType(scanType, accountStatus) {
  return !scanBlockInfo(scanType, accountStatus);
}

function scanBlockInfo(scanType, accountStatus, options = {}) {
  if (!accountStatus) {
    return {
      code: "ACCOUNT_STATUS_UNAVAILABLE",
      message: isAccountChecking() ? "Checking account status." : accountStatusErrorCopy(currentBackendError, currentBackendMessage),
      helpText: accountStatusHelpText(currentBackendError),
      showPricing: false
    };
  }

  const normalizedScanType = normalizeScanType(scanType);
  const currentPlan = normalizePlan(accountStatus.plan || accountStatus.planKey);
  if (accountRequiresSetup(accountStatus)) {
    return {
      code: "PROFILE_SETUP_REQUIRED",
      message: "Complete your profile to start scanning.",
      helpText: "RoleSift needs your preferences before it can judge whether a job is worth your time.",
      showPricing: false,
      showSetup: true,
      setupUrl: accountStatus.setupUrl || accountStatus.setup_url || "/site/setup.html"
    };
  }
  if (requiresConfirmedEmail(accountStatus)) {
    return {
      code: "EMAIL_CONFIRMATION_REQUIRED",
      message: "Please confirm your email before using free scans.",
      helpText: "Open the confirmation email from Supabase, then return to RoleSift.",
      showPricing: false
    };
  }

  if (accountStatus?.private_beta_blocked) {
    return {
      code: accountStatus.private_beta_status === "expired" ? "INVITE_ACCESS_EXPIRED" : "INVITE_ACCESS_REQUIRED",
      message: accountStatus.private_beta_message || "Access is currently invite-only. Use the account that was invited or request a fresh access code.",
      helpText: "Use the invited email or request access.",
      showPricing: false,
      setupUrl: "/site/invite-access.html"
    };
  }

  if (!isAllowedScanType(normalizedScanType, accountStatus)) {
    return {
      code: "SCAN_TYPE_NOT_ALLOWED",
      message: disallowedScanMessage(currentPlan, normalizedScanType),
      helpText: "Choose an included scan type or upgrade your plan.",
      showPricing: true
    };
  }

  if (isProDeepLimitReached(normalizedScanType, accountStatus)) {
    const planForLimits = normalizePlan(accountStatus?.plan || accountStatus?.planKey);
    const isEarlyAccess = planForLimits === "beta_pro";
    return {
      code: isEarlyAccess ? "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" : "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED",
      message: isEarlyAccess
        ? "Your Early Access Pro plan includes 2 Application Strategy scans per week."
        : "You've used your Plus Application Strategy scans for this week. Upgrade to Pro for more Application Strategy scans.",
      helpText: "Quick Check and Profile Match remain available if you have credits.",
      showPricing: true
    };
  }

  const allowance = creditAllowance(accountStatus);
  if (allowance === null) return null;
  const remaining = creditsAvailableForScan(normalizedScanType, accountStatus);
  const cost = scanCost(normalizedScanType, accountStatus);
  if (accountStatus?.scanQuota && remaining < cost && !options.allowCachedReplay) return { code: "MONTHLY_SCAN_LIMIT_REACHED", message: "All 200 scans are used or in progress for this billing period.", helpText: "Your allowance renews with your subscription. No overage charges apply.", showPricing: false };
  if (remaining < cost) {
    // Explicit replays may reach the backend cache lookup, which happens before
    // allowance enforcement and never reserves credit on a miss. Initial scans
    // remain blocked before page extraction when the balance is insufficient.
    if (options.allowCachedReplay) return null;
    return {
      code: "SCAN_LIMIT_REACHED",
      message: privateBetaLimitMessage(normalizedScanType, accountStatus) || (remaining === 0 ? "No credits remaining." : "Not enough credits for this scan."),
      helpText: "View plans to continue with this scan type.",
      showPricing: true
    };
  }
  return null;
}

function hasInsufficientScan(accountStatus) {
  return ["quick", "full", "deep"].some((scanType) => Boolean(scanBlockInfo(scanType, accountStatus)));
}

function scanButtonTitle(scanType, signedIn, backendReady, accountStatus) {
  if (!signedIn) return "Log in to scan jobs.";
  if (!currentProfile?.backendUrl) return "Set your backend URL in Settings.";
  if (isAccountChecking()) return "Checking account status.";
  if (currentBackendError === "ACCOUNT_STATUS_ERROR") return accountStatusErrorMessage();
  if (!backendReady || !accountStatus?.ok) return backendUnavailableMessage();
  if (accountRequiresSetup(accountStatus)) return "Complete your profile before scanning jobs.";
  const block = scanBlockInfo(scanType, accountStatus);
  if (block) return block.message;
  return "";
}

function accountStateLabel(signedIn, accountReady, backendReady) {
  if (!signedIn) {
    return currentBackendError === "AUTHENTICATION_REQUIRED" ? "Please log in again" : "Log in before scanning";
  }
  if (!currentProfile?.backendUrl) return "Backend URL missing";
  if (accountReady && accountRequiresSetup(currentAccountStatus)) return "Profile setup required";
  if (accountReady && backendReady) return "Account connected";
  if (isAccountChecking()) return "Checking account…";
  if (currentBackendError === "AUTHENTICATION_REQUIRED") return "Please log in again";
  if (currentBackendError === "ACCOUNT_STATUS_ERROR") return "Account status error";
  if (currentBackendError === "REQUEST_TIMEOUT") return "Account check timed out";
  if (currentBackendError === "NON_JSON_RESPONSE") return "API routing issue";
  if (!backendReady) return "Backend unavailable";
  return "Account status unavailable";
}

function backendUnavailableMessage() {
  if (isAccountChecking()) return "Checking account status. Try again in a moment.";
  if (currentBackendError === "AUTHENTICATION_REQUIRED") return "Sign in to RoleSift to load your plan and credits.";
  if (currentBackendError === "REQUEST_TIMEOUT") return "RoleSift account status took too long to respond. Try again in a moment.";
  if (currentBackendError === "NON_JSON_RESPONSE") return "RoleSift returned a webpage instead of account data. Check the API base URL in Settings.";
  const backendUrl = appBaseUrl();
  if (isLocalBackendUrl(backendUrl)) {
    return `Using local backend URL at ${backendUrl}. Open Settings to switch to production, or start the local RoleSift dev server.`;
  }
  return `Could not reach RoleSift at ${backendUrl}. Check your connection and try again.`;
}

function accountStatusErrorMessage() {
  const suffix = currentBackendStatusCode ? ` (${currentBackendStatusCode})` : "";
  return accountStatusErrorCopy(currentBackendError, currentBackendMessage, suffix);
}

function accountStatusErrorCopy(code = "", message = "", suffix = "") {
  const cleanCode = String(code || "").toUpperCase();
  if (cleanCode === EXTENSION_RUNTIME_UNAVAILABLE_CODE) return EXTENSION_RUNTIME_UNAVAILABLE_MESSAGE;
  if (cleanCode === "AUTHENTICATION_REQUIRED") return "Sign in to RoleSift to load your plan and credits.";
  if (cleanCode === "REQUEST_TIMEOUT") return "RoleSift account status took too long to respond. Try again in a moment.";
  if (cleanCode === "NON_JSON_RESPONSE") return "RoleSift returned a webpage instead of account data. Check the API base URL in Settings.";
  if (cleanCode === "BACKEND_URL_MISSING") return "Open Settings to confirm the RoleSift backend connection.";
  if (cleanCode === "ACCOUNT_STATUS_REFRESHING") return "Checking account status…";
  if (cleanCode === "BACKEND_UNAVAILABLE") return "Could not reach RoleSift. Check your connection and try again.";
  if (message) return `Account status error${suffix}: ${message}`;
  return `Account status temporarily unavailable${suffix}. Try again shortly.`;
}

function accountStatusHelpText(code = "") {
  const cleanCode = String(code || "").toUpperCase();
  if (cleanCode === "AUTHENTICATION_REQUIRED") return "Open RoleSift login, then return to this job page.";
  if (cleanCode === "REQUEST_TIMEOUT") return "Try again in a moment. Recent account data may appear while RoleSift refreshes.";
  if (cleanCode === "NON_JSON_RESPONSE") return "Open Extension Settings and confirm the backend URL is https://rolesift.com.";
  if (cleanCode === "BACKEND_UNAVAILABLE") return "Check your connection or open Extension Settings.";
  return "Try again, or open Extension Settings to confirm the backend connection.";
}

function setPlanBadge(label, state) {
  planBadgeEl.textContent = label;
  planBadgeEl.classList.toggle("free-plan", state === "free");
  planBadgeEl.classList.toggle("blocked-plan", state === "blocked");
}

function scanCost(scanType, accountStatus) {
  if (accountStatus?.scanQuota) return 1;
  const costs = accountStatus?.scan_costs || currentAllowance?.scanCreditCosts || RoleSiftShared.SCAN_COSTS;
  if (scanType === "full") return Number(costs.full_cv ?? costs.full ?? RoleSiftShared.SCAN_COSTS.full);
  return Number(costs[scanType] ?? RoleSiftShared.SCAN_COSTS[scanType] ?? RoleSiftShared.SCAN_COSTS.full);
}

function normalizeScanType(scanType) {
  const cleanType = String(scanType || "full").toLowerCase();
  if (cleanType === "full_cv") return "full";
  if (["quick", "full", "deep"].includes(cleanType)) return cleanType;
  return "full";
}

function isAllowedScanType(scanType, accountStatus) {
  const allowed = accountStatus?.allowed_scan_types || currentAllowance?.allowedScanTypes || [];
  if (!allowed.length) return true;
  const publicType = normalizeScanType(scanType) === "full" ? "full_cv" : normalizeScanType(scanType);
  return allowed.includes(publicType);
}

function requiresConfirmedEmail(accountStatus) {
  return Boolean(accountStatus?.requires_confirmed_email) && accountStatus?.email_confirmed === false;
}

function accountRequiresSetup(accountStatus) {
  return Boolean(accountStatus?.ok && (
    accountStatus.setupRequired ||
    accountStatus.setup_required ||
    accountStatus.profileComplete === false ||
    accountStatus.profile_complete === false
  ));
}

function isProDeepLimitReached(scanType, accountStatus) {
  if (normalizeScanType(scanType) !== "deep") return false;
  if (!["plus", "beta_pro"].includes(normalizePlan(accountStatus?.plan || accountStatus?.planKey))) return false;
  const remaining = deepScanRemainingValue(accountStatus);
  return remaining !== null && remaining <= 0;
}

function disallowedScanMessage(plan, scanType) {
  const currentPlan = normalizePlan(plan);
  const normalizedScanType = normalizeScanType(scanType);
  if (currentPlan === "beta" && normalizedScanType !== "quick") return "This invite-access account is not approved for this scan level.";
  if (currentPlan === "starter" && normalizedScanType === "deep") return "Application Strategy scans are not included in Starter.";
  if (currentPlan === "free" && currentAccountStatus?.beta_expired && normalizedScanType !== "quick") return "Your Early Access Pro period has ended. Profile Match and Application Strategy require a paid plan.";
  if (currentPlan === "free" && normalizedScanType !== "quick") return "Free users can only use Quick Check.";
  if (normalizedScanType === "deep") return "This scan type requires Pro or an eligible existing subscription.";
  return "This scan type is not included in your current plan.";
}

function creditsLeft(accountStatus) {
  if (accountStatus?.scanQuota) return accountStatus.scanQuota.remaining;
  const value = Number(accountStatus?.credits_remaining ?? currentAllowance?.creditsRemaining ?? 0);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function creditsAvailableForScan(scanType, accountStatus) {
  return creditsLeft(accountStatus);
}

function privateBetaLimitMessage(scanType, accountStatus) {
  if (normalizePlan(accountStatus?.plan || accountStatus?.planKey) !== "beta") return "";
  if (normalizeScanType(scanType) === "full") return "You do not have enough invite-access credits for another Profile Match.";
  if (normalizeScanType(scanType) === "deep") return "You do not have enough invite-access credits for Application Strategy.";
  return "You do not have enough invite-access credits for this scan. Please submit feedback or contact RoleSift support for more access.";
}

function creditAllowance(accountStatus) {
  if (accountStatus?.scanQuota) return accountStatus.scanQuota.limit;
  const value = accountStatus?.credit_allowance ?? accountStatus?.weekly_credit_allowance ?? currentAllowance?.creditsAllowed;
  if (value === null) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
}

function allowanceFromAccountStatus(accountStatus) {
  if (!accountStatus?.ok) return null;
  const allowance = creditAllowance(accountStatus);
  const remaining = creditsLeft(accountStatus);
  return {
    ok: true,
    currentPlan: normalizePlan(accountStatus.plan || accountStatus.planKey),
    scanQuota: accountStatus.scanQuota || null,
    creditsAllowed: allowance,
    creditsRemaining: remaining,
    creditsUsed: allowance === null ? 0 : Math.max(0, allowance - remaining),
    creditWindow: creditWindowFromAccountStatus(accountStatus),
    subscriptionStatus: accountStatus.subscription_status || "none",
    betaStatus: accountStatus.beta_status || null,
    betaActive: Boolean(accountStatus.beta_active),
    betaExpired: Boolean(accountStatus.beta_expired),
    betaExpiresAt: accountStatus.beta_expires_at || null,
    betaDaysRemaining: accountStatus.beta_days_remaining ?? null,
    scanCreditCosts: accountStatus.scan_costs || RoleSiftShared.SCAN_COSTS,
      allowedScanTypes: accountStatus.allowed_scan_types || [],
    emailConfirmed: accountStatus.email_confirmed !== false,
    requiresConfirmedEmail: Boolean(accountStatus.requires_confirmed_email),
    deepScansUsed: deepScanRemainingValue(accountStatus) === null ? 0 : Math.max(0, 2 - deepScanRemainingValue(accountStatus)),
    deepScansAllowed: deepScanRemainingValue(accountStatus) === null ? null : 2,
    deepScansRemaining: deepScanRemainingValue(accountStatus)
  };
}

function creditWindowFromAccountStatus(accountStatus) {
  if (accountStatus?.credit_window) return String(accountStatus.credit_window).toLowerCase();
  return normalizePlan(accountStatus?.plan || accountStatus?.planKey) === "free" ? "lifetime" : "week";
}

function deepScanRemainingValue(accountStatus) {
  const value = accountStatus?.deep_scans_remaining_if_applicable;
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : null;
}

function betaApplicationStrategySuffix(accountStatus) {
  if (!accountStatus?.beta_active) return "";
  const remaining = deepScanRemainingValue(accountStatus);
  if (remaining === null) return "";
  return ` · ${remaining} strategy left`;
}

function creditWindowLabel(windowName) {
  const cleanWindow = String(windowName || "week").toLowerCase();
  if (cleanWindow === "private_beta") return "invite-access";
  if (cleanWindow === "lifetime") return "lifetime";
  if (cleanWindow === "month") return "monthly";
  return "weekly";
}

function normalizePlan(plan) {
  const cleanPlan = String(plan || "free").trim().toLowerCase();
  if (cleanPlan === "beta") return "beta";
  if (RoleSiftShared.normalizePlanKey) return RoleSiftShared.normalizePlanKey(cleanPlan);
  if (cleanPlan === "sprint") return "pro";
  return ["free", "starter", "plus", "beta_pro", "pro"].includes(cleanPlan) ? cleanPlan : "free";
}

function formatPlanName(plan) {
  const cleanPlan = normalizePlan(plan);
  if (cleanPlan === "beta") return "Invite Access";
  return RoleSiftShared.planDisplayName ? RoleSiftShared.planDisplayName(cleanPlan) : {
    free: "Free",
    starter: "Starter",
    plus: "Plus",
    beta_pro: "Early Access Pro",
    pro: "Pro"
  }[cleanPlan] || "Free";
}

function cleanDisplayName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

async function sendToActiveTab(message) {
  statusEl.textContent = "Sending to active tab…";
  const tab = await getActiveWebTab();
  if (!tab?.id) {
    statusEl.textContent = "No active tab found.";
    return;
  }
  if (!isDirectScanAllowedUrl(tab.url || "")) {
    statusEl.textContent = "Scan from the sidebar or use Manual scan for this site.";
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, message);
    statusEl.textContent = "Done.";
    window.close();
  } catch (error) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: FULL_CONTENT_SCRIPT_FILES
      });
      await chrome.tabs.sendMessage(tab.id, message);
      statusEl.textContent = "Done.";
      window.close();
    } catch (injectionError) {
      statusEl.textContent = "Open a specific job advert and try again.";
    }
  }
}

async function openLoginPage() {
  if (authFlowInProgress) return;
  authFlowInProgress = true;
  loginButton.disabled = true;
  loginButton.textContent = "Opening secure login…";
  statusEl.textContent = "Opening secure RoleSift login…";
  statusPill.textContent = "Signing in";

  try {
    const response = await sendRuntimeMessageWithTimeout({
      type: "START_EXTENSION_AUTH_FLOW",
      backendUrl: appBaseUrl(),
      activeTabId,
      activeTabUrl,
      mode: "login"
    }, 5 * 60 * 1000);

    if (!response?.ok) {
      statusEl.textContent = response?.error || "Login failed. Please try again.";
      return;
    }

    applyBootstrapState(response);
    renderAllAccountState();
    renderPopupState();
    statusEl.textContent = "Logged in. You can scan this job now.";
    refreshAccountStatusSoon(250);
  } catch (error) {
    statusEl.textContent = error?.message || "Login failed. Please try again.";
  } finally {
    authFlowInProgress = false;
    loginButton.disabled = false;
    loginButton.textContent = "Log in / Create account";
    renderPopupState();
  }
}

async function logoutFromPopup() {
  if (activeManualScanRequestId) {
    discardPopupStaleScan(activeManualScanRequestId, selectedScanType, manualScanInProgress, "Logged out. The pending scan was discarded.");
  }
  if (logoutButton) {
    logoutButton.disabled = true;
    logoutButton.textContent = "Logging out…";
  }
  statusEl.textContent = "Logging out…";
  try {
    const response = await sendRuntimeMessageWithTimeout({
      type: "AUTH_LOGOUT",
      backendUrl: appBaseUrl()
    }, 8000);
    currentAuth = response?.auth || { authenticated: false };
    currentAccountStatus = null;
    currentAllowance = null;
    statusEl.textContent = response?.ok ? "Logged out." : response?.error || "Could not log out.";
    renderAllAccountState();
    renderPopupState();
  } finally {
    if (logoutButton) {
      logoutButton.disabled = false;
      logoutButton.textContent = "Log out";
    }
  }
}

function openPricingPage() {
  const baseUrl = appBaseUrl();
  const hasConfiguredBackend = Boolean(currentProfile?.backendUrl);
  chrome.tabs.create({ url: hasConfiguredBackend ? `${baseUrl}/site/pricing.html` : `${baseUrl}/site/index.html#pricing` });
}

function openInviteAccessPage() {
  chrome.tabs.create({ url: `${appBaseUrl()}/site/invite-access.html` });
}

function openDashboardPage() {
  chrome.tabs.create({ url: `${appBaseUrl()}/site/dashboard.html` });
}

function openPriorityPlanPage(scanResultId = "") {
  const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  const query = cleanScanResultId ? `?add=${encodeURIComponent(cleanScanResultId)}` : "";
  chrome.tabs.create({ url: `${appBaseUrl()}/dashboard/priority-plan${query}` });
}

function openSavedScanResult(scanResultId = "") {
  const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  if (!cleanScanResultId) return;
  chrome.tabs.create({ url: `${appBaseUrl()}/site/scan-history.html#scan=${encodeURIComponent(cleanScanResultId)}` });
}

function openProfilePage() {
  chrome.tabs.create({ url: `${appBaseUrl()}/site/setup.html` });
}

function appBaseUrl() {
  return String(currentProfile?.backendUrl || DEFAULT_APP_URL).replace(/\/$/, "");
}

function isLocalBackendUrl(url) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(url || ""));
}

function isAccountChecking() {
  return currentBackendError === "ACCOUNT_STATUS_REFRESHING" || accountStatusRefreshing && accountStatusCached;
}

function isInviteAccessBlocked() {
  return Boolean(currentAuth?.authenticated && currentAccountStatus?.ok && currentAccountStatus.private_beta_blocked);
}

function promiseWithTimeout(promise, timeoutMs, fallbackValue) {
  let timeoutId = null;
  const timeoutPromise = new Promise((resolve) => {
    timeoutId = setTimeout(() => resolve(fallbackValue), Math.max(0, Number(timeoutMs || 0)));
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = Object.freeze({
    SAFE_CURRENT_JOB_SCRIPT_FILES,
    FULL_CONTENT_SCRIPT_FILES,
    rolesiftExtractCurrentJobFrame,
    aggregateGenericFrameExtractions,
    aggregateLinkedInFrameExtractions,
    normalizeSafeCurrentJobFrameExtraction,
    tryExtractActiveJobAcrossFrames,
    scanBlockInfo,
    scanSelectionBlockStatusText,
    sanitizeScannerDebugDetails
  });
}
