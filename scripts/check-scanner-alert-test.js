#!/usr/bin/env node

const assert = require("node:assert/strict");
const { handleScannerAlertTest, safeEqual } = require("../api/scanner-alert-test");
const { SLACK_TEST_CONFIRMATION } = require("../api/scanner-alerts");

const SECRET = "scanner-alert-test-secret-0123456789abcdef";
const CONFIG = {
  SCANNER_ALERT_TEST_SECRET: SECRET,
  SCANNER_ALERT_SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T000/B000/secret",
  SCANNER_ALERT_SLACK_CHANNEL: "#rolesift-prod-alerts",
  SCANNER_ALERT_SLACK_PRIMARY_MENTION: "<@UPRIMARY1>",
  SCANNER_ALERT_SLACK_BACKUP_MENTION: "<@UBACKUP01>",
  SCANNER_ALERT_ACK_MINUTES: "5"
};

main().catch((error) => {
  console.error(error?.stack || error?.message || error);
  process.exitCode = 1;
});

async function main() {
  assert.equal(safeEqual(SECRET, SECRET), true);
  assert.equal(safeEqual(SECRET, `${SECRET}x`), false);

  await withEnv({}, async () => {
    const response = await invoke({ method: "POST" });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.error, "SCANNER_ALERT_TEST_NOT_CONFIGURED");
  });

  await withEnv(CONFIG, async () => {
    const wrongMethod = await invoke({ method: "GET" });
    assert.equal(wrongMethod.statusCode, 405);

    const unauthorized = await invoke({ method: "POST", authorization: "Bearer wrong" });
    assert.equal(unauthorized.statusCode, 401);

    const wrongChannel = await invoke({
      method: "POST",
      authorization: `Bearer ${SECRET}`,
      body: { confirmation: SLACK_TEST_CONFIRMATION, expectedChannel: "#wrong-channel" }
    });
    assert.equal(wrongChannel.statusCode, 409);
    assert.equal(wrongChannel.body.error, "SLACK_CHANNEL_MISMATCH");

    const originalFetch = global.fetch;
    let deliveryCount = 0;
    global.fetch = async (url, options) => {
      deliveryCount += 1;
      assert.match(String(url), /^https:\/\/hooks\.slack\.com\/services\//);
      const payload = JSON.parse(options.body);
      assert.match(payload.text, /RoleSift production scanner alert test/);
      assert.match(payload.text, /<@UPRIMARY1>/);
      assert.match(payload.text, /<@UBACKUP01>/);
      assert.ok(!payload.text.includes("secret"));
      return { ok: true, status: 200 };
    };
    try {
      const delivered = await invoke({
        method: "POST",
        authorization: `Bearer ${SECRET}`,
        body: { confirmation: SLACK_TEST_CONFIRMATION, expectedChannel: "#rolesift-prod-alerts" }
      });
      assert.equal(delivered.statusCode, 200);
      assert.equal(delivered.body.delivered, true);
      assert.equal(delivered.body.primaryConfigured, true);
      assert.equal(delivered.body.backupConfigured, true);
      assert.equal(deliveryCount, 1);
    } finally {
      global.fetch = originalFetch;
    }
  });

  console.log("Scanner Slack alert-test route checks passed.");
}

async function invoke(options = {}) {
  const req = {
    method: options.method || "POST",
    headers: { authorization: options.authorization || "" },
    body: options.body || {}
  };
  const state = { statusCode: 0, headers: {}, text: "" };
  const res = {
    setHeader(name, value) {
      state.headers[String(name).toLowerCase()] = value;
    },
    writeHead(statusCode) {
      state.statusCode = statusCode;
    },
    end(text = "") {
      state.text = String(text);
    }
  };
  await handleScannerAlertTest(req, res);
  return {
    statusCode: state.statusCode,
    headers: state.headers,
    body: state.text ? JSON.parse(state.text) : null
  };
}

async function withEnv(values, callback) {
  const keys = Object.keys(CONFIG);
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  keys.forEach((key) => delete process.env[key]);
  Object.entries(values).forEach(([key, value]) => {
    process.env[key] = value;
  });
  try {
    await callback();
  } finally {
    keys.forEach((key) => {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    });
  }
}
