#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const port = Number(process.env.ROLESIFT_ENDURANCE_CDP_PORT || process.argv[2] || 0);
const lifecycleCycles = Number(process.env.ROLESIFT_ENDURANCE_LIFECYCLE_CYCLES || 40);
const fixtureRounds = Number(process.env.ROLESIFT_ENDURANCE_FIXTURE_ROUNDS || 4);
const reloadInterval = Number(process.env.ROLESIFT_ENDURANCE_RELOAD_INTERVAL || 0);
const runnerUrl = String(process.env.ROLESIFT_ENDURANCE_RUNNER_URL || "http://127.0.0.1:8765/scripts/fixtures/scanner-agent-browser/run-all.html");
const cdpBase = `http://127.0.0.1:${port}`;
const startedAt = process.hrtime.bigint();

main().catch((error) => {
  console.error(`Extension lifecycle endurance failed: ${safeMessage(error?.stack || error)}`);
  process.exitCode = 1;
});

async function main() {
  assert.ok(Number.isSafeInteger(port) && port > 0 && port <= 65535,
    "Pass the local Chromium CDP port or set ROLESIFT_ENDURANCE_CDP_PORT.");
  assert.ok(Number.isSafeInteger(lifecycleCycles) && lifecycleCycles >= 1 && lifecycleCycles <= 500);
  assert.ok(Number.isSafeInteger(fixtureRounds) && fixtureRounds >= 1 && fixtureRounds <= 200);
  assert.ok(Number.isSafeInteger(reloadInterval) && reloadInterval >= 0 && reloadInterval <= 500);
  assertLocalRunnerUrl(runnerUrl);

  const initialTargets = await targets();
  const extensionId = discoverExtensionId(initialTargets);
  assert.ok(extensionId, "A loaded RoleSift extension service worker or popup target is required.");
  const scopeUrl = `chrome-extension://${extensionId}/`;
  const popupUrl = `${scopeUrl}src/popup/popup.html`;
  const controllerTarget = initialTargets.find((target) => target.type === "page" && target.webSocketDebuggerUrl && /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(target.url || ""));
  assert.ok(controllerTarget, "A local HTTP page target is required to control service-worker lifecycle.");
  const controller = await new CdpClient(controllerTarget.webSocketDebuggerUrl).connect();
  const lifecycle = {
    popupOpenings: 0,
    popupClosures: 0,
    workerStarts: 0,
    workerStops: 0,
    workerStopObserved: 0,
    workerAutoRestarts: 0,
    extensionReloads: 0,
    storagePersistenceChecks: 0,
    popupErrors: 0,
    maxPopupHeapBytes: 0
  };
  try {
    await controller.send("ServiceWorker.enable");
    for (let cycle = 0; cycle < lifecycleCycles; cycle += 1) {
      if (cycle === 0 || (cycle + 1) % 5 === 0) console.log(`Lifecycle cycle ${cycle + 1}/${lifecycleCycles}`);
      const marker = `cycle-${cycle}`;
      const { target: popupTarget, client: popup } = await openReadyPopup(popupUrl);
      lifecycle.popupOpenings += 1;
      try {
        await popup.send("Performance.enable");
        const state = await evaluate(popup, `(async () => {
          const manifest = chrome.runtime.getManifest();
          await chrome.storage.local.set({ rolesift_endurance_probe: { marker: ${JSON.stringify(marker)}, cycle: ${cycle} } });
          const stored = await chrome.storage.local.get('rolesift_endurance_probe');
          return {
            title: document.title,
            version: manifest.version,
            marker: stored?.rolesift_endurance_probe?.marker || '',
            popupReady: Boolean(document.getElementById('signedOutPanel')),
            runtimeId: chrome.runtime.id
          };
        })()`);
        assert.equal(state.runtimeId, extensionId);
        assert.equal(state.marker, marker);
        assert.equal(state.popupReady, true);
        assert.match(state.version, /^\d+\.\d+\.\d+$/);
        lifecycle.storagePersistenceChecks += 1;
        const metrics = await popup.send("Performance.getMetrics");
        const heap = Number(metrics.metrics?.find((metric) => metric.name === "JSHeapUsedSize")?.value || 0);
        lifecycle.maxPopupHeapBytes = Math.max(lifecycle.maxPopupHeapBytes, heap);
        const workerTarget = await waitForTarget((target) => target.type === "service_worker" && target.url.startsWith(scopeUrl));
        lifecycle.workerStarts += 1;
        const worker = await new CdpClient(workerTarget.webSocketDebuggerUrl).connect();
        try {
          const stored = await evaluate(worker, "chrome.storage.local.get('rolesift_endurance_probe')");
          assert.equal(stored?.rolesift_endurance_probe?.marker, marker);
        } finally {
          worker.close();
        }
      } catch (error) {
        lifecycle.popupErrors += 1;
        throw error;
      } finally {
        popup.close();
        await closeTarget(popupTarget.id);
        lifecycle.popupClosures += 1;
      }

      await controller.send("ServiceWorker.stopAllWorkers");
      lifecycle.workerStops += 1;
      if (await observeNoTarget((target) => target.type === "service_worker" && target.url.startsWith(scopeUrl))) {
        lifecycle.workerStopObserved += 1;
      } else {
        lifecycle.workerAutoRestarts += 1;
      }

      if (reloadInterval > 0 && (cycle + 1) % reloadInterval === 0 && cycle + 1 < lifecycleCycles) {
        const { target: reloadTarget, client: reloadPopup } = await openReadyPopup(popupUrl);
        try {
          await evaluate(reloadPopup, "chrome.runtime.reload(); true", { awaitPromise: false }).catch(() => null);
        } finally {
          reloadPopup.close();
          await closeTarget(reloadTarget.id).catch(() => null);
        }
        lifecycle.extensionReloads += 1;
        await wait(150);
      }
    }

    const fixture = await runFixtureEndurance();
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const summary = {
      schemaVersion: 1,
      status: "passed",
      extensionId,
      lifecycleCycles,
      fixtureRounds,
      reloadInterval,
      fixtureExecutions: fixtureRounds * fixture.fixtureCount,
      durationMs: Number(durationMs.toFixed(3)),
      lifecycle,
      fixture
    };
    writeSummary(summary);
    console.log(`Extension lifecycle endurance passed (${lifecycleCycles} lifecycle cycles, ${summary.fixtureExecutions} fixture executions).`);
    console.log(JSON.stringify(summary));
  } finally {
    controller.close();
  }
}

