const crypto = require("node:crypto");
const {
  SLACK_TEST_CONFIRMATION,
  normalizedSlackChannel,
  readSlackAlertConfig,
  sendSlackAlert
} = require("./scanner-alerts");

const MAX_BODY_BYTES = 2_000;

async function handleScannerAlertTest(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
    return;
  }

  const secret = String(process.env.SCANNER_ALERT_TEST_SECRET || "").trim();
  if (secret.length < 32) {
    sendJson(res, 503, { ok: false, error: "SCANNER_ALERT_TEST_NOT_CONFIGURED" });
    return;
  }
  if (!safeEqual(bearerToken(req), secret)) {
    sendJson(res, 401, { ok: false, error: "UNAUTHORIZED" });
    return;
  }

  try {
    const input = await readJsonBody(req);
    if (input.confirmation !== SLACK_TEST_CONFIRMATION) {
      sendJson(res, 400, { ok: false, error: "CONFIRMATION_REQUIRED" });
      return;
    }

    const config = readSlackAlertConfig(process.env, { requireBackup: true });
    const expectedChannel = normalizedSlackChannel(input.expectedChannel);
    if (!expectedChannel || expectedChannel !== config.channel) {
      sendJson(res, 409, { ok: false, error: "SLACK_CHANNEL_MISMATCH" });
      return;
    }

    const report = {
      generatedAt: new Date().toISOString(),
      windowMinutes: 5,
      severity: "healthy",
      alerts: []
    };
    await sendSlackAlert(config, report, { test: true });
    sendJson(res, 200, {
      ok: true,
      delivered: true,
      channel: config.channel,
      primaryConfigured: true,
      backupConfigured: true,
      ackMinutes: config.ackMinutes,
      generatedAt: report.generatedAt
    });
  } catch (error) {
    const statusCode = error?.code === "BODY_TOO_LARGE" || error instanceof SyntaxError ? 400 : 502;
    const diagnosticCode = safeAlertFailureCode(error);
    console.warn("RoleSift Slack alert test failed", JSON.stringify({ diagnosticCode }));
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 400 ? "INVALID_REQUEST" : "SLACK_ALERT_DELIVERY_FAILED",
      diagnosticCode
    });
  }
}

function safeAlertFailureCode(error) {
  const code = String(error?.code || "").trim().toUpperCase();
  if (/^SLACK_WEBHOOK_HTTP_\d{1,3}$/.test(code)) return code;
  const message = String(error?.message || "");
  if (message.includes("SCANNER_ALERT_SLACK_WEBHOOK_URL")) return "SLACK_WEBHOOK_CONFIG_INVALID";
  if (message.includes("SCANNER_ALERT_SLACK_CHANNEL")) return "SLACK_CHANNEL_CONFIG_INVALID";
  if (/primary responder/i.test(message)) return "SLACK_PRIMARY_CONFIG_INVALID";
  if (/backup responder/i.test(message)) return "SLACK_BACKUP_CONFIG_INVALID";
  if (/must be distinct/i.test(message)) return "SLACK_RESPONDERS_NOT_DISTINCT";
  return "SLACK_ALERT_UNKNOWN_FAILURE";
}

function bearerToken(req) {
  const match = String(req?.headers?.authorization || "").match(/^Bearer\s+([^\s]+)$/i);
  return match?.[1] || "";
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("Request body too large.");
      error.code = "BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode);
  res.end(JSON.stringify(body));
}

module.exports = {
  handleScannerAlertTest,
  safeAlertFailureCode,
  safeEqual
};
