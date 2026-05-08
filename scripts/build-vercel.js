const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "public");

const entries = [
  "index.html",
  "googlefa94edf2a95c40a0.html",
  "manifest.json",
  "site",
  "preview",
  "src"
];
const legacyEntries = [
  "favicon.svg"
];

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

for (const entry of legacyEntries) {
  fs.rmSync(path.join(outputDir, entry), { recursive: true, force: true });
}

console.log(`RoleSift static files copied to ${path.relative(rootDir, outputDir)}`);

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
