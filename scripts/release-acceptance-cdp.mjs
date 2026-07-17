#!/usr/bin/env node

const CDP_PORT = Number(process.env.ROLESIFT_ACCEPTANCE_CDP_PORT || 9241);
const EXTENSION_ID = "acbejamelfjgaknicnlfpdnlbffggfgi";
const CDP_BASE = `http://127.0.0.1:${CDP_PORT}`;
const ACCEPTANCE_LINKEDIN_URLS = [
  "https://www.linkedin.com/jobs/view/4398370231/",
  "https://www.linkedin.com/jobs/view/4428180361/",
  "https://www.linkedin.com/jobs/view/4437729796/",
  "https://www.linkedin.com/jobs/view/4438360217/",
  "https://www.linkedin.com/jobs/view/4438456829/",
  "https://www.linkedin.com/jobs/view/4437583331/",
  "https://www.linkedin.com/jobs/view/4369944424/",
  "https://www.linkedin.com/jobs/view/4440248066/",
  "https://www.linkedin.com/jobs/view/4384074382/",
  "https://www.linkedin.com/jobs/view/4439147688/"
];

class CdpClient {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.sequence = 0;
    this.pending = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.webSocketUrl);
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = reject;
    });
    this.socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result || {});
    };
    return this;
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket?.close();
  }
}

async function targets() {
  const response = await fetch(`${CDP_BASE}/json/list`);
  if (!response.ok) throw new Error(`CDP target list failed: ${response.status}`);
  return response.json();
}

async function targetClient(predicate, label) {
  const target = (await targets()).find(predicate);
  if (!target?.webSocketDebuggerUrl) throw new Error(`${label} target not found`);
  return { target, client: await new CdpClient(target.webSocketDebuggerUrl).connect() };
}

async function evaluate(client, expression, options = {}) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: options.awaitPromise !== false,
    returnByValue: true,
    userGesture: Boolean(options.userGesture)
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Evaluation failed");
  }
  return result.result?.value;
}

async function activateTarget(targetId) {
  const response = await fetch(`${CDP_BASE}/json/activate/${targetId}`);
  if (!response.ok) throw new Error(`Could not activate target ${targetId}: ${response.status}`);
}

async function grantLinkedIn() {
  const { target, client } = await targetClient(
    (item) => item.type === "page" && item.url === `chrome-extension://${EXTENSION_ID}/src/popup/popup.html`,
    "extension popup"
  );
  try {
    await activateTarget(target.id);
    await evaluate(client, `(() => {
      document.getElementById("rolesift-acceptance-permission")?.remove();
      const button = document.createElement("button");
      button.id = "rolesift-acceptance-permission";
      button.textContent = "Allow LinkedIn for acceptance";
      Object.assign(button.style, { position: "fixed", left: "20px", top: "20px", zIndex: 2147483647, width: "260px", height: "52px" });
      button.addEventListener("click", async () => {
        try {
          window.__rolesiftAcceptancePermission = await chrome.permissions.request({ origins: ["https://www.linkedin.com/*"] });
        } catch (error) {
          window.__rolesiftAcceptancePermission = { error: error?.message || String(error) };
        }
      });
      document.body.appendChild(button);
      return true;
    })()`);
    await evaluate(client, `document.getElementById("rolesift-acceptance-permission").click(); true`, { userGesture: true });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const outcome = await evaluate(client, `chrome.permissions.contains({ origins: ["https://www.linkedin.com/*"] })`);
    const callback = await evaluate(client, `window.__rolesiftAcceptancePermission ?? null`);
    console.log(JSON.stringify({ permission: "https://www.linkedin.com/*", granted: Boolean(outcome), callback }));
    if (!outcome) process.exitCode = 2;
  } finally {
    client.close();
  }
}

async function activeLinkedInTab() {
  const { client } = await targetClient(
    (item) => item.type === "service_worker" && item.url.includes(`chrome-extension://${EXTENSION_ID}/`),
    "extension service worker"
  );
  try {
    const tabs = await evaluate(client, `chrome.tabs.query({ active: true, currentWindow: true }).then((items) => items.map((tab) => ({ id: tab.id, url: tab.url, title: tab.title })))`);
    const tab = tabs?.[0];
    if (!tab || !/^https:\/\/www\.linkedin\.com\/jobs\/view\//.test(tab.url || "")) {
      throw new Error(`Active tab is not a LinkedIn direct job: ${tab?.url || "none"}`);
    }
    return tab;
  } finally {
    client.close();
  }
}

