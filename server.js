const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { assertSafeLocalCloudConfiguration } = require("./api/runtime-safety");

const ROOT_DIR = resolveProjectRoot();
const envLocal = loadEnvLocal();
// Vercel imports this handler; `node server.js` starts the local listener.
// Hosting flags must never bypass the guard for a direct local launch.
const importedVercelHandler = require.main !== module &&
  process.env.VERCEL === "1" &&
  ["production", "preview"].includes(process.env.VERCEL_ENV);
if (!importedVercelHandler) {
  assertSafeLocalCloudConfiguration({
    runtimeEnv: process.env,
    sourceKeys: envLocal.keys
  });
}

const { handleAnalyzeJob } = require("./api/analyze-job");
const { handleAccountStatus } = require("./api/account-status");
const { handleAdminGrantTestCredits, handleAdminValidation } = require("./api/admin-validation");
const { handleApplicationPlaybook } = require("./api/application-playbook");
const { handleApplications } = require("./api/applications-data");
const { handleAuthRoute } = require("./api/auth-routes");
const { handleBetaFeedback } = require("./api/beta-feedback");
const { handleCreateBillingPortalSession } = require("./api/create-billing-portal-session");
const { handleCreateCheckoutSession } = require("./api/create-checkout-session");
const { handleDashboardSummary, handleScanHistory } = require("./api/dashboard-data");
const { handleExtractProfile, handleExtractProfileDiagnostics } = require("./api/extract-profile");
const { handleGenerateImage } = require("./api/generate-image");
const { handleJobFitProfile } = require("./api/job-fit-profile");
const { handleDeleteAccount, handleDeleteProfileData, handleDeleteScanHistory, handleExportData } = require("./api/privacy-controls");
const { handleProfileSettings } = require("./api/profile-settings");
const { handlePriorityPlan } = require("./api/priority-plan");
const { handleScanAllowance } = require("./api/scan-allowance");
const { handleScanFeedback } = require("./api/scan-feedback");
const { handleScannerAlertTest } = require("./api/scanner-alert-test");
const { handleScannerEvent } = require("./api/scanner-event");
const { handleStripeWebhook } = require("./api/stripe-webhook");
const { getSupabasePublicConfig, sendSupabaseConfig } = require("./api/supabase-auth");
const { recordOperationalError } = require("./api/monitoring");
const { getAcquisitionConfig, isRolePathEnabled, requireValidAcquisitionConfig } = require("./api/acquisition-config");

requireValidAcquisitionConfig();
logStartupEnvStatus();

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const STATIC_ROOT_FILES = new Set([
  "index.html",
  "favicon.ico",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "favicon-48x48.png",
  "favicon-96x96.png",
  "favicon-192x192.png",
  "apple-touch-icon.png",
  "android-chrome-192x192.png",
  "android-chrome-512x512.png",
  "robots.txt",
  "sitemap.xml",
  "googlefa94edf2a95c40a0.html",
  "site.webmanifest"
]);
const STATIC_ALLOWED_PREFIXES = [
  "site/",
  "preview/",
  "src/assets/",
  "src/content/",
  "src/icons/",
  "src/lib/",
  "src/options/",
  "src/popup/",
  "favicons/"
];

const server = http.createServer(handleRequest);

async function handleRequest(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  setBaseSecurityHeaders(res);

  try {
    await routeRequest(req, res, url);
  } catch (error) {
    await recordUnhandledApiException(req, res, url, error).catch(() => {});
    if (!res.headersSent) {
      res.writeHead(error.statusCode || 500, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({
        ok: false,
        error: error.code || "API_EXCEPTION",
        message: "RoleSift could not complete that request."
      }));
      return;
    }
    res.end();
  }
}

function setBaseSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader(
    "Content-Security-Policy",
    process.env.NODE_ENV === "production"
      ? "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'self' blob:"
      : "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  );
}

