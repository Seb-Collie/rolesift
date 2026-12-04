#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const {
  STRIPE_CHECKOUT_PRICE_ENV,
  configuredLegacyStripePriceEnv,
  configuredStripePlanPrices,
  duplicateStripePlanPriceIds
} = require("../api/stripe-plan-prices");
const {
  isPaidCheckoutEnabled,
  isPublicPaidCheckoutEnabled
} = require("../api/paid-checkout-config");
const { getAcquisitionConfig } = require("../api/acquisition-config");

try {
  require("dotenv").config({ path: ".env.local", override: false });
} catch {
  loadEnvFileFallback(".env.local");
}

const ROOT = path.resolve(__dirname, "..");
const REQUIRED_ENV = [
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    classification: "public safe",
    required: true,
    validate: validateSupabaseUrl
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    classification: "public safe",
    required: true
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    classification: "server-only secret",
    required: true,
    secret: true
  },
  {
    name: "STRIPE_SECRET_KEY",
    classification: "server-only secret",
    required: true,
    secret: true,
    validate: validateStripeSecretKey
  },
  {
    name: "STRIPE_WEBHOOK_SECRET",
    classification: "server-only secret",
    required: true,
    secret: true,
    validate: validateStripeWebhookSecret
  },
  {
    name: "OPENAI_API_KEY",
    classification: "server-only secret",
    required: true,
    secret: true
  },
  {
    name: "EXTENSION_ID",
    classification: "public safe",
    required: true,
    validate: validateChromeExtensionId
  },
  {
    name: "ROLESIFT_ALLOWED_ORIGINS",
    classification: "public safe",
    required: true,
    validate: validateAllowedOrigins
  },
  {
    name: "EXTENSION_AUTH_CODE_SECRET",
    classification: "server-only secret",
    required: true,
    secret: true,
    validate: validateLongSecret
  }
];

const DIRECT_DB_ENV = [
  "SUPABASE_DB_URL",
  "DATABASE_URL",
  "POSTGRES_URL",
  "DIRECT_URL",
  "PGPASSWORD"
];

const PUBLIC_ENV_ALLOWLIST = new Set([
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "PUBLIC_PAID_CHECKOUT_ENABLED",
  "ROLESIFT_ACQUISITION_MODE",
  "ROLESIFT_SUPPORT_EMAIL",
  "ROLESIFT_PRIVACY_CONTROLLER_NAME",
  "ROLESIFT_PRIVACY_CONTROLLER_ADDRESS"
]);

const SERVER_ONLY_ENV = new Set([
  ...REQUIRED_ENV.filter((item) => item.secret).map((item) => item.name),
  ...DIRECT_DB_ENV,
  "JWT_SECRET",
  "SUPABASE_JWT_SECRET",
  "ANTHROPIC_API_KEY",
  "DATABRICKS_TOKEN",
  "VERCEL_TOKEN"
]);

const FRONTEND_PATHS = [
  "src/",
  "site/",
  "preview/",
  "manifest.json",
  "manifest.private-test.json",
  "public/",
  "dist/"
];

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".vercel",
  "coverage"
]);

const TEXT_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".json", ".html", ".css", ".md", ".txt",
  ".yml", ".yaml", ".toml", ".sql", ".sh", ".env", ".example"
]);

const results = [];

main();

function main() {
  console.log("RoleSift production environment audit");
  console.log("Values are read from environment variables and are never printed.\n");

  auditRequiredEnv();
  auditExtensionCorsConfig();
  auditDirectDbEnv();
  auditStripePlanPrices();
  auditPaidCheckoutLaunchSwitch();
  auditAcquisitionMode();
  const source = scanSource();
  auditFrontendSecretUsage(source);
  auditNextPublicSecretNames(source);
  auditHardcodedSecretPatterns(source);
  reportEnvUsage(source);
  printResults();

  process.exitCode = results.some((result) => result.status === "FAIL") ? 1 : 0;
}

