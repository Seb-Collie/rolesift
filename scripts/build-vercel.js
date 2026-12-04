const fs = require("node:fs");
const path = require("node:path");
const { generateSiteFavicons } = require("./generate-site-favicons");
const { requireValidAcquisitionConfig } = require("../api/acquisition-config");

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "public");

const rootEntries = [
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
  "favicons",
  "robots.txt",
  "sitemap.xml",
  "googlefa94edf2a95c40a0.html",
  "site.webmanifest"
];

const publicSiteEntries = [
  "access-status.js",
  "admin-validation.html",
  "app.js",
  "applications.html",
  "cancellation-refund.html",
  "confirm-email.html",
  "contact-support.html",
  "contact.html",
  "cookie-policy.html",
  "create-account.html",
  "dashboard.html",
  "download-extension.html",
  "extension-options.html",
  "faq.html",
  "feedback.html",
  "feedback.js",
  "features.html",
  "index.html",
  "invite-access.html",
  "login.html",
  "our-story.html",
  "page-guard.js",
  "plans.html",
  "playbook.html",
  "pricing.html",
  "priority-plan.html",
  "privacy-policy.html",
  "privacy.html",
  "private-beta.html",
  "refund-cancellation.html",
  "rolesift-logo-wordmark.png",
  "scan-history.html",
  "security.html",
  "settings.html",
  "setup.html",
  "setup-navigation.js",
  "site.css",
  "site.js",
  "supabase-client.js",
  "terms.html",
  "trust-security.html",
  "xlsx-export.js",
  "assets"
].map((entry) => `site/${entry}`);

const publicSharedEntries = [
  "src/lib/applicationPlaybookShared.js"
];

const publicEntries = [...rootEntries, ...publicSiteEntries, ...publicSharedEntries];
const requiredPublicFiles = [
  "index.html",
  "robots.txt",
  "site/index.html",
  "site/setup.html",
  "site/setup-navigation.js",
  "site/admin-validation.html",
  "site/playbook.html",
  "site/app.js",
  "site/site.css",
  "site/page-guard.js",
  "site/supabase-client.js",
  "site/assets/brand/rolesift-logo-dark.png",
  "src/lib/applicationPlaybookShared.js"
];
const forbiddenPublicPatterns = [
  /^preview(?:\/|$)/i,
  /^site\/dev-/i,
  /^site\/developer(?:-|\.|\/)/i,
  /^site\/admin-(?!validation\.html$)/i,
  /(?:^|\/)[^/]*(?:fixture|mock|sandbox)[^/]*$/i,
  /(?:^|\/)\.env(?:\.|$)/i,
  /\.map$/i
];

async function main() {
  requireValidAcquisitionConfig();
  await generateSiteFavicons();

  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });

  copyPublicArtifacts(rootDir, outputDir);
  verifyPublicArtifact(outputDir);
  verifyNavbarFixMarker(outputDir);

  console.log(`RoleSift static files copied to ${path.relative(rootDir, outputDir)}`);
}

function copyPublicArtifacts(sourceRoot, destinationRoot) {
  for (const entry of publicEntries) {
    const source = path.join(sourceRoot, entry);
    const destination = path.join(destinationRoot, entry);
    if (!fs.existsSync(source)) {
      throw new Error(`Missing Vercel static source: ${entry}`);
    }
    copyRecursive(source, destination);
  }
}

function copyRecursive(source, destination) {
  const stats = fs.statSync(source);
  if (stats.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const child of fs.readdirSync(source)) {
      copyRecursive(path.join(source, child), path.join(destination, child));
    }
    return;
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

function verifyPublicArtifact(artifactRoot) {
  for (const relativePath of requiredPublicFiles) {
    if (!fs.existsSync(path.join(artifactRoot, relativePath))) {
      throw new Error(`Required public artifact is missing: ${relativePath}`);
    }
  }

  const files = listFiles(artifactRoot);
  for (const relativePath of files) {
    const unexpectedExtensionSource = relativePath.startsWith("src/") && !publicSharedEntries.includes(relativePath);
    if (unexpectedExtensionSource || forbiddenPublicPatterns.some((pattern) => pattern.test(relativePath))) {
      throw new Error(`Forbidden development/test artifact in public output: ${relativePath}`);
    }
  }
}

function listFiles(directory, baseDirectory = directory) {
  const files = [];
  for (const name of fs.readdirSync(directory)) {
    const absolutePath = path.join(directory, name);
    if (fs.statSync(absolutePath).isDirectory()) {
      files.push(...listFiles(absolutePath, baseDirectory));
    } else {
      files.push(path.relative(baseDirectory, absolutePath).split(path.sep).join("/"));
    }
  }
  return files.sort();
}

function verifyNavbarFixMarker(artifactRoot = outputDir) {
  const marker = "rolesift-navbar-production-polish-v1";
  const requiredFiles = [
    "site/index.html",
    "site/features.html",
    "site/pricing.html",
    "site/login.html",
    "site/create-account.html",
    "site/app.js",
    "site/site.css"
  ];

  for (const file of requiredFiles) {
    const filePath = path.join(artifactRoot, file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing built navbar file: ${file}`);
    }
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.includes(marker) && !file.endsWith("site.css")) {
      throw new Error(`Built navbar marker missing from ${file}. Run the build from updated source files.`);
    }
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  copyPublicArtifacts,
  listFiles,
  publicEntries,
  requiredPublicFiles,
  verifyPublicArtifact,
  verifyNavbarFixMarker
};
