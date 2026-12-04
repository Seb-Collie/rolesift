const CHROME_EXTENSION_ORIGIN_PATTERN = /^chrome-extension:\/\/([a-p]{32})$/i;
const LOCAL_HTTP_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function allowedCorsOrigin(origin) {
  const cleanOrigin = String(origin || "").trim();
  if (!cleanOrigin) return "*";

  const chromeOrigin = normalizeChromeExtensionOrigin(cleanOrigin);
  if (chromeOrigin) return allowedChromeExtensionOrigin(chromeOrigin);

  const configuredOrigins = configuredAllowedOrigins();
  const normalizedOrigin = normalizeWebOrigin(cleanOrigin);
  if (!normalizedOrigin) return "";
  if (configuredOrigins.has(normalizedOrigin)) return normalizedOrigin;
  if (LOCAL_HTTP_ORIGIN_PATTERN.test(normalizedOrigin) && allowLocalhostCors()) return normalizedOrigin;
  return "";
}

function configuredAllowedOrigins() {
  const raw = String(process.env.ROLESIFT_ALLOWED_ORIGINS || process.env["ROLE" + "CHECK_ALLOWED_ORIGINS"] || "");
  return new Set(
    [raw, require("./stripe-sandbox-preview").stripeSandboxPreviewOrigin(process.env)].join(",")
      .split(",")
      .map((item) => normalizeConfiguredOrigin(item))
      .filter(Boolean)
  );
}

function allowedChromeExtensionOrigin(origin) {
  if (configuredAllowedOrigins().has(origin)) return origin;
  if (configuredExtensionIds().some((extensionId) => origin === `chrome-extension://${extensionId}`)) return origin;
  if (allowAnyChromeExtensionInDev()) return origin;
  return "";
}

function configuredExtensionId() {
  return configuredExtensionIds()[0] || "";
}

function configuredExtensionIds() {
  return [
    process.env.EXTENSION_ID,
    process.env.ROLESIFT_EXTENSION_IDS
  ]
    .join(",")
    .split(",")
    .map((value) => String(value || "").trim().toLowerCase())
    .filter((value, index, list) => /^[a-p]{32}$/.test(value) && list.indexOf(value) === index);
}

function allowAnyChromeExtensionInDev() {
  return !isProductionRuntime() && process.env.ROLESIFT_STRICT_EXTENSION_CORS !== "true";
}

function allowLocalhostCors() {
  return !isProductionRuntime() || process.env.ROLESIFT_ALLOW_LOCALHOST_CORS === "true";
}

function isProductionRuntime() {
  return [
    process.env.VERCEL_ENV,
    process.env.NODE_ENV,
    process.env.ROLESIFT_ENV,
    process.env.ROLESIFT_APP_ENV
  ].some((value) => String(value || "").trim().toLowerCase() === "production");
}

function normalizeConfiguredOrigin(value) {
  const cleanValue = String(value || "").trim().replace(/\/$/, "");
  if (!cleanValue || cleanValue === "*") return "";
  return normalizeChromeExtensionOrigin(cleanValue) || normalizeWebOrigin(cleanValue);
}

function normalizeChromeExtensionOrigin(value) {
  const match = String(value || "").trim().replace(/\/$/, "").match(CHROME_EXTENSION_ORIGIN_PATTERN);
  return match ? `chrome-extension://${match[1].toLowerCase()}` : "";
}

function normalizeWebOrigin(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (!["https:", "http:"].includes(url.protocol)) return "";
    if ((url.pathname && url.pathname !== "/") || url.search || url.hash) return "";
    return url.origin;
  } catch {
    return "";
  }
}

module.exports = {
  allowedCorsOrigin,
  configuredAllowedOrigins,
  configuredExtensionId,
  configuredExtensionIds,
  isProductionRuntime
};