function auditAcquisitionMode() {
  const config = getAcquisitionConfig(process.env);
  const explicit = Boolean(envValue("ROLESIFT_ACQUISITION_MODE"));
  if (!config.valid) {
    record(
      "FAIL",
      "Acquisition mode configuration",
      `Launch configuration is inconsistent: ${config.errors.join(" ")}`,
      "Use private_beta, public_free, or public_paid with the matching fail-closed checkout prerequisites."
    );
  } else {
    record(
      explicit ? "PASS" : "WARN",
      "Acquisition mode configuration",
      explicit
        ? `${config.mode} is explicitly configured and internally consistent.`
        : "ROLESIFT_ACQUISITION_MODE is unset and safely defaults to private_beta.",
      explicit ? "" : "Set the mode explicitly before changing production acquisition."
    );
  }

  const supportStatus = config.public
    ? config.supportEmailProductionReady ? "PASS" : "FAIL"
    : config.supportEmailValid ? "PASS" : "WARN";
  record(
    supportStatus,
    "Public support address",
    config.supportEmailProductionReady
      ? "A validated RoleSift-domain support address is configured."
      : config.supportEmailValid
        ? "A syntactically valid support address is configured, but it is not ready for public production."
        : "No validated support address is configured; private beta can continue but public-production preflight will fail.",
    config.supportEmailProductionReady ? "" : "Set ROLESIFT_SUPPORT_EMAIL to a monitored RoleSift-domain mailbox before public launch."
  );

  record(
    config.privacyControllerConfigured ? "PASS" : config.public ? "FAIL" : "WARN",
    "Privacy controller details",
    config.privacyControllerConfigured
      ? "The privacy controller's legal name and postal address are configured."
      : "Privacy controller details are not configured; production signup fails closed when VERCEL_ENV=production.",
    config.privacyControllerConfigured
      ? ""
      : "Set ROLESIFT_PRIVACY_CONTROLLER_NAME and ROLESIFT_PRIVACY_CONTROLLER_ADDRESS to the reviewed legal identity and postal address."
  );
}

function auditStripePlanPrices() {
  const duplicates = duplicateStripePlanPriceIds(process.env);
  if (duplicates.length) {
    const conflicts = duplicates
      .map((duplicate) => duplicate.entries.map((entry) => `${entry.plan}:${entry.envName}`).join(" / "))
      .join("; ");
    record(
      "FAIL",
      "Stripe plan price ID uniqueness",
      `Duplicate Stripe price IDs are configured across plan env vars: ${conflicts}`,
      "Give each RoleSift plan a unique Stripe price ID. Checkout and webhooks refuse ambiguous price mappings."
    );
  } else {
    const configured = configuredStripePlanPrices(process.env);
    record(
      "PASS",
      "Stripe plan price ID uniqueness",
      configured.length
        ? `No duplicate price IDs across configured plan env vars: ${configured.map((entry) => entry.envName).join(", ")}.`
        : "No Stripe plan price env vars are configured in this environment."
    );
  }

  const missing = Object.values(STRIPE_CHECKOUT_PRICE_ENV).filter((envName) => !envValue(envName));
  if (isStripeCheckoutEnabled() && missing.length) {
    record(
      "FAIL",
      "Stripe checkout price env completeness",
      `Checkout is enabled but missing: ${missing.join(", ")}`,
      "Set every public plan price env var before enabling Stripe Checkout."
    );
  } else if (missing.length) {
    record(
      "WARN",
      "Stripe checkout price env completeness",
      `Missing optional checkout price env vars while checkout is disabled or not explicitly enabled: ${missing.join(", ")}.`
    );
  } else {
    record("PASS", "Stripe checkout price env completeness", "The new-sale Pro price env var is present.");
  }

  const legacy = configuredLegacyStripePriceEnv(process.env);
  if (legacy.length) {
    record(
      "WARN",
      "Legacy Stripe price env names",
      `Ignored legacy price env var(s) are still present: ${legacy.map((entry) => entry.envName).join(", ")}.`,
      "Remove legacy Stripe price env names. Use STRIPE_PRO_MONTHLY_PRICE_ID for new sales; retain STRIPE_STARTER_PRICE_ID, STRIPE_PLUS_PRICE_ID, and STRIPE_PRO_PLAN_PRICE_ID for existing subscriptions."
    );
  } else {
    record("PASS", "Legacy Stripe price env names", "No ignored legacy Stripe price env names are configured.");
  }
}

