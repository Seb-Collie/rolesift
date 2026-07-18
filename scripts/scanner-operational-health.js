#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const {
  SLACK_TEST_CONFIRMATION,
  formatSlackAlert,
  normalizedSlackChannel,
  normalizedSlackWebhookUrl,
  readSlackAlertConfig,
  sendSlackAlert
} = require("../api/scanner-alerts");

const PAGE_SIZE = 1_000;
const MAX_ROWS_PER_TABLE = 10_000;
const PRE_BACKEND_STAGES = new Set(["permission", "injection", "extraction", "runtime_message", "validation"]);
const RESERVATION_TYPES = new Set(["scan_credit_debit", "private_beta_scan_reservation"]);
const TERMINAL_TYPES = new Set(["scan_completed", "scan_credit_refund", "private_beta_scan_refund"]);
const SEVERITY_RANK = { healthy: 0, warning: 1, high: 2, critical: 3 };

if (require.main === module) {
  main().catch((error) => {
    console.error(error?.message || error);
    process.exitCode = 2;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selfTest) {
    await runSelfTest();
    return;
  }
  if (!args.live) {
    throw new Error("Refusing to query operational data without --live. Use --self-test for local regression coverage.");
  }

  loadEnv(args.envFile);
  const expectedHost = String(args.expectedSupabaseHost || "").trim().toLowerCase();
  if (!expectedHost) {
    throw new Error("Live operational health requires --expected-supabase-host to prevent querying the wrong environment.");
  }
  const report = await queryLiveOperationalHealth({
    expectedSupabaseHost: expectedHost,
    windowMinutes: args.windowMinutes,
    staleMinutes: args.staleMinutes,
    ledgerLookbackHours: args.ledgerLookbackHours
  });

  console.log(JSON.stringify(report, null, 2));

  if (args.testSlackAlert) {
    if (args.confirmTestAlert !== SLACK_TEST_CONFIRMATION) {
      throw new Error(`Refusing Slack test alert. Pass --confirm-test-alert ${SLACK_TEST_CONFIRMATION}.`);
    }
    const slackConfig = readSlackAlertConfig(process.env, { requireBackup: true });
    const expectedChannel = normalizedSlackChannel(args.expectedSlackChannel);
    if (!expectedChannel) {
      throw new Error("Slack test alert requires --expected-slack-channel to prevent posting to an unverified destination.");
    }
    if (slackConfig.channel !== expectedChannel) {
      throw new Error(`Refusing Slack test alert: configured channel does not match ${expectedChannel}.`);
    }
    await sendSlackAlert(slackConfig, report, { test: true });
    console.log(`Slack test alert delivered to configured channel ${slackConfig.channel}.`);
  } else if (args.sendSlack && report.severity !== "healthy") {
    const slackConfig = readSlackAlertConfig(process.env, { requireBackup: true });
    await sendSlackAlert(slackConfig, report);
    console.log(`Slack scanner alert delivered to configured channel ${slackConfig.channel}.`);
  }

  if (report.severity === "warning" && args.allowWarnings) return;
  if (report.severity !== "healthy") process.exitCode = report.severity === "warning" ? 1 : 2;
}

async function queryLiveOperationalHealth(options = {}) {
  const env = options.env || process.env;
  const supabaseUrl = normalizedSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL);
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Live operational health requires NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
  }

  const actualHost = new URL(supabaseUrl).hostname;
  const expectedHost = String(options.expectedSupabaseHost || "").trim().toLowerCase();
  if (!expectedHost || actualHost !== expectedHost) {
    throw new Error(`Refusing operational query: configured Supabase host ${actualHost} does not match explicitly expected host ${expectedHost || "missing"}.`);
  }

  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const windowMinutes = boundedInteger(options.windowMinutes, 5, 24 * 60, 60);
  const staleMinutes = boundedInteger(options.staleMinutes, 2, 120, 5);
  const ledgerLookbackHours = boundedInteger(options.ledgerLookbackHours, 1, 31 * 24, 24 * 7);
  const windowSince = new Date(now.getTime() - windowMinutes * 60_000).toISOString();
  const ledgerSince = new Date(now.getTime() - ledgerLookbackHours * 60 * 60_000).toISOString();
  const context = { supabaseUrl, serviceRoleKey };

  const [scanEvents, operationalErrors, creditEvents, scanResults] = await Promise.all([
    fetchAll(context, "scan_events", "event_type,provider,source_domain,error_code,metadata,created_at", windowSince),
    fetchAll(context, "operational_error_events", "source,event_type,severity,error_code,error_category,created_at", windowSince),
    fetchAll(context, "scan_credit_events", "id,event_type,related_event_id,scan_result_id,created_at", ledgerSince),
    fetchAll(context, "scan_results", "id,created_at", ledgerSince)
  ]);

  return {
    supabaseHost: actualHost,
    ...buildOperationalHealthReport({
      now,
      windowMinutes,
      staleMinutes,
      ledgerLookbackHours,
      scanEvents: scanEvents.rows,
      operationalErrors: operationalErrors.rows,
      creditEvents: creditEvents.rows,
      scanResults: scanResults.rows,
      truncatedTables: [scanEvents, operationalErrors, creditEvents, scanResults]
        .filter((result) => result.truncated)
        .map((result) => result.table)
    })
  };
}

