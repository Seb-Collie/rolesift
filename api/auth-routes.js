const { getSupabasePublicConfig } = require("./supabase-auth");
const { getAppBaseUrl } = require("./base-url");
const { enforceRateLimit } = require("./rate-limit");

const MAX_AUTH_BODY_BYTES = 20_000;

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
    max: ["login", "signup", "resend"].includes(action) ? 10 : 30,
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
  if (/^chrome-extension:\/\//.test(origin)) return origin;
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
