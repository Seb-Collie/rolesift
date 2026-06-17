#!/usr/bin/env node

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env.local") });

const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
const psqlBin = String(process.env.PSQL_BIN || "psql").trim();

main();

function main() {
  assert.ok(isPostgresUrl(dbUrl), "SUPABASE_DB_URL must be a Postgres connection string.");

  const counts = readJson(conflictCountQuery());
  assert.deepEqual(counts, {
    terminal_conflicts_total: 0,
    terminal_conflicts_since_cutoff: 0,
    active_results_in_conflict: 0
  });

  console.log("Supabase terminal-conflict check passed.");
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
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    throw new Error(redact(String(result.stderr || "terminal-conflict query failed")));
  }

  return JSON.parse(String(result.stdout || "").trim());
}

function conflictCountQuery() {
  return `
    with terminal_conflicts as (
      select
        related_event_id,
        max(created_at) as last_terminal_at,
        count(*) as terminal_count
      from public.scan_credit_events
      where related_event_id is not null
        and event_type in ('scan_completed', 'scan_credit_refund', 'private_beta_scan_refund')
      group by related_event_id
      having count(*) > 1
    ),
    active_conflict_results as (
      select distinct completed.scan_result_id
      from public.scan_credit_events completed
      join terminal_conflicts conflict
        on conflict.related_event_id = completed.related_event_id
      join public.scan_results result
        on result.id = completed.scan_result_id
      where completed.event_type = 'scan_completed'
        and result.deleted_at is null
    )
    select jsonb_build_object(
      'terminal_conflicts_total', (select count(*) from terminal_conflicts),
      'terminal_conflicts_since_cutoff', (
        select count(*)
        from terminal_conflicts
        where last_terminal_at >= timestamptz '2026-06-15 00:00:00+00'
      ),
      'active_results_in_conflict', (select count(*) from active_conflict_results)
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
  return String(value || "").replaceAll(dbUrl, "[REDACTED_SUPABASE_DB_URL]");
}
