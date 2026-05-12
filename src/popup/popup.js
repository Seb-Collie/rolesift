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
const jobSummary = document.getElementById("jobSummary");
const noJobTitle = noJobPanel?.querySelector("h2");
const noJobBody = noJobPanel?.querySelector("p");
const noJobMicrocopy = noJobPanel?.querySelector(".microcopy");

const DEFAULT_APP_URL = RoleSiftShared.PRODUCTION_APP_URL || "https://rolesift.com";
const NON_JOB_PAGE_MESSAGE = "This page does not look like a single job posting. Open a specific job advert and try again.";
const LISTING_PAGE_MESSAGE = "This looks like a list of jobs rather than one job posting. Open an individual job advert to scan it.";
const WEAK_EXTRACTION_MESSAGE = "We could not extract enough job details from this page. Try opening the full job advert.";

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
let selectedScanType = "full";
let currentTabContext = { detected: false };
let activeTabId = 0;
let activeTabUrl = "";
let activeContextSignature = "";
let refreshTimer = null;
let accountRefreshTimer = null;
let authFlowInProgress = false;

init();

function init() {
  renderLoadingShell();
  bindPopupControls();
  bindPopupRefreshListeners();
  loadInitialState().catch((error) => {
    renderUnavailableState(accountStatusErrorCopy(error?.code || "", error?.message || "Could not load RoleSift status."));
  });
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

  document.getElementById("openPanel").addEventListener("click", () => {
    sendToActiveTab({ type: "OPEN_PANEL" });
  });

  scanButton.addEventListener("click", () => startSelectedScan());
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
    statusEl.textContent = "Refreshing profile status...";
    refreshAccountStatus().then(() => renderPopupState()).catch(() => {
      statusEl.textContent = "Could not refresh profile status. Try again.";
    });
  });

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", () => selectScanType(button.dataset.scan));
  });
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
  renderPopupState();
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
  accountStateEl.textContent = "Checking account...";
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
  return promiseWithTimeout(chrome.runtime.sendMessage(message), timeoutMs, {
    ok: false,
    code: "REQUEST_TIMEOUT",
    error: "RoleSift took too long to respond."
  });
}

async function loadActiveTabScanContext() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return { detected: false, reachable: false };
    activeTabId = tab.id;
    activeTabUrl = tab.url || "";
    let response;
    try {
      response = await promiseWithTimeout(chrome.tabs.sendMessage(tab.id, { type: "GET_SCAN_CONTEXT" }), 900, null);
      if (!response) throw new Error("Content script did not respond before timeout.");
    } catch {
      if (!isSupportedJobUrl(tab.url)) return { detected: false, reachable: false };
      await promiseWithTimeout(chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: [
          "src/lib/shared.js",
          "src/content/extractors/linkedinJobs.js",
          "src/content/extractors/googleJobs.js",
          "src/content/extractors/genericJobBoards.js",
          "src/content/extractors/universalJobPosting.js",
          "src/content/extractors/genericSelection.js",
          "src/content/index.js"
        ]
      }), 1800, null);
      response = await promiseWithTimeout(chrome.tabs.sendMessage(tab.id, { type: "GET_SCAN_CONTEXT" }), 1200, null);
    }
    return {
      detected: Boolean(response?.detected),
      reachable: Boolean(response?.ok),
      url: tab.url || "",
      title: cleanDisplayName(response?.title || ""),
      company: cleanDisplayName(response?.company || ""),
      location: cleanDisplayName(response?.location || ""),
      hasSelection: Boolean(response?.hasSelection),
      rejectionCode: cleanDisplayName(response?.rejectionCode || ""),
      rejectionReason: String(response?.rejectionReason || "").replace(/\s+/g, " ").trim().slice(0, 240)
    };
  } catch {
    return { detected: false, reachable: false };
  }
}

