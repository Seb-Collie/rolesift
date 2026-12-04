const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { assertReleaseRuntime } = require("./release-runtime");
const {
  assertCleanReleaseSource,
  assertReleaseSourceUnchanged,
  readReleaseSourceState
} = require("./release-source-state");

const rootDir = path.resolve(__dirname, "..");
const buildScript = path.join(rootDir, "scripts", "build-extension-release.js");
const validateScript = path.join(rootDir, "scripts", "validate-extension-package.js");
const extensionDir = path.join(rootDir, "dist", "rolesift-release");
const zipPath = path.join(rootDir, "dist", "rolesift-release.zip");
const metadataPath = path.join(rootDir, "dist", "rolesift-release-metadata.json");

assertReleaseRuntime(process.version, "Public release packaging");
const sourceState = assertCleanReleaseSource(readReleaseSourceState(rootDir));

runNode(buildScript);
runNode(validateScript, [path.relative(rootDir, extensionDir), "--release"]);
assertPackageSafe(extensionDir);
assertReleaseSourceUnchanged(sourceState, readReleaseSourceState(rootDir));

fs.rmSync(zipPath, { force: true });
const inventory = packageFiles(extensionDir);
const result = spawnSync("zip", ["-X", "-q", zipPath, ...inventory], {
  cwd: extensionDir,
  env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
  stdio: "inherit"
});

if (result.error) {
  throw new Error(`Could not create ZIP. Ensure the system zip command is available. ${result.error.message || ""}`.trim());
}
if (result.status !== 0) process.exit(result.status || 1);

writeReleaseMetadata(inventory);

console.log(`RoleSift public-channel candidate created at ${path.relative(rootDir, zipPath)}`);
console.log(`Release metadata written to ${path.relative(rootDir, metadataPath)}`);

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
    if (entry.isDirectory()) walk(filePath, visit);
    else visit(filePath);
  }
}

function packageFiles(dir) {
  const files = [];
  walk(dir, (filePath) => files.push(path.relative(dir, filePath).replaceAll(path.sep, "/")));
  return files.sort((left, right) => left.localeCompare(right, "en"));
}

function writeReleaseMetadata(inventory) {
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "manifest.json"), "utf8"));
  const zip = fs.readFileSync(zipPath);
  const buildInfo = fs.readFileSync(path.join(extensionDir, "src", "lib", "buildInfo.js"), "utf8");
  const commit = buildInfo.match(/"sourceCommit":\s*"([^"]+)"/)?.[1] || "unknown";
  const sourceDirty = buildInfo.match(/"sourceDirty":\s*(true|false)/)?.[1] === "true";
  if (sourceDirty || commit !== sourceState.commit) {
    throw new Error("Release build metadata no longer matches the clean source revision checked before packaging.");
  }
  const metadata = {
    schemaVersion: 1,
    package: path.basename(zipPath),
    version: manifest.version,
    extensionId: extensionIdFromManifestKey(manifest.key),
    sourceCommit: commit,
    sourceDirty,
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    sha256: crypto.createHash("sha256").update(zip).digest("hex"),
    sizeBytes: zip.length,
    fileCount: inventory.length,
    inventory
  };
  fs.writeFileSync(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
}

function extensionIdFromManifestKey(value) {
  const digest = crypto.createHash("sha256").update(Buffer.from(String(value || ""), "base64")).digest();
  return [...digest.subarray(0, 16)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .replace(/[0-9a-f]/g, (character) => String.fromCharCode("a".charCodeAt(0) + Number.parseInt(character, 16)));
}
