const fs = require("node:fs");
const path = require("node:path");
const { generateExtensionIcons } = require("./generate-extension-icons");

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "dist", "rolesift-private-test");
const productionAppUrl = "https://rolesift.com";
const packageJson = require(path.join(rootDir, "package.json"));
const legacyBuildSlug = "role" + "check";
const legacyOutputPaths = [
  path.join(rootDir, "dist", `${legacyBuildSlug}-private-test`),
  path.join(rootDir, "dist", `${legacyBuildSlug}-private-test.zip`)
];

const copyEntries = [
  "src"
];

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await generateExtensionIcons();

  for (const legacyPath of legacyOutputPaths) {
    fs.rmSync(legacyPath, { recursive: true, force: true });
  }
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });

  copyFile(
    path.join(rootDir, "manifest.private-test.json"),
    path.join(outputDir, "manifest.json")
  );

  for (const entry of copyEntries) {
    copyRecursive(path.join(rootDir, entry), path.join(outputDir, entry));
  }

  copySiteAssets();
  rewritePackagedOptionsLinks();
  writePackagedBuildInfo();

  console.log(`RoleSift private-test extension copied to ${path.relative(rootDir, outputDir)}`);
  console.log("Load that folder with chrome://extensions -> Load unpacked for private QA.");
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
  let html = fs.readFileSync(optionsPath, "utf8");
  html = html.replace(
    'href="../../site/index.html"',
    `href="${productionAppUrl}/site/index.html"`
  );
  fs.writeFileSync(optionsPath, html);
}

function writePackagedBuildInfo() {
  const buildTimestamp = new Date().toISOString();
  const buildId = `private-${buildTimestamp.replace(/[^0-9TZ]/g, "").slice(0, 15)}`;
  const buildInfoPath = path.join(outputDir, "src", "lib", "buildInfo.js");
  const source = `(function (root) {
  root.RoleSiftBuildInfo = ${JSON.stringify({
    packageName: packageJson.name || "rolesift-extension",
    packageVersion: packageJson.version || "",
    buildName: "private-test",
    buildId,
    buildTimestamp,
    popupBundleVersion: "popup-debug-v11"
  }, null, 2)};

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.RoleSiftBuildInfo;
  }
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
`;
  fs.writeFileSync(buildInfoPath, source);
}

function copyRecursive(source, destination) {
  if (path.basename(source) === ".DS_Store") return;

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