async function runFixtureEndurance() {
  let runnerTarget = (await targets()).find((target) => target.type === "page" && target.url === runnerUrl);
  if (!runnerTarget) runnerTarget = await createTarget(runnerUrl);
  const runner = await new CdpClient(runnerTarget.webSocketDebuggerUrl).connect();
  let fixtureCount = 0;
  let maxHeapBytes = 0;
  const roundDurationsMs = [];
  try {
    await runner.send("Performance.enable");
    for (let round = 0; round < fixtureRounds; round += 1) {
      console.log(`Fixture round ${round + 1}/${fixtureRounds}`);
      const roundStartedAt = Date.now();
      const result = await withTimeout(evaluate(runner, `(async () => {
        await runAllFixtures();
        return {
          passed: Number(document.body.dataset.qaPassed || 0),
          total: Number(document.body.dataset.qaTotal || 0),
          running: document.body.dataset.qaRunning || ''
        };
      })()`), 180000, `fixture round ${round + 1}`);
      assert.ok(result.total > 0, `fixture round ${round}: expected at least one fixture`);
      assert.equal(result.passed, result.total, `fixture round ${round}: every local fixture must pass`);
      assert.equal(result.running, "false");
      fixtureCount = result.total;
      roundDurationsMs.push(Date.now() - roundStartedAt);
      const metrics = await runner.send("Performance.getMetrics");
      const heap = Number(metrics.metrics?.find((metric) => metric.name === "JSHeapUsedSize")?.value || 0);
      maxHeapBytes = Math.max(maxHeapBytes, heap);
    }
    return {
      fixtureCount,
      passedExecutions: fixtureRounds * fixtureCount,
      failedExecutions: 0,
      maxHeapBytes,
      roundDurationMs: {
        min: Math.min(...roundDurationsMs),
        max: Math.max(...roundDurationsMs),
        mean: Number((roundDurationsMs.reduce((sum, value) => sum + value, 0) / roundDurationsMs.length).toFixed(3))
      }
    };
  } finally {
    runner.close();
  }
}

