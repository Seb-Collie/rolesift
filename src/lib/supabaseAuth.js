(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const SESSION_KEY = "rolesift_auth_session";
  const LEGACY_SESSION_KEY = "role" + "check_auth_session";

  async function signUp(backendUrl, email, password) {
    validateCredentials(email, password);
    const data = await backendAuthFetch(backendUrl, "/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    if (data.access_token) await saveSession(data);
    return authStateFromData(data);
  }

  async function signIn(backendUrl, email, password) {
    validateCredentials(email, password);
    const data = await backendAuthFetch(backendUrl, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    await saveSession(data);
    return authStateFromData(data);
  }

  async function signOut(backendUrl) {
    const session = await getSession();
    if (session?.access_token && backendUrl) {
      try {
        await backendAuthFetch(backendUrl, "/api/auth/logout", {
          method: "POST",
          headers: { "Authorization": `Bearer ${session.access_token}` },
          body: "{}"
        });
      } catch {
        // Clear the local extension session even if the remote token already expired.
      }
    }
    await clearSession();
    return getAuthState();
  }

  async function getAccessToken(backendUrl) {
    let session = await getSession();
    if (!session?.access_token) return "";

    const expiresAt = Number(session.expires_at || 0);
    if (expiresAt && Date.now() < expiresAt * 1000 - 60_000) return session.access_token;
    if (!session.refresh_token || !backendUrl) return "";

    try {
      const data = await backendAuthFetch(backendUrl, "/api/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      await saveSession(data);
      session = await getSession();
      return session?.access_token || "";
    } catch {
      await clearSession();
      return "";
    }
  }

  async function getAuthState() {
    const session = await getSession();
    const expiresAt = Number(session?.expires_at || 0);
    const expired = Boolean(expiresAt && Date.now() >= expiresAt * 1000);
    return {
      authenticated: Boolean(session?.access_token && !expired),
      displayName: displayNameFromUser(session?.user),
      expiresAt: expiresAt || 0,
      expired
    };
  }

  async function syncSessionFromSite(siteSession, backendUrl = "") {
    validateSiteSession(siteSession);
    await saveSession(siteSession, {
      syncedFromSite: true,
      siteOrigin: String(backendUrl || "").replace(/\/$/, "")
    });
    return getAuthState();
  }

  async function clearSyncedSessionFromSite(backendUrl = "") {
    const session = await getSession();
    const siteOrigin = String(backendUrl || "").replace(/\/$/, "");
    if (session?.syncedFromSite && (!siteOrigin || session.siteOrigin === siteOrigin)) {
      await clearSession();
    }
    return getAuthState();
  }

  async function backendAuthFetch(backendUrl, path, options = {}) {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl) throw new Error("Backend URL is required for extension login.");
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404 && !data.error && !data.error_description && !data.msg && !data.message) {
        throw new Error("RoleSift auth route was not found. Start the backend URL with `npm run dev` or `node server.js`; a static file server cannot handle /api/auth/signup.");
      }
      throw new Error(mapAuthError(data.error || data.error_description || data.msg || data.message || "Supabase auth request failed."));
    }
    return data;
  }

  async function saveSession(data, metadata = {}) {
    const expiresIn = Number(data.expires_in || 3600);
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + expiresIn,
      user: sanitizeUser(data.user),
      ...metadata
    };
    await chrome.storage.local.set({ [SESSION_KEY]: session });
    await chrome.storage.local.remove(LEGACY_SESSION_KEY);
  }

  async function getSession() {
    const data = await chrome.storage.local.get([SESSION_KEY, LEGACY_SESSION_KEY]);
    if (data[SESSION_KEY]) return data[SESSION_KEY];
    if (data[LEGACY_SESSION_KEY]) {
      await chrome.storage.local.set({ [SESSION_KEY]: data[LEGACY_SESSION_KEY] });
      await chrome.storage.local.remove(LEGACY_SESSION_KEY);
    }
    return data[LEGACY_SESSION_KEY] || null;
  }

  async function clearSession() {
    await chrome.storage.local.remove([SESSION_KEY, LEGACY_SESSION_KEY]);
  }

  function authStateFromData(data) {
    return {
      authenticated: Boolean(data.access_token),
      displayName: displayNameFromUser(data.user),
      expiresAt: data.expires_at || 0
    };
  }

  function validateSiteSession(session) {
    if (!session?.access_token || !session?.user?.id) {
      throw new Error("Site session is missing a valid access token.");
    }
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

  function displayNameFromUser(user) {
    const metadata = user?.user_metadata || {};
    return cleanDisplayName(metadata.display_name || metadata.full_name || metadata.name || "");
  }

  function cleanDisplayName(value) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
  }

  function validateCredentials(email, password) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim())) {
      throw new Error("Enter a valid email address.");
    }
    if (String(password || "").length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }
  }

  function mapAuthError(message) {
    const lower = String(message || "").toLowerCase();
    if (lower.includes("already") && lower.includes("registered")) return "That email is already registered. Try logging in instead.";
    if (lower.includes("invalid email")) return "Enter a valid email address.";
    if (lower.includes("password") && (lower.includes("weak") || lower.includes("at least") || lower.includes("short"))) return "Password is too weak. Use at least 8 characters.";
    if (lower.includes("email not confirmed") || lower.includes("not confirmed")) return "Email confirmation required. Check your inbox, then log in.";
    if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) return "Wrong email or password.";
    if (lower.includes("network") || lower.includes("failed to fetch")) return "Network error. Check the backend URL and Supabase settings.";
    return message || "Authentication failed.";
  }

  root.RoleSiftSupabaseAuth = {
    signUp,
    signIn,
    signOut,
    getAccessToken,
    getAuthState,
    getSession,
    setSession: saveSession,
    syncSessionFromSite,
    clearSyncedSessionFromSite,
    clearSession
  };
})();
