(function () {
  const SESSION_KEY = "rolesift_supabase_session";
  const PROFILE_STATUS_KEY = "rolesift_profile_status";
  const LEGACY_SESSION_KEY = "role" + "check_supabase_session";
  const LEGACY_PROFILE_STATUS_KEY = "role" + "check_profile_status";
  let configPromise = null;

  function normalizeBaseUrl() {
    return window.location.origin && window.location.origin !== "null"
      ? window.location.origin
      : "";
  }

  function configRequestSignal(timeoutMs = 8000) {
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      return AbortSignal.timeout(timeoutMs);
    }
    if (typeof AbortController === "undefined") return undefined;
    const controller = new AbortController();
    window.setTimeout(() => controller.abort(), timeoutMs);
    return controller.signal;
  }

  async function getConfig() {
    if (!configPromise) {
      configPromise = fetch(`${normalizeBaseUrl()}/api/supabase-config`, {
        headers: { "Accept": "application/json" },
        signal: configRequestSignal()
      })
        .then(async (response) => {
          const data = await response.json().catch(() => ({}));
          return {
            supabaseUrl: response.ok ? data.supabaseUrl || "" : "",
            supabaseAnonKey: response.ok ? data.supabaseAnonKey || "" : "",
            paidCheckoutEnabled: Boolean(data.paidCheckoutEnabled),
            rolePathEnabled: Boolean(data.rolePathEnabled),
            acquisitionMode: data.acquisitionMode || "private_beta",
            acquisitionConfigured: Boolean(data.acquisitionConfigured),
            signupEnabled: Boolean(data.signupEnabled),
            inviteRequired: data.inviteRequired !== false,
            supportEmail: String(data.supportEmail || ""),
            privacyControllerName: String(data.privacyControllerName || ""),
            privacyControllerAddress: String(data.privacyControllerAddress || ""),
            configured: Boolean(response.ok && data.supabaseUrl && data.supabaseAnonKey && data.acquisitionConfigured)
          };
        })
        .catch(() => ({
          configured: false,
          paidCheckoutEnabled: false,
          rolePathEnabled: false,
          acquisitionMode: "private_beta",
          acquisitionConfigured: false,
          signupEnabled: false,
          inviteRequired: true,
          supportEmail: "",
          privacyControllerName: "",
          privacyControllerAddress: ""
        }));
    }
    return configPromise;
  }

  async function supabaseFetch(path, options = {}) {
    const config = await getConfig();
    if (!config.configured) throw new Error("Supabase is not configured for this environment.");

    const headers = {
      "apikey": config.supabaseAnonKey,
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}${path}`, {
      ...options,
      headers
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throwAuthError(data, response.status);
    }
    return data;
  }

  async function signUp(email, password, inviteCode = "", confirmations = {}) {
    validateCredentials(email, password);
    const cleanInviteCode = normalizeInviteCode(inviteCode);
    const data = await localAuthFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        redirectTo: "/site/confirm-email.html?confirmed=true",
        inviteCode: cleanInviteCode || undefined,
        termsAccepted: confirmations.termsAccepted === true,
        ageConfirmed: confirmations.ageConfirmed === true
      })
    });
    if (data.access_token) {
      saveSession(data);
      data.profileStatus = data.profileStatus?.ok ? data.profileStatus : await ensureProfileForSession(data);
    } else {
      data.profileStatus = data.profileStatus || { ok: false, skipped: true, reason: "email_confirmation_required" };
    }
    return data;
  }

  async function resendConfirmation(email) {
    const cleanEmail = validateEmail(email);
    return localAuthFetch("/api/auth/resend", {
      method: "POST",
      body: JSON.stringify({
        email: cleanEmail,
        redirectTo: "/site/confirm-email.html?confirmed=true"
      })
    });
  }

  async function requestPasswordRecovery(email) {
    const cleanEmail = validateEmail(email);
    return localAuthFetch("/api/auth/recover", {
      method: "POST",
      body: JSON.stringify({
        email: cleanEmail,
        redirectTo: "/site/login.html?mode=reset"
      })
    });
  }

  async function resetPassword(accessToken, password, recoveryState) {
    if (!accessToken) throw new Error("This password reset link is missing or has expired. Request a new link.");
    if (!recoveryState) throw new Error("This password reset link is missing its secure recovery proof. Request a new link.");
    if (String(password || "").length < 8) throw new Error("Password must be at least 8 characters.");
    return localAuthFetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ password, recovery_state: recoveryState })
    });
  }

  async function redeemInviteCode(inviteCode) {
    const cleanInviteCode = normalizeInviteCode(inviteCode);
    if (!cleanInviteCode) throw new Error("Enter your access code.");
    const token = await getAccessToken();
    if (!token) throw new Error("Log in before applying an access code.");
    return localAuthFetch("/api/auth/invite-code", {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}` },
      body: JSON.stringify({
        inviteCode: cleanInviteCode
      })
    });
  }

  async function signIn(email, password) {
    validateCredentials(email, password);
    const data = await localAuthFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    saveSession(data);
    data.profileStatus = data.profileStatus?.ok ? data.profileStatus : await ensureProfileForSession(data);
    return data;
  }

  async function signOut(options = {}) {
    const settings = options && typeof options === "object" ? options : {};
    const session = getSession();
    let serverLogoutError = null;
    if (session?.access_token) {
      try {
        await localAuthFetch("/api/auth/logout", {
          method: "POST",
          headers: { "Authorization": `Bearer ${session.access_token}` },
          body: "{}"
        });
      } catch (error) {
        // Local logout should still clear the browser session if the token is already expired.
        if (![401, 403].includes(Number(error?.statusCode || 0))) {
          serverLogoutError = error;
        }
      }
    }
    clearSession();
    if (serverLogoutError && settings.requireServerLogout) {
      const error = new Error(`${serverLogoutError.message || "Could not complete server logout."} Your browser session has been cleared from this device.`);
      error.localSessionCleared = true;
      error.serverLogoutFailed = true;
      throw error;
    }
    return {
      ok: !serverLogoutError,
      localSessionCleared: true,
      serverSessionCleared: !serverLogoutError
    };
  }

  async function getAccessToken() {
    let session = getSession();
    if (!session?.access_token) return "";

    const expiresAt = Number(session.expires_at || 0);
    if (expiresAt && Date.now() < expiresAt * 1000 - 60_000) return session.access_token;
    if (!session.refresh_token) return "";

    try {
      const data = await localAuthFetch("/api/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      saveSession(data);
      session = getSession();
      return session?.access_token || "";
    } catch {
      clearSession();
      return "";
    }
  }

  async function getUser() {
    const token = await getAccessToken();
    if (!token) return null;
    const session = getSession();
    await ensureProfileForSession(session);
    return session?.user || null;
  }

  async function ensureProfileForSession(session) {
    if (!session?.access_token || !session?.user?.id) {
      return { ok: false, skipped: true, reason: "missing_user_session" };
    }
    const profileStatus = await createUserProfileIfMissing(session.user, session.access_token);
    localStorage.setItem(PROFILE_STATUS_KEY, JSON.stringify({
      ...profileStatus,
      checkedAt: Date.now()
    }));
    return profileStatus;
  }

  async function localAuthFetch(path, options = {}) {
    let response;
    try {
      response = await fetch(`${normalizeBaseUrl()}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {})
        }
      });
    } catch {
      throw new Error(authServerUnavailableMessage());
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throwAuthError(data, response.status);
    }
    return data;
  }

  async function createUserProfileIfMissing(user, accessToken) {
    if (!user?.id || !accessToken) return { ok: false, skipped: true, reason: "missing_user_session" };

    try {
      const response = await fetch("/api/profile-settings", {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Accept": "application/json"
        }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throwAuthError(data, response.status);
      return { ok: true, created: false };
    } catch (error) {
      if (isMissingProfileTableError(error)) {
        return { ok: false, skipped: true, reason: "profiles_table_missing" };
      }
      if (error.statusCode === 409) return { ok: true, created: false };
      return {
        ok: false,
        skipped: true,
        reason: isRlsProfileError(error) ? "profile_rls_rejected" : "profile_create_failed",
        cause: error.message || "Profile creation failed.",
        minimalFix: isRlsProfileError(error)
          ? "Apply the profiles RLS policies so authenticated users can insert rows where user_id equals auth.uid()."
          : "Check that the profiles table exists and the base RLS migration has been applied."
      };
    }
  }

  async function restFetch(path, options = {}) {
    const config = await getConfig();
    if (!config.configured) throw new Error("Supabase is not configured for this environment.");
    const headers = {
      "apikey": config.supabaseAnonKey,
      "Authorization": `Bearer ${options.accessToken}`,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };
    if (options.prefer) headers.Prefer = options.prefer;

    const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = new Error(data?.message || data?.hint || "Supabase database request failed.");
      error.statusCode = response.status;
      error.details = data;
      throw error;
    }
    return data;
  }

  function saveSession(data) {
    const expiresIn = Number(data.expires_in || 3600);
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + expiresIn,
      user: data.user || null
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    localStorage.removeItem(LEGACY_SESSION_KEY);
  }

  function getSession() {
    try {
      const current = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (current) return current;
      const legacy = JSON.parse(localStorage.getItem(LEGACY_SESSION_KEY) || "null");
      if (legacy) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(legacy));
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
      return legacy;
    } catch {
      return null;
    }
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(PROFILE_STATUS_KEY);
    localStorage.removeItem(LEGACY_SESSION_KEY);
    localStorage.removeItem(LEGACY_PROFILE_STATUS_KEY);
  }

  function authServerUnavailableMessage() {
    const origin = normalizeBaseUrl();
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      return "Could not reach the local auth server. Restart node server.js and open the site from http://127.0.0.1:4173.";
    }
    return "Could not reach the RoleSift auth server. Check the deployment API routes and APP_BASE_URL configuration.";
  }

  async function requireAuth(redirectTo = "login.html") {
    const user = await getUser();
    if (user) return user;
    const from = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    window.location.href = `${redirectTo}?from=${from}`;
    return null;
  }

  function validateCredentials(email, password) {
    validateEmail(email);
    if (String(password || "").length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }
  }

  function validateEmail(email) {
    const cleanEmail = String(email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Enter a valid email address.");
    }
    return cleanEmail;
  }

  function normalizeInviteCode(value) {
    return String(value || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "")
      .slice(0, 64);
  }

  function throwAuthError(data, statusCode) {
    if (statusCode === 404 && !data.error && !data.error_description && !data.msg && !data.message) {
      throw new Error("RoleSift auth route was not found. Restart the app with `npm run dev` or `node server.js`; the Python/static server cannot handle /api/auth/signup.");
    }
    const raw = data.message || data.error_description || data.msg || data.error || "Supabase request failed.";
    const lower = String(raw).toLowerCase();
    const error = new Error(mapAuthError(lower, raw));
    error.statusCode = statusCode;
    throw error;
  }

  function mapAuthError(lower, fallback) {
    if (lower.includes("already") && lower.includes("registered")) return "That email is already registered. Try logging in instead.";
    if (lower.includes("user already registered")) return "That email is already registered. Try logging in instead.";
    if (lower.includes("invalid email")) return "Enter a valid email address.";
    if (lower.includes("password") && (lower.includes("weak") || lower.includes("at least") || lower.includes("short"))) return "Password is too weak. Use at least 8 characters.";
    if (lower.includes("email not confirmed") || lower.includes("not confirmed")) return "Email confirmation required. Check your inbox, then log in.";
    if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) return "Wrong email or password.";
    if (lower.includes("network") || lower.includes("failed to fetch")) return "Network error. Check the local server and Supabase settings.";
    return fallback || "Authentication failed.";
  }

  function isMissingProfileTableError(error) {
    const message = String(error?.message || "").toLowerCase();
    return error?.statusCode === 404 ||
      message.includes("profiles") && (message.includes("not found") || message.includes("does not exist"));
  }

  function isRlsProfileError(error) {
    const message = String(error?.message || "").toLowerCase();
    return error?.statusCode === 401 ||
      error?.statusCode === 403 ||
      message.includes("row-level security") ||
      message.includes("permission denied");
  }

  async function updateUserProfile({ accessToken, fullName, email, currentPassword, newPassword }) {
    const response = await fetch("/api/auth/update-user", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        full_name: fullName,
        email,
        current_password: currentPassword,
        new_password: newPassword
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throwAuthError(data, response.status);
    if (data.user) {
      const session = getSession();
      if (session) { session.user = data.user; localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
    }
    return { ok: true, user: data.user || data };
  }

  window.RoleSiftAuth = {
    getConfig,
    signUp,
    signIn,
    signOut,
    resendConfirmation,
    requestPasswordRecovery,
    resetPassword,
    redeemInviteCode,
    getUser,
    getSession,
    getAccessToken,
    createUserProfileIfMissing,
    requireAuth,
    clearSession,
    updateUserProfile
  };
})();
