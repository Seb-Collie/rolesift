const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { generateExtensionIcons } = require("./generate-extension-icons");

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "dist", "rolesift-release");
const productionAppUrl = "https://rolesift.com";
const packageJson = require(path.join(rootDir, "package.json"));
const buildMetadata = resolveBuildMetadata();

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await generateExtensionIcons();
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });

  copyFile(path.join(rootDir, "manifest.release.json"), path.join(outputDir, "manifest.json"));
  copyRecursive(path.join(rootDir, "src"), path.join(outputDir, "src"));
  copySiteAssets();
  rewritePackagedOptionsLinks();
  stripReleaseDiagnostics();
  writePackagedBuildInfo();
  normalizePackageTimestamps(outputDir, buildMetadata.timestamp);

  console.log(`RoleSift release extension copied to ${path.relative(rootDir, outputDir)}`);
  console.log("This folder is the public-channel packaging candidate; exact-package browser acceptance is still required.");
}

function copySiteAssets() {
  const siteOutputDir = path.join(outputDir, "site");
  fs.mkdirSync(siteOutputDir, { recursive: true });
  copyFile(path.join(rootDir, "site", "site.css"), path.join(siteOutputDir, "site.css"));
}

function rewritePackagedOptionsLinks() {
  const optionsPath = path.join(outputDir, "src", "options", "options.html");
  replaceRequired(optionsPath, 'href="../../site/index.html"', `href="${productionAppUrl}/site/index.html"`);
}

function stripReleaseDiagnostics() {
  const popupPath = path.join(outputDir, "src", "popup", "popup.js");
  let popup = fs.readFileSync(popupPath, "utf8");
  popup = replaceRequiredBlock(
    popup,
    "async function startCurrentJobScan(scanType, options = {}) {",
    "function waitForPaint(timeoutMs = 100) {",
    `async function startCurrentJobScan() {
  openManualScanFallback();
  statusEl.textContent = "Direct capture isn’t available on this site. Paste the full job description instead.";
}

function optionalHostPermissionPatternForUrl() {
  return "";
}

function waitForPaint(timeoutMs = 100) {`
  );
  popup = replaceRequiredBlock(
    popup,
    "async function revalidateCurrentJobScanContext(expected = {}, options = {}) {",
    "function popupResponseIdentityMatches(response = {}, scanContext = {}, job = {}) {",
    `async function revalidateCurrentJobScanContext() {
  return false;
}

function popupResponseIdentityMatches(response = {}, scanContext = {}, job = {}) {`
  );
  popup = popup.replace(/\nif \(typeof module !== "undefined" && module\.exports\) \{[\s\S]*\}\s*$/, "\n");
  popup = replaceRequiredText(popup, 'const POPUP_BUNDLE_VERSION = "popup-debug-v27";', 'const POPUP_BUNDLE_VERSION = "popup-v27";');
  popup = replaceRequiredText(
    popup,
    `function isPopupScannerDebugEnabled() {
  try {
    return localStorage.getItem("rolesift_debug_scanner") === "1";
  } catch {
    return false;
  }
}`,
    `function isPopupScannerDebugEnabled() {
  return false;
}`
  );
  fs.writeFileSync(popupPath, popup);

  const apiClientPath = path.join(outputDir, "src", "lib", "apiClient.js");
  let apiClient = fs.readFileSync(apiClientPath, "utf8");
  apiClient = replaceRequiredText(
    apiClient,
    `  function isScannerDebugRequest(job = {}) {
    try {
      if (job?.debugScanner === true || job?.debugScanner?.enabled === true) return true;
      return root.localStorage?.getItem?.("rolesift_debug_scanner") === "1";
    } catch {
      return false;
    }
  }`,
    `  function isScannerDebugRequest() {
    return false;
  }`
  );
  apiClient = replaceRequiredText(
    apiClient,
    '      const enabled = root.localStorage?.getItem?.("rolesift_debug_scanner") === "1";',
    "      const enabled = false;"
  );
  fs.writeFileSync(apiClientPath, apiClient);

  const sharedPath = path.join(outputDir, "src", "lib", "shared.js");
  replaceRequired(
    sharedPath,
    '  const LOCAL_DEV_APP_URL = "http://127.0.0.1:4173";',
    '  const LOCAL_DEV_APP_URL = "https://rolesift.com";'
  );

  const backgroundPath = path.join(outputDir, "src", "background", "index.js");
  let background = fs.readFileSync(backgroundPath, "utf8");
  background = replaceRequiredBlock(
    background,
    "function setupContextMenus() {",
    "async function consumePendingManualSelection() {",
    `function setupContextMenus() {}

async function consumePendingManualSelection() {`
  );
  fs.writeFileSync(backgroundPath, background);

  const overlayPath = path.join(outputDir, "src", "content", "index.js");
  replaceRequired(overlayPath, "  const DEBUG_OVERLAY = overlayDebugEnabled();", "  const DEBUG_OVERLAY = false;");
}

