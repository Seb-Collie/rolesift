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
    if (profile.backendUrl) await Auth.getAccessToken(profile.backendUrl);
    const auth = await Auth.getAuthState();
    return { ok: true, profile, credits, permissions, auth };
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
  const isSameScanCached = Boolean(cached && cached.scanType === scanType);
  const cost = Shared.getScanCost(scanType, isSameScanCached);

  if (credits.remaining < cost) {
    return {
      ok: false,
      error: `Not enough credits. ${scanType} scan needs ${cost} credits.`,
      credits,
      cost
    };
  }

  let result;
  if (isSameScanCached) {
    result = cached.result;
  } else {
    let accessToken = "";
    if (profile.backendUrl) {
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
    result = await ApiClient.analyzeJob(job, profile, scanType, accessToken);
  }

  const nextCredits = {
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

  await chrome.storage.local.set({
    [STORAGE_KEYS.credits]: nextCredits,
    [STORAGE_KEYS.cache]: nextCache
  });

  return {
    ok: true,
    result,
    credits: nextCredits,
    cost,
    isRescan: isSameScanCached,
    elapsedMs: 900 + Math.floor(Math.random() * 1400)
  };
}

async function getProfile() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.profile);
  return { ...Shared.DEFAULT_PROFILE, ...(data[STORAGE_KEYS.profile] || {}) };
}

async function getCredits() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.credits);
  const credits = { ...Shared.DEFAULT_CREDITS, ...(data[STORAGE_KEYS.credits] || {}) };
  return maybeResetMonthlyCredits(credits);
}

async function getPermissions() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.permissions);
  return { ...Shared.DEFAULT_PERMISSIONS, ...(data[STORAGE_KEYS.permissions] || {}) };
}

async function getCache() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.cache);
  return data[STORAGE_KEYS.cache] || {};
}

async function maybeResetMonthlyCredits(credits) {
  const monthMs = 30 * 24 * 60 * 60 * 1000;
  if (["job_hunt", "dev_testing"].includes(credits.plan)) return credits;
  if (Date.now() - credits.lastReset < monthMs) return credits;

  const resetCredits = {
    ...credits,
    remaining: Shared.PLAN_LIMITS[credits.plan] || Shared.PLAN_LIMITS.free,
    lastReset: Date.now()
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.credits]: resetCredits });
  return resetCredits;
}
