#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  LOCAL_CLOUD_OPT_IN_ENV,
  LOCAL_CLOUD_OPT_IN_VALUE,
  assertSafeLocalCloudConfiguration
} = require("../api/runtime-safety");
const {
  getAppBaseUrl,
  getRequestOrigin
} = require("../api/base-url");
const { proxyAuthRequest } = require("../api/auth-routes");

const ROOT = path.resolve(__dirname, "..");
const ENV_KEYS = [
  "APP_BASE_URL",
  "ROLESIFT_APP_BASE_URL",
  "ROLECHECK_APP_BASE_URL",
  "SITE_URL",
  "BASE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "AUTH_RECOVERY_STATE_SECRET",
  "OPENAI_API_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  LOCAL_CLOUD_OPT_IN_ENV,
  "NODE_ENV",
  "ROLESIFT_ENV",
  "ROLESIFT_APP_ENV",
  "VERCEL",
  "VERCEL_ENV",
  "AWS_LAMBDA_FUNCTION_NAME"
];

const results = [];

async function main() {
  await test("server startup guard runs before outbound-capable API imports", () => {
    const source = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
    const guardIndex = source.indexOf("assertSafeLocalCloudConfiguration({");
    const apiImportIndex = source.indexOf('require("./api/analyze-job")');
    assert.ok(guardIndex >= 0 && apiImportIndex > guardIndex);
  });

  await test("Vercel imports start while direct local launches still reject cloud access", () => {
    const baseEnv = {
      PATH: process.env.PATH,
      ...cloudConfiguration(),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "runtime-safety-anon",
      ROLESIFT_ACQUISITION_MODE: "private_beta",
      APP_BASE_URL: "https://rolesift.test",
      NODE_ENV: "production",
      VERCEL: "1"
    };
    for (const target of ["production", "preview", "development"]) {
      const env = { ...baseEnv, VERCEL_ENV: target };
      const direct = spawnSync(process.execPath, [path.join(ROOT, "server.js")], {
        env, cwd: ROOT, encoding: "utf8", timeout: 5000
      });
      assert.equal(direct.status, 1, `Direct startup must reject ${target} flags`);
      assert.match(direct.stderr, /LOCAL_CLOUD_CONFIGURATION_BLOCKED/);

      const imported = spawnSync(process.execPath, ["-e", `
        global.fetch = () => { throw new Error('Unexpected outbound request'); };
        const handler = require('./api/index.js');
        if (typeof handler !== 'function') process.exit(2);
      `], { env, cwd: ROOT, encoding: "utf8", timeout: 5000 });
      if (target === "development") {
        assert.equal(imported.status, 1);
        assert.match(imported.stderr, /LOCAL_CLOUD_CONFIGURATION_BLOCKED/);
      } else {
        assert.equal(imported.status, 0, imported.stderr);
      }
    }
  });

  await test("local cloud configuration rejects without typed opt-in", () => {
    const cloud = cloudConfiguration();
    assert.throws(
      () => assertSafeLocalCloudConfiguration({ sourceEnv: cloud, runtimeEnv: cloud }),
      (error) => {
        assert.equal(error.code, "LOCAL_CLOUD_CONFIGURATION_BLOCKED");
        assert.deepEqual(error.risks, [
          "cloud Supabase",
          "Supabase service role",
          "OpenAI secret",
          "Stripe secret"
        ]);
        for (const secret of secretValues(cloud)) assert.doesNotMatch(error.message, new RegExp(escapeRegex(secret)));
        return true;
      }
    );
  });

  await test("typed local cloud opt-in allows intentional cloud access", () => {
    const cloud = {
      ...cloudConfiguration(),
      [LOCAL_CLOUD_OPT_IN_ENV]: LOCAL_CLOUD_OPT_IN_VALUE
    };
    const result = assertSafeLocalCloudConfiguration({ sourceEnv: cloud, runtimeEnv: cloud });
    assert.equal(result.allowed, true);
    assert.ok(result.risks.includes("cloud Supabase"));
  });

  await test("cloud Supabase alone is enough to block local startup", () => {
    const cloud = { NEXT_PUBLIC_SUPABASE_URL: "https://runtime-safety.supabase.co" };
    assert.throws(
      () => assertSafeLocalCloudConfiguration({ sourceEnv: cloud, runtimeEnv: cloud }),
      (error) => error.code === "LOCAL_CLOUD_CONFIGURATION_BLOCKED" && error.risks.join(",") === "cloud Supabase"
    );
  });

  await test("shell-injected cloud configuration is blocked without an env-file source key", () => {
    const cloud = cloudConfiguration();
    assert.throws(
      () => assertSafeLocalCloudConfiguration({ sourceEnv: {}, sourceKeys: [], runtimeEnv: cloud }),
      (error) => error.code === "LOCAL_CLOUD_CONFIGURATION_BLOCKED" && error.risks.includes("cloud Supabase")
    );
  });

  await test("false-like hosting markers do not bypass local cloud protection", () => {
    const cloud = { ...cloudConfiguration(), VERCEL: "0", NETLIFY: "false", RENDER: "no" };
    assert.throws(
      () => assertSafeLocalCloudConfiguration({ sourceEnv: {}, sourceKeys: [], runtimeEnv: cloud }),
      (error) => error.code === "LOCAL_CLOUD_CONFIGURATION_BLOCKED" && error.risks.includes("Supabase service role")
    );
  });

  await test("real provider secrets remain blocked beside loopback Supabase", () => {
    const localWithProviders = {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      OPENAI_API_KEY: `sk-proj-${"o".repeat(48)}`,
      STRIPE_SECRET_KEY: `sk_test_${"t".repeat(48)}`
    };
    assert.throws(
      () => assertSafeLocalCloudConfiguration({ sourceEnv: localWithProviders, runtimeEnv: localWithProviders }),
      (error) => error.code === "LOCAL_CLOUD_CONFIGURATION_BLOCKED" &&
        error.risks.includes("OpenAI secret") &&
        error.risks.includes("Stripe secret")
    );
  });

  await test("loopback Supabase and fake local provider values remain easy", () => {
    const local = {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY: "local-only-service-role-placeholder",
      OPENAI_API_KEY: "fake-openai-key-placeholder",
      STRIPE_SECRET_KEY: "fake-stripe-key-placeholder"
    };
    const result = assertSafeLocalCloudConfiguration({ sourceEnv: local, runtimeEnv: local });
    assert.deepEqual(result, { allowed: true, risks: [] });
  });

  await test("every spoofed managed-hosting marker remains blocked in direct local startup", () => {
    const markerCases = [
      { VERCEL: "1" },
      { VERCEL_ENV: "development" },
      { NOW_REGION: "iad1" },
      { AWS_LAMBDA_FUNCTION_NAME: "rolesift", AWS_REGION: "eu-west-2" },
      { NETLIFY: "true" },
      { RENDER: "true" },
      { FLY_APP_NAME: "rolesift" },
      { K_SERVICE: "rolesift" },
      { FUNCTION_TARGET: "rolesift" }
    ];
    for (const marker of markerCases) {
      const cloud = { ...cloudConfiguration(), ...marker };
      assert.throws(
        () => assertSafeLocalCloudConfiguration({ sourceEnv: cloud, runtimeEnv: cloud }),
        (error) => error.code === "LOCAL_CLOUD_CONFIGURATION_BLOCKED" && error.risks.includes("cloud Supabase"),
        `spoofed marker must not bypass guard: ${Object.keys(marker).join("+")}`
      );
    }
  });

  await test("typed opt-in remains the only direct-server cloud bypass beside hosting markers", () => {
    const cloud = {
      ...cloudConfiguration(),
      VERCEL: "1",
      VERCEL_ENV: "production",
      [LOCAL_CLOUD_OPT_IN_ENV]: LOCAL_CLOUD_OPT_IN_VALUE
    };
    const result = assertSafeLocalCloudConfiguration({ sourceEnv: cloud, runtimeEnv: cloud });
    assert.equal(result.allowed, true);
    assert.ok(result.risks.includes("cloud Supabase"));
  });

  await test("attacker Host cannot become a recovery redirect", async () => withCleanEnv(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://runtime-safety.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "runtime-safety-anon";
    process.env.AUTH_RECOVERY_STATE_SECRET = "runtime-safety-recovery-secret-32-characters";
    let fetchCalls = 0;
    const previousFetch = global.fetch;
    global.fetch = async () => {
      fetchCalls += 1;
      throw new Error("Unexpected upstream request");
    };
    try {
      await assert.rejects(
        () => proxyAuthRequest(requestWithHost("attacker.example", {
          "x-forwarded-host": "attacker.example",
          "x-forwarded-proto": "https"
        }), "recover", { email: "user@example.test" }),
        (error) => {
          assert.equal(error.code, "APP_BASE_URL_REQUIRED");
          assert.equal(error.statusCode, 503);
          assert.doesNotMatch(error.message, /attacker\.example/);
          return true;
        }
      );
      assert.equal(fetchCalls, 0);
    } finally {
      global.fetch = previousFetch;
    }
  }));

  await test("local loopback recovery redirect remains valid", async () => withCleanEnv(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://runtime-safety.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "runtime-safety-anon";
    process.env.AUTH_RECOVERY_STATE_SECRET = "runtime-safety-recovery-secret-32-characters";
    const capture = installSuccessfulFetchCapture();
    try {
      assert.equal(getRequestOrigin(requestWithHost("127.0.0.1:4173")), "http://127.0.0.1:4173");
      await proxyAuthRequest(requestWithHost("127.0.0.1:4173"), "recover", { email: "user@example.test" });
      assertRecoveryRedirect(capture.url(), "http://127.0.0.1:4173");
    } finally {
      capture.restore();
    }
  }));

  await test("configured canonical base overrides hostile forwarded hosts", async () => withCleanEnv(async () => {
    process.env.APP_BASE_URL = "https://rolesift.test";
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://runtime-safety.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "runtime-safety-anon";
    process.env.AUTH_RECOVERY_STATE_SECRET = "runtime-safety-recovery-secret-32-characters";
    const req = requestWithHost("rolesift.test", {
      "x-forwarded-host": "attacker.example",
      "x-forwarded-proto": "https"
    });
    const capture = installSuccessfulFetchCapture();
    try {
      assert.equal(getAppBaseUrl(req), "https://rolesift.test");
      await proxyAuthRequest(req, "recover", { email: "user@example.test" });
      assertRecoveryRedirect(capture.url(), "https://rolesift.test");
    } finally {
      capture.restore();
    }
  }));

  await test("hosted runtime requires a configured canonical base", () => withCleanEnv(() => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    assert.throws(
      () => getAppBaseUrl(requestWithHost("rolesift.test")),
      (error) => error.code === "APP_BASE_URL_REQUIRED" && error.statusCode === 503
    );
  }));

  printSummary();
}

