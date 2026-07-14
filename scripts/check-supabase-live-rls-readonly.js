#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");

const result = spawnSync(psqlBin, [
  "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1",
  `--dbname=${dbUrl}`,
  "-c", rlsProbeSql()
], {
  encoding: "utf8",
  env: process.env,
  maxBuffer: 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"]
});

if (result.status !== 0) {
  throw new Error(redact(String(result.stderr || "read-only RLS probe failed")));
}

const probes = String(result.stdout || "")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.startsWith("{"))
  .map((line) => JSON.parse(line));

assert.equal(probes.length, 2, "Expected read-only RLS results for two distinct production users.");
for (const probe of probes) {
  assert.equal(probe.ownProfiles, 1, `Subject ${probe.subject} could not read exactly its own profile.`);
  const leakedTables = Object.entries(probe.crossUserRows || {})
    .filter(([, count]) => Number(count) !== 0)
    .map(([table]) => table);
  assert.deepEqual(leakedTables, [], `Subject ${probe.subject} could read cross-user rows from: ${leakedTables.join(", ")}`);
}

console.log("Live production two-user read-only RLS checks passed.");

function rlsProbeSql() {
  return `
    begin read only;

    select set_config(
      'rolesift.rls_claims_a',
      coalesce((
        select jsonb_build_object(
          'sub', profile.user_id::text,
          'email', users.email,
          'role', 'authenticated'
        )::text
        from public.profiles profile
        join auth.users users on users.id = profile.user_id
        order by profile.user_id
        limit 1
      ), ''),
      true
    ) <> '';

    select set_config(
      'rolesift.rls_claims_b',
      coalesce((
        select jsonb_build_object(
          'sub', profile.user_id::text,
          'email', users.email,
          'role', 'authenticated'
        )::text
        from public.profiles profile
        join auth.users users on users.id = profile.user_id
        where profile.user_id <> (current_setting('rolesift.rls_claims_a')::jsonb ->> 'sub')::uuid
        order by profile.user_id
        limit 1
      ), ''),
      true
    ) <> '';

    set local role authenticated;
    select set_config('request.jwt.claim.sub', current_setting('rolesift.rls_claims_a')::jsonb ->> 'sub', true) <> '';
    select set_config('request.jwt.claim.email', current_setting('rolesift.rls_claims_a')::jsonb ->> 'email', true) <> '';
    select set_config('request.jwt.claims', current_setting('rolesift.rls_claims_a'), true) <> '';
    ${subjectProbeSql("a")}

    reset role;
    set local role authenticated;
    select set_config('request.jwt.claim.sub', current_setting('rolesift.rls_claims_b')::jsonb ->> 'sub', true) <> '';
    select set_config('request.jwt.claim.email', current_setting('rolesift.rls_claims_b')::jsonb ->> 'email', true) <> '';
    select set_config('request.jwt.claims', current_setting('rolesift.rls_claims_b'), true) <> '';
    ${subjectProbeSql("b")}

    rollback;
  `;
}

function subjectProbeSql(subject) {
  return `
    select jsonb_build_object(
      'subject', '${subject}',
      'ownProfiles', (select count(*) from public.profiles where user_id = auth.uid()),
      'crossUserRows', jsonb_build_object(
        'profiles', (select count(*) from public.profiles where user_id <> auth.uid()),
        'job_fit_profiles', (select count(*) from public.job_fit_profiles where user_id <> auth.uid()),
        'scan_credit_events', (select count(*) from public.scan_credit_events where user_id <> auth.uid()),
        'scan_results', (select count(*) from public.scan_results where user_id <> auth.uid()),
        'applications', (select count(*) from public.applications where user_id <> auth.uid()),
        'application_playbook_steps', (select count(*) from public.application_playbook_steps where user_id <> auth.uid()),
        'beta_access', (select count(*) from public.beta_access where lower(email) <> lower(coalesce(auth.jwt() ->> 'email', ''))),
        'beta_trials', (select count(*) from public.beta_trials where user_id <> auth.uid()),
        'invite_code_redemptions', (select count(*) from public.invite_code_redemptions where user_id <> auth.uid()),
        'subscriptions', (select count(*) from public.subscriptions where user_id <> auth.uid()),
        'cvs', (select count(*) from public.cvs where user_id <> auth.uid()),
        'job_scans', (select count(*) from public.job_scans where user_id <> auth.uid()),
        'usage_events', (select count(*) from public.usage_events where user_id <> auth.uid()),
        'consent_records', (select count(*) from public.consent_records where user_id <> auth.uid()),
        'scan_validation_events', (select count(*) from public.scan_validation_events where user_id <> auth.uid()),
        'beta_feedback', (select count(*) from public.beta_feedback where user_id <> auth.uid())
      )
    )::text;
  `;
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgresql:", "postgres:"].includes(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function redact(value) {
  return String(value || "").replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]");
}
