#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

checkVercelRouteHeaders();
checkSensitiveAuthBroker();
checkAccountDeletion();
checkCompleteExport();
checkWriteBroker();
console.log("PASS security and data control checks");

function checkVercelRouteHeaders() {
  const config = JSON.parse(read("vercel.json"));
  const rule = config.routes.find((route) => route.src === "/(.*)" && route.continue === true);
  assert.ok(rule, "actual Vercel routes must include a continuing global security-header rule");
  for (const key of [
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "X-Frame-Options",
    "Permissions-Policy",
    "Content-Security-Policy"
  ]) assert.ok(rule.headers?.[key], `Vercel route security headers must include ${key}`);
  const csp = rule.headers["Content-Security-Policy"];
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /script-src 'self'(?:;|$)/);
  assert.match(csp, /style-src 'self'(?:;|$)/);
  assert.doesNotMatch(csp, /'unsafe-inline'/);
}

function checkSensitiveAuthBroker() {
  const auth = read("api/auth-routes.js");
  const helper = read("api/supabase-auth.js");
  const client = read("site/supabase-client.js");
  const app = read("site/app.js");
  assert.match(helper, /async function verifySupabasePassword/);
  assert.match(helper, /grant_type=password/);
  assert.match(auth, /action === "update-user"/);
  assert.match(auth, /await verifySupabasePassword\(user,/);
  assert.match(client, /fetch\("\/api\/auth\/update-user"/);
  const updateClient = client.slice(client.indexOf("async function updateUserProfile"), client.indexOf("window.RoleSiftAuth"));
  assert.doesNotMatch(updateClient, /auth\/v1\/user/);
  assert.match(app, /Enter your current password to change your email or password/);
  assert.match(app, /currentPassword: currentPassword \|\| undefined/);
  assert.match(app, /if \(newPw \|\| emailVal !== \(user\?\.email \|\| ""\)\)[\s\S]*profileCurrentPassword[\s\S]*profileNewPassword/);
}

function checkAccountDeletion() {
  const privacy = read("api/privacy-controls.js");
  const workflow = read("api/account-deletion.js");
  const app = read("site/app.js");
  const settings = read("site/settings.html");
  const server = read("server.js");
  const privacyNotice = read("site/privacy-policy.html");
  const support = read("site/contact-support.html");
  const migration = read("supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql");
  assert.match(server, /url\.pathname === "\/api\/delete-account"/);
  assert.match(privacy, /body\.confirmation !== "DELETE"/);
  assert.match(privacy, /await verifySupabasePassword\(user,/);
  assert.match(privacy, /createAccountDeletionRequest[\s\S]*markAccountDeletionReauthenticated[\s\S]*processAccountDeletion/);
  assert.match(workflow, /billing_closure_pending[\s\S]*database_deletion_pending[\s\S]*auth_deletion_pending/);
  assert.match(workflow, /idempotencyKey: `rolesift-account-delete-\$\{request\.id\}-\$\{deletionCustomerId\}`/);
  assert.match(workflow, /MAX_AUTOMATIC_ATTEMPTS = 5/);
  assert.match(workflow, /account_deletion_manual_review/);
  assert.match(settings, /id="deleteAccountCurrentPassword"/);
  assert.match(app, /window\.prompt\("This permanently deletes your RoleSift account\. Type DELETE to continue\."\)/);
  assert.match(app, /requestPrivacyControl\(token, "\/api\/delete-account", "DELETE"/);
  assert.match(app, /result\?\.deletion && result\.deletion\.completed !== true/);
  assert.match(app, /Deletion request accepted/);
  assert.match(migration, /create table if not exists public\.account_deletion_requests/);
  assert.match(migration, /create or replace function public\.prepare_rolesift_account_auth_deletion/);
  assert.match(migration, /create or replace function public\.finalize_rolesift_account_auth_deletion/);
  assert.match(migration, /delete from public\.beta_feedback[\s\S]*delete from public\.stripe_webhook_events/);
  assert.match(migration, /delete from auth\.users where id = deletion_request\.subject_id/);
  assert.match(migration, /revoke all on public\.account_deletion_requests from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.finalize_rolesift_account_auth_deletion\(uuid, text\) from public, anon, authenticated/);
  assert.match(privacyNotice, /Last updated 31 July 2026/);
  assert.match(privacyNotice, /delete the full RoleSift account through Settings/i);
  assert.match(privacyNotice, /does not promise deletion of records Stripe or another provider must retain/i);
  assert.match(support, /For account deletion, use the self-service control in Settings first/);
  assert.match(support, /Do not send passwords or authentication tokens/);
}

function checkCompleteExport() {
  const database = read("api/supabase-db.js");
  for (const table of [
    "application_playbook_steps",
    "scan_validation_events",
    "beta_feedback",
    "beta_trials",
    "invite_code_redemptions",
    "scan_events",
    "operational_error_events",
    "stripe_webhook_events",
    "extension_auth_code_exchanges",
    "beta_access"
  ]) assert.match(database, new RegExp(table), `privacy export must include ${table}`);
  assert.match(database, /safeReadOwnedRows\(req, "operational_error_events", user\.id, true\)/);
  assert.match(database, /safeReadEmailRows\(req, "beta_access", user\.email\)/);
}

function checkWriteBroker() {
  const beta = read("api/beta-feedback.js");
  const scan = read("api/scan-feedback.js");
  const migration = read("supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql");
  assert.match(beta, /Authorization": `Bearer \$\{serviceRoleKey\}`/);
  assert.match(scan, /await assertOwnedScanResult\(row\.scan_result_id, user\.id\)/);
  assert.match(scan, /Authorization": `Bearer \$\{serviceRoleKey\}`/);
  for (const table of [
    "profiles",
    "cvs",
    "job_scans",
    "job_fit_profiles",
    "usage_events",
    "consent_records",
    "scan_validation_events",
    "beta_feedback"
  ]) assert.match(migration, new RegExp(`revoke insert, update on public\\.${table} from authenticated`));
}
