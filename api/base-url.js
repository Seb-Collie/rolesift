const BASE_URL_ENV_NAMES = [
  "APP_BASE_URL",
  "ROLESIFT_APP_BASE_URL",
  "ROLE" + "CHECK_APP_BASE_URL",
  "SITE_URL",
  "BASE_URL"
];

function getAppBaseUrl(req) {
  const configured = getConfiguredAppBaseUrl();
  const requestOrigin = getRequestOrigin(req);
  if (configured && !(isLocalUrl(configured) && !isLocalUrl(requestOrigin))) {
    return configured;
  }
  return requestOrigin;
}

function getConfiguredAppBaseUrl() {
  for (const name of BASE_URL_ENV_NAMES) {
    const normalized = normalizeAbsoluteBaseUrl(process.env[name]);
    if (normalized) return normalized;
  }
  return "";
}

function getRequestOrigin(req) {
  const host = firstHeaderValue(req?.headers?.["x-forwarded-host"]) || firstHeaderValue(req?.headers?.host) || "127.0.0.1:4173";
  const proto = firstHeaderValue(req?.headers?.["x-forwarded-proto"]) || (isLocalHost(host) ? "http" : "https");
  return normalizeAbsoluteBaseUrl(`${proto}://${host}`) || "http://127.0.0.1:4173";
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
  normalizeAbsoluteBaseUrl
};
