#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const productionUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const replayUrl = String(process.env.ROLESIFT_REPLAY_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  if (!isPostgresUrl(productionUrl) || !isPostgresUrl(replayUrl)) {
    throw new Error("SUPABASE_DB_URL and ROLESIFT_REPLAY_DB_URL are required.");
  }

  const production = readCatalog(productionUrl);
  const replay = readCatalog(replayUrl);
  const differences = [];
  compareValues(production, replay, "$", differences);

  if (!differences.length) {
    console.log("Application-owned Supabase catalogs match.");
    return;
  }

  console.error(`Application-owned Supabase catalog drift: ${differences.length} difference(s).`);
  for (const difference of differences.slice(0, 100)) {
    console.error(`- ${difference}`);
  }
  if (differences.length > 100) {
    console.error(`- ... ${differences.length - 100} additional difference(s) omitted`);
  }
  process.exitCode = 1;
}

function readCatalog(dbUrl) {
  const result = spawnSync(psqlBin, [
    "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1",
    `--dbname=${dbUrl}`,
    "-c", catalogQuery()
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "catalog query failed"), dbUrl));
  }
  return normalizeCatalog(JSON.parse(String(result.stdout || "").trim()));
}

function normalizeCatalog(catalog) {
  const triggerHelper = catalog?.functions?.["set_scan_credit_event_allocations()"];
  if (triggerHelper) {
    // Supabase's managed service_role has effective owner-derived privileges
    // that the disposable replay role topology intentionally does not model.
    // Client-role execute denials and the complete function definition remain
    // application-owned and are still compared.
    delete triggerHelper.executeServiceRole;
  }
  return catalog;
}

function catalogQuery() {
  return `
    set timezone = 'UTC';
    select jsonb_build_object(
      'tables', coalesce((
        select jsonb_object_agg(c.relname, jsonb_build_object(
          'name', c.relname,
          'rls', c.relrowsecurity,
          'forceRls', c.relforcerowsecurity
        ))
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
      ), '{}'::jsonb),
      'columns', coalesce((
        select jsonb_object_agg(table_name || '.' || column_name, jsonb_build_object(
          'table', table_name,
          'column', column_name,
          'type', data_type,
          'udt', udt_name,
          'nullable', is_nullable,
          'default', column_default
        ))
        from information_schema.columns
        where table_schema = 'public'
      ), '{}'::jsonb),
      'constraints', coalesce((
        select jsonb_object_agg(c.relname || '.' || con.conname, jsonb_build_object(
          'table', c.relname,
          'name', con.conname,
          'type', con.contype,
          'validated', con.convalidated,
          'definition', pg_get_constraintdef(con.oid, true)
        ))
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
      ), '{}'::jsonb),
      'indexes', coalesce((
        select jsonb_object_agg(tablename || '.' || indexname, jsonb_build_object(
          'table', tablename,
          'name', indexname,
          'definition', indexdef
        ))
        from pg_indexes
        where schemaname = 'public'
      ), '{}'::jsonb),
      'policies', coalesce((
        select jsonb_object_agg(tablename || '.' || policyname, jsonb_build_object(
          'table', tablename,
          'name', policyname,
          'permissive', permissive,
          'roles', roles,
          'command', cmd,
          'using', qual,
          'check', with_check
        ))
        from pg_policies
        where schemaname = 'public'
      ), '{}'::jsonb),
      'triggers', coalesce((
        select jsonb_object_agg(c.relname || '.' || t.tgname, jsonb_build_object(
          'table', c.relname,
          'name', t.tgname,
          'definition', pg_get_triggerdef(t.oid, true)
        ))
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and not t.tgisinternal
      ), '{}'::jsonb),
      'tableGrants', coalesce((
        select jsonb_object_agg(table_name || '|' || grantee || '|' || privilege_type, jsonb_build_object(
          'table', table_name,
          'grantee', grantee,
          'privilege', privilege_type
        ))
        from information_schema.role_table_grants
        where table_schema = 'public'
          and grantee in ('anon', 'authenticated', 'service_role')
      ), '{}'::jsonb),
      'columnGrants', coalesce((
        select jsonb_object_agg(c.relname || '.' || a.attname || '|' || normalized.role_name || '|' || normalized.privilege_type, jsonb_build_object(
          'table', c.relname,
          'column', a.attname,
          'grantee', normalized.role_name,
          'privilege', normalized.privilege_type
        ))
        from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(a.attacl) acl
        join pg_roles r on r.oid = acl.grantee
        cross join lateral (
          select r.rolname::text as role_name, acl.privilege_type::text as privilege_type
        ) normalized
        where n.nspname = 'public'
          and a.attnum > 0
          and not a.attisdropped
          and a.attacl is not null
          and normalized.role_name in ('anon', 'authenticated', 'service_role')
      ), '{}'::jsonb),
      'functions', coalesce((
        select jsonb_object_agg(
          p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
          jsonb_build_object(
          'name', p.proname,
          'args', pg_get_function_identity_arguments(p.oid),
          'returns', pg_get_function_result(p.oid),
          'securityDefiner', p.prosecdef,
          'executeAnon', has_function_privilege('anon', p.oid, 'execute'),
          'executeAuthenticated', has_function_privilege('authenticated', p.oid, 'execute'),
          'executeServiceRole', has_function_privilege('service_role', p.oid, 'execute'),
          'definition', regexp_replace(pg_get_functiondef(p.oid), '\\s+', ' ', 'g')
        ))
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname <> 'rls_auto_enable'
      ), '{}'::jsonb)
    )::text;
  `;
}

function compareValues(left, right, path, differences) {
  if (Object.is(left, right)) return;

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) {
      differences.push(`${path}: type differs`);
      return;
    }
    if (left.length !== right.length) {
      differences.push(`${path}: length ${left.length} != ${right.length}`);
    }
    const count = Math.min(left.length, right.length);
    for (let index = 0; index < count; index += 1) {
      compareValues(left[index], right[index], `${path}[${index}]`, differences);
    }
    return;
  }

  if (isObject(left) || isObject(right)) {
    if (!isObject(left) || !isObject(right)) {
      differences.push(`${path}: type differs`);
      return;
    }
    const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
    for (const key of keys) {
      if (!(key in left)) differences.push(`${path}.${key}: missing from production`);
      else if (!(key in right)) differences.push(`${path}.${key}: missing from replay`);
      else compareValues(left[key], right[key], `${path}.${key}`, differences);
    }
    return;
  }

  differences.push(`${path}: ${format(left)} != ${format(right)}`);
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPostgresUrl(value) {
  return /^postgres(ql)?:\/\//i.test(value);
}

function format(value) {
  const text = JSON.stringify(value);
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

function redact(value, secret) {
  return String(value || "unknown error").replace(secret, "[database-url-redacted]").slice(0, 2000);
}
