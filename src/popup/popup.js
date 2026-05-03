const accountNameEl = document.getElementById("accountName");
const accountStateEl = document.getElementById("accountState");
const planBadgeEl = document.getElementById("planBadge");
const creditsRemaining = document.getElementById("creditsRemaining");
const creditsPlan = document.getElementById("creditsPlan");
const statusEl = document.getElementById("status");
const authStatusEl = document.getElementById("authStatus");
const loginButton = document.getElementById("loginButton");
const pricingButton = document.getElementById("pricingButton");

const DEFAULT_LOCAL_APP_URL = "http://127.0.0.1:4173";

let currentProfile = null;
let currentAuth = null;
let currentAccountStatus = null;
let currentAllowance = null;
let backendAvailable = false;
let requiresLogin = false;
let requiresBackend = false;

init();

async function init() {
  try {
    const bootstrap = await chrome.runtime.sendMessage({ type: "GET_BOOTSTRAP" });
    if (bootstrap?.ok) {
      currentProfile = bootstrap.profile || {};
      currentAuth = bootstrap.auth || {};
      currentAccountStatus = bootstrap.accountStatus?.ok ? bootstrap.accountStatus : null;
      currentAllowance = bootstrap.scanAllowance || allowanceFromAccountStatus(currentAccountStatus);
      backendAvailable = Boolean(bootstrap.backendAvailable);

      renderAccount(currentAuth, currentAccountStatus, backendAvailable);
      renderCredits(currentAuth, currentAccountStatus, backendAvailable);
      renderAuthStatus(currentAuth, currentAccountStatus, backendAvailable);
    } else {
      renderUnavailableState(bootstrap?.error || "Could not load RoleCheck status.");
    }
  } catch (error) {
    renderUnavailableState("Backend unavailable. Start the RoleCheck dev server.");
  }

  document.getElementById("optionsButton").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById("openPanel").addEventListener("click", () => {
    sendToActiveTab({ type: "OPEN_PANEL" });
  });

  loginButton.addEventListener("click", openLoginPage);
  pricingButton.addEventListener("click", openPricingPage);

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", () => handleScanClick(button.dataset.scan));
  });
}

function renderAccount(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  const displayName = cleanDisplayName(accountStatus?.user?.display_name || auth?.displayName);
  const plan = normalizePlan(accountStatus?.plan);

  accountNameEl.textContent = signedIn ? (displayName || "Signed in") : "Not signed in";
  accountStateEl.textContent = signedIn
    ? backendReady && accountStatus
      ? "Account connected"
      : "Account status unavailable"
    : "Log in before scanning";

  planBadgeEl.textContent = formatPlanName(plan);
  planBadgeEl.classList.toggle("free-plan", plan === "free");
  planBadgeEl.classList.toggle("blocked-plan", signedIn && (!backendReady || !accountStatus));
}

function renderCredits(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);

  creditsRemaining.classList.remove("scan-statement");

  if (!signedIn) {
    creditsRemaining.textContent = "-- / --";
    creditsPlan.textContent = "Sign in required";
    return;
  }

  if (!backendReady || !accountStatus) {
    creditsRemaining.textContent = "-- / --";
    creditsPlan.textContent = "Backend unavailable";
    return;
  }

  const allowance = creditAllowance(accountStatus);
  const remaining = creditsLeft(accountStatus);
  if (allowance === null) {
    creditsRemaining.textContent = "Unlimited";
    creditsPlan.textContent = `${formatPlanName(accountStatus.plan)} plan`;
    return;
  }

  creditsRemaining.textContent = `${remaining} / ${allowance}`;
  creditsPlan.textContent = `${creditWindowLabel(accountStatus.credit_window)} credits`;
}

function renderAuthStatus(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  requiresLogin = !signedIn;
  requiresBackend = !backendReady || !currentProfile?.backendUrl;

  const remaining = accountStatus ? creditsLeft(accountStatus) : null;
  const hasNoCredits = signedIn && accountStatus && remaining === 0;
  const hasSomeInsufficientScans = signedIn && accountStatus && hasInsufficientScan(accountStatus);

  if (!signedIn) {
    authStatusEl.textContent = "Sign in to use authenticated scans.";
  } else if (requiresBackend || !accountStatus) {
    authStatusEl.textContent = "Backend unavailable. Start the RoleCheck dev server.";
  } else if (hasNoCredits) {
    authStatusEl.textContent = "No credits remaining.";
  } else if (hasSomeInsufficientScans) {
    authStatusEl.textContent = "Some scans need more credits.";
  } else {
    authStatusEl.textContent = "Authenticated scans enabled.";
  }

  loginButton.hidden = !requiresLogin;
  pricingButton.hidden = !(hasNoCredits || hasSomeInsufficientScans);
  renderScanButtons(accountStatus, signedIn, backendReady);
}

