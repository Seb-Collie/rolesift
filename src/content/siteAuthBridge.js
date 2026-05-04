(function () {
  if (window.__ROLECHECK_SITE_AUTH_BRIDGE__) return;
  window.__ROLECHECK_SITE_AUTH_BRIDGE__ = true;

  const SESSION_KEY = "rolecheck_supabase_session";
  const PROFILE_KEY = "rolecheck_profile";
  const DEFAULT_PRODUCTION_ORIGIN = "https://rolecheck-five.vercel.app";
  const SYNC_INTERVAL_MS = 1500;
  let lastFingerprint = "";
  let syncInFlight = false;

  syncAuthSession();
  window.addEventListener("focus", syncAuthSession);
  document.addEventListener("visibilitychange", syncAuthSession);
  window.setInterval(syncAuthSession, SYNC_INTERVAL_MS);

  async function syncAuthSession() {
    if (syncInFlight) return;
    syncInFlight = true;
    try {
      if (!await isRoleCheckSite()) return;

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
    } finally {
      syncInFlight = false;
    }
  }

  async function isRoleCheckSite() {
    const hostname = window.location.hostname;
    const pathname = window.location.pathname;
    const origin = window.location.origin.replace(/\/$/, "");
    if (origin === DEFAULT_PRODUCTION_ORIGIN) return true;
    if (isLocalSite(hostname, pathname)) return true;
    if (origin === await configuredBackendOrigin()) return true;
    return Boolean(document.querySelector("script[src*='site/app.js'], script[src*='/site/app.js']"));
  }

  function isLocalSite(hostname, pathname) {
    return (hostname === "127.0.0.1" || hostname === "localhost") && (pathname === "/" || pathname.startsWith("/site/"));
  }

  async function configuredBackendOrigin() {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return "";
    try {
      const data = await chrome.storage.local.get(PROFILE_KEY);
      const backendUrl = data?.[PROFILE_KEY]?.backendUrl || "";
      return new URL(backendUrl).origin.replace(/\/$/, "");
    } catch {
      return "";
    }
  }

  function readSiteSession() {
    try {
      return JSON.parse(window.localStorage.getItem(SESSION_KEY) || "null");
    } catch {
      return null;
    }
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
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage(message).catch(() => {});
  }
})();
