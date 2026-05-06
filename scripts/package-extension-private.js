const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const buildScript = path.join(rootDir, "scripts", "build-extension-private.js");
const validateScript = path.join(rootDir, "scripts", "validate-extension-package.js");
const extensionDir = path.join(rootDir, "dist", "rolesift-private-test");
const zipPath = path.join(rootDir, "dist", "rolesift-private-test.zip");

runNode(buildScript);
runNode(validateScript, [path.relative(rootDir, extensionDir)]);
assertPackageSafe(extensionDir);

fs.rmSync(zipPath, { force: true });
const result = spawnSync("zip", ["-qr", zipPath, "."], {
  cwd: extensionDir,
  stdio: "inherit"
});

if (result.error) {
  throw new Error(`Could not create ZIP. Ensure the system zip command is available. ${result.error.message || ""}`.trim());
}
if (result.status !== 0) {
  process.exit(result.status || 1);
}

console.log(`Chrome Web Store beta package created at ${path.relative(rootDir, zipPath)}`);

function runNode(scriptPath, args = []) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: rootDir,
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

function assertPackageSafe(dir) {
  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error("Extension package is missing manifest.json.");

  const forbidden = [];
  walk(dir, (filePath) => {
    const relative = path.relative(dir, filePath);
    const base = path.basename(filePath);
    if (
      relative.includes("node_modules") ||
      base === ".DS_Store" ||
      base.startsWith(".env") ||
      base.endsWith(".map") ||
      base === "package.json" ||
      base === "package-lock.json" ||
      relative.includes("__tests__") ||
      relative.includes("fixtures")
    ) {
      forbidden.push(relative);
    }
  });

  if (forbidden.length) {
    throw new Error(`Refusing to package forbidden files: ${forbidden.join(", ")}`);
  }
}

function walk(dir, visit) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(filePath, visit);
      continue;
    }
    visit(filePath);
  }
}
