const SLACK_TEST_CONFIRMATION = "rolesift-production-slack-test";
const SLACK_WEBHOOK_HOSTS = new Set(["hooks.slack.com", "hooks.slack-gov.com"]);

function readSlackAlertConfig(env = process.env, options = {}) {
  const webhookUrl = normalizedSlackWebhookUrl(env.SCANNER_ALERT_SLACK_WEBHOOK_URL);
  if (!webhookUrl) {
    throw new Error("Slack alert delivery requires a valid secret SCANNER_ALERT_SLACK_WEBHOOK_URL.");
  }
  const channel = normalizedSlackChannel(env.SCANNER_ALERT_SLACK_CHANNEL);
  if (!channel) {
    throw new Error("Slack alert delivery requires SCANNER_ALERT_SLACK_CHANNEL in #channel-name form.");
  }
  const primaryMention = normalizedSlackMention(env.SCANNER_ALERT_SLACK_PRIMARY_MENTION);
  if (!primaryMention) {
    throw new Error("Slack alert delivery requires a valid primary responder mention.");
  }
  const backupMention = normalizedSlackMention(env.SCANNER_ALERT_SLACK_BACKUP_MENTION);
  if (options.requireBackup && !backupMention) {
    throw new Error("Slack alert delivery requires a distinct backup responder mention before production testing.");
  }
  if (backupMention && backupMention === primaryMention) {
    throw new Error("Slack primary and backup responders must be distinct.");
  }
  return {
    webhookUrl,
    channel,
    primaryMention,
    backupMention,
    ackMinutes: boundedInteger(env.SCANNER_ALERT_ACK_MINUTES, 1, 60, 5)
  };
}

async function sendSlackAlert(config, report, options = {}, fetchImpl = fetch) {
  const response = await fetchImpl(config.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: formatSlackAlert(config, report, options) })
  });
  if (!response?.ok) {
    const error = new Error(`Slack alert delivery failed with HTTP ${Number(response?.status || 0)}.`);
    error.code = `SLACK_WEBHOOK_HTTP_${Number(response?.status || 0)}`;
    throw error;
  }
}

function formatSlackAlert(config, report, options = {}) {
  const test = options.test === true;
  const severity = test ? "TEST" : String(report?.severity || "unknown").toUpperCase();
  const title = test ? ":test_tube: *RoleSift production scanner alert test*" : `:rotating_light: *RoleSift scanner alert — ${severity}*`;
  const alerts = Array.isArray(report?.alerts) ? report.alerts : [];
  const alertSummary = alerts.length
    ? alerts.slice(0, 8).map((item) =>
      `• ${String(item.severity || "unknown").toUpperCase()} ${safeSlackText(item.code)} — ${safeSlackText(item.subject)} (${Math.max(0, Number(item.count || 0))})`
    ).join("\n")
    : "• Test delivery only; no live scanner health condition was raised.";
  return [
    title,
    `*Status:* ${severity}`,
    `*Generated:* ${safeSlackText(report?.generatedAt || new Date().toISOString())}`,
    `*Health window:* ${boundedInteger(report?.windowMinutes, 5, 24 * 60, 60)} minutes`,
    `*Primary:* ${config.primaryMention}`,
    `*Backup:* ${config.backupMention || "not configured"}`,
    alertSummary,
    `${config.primaryMention} please reply \`ACK\` within ${config.ackMinutes} minutes. If unacknowledged, escalate to ${config.backupMention || "the configured backup"}.`
  ].join("\n");
}

function normalizedSlackWebhookUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "https:" || !SLACK_WEBHOOK_HOSTS.has(url.hostname.toLowerCase())) return "";
    if (!/^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(url.pathname)) return "";
    if (url.username || url.password || url.search || url.hash) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function normalizedSlackChannel(value) {
  const clean = String(value || "").trim().toLowerCase();
  return /^#[a-z0-9][a-z0-9_-]{0,79}$/.test(clean) ? clean : "";
}

function normalizedSlackMention(value) {
  const clean = String(value || "").trim().toUpperCase();
  return /^<@[UW][A-Z0-9]{8,20}>$/.test(clean) ? clean : "";
}

function safeSlackText(value) {
  return String(value || "unknown").replace(/[<>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 255) || "unknown";
}

function boundedInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, Math.round(number))) : fallback;
}

module.exports = {
  SLACK_TEST_CONFIRMATION,
  formatSlackAlert,
  normalizedSlackChannel,
  normalizedSlackMention,
  normalizedSlackWebhookUrl,
  readSlackAlertConfig,
  sendSlackAlert
};