function writePackagedBuildInfo() {
  const buildInfoPath = path.join(outputDir, "src", "lib", "buildInfo.js");
  const source = `(function (root) {
  root.RoleSiftBuildInfo = ${JSON.stringify({
    packageName: packageJson.name || "rolesift-extension",
    packageVersion: packageJson.version || "",
    buildName: "release",
    buildId: `release-${packageJson.version}-${buildMetadata.commit.slice(0, 12)}${buildMetadata.dirty ? "-dirty" : ""}`,
    buildTimestamp: buildMetadata.timestamp.toISOString(),
    sourceCommit: buildMetadata.commit,
    sourceDirty: buildMetadata.dirty,
    popupBundleVersion: "popup-v27",
    debugDiagnosticsEnabled: false
  }, null, 2)};

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.RoleSiftBuildInfo;
  }
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
`;
  fs.writeFileSync(buildInfoPath, source);
}

function resolveBuildMetadata() {
  const sourceDateEpoch = Number.parseInt(process.env.SOURCE_DATE_EPOCH || "", 10);
  const commitResult = spawnSync("git", ["rev-parse", "HEAD"], { cwd: rootDir, encoding: "utf8" });
  const timeResult = spawnSync("git", ["show", "-s", "--format=%ct", "HEAD"], { cwd: rootDir, encoding: "utf8" });
  const statusResult = spawnSync("git", ["status", "--porcelain", "--untracked-files=normal"], { cwd: rootDir, encoding: "utf8" });
  const commit = commitResult.status === 0 ? commitResult.stdout.trim() : "unknown";
  const commitEpoch = Number.parseInt(timeResult.status === 0 ? timeResult.stdout.trim() : "", 10);
  const epoch = Number.isFinite(sourceDateEpoch) && sourceDateEpoch >= 315532800
    ? sourceDateEpoch
    : Number.isFinite(commitEpoch) && commitEpoch >= 315532800
      ? commitEpoch
      : 315532800;
  const dirty = statusResult.status !== 0 || Boolean(statusResult.stdout.trim());
  return { commit, dirty, timestamp: new Date(epoch * 1000) };
}

function normalizePackageTimestamps(directory, timestamp) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) normalizePackageTimestamps(entryPath, timestamp);
    fs.utimesSync(entryPath, timestamp, timestamp);
  }
  fs.utimesSync(directory, timestamp, timestamp);
}

function replaceRequired(filePath, expected, replacement) {
  const source = fs.readFileSync(filePath, "utf8");
  fs.writeFileSync(filePath, replaceRequiredText(source, expected, replacement));
}

function replaceRequiredText(source, expected, replacement) {
  if (!source.includes(expected)) {
    throw new Error(`Release packaging guard did not find required source fragment: ${expected.slice(0, 100)}`);
  }
  return source.replace(expected, replacement);
}

function replaceRequiredBlock(source, startMarker, endMarker, replacement) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`Release packaging guard could not isolate legacy block: ${startMarker}`);
  }
  return `${source.slice(0, start)}${replacement}${source.slice(end + endMarker.length)}`;
}

function copyRecursive(source, destination) {
  if (path.basename(source) === ".DS_Store") return;
  const relativeSource = path.relative(rootDir, source).replaceAll(path.sep, "/");
  if (new Set([
    "src/content/currentJobScan.js",
    "src/content/extractors/linkedinJobs.js"
  ]).has(relativeSource)) return;
  // Keep editable, full-resolution artwork in source control, not in the
  // Chrome Web Store bundle. Runtime pages use the generated logo/icon files.
  if (path.basename(source) === "rolesift-logo-artwork.png") return;
  const stats = fs.statSync(source);
  if (stats.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const child of fs.readdirSync(source)) {
      copyRecursive(path.join(source, child), path.join(destination, child));
    }
    return;
  }
  copyFile(source, destination);
}

function copyFile(source, destination) {
  if (!fs.existsSync(source)) {
    throw new Error(`Missing extension packaging source: ${path.relative(rootDir, source)}`);
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}
