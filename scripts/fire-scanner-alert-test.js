#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { SLACK_TEST_CONFIRMATION, normalizedSlackChannel } = require("../api/scanner-alerts");

main().catch((error) => {
  console.error(error?.message || "Scanner alert test request failed.");
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const endpoint = normalizedEndpoint(args.endpoint);
  const channel = normalizedSlackChannel(args.expectedSlackChannel);
  const secret = readSecret(args.secretFile);
  if (!endpoint || endpoint.origin !== "https://rolesift.com" || endpoint.pathname !== "/api/admin/scanner-alert-test") {
    throw new Error("Refusing alert test: endpoint must be the exact production RoleSift alert-test route.");
  }
  if (!channel) throw new Error("Refusing alert test without --expected-slack-channel.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      confirmation: SLACK_TEST_CONFIRMATION,
      expectedChannel: channel
    })
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.delivered !== true) {
    throw new Error(`Production Slack alert test failed with HTTP ${response.status} (${String(body?.error || "UNKNOWN_ERROR")}; ${String(body?.diagnosticCode || "NO_DIAGNOSTIC")}).`);
  }
  console.log(JSON.stringify({
    ok: true,
    delivered: true,
    channel: body.channel,
    primaryConfigured: body.primaryConfigured === true,
    backupConfigured: body.backupConfigured === true,
    ackMinutes: Number(body.ackMinutes || 0),
    generatedAt: body.generatedAt
  }, null, 2));
}

function readSecret(filename) {
  const target = path.resolve(String(filename || ""));
  if (!target.startsWith("/private/tmp/")) throw new Error("Alert-test secret file must be under /private/tmp.");
  const stat = fs.statSync(target);
  if ((stat.mode & 0o077) !== 0) throw new Error("Alert-test secret file permissions must be 0600.");
  const value = fs.readFileSync(target, "utf8").trim();
  if (value.length < 32) throw new Error("Alert-test secret is missing or too short.");
  return value;
}

function normalizedEndpoint(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash ? url : null;
  } catch {
    return null;
  }
}

function parseArgs(values) {
  const args = {};
  for (let index = 0; index < values.length; index += 1) {
    const item = values[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    args[key] = values[index + 1];
    index += 1;
  }
  return args;
}
