importScripts("../lib/buildInfo.js", "../lib/domainPolicy.js", "../lib/jobMetadata.js", "./messageSecurity.js", "../lib/shared.js", "../lib/scanContext.js", "../lib/scanLifecycle.js", "../lib/supabaseAuth.js", "../lib/apiClient.js");

const DomainPolicy = self.RoleSiftDomainPolicy;
const Shared = self.RoleSiftShared;
const ApiClient = self.RoleSiftApiClient;
const Auth = self.RoleSiftSupabaseAuth;
const MessageSecurity = self.RoleSiftMessageSecurity;
const BuildInfo = self.RoleSiftBuildInfo || {};
const ScanContext = self.RoleSiftScanContext;
const ScanLifecycle = self.RoleSiftScanLifecycle;

const MIN_SCAN_JOB_TEXT_CHARS = 120;
const LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS = 400;
const ACCOUNT_STATUS_CACHE_MAX_AGE_MS = 10 * 60 * 1000;
const ACCOUNT_STATUS_BOOTSTRAP_WAIT_MS = 1200;
const EXTENSION_AUTH_FLOW_KEY = "rolesift_extension_auth_flow";
const EXTENSION_AUTH_FLOW_MAX_AGE_MS = 10 * 60 * 1000;
const EXTENSION_AUTH_ALLOWED_RUNTIME_IDS = new Set([
  "bcfdfkgonaljdogklcbopkpfflbicdol",
  "acbejamelfjgaknicnlfpdnlbffggfgi"
]);
const SCAN_SELECTION_CONTEXT_MENU_ID = "rolesift-scan-selection";
const PENDING_MANUAL_SELECTION_KEY = "rolesift_pending_manual_selection";
const PENDING_MANUAL_SELECTION_TTL_MS = 2 * 60 * 1000;
const PENDING_SCAN_KEY = "rolesift_pending_scan";
const PENDING_SCAN_TTL_MS = 15 * 60 * 1000;
const MAX_PENDING_MANUAL_SELECTION_CHARS = 30000;
const SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION = "active-job-visible-anchor-v1";
const SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS = 3000;
const SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS = 6500;
const contentScriptTabIds = new Set();
let lastActiveWebTab = { tabId: 0, windowId: 0, url: "", updatedAt: 0 };
let pendingManualSelectionMemory = null;
// Approved-direct RoleSift/local preview overlay only.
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
const STORAGE_KEYS = {
  profile: "rolesift_profile",
  credits: "rolesift_credits",
  permissions: "rolesift_permissions",
  cache: "rolesift_scan_cache",
  scanGeneration: "rolesift_scan_identity_generation",
  accountStatus: "rolesift_account_status",
  savedScanHandoffs: "rolesift_saved_scan_handoffs"
};
STORAGE_KEYS.scannerEvents = "rolesift_scanner_failure_events";
const MAX_SCANNER_FAILURE_EVENTS = 50;
const SCANNER_FAILURE_STAGES = new Set(["permission", "injection", "extraction", "runtime_message", "validation"]);
const SCANNER_FAILURE_CODES = new Set([
  "ACTIVE_JOB_EXTRACTION_TIMEOUT", "ACTIVE_TAB_ACCESS_FAILED", "FRAME_HELPER_UNAVAILABLE",
  "HOST_PERMISSION_REQUIRED", "JOB_EXTRACTION_FAILED", "JOB_LISTING_PAGE", "JOB_TEXT_INVALID",
  "LINKEDIN_JOB_DESCRIPTION_UNAVAILABLE", "LOW_CONFIDENCE_EXTRACTION", "NO_JOB_DETECTED",
  "NO_JOB_TEXT", "RUNTIME_INJECTION_FAILED", "RUNTIME_MESSAGE_FAILED"
]);
const LINKEDIN_ABOUT_JOB_SELECTED_PATHS = new Set(["linkedin_about_the_job_anchor", "linkedin_direct_about_job_anchor", "linkedin_about_anchor_first", "linkedin_about_anchor_bounded", "linkedin_active_detail_panel"]);
const LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH = "linkedin_active_detail_panel";
const LEGACY_STORAGE_KEYS = {
  [STORAGE_KEYS.profile]: "role" + "check_profile",
  [STORAGE_KEYS.credits]: "role" + "check_credits",
  [STORAGE_KEYS.permissions]: "role" + "check_permissions",
  [STORAGE_KEYS.cache]: "role" + "check_scan_cache"
};

setTrustedStorageAccessLevel().catch(() => {});
clearScannerLocalResultCache().catch(() => {});
clearPendingManualSelection().catch(() => {});
configureSidePanel().catch(() => {});
trackActiveWebTabs();

chrome.runtime.onInstalled.addListener(() => {
  migrateStoredBackendUrl().catch(() => {});
  configureSidePanel().catch(() => {});
  setupContextMenus();
});

chrome.runtime.onStartup?.addListener?.(() => {
  configureSidePanel().catch(() => {});
  setupContextMenus();
});

function setupContextMenus() {
  if (!chrome.contextMenus?.create || !chrome.contextMenus?.remove) return;
  chrome.contextMenus.remove(SCAN_SELECTION_CONTEXT_MENU_ID, () => {
    const removeError = chrome.runtime.lastError;
    if (removeError && !isExpectedMissingContextMenuError(removeError)) {
      console.warn("RoleSift context menu removal failed:", removeError.message || removeError);
    }
    createScanSelectionContextMenu();
  });
}

function createScanSelectionContextMenu() {
  chrome.contextMenus.create({
    id: SCAN_SELECTION_CONTEXT_MENU_ID,
    title: "RoleSift: Scan selected job text",
    contexts: ["selection"],
    documentUrlPatterns: [
      "http://localhost/*",
      "http://127.0.0.1/*",
      "https://rolesift.com/*",
      "https://www.rolesift.com/*",
      "https://*.rolesift.com/*"
    ]
  }, () => {
    const createError = chrome.runtime.lastError;
    if (!createError) return;
    if (isDuplicateContextMenuError(createError)) return;
    console.warn("RoleSift context menu creation failed:", createError.message || createError);
  });
}

function isExpectedMissingContextMenuError(error) {
  return /cannot find|not found|does not exist|no menu item/i.test(String(error?.message || error || ""));
}

function isDuplicateContextMenuError(error) {
  return /duplicate id|already exists/i.test(String(error?.message || error || ""));
}

chrome.contextMenus?.onClicked?.addListener?.((info, tab) => {
  if (info.menuItemId !== SCAN_SELECTION_CONTEXT_MENU_ID || !tab?.id) return;
  if (!canUseDirectScanForUrl(tab.url || info.pageUrl || "")) {
    // Do not read, retain, or transmit selected text from restricted or unknown
    // pages. The side panel opens a normal empty paste field instead.
    clearPendingManualSelection()
      .then(() => openManualScanSurface(tab))
      .catch(() => openManualScanSurface(tab).catch(() => {}));
    return;
  }
  sendSelectionToTab(tab.id, {
    type: "SCAN_SELECTED_TEXT",
    text: info.selectionText || "",
    sourceUrl: tab.url || ""
  });
});

async function preserveManualSelectionForFallback(info = {}, tab = {}) {
  const text = Shared.cleanText(info.selectionText || "").slice(0, MAX_PENDING_MANUAL_SELECTION_CHARS);
  if (!text) return;
  const pending = {
    text,
    sourceUrl: sanitizeReturnUrl(tab.url || info.pageUrl || ""),
    tabId: Number(tab.id || 0),
    createdAt: Date.now()
  };
  pendingManualSelectionMemory = pending;
  if (chrome.storage?.session?.set) {
    await chrome.storage.session.set({ [PENDING_MANUAL_SELECTION_KEY]: pending });
  }
}

async function consumePendingManualSelection() {
  const stored = chrome.storage?.session?.get
    ? await chrome.storage.session.get(PENDING_MANUAL_SELECTION_KEY)
    : {};
  const pending = stored?.[PENDING_MANUAL_SELECTION_KEY] || pendingManualSelectionMemory;
  await clearPendingManualSelection();
  if (!pending || Date.now() - Number(pending.createdAt || 0) > PENDING_MANUAL_SELECTION_TTL_MS) {
    return { ok: true, selection: null };
  }
  if (!canUseDirectScanForUrl(pending.sourceUrl || "")) {
    return { ok: true, selection: null };
  }
  const activeTab = await getActiveWebTabContext().catch(() => null);
  const pendingTabId = Number(pending.tabId || 0);
  const activeTabId = Number(activeTab?.tabId || 0);
  if (pendingTabId && activeTabId && pendingTabId !== activeTabId) {
    return { ok: true, selection: null };
  }
  return {
    ok: true,
    selection: {
      text: Shared.cleanText(pending.text || "").slice(0, MAX_PENDING_MANUAL_SELECTION_CHARS),
      sourceUrl: sanitizeReturnUrl(pending.sourceUrl || ""),
      tabId: Number(pending.tabId || 0)
    }
  };
}

async function clearPendingManualSelection() {
  pendingManualSelectionMemory = null;
  if (chrome.storage?.session?.remove) {
    await chrome.storage.session.remove(PENDING_MANUAL_SELECTION_KEY);
  }
}

async function rememberPendingScan(input = {}) {
  const auth = await Auth.getAuthState();
  if (!auth?.authenticated || !auth.userId) return null;
  const requestId = Shared.cleanText(input.requestId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  if (!requestId) return null;
  const job = input.job && typeof input.job === "object" ? input.job : {};
  const manualPaste = input.mode === "manual_paste" || /manual_paste/i.test(String(input.sourceRoute || job.sourceMode || job.scanInputMode || ""));
  const record = {
    requestId,
    scanType: normalizeScanType(input.scanType || "full"),
    mode: manualPaste ? "manual_paste" : "current_job",
    userId: auth.userId,
    createdAt: Date.now(),
    job: pendingScanJobSnapshot(job),
    scanContext: ScanContext.create({ ...(input.scanContext || {}), requestId, job })
  };
  if (manualPaste) {
    record.manualJob = {
      text: Shared.cleanText(job.description || job.rawText || "").slice(0, 30000),
      url: sanitizeReturnUrl(job.sourceUrl || job.applicationUrl || ""),
      title: Shared.cleanText(job.title || job.jobTitle || "").slice(0, 180),
      company: Shared.cleanText(job.company || job.companyName || "").slice(0, 180),
      location: Shared.cleanText(job.location || "").slice(0, 180)
    };
  }
  await chrome.storage.session.set({ [PENDING_SCAN_KEY]: record });
  return record;
}

function pendingScanJobSnapshot(job = {}) {
  let snapshot = {};
  try {
    snapshot = JSON.parse(JSON.stringify(job && typeof job === "object" ? job : {}));
  } catch {
    snapshot = {};
  }
  for (const field of ["description", "rawText", "scanText"]) {
    if (snapshot[field] !== undefined) snapshot[field] = Shared.cleanText(snapshot[field]).slice(0, 30000);
  }
  delete snapshot.debugScanner;
  return snapshot;
}

async function getPendingScan() {
  const auth = await Auth.getAuthState();
  const stored = await chrome.storage.session.get(PENDING_SCAN_KEY);
  const record = stored?.[PENDING_SCAN_KEY] || null;
  if (!record) return null;
  if (!auth?.authenticated || record.userId !== auth.userId || Date.now() - Number(record.createdAt || 0) > PENDING_SCAN_TTL_MS) {
    await chrome.storage.session.remove(PENDING_SCAN_KEY);
    return null;
  }
  return record;
}

async function clearPendingScan(requestId = "") {
  const stored = await chrome.storage.session.get(PENDING_SCAN_KEY);
  const record = stored?.[PENDING_SCAN_KEY] || null;
  const expected = Shared.cleanText(requestId || "");
  if (expected && record?.requestId && record.requestId !== expected) return false;
  await chrome.storage.session.remove(PENDING_SCAN_KEY);
  return true;
}

async function sendSelectionToTab(tabId, message) {
  if (!canUseDirectScanForUrl(message.sourceUrl || "")) {
    return openManualScanSurface({ id: tabId, url: message.sourceUrl || "" });
  }
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch (error) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: FULL_CONTENT_SCRIPT_FILES
    });
    await chrome.tabs.sendMessage(tabId, message);
  }
}

async function configureSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  await chrome.action?.setPopup?.({ popup: "" });
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

async function openManualScanSurface(tab = {}) {
  rememberActiveWebTab(tab);
  if (!chrome.sidePanel?.open) return;
  const options = {};
  if (tab.windowId) options.windowId = tab.windowId;
  else if (tab.id) options.tabId = tab.id;
  if (!options.windowId && !options.tabId) return;
  await chrome.sidePanel.open(options);
}

function trackActiveWebTabs() {
  chrome.tabs?.onActivated?.addListener?.((activeInfo) => {
    chrome.tabs.get(activeInfo.tabId).then(rememberActiveWebTab).catch(() => {});
  });
  chrome.tabs?.onUpdated?.addListener?.((tabId, changeInfo, tab) => {
    if (changeInfo.url || tab?.active) rememberActiveWebTab(tab || { id: tabId, url: changeInfo.url || "" });
  });
  chrome.windows?.onFocusChanged?.addListener?.((windowId) => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return;
    chrome.tabs.query({ active: true, windowId }).then((tabs) => rememberActiveWebTab(tabs?.[0])).catch(() => {});
  });
  chrome.action?.onClicked?.addListener?.((tab) => {
    rememberActiveWebTab(tab);
  });
  getActiveWebTabContext().catch(() => {});
}

function rememberActiveWebTab(tab = {}) {
  const url = sanitizeReturnUrl(tab.url || tab.pendingUrl || "");
  if (!tab?.id || !url) return;
  lastActiveWebTab = {
    tabId: Number(tab.id || 0),
    windowId: Number(tab.windowId || 0),
    url,
    updatedAt: Date.now()
  };
}

async function getActiveWebTabContext() {
  const queries = [
    { active: true, currentWindow: true },
    { active: true, lastFocusedWindow: true },
    { active: true }
  ];
  for (const query of queries) {
    try {
      const tabs = await chrome.tabs.query(query);
      const tab = (tabs || []).find((candidate) => sanitizeReturnUrl(candidate?.url || candidate?.pendingUrl || ""));
      if (tab) {
        rememberActiveWebTab(tab);
        return { ok: true, tabId: Number(tab.id || 0), windowId: Number(tab.windowId || 0), url: sanitizeReturnUrl(tab.url || tab.pendingUrl || "") };
      }
    } catch {
      // Try the next query shape.
    }
  }
  return { ok: true, ...lastActiveWebTab };
}

function canUseDirectScanForUrl(url = "") {
  if (!DomainPolicy?.getScanModeForUrl || !DomainPolicy?.SCAN_MODES?.approvedDirect) return false;
  return DomainPolicy.getScanModeForUrl(url)?.scanMode === DomainPolicy.SCAN_MODES.approvedDirect;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error.message || "Unknown RoleSift error"
      });
    });
  return true;
});

