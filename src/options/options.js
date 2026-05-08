const fields = [
  "targetSalary",
  "salaryCurrency",
  "locationValue",
  "maxCommuteMinutes",
  "remotePreference",
  "preferredContractType",
  "currentSeniority",
  "backendUrl",
  "skills",
  "dealbreakers",
  "careerGoals"
];

init();

async function init() {
  const bootstrap = await sendRuntimeMessage({ type: "GET_BOOTSTRAP" });
  if (bootstrap?.ok) {
    fillForm(bootstrap.profile);
    renderCreditStatus(bootstrap.accountStatus, bootstrap.auth, bootstrap.backendMessage || bootstrap.backendError);
    renderAuthStatus(bootstrap.auth);
  }

  document.getElementById("settingsForm").addEventListener("submit", saveSettings);
  document.getElementById("resetButton").addEventListener("click", resetData);
  document.getElementById("authLoginButton").addEventListener("click", () => runAuthAction("AUTH_LOGIN"));
  document.getElementById("authSignupButton").addEventListener("click", () => runAuthAction("AUTH_SIGNUP"));
  document.getElementById("authLogoutButton").addEventListener("click", () => runAuthAction("AUTH_LOGOUT"));
  document.getElementById("testBackendButton").addEventListener("click", testBackendConnection);
  document.getElementById("useProductionBackendButton").addEventListener("click", () => setBackendUrlPreset("production"));
  document.getElementById("useLocalBackendButton").addEventListener("click", () => setBackendUrlPreset("local"));
  document.getElementById("backendUrl").addEventListener("input", () => {
    renderBackendModeStatus(value("backendUrl"), backendUrlModeFor(value("backendUrl")));
  });
  configureBackendPresetButtons();
}

function fillForm(profile) {
  document.getElementById("targetSalary").value = profile.targetSalary || "";
  document.getElementById("salaryCurrency").value = profile.salaryCurrency || "GBP";
  document.getElementById("locationValue").value = profile.location || "";
  document.getElementById("maxCommuteMinutes").value = profile.maxCommuteMinutes || 45;
  document.getElementById("remotePreference").value = profile.remotePreference || "hybrid";
  document.getElementById("preferredContractType").value = profile.preferredContractType || "full-time";
  document.getElementById("currentSeniority").value = profile.currentSeniority || "senior";
  document.getElementById("backendUrl").value = profile.backendUrl || "";
  renderBackendModeStatus(profile.backendUrl, profile.backendUrlMode);
  document.getElementById("skills").value = (profile.skills || []).join(", ");
  document.getElementById("dealbreakers").value = (profile.dealbreakers || []).join(", ");
  document.getElementById("careerGoals").value = profile.careerGoals || "";
}

async function saveSettings(event) {
  event.preventDefault();
  const profile = {
    cvText: "",
    targetSalary: value("targetSalary"),
    salaryCurrency: value("salaryCurrency") || "GBP",
    location: value("locationValue"),
    maxCommuteMinutes: Number(value("maxCommuteMinutes") || 45),
    remotePreference: value("remotePreference"),
    preferredContractType: value("preferredContractType"),
    currentSeniority: value("currentSeniority"),
    backendUrl: value("backendUrl"),
    backendUrlMode: backendUrlModeFor(value("backendUrl")),
    skills: splitList(value("skills")),
    dealbreakers: splitList(value("dealbreakers")),
    careerGoals: value("careerGoals")
  };

  const response = await sendRuntimeMessage({ type: "SAVE_PROFILE", profile });
  showStatus(response?.ok ? "Settings saved." : "Could not save settings.");
  if (response?.profile) renderBackendModeStatus(response.profile.backendUrl, response.profile.backendUrlMode);
}

async function setBackendUrlPreset(mode) {
  const isLocal = mode === "local";
  const backendUrl = isLocal ? RoleSiftShared.LOCAL_DEV_APP_URL : RoleSiftShared.PRODUCTION_APP_URL;
  const button = document.getElementById(isLocal ? "useLocalBackendButton" : "useProductionBackendButton");
  document.getElementById("backendUrl").value = backendUrl;
  if (button) button.disabled = true;
  try {
    const response = await sendRuntimeMessage({
      type: "SET_BACKEND_URL",
      backendUrl,
      backendUrlMode: isLocal ? "local" : "production"
    });
    showStatus(response?.ok ? `${isLocal ? "Local dev" : "Production"} backend selected.` : "Could not update backend URL.");
    if (response?.profile) renderBackendModeStatus(response.profile.backendUrl, response.profile.backendUrlMode);
  } finally {
    if (button) button.disabled = false;
  }
}