async function routeRequest(req, res, url) {
  if (url.pathname === "/") {
    serveStatic("/site/index.html", req, res);
    return;
  }

  if (url.pathname === "/admin/validation") {
    serveStatic("/site/admin-validation.html", req, res);
    return;
  }

  if (url.pathname === "/settings" || url.pathname === "/settings/" || url.pathname === "/account/settings" || url.pathname === "/account/settings/") {
    serveStatic("/site/settings.html", req, res);
    return;
  }

  if (url.pathname === "/dashboard/scans" || url.pathname === "/dashboard/scans/") {
    serveStatic("/site/scan-history.html", req, res);
    return;
  }

  if (url.pathname === "/dashboard/applications" || url.pathname === "/dashboard/applications/") {
    serveStatic("/site/applications.html", req, res);
    return;
  }

  if (
    url.pathname === "/dashboard/playbook" ||
    url.pathname === "/dashboard/playbook/" ||
    url.pathname === "/site/playbook.html"
  ) {
    if (!isRolePathEnabled()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end("Not found");
      return;
    }
    serveStatic("/site/playbook.html", req, res);
    return;
  }

  if (url.pathname === "/dashboard/priority-plan" || url.pathname === "/dashboard/priority-plan/") {
    serveStatic("/site/priority-plan.html", req, res);
    return;
  }

  if (url.pathname === "/api/analyze-job") {
    await handleAnalyzeJob(req, res);
    return;
  }

  if (url.pathname === "/api/account-status") {
    await handleAccountStatus(req, res);
    return;
  }

  if (url.pathname === "/api/admin/validation-summary") {
    await handleAdminValidation(req, res);
    return;
  }

  if (url.pathname === "/api/admin/grant-test-credits") {
    await handleAdminGrantTestCredits(req, res);
    return;
  }

  if (url.pathname === "/api/dashboard-summary") {
    await handleDashboardSummary(req, res);
    return;
  }

  if (url.pathname === "/api/scan-history") {
    await handleScanHistory(req, res);
    return;
  }

  if (url.pathname === "/api/applications") {
    await handleApplications(req, res);
    return;
  }

  if (url.pathname === "/api/priority-plan") {
    await handlePriorityPlan(req, res);
    return;
  }

  if (url.pathname === "/api/application-playbook") {
    await handleApplicationPlaybook(req, res);
    return;
  }

  if (url.pathname === "/api/profile-settings") {
    await handleProfileSettings(req, res);
    return;
  }

  if (url.pathname === "/api/extract-profile" || url.pathname === "/api/profile/extract") {
    await handleExtractProfile(req, res);
    return;
  }

  if (url.pathname === "/api/profile/extract-diagnostics") {
    await handleExtractProfileDiagnostics(req, res);
    return;
  }

  if (url.pathname === "/api/generate-image") {
    await handleGenerateImage(req, res);
    return;
  }

  if (url.pathname === "/api/job-fit-profile" || url.pathname === "/api/profile/save") {
    await handleJobFitProfile(req, res);
    return;
  }

  if (url.pathname === "/api/export-data") {
    await handleExportData(req, res);
    return;
  }

  if (url.pathname === "/api/delete-scan-history") {
    await handleDeleteScanHistory(req, res);
    return;
  }

  if (url.pathname === "/api/delete-profile-data") {
    await handleDeleteProfileData(req, res);
    return;
  }

  if (url.pathname === "/api/delete-account") {
    await handleDeleteAccount(req, res);
    return;
  }

  if (url.pathname === "/api/scan-allowance") {
    await handleScanAllowance(req, res);
    return;
  }

  if (url.pathname === "/api/scan-feedback") {
    await handleScanFeedback(req, res);
    return;
  }

  if (url.pathname === "/api/scanner-event") {
    await handleScannerEvent(req, res);
    return;
  }

  if (url.pathname === "/api/admin/scanner-alert-test") {
    await handleScannerAlertTest(req, res);
    return;
  }


  if (url.pathname === "/api/beta-feedback") {
    await handleBetaFeedback(req, res);
    return;
  }

  if (url.pathname === "/api/create-checkout-session") {
    await handleCreateCheckoutSession(req, res);
    return;
  }

  if (url.pathname === "/api/create-billing-portal-session") {
    await handleCreateBillingPortalSession(req, res);
    return;
  }

  if (url.pathname === "/api/stripe-webhook") {
    await handleStripeWebhook(req, res);
    return;
  }

  const authMatch = normalizeApiPath(url.pathname).match(/^\/api\/auth\/(signup|login|logout|refresh|resend|recover|reset-password|extension-code|extension-exchange|invite-code|update-user)$/);
  if (authMatch) {
    await handleAuthRoute(req, res, authMatch[1]);
    return;
  }

  if (url.pathname === "/api/supabase-config") {
    sendSupabaseConfig(req, res);
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({
      ok: false,
      error: "API_ROUTE_NOT_FOUND",
      message: "API route not found. Start the RoleSift Node server with `node server.js`; the Python static server cannot handle API routes."
    }));
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    return;
  }

  serveStatic(url.pathname, req, res);
}

async function recordUnhandledApiException(req, res, url, error) {
  const statusCode = Number(error.statusCode || 500);
  await recordOperationalError({
    source: "server",
    eventType: "api_exception",
    severity: statusCode >= 500 ? "error" : "warning",
    requestId: requestIdFromHeaders(req),
    statusCode,
    errorCode: error.code || "API_EXCEPTION",
    errorCategory: "api_exception",
    message: error.message || "Unhandled API exception.",
    path: url?.pathname || req.url,
    method: req.method,
    metadata: {
      apiRoute: String(url?.pathname || "").startsWith("/api/"),
      headersSent: Boolean(res?.headersSent)
    }
  });
}

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`RoleSift dev server running at http://${HOST}:${PORT}/`);
  });
}

