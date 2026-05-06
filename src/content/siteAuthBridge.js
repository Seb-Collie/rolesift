(function () {
  if (window.__ROLESIFT_SITE_AUTH_BRIDGE__) return;
  window.__ROLESIFT_SITE_AUTH_BRIDGE__ = true;

  const SESSION_KEY = "rolesift_supabase_session";
  const PROFILE_KEY = "rolesift_profile";
  const JOB_FIT_PROFILE_KEY = "rolesift_job_fit_profile";
  const LEGACY_SESSION_KEY = "role" + "check_supabase_session";
  const LEGACY_PROFILE_KEY = "role" + "check_profile";
  const LEGACY_JOB_FIT_PROFILE_KEY = "role" + "check_job_fit_profile";
  // TODO(brand-rename): replace this legacy Vercel preview URL after the RoleSift production domain is configured.
  const DEFAULT_PRODUCTION_ORIGIN = "https://rolecheck-five.vercel.app";
  const SYNC_INTERVAL_MS = 1500;
  let lastFingerprint = "";
  let lastProfileContextFingerprint = "";
  let syncInFlight = false;

  syncAuthSession();
  window.addEventListener("focus", syncAuthSession);
  window.addEventListener("rolesift-local-profile-context-updated", syncAuthSession);
  document.addEventListener("visibilitychange", syncAuthSession);
  window.setInterval(syncAuthSession, SYNC_INTERVAL_MS);

  async function syncAuthSession() {
    if (syncInFlight) return;
    syncInFlight = true;
    try {
      if (!await isRoleSiftSite()) return;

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
      const data = await chrome.storage.local.get([PROFILE_KEY, LEGACY_PROFILE_KEY]);
      const backendUrl = data?.[PROFILE_KEY]?.backendUrl || data?.[LEGACY_PROFILE_KEY]?.backendUrl || "";
      return new URL(backendUrl).origin.replace(/\/$/, "");
    } catch {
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
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage(message).catch(() => {});
  }
})();
