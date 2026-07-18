#!/usr/bin/env node

const port = Number(process.argv[2] || 9222);
const extensionId = String(process.argv[3] || "").trim();
const backend = String(process.argv[4] || "https://rolecheck-seven.vercel.app").replace(/\/$/, "");

if (!Number.isInteger(port) || port <= 0 || !/^[a-p]{32}$/.test(extensionId) || backend !== "https://rolecheck-seven.vercel.app") {
  console.error("Usage: start-extension-service-worker <cdp-port> <extension-id> [https://rolecheck-seven.vercel.app]");
  process.exit(1);
}

main().catch((error) => {
  console.error(error?.message || error);
  process.exit(1);
});

async function main() {
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
  if (!page) throw new Error("No page CDP target is available to start the extension worker");
  const cdp = await connect(page.webSocketDebuggerUrl);
  try {
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.startWorker", { scopeURL: `chrome-extension://${extensionId}/` });
    const worker = await waitForWorker();
    const workerCdp = await connect(worker.webSocketDebuggerUrl);
    try {
      const response = await workerCdp.send("Runtime.evaluate", {
        expression: `(async () => {
          const manifest = chrome.runtime.getManifest();
          const hostPattern = ${JSON.stringify(backend + "/*")};
          const developerBuild = Boolean(self.RoleSiftShared?.extensionAllowsDeveloperBackendControls?.(manifest));
          if (!developerBuild || !(manifest.host_permissions || []).includes(hostPattern)) {
            throw new Error('Loaded extension is not the isolated private QA build');
          }
          const data = await chrome.storage.local.get('rolesift_profile');
          const profile = data?.rolesift_profile || {};
          await chrome.storage.local.set({ rolesift_profile: { ...profile, backendUrl: ${JSON.stringify(backend)}, backendUrlMode: 'custom' } });
          return true;
        })()`,
        awaitPromise: true,
        returnByValue: true
      });
      if (response.exceptionDetails || response.result?.value !== true) {
        throw new Error(response.exceptionDetails?.exception?.description || "Could not set isolated acceptance backend");
      }
      console.log(JSON.stringify({ started: true, extensionId, port, backend }));
    } finally {
      workerCdp.close();
    }
  } finally {
    cdp.close();
  }
}

async function waitForWorker() {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
    const worker = targets.find((target) => target.type === "service_worker" && target.url === `chrome-extension://${extensionId}/src/background/index.js`);
    if (worker?.webSocketDebuggerUrl) return worker;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Extension service worker did not start");
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let requestId = 0;
    const timeout = setTimeout(() => reject(new Error("Timed out connecting to the browser CDP target")), 5000);
    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      resolve({
        send(method, params = {}) {
          return new Promise((resolveRequest, rejectRequest) => {
            const id = ++requestId;
            pending.set(id, { resolve: resolveRequest, reject: rejectRequest });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { socket.close(); }
      });
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data || "{}"));
      if (!message.id || !pending.has(message.id)) return;
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message || "CDP request failed"));
      else request.resolve(message.result || {});
    });
    socket.addEventListener("error", () => reject(new Error("Browser CDP WebSocket error")));
  });
}
