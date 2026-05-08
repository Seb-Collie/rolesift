(function () {
  if (window.__ROLESIFT_SITE_AUTH_BRIDGE__ && typeof window.__ROLESIFT_SITE_AUTH_BRIDGE_DISPOSE__ === "function") {
    try {
      window.__ROLESIFT_SITE_AUTH_BRIDGE_DISPOSE__("site auth bridge reinjected");
    } catch {
      // Existing bridge cleanup is best-effort.
    }
  }
  window.__ROLESIFT_SITE_AUTH_BRIDGE__ = true;

  const SESSION_KEY = "rolesift_supabase_session";
  const PROFILE_KEY = "rolesift_profile";
  const JOB_FIT_PROFILE_KEY = "rolesift_job_fit_profile";
  const LEGACY_SESSION_KEY = "role" + "check_supabase_session";
  const LEGACY_PROFILE_KEY = "role" + "check_profile";
  const LEGACY_JOB_FIT_PROFILE_KEY = "role" + "check_job_fit_profile";
  const DEFAULT_PRODUCTION_ORIGIN = "https://rolesift.com";
  const PRODUCTION_ORIGINS = [
    DEFAULT_PRODUCTION_ORIGIN,
    "https://www.rolesift.com"
  ];
  const SYNC_INTERVAL_MS = 1500;
  let lastFingerprint = "";
  let lastProfileContextFingerprint = "";
  let syncInFlight = false;
  let bridgeDisposed = false;
  let bridgeDisposedLogWritten = false;
  let bridgeIntervalId = null;
  const bridgeListeners = new Set();

  window.__ROLESIFT_SITE_AUTH_BRIDGE_DISPOSE__ = markBridgeDisposed;

  scheduleSyncAuthSession();
  addBridgeEventListener(window, "focus", scheduleSyncAuthSession);
  addBridgeEventListener(window, "rolesift-local-profile-context-updated", scheduleSyncAuthSession);
  addBridgeEventListener(document, "visibilitychange", scheduleSyncAuthSession);
  bridgeIntervalId = window.setInterval(scheduleSyncAuthSession, SYNC_INTERVAL_MS);

  function scheduleSyncAuthSession() {
    if (bridgeDisposed) return;
    void syncAuthSession().catch(handleBridgeError);
  }

  async function syncAuthSession() {
    if (bridgeDisposed || syncInFlight) return;
    if (!isExtensionContextValid()) {
      markBridgeDisposed("runtime unavailable before auth sync");
      return;
    }
    syncInFlight = true;
    try {
      if (!await isRoleSiftSite()) return;
      if (bridgeDisposed) return;

      const session = readSiteSession();
      if (!session?.access_token) {
        if (lastFingerprint !== "logged-out") {
          lastFingerprint = "logged-out";
          sendRuntimeMessage({
            type: "CLEAR_SITE_AUTH_SESSION",
            backendUrl: window.location.origin
          });
        }
        return;
      }

      const safeSession = sanitizeSession(session);
      syncProfileContext(safeSession);
      const fingerprint = [
        safeSession.access_token,
        safeSession.refresh_token,
        safeSession.expires_at,
        safeSession.user?.id
      ].filter(Boolean).join("|");

      if (!fingerprint || fingerprint === lastFingerprint) return;
      lastFingerprint = fingerprint;

      sendRuntimeMessage({
        type: "SYNC_SITE_AUTH_SESSION",
        backendUrl: window.location.origin,
        session: safeSession
      });
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markBridgeDisposed("auth sync invalidated");
        return;
      }
      throw error;
    } finally {
      syncInFlight = false;
    }
  }

  function syncProfileContext(session) {
    const context = readLocalProfileContext(session);
    const fingerprint = [
      session.user?.id || "",
      context.jobFitProfileUpdatedAt || "",
      context.jobFitProfile ? JSON.stringify(context.jobFitProfile).slice(0, 160) : "",
      context.clearCvText ? "clear-cv" : ""
    ].join("|");
    if (fingerprint === lastProfileContextFingerprint) return;
    lastProfileContextFingerprint = fingerprint;
    sendRuntimeMessage({
      type: "SYNC_SITE_PROFILE_CONTEXT",
      backendUrl: window.location.origin,
      profileContext: context
    });
  }

  async function isRoleSiftSite() {
    const hostname = window.location.hostname;
    const pathname = window.location.pathname;
    const origin = window.location.origin.replace(/\/$/, "");
    if (PRODUCTION_ORIGINS.includes(origin)) return true;
    if (isLocalSite(hostname, pathname)) return true;
    if (origin === await configuredBackendOrigin()) return true;
    return Boolean(document.querySelector("script[src*='site/app.js'], script[src*='/site/app.js']"));
  }

  function isLocalSite(hostname, pathname) {
    return (hostname === "127.0.0.1" || hostname === "localhost") && (pathname === "/" || pathname.startsWith("/site/"));
  }

  async function configuredBackendOrigin() {
    if (!isExtensionContextValid() || typeof chrome === "undefined" || !chrome.storage?.local) {
      markBridgeDisposed("storage unavailable");
      return "";
    }
    try {
      const data = await chrome.storage.local.get([PROFILE_KEY, LEGACY_PROFILE_KEY]);
      const backendUrl = data?.[PROFILE_KEY]?.backendUrl || data?.[LEGACY_PROFILE_KEY]?.backendUrl || "";
      return new URL(backendUrl).origin.replace(/\/$/, "");
    } catch (error) {
      if (isExtensionInvalidatedError(error)) markBridgeDisposed("storage invalidated");
      return "";
    }
  }

  function readSiteSession() {
    try {
      const current = JSON.parse(window.localStorage.getItem(SESSION_KEY) || "null");
      if (current) return current;
      const legacy = JSON.parse(window.localStorage.getItem(LEGACY_SESSION_KEY) || "null");
      if (legacy) {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(legacy));
        window.localStorage.removeItem(LEGACY_SESSION_KEY);
      }
      return legacy;
    } catch {
      return null;
    }
  }

  function readLocalProfileContext(session) {
    const userId = session?.user?.id || "";
    const context = {};
    try {
      let savedProfile = JSON.parse(window.localStorage.getItem(JOB_FIT_PROFILE_KEY) || "null");
      if (!savedProfile) {
        savedProfile = JSON.parse(window.localStorage.getItem(LEGACY_JOB_FIT_PROFILE_KEY) || "null");
        if (savedProfile) {
          window.localStorage.setItem(JOB_FIT_PROFILE_KEY, JSON.stringify(savedProfile));
          window.localStorage.removeItem(LEGACY_JOB_FIT_PROFILE_KEY);
        }
      }
      if (savedProfile?.profile_json && (!savedProfile.user_id || !userId || savedProfile.user_id === userId)) {
        context.jobFitProfile = savedProfile.profile_json;
        context.jobFitProfileUpdatedAt = String(savedProfile.updated_at || "");
      }
      context.clearCvText = true;
    } catch {
      // Ignore malformed local profile data; the website can recreate it after review and consent.
    }
    return context;
  }

  function sanitizeSession(session) {
    return {
      access_token: String(session.access_token || ""),
      refresh_token: String(session.refresh_token || ""),
      expires_at: Number(session.expires_at || 0),
      expires_in: Number(session.expires_in || 3600),
      user: sanitizeUser(session.user)
    };
  }

  function sanitizeUser(user) {
    if (!user?.id) return null;
    return {
      id: String(user.id),
      user_metadata: sanitizeMetadata(user.user_metadata)
    };
  }

  function sanitizeMetadata(metadata) {
    if (!metadata || typeof metadata !== "object") return {};
    const allowedKeys = ["display_name", "full_name", "name"];
    return allowedKeys.reduce((next, key) => {
      if (metadata[key]) next[key] = String(metadata[key]).slice(0, 120);
      return next;
    }, {});
  }

  function sendRuntimeMessage(message) {
    void safeRuntimeMessage(message).catch(handleBridgeError);
  }

  async function safeRuntimeMessage(message) {
    if (!isExtensionContextValid() || typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      markBridgeDisposed("runtime unavailable");
      return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
    }
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markBridgeDisposed("runtime message invalidated");
        return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      }
      throw error;
    }
  }

  function addBridgeEventListener(node, type, handler) {
    try {
      node?.addEventListener?.(type, handler);
      if (node) bridgeListeners.add({ node, type, handler });
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markBridgeDisposed("bridge listener invalidated");
        return;
      }
      throw error;
    }
  }

  function removeBridgeEventListeners() {
    bridgeListeners.forEach((listener) => {
      try {
        listener.node?.removeEventListener?.(listener.type, listener.handler);
      } catch {
        // Ignore teardown errors.
      }
    });
    bridgeListeners.clear();
  }

  function markBridgeDisposed(reason = "extension context invalidated") {
    if (bridgeDisposed) return;
    bridgeDisposed = true;
    if (bridgeIntervalId !== null) {
      try {
        window.clearInterval(bridgeIntervalId);
      } catch {
        // Ignore teardown errors.
      }
    }
    bridgeIntervalId = null;
    removeBridgeEventListeners();
    window.__ROLESIFT_SITE_AUTH_BRIDGE__ = false;
    if (bridgeDebugEnabled() && !bridgeDisposedLogWritten) {
      bridgeDisposedLogWritten = true;
      try {
        console.info("RoleSift content script disposed: extension context invalidated", { reason });
      } catch {
        // Debug logging must never affect page behaviour.
      }
    }
  }

  function handleBridgeError(error) {
    if (isExtensionInvalidatedError(error)) {
      markBridgeDisposed("bridge async flow invalidated");
      return;
    }
    try {
      console.warn("[RoleSift] Site auth bridge error", error);
    } catch {
      // Ignore logging errors.
    }
  }

  function isExtensionContextValid() {
    try {
      return Boolean(
        typeof chrome !== "undefined" &&
        chrome.runtime &&
        chrome.runtime.id
      );
    } catch {
      return false;
    }
  }

  function isExtensionInvalidatedError(error) {
    try {
      const message = String(error?.message || error || "").toLowerCase();
      return (
        message.includes("extension context invalidated") ||
        message.includes("extension context was invalidated") ||
        message.includes("receiving end does not exist") ||
        message.includes("the message port closed before a response was received")
      );
    } catch {
      return true;
    }
  }

  function bridgeDebugEnabled() {
    try {
      return window.localStorage?.getItem("rolesift_debug_overlay") === "true";
    } catch {
      return false;
    }
  }
})();