function discoverExtensionId(items) {
  for (const target of items) {
    const url = String(target.url || "");
    const match = url.match(/^chrome-extension:\/\/([a-p]{32})\//);
    if (match && (url.endsWith("/src/background/index.js") || url.endsWith("/src/popup/popup.html"))) {
      return match[1];
    }
  }
  return "";
}

async function targets() {
  const response = await fetch(`${cdpBase}/json/list`);
  assert.equal(response.ok, true, `CDP target list failed (${response.status})`);
  return response.json();
}

async function createTarget(url) {
  const response = await fetch(`${cdpBase}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  assert.equal(response.ok, true, `CDP target creation failed (${response.status})`);
  return response.json();
}

async function openReadyPopup(url, attempts = 3) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const target = await createTarget(url);
    const client = await new CdpClient(target.webSocketDebuggerUrl).connect();
    try {
      await waitForEvaluation(client, "Boolean(globalThis.chrome?.runtime?.getManifest && document.getElementById('signedOutPanel'))", 30000);
      return { target, client };
    } catch (error) {
      lastError = error;
      client.close();
      await closeTarget(target.id).catch(() => null);
      await wait(100);
    }
  }
  throw lastError || new Error("Could not open the extension popup.");
}

async function closeTarget(targetId) {
  const response = await fetch(`${cdpBase}/json/close/${encodeURIComponent(targetId)}`);
  assert.equal(response.ok, true, `CDP target close failed (${response.status})`);
}

async function waitForTarget(predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const target = (await targets()).find(predicate);
    if (target?.webSocketDebuggerUrl) return target;
    await wait(25);
  }
  throw new Error("Timed out waiting for a CDP target.");
}

async function observeNoTarget(predicate, timeoutMs = 750) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await targets()).some(predicate)) return true;
    await wait(25);
  }
  return false;
}

async function evaluate(client, expression, options = {}) {
  const response = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: options.awaitPromise !== false,
    returnByValue: true
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Browser evaluation failed.");
  }
  return response.result?.value;
}

async function waitForEvaluation(client, expression, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await evaluate(client, expression)) return;
    } catch {
      // The target may still be replacing about:blank with the requested page.
    }
    await wait(25);
  }
  throw new Error("Timed out waiting for the extension popup to become ready.");
}

class CdpClient {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.sequence = 0;
    this.pending = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.webSocketUrl);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Timed out connecting to CDP.")), 5000);
      this.socket.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP WebSocket failed.")); }, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data || "{}"));
      if (!message.id || !this.pending.has(message.id)) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || "CDP request failed."));
      else pending.resolve(message.result || {});
    });
    this.socket.addEventListener("close", () => {
      for (const pending of this.pending.values()) pending.reject(new Error("CDP target closed."));
      this.pending.clear();
    });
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

function assertLocalRunnerUrl(value) {
  const parsed = new URL(value);
  assert.equal(parsed.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost"].includes(parsed.hostname), "Fixture runner must be local.");
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, timeoutMs, label) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms.`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

function writeSummary(summary) {
  const outputDir = path.join(root, "artifacts", "decision-quality", "v1");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, "extension-endurance-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
}

function safeMessage(value) {
  return String(value || "unknown error").replace(/ws:\/\/127\.0\.0\.1:\d+\/[^\s]+/g, "[local-cdp-url]").slice(0, 4000);
}
