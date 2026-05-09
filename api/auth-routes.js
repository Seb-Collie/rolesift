const crypto = require("node:crypto");
const { getSupabasePublicConfig, extractBearerToken, requireSupabaseUser } = require("./supabase-auth");
const { getAppBaseUrl } = require("./base-url");
const { enforceRateLimit } = require("./rate-limit");

const MAX_AUTH_BODY_BYTES = 20_000;
const EXTENSION_AUTH_CODE_TTL_MS = 2 * 60_000;
const EXTENSION_AUTH_CODE_VERSION = "v1";
const EXTENSION_AUTH_CODE_TYPE = "rolesift_extension_auth";
const consumedExtensionAuthCodes = new Map();

async function handleAuthRoute(req, res, action) {
  setJsonHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!enforceRateLimit(req, res, {
    namespace: `auth:${action}`,
    windowMs: 10 * 60_000,
    max: ["login", "signup", "resend", "extension-code", "extension-exchange"].includes(action) ? 10 : 30,
    message: "Too many auth requests. Please wait before trying again."
  })) return;

  try {
    const body = await readJsonBody(req);
    const result = await proxyAuthRequest(req, action, body);
    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, error.statusCode || 400, {
      ok: false,
      error: error.message || "Auth request failed."
    });
  }
}

async function proxyAuthRequest(req, action, body) {
  if (action === "extension-code") return createExtensionAuthCode(req, body);
  if (action === "extension-exchange") return exchangeExtensionAuthCode(body);

  let path = "";
  let requestBody = {};
  let authorization = "";

  if (action === "signup") {
    const credentials = validateCredentials(body);
    path = `/auth/v1/signup?redirect_to=${encodeURIComponent(buildEmailRedirectUrl(req, body?.redirectTo))}`;
    requestBody = { email: credentials.email, password: credentials.password };
  } else if (action === "login") {
    const credentials = validateCredentials(body);
    path = "/auth/v1/token?grant_type=password";
    requestBody = { email: credentials.email, password: credentials.password };
  } else if (action === "refresh") {
    if (!body.refresh_token) throw badRequest("refresh_token is required.");
    path = "/auth/v1/token?grant_type=refresh_token";
    requestBody = { refresh_token: body.refresh_token };
  } else if (action === "resend") {
    const email = validateEmail(body?.email);
    const redirectTo = buildEmailRedirectUrl(req, body?.redirectTo);
    path = `/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`;
    requestBody = {
      type: "signup",
      email,
      options: {
        email_redirect_to: redirectTo
      }
    };
  } else if (action === "logout") {
    path = "/auth/v1/logout";
    authorization = req.headers.authorization || "";
    requestBody = {};
  } else {
    throw badRequest("Unknown auth action.");
  }

  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const baseUrl = config.url.replace(/\/$/, "");
  const headers = {
    "apikey": config.anonKey,
    "Content-Type": "application/json"
  };
  if (authorization) headers.Authorization = authorization;

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody)
    });
  } catch {
    const error = new Error("Could not reach Supabase Auth. Check NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and your network connection.");
    error.statusCode = 502;
    throw error;
  }
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(mapHttpAuthError(response.status, data.error || data.error_description || data.msg || data.message || "Supabase auth failed."));
    error.statusCode = response.status;
    throw error;
  }

  if ((action === "signup" || action === "login" || action === "refresh") && data.access_token && data.user) {
    data.profileStatus = await createUserProfileIfMissing(config, data.user, data.access_token);
  } else if (action === "signup") {
    data.profileStatus = {
      ok: false,
      skipped: true,
      reason: "email_confirmation_required_profile_pending",
      minimalFix: "Confirm the email and log in so the RLS-backed profile insert can run."
    };
  }

  return { ok: true, ...data };
}

