const BASE_URL_ENV_NAMES = [
  "APP_BASE_URL",
  "ROLESIFT_APP_BASE_URL",
  "ROLE" + "CHECK_APP_BASE_URL",
  "SITE_URL"
];
const { isHostedRuntime } = require("./runtime-safety");

function getAppBaseUrl(req) {
  const configured = getConfiguredAppBaseUrl();
  if (configured) return requireSafeConfiguredBaseUrl(configured);
  return getRequestOrigin(req);
}

function getConfiguredAppBaseUrl() {
  const previewOrigin = require("./stripe-sandbox-preview").stripeSandboxPreviewOrigin(process.env);
  if (previewOrigin) return previewOrigin;
  for (const name of BASE_URL_ENV_NAMES) {
    const normalized = normalizeAbsoluteBaseUrl(process.env[name]);
    if (normalized) return normalized;
  }
  return "";
}

function getRequestOrigin(req) {
  const configured = getConfiguredAppBaseUrl();
  if (configured) return requireSafeConfiguredBaseUrl(configured);
  if (isHostedRuntime(process.env)) throw appBaseUrlRequiredError();

  // Local development may derive its origin only from a loopback Host header.
  // Forwarded host/proto values are never authoritative without a configured base.
  const host = firstHeaderValue(req?.headers?.host) || "127.0.0.1:4173";
  if (!isLocalHost(host)) throw appBaseUrlRequiredError();
  return normalizeAbsoluteBaseUrl(`http://${host}`) || "http://127.0.0.1:4173";
}

function buildSiteUrl(req, sitePath = "/site/index.html") {
  const path = String(sitePath || "/site/index.html").startsWith("/")
    ? String(sitePath || "/site/index.html")
    : `/${sitePath}`;
  return `${getAppBaseUrl(req)}${path}`;
}

function normalizeAbsoluteBaseUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function requireSafeConfiguredBaseUrl(value) {
  const configured = normalizeAbsoluteBaseUrl(value);
  if (!configured) throw appBaseUrlInvalidError();
  if (isHostedRuntime(process.env) && (isLocalUrl(configured) || !configured.startsWith("https://"))) {
    throw appBaseUrlInvalidError();
  }
  return configured;
}

function appBaseUrlRequiredError() {
  const error = new Error("A canonical APP_BASE_URL or SITE_URL is required for this request.");
  error.statusCode = 503;
  error.code = "APP_BASE_URL_REQUIRED";
  return error;
}

function appBaseUrlInvalidError() {
  const error = new Error("The configured application base URL is not safe for this runtime.");
  error.statusCode = 503;
  error.code = "APP_BASE_URL_INVALID";
  return error;
}

function firstHeaderValue(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").split(",")[0].trim();
}

function isLocalHost(host) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(String(host || ""));
}

function isLocalUrl(value) {
  try {
    return isLocalHost(new URL(String(value || "")).host);
  } catch {
    return false;
  }
}

module.exports = {
  buildSiteUrl,
  getAppBaseUrl,
  getConfiguredAppBaseUrl,
  getRequestOrigin,
  isLocalUrl,
  normalizeAbsoluteBaseUrl,
  requireSafeConfiguredBaseUrl
};