function renderScanButtons(accountStatus, signedIn, backendReady) {
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const scanType = button.dataset.scan;
    const hasEnoughCredits = canUseScanType(scanType, accountStatus);
    const blocked = !signedIn || !backendReady || !currentProfile?.backendUrl || !accountStatus || !hasEnoughCredits;
    button.disabled = blocked;
    button.classList.toggle("insufficient", signedIn && accountStatus && !hasEnoughCredits);
    button.title = scanButtonTitle(scanType, signedIn, backendReady, accountStatus);
  });

  document.querySelectorAll("[data-scan-cost]").forEach((label) => {
    label.textContent = `${scanCost(label.dataset.scanCost, accountStatus)} credits`;
  });
}

function handleScanClick(scanType) {
  if (requiresLogin) {
    statusEl.textContent = "Log in to scan this job.";
    openLoginPage();
    return;
  }

  if (requiresBackend || !currentAccountStatus) {
    statusEl.textContent = "Backend unavailable. Start the RoleCheck dev server.";
    return;
  }

  if (!canUseScanType(scanType, currentAccountStatus)) {
    statusEl.textContent = "Not enough credits for this scan.";
    pricingButton.hidden = false;
    return;
  }

  sendToActiveTab({ type: "SCAN_CURRENT_JOB", scanType });
}

function renderUnavailableState(message) {
  currentProfile = {};
  currentAuth = {};
  currentAccountStatus = null;
  currentAllowance = null;
  backendAvailable = false;
  requiresLogin = true;
  requiresBackend = true;

  accountNameEl.textContent = "Not signed in";
  accountStateEl.textContent = "Status unavailable";
  planBadgeEl.textContent = "Free";
  planBadgeEl.classList.add("free-plan");
  planBadgeEl.classList.remove("blocked-plan");
  creditsRemaining.textContent = "-- / --";
  creditsPlan.textContent = "Backend unavailable";
  authStatusEl.textContent = message;
  loginButton.hidden = false;
  pricingButton.hidden = true;
  renderScanButtons(null, false, false);
}

function canUseScanType(scanType, accountStatus) {
  if (!accountStatus) return false;
  const allowance = creditAllowance(accountStatus);
  if (allowance === null) return true;
  return creditsLeft(accountStatus) >= scanCost(scanType, accountStatus);
}

function hasInsufficientScan(accountStatus) {
  return ["quick", "full", "deep"].some((scanType) => !canUseScanType(scanType, accountStatus));
}

function scanButtonTitle(scanType, signedIn, backendReady, accountStatus) {
  if (!signedIn) return "Log in to scan jobs.";
  if (!backendReady || !currentProfile?.backendUrl || !accountStatus) return "Start the RoleCheck dev server to scan.";
  if (!canUseScanType(scanType, accountStatus)) return "Not enough credits for this scan.";
  return "";
}

function scanCost(scanType, accountStatus) {
  const costs = accountStatus?.scan_costs || currentAllowance?.scanCreditCosts || RoleCheckShared.SCAN_COSTS;
  if (scanType === "full") return Number(costs.full_cv ?? costs.full ?? RoleCheckShared.SCAN_COSTS.full);
  return Number(costs[scanType] ?? RoleCheckShared.SCAN_COSTS[scanType] ?? RoleCheckShared.SCAN_COSTS.full);
}

function creditsLeft(accountStatus) {
  const value = Number(accountStatus?.credits_remaining ?? currentAllowance?.creditsRemaining ?? 0);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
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
    currentPlan: normalizePlan(accountStatus.plan),
    creditsAllowed: allowance,
    creditsRemaining: remaining,
    creditsUsed: allowance === null ? 0 : Math.max(0, allowance - remaining),
    creditWindow: accountStatus.credit_window || "week",
    subscriptionStatus: accountStatus.subscription_status || "none",
    scanCreditCosts: accountStatus.scan_costs || RoleCheckShared.SCAN_COSTS
  };
}

function creditWindowLabel(windowName) {
  const cleanWindow = String(windowName || "week").toLowerCase();
  if (cleanWindow === "lifetime") return "lifetime";
  if (cleanWindow === "month") return "monthly";
  return "weekly";
}

function normalizePlan(plan) {
  const cleanPlan = String(plan || "free").trim().toLowerCase();
  return ["free", "starter", "pro", "sprint"].includes(cleanPlan) ? cleanPlan : "free";
}

function formatPlanName(plan) {
  return {
    free: "Free",
    starter: "Starter",
    pro: "Pro",
    sprint: "Sprint"
  }[normalizePlan(plan)] || "Free";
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
          "src/content/extractors/genericSelection.js",
          "src/content/index.js"
        ]
      });
      await chrome.tabs.sendMessage(tab.id, message);
      statusEl.textContent = "Done.";
      window.close();
    } catch (injectionError) {
      statusEl.textContent = "Open a normal job page first.";
    }
  }
}

function openLoginPage() {
  chrome.tabs.create({ url: `${appBaseUrl()}/site/login.html` });
}

function openPricingPage() {
  const baseUrl = appBaseUrl();
  const hasConfiguredBackend = Boolean(currentProfile?.backendUrl);
  chrome.tabs.create({ url: hasConfiguredBackend ? `${baseUrl}/site/pricing.html` : `${baseUrl}/site/index.html#pricing` });
}

function appBaseUrl() {
  return String(currentProfile?.backendUrl || DEFAULT_LOCAL_APP_URL).replace(/\/$/, "");
}
