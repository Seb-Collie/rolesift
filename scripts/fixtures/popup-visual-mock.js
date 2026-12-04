/* Deterministic browser-only state for visual acceptance of the packaged popup.
 * This file is never copied into the release package and never calls a backend.
 */
(() => {
  const listeners = [];
  const memory = {};
  let scanAttempts = 0;
  let completedScans = Number(new URLSearchParams(location.search).get("used") || 0);

  function scenario() {
    const params = new URLSearchParams(location.search || "");
    return {
      target: params.get("target") || "linkedin",
      state: params.get("state") || "ready"
    };
  }

  function targetUrl() {
    const { target } = scenario();
    if (target === "approved") return "http://127.0.0.1:4174/approved-role.html";
    if (target === "unknown") return "https://jobs.unreviewed-example.test/graduate-analyst";
    return "https://www.linkedin.com/jobs/view/1234567890/";
  }

  function accountStatus(credits = 34) {
    const free = new URLSearchParams(location.search).get("plan") === "free";
    const monthly = new URLSearchParams(location.search).get("plan") === "monthly";
    return {
      ok: true,
      plan: free ? "free" : monthly ? "pro" : "plus",
      planKey: free ? "free" : monthly ? "pro" : "plus",
      planDisplayName: free ? "Free" : monthly ? "Pro" : "Plus",
      scanQuota: monthly ? { limit: 200, used: completedScans, reserved: 0, remaining: 200 - completedScans, periodStart: "2026-12-01T00:00:00Z", periodEnd: "2027-01-01T00:00:00Z" } : null,
      profile_complete: true,
      allowed_scan_types: free ? ["quick"] : ["quick", "full_cv", "deep"],
      credit_allowance: free ? 8 : 60,
      credits_remaining: free ? Math.min(credits, 8) : credits,
      scan_costs: { quick: 2, full_cv: 5, deep: 10 },
      user: { display_name: "Release QA" }
    };
  }

  function bootstrap() {
    const { state } = scenario();
    if (state === "expired") {
      return {
        ok: true,
        profile: { backendUrl: "http://127.0.0.1:4174" },
        auth: { authenticated: false },
        backendAvailable: true,
        backendError: "AUTHENTICATION_REQUIRED",
        accountStatus: null,
        savedScanHandoffs: []
      };
    }
    const savedScanHandoffs = state === "stale"
      ? [{
          scanResultId: "visual-stale-scan",
          requestId: "visual-stale-request",
          userId: "visual-user",
          scanType: "full",
          creditsCharged: 5,
          completedAt: Date.now(),
          jobIdentityFingerprint: "visual-old-job"
        }]
      : [];
    return {
      ok: true,
      profile: { backendUrl: "http://127.0.0.1:4174" },
      auth: { authenticated: true, userId: "visual-user", displayName: "Release QA" },
      backendAvailable: true,
      backendError: "",
      accountStatus: accountStatus(),
      scanAllowance: { creditAllowance: 40, creditsRemaining: 34 },
      savedScanHandoffs
    };
  }

  function successfulResult(message) {
    const cost = { quick: 2, full: 5, full_cv: 5, deep: 10 }[message.scanType];
    return {
      ok: true,
      scanContext: message.scanContext,
      result: {
        scanType: message.scanType,
        verdict: "apply",
        decision: "apply",
        overallScore: 82,
        fitBand: "Strong fit",
        confidence: "High",
        summary: "The pasted evidence aligns well with the role. Confirm the salary and working pattern before applying.",
        recommendedNextStep: "Tailor the opening profile and apply.",
        biggestBlocker: "The advert does not state the salary range.",
        topReasons: [
          "Strong match on analysis and stakeholder communication.",
          "The experience level is suitable for an early-career applicant.",
          "The location and working pattern are compatible."
        ],
        scores: { skills: 84, experience: 80, logistics: 82 },
        roleSiftMeta: {
          scanResultId: "visual-scan-result",
          requestId: message.requestId,
          settlementState: "saved",
          creditsCharged: cost,
          scanQuality: "manual_paste"
        }
      },
      accountStatus: accountStatus(29),
      serverUsage: { creditAllowance: 40, creditsRemaining: 29 },
      cost,
      backendScan: false,
      cached: false
    };
  }

  async function handleMessage(message = {}) {
    if (message.type === "GET_BOOTSTRAP") return bootstrap();
    if (message.type === "REFRESH_ACCOUNT_STATUS") return { ...bootstrap(), ok: true };
    if (message.type === "GET_ACTIVE_TAB_CONTEXT") {
      return { ok: true, tabId: 41, windowId: 7, url: targetUrl() };
    }
    if (message.type === "GET_PENDING_MANUAL_SELECTION") return { ok: true, selection: null };
    if (message.type === "ACK_SAVED_SCAN_HANDOFF") return { ok: true, savedScanHandoffs: [] };
    if (message.type === "SCAN_JOB") {
      scanAttempts += 1;
      globalThis.__rolesiftVisualLastScanType = message.scanType;
      globalThis.__rolesiftVisualScanAttempts = scanAttempts;
      await new Promise((resolve) => setTimeout(resolve, 700));
      if ((scenario().state === "fail-once" && scanAttempts === 1) ||
          (scenario().state === "fail-full-once" && message.scanType === "full" && scanAttempts === 2)) {
        return {
          ok: false,
          code: "SCAN_TRANSPORT_FAILED",
          error: "The analysis service did not respond. No credits were used; try again.",
          cost: 0,
          settlementState: "refunded",
          scanContext: message.scanContext
        };
      }
      completedScans += 1;
      return successfulResult(message);
    }
    if (message.type === "AUTH_LOGOUT") return { ok: true };
    return { ok: true };
  }

  function storageArea() {
    return {
      async get(keys) {
        if (keys == null) return { ...memory };
        const wanted = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(wanted.filter((key) => key in memory).map((key) => [key, memory[key]]));
      },
      async set(values) { Object.assign(memory, values || {}); },
      async remove(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete memory[key];
      }
    };
  }

  const chromeMock = {
    runtime: {
      id: "visualacceptancevisualacceptance12",
      getManifest: () => ({ version: "0.1.38", permissions: ["storage", "identity", "activeTab", "scripting", "sidePanel"] }),
      getURL: (path = "") => new URL(String(path).replace(/^\//, ""), location.href).href,
      sendMessage: handleMessage,
      openOptionsPage: async () => {},
      onMessage: { addListener(listener) { listeners.push(listener); } },
      lastError: null
    },
    tabs: {
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
      query: async () => [{ id: 41, windowId: 7, active: true, url: targetUrl(), pendingUrl: "" }],
      sendMessage: async (_tabId, message) => message?.type === "GET_SCAN_CONTEXT"
        ? { ok: true, detected: true, title: "Graduate Analyst", company: "Approved Employer", location: "London", hasSelection: false }
        : { ok: true },
      create: async () => ({}),
      update: async () => ({})
    },
    scripting: { executeScript: async () => [] },
    storage: { local: storageArea(), session: storageArea() },
    permissions: {
      contains: async () => false,
      request: async () => false,
      remove: async () => true
    },
    sidePanel: { open: async () => {}, setOptions: async () => {} },
    identity: { launchWebAuthFlow: (_details, callback) => callback?.("") }
  };

  if (globalThis.chrome && typeof globalThis.chrome === "object") {
    Object.assign(globalThis.chrome, chromeMock);
  } else {
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      enumerable: true,
      value: chromeMock
    });
  }
})();