function isSupportedJobUrl(url = "") {
  const value = String(url || "");
  if (!/^https?:\/\//i.test(value)) return false;
  if (/^https?:\/\/(?:chrome\.google\.com|chromewebstore\.google\.com)\//i.test(value)) return false;
  return true;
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
  statusPill.textContent = "Refreshing";
  const nextContext = await loadActiveTabScanContext();
  const nextSignature = scanContextSignature(nextContext);
  currentTabContext = nextContext;
  activeContextSignature = nextSignature;
  renderPopupState();
  if (nextSignature !== previousSignature) {
    statusEl.textContent = nextContext.detected ? "Updated to the current job listing." : "";
  } else if (reason === "active_tab_loaded") {
    statusEl.textContent = "";
  }
}

function scanContextSignature(context = {}) {
  return [
    context.url || activeTabUrl || "",
    context.detected ? "detected" : "missing",
    context.title || "",
    context.company || "",
    context.location || "",
    context.hasSelection ? "selection" : ""
  ].join("|");
}

function renderPopupState() {
  const signedIn = Boolean(currentAuth?.authenticated);
  const accountReady = Boolean(currentAccountStatus?.ok);
  const checkingAccount = isAccountChecking();
  const inviteAccessBlocked = isInviteAccessBlocked();
  const blocked = signedIn && (!currentProfile?.backendUrl || !backendAvailable || !accountReady || inviteAccessBlocked);
  const profileSetupRequired = signedIn && accountReady && accountRequiresSetup(currentAccountStatus);
  const jobDetected = Boolean(currentTabContext?.detected);

  setVisibility(signedOutPanel, !signedIn && !checkingAccount);
  setVisibility(connectionPanel, signedIn && blocked && !checkingAccount);
  setVisibility(profileSetupPanel, signedIn && !blocked && profileSetupRequired && !checkingAccount);
  setVisibility(signedInSummary, checkingAccount || signedIn && !blocked);
  setVisibility(noJobPanel, signedIn && !blocked && !profileSetupRequired && !jobDetected && !checkingAccount);
  setVisibility(scanPanel, signedIn && !blocked && !profileSetupRequired && jobDetected && !checkingAccount);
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
  } else if (jobDetected) {
    statusPill.textContent = "Ready";
    jobSummary.textContent = detectedJobLabel(currentTabContext);
    document.body.dataset.popupState = "ready";
  } else {
    statusPill.textContent = "Ready";
    renderNoJobCopy(currentTabContext);
    document.body.dataset.popupState = "no-job";
  }

  renderScanSelection();
}

function renderNoJobCopy(context = {}) {
  const code = String(context.rejectionCode || "").toUpperCase();
  const reason = context.rejectionReason || "";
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

function selectScanType(scanType) {
  selectedScanType = normalizeScanType(scanType);
  renderScanSelection();
}

function renderScanSelection() {
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const isSelected = normalizeScanType(button.dataset.scan) === selectedScanType;
    button.classList.toggle("primary", isSelected);
    button.setAttribute("aria-checked", isSelected ? "true" : "false");
  });
  if (scanButton) {
    const cost = scanCost(selectedScanType, currentAccountStatus);
    const betaSuffix = selectedScanType === "deep" ? betaApplicationStrategySuffix(currentAccountStatus) : "";
    scanButton.textContent = `Scan this job — ${cost} credits${betaSuffix}`;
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
    accountStateEl.textContent = "Checking account...";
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
  creditsPlan.textContent = accountStatus?.beta_active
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
    authStatusEl.textContent = "Checking account...";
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
    authStatusEl.textContent = "No credits remaining.";
  } else if (hasSomeInsufficientScans) {
    authStatusEl.textContent = "Some scans need a higher plan or more credits.";
  } else {
    authStatusEl.textContent = "";
  }

  loginButton.hidden = !requiresLogin;
  loginButton.disabled = authFlowInProgress;
  loginButton.textContent = authFlowInProgress ? "Opening secure login..." : "Log in / Create account";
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
    label.textContent = `${scanCost(label.dataset.scanCost, accountStatus)} credits`;
  });
}

function handleScanClick(scanType) {
  const scanButton = document.querySelector(`[data-scan="${scanType}"]`);
  if (isAccountChecking()) {
    statusEl.textContent = "Checking account status. Try again in a moment.";
    return;
  }
  if (requiresLogin) {
    statusEl.textContent = "Log in to scan this job.";
    sendToActiveTab({
      type: "OPEN_OVERLAY_STATUS",
      status: {
        state: "error",
        code: "AUTHENTICATION_REQUIRED",
        message: "Log in to scan this job.",
        helpText: "Open RoleSift login, then return to this job page."
      }
    });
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
    sendToActiveTab({
      type: "OPEN_OVERLAY_STATUS",
      status: {
        state: "error",
        code: currentProfile?.backendUrl ? currentBackendError || "BACKEND_UNAVAILABLE" : "BACKEND_URL_MISSING",
        message,
        helpText: "Open Extension Settings to confirm the backend connection."
      }
    });
    return;
  }

  const block = scanBlockInfo(scanType, currentAccountStatus);
  if (block && block.code !== "SCAN_LIMIT_REACHED") {
    statusEl.textContent = block.message;
    pricingButton.hidden = !block.showPricing;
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
    return;
  }

  scanButton?.classList.add("is-loading");
  sendToActiveTab({ type: "OPEN_OVERLAY_AND_START_SCAN", scanType });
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

function scanBlockInfo(scanType, accountStatus) {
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
  if (remaining < cost) {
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
  if (isAccountChecking()) return "Checking account...";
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
  if (cleanCode === "AUTHENTICATION_REQUIRED") return "Sign in to RoleSift to load your plan and credits.";
  if (cleanCode === "REQUEST_TIMEOUT") return "RoleSift account status took too long to respond. Try again in a moment.";
  if (cleanCode === "NON_JSON_RESPONSE") return "RoleSift returned a webpage instead of account data. Check the API base URL in Settings.";
  if (cleanCode === "BACKEND_URL_MISSING") return "Open Settings to confirm the RoleSift backend connection.";
  if (cleanCode === "ACCOUNT_STATUS_REFRESHING") return "Checking account status...";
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
  if (normalizedScanType === "deep") return "This scan type requires Plus or Pro.";
  return "This scan type is not included in your current plan.";
}

function creditsLeft(accountStatus) {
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
  return "You do not have enough invite-access credits for this scan. Please submit feedback or contact Seb for more access.";
}

function creditAllowance(accountStatus) {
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
  statusEl.textContent = "Sending to active tab...";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    statusEl.textContent = "No active tab found.";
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
        files: [
          "src/lib/shared.js",
          "src/content/extractors/linkedinJobs.js",
          "src/content/extractors/googleJobs.js",
          "src/content/extractors/genericJobBoards.js",
          "src/content/extractors/universalJobPosting.js",
          "src/content/extractors/genericSelection.js",
          "src/content/index.js"
        ]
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
  loginButton.textContent = "Opening secure login...";
  statusEl.textContent = "Opening secure RoleSift login...";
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
  if (logoutButton) {
    logoutButton.disabled = true;
    logoutButton.textContent = "Logging out...";
  }
  statusEl.textContent = "Logging out...";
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
