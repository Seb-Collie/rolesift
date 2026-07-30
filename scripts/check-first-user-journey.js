#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const setup = read("site/setup.html");
const siteApp = read("site/app.js");
const guide = read("site/download-extension.html");
const popup = read("src/popup/popup.html");
const popupScript = read("src/popup/popup.js");
const popupStyles = read("src/popup/popup.css");
const background = read("src/background/index.js");
const authClient = read("site/supabase-client.js");
const createAccount = read("site/create-account.html");
const confirmEmail = read("site/confirm-email.html");
const inviteAccess = read("site/invite-access.html");
const releaseManifest = JSON.parse(read("manifest.release.json"));

assert.match(setup, /id="setupSaveStatus"[^>]*role="status"[^>]*aria-live="polite"[^>]*tabindex="-1"/);
assert.match(siteApp, /function renderSetupStatus[\s\S]*status\.focus\(\{ preventScroll: false \}\)/);
assert.match(setup, /class="button primary" href="\/site\/download-extension\.html#private-beta-install">Set up beta extension<\/a>/);
assert.doesNotMatch(setup, /class="button primary setup-dashboard-btn"[^>]*>Dashboard<\/a>/);

assert.match(guide, /id="private-beta-install"/);
assert.match(guide, /exact extension package supplied with your invitation/i);
assert.match(guide, /Load unpacked/);
assert.match(guide, new RegExp(`v${releaseManifest.version.replace(/\./g, "\\.")}`));
assert.match(guide, /Website login alone does not connect it/i);
assert.match(guide, /Every scan, including Quick Check, is blocked until profile setup is complete/i);
assert.match(guide, /LinkedIn and other third-party job boards, copy the full description and paste it/i);
assert.match(guide, /Quick Check — 2 credits/);
assert.match(guide, /Profile Match costs 5 credits and Application Strategy costs 10/);
assert.doesNotMatch(guide, /<strong>Context menus<\/strong>/i);
assert.doesNotMatch(guide, /The extension uses your RoleSift session/i);
assert.match(siteApp, /publicAcquisitionConfig\.inviteRequired[\s\S]*download-extension\.html#private-beta-install/);
assert.match(siteApp, /publicAcquisitionConfig\.inviteRequired[\s\S]{0,500}link\.removeAttribute\("aria-label"\)/);
for (const file of fs.readdirSync(path.join(root, "site")).filter((name) => name.endsWith(".html"))) {
  assert.doesNotMatch(read(`site/${file}`), /https:\/\/chromewebstore\.google\.com\/detail\/rolesift\//, `${file} must fail closed to the invited beta guide`);
}

assert.equal(releaseManifest.action?.default_popup, "src/popup/popup.html");
assert.equal(releaseManifest.side_panel?.default_path, "src/popup/popup.html");
assert.match(background, /setPopup\?\.\(\{ popup: "src\/popup\/popup\.html" \}\)/);
assert.match(background, /openPanelOnActionClick: false/);
assert.doesNotMatch(background, /setPopup\?\.\(\{ popup: "" \}\)/);
assert.match(background, /setOptions\?\.\(\{[\s\S]*path: "src\/popup\/popup\.html\?surface=sidepanel"[\s\S]*enabled: true/);
assert.match(popup, /id="expandButton"[^>]*aria-label="Open RoleSift in the Chrome side panel"/);
assert.match(popup, /Before seeing the result, would you apply to this job\?/);
for (const value of ["yes", "maybe", "no"]) {
  assert.match(popup, new RegExp(`data-decision-before="${value}"`));
}
assert.match(popupScript, /expandButton\?\.addEventListener\("click", \(\) =>[\s\S]*chrome\.sidePanel\.open\(\{ windowId: chrome\.windows\.WINDOW_ID_CURRENT \}\)/);
assert.doesNotMatch(popupScript, /expandButton\?\.addEventListener\("click"[\s\S]{0,500}await chrome\.tabs\.query/);
assert.match(popupScript, /document\.documentElement[\s\S]*dataset\.surface = popupSurface/);
assert.match(popupStyles, /html\[data-surface="sidepanel"\] \.surface-expand/);
assert.doesNotMatch(popupStyles, /@media \(min-width: 400px\)[\s\S]{0,100}\.surface-expand/);
assert.doesNotMatch(popupStyles, /min-width: 320px/);
assert.match(popupStyles, /html \{[\s\S]{0,100}width: 360px;[\s\S]{0,100}min-width: 360px/);
assert.match(popupStyles, /html\[data-surface="sidepanel"\] \{[\s\S]{0,100}min-width: 0/);
assert.match(popup, /id="authStatus"[^>]*role="status"[^>]*aria-live="polite"/);
assert.match(popupScript, /scanButton\.disabled = !selectedDecisionBefore/);
assert.match(popupScript, /OPEN_OVERLAY_AND_START_SCAN[\s\S]{0,200}decisionBefore: selectedDecisionBefore/);

assert.match(authClient, /signal: configRequestSignal\(\)/);
assert.match(siteApp, /window\.addEventListener\("beforeunload"[\s\S]*hasUnsavedExtractedProfile/);
assert.match(siteApp, /setup-auth-gate[\s\S]*Log in to continue[\s\S]*Join with an access code/);
assert.match(siteApp, /setup\.querySelectorAll\("\[data-setup-step\]"\)[\s\S]*step\.hidden = true/);
assert.match(setup, /unsaved review stays on this page only/i);
assert.match(setup, /id="jobFitProfileStatus"[^>]*role="status"[^>]*aria-live="polite"/);
assert.match(createAccount, /id="signupStatus"[^>]*role="status"[^>]*aria-live="polite"/);
assert.match(confirmEmail, /id="confirmEmailStatus"[^>]*role="status"[^>]*aria-live="polite"/);
assert.match(inviteAccess, /id="redeemInviteCodeStatus"[^>]*role="status"[^>]*aria-live="polite"/);

console.log("First-user journey contract checks passed.");
