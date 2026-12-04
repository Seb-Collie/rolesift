// Explicit acceptance-only opt-in. Vercel Preview also sets NODE_ENV=production;
// neither that fact nor a client-supplied Host header identifies a safe sandbox.
function stripeSandboxPreviewOrigin(env = process.env) {
  if (env.ROLESIFT_STRIPE_SANDBOX_PREVIEW !== "true" || env.VERCEL_ENV !== "preview") return "";
  let identity;
  try { identity = JSON.parse(env.ROLESIFT_STRIPE_SANDBOX_IDENTITY || "null"); } catch { return ""; }
  if (!identity || typeof identity.projectId !== "string" || !identity.projectId ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(identity.supabaseUrl || "") ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identity.projectSlug || "") ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identity.teamSlug || "")) return "";
  if (env.VERCEL_PROJECT_ID !== identity.projectId ||
      env.NEXT_PUBLIC_SUPABASE_URL !== identity.supabaseUrl) return "";
  const host = String(env.VERCEL_URL || "");
  const prefix = `${identity.projectSlug}-`, suffix = `-${identity.teamSlug}.vercel.app`;
  if (!host.startsWith(prefix) || !host.endsWith(suffix)) return "";
  const deploymentHash = host.slice(prefix.length, -suffix.length);
  if (!/^[a-z0-9]+$/.test(deploymentHash)) return "";
  return `https://${host}`;
}

function assertStripeSandboxPreviewIsolation(env = process.env) {
  if (env.ROLESIFT_STRIPE_SANDBOX_PREVIEW !== "true" || env.VERCEL_ENV === "production") return;
  if (stripeSandboxPreviewOrigin(env)) return;
  const error = new Error("Stripe sandbox preview requires the isolated acceptance project and database.");
  error.code = "STRIPE_MODE_MISMATCH";
  error.statusCode = 503;
  throw error;
}

module.exports = { stripeSandboxPreviewOrigin, assertStripeSandboxPreviewIsolation };
