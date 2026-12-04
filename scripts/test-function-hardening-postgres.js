#!/usr/bin/env node
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const dbUrl = process.env.SUPABASE_DB_URL || "";
assert.equal(process.env.ROLESIFT_DISPOSABLE_DB, "1", "Disposable database confirmation required");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(dbUrl).hostname), "Local database only");
const migrations = path.join(__dirname, "../supabase/migrations");
const file = fs.readdirSync(migrations).find((name) => name.endsWith("_harden_function_execution_context.sql"));
assert.ok(file, "Function hardening migration exists");
const migration = fs.readFileSync(path.join(migrations, file), "utf8");
const sql = `
begin;
-- Model the hosted event trigger absent from a bare local replay.
create function public.rls_auto_enable() returns event_trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare command record;
begin
  for command in select * from pg_event_trigger_ddl_commands() where object_type = 'table' and schema_name = 'public' loop
    execute format('alter table %s enable row level security', command.object_identity);
  end loop;
end;
$$;
create event trigger rolesift_test_auto_rls on ddl_command_end when tag in ('CREATE TABLE') execute function public.rls_auto_enable();
grant execute on function public.rls_auto_enable() to public, anon, authenticated;
${migration}
${migration}
create table public.rolesift_hardening_probe (id integer);
do $$
begin
  if has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
     or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute') then
    raise exception 'Client execution was not revoked';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.rolesift_hardening_probe'::regclass) then
    raise exception 'DDL auto-RLS stopped working after execution revocation';
  end if;
end;
$$;
set local search_path = pg_temp;
do $$
begin
  if public.rolesift_normalized_json_key(' Raw CV Text ') <> 'raw_cv_text' then
    raise exception 'Validator changed with caller search path';
  end if;
  if not public.rolesift_jsonb_has_forbidden_raw_payload_key('{"nested":{"raw_cv_text":"synthetic"}}'::jsonb) then
    raise exception 'Nested raw content no longer rejected';
  end if;
  if public.rolesift_jsonb_has_forbidden_raw_payload_key('{"skills":["SQL"]}'::jsonb) then
    raise exception 'Safe payload incorrectly rejected';
  end if;
end;
$$;
rollback;
`;
const result = spawnSync(process.env.PSQL_BIN || "psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`], {
  input: sql, encoding: "utf8", timeout: 30000
});
assert.equal(result.status, 0, result.stderr || result.error?.message);
console.log("Function hardening checks passed: caller search path, nested privacy validation, client execution revoked, auto-RLS preserved, replay idempotency.");