async function fetchAll(context, table, select, createdAtGte) {
  const rows = [];
  for (let offset = 0; offset < MAX_ROWS_PER_TABLE; offset += PAGE_SIZE) {
    const url = new URL(`${context.supabaseUrl}/rest/v1/${table}`);
    url.searchParams.set("select", select);
    url.searchParams.set("created_at", `gte.${createdAtGte}`);
    url.searchParams.set("order", "created_at.asc");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(offset));
    const response = await fetch(url, {
      headers: {
        apikey: context.serviceRoleKey,
        Authorization: `Bearer ${context.serviceRoleKey}`,
        Accept: "application/json"
      }
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(body)) {
      throw new Error(`Operational health query failed for ${table} with HTTP ${response.status}.`);
    }
    rows.push(...body);
    if (body.length < PAGE_SIZE) return { table, rows, truncated: false };
  }
  return { table, rows, truncated: true };
}

function buildOperationalHealthReport(input = {}) {
  const now = input.now instanceof Date ? input.now : new Date(input.now || Date.now());
  const staleMinutes = boundedInteger(input.staleMinutes, 2, 120, 5);
  const scanEvents = array(input.scanEvents);
  const operationalErrors = array(input.operationalErrors);
  const creditEvents = array(input.creditEvents);
  const scanResults = array(input.scanResults);
  const alerts = [];

  const providers = new Map();
  for (const event of scanEvents) {
    const domain = safeDomain(event.source_domain) || "unknown";
    const current = providers.get(domain) || {
      sourceDomain: domain,
      started: 0,
      failed: 0,
      backendFailures: 0,
      preBackendFailures: 0
    };
    if (event.event_type === "scan_started") current.started += 1;
    if (event.event_type === "scan_failed") {
      current.failed += 1;
      if (PRE_BACKEND_STAGES.has(String(event.metadata?.failedStage || ""))) {
        current.preBackendFailures += 1;
      } else {
        current.backendFailures += 1;
      }
    }
    providers.set(domain, current);
  }

  const providerMetrics = [...providers.values()]
    .map((metric) => ({
      ...metric,
      failurePercent: metric.started ? roundOne(100 * metric.backendFailures / metric.started) : null
    }))
    .sort((left, right) => right.failed - left.failed || left.sourceDomain.localeCompare(right.sourceDomain));

  for (const metric of providerMetrics) {
    if (metric.started >= 5 && metric.backendFailures >= 3 && metric.failurePercent >= 30) {
      alerts.push(alert("high", "PROVIDER_FAILURE_RATE", metric.sourceDomain, metric.backendFailures));
    } else if (metric.started >= 10 && metric.failurePercent >= 15) {
      alerts.push(alert("warning", "PROVIDER_FAILURE_RATE", metric.sourceDomain, metric.failed));
    }
    if (metric.preBackendFailures >= 3) {
      alerts.push(alert("high", "PROVIDER_PRE_BACKEND_FAILURE_BURST", metric.sourceDomain, metric.preBackendFailures));
    }
  }

  const modelFailures = scanEvents.filter((event) =>
    event.event_type === "scan_failed" &&
    (String(event.provider || "").toLowerCase() === "openai" || /^OPENAI_/i.test(String(event.error_code || "")))
  );
  if (modelFailures.length >= 3) alerts.push(alert("high", "MODEL_FAILURE_BURST", "openai", modelFailures.length));

  const terminalReservationIds = new Set(
    creditEvents
      .filter((event) => TERMINAL_TYPES.has(String(event.event_type || "")) && event.related_event_id)
      .map((event) => String(event.related_event_id))
  );
  const staleBefore = now.getTime() - staleMinutes * 60_000;
  const staleReservations = creditEvents.filter((event) =>
    RESERVATION_TYPES.has(String(event.event_type || "")) &&
    Date.parse(event.created_at || "") < staleBefore &&
    !terminalReservationIds.has(String(event.id || ""))
  ).length;
  if (staleReservations) alerts.push(alert("critical", "STALE_UNSETTLED_RESERVATION", "ledger", staleReservations));

  const resultIds = new Set(scanResults.map((result) => String(result.id || "")).filter(Boolean));
  const completedWithoutResult = creditEvents.filter((event) =>
    event.event_type === "scan_completed" &&
    (!event.scan_result_id || !resultIds.has(String(event.scan_result_id)))
  ).length;
  if (completedWithoutResult) alerts.push(alert("critical", "COMPLETED_WITHOUT_RESULT", "ledger", completedWithoutResult));

  const creditOperationalErrors = operationalErrors.filter((event) => {
    if (!["error", "critical"].includes(String(event.severity || "").toLowerCase())) return false;
    return /credit|refund|reservation|settle|reconcil/i.test([
      event.source,
      event.event_type,
      event.error_code,
      event.error_category
    ].filter(Boolean).join(" "));
  }).length;
  if (creditOperationalErrors) alerts.push(alert("critical", "CREDIT_OPERATIONAL_ERROR", "operations", creditOperationalErrors));

  const truncatedTables = array(input.truncatedTables).map(String).filter(Boolean).sort();
  if (truncatedTables.length) alerts.push(alert("warning", "QUERY_TRUNCATED", truncatedTables.join(","), truncatedTables.length));

  const severity = alerts.reduce((highest, item) =>
    SEVERITY_RANK[item.severity] > SEVERITY_RANK[highest] ? item.severity : highest, "healthy");

  return {
    generatedAt: now.toISOString(),
    windowMinutes: boundedInteger(input.windowMinutes, 5, 24 * 60, 60),
    staleMinutes,
    ledgerLookbackHours: boundedInteger(input.ledgerLookbackHours, 1, 31 * 24, 24 * 7),
    severity,
    counts: {
      scanEvents: scanEvents.length,
      operationalErrors: operationalErrors.length,
      creditEvents: creditEvents.length,
      scanResults: scanResults.length,
      modelFailures: modelFailures.length,
      staleReservations,
      completedWithoutResult,
      creditOperationalErrors
    },
    providers: providerMetrics,
    truncatedTables,
    alerts
  };
}

