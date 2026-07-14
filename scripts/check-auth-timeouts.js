#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const extensionAuthSource = fs.readFileSync(path.join(root, "src", "lib", "supabaseAuth.js"), "utf8");

main().catch((error) => {
  console.error(`FAIL auth timeout checks: ${error.message || error}`);
  process.exitCode = 1;
});

async function main() {
  await assertServerAuthRequestsSettle();
  await assertExtensionRefreshTimeoutPreservesUsableSession();
  await assertExtensionRefreshTimeoutPreservesExpiredSessionForRetry();
  await assertDefinitiveRefreshRejectionClearsSession();
  console.log("PASS auth timeout checks");
}

async function assertServerAuthRequestsSettle() {
  const previousFetch = global.fetch;
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const previousTimeout = process.env.SUPABASE_AUTH_TIMEOUT_MS;

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth-timeout-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  process.env.SUPABASE_AUTH_TIMEOUT_MS = "250";
  global.fetch = () => new Promise(() => {});

  try {
    const { requireSupabaseUser } = require("../api/supabase-auth");
    const { proxyAuthRequest } = require("../api/auth-routes");
    const startedAt = Date.now();
    const results = await Promise.allSettled([
      requireSupabaseUser({ headers: { authorization: "Bearer stalled-token" } }),
      proxyAuthRequest({ headers: {} }, "login", {
        email: "student@example.test",
        password: "password123"
      })
    ]);

    assert.ok(Date.now() - startedAt < 1_500, "stalled server auth fetches should settle within the bounded timeout");
    for (const result of results) {
      assert.equal(result.status, "rejected", "stalled server auth fetch should reject");
      assert.equal(result.reason?.code, "SUPABASE_AUTH_TIMEOUT", "timeout should use the stable server auth code");
      assert.equal(result.reason?.statusCode, 504, "timeout should map to gateway timeout");
    }
  } finally {
    global.fetch = previousFetch;
    restoreEnv("NEXT_PUBLIC_SUPABASE_URL", previousUrl);
    restoreEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", previousKey);
    restoreEnv("SUPABASE_AUTH_TIMEOUT_MS", previousTimeout);
  }
}

async function assertExtensionRefreshTimeoutPreservesUsableSession() {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const storage = createStorageArea({
    rolesift_auth_session: {
      access_token: "still-usable-access-token",
      refresh_token: "retryable-refresh-token",
      expires_at: nowSeconds + 30,
      user: { id: "user-1", user_metadata: { display_name: "Timeout User" } }
    }
  });
  const auth = runExtensionAuthWithImmediateTimeout(storage);

  const token = await auth.getAccessToken("https://rolesift.test");
  assert.equal(token, "still-usable-access-token", "transient refresh timeout should reuse an access token that has not expired");
  const stored = await storage.get("rolesift_auth_session");
  assert.equal(stored.rolesift_auth_session.refresh_token, "retryable-refresh-token", "transient timeout should preserve refresh state");
}

async function assertExtensionRefreshTimeoutPreservesExpiredSessionForRetry() {
  const storage = createStorageArea({
    rolesift_auth_session: {
      access_token: "expired-access-token",
      refresh_token: "retryable-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) - 30,
      user: { id: "user-1", user_metadata: { display_name: "Timeout User" } }
    }
  });
  const auth = runExtensionAuthWithImmediateTimeout(storage);

  assert.equal(await auth.getAccessToken("https://rolesift.test"), "", "expired access token should not be returned after a refresh timeout");
  const stored = await storage.get("rolesift_auth_session");
  assert.equal(stored.rolesift_auth_session.refresh_token, "retryable-refresh-token", "expired session should remain available for a later refresh retry");
}

async function assertDefinitiveRefreshRejectionClearsSession() {
  const storage = createStorageArea({
    rolesift_auth_session: {
      access_token: "expired-access-token",
      refresh_token: "invalid-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) - 30,
      user: { id: "user-1", user_metadata: {} }
    }
  });
  const auth = runExtensionAuth(storage, async () => jsonResponse(401, { error: "invalid refresh token" }));

  assert.equal(await auth.getAccessToken("https://rolesift.test"), "", "definitive refresh rejection should not return an access token");
  assert.equal((await storage.get("rolesift_auth_session")).rolesift_auth_session, undefined, "definitive refresh rejection should clear invalid session state");
}

function runExtensionAuthWithImmediateTimeout(storage) {
  return runExtensionAuth(storage, () => new Promise(() => {}), {
    setTimeout(callback) {
      queueMicrotask(callback);
      return 1;
    },
    clearTimeout() {}
  });
}

function runExtensionAuth(storage, fetch, timers = { setTimeout, clearTimeout }) {
  const sandbox = {
    self: {},
    chrome: { storage: { local: storage } },
    fetch,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    AbortController,
    Date,
    Error,
    JSON,
    URL
  };
  sandbox.self.chrome = sandbox.chrome;
  vm.runInNewContext(extensionAuthSource, sandbox, { filename: "src/lib/supabaseAuth.js" });
  return sandbox.self.RoleSiftSupabaseAuth;
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

function createStorageArea(initial = {}) {
  const data = { ...initial };
  return {
    async get(keys) {
      if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, data[key]]));
      if (typeof keys === "string") return { [keys]: data[keys] };
      return { ...data };
    },
    async set(items) {
      Object.assign(data, items);
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key];
    }
  };
}

function restoreEnv(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
