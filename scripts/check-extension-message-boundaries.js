#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const runtimeId = "abcdefghijklmnopabcdefghijklmnop";
const domainPolicySource = fs.readFileSync(
  path.join(__dirname, "..", "src", "lib", "domainPolicy.js"),
  "utf8"
);
const jobMetadataSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "lib", "jobMetadata.js"),
  "utf8"
);
const messageSecuritySource = fs.readFileSync(
  path.join(__dirname, "..", "src", "background", "messageSecurity.js"),
  "utf8"
);
const backgroundSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "background", "index.js"),
  "utf8"
);
const supabaseAuthSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "lib", "supabaseAuth.js"),
  "utf8"
);
const scanContextSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "lib", "scanContext.js"),
  "utf8"
);
const scanLifecycleSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "lib", "scanLifecycle.js"),
  "utf8"
);
const popupSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "popup", "popup.js"),
  "utf8"
);
const contentSource = fs.readFileSync(
  path.join(__dirname, "..", "src", "content", "index.js"),
  "utf8"
);
const siteAppSource = fs.readFileSync(
  path.join(__dirname, "..", "site", "app.js"),
  "utf8"
);
const privateTestManifest = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "manifest.private-test.json"),
  "utf8"
));
const releaseManifest = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "manifest.release.json"),
  "utf8"
));
const developmentManifest = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "manifest.json"),
  "utf8"
));

const sandbox = {
  self: {
    chrome: {
      runtime: { id: runtimeId }
    }
  },
  URL
};
vm.runInNewContext(domainPolicySource, sandbox, { filename: "domainPolicy.js" });
vm.runInNewContext(messageSecuritySource, sandbox, { filename: "messageSecurity.js" });

const security = sandbox.self.RoleSiftMessageSecurity;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assert.ok(security, "message security helper should be exported");

  assertMessageBoundaries();
  assertScanContextTargetBinding();
  assertInvalidAuthMessagesFailClosed();
  assertLegacyPasswordAuthRemoved();
  assertSecureChromeIdentityFlowPresent();
  assertMissingRuntimeReceiverHasRecoveryCopy();
  assertAccountStatusRefreshAfterLogin();
  assertOverlayReceivesAsyncAccountStatusRefresh();
  assertLogoutAndInvalidSessionClearing();
  assertContextMenuSetupIsIdempotent();
  await assertPopupCannotSubmitRestrictedDirectCapture();
  await assertRestrictedSelectionHandoffIsOneShot();
  await assertRestrictedSelectionCannotCrossTabs();
  await assertScannerFailureRecordIsDurableAndMinimized();
  await assertBackgroundAuthLogoutClearsSessionAndCache();
  await assertBackgroundBackend401ClearsStalePopupAuthAndCache();
  await assertInFlightScanRejectedAcrossLogoutAndUserChange();
  assertBackendScanCostsUsedInExtensionUi();
  assertRedirectAudienceAllowlist();
  assertNoSensitiveConsoleLogging(new Map([
    ["src/background/messageSecurity.js", messageSecuritySource],
    ["src/background/index.js", backgroundSource],
    ["src/lib/supabaseAuth.js", supabaseAuthSource],
    ["src/content/index.js", contentSource],
    ["src/popup/popup.js", popupSource]
  ]));
  await assertSecureAuthHelpers();

  console.log("Extension message boundary checks passed.");
}

function assertMissingRuntimeReceiverHasRecoveryCopy() {
  assert.match(
    popupSource,
    /function isExtensionRuntimeUnavailableError[\s\S]*receiving end does not exist[\s\S]*could not establish connection/,
    "the scanner should recognize Chrome's missing background receiver errors"
  );
  assert.match(
    popupSource,
    /EXTENSION_RUNTIME_UNAVAILABLE_MESSAGE = "RoleSift was updated or its background service stopped\. Close this scanner panel and open it again\."/,
    "the scanner should replace Chrome's raw runtime error with recovery guidance"
  );
  assert.match(
    popupSource,
    /runtimeError\.code = EXTENSION_RUNTIME_UNAVAILABLE_CODE/,
    "the scanner should expose a stable code for unavailable extension runtime errors"
  );
}

function assertScanContextTargetBinding() {
  const popupSender = {
    ...senderForExtensionPage("/src/popup/popup.html"),
    tab: { id: 41 }
  };
  const popupContext = security.senderContext(popupSender, runtimeId);
  assert.equal(popupContext.kind, "popup");
  assert.deepEqual(
    JSON.parse(JSON.stringify(security.scanContextTarget({ scanContext: { tabId: 73, frameId: 2 } }, popupSender, popupContext))),
    { tabId: 73, frameId: 2, binding: "trusted_extension_context" },
    "a side-panel sender tab must not replace the active job tab selected by the trusted popup"
  );

  const contentSender = {
    ...senderForContentScript("https://employers.rolesift.com/jobs/123"),
    tab: { id: 91 },
    frameId: 4
  };
  const contentContext = security.senderContext(contentSender, runtimeId);
  assert.equal(contentContext.kind, "job_content_script");
  assert.deepEqual(
    JSON.parse(JSON.stringify(security.scanContextTarget({ scanContext: { tabId: 999, frameId: 8 } }, contentSender, contentContext))),
    { tabId: 91, frameId: 4, binding: "sender_job_document" },
    "job content scripts must remain bound to their real sender tab and frame"
  );

  assert.deepEqual(
    JSON.parse(JSON.stringify(security.scanContextTarget({ scanContext: { tabId: -4, frameId: -2 } }, popupSender, popupContext))),
    { tabId: 0, frameId: 0, binding: "trusted_extension_context" },
    "invalid popup scan targets must fail closed"
  );
  assert.match(backgroundSource, /const scanTarget = MessageSecurity\.scanContextTarget\(message, sender, authorization\.context\)/, "background scans should use the context-aware target binding helper");
}

function assertRedirectAudienceAllowlist() {
  const privateTestExtensionId = "acbejamelfjgaknicnlfpdnlbffggfgi";
  const productionExtensionId = "bcfdfkgonaljdogklcbopkpfflbicdol";
  assert.equal(extensionIdFromManifestKey(privateTestManifest.key), privateTestExtensionId, "private-test manifest key should produce the allowlisted extension ID");
  assert.equal(extensionIdFromManifestKey(developmentManifest.key), privateTestExtensionId, "source development manifest should keep the allowlisted private-test extension ID");
  assert.equal(extensionIdFromManifestKey(releaseManifest.key), productionExtensionId, "public release manifest key should match the Chrome Web Store listing ID");
  assert.match(siteAppSource, new RegExp(`ROLESIFT_PRIVATE_TEST_EXTENSION_ID = "${privateTestExtensionId}"`), "site login redirect should allowlist the private-test extension ID");
  assert.match(siteAppSource, new RegExp(`ROLESIFT_EXTENSION_ID = "${productionExtensionId}"`), "site login redirect should allowlist the Chrome Web Store extension ID");
  assert.match(siteAppSource, /ROLESIFT_EXTENSION_IDS\.includes\(extensionId\)/, "site login redirect should use an exact extension ID allowlist");
  assert.match(backgroundSource, /AUTH_EXTENSION_ID_UNRECOGNIZED/, "unrecognized unpacked builds should fail before opening the website login flow");
  assert.match(siteAppSource, /hasInvalidExtensionAuthRequest\(\)[\s\S]*not approved for secure login/, "invalid extension callback attempts should not fall through to the normal dashboard redirect");
  assert.match(backgroundSource, /redirect_uri: redirectUri/, "extension auth exchange should send the chrome.identity redirect URI to the backend");
}

