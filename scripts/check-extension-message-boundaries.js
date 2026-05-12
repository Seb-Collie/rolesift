#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const runtimeId = "abcdefghijklmnopabcdefghijklmnop";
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

const sandbox = {
  self: {
    chrome: {
      runtime: { id: runtimeId }
    }
  },
  URL
};
vm.runInNewContext(messageSecuritySource, sandbox, { filename: "messageSecurity.js" });

const security = sandbox.self.RoleSiftMessageSecurity;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  assert.ok(security, "message security helper should be exported");

  assertMessageBoundaries();
  assertLegacyPasswordAuthRemoved();
  assertSecureChromeIdentityFlowPresent();
  assertNoSensitiveConsoleLogging(new Map([
    ["src/background/messageSecurity.js", messageSecuritySource],
    ["src/background/index.js", backgroundSource],
    ["src/lib/supabaseAuth.js", supabaseAuthSource]
  ]));
  await assertSecureAuthHelpers();

  console.log("Extension message boundary checks passed.");
}

function assertMessageBoundaries() {
  const popupSender = senderForExtensionPage("/src/popup/popup.html");
  const optionsSender = senderForExtensionPage("/src/options/options.html");
  const jobSender = senderForContentScript("https://www.linkedin.com/jobs/view/123");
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
  assertAllowed("user-invoked universal content can bootstrap overlay state", "GET_BOOTSTRAP", universalJobSender);
  assertAllowed("user-invoked universal content can scan", "SCAN_JOB", universalJobSender);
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
  assertDenied("site bridge cannot scan", "SCAN_JOB", siteBridgeSender);
  assertDenied("site bridge cannot clear auth session", "CLEAR_SITE_AUTH_SESSION", siteBridgeSender);
  assertDenied("browser store content cannot bootstrap", "GET_BOOTSTRAP", browserStoreSender);
  assertDenied("browser store content cannot scan", "SCAN_JOB", browserStoreSender);
  assertDenied("unknown sender cannot bootstrap", "GET_BOOTSTRAP", {});
  assertDenied("invalid sender URL cannot bootstrap", "GET_BOOTSTRAP", invalidSender);
  assertDenied("external sender cannot bootstrap", "GET_BOOTSTRAP", externalSender);
  assertDenied("unknown messages are controlled", "DO_SOMETHING_ADMINISH", popupSender);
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
  assert.equal(backgroundSource.includes("exchangeExtensionAuthCode(backendUrl, callback.code, callback.state)"), true, "secure auth code exchange should remain present");
  assert.equal(backgroundSource.includes('Auth.setSession(session, { authSource: "chrome_identity" })'), true, "secure auth flow should persist Chrome identity sessions");
  assert.equal(supabaseAuthSource.includes('"/api/auth/refresh"'), true, "refresh helper should remain available");
  assert.equal(supabaseAuthSource.includes('"/api/auth/logout"'), true, "logout helper should remain available");
}

async function assertSecureAuthHelpers() {
  const storage = createStorageArea();
  const fetchCalls = [];
  const guardedConsole = createGuardedConsole();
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
        return jsonResponse({ ok: true });
      }

      throw new Error(`Unexpected auth helper fetch: ${url}`);
    },
    console: guardedConsole,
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

  await auth.signOut("https://rolesift.test");
  assert.equal(fetchCalls[1].url, "https://rolesift.test/api/auth/logout", "signOut should use backend logout route");
  assert.equal(fetchCalls[1].options.headers.Authorization, "Bearer fresh-access-token", "signOut should authorize with current access token");
  assert.equal((await auth.getAuthState()).authenticated, false, "signOut should clear the local session");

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
