#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const port = Number(process.env.ROLESIFT_DIAGNOSTIC_CDP_PORT || process.argv[2] || 9250);
const base = `http://127.0.0.1:${port}`;
const sourceFiles = [
  "src/lib/domainPolicy.js",
  "src/lib/jobMetadata.js",
  "src/lib/shared.js",
  "src/lib/scanContext.js",
  "src/content/currentJobScan.js"
];

class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 0;
    this.pending = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.url);
    await new Promise((resolveOpen, rejectOpen) => {
      this.socket.onopen = resolveOpen;
      this.socket.onerror = rejectOpen;
    });
    this.socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result || {});
    };
    return this;
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolveSend, rejectSend) => {
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket?.close();
  }
}

async function evaluate(client, expression) {
  const response = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Evaluation failed");
  }
  return response.result?.value;
}

const targetsResponse = await fetch(`${base}/json/list`);
if (!targetsResponse.ok) throw new Error(`Could not read CDP targets from port ${port}`);
const target = (await targetsResponse.json()).find((item) =>
  item.type === "page" && /^https:\/\/www\.linkedin\.com\/jobs\/view\/\d+/.test(item.url || "")
);
if (!target?.webSocketDebuggerUrl) throw new Error("LinkedIn direct-job target not found");

const client = await new CdpClient(target.webSocketDebuggerUrl).connect();
try {
  for (const file of sourceFiles) {
    const source = await readFile(resolve(file), "utf8");
    await evaluate(client, `${source}\n//# sourceURL=rolesift-diagnostic/${file}`);
  }
  const result = await evaluate(client, `(async () => {
    const clean = (value) => String(value || "").replace(/\\u00a0/g, " ").replace(/[ \\t]+/g, " ").replace(/\\n{3,}/g, "\\n\\n").trim();
    const api = window.RoleSiftCurrentJobScan;
    const selectors = [
      "#job-details",
      ".jobs-description-content__text",
      ".jobs-description-content",
      ".jobs-description",
      ".show-more-less-html__markup"
    ];
    const startedAt = performance.now();
    const extracted = await api.extractCurrentJobForScanWithReadinessWait({
      url: location.href,
      readinessWaitMaxMs: 1200,
      readinessWaitPollMs: 120
    });
    const elapsedMs = Math.round(performance.now() - startedAt);
    const job = extracted?.job || {};
    const readiness = extracted?.readiness || {};
    const description = clean(job.description || job.rawText || "");
    return {
      url: location.href,
      readyState: document.readyState,
      bodyChars: clean(document.body?.innerText || "").length,
      iframeCount: document.querySelectorAll("iframe").length,
      selectorCounts: selectors.map((selector) => ({
        selector,
        count: document.querySelectorAll(selector).length,
        maxChars: Math.max(0, ...Array.from(document.querySelectorAll(selector)).map((node) => clean(node.innerText || node.textContent || "").length))
      })),
      elapsedMs,
      ok: Boolean(extracted?.ok),
      code: extracted?.code || "",
      title: job.title || "",
      company: job.company || "",
      location: job.location || "",
      descriptionChars: description.length,
      selectedJobId: job.selectedJobId || job.currentJobIdFromUrl || readiness.currentJobIdFromUrl || "",
      selectedExtractionPath: job.selectedExtractionPath || readiness.selectedExtractionPath || "",
      finalValidationCode: readiness.finalValidationCode || "",
      finalValidationReason: readiness.finalValidationReason || "",
      aboutTheJobFound: Boolean(readiness.aboutTheJobFound),
      candidateCount: Number(readiness.candidateContainerCount || readiness.candidateCount || 0),
      readinessWaitAttempted: Boolean(readiness.readinessWaitAttempted),
      backendCallAttempted: Boolean(extracted?.backendCallAttempted),
      creditReservationReached: Boolean(extracted?.creditReservationReached)
    };
  })()`);
  console.log(JSON.stringify(result, null, 2));
} finally {
  client.close();
}