function auditPaidCheckoutLaunchSwitch() {
  const backendEnabled = isPaidCheckoutEnabled(process.env);
  const publicEnabled = isPublicPaidCheckoutEnabled(process.env);
  const hasPrimary = Boolean(envValue("PAID_CHECKOUT_ENABLED"));
  const hasLegacy = Boolean(envValue("ROLESIFT_ENABLE_STRIPE_CHECKOUT"));

  if (publicEnabled && !backendEnabled) {
    record(
      "FAIL",
      "Paid checkout launch switch alignment",
      "PUBLIC_PAID_CHECKOUT_ENABLED is true but backend PAID_CHECKOUT_ENABLED is not enabled.",
      "Set PAID_CHECKOUT_ENABLED=true only after Stripe QA passes, or set PUBLIC_PAID_CHECKOUT_ENABLED=false so the UI does not advertise live checkout."
    );
  } else if (backendEnabled && !publicEnabled) {
    record(
      "WARN",
      "Paid checkout launch switch alignment",
      "Backend paid checkout is enabled while the public pricing UI flag is disabled.",
      "This can be useful for controlled QA. Set PUBLIC_PAID_CHECKOUT_ENABLED=true only for public launch."
    );
  } else {
    record(
      "PASS",
      "Paid checkout launch switch alignment",
      backendEnabled
        ? "Backend and public pricing UI both advertise paid checkout as enabled."
        : "Backend and public pricing UI both keep paid checkout disabled."
    );
  }

  if (!hasPrimary && hasLegacy) {
    record(
      "WARN",
      "Legacy paid checkout env alias",
      "ROLESIFT_ENABLE_STRIPE_CHECKOUT is still supported as a fallback, but PAID_CHECKOUT_ENABLED is the canonical launch switch.",
      "Move the value to PAID_CHECKOUT_ENABLED before production launch."
    );
  }
}

function auditRequiredEnv() {
  for (const spec of REQUIRED_ENV) {
    const value = envValue(spec.name);
    if (!value) {
      record(spec.required ? "FAIL" : "WARN", `Env ${spec.name}`, `${spec.classification}; missing.`, envFix(spec));
      continue;
    }

    const validation = spec.validate ? spec.validate(value) : { ok: true };
    if (!validation.ok) {
      record("FAIL", `Env ${spec.name}`, `${spec.classification}; present but ${validation.message}`, validation.fix || envFix(spec));
      continue;
    }

    const detail = spec.name === "STRIPE_SECRET_KEY"
      ? `${spec.classification}; present; ${stripeMode(value)} mode detected.`
      : `${spec.classification}; present.`;
    record("PASS", `Env ${spec.name}`, detail);
  }
}

function auditExtensionCorsConfig() {
  const extensionId = envValue("EXTENSION_ID").trim().toLowerCase();
  const extensionIds = [extensionId]
    .concat(envValue("ROLESIFT_EXTENSION_IDS").split(","))
    .map((value) => value.trim().toLowerCase())
    .filter((value, index, list) => /^[a-p]{32}$/.test(value) && list.indexOf(value) === index);
  const allowedOrigins = envValue("ROLESIFT_ALLOWED_ORIGINS");
  const chromeOrigins = allowedOrigins
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter((origin) => origin.startsWith("chrome-extension://"));
  const mismatched = chromeOrigins.filter((origin) => {
    const match = origin.match(/^chrome-extension:\/\/([a-p]{32})$/i);
    return !match || !extensionIds.includes(match[1].toLowerCase());
  });

  if (mismatched.length) {
    record(
      "FAIL",
      "Extension CORS origin allowlist",
      "ROLESIFT_ALLOWED_ORIGINS contains Chrome extension origin(s) that do not match EXTENSION_ID or ROLESIFT_EXTENSION_IDS.",
      "Remove unrelated chrome-extension origins or add the intended RoleSift extension ID to EXTENSION_ID or ROLESIFT_EXTENSION_IDS."
    );
    return;
  }

  record(
    extensionIds.length ? "PASS" : "WARN",
    "Extension CORS origin allowlist",
    extensionIds.length
      ? "Protected API CORS can restrict Chrome extension origins to configured RoleSift extension ID(s)."
      : "EXTENSION_ID and ROLESIFT_EXTENSION_IDS are missing, so production must not rely on broad Chrome extension CORS.",
    extensionIds.length ? "" : "Set EXTENSION_ID or ROLESIFT_EXTENSION_IDS for production extension API access."
  );
}