async function createExtensionAuthCode(req, body) {
  const user = await requireSupabaseUser(req);
  const accessToken = extractBearerToken(req);
  const state = validateExtensionAuthState(body?.state);
  const refreshToken = validateExtensionRefreshToken(body?.refresh_token);
  const now = Date.now();
  const expiresAt = normalizeExtensionTokenExpiry(body?.expires_at, body?.expires_in);
  const payload = {
    type: EXTENSION_AUTH_CODE_TYPE,
    state,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    expires_in: Math.max(60, expiresAt - Math.floor(now / 1000)),
    user: sanitizeExtensionAuthUser(user),
    iat: Math.floor(now / 1000),
    exp: Math.floor((now + EXTENSION_AUTH_CODE_TTL_MS) / 1000),
    jti: crypto.randomBytes(18).toString("base64url")
  };

  return {
    ok: true,
    code: encryptExtensionAuthPayload(payload),
    expires_in: Math.floor(EXTENSION_AUTH_CODE_TTL_MS / 1000)
  };
}

function exchangeExtensionAuthCode(body) {
  const state = validateExtensionAuthState(body?.state);
  const code = validateExtensionAuthCode(body?.code);
  const payload = decryptExtensionAuthPayload(code);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (payload.type !== EXTENSION_AUTH_CODE_TYPE) throw badRequest("Invalid extension auth code.");
  if (payload.state !== state) throw badRequest("Invalid extension auth state.");
  if (!payload.exp || payload.exp < nowSeconds) throw badRequest("Extension auth code expired.");
  markExtensionAuthCodeConsumed(payload.jti, payload.exp);
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id) {
    throw badRequest("Extension auth code is missing a valid session.");
  }

  return {
    ok: true,
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: payload.expires_at || nowSeconds + 3600,
    expires_in: payload.expires_in || 3600,
    user: payload.user
  };
}

function encryptExtensionAuthPayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", extensionAuthCodeKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return [
    EXTENSION_AUTH_CODE_VERSION,
    iv.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url")
  ].join(".");
}

function decryptExtensionAuthPayload(code) {
  const [version, ivText, ciphertextText, tagText] = String(code || "").split(".");
  if (version !== EXTENSION_AUTH_CODE_VERSION || !ivText || !ciphertextText || !tagText) {
    throw badRequest("Invalid extension auth code.");
  }

  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", extensionAuthCodeKey(), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, "base64url")),
      decipher.final()
    ]).toString("utf8");
    return JSON.parse(plaintext);
  } catch {
    throw badRequest("Invalid extension auth code.");
  }
}

function extensionAuthCodeKey() {
  const secret = String(
    process.env.EXTENSION_AUTH_CODE_SECRET ||
    process.env.JWT_SECRET ||
    process.env.SUPABASE_JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (secret.length < 32) {
    const error = new Error("EXTENSION_AUTH_CODE_SECRET must be configured server-side for secure extension login.");
    error.statusCode = 503;
    throw error;
  }
  return crypto.createHash("sha256").update(secret).digest();
}

function validateExtensionAuthState(value) {
  const state = String(value || "").trim();
  if (!/^[A-Za-z0-9._~-]{24,160}$/.test(state)) throw badRequest("Invalid extension auth state.");
  return state;
}

function validateExtensionAuthCode(value) {
  const code = String(value || "").trim();
  if (!/^v1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{32,}\.[A-Za-z0-9_-]{16,}$/.test(code)) {
    throw badRequest("Invalid extension auth code.");
  }
  return code;
}

function validateExtensionRefreshToken(value) {
  const token = String(value || "").trim();
  if (!token || token.length > 4096 || /[\r\n]/.test(token)) throw badRequest("A valid refresh token is required.");
  return token;
}

function normalizeExtensionTokenExpiry(expiresAt, expiresIn) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const normalizedExpiresAt = Number(expiresAt || 0);
  if (Number.isFinite(normalizedExpiresAt) && normalizedExpiresAt > nowSeconds) return Math.floor(normalizedExpiresAt);
  const normalizedExpiresIn = Number(expiresIn || 3600);
  return nowSeconds + Math.min(Math.max(Number.isFinite(normalizedExpiresIn) ? Math.floor(normalizedExpiresIn) : 3600, 60), 60 * 60 * 24 * 30);
}