async function runSelfTest() {
  const now = new Date("2026-07-18T15:00:00.000Z");
  const timestamp = (minutesAgo) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const starts = (domain, count) => Array.from({ length: count }, () => ({
    event_type: "scan_started",
    source_domain: domain,
    created_at: timestamp(2)
  }));
  const failures = (domain, count, errorCode = "LOW_CONFIDENCE_EXTRACTION", stage = "extraction") => Array.from({ length: count }, () => ({
    event_type: "scan_failed",
    source_domain: domain,
    error_code: errorCode,
    metadata: { failedStage: stage },
    created_at: timestamp(1)
  }));

  const healthy = buildOperationalHealthReport({
    now,
    scanEvents: starts("jobs.example.com", 10),
    creditEvents: [
      { id: "reservation-1", event_type: "scan_credit_debit", created_at: timestamp(10) },
      { event_type: "scan_completed", related_event_id: "reservation-1", scan_result_id: "result-1", created_at: timestamp(9) }
    ],
    scanResults: [{ id: "result-1", created_at: timestamp(9) }]
  });
  assert.equal(healthy.severity, "healthy");
  assert.equal(healthy.counts.staleReservations, 0);
  assert.equal(healthy.counts.completedWithoutResult, 0);

  const providerBurst = buildOperationalHealthReport({
    now,
    scanEvents: [
      ...starts("jobs.example.com", 5),
      ...failures("jobs.example.com", 3, "CREDIT_RESERVATION_UNAVAILABLE", "credits"),
      ...failures("jobs.example.com", 1)
    ]
  });
  assert.equal(providerBurst.severity, "high");
  assert.ok(providerBurst.alerts.some((item) => item.code === "PROVIDER_FAILURE_RATE"));
  assert.equal(providerBurst.providers[0].failed, 4);
  assert.equal(providerBurst.providers[0].backendFailures, 3);
  assert.equal(providerBurst.providers[0].preBackendFailures, 1);
  assert.equal(providerBurst.providers[0].failurePercent, 60);
  assert.ok(!providerBurst.alerts.some((item) => item.code === "PROVIDER_PRE_BACKEND_FAILURE_BURST"));

  const modelBurst = buildOperationalHealthReport({
    now,
    scanEvents: failures("jobs.example.com", 3, "OPENAI_TIMEOUT", "model").map((event) => ({ ...event, provider: "openai" }))
  });
  assert.equal(modelBurst.severity, "high");
  assert.ok(modelBurst.alerts.some((item) => item.code === "MODEL_FAILURE_BURST"));

  const ledgerFailure = buildOperationalHealthReport({
    now,
    creditEvents: [
      { id: "reservation-2", event_type: "scan_credit_debit", created_at: timestamp(20) },
      { event_type: "scan_completed", related_event_id: "reservation-3", scan_result_id: "missing-result", created_at: timestamp(3) }
    ],
    operationalErrors: [{
      source: "analyze-job",
      event_type: "scan_refund_failed",
      severity: "critical",
      error_code: "SCAN_REFUND_TIMEOUT",
      created_at: timestamp(1)
    }]
  });
  assert.equal(ledgerFailure.severity, "critical");
  assert.equal(ledgerFailure.counts.staleReservations, 1);
  assert.equal(ledgerFailure.counts.completedWithoutResult, 1);
  assert.equal(ledgerFailure.counts.creditOperationalErrors, 1);

  const slackConfig = readSlackAlertConfig({
    SCANNER_ALERT_SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T000/B000/secret",
    SCANNER_ALERT_SLACK_CHANNEL: "#rolesift-prod-alerts",
    SCANNER_ALERT_SLACK_PRIMARY_MENTION: "<@UPRIMARY1>",
    SCANNER_ALERT_SLACK_BACKUP_MENTION: "<@UBACKUP01>",
    SCANNER_ALERT_ACK_MINUTES: "5"
  }, { requireBackup: true });
  assert.equal(slackConfig.channel, "#rolesift-prod-alerts");
  assert.equal(slackConfig.ackMinutes, 5);
  assert.throws(() => readSlackAlertConfig({
    SCANNER_ALERT_SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T000/B000/secret",
    SCANNER_ALERT_SLACK_CHANNEL: "#rolesift-prod-alerts",
    SCANNER_ALERT_SLACK_PRIMARY_MENTION: "<@UPRIMARY1>"
  }, { requireBackup: true }), /backup responder/i);
  assert.throws(() => readSlackAlertConfig({
    SCANNER_ALERT_SLACK_WEBHOOK_URL: "https://example.com/webhook",
    SCANNER_ALERT_SLACK_CHANNEL: "#rolesift-prod-alerts",
    SCANNER_ALERT_SLACK_PRIMARY_MENTION: "<@UPRIMARY1>",
    SCANNER_ALERT_SLACK_BACKUP_MENTION: "<@UBACKUP01>"
  }, { requireBackup: true }), /SCANNER_ALERT_SLACK_WEBHOOK_URL/i);

  const slackText = formatSlackAlert(slackConfig, ledgerFailure, { test: true });
  assert.match(slackText, /RoleSift production scanner alert test/);
  assert.match(slackText, /<@UPRIMARY1>/);
  assert.match(slackText, /<@UBACKUP01>/);
  assert.ok(!slackText.includes("secret"));

  let postedBody = null;
  await sendSlackAlert(slackConfig, ledgerFailure, { test: true }, async (_url, options) => {
    postedBody = JSON.parse(options.body);
    return { ok: true, status: 200 };
  });
  assert.equal(typeof postedBody?.text, "string");
  assert.match(postedBody.text, /ACK.*within 5 minutes/);

  console.log("Scanner operational health self-test passed.");
}

