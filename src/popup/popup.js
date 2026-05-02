const creditsRemaining = document.getElementById("creditsRemaining");
const creditsPlan = document.getElementById("creditsPlan");
const statusEl = document.getElementById("status");
const authStatusEl = document.getElementById("authStatus");
const loginButton = document.getElementById("loginButton");
const pricingButton = document.getElementById("pricingButton");
let requiresLogin = false;
let requiresUpgrade = false;
let currentProfile = null;
let currentAllowance = null;

init();

async function init() {
  const bootstrap = await chrome.runtime.sendMessage({ type: "GET_BOOTSTRAP" });
  if (bootstrap?.ok) {
    currentProfile = bootstrap.profile;
    currentAllowance = bootstrap.scanAllowance || null;
    renderCredits(bootstrap.credits, bootstrap.profile, currentAllowance);
    renderAuthStatus(bootstrap.profile, bootstrap.auth);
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
    button.addEventListener("click", () => {
      if (requiresLogin) {
        statusEl.textContent = "Log in from Settings before backend scans.";
        chrome.runtime.openOptionsPage();
        return;
      }
      if (requiresUpgrade) {
        statusEl.textContent = "Not enough credits remaining. View plans to continue.";
        openPricingPage();
        return;
      }
      sendToActiveTab({ type: "SCAN_CURRENT_JOB", scanType: button.dataset.scan });
    });
  });
}

function renderAuthStatus(profile, auth) {
  requiresLogin = Boolean(profile?.backendUrl) && !auth?.authenticated;
  requiresUpgrade = Boolean(profile?.backendUrl) && auth?.authenticated && remainingCredits(currentAllowance) !== null &&
    remainingCredits(currentAllowance) < RoleCheckShared.SCAN_COSTS.quick;
  authStatusEl.textContent = profile?.backendUrl
    ? auth?.authenticated
      ? requiresUpgrade
        ? "Not enough credits remaining."
        : `${planStatusLabel(currentAllowance)}${auth.email ? ` · ${auth.email}` : ""}`
      : "Log in to scan this job."
    : "Local mock mode. Add a backend URL to use authenticated scans.";
  loginButton.hidden = !requiresLogin;
  pricingButton.hidden = !requiresUpgrade;
  document.querySelectorAll("[data-scan]").forEach((button) => {
    const cost = RoleCheckShared.SCAN_COSTS[button.dataset.scan] || RoleCheckShared.SCAN_COSTS.full;
    const remaining = remainingCredits(currentAllowance);
    button.disabled = requiresLogin || (Boolean(profile?.backendUrl) && remaining !== null && remaining < cost);
  });
  document.querySelectorAll("[data-scan-cost]").forEach((label) => {
    label.textContent = `${RoleCheckShared.SCAN_COSTS[label.dataset.scanCost]} credits`;
  });
}

function renderCredits(credits, profile, allowance) {
  if (profile?.backendUrl && allowance) {
    if (allowance.currentPlan === "free") {
      const remaining = remainingCredits(allowance);
      creditsRemaining.textContent = remaining === 0 ? "No free credits remaining" : `${remaining} free ${remaining === 1 ? "credit" : "credits"}`;
      creditsPlan.textContent = "Free account";
      creditsRemaining.classList.add("scan-statement");
      return;
    }
    if (allowance.creditsAllowed === null) {
      creditsRemaining.textContent = "Unlimited";
      creditsPlan.textContent = `${allowance.currentPlan} plan`;
      creditsRemaining.classList.remove("scan-statement");
      return;
    }
    creditsRemaining.textContent = remainingCredits(allowance);
    creditsPlan.textContent = `${formatPlanName(allowance.currentPlan)} plan · weekly credits`;
    creditsRemaining.classList.remove("scan-statement");
    return;
  }
  creditsRemaining.textContent = credits.remaining;
  creditsPlan.textContent = `${credits.plan.replace("_", " ")} plan`;
  creditsRemaining.classList.remove("scan-statement");
}

function remainingCredits(allowance) {
  if (!allowance) return null;
  if (Number.isFinite(allowance.creditsRemaining)) return Math.max(0, allowance.creditsRemaining);
  if (Number.isFinite(allowance.creditsAllowed) && Number.isFinite(allowance.creditsUsed)) {
    return Math.max(0, allowance.creditsAllowed - allowance.creditsUsed);
  }
  if (Number.isFinite(allowance.scansRemaining)) return Math.max(0, allowance.scansRemaining);
  if (Number.isFinite(allowance.scansAllowed) && Number.isFinite(allowance.scansUsed)) {
    return Math.max(0, allowance.scansAllowed - allowance.scansUsed);
  }
  return null;
}

function planStatusLabel(allowance) {
  if (!allowance) return "Plan loading";
  if (allowance.currentPlan === "free") {
    const remaining = remainingCredits(allowance);
    return remaining === 0 ? "Free plan · no credits remaining" : `Free plan · ${remaining} free credits remaining`;
  }
  const remaining = remainingCredits(allowance);
  return `${formatPlanName(allowance.currentPlan)} plan · ${remaining} weekly credits remaining`;
}

function formatPlanName(plan) {
  return {
    free: "Free",
    starter: "Starter",
    pro: "Pro",
    sprint: "Sprint"
  }[String(plan || "free").toLowerCase()] || "Free";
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
  const backendUrl = String(currentProfile?.backendUrl || "").replace(/\/$/, "");
  if (!backendUrl) {
    statusEl.textContent = "Add your backend URL in Settings first.";
    chrome.runtime.openOptionsPage();
    return;
  }
  chrome.tabs.create({ url: `${backendUrl}/site/login.html` });
}

function openPricingPage() {
  const backendUrl = String(currentProfile?.backendUrl || "").replace(/\/$/, "");
  if (!backendUrl) {
    chrome.runtime.openOptionsPage();
    return;
  }
  chrome.tabs.create({ url: `${backendUrl}/site/pricing.html` });
}