function extensionIdFromManifestKey(key) {
  const digest = crypto.createHash("sha256").update(Buffer.from(String(key || ""), "base64")).digest();
  const alphabet = "abcdefghijklmnop";
  let id = "";
  for (const byte of digest.subarray(0, 16)) {
    id += alphabet[byte >> 4] + alphabet[byte & 15];
  }
  return id;
}

function assertMessageBoundaries() {
  const popupSender = senderForExtensionPage("/src/popup/popup.html");
  const optionsSender = senderForExtensionPage("/src/options/options.html");
  const jobSender = senderForContentScript("https://employers.rolesift.com/jobs/123");
  const restrictedJobSender = senderForContentScript("https://www.linkedin.com/jobs/view/123");
  const siteBridgeSender = senderForContentScript("https://rolesift.com/site/profile.html");
  const productionSiteSender = senderForContentScript("https://rolesift.com/site/login.html");
  const universalJobSender = senderForContentScript("https://example.com/jobs/123");
  const browserStoreSender = senderForContentScript("https://chromewebstore.google.com/detail/example");
  const invalidSender = { id: runtimeId, url: "::::" };
  const externalSender = {
    id: "externalextensionidexternalextensionid",
    url: "chrome-extension://externalextensionidexternalextensionid/src/options/options.html"
  };

  assertAllowed("popup can start extension auth", "START_EXTENSION_AUTH_FLOW", popupSender);
  assertAllowed("popup can log out", "AUTH_LOGOUT", popupSender);
  assertAllowed("options can start extension auth", "START_EXTENSION_AUTH_FLOW", optionsSender);
  assertAllowed("options can log out", "AUTH_LOGOUT", optionsSender);
  assertAllowed("options can save profile", "SAVE_PROFILE", optionsSender);
  assertAllowed("options can set backend URL", "SET_BACKEND_URL", optionsSender);
  assertAllowed("job content can bootstrap overlay state", "GET_BOOTSTRAP", jobSender);
  assertAllowed("job content can scan", "SCAN_JOB", jobSender);
  assertAllowed("job content can submit feedback", "SUBMIT_SCAN_FEEDBACK", jobSender);
  assertAllowed("job content can report context", "ROLESIFT_JOB_CONTEXT_CHANGED", jobSender);
  assertAllowed("popup can acknowledge a displayed saved result", "ACK_SAVED_SCAN_HANDOFF", popupSender);
  assertAllowed("approved job content can acknowledge a displayed saved result", "ACK_SAVED_SCAN_HANDOFF", jobSender);
  assertAllowed("popup can report a pre-backend scanner failure", "RECORD_SCANNER_FAILURE", popupSender);
  assertAllowed("approved job content can report a pre-backend scanner failure", "RECORD_SCANNER_FAILURE", jobSender);
  assertDenied("restricted content cannot bootstrap overlay state", "GET_BOOTSTRAP", restrictedJobSender);
  assertDenied("restricted content cannot scan", "SCAN_JOB", restrictedJobSender);
  assertDenied("restricted content cannot dismiss saved-result handoffs", "ACK_SAVED_SCAN_HANDOFF", restrictedJobSender);
  assertDenied("options cannot dismiss saved-result handoffs", "ACK_SAVED_SCAN_HANDOFF", optionsSender);
  assertDenied("unknown universal content cannot bootstrap overlay state", "GET_BOOTSTRAP", universalJobSender);
  assertDenied("unknown universal content cannot scan", "SCAN_JOB", universalJobSender);
  assertAllowed("site bridge can sync profile context", "SYNC_SITE_PROFILE_CONTEXT", siteBridgeSender);

  for (const type of ["AUTH_LOGIN", "AUTH_SIGNUP"]) {
    assertDenied(`popup cannot use legacy password auth ${type}`, type, popupSender);
    assertDenied(`options cannot use legacy password auth ${type}`, type, optionsSender);
    assertDenied(`job content cannot use legacy password auth ${type}`, type, jobSender);
    assertDenied(`production site cannot use legacy password auth ${type}`, type, productionSiteSender);
    assertDenied(`universal content cannot use legacy password auth ${type}`, type, universalJobSender);
  }

  assertDenied("job content cannot start auth", "START_EXTENSION_AUTH_FLOW", jobSender);
  assertDenied("job content cannot log out", "AUTH_LOGOUT", jobSender);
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
  assertAllowed("approved RoleSift origin can scan through job content messages", "SCAN_JOB", siteBridgeSender);
  assertDenied("site bridge cannot clear auth session", "CLEAR_SITE_AUTH_SESSION", siteBridgeSender);
  assertDenied("browser store content cannot bootstrap", "GET_BOOTSTRAP", browserStoreSender);
  assertDenied("browser store content cannot scan", "SCAN_JOB", browserStoreSender);
  assertDenied("unknown sender cannot bootstrap", "GET_BOOTSTRAP", {});
  assertDenied("invalid sender URL cannot bootstrap", "GET_BOOTSTRAP", invalidSender);
  assertDenied("external sender cannot bootstrap", "GET_BOOTSTRAP", externalSender);
  assertDenied("unknown messages are controlled", "DO_SOMETHING_ADMINISH", popupSender);
}

function assertInvalidAuthMessagesFailClosed() {
  const popupSender = senderForExtensionPage("/src/popup/popup.html");
  const siteBridgeSender = senderForContentScript("https://rolesift.com/site/login.html");

  assertDenied("malformed logout with trailing whitespace fails closed", "AUTH_LOGOUT\n", popupSender, "MISSING_MESSAGE_TYPE");
  assertDenied("malformed logout with embedded markup fails closed", "AUTH_LOGOUT<script>", popupSender, "MISSING_MESSAGE_TYPE");
  assertDenied("malformed extension auth flow with query payload fails closed", "START_EXTENSION_AUTH_FLOW?backendUrl=https://evil.test", popupSender, "MISSING_MESSAGE_TYPE");
  assertDenied("non-string auth message type fails closed", { toString: () => "AUTH_LOGOUT" }, popupSender, "MISSING_MESSAGE_TYPE");
  assertDenied("overlong auth message type fails closed", `AUTH_LOGOUT${"A".repeat(90)}`, popupSender, "MISSING_MESSAGE_TYPE");
  assertDenied("site auth session sync remains unavailable to popup", "SYNC_SITE_AUTH_SESSION", popupSender);
  assertDenied("site bridge cannot inject auth session state", "SYNC_SITE_AUTH_SESSION", siteBridgeSender);
}

function assertLegacyPasswordAuthRemoved() {
  for (const type of ["AUTH_LOGIN", "AUTH_SIGNUP"]) {
    assert.equal(messageSecuritySource.includes(`"${type}"`), false, `${type} should not be allowlisted`);
    assert.equal(backgroundSource.includes(`"${type}"`), false, `${type} should not be handled by the background worker`);
  }

  assert.equal(backgroundSource.includes("authenticateExtension"), false, "password auth dispatcher should be removed");
  assert.equal(supabaseAuthSource.includes("/api/auth/signup"), false, "extension auth helper should not call password signup");
  assert.equal(supabaseAuthSource.includes("/api/auth/login"), false, "extension auth helper should not call password login");
  assert.equal(/\bsignUp\b/.test(supabaseAuthSource), false, "extension auth helper should not export signUp");
  assert.equal(/\bsignIn\b/.test(supabaseAuthSource), false, "extension auth helper should not export signIn");
}

