const fs = require("node:fs");
const path = require("node:path");
const { generateSiteFavicons } = require("./generate-site-favicons");
const { requireValidAcquisitionConfig } = require("../api/acquisition-config");

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "public");

requireValidAcquisitionConfig();

const entries = [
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
  "site.webmanifest",
  "site",
  "preview",
  "src"
];

generateSiteFavicons()
  .then(() => {
    fs.rmSync(outputDir, { recursive: true, force: true });
    fs.mkdirSync(outputDir, { recursive: true });

    for (const entry of entries) {
      const source = path.join(rootDir, entry);
      const destination = path.join(outputDir, entry);
      if (!fs.existsSync(source)) {
        throw new Error(`Missing Vercel static source: ${entry}`);
      }
      fs.rmSync(destination, { recursive: true, force: true });
      copyRecursive(source, destination);
    }

    verifyNavbarFixMarker();

    console.log(`RoleSift static files copied to ${path.relative(rootDir, outputDir)}`);
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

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

function verifyNavbarFixMarker() {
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
    const filePath = path.join(outputDir, file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing built navbar file: ${file}`);
    }
    const text = fs.readFileSync(filePath, "utf8");
    if (!text.includes(marker) && !file.endsWith("site.css")) {
      throw new Error(`Built navbar marker missing from ${file}. Run the build from updated source files.`);
    }
  }
}
