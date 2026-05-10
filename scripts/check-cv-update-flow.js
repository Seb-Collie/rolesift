#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const files = {
  setup: path.join(root, "site", "setup.html"),
  settings: path.join(root, "site", "settings.html"),
  app: path.join(root, "site", "app.js"),
  css: path.join(root, "site", "site.css")
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file, "utf8")])
);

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
