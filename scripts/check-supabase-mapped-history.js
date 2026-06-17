#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { historicalRepairVersions } = require("./check-supabase-production-runbook.js");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const root = path.resolve(__dirname, "..");
const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

const expectedHistoricalLocalOnlyVersions = [
  "20260513120000",
  "20260513130000",
  "20260514100000",
  "20260514110000",
  "20260514120000",
  "20260514130000",
  "20260516100000",
  "20260601090000"
];

main();

function main() {
  assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");
  assert.deepEqual(
    expectedHistoricalLocalOnlyVersions,
    historicalRepairVersions,
    "Mapped-history expected versions must match the reviewed production runbook."
  );

  assertHistoricalVersionsAreStillUnrecorded();
  const state = readJson(catalogQuery());

  assertScanResultsHistoryMapped(state);
  assertApplicationsHistoryMapped(state);
  assertScanEventsHistoryMapped(state);
  assertApplicationPlaybookHistoryMapped(state);

  console.log("Supabase historical migration mapping checks passed.");
}

function assertHistoricalVersionsAreStillUnrecorded() {
  const localVersions = readLocalMigrationVersions();
  const remoteVersions = new Set(readJson("select coalesce(jsonb_agg(version order by version), '[]'::jsonb) from supabase_migrations.schema_migrations;"));
  const localOnlyVersions = localVersions.filter((version) => !remoteVersions.has(version));
  const missingHistorical = expectedHistoricalLocalOnlyVersions.filter((version) => localOnlyVersions.includes(version));

  assert.deepEqual(
    missingHistorical,
    expectedHistoricalLocalOnlyVersions,
    `Expected historical migrations are no longer all local-only. Re-run the post-repair checks instead.\nExpected: ${expectedHistoricalLocalOnlyVersions.join(", ")}\nActual:   ${missingHistorical.join(", ")}`
  );
}

function assertScanResultsHistoryMapped(state) {
  assertTable(state, "scan_results", { rls: true });
  assertColumns(state, "scan_results", [
    "job_description_hash",
    "role_category",
    "sector",
    "seniority_level",
    "scan_level",
    "overall_score",
    "education_score",
    "skills_score",
    "experience_score",
    "seniority_score",
    "competition_risk",
    "application_roi",
    "recommended_action",
    "matched_skills",
    "missing_skills",
    "transferable_skills",
    "hard_blockers",
    "soft_risks",
    "cv_improvement_suggestions",
    "uncertainty_flags",
    "updated_at",
    "risk_score",
    "application_roi_score",
    "score_explanation_inputs",
    "source_mode",
    "source_domain",
    "source_url",
    "restricted_source",
    "eligible_for_shared_job_inventory",
    "description_state",
    "scan_quality",
    "extraction_method",
    "recommendation",
    "red_flags",
    "tailoring_suggestions",
    "result_summary",
    "private_to_user",
    "deleted_at"
  ]);
  assertConstraints(state, "scan_results", [
    "scan_results_job_description_hash_check",
    "scan_results_scan_level_check",
    "scan_results_seniority_level_check",
    "scan_results_recommended_action_check",
    "scan_results_structured_scores_check",
    "scan_results_structured_json_shapes_check",
    "scan_results_structured_text_length_check",
    "scan_results_scoring_outputs_check",
    "scan_results_source_mode_check",
    "scan_results_source_policy_text_length_check",
    "scan_results_private_history_state_check",
    "scan_results_private_history_json_check",
    "scan_results_private_history_text_check"
  ]);
  assertIndexes(state, "scan_results", [
    "scan_results_user_scan_level_created_at_idx",
    "scan_results_user_role_category_idx",
    "scan_results_missing_skills_gin_idx",
    "scan_results_recommended_action_idx",
    "scan_results_source_policy_idx",
    "scan_results_private_history_idx"
  ]);
  assertTriggers(state, "scan_results", ["set_scan_results_updated_at"]);
  assertPolicies(state, "scan_results", [
    ["scan_results_select_own", "SELECT", "authenticated"],
    ["scan_results_delete_own", "DELETE", "authenticated"]
  ]);
  assertFunctionExists(state, "set_updated_at", "");
  assertTablePrivileges(state, "scan_results", "authenticated", {
    SELECT: true,
    DELETE: true,
    INSERT: false,
    UPDATE: false,
    TRUNCATE: false
  });
  assertTablePrivileges(state, "scan_results", "anon", {
    SELECT: false,
    INSERT: false,
    UPDATE: false,
    DELETE: false
  });
  assertTablePrivileges(state, "scan_results", "service_role", {
    SELECT: true,
    INSERT: true,
    UPDATE: true,
    DELETE: true
  });
}