async function handleMessage(message, sender = {}) {
  if (!message || !message.type) return { ok: false, error: "Missing message type" };

  const authorization = MessageSecurity.authorizeMessage(message, sender, {
    runtimeId: chrome.runtime.id
  });
  if (!authorization.ok) return authorization.response;
  rememberContentScriptContext(authorization.context);

  if (message.type === "GET_BOOTSTRAP") {
    const [profile, credits, initialAuth] = await Promise.all([getProfile(), getCredits(), Auth.getAuthState()]);
    let auth = initialAuth;
    const backendState = await loadBackendAccountStateForBootstrap(profile, auth);
    if (backendState.backendError === "AUTHENTICATION_REQUIRED") auth = await Auth.getAuthState();
    if (backendState.accountStatus?.ok && !auth?.authenticated) auth = await Auth.getAuthState();
    const savedScanHandoffs = auth?.authenticated
      ? await getSavedScanHandoffs(auth.userId || "")
      : [];
    return bootstrapResponseForContext({
      ok: true,
      profile,
      credits,
      permissions: {},
      auth,
      scanAllowance: backendState.scanAllowance,
      accountStatus: backendState.accountStatus,
      backendAvailable: backendState.backendAvailable,
      backendError: backendState.backendError,
      backendMessage: backendState.backendMessage,
      backendStatusCode: backendState.backendStatusCode,
      backendUrl: profile.backendUrl || "",
      backendRefreshing: Boolean(backendState.backendRefreshing),
      accountStatusCached: Boolean(backendState.accountStatusCached),
      accountStatusFetchedAt: backendState.accountStatusFetchedAt || 0,
      savedScanHandoffs
    }, authorization.context);
  }

  if (message.type === "REFRESH_ACCOUNT_STATUS") {
    const [profile, initialAuth] = await Promise.all([getProfile(), Auth.getAuthState()]);
    let auth = initialAuth;
    const backendState = auth?.authenticated
      ? await refreshBackendAccountState(profile.backendUrl, "popup_refresh")
      : await loadBackendAccountState(profile.backendUrl);
    if (backendState.backendError === "AUTHENTICATION_REQUIRED") auth = await Auth.getAuthState();
    if (backendState.accountStatus?.ok && !auth?.authenticated) auth = await Auth.getAuthState();
    return {
      ok: true,
      profile,
      auth,
      scanAllowance: backendState.scanAllowance,
      accountStatus: backendState.accountStatus,
      backendAvailable: backendState.backendAvailable,
      backendError: backendState.backendError,
      backendMessage: backendState.backendMessage,
      backendStatusCode: backendState.backendStatusCode,
      backendUrl: profile.backendUrl || "",
      backendRefreshing: Boolean(backendState.backendRefreshing),
      accountStatusCached: Boolean(backendState.accountStatusCached),
      accountStatusFetchedAt: backendState.accountStatusFetchedAt || 0
    };
  }

  if (message.type === "SYNC_SITE_AUTH_SESSION") {
    return {
      ok: false,
      code: "SITE_AUTH_SYNC_DISABLED",
      error: "Extension auth must use the secure Chrome identity flow.",
      auth: await Auth.getAuthState()
    };
  }

  if (message.type === "SYNC_SITE_PROFILE_CONTEXT") {
    const profile = await syncProfileContextFromSite(message.profileContext || {}, message.backendUrl);
    await clearScannerLocalResultCache();
    await bumpScanIdentityGeneration();
    return { ok: true, profile: contentSafeProfile(profile) };
  }

  if (message.type === "CLEAR_SITE_AUTH_SESSION") {
    await clearScannerLocalResultCache();
    await bumpScanIdentityGeneration();
    return { ok: true, auth: await Auth.getAuthState() };
  }

  if (message.type === "GET_PROFILE") {
    return { ok: true, profile: await getProfile() };
  }

  if (message.type === "GET_PENDING_SCAN") {
    return { ok: true, pending: await getPendingScan() };
  }

  if (message.type === "REMEMBER_PENDING_SCAN") {
    return { ok: true, pending: await rememberPendingScan(message.pending || {}) };
  }

  if (message.type === "CLEAR_PENDING_SCAN") {
    return { ok: true, cleared: await clearPendingScan(message.requestId || "") };
  }

  if (message.type === "SAVE_PROFILE") {
    const nextProfile = sanitizeProfileForSave(message.profile || {});
    await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
    await clearScannerLocalResultCache();
    await bumpScanIdentityGeneration();
    return { ok: true, profile: nextProfile };
  }

  if (message.type === "SET_BACKEND_URL") {
    const profile = await getProfile();
    const nextBackendUrl = normalizeBackendUrlForBuild(message.backendUrl || Shared.PRODUCTION_APP_URL);
    const nextProfile = {
      ...profile,
      backendUrl: nextBackendUrl,
      backendUrlMode: backendUrlModeFor(nextBackendUrl, message.backendUrlMode)
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
    await clearAccountStatusCache();
    await clearScannerLocalResultCache();
    return { ok: true, profile: nextProfile };
  }

  if (message.type === "GET_CREDITS") {
    return { ok: true, credits: await getCredits() };
  }

  if (message.type === "GET_ACTIVE_TAB_CONTEXT") {
    return getActiveWebTabContext();
  }

  if (message.type === "GET_PENDING_MANUAL_SELECTION") {
    return consumePendingManualSelection();
  }

  if (message.type === "ACK_SAVED_SCAN_HANDOFF") {
    const auth = await Auth.getAuthState();
    if (!auth?.authenticated || !auth.userId) {
      return { ok: false, code: "AUTHENTICATION_REQUIRED", error: "Log in to manage saved scan results." };
    }
    const savedScanHandoffs = await acknowledgeSavedScanHandoff(auth.userId, message.scanResultId || "");
    return { ok: true, savedScanHandoffs };
  }

  if (message.type === "RECORD_SCANNER_FAILURE") {
    return recordScannerFailureEvent(message.event || {});
  }

  if (message.type === "RESET_LOCAL_DATA") {
    await clearExtensionUserBoundLocalData();
    await clearExtensionSessionState();
    return { ok: true };
  }

  if (message.type === "AUTH_LOGOUT") {
    const profile = await getProfile();
    await clearPendingScan();
    await clearExtensionSessionState({ clearAuthSession: false });
    await clearExtensionUserBoundLocalData({ profile, preserveBackendConfig: true });
    const auth = await Auth.signOut(normalizeBackendUrlForBuild(message.backendUrl || profile.backendUrl || Shared.PRODUCTION_APP_URL));
    if (auth.serverSessionCleared === false) {
      return {
        ok: false,
        code: "REMOTE_LOGOUT_UNCONFIRMED",
        error: "Logged out locally. Server logout could not be confirmed, so please try again if this device still appears signed in.",
        auth
      };
    }
    return { ok: true, auth };
  }

  if (message.type === "START_EXTENSION_AUTH_FLOW") {
    return startExtensionAuthFlow(message);
  }

  if (message.type === "TEST_BACKEND_CONNECTION") {
    return testBackendConnection(message.backendUrl);
  }

  if (message.type === "SCAN_JOB") {
    const existingPendingScan = await getPendingScan();
    const submittedRequestId = Shared.cleanText(message.requestId || message.scanContext?.requestId || "");
    if (existingPendingScan?.requestId && existingPendingScan.requestId !== submittedRequestId) {
      return {
        ok: false,
        code: "SCAN_STATUS_PENDING",
        error: "A previous scan still has an unconfirmed settlement state.",
        helpText: "Check the pending scan again before starting another scan.",
        settlementState: "pending",
        reconciliationRequired: true,
        requestId: existingPendingScan.requestId,
        pendingScan: {
          requestId: existingPendingScan.requestId,
          scanType: existingPendingScan.scanType,
          mode: existingPendingScan.mode
        }
      };
    }
    const reconcilingPendingScan = existingPendingScan?.requestId === submittedRequestId ? existingPendingScan : null;
    const profileOverride = authorization.context?.kind === "job_content_script" ? null : message.profile || null;
    const job = reconcilingPendingScan?.job || message.job || {};
    const scanTarget = MessageSecurity.scanContextTarget(message, sender, authorization.context);
    const sourceRoute = reconcilingPendingScan?.scanContext?.sourceRoute || message.scanContext?.sourceRoute || authorization.context?.kind || "extension";
    const manualPaste = /manual_paste/i.test(sourceRoute || job.sourceMode || job.scanInputMode || "");
    const contextUrl = manualPaste
      ? message.scanContext?.canonicalUrl || message.scanContext?.url || job.sourceUrl || job.applicationUrl || ""
      : job.sourceUrl || job.applicationUrl || message.scanContext?.canonicalUrl || message.scanContext?.url || "";
    const sourcePolicyFailure = validateExtensionScanSourcePolicy(job, contextUrl, sourceRoute, authorization.context);
    if (sourcePolicyFailure) return sourcePolicyFailure;
    const scanContext = ScanContext.create({
      ...(reconcilingPendingScan?.scanContext || {}),
      tabId: scanTarget.tabId,
      frameId: scanTarget.frameId,
      sourceRoute,
      url: contextUrl,
      providerJobId: ScanContext.providerJobId(job, contextUrl),
      title: job.title || job.jobTitle || "",
      company: job.company || job.companyName || "",
      location: job.location || "",
      contentHash: ScanContext.contentHash(job),
      requestId: message.requestId || message.scanContext?.requestId || "",
      job
    });
    const response = await scanJob(job, reconcilingPendingScan?.scanType || message.scanType || "full", profileOverride, submittedRequestId, scanContext, {
      reconcilePending: Boolean(reconcilingPendingScan)
    });
    if (reconcilingPendingScan && response && typeof response === "object") response.pendingReconciliation = true;
    const settlement = ScanLifecycle.settlementStatus(response);
    if (settlement.pending) {
      await rememberPendingScan({
        requestId: response?.requestId || message.requestId || scanContext.requestId,
        scanType: message.scanType || "full",
        sourceRoute,
        job,
        scanContext
      });
    } else if (settlement.terminal) {
      await clearPendingScan(message.requestId || scanContext.requestId);
    }
    return authorization.context?.kind === "job_content_script"
      ? contentSafeScanResponse(response)
      : response;
  }

  if (message.type === "SUBMIT_SCAN_FEEDBACK") {
    return submitScanFeedback(message.feedback || {});
  }

  if (message.type === "ROLESIFT_JOB_CONTEXT_CHANGED") {
    return { ok: true };
  }

  return { ok: false, error: `Unhandled message type: ${message.type}` };
}

function validateExtensionScanSourcePolicy(job = {}, sourceUrl = "", sourceRoute = "", senderContext = {}) {
  const policy = DomainPolicy.getScanModeForUrl(sourceUrl || "");
  const sourceMode = DomainPolicy.normalizeSourceMode(job.sourceMode || job.source_mode || "");
  const inputMode = deriveScanInputMode(job).mode;
  const manualSubmission = senderContext?.kind === "popup" &&
    sourceMode === DomainPolicy.SOURCE_MODES.manualPaste &&
    inputMode === "manual_paste" &&
    /manual_paste/i.test(String(sourceRoute || ""));

  if (manualSubmission) return null;
  if (policy.scanMode === DomainPolicy.SCAN_MODES.approvedDirectScan &&
      sourceMode === DomainPolicy.SOURCE_MODES.approvedDirectScan) return null;

  return {
    ok: false,
    code: "DIRECT_SCAN_SOURCE_NOT_APPROVED",
    error: "Direct capture is not approved for this source. Paste the full job description instead.",
    cost: 0
  };
}

async function recordScannerFailureEvent(input = {}) {
  const sourceDomain = DomainPolicy.hostnameFromUrl(input.sourceUrl || input.sourceDomain || "");
  const stage = SCANNER_FAILURE_STAGES.has(String(input.stage || "").toLowerCase())
    ? String(input.stage).toLowerCase()
    : "validation";
  const candidateCode = Shared.cleanText(input.errorCode || input.code || "").toUpperCase();
  const event = {
    createdAt: new Date().toISOString(),
    stage,
    errorCode: SCANNER_FAILURE_CODES.has(candidateCode) ? candidateCode : "RUNTIME_MESSAGE_FAILED",
    sourceDomain,
    provider: Shared.cleanText(input.provider || DomainPolicy.scannerProviderForUrl(input.sourceUrl || "")).replace(/[^a-z0-9_:-]/gi, "").slice(0, 60),
    scanType: normalizeScanType(input.scanType || "full"),
    requestId: Shared.cleanText(input.requestId || "").replace(/[^a-z0-9_.:-]/gi, "").slice(0, 120),
    jobChars: Math.max(0, Math.min(100000, Math.round(Number(input.jobChars || 0) || 0)))
  };
  const stored = await chrome.storage.local.get(STORAGE_KEYS.scannerEvents);
  const events = Array.isArray(stored?.[STORAGE_KEYS.scannerEvents]) ? stored[STORAGE_KEYS.scannerEvents] : [];
  await chrome.storage.local.set({ [STORAGE_KEYS.scannerEvents]: [...events, event].slice(-MAX_SCANNER_FAILURE_EVENTS) });

  try {
    const [profile, auth] = await Promise.all([getProfile(), Auth.getAuthState()]);
    const accessToken = auth?.authenticated ? await Auth.getAccessToken(profile.backendUrl) : "";
    if (accessToken && profile.backendUrl) await ApiClient.recordScannerFailure(profile.backendUrl, accessToken, event);
  } catch {
    // The local record is durable; remote observability is best-effort.
  }
  return { ok: true };
}

function bootstrapResponseForContext(response, context = {}) {
  if (context?.kind !== "job_content_script") return response;
  return {
    ok: true,
    profile: contentSafeProfile(response.profile),
    credits: contentSafeCredits(response.credits),
    permissions: {},
    scanAllowance: contentSafeScanAllowance(response.scanAllowance),
    accountStatus: contentSafeAccountStatus(response.accountStatus),
    backendAvailable: Boolean(response.backendAvailable),
    backendError: response.backendError || "",
    backendMessage: response.backendMessage || "",
    backendStatusCode: Number(response.backendStatusCode || 0),
    backendUrl: response.backendUrl || response.profile?.backendUrl || "",
    backendRefreshing: Boolean(response.backendRefreshing),
    accountStatusCached: Boolean(response.accountStatusCached),
    accountStatusFetchedAt: Number(response.accountStatusFetchedAt || 0)
  };
}

function contentSafeAccountStateUpdate(state = {}) {
  const safeState = state && typeof state === "object" && !Array.isArray(state) ? state : {};
  const response = {
    scanAllowance: contentSafeScanAllowance(safeState.scanAllowance),
    accountStatus: contentSafeAccountStatus(safeState.accountStatus),
    backendAvailable: Boolean(safeState.backendAvailable),
    backendError: safeState.backendError || "",
    backendMessage: safeState.backendMessage || "",
    backendStatusCode: Number(safeState.backendStatusCode || 0),
    backendRefreshing: Boolean(safeState.backendRefreshing),
    accountStatusCached: Boolean(safeState.accountStatusCached),
    accountStatusFetchedAt: Number(safeState.accountStatusFetchedAt || 0)
  };
  if (safeState.profile) response.profile = contentSafeProfile(safeState.profile);
  return response;
}

function runtimeSafeAccountStateUpdate(state = {}) {
  const safeState = state && typeof state === "object" && !Array.isArray(state) ? state : {};
  const response = contentSafeAccountStateUpdate(safeState);
  if (safeState.auth) {
    response.auth = {
      authenticated: Boolean(safeState.auth.authenticated),
      displayName: safeState.auth.displayName || "",
      expiresAt: Number(safeState.auth.expiresAt || 0)
    };
  }
  return response;
}

function contentSafeProfile(profile = {}) {
  const safeProfile = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
  return {
    backendUrl: normalizeBackendUrlForBuild(safeProfile.backendUrl || Shared.PRODUCTION_APP_URL),
    backendUrlMode: backendUrlModeFor(safeProfile.backendUrl || Shared.PRODUCTION_APP_URL, safeProfile.backendUrlMode)
  };
}

function contentSafeCredits(credits = {}) {
  const safeCredits = credits && typeof credits === "object" && !Array.isArray(credits) ? credits : {};
  return {
    remaining: Math.max(0, Number(safeCredits.remaining ?? 0)),
    totalUsed: Math.max(0, Number(safeCredits.totalUsed ?? 0)),
    lastReset: Number(safeCredits.lastReset || 0),
    plan: Shared.normalizePlanKey ? Shared.normalizePlanKey(safeCredits.plan || "free") : String(safeCredits.plan || "free"),
    planSchemaVersion: Number(safeCredits.planSchemaVersion || 0)
  };
}

function contentSafeScanAllowance(allowance = null) {
  if (!allowance || typeof allowance !== "object" || Array.isArray(allowance)) return null;
  return pickSafeFields(allowance, [
    "ok",
    "acquisition_mode",
    "acquisition_configured",
    "signup_enabled",
    "invite_required",
    "paid_checkout_enabled",
    "currentPlan",
    "planKey",
    "planDisplayName",
    "emailConfirmed",
    "requiresConfirmedEmail",
    "creditsUsed",
    "creditsAllowed",
    "creditsRemaining",
    "creditWindow",
    "subscriptionStatus",
    "profileComplete",
    "setupRequired",
    "setupUrl",
    "profileMissingFields",
    "betaStatus",
    "betaActive",
    "betaExpired",
    "betaExpiresAt",
    "betaDaysRemaining",
    "privateBetaBlocked",
    "privateBetaStatus",
    "privateBetaMessage",
    "privateBetaProfileMatchScansRemaining",
    "privateBetaDeepScanCredits",
    "privateBetaQuickScanCredits",
    "allowedScanTypes",
    "deepScansUsed",
    "deepScansAllowed",
    "deepScansRemaining",
    "scanCreditCosts",
    "scanQuota",
    "scansUsed",
    "scansAllowed",
    "scansRemaining",
    "allowed"
  ]);
}

function contentSafeAccountStatus(accountStatus = null) {
  if (!accountStatus || typeof accountStatus !== "object" || Array.isArray(accountStatus)) return null;
  return pickSafeFields(accountStatus, [
    "ok",
    "acquisition_mode",
    "acquisition_configured",
    "signup_enabled",
    "invite_required",
    "paid_checkout_enabled",
    "plan",
    "plan_label",
    "planKey",
    "planDisplayName",
    "plan_source",
    "subscription_status",
    "profileComplete",
    "setupRequired",
    "setupUrl",
    "profile_complete",
    "setup_required",
    "setup_url",
    "profileMissingFields",
    "profile_missing_fields",
    "profileStatus",
    "profile_status",
    "profileUpdatedAt",
    "profile_updated_at",
    "credits_remaining",
    "creditsRemaining",
    "weekly_credit_allowance",
    "weeklyCreditLimit",
    "credit_allowance",
    "scanQuota",
    "base_credit_allowance",
    "testing_credit_grant",
    "credit_window",
    "lifetime_credits_remaining_if_applicable",
    "email_confirmed",
    "requires_confirmed_email",
    "credit_ledger_status",
    "allowed_scan_types",
    "private_beta_required",
    "private_beta_approved",
    "private_beta_blocked",
    "private_beta_status",
    "private_beta_expires_at",
    "private_beta_message",
    "private_beta_max_level",
    "private_beta_quick_scan_credits",
    "private_beta_profile_match_scans_remaining",
    "private_beta_deep_scan_credits",
    "beta_status",
    "beta_active",
    "beta_expired",
    "beta_expires_at",
    "beta_days_remaining",
    "beta_weekly_credits",
    "beta_application_strategy_cap",
    "application_strategy_scans_used",
    "application_strategy_scans_allowed",
    "application_strategy_scans_remaining",
    "deep_scans_remaining_if_applicable",
    "scan_costs"
  ]);
}

function contentSafeScanResponse(response = {}) {
  if (!response || typeof response !== "object" || Array.isArray(response)) return response;
  return {
    ...response,
    credits: response.credits ? contentSafeCredits(response.credits) : response.credits,
    serverUsage: contentSafeScanAllowance(response.serverUsage),
    accountStatus: contentSafeAccountStatus(response.accountStatus),
    timing: stripProfileTiming(response.timing),
    result: stripResultProfileTiming(response.result)
  };
}

function stripResultProfileTiming(result = null) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return result;
  const nextResult = { ...result };
  const metaKey = nextResult.roleSiftMeta ? "roleSiftMeta" : nextResult["role" + "CheckMeta"] ? "role" + "CheckMeta" : "";
  if (metaKey && nextResult[metaKey] && typeof nextResult[metaKey] === "object") {
    nextResult[metaKey] = {
      ...nextResult[metaKey],
      debugTiming: stripProfileTiming(nextResult[metaKey].debugTiming)
    };
  }
  return nextResult;
}

function stripProfileTiming(timing = null) {
  if (!timing || typeof timing !== "object" || Array.isArray(timing)) return timing;
  const input = timing.input && typeof timing.input === "object" && !Array.isArray(timing.input)
    ? { ...timing.input }
    : null;
  if (input) {
    delete input.profilePresent;
    delete input.cvChars;
  }
  return {
    ...timing,
    input
  };
}

function pickSafeFields(source, keys) {
  const picked = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) picked[key] = source[key];
  }
  return picked;
}

async function submitScanFeedback(feedback) {
  const profile = await getProfile();
  const backendUrl = String(profile.backendUrl || "").replace(/\/$/, "");
  if (!backendUrl) {
    return {
      ok: false,
      code: "BACKEND_URL_MISSING",
      error: "Feedback can only be saved when a RoleSift backend URL is configured."
    };
  }

  const accessToken = await Auth.getAccessToken(backendUrl);
  if (!accessToken) {
    return {
      ok: false,
      code: "AUTHENTICATION_REQUIRED",
      error: "Log in before submitting scan feedback."
    };
  }

  try {
    return await ApiClient.submitScanFeedback(backendUrl, accessToken, feedback);
  } catch (error) {
    return {
      ok: false,
      code: error.code || "SCAN_FEEDBACK_ERROR",
      error: error.message || "Could not save scan feedback.",
      statusCode: error.statusCode || 0
    };
  }
}