async function testBackendConnection() {
  const backendUrl = normalizeBackendUrl(value("backendUrl") || RoleSiftShared.DEFAULT_PROFILE.backendUrl);
  const button = document.getElementById("testBackendButton");
  if (!backendUrl) {
    showStatus("Add a backend URL first.");
    renderAuthStatus(null, "Add a backend URL before testing.");
    return;
  }

  button.disabled = true;
  button.textContent = "Testing...";
  try {
    const response = await sendRuntimeMessage({ type: "TEST_BACKEND_CONNECTION", backendUrl });
    const message = backendTestMessage(response, backendUrl);
    showStatus(message);
    renderAuthStatus(response?.authenticated ? { authenticated: true } : null, message);
    renderCreditStatus(response?.accountStatus || null, response?.authenticated ? { authenticated: true } : null, response?.message);
  } catch (error) {
    const message = `Backend unavailable at ${backendUrl}. Check the URL. For local development, start the dev server.`;
    showStatus(message);
    renderAuthStatus(null, message);
  } finally {
    button.disabled = false;
    button.textContent = "Test backend connection";
  }
}

function backendTestMessage(response, backendUrl) {
  const url = response?.backendUrl || backendUrl;
  if (response?.ok && response?.accountStatus?.ok) {
    return `${response.message || "Backend reachable. Account status loaded."} URL: ${url}`;
  }
  if (response?.code === "AUTHENTICATION_REQUIRED") {
    return `${response.message || "Backend reachable. Log in to load account status."} URL: ${url}`;
  }
  if (response?.code === "ACCOUNT_STATUS_ERROR") {
    return `Account status error${response.statusCode ? ` (${response.statusCode})` : ""}. URL: ${url}`;
  }
  if (response?.reachable === false) {
    return `Backend unavailable at ${url}. Check the URL. For local development, start the dev server.`;
  }
  return `${response?.message || "Backend test failed."} URL: ${url}`;
}

async function runAuthAction(type) {
  const backendUrl = value("backendUrl");
  const message = {
    type,
    backendUrl,
    email: value("authEmail"),
    password: value("authPassword")
  };
  if (type !== "AUTH_LOGOUT" && !backendUrl) {
    renderAuthStatus({ authenticated: false }, "Add your backend URL before logging in.");
    return;
  }

  setAuthLoading(true, type);
  renderAuthStatus(null, type === "AUTH_SIGNUP" ? "Creating account..." : type === "AUTH_LOGIN" ? "Logging in..." : "Logging out...");
  try {
    const response = await sendRuntimeMessage(message);
    renderAuthStatus(response?.auth, response?.ok ? authSuccessMessage(type, response.auth) : response?.error || "Auth failed.");
  } catch (error) {
    renderAuthStatus(null, error.message || "Auth failed.");
  } finally {
    setAuthLoading(false, type);
  }
}

function authSuccessMessage(type, auth) {
  if (type === "AUTH_LOGOUT") return "Logged out.";
  if (type === "AUTH_SIGNUP" && !auth?.authenticated) return "Signup created. Check your email if confirmation is enabled, then log in.";
  return "Logged in.";
}

async function resetData() {
  const response = await sendRuntimeMessage({ type: "RESET_LOCAL_DATA" });
  showStatus(response?.ok ? "Local data reset. Reloading..." : "Could not reset local data.");
  if (response?.ok) setTimeout(() => location.reload(), 700);
}

function value(id) {
  return document.getElementById(id).value.trim();
}

function splitList(input) {
  return input.split(",").map((item) => item.trim()).filter(Boolean);
}

function normalizeBackendUrl(url) {
  return String(url || "").trim().replace(/\/$/, "");
}

function backendUrlModeFor(url) {
  const backendUrl = normalizeBackendUrl(url);
  if (backendUrl === RoleSiftShared.PRODUCTION_APP_URL) return "production";
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(backendUrl)) return "local";
  return "custom";
}

function renderBackendModeStatus(url, mode = "") {
  const target = document.getElementById("backendModeStatus");
  if (!target) return;
  const backendUrl = normalizeBackendUrl(url || RoleSiftShared.DEFAULT_PROFILE.backendUrl);
  const cleanMode = String(mode || backendUrlModeFor(backendUrl)).toLowerCase();
  const label = {
    production: "Production backend",
    local: "Local dev backend",
    custom: "Custom backend"
  }[cleanMode] || "Backend";
  target.textContent = `${label}: ${backendUrl}`;
}

function configureBackendPresetButtons() {
  const localButton = document.getElementById("useLocalBackendButton");
  if (!localButton || !hasChromeRuntime()) return;
  if (hasLocalBackendPermission()) return;
  localButton.disabled = true;
  localButton.title = "This packaged build does not request localhost permissions. Use the development manifest for local backend testing.";
}

