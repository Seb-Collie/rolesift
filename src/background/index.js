importScripts("../lib/shared.js", "../lib/supabaseAuth.js", "../lib/apiClient.js", "../prompts/jobAnalysisPrompt.js");

const Shared = self.RoleCheckShared;
const ApiClient = self.RoleCheckApiClient;
const Auth = self.RoleCheckSupabaseAuth;

const STORAGE_KEYS = {
  profile: "rolecheck_profile",
  credits: "rolecheck_credits",
  permissions: "rolecheck_permissions",
  cache: "rolecheck_scan_cache"
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "rolecheck-scan-selection",
    title: "RoleCheck: Scan selected job text",
    contexts: ["selection"],
    documentUrlPatterns: [
      "http://*/*",
      "https://*/*"
    ]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "rolecheck-scan-selection" || !tab?.id) return;
  sendSelectionToTab(tab.id, {
    type: "SCAN_SELECTED_TEXT",
    text: info.selectionText || "",
    sourceUrl: tab.url || ""
  });
});

async function sendSelectionToTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch (error) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [
        "src/lib/shared.js",
        "src/content/extractors/linkedinJobs.js",
        "src/content/extractors/googleJobs.js",
        "src/content/extractors/genericSelection.js",
        "src/content/index.js"
      ]
    });
    await chrome.tabs.sendMessage(tabId, message);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error.message || "Unknown RoleCheck error"
      });
    });
  return true;
});

async function handleMessage(message) {
  if (!message || !message.type) return { ok: false, error: "Missing message type" };

  if (message.type === "GET_BOOTSTRAP") {
    const [profile, credits, permissions] = await Promise.all([getProfile(), getCredits(), getPermissions()]);
    let scanAllowance = null;
    let accountStatus = null;
    let backendAvailable = false;
    let backendError = "";
    if (profile.backendUrl) {
      const accessToken = await Auth.getAccessToken(profile.backendUrl);
      if (accessToken) {
        try {
          accountStatus = await ApiClient.getAccountStatus(profile.backendUrl, accessToken);
          if (accountStatus?.ok) {
            backendAvailable = true;
            scanAllowance = scanAllowanceFromAccountStatus(accountStatus);
          } else {
            scanAllowance = await ApiClient.getScanAllowance(profile.backendUrl, accessToken);
            backendAvailable = Boolean(scanAllowance?.ok);
            backendError = backendAvailable ? "ACCOUNT_STATUS_UNAVAILABLE" : "BACKEND_UNAVAILABLE";
          }
        } catch (error) {
          backendAvailable = false;
          backendError = error.message || "BACKEND_UNAVAILABLE";
        }
      } else {
        backendError = "AUTHENTICATION_REQUIRED";
      }
    } else {
      backendError = "BACKEND_URL_MISSING";
    }
    const auth = await Auth.getAuthState();
    return { ok: true, profile, credits, permissions, auth, scanAllowance, accountStatus, backendAvailable, backendError };
  }

  if (message.type === "SYNC_SITE_AUTH_SESSION") {
    const auth = await Auth.syncSessionFromSite(message.session, message.backendUrl);
    const profile = await adoptBackendUrlFromSite(message.backendUrl);
    return { ok: true, auth, profile };
  }

  if (message.type === "CLEAR_SITE_AUTH_SESSION") {
    const auth = await Auth.clearSyncedSessionFromSite(message.backendUrl);
    return { ok: true, auth };
  }

  if (message.type === "GET_PROFILE") {
    return { ok: true, profile: await getProfile() };
  }

  if (message.type === "SAVE_PROFILE") {
    const nextProfile = { ...Shared.DEFAULT_PROFILE, ...(message.profile || {}) };
    await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
    return { ok: true, profile: nextProfile };
  }

  if (message.type === "GET_CREDITS") {
    return { ok: true, credits: await getCredits() };
  }

  if (message.type === "SET_TESTING_ACCESS") {
    const permissions = {
      ...Shared.DEFAULT_PERMISSIONS,
      devCredits: message.accessCode === Shared.DEV_CREDITS_ACCESS_CODE
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.permissions]: permissions });
    return permissions.devCredits
      ? { ok: true, permissions }
      : { ok: false, error: "Invalid tester access code.", permissions };
  }

  if (message.type === "SET_PLAN") {
    const plan = message.plan || "free";
    const permissions = await getPermissions();
    if (plan === "dev_testing" && !permissions.devCredits) {
      return { ok: false, error: "Dev testing credits require tester access.", credits: await getCredits() };
    }
    const current = await getCredits();
    const next = {
      ...current,
      plan,
      remaining: Shared.PLAN_LIMITS[plan] || Shared.PLAN_LIMITS.free,
      totalUsed: 0,
      lastReset: Date.now()
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.credits]: next });
    return { ok: true, credits: next };
  }

  if (message.type === "RESET_LOCAL_DATA") {
    await chrome.storage.local.remove(Object.values(STORAGE_KEYS));
    await Auth.clearSession();
    return { ok: true };
  }

  if (message.type === "AUTH_SIGNUP") {
    return authenticateExtension(message, Auth.signUp);
  }

  if (message.type === "AUTH_LOGIN") {
    return authenticateExtension(message, Auth.signIn);
  }

  if (message.type === "AUTH_LOGOUT") {
    const profile = await getProfile();
    const auth = await Auth.signOut(message.backendUrl || profile.backendUrl);
    return { ok: true, auth };
  }

  if (message.type === "SCAN_JOB") {
    return scanJob(message.job, message.scanType || "full", message.profile || null);
  }

  return { ok: false, error: `Unhandled message type: ${message.type}` };
}

