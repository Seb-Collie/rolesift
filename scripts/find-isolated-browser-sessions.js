#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const extensionId = String(process.argv[2] || "").trim();
const expectedIssuerHost = String(process.argv[3] || "").trim().toLowerCase();
const roots = process.argv.slice(4).filter(Boolean);

if (!/^[a-p]{32}$/.test(extensionId) || !expectedIssuerHost || !roots.length) {
  console.error("Usage: find-isolated-browser-sessions <extension-id> <issuer-host> <root> [root...]");
  process.exit(1);
}

const candidates = [];
for (const root of roots) walk(root, 0);

const unique = new Map();
for (const candidate of candidates) {
  const key = `${candidate.profilePath}\n${candidate.userId}\n${candidate.expiresAt}`;
  if (!unique.has(key)) unique.set(key, candidate);
}

console.log(JSON.stringify([...unique.values()].sort((a, b) => b.expiresAt - a.expiresAt), null, 2));

function walk(target, depth) {
  if (depth > 8) return;
  let entries = [];
  try {
    entries = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === extensionId && path.basename(path.dirname(fullPath)) === "Local Extension Settings") {
        inspectExtensionStore(fullPath);
      } else {
        walk(fullPath, depth + 1);
      }
    }
  }
}

function inspectExtensionStore(storePath) {
  let files = [];
  try {
    files = fs.readdirSync(storePath).filter((name) => /\.(?:log|ldb)$/i.test(name));
  } catch {
    return;
  }
  for (const name of files) {
    let text = "";
    try {
      text = fs.readFileSync(path.join(storePath, name)).toString("latin1");
    } catch {
      continue;
    }
    const hasRefreshState = /refresh_token/i.test(text);
    const tokens = text.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g) || [];
    for (const token of tokens) {
      const claims = decodeClaims(token);
      const issuerHost = safeHost(claims.iss);
      if (issuerHost !== expectedIssuerHost || !claims.sub) continue;
      candidates.push({
        profilePath: profileRootForStore(storePath),
        userId: String(claims.sub),
        email: String(claims.email || "").toLowerCase(),
        issuerHost,
        expiresAt: Number(claims.exp || 0),
        expired: Boolean(claims.exp && Date.now() >= Number(claims.exp) * 1000),
        hasRefreshState
      });
    }
  }
}

function decodeClaims(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split(".")[1] || "", "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

function safeHost(value) {
  try {
    return new URL(String(value || "")).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function profileRootForStore(storePath) {
  return path.resolve(storePath, "..", "..", "..");
}
