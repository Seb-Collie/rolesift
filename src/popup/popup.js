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
let currentBackendError = "";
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
      currentBackendError = bootstrap.backendError || "";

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
  const accountReady = Boolean(accountStatus?.ok);
  const displayName = cleanDisplayName(accountStatus?.user?.display_name || auth?.displayName);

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

  const plan = normalizePlan(accountStatus.plan);
  setPlanBadge(formatPlanName(plan), plan === "free" ? "free" : "paid");
}

function renderCredits(auth, accountStatus, backendReady) {
  const signedIn = Boolean(auth?.authenticated);
  const accountReady = Boolean(accountStatus?.ok);

  creditsRemaining.classList.remove("scan-statement");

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
  const accountReady = Boolean(accountStatus?.ok);
  requiresLogin = !signedIn;
  requiresBackend = !currentProfile?.backendUrl || !backendReady || !accountReady;

  const remaining = accountStatus ? creditsLeft(accountStatus) : null;
  const hasNoCredits = signedIn && accountReady && remaining === 0;
  const hasSomeInsufficientScans = signedIn && accountReady && hasInsufficientScan(accountStatus);
  const needsEmailConfirmation = signedIn && accountReady && requiresConfirmedEmail(accountStatus);

  if (!signedIn) {
    authStatusEl.textContent = "Sign in to use authenticated scans.";
  } else if (!currentProfile?.backendUrl) {
    authStatusEl.textContent = "Set your backend URL in Settings.";
  } else if (requiresBackend) {
    authStatusEl.textContent = "Backend unavailable. Start the RoleCheck dev server or check the backend URL.";
  } else if (needsEmailConfirmation) {
    authStatusEl.textContent = "Please confirm your email before using free scans.";
  } else if (hasNoCredits) {
    authStatusEl.textContent = "No credits remaining.";
  } else if (hasSomeInsufficientScans) {
    authStatusEl.textContent = "Some scans need a higher plan or more credits.";
  } else {
    authStatusEl.textContent = "Authenticated scans enabled.";
  }

  loginButton.hidden = !requiresLogin;
  pricingButton.hidden = !(hasNoCredits || hasSomeInsufficientScans && !needsEmailConfirmation);
  renderScanButtons(accountStatus, signedIn, backendReady);
}

function renderScanButtons(accountStatus, signedIn, backendReady) {
  const accountReady = Boolean(accountStatus?.ok);
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const scanType = button.dataset.scan;
    const block = scanBlockInfo(scanType, accountStatus);
    const blockedByState = !backendReady || !currentProfile?.backendUrl || !accountReady || Boolean(block);
    button.disabled = !signedIn;
    button.classList.toggle("insufficient", signedIn && accountReady && Boolean(block));
    button.classList.toggle("blocked", signedIn && blockedByState);
    button.title = scanButtonTitle(scanType, signedIn, backendReady, accountStatus);
  });

  document.querySelectorAll("[data-scan-cost]").forEach((label) => {
    label.textContent = `${scanCost(label.dataset.scanCost, accountStatus)} credits`;
  });
}

function handleScanClick(scanType) {
  if (requiresLogin) {
    statusEl.textContent = "Log in to scan this job.";
    sendToActiveTab({
      type: "OPEN_OVERLAY_STATUS",
      status: {
        state: "error",
        code: "AUTHENTICATION_REQUIRED",
        message: "Log in to scan this job.",
        helpText: "Open RoleCheck login, then return to this job page."
      }
    });
    openLoginPage();
    return;
  }

  if (requiresBackend || !currentAccountStatus) {
    statusEl.textContent = currentProfile?.backendUrl
      ? "Backend unavailable. Start the RoleCheck dev server or check the backend URL."
      : "Set your backend URL in Settings.";
    sendToActiveTab({
      type: "OPEN_OVERLAY_STATUS",
      status: {
        state: "error",
        code: currentProfile?.backendUrl ? "BACKEND_UNAVAILABLE" : "BACKEND_URL_MISSING",
        message: currentProfile?.backendUrl
          ? "Backend unavailable. Start the RoleCheck dev server or check the backend URL."
          : "Set your backend URL in Settings.",
        helpText: "Open Extension Settings to confirm the backend connection."
      }
    });
    return;
  }

  const block = scanBlockInfo(scanType, currentAccountStatus);
  if (block) {
    statusEl.textContent = block.message;
    pricingButton.hidden = !block.showPricing;
    sendToActiveTab({
      type: "OPEN_OVERLAY_STATUS",
      status: {
        state: "error",
        code: block.code,
        message: block.message,
        helpText: block.helpText,
        upgradeUrl: block.showPricing ? "/site/pricing.html" : ""
      }
    });
    return;
  }

  sendToActiveTab({ type: "OPEN_OVERLAY_AND_START_SCAN", scanType });
}