async function authenticateExtension(message, authMethod) {
  const profile = await getProfile();
  const backendUrl = message.backendUrl || profile.backendUrl;
  if (!backendUrl) return { ok: false, error: "Add a backend URL before logging in." };
  if (!message.email || !message.password) return { ok: false, error: "Email and password are required." };

  try {
    const auth = await authMethod(backendUrl, message.email, message.password);
    return { ok: true, auth };
  } catch (error) {
    return { ok: false, error: error.message || "Authentication failed.", auth: await Auth.getAuthState() };
  }
}

async function scanJob(job, scanType, profileOverride) {
  if (!job) return { ok: false, error: "No job provided" };

  const [storedProfile, credits, cache] = await Promise.all([
    getProfile(),
    getCredits(),
    getCache()
  ]);
  const profile = { ...storedProfile, ...(profileOverride || {}) };
  const jobHash = Shared.computeJobHash(job);
  const cached = cache[jobHash];
  const usesBackend = Boolean(profile.backendUrl);
  const isSameScanCached = Boolean(cached && cached.scanType === scanType);
  const cost = Shared.getScanCost(scanType, isSameScanCached);

  if (!usesBackend && credits.remaining < cost) {
    return {
      ok: false,
      error: `Not enough credits. ${scanType} scan needs ${cost} credits.`,
      credits,
      cost
    };
  }

  let result;
  if (!usesBackend && isSameScanCached) {
    result = cached.result;
  } else {
    let accessToken = "";
    if (usesBackend) {
      accessToken = await Auth.getAccessToken(profile.backendUrl);
      if (!accessToken) {
        return {
          ok: false,
          error: "Log in to RoleCheck before running backend scans.",
          loggedOut: true,
          credits,
          cost
        };
      }
    }
    try {
      result = await ApiClient.analyzeJob(job, profile, scanType, accessToken);
    } catch (error) {
      return analysisFailureResponse(error, credits, cost);
    }
  }

  const nextCredits = usesBackend
    ? credits
    : {
        ...credits,
        remaining: Math.max(0, credits.remaining - cost),
        totalUsed: credits.totalUsed + cost
      };

  const nextCache = {
    ...cache,
    [jobHash]: {
      result,
      scanType,
      sourceUrl: job.sourceUrl || job.applicationUrl,
      cachedAt: Date.now()
    }
  };

  const storageUpdate = usesBackend
    ? { [STORAGE_KEYS.cache]: nextCache }
    : { [STORAGE_KEYS.credits]: nextCredits, [STORAGE_KEYS.cache]: nextCache };
  await chrome.storage.local.set(storageUpdate);

  return {
    ok: true,
    result,
    credits: nextCredits,
    cost: usesBackend ? 0 : cost,
    serverUsage: result?.serverUsage || null,
    backendScan: usesBackend,
    isRescan: isSameScanCached,
    elapsedMs: 900 + Math.floor(Math.random() * 1400)
  };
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
  if (["EMAIL_CONFIRMATION_REQUIRED", "SCAN_TYPE_NOT_ALLOWED", "DEEP_SCAN_LIMIT_REACHED"].includes(error.code) ||
      ["EMAIL_CONFIRMATION_REQUIRED", "SCAN_TYPE_NOT_ALLOWED", "DEEP_SCAN_LIMIT_REACHED"].includes(details.error)) {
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
    loggedOut: error.statusCode === 401,
    credits,
    cost
  };
}