function sanitizeExtensionAuthUser(user) {
  return {
    id: String(user?.id || ""),
    user_metadata: sanitizeAuthMetadata(user?.user_metadata)
  };
}

function sanitizeAuthMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  return ["display_name", "full_name", "name"].reduce((next, key) => {
    if (metadata[key]) next[key] = String(metadata[key]).replace(/\s+/g, " ").trim().slice(0, 120);
    return next;
  }, {});
}

function markExtensionAuthCodeConsumed(jti, expiresAtSeconds) {
  if (!jti) throw badRequest("Invalid extension auth code.");
  pruneConsumedExtensionAuthCodes();
  if (consumedExtensionAuthCodes.has(jti)) throw badRequest("Extension auth code already used.");
  consumedExtensionAuthCodes.set(jti, Number(expiresAtSeconds || 0) * 1000);
}

function pruneConsumedExtensionAuthCodes() {
  const now = Date.now();
  consumedExtensionAuthCodes.forEach((expiresAt, jti) => {
    if (!expiresAt || expiresAt < now) consumedExtensionAuthCodes.delete(jti);
  });
}

function buildEmailRedirectUrl(req, requestedRedirect) {
  const baseUrl = getAppBaseUrl(req);
  const safeRedirect = safeSiteRedirect(requestedRedirect) || "/site/confirm-email.html?confirmed=true";
  return `${baseUrl}${safeRedirect}`;
}

function safeSiteRedirect(value) {
  const redirect = String(value || "").trim();
  if (!redirect) return "";
  if (!redirect.startsWith("/site/")) return "";
  if (/[\r\n]/.test(redirect)) return "";
  return redirect;
}

function validateCredentials(body) {
  const email = validateEmail(body?.email);
  const password = String(body?.password || "");
  if (!email || !password) throw badRequest("Email and password are required.");
  if (password.length < 8) throw badRequest("Password must be at least 8 characters.");
  return { email, password };
}

function validateEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!email) throw badRequest("Email is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Enter a valid email address.");
  return email;
}

async function createUserProfileIfMissing(config, user, accessToken) {
  if (!accessToken || !user?.id) return { ok: false, skipped: true, reason: "missing_user_session" };

  try {
    const baseUrl = config.url.replace(/\/$/, "");
    const headers = {
      "apikey": config.anonKey,
      "Authorization": `Bearer ${accessToken}`,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };

    const existing = await fetch(`${baseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(user.id)}&select=id,user_id,email,plan&limit=1`, {
      headers
    });
    const existingData = await existing.json().catch(() => []);
    if (existing.ok && Array.isArray(existingData) && existingData.length) {
      return { ok: true, created: false, profile: sanitizeProfile(existingData[0]) };
    }
    if (!existing.ok && isMissingProfileTable(existingData, existing.status)) {
      return { ok: false, skipped: true, reason: "profiles_table_missing" };
    }
    if (!existing.ok) return profileFailureStatus("profile_lookup_failed", existing.status, existingData);

    const created = await fetch(`${baseUrl}/rest/v1/profiles`, {
      method: "POST",
      headers: {
        ...headers,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        user_id: user.id,
        email: user.email || ""
      })
    });
    const createdData = await created.json().catch(() => ({}));
    if (created.ok) return { ok: true, created: true };
    if (created.status === 409) {
      const afterConflict = await fetch(`${baseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(user.id)}&select=id,user_id,email,plan&limit=1`, {
        headers
      });
      const afterConflictData = await afterConflict.json().catch(() => []);
      if (afterConflict.ok && Array.isArray(afterConflictData) && afterConflictData.length) {
        return { ok: true, created: false, profile: sanitizeProfile(afterConflictData[0]) };
      }
      return { ok: true, created: false };
    }
    if (isMissingProfileTable(createdData, created.status)) {
      return { ok: false, skipped: true, reason: "profiles_table_missing" };
    }
    return profileFailureStatus("profile_create_failed", created.status, createdData);
  } catch (error) {
    return {
      ok: false,
      skipped: true,
      reason: "profile_create_failed",
      cause: error.message || "Profile creation failed.",
      minimalFix: "Check that the Supabase migration has been applied and that the profiles table allows authenticated users to insert their own user_id."
    };
  }
}

