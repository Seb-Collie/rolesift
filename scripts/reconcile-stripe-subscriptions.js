#!/usr/bin/env node
const path = require("node:path");
require("dotenv").config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });

const {
  assertStripeConnectionMode,
  runStripeReconciliation
} = require("../api/stripe-reconciliation");

const SUPABASE_TIMEOUT_MS = 8_000;
const SUPABASE_READ_ATTEMPTS = 3;

main().catch((error) => {
  process.stdout.write(`${JSON.stringify({
    schemaVersion: 1,
    ok: false,
    error: cleanCode(error?.code || "STRIPE_RECONCILIATION_FAILED"),
    message: safeMessage(error?.message)
  })}\n`);
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const scope = parseScope(args);
  const mode = args.apply ? "apply" : "dry-run";
  const operatorId = String(args.operator || process.env.ROLESIFT_RECONCILIATION_OPERATOR_ID || "").trim();
  if (mode === "apply" && !truthy(process.env.ROLESIFT_RECONCILIATION_APPLY_ENABLED)) {
    throw operatorError("STRIPE_RECONCILIATION_APPLY_DISABLED", "Apply mode requires ROLESIFT_RECONCILIATION_APPLY_ENABLED=true.");
  }

  const stripeKey = requiredEnv("STRIPE_SECRET_KEY");
  const allowLive = truthy(process.env.ROLESIFT_STRIPE_RECONCILIATION_ALLOW_LIVE) && args.allowLive === true;
  const stripeMode = assertStripeConnectionMode(stripeKey, {
    allowLive,
    liveConfirmation: args.confirmLive
  });
  const Stripe = require("stripe");
  const stripe = new Stripe(stripeKey, { timeout: 8_000, maxNetworkRetries: 2 });
  const store = createSupabaseStore({
    baseUrl: requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    serviceRoleKey: requiredEnv("SUPABASE_SERVICE_ROLE_KEY")
  });

  const summary = await runStripeReconciliation({
    stripe,
    store,
    scope,
    mode,
    operatorId,
    confirmation: args.confirm
  });
  process.stdout.write(`${JSON.stringify({ ...summary, stripeMode })}\n`);
  if (!summary.ok) process.exitCode = 1;
}

function createSupabaseStore(options) {
  const baseUrl = String(options.baseUrl || "").replace(/\/$/, "");
  const serviceRoleKey = options.serviceRoleKey;

  return {
    async claimLease({ lockKey, ownerToken, leaseSeconds }) {
      const value = await request("rpc/claim_stripe_reconciliation_lease", {
        method: "POST",
        body: {
          target_lock_key: lockKey,
          target_owner_token: ownerToken,
          target_lease_seconds: leaseSeconds
        }
      });
      return value === true;
    },

    async releaseLease({ lockKey, ownerToken }) {
      return request("rpc/release_stripe_reconciliation_lease", {
        method: "POST",
        body: { target_lock_key: lockKey, target_owner_token: ownerToken }
      });
    },

    async listSubscriptions(scope) {
      const filters = [];
      if (scope.type === "user") filters.push(`user_id=eq.${encodeURIComponent(scope.userId)}`);
      if (scope.type === "customer") filters.push(`stripe_customer_id=eq.${encodeURIComponent(scope.customerId)}`);
      const subscriptionPath = `subscriptions?select=user_id,stripe_customer_id,stripe_subscription_id,status,plan,current_period_end,current_period_start,billing_model,billing_review_required${filters.length ? `&${filters.join("&")}` : ""}`;
      const subscriptions = await request(subscriptionPath);
      const userIds = subscriptions.map((row) => row.user_id).filter(Boolean);
      if (!userIds.length) return subscriptions;
      const profileFilter = scope.type === "user"
        ? `user_id=eq.${encodeURIComponent(scope.userId)}`
        : `user_id=in.(${userIds.map((id) => encodeURIComponent(id)).join(",")})`;
      const profiles = await request(`profiles?select=user_id,plan&${profileFilter}`);
      const profileByUser = new Map(profiles.map((row) => [row.user_id, row.plan]));
      return subscriptions.map((row) => ({ ...row, profile_plan: profileByUser.get(row.user_id) || "free" }));
    },

    async beginAudit(entry) {
      const rows = await request("stripe_reconciliation_audit", {
        method: "POST",
        prefer: "return=representation",
        body: {
          run_id: entry.runId,
          mode: entry.mode,
          scope: entry.scope,
          operator_id: entry.operatorId,
          user_id: entry.userId || null,
          stripe_customer_id: entry.customerId || null,
          stripe_subscription_id: entry.subscriptionId || null,
          discrepancy_type: entry.discrepancyType,
          current_status: entry.currentStatus,
          proposed_action: entry.proposedAction,
          result: "proposed",
          metadata: sanitizeMetadata(entry.metadata)
        }
      });
      if (!rows?.[0]?.id) throw operatorError("STRIPE_RECONCILIATION_AUDIT_FAILED", "Reconciliation audit storage did not return an identifier.");
      return rows[0].id;
    },

    async completeAudit(id, patch) {
      return request(`stripe_reconciliation_audit?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: {
          applied_action: patch.appliedAction || "none",
          result: patch.result,
          error_code: patch.errorCode || null,
          completed_at: new Date().toISOString()
        }
      });
    },

    async syncEntitlement(desired) {
      return request("rpc/sync_stripe_subscription_entitlement_v3", {
        method: "POST",
        body: {
          target_user_id: desired.userId,
          target_stripe_customer_id: desired.stripeCustomerId || null,
          target_stripe_subscription_id: desired.stripeSubscriptionId || null,
          target_status: desired.status,
          target_stored_plan: desired.storedPlan,
          target_access_plan: desired.accessPlan,
          target_current_period_end: desired.currentPeriodEnd,
          target_billing_review_required: desired.billingReviewRequired,
          target_billing_model: desired.billingModel,
          target_current_period_start: desired.currentPeriodStart
        }
      });
    }
  };

  async function request(restPath, options = {}) {
    let lastError;
    const attempts = String(options.method || "GET").toUpperCase() === "GET" ? SUPABASE_READ_ATTEMPTS : 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
      try {
        const headers = {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          Accept: "application/json",
          "Content-Type": "application/json"
        };
        if (options.prefer) headers.Prefer = options.prefer;
        const response = await fetch(`${baseUrl}/rest/v1/${restPath}`, {
          method: options.method || "GET",
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: controller.signal
        });
        const text = await response.text();
        const data = text ? safeJson(text) : null;
        if (!response.ok) {
          const error = operatorError("STRIPE_RECONCILIATION_STORE_FAILED", `Reconciliation storage failed with HTTP ${response.status}.`);
          error.statusCode = response.status;
          throw error;
        }
        return data;
      } catch (error) {
        lastError = error?.name === "AbortError"
          ? operatorError("STRIPE_RECONCILIATION_STORE_TIMEOUT", "Reconciliation storage timed out.")
          : error;
        if (attempt >= attempts || !isRetryable(lastError)) throw lastError;
      } finally {
        clearTimeout(timeoutId);
      }
    }
    throw lastError;
  }
}

function parseArgs(argv) {
  const parsed = {};
  for (const argument of argv) {
    if (argument === "--apply") parsed.apply = true;
    else if (argument === "--all") parsed.all = true;
    else if (argument === "--allow-live") parsed.allowLive = true;
    else if (argument.startsWith("--user=")) parsed.user = argument.slice("--user=".length);
    else if (argument.startsWith("--customer=")) parsed.customer = argument.slice("--customer=".length);
    else if (argument.startsWith("--operator=")) parsed.operator = argument.slice("--operator=".length);
    else if (argument.startsWith("--confirm=")) parsed.confirm = argument.slice("--confirm=".length);
    else if (argument.startsWith("--confirm-live=")) parsed.confirmLive = argument.slice("--confirm-live=".length);
    else throw operatorError("STRIPE_RECONCILIATION_ARGUMENT_INVALID", `Unknown argument: ${argument}`);
  }
  return parsed;
}

function parseScope(args) {
  const selected = [Boolean(args.user), Boolean(args.customer), Boolean(args.all)].filter(Boolean).length;
  if (selected !== 1) throw operatorError("STRIPE_RECONCILIATION_SCOPE_REQUIRED", "Choose exactly one of --user, --customer, or --all.");
  if (args.user) return { type: "user", userId: args.user };
  if (args.customer) return { type: "customer", customerId: args.customer };
  return { type: "all" };
}

function requiredEnv(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw operatorError("STRIPE_RECONCILIATION_CONFIG_MISSING", `${name} is required.`);
  return value;
}

function sanitizeMetadata(metadata = {}) {
  return Object.fromEntries(Object.entries(metadata).filter(([, value]) => ["string", "number", "boolean"].includes(typeof value)));
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function truthy(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

function isRetryable(error) {
  const status = Number(error?.statusCode || 0);
  return status === 408 || status === 429 || status >= 500 || error?.code === "STRIPE_RECONCILIATION_STORE_TIMEOUT";
}

function operatorError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function cleanCode(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
}

function safeMessage(value) {
  return String(value || "Stripe reconciliation failed.").replace(/[\r\n\t]+/g, " ").slice(0, 240);
}