function cloudConfiguration() {
  return {
    NEXT_PUBLIC_SUPABASE_URL: "https://runtime-safety.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: `eyJ${"s".repeat(48)}`,
    OPENAI_API_KEY: `sk-proj-${"o".repeat(48)}`,
    STRIPE_SECRET_KEY: `sk_test_${"t".repeat(48)}`,
    STRIPE_WEBHOOK_SECRET: `whsec_${"w".repeat(48)}`
  };
}

function secretValues(env) {
  return [
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.OPENAI_API_KEY,
    env.STRIPE_SECRET_KEY,
    env.STRIPE_WEBHOOK_SECRET
  ];
}

function requestWithHost(host, headers = {}) {
  return { headers: { host, ...headers } };
}

function installSuccessfulFetchCapture() {
  const previousFetch = global.fetch;
  let capturedUrl = "";
  global.fetch = async (url) => {
    capturedUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true })
    };
  };
  return {
    restore: () => { global.fetch = previousFetch; },
    url: () => capturedUrl
  };
}

function recoveryRedirect(url) {
  return new URL(url).searchParams.get("redirect_to");
}

function assertRecoveryRedirect(providerUrl, expectedOrigin) {
  const redirect = new URL(recoveryRedirect(providerUrl));
  assert.equal(redirect.origin, expectedOrigin);
  assert.equal(redirect.pathname, "/site/login.html");
  assert.equal(redirect.searchParams.get("mode"), "reset");
  assert.match(redirect.searchParams.get("recovery_state") || "", /^[^.]+\.[^.]+$/);
}

async function withCleanEnv(fn) {
  const snapshot = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(snapshot)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL ${name}`);
    console.error(`     ${error.stack || error.message || error}`);
  }
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function printSummary() {
  const failed = results.filter((result) => !result.ok);
  console.log(`\nRuntime safety summary: ${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