function alert(severity, code, subject, count) {
  return { severity, code, subject: String(subject || "unknown").slice(0, 255), count: Math.max(0, Number(count || 0)) };
}

function normalizedSupabaseUrl(value) {
  const clean = String(value || "").trim().replace(/\/$/, "");
  try {
    const url = new URL(clean);
    return url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

function loadEnv(envFile) {
  const target = path.resolve(process.cwd(), envFile || ".env.local");
  require("dotenv").config({ path: target });
}

function parseArgs(values) {
  const args = {};
  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (item === "--live") args.live = true;
    else if (item === "--self-test") args.selfTest = true;
    else if (item === "--allow-warnings") args.allowWarnings = true;
    else if (item === "--send-slack") args.sendSlack = true;
    else if (item === "--test-slack-alert") args.testSlackAlert = true;
    else if (item.startsWith("--")) {
      const key = item.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      args[key] = values[index + 1];
      index += 1;
    }
  }
  return args;
}

function boundedInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, Math.round(number))) : fallback;
}

function safeDomain(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 255);
}

function roundOne(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}

function array(value) {
  return Array.isArray(value) ? value : [];
}

module.exports = {
  buildOperationalHealthReport,
  formatSlackAlert,
  normalizedSlackWebhookUrl,
  queryLiveOperationalHealth,
  readSlackAlertConfig,
  sendSlackAlert
};