function auditDirectDbEnv() {
  for (const name of DIRECT_DB_ENV) {
    const value = envValue(name);
    if (!value) {
      record("PASS", `Direct DB env ${name}`, "optional/local-only; not present.");
      continue;
    }
    const validation = name === "PGPASSWORD" ? { ok: true } : validatePostgresUrl(value, name);
    if (!validation.ok) {
      record("WARN", `Direct DB env ${name}`, `dangerous if exposed; present but ${validation.message}`, validation.fix);
      continue;
    }
    record("WARN", `Direct DB env ${name}`, "dangerous if exposed; present. Keep local/server-only and never expose to frontend or extension code.");
  }
}

function auditFrontendSecretUsage(source) {
  const frontendFindings = [];
  for (const file of source.files) {
    if (!isFrontendPath(file.relativePath)) continue;
    for (const name of SERVER_ONLY_ENV) {
      if (file.text.includes(name)) {
        frontendFindings.push(`${file.relativePath}:${name}`);
      }
    }
  }

  if (!frontendFindings.length) {
    record("PASS", "Frontend/extension server-secret references", "No server-only secret env names were found in frontend/extension/public files.");
    return;
  }

  record(
    "FAIL",
    "Frontend/extension server-secret references",
    `Found server-only env names in client-visible files: ${frontendFindings.slice(0, 12).join(", ")}${frontendFindings.length > 12 ? " ..." : ""}`,
    "Move these references to backend-only code. Do not expose service-role, Stripe, OpenAI, auth, or database secrets to client bundles."
  );
}

function auditNextPublicSecretNames(source) {
  const publicNames = new Set();
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("NEXT_PUBLIC_")) publicNames.add(key);
  }
  for (const name of source.envNames) {
    if (name.startsWith("NEXT_PUBLIC_")) publicNames.add(name);
  }

  const unsafe = [...publicNames].filter((name) =>
    !PUBLIC_ENV_ALLOWLIST.has(name) && looksSecretName(name)
  );

  if (!unsafe.length) {
    record("PASS", "NEXT_PUBLIC secret naming", "No secret-looking NEXT_PUBLIC env names were detected.");
    return;
  }

  record(
    "FAIL",
    "NEXT_PUBLIC secret naming",
    `Secret-looking public env names detected: ${unsafe.join(", ")}`,
    "Rename/remove these variables. NEXT_PUBLIC values are client-exposed."
  );
}

function auditHardcodedSecretPatterns(source) {
  const findings = [];
  const patterns = [
    [/sk_live_[A-Za-z0-9_]{12,}/g, "Stripe live secret key"],
    [/sk_test_[A-Za-z0-9_]{12,}/g, "Stripe test secret key"],
    [/whsec_[A-Za-z0-9_]{12,}/g, "Stripe webhook secret"],
    [/sk-proj-[A-Za-z0-9_-]{20,}/g, "OpenAI project API key"],
    [/postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@[^)\]\s"']+/g, "Postgres connection string"]
  ];

  for (const file of source.files) {
    if (file.relativePath === ".env.local" || file.relativePath.startsWith(".env.")) continue;
    for (const [pattern, label] of patterns) {
      pattern.lastIndex = 0;
      if (pattern.test(file.text)) findings.push(`${file.relativePath}:${label}`);
    }
  }

  if (!findings.length) {
    record("PASS", "Hardcoded secret pattern scan", "No obvious hardcoded secret values were detected in scanned source files.");
    return;
  }

  record(
    "FAIL",
    "Hardcoded secret pattern scan",
    `Potential secret values detected without printing them: ${findings.slice(0, 12).join(", ")}${findings.length > 12 ? " ..." : ""}`,
    "Remove committed secrets, rotate exposed keys, and use server-only environment variables."
  );
}