function assertSecureChromeIdentityFlowPresent() {
  assert.equal(backgroundSource.includes('"START_EXTENSION_AUTH_FLOW"'), true, "secure auth flow message should remain handled");
  assert.equal(backgroundSource.includes('message.type === "AUTH_LOGOUT"'), true, "logout message should remain handled");
  assert.equal(backgroundSource.includes("parseExtensionAuthRedirect(finalUrl"), true, "secure auth callback parsing should remain present");
  assert.equal(backgroundSource.includes("exchangeExtensionAuthCode(backendUrl, callback.code, callback.state, authFlowContext.redirectUri)"), true, "secure auth code exchange should bind the redirect URI audience");
  assert.equal(backgroundSource.includes('Auth.setSession(session, { authSource: "chrome_identity" })'), true, "secure auth flow should persist Chrome identity sessions");
  assert.equal(supabaseAuthSource.includes('"/api/auth/refresh"'), true, "refresh helper should remain available");
  assert.equal(supabaseAuthSource.includes('"/api/auth/logout"'), true, "logout helper should remain available");
}

function assertAccountStatusRefreshAfterLogin() {
  const clearCacheIndex = backgroundSource.indexOf("await clearAccountStatusCache();");
  const setSessionIndex = backgroundSource.indexOf('await Auth.setSession(session, { authSource: "chrome_identity" });');
  const refreshIndex = backgroundSource.indexOf('refreshBackendAccountState(backendUrl, "extension_auth_success")');
  assert.ok(clearCacheIndex >= 0, "extension login should clear stale account-status cache");
  assert.ok(setSessionIndex > clearCacheIndex, "stale account-status cache should be cleared before persisting the new session");
  assert.ok(refreshIndex > setSessionIndex, "extension login should refresh backend account status after saving the session");
  assert.match(backgroundSource, /getCachedAccountStatusState\(backendUrl,\s*auth\?\.userId \|\| ""\)/, "cached account status should be keyed by authenticated user id");
  assert.match(backgroundSource, /String\(cached\.userId \|\| cached\.accountStatus\?\.user\?\.id \|\| ""\) !== cleanUserId/, "cached no-access state should not cross users");
  assert.match(backgroundSource, /state\.accountStatus\?\.user\?\.id/, "account-status cache should persist the authenticated backend user id");
  assert.match(supabaseAuthSource, /userId:\s*session\?\.user\?\.id \|\| ""/, "auth state should expose the session user id for cache partitioning");
  assert.match(popupSource, /currentAccountStatus = null;[\s\S]*currentAllowance = null;[\s\S]*accountStatusRefreshing = false;[\s\S]*accountStatusCached = false;/, "popup should clear stale account state when account-status refresh fails");
  assert.match(popupSource, /accountStatus\?\.private_beta_blocked/, "popup should distinguish signed-in invite-access blocking from signed-out state");
  assert.match(popupSource, /const showPricing = !inviteAccessBlocked/, "invite-access blocked accounts should not be routed to pricing as if they only lacked credits");
  assert.match(popupSource, /document\.body\.dataset\.popupState = "invite-access"/, "popup should render a dedicated invite-access state");
  assert.match(popupSource, /function openInviteAccessPage\(\)/, "popup should provide an access-code action for signed-in users without invite access");
}