function sanitizeProfile(profile) {
  if (!profile || typeof profile !== "object") return null;
  return {
    id: profile.id || "",
    user_id: profile.user_id || "",
    email: profile.email || "",
    plan: profile.plan || "free"
  };
}

function isMissingProfileTable(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  return statusCode === 404 || text.includes("profiles") && (text.includes("not found") || text.includes("does not exist"));
}

function mapAuthError(message) {
  const lower = String(message || "").toLowerCase();
  if (lower.includes("already") && lower.includes("registered")) return "That email is already registered. Try logging in instead.";
  if (lower.includes("user already registered")) return "That email is already registered. Try logging in instead.";
  if (lower.includes("invalid email")) return "Enter a valid email address.";
  if (lower.includes("password") && (lower.includes("weak") || lower.includes("at least") || lower.includes("short"))) return "Password is too weak. Use at least 8 characters.";
  if (lower.includes("signup") && lower.includes("disabled")) return "Email/password signup is disabled in Supabase. Enable it in Authentication -> Sign In / Providers.";
  if (lower.includes("email not confirmed") || lower.includes("not confirmed")) return "Email confirmation required. Check your inbox, then log in.";
  if (lower.includes("rate limit") || lower.includes("only request this") || lower.includes("security purposes")) return "Confirmation email was requested too recently. Wait a minute, then try again.";
  if (lower.includes("smtp") || lower.includes("email provider")) return "Supabase could not send the confirmation email. Check the Auth email provider or SMTP settings.";
  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) return "Wrong email or password.";
  if (lower.includes("network") || lower.includes("failed to fetch")) return "Network error. Check the local server and Supabase settings.";
  return message || "Supabase auth failed.";
}

function mapHttpAuthError(statusCode, message) {
  if (statusCode === 404) {
    return "Supabase Auth endpoint returned 404. Check NEXT_PUBLIC_SUPABASE_URL is the project API URL from Supabase Project Settings -> API, for example https://YOUR_PROJECT_REF.supabase.co.";
  }
  return mapAuthError(message);
}

function profileFailureStatus(reason, statusCode, data) {
  return {
    ok: false,
    skipped: true,
    reason: isRlsFailure(data, statusCode) ? "profile_rls_rejected" : reason,
    cause: safeProfileCause(data, statusCode),
    minimalFix: profileMinimalFix(data, statusCode)
  };
}

function safeProfileCause(data, statusCode) {
  if (!data || typeof data !== "object") return `Supabase profile request failed with HTTP ${statusCode}.`;
  return data.message || data.hint || `Supabase profile request failed with HTTP ${statusCode}.`;
}

function profileMinimalFix(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  if (statusCode === 401 || statusCode === 403 || text.includes("row-level security") || text.includes("permission denied")) {
    return "Apply the profiles RLS migration: grant SELECT/INSERT to authenticated and add profiles_select_own/profiles_insert_own policies using auth.uid() = user_id.";
  }
  if (isMissingProfileTable(data, statusCode)) {
    return "Apply the Supabase migration that creates public.profiles before testing profile creation.";
  }
  return "Check the Supabase REST response, profiles table columns, grants, and RLS policies.";
}

function isRlsFailure(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  return statusCode === 401 ||
    statusCode === 403 ||
    text.includes("row-level security") ||
    text.includes("permission denied");
}

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_AUTH_BODY_BYTES) {
        const error = new Error("Request body is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        const error = new Error("Request body must be valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function setJsonHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLESIFT_ALLOWED_ORIGINS || process.env["ROLE" + "CHECK_ALLOWED_ORIGINS"] || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length && configured.includes(origin)) return origin;
  if (/^chrome-extension:\/\//.test(origin)) {
    const extensionId = String(process.env.EXTENSION_ID || "").trim();
    if (!extensionId) return origin;
    return origin === `chrome-extension://${extensionId}` ? origin : "";
  }
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return "";
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = { handleAuthRoute, createUserProfileIfMissing };