function hasLocalBackendPermission() {
  try {
    const manifest = chrome.runtime.getManifest?.() || {};
    const permissions = [
      ...(manifest.host_permissions || []),
      ...((manifest.content_scripts || []).flatMap((script) => script.matches || []))
    ];
    return permissions.some((pattern) => /^http:\/\/(localhost|127\.0\.0\.1)\//i.test(String(pattern || "")));
  } catch {
    return true;
  }
}

function renderCreditStatus(accountStatus, auth, fallbackMessage = "") {
  const target = document.getElementById("creditStatus");
  if (!accountStatus?.ok) {
    target.textContent = auth?.authenticated
      ? fallbackMessage || "Account status unavailable. Test the backend connection."
      : "Log in to view your real plan and credits.";
    return;
  }
  const allowance = accountStatus.credit_allowance ?? accountStatus.weekly_credit_allowance ?? "--";
  const remaining = accountStatus.credits_remaining ?? "--";
  target.textContent = `${accountStatus.planDisplayName || formatPlanName(accountStatus.planKey || accountStatus.plan)} plan · ${remaining} / ${allowance} credits · ${formatScanTypes(accountStatus.allowed_scan_types)}.`;
}

function renderAuthStatus(auth, message = "") {
  const status = document.getElementById("authStatus");
  const logoutButton = document.getElementById("authLogoutButton");
  const loggedIn = Boolean(auth?.authenticated);
  const displayName = String(auth?.displayName || "").trim();
  status.textContent = message || (loggedIn ? (displayName ? `Logged in as ${displayName}.` : "Signed in.") : "Log in to scan this job with the backend.");
  logoutButton.disabled = !loggedIn;
}

function setAuthLoading(isLoading, type) {
  const loginButton = document.getElementById("authLoginButton");
  const signupButton = document.getElementById("authSignupButton");
  const logoutButton = document.getElementById("authLogoutButton");
  const emailInput = document.getElementById("authEmail");
  const passwordInput = document.getElementById("authPassword");
  [loginButton, signupButton, emailInput, passwordInput].forEach((element) => {
    if (element) element.disabled = isLoading;
  });
  if (logoutButton && isLoading) logoutButton.disabled = true;
  if (loginButton) loginButton.textContent = isLoading && type === "AUTH_LOGIN" ? "Logging in..." : "Log in";
  if (signupButton) signupButton.textContent = isLoading && type === "AUTH_SIGNUP" ? "Creating..." : "Create account";
  if (logoutButton) logoutButton.textContent = isLoading && type === "AUTH_LOGOUT" ? "Logging out..." : "Log out";
}

function showStatus(message) {
  document.getElementById("status").textContent = message;
  setTimeout(() => {
    document.getElementById("status").textContent = "";
  }, 2500);
}

function hasChromeRuntime() {
  return typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage;
}

async function sendRuntimeMessage(message) {
  if (hasChromeRuntime()) return chrome.runtime.sendMessage(message);

  const key = "rolesift_options_preview";
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  const profile = { ...RoleSiftShared.DEFAULT_PROFILE, ...(saved.profile || {}) };
  const credits = saved.credits || { ...RoleSiftShared.DEFAULT_CREDITS, remaining: 47, plan: "pro" };
  const permissions = { ...RoleSiftShared.DEFAULT_PERMISSIONS, ...(saved.permissions || {}) };
  const auth = saved.auth || { authenticated: false };

  if (message.type === "GET_BOOTSTRAP") return { ok: true, profile, credits, permissions, auth };
  if (message.type === "SAVE_PROFILE") {
    localStorage.setItem(key, JSON.stringify({ profile: message.profile, credits, permissions, auth }));
    return { ok: true, profile: message.profile };
  }
  if (message.type === "SET_BACKEND_URL") {
    const nextProfile = {
      ...profile,
      backendUrl: message.backendUrl,
      backendUrlMode: message.backendUrlMode || backendUrlModeFor(message.backendUrl)
    };
    localStorage.setItem(key, JSON.stringify({ profile: nextProfile, credits, permissions, auth }));
    return { ok: true, profile: nextProfile };
  }
  if (message.type === "RESET_LOCAL_DATA") {
    localStorage.removeItem(key);
    return { ok: true };
  }
  if (["AUTH_LOGIN", "AUTH_SIGNUP"].includes(message.type)) {
    const nextAuth = { authenticated: true, displayName: "" };
    localStorage.setItem(key, JSON.stringify({ profile, credits, permissions, auth: nextAuth }));
    return { ok: true, auth: nextAuth };
  }
  if (message.type === "AUTH_LOGOUT") {
    const nextAuth = { authenticated: false };
    localStorage.setItem(key, JSON.stringify({ profile, credits, permissions, auth: nextAuth }));
    return { ok: true, auth: nextAuth };
  }

  return { ok: false };
}

function formatPlanName(plan) {
  const cleanPlan = String(plan || "free").trim().toLowerCase();
  if (cleanPlan === "beta") return "Beta Pro Trial";
  return RoleSiftShared.planDisplayName ? RoleSiftShared.planDisplayName(cleanPlan) : {
    free: "Free",
    starter: "Starter",
    plus: "Plus",
    pro: "Pro",
    beta_pro: "Beta Pro Trial"
  }[cleanPlan] || "Free";
}

function formatScanTypes(types) {
  const labels = {
    quick: "Quick Check",
    full: "Profile Match",
    full_cv: "Profile Match",
    deep: "Application Strategy"
  };
  return Array.isArray(types) && types.length
    ? types.map((type) => labels[String(type).toLowerCase()] || type).join(", ")
    : "No scan types";
}
