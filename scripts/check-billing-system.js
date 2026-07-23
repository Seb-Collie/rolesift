#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  DEFAULT_BILLING_MODE,
  DEFAULT_BETA_USER_MIGRATION_POLICY,
  EXPECTED_STRIPE_PLAN_PRICE_DETAILS,
  PLAN_ENTITLEMENTS,
  getBetaUserMigrationPolicy,
  getBillingMode,
  getBillingModeConfig
} = require("../api/billing-config");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  check("billing mode safely defaults to beta when missing or invalid", () => {
    assert.equal(DEFAULT_BILLING_MODE, "beta");
    assert.equal(getBillingMode({}), "beta");
    assert.equal(getBillingMode({ BILLING_MODE: "surprise" }), "beta");
    assert.deepEqual(getBillingModeConfig({ BILLING_MODE: "surprise" }), {
      requestedMode: "surprise",
      mode: "beta",
      valid: false,
      checkoutAvailable: false
    });
    assert.equal(getBillingMode({ BILLING_MODE: " live " }), "live");
  });

  check("one server entitlement map owns every paid Stripe plan and feature limit", () => {
    assert.deepEqual(Object.keys(PLAN_ENTITLEMENTS).sort(), ["beta", "beta_pro", "free", "plus", "pro", "starter"]);
    assert.deepEqual(PLAN_ENTITLEMENTS.starter.allowedScanTypes, ["quick", "full"]);
    assert.deepEqual(PLAN_ENTITLEMENTS.plus.allowedScanTypes, ["quick", "full", "deep"]);
    assert.equal(PLAN_ENTITLEMENTS.plus.applicationStrategyScansAllowed, 2);
    assert.equal(PLAN_ENTITLEMENTS.pro.applicationStrategyScansAllowed, null);
    assert.equal(PLAN_ENTITLEMENTS.starter.recurringCreditAllowance, 30);
    assert.equal(PLAN_ENTITLEMENTS.plus.recurringCreditAllowance, 60);
    assert.equal(PLAN_ENTITLEMENTS.pro.recurringCreditAllowance, 100);
    assert.deepEqual(EXPECTED_STRIPE_PLAN_PRICE_DETAILS, {
      starter: { currency: "gbp", unitAmount: 499, interval: "month" },
      plus: { currency: "gbp", unitAmount: 899, interval: "month" },
      pro: { currency: "gbp", unitAmount: 1499, interval: "month" }
    });
  });

  check("beta migration policy preserves credits by default and supports review without deletion", () => {
    assert.equal(DEFAULT_BETA_USER_MIGRATION_POLICY, "preserve");
    assert.equal(getBetaUserMigrationPolicy({}), "preserve");
    assert.equal(getBetaUserMigrationPolicy({ BETA_USER_MIGRATION_POLICY: "invalid" }), "preserve");
    assert.equal(getBetaUserMigrationPolicy({ BETA_USER_MIGRATION_POLICY: "manual_review" }), "manual_review");
  });

  check("beta pricing UI and direct checkout remain launch-gated", () => {
    const app = read("site/app.js");
    const checkout = read("api/create-checkout-session.js");
    assert.match(app, /Available at launch/);
    assert.match(app, /billingMode === "beta"/);
    assert.match(checkout, /getBillingMode\(\) === "live"/);
    assert.match(checkout, /CHECKOUT_DISABLED_FOR_LIMITED_ACCESS/);
  });

  check("live checkout accepts only server plans and creates a fresh Stripe session", () => {
    const checkout = read("api/create-checkout-session.js");
    assert.match(checkout, /getPlanPriceId\(plan\)/);
    assert.match(checkout, /rejectClientSuppliedBillingFields\(payload\)/);
    assert.match(checkout, /stripe\.checkout\.sessions\.create\(checkoutParams\)/);
    assert.doesNotMatch(checkout, /findOpenCheckoutSession/);
    assert.doesNotMatch(checkout, /rolesift_checkout_v1/);
  });

  check("webhook uses raw signed bodies, authoritative reads and paid-invoice idempotency", () => {
    const webhook = read("api/stripe-webhook.js");
    for (const type of [
      "checkout.session.completed",
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      "invoice.paid",
      "invoice.payment_failed",
      "charge.refunded"
    ]) assert.ok(webhook.includes(type), `missing ${type}`);
    assert.match(webhook, /constructEvent\(\s*rawBody,/);
    assert.match(webhook, /retrieveStripeSubscription/);
    assert.match(webhook, /rpc\/apply_stripe_invoice_payment/);
    assert.doesNotMatch(webhook, /success_url[\s\S]{0,120}credit/i);
  });

  check("database migration records grants, locks spending/redemption and enforces RLS", () => {
    const migration = read("supabase/migrations/20260722210000_complete_billing_lifecycle.sql");
    assert.match(migration, /create table if not exists public\.billing_credit_ledger/);
    assert.match(migration, /billing_credit_ledger_invoice_paid_uidx/);
    assert.match(migration, /create or replace function public\.apply_stripe_invoice_payment/);
    assert.match(migration, /target_invoice_plan text/);
    assert.match(migration, /alter table public\.billing_credit_ledger enable row level security/);
    assert.match(migration, /revoke all on public\.billing_credit_ledger from public, anon, authenticated/);
    assert.match(migration, /using \(auth\.uid\(\) = user_id\)/);
    assert.match(migration, /INVITE_ACCOUNT_NOT_VERIFIED/);
    assert.match(migration, /INVITE_ACCOUNT_ALREADY_REDEEMED/);
    assert.match(migration, /pg_advisory_xact_lock/);

    const atomicCredits = read("supabase/migrations/20260720193000_isolate_scan_credit_entitlements.sql");
    assert.match(atomicCredits, /pg_advisory_xact_lock\(hashtext\(target_user_id::text\)::bigint\)/);
    assert.match(atomicCredits, /raise exception 'SCAN_LIMIT_REACHED'/);
  });

  check("backend scan authorization uses the central entitlement map", () => {
    const access = read("api/scan-access.js");
    const analyze = read("api/analyze-job.js");
    assert.match(access, /PLAN_ENTITLEMENTS/);
    assert.match(access, /allowanceAllowsScanType/);
    assert.match(analyze, /canRunScan\(/);
    assert.match(analyze, /reserveScanCredits\(/);
  });

  check("environment template has safe controls and no real payment secrets", () => {
    const env = read(".env.example");
    assert.match(env, /^BILLING_MODE=beta$/m);
    assert.match(env, /^BETA_USER_MIGRATION_POLICY=preserve$/m);
    assert.match(env, /^PAID_CHECKOUT_ENABLED=false$/m);
    assert.match(env, /^PUBLIC_PAID_CHECKOUT_ENABLED=false$/m);
    assert.doesNotMatch(env, /sk_(?:test|live)_/);
    assert.doesNotMatch(env, /whsec_[A-Za-z0-9]/);
    assert.doesNotMatch(env, /price_[A-Za-z0-9]/);
  });

  check("billing launch, test, rollback and audit runbooks are present", () => {
    for (const file of [
      "docs/billing-stripe-test-setup.md",
      "docs/billing-vercel-configuration.md",
      "docs/paid-launch-runbook.md",
      "docs/billing-rollback-runbook.md",
      "docs/billing-audit-summary.md"
    ]) assert.equal(fs.existsSync(path.join(ROOT, file)), true, `${file} is missing`);
  });

  console.log(`Billing system checks passed (${passed}/10).`);
}

function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}
