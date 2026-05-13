#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { isValidEncryptedPayloadEnvelope } = require("../api/supabase-db");

const root = path.resolve(__dirname, "..");
const files = {
  setup: path.join(root, "site", "setup.html"),
  settings: path.join(root, "site", "settings.html"),
  app: path.join(root, "site", "app.js"),
  css: path.join(root, "site", "site.css"),
  extractProfile: path.join(root, "api", "extract-profile.js"),
  cvFileText: path.join(root, "api", "cv-file-text.js")
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file, "utf8")])
);

const validJsonEnvelope = JSON.stringify({
  version: "rolesift:v1",
  algorithm: "aes-256-gcm",
  iv: Buffer.alloc(12, 1).toString("base64url"),
  ciphertext: Buffer.alloc(32, 2).toString("base64url"),
  tag: Buffer.alloc(16, 3).toString("base64url")
});
const validCompactEnvelope = [
  "rsenc",
  "v1",
  Buffer.alloc(12, 4).toString("base64url"),
  Buffer.alloc(32, 5).toString("base64url"),
  Buffer.alloc(16, 6).toString("base64url")
].join(".");

const requiredChecks = [
  {
    name: "setup page shows current CV state",
    ok: source.setup.includes("data-current-cv-panel")
  },
  {
    name: "setup page includes replace warning copy",
    ok: source.setup.includes("This will replace the CV used for future scans. Previous scan results will not be automatically recalculated.")
  },
  {
    name: "setup page exposes Update CV action after completion",
    ok: source.setup.includes("data-start-cv-replace") && source.setup.includes(">Update CV<")
  },
  {
    name: "settings page includes CV profile status card",
    ok: source.settings.includes("settingsCvProfileState")
  },
  {
    name: "app renders CV replacement UI",
    ok: source.app.includes("function renderCvReplacementUi")
  },
  {
    name: "app renders settings CV profile state",
    ok: source.app.includes("function renderSettingsCvProfileState")
  },
  {
    name: "app includes user-facing CV update success message",
    ok: source.app.includes("CV updated successfully. Future scans will use this version.")
  },
  {
    name: "CSS styles CV management cards",
    ok: source.css.includes(".cv-current-card") && source.css.includes(".cv-management-card")
  },
  {
    name: "CV extraction diagnostics omit stable filename identifiers",
    ok: !source.extractProfile.includes("fileNameHash") &&
      !source.cvFileText.includes("fileNameHash") &&
      !source.extractProfile.includes("upload.filename") &&
      !source.app.includes("selectedFile.name")
  },
  {
    name: "CV preview diagnostics are gated to local development/test",
    ok: source.extractProfile.includes("diagnosticsPreviewEnabled()") &&
      source.extractProfile.includes("localDevelopmentOrTestRuntime()") &&
      source.cvFileText.includes("diagnosticPreviewAllowed(options)")
  },
  {
    name: "CV upload status copy does not echo local filenames",
    ok: source.app.includes("Extraction successful: CV file processed.") &&
      source.app.includes("Using pasted CV text instead of the failed upload.")
  },
  {
    name: "encrypted CV validator rejects plaintext",
    ok: !isValidEncryptedPayloadEnvelope("Education: Example University\nExperience: Plaintext CV")
  },
  {
    name: "encrypted CV validator accepts JSON envelope",
    ok: isValidEncryptedPayloadEnvelope(validJsonEnvelope)
  },
  {
    name: "encrypted CV validator accepts compact envelope",
    ok: isValidEncryptedPayloadEnvelope(validCompactEnvelope)
  },
  {
    name: "encrypted CV validator rejects malformed envelope",
    ok: !isValidEncryptedPayloadEnvelope(JSON.stringify({
      version: "rolesift:v1",
      algorithm: "aes-256-gcm",
      ciphertext: Buffer.alloc(32, 2).toString("base64url")
    }))
  }
];

const failures = requiredChecks.filter((check) => !check.ok);

for (const check of requiredChecks) {
  console.log(`${check.ok ? "PASS" : "FAIL"} ${check.name}`);
}

if (failures.length) {
  console.error(`CV update flow check failed: ${failures.length} missing expectation(s).`);
  process.exit(1);
}

console.log("CV update flow check passed.");