function renderUnavailableState(message) {
  currentProfile = {};
  currentAuth = {};
  currentAccountStatus = null;
  currentAllowance = null;
  backendAvailable = false;
  currentBackendError = "";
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
}

function canUseScanType(scanType, accountStatus) {
  return !scanBlockInfo(scanType, accountStatus);
}

function scanBlockInfo(scanType, accountStatus) {
  if (!accountStatus) {
    return {
      code: "ACCOUNT_STATUS_UNAVAILABLE",
      message: "Account status unavailable.",
      helpText: "Start the RoleCheck dev server or check the backend URL.",
      showPricing: false
    };
  }

  const normalizedScanType = normalizeScanType(scanType);
  const currentPlan = normalizePlan(accountStatus.plan);
  if (requiresConfirmedEmail(accountStatus)) {
    return {
      code: "EMAIL_CONFIRMATION_REQUIRED",
      message: "Please confirm your email before using free scans.",
      helpText: "Open the confirmation email from Supabase, then return to RoleCheck.",
      showPricing: false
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
    return {
      code: "DEEP_SCAN_LIMIT_REACHED",
      message: "You've used your Pro Deep scans for this week. Upgrade to Sprint for more Deep scans.",
      helpText: "Quick and Full + CV scans remain available if you have credits.",
      showPricing: true
    };
  }

  const allowance = creditAllowance(accountStatus);
  if (allowance === null) return null;
  const remaining = creditsLeft(accountStatus);
  const cost = scanCost(normalizedScanType, accountStatus);
  if (remaining < cost) {
    return {
      code: "SCAN_LIMIT_REACHED",
      message: remaining === 0 ? "No credits remaining." : "Not enough credits for this scan.",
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
  if (!backendReady || !accountStatus?.ok) return "Start the RoleCheck dev server or check the backend URL.";
  const block = scanBlockInfo(scanType, accountStatus);
  if (block) return block.message;
  return "";
}

function accountStateLabel(signedIn, accountReady, backendReady) {
  if (!signedIn) return "Log in before scanning";
  if (!currentProfile?.backendUrl) return "Backend URL missing";
  if (accountReady && backendReady) return "Account connected";
  if (currentBackendError === "AUTHENTICATION_REQUIRED") return "Login needs refreshing";
  return "Account status unavailable";
}

function setPlanBadge(label, state) {
  planBadgeEl.textContent = label;
  planBadgeEl.classList.toggle("free-plan", state === "free");
  planBadgeEl.classList.toggle("blocked-plan", state === "blocked");
}

function scanCost(scanType, accountStatus) {
  const costs = accountStatus?.scan_costs || currentAllowance?.scanCreditCosts || RoleCheckShared.SCAN_COSTS;
  if (scanType === "full") return Number(costs.full_cv ?? costs.full ?? RoleCheckShared.SCAN_COSTS.full);
  return Number(costs[scanType] ?? RoleCheckShared.SCAN_COSTS[scanType] ?? RoleCheckShared.SCAN_COSTS.full);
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

function isProDeepLimitReached(scanType, accountStatus) {
  if (normalizeScanType(scanType) !== "deep") return false;
  if (normalizePlan(accountStatus?.plan) !== "pro") return false;
  const allowed = accountStatus?.deep_scans_allowed ?? currentAllowance?.deepScansAllowed;
  if (allowed === null || allowed === undefined) return false;
  const used = Number(accountStatus?.deep_scans_used ?? currentAllowance?.deepScansUsed ?? 0);
  return Number.isFinite(used) && used >= Number(allowed);
}

function disallowedScanMessage(plan, scanType) {
  const currentPlan = normalizePlan(plan);
  const normalizedScanType = normalizeScanType(scanType);
  if (currentPlan === "starter" && normalizedScanType === "deep") return "Deep scans are not included in Starter.";
  if (currentPlan === "free" && normalizedScanType !== "quick") return "Free users can only use Quick scans.";
  if (normalizedScanType === "deep") return "This scan type requires Pro or Sprint.";
  return "This scan type is not included in your current plan.";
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
    scanCreditCosts: accountStatus.scan_costs || RoleCheckShared.SCAN_COSTS,
    allowedScanTypes: accountStatus.allowed_scan_types || [],
    emailConfirmed: accountStatus.email_confirmed,
    requiresConfirmedEmail: accountStatus.requires_confirmed_email,
    deepScansUsed: accountStatus.deep_scans_used ?? 0,
    deepScansAllowed: accountStatus.deep_scans_allowed ?? null,
    deepScansRemaining: accountStatus.deep_scans_remaining ?? null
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