function sanitizeExtraction(result, expectedUrl) {
  const job = result?.job || result || {};
  const readiness = result?.readiness || {};
  const debug = result?.debug || {};
  const description = String(job.description || job.rawText || job.jobDescription || result?.jobDescription || "");
  return {
    expectedJobId: String(expectedUrl).match(/\/jobs\/view\/(\d+)/)?.[1] || "",
    ok: Boolean(result?.ok),
    code: result?.code || "",
    title: job.title || result?.title || "",
    company: job.company || result?.company || "",
    location: job.location || result?.location || "",
    descriptionChars: description.length,
    extractionMethod: job.extractionMethod || result?.extractionMethod || readiness.extractionMethod || "",
    selectedJobId: job.selectedJobId || job.currentJobIdFromUrl || result?.selectedJobId || result?.currentJobIdFromUrl || readiness.selectedJobId || readiness.currentJobIdFromUrl || debug.selectedJobId || debug.currentJobIdFromUrl || "",
    backendCallAttempted: Boolean(result?.backendCallAttempted),
    creditReservationReached: Boolean(result?.creditReservationReached),
    topFrameFastPathAttempted: Boolean(result?.topFrameFastPathAttempted || readiness.topFrameFastPathAttempted),
    topFrameFastPathSelected: Boolean(result?.topFrameFastPathSelected || readiness.topFrameFastPathSelected),
    topFrameResponseCount: Number(result?.topFrameResponseCount || readiness.topFrameResponseCount || 0),
    topFrameExtractionTimedOut: Boolean(result?.topFrameExtractionTimedOut || readiness.topFrameExtractionTimedOut),
    allFramesFallbackAttempted: Boolean(result?.allFramesFallbackAttempted || readiness.allFramesFallbackAttempted),
    allFramesFallbackTimedOut: Boolean(result?.allFramesFallbackTimedOut || readiness.allFramesFallbackTimedOut),
    frameAggregationStatus: result?.frameAggregationStatus || job.frameAggregationStatus || readiness.frameAggregationStatus || debug.frameAggregationStatus || "",
    rejectionReasons: result?.frameAggregationRejectionReasons || job.frameAggregationRejectionReasons || readiness.frameAggregationRejectionReasons || debug.frameAggregationRejectionReasons || []
  };
}

async function extractCurrent(options = {}) {
  const linkedInTarget = (await targets()).find(
    (item) => item.type === "page" && /^https:\/\/www\.linkedin\.com\/jobs\/view\//.test(item.url || "")
  );
  if (!linkedInTarget) throw new Error("LinkedIn direct-job page target not found");
  await activateTarget(linkedInTarget.id);
  const tab = await activeLinkedInTab();
  const { client } = await targetClient(
    (item) => item.type === "page" && item.url === `chrome-extension://${EXTENSION_ID}/src/popup/popup.html`,
    "extension popup"
  );
  try {
    const expression = `(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      return tryExtractActiveJobAcrossFrames(tab.id, tab.url);
    })()`;
    const result = await evaluate(client, expression, { userGesture: true });
    const summary = sanitizeExtraction(result, tab.url);
    if (options.print !== false) console.log(JSON.stringify(summary));
    return summary;
  } finally {
    client.close();
  }
}

async function navigateAndExtract(url) {
  if (!/^https:\/\/www\.linkedin\.com\/jobs\/view\/\d+\/?(?:[?#].*)?$/.test(url || "")) {
    throw new Error("navigate-extract requires an exact public LinkedIn direct-job URL");
  }
  const linkedInTarget = (await targets()).find(
    (item) => item.type === "page" && /^https:\/\/www\.linkedin\.com\/jobs\/view\//.test(item.url || "")
  );
  if (!linkedInTarget) throw new Error("LinkedIn direct-job page target not found");
  await activateTarget(linkedInTarget.id);
  const client = await new CdpClient(linkedInTarget.webSocketDebuggerUrl).connect();
  try {
    await client.send("Page.navigate", { url });
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const state = await evaluate(client, `({ readyState: document.readyState, href: location.href })`, { awaitPromise: false });
      if (state?.readyState === "complete" && String(state.href || "").includes("/jobs/view/")) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1750));
  } finally {
    client.close();
  }
  await extractCurrent();
}

