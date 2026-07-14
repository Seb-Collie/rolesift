(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const SESSION_KEY = "rolesift_auth_session";
  const LEGACY_SESSION_KEY = "role" + "check_auth_session";
  const AUTH_REQUEST_TIMEOUT_MS = 10_000;

  async function signOut(backendUrl) {
    const session = await getSession();
    await clearSession();
    let serverSessionCleared = !session?.access_token;
    if (session?.access_token && backendUrl) {
      try {
        await backendAuthFetch(backendUrl, "/api/auth/logout", {
          method: "POST",
          headers: { "Authorization": `Bearer ${session.access_token}` },
          body: "{}"
        });
        serverSessionCleared = true;
      } catch {
        serverSessionCleared = false;
      }
    }
    return {
      ...await getAuthState(),
      localSessionCleared: true,
      serverSessionCleared
    };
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
    } catch (error) {
      if (shouldClearSessionAfterRefresh(error)) {
        await clearSession();
        return "";
      }
      return sessionAccessTokenIfUsable(session);
    }
  }

  async function getAuthState() {
    const session = await getSession();
    const expiresAt = Number(session?.expires_at || 0);
    const expired = Boolean(expiresAt && Date.now() >= expiresAt * 1000);
    return {
      authenticated: Boolean(session?.access_token && !expired),
      userId: session?.user?.id || "",
      displayName: displayNameFromUser(session?.user),
      expiresAt: expiresAt || 0,
      expired
    };
  }

  async function backendAuthFetch(backendUrl, path, options = {}) {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl) throw new Error("Backend URL is required for extension auth.");
    const response = await fetchWithAuthTimeout(`${baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404 && !data.error && !data.error_description && !data.msg && !data.message) {
        throw new Error("RoleSift auth route was not found. Start the backend URL with `npm run dev` or `node server.js`; a static file server cannot handle API auth routes.");
      }
      const error = new Error(mapAuthError(data.error || data.error_description || data.msg || data.message || "Supabase auth request failed."));
      error.statusCode = Number(response.status || 0);
      error.code = "AUTH_REQUEST_REJECTED";
      throw error;
    }
    return data;
  }

  async function fetchWithAuthTimeout(url, options = {}) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timeoutId = null;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        controller?.abort();
        const error = new Error("Authentication request timed out. Please try again.");
        error.code = "AUTH_REQUEST_TIMEOUT";
        reject(error);
      }, AUTH_REQUEST_TIMEOUT_MS);
    });

    try {
      return await Promise.race([
        fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) }),
        timeoutPromise
      ]);
    } catch (error) {
      if (error?.code === "AUTH_REQUEST_TIMEOUT") throw error;
      if (error?.name === "AbortError") {
        const timeoutError = new Error("Authentication request timed out. Please try again.");
        timeoutError.code = "AUTH_REQUEST_TIMEOUT";
        throw timeoutError;
      }
      throw error;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  function shouldClearSessionAfterRefresh(error) {
    return [400, 401, 403].includes(Number(error?.statusCode || 0));
  }

  function sessionAccessTokenIfUsable(session) {
    const expiresAt = Number(session?.expires_at || 0);
    return session?.access_token && (!expiresAt || Date.now() < expiresAt * 1000)
      ? session.access_token
      : "";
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

  function mapAuthError(message) {
    const lower = String(message || "").toLowerCase();
    if (lower.includes("email not confirmed") || lower.includes("not confirmed")) return "Email confirmation required. Check your inbox, then log in.";
    if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) return "Login expired. Please log in again.";
    if (lower.includes("network") || lower.includes("failed to fetch")) return "Network error. Check the backend URL and Supabase settings.";
    return message || "Authentication failed.";
  }

  root.RoleSiftSupabaseAuth = {
    signOut,
    getAccessToken,
    getAuthState,
    getSession,
    setSession: saveSession,
    clearSession
  };
})();
