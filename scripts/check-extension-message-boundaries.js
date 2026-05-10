#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const runtimeId = "abcdefghijklmnopabcdefghijklmnop";
const source = fs.readFileSync(
  path.join(__dirname, "..", "src", "background", "messageSecurity.js"),
  "utf8"
);

const sandbox = {
  self: {
    chrome: {
      runtime: { id: runtimeId }
    }
  },
  URL
};
vm.runInNewContext(source, sandbox, { filename: "messageSecurity.js" });

const security = sandbox.self.RoleSiftMessageSecurity;

assert.ok(security, "message security helper should be exported");

const popupSender = senderForExtensionPage("/src/popup/popup.html");
const optionsSender = senderForExtensionPage("/src/options/options.html");
const jobSender = senderForContentScript("https://www.linkedin.com/jobs/view/123");
const siteBridgeSender = senderForContentScript("https://rolesift.com/site/profile.html");
const unsupportedContentSender = senderForContentScript("https://example.com/jobs/123");

assertAllowed("popup can start extension auth", "START_EXTENSION_AUTH_FLOW", popupSender);
assertAllowed("popup can log out", "AUTH_LOGOUT", popupSender);
assertAllowed("options can save profile", "SAVE_PROFILE", optionsSender);
assertAllowed("options can set backend URL", "SET_BACKEND_URL", optionsSender);
assertAllowed("job content can bootstrap overlay state", "GET_BOOTSTRAP", jobSender);
assertAllowed("job content can scan", "SCAN_JOB", jobSender);
assertAllowed("job content can submit feedback", "SUBMIT_SCAN_FEEDBACK", jobSender);
assertAllowed("job content can report context", "ROLESIFT_JOB_CONTEXT_CHANGED", jobSender);
assertAllowed("site bridge can sync profile context", "SYNC_SITE_PROFILE_CONTEXT", siteBridgeSender);

assertDenied("job content cannot start auth", "START_EXTENSION_AUTH_FLOW", jobSender);
assertDenied("job content cannot log out", "AUTH_LOGOUT", jobSender);
assertDenied("job content cannot use password login", "AUTH_LOGIN", jobSender);
assertDenied("job content cannot use password signup", "AUTH_SIGNUP", jobSender);
assertDenied("job content cannot clear auth session", "CLEAR_SITE_AUTH_SESSION", jobSender);
assertDenied("job content cannot save profile", "SAVE_PROFILE", jobSender);
assertDenied("job content cannot read the full profile", "GET_PROFILE", jobSender);
assertDenied("job content cannot refresh account status directly", "REFRESH_ACCOUNT_STATUS", jobSender);
assertDenied("job content cannot read local credits directly", "GET_CREDITS", jobSender);
assertDenied("job content cannot set backend URL", "SET_BACKEND_URL", jobSender);
assertDenied("job content cannot test backend connection", "TEST_BACKEND_CONNECTION", jobSender);
assertDenied("job content cannot reset local data", "RESET_LOCAL_DATA", jobSender);
assertDenied("job content cannot sync site profile context", "SYNC_SITE_PROFILE_CONTEXT", jobSender);
assertDenied("site bridge cannot start auth", "START_EXTENSION_AUTH_FLOW", siteBridgeSender);
assertDenied("site bridge cannot scan", "SCAN_JOB", siteBridgeSender);
assertDenied("site bridge cannot clear auth session", "CLEAR_SITE_AUTH_SESSION", siteBridgeSender);
assertDenied("unsupported content cannot bootstrap", "GET_BOOTSTRAP", unsupportedContentSender);
assertDenied("unsupported content cannot scan", "SCAN_JOB", unsupportedContentSender);
assertDenied("unknown messages are controlled", "DO_SOMETHING_ADMINISH", popupSender);

console.log("Extension message boundary checks passed.");

function senderForExtensionPage(pagePath) {
  return {
    id: runtimeId,
    url: `chrome-extension://${runtimeId}${pagePath}`
  };
}

function senderForContentScript(url) {
  return {
    id: runtimeId,
    url,
    tab: { id: 1, url }
  };
}

function assertAllowed(label, type, sender) {
  const response = security.authorizeMessage({ type }, sender, { runtimeId });
  assert.equal(response.ok, true, label);
}

function assertDenied(label, type, sender) {
  const response = security.authorizeMessage({ type }, sender, { runtimeId });
  assert.equal(response.ok, false, label);
  assert.equal(response.response?.ok, false, `${label}: controlled failure response`);
  assert.equal(response.response?.code, "MESSAGE_NOT_ALLOWED", `${label}: denial code`);
}
