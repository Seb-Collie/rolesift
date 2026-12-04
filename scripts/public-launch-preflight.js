#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const {
  getAcquisitionConfig,
  validatePublicProductionConfig
} = require("../api/acquisition-config");
const { assertReleaseRuntime } = require("./release-runtime");

loadLocalEnvironment();

const args = new Set(process.argv.slice(2));
const requirePublicProduction = args.has("--public-production");
const jsonOnly = args.has("--json");
const expectedModeArg = process.argv.slice(2).find((arg) => arg.startsWith("--expect-mode="));
const expectedMode = expectedModeArg ? expectedModeArg.slice("--expect-mode=".length) : "";
const acquisition = getAcquisitionConfig(process.env);
const production = requirePublicProduction
  ? validatePublicProductionConfig(process.env)
  : { ok: acquisition.valid, errors: acquisition.errors };
const errors = production.errors.slice();
let releaseRuntimeOk = true;

if (requirePublicProduction) {
  try {
    assertReleaseRuntime(process.version, "Public production preflight");
  } catch (error) {
    releaseRuntimeOk = false;
    errors.push(error.message);
  }
}

if (expectedMode && acquisition.mode !== expectedMode) {
  errors.push(`Expected acquisition mode ${expectedMode}, but the configured mode is ${acquisition.mode}.`);
}

const warnings = [];
if (!String(process.env.ROLESIFT_ACQUISITION_MODE || "").trim()) {
  warnings.push("ROLESIFT_ACQUISITION_MODE is unset; runtime safely defaults to private_beta. Set it explicitly before a launch-mode change.");
}
if (!acquisition.supportEmailValid) {
  warnings.push("A valid ROLESIFT_SUPPORT_EMAIL is not configured; public-production preflight will fail.");
} else if (!acquisition.supportEmailProductionReady) {
  warnings.push("The configured support address is not on the RoleSift domain; public-production preflight will fail.");
}

const summary = {
  ok: errors.length === 0,
  acquisitionMode: acquisition.mode,
  acquisitionConfigured: acquisition.valid,
  inviteRequired: acquisition.inviteRequired,
  signupEnabled: acquisition.signupEnabled,
  paidCheckoutEnabled: acquisition.paidCheckoutEnabled,
  supportConfigured: acquisition.supportEmailValid,
  supportProductionReady: acquisition.supportEmailProductionReady,
  publicProductionRequired: requirePublicProduction,
  checks: {
    releaseRuntime: requirePublicProduction ? releaseRuntimeOk ? "pass" : "fail" : "not_required",
    acquisition: acquisition.valid ? "pass" : "fail",
    support: requirePublicProduction
      ? acquisition.supportEmailProductionReady ? "pass" : "fail"
      : acquisition.supportEmailValid ? "pass" : "warn"
  },
  errors,
  warnings
};

if (jsonOnly) {
  console.log(JSON.stringify(summary));
} else {
  console.log("RoleSift public launch preflight");
  console.log(JSON.stringify(summary, null, 2));
  console.log("No environment values were printed.");
}

if (!summary.ok) process.exitCode = 1;

function loadLocalEnvironment() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  try {
    require("dotenv").config({ path: envPath, override: false });
    return;
  } catch {
    // Fall through to the small parser used only for local preflight.
  }
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    let clean = line.trim();
    if (!clean || clean.startsWith("#")) continue;
    if (clean.startsWith("export ")) clean = clean.slice(7).trim();
    const separator = clean.indexOf("=");
    if (separator < 1) continue;
    const name = clean.slice(0, separator).trim();
    let value = clean.slice(separator + 1).trim();
    if (!name || process.env[name] !== undefined) continue;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[name] = value;
  }
}
