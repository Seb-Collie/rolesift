(function () {
  if (window.__ROLECHECK_SITE_AUTH_BRIDGE__) return;
  window.__ROLECHECK_SITE_AUTH_BRIDGE__ = true;

  const SESSION_KEY = "rolecheck_supabase_session";
  const SYNC_INTERVAL_MS = 1500;
  let lastFingerprint = "";

  syncAuthSession();
  window.addEventListener("focus", syncAuthSession);
  document.addEventListener("visibilitychange", syncAuthSession);
  window.setInterval(syncAuthSession, SYNC_INTERVAL_MS);

  function syncAuthSession() {
    if (!isRoleCheckSite()) return;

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
  }

  function isRoleCheckSite() {
    const hostname = window.location.hostname;
    const pathname = window.location.pathname;
    if (hostname === "rolecheck-five.vercel.app") return true;
    if ((hostname === "127.0.0.1" || hostname === "localhost") && (pathname === "/" || pathname.startsWith("/site/"))) return true;
    return Boolean(document.querySelector("script[src*='site/app.js'], script[src*='/site/app.js']"));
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
