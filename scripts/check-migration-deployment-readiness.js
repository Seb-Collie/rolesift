#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

try {
  require("dotenv").config({ path: ".env.local", override: false });
} catch {
  // Direct environment configuration remains supported.
}

const root = path.resolve(__dirname, "..");
const ENTITLEMENTS_VERSION = "20260720193000";
const WRITE_REVOCATION_VERSION = "20260720200000";
const STRIPE_RECONCILIATION_VERSION = "20260720213000";
const PRIORITY_PRIVILEGE_VERSION = "20260722190000";
const ADMIN_GRANT_IDEMPOTENCY_VERSION = "20260801090000";
const results = [];

main();

function main() {
  const args = parseArgs(process.argv.slice(2));
  runStaticChecks();
  if (args.stage !== "static") runDatabaseStageChecks(args.stage);
  const failures = results.filter((result) => !result.ok);
  if (args.json) {
    console.log(JSON.stringify({
      ok: failures.length === 0,
      stage: args.stage,
      checks: results
    }));
  } else {
    for (const result of results) console.log(`${result.ok ? "PASS" : "FAIL"} ${result.name}${result.detail ? ` - ${result.detail}` : ""}`);
    console.log(`Summary: ${results.length - failures.length} passed, ${failures.length} failed.`);
  }
  if (failures.length) process.exitCode = 1;
}

