#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { Readable } = require("node:stream");
const {
  PRIVACY_NOTICE_VERSION,
  CV_PROCESSING_CONFIRMATION_TYPE,
  CV_PROCESSING_CONFIRMATION_TEXT
} = require("../api/privacy-contract");

const root = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(`Profile extraction entitlement checks failed: ${error.message || error}`);
  process.exitCode = 1;
});

async function main() {
  await testUnentitledUserIsBlockedBeforeAi();
  await testEntitledUserCanExtractProfile();
  console.log("Profile extraction entitlement checks passed.");
}

async function testUnentitledUserIsBlockedBeforeAi() {
  const harness = loadHandler({ entitled: false });
  try {
    const response = await invokeHandler(harness.handleExtractProfile, validRequestBody());
    assert.equal(response.status, 403);
    assert.equal(response.json.error, "INVITE_ACCESS_REQUIRED");
    assert.equal(harness.entitlementCalls.length, 1);
    assert.equal(harness.aiCalls.length, 0, "AI extraction must not run before entitlement succeeds");
    assert.equal(harness.consentCalls.length, 0, "blocked input must not be processed or recorded");
    console.log("PASS authenticated user without invite entitlement is blocked before AI");
  } finally {
    harness.restore();
  }
}

async function testEntitledUserCanExtractProfile() {
  const harness = loadHandler({ entitled: true });
  try {
    const response = await invokeHandler(harness.handleExtractProfile, validRequestBody());
    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
    assert.equal(response.json.extraction_engine, "openai");
    assert.equal(harness.entitlementCalls.length, 1);
    assert.equal(harness.entitlementCalls[0][0].id, harness.user.id);
    assert.equal(harness.entitlementCalls[0][1], harness.user.accessToken);
    assert.equal(harness.aiCalls.length, 1);
    assert.equal(harness.consentCalls.length, 1);
    assert.deepEqual(harness.consentCalls[0][1], {
      consentType: CV_PROCESSING_CONFIRMATION_TYPE,
      consentVersion: PRIVACY_NOTICE_VERSION,
      consentText: CV_PROCESSING_CONFIRMATION_TEXT,
      source: "profile_extraction"
    }, "the server must record its canonical disclosure, not client-supplied evidence");
    console.log("PASS invited user retains the existing profile extraction flow");
  } finally {
    harness.restore();
  }
}

function loadHandler(options = {}) {
  const extractProfilePath = require.resolve(path.join(root, "api", "extract-profile.js"));
  const scanAccessPath = require.resolve(path.join(root, "api", "scan-access.js"));
  const rateLimitPath = require.resolve(path.join(root, "api", "rate-limit.js"));
  const supabaseDbPath = require.resolve(path.join(root, "api", "supabase-db.js"));
  const profileAiPath = require.resolve(path.join(root, "api", "profile-extraction-ai.js"));
  const originals = new Map([
    [extractProfilePath, require.cache[extractProfilePath]],
    [scanAccessPath, require.cache[scanAccessPath]],
    [rateLimitPath, require.cache[rateLimitPath]],
    [supabaseDbPath, require.cache[supabaseDbPath]],
    [profileAiPath, require.cache[profileAiPath]]
  ]);
  const entitlementCalls = [];
  const aiCalls = [];
  const consentCalls = [];
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "student@example.test",
    accessToken: "test-access-token"
  };

  delete require.cache[extractProfilePath];
  require.cache[scanAccessPath] = mockModule(scanAccessPath, {
    getAuthenticatedUser: async () => user,
    requireAccountEntitlement: async (...args) => {
      entitlementCalls.push(args);
      if (options.entitled) return { privateBetaBlocked: false };
      const error = new Error("Access is currently invite-only. Enter a valid access code.");
      error.statusCode = 403;
      error.code = "INVITE_ACCESS_REQUIRED";
      throw error;
    }
  });
  require.cache[rateLimitPath] = mockModule(rateLimitPath, {
    enforceRateLimit: async () => true
  });
  require.cache[supabaseDbPath] = mockModule(supabaseDbPath, {
    recordConsent: async (...args) => {
      consentCalls.push(args);
      return { id: "consent-test" };
    }
  });
  require.cache[profileAiPath] = mockModule(profileAiPath, {
    shouldUseProfileAI: () => true,
    profileAIAvailable: () => true,
    extractJobFitProfileWithAI: async (...args) => {
      aiCalls.push(args);
      return {
        profile: {
          education: [{ institution: "Example University", qualification: "BSc Computer Science" }],
          skills: ["JavaScript"],
          experience: []
        },
        warnings: [],
        quality: { completenessScore: 80, fieldsPopulatedCount: 2, arraysPopulatedCount: 2 },
        engine: "openai",
        diagnostics: { modelResponseParseSuccess: true }
      };
    }
  });

  const { handleExtractProfile } = require(extractProfilePath);
  return {
    handleExtractProfile,
    entitlementCalls,
    aiCalls,
    consentCalls,
    user,
    restore() {
      for (const [modulePath, original] of originals) {
        if (original) require.cache[modulePath] = original;
        else delete require.cache[modulePath];
      }
    }
  };
}

function mockModule(filename, exports) {
  return { id: filename, filename, loaded: true, exports };
}

async function invokeHandler(handler, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = "POST";
  req.url = "/api/extract-profile";
  req.headers = {
    authorization: "Bearer test-access-token",
    "content-type": "application/json",
    origin: "https://rolesift.example"
  };

  return new Promise((resolve, reject) => {
    const response = { status: 0, headers: {}, body: "" };
    const res = {
      setHeader(name, value) {
        response.headers[String(name).toLowerCase()] = value;
      },
      writeHead(status, headers = {}) {
        response.status = status;
        Object.assign(response.headers, headers);
      },
      end(value = "") {
        response.body = String(value || "");
        try {
          response.json = response.body ? JSON.parse(response.body) : null;
          resolve(response);
        } catch (error) {
          reject(error);
        }
      }
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

function validRequestBody() {
  return {
    processing_consent: true,
    consent_version: "attacker-controlled-version",
    consent_text: "attacker-controlled-text",
    cv_text: [
      "Computer Science student at Example University graduating in 2027.",
      "Built JavaScript and Node.js applications in team projects.",
      "Seeking graduate software engineering roles."
    ].join(" ")
  };
}