function reportEnvUsage(source) {
  const names = [...source.envNames].sort();
  if (!names.length) {
    record("WARN", "process.env usage map", "No process.env or import.meta.env names were detected by the static scanner.");
    return;
  }
  record("PASS", "process.env usage map", `Detected ${names.length} static env name(s): ${names.join(", ")}`);
}

function scanSource() {
  const files = [];
  const envNames = new Set();
  for (const filePath of walk(ROOT)) {
    const relativePath = path.relative(ROOT, filePath).replace(/\\/g, "/");
    if (!shouldScanFile(filePath, relativePath)) continue;
    const text = fs.readFileSync(filePath, "utf8");
    files.push({ path: filePath, relativePath, text });
    for (const name of extractEnvNames(text)) envNames.add(name);
  }
  return { files, envNames };
}

function extractEnvNames(text) {
  const names = new Set();
  const dotPattern = /(?:process|import\.meta)\.env\.([A-Z][A-Z0-9_]*)/g;
  const bracketPattern = /process\.env\[['"]([A-Z][A-Z0-9_]*)['"]\]/g;
  const assignmentPattern = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=/gm;
  for (const pattern of [dotPattern, bracketPattern, assignmentPattern]) {
    let match;
    while ((match = pattern.exec(text))) names.add(match[1]);
  }
  return names;
}

function shouldScanFile(filePath, relativePath) {
  if (relativePath === ".env.local") return false;
  if (/^\.env\.(?!example$)/.test(relativePath)) return false;
  if (relativePath.includes("/.env.") && !relativePath.endsWith(".env.example")) return false;
  if (relativePath.endsWith(".zip")) return false;
  const extension = path.extname(filePath).toLowerCase();
  return TEXT_EXTENSIONS.has(extension) || path.basename(filePath) === ".env.example";
}

function* walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.relative(ROOT, fullPath).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (relativePath.startsWith("dist/") && process.env.ROLESIFT_ENV_AUDIT_SCAN_DIST !== "true") continue;
      yield* walk(fullPath);
      continue;
    }
    if (entry.isFile()) yield fullPath;
  }
}

function isFrontendPath(relativePath) {
  return FRONTEND_PATHS.some((prefix) =>
    prefix.endsWith("/") ? relativePath.startsWith(prefix) : relativePath === prefix
  );
}

function validateSupabaseUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      return { ok: false, message: "must use https.", fix: "Use the Supabase Project Settings -> API URL." };
    }
    if (!url.hostname.endsWith(".supabase.co")) {
      return { ok: false, message: "does not look like a Supabase project API URL.", fix: "Use https://<project-ref>.supabase.co." };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "is not a valid URL.", fix: "Use https://<project-ref>.supabase.co." };
  }
}

function validateStripeSecretKey(value) {
  if (value.startsWith("sk_live_") || value.startsWith("sk_test_")) return { ok: true };
  return {
    ok: false,
    message: "does not look like a Stripe secret key.",
    fix: "Set STRIPE_SECRET_KEY from Stripe dashboard/server environment only."
  };
}

function validateStripeWebhookSecret(value) {
  if (value.startsWith("whsec_")) return { ok: true };
  return {
    ok: false,
    message: "does not look like a Stripe webhook signing secret.",
    fix: "Set STRIPE_WEBHOOK_SECRET from the matching Stripe webhook endpoint."
  };
}

function validateChromeExtensionId(value) {
  if (/^[a-p]{32}$/.test(value)) return { ok: true };
  return {
    ok: false,
    message: "does not look like a Chrome extension ID.",
    fix: "Set EXTENSION_ID to the 32-character Chrome extension ID."
  };
}

