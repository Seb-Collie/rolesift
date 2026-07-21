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
  for (const file of ["site.css", "site.js", "app.js", "supabase-client.js", "rolesift-logo-wordmark.png", "favicon.ico", "favicon-16x16.png", "favicon-32x32.png", "favicon-48x48.png", "favicon-96x96.png", "favicon-192x192.png", "apple-touch-icon.png", "android-chrome-192x192.png", "android-chrome-512x512.png", "site.webmanifest"]) {
    copyFile(path.join(rootDir, "site", file), path.join(siteOutputDir, file));
  }
  copyRecursive(path.join(rootDir, "site", "assets"), path.join(siteOutputDir, "assets"));
}

function rewritePackagedOptionsLinks() {
  const optionsPath = path.join(outputDir, "src", "options", "options.html");
  replaceRequired(optionsPath, 'href="../../site/index.html"', `href="${productionAppUrl}/site/index.html"`);
}

function stripReleaseDiagnostics() {
  const popupPath = path.join(outputDir, "src", "popup", "popup.js");
  let popup = fs.readFileSync(popupPath, "utf8");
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
    buildId: `release-${packageJson.version}-${buildMetadata.commit.slice(0, 12)}`,
    buildTimestamp: buildMetadata.timestamp.toISOString(),
    sourceCommit: buildMetadata.commit,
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
  const commit = commitResult.status === 0 ? commitResult.stdout.trim() : "unknown";
  const commitEpoch = Number.parseInt(timeResult.status === 0 ? timeResult.stdout.trim() : "", 10);
  const epoch = Number.isFinite(sourceDateEpoch) && sourceDateEpoch >= 315532800
    ? sourceDateEpoch
    : Number.isFinite(commitEpoch) && commitEpoch >= 315532800
      ? commitEpoch
      : 315532800;
  return { commit, timestamp: new Date(epoch * 1000) };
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

function copyRecursive(source, destination) {
  if (path.basename(source) === ".DS_Store") return;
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