async function loadBackendAccountStateForBootstrap(profile, auth) {
  const backendUrl = String(profile?.backendUrl || "").replace(/\/$/, "");
  if (!backendUrl || !auth?.authenticated) return loadBackendAccountState(backendUrl);

  const cachedState = await getCachedAccountStatusState(backendUrl, auth?.userId || "");
  const refreshPromise = refreshBackendAccountState(backendUrl, "bootstrap").catch((error) => ({
    scanAllowance: null,
    accountStatus: null,
    backendAvailable: false,
    backendError: error?.code || "BACKEND_UNAVAILABLE",
    backendMessage: error?.message || "Backend unavailable.",
    backendStatusCode: error?.statusCode || 0,
    backendRefreshing: false
  }));

  if (cachedState?.accountStatus?.ok) {
    refreshPromise.then(() => {}).catch(() => {});
    return {
      ...cachedState,
      backendRefreshing: true,
      accountStatusCached: true,
      backendMessage: cachedState.backendMessage || "Showing cached account status while refreshing."
    };
  }

  const freshState = await promiseWithTimeout(refreshPromise, ACCOUNT_STATUS_BOOTSTRAP_WAIT_MS, null);
  if (freshState) return freshState;

  return {
    scanAllowance: null,
    accountStatus: null,
    backendAvailable: true,
    backendError: "ACCOUNT_STATUS_REFRESHING",
    backendMessage: "Checking account status.",
    backendStatusCode: 0,
    backendRefreshing: true
  };
}

async function refreshBackendAccountState(backendUrl, reason = "refresh") {
  const state = await loadBackendAccountState(backendUrl);
  const cleanBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  const nextState = {
    ...state,
    backendRefreshing: false,
    accountStatusFetchedAt: Date.now()
  };

  if (nextState.accountStatus?.ok) {
    await saveAccountStatusCache(cleanBackendUrl, nextState);
  } else if (nextState.backendError === "AUTHENTICATION_REQUIRED") {
    await clearExtensionSessionState({ clearAuthSession: false });
    nextState.auth = await Auth.getAuthState();
  } else if (nextState.backendError === "BACKEND_URL_MISSING") {
    await clearAccountStatusCache();
  }

  broadcastAccountStatusUpdate(nextState, reason);
  return nextState;
}

async function loadBackendAccountState(backendUrl) {
  const cleanBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  const state = {
    scanAllowance: null,
    accountStatus: null,
    backendAvailable: false,
    backendError: "",
    backendMessage: "",
    backendStatusCode: 0
  };

  if (!cleanBackendUrl) {
    return {
      ...state,
      backendError: "BACKEND_URL_MISSING",
      backendMessage: "Backend URL missing."
    };
  }

  const accessToken = await Auth.getAccessToken(cleanBackendUrl);
  if (!accessToken) {
    await clearExtensionSessionState({ clearAuthSession: false });
    return {
      ...state,
      backendError: "AUTHENTICATION_REQUIRED",
      backendMessage: "Please log in again."
    };
  }

  try {
    const accountStatus = await ApiClient.getAccountStatus(cleanBackendUrl, accessToken);
    return {
      ...state,
      accountStatus,
      scanAllowance: scanAllowanceFromAccountStatus(accountStatus),
      backendAvailable: true
    };
  } catch (error) {
    if (error.statusCode === 401 || error.code === "AUTHENTICATION_REQUIRED") {
      const auth = await clearExtensionSessionState();
      return {
        ...state,
        auth,
        backendAvailable: true,
        backendError: "AUTHENTICATION_REQUIRED",
        backendMessage: "Please log in again.",
        backendStatusCode: 401
      };
    }
    if (error.statusCode >= 500 || error.code === "ACCOUNT_STATUS_ERROR") {
      return {
        ...state,
        backendAvailable: true,
        backendError: "ACCOUNT_STATUS_ERROR",
        backendMessage: error.message || "Account status error.",
        backendStatusCode: error.statusCode || 500
      };
    }
    if (error.code === "REQUEST_TIMEOUT") {
      return {
        ...state,
        backendAvailable: true,
        backendError: "REQUEST_TIMEOUT",
        backendMessage: error.message || "Account status timed out.",
        backendStatusCode: 0
      };
    }
    if (error.code === "NON_JSON_RESPONSE") {
      return {
        ...state,
        backendAvailable: false,
        backendError: "NON_JSON_RESPONSE",
        backendMessage: error.message || "Account status returned a non-JSON response.",
        backendStatusCode: error.statusCode || 0
      };
    }
    return {
      ...state,
      backendAvailable: false,
      backendError: error.code || "BACKEND_UNAVAILABLE",
      backendMessage: error.message || "Backend unavailable.",
      backendStatusCode: error.statusCode || 0
    };
  }
}

async function getCachedAccountStatusState(backendUrl, userId = "") {
  const cleanBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  const cleanUserId = String(userId || "").trim();
  if (!cleanBackendUrl || !cleanUserId) return null;

  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.accountStatus);
    const cached = data[STORAGE_KEYS.accountStatus] || null;
    const fetchedAt = Number(cached?.fetchedAt || 0);
    if (!cached?.accountStatus?.ok || cached.backendUrl !== cleanBackendUrl) return null;
    if (String(cached.userId || cached.accountStatus?.user?.id || "") !== cleanUserId) return null;
    if (!fetchedAt || Date.now() - fetchedAt > ACCOUNT_STATUS_CACHE_MAX_AGE_MS) return null;
    return {
      scanAllowance: cached.scanAllowance || scanAllowanceFromAccountStatus(cached.accountStatus),
      accountStatus: cached.accountStatus,
      backendAvailable: true,
      backendError: "",
      backendMessage: "",
      backendStatusCode: 0,
      accountStatusCached: true,
      accountStatusFetchedAt: fetchedAt
    };
  } catch {
    return null;
  }
}

async function saveAccountStatusCache(backendUrl, state) {
  const cleanBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  if (!cleanBackendUrl || !state?.accountStatus?.ok) return;
  const userId = String(state.accountStatus?.user?.id || "").trim();
  if (!userId) return;
  await chrome.storage.local.set({
    [STORAGE_KEYS.accountStatus]: {
      backendUrl: cleanBackendUrl,
      userId,
      fetchedAt: Date.now(),
      accountStatus: state.accountStatus,
      scanAllowance: state.scanAllowance || scanAllowanceFromAccountStatus(state.accountStatus)
    }
  });
}

async function clearAccountStatusCache() {
  await chrome.storage.local.remove(STORAGE_KEYS.accountStatus);
}

async function clearExtensionSessionState(options = {}) {
  const settings = options && typeof options === "object" ? options : {};
  if (settings.clearAuthSession !== false) {
    await Auth.clearSession();
  }
  await Promise.all([
    clearAccountStatusCache(),
    clearExtensionAuthFlow(),
    clearScannerLocalResultCache(),
    clearSavedScanHandoffs(),
    clearPendingManualSelection()
  ]);
  await bumpScanIdentityGeneration();
  return Auth.getAuthState();
}

async function clearExtensionUserBoundLocalData(options = {}) {
  const settings = options && typeof options === "object" ? options : {};
  const profile = settings.profile && typeof settings.profile === "object" ? settings.profile : {};
  const backendUrl = normalizeBackendUrlForBuild(profile.backendUrl || Shared.PRODUCTION_APP_URL);
  const backendUrlMode = backendUrlModeFor(backendUrl, profile.backendUrlMode);
  const keys = [
    STORAGE_KEYS.profile,
    STORAGE_KEYS.credits,
    STORAGE_KEYS.permissions,
    STORAGE_KEYS.cache,
    STORAGE_KEYS.accountStatus,
    STORAGE_KEYS.savedScanHandoffs,
    STORAGE_KEYS.scannerEvents,
    ...Object.values(LEGACY_STORAGE_KEYS)
  ].filter(Boolean);
  await chrome.storage.local.remove([...new Set(keys)]);
  if (settings.preserveBackendConfig) {
    await chrome.storage.local.set({
      [STORAGE_KEYS.profile]: { backendUrl, backendUrlMode }
    });
  }
}

async function clearScannerLocalResultCache() {
  await chrome.storage.local.remove([
    STORAGE_KEYS.cache,
    LEGACY_STORAGE_KEYS[STORAGE_KEYS.cache]
  ].filter(Boolean));
}

async function clearSavedScanHandoffs() {
  await chrome.storage.local.remove(STORAGE_KEYS.savedScanHandoffs);
}

async function getSavedScanHandoffs(userId = "") {
  const cleanUserId = Shared.cleanText(userId || "");
  if (!cleanUserId) return [];
  const stored = await chrome.storage.local.get(STORAGE_KEYS.savedScanHandoffs);
  const handoffs = ScanLifecycle.mergeSavedResultHandoffs(stored?.[STORAGE_KEYS.savedScanHandoffs] || []);
  const owned = handoffs.filter((handoff) => handoff.userId === cleanUserId);
  if (owned.length !== handoffs.length) {
    await chrome.storage.local.set({ [STORAGE_KEYS.savedScanHandoffs]: owned });
  }
  return owned;
}

async function rememberSavedScanHandoff(input = {}) {
  const candidate = ScanLifecycle.createSavedResultHandoff(input);
  if (!candidate.scanResultId || !candidate.userId) return null;
  const existing = await getSavedScanHandoffs(candidate.userId);
  const next = ScanLifecycle.mergeSavedResultHandoffs(existing, candidate);
  await chrome.storage.local.set({ [STORAGE_KEYS.savedScanHandoffs]: next });
  return next.find((handoff) => handoff.scanResultId === candidate.scanResultId) || candidate;
}

async function acknowledgeSavedScanHandoff(userId = "", scanResultId = "") {
  const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  const existing = await getSavedScanHandoffs(userId);
  const next = existing.filter((handoff) => handoff.scanResultId !== cleanScanResultId);
  await chrome.storage.local.set({ [STORAGE_KEYS.savedScanHandoffs]: next });
  return next;
}

async function getScanIdentityGeneration() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.scanGeneration);
  return Math.max(0, Number(data?.[STORAGE_KEYS.scanGeneration] || 0));
}

async function bumpScanIdentityGeneration() {
  const next = (await getScanIdentityGeneration()) + 1;
  await chrome.storage.local.set({ [STORAGE_KEYS.scanGeneration]: next });
  return next;
}

async function validateLiveScanContext(scanContext = {}, options = {}) {
  const expected = ScanContext.create(scanContext);
  const manualSubmission = ScanLifecycle.isManualSubmission(expected);
  if (!expected.requestId || (!manualSubmission && (!expected.tabId || !expected.canonicalUrl)) || /_0$/.test(expected.contentHash || "")) {
    return { ok: false, code: "SCAN_CONTEXT_INVALID", error: "The scan could not be bound to the active job page." };
  }
  if (manualSubmission) return { ok: true, context: expected, identityScope: "submitted_payload" };
  try {
    const tab = await chrome.tabs.get(expected.tabId);
    const current = ScanContext.create({
      tabId: Number(tab?.id || 0),
      url: tab?.url || tab?.pendingUrl || "",
      requestId: expected.requestId,
      contentHash: expected.contentHash
    });
    if (!ScanContext.pageMatches(expected, current)) {
      return { ok: false, code: "STALE_SCAN_CONTEXT", error: "The active job changed before the scan could finish." };
    }
    if (options?.requireVisibleContent && shouldValidateLiveVisibleJobContext(expected, options.job || {})) {
      const liveValidation = await validateLiveVisibleJobContext(expected, tab, options);
      if (!liveValidation.ok) return liveValidation;
      return { ok: true, context: liveValidation.context || expected };
    }
    return { ok: true, context: expected };
  } catch {
    return { ok: false, code: "STALE_SCAN_CONTEXT", error: "The original job tab is no longer available." };
  }
}

function shouldValidateLiveVisibleJobContext(expected = {}, job = {}) {
  const sourceRoute = Shared.cleanText(expected.sourceRoute || job.sourceRoute || job.sourceMode || job.scanInputMode || "");
  if (/manual_paste|user_selected_section|selected_text/i.test(sourceRoute)) return false;
  return /popup_current_job|current_job|expanded_current_job|user_initiated_expanded_current_job_scan/i.test(sourceRoute);
}

async function validateLiveVisibleJobContext(expected = {}, tab = {}, options = {}) {
  const matchesVisibleContext = options?.allowSameVisibleJob
    ? ScanContext.resultPageMatches
    : ScanContext.matches;
  const liveContexts = await extractLiveVisibleJobScanContexts(expected, tab, { matchesVisibleContext });
  if (!liveContexts.length) {
    return { ok: false, code: "STALE_SCAN_CONTEXT", error: "The active job could not be re-read before the scan result rendered." };
  }
  const match = liveContexts.find((current) => matchesVisibleContext(expected, current));
  if (!match) {
    return { ok: false, code: "STALE_SCAN_CONTEXT", error: "The active job changed before the scan could finish." };
  }
  return { ok: true, context: expected };
}

async function extractLiveVisibleJobScanContexts(expected = {}, tab = {}, options = {}) {
  const matchesVisibleContext = options.matchesVisibleContext || ScanContext.matches;
  if (!chrome.scripting?.executeScript || !tab?.id) return [];
  const targetUrl = expected.canonicalUrl || tab.url || tab.pendingUrl || "";
  if (!canUseDirectScanForUrl(targetUrl)) return [];
  const topFrameContexts = await extractLiveVisibleJobScanContextsForTarget(expected, tab, targetUrl, {
    allFrames: false,
    extractTimeoutMs: SAFE_CURRENT_JOB_TOP_FRAME_EXTRACT_TIMEOUT_MS
  });
  if (topFrameContexts.some((current) => matchesVisibleContext(expected, current))) {
    return topFrameContexts;
  }
  const fallbackContexts = await extractLiveVisibleJobScanContextsForTarget(expected, tab, targetUrl, {
    allFrames: true,
    extractTimeoutMs: SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS
  });
  return [...topFrameContexts, ...fallbackContexts];
}