function validateAllowedOrigins(value) {
  const origins = value.split(",").map((item) => item.trim()).filter(Boolean);
  if (!origins.length) {
    return { ok: false, message: "must include at least one origin.", fix: "Use comma-separated origins such as https://rolesift.com." };
  }
  const bad = [];
  for (const origin of origins) {
    if (origin === "*") {
      bad.push("*");
      continue;
    }
    try {
      const url = new URL(origin);
      if (!["https:", "http:", "chrome-extension:"].includes(url.protocol)) bad.push(origin);
      if ((url.pathname && url.pathname !== "/") || url.search || url.hash) bad.push(origin);
      if (url.protocol === "http:" && !isLocalHost(url.hostname)) bad.push(origin);
    } catch {
      bad.push(origin);
    }
  }
  if (bad.length) {
    return {
      ok: false,
      message: `contains invalid or unsafe origin(s): ${bad.join(", ")}`,
      fix: "Use exact origins only, no paths, no wildcards. Keep localhost only for local development."
    };
  }
  return { ok: true };
}

function validateLongSecret(value) {
  if (value.length >= 32) return { ok: true };
  return {
    ok: false,
    message: "is shorter than 32 characters.",
    fix: "Generate a unique 32+ character server-only secret."
  };
}

function validatePostgresUrl(value, name) {
  try {
    const url = new URL(value);
    if (!["postgresql:", "postgres:"].includes(url.protocol)) {
      return { ok: false, message: "is not a postgres/postgresql URI.", fix: `${name} must stay server/local-only and use a valid Postgres URI if configured.` };
    }
    if (!url.username || !url.password || !url.hostname) {
      return { ok: false, message: "is missing username, password, or host.", fix: "Use the direct database URI with URL-encoded password." };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "is not a valid URI.", fix: "URL-encode special password characters and keep the value out of client env." };
  }
}

function stripeMode(value) {
  if (value.startsWith("sk_live_")) return "live";
  if (value.startsWith("sk_test_")) return "test";
  return "unknown";
}

function envValue(name) {
  return String(process.env[name] || "").trim();
}

function isStripeCheckoutEnabled() {
  return isPaidCheckoutEnabled(process.env);
}

function envFix(spec) {
  return spec.secret
    ? `Set ${spec.name} in Vercel/server environment only. Do not prefix with NEXT_PUBLIC.`
    : `Set ${spec.name} in the appropriate Vercel environment.`;
}

function looksSecretName(name) {
  return /(SECRET|SERVICE_ROLE|PRIVATE|TOKEN|PASSWORD|DATABASE|POSTGRES|DIRECT_URL|OPENAI|STRIPE_SECRET|WEBHOOK_SECRET|JWT|PGPASSWORD|DB_URL)/i.test(name);
}

function isLocalHost(hostname) {
  return /^(localhost|127\.0\.0\.1|::1)$/i.test(String(hostname || ""));
}

function record(status, title, detail, fix = "") {
  results.push({ status, title, detail, fix });
}

function printResults() {
  console.log("\nResults:");
  for (const result of results) {
    console.log(`${result.status} ${result.title} - ${result.detail}`);
    if (result.fix) console.log(`     Fix: ${result.fix}`);
  }
  const counts = results.reduce((acc, result) => {
    acc[result.status] = (acc[result.status] || 0) + 1;
    return acc;
  }, {});
  console.log(`\nSummary: ${counts.PASS || 0} passed, ${counts.WARN || 0} warned, ${counts.FAIL || 0} failed.`);
}

function loadEnvFileFallback(envPath) {
  const fullPath = path.resolve(ROOT, envPath);
  if (!fs.existsSync(fullPath)) return;
  const lines = fs.readFileSync(fullPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("export ")) trimmed = trimmed.slice(7).trim();
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    if (!key || process.env[key]) continue;
    process.env[key] = unquoteEnvValue(rawValue);
  }
}

function unquoteEnvValue(value) {
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
