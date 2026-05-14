const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const extensionDir = path.resolve(rootDir, process.argv[2] || ".");
const manifestPath = path.join(extensionDir, "manifest.json");

const failures = [];
const REQUIRED_DYNAMIC_SCRIPT_FILES = [
  "src/lib/domainPolicy.js",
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