async function runRound(label = "round") {
  console.log(JSON.stringify({ round: label, status: "started", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
  for (const url of ACCEPTANCE_LINKEDIN_URLS) await navigateAndExtract(url);
  console.log(JSON.stringify({ round: label, status: "completed", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
}

async function runHistoryRound(label = "history-round") {
  const target = (await targets()).find(
    (item) => item.type === "page" && /https:\/\/www\.linkedin\.com\//.test(item.url || "")
  );
  if (!target) throw new Error("LinkedIn page target with preserved navigation history not found");
  const client = await new CdpClient(target.webSocketDebuggerUrl).connect();
  try {
    const history = await client.send("Page.getNavigationHistory");
    console.log(JSON.stringify({ round: label, status: "started", mode: "preserved-live-session-history", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
    for (const url of ACCEPTANCE_LINKEDIN_URLS) {
      const jobId = url.match(/\/jobs\/view\/(\d+)/)?.[1] || "";
      const entry = (history.entries || []).find((item) => new RegExp(`/jobs/view/${jobId}/?(?:[?#]|$)`).test(item.url || ""));
      if (!entry) throw new Error(`No preserved live history entry for LinkedIn job ${jobId}`);
      await client.send("Page.navigateToHistoryEntry", { entryId: entry.id });
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const state = await evaluate(client, `({ readyState: document.readyState, href: location.href })`, { awaitPromise: false });
        if (state?.readyState === "complete" && new RegExp(`/jobs/view/${jobId}/?(?:[?#]|$)`).test(state.href || "")) break;
      }
      await extractCurrent();
    }
    console.log(JSON.stringify({ round: label, status: "completed", mode: "preserved-live-session-history", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
  } finally {
    client.close();
  }
}

async function runGuestApiRound(label = "guest-api-round") {
  const target = (await targets()).find(
    (item) => item.type === "page" && /https:\/\/www\.linkedin\.com\//.test(item.url || "")
  );
  if (!target) throw new Error("LinkedIn page target not found");
  await activateTarget(target.id);
  const client = await new CdpClient(target.webSocketDebuggerUrl).connect();
  try {
    const frameTree = await client.send("Page.getFrameTree");
    const frameId = frameTree.frameTree?.frame?.id;
    if (!frameId) throw new Error("LinkedIn top frame ID not found");
    console.log(JSON.stringify({ round: label, status: "started", mode: "live-linkedin-guest-api-in-memory", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
    for (const url of ACCEPTANCE_LINKEDIN_URLS) {
      const jobId = url.match(/\/jobs\/view\/(\d+)/)?.[1] || "";
      const response = await fetch(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36" }
      });
      if (!response.ok) throw new Error(`LinkedIn guest API returned ${response.status} for job ${jobId}`);
      const fragment = await response.text();
      if (fragment.length < 1000) throw new Error(`LinkedIn guest API fragment was unexpectedly short for job ${jobId}`);
      await evaluate(client, `history.replaceState({}, "", ${JSON.stringify(`/jobs/view/${jobId}/`)})`, { awaitPromise: false });
      await client.send("Page.setDocumentContent", {
        frameId,
        html: `<!doctype html><html><head><meta charset="utf-8"><base href="https://www.linkedin.com/"></head><body>${fragment}</body></html>`
      });
      await new Promise((resolve) => setTimeout(resolve, 750));
      let summary = await extractCurrent({ print: false });
      if (summary.selectedJobId !== jobId) {
        await new Promise((resolve) => setTimeout(resolve, 750));
        summary = await extractCurrent({ print: false });
      }
      if (!summary.ok || summary.expectedJobId !== jobId || summary.selectedJobId !== jobId) {
        throw new Error(`Exact job identity check failed for LinkedIn job ${jobId}`);
      }
      console.log(JSON.stringify(summary));
    }
    console.log(JSON.stringify({ round: label, status: "completed", mode: "live-linkedin-guest-api-in-memory", pages: ACCEPTANCE_LINKEDIN_URLS.length }));
  } finally {
    client.close();
  }
}

const command = process.argv[2] || "";
if (command === "grant-linkedin") await grantLinkedIn();
else if (command === "extract-current") await extractCurrent();
else if (command === "navigate-extract") await navigateAndExtract(process.argv[3] || "");
else if (command === "round") await runRound(process.argv[3] || "round");
else if (command === "history-round") await runHistoryRound(process.argv[3] || "history-round");
else if (command === "guest-api-round") await runGuestApiRound(process.argv[3] || "guest-api-round");
else throw new Error("Usage: node scripts/release-acceptance-cdp.mjs grant-linkedin|extract-current|navigate-extract <url>|round <label>|history-round <label>|guest-api-round <label>");
