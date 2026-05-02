const creditsRemaining = document.getElementById("creditsRemaining");
const creditsPlan = document.getElementById("creditsPlan");
const statusEl = document.getElementById("status");
const authStatusEl = document.getElementById("authStatus");
const loginButton = document.getElementById("loginButton");
let requiresLogin = false;
let currentProfile = null;

init();

async function init() {
  const bootstrap = await chrome.runtime.sendMessage({ type: "GET_BOOTSTRAP" });
  if (bootstrap?.ok) {
    currentProfile = bootstrap.profile;
    renderCredits(bootstrap.credits);
    renderAuthStatus(bootstrap.profile, bootstrap.auth);
  }

  document.getElementById("optionsButton").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById("openPanel").addEventListener("click", () => {
    sendToActiveTab({ type: "OPEN_PANEL" });
  });

  loginButton.addEventListener("click", openLoginPage);

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", () => {
      if (requiresLogin) {
        statusEl.textContent = "Log in from Settings before backend scans.";
        chrome.runtime.openOptionsPage();
        return;
      }
      sendToActiveTab({ type: "SCAN_CURRENT_JOB", scanType: button.dataset.scan });
    });
  });
}

function renderAuthStatus(profile, auth) {
  requiresLogin = Boolean(profile?.backendUrl) && !auth?.authenticated;
  authStatusEl.textContent = profile?.backendUrl
    ? auth?.authenticated
      ? `Logged in${auth.email ? ` as ${auth.email}` : ""}.`
      : "Log in to scan this job."
    : "Local mock mode. Add a backend URL to use authenticated scans.";
  loginButton.hidden = !requiresLogin;
  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.disabled = requiresLogin;
  });
}

function renderCredits(credits) {
  creditsRemaining.textContent = credits.remaining;
  creditsPlan.textContent = `${credits.plan.replace("_", " ")} plan`;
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