function assertApplicationsHistoryMapped(state) {
  assertTable(state, "applications", { rls: true });
  assertColumns(state, "applications", [
    "id",
    "user_id",
    "scan_result_id",
    "job_title",
    "company",
    "source_url",
    "source_domain",
    "score",
    "recommendation",
    "current_stage",
    "status",
    "application_date",
    "deadline",
    "notes",
    "next_step",
    "next_step_date",
    "created_at",
    "updated_at",
    "deleted_at"
  ]);
  assertConstraints(state, "applications", [
    "applications_job_title_text_check",
    "applications_company_text_check",
    "applications_source_url_text_check",
    "applications_source_domain_text_check",
    "applications_score_check",
    "applications_recommendation_text_check",
    "applications_stage_check",
    "applications_status_check",
    "applications_notes_text_check",
    "applications_next_step_text_check"
  ]);
  assertIndexes(state, "applications", [
    "applications_user_id_idx",
    "applications_user_stage_idx",
    "applications_user_created_at_idx",
    "applications_scan_result_idx",
    "applications_user_scan_result_active_uidx"
  ]);
  assertTriggers(state, "applications", ["set_applications_updated_at"]);
  assertPolicies(state, "applications", [
    ["applications_select_own", "SELECT", "authenticated"],
    ["applications_insert_own", "INSERT", "authenticated"],
    ["applications_update_own", "UPDATE", "authenticated"]
  ]);
  assertTablePrivileges(state, "applications", "authenticated", {
    SELECT: true,
    INSERT: false,
    UPDATE: false,
    DELETE: false,
    TRUNCATE: false
  });
  assertTablePrivileges(state, "applications", "anon", {
    SELECT: false,
    INSERT: false,
    UPDATE: false,
    DELETE: false
  });
  assertTablePrivileges(state, "applications", "service_role", {
    SELECT: true,
    INSERT: true,
    UPDATE: true,
    DELETE: true
  });
}

function assertScanEventsHistoryMapped(state) {
  assertTable(state, "scan_events", { rls: true });
  assertColumns(state, "scan_events", [
    "id",
    "user_id",
    "scan_id",
    "request_id",
    "event_type",
    "provider",
    "source_domain",
    "scan_level",
    "status",
    "error_code",
    "metadata",
    "event_at",
    "created_at"
  ]);
  assertConstraints(state, "scan_events", [
    "scan_events_text_length_check",
    "scan_events_metadata_safe_shape_check"
  ]);
  assertIndexes(state, "scan_events", [
    "scan_events_user_created_at_idx",
    "scan_events_request_idx",
    "scan_events_scan_idx",
    "scan_events_event_type_created_at_idx",
    "scan_events_source_scan_level_created_at_idx"
  ]);
  assertFunctionExists(state, "rolesift_jsonb_has_forbidden_scan_event_key", "payload jsonb");
  assertTablePrivileges(state, "scan_events", "authenticated", {
    SELECT: false,
    INSERT: false,
    UPDATE: false,
    DELETE: false
  });
  assertTablePrivileges(state, "scan_events", "anon", {
    SELECT: false,
    INSERT: false,
    UPDATE: false,
    DELETE: false
  });
  assertTablePrivileges(state, "scan_events", "service_role", {
    SELECT: true,
    INSERT: true,
    UPDATE: true,
    DELETE: true
  });
}