function serveStatic(pathname, req, res) {
  const normalizedPath = pathname === "/" ? "index.html" : safePath(pathname);
  if (!normalizedPath) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad request");
    return;
  }

  if (!isAllowedStaticPath(normalizedPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  let filePath = path.join(ROOT_DIR, normalizedPath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }

  const relativePath = path.relative(ROOT_DIR, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const headers = { "Content-Type": contentType(filePath) };
  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function isAllowedStaticPath(relativePath) {
  const cleanPath = String(relativePath || "").replace(/\\/g, "/");
  if (!cleanPath || cleanPath.includes("\0")) return false;
  const segments = cleanPath.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || segment.startsWith("."))) {
    return false;
  }
  if (isBlockedPublicStaticPath(cleanPath)) return false;
  if (STATIC_ROOT_FILES.has(cleanPath)) return true;
  return STATIC_ALLOWED_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));
}

function isBlockedPublicStaticPath(cleanPath) {
  if (process.env.SERVE_DEV_PAGES === "1" && process.env.NODE_ENV !== "production" && !process.env.VERCEL) return false;
  if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) return false;
  return (/^src(?:\/|$)/i.test(cleanPath) && cleanPath !== "src/lib/applicationPlaybookShared.js") ||
    /^preview(?:\/|$)/i.test(cleanPath) ||
    /^site\/dev-/i.test(cleanPath) ||
    /^site\/developer(?:-|\.|\/)/i.test(cleanPath) ||
    /^site\/admin-(?!validation\.html$)/i.test(cleanPath);
}

function safePath(pathname) {
  try {
    const decoded = decodeURIComponent(pathname);
    const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, "");
    if (normalized.includes("\0")) return "";
    return normalized.replace(/^[/\\]/, "");
  } catch {
    return "";
  }
}

function normalizeApiPath(pathname) {
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "");
}

function requestIdFromHeaders(req) {
  return String(req?.headers?.["x-rolesift-request-id"] || req?.headers?.["x-request-id"] || "")
    .replace(/[^a-zA-Z0-9_.:-]/g, "")
    .slice(0, 120);
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon"
  }[extension] || "application/octet-stream";
}

function resolveProjectRoot() {
  const candidates = [
    __dirname,
    process.cwd(),
    path.resolve(__dirname, ".."),
    path.resolve(process.cwd(), "..")
  ];

  for (const candidate of Array.from(new Set(candidates))) {
    if (fs.existsSync(path.join(candidate, "site", "index.html"))) {
      return candidate;
    }
  }

  return __dirname;
}

function loadEnvLocal() {
  const envPath = path.join(ROOT_DIR, ".env.local");
  if (!fs.existsSync(envPath)) return { loaded: false, keys: [] };

  const dotenvValues = loadWithDotenv(envPath);
  const values = dotenvValues || loadWithFallbackParser(envPath);
  return {
    loaded: true,
    keys: Object.entries(values)
      .filter(([, value]) => String(value || "").trim())
      .map(([key]) => key)
  };
}

function loadWithDotenv(envPath) {
  try {
    const result = require("dotenv").config({ path: envPath, override: false });
    return result.parsed || {};
  } catch {
    return null;
  }
}

function loadWithFallbackParser(envPath) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  const parsed = {};
  for (const line of lines) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("export ")) trimmed = trimmed.slice(7).trim();
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    if (!key) continue;
    const value = unquoteEnvValue(rawValue);
    parsed[key] = value;
    if (!process.env[key]) process.env[key] = value;
  }
  return parsed;
}

function unquoteEnvValue(value) {
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function logStartupEnvStatus() {
  const supabaseConfig = getSupabasePublicConfig();
  const acquisition = getAcquisitionConfig();
  const status = {
    envLocalPresent: fs.existsSync(path.join(ROOT_DIR, ".env.local")),
    required: {
      NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    },
    supabasePublicConfigValid: supabaseConfig.configured,
    supabasePublicConfigIssue: supabaseConfig.configured ? "" : supabaseConfig.configError,
    supabasePublicConfigWarning: supabaseConfig.configWarning || "",
    acquisition: {
      mode: acquisition.mode,
      configured: acquisition.valid,
      inviteRequired: acquisition.inviteRequired,
      paidCheckoutEnabled: acquisition.paidCheckoutEnabled,
      supportConfigured: acquisition.supportEmailValid
    },
    optionalServerOnly: {
      SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      ROLESIFT_USE_OPENAI: (process.env.ROLESIFT_USE_OPENAI || process.env["ROLE" + "CHECK_USE_OPENAI"]) === "true",
      OPENAI_API_KEY: Boolean(process.env.OPENAI_API_KEY),
      OPENAI_MODEL: Boolean(process.env.OPENAI_MODEL),
      OPENAI_MODEL_QUICK: Boolean(process.env.OPENAI_MODEL_QUICK),
      OPENAI_MODEL_FULL: Boolean(process.env.OPENAI_MODEL_FULL),
      OPENAI_MODEL_DEEP: Boolean(process.env.OPENAI_MODEL_DEEP)
    }
  };
  console.log(`RoleSift env status ${JSON.stringify(status)}`);
}

module.exports = handleRequest;
