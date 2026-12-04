const { publicAcquisitionConfig } = require("./acquisition-config");

const DEFAULT_SUPABASE_AUTH_TIMEOUT_MS = 8_000;
const MIN_SUPABASE_AUTH_TIMEOUT_MS = 250;
const MAX_SUPABASE_AUTH_TIMEOUT_MS = 20_000;

function getSupabasePublicConfig() {
  const rawUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const normalizedUrl = normalizeSupabaseUrl(rawUrl);
  const anonKey = String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const configError = getPublicConfigError(rawUrl, normalizedUrl, anonKey);
  const configWarning = !configError && rawUrl && rawUrl !== normalizedUrl
    ? "NEXT_PUBLIC_SUPABASE_URL was a dashboard/project URL and was normalized at runtime. Update .env.local to the project API URL."
    : "";
  return { url: normalizedUrl, anonKey, configured: !configError, configError, configWarning };
}

function sendSupabaseConfig(req, res) {
  const config = getSupabasePublicConfig();
  const acquisition = publicAcquisitionConfig();
  const configured = config.configured && acquisition.acquisitionConfigured;
  res.writeHead(configured ? 200 : 503, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify({
    supabaseUrl: configured ? config.url : "",
    supabaseAnonKey: configured ? config.anonKey : "",
    ...acquisition
  }));
}

function extractBearerToken(req) {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function requireSupabaseUser(req) {
  const token = extractBearerToken(req);
  if (!token) {
    const error = new Error("Authentication required.");
    error.statusCode = 401;
    throw error;
  }

  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const { response, data: user } = await fetchSupabaseAuth(`${config.url.replace(/\/$/, "")}/auth/v1/user`, {
    method: "GET",
    headers: {
      "apikey": config.anonKey,
      "Authorization": `Bearer ${token}`
    }
  });

  if (!response.ok) {
    const error = new Error("Invalid or expired session.");
    error.statusCode = 401;
    throw error;
  }

  if (!user?.id) {
    const error = new Error("Invalid auth user.");
    error.statusCode = 401;
    throw error;
  }
  return {
    id: user.id,
    email: user.email || "",
    email_confirmed_at: user.email_confirmed_at || user.confirmed_at || "",
    confirmed_at: user.confirmed_at || user.email_confirmed_at || "",
    user_metadata: sanitizeUserMetadata(user.user_metadata)
  };
}

async function verifySupabasePassword(user, password) {
  const email = String(user?.email || "").trim().toLowerCase();
  const currentPassword = String(password || "");
  if (!email || !currentPassword) {
    const error = new Error("Current password is required.");
    error.statusCode = 400;
    error.code = "CURRENT_PASSWORD_REQUIRED";
    throw error;
  }

  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const { response } = await fetchSupabaseAuth(`${config.url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "apikey": config.anonKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password: currentPassword })
  });
  if (!response.ok) {
    const invalidCredentials = response.status === 400 || response.status === 401 || response.status === 403;
    const error = new Error(invalidCredentials
      ? "Current password is incorrect."
      : response.status === 429
        ? "Too many password checks. Wait before trying again."
        : "Could not verify your current password. Try again shortly.");
    error.statusCode = invalidCredentials ? 403 : response.status === 429 ? 429 : 503;
    error.code = invalidCredentials ? "CURRENT_PASSWORD_INVALID" : response.status === 429 ? "CURRENT_PASSWORD_RATE_LIMITED" : "CURRENT_PASSWORD_CHECK_UNAVAILABLE";
    throw error;
  }
  return true;
}

module.exports = {
  fetchSupabaseAuth,
  getSupabasePublicConfig,
  sendSupabaseConfig,
  extractBearerToken,
  requireSupabaseUser,
  verifySupabasePassword
};

async function fetchSupabaseAuth(url, options = {}) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutMs = supabaseAuthTimeoutMs();
  let timeoutId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller?.abort();
      reject(supabaseAuthTimeoutError());
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
        // Fetch settles at headers. Keep the same deadline active until the
        // body finishes, including errors and empty logout responses.
        let data;
        try {
          data = await response.json();
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          data = {};
        }
        return { response, data };
      })(),
      timeoutPromise
    ]);
  } catch (error) {
    if (error?.code === "SUPABASE_AUTH_TIMEOUT" || error?.name === "AbortError") {
      throw supabaseAuthTimeoutError();
    }
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function supabaseAuthTimeoutMs() {
  const configured = Number(process.env.SUPABASE_AUTH_TIMEOUT_MS || DEFAULT_SUPABASE_AUTH_TIMEOUT_MS);
  if (!Number.isFinite(configured)) return DEFAULT_SUPABASE_AUTH_TIMEOUT_MS;
  return Math.max(MIN_SUPABASE_AUTH_TIMEOUT_MS, Math.min(MAX_SUPABASE_AUTH_TIMEOUT_MS, Math.round(configured)));
}

function supabaseAuthTimeoutError() {
  const error = new Error("Supabase authentication timed out.");
  error.statusCode = 504;
  error.code = "SUPABASE_AUTH_TIMEOUT";
  return error;
}

function getPublicConfigError(rawUrl, normalizedUrl, anonKey) {
  if (!rawUrl) return "NEXT_PUBLIC_SUPABASE_URL is missing.";
  if (!isValidHttpUrl(rawUrl)) return "NEXT_PUBLIC_SUPABASE_URL must be a valid http(s) URL.";
  if (!isSupportedSupabaseApiUrl(normalizedUrl)) {
    return "NEXT_PUBLIC_SUPABASE_URL does not look like a Supabase API URL. Use the project API URL from Supabase Project Settings -> API, for example https://YOUR_PROJECT_REF.supabase.co.";
  }
  if (!anonKey) return "NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.";
  return "";
}

function normalizeSupabaseUrl(value) {
  const raw = String(value || "").trim().replace(/\/+$/, "");
  const projectRef = extractDashboardProjectRef(raw);
  return projectRef ? `https://${projectRef}.supabase.co` : raw;
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isSupabaseDashboardUrl(value) {
  try {
    const url = new URL(value);
    return url.hostname === "supabase.com" && url.pathname.includes("/dashboard/project/");
  } catch {
    return false;
  }
}

function extractDashboardProjectRef(value) {
  if (!isSupabaseDashboardUrl(value)) return "";
  try {
    const url = new URL(value);
    const match = url.pathname.match(/\/dashboard\/project\/([a-z0-9-]+)/i);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

function isSupportedSupabaseApiUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return hostname.endsWith(".supabase.co") ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1";
  } catch {
    return false;
  }
}

function sanitizeUserMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  return {
    display_name: cleanMetadataText(metadata.display_name),
    full_name: cleanMetadataText(metadata.full_name),
    name: cleanMetadataText(metadata.name)
  };
}

function cleanMetadataText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}