function assertApplicationPlaybookHistoryMapped(state) {
  assertTable(state, "application_playbook_steps", { rls: true });
  assertColumns(state, "application_playbook_steps", [
    "id",
    "user_id",
    "context_type",
    "context_id",
    "step_key",
    "status",
    "created_at",
    "updated_at"
  ]);
  assertConstraints(state, "application_playbook_steps", [
    "application_playbook_steps_context_type_check",
    "application_playbook_steps_step_key_check",
    "application_playbook_steps_status_check"
  ]);
  assertIndexes(state, "application_playbook_steps", [
    "application_playbook_steps_user_context_step_uidx",
    "application_playbook_steps_user_context_idx"
  ]);
  assertTriggers(state, "application_playbook_steps", ["set_application_playbook_steps_updated_at"]);
  assertPolicies(state, "application_playbook_steps", [
    ["application_playbook_steps_select_own", "SELECT", "authenticated"]
  ]);
  assertTablePrivileges(state, "application_playbook_steps", "authenticated", {
    SELECT: true,
    INSERT: true,
    UPDATE: true,
    DELETE: true,
    TRUNCATE: true
  });
  assertTablePrivileges(state, "application_playbook_steps", "anon", {
    SELECT: false,
    INSERT: false,
    UPDATE: false,
    DELETE: false
  });
  assertTablePrivileges(state, "application_playbook_steps", "service_role", {
    SELECT: true,
    INSERT: true,
    UPDATE: true,
    DELETE: true
  });
}

function assertTable(state, tableName, expected) {
  const table = state.tables.find((entry) => entry.table === tableName);
  assert.ok(table, `${tableName} table is missing.`);
  assert.equal(table.rls, expected.rls, `${tableName} RLS state differs from the mapped migration.`);
}

function assertColumns(state, tableName, expectedColumns) {
  const actual = new Set(state.columns.filter((entry) => entry.table === tableName).map((entry) => entry.column));
  const missing = expectedColumns.filter((column) => !actual.has(column));
  assert.deepEqual(missing, [], `${tableName} missing column(s): ${missing.join(", ")}`);
}

function assertConstraints(state, tableName, expectedConstraints) {
  const actual = new Set(state.constraints.filter((entry) => entry.table === tableName).map((entry) => entry.constraint));
  const missing = expectedConstraints.filter((constraint) => !actual.has(constraint));
  assert.deepEqual(missing, [], `${tableName} missing constraint(s): ${missing.join(", ")}`);
}

function assertIndexes(state, tableName, expectedIndexes) {
  const actual = new Set(state.indexes.filter((entry) => entry.table === tableName).map((entry) => entry.index));
  const missing = expectedIndexes.filter((index) => !actual.has(index));
  assert.deepEqual(missing, [], `${tableName} missing index(es): ${missing.join(", ")}`);
}

function assertTriggers(state, tableName, expectedTriggers) {
  const actual = new Set(state.triggers.filter((entry) => entry.table === tableName).map((entry) => entry.trigger));
  const missing = expectedTriggers.filter((trigger) => !actual.has(trigger));
  assert.deepEqual(missing, [], `${tableName} missing trigger(s): ${missing.join(", ")}`);
}

function assertPolicies(state, tableName, expectedPolicies) {
  const actual = state.policies.filter((entry) => entry.table === tableName);
  for (const [policyName, command, role] of expectedPolicies) {
    assert.ok(
      actual.some((policy) =>
        policy.policy === policyName &&
        policy.command === command &&
        Array.isArray(policy.roles) &&
        policy.roles.includes(role)
      ),
      `${tableName} missing ${command} policy ${policyName} for ${role}.`
    );
  }
}

function assertFunctionExists(state, functionName, args) {
  assert.ok(
    state.functions.some((entry) => entry.name === functionName && entry.args === args),
    `Function ${functionName}(${args}) is missing.`
  );
}

