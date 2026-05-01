const creditsRemaining = document.getElementById("creditsRemaining");
const creditsPlan = document.getElementById("creditsPlan");
const statusEl = document.getElementById("status");

init();

async function init() {
  const bootstrap = await chrome.runtime.sendMessage({ type: "GET_BOOTSTRAP" });
  if (bootstrap?.ok) renderCredits(bootstrap.credits);

  document.getElementById("optionsButton").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById("openPanel").addEventListener("click", () => {
    sendToActiveTab({ type: "OPEN_PANEL" });
  });

  document.querySelectorAll("[data-scan]").forEach((button) => {
    button.addEventListener("click", () => {
      sendToActiveTab({ type: "SCAN_CURRENT_JOB", scanType: button.dataset.scan });
    });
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