async function extractLiveVisibleJobScanContextsForTarget(expected = {}, tab = {}, targetUrl = "", options = {}) {
  const target = options.allFrames
    ? { tabId: Number(tab.id), allFrames: true }
    : { tabId: Number(tab.id), frameIds: [0] };
  try {
    await promiseWithTimeout(chrome.scripting.executeScript({
      target,
      files: SAFE_CURRENT_JOB_SCRIPT_FILES
    }), 3000, null);
    const frameResults = await promiseWithTimeout(chrome.scripting.executeScript({
      target,
      func: rolesiftReadLiveVisibleJobFrame,
      args: [targetUrl, SAFE_CURRENT_JOB_REQUIRED_HELPER_VERSION]
    }), Number(options.extractTimeoutMs || SAFE_CURRENT_JOB_EXTRACT_TIMEOUT_MS), null);
    return (Array.isArray(frameResults) ? frameResults : [])
      .map((frame) => liveVisibleFrameScanContext(frame, expected, tab))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function liveVisibleFrameScanContext(frame = {}, expected = {}, tab = {}) {
  const result = frame?.result || {};
  const job = result?.job && typeof result.job === "object" ? result.job : null;
  if (!result?.ok || !job) return null;
  return ScanContext.create({
    tabId: Number(tab?.id || expected.tabId || 0),
    frameId: Number(frame?.frameId ?? job.selectedFrameId ?? result?.readiness?.selectedFrameId ?? expected.frameId ?? 0),
    url: job.sourceUrl || job.applicationUrl || result?.frameContext?.url || tab?.url || tab?.pendingUrl || expected.canonicalUrl || "",
    sourceRoute: expected.sourceRoute,
    requestId: expected.requestId,
    job
  });
}

async function rolesiftReadLiveVisibleJobFrame(targetUrl, requiredHelperVersion) {
  const clean = (value) => String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const bodyText = clean(document?.body?.innerText || document?.body?.textContent || "");
  const api = window.RoleSiftCurrentJobScan || null;
  const frameContext = {
    isTopFrame: window.top === window,
    url: String(window.location?.href || ""),
    documentReadyState: String(document?.readyState || ""),
    rawTextLength: bodyText.length
  };
  if (!api?.extractCurrentJobForScanWithReadinessWait) {
    return {
      ok: false,
      helperVersion: "",
      code: "FRAME_HELPER_UNAVAILABLE",
      error: "RoleSift frame helper was not available.",
      frameContext,
      backendCallAttempted: false,
      creditReservationReached: false,
      cost: 0
    };
  }
  const result = await api.extractCurrentJobForScanWithReadinessWait({
    url: targetUrl || String(window.location?.href || ""),
    readinessWaitMaxMs: frameContext.isTopFrame ? 600 : 1200,
    readinessWaitPollMs: 120
  });
  return {
    ...result,
    helperVersion: result?.helperVersion || result?.readiness?.helperVersion || requiredHelperVersion,
    frameContext,
    backendCallAttempted: false,
    creditReservationReached: false,
    cost: 0
  };
}

function staleScanContextResponse(validation = {}, credits, scanContext, scanStartedAt, timing, scanType, usesBackend, job, profile) {
  return {
    ok: false,
    code: validation.code || "STALE_SCAN_CONTEXT",
    error: validation.error || "The active job changed before the scan could finish.",
    stale: true,
    credits,
    cost: 0,
    scanContext,
    elapsedMs: elapsedSince(scanStartedAt),
    timing: scanTimingPayload(timing, null, {
      requestId: scanContext?.requestId || "",
      scanType,
      usesBackend,
      job,
      profile,
      cacheHit: false,
      cacheStored: null,
      startedAt: scanStartedAt
    })
  };
}

async function clearExtensionAuthFlow() {
  await chrome.storage.local.remove(EXTENSION_AUTH_FLOW_KEY);
}

async function setTrustedStorageAccessLevel() {
  if (!chrome.storage?.local?.setAccessLevel) return;
  await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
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

function broadcastRuntimeMessage(message) {
  try {
    chrome.runtime.sendMessage(message).catch(() => {});
  } catch {
    // No listeners are expected when the popup is closed.
  }
}

function rememberContentScriptContext(context = {}) {
  if (context?.kind !== "job_content_script" || !context.tabId) return;
  contentScriptTabIds.add(Number(context.tabId));
}

function broadcastAccountStatusUpdate(state, reason) {
  broadcastRuntimeMessage({
    type: "ROLESIFT_ACCOUNT_STATUS_UPDATED",
    reason,
    state: runtimeSafeAccountStateUpdate(state)
  });
  broadcastContentScriptMessage({
    type: "ROLESIFT_ACCOUNT_STATUS_UPDATED",
    reason,
    state: contentSafeAccountStateUpdate(state)
  }).catch(() => {});
}

async function broadcastContentScriptMessage(message) {
  if (!chrome.tabs?.query || !chrome.tabs?.sendMessage) return;
  const tabIds = new Set(contentScriptTabIds);
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    tabs = [];
  }
  for (const tab of tabs || []) {
    if (tab?.id) tabIds.add(Number(tab.id));
  }
  await Promise.allSettled(
    [...tabIds]
      .filter((tabId) => tabId)
      .map((tabId) => chrome.tabs.sendMessage(tabId, message))
  );
}

async function testBackendConnection(backendUrl) {
  const cleanBackendUrl = normalizeBackendUrlForBuild(backendUrl || Shared.PRODUCTION_APP_URL);
  if (!cleanBackendUrl) {
    return {
      ok: false,
      reachable: false,
      authenticated: false,
      backendUrl: "",
      code: "BACKEND_URL_MISSING",
      message: "Add a backend URL before testing."
    };
  }

  const state = await loadBackendAccountState(cleanBackendUrl);
  if (state.accountStatus?.ok) {
    return {
      ok: true,
      reachable: true,
      authenticated: true,
      backendUrl: cleanBackendUrl,
      accountStatus: state.accountStatus,
      message: `Backend reachable. Account status loaded for ${formatPlanName(state.accountStatus.plan)}.`
    };
  }

  if (state.backendError === "AUTHENTICATION_REQUIRED") {
    const reachable = state.backendAvailable || await unauthenticatedAccountStatusIsReachable(cleanBackendUrl);
    return {
      ok: false,
      reachable,
      authenticated: false,
      backendUrl: cleanBackendUrl,
      code: "AUTHENTICATION_REQUIRED",
      statusCode: 401,
      message: reachable ? "Backend reachable. Log in to load account status." : "Backend unavailable. Check the backend URL."
    };
  }

  return {
    ok: false,
    reachable: Boolean(state.backendAvailable),
    authenticated: false,
    backendUrl: cleanBackendUrl,
    code: state.backendError || "BACKEND_UNAVAILABLE",
    statusCode: state.backendStatusCode || 0,
    message: state.backendMessage || "Backend unavailable. Check the backend URL."
  };
}

async function unauthenticatedAccountStatusIsReachable(backendUrl) {
  try {
    const response = await fetch(`${backendUrl}/api/account-status`, {
      method: "GET",
      headers: { "Accept": "application/json" }
    });
    return response.status === 401 || response.ok;
  } catch {
    return false;
  }
}

function formatPlanName(plan) {
  const cleanPlan = String(plan || "free").trim().toLowerCase();
  if (cleanPlan === "beta") return "Invite Access";
  return Shared.planDisplayName ? Shared.planDisplayName(cleanPlan) : {
    free: "Free",
    starter: "Starter",
    plus: "Plus",
    pro: "Pro",
    beta_pro: "Early Access Pro"
  }[cleanPlan] || "Free";
}

async function startExtensionAuthFlow(message = {}) {
  if (!chrome.identity?.launchWebAuthFlow || !chrome.identity?.getRedirectURL) {
    return {
      ok: false,
      code: "AUTH_FLOW_UNAVAILABLE",
      error: "Secure extension login is unavailable in this browser. Open RoleSift in the browser and log in there."
    };
  }

  if (!EXTENSION_AUTH_ALLOWED_RUNTIME_IDS.has(String(chrome.runtime?.id || "").toLowerCase())) {
    return {
      ok: false,
      code: "AUTH_EXTENSION_ID_UNRECOGNIZED",
      error: "This unpacked RoleSift build cannot use secure login. Reload the approved private-test build from dist/rolesift-private-test."
    };
  }

  const profile = await getProfile();
  const backendUrl = normalizeBackendUrlForBuild(message.backendUrl || profile.backendUrl || Shared.PRODUCTION_APP_URL);
  if (!backendUrl) {
    return { ok: false, code: "BACKEND_URL_MISSING", error: "RoleSift backend URL is missing." };
  }

  const tabContext = await activeTabContextFromMessage(message);
  const redirectUri = chrome.identity.getRedirectURL("auth-callback");
  const state = createAuthStateToken();
  const authContext = {
    state,
    backendUrl,
    redirectUri,
    activeTabId: tabContext.tabId || 0,
    activeTabUrl: sanitizeReturnUrl(tabContext.url || ""),
    createdAt: Date.now()
  };

  await chrome.storage.local.set({ [EXTENSION_AUTH_FLOW_KEY]: authContext });

  const authUrl = buildExtensionAuthUrl(backendUrl, redirectUri, state, message.mode);
  let finalUrl = "";
  try {
    finalUrl = await launchWebAuthFlow({
      url: authUrl,
      interactive: true
    });
  } catch (error) {
    await clearStoredExtensionAuthFlow();
    const messageText = String(error?.message || "");
    if (/cancel|closed|denied|user/i.test(messageText)) {
      return { ok: false, code: "AUTH_CANCELLED", error: "Login cancelled. Please try again when you are ready." };
    }
    return { ok: false, code: "AUTH_FLOW_FAILED", error: "Login failed. Please try again." };
  }

  try {
    const latestContext = await getStoredExtensionAuthFlow();
    const callback = parseExtensionAuthRedirect(finalUrl, latestContext || authContext);
    const authFlowContext = latestContext || authContext;
    const session = await exchangeExtensionAuthCode(backendUrl, callback.code, callback.state, authFlowContext.redirectUri);
    await clearAccountStatusCache();
    await clearScannerLocalResultCache();
    await clearPendingManualSelection();
    await Auth.setSession(session, { authSource: "chrome_identity" });
    await bumpScanIdentityGeneration();
    const auth = await Auth.getAuthState();
    const nextProfile = await adoptBackendUrlFromSite(backendUrl);
    await chrome.storage.local.remove(EXTENSION_AUTH_FLOW_KEY);
    await focusOriginalAuthTab(latestContext || authContext);

    const backendState = await refreshBackendAccountState(backendUrl, "extension_auth_success").catch((error) => ({
      scanAllowance: null,
      accountStatus: null,
      backendAvailable: false,
      backendError: error?.code || "ACCOUNT_STATUS_ERROR",
      backendMessage: "Logged in, but account status could not be refreshed yet.",
      backendStatusCode: error?.statusCode || 0,
      backendRefreshing: false
    }));

    return {
      ok: true,
      auth,
      profile: nextProfile,
      ...backendState
    };
  } catch (error) {
    await chrome.storage.local.remove(EXTENSION_AUTH_FLOW_KEY);
    return {
      ok: false,
      code: error.code || "AUTH_CALLBACK_INVALID",
      error: extensionAuthErrorMessage(error)
    };
  }
}

async function clearStoredExtensionAuthFlow() {
  try {
    await chrome.storage.local.remove(EXTENSION_AUTH_FLOW_KEY);
  } catch {
    // Pending auth context is best-effort cleanup; the next flow overwrites it.
  }
}

function buildExtensionAuthUrl(backendUrl, redirectUri, state, mode = "login") {
  const path = mode === "signup" ? "/site/create-account.html" : "/site/login.html";
  const url = new URL(path, `${backendUrl}/`);
  url.searchParams.set("source", "extension");
  url.searchParams.set("extension_redirect_uri", redirectUri);
  url.searchParams.set("extension_state", state);
  return url.toString();
}

function parseExtensionAuthRedirect(finalUrl, authContext) {
  if (!finalUrl) {
    const error = new Error("Missing auth callback URL.");
    error.code = "AUTH_CALLBACK_MISSING";
    throw error;
  }

  const callbackUrl = new URL(finalUrl);
  const expected = new URL(authContext?.redirectUri || chrome.identity.getRedirectURL("auth-callback"));
  if (callbackUrl.origin !== expected.origin || callbackUrl.pathname !== expected.pathname) {
    const error = new Error("Unexpected auth callback origin.");
    error.code = "AUTH_CALLBACK_ORIGIN_MISMATCH";
    throw error;
  }

  if (!authContext?.state || Date.now() - Number(authContext.createdAt || 0) > EXTENSION_AUTH_FLOW_MAX_AGE_MS) {
    const error = new Error("Login session expired. Please try again.");
    error.code = "AUTH_FLOW_EXPIRED";
    throw error;
  }

  const params = callbackParams(callbackUrl);
  if (params.get("error")) {
    const error = new Error(params.get("error_description") || params.get("error") || "Login failed.");
    error.code = "AUTH_PROVIDER_ERROR";
    throw error;
  }

  if (params.get("state") !== authContext.state) {
    const error = new Error("Login state did not match.");
    error.code = "AUTH_STATE_MISMATCH";
    throw error;
  }

  const code = params.get("code") || "";
  if (!/^v1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{32,}\.[A-Za-z0-9_-]{16,}$/.test(code)) {
    const error = new Error("Login callback was missing a valid exchange code.");
    error.code = "AUTH_CODE_MISSING";
    throw error;
  }

  return { state: authContext.state, code };
}

async function exchangeExtensionAuthCode(backendUrl, code, state, redirectUri) {
  const cleanBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  const response = await fetch(`${cleanBackendUrl}/api/auth/extension-exchange`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json"
    },
    body: JSON.stringify({ code, state, redirect_uri: redirectUri })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok || !data?.access_token || !data?.refresh_token || !data?.user?.id) {
    const error = new Error(data?.message || data?.error || "Extension auth exchange failed.");
    error.code = data?.error || "AUTH_EXCHANGE_FAILED";
    throw error;
  }
  return data;
}

function callbackParams(url) {
  const params = new URLSearchParams(url.search || "");
  const hash = String(url.hash || "").replace(/^#/, "");
  if (hash) {
    const hashParams = new URLSearchParams(hash);
    hashParams.forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
  }
  return params;
}

function extensionAuthErrorMessage(error) {
  const code = String(error?.code || "");
  if (code === "AUTH_STATE_MISMATCH" || code === "AUTH_CALLBACK_ORIGIN_MISMATCH") return "Login could not be verified. Please try again.";
  if (code === "AUTH_FLOW_EXPIRED") return "Login session expired. Please try again.";
  if (code === "AUTH_PROVIDER_ERROR") return "Login failed. Please try again.";
  return "Login failed. Please try again.";
}

function launchWebAuthFlow(details) {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(details, (responseUrl) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message || "Chrome auth flow failed."));
        return;
      }
      resolve(responseUrl || "");
    });
  });
}

async function activeTabContextFromMessage(message = {}) {
  const suppliedTabId = Number(message.activeTabId || 0);
  const suppliedUrl = sanitizeReturnUrl(message.activeTabUrl || "");
  if (suppliedTabId || suppliedUrl) return { tabId: suppliedTabId, url: suppliedUrl };
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return { tabId: Number(tab?.id || 0), url: sanitizeReturnUrl(tab?.url || "") };
  } catch {
    return { tabId: 0, url: "" };
  }
}

async function getStoredExtensionAuthFlow() {
  const data = await chrome.storage.local.get(EXTENSION_AUTH_FLOW_KEY);
  return data?.[EXTENSION_AUTH_FLOW_KEY] || null;
}

async function focusOriginalAuthTab(authContext = {}) {
  const tabId = Number(authContext.activeTabId || 0);
  if (!tabId) return;
  try {
    await chrome.tabs.update(tabId, { active: true });
  } catch {
    // The original job tab may have been closed while the user authenticated.
  }
}

function createAuthStateToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sanitizeReturnUrl(url = "") {
  const value = String(url || "").trim();
  if (!/^https?:\/\//i.test(value)) return "";
  return value.slice(0, 2048);
}

async function scanJob(job, scanType, profileOverride, requestId = "", submittedScanContext = {}, options = {}) {
  const scanStartedAt = Date.now();
  const submittedJobPresent = Boolean(job);
  const timing = { startedAt: scanStartedAt };
  const scanRequestId = sanitizeTimingRequestId(requestId) || createScanRequestId();
  const scanContext = ScanContext.create({ ...submittedScanContext, requestId: scanRequestId, job: job || {} });
  const jobIdentity = ApiClient.buildJobIdentity(job || {}, {
    sourceUrl: scanContext.canonicalUrl,
    title: scanContext.title,
    company: scanContext.company,
    description: job?.description || job?.rawText || job?.scanText || ""
  });
  job = {
    ...(job || {}),
    providerJobId: jobIdentity.providerJobId || job?.providerJobId || "",
    jobIdentity
  };
  const normalizedScanType = normalizeScanType(scanType);
  const scannerDebugEnabled = isScannerDebugJob(job);
  if (!submittedJobPresent) {
    const response = {
      ok: false,
      error: "No job provided",
      elapsedMs: elapsedSince(scanStartedAt),
      timing: scanTimingPayload(timing, null, {
        requestId: scanRequestId,
        scanType: normalizedScanType,
        job,
        profile: profileOverride,
        cacheHit: false,
        cacheStored: null,
        startedAt: scanStartedAt
      })
    };
    if (scannerDebugEnabled) response.scannerDebug = buildScannerDebugPayload({}, normalizedScanType, "NO_JOB", { backendCallAttempted: false });
    return response;
  }

  const scanJobDescription = canonicalScanJobDescription(job);
  const invalidJobDescriptionReason = invalidScanJobDescriptionReason(scanJobDescription, job);
  if (invalidJobDescriptionReason) {
    const response = {
      ok: false,
      code: invalidJobDescriptionReason === "listing_contamination" ? "JOB_LISTING_PAGE" : "NO_JOB_TEXT",
      error: jobTextReadFailureMessage(invalidJobDescriptionReason),
      helpText: "Try pasting the job description manually.",
      credits: await getCredits(),
      cost: 0,
      elapsedMs: elapsedSince(scanStartedAt),
      timing: scanTimingPayload(timing, null, {
        requestId: scanRequestId,
        scanType: normalizedScanType,
        usesBackend: false,
        job,
        profile: profileOverride,
        cacheHit: false,
        cacheStored: null,
        statusCode: 0,
        startedAt: scanStartedAt
      })
    };
    if (scannerDebugEnabled) {
      response.scannerDebug = buildScannerDebugPayload(job, normalizedScanType, invalidJobDescriptionReason, {
        backendCallAttempted: false,
        returnedErrorCode: response.code,
        cost: 0
      });
    }
    return response;
  }

  const scanJobText = Shared.jobTextFromJob ? Shared.jobTextFromJob(job) : scanJobDescription;
  if (scanJobText.length < MIN_SCAN_JOB_TEXT_CHARS) {
    const response = {
      ok: false,
      code: "NO_JOB_TEXT",
      error: jobTextReadFailureMessage(),
      helpText: "Try pasting the job description manually.",
      credits: await getCredits(),
      cost: 0,
      elapsedMs: elapsedSince(scanStartedAt),
      timing: scanTimingPayload(timing, null, {
        requestId: scanRequestId,
        scanType: normalizedScanType,
        usesBackend: false,
        job,
        profile: profileOverride,
        cacheHit: false,
        cacheStored: null,
        statusCode: 0,
        startedAt: scanStartedAt
      })
    };
    if (scannerDebugEnabled) {
      response.scannerDebug = buildScannerDebugPayload(job, normalizedScanType, "too_short", {
        backendCallAttempted: false,
        returnedErrorCode: "NO_JOB_TEXT",
        cost: 0
      });
    }
    return response;
  }

  const [storedProfile, credits] = await Promise.all([
    timedBackgroundStage(timing, "profileLoadMs", () => getProfile()),
    timedBackgroundStage(timing, "creditsLoadMs", () => getCredits())
  ]);
  const profile = { ...storedProfile, ...(profileOverride || {}) };
  const usesBackend = Boolean(profile.backendUrl);
  const cost = Shared.SCAN_COSTS[normalizedScanType] || Shared.SCAN_COSTS.full;

  if (!usesBackend && credits.remaining < cost) {
    return {
      ok: false,
      error: `Not enough credits. ${normalizedScanType} scan needs ${cost} credits.`,
      credits,
      cost,
      elapsedMs: elapsedSince(scanStartedAt),
      timing: scanTimingPayload(timing, null, {
        requestId: scanRequestId,
        scanType: normalizedScanType,
        usesBackend,
        job,
        profile,
        cacheHit: false,
        cacheStored: null,
        startedAt: scanStartedAt
      })
    };
  }

  let result;
  let backendCacheBypassRetried = false;
  let accessToken = "";
  let authenticatedScanUserId = "";
  const scanIdentityGeneration = await getScanIdentityGeneration();
  if (usesBackend) {
    accessToken = await timedBackgroundStage(timing, "authMs", () => Auth.getAccessToken(profile.backendUrl));
    if (!accessToken) {
      return {
        ok: false,
        code: "AUTHENTICATION_REQUIRED",
        error: "Log in to RoleSift before running backend scans.",
        loggedOut: true,
        credits,
        cost,
        scanContext,
        elapsedMs: elapsedSince(scanStartedAt),
        timing: scanTimingPayload(timing, null, {
          requestId: scanRequestId,
          scanType: normalizedScanType,
          usesBackend,
          job,
          profile,
          cacheHit: false,
          cacheStored: null,
          startedAt: scanStartedAt
        })
      };
    }
    const authenticatedScanIdentity = await Auth.getAuthState();
    authenticatedScanUserId = Shared.cleanText(authenticatedScanIdentity?.userId || "");
    if (!authenticatedScanIdentity?.authenticated || !authenticatedScanUserId) {
      return staleScanContextResponse({
        code: "AUTHENTICATION_REQUIRED",
        error: "Log in to RoleSift before running backend scans."
      }, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
    }
  }

  if (!options.reconcilePending) {
    const preflightContext = await validateLiveScanContext(scanContext);
    if (!preflightContext.ok) return staleScanContextResponse(preflightContext, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
    const visiblePreflightContext = await validateLiveScanContext(scanContext, {
      requireVisibleContent: true,
      job
    });
    if (!visiblePreflightContext.ok) return staleScanContextResponse(visiblePreflightContext, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
  }

  try {
    // The backend fetches the trusted compact profile summary and partitions its
    // cache by authenticated user plus trusted profile fingerprint.
    result = await timedBackgroundStage(timing, "apiRequestMs", async () => {
      const firstResult = await ApiClient.analyzeJob(job, profile, normalizedScanType, accessToken, scanRequestId);
      const firstMeta = firstResult?.roleSiftMeta || firstResult?.["role" + "CheckMeta"] || {};
      if (usesBackend && firstMeta.cached && cachedScanLooksLikeMissingJobDetails(firstResult)) {
        backendCacheBypassRetried = true;
        return ApiClient.analyzeJob({
          ...job,
          cacheBypass: true,
          cacheBypassReason: "cached_missing_job_details"
        }, profile, normalizedScanType, accessToken, scanRequestId);
      }
      return firstResult;
    });
  } catch (error) {
      const failure = {
        ...analysisFailureResponse(error, credits, cost),
        scanContext,
        elapsedMs: elapsedSince(scanStartedAt),
        timing: scanTimingPayload(timing, error?.details?.debugTiming || null, {
          requestId: scanRequestId,
          scanType: normalizedScanType,
          usesBackend,
          job,
          profile,
          cacheHit: false,
          cacheStored: null,
          statusCode: error?.statusCode || error?.details?.statusCode || 0,
          startedAt: scanStartedAt
        })
      };
      if (scannerDebugEnabled) {
        failure.scannerDebug = buildScannerDebugPayload(job, normalizedScanType, failure.code || error.code || "ANALYSIS_API_FAILED", {
          backendCallAttempted: usesBackend,
          returnedErrorCode: failure.code || error.code || "",
          cost,
          serverDebug: error?.details?.debugScanner || null
        });
      }
      return failure;
  }

  if (usesBackend) {
    const [completedAuthIdentity, completedGeneration] = await Promise.all([
      Auth.getAuthState(),
      getScanIdentityGeneration()
    ]);
    if (!completedAuthIdentity?.authenticated ||
        Shared.cleanText(completedAuthIdentity.userId || "") !== authenticatedScanUserId ||
        completedGeneration !== scanIdentityGeneration) {
      return staleScanContextResponse({
        code: "SCAN_IDENTITY_CHANGED",
        error: "The signed-in account or profile changed before the scan could finish. Start a new scan."
      }, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
    }
  }

  const serverMeta = result?.roleSiftMeta || result?.["role" + "CheckMeta"] || {};
  const backendCached = Boolean(serverMeta.cached);
  const backendCreditsCharged = backendCached ? 0 : Number(serverMeta.creditsCharged ?? 0);
  if (usesBackend && backendCached && cachedScanLooksLikeMissingJobDetails(result)) {
    const response = {
      ok: false,
      code: "CACHED_SCAN_STALE_JOB_TEXT",
      error: "RoleSift found an old cached scan that did not contain usable job details. Try again, or paste the job description manually.",
      helpText: "The current page text was captured, but the backend returned a stale cached result.",
      credits,
      cost: 0,
      elapsedMs: elapsedSince(scanStartedAt),
      timing: scanTimingPayload(timing, result?.roleSiftMeta?.debugTiming || null, {
        requestId: scanRequestId,
        scanType: normalizedScanType,
        usesBackend,
        job,
        profile,
        cacheHit: true,
        cacheStored: null,
        startedAt: scanStartedAt
      })
    };
    if (scannerDebugEnabled) {
      response.scannerDebug = buildScannerDebugPayload(job, normalizedScanType, "cached_stale_job_text", {
        backendCallAttempted: true,
        backendCacheHit: true,
        cacheBypassRetried: backendCacheBypassRetried,
        backendDebugReturned: Boolean(serverMeta.scannerDebug),
        returnedErrorCode: response.code,
        cost: 0,
        serverDebug: serverMeta.scannerDebug || null
      });
    }
    return response;
  }
  const serverJobIdentity = result?.roleSiftMeta?.jobIdentity || result?.["role" + "CheckMeta"]?.jobIdentity || null;
  const responseIdentityValid = !usesBackend || Boolean(
    serverJobIdentity?.fingerprint && serverJobIdentity.fingerprint === jobIdentity.fingerprint
  );
  const completedContext = await validateLiveScanContext(scanContext, {
    requireVisibleContent: true,
    allowSameVisibleJob: true,
    job
  });
  if (!responseIdentityValid) {
    Object.assign(completedContext, {
      ok: false,
      code: "JOB_IDENTITY_MISMATCH",
      error: "The completed scan no longer matches the selected job. Open the saved result from scan history."
    });
  }
  const deliveryState = ScanLifecycle.resultDeliveryState(completedContext.ok, result);
  if (deliveryState === ScanLifecycle.STALE_RESULT_STATE) {
    return staleScanContextResponse(completedContext, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
  }
  const settlement = ScanLifecycle.settledResult(result);
  const savedResultHandoff = usesBackend && settlement
    ? await rememberSavedScanHandoff({
        ...settlement,
        userId: authenticatedScanUserId,
        requestId: settlement.requestId || scanRequestId,
        scanType: normalizedScanType,
        creditsCharged: backendCreditsCharged,
        completedAt: Date.now(),
        jobIdentityFingerprint: jobIdentity.fingerprint
      })
    : null;
  let refreshedAccountState = null;
  if (usesBackend) {
    refreshedAccountState = await timedBackgroundStage(timing, "accountRefreshMs", () =>
      refreshBackendAccountState(profile.backendUrl, backendCached ? "scan_cache_hit" : "scan_completed")
    ).catch(() => null);
    if (refreshedAccountState?.scanAllowance && result && typeof result === "object") {
      result.serverUsage = refreshedAccountState.scanAllowance;
    }
  }

  if (usesBackend) {
    const [finalAuthIdentity, finalGeneration] = await Promise.all([
      Auth.getAuthState(),
      getScanIdentityGeneration()
    ]);
    if (!finalAuthIdentity?.authenticated ||
        Shared.cleanText(finalAuthIdentity.userId || "") !== authenticatedScanUserId ||
        finalGeneration !== scanIdentityGeneration) {
      return staleScanContextResponse({
        code: "SCAN_IDENTITY_CHANGED",
        error: "The signed-in account or profile changed before the scan could finish. Start a new scan."
      }, credits, scanContext, scanStartedAt, timing, normalizedScanType, usesBackend, job, profile);
    }
  }

  const nextCredits = usesBackend
    ? credits
    : {
        ...credits,
        remaining: Math.max(0, credits.remaining - cost),
        totalUsed: credits.totalUsed + cost
      };

  if (!usesBackend) await chrome.storage.local.set({ [STORAGE_KEYS.credits]: nextCredits });
  const responseTiming = scanTimingPayload(timing, result?.roleSiftMeta?.debugTiming || null, {
    requestId: scanRequestId,
    scanType: normalizedScanType,
    usesBackend,
    job,
    profile,
    cacheHit: usesBackend ? backendCached : false,
    cacheStored: usesBackend ? Boolean(serverMeta.cacheStored) : false,
    startedAt: scanStartedAt
  });

  const response = {
    ok: true,
    result: deliveryState === ScanLifecycle.CURRENT_RESULT_STATE ? result : undefined,
    scanContext,
    deliveryState,
    savedResultHandoff,
    credits: nextCredits,
    jobIdentity,
    cost: usesBackend ? backendCreditsCharged : cost,
    cached: usesBackend ? backendCached : false,
    cacheStored: usesBackend ? Boolean(serverMeta.cacheStored) : false,
    serverUsage: refreshedAccountState?.scanAllowance || result?.serverUsage || null,
    accountStatus: refreshedAccountState?.accountStatus || null,
    backendScan: usesBackend,
    isRescan: usesBackend ? backendCached : false,
    elapsedMs: elapsedSince(scanStartedAt),
    timing: responseTiming
  };
  if (scannerDebugEnabled) {
    response.scannerDebug = buildScannerDebugPayload(job, normalizedScanType, "accepted", {
      backendCallAttempted: usesBackend,
      localCacheHit: false,
      backendCacheHit: usesBackend ? backendCached : false,
      cacheBypassRetried: backendCacheBypassRetried,
      backendDebugReturned: Boolean(serverMeta.scannerDebug),
      cacheVersion: "backend-user-profile-cache-only",
      returnedErrorCode: "",
      cost: usesBackend ? backendCreditsCharged : cost,
      serverDebug: serverMeta.scannerDebug || null
    });
  }
  return response;
}

async function timedBackgroundStage(timing, key, action) {
  const startedAt = Date.now();
  try {
    return await action();
  } finally {
    if (timing && key) timing[key] = elapsedSince(startedAt);
  }
}

function elapsedSince(startedAt) {
  return Math.max(0, Math.round(Date.now() - startedAt));
}

function scanTimingPayload(timing = {}, backendDebugTiming = null, context = {}) {
  const options = context && typeof context === "object" && !Array.isArray(context)
    ? context
    : { usesBackend: Boolean(context) };
  const profileMs = numericTiming(timing.profileLoadMs) + numericTiming(timing.remoteProfileMs || timing.profileFetchMs);
  const bootstrapMs = numericTiming(timing.profileLoadMs) + numericTiming(timing.creditsLoadMs) + numericTiming(timing.cacheLookupMs);
  const background = {
    totalMs: numericTiming(options.startedAt ? elapsedSince(options.startedAt) : elapsedSince(timing.startedAt || Date.now())),
    bootstrapMs,
    authMs: numericTiming(timing.authMs || timing.authTokenMs),
    profileMs,
    profileLoadMs: numericTiming(timing.profileLoadMs),
    remoteProfileMs: numericTiming(timing.remoteProfileMs || timing.profileFetchMs),
    creditsLoadMs: numericTiming(timing.creditsLoadMs),
    cacheLookupMs: numericTiming(timing.cacheLookupMs || timing.localLoadMs),
    apiRequestMs: numericTiming(timing.apiRequestMs || timing.backendRequestMs),
    cacheWriteMs: numericTiming(timing.cacheWriteMs || timing.storageWriteMs)
  };
  const backend = normalizeBackendTiming(backendDebugTiming);
  const cacheStored = options.cacheStored === undefined ? null : options.cacheStored;
  const payload = {
    requestId: sanitizeTimingRequestId(options.requestId) || backend.requestId || createScanRequestId(),
    scanType: normalizeScanType(options.scanType || backend.scanType || "full"),
    totalMs: background.totalMs,
    extension: null,
    background,
    backend,
    input: {
      ...scanInputCounts(options.job, options.profile),
      ...safeTimingObject(backendDebugTiming?.input)
    },
    cache: {
      hit: Boolean(options.cacheHit ?? backendDebugTiming?.cache?.hit ?? backendDebugTiming?.cacheHit),
      stored: cacheStored === null ? null : Boolean(cacheStored)
    },
    statusCode: numericTiming(options.statusCode),
    backendScan: Boolean(options.usesBackend),
    backendDebugTiming: backendDebugTiming && typeof backendDebugTiming === "object" ? backendDebugTiming : null
  };

  return {
    ...payload,
    totalLocalMs: background.bootstrapMs + background.authMs + background.remoteProfileMs + background.apiRequestMs + background.cacheWriteMs,
    localLoadMs: background.bootstrapMs,
    authTokenMs: background.authMs,
    profileFetchMs: background.remoteProfileMs,
    backendRequestMs: background.apiRequestMs,
    storageWriteMs: background.cacheWriteMs
  };
}

function numericTiming(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0;
}

function normalizeBackendTiming(backendDebugTiming = null) {
  const source = safeTimingObject(backendDebugTiming);
  const structured = safeTimingObject(source.backend);
  return {
    requestId: sanitizeTimingRequestId(source.requestId || structured.requestId || ""),
    scanType: source.scanType || structured.scanType || "",
    totalMs: numericTiming(structured.totalMs || source.totalMs),
    validationMs: numericTiming(structured.validationMs || source.validationMs || numericTiming(source.bodyReadMs) + numericTiming(source.bodyParseMs) + numericTiming(source.validateMs)),
    authMs: numericTiming(structured.authMs || source.authMs),
    accessCheckMs: numericTiming(structured.accessCheckMs || source.accessCheckMs || source.allowanceMs || source.creditCheckMs),
    profileMs: numericTiming(structured.profileMs || source.profileMs),
    cacheLookupMs: numericTiming(structured.cacheLookupMs || source.cacheLookupMs),
    openaiMs: numericTiming(structured.openaiMs || structured.openAiMs || source.openaiMs || source.openAiMs),
    parseMs: numericTiming(structured.parseMs || source.parseMs),
    normalizeMs: numericTiming(structured.normalizeMs || source.normalizeMs || source.resultNormalizeMs),
    creditRecordMs: numericTiming(structured.creditRecordMs || source.creditRecordMs),
    cacheWriteMs: numericTiming(structured.cacheWriteMs || source.cacheWriteMs || source.saveMs)
  };
}

function scanInputCounts(job = {}, profile = {}) {
  const safeJob = job && typeof job === "object" ? job : {};
  const safeProfile = profile && typeof profile === "object" ? profile : {};
  const jobText = Shared.jobTextFromJob
    ? Shared.jobTextFromJob(safeJob)
    : Shared.cleanText(safeJob.description || safeJob.descriptionText || safeJob.rawText || safeJob.rawExtractedText || [
      safeJob.title,
      safeJob.jobTitle,
      safeJob.company,
      safeJob.companyName,
      safeJob.location,
      safeJob.salaryRange,
      safeJob.salary,
      safeJob.contractType,
      safeJob.jobType,
      safeJob.remoteSignal,
      Array.isArray(safeJob.requiredSkills) ? safeJob.requiredSkills.join(", ") : "",
      Array.isArray(safeJob.benefits) ? safeJob.benefits.join(", ") : ""
    ].filter(Boolean).join("\n"));
  const cvText = Shared.cleanText(safeProfile.cvText || safeProfile.cv_text || "");
  const jobFitProfile = safeProfile.jobFitProfile || safeProfile.job_fit_profile || null;
  return {
    jobChars: jobText.length,
    profilePresent: Boolean(
      jobFitProfile ||
      cvText ||
      safeProfile.currentSeniority ||
      safeProfile.careerGoals ||
      (Array.isArray(safeProfile.skills) && safeProfile.skills.length)
    ),
    cvChars: cvText.length
  };
}

function jobTextReadFailureMessage(reason = "") {
  if (reason === "linkedin_job_description_unavailable") {
    return "LinkedIn has not made the job description available on this page. Paste the job description to scan it, or open the full job page.";
  }
  if (reason === "linkedin_open_direct_job_required") {
    return "Open the full LinkedIn job page, then scan again.";
  }
  if (reason === "linkedin_about_job_anchor_missing") {
    return "Could not confidently detect the LinkedIn 'About the job' section. Please paste the job description manually.";
  }
  return "RoleSift could not capture enough of the job description to produce a reliable scan. Open the full job description and try again, or paste it manually.";
}

function isScannerDebugJob(job = {}) {
  return job?.debugScanner === true || job?.debugScanner?.enabled === true;
}

function buildScannerDebugPayload(job = {}, scanType = "full", validationResult = "", extras = {}) {
  const description = canonicalScanJobDescription(job);
  const sourceUrl = Shared.cleanText(job.sourceUrl || job.applicationUrl || "");
  const sourceMode = Shared.cleanText(job.sourceMode || job.source_mode || "");
  const scanInputModeDetails = deriveScanInputMode(job);
  const scanInputMode = scanInputModeDetails.mode;
  const linkedInContamination = linkedInPromoOrRecommendedContentAnalysis(description, job);
  const placeholderDetected = placeholderJobTextPattern().test(description);
  const manualPasteRejectedReasons = manualPasteRejectedReasonsForText(description, job);
  const contaminationDetected = (scanInputMode === "manual_paste" || scanInputMode === "user_selected_section"
    ? manualPasteRejectedReasons.includes("multiple_jobs_or_listing_text")
    : linkedInListContaminationPattern().test(description) || looksLikeRepeatedJobCards(description)) ||
    linkedInContamination.contaminated;
  const routeGuardApplied = scanInputMode === "auto_current_job";
  const background = {
    scanJobMessageReceived: true,
    buildMarker: {
      packageName: Shared.cleanText(BuildInfo.packageName || "rolesift-extension"),
      packageVersion: Shared.cleanText(BuildInfo.packageVersion || ""),
      buildName: Shared.cleanText(BuildInfo.buildName || ""),
      buildId: Shared.cleanText(BuildInfo.buildId || ""),
      buildTimestamp: Shared.cleanText(BuildInfo.buildTimestamp || ""),
      popupBundleVersion: Shared.cleanText(job?.debugScanner?.build?.popupBundleVersion || BuildInfo.popupBundleVersion || "")
    },
    canonicalDescriptionLength: description.length,
    canonicalDescriptionPreview: description.slice(0, 120),
    backgroundValidationResult: validationResult || "accepted",
    scanDepth: normalizeScanType(scanType),
    sourceUrl,
    sourceMode,
    scanInputMode,
    scanInputModeSource: Shared.cleanText(job.scanInputModeSource || job.scan_input_mode_source || scanInputModeDetails.source),
    provider: Shared.cleanText(job.provider || ""),
    routeType: Shared.cleanText(job.routeType || ""),
    currentJobIdFromUrl: Shared.cleanText(job.currentJobIdFromUrl || ""),
    directJobUrl: Shared.cleanText(job.directJobUrl || ""),
    directJobOpenRequired: Boolean(job.directJobOpenRequired),
    directJobOpenIsOptional: Boolean(job.directJobOpenIsOptional),
    directJobOpenReason: Shared.cleanText(job.directJobOpenReason || ""),
    isDirectJobView: Boolean(job.isDirectJobView),
    isCollectionOrSearchRoute: Boolean(job.isCollectionOrSearchRoute),
    directJobLayoutMode: Shared.cleanText(job.directJobLayoutMode || ""),
    activeContainerType: Shared.cleanText(job.activeContainerType || ""),
    publicGuestDirectJobEvidence: job.publicGuestDirectJobEvidence === true || job.public_guest_direct_job_evidence === true,
    rightColumnRequired: Boolean(job.rightColumnRequired),
    rightColumnSkippedReason: Shared.cleanText(job.rightColumnSkippedReason || ""),
    aboutTheJobSearchScope: Shared.cleanText(job.aboutTheJobSearchScope || ""),
	    onlyFooterCandidatesDetected: Boolean(job.onlyFooterCandidatesDetected),
	    zeroSizeCandidateCount: Number(job.zeroSizeCandidateCount || 0),
	    initialCandidateCount: Number(job.initialCandidateCount || 0),
	    initialOnlyFooterCandidatesDetected: Boolean(job.initialOnlyFooterCandidatesDetected),
	    initialDocumentContainsAboutJob: Boolean(job.initialDocumentContainsAboutJob),
	    readinessWaitAttempted: Boolean(job.readinessWaitAttempted),
	    readinessWaitReason: Shared.cleanText(job.readinessWaitReason || ""),
	    readinessWaitMaxMs: Number(job.readinessWaitMaxMs || 0),
	    readinessWaitElapsedMs: Number(job.readinessWaitElapsedMs || 0),
	    readinessRetryCount: Number(job.readinessRetryCount || 0),
	    readinessResolved: Boolean(job.readinessResolved),
	    readinessResolvedReason: Shared.cleanText(job.readinessResolvedReason || ""),
	    postWaitDocumentContainsAboutJob: Boolean(job.postWaitDocumentContainsAboutJob),
	    postWaitCandidateCount: Number(job.postWaitCandidateCount || 0),
	    postWaitOnlyFooterCandidatesDetected: Boolean(job.postWaitOnlyFooterCandidatesDetected),
	    postWaitActivePanelFound: Boolean(job.postWaitActivePanelFound),
	    postWaitAboutTheJobFound: Boolean(job.postWaitAboutTheJobFound),
	    postWaitCandidateClassifications: Array.isArray(job.postWaitCandidateClassifications) ? job.postWaitCandidateClassifications.slice(0, 8) : [],
	    finalFailureAfterReadiness: Boolean(job.finalFailureAfterReadiness),
	    finalAutoScanState: Shared.cleanText(job.finalAutoScanState || ""),
	    fallbackPrimaryAction: Shared.cleanText(job.fallbackPrimaryAction || ""),
	    fallbackSecondaryAction: Shared.cleanText(job.fallbackSecondaryAction || ""),
	    jobDescriptionUnavailableReason: Shared.cleanText(job.jobDescriptionUnavailableReason || ""),
	    clipboardPasteAvailable: Boolean(job.clipboardPasteAvailable),
	    manualPasteCtaShown: Boolean(job.manualPasteCtaShown),
	    actionRequiredCode: Shared.cleanText(job.actionRequiredCode || ""),
    userActionLabel: Shared.cleanText(job.userActionLabel || ""),
    activePanelFound: Boolean(job.activePanelFound || job.activeColumnFound),
    activeColumnFound: Boolean(job.activeColumnFound),
    activeColumnReason: Shared.cleanText(job.activeColumnReason || ""),
    activeColumnDomPathPreview: Shared.cleanText(job.activeColumnDomPathPreview || ""),
    activeColumnTextLength: Number(job.activeColumnTextLength || 0),
    extractionMode: Shared.cleanText(job.extractionMode || ""),
    aboutAnchorSearchAttempted: Boolean(job.aboutAnchorSearchAttempted),
    aboutTheJobFound: Boolean(job.aboutTheJobFound),
    aboutTheJobAnchorPath: Shared.cleanText(job.aboutTheJobAnchorPath || ""),
    aboutTheJobAnchorPreview: Shared.cleanText(job.aboutTheJobAnchorPreview || "").slice(0, 120),
    aboutTheJobAnchorBoundingBox: job.aboutTheJobAnchorBoundingBox || null,
    aboutTheJobAnchorVisibility: Shared.cleanText(job.aboutTheJobAnchorVisibility || ""),
    aboutAnchorOnlyNodeTextLength: Number(job.aboutAnchorOnlyNodeTextLength || 0),
    aboutTheJobSelectedParentPath: Shared.cleanText(job.aboutTheJobSelectedParentPath || ""),
    aboutTheJobSelectedParentTextLength: Number(job.aboutTheJobSelectedParentTextLength || 0),
    aboutTheJobParentCandidates: Array.isArray(job.aboutTheJobParentCandidates) ? job.aboutTheJobParentCandidates.slice(0, 12) : [],
    aboutTheJobContainerPath: Shared.cleanText(job.aboutTheJobContainerPath || ""),
    aboutTheJobContainerTag: Shared.cleanText(job.aboutTheJobContainerTag || ""),
    aboutTheJobContainerTextLength: Number(job.aboutTheJobContainerTextLength || 0),
    extractedAboutJobLength: Number(job.extractedAboutJobLength || 0),
    extractedAboutJobPreview: Shared.cleanText(job.extractedAboutJobPreview || "").slice(0, 120),
    aboutJobStopBoundary: Shared.cleanText(job.aboutJobStopBoundary || ""),
    selectedExtractionPath: Shared.cleanText(job.selectedExtractionPath || job.selected_extraction_path || ""),
    broadDomFallbackUsed: Boolean(job.broadDomFallbackUsed || job.broad_dom_fallback_used),
    titleFound: Boolean(job.titleFound || job.title || job.jobTitle),
    titleSource: Shared.cleanText(job.titleSource || ""),
    companyFound: Boolean(job.companyFound || job.company || job.companyName),
    companySource: Shared.cleanText(job.companySource || ""),
    roleSpecSignalScore: Number(job.roleSpecSignalScore || 0),
    roleSpecSignals: Array.isArray(job.roleSpecSignals) ? job.roleSpecSignals.map(Shared.cleanText).filter(Boolean).slice(0, 20) : [],
    employerOverviewScore: Number(job.employerOverviewScore || 0),
    extractionMethod: Shared.cleanText(job.extractionMethod || job.extraction_method || ""),
    extractorId: Shared.cleanText(job.extractorId || job.extractor_id || ""),
    urlRouteClassification: routeClassificationForUrl(sourceUrl),
    routeGuardApplied,
    routeGuardSkippedReason: routeGuardApplied ? "" : routeGuardSkippedReason(scanInputMode),
    validationProfile: scanInputMode,
    contentHelperRequired: scanInputMode === "auto_current_job",
    contentHelperSkippedReason: scanInputMode === "manual_paste" ? "manual_paste" : "",
    jobTitle: Shared.cleanText(job.title || job.jobTitle || ""),
    companyName: Shared.cleanText(job.company || job.companyName || ""),
    placeholderDetected,
    contaminationDetected,
    linkedInExtractionRejectedReason: ["company_promo_or_recommended_content", "missing_active_job_identity"].includes(validationResult) ? validationResult : "",
    contaminationScore: linkedInContamination.score || 0,
    contaminationReasons: linkedInContamination.reasons || [],
    localCacheHit: Boolean(extras.localCacheHit),
    backendCacheHit: Boolean(extras.backendCacheHit),
    cacheBypassRetried: Boolean(extras.cacheBypassRetried),
    backendDebugReturned: Boolean(extras.backendDebugReturned),
    cacheVersion: Shared.cleanText(extras.cacheVersion || ""),
    backendCallAttempted: Boolean(extras.backendCallAttempted),
    finalValidationLayer: Shared.cleanText(extras.finalValidationLayer || (extras.backendCallAttempted ? "backend" : "background")),
    creditReservationReached: Boolean(extras.creditReservationReached || extras.serverDebug?.backend?.creditValidationReached),
    returnedErrorCode: Shared.cleanText(extras.returnedErrorCode || ""),
    cost: Number(extras.cost || 0),
    manualPasteTextLength: scanInputMode === "manual_paste" ? description.length : 0,
    manualPasteJobSignals: scanInputMode === "manual_paste" ? manualPasteJobSignals(description) : [],
    manualPasteRejectedReasons
  };
  const serverDebug = extras.serverDebug && typeof extras.serverDebug === "object" && !Array.isArray(extras.serverDebug)
    ? extras.serverDebug
    : {};
  return {
    background,
    backend: sanitizeServerScannerDebugStage(serverDebug.backend),
    model: sanitizeServerScannerDebugStage(serverDebug.model),
    persistence: sanitizeServerScannerDebugStage(serverDebug.persistence)
  };
}

function sanitizeServerScannerDebugStage(stage = null) {
  if (!stage || typeof stage !== "object" || Array.isArray(stage)) return null;
  const next = {};
  for (const [key, value] of Object.entries(stage)) {
    if (/preview/i.test(key)) next[key] = value ? "[redacted]" : "";
    else if (Array.isArray(value)) next[key] = value.map((item) => Shared.cleanText(item).slice(0, 120)).filter(Boolean).slice(0, 20);
    else if (typeof value === "boolean") next[key] = value;
    else if (typeof value === "number") next[key] = Number.isFinite(value) ? value : 0;
    else next[key] = Shared.cleanText(value).slice(0, 240);
  }
  return next;
}

function canonicalScanJobDescription(job = {}) {
  const safeJob = job && typeof job === "object" && !Array.isArray(job) ? job : {};
  const candidates = [
    safeJob.jobDescription,
    safeJob.job_description,
    safeJob.description,
    safeJob.descriptionText,
    safeJob.rawText,
    safeJob.rawExtractedText,
    safeJob.scanText,
    safeJob.extractedText,
    safeJob.postingText,
    safeJob.jobText,
    safeJob.text
  ].map(Shared.cleanText).filter(Boolean);
  const best = candidates.sort((a, b) => b.length - a.length)[0] || "";
  if (best) return best;
  const prepared = Shared.jobTextFromJob ? Shared.jobTextFromJob(safeJob) : "";
  const match = prepared.match(/\bJob description:\s*([\s\S]+)$/i);
  return Shared.cleanText(match ? match[1] : prepared);
}

function invalidScanJobDescriptionReason(description = "", job = {}) {
  const text = Shared.cleanText(description);
  const sourceMode = String(job.sourceMode || job.source_mode || "").toLowerCase();
  const scanInputModeDetails = deriveScanInputMode(job);
  const scanInputMode = scanInputModeDetails.mode;
  const isManual = scanInputMode === "manual_paste";
  const isSelectedSection = scanInputMode === "user_selected_section";
  const linkedInReason = invalidLinkedInCurrentJobPayloadReason(text, job);
  const strongPublicGuestDirectBody = isStrongLinkedInPublicGuestDirectBody(job, text);
  const minChars = (isManual || isSelectedSection)
    ? MIN_SCAN_JOB_TEXT_CHARS
    : strongPublicGuestDirectBody
      ? LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS
      : 500;
  const readableCurrentJobText = looksLikeReadableCurrentJobScanText(text, job);
  if (linkedInReason) return linkedInReason;
  if (placeholderJobTextPattern().test(text)) return "placeholder_text";
  if (isManual || isSelectedSection) {
    if (looksLikeManualPasteListingText(text)) return "listing_contamination";
    if (looksLikeManualEmployerOverviewOnly(text)) return "weak_job_signals";
  } else {
    if (linkedInListContaminationPattern().test(text)) return "listing_contamination";
    if (looksLikeRepeatedJobCards(text)) return "listing_contamination";
  }
  if (text.length < minChars) return "too_short";
  const sectionSignals = [
    /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
    /requirement|qualification|skills?|experience|person specification/i,
    /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time/i,
    /about (?:the )?(?:role|job|company)|role overview|job description|overview/i,
    /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i
  ].filter((pattern) => pattern.test(text)).length;
  if (!isManual && sectionSignals < 2 && !readableCurrentJobText && !strongPublicGuestDirectBody) return "weak_job_signals";
  if ((isManual || isSelectedSection) && sectionSignals < 1) return "weak_job_signals";
  return "";
}

function invalidLinkedInCurrentJobPayloadReason(text = "", job = {}) {
  const scanInputMode = deriveScanInputMode(job).mode;
  if (scanInputMode !== "unknown" && scanInputMode !== "auto_current_job") return "";
  if (!isLinkedInCurrentJobScan(job)) return "";
  const analysis = linkedInPromoOrRecommendedContentAnalysis(text, job);
  if (analysis.contaminated) return "company_promo_or_recommended_content";
  const selectedExtractionPath = Shared.cleanText(job.selectedExtractionPath || job.selected_extraction_path || "").toLowerCase();
  const activePanelExplicitlyMissing = job.activePanelFound === false || job.active_panel_found === false || job.activeColumnFound === false || job.active_column_found === false;
  if (activePanelExplicitlyMissing) return "linkedin_active_panel_missing";
  if (/^LINKEDIN_(?:OPEN_DIRECT_JOB_(?:REQUIRED|OPTIONAL)|JOB_DESCRIPTION_UNAVAILABLE)$/i.test(job.actionRequiredCode || "") || job.directJobOpenRequired === true) return "linkedin_job_description_unavailable";
  if (selectedExtractionPath === "safe_legacy_fallback" || job.fallbackExtractorUsed === true || job.broadDomFallbackUsed === true || job.broad_dom_fallback_used === true) return "legacy_fallback_disabled";
  if (!isAcceptedLinkedInAboutJobPath(selectedExtractionPath)) return "linkedin_about_job_anchor_missing";
  const strongActiveDetailBody = isStrongLinkedInActiveDetailBody({
    ...job,
    text,
    selectedExtractionPath,
    sourceUrl: job.sourceUrl || job.source_url,
    directJobUrl: job.directJobUrl || job.direct_job_url,
    routeType: job.routeType || job.route_type,
    activeContainerType: job.activeContainerType || job.active_container_type,
    activePanelFound: job.activePanelFound ?? job.active_panel_found,
    activeColumnFound: job.activeColumnFound ?? job.active_column_found,
    roleSpecSignalScore: job.roleSpecSignalScore || job.role_spec_signal_score
  }, text);
  const strongPublicGuestDirectBody = isStrongLinkedInPublicGuestDirectBody({
    ...job,
    text,
    selectedExtractionPath,
    sourceUrl: job.sourceUrl || job.source_url,
    directJobUrl: job.directJobUrl || job.direct_job_url,
    routeType: job.routeType || job.route_type,
    currentJobIdFromUrl: job.currentJobIdFromUrl || job.current_job_id_from_url,
    isDirectJobView: job.isDirectJobView ?? job.is_direct_job_view,
    isCollectionOrSearchRoute: job.isCollectionOrSearchRoute ?? job.is_collection_or_search_route,
    activeContainerType: job.activeContainerType || job.active_container_type,
    activePanelFound: job.activePanelFound ?? job.active_panel_found,
    activeColumnFound: job.activeColumnFound ?? job.active_column_found,
    publicGuestDirectJobEvidence: job.publicGuestDirectJobEvidence === true || job.public_guest_direct_job_evidence === true,
    roleSpecSignalScore: job.roleSpecSignalScore || job.role_spec_signal_score
  }, text);
  if (job.aboutTheJobFound !== true && job.about_the_job_found !== true && !strongActiveDetailBody && !strongPublicGuestDirectBody) return "linkedin_about_job_anchor_missing";
  if (selectedExtractionPath === "linkedin_about_anchor_bounded" && !/bounded_from_anchor/i.test(job.activeContainerType || job.active_container_type || "")) return "linkedin_unbounded_anchor_extraction";
  const genericValidationShouldClassify =
    placeholderJobTextPattern().test(text) ||
    linkedInListContaminationPattern().test(text) ||
    looksLikeRepeatedJobCards(text) ||
    Shared.cleanText(text).length < 500;
  const readableSingleJobText = looksLikeReadableCurrentJobScanText(text, job);
  const title = Shared.cleanText(job.title || job.jobTitle || job.job_title || "");
  const company = Shared.cleanText(job.company || job.companyName || job.company_name || "");
  const roleSpecSignalScore = Number(job.roleSpecSignalScore || job.role_spec_signal_score || linkedInRoleSpecSignalScore(text));
  const employerOverviewScore = Number(job.employerOverviewScore || job.employer_overview_score || analysis.score || 0);
  const titleMissing = !title || /^unknown role$/i.test(title);
  const companyMissing = !company || /^unknown company$/i.test(company);
  const strongDirectAnchorBody = isStrongLinkedInDirectAnchorBody({
    text,
    selectedExtractionPath,
    routeType: job.routeType || job.route_type,
    isDirectJobView: job.isDirectJobView || job.is_direct_job_view,
    sourceUrl: job.sourceUrl || job.source_url,
    directJobUrl: job.directJobUrl || job.direct_job_url,
    currentJobIdFromUrl: job.currentJobIdFromUrl || job.current_job_id_from_url,
    activeContainerType: job.activeContainerType || job.active_container_type,
    aboutTheJobFound: job.aboutTheJobFound === true || job.about_the_job_found === true,
    roleSpecSignalScore
  });
  if ((titleMissing || companyMissing) && !strongDirectAnchorBody && !strongActiveDetailBody && !strongPublicGuestDirectBody) {
    return "missing_active_job_identity";
  }
  if (employerOverviewScore >= 4 && roleSpecSignalScore < 4) {
    return "company_promo_or_recommended_content";
  }
  if (!genericValidationShouldClassify && titleMissing && companyMissing && roleSpecSignalScore < 4) {
    return "weak_job_signals";
  }
  if (!genericValidationShouldClassify && !readableSingleJobText && titleMissing && companyMissing) {
    return "missing_active_job_identity";
  }
  return "";
}

function isAcceptedLinkedInAboutJobPath(path = "") {
  return LINKEDIN_ABOUT_JOB_SELECTED_PATHS.has(Shared.cleanText(path || "").toLowerCase());
}

function isStrongLinkedInActiveDetailBody(input = {}, textValue = "") {
  const text = Shared.cleanText(textValue || input.text || "");
  const selectedPath = Shared.cleanText(input.selectedExtractionPath || input.selected_extraction_path || "").toLowerCase();
  const activeContainerType = Shared.cleanText(input.activeContainerType || input.active_container_type || "").toLowerCase();
  const routeType = Shared.cleanText(input.routeType || input.route_type || "").toLowerCase();
  const roleSpecSignalScore = Number(input.roleSpecSignalScore || input.role_spec_signal_score || linkedInRoleSpecSignalScore(text));
  const sourceUrl = Shared.cleanText(`${input.sourceUrl || input.source_url || ""} ${input.directJobUrl || input.direct_job_url || ""}`);
  const supportedRoute = /^(?:jobs-view|direct_job)$/.test(routeType) ||
    /^jobs-(?:collections|search|other)/i.test(routeType) ||
    input.isDirectJobView === true ||
    input.is_direct_job_view === true ||
    input.isCollectionOrSearchRoute === true ||
    input.is_collection_or_search_route === true ||
    /\/jobs\/(?:view|collections|search)\b/i.test(sourceUrl);
  return selectedPath === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH &&
    supportedRoute &&
    /(?:direct_job_main_container|collection_right_detail_column)/i.test(activeContainerType) &&
    input.activePanelFound !== false &&
    input.active_panel_found !== false &&
    input.activeColumnFound !== false &&
    input.active_column_found !== false &&
    text.length >= 500 &&
    roleSpecSignalScore >= 5 &&
    looksLikeReadableCurrentJobScanText(text, input);
}

function isStrongLinkedInPublicGuestDirectBody(input = {}, textValue = "") {
  const text = Shared.cleanText(textValue || input.text || "");
  const selectedPath = Shared.cleanText(input.selectedExtractionPath || input.selected_extraction_path || "").toLowerCase();
  const activeContainerType = Shared.cleanText(input.activeContainerType || input.active_container_type || "").toLowerCase();
  const routeType = Shared.cleanText(input.routeType || input.route_type || "").toLowerCase();
  const title = Shared.cleanText(input.title || input.jobTitle || input.job_title || "");
  const company = Shared.cleanText(input.company || input.companyName || input.company_name || "");
  const jobId = Shared.cleanText(input.currentJobIdFromUrl || input.current_job_id_from_url || "");
  const sourceUrl = Shared.cleanText(`${input.sourceUrl || input.source_url || ""} ${input.directJobUrl || input.direct_job_url || ""}`);
  const urlJobId = sourceUrl.match(/\/jobs\/view\/(\d+)/i)?.[1] || "";
  const roleSpecSignalScore = Number(input.roleSpecSignalScore || input.role_spec_signal_score || linkedInRoleSpecSignalScore(text));
  return selectedPath === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH &&
    input.publicGuestDirectJobEvidence === true &&
    /^(?:jobs-view|direct_job)$/.test(routeType) &&
    (input.isDirectJobView === true || input.is_direct_job_view === true) &&
    input.isCollectionOrSearchRoute !== true &&
    input.is_collection_or_search_route !== true &&
    activeContainerType === "direct_job_main_container" &&
    input.activePanelFound !== false &&
    input.active_panel_found !== false &&
    input.activeColumnFound !== false &&
    input.active_column_found !== false &&
    Boolean(jobId || urlJobId) &&
    (!jobId || !urlJobId || jobId === urlJobId) &&
    Boolean(title && !/^unknown role$/i.test(title)) &&
    Boolean(company && !/^unknown company$/i.test(company)) &&
    text.length >= LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS &&
    looksLikeReadableCurrentJobScanText(text, input);
}

function isStrongLinkedInDirectAnchorBody(input = {}) {
  const text = Shared.cleanText(input.text || "");
  const sourceUrl = Shared.cleanText(`${input.sourceUrl || ""} ${input.directJobUrl || ""}`);
  const routeType = Shared.cleanText(input.routeType || "").toLowerCase();
  const selectedPath = Shared.cleanText(input.selectedExtractionPath || "").toLowerCase();
  const activeContainerType = Shared.cleanText(input.activeContainerType || "").toLowerCase();
  const roleSpecSignalScore = Number(input.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
  const hasDirectJobId = Boolean(Shared.cleanText(input.currentJobIdFromUrl || "") || /\/jobs\/view\/\d+/i.test(sourceUrl));
  const isLinkedInJobRoute = /^(?:jobs-view|direct_job)$/.test(routeType) ||
    /^jobs-(?:collections|search|other)/i.test(routeType) ||
    input.isDirectJobView === true ||
    /\/jobs\/(?:view|collections|search)\b/i.test(sourceUrl);
  const selectedAnchorPath = selectedPath === "linkedin_about_anchor_bounded" || selectedPath === "linkedin_about_anchor_first";
  const boundedAnchorContainer = /(?:bounded_from_anchor|direct_job_main_container|collection_right_detail_column)/i.test(activeContainerType);
  return isLinkedInJobRoute &&
    hasDirectJobId &&
    selectedAnchorPath &&
    input.aboutTheJobFound === true &&
    boundedAnchorContainer &&
    text.length >= 500 &&
    roleSpecSignalScore >= 5;
}

function isLinkedInCurrentJobScan(job = {}) {
  const sourceMode = String(job.sourceMode || job.source_mode || "").toLowerCase();
  if (sourceMode !== "user_initiated_expanded_current_job_scan") return false;
  const sourceUrl = Shared.cleanText(job.sourceUrl || job.source_url || job.applicationUrl || "");
  const sourceDomain = Shared.cleanText(job.sourceDomain || job.source_domain || "");
  return /linkedin\.com/i.test(`${sourceUrl} ${sourceDomain}`);
}

function linkedInPromoOrRecommendedContentAnalysis(text = "", job = {}) {
  const cleanValue = Shared.cleanText(text);
  const firstText = cleanValue.slice(0, 600);
  const openingText = firstText.slice(0, 360);
  const title = Shared.cleanText(job.title || job.jobTitle || job.job_title || "");
  const company = Shared.cleanText(job.company || job.companyName || job.company_name || "");
  const titleMissing = !title || /^unknown role$/i.test(title);
  const companyMissing = !company || /^unknown company$/i.test(company);
  const weakIdentity = titleMissing || companyMissing;
  const reasons = [];
  let score = 0;

  if (!cleanValue || !isLinkedInCurrentJobScan(job)) return { contaminated: false, score: 0, reasons };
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
  const roleSignals = linkedInRoleSpecSignalCount(cleanValue);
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
  if (/\b(?:recommended jobs|similar jobs|people also viewed|jobs you may be interested in|top job picks for you)\b/i.test(cleanValue)) {
    score += 5;
    reasons.push("recommended-or-similar-jobs-marker");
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
  if (roleSignals >= 3) score = Math.max(0, score - 2);
  return {
    contaminated: score >= 5,
    score,
    reasons: [...new Set(reasons)]
  };
}

function linkedInRoleSpecSignalCount(text = "") {
  return linkedInRoleSpecSignalDetails(text).length;
}

function linkedInRoleSpecSignalScore(text = "") {
  return linkedInRoleSpecSignalDetails(text).reduce((sum, signal) => sum + signal.weight, 0);
}

function linkedInRoleSpecSignalDetails(text = "") {
  return [
    { weight: 1.5, pattern: /\babout the job\b|\babout the role\b|\brole overview\b|\bjob description\b/i },
    { weight: 2, pattern: /\bresponsibilit|key responsibilities|\bwhat you(?:'|\u2019)?ll do\b|\bwhat you will do\b|\bduties\b|\bday[- ]to[- ]day\b/i },
    { weight: 2, pattern: /\brequirements?|essential criteria\b|\bqualifications?\b|\bminimum qualifications?\b|\bpreferred qualifications?\b/i },
    { weight: 1.5, pattern: /\bskills?\b|\bexperience\b|\bcandidate profile\b|\bmust have\b|\bnice to have\b/i },
    { weight: 1, pattern: /\bemployment type\b|\bseniority level\b|\bjob function\b|\bcontract type\b|\bcontract\b|\bfull-time\b|\bpart-time\b/i },
    { weight: 1, pattern: /\bsalary\b|\bcompensation\b|\bbenefits?\b|\blocation\b|\bremote\b|\bhybrid\b|\bon-site\b|\bonsite\b/i },
    { weight: 1, pattern: /\bapplication process\b|\bapply\b|\bdeadline\b|\bclosing date\b/i },
    { weight: 1.5, pattern: /\byou will\b|\bwe are looking\b|\bthe successful candidate\b|\bworking hours\b|\bstart date\b/i },
    { weight: 1, pattern: /\btools?\b|\btechnolog(?:y|ies)\b|\bprocess(?:es)?\b|\bsystems?\b|\bsoftware\b|\breporting to\b|\bteam\b|\bfunction\b/i },
    { weight: 0.5, pattern: /\bindustries\b/i }
  ].filter((signal) => signal.pattern.test(text));
}

function looksLikeReadableCurrentJobScanText(text = "", job = {}) {
  const sourceMode = String(job.sourceMode || job.source_mode || "").toLowerCase();
  const extractionMethod = String(job.extractionMethod || job.extraction_method || "").toLowerCase();
  const scanQuality = String(job.scanQuality || job.scan_quality || "").toLowerCase();
  if (sourceMode !== "user_initiated_expanded_current_job_scan") return false;
  if (extractionMethod !== "user_initiated_expanded_dom") return false;
  if (scanQuality === "manual_paste") return false;
  const cleanValue = Shared.cleanText(text);
  if (cleanValue.length < MIN_SCAN_JOB_TEXT_CHARS) return false;
  const lines = cleanValue
    .split(/\n+/)
    .map(Shared.cleanText)
    .filter(Boolean);
  const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
  const longLineCount = lines.filter((line) => line.length >= 80).length;
  const titleLikeLines = lines.filter((line) =>
    line.length >= 10 &&
    line.length <= 110 &&
    /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice/i.test(line) &&
    !/responsibilit|requirement|qualification|benefit|about the role|about the job|role overview|job description/i.test(line)
  ).length;
  const shortLineRatio = lines.filter((line) => line.length <= 120).length / Math.max(1, lines.length);
  if (titleLikeLines >= 6 && shortLineRatio > 0.72 && longLineCount < 2) return false;
  if (looksLikeRecommendationsFeedWithoutActiveDetail(cleanValue, { titleLikeLines, longLineCount })) return false;
  const currentJobSignals = [
    /about (?:the )?(?:role|job|team|company)|role overview|job description|overview/i,
    /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i,
    /connects?|deliver(?:s|ing)?|manage(?:s|d|ing)?|support(?:s|ed|ing)?|coordinate(?:s|d|ing)?|communicat(?:e|es|ed|ing|ion)|research/i,
    /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time|permanent|contract/i,
    /apply|application|deadline|closing date/i
  ].filter((pattern) => pattern.test(cleanValue)).length;
  return currentJobSignals >= 1 && (sentenceCount >= 2 || longLineCount >= 1 || cleanValue.length >= 220);
}

function looksLikeRecommendationsFeedWithoutActiveDetail(text = "", stats = {}) {
  const cleanValue = Shared.cleanText(text);
  if (!cleanValue) return false;
  const titleLikeLines = Number(stats.titleLikeLines || 0);
  const longLineCount = Number(stats.longLineCount || 0);
  const recommendationMarkers = [
    /top job picks for you/i,
    /recommended jobs/i,
    /similar jobs/i,
    /people also viewed/i,
    /jobs you may be interested in/i,
    /based on your profile/i,
    /\b\d{2,}\s+results\b/i
  ].filter((pattern) => pattern.test(cleanValue)).length;
  return recommendationMarkers >= 1 && titleLikeLines >= 4 && longLineCount < 2;
}

function placeholderJobTextPattern() {
  return /\b(?:job posting details were not visible|job details were not visible|no job description found|unable to detect job description|couldn(?:'|\u2019)?t detect (?:the )?job description|open the full job description|open the active job posting text|rolesift could not|paste the job description manually|scan opened job description|decision aid, not a hiring guarantee)\b/i;
}

function linkedInListContaminationPattern() {
  return /\b(?:top job picks for you|based on your profile|jobs based on your profile|viewed\s*[·.]?\s*promoted|actively reviewing applicants|company alumni work here|recommended jobs|similar jobs|people also viewed|jobs you may be interested in|\d{2,}\s+results)\b/i;
}

function looksLikeRepeatedJobCards(text = "") {
  const cleanValue = Shared.cleanText(text);
  const applyCount = (cleanValue.match(/\b(?:Apply|Easy Apply)\b/gi) || []).length;
  const viewedPromotedCount = (cleanValue.match(/\b(?:Viewed|Promoted)\b/gi) || []).length;
  const titleLikeCount = cleanValue.split(/\n+/).filter((line) =>
    line.length >= 8 &&
    line.length <= 120 &&
    /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|representative|sales|client service/i.test(line)
  ).length;
  return (applyCount >= 5 || viewedPromotedCount >= 5) && titleLikeCount >= 4;
}

function looksLikeManualPasteListingText(text = "") {
  const cleanValue = Shared.cleanText(text);
  if (!cleanValue) return false;
  const recommendationMarkers = [
    /\btop job picks for you\b/i,
    /\brecommended jobs\b/i,
    /\bsimilar jobs\b/i,
    /\bpeople also viewed\b/i,
    /\bjobs you may be interested in\b/i,
    /\b\d{2,}\s+results\b/i
  ].filter((pattern) => pattern.test(cleanValue)).length;
  const applyCount = (cleanValue.match(/\b(?:Apply|Easy Apply)\b/gi) || []).length;
  const viewedPromotedCount = (cleanValue.match(/\b(?:Viewed|Promoted)\b/gi) || []).length;
  const titleLikeCount = cleanValue.split(/\n+/).filter((line) =>
    line.length >= 8 &&
    line.length <= 120 &&
    /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|representative|sales|client service/i.test(line)
  ).length;
  return (recommendationMarkers >= 1 && titleLikeCount >= 3) ||
    ((applyCount >= 5 || viewedPromotedCount >= 5) && titleLikeCount >= 4);
}

function looksLikeManualEmployerOverviewOnly(text = "") {
  const cleanValue = Shared.cleanText(text);
  const openingText = cleanValue.slice(0, 700);
  if (!openingText) return false;
  const employerSignals = [
    /\bwhy choose\b/i,
    /\boverview\b.{0,120}\b(?:purpose|values|culture|history|collaborative approach)\b/i,
    /\b(?:our purpose|our people|our culture|shared values|company overview|about us|life at|working at|welcoming workplace|inclusive culture|world-class)\b/i
  ].filter((pattern) => pattern.test(openingText)).length;
  return employerSignals >= 1 && linkedInRoleSpecSignalScore(cleanValue) < 4;
}

function manualPasteJobSignals(text = "") {
  const cleanValue = Shared.cleanText(text);
  return [
    ["responsibilities", /responsibilit|what you(?:'|\u2019)?ll do|what you will do|duties/i],
    ["requirements", /requirement|qualification|skills?|experience|person specification/i],
    ["employment_details", /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time/i],
    ["role_context", /about (?:the )?(?:role|job|company)|role overview|job description|overview/i],
    ["stakeholders", /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i]
  ].filter(([, pattern]) => pattern.test(cleanValue)).map(([label]) => label);
}

function manualPasteRejectedReasonsForText(text = "", job = {}) {
  const reasons = [];
  if (deriveScanInputMode(job).mode !== "manual_paste") return reasons;
  const cleanValue = Shared.cleanText(text);
  if (placeholderJobTextPattern().test(cleanValue)) reasons.push("placeholder_text");
  if (looksLikeManualPasteListingText(cleanValue)) reasons.push("multiple_jobs_or_listing_text");
  if (looksLikeManualEmployerOverviewOnly(cleanValue)) reasons.push("company_promo_or_weak_job_text");
  if (cleanValue.length < MIN_SCAN_JOB_TEXT_CHARS) reasons.push("too_short");
  if (manualPasteJobSignals(cleanValue).length < 1) reasons.push("weak_job_signals");
  return [...new Set(reasons)];
}

function deriveScanInputMode(job = {}) {
  const explicit = normalizeScanInputMode(job.scanInputMode || job.scan_input_mode || job.jobMetadata?.scanInputMode || job.jobMetadata?.scan_input_mode || "");
  if (explicit !== "unknown") return { mode: explicit, source: "explicit" };
  const sourceMode = String(job.sourceMode || job.source_mode || job.jobMetadata?.sourceMode || "").toLowerCase();
  const extractionMethod = Shared.cleanText(job.extractionMethod || job.extraction_method || job.jobMetadata?.extractionMethod || "").toLowerCase();
  const extractorId = Shared.cleanText(job.extractorId || job.extractor_id || job.jobMetadata?.extractorId || "").toLowerCase().replace(/-/g, "_");
  const provider = Shared.cleanText(job.provider || job.sourceProvider || "").toLowerCase().replace(/-/g, "_");
  const selectedPath = Shared.cleanText(job.selectedExtractionPath || job.selected_extraction_path || job.jobMetadata?.selectedExtractionPath || "").toLowerCase();
  if (provider === "manual_paste" || extractionMethod === "manual_paste" || extractorId === "manual_paste" || sourceMode === "manual_paste") return { mode: "manual_paste", source: provider === "manual_paste" ? "provider" : extractionMethod === "manual_paste" ? "extractionMethod" : extractorId === "manual_paste" ? "extractorId" : "sourceMode" };
  if (/user_selected|selected_section|selection/.test(`${selectedPath} ${extractorId} ${provider}`)) return { mode: "user_selected_section", source: "selection_metadata" };
  if (/structured|json_ld|jobposting|known_ats/.test(`${selectedPath} ${extractorId} ${provider}`) || extractionMethod === "approved_direct_source") return { mode: "structured_job_data", source: "structured_metadata" };
  if (sourceMode === "user_initiated_expanded_current_job_scan" || extractionMethod === "user_initiated_expanded_dom") return { mode: "auto_current_job", source: "sourceMode" };
  return { mode: "unknown", source: "default" };
}

function normalizeScanInputMode(value = "") {
  const cleanValue = Shared.cleanText(value).toLowerCase().replace(/-/g, "_");
  return ["auto_current_job", "manual_paste", "user_selected_section", "structured_job_data"].includes(cleanValue)
    ? cleanValue
    : "unknown";
}

function routeClassificationForUrl(url = "") {
  const value = Shared.cleanText(url);
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (/linkedin\.com$/i.test(parsed.hostname) || /\.linkedin\.com$/i.test(parsed.hostname)) {
      if (/\/jobs\/collections\/recommended/i.test(parsed.pathname)) return "linkedin_jobs_collections_recommended";
      if (/\/jobs\/search/i.test(parsed.pathname)) return "linkedin_jobs_search";
      if (/\/jobs\/view/i.test(parsed.pathname)) return "linkedin_jobs_view";
      return "linkedin";
    }
    return parsed.hostname || "";
  } catch {
    return "";
  }
}

function routeGuardSkippedReason(scanInputMode = "") {
  if (scanInputMode === "manual_paste") return "manual_paste_text_validation";
  if (scanInputMode === "user_selected_section") return "user_selected_section_uses_bounded_text_validation";
  if (scanInputMode === "structured_job_data") return "structured_job_data_uses_structured_validation";
  return "not_auto_current_job";
}

function safeTimingObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function createScanRequestId() {
  return sanitizeTimingRequestId(`scan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);
}

function sanitizeTimingRequestId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
}

function normalizeScanType(scanType) {
  const cleanType = String(scanType || "full").toLowerCase();
  if (cleanType === "full_cv") return "full";
  if (["quick", "full", "deep"].includes(cleanType)) return cleanType;
  return "full";
}

function analysisFailureResponse(error, credits, cost) {
  const details = error.details || {};
  if (error.code === "SCAN_LIMIT_REACHED" || details.error === "SCAN_LIMIT_REACHED") {
    return {
      ok: false,
      code: "SCAN_LIMIT_REACHED",
      error: error.message || "Scan limit reached. Upgrade to continue.",
      credits,
      cost,
      currentPlan: details.currentPlan || "free",
      creditsUsed: details.creditsUsed ?? details.scansUsed ?? 0,
      creditsAllowed: details.creditsAllowed ?? details.scansAllowed ?? 0,
      creditsRemaining: details.creditsRemaining ?? details.scansRemaining ?? 0,
      scanCreditCost: details.scanCreditCost ?? cost,
      scansUsed: details.scansUsed || 0,
      scansAllowed: details.scansAllowed ?? 0,
      scansRemaining: details.scansRemaining ?? 0,
      upgradeUrl: details.upgradeUrl || "/site/pricing.html"
    };
  }
  if (error.code === "RATE_LIMITED" || details.error === "RATE_LIMITED") {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: details.message || error.message || "Too many scan attempts. Please wait before trying again.",
      retryAfterSeconds: details.retryAfterSeconds || 60,
      credits,
      cost
    };
  }
  if (error.code === "RATE_LIMIT_UNAVAILABLE" || details.error === "RATE_LIMIT_UNAVAILABLE") {
    return {
      ok: false,
      code: "RATE_LIMIT_UNAVAILABLE",
      error: details.message || error.message || "Scan protection is temporarily unavailable. Please try again shortly.",
      credits,
      cost
    };
  }
  if (error.code === "NO_JOB_TEXT" || details.error === "NO_JOB_TEXT") {
    return {
      ok: false,
      code: "NO_JOB_TEXT",
      error: jobTextReadFailureMessage(),
      helpText: "Try pasting the job description manually.",
      credits,
      cost
    };
  }
  if (error.code === "PROFILE_SETUP_REQUIRED" || details.error === "PROFILE_SETUP_REQUIRED") {
    return {
      ok: false,
      code: "PROFILE_SETUP_REQUIRED",
      error: details.message || error.message || "Complete your RoleSift profile before scanning jobs.",
      helpText: "RoleSift needs your preferences before it can judge whether a job is worth your time.",
      setupUrl: details.setupUrl || "/site/setup.html",
      profileComplete: false,
      setupRequired: true,
      profileMissingFields: Array.isArray(details.profileMissingFields) ? details.profileMissingFields : [],
      credits,
      cost: 0
    };
  }
  if (["EMAIL_CONFIRMATION_REQUIRED", "SCAN_TYPE_NOT_ALLOWED", "DEEP_SCAN_LIMIT_REACHED", "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED", "PRO_DEEP_LIMIT_REACHED"].includes(error.code) ||
      ["EMAIL_CONFIRMATION_REQUIRED", "SCAN_TYPE_NOT_ALLOWED", "DEEP_SCAN_LIMIT_REACHED", "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED", "PRO_DEEP_LIMIT_REACHED"].includes(details.error)) {
    return {
      ok: false,
      code: details.error || error.code,
      error: details.message || error.message || "This scan is not available on your current account.",
      credits,
      cost,
      currentPlan: details.currentPlan || "free",
      emailConfirmed: details.emailConfirmed,
      allowedScanTypes: details.allowedScanTypes || [],
      deepScansUsed: details.deepScansUsed ?? 0,
      deepScansAllowed: details.deepScansAllowed ?? null,
      deepScansRemaining: details.deepScansRemaining ?? null,
      upgradeUrl: details.upgradeUrl || "/site/pricing.html"
    };
  }
  return {
    ok: false,
    code: error.code || "ANALYSIS_API_FAILED",
    error: error.message || "Analysis failed.",
    requestId: details.request_id || details.correlation_id || "",
    correlationId: details.correlation_id || details.request_id || "",
    settlementState: details.settlement_state || "not_started",
    reconciliationRequired: Boolean(details.reconciliation_required),
    errorCategory: details.error_category || details.category || "",
    providerStatus: details.providerStatus || null,
    providerErrorType: details.providerErrorType || "",
    helpText: details.help_text || (details.settlement_state === "refunded"
      ? "Your reserved scan credits were restored. Check that the job description is complete, then try again."
      : analysisHelpText(error.code || details.error, details.error_category || details.category)),
    loggedOut: error.statusCode === 401,
    credits,
    cost
  };
}

function analysisHelpText(code = "", category = "") {
  const cleanCode = String(code || "");
  const cleanCategory = String(category || "");
  if (cleanCode === "SCAN_TRANSPORT_FAILED" || cleanCode === "BACKEND_UNAVAILABLE") return "No scan was started. Check your connection or Extension Settings, then try again.";
  if (cleanCode === "PROFILE_SETUP_REQUIRED") return "Open RoleSift setup, save your structured job-fit profile, then refresh the extension.";
  if (cleanCode === "PROFILE_REQUIRED" || cleanCategory === "profile_required") return "Open RoleSift setup, save your structured job-fit profile, then run Profile Match again.";
  if (cleanCode === "SCAN_STATUS_PENDING" || cleanCode === "SCAN_REPAIR_PENDING" || cleanCode === "SCAN_ALREADY_IN_PROGRESS") return "Retry this scan shortly. RoleSift will use the same request identity to retrieve the saved result without another charge.";
  if (cleanCode === "SCAN_RESULT_UNAVAILABLE") return "Checking this status used 0 additional credits. Start a new scan to analyse the job again at the displayed credit cost.";
  if (cleanCategory === "payload_too_large") return "Try Quick Check, select the job description text, or paste the main job description.";
  if (cleanCategory === "timeout") return "Try Quick Check or paste the main job description.";
  if (cleanCategory === "rate_limit") return "This is temporary. Wait a moment and try again.";
  if (cleanCategory === "authentication/config" || cleanCategory === "model_unavailable") return "This is a RoleSift backend configuration issue, not your login or profile.";
  if (cleanCategory === "invalid_request") return "Refresh the page or scan selected job text instead of the full page.";
  if (cleanCategory === "safety_rejection") return "Try selecting only the job advert text and avoid unrelated page content.";
  return "";
}

async function getProfile() {
  const rawProfile = await getStoredValue(STORAGE_KEYS.profile, {});
  const profile = sanitizeProfileForSave(rawProfile);
  if (shouldMigrateBackendToProduction(rawProfile, profile)) {
    const migratedProfile = {
      ...profile,
      backendUrl: Shared.PRODUCTION_APP_URL,
      backendUrlMode: "production"
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.profile]: migratedProfile });
    return migratedProfile;
  }
  return profile;
}

async function adoptBackendUrlFromSite(backendUrl) {
  const nextBackendUrl = normalizeBackendUrlForBuild(backendUrl);
  if (!nextBackendUrl) return getProfile();

  const profile = await getProfile();
  if (!shouldAdoptBackendUrl(profile.backendUrl, nextBackendUrl)) return profile;

  const nextProfile = {
    ...profile,
    backendUrl: nextBackendUrl,
    backendUrlMode: backendUrlModeFor(nextBackendUrl)
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
  return nextProfile;
}

async function syncProfileContextFromSite(profileContext, backendUrl) {
  const profile = await adoptBackendUrlFromSite(backendUrl);
  const hasJobFitProfile = Boolean(profileContext.jobFitProfile && typeof profileContext.jobFitProfile === "object");
  const shouldClearCvText = Boolean(profileContext.clearCvText);
  if (!hasJobFitProfile && !shouldClearCvText) return profile;
  const nextProfile = {
    ...profile,
    ...(hasJobFitProfile
      ? {
        jobFitProfile: profileContext.jobFitProfile,
        jobFitProfileSyncedFromSiteAt: profileContext.jobFitProfileUpdatedAt || new Date().toISOString(),
        cvText: ""
      }
      : {
        cvText: "",
        cvSyncedFromSiteAt: ""
      })
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
  return nextProfile;
}

function shouldAdoptBackendUrl(currentUrl, nextUrl) {
  const current = String(currentUrl || "").replace(/\/$/, "");
  if (!current) return true;
  try {
    if (new URL(current).hostname.endsWith(".example")) return true;
  } catch {
    return true;
  }
  if (current === Shared.PRODUCTION_APP_URL) return true;
  if (isLegacyProductionOrigin(current)) return true;
  if (isLocalOrigin(current) && !isLocalOrigin(nextUrl)) return true;
  if (isLocalOrigin(current) && isLocalOrigin(nextUrl)) return true;
  return false;
}

function isLocalOrigin(url) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(url || ""));
}

async function migrateStoredBackendUrl() {
  const rawProfile = await getStoredValue(STORAGE_KEYS.profile, {});
  const profile = sanitizeProfileForSave(rawProfile);
  if (!shouldMigrateBackendToProduction(rawProfile, profile)) return;
  await chrome.storage.local.set({
    [STORAGE_KEYS.profile]: {
      ...profile,
      backendUrl: Shared.PRODUCTION_APP_URL,
      backendUrlMode: "production"
    }
  });
}

function shouldMigrateBackendToProduction(rawProfile, profile) {
  if (!extensionAllowsDeveloperBackendControls() && cleanBackendUrl(profile.backendUrl) !== Shared.PRODUCTION_APP_URL) return true;
  if (isLegacyProductionOrigin(profile.backendUrl)) return true;
  if (isLocalOrigin(profile.backendUrl) && !extensionAllowsLocalBackend()) return true;
  const mode = String(rawProfile?.backendUrlMode || "").toLowerCase();
  if (["local", "custom"].includes(mode)) return false;
  return isLocalOrigin(profile.backendUrl);
}

function extensionAllowsLocalBackend() {
  return extensionAllowsDeveloperBackendControls();
}

function extensionAllowsDeveloperBackendControls() {
  try {
    const manifest = chrome.runtime.getManifest();
    return Boolean(Shared.extensionAllowsDeveloperBackendControls?.(manifest));
  } catch {
    return false;
  }
}

function isLegacyProductionOrigin(url) {
  const cleanUrl = cleanBackendUrl(url);
  return (Shared.LEGACY_PRODUCTION_APP_URLS || [])
    .map(cleanBackendUrl)
    .includes(cleanUrl);
}

function backendUrlModeFor(backendUrl, requestedMode = "") {
  if (!extensionAllowsDeveloperBackendControls()) return "production";
  const cleanRequestedMode = String(requestedMode || "").toLowerCase();
  if (["production", "local", "custom"].includes(cleanRequestedMode)) return cleanRequestedMode;
  if (cleanBackendUrl(backendUrl) === Shared.PRODUCTION_APP_URL) return "production";
  if (isLocalOrigin(backendUrl)) return "local";
  return "custom";
}

function cleanBackendUrl(url) {
  return String(url || "").trim().replace(/\/$/, "");
}

function normalizeBackendUrlForBuild(url) {
  if (!extensionAllowsDeveloperBackendControls()) return Shared.PRODUCTION_APP_URL;
  return cleanBackendUrl(url || Shared.PRODUCTION_APP_URL);
}

async function getCredits() {
  const storedCredits = await getStoredValue(STORAGE_KEYS.credits, {});
  const rawCredits = { ...Shared.DEFAULT_CREDITS, ...storedCredits };
  const plan = normalizeStoredCreditsPlan(rawCredits, storedCredits);
  const credits = {
    ...rawCredits,
    planSchemaVersion: 2,
    plan,
    remaining: Math.min(Number(rawCredits.remaining || 0), Shared.PLAN_LIMITS[plan])
  };
  if (storedCredits?.plan !== plan || Number(storedCredits?.planSchemaVersion || 0) < 2) {
    await chrome.storage.local.set({ [STORAGE_KEYS.credits]: credits });
  }
  return maybeResetWeeklyCredits(credits);
}

function normalizeStoredCreditsPlan(rawCredits, storedCredits = {}) {
  const cleanPlan = String(rawCredits?.plan || "free").trim().toLowerCase();
  if (cleanPlan === "sprint") return "pro";
  if (cleanPlan === "pro" && Number(storedCredits?.planSchemaVersion || 0) < 2) return "plus";
  if (Shared.normalizePlanKey) return Shared.normalizePlanKey(cleanPlan);
  return Object.prototype.hasOwnProperty.call(Shared.PLAN_LIMITS, cleanPlan) ? cleanPlan : "free";
}

async function getStoredValue(key, fallback) {
  const legacyKey = LEGACY_STORAGE_KEYS[key] || "";
  const data = await chrome.storage.local.get(legacyKey ? [key, legacyKey] : key);
  if (data[key]) return data[key];
  if (legacyKey && data[legacyKey]) {
    await chrome.storage.local.set({ [key]: data[legacyKey] });
    await chrome.storage.local.remove(legacyKey);
    return data[legacyKey];
  }
  return fallback;
}

function cachedScanLooksLikeMissingJobDetails(result = {}) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return true;
  const meta = result.roleSiftMeta && typeof result.roleSiftMeta === "object" ? result.roleSiftMeta : {};
  const explicitRepairSignals = [
    meta.cacheRepairReason,
    meta.invalidCacheReason,
    meta.extractionFailureCode,
    meta.serializationFailureCode,
    result.cacheRepairReason,
    result.invalidCacheReason,
    result.extractionFailureCode,
    result.serializationFailureCode
  ].map((value) => Shared.cleanText(value || "")).join(" ");
  if (/\b(?:invalid_cached_result|invalid_cache|extract(?:ion|or)_failure|serialization_failure|missing_job_payload|missing_job_details|placeholder_job_text|legacy_missing_job_details)\b/i.test(explicitRepairSignals)) {
    return true;
  }
  if (meta.cacheRepairRequired === true || meta.invalidCachedResult === true || result.cacheRepairRequired === true || result.invalidCachedResult === true) {
    return true;
  }
  const structured = result.structuredScanAnalysis || result.structured_scan_analysis;
  if (structured && typeof structured === "object" && !Array.isArray(structured)) return false;

  const hasLegacyAnalysisShape = Boolean(
    Shared.cleanText(result.recommendation || result.summary || result.overallFit || result.resultSummary || result.result_summary || "") ||
    cachedArrayHasItems(result.topReasons) ||
    cachedArrayHasItems(result.flags) ||
    cachedArrayHasItems(result.positiveSignals) ||
    cachedArrayHasItems(result.missingInformation) ||
    cachedArrayHasItems(result.tailoringSuggestions) ||
    cachedArrayHasItems(result.howToImproveFit)
  );
  return !hasLegacyAnalysisShape;
}

function cachedArrayHasItems(value) {
  return Array.isArray(value) && value.length > 0;
}

async function maybeResetWeeklyCredits(credits) {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  if (credits.plan === "free") return credits;
  if (Date.now() - credits.lastReset < weekMs) return credits;

  const resetCredits = {
    ...credits,
    remaining: Shared.PLAN_LIMITS[credits.plan] || Shared.PLAN_LIMITS.free,
    lastReset: Date.now()
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.credits]: resetCredits });
  return resetCredits;
}

function sanitizeProfileForSave(profile) {
  const nextProfile = { ...Shared.DEFAULT_PROFILE, ...profile };
  const suppliedMode = Object.prototype.hasOwnProperty.call(profile || {}, "backendUrlMode")
    ? profile.backendUrlMode
    : "";
  nextProfile.cvText = "";
  nextProfile.backendUrl = normalizeBackendUrlForBuild(nextProfile.backendUrl || Shared.DEFAULT_PROFILE.backendUrl || "");
  nextProfile.backendUrlMode = backendUrlModeFor(nextProfile.backendUrl, suppliedMode);
  return nextProfile;
}

function scanAllowanceFromAccountStatus(accountStatus) {
  if (!accountStatus?.ok) return null;
  const allowedCredits = accountStatus.credit_allowance ?? accountStatus.weekly_credit_allowance ?? 0;
  const remainingCredits = accountStatus.credits_remaining ?? 0;
  const deepScansRemaining = accountStatus.deep_scans_remaining_if_applicable;
  return {
    ok: true,
    currentPlan: accountStatus.plan || "free",
    scanQuota: accountStatus.scanQuota || null,
    emailConfirmed: accountStatus.email_confirmed !== false,
    creditsUsed: Math.max(0, Number(allowedCredits) - Number(remainingCredits)),
    creditsAllowed: Number(allowedCredits),
    creditsRemaining: Number(remainingCredits),
    creditWindow: accountStatus.credit_window || (accountStatus.plan === "free" ? "lifetime" : "week"),
    subscriptionStatus: accountStatus.subscription_status || "none",
    profileComplete: accountStatus.profileComplete ?? accountStatus.profile_complete ?? null,
    setupRequired: Boolean(
      accountStatus.setupRequired ||
      accountStatus.setup_required ||
      accountStatus.profileComplete === false ||
      accountStatus.profile_complete === false
    ),
    setupUrl: accountStatus.setupUrl || accountStatus.setup_url || "/site/setup.html",
    profileMissingFields: Array.isArray(accountStatus.profileMissingFields)
      ? accountStatus.profileMissingFields
      : Array.isArray(accountStatus.profile_missing_fields)
        ? accountStatus.profile_missing_fields
        : [],
    betaStatus: accountStatus.beta_status || null,
    betaActive: Boolean(accountStatus.beta_active),
    betaExpired: Boolean(accountStatus.beta_expired),
    acquisitionMode: accountStatus.acquisition_mode || "private_beta",
    acquisitionConfigured: Boolean(accountStatus.acquisition_configured),
    inviteRequired: accountStatus.invite_required !== false,
    paidCheckoutEnabled: Boolean(accountStatus.paid_checkout_enabled),
    privateBetaBlocked: Boolean(accountStatus.private_beta_blocked),
    privateBetaStatus: accountStatus.private_beta_status || null,
    privateBetaMessage: accountStatus.private_beta_message || "",
    betaExpiresAt: accountStatus.beta_expires_at || null,
    betaDaysRemaining: accountStatus.beta_days_remaining ?? null,
    allowedScanTypes: accountStatus.allowed_scan_types || [],
    deepScansUsed: deepScansRemaining === null || deepScansRemaining === undefined ? 0 : Math.max(0, 2 - Number(deepScansRemaining)),
    deepScansAllowed: deepScansRemaining === null || deepScansRemaining === undefined ? null : 2,
    deepScansRemaining: deepScansRemaining ?? null,
    requiresConfirmedEmail: Boolean(accountStatus.requires_confirmed_email),
    scanCreditCosts: accountStatus.scan_costs || Shared.SCAN_COSTS,
    scansUsed: accountStatus.scanQuota?.used ?? Math.max(0, Number(allowedCredits) - Number(remainingCredits)),
    scansAllowed: accountStatus.scanQuota?.limit ?? Number(allowedCredits),
    scansRemaining: accountStatus.scanQuota?.remaining ?? Number(remainingCredits),
    allowed: Number(remainingCredits) > 0
  };
}