async function getProfile() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.profile);
  return { ...Shared.DEFAULT_PROFILE, ...(data[STORAGE_KEYS.profile] || {}) };
}

async function adoptBackendUrlFromSite(backendUrl) {
  const nextBackendUrl = String(backendUrl || "").replace(/\/$/, "");
  if (!nextBackendUrl) return getProfile();

  const profile = await getProfile();
  if (!shouldAdoptBackendUrl(profile.backendUrl, nextBackendUrl)) return profile;

  const nextProfile = { ...profile, backendUrl: nextBackendUrl };
  await chrome.storage.local.set({ [STORAGE_KEYS.profile]: nextProfile });
  return nextProfile;
}

function shouldAdoptBackendUrl(currentUrl, nextUrl) {
  const current = String(currentUrl || "").replace(/\/$/, "");
  if (!current) return true;
  if (current === "https://api.rolecheck.example") return true;
  if (isLocalOrigin(current) && isLocalOrigin(nextUrl)) return true;
  return false;
}

function isLocalOrigin(url) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(url || ""));
}

async function getCredits() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.credits);
  const credits = { ...Shared.DEFAULT_CREDITS, ...(data[STORAGE_KEYS.credits] || {}) };
  return maybeResetWeeklyCredits(credits);
}

async function getPermissions() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.permissions);
  return { ...Shared.DEFAULT_PERMISSIONS, ...(data[STORAGE_KEYS.permissions] || {}) };
}

async function getCache() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.cache);
  return data[STORAGE_KEYS.cache] || {};
}

async function maybeResetWeeklyCredits(credits) {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  if (["free", "dev_testing"].includes(credits.plan)) return credits;
  if (Date.now() - credits.lastReset < weekMs) return credits;

  const resetCredits = {
    ...credits,
    remaining: Shared.PLAN_LIMITS[credits.plan] || Shared.PLAN_LIMITS.free,
    lastReset: Date.now()
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.credits]: resetCredits });
  return resetCredits;
}

function scanAllowanceFromAccountStatus(accountStatus) {
  if (!accountStatus?.ok) return null;
  const allowedCredits = accountStatus.credit_allowance ?? accountStatus.weekly_credit_allowance ?? 0;
  const remainingCredits = accountStatus.credits_remaining ?? 0;
  return {
    ok: true,
    currentPlan: accountStatus.plan || "free",
    emailConfirmed: accountStatus.email_confirmed,
    creditsUsed: Math.max(0, Number(allowedCredits) - Number(remainingCredits)),
    creditsAllowed: Number(allowedCredits),
    creditsRemaining: Number(remainingCredits),
    creditWindow: accountStatus.credit_window || "week",
    subscriptionStatus: accountStatus.subscription_status || "none",
    allowedScanTypes: accountStatus.allowed_scan_types || [],
    deepScansUsed: accountStatus.deep_scans_used ?? 0,
    deepScansAllowed: accountStatus.deep_scans_allowed ?? null,
    deepScansRemaining: accountStatus.deep_scans_remaining ?? null,
    requiresConfirmedEmail: accountStatus.requires_confirmed_email,
    scanCreditCosts: accountStatus.scan_costs || Shared.SCAN_COSTS,
    scansUsed: Math.max(0, Number(allowedCredits) - Number(remainingCredits)),
    scansAllowed: Number(allowedCredits),
    scansRemaining: Number(remainingCredits),
    allowed: Number(remainingCredits) > 0
  };
}