function assertTablePrivileges(state, tableName, role, expectedPrivileges) {
  const actual = state.tablePrivileges.find((entry) => entry.table === tableName && entry.role === role);
  assert.ok(actual, `${tableName} privilege row for ${role} is missing.`);

  for (const [privilege, expected] of Object.entries(expectedPrivileges)) {
    assert.equal(
      actual[privilege],
      expected,
      `${role}.${tableName} ${privilege} privilege should be ${expected}.`
    );
  }
}

function readLocalMigrationVersions() {
  return fs.readdirSync(path.join(root, "supabase", "migrations"))
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14))
    .sort();
}

function readJson(query) {
  const result = spawnSync(psqlBin, [
    "-X",
    "-A",
    "-t",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c",
    query
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "psql query failed")));
  }

  return JSON.parse(String(result.stdout || "").trim());
}

function catalogQuery() {
  return `
    with target_tables(table_name) as (
      values
        ('scan_results'),
        ('applications'),
        ('scan_events'),
        ('application_playbook_steps')
    ),
    target_roles(role_name) as (
      values ('anon'), ('authenticated'), ('service_role')
    ),
    target_functions(function_name) as (
      values
        ('set_updated_at'),
        ('rolesift_jsonb_has_forbidden_scan_event_key')
    )
    select jsonb_build_object(
      'tables', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', c.relname,
          'rls', c.relrowsecurity
        ) order by c.relname), '[]'::jsonb)
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        join target_tables t on t.table_name = c.relname
        where n.nspname = 'public'
          and c.relkind = 'r'
      ),
      'columns', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', table_name,
          'column', column_name
        ) order by table_name, ordinal_position), '[]'::jsonb)
        from information_schema.columns
        where table_schema = 'public'
          and table_name in (select table_name from target_tables)
      ),
      'constraints', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', rel.relname,
          'constraint', con.conname
        ) order by rel.relname, con.conname), '[]'::jsonb)
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace n on n.oid = rel.relnamespace
        where n.nspname = 'public'
          and rel.relname in (select table_name from target_tables)
          and con.contype = 'c'
      ),
      'indexes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', tab.relname,
          'index', idx.relname
        ) order by tab.relname, idx.relname), '[]'::jsonb)
        from pg_index ix
        join pg_class tab on tab.oid = ix.indrelid
        join pg_class idx on idx.oid = ix.indexrelid
        join pg_namespace n on n.oid = tab.relnamespace
        where n.nspname = 'public'
          and tab.relname in (select table_name from target_tables)
      ),
      'triggers', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', c.relname,
          'trigger', tg.tgname
        ) order by c.relname, tg.tgname), '[]'::jsonb)
        from pg_trigger tg
        join pg_class c on c.oid = tg.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname in (select table_name from target_tables)
          and not tg.tgisinternal
      ),
      'policies', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', tablename,
          'policy', policyname,
          'command', cmd,
          'roles', roles
        ) order by tablename, policyname), '[]'::jsonb)
        from pg_policies
        where schemaname = 'public'
          and tablename in (select table_name from target_tables)
      ),
      'functions', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', p.proname,
          'args', pg_get_function_identity_arguments(p.oid)
        ) order by p.proname, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb)
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in (select function_name from target_functions)
      ),
      'tablePrivileges', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'table', t.table_name,
          'role', r.role_name,
          'SELECT', has_table_privilege(r.role_name, format('public.%I', t.table_name), 'select'),
          'INSERT', has_table_privilege(r.role_name, format('public.%I', t.table_name), 'insert'),
          'UPDATE', has_table_privilege(r.role_name, format('public.%I', t.table_name), 'update'),
          'DELETE', has_table_privilege(r.role_name, format('public.%I', t.table_name), 'delete'),
          'TRUNCATE', has_table_privilege(r.role_name, format('public.%I', t.table_name), 'truncate')
        ) order by t.table_name, r.role_name), '[]'::jsonb)
        from target_tables t
        cross join target_roles r
        where to_regclass(format('public.%I', t.table_name)) is not null
      )
    );
  `;
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgresql:", "postgres:"].includes(parsed.protocol) && parsed.hostname;
  } catch {
    return false;
  }
}

function redact(value) {
  return value.replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]");
}
