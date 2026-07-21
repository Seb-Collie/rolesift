const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const rootDir = path.resolve(__dirname, "..");
const extensionDir = path.resolve(rootDir, process.argv[2] || ".");
const manifestPath = path.join(extensionDir, "manifest.json");
const releaseMode = process.argv.slice(3).includes("--release");
const PRODUCTION_EXTENSION_ID = "bcfdfkgonaljdogklcbopkpfflbicdol";

const failures = [];
const REQUIRED_DYNAMIC_SCRIPT_FILES = [
  "src/lib/domainPolicy.js",
  "src/lib/hostPermissions.js",
  "src/lib/jobMetadata.js",
  "src/lib/shared.js",
  "src/content/currentJobScan.js",
  "src/content/extractors/linkedinJobs.js",
  "src/content/extractors/genericJobBoards.js",
  "src/content/index.js"
];
const REQUIRED_DOMAIN_POLICY_STRINGS = [
  "restricted_expanded_current_job_scan",
  "approved_direct_scan",
  "manual_paste_fallback",
  "unknown_manual_or_expanded_scan_default"
];
const STALE_DOMAIN_POLICY_PATTERNS = [
  {
    pattern: /const\s+SCAN_MODES\s*=\s*{[^}]*\bapprovedDirect\s*:\s*"approved_direct"/,
    message: "SCAN_MODES.approvedDirect still points at approved_direct"
  },
  {
    pattern: /const\s+SCAN_MODES\s*=\s*{[^}]*\bunknownManualByDefault\s*:\s*"unknown_manual_by_default"/,
    message: "SCAN_MODES.unknownManualByDefault still points at unknown_manual_by_default"
  },
  {
    pattern: /const\s+SOURCE_MODES\s*=\s*{[^}]*\bapprovedDirect\s*:\s*"approved_direct"/,
    message: "SOURCE_MODES.approvedDirect still points at approved_direct"
  }
];
const FORBIDDEN_PAGE_AUTOMATION_PATTERN = /\b(?:button\s*\.\s*)?click\s*\(|\.\s*(?:scrollIntoView|scrollTo|scrollBy)\s*\(/;

if (!fs.existsSync(manifestPath)) {
  fail("manifest.json", "Missing extension manifest");
} else {
  const manifest = readJson(manifestPath);
  if (manifest) validateManifest(manifest);
}

validateDynamicScriptFiles();
validateSafeScanPackageGuards();
validateReleasePackageContents();

if (failures.length) {
  console.error("Extension package validation failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(`Extension package references validated for ${path.relative(rootDir, extensionDir) || "."}`);

function validateManifest(manifest) {
  validateExistingPath(manifest.action?.default_popup, "action.default_popup");
  validateExistingPath(manifest.browser_action?.default_popup, "browser_action.default_popup");
  validateExistingPath(manifest.options_page, "options_page");
  validateExistingPath(manifest.options_ui?.page, "options_ui.page");
  validateExistingPath(manifest.background?.service_worker, "background.service_worker");
  validateExistingPath(manifest.side_panel?.default_path, "side_panel.default_path");

  for (const [size, iconPath] of Object.entries(manifest.icons || {})) {
    validateExistingPath(iconPath, `icons.${size}`);
  }

  for (const [size, iconPath] of Object.entries(manifest.action?.default_icon || {})) {
    validateExistingPath(iconPath, `action.default_icon.${size}`);
  }

  for (const [index, script] of (manifest.content_scripts || []).entries()) {
    for (const [jsIndex, jsPath] of (script.js || []).entries()) {
      validateExistingPath(jsPath, `content_scripts[${index}].js[${jsIndex}]`);
    }
    for (const [cssIndex, cssPath] of (script.css || []).entries()) {
      validateExistingPath(cssPath, `content_scripts[${index}].css[${cssIndex}]`);
    }
  }

  for (const [index, resourceGroup] of (manifest.web_accessible_resources || []).entries()) {
    for (const [resourceIndex, resourcePath] of (resourceGroup.resources || []).entries()) {
      if (containsGlob(resourcePath)) continue;
      validateExistingPath(resourcePath, `web_accessible_resources[${index}].resources[${resourceIndex}]`);
    }
    for (const [matchIndex, matchPattern] of (resourceGroup.matches || []).entries()) {
      validateWebAccessibleResourceMatch(matchPattern, `web_accessible_resources[${index}].matches[${matchIndex}]`);
    }
  }

  const htmlPaths = [
    manifest.action?.default_popup,
    manifest.browser_action?.default_popup,
    manifest.options_page,
    manifest.options_ui?.page,
    manifest.side_panel?.default_path
  ].filter(Boolean);
  for (const htmlPath of htmlPaths) validateHtmlAssetReferences(htmlPath);

  if (!(manifest.permissions || []).includes("activeTab")) {
    fail("manifest.json", "Missing activeTab permission for user-initiated active-page scans");
  }
  if (!(manifest.permissions || []).includes("scripting")) {
    fail("manifest.json", "Missing scripting permission for runtime extractor injection");
  }
  const broadHostPatterns = new Set(["<all_urls>", "http://*/*", "https://*/*", "*://*/*"]);
  for (const pattern of manifest.host_permissions || []) {
    if (broadHostPatterns.has(pattern)) {
      fail("manifest.json", `Broad permanent host access is not allowed for user-initiated scans: ${pattern}`);
    }
  }
  const optionalHosts = (manifest.optional_host_permissions || []).slice().sort();
  if (JSON.stringify(optionalHosts) !== JSON.stringify(["http://*/*", "https://*/*"])) {
    fail("manifest.json", "User-initiated scan-anywhere fallback should expose only optional current-site host permissions");
  }
  if ((manifest.host_permissions || []).some((pattern) => /linkedin\.com|indeed\.com|targetjobs\.co\.uk/i.test(pattern))) {
    fail("manifest.json", "Job boards must not be listed in always-on host_permissions");
  }

  if (releaseMode) validateReleaseManifest(manifest);
}

function validateReleaseManifest(manifest) {
  if (!manifest.key) {
    fail("manifest.json", "Public-channel manifest must include the Chrome Web Store public key so unpacked acceptance uses the production extension ID");
  } else if (extensionIdFromManifestKey(manifest.key) !== PRODUCTION_EXTENSION_ID) {
    fail("manifest.json", `Public-channel manifest key must resolve to production extension ID ${PRODUCTION_EXTENSION_ID}`);
  }

  const expectedProductionHosts = ["https://rolesift.com/*", "https://www.rolesift.com/*"];
  const actualProductionHosts = (manifest.host_permissions || []).slice().sort();
  if (JSON.stringify(actualProductionHosts) !== JSON.stringify(expectedProductionHosts.slice().sort())) {
    fail("manifest.json", `Public-channel host_permissions must be exactly: ${expectedProductionHosts.join(", ")}`);
  }

  const contentMatches = (manifest.content_scripts || [])
    .flatMap((script) => Array.isArray(script?.matches) ? script.matches : [])
    .slice()
    .sort();
  if (JSON.stringify(contentMatches) !== JSON.stringify(expectedProductionHosts.slice().sort())) {
    fail("manifest.json", `Public-channel content-script matches must be exactly: ${expectedProductionHosts.join(", ")}`);
  }

  const manifestText = JSON.stringify(manifest);
  if (/localhost|127\.0\.0\.1|rolecheck-seven\.vercel\.app/i.test(manifestText)) {
    fail("manifest.json", "Public-channel manifest must not include localhost or the isolated acceptance backend");
  }
}

function validateReleasePackageContents() {
  if (!releaseMode) return;
  for (const relativePath of [
    "src/assets/brand/rolesift-logo-artwork.png",
    "site/assets/brand/rolesift-logo-artwork.png"
  ]) {
    if (fs.existsSync(path.join(extensionDir, relativePath))) {
      fail(relativePath, "Public-channel package must omit unreferenced full-resolution source artwork");
    }
  }
}

function extensionIdFromManifestKey(value) {
  try {
    const digest = crypto.createHash("sha256").update(Buffer.from(String(value || ""), "base64")).digest();
    return [...digest.subarray(0, 16)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .replace(/[0-9a-f]/g, (character) => String.fromCharCode("a".charCodeAt(0) + Number.parseInt(character, 16)));
  } catch {
    return "";
  }
}

function validateDynamicScriptFiles() {
  for (const scriptPath of REQUIRED_DYNAMIC_SCRIPT_FILES) {
    validateExistingPath(scriptPath, `dynamic script ${scriptPath}`);
  }
}

function validateSafeScanPackageGuards() {
  const domainPolicyPath = path.join(extensionDir, "src", "lib", "domainPolicy.js");
  const domainPolicy = readTextIfExists(domainPolicyPath);
  if (!domainPolicy) {
    fail("src/lib/domainPolicy.js", "Missing packaged domain policy");
  } else {
    for (const requiredString of REQUIRED_DOMAIN_POLICY_STRINGS) {
      if (!domainPolicy.includes(requiredString)) {
        fail("src/lib/domainPolicy.js", `Missing safe scan-mode string: ${requiredString}`);
      }
    }
    for (const staleCheck of STALE_DOMAIN_POLICY_PATTERNS) {
      if (staleCheck.pattern.test(domainPolicy)) {
        fail("src/lib/domainPolicy.js", staleCheck.message);
      }
    }
  }

  const contentDir = path.join(extensionDir, "src", "content");
  if (!fs.existsSync(contentDir)) return;
  for (const filePath of walkFiles(contentDir, ".js")) {
    const relativePath = path.relative(extensionDir, filePath).replace(/\\/g, "/");
    const content = fs.readFileSync(filePath, "utf8");
    if (FORBIDDEN_PAGE_AUTOMATION_PATTERN.test(content)) {
      fail(relativePath, "Packaged content scripts must not click buttons or scroll pages automatically");
    }
  }

  const popupPath = path.join(extensionDir, "src", "popup", "popup.js");
  const popupSource = readTextIfExists(popupPath);
  if (popupSource) {
    if (!popupSource.includes("ROLESIFT_GET_ACTIVE_JOB_READINESS_V8")) {
      fail("src/popup/popup.js", "Packaged sidebar must use the latest versioned active-job readiness message");
    }
    if (!popupSource.includes("ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8")) {
      fail("src/popup/popup.js", "Packaged sidebar must use the latest versioned active-job extraction message");
    }
    if (!popupSource.includes("ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT_V1")) {
      fail("src/popup/popup.js", "Packaged sidebar must support the LinkedIn extraction snapshot action");
    }
    if (!popupSource.includes("active-job-visible-anchor-v1")) {
      fail("src/popup/popup.js", "Packaged sidebar must reject stale active-job helper responses");
    }
    if (popupSource.includes('title: "Full description needed"')) {
      fail("src/popup/popup.js", "Packaged sidebar still contains duplicated full-description failure copy");
    }
    if (!popupSource.includes("__ROLESIFT_SCANNER_DEBUG_STATE__")) {
      fail("src/popup/popup.js", "Packaged sidebar is missing the scanner debug state hook");
    }
    if (releaseMode && !/function isPopupScannerDebugEnabled\(\) \{\s*return false;\s*\}/.test(popupSource)) {
      fail("src/popup/popup.js", "Public-channel package must hard-disable popup scanner diagnostics");
    }
  }

  const popupHtmlPath = path.join(extensionDir, "src", "popup", "popup.html");
  const popupHtml = readTextIfExists(popupHtmlPath);
  if (popupHtml && /scannerDebugPanel|scannerDebugToggle|Scanner debug:/i.test(popupHtml)) {
    fail("src/popup/popup.html", "Packaged sidebar must not contain scanner diagnostic UI");
  }

  const buildInfoPath = path.join(extensionDir, "src", "lib", "buildInfo.js");
  const buildInfoSource = readTextIfExists(buildInfoPath);
  const requiredPopupMarker = releaseMode ? "popup-v27" : "popup-debug-v27";
  if (!buildInfoSource || !buildInfoSource.includes("RoleSiftBuildInfo") || !buildInfoSource.includes(requiredPopupMarker)) {
    fail("src/lib/buildInfo.js", "Packaged extension is missing the scanner build marker");
  }
  if (releaseMode && (!buildInfoSource.includes('"buildName": "release"') || !buildInfoSource.includes('"debugDiagnosticsEnabled": false'))) {
    fail("src/lib/buildInfo.js", "Public-channel build marker must identify a release with diagnostics disabled");
  }

  if (releaseMode) {
    const apiClientSource = readTextIfExists(path.join(extensionDir, "src", "lib", "apiClient.js"));
    if (!/function isScannerDebugRequest\(\) \{\s*return false;\s*\}/.test(apiClientSource) || !apiClientSource.includes("const enabled = false;")) {
      fail("src/lib/apiClient.js", "Public-channel package must suppress scanner debug requests and payload logging");
    }
    const overlaySource = readTextIfExists(path.join(extensionDir, "src", "content", "index.js"));
    if (!overlaySource.includes("const DEBUG_OVERLAY = false;")) {
      fail("src/content/index.js", "Public-channel package must hard-disable overlay diagnostics");
    }
  }

  const currentJobScanPath = path.join(extensionDir, "src", "content", "currentJobScan.js");
  const currentJobScanSource = readTextIfExists(currentJobScanPath);
  if (currentJobScanSource) {
    if (!currentJobScanSource.includes("active-job-visible-anchor-v1")) {
      fail("src/content/currentJobScan.js", "Packaged active-job helper is missing the current helper version");
    }
    if (!currentJobScanSource.includes("ROLESIFT_GET_ACTIVE_JOB_READINESS_V8")) {
      fail("src/content/currentJobScan.js", "Packaged active-job helper must support the latest versioned readiness message");
    }
    if (!currentJobScanSource.includes("ROLESIFT_EXTRACT_ACTIVE_JOB_FOR_SCAN_V8")) {
      fail("src/content/currentJobScan.js", "Packaged active-job helper must support the latest versioned extraction message");
    }
    if (!currentJobScanSource.includes("ROLESIFT_LINKEDIN_EXTRACTION_SNAPSHOT_V1")) {
      fail("src/content/currentJobScan.js", "Packaged active-job helper must support safe LinkedIn extraction snapshots");
    }
  }
}

function validateHtmlAssetReferences(htmlPath) {
  const absoluteHtmlPath = path.join(extensionDir, htmlPath);
  if (!fs.existsSync(absoluteHtmlPath)) return;
  const html = fs.readFileSync(absoluteHtmlPath, "utf8");
  const baseDir = path.dirname(absoluteHtmlPath);
  const attrPattern = /\b(?:src|href)=["']([^"']+)["']/gi;
  let match;
  while ((match = attrPattern.exec(html))) {
    const assetPath = match[1].trim();
    if (shouldSkipAsset(assetPath)) continue;
    const resolved = path.resolve(baseDir, assetPath);
    if (!resolved.startsWith(extensionDir)) {
      fail(htmlPath, `Asset reference escapes extension package: ${assetPath}`);
      continue;
    }
    if (!fs.existsSync(resolved)) {
      fail(htmlPath, `Missing referenced asset: ${assetPath}`);
    }
  }
}

function validateExistingPath(relativePath, label) {
  if (!relativePath) return;
  if (path.isAbsolute(relativePath)) {
    fail(label, `Must be extension-relative, not absolute: ${relativePath}`);
    return;
  }
  if (!fs.existsSync(path.join(extensionDir, relativePath))) {
    fail(label, `Missing file: ${relativePath}`);
  }
}

function validateWebAccessibleResourceMatch(matchPattern, label) {
  const value = String(matchPattern || "");
  if (!/^https?:\/\/[^/\s]+\/\*$/.test(value)) {
    fail(label, `Invalid MV3 web-accessible resource match pattern: ${value || "(empty)"}`);
  }
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(path.relative(extensionDir, filePath), `Invalid JSON: ${error.message}`);
    return null;
  }
}

function readTextIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return "";
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    fail(path.relative(extensionDir, filePath), `Could not read file: ${error.message}`);
    return "";
  }
}

function walkFiles(directory, extension) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(entryPath, extension));
    } else if (!extension || entryPath.endsWith(extension)) {
      files.push(entryPath);
    }
  }
  return files;
}

function fail(label, message) {
  failures.push(`${label}: ${message}`);
}

function containsGlob(value) {
  return /[*?[\]{}]/.test(String(value || ""));
}

function shouldSkipAsset(value) {
  const cleanValue = String(value || "");
  return !cleanValue ||
    cleanValue.startsWith("#") ||
    cleanValue.startsWith("http://") ||
    cleanValue.startsWith("https://") ||
    cleanValue.startsWith("mailto:") ||
    cleanValue.startsWith("data:") ||
    cleanValue.startsWith("chrome://");
}
