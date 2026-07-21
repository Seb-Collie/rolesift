#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const sharedSource = fs.readFileSync(path.join(root, "src/lib/shared.js"), "utf8");
const optionsHtml = fs.readFileSync(path.join(root, "src/options/options.html"), "utf8");

const context = { globalThis: {} };
vm.createContext(context);
vm.runInContext(sharedSource, context, { filename: "src/lib/shared.js" });

const profile = context.globalThis.RoleSiftShared.DEFAULT_PROFILE;
assert.ok(profile && typeof profile === "object", "DEFAULT_PROFILE must be exported");
for (const field of [
  "targetSalary", "salaryCurrency", "location", "remotePreference",
  "preferredContractType", "careerGoals", "currentSeniority"
]) {
  assert.equal(profile[field], "", `Fresh extension profile must not fabricate ${field}`);
}
assert.equal(profile.maxCommuteMinutes, 0, "Fresh extension profile must not fabricate a commute limit");
assert.deepEqual(Array.from(profile.skills), [], "Fresh extension profile must not fabricate skills");
assert.deepEqual(Array.from(profile.dealbreakers), [], "Fresh extension profile must not fabricate dealbreakers");
assert.equal(profile.backendUrl, "https://rolesift.com", "Fresh release profile must retain the production backend");

for (const selectId of ["remotePreference", "preferredContractType", "currentSeniority"]) {
  const select = optionsHtml.match(new RegExp(`<select id="${selectId}">([\\s\\S]*?)<\\/select>`))?.[1] || "";
  assert.match(select, /<option value="">Use saved website profile<\/option>/, `${selectId} must have a neutral first-run option`);
}

console.log("Neutral extension profile defaults passed.");
