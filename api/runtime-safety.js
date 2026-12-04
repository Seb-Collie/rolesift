const LOCAL_CLOUD_OPT_IN_ENV = "ROLESIFT_LOCAL_CLOUD_OPT_IN";
const LOCAL_CLOUD_OPT_IN_VALUE = "I_ACKNOWLEDGE_LOCAL_CLOUD_ACCESS";

const LOCAL_CLOUD_CONFIGURATION_KEYS = new Set([
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET"
]);

function assertSafeLocalCloudConfiguration(options = {}) {
  const runtimeEnv = options.runtimeEnv || process.env;
  const risks = classifyLocalCloudRisks(runtimeEnv);
  if (!risks.length || hasTypedLocalCloudOptIn(runtimeEnv)) {
    return { allowed: true, risks };
  }

  const error = new Error(
    `Local startup blocked: the local environment enables cloud-capable configuration (${risks.join(", ")}). ` +
    `Use loopback/fake local services, or set ${LOCAL_CLOUD_OPT_IN_ENV}=${LOCAL_CLOUD_OPT_IN_VALUE} to acknowledge intentional local cloud access.`
  );
  error.code = "LOCAL_CLOUD_CONFIGURATION_BLOCKED";
  error.risks = risks;
  throw error;
}

function classifyLocalCloudRisks(env = {}) {
  const risks = [];
  const supabaseTarget = classifySupabaseTarget(env.NEXT_PUBLIC_SUPABASE_URL);
  if (supabaseTarget === "cloud") risks.push("cloud Supabase");
  if (
    supabaseTarget !== "local" &&
    isCloudCapableSecret(env.SUPABASE_SERVICE_ROLE_KEY)
  ) {
    risks.push("Supabase service role");
  }
  if (isCloudCapableSecret(env.OPENAI_API_KEY)) risks.push("OpenAI secret");
  if (
    isCloudCapableSecret(env.STRIPE_SECRET_KEY) ||
    isCloudCapableSecret(env.STRIPE_WEBHOOK_SECRET)
  ) {
    risks.push("Stripe secret");
  }
  return risks;
}

function classifySupabaseTarget(value) {
  const raw = String(value || "").trim();
  if (!raw) return "unset";
  try {
    const hostname = new URL(raw).hostname.toLowerCase();
    if (isLoopbackHostname(hostname)) return "local";
    if (hostname.endsWith(".supabase.co")) return "cloud";
    return "other";
  } catch {
    return "invalid";
  }
}

function isCloudCapableSecret(value) {
  const clean = String(value || "").trim();
  if (!clean || clean.length < 16) return false;
  return !/(placeholder|replace[_-]?me|your[_-]|dummy|fake|example|smoke|security[_-]?suite|local[_-]?only)/i.test(clean);
}

function sourceContainsCloudConfiguration(sourceEnv = {}, sourceKeys = []) {
  if (Array.isArray(sourceKeys) && sourceKeys.some((name) => LOCAL_CLOUD_CONFIGURATION_KEYS.has(name))) {
    return true;
  }
  return Object.entries(sourceEnv).some(([name, value]) =>
    LOCAL_CLOUD_CONFIGURATION_KEYS.has(name) && String(value || "").trim()
  );
}

function hasTypedLocalCloudOptIn(env = {}) {
  return String(env[LOCAL_CLOUD_OPT_IN_ENV] || "").trim() === LOCAL_CLOUD_OPT_IN_VALUE;
}

function isManagedHostingRuntime(env = {}) {
  const value = (name) => String(env[name] || "").trim();
  const truthy = (name) => /^(?:1|true|yes)$/i.test(value(name));
  const identifier = (name) => {
    const clean = value(name);
    return Boolean(clean) && !/^(?:0|false|no|off)$/i.test(clean);
  };
  return truthy("VERCEL") ||
    /^(?:production|preview|development)$/i.test(value("VERCEL_ENV")) ||
    identifier("NOW_REGION") ||
    (identifier("AWS_LAMBDA_FUNCTION_NAME") && identifier("AWS_REGION")) ||
    truthy("NETLIFY") ||
    truthy("RENDER") ||
    identifier("FLY_APP_NAME") ||
    identifier("K_SERVICE") ||
    identifier("FUNCTION_TARGET");
}

function isHostedRuntime(env = {}) {
  if (isManagedHostingRuntime(env)) return true;
  return [env.NODE_ENV, env.ROLESIFT_ENV, env.ROLESIFT_APP_ENV]
    .some((value) => String(value || "").trim().toLowerCase() === "production");
}

function isLoopbackHostname(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(String(hostname || "").trim().toLowerCase());
}

module.exports = {
  LOCAL_CLOUD_OPT_IN_ENV,
  LOCAL_CLOUD_OPT_IN_VALUE,
  assertSafeLocalCloudConfiguration,
  classifyLocalCloudRisks,
  classifySupabaseTarget,
  hasTypedLocalCloudOptIn,
  isHostedRuntime,
  isLoopbackHostname,
  isManagedHostingRuntime,
  sourceContainsCloudConfiguration
};