function assertOverlayReceivesAsyncAccountStatusRefresh() {
  assert.match(backgroundSource, /function broadcastAccountStatusUpdate\(state, reason\)[\s\S]*broadcastRuntimeMessage\([\s\S]*ROLESIFT_ACCOUNT_STATUS_UPDATED/, "account-status refreshes should still update open extension pages");
  assert.match(backgroundSource, /state:\s*runtimeSafeAccountStateUpdate\(state\)/, "runtime account-status broadcasts should avoid raw backend account payloads");
  assert.match(backgroundSource, /function broadcastAccountStatusUpdate\(state, reason\)[\s\S]*broadcastContentScriptMessage\([\s\S]*state:\s*contentSafeAccountStateUpdate\(state\)/, "account-status refreshes should send sanitized updates to content overlays");
  assert.match(backgroundSource, /rememberContentScriptContext\(authorization\.context\)/, "background should remember content tabs that bootstrap the overlay");
  assert.match(backgroundSource, /function broadcastContentScriptMessage\(message\)[\s\S]*chrome\.tabs\.query\(\{\}\)[\s\S]*chrome\.tabs\.sendMessage\(tabId, message\)/, "background should deliver async account-status updates with tab messaging");
  assert.match(contentSource, /function applyBackendOverlayState\(nextState = \{\}\)[\s\S]*state\.serverUsage = nextState\.scanAllowance \|\| null/, "overlay should replace stale unavailable usage when account status refreshes");
  assert.match(contentSource, /ROLESIFT_ACCOUNT_STATUS_UPDATED"[\s\S]*applyBackendOverlayState\(nextState\)/, "overlay should apply async account-status broadcasts");
  assert.equal(contentSource.includes("state.serverUsage = nextState.scanAllowance || state.serverUsage"), false, "overlay should not keep a stale unavailable/old allowance after account-status refresh");
  assert.match(contentSource, /function isAccountStatusChecking\(\)[\s\S]*ACCOUNT_STATUS_REFRESHING/, "overlay should distinguish checking account status from a hard unavailable state");
}

function assertLogoutAndInvalidSessionClearing() {
  assert.match(backgroundSource, /message\.type === "AUTH_LOGOUT"[\s\S]*clearExtensionSessionState\(\{ clearAuthSession: false \}\)[\s\S]*clearExtensionUserBoundLocalData\(\{ profile, preserveBackendConfig: true \}\)[\s\S]*Auth\.signOut\(/, "extension logout should clear auth and user-bound local data before backend sign-out");
  assert.match(backgroundSource, /message\.type === "RESET_LOCAL_DATA"[\s\S]*clearExtensionSessionState\(\)/, "reset local data should use the shared auth/session clear helper");
  assert.match(backgroundSource, /setAccessLevel\(\{ accessLevel: "TRUSTED_CONTEXTS" \}\)/, "extension storage should be restricted away from content scripts where supported");
  assert.match(backgroundSource, /function clearExtensionSessionState/, "background should centralize extension auth/session clearing");
  assert.match(backgroundSource, /function clearExtensionUserBoundLocalData[\s\S]*\.\.\.Object\.values\(LEGACY_STORAGE_KEYS\)[\s\S]*preserveBackendConfig/, "extension logout should centralize current and legacy user-data cleanup while preserving backend configuration only when requested");
  assert.match(backgroundSource, /clearAccountStatusCache\(\)/, "extension auth/session clearing should remove cached account status");
  assert.match(backgroundSource, /clearExtensionAuthFlow\(\)/, "extension auth/session clearing should remove pending auth-flow state");
  assert.match(backgroundSource, /chrome\.storage\.local\.remove\(EXTENSION_AUTH_FLOW_KEY\)/, "pending extension auth flow should be cleared from chrome.storage.local");
  assert.match(backgroundSource, /backendError === "AUTHENTICATION_REQUIRED"[\s\S]*broadcastRuntimeMessage/, "backend 401 account refresh should broadcast invalidated auth state to open popups");
  assert.match(backgroundSource, /backendState\.backendError === "AUTHENTICATION_REQUIRED"\) auth = await Auth\.getAuthState\(\)/, "bootstrap/refresh responses should return the cleared auth state after backend 401");
  assert.match(popupSource, /ROLESIFT_ACCOUNT_STATUS_UPDATED" && message\.state[\s\S]*applyBackendState\(message\.state\)/, "popup should apply invalidated auth/account-status broadcasts immediately");
}

function assertContextMenuSetupIsIdempotent() {
  assert.match(backgroundSource, /const SCAN_SELECTION_CONTEXT_MENU_ID = "rolesift-scan-selection"/, "background should keep a single constant for the selection scan context menu ID");
  assert.match(backgroundSource, /function setupContextMenus\(\)/, "background should centralize context menu setup");
  assert.match(backgroundSource, /chrome\.contextMenus\.remove\(SCAN_SELECTION_CONTEXT_MENU_ID,[\s\S]*createScanSelectionContextMenu\(\)/, "context menu setup should remove the specific menu before creating it");
  assert.match(backgroundSource, /chrome\.contextMenus\.create\(\{[\s\S]*id:\s*SCAN_SELECTION_CONTEXT_MENU_ID[\s\S]*\},\s*\(\) => \{[\s\S]*chrome\.runtime\.lastError/, "context menu create callback should consume runtime.lastError");
  assert.match(backgroundSource, /function isDuplicateContextMenuError/, "duplicate context menu create errors should be handled explicitly");
  assert.match(backgroundSource, /chrome\.runtime\.onInstalled\.addListener\([\s\S]*setupContextMenus\(\)/, "context menu setup should run from install/update lifecycle");
  assert.match(backgroundSource, /chrome\.runtime\.onStartup\?\.\s*addListener\?\.\([\s\S]*setupContextMenus\(\)/, "context menu setup should run from startup lifecycle without top-level repeated creation");
  assert.equal(backgroundSource.includes("chrome.contextMenus.removeAll"), false, "context menu setup should not use broad removeAll");
}

async function assertRestrictedSelectionHandoffIsOneShot() {
  const sandbox = createBackgroundSandbox({
    activeTabs: [{ id: 22, windowId: 4, url: "https://www.linkedin.com/jobs/view/123" }]
  });
  const selectedText = "Responsibilities include analysis, reporting, and stakeholder communication. Requirements include Excel and clear writing.";
  sandbox.contextMenuClicked({
    menuItemId: "rolesift-scan-selection",
    selectionText: selectedText,
    pageUrl: "https://www.linkedin.com/jobs/view/123"
  }, {
    id: 22,
    windowId: 4,
    url: "https://www.linkedin.com/jobs/view/123"
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(sandbox.sidePanelOpens.length, 1, "restricted selection should open the manual scan surface");
  const first = await sandbox.handleMessage({ type: "GET_PENDING_MANUAL_SELECTION" }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(first.ok, true);
  assert.equal(first.selection, null, "restricted page text must never be copied into extension storage or the paste form");
  assert.equal(JSON.stringify(sandbox.storageData || {}).includes(selectedText), false, "restricted selected text must not persist");
  const second = await sandbox.handleMessage({ type: "GET_PENDING_MANUAL_SELECTION" }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(second.selection, null, "restricted selection must remain unavailable on repeated reads");
}

async function assertPopupCannotSubmitRestrictedDirectCapture() {
  const sandbox = createBackgroundSandbox({
    activeTabs: [{ id: 22, windowId: 4, url: "https://www.linkedin.com/jobs/view/123" }]
  });
  const response = await sandbox.handleMessage({
    type: "SCAN_JOB",
    requestId: "restricted-direct-manipulation",
    scanType: "quick",
    scanContext: {
      tabId: 22,
      sourceRoute: "popup_current_job",
      url: "https://www.linkedin.com/jobs/view/123"
    },
    job: {
      title: "Graduate Analyst",
      company: "Example Group",
      description: "Responsibilities include analysis and reporting. Requirements include communication, Excel, and stakeholder management. Benefits include mentoring and hybrid work.",
      sourceUrl: "https://www.linkedin.com/jobs/view/123",
      sourceMode: "user_initiated_expanded_current_job_scan",
      scanInputMode: "auto_current_job",
      extractionMethod: "user_initiated_expanded_dom"
    }
  }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(response.ok, false);
  assert.equal(response.code, "DIRECT_SCAN_SOURCE_NOT_APPROVED");
  assert.equal(response.cost, 0);
}

async function assertRestrictedSelectionCannotCrossTabs() {
  const sandbox = createBackgroundSandbox({
    activeTabs: [{ id: 23, windowId: 4, url: "https://www.linkedin.com/jobs/view/456" }]
  });
  sandbox.contextMenuClicked({
    menuItemId: "rolesift-scan-selection",
    selectionText: "Private selected job text from a different tab must not be handed off.",
    pageUrl: "https://www.linkedin.com/jobs/view/123"
  }, {
    id: 22,
    windowId: 4,
    url: "https://www.linkedin.com/jobs/view/123"
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const response = await sandbox.handleMessage({ type: "GET_PENDING_MANUAL_SELECTION" }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(response.ok, true);
  assert.equal(response.selection, null, "selected text must be discarded when the active tab differs from the source tab");
}

async function assertScannerFailureRecordIsDurableAndMinimized() {
  const storage = createStorageArea();
  const sandbox = createBackgroundSandbox({ storage });
  const rawSentinel = "RAW_JOB_SNIPPET_MUST_NOT_PERSIST";
  const response = await sandbox.handleMessage({
    type: "RECORD_SCANNER_FAILURE",
    event: {
      stage: "extraction",
      errorCode: "NO_JOB_TEXT",
      sourceUrl: "https://targetjobs.co.uk/jobs/private?id=123",
      provider: "targetjobs",
      scanType: "full",
      requestId: "failure-test",
      jobChars: 321,
      rawText: rawSentinel,
      message: rawSentinel
    }
  }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(response.ok, true);
  const stored = await storage.get("rolesift_scanner_failure_events");
  const events = stored.rolesift_scanner_failure_events;
  assert.equal(events.length, 1, "pre-backend failure should be durable in extension storage");
  assert.equal(events[0].sourceDomain, "targetjobs.co.uk");
  assert.equal(events[0].errorCode, "NO_JOB_TEXT");
  assert.equal(events[0].jobChars, 321);
  assert.equal(JSON.stringify(events).includes(rawSentinel), false, "durable failure events must exclude raw page text and messages");
  assert.equal(JSON.stringify(events).includes("private?id=123"), false, "durable failure events must store a domain, not the full URL");
}

function assertBackendScanCostsUsedInExtensionUi() {
  assert.match(popupSource, /accountStatus\?\.scan_costs \|\| currentAllowance\?\.scanCreditCosts/, "popup scan costs should prefer backend account-status costs");
  assert.match(contentSource, /usage\?\.scanCreditCosts \|\| usage\?\.scan_costs/, "overlay scan costs should prefer backend-provided costs");
  assert.match(contentSource, /function scanCreditCost\(scanType, usage = state\.serverUsage\)/, "overlay should centralize backend-aware scan cost lookup");
  assert.match(contentSource, /scanAccessBlock\(state\.scanType, state\.serverUsage, selectedCost\.cost\)/, "overlay insufficient-credit checks should use the displayed backend cost");
}

async function assertSecureAuthHelpers() {
  const storage = createStorageArea();
  const fetchCalls = [];
  const guardedConsole = createGuardedConsole();
  let logoutShouldFail = false;
  const authSandbox = {
    self: {},
    chrome: {
      storage: { local: storage }
    },
    fetch: async (url, options = {}) => {
      fetchCalls.push({
        url: String(url),
        options
      });

      if (String(url).endsWith("/api/auth/refresh")) {
        return jsonResponse({
          access_token: "fresh-access-token",
          refresh_token: "fresh-refresh-token",
          expires_in: 3600,
          user: {
            id: "user-1",
            user_metadata: { display_name: "Secure User" }
          }
        });
      }

      if (String(url).endsWith("/api/auth/logout")) {
        const storedDuringLogout = await storage.get(["rolesift_auth_session", "rolecheck_auth_session"]);
        assert.equal(storedDuringLogout.rolesift_auth_session, undefined, "signOut should clear current local session before backend logout");
        assert.equal(storedDuringLogout.rolecheck_auth_session, undefined, "signOut should clear legacy local session before backend logout");
        if (logoutShouldFail) return jsonResponse({ error: "logout unavailable" }, 503);
        return jsonResponse({ ok: true });
      }

      throw new Error(`Unexpected auth helper fetch: ${url}`);
    },
    console: guardedConsole,
    setTimeout,
    clearTimeout,
    AbortController,
    Date,
    JSON,
    URL
  };
  authSandbox.self.chrome = authSandbox.chrome;

  vm.runInNewContext(supabaseAuthSource, authSandbox, { filename: "supabaseAuth.js" });
  const auth = authSandbox.self.RoleSiftSupabaseAuth;
  assert.ok(auth, "supabase auth helper should be exported");
  assert.equal(auth.signUp, undefined, "legacy password signup helper should not be exported");
  assert.equal(auth.signIn, undefined, "legacy password login helper should not be exported");
  assert.equal(typeof auth.signOut, "function", "signOut should remain available");
  assert.equal(typeof auth.getAccessToken, "function", "getAccessToken should remain available");
  assert.equal(typeof auth.getAuthState, "function", "getAuthState should remain available");
  assert.equal(typeof auth.getSession, "function", "getSession should remain available");
  assert.equal(typeof auth.setSession, "function", "setSession should remain available");
  assert.equal(typeof auth.clearSession, "function", "clearSession should remain available");

  const futureExpiresAt = Math.floor(Date.now() / 1000) + 3600;
  await auth.setSession({
    access_token: "live-access-token",
    refresh_token: "live-refresh-token",
    expires_at: futureExpiresAt,
    user: {
      id: "user-1",
      user_metadata: {
        display_name: "Secure User",
        secret: "discard-me"
      }
    }
  }, { authSource: "chrome_identity" });

  assert.equal(await auth.getAccessToken("https://rolesift.test"), "live-access-token", "valid access token should be reused");
  assert.equal(fetchCalls.length, 0, "fresh session should not refresh");

  const state = await auth.getAuthState();
  assert.equal(state.authenticated, true, "stored session should authenticate");
  assert.equal(state.userId, "user-1", "stored session should expose user id for account-status cache partitioning");
  assert.equal(state.displayName, "Secure User", "stored session should expose sanitized display name");
  assert.equal(state.expiresAt, futureExpiresAt, "stored session should preserve expiry");

  const stored = await storage.get("rolesift_auth_session");
  assert.equal(stored.rolesift_auth_session.authSource, "chrome_identity", "session metadata should be preserved");
  assert.deepEqual(
    Object.keys(stored.rolesift_auth_session.user.user_metadata),
    ["display_name"],
    "session user metadata should be sanitized"
  );

  await auth.setSession({
    access_token: "expired-access-token",
    refresh_token: "expired-refresh-token",
    expires_at: Math.floor(Date.now() / 1000) - 60,
    user: { id: "user-1", user_metadata: { display_name: "Secure User" } }
  });

  const refreshedToken = await auth.getAccessToken("https://rolesift.test");
  assert.equal(refreshedToken, "fresh-access-token", "expired session should refresh");
  assert.equal(fetchCalls[0].url, "https://rolesift.test/api/auth/refresh", "refresh should use backend refresh route");
  assert.deepEqual(
    JSON.parse(fetchCalls[0].options.body),
    { refresh_token: "expired-refresh-token" },
    "refresh should send only the refresh token"
  );

  const signOutResult = await auth.signOut("https://rolesift.test");
  assert.equal(fetchCalls[1].url, "https://rolesift.test/api/auth/logout", "signOut should use backend logout route");
  assert.equal(fetchCalls[1].options.headers.Authorization, "Bearer fresh-access-token", "signOut should authorize with current access token");
  assert.equal(signOutResult.localSessionCleared, true, "signOut should report local session clearing");
  assert.equal(signOutResult.serverSessionCleared, true, "signOut should report confirmed backend logout");
  assert.equal((await auth.getAuthState()).authenticated, false, "signOut should clear the local session");

  await auth.signOut("https://rolesift.test");
  assert.equal(fetchCalls.length, 2, "idempotent signOut without a session should not call logout again");
  assert.equal((await auth.getAuthState()).authenticated, false, "idempotent signOut should keep the extension signed out");

  await auth.setSession({
    access_token: "failing-logout-access-token",
    refresh_token: "failing-logout-refresh-token",
    expires_at: futureExpiresAt,
    user: { id: "user-1", user_metadata: { display_name: "Secure User" } }
  });
  logoutShouldFail = true;
  const failedSignOutResult = await auth.signOut("https://rolesift.test");
  assert.equal(fetchCalls[2].url, "https://rolesift.test/api/auth/logout", "failed remote signOut should still call backend logout once");
  assert.equal(fetchCalls[2].options.headers.Authorization, "Bearer failing-logout-access-token", "failed remote signOut should authorize with the current access token");
  assert.equal(failedSignOutResult.authenticated, false, "failed remote signOut should still return signed-out auth");
  assert.equal(failedSignOutResult.localSessionCleared, true, "failed remote signOut should still clear local session");
  assert.equal(failedSignOutResult.serverSessionCleared, false, "failed remote signOut should report unconfirmed backend logout");
  assert.equal((await auth.getAuthState()).authenticated, false, "failed remote signOut should keep the extension signed out");

  await storage.set({
    rolecheck_auth_session: {
      access_token: "legacy-access-token",
      refresh_token: "legacy-refresh-token",
      expires_at: futureExpiresAt,
      user: { id: "user-2", user_metadata: { name: "Legacy User" } }
    }
  });
  const migratedSession = await auth.getSession();
  assert.equal(migratedSession.access_token, "legacy-access-token", "legacy session should migrate");
  const migratedStorage = await storage.get(["rolesift_auth_session", "rolecheck_auth_session"]);
  assert.equal(migratedStorage.rolesift_auth_session.access_token, "legacy-access-token", "migrated session should use current key");
  assert.equal(migratedStorage.rolecheck_auth_session, undefined, "legacy session key should be removed after migration");

  await auth.clearSession();
  const clearedStorage = await storage.get(["rolesift_auth_session", "rolecheck_auth_session"]);
  assert.equal(clearedStorage.rolesift_auth_session, undefined, "clearSession should remove current session");
  assert.equal(clearedStorage.rolecheck_auth_session, undefined, "clearSession should remove legacy session");
  assert.deepEqual(guardedConsole.messages, [], "auth helpers should not log during session operations");
}

async function assertBackgroundAuthLogoutClearsSessionAndCache() {
  const storage = createStorageArea();
  const sessionStorage = createStorageArea();
  const fetchCalls = [];
  const guardedConsole = createGuardedConsole();
  const sandbox = createBackgroundSandbox({
    storage,
    sessionStorage,
    console: guardedConsole,
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), options });
      return jsonResponse({ ok: true });
    }
  });
  const auth = sandbox.self.RoleSiftSupabaseAuth;
  const futureExpiresAt = Math.floor(Date.now() / 1000) + 3600;

  await storage.set({
    rolesift_profile: {
      backendUrl: "https://rolesift.test",
      backendUrlMode: "custom",
      jobFitProfile: { skills: ["private-current-profile"] },
      careerGoals: "private career goals"
    },
    rolecheck_profile: {
      backendUrl: "https://legacy.rolesift.test",
      jobFitProfile: { skills: ["private-legacy-profile"] }
    },
    rolesift_credits: { remaining: 3, owner: "logout-user" },
    rolecheck_credits: { remaining: 4, owner: "legacy-user" },
    rolesift_permissions: { owner: "logout-user" },
    rolecheck_permissions: { owner: "legacy-user" },
    rolesift_account_status: {
      backendUrl: "https://rolesift.test",
      userId: "logout-user",
      fetchedAt: Date.now(),
      accountStatus: {
        ok: true,
        user: { id: "logout-user" },
        plan: "free"
      }
    },
    rolesift_extension_auth_flow: {
      state: "pending-auth-flow"
    },
    rolesift_scan_cache: { "job-a:full": { result: { owner: "user-a" } } },
    rolecheck_scan_cache: { "job-a:full": { result: { owner: "user-a-legacy" } } },
    rolesift_saved_scan_handoffs: [{ userId: "logout-user", scanResultId: "private-result" }],
    rolesift_scanner_failure_events: [{ sourceDomain: "private.example.test" }]
  });
  await sessionStorage.set({
    rolesift_pending_manual_selection: {
      text: "private selected job text",
      sourceUrl: "https://www.linkedin.com/jobs/view/123",
      tabId: 22,
      createdAt: Date.now()
    }
  });
  await auth.setSession({
    access_token: "logout-access-token",
    refresh_token: "logout-refresh-token",
    expires_at: futureExpiresAt,
    user: {
      id: "logout-user",
      user_metadata: { display_name: "Logout User" }
    }
  }, { authSource: "chrome_identity" });

  const response = await sandbox.handleMessage({
    type: "AUTH_LOGOUT",
    backendUrl: "https://rolesift.test"
  }, senderForExtensionPage("/src/popup/popup.html"));

  assert.equal(response.ok, true, "AUTH_LOGOUT should return a controlled success response");
  assert.equal(response.auth.authenticated, false, "AUTH_LOGOUT response should return signed-out auth");
  assert.equal(fetchCalls.length, 1, "AUTH_LOGOUT should revoke the backend session once");
  assert.equal(fetchCalls[0].url, "https://rolesift.test/api/auth/logout", "AUTH_LOGOUT should call the backend logout route");
  assert.equal(fetchCalls[0].options.headers.Authorization, "Bearer logout-access-token", "AUTH_LOGOUT should authorize backend revocation with the current token");

  const cleared = await storage.get([
    "rolesift_auth_session",
    "rolecheck_auth_session",
    "rolesift_account_status",
    "rolesift_extension_auth_flow",
    "rolesift_profile",
    "rolecheck_profile",
    "rolesift_credits",
    "rolecheck_credits",
    "rolesift_permissions",
    "rolecheck_permissions",
    "rolesift_scan_cache",
    "rolecheck_scan_cache",
    "rolesift_saved_scan_handoffs",
    "rolesift_scanner_failure_events"
  ]);
  assert.equal(cleared.rolesift_auth_session, undefined, "AUTH_LOGOUT should clear the current extension auth session");
  assert.equal(cleared.rolecheck_auth_session, undefined, "AUTH_LOGOUT should clear the legacy extension auth session");
  assert.equal(cleared.rolesift_account_status, undefined, "AUTH_LOGOUT should clear cached account status");
  assert.equal(cleared.rolesift_extension_auth_flow, undefined, "AUTH_LOGOUT should clear pending auth-flow state");
  assert.deepEqual(Object.keys(cleared.rolesift_profile || {}).sort(), ["backendUrl", "backendUrlMode"], "AUTH_LOGOUT should preserve only extension backend configuration");
  assert.equal(cleared.rolesift_profile.backendUrl, "https://rolesift.test", "AUTH_LOGOUT should preserve the configured backend URL");
  assert.equal(cleared.rolesift_profile.backendUrlMode, "custom", "AUTH_LOGOUT should preserve the configured backend mode");
  assert.equal(JSON.stringify(cleared.rolesift_profile).includes("private"), false, "AUTH_LOGOUT should not retain profile data in preserved configuration");
  assert.equal(cleared.rolecheck_profile, undefined, "AUTH_LOGOUT should clear the legacy extension profile");
  assert.equal(cleared.rolesift_credits, undefined, "AUTH_LOGOUT should clear current user credit cache");
  assert.equal(cleared.rolecheck_credits, undefined, "AUTH_LOGOUT should clear legacy user credit cache");
  assert.equal(cleared.rolesift_permissions, undefined, "AUTH_LOGOUT should clear current user permission cache");
  assert.equal(cleared.rolecheck_permissions, undefined, "AUTH_LOGOUT should clear legacy user permission cache");
  assert.equal(cleared.rolesift_scan_cache, undefined, "AUTH_LOGOUT should clear current scanner result cache");
  assert.equal(cleared.rolecheck_scan_cache, undefined, "AUTH_LOGOUT should clear legacy scanner result cache");
  assert.equal(cleared.rolesift_saved_scan_handoffs, undefined, "AUTH_LOGOUT should clear saved scan handoffs");
  assert.equal(cleared.rolesift_scanner_failure_events, undefined, "AUTH_LOGOUT should clear user-session scanner events");
  const clearedSession = await sessionStorage.get("rolesift_pending_manual_selection");
  assert.equal(clearedSession.rolesift_pending_manual_selection, undefined, "AUTH_LOGOUT should clear pending raw selected text");

  const secondResponse = await sandbox.handleMessage({
    type: "AUTH_LOGOUT",
    backendUrl: "https://rolesift.test"
  }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(secondResponse.ok, true, "repeated AUTH_LOGOUT should remain a controlled success");
  assert.equal(secondResponse.auth.authenticated, false, "repeated AUTH_LOGOUT should remain signed out");
  assert.equal(fetchCalls.length, 1, "repeated AUTH_LOGOUT without a session should not call backend logout again");
  assert.deepEqual(guardedConsole.messages, [], "background AUTH_LOGOUT should not log tokens");
}

async function assertBackgroundBackend401ClearsStalePopupAuthAndCache() {
  const storage = createStorageArea();
  const accountStatusCalls = [];
  const guardedConsole = createGuardedConsole();
  const sandbox = createBackgroundSandbox({
    storage,
    console: guardedConsole,
    accountStatus: async (backendUrl, accessToken) => {
      accountStatusCalls.push({ backendUrl, accessToken });
      const error = new Error("Please log in again.");
      error.statusCode = 401;
      error.code = "AUTHENTICATION_REQUIRED";
      throw error;
    }
  });
  const auth = sandbox.self.RoleSiftSupabaseAuth;
  const futureExpiresAt = Math.floor(Date.now() / 1000) + 3600;

  await storage.set({
    rolesift_profile: {
      backendUrl: "https://rolesift.test",
      backendUrlMode: "custom"
    },
    rolesift_account_status: {
      backendUrl: "https://rolesift.test",
      userId: "stale-user",
      fetchedAt: Date.now(),
      accountStatus: {
        ok: true,
        user: { id: "stale-user" },
        plan: "free"
      }
    }
  });
  await auth.setSession({
    access_token: "stale-access-token",
    refresh_token: "stale-refresh-token",
    expires_at: futureExpiresAt,
    user: {
      id: "stale-user",
      user_metadata: { display_name: "Stale User" }
    }
  }, { authSource: "chrome_identity" });

  const response = await sandbox.handleMessage({
    type: "REFRESH_ACCOUNT_STATUS"
  }, senderForExtensionPage("/src/popup/popup.html"));

  assert.equal(response.ok, true, "backend 401 should return a controlled refresh response");
  assert.equal(response.backendError, "AUTHENTICATION_REQUIRED", "backend 401 should map to authentication required");
  assert.equal(response.backendStatusCode, 401, "backend 401 status should be preserved");
  assert.equal(response.auth.authenticated, false, "backend 401 response should return cleared auth to the popup");
  assert.equal(response.accountStatus, null, "backend 401 response should not keep stale account status");
  assert.equal(accountStatusCalls.length, 1, "backend 401 check should call account status once");
  assert.equal(accountStatusCalls[0].accessToken, "stale-access-token", "backend 401 check should use the stored access token");

  const cleared = await storage.get([
    "rolesift_auth_session",
    "rolecheck_auth_session",
    "rolesift_account_status",
    "rolesift_extension_auth_flow"
  ]);
  assert.equal(cleared.rolesift_auth_session, undefined, "backend 401 should clear the current extension auth session");
  assert.equal(cleared.rolecheck_auth_session, undefined, "backend 401 should clear the legacy extension auth session");
  assert.equal(cleared.rolesift_account_status, undefined, "backend 401 should clear cached account status");
  assert.equal(cleared.rolesift_extension_auth_flow, undefined, "backend 401 should clear pending auth-flow state");
  assert.deepEqual(guardedConsole.messages, [], "backend 401 clearing should not log tokens");
}

async function assertInFlightScanRejectedAcrossLogoutAndUserChange() {
  const storage = createStorageArea();
  let resolveFirstScan;
  let markFirstScanStarted;
  const firstScanStarted = new Promise((resolve) => { markFirstScanStarted = resolve; });
  let analyzeCalls = 0;
  const sandbox = createBackgroundSandbox({
    storage,
    tabUrl: "https://jobs.example.test/roles/123",
    analyzeJob: async () => {
      analyzeCalls += 1;
      if (analyzeCalls === 1) {
        markFirstScanStarted();
        return new Promise((resolve) => { resolveFirstScan = resolve; });
      }
      return { owner: "user-b", roleSiftMeta: { cached: false, creditsCharged: 0, cacheStored: true } };
    },
    fetch: async () => jsonResponse({ ok: true })
  });
  const auth = sandbox.self.RoleSiftSupabaseAuth;
  const futureExpiresAt = Math.floor(Date.now() / 1000) + 3600;
  await storage.set({
    rolesift_profile: { backendUrl: "https://rolesift.test", backendUrlMode: "custom" }
  });
  await auth.setSession({
    access_token: "user-a-token",
    refresh_token: "user-a-refresh",
    expires_at: futureExpiresAt,
    user: { id: "user-a" }
  }, { authSource: "chrome_identity" });

  const job = {
    title: "Graduate Analyst",
    company: "Example",
    description: "Responsibilities include analysis, reporting, stakeholder communication, and evidence review. Requirements include Excel, writing, teamwork, and attention to detail. ".repeat(4),
    sourceUrl: "https://jobs.example.test/roles/123",
    applicationUrl: "https://jobs.example.test/roles/123",
    sourceMode: "manual_paste",
    scanInputMode: "manual_paste"
  };
  const scanMessage = {
    type: "SCAN_JOB",
    requestId: "scan-user-a",
    scanType: "full",
    scanContext: {
      tabId: 7,
      sourceRoute: "popup_manual_paste",
      canonicalUrl: "https://jobs.example.test/roles/123",
      requestId: "scan-user-a"
    },
    job
  };
  const firstResponsePromise = sandbox.handleMessage(scanMessage, senderForExtensionPage("/src/popup/popup.html"));
  await firstScanStarted;
  await sandbox.handleMessage({ type: "AUTH_LOGOUT", backendUrl: "https://rolesift.test" }, senderForExtensionPage("/src/popup/popup.html"));
  await auth.setSession({
    access_token: "user-b-token",
    refresh_token: "user-b-refresh",
    expires_at: futureExpiresAt,
    user: { id: "user-b" }
  }, { authSource: "chrome_identity" });
  resolveFirstScan({ owner: "user-a", roleSiftMeta: { cached: false, creditsCharged: 0, cacheStored: true } });

  const firstResponse = await firstResponsePromise;
  assert.equal(firstResponse.ok, false, "User A's delayed result must be rejected after logout/user change");
  assert.equal(firstResponse.code, "SCAN_IDENTITY_CHANGED");
  assert.equal(firstResponse.result, undefined, "stale personalized result must not be returned");

  const secondResponse = await sandbox.handleMessage({
    ...scanMessage,
    requestId: "scan-user-b",
    scanContext: { ...scanMessage.scanContext, requestId: "scan-user-b" }
  }, senderForExtensionPage("/src/popup/popup.html"));
  assert.equal(secondResponse.ok, true, "User B should receive a fresh backend evaluation");
  assert.equal(secondResponse.result.owner, "user-b");
  assert.equal(analyzeCalls, 2, "User B must not reuse User A's in-flight or local result");
}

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

function assertDenied(label, type, sender, expectedCode = "MESSAGE_NOT_ALLOWED") {
  const response = security.authorizeMessage({ type }, sender, { runtimeId });
  assert.equal(response.ok, false, label);
  assert.equal(response.response?.ok, false, `${label}: controlled failure response`);
  assert.equal(response.response?.code, expectedCode, `${label}: denial code`);
}

function assertNoSensitiveConsoleLogging(files) {
  const consoleCallPattern = /\bconsole\.(?:debug|error|info|log|trace|warn)\b/;
  const sensitivePattern = /\b(?:access_token|refresh_token|password|authorization|bearer|session)\b/i;

  for (const [fileName, fileSource] of files) {
    fileSource.split(/\r?\n/).forEach((line, index) => {
      assert.equal(
        consoleCallPattern.test(line) && sensitivePattern.test(line),
        false,
        `${fileName}:${index + 1} should not log auth secrets`
      );
    });
  }
}

function createBackgroundSandbox(options = {}) {
  const storage = options.storage || createStorageArea();
  const sessionStorage = options.sessionStorage || createStorageArea();
  const guardedConsole = options.console || createGuardedConsole();
  const runtimeMessages = [];
  const sidePanelOpens = [];
  const sandbox = {
    self: {},
    chrome: null,
    console: guardedConsole,
    fetch: options.fetch || (async () => jsonResponse({ ok: true })),
    Date,
    Error,
    JSON,
    URL,
    Promise,
    setTimeout,
    clearTimeout,
    AbortController,
    crypto: crypto.webcrypto || crypto,
    Uint8Array
  };
  sandbox.chrome = {
    runtime: {
      id: runtimeId,
      onInstalled: { addListener() {} },
      onMessage: { addListener(listener) { sandbox.runtimeMessageListener = listener; } },
      sendMessage(message) {
        runtimeMessages.push(message);
        return Promise.resolve({ ok: true });
      },
      getManifest() {
        return {
          host_permissions: ["http://localhost/*"],
          content_scripts: []
        };
      }
    },
    contextMenus: {
      create() {},
      remove(_id, callback) { callback?.(); },
      onClicked: { addListener(listener) { sandbox.contextMenuClicked = listener; } }
    },
    storage: { local: storage, session: sessionStorage },
    sidePanel: {
      setPanelBehavior: async () => {},
      open: async (options) => { sidePanelOpens.push(options); }
    },
    action: { setPopup: async () => {}, onClicked: { addListener() {} } },
    windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
    tabs: {
      query: async () => options.activeTabs || [],
      get: options.getTab || (async (tabId) => ({ id: tabId, url: options.tabUrl || "https://jobs.example.test/roles/123" })),
      sendMessage: async () => ({}),
      update: async () => ({})
    },
    scripting: {
      executeScript: async () => {}
    },
    identity: {
      getRedirectURL(pathName = "") {
        return `https://${runtimeId}.chromiumapp.org/${pathName}`;
      },
      launchWebAuthFlow(_details, callback) {
        callback("");
      }
    }
  };
  sandbox.self.chrome = sandbox.chrome;

  let context = null;
  sandbox.importScripts = (...scriptPaths) => {
    for (const scriptPath of scriptPaths) {
      if (scriptPath.endsWith("domainPolicy.js")) {
        vm.runInContext(domainPolicySource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("buildInfo.js")) {
        sandbox.self.RoleSiftBuildInfo = {
          packageName: "rolesift-extension",
          packageVersion: "0.1.15",
          buildName: "test",
          buildId: "message-boundary-test",
          popupBundleVersion: "popup-debug-v20"
        };
      } else if (scriptPath.endsWith("jobMetadata.js")) {
        vm.runInContext(jobMetadataSource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("messageSecurity.js")) {
        vm.runInContext(messageSecuritySource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("supabaseAuth.js")) {
        vm.runInContext(supabaseAuthSource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("shared.js")) {
        sandbox.self.RoleSiftShared = createSharedStub();
      } else if (scriptPath.endsWith("scanContext.js")) {
        vm.runInContext(scanContextSource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("scanLifecycle.js")) {
        vm.runInContext(scanLifecycleSource, context, { filename: scriptPath });
      } else if (scriptPath.endsWith("apiClient.js")) {
        sandbox.self.RoleSiftApiClient = createApiClientStub(options);
      } else if (scriptPath.endsWith("jobAnalysisPrompt.js")) {
        sandbox.self.RoleSiftJobAnalysisPrompt = {};
      } else {
        throw new Error(`Unexpected background importScripts path: ${scriptPath}`);
      }
    }
  };

  context = vm.createContext(sandbox);
  vm.runInContext(backgroundSource, context, { filename: "src/background/index.js" });
  sandbox.runtimeMessages = runtimeMessages;
  sandbox.sidePanelOpens = sidePanelOpens;
  sandbox.handleMessage = context.handleMessage;
  return sandbox;
}

function createSharedStub() {
  return {
    PRODUCTION_APP_URL: "https://rolesift.com",
    LEGACY_PRODUCTION_APP_URLS: [],
    DEFAULT_CREDITS: {
      remaining: 8,
      totalUsed: 0,
      lastReset: Date.now(),
      plan: "free",
      planSchemaVersion: 2
    },
    PLAN_LIMITS: {
      free: 8,
      starter: 30,
      plus: 60,
      pro: 100,
      beta_pro: 50
    },
    DEFAULT_PROFILE: { backendUrl: "https://rolesift.com", backendUrlMode: "production", cvText: "" },
    SCAN_COSTS: { quick: 1, full: 2, deep: 4 },
    RESCAN_COST: 0,
    cleanText(value) {
      return String(value || "").replace(/\s+/g, " ").trim();
    },
    jobTextFromJob(job = {}) {
      return String(job.description || job.rawText || "").replace(/\s+/g, " ").trim();
    },
    extensionAllowsDeveloperBackendControls: () => true,
    normalizePlanKey(plan) {
      return String(plan || "free").trim().toLowerCase() || "free";
    },
    planDisplayName(plan) {
      return String(plan || "free");
    }
  };
}

function createApiClientStub(options = {}) {
  const analyzeJob = options.analyzeJob || (async () => ({ verdict: "ok" }));
  return {
    getAccountStatus: options.accountStatus || (async () => ({
      ok: true,
      user: { id: "test-user" },
      plan: "free"
    })),
    getScanAllowance: async () => null,
    buildJobIdentity(job = {}, overrides = {}) {
      const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
      const identity = {
        version: 1,
        provider: clean(job.provider || job.sourceSite || "").toLowerCase(),
        providerJobId: clean(job.providerJobId || job.jobIdentity?.providerJobId || ""),
        canonicalUrl: clean(overrides.sourceUrl || job.sourceUrl || job.applicationUrl || ""),
        title: clean(overrides.title || job.title || job.jobTitle || ""),
        company: clean(overrides.company || job.company || job.companyName || ""),
        contentHash: scanIdentityTestHash(clean(overrides.description || job.description || job.rawText || job.scanText || "")),
        evidence: []
      };
      return {
        ...identity,
        fingerprint: scanIdentityTestHash([
          identity.version,
          identity.provider,
          identity.providerJobId,
          identity.canonicalUrl,
          identity.title.toLowerCase(),
          identity.company.toLowerCase(),
          identity.contentHash
        ].join("|"), "identity_v2")
      };
    },
    async analyzeJob(...args) {
      const result = await analyzeJob(...args);
      if (!result || typeof result !== "object" || Array.isArray(result)) return result;
      const jobIdentity = args[0]?.jobIdentity;
      return {
        ...result,
        roleSiftMeta: {
          ...(result.roleSiftMeta || {}),
          ...(jobIdentity ? { jobIdentity } : {})
        }
      };
    },
    getJobFitProfile: async () => null,
    submitScanFeedback: async () => ({ ok: true }),
    recordScannerFailure: async () => ({ ok: true })
  };
}

function scanIdentityTestHash(value = "", prefix = "sha256") {
  const text = String(value || "");
  return `${prefix}_${crypto.createHash("sha256").update(text, "utf8").digest("hex")}`;
}

function createStorageArea() {
  const data = {};
  return {
    async get(keys) {
      if (Array.isArray(keys)) {
        return keys.reduce((result, key) => {
          result[key] = data[key];
          return result;
        }, {});
      }
      if (typeof keys === "string") return { [keys]: data[keys] };
      if (keys && typeof keys === "object") {
        return Object.entries(keys).reduce((result, [key, defaultValue]) => {
          result[key] = Object.prototype.hasOwnProperty.call(data, key) ? data[key] : defaultValue;
          return result;
        }, {});
      }
      return { ...data };
    },
    async set(items) {
      Object.assign(data, items);
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        delete data[key];
      }
    }
  };
}

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    }
  };
}

function createGuardedConsole() {
  const messages = [];
  const guarded = { messages };
  for (const method of ["debug", "error", "info", "log", "trace", "warn"]) {
    guarded[method] = (...args) => {
      const rendered = args.map((arg) => typeof arg === "string" ? arg : JSON.stringify(arg)).join(" ");
      assert.doesNotMatch(rendered, /(?:access|refresh)-token|password|authorization|bearer/i, `console.${method} should not log auth secrets`);
      messages.push({ method, rendered });
    };
  }
  return guarded;
}
