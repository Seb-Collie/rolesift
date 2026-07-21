#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { performance } = require("node:perf_hooks");

const root = path.resolve(__dirname, "..");
const baseUrl = String(process.env.ROLESIFT_PERF_BASE_URL || process.argv[2] || "http://127.0.0.1:4173").replace(/\/$/, "");
const samples = Math.max(5, Math.min(100, Number(process.env.ROLESIFT_PERF_SAMPLES || 20)));

main().catch((error) => {
  console.error(error?.message || error);
  process.exitCode = 1;
});

async function main() {
  const assets = [
    "site/app.js",
    "site/site.css",
    "site/supabase-client.js",
    "src/background/index.js",
    "src/popup/popup.js",
    "src/content/currentJobScan.js"
  ].map(assetMetric);

  const routes = [];
  for (const route of ["/", "/site/app.js", "/api/account-status"]) {
    routes.push(await measureRoute(route));
  }

  const sourceMaps = walk(root)
    .filter((file) => file.endsWith(".map") && /(?:public|dist\/rolesift-release)/.test(path.relative(root, file).replaceAll(path.sep, "/")))
    .map((file) => path.relative(root, file).replaceAll(path.sep, "/"));

  console.log(JSON.stringify({
    generatedAt: new Date().toISOString(),
    baseUrl,
    samples,
    assets,
    routes,
    sourceMaps,
    warnings: assets.filter((asset) => asset.bytes >= 500_000).map((asset) => `${asset.path} is at least 500 KB uncompressed`)
  }, null, 2));
  if (sourceMaps.length) process.exitCode = 1;
}

function assetMetric(relative) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) return { path: relative, missing: true };
  const body = fs.readFileSync(file);
  return { path: relative, bytes: body.length, gzipBytes: zlib.gzipSync(body, { level: 9 }).length };
}

async function measureRoute(route) {
  const timings = [];
  let status = 0;
  for (let index = 0; index < samples + 1; index += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const started = performance.now();
    try {
      const response = await fetch(`${baseUrl}${route}`, { cache: "no-store", signal: controller.signal });
      status = response.status;
      await response.arrayBuffer();
      timings.push(Number((performance.now() - started).toFixed(2)));
    } finally {
      clearTimeout(timeout);
    }
  }
  const coldMs = timings.shift();
  const sorted = timings.slice().sort((a, b) => a - b);
  return {
    route,
    status,
    coldMs,
    warmP50Ms: percentile(sorted, 0.5),
    warmP95Ms: percentile(sorted, 0.95),
    warmMinMs: sorted[0],
    warmMaxMs: sorted.at(-1)
  };
}

function percentile(sorted, ratio) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
}

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if ([".git", "node_modules"].includes(entry.name)) continue;
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(target));
    else files.push(target);
  }
  return files;
}