function runStaticChecks() {
  const migrations = fs.readdirSync(path.join(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const first = "20260720193000_isolate_scan_credit_entitlements.sql";
  const second = "20260720200000_broker_user_writes_and_delete_account.sql";
  const third = "20260720213000_stripe_reconciliation_controls.sql";
  const fourth = "20260722190000_restrict_priority_plan_authenticated_privileges.sql";
  const fifth = "20260801090000_admin_test_credit_grant_idempotency.sql";
  check(migrations.includes(first) && migrations.includes(second) && migrations.includes(third) && migrations.includes(fourth) && migrations.includes(fifth), "Required migration files exist");
  check(migrations.indexOf(first) < migrations.indexOf(second), "Entitlement isolation precedes write revocation");
  check(migrations.indexOf(second) < migrations.indexOf(third), "Write revocation precedes Stripe reconciliation controls");
  check(migrations.indexOf(third) < migrations.indexOf(fourth), "Priority Plan privilege normalization follows staged service controls");
  check(migrations.indexOf(fourth) < migrations.indexOf(fifth), "Admin grant idempotency follows the current ledger schema");

  const monthly = read("supabase/migrations/20261204142419_pro_monthly_scan_quota.sql");
  check(/sync_stripe_subscription_entitlement_v3/.test(monthly) && /create trigger enforce_monthly_scan_quota/.test(monthly), "Monthly Pro quota schema and atomic enforcement exist");
  check(/sync_stripe_subscription_entitlement_v3/.test(read("api/stripe-webhook.js")) && /sync_stripe_subscription_entitlement_v3/.test(read("scripts/reconcile-stripe-subscriptions.js")), "Webhook and reconciliation use period-aware entitlement sync");
  const entitlements = read(`supabase/migrations/${first}`);
  check(/create or replace function public\.reserve_scan_credits\([\s\S]*target_billing_fingerprint text[\s\S]*\)/.test(entitlements), "Old reserve_scan_credits call signature is retained");
  check(!/drop function(?: if exists)? public\.get_scan_credit_balance\s*\(/i.test(entitlements), "Legacy balance RPC is retained during staged rollout");
  check(!/revoke\s+(?:insert|update|delete|all)[\s\S]{0,120}from authenticated/i.test(entitlements), "Entitlement migration does not revoke authenticated table writes");
  check(/get_scan_credit_balance_scoped/.test(read("api/scan-access.js")), "Candidate code uses scoped balance RPC after entitlement migration");

  const revocation = read(`supabase/migrations/${second}`);
  for (const table of [
    "profiles", "cvs", "job_scans", "job_fit_profiles", "usage_events",
    "consent_records", "scan_validation_events", "beta_feedback"
  ]) check(new RegExp(`revoke insert, update on public\\.${table} from authenticated`).test(revocation), `Intended direct writes revoked for ${table}`);
  check(/account_deletion_requests/.test(revocation), "Durable account-deletion state is migrated with write brokers");
  check(/ACCOUNT_DELETION_WORKFLOW_REQUIRED/.test(revocation), "Stale one-shot account deletion fails closed");

  const database = read("api/supabase-db.js");
  check((database.match(/serviceRole: true/g) || []).length >= 8, "Authenticated write actions have service-role server brokers");
  check(/assertOwnedScanResult/.test(read("api/scan-feedback.js")), "Scan feedback verifies result ownership before insertion");
  const checkout = read("api/create-checkout-session.js");
  check(/assertAccountDeletionAllowsCheckout\(user\.id\)/.test(checkout) && /isAccountDeletionAccepted\(userId\)/.test(checkout), "Checkout blocks accepted account deletions");

  const reconciliation = read(`supabase/migrations/${third}`);
  check(/stripe_reconciliation_leases/.test(reconciliation) && /stripe_reconciliation_audit/.test(reconciliation), "Stripe reconciliation lease and audit state are migrated");
  check(/revoke all on public\.stripe_reconciliation_(?:leases|audit) from public, anon, authenticated/.test(reconciliation), "Stripe reconciliation state is service-only");
  check(/sync_stripe_subscription_entitlement/.test(reconciliation), "Atomic Stripe entitlement sync is migrated");

  const priorityPrivileges = read(`supabase/migrations/${fourth}`);
  check(/revoke all privileges on table[\s\S]*priority_plan_settings[\s\S]*priority_plan_roles[\s\S]*priority_plan_events[\s\S]*from authenticated/.test(priorityPrivileges), "Priority Plan authenticated privileges are reset");
  check(/grant select on table[\s\S]*priority_plan_settings[\s\S]*priority_plan_roles[\s\S]*priority_plan_events[\s\S]*to authenticated/.test(priorityPrivileges), "Priority Plan authenticated access is restored as SELECT only");

  const adminGrantIdempotency = read(`supabase/migrations/${fifth}`);
  check(/create unique index[\s\S]*\(user_id, request_id\)[\s\S]*admin_test_credit_grant_v1/i.test(adminGrantIdempotency), "Admin test-credit grants have a concurrency-safe unique identity");
  check(/resolution=ignore-duplicates,return=representation/.test(read("api/admin-validation.js")), "Admin grant endpoint treats the unique conflict as an idempotent replay");
}

function runDatabaseStageChecks(stage) {
  const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
  if (!dbUrl) {
    check(false, "Read-only database stage check", "SUPABASE_DB_URL is required for a non-static stage.");
    return;
  }
  const versions = new Set(readJson(dbUrl, `
    select coalesce(jsonb_agg(version order by version), '[]'::jsonb)
    from supabase_migrations.schema_migrations;
  `));
  const entitlementsApplied = versions.has(ENTITLEMENTS_VERSION);
  const revocationApplied = versions.has(WRITE_REVOCATION_VERSION);
  const reconciliationApplied = versions.has(STRIPE_RECONCILIATION_VERSION);
  const priorityPrivilegesApplied = versions.has(PRIORITY_PRIVILEGE_VERSION);
  const adminGrantIdempotencyApplied = versions.has(ADMIN_GRANT_IDEMPOTENCY_VERSION);

  if (stage === "after-entitlements") {
    check(entitlementsApplied, "Entitlement isolation is applied");
    check(!revocationApplied, "Write revocation is not yet applied", "Deploy and verify broker-capable code before applying it.");
    check(!reconciliationApplied, "Stripe reconciliation controls are not yet applied", "Deploy and verify reconciliation-capable code before applying them.");
    const catalog = readJson(dbUrl, `
      select jsonb_build_object(
        'legacy_balance', to_regprocedure('public.get_scan_credit_balance(uuid,integer,text)') is not null,
        'scoped_balance', to_regprocedure('public.get_scan_credit_balance_scoped(uuid,integer,text,text)') is not null,
        'reserve_signature', to_regprocedure('public.reserve_scan_credits(uuid,text,integer,integer,text,integer,text,text,text)') is not null
      );
    `);
    check(catalog.legacy_balance === true, "Legacy balance RPC remains available to old code");
    check(catalog.scoped_balance === true, "Scoped balance RPC is available to candidate code");
    check(catalog.reserve_signature === true, "Reserve RPC signature remains compatible");
    return;
  }

  if (stage === "post-deployment") {
    check(entitlementsApplied && revocationApplied && reconciliationApplied, "All three staged migrations are recorded as applied");
    check(priorityPrivilegesApplied, "Priority Plan privilege normalization is recorded as applied");
    check(versions.has("20261201190000"), "Durable billing review migration is recorded as applied");
    check(adminGrantIdempotencyApplied, "Admin test-credit grant idempotency is recorded as applied");
    check(versions.has("20261204142419"), "Monthly Pro quota migration is applied before candidate deployment");
    const quotaCatalog = readJson(dbUrl, `select jsonb_build_object(
      'quota', to_regprocedure('public.get_monthly_scan_quota(uuid)') is not null,
      'sync', to_regprocedure('public.sync_stripe_subscription_entitlement_v3(uuid,text,text,text,text,text,timestamptz,boolean,timestamptz,text)') is not null,
      'trigger', exists(select 1 from pg_trigger where tgname='enforce_monthly_scan_quota' and tgenabled='O')
    );`);
    check(quotaCatalog.quota && quotaCatalog.sync && quotaCatalog.trigger, "Monthly quota RPCs and enabled reservation trigger exist");
    const catalog = readJson(dbUrl, `
      select jsonb_build_object(
        'deletion_table', to_regclass('public.account_deletion_requests') is not null,
        'request_rpc', to_regprocedure('public.request_rolesift_account_deletion(uuid,text)') is not null,
        'finalize_rpc', to_regprocedure('public.finalize_rolesift_account_auth_deletion(uuid,text)') is not null,
        'authenticated_finalize', case
          when to_regprocedure('public.finalize_rolesift_account_auth_deletion(uuid,text)') is null then true
          else has_function_privilege('authenticated', 'public.finalize_rolesift_account_auth_deletion(uuid,text)', 'execute')
        end,
        'authenticated_profile_insert', has_table_privilege('authenticated', 'public.profiles', 'insert'),
        'authenticated_feedback_insert', has_table_privilege('authenticated', 'public.scan_validation_events', 'insert'),
        'reconciliation_lease_table', to_regclass('public.stripe_reconciliation_leases') is not null,
        'reconciliation_audit_table', to_regclass('public.stripe_reconciliation_audit') is not null,
        'reconciliation_sync_rpc', to_regprocedure('public.sync_stripe_subscription_entitlement(uuid,text,text,text,text,text,timestamp with time zone)') is not null,
        'billing_review_column', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'subscriptions' and column_name = 'billing_review_required' and is_nullable = 'NO'),
        'billing_review_rpc', to_regprocedure('public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean)') is not null,
        'authenticated_billing_review', case when to_regprocedure('public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean)') is null then true else has_function_privilege('authenticated', 'public.sync_stripe_subscription_entitlement_v2(uuid,text,text,text,text,text,timestamptz,boolean)', 'execute') end,
        'admin_grant_unique_index', to_regclass('public.scan_credit_events_admin_test_grant_once_uidx') is not null,
        'authenticated_reconciliation_sync', case
          when to_regprocedure('public.sync_stripe_subscription_entitlement(uuid,text,text,text,text,text,timestamp with time zone)') is null then true
          else has_function_privilege('authenticated', 'public.sync_stripe_subscription_entitlement(uuid,text,text,text,text,text,timestamp with time zone)', 'execute')
        end,
        'priority_authenticated_select_only',
          has_table_privilege('authenticated', 'public.priority_plan_settings', 'select')
          and not has_table_privilege('authenticated', 'public.priority_plan_settings', 'references')
          and not has_table_privilege('authenticated', 'public.priority_plan_settings', 'trigger')
          and has_table_privilege('authenticated', 'public.priority_plan_roles', 'select')
          and not has_table_privilege('authenticated', 'public.priority_plan_roles', 'references')
          and not has_table_privilege('authenticated', 'public.priority_plan_roles', 'trigger')
          and has_table_privilege('authenticated', 'public.priority_plan_events', 'select')
          and not has_table_privilege('authenticated', 'public.priority_plan_events', 'references')
          and not has_table_privilege('authenticated', 'public.priority_plan_events', 'trigger')
      );
    `);
    check(catalog.deletion_table === true, "Deletion checkpoint table exists");
    check(catalog.request_rpc === true && catalog.finalize_rpc === true, "Deletion workflow RPCs exist");
    check(catalog.authenticated_finalize === false, "Authenticated users cannot finalize account deletion");
    check(catalog.authenticated_profile_insert === false, "Direct authenticated profile insert is denied");
    check(catalog.authenticated_feedback_insert === false, "Direct authenticated scan feedback insert is denied");
    check(catalog.reconciliation_lease_table === true && catalog.reconciliation_audit_table === true, "Stripe reconciliation state tables exist");
    check(catalog.reconciliation_sync_rpc === true, "Stripe reconciliation entitlement sync RPC exists");
    check(catalog.billing_review_column && catalog.billing_review_rpc, "Durable billing hold column and atomic RPC exist");
    check(catalog.authenticated_billing_review === false, "Authenticated users cannot clear billing holds");
    check(catalog.admin_grant_unique_index === true, "Admin test-credit unique index exists");
    check(catalog.authenticated_reconciliation_sync === false, "Authenticated users cannot execute Stripe entitlement sync");
    check(catalog.priority_authenticated_select_only === true, "Priority Plan authenticated grants are SELECT only");
    return;
  }

  check(false, "Deployment stage", `Unsupported stage: ${stage}`);
}

function readJson(dbUrl, sql) {
  const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
  const result = spawnSync(psqlBin, [
    "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`, "-c", sql
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.status !== 0) {
    throw new Error(sanitize(String(result.stderr || result.error?.message || "Read-only database check failed."), dbUrl));
  }
  return JSON.parse(String(result.stdout || "").trim());
}

function parseArgs(argv) {
  const result = { stage: "static", json: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--json") result.json = true;
    else if (argv[index] === "--stage") result.stage = String(argv[++index] || "").trim();
    else throw new Error(`Unknown argument: ${String(argv[index] || "").slice(0, 80)}`);
  }
  assert.ok(["static", "after-entitlements", "post-deployment"].includes(result.stage), "--stage must be static, after-entitlements, or post-deployment");
  return result;
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function check(ok, name, detail = "") {
  results.push({ ok: Boolean(ok), name, ...(detail ? { detail } : {}) });
}

function sanitize(value, secret) {
  return String(value || "").split(secret).join("[redacted-database-url]").replace(/[\r\n\t]+/g, " ").slice(0, 500);
}
