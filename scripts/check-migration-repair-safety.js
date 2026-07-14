#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pendingRepairVersions } = require("./check-supabase-production-runbook.js");

const root = path.resolve(__dirname, "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const repairMigrations = pendingRepairVersions.map((version) => {
  const matches = fs.readdirSync(migrationsDir)
    .filter((name) => name.startsWith(`${version}_`) && name.endsWith(".sql"));

  assert.equal(
    matches.length,
    1,
    `Expected exactly one pending repair migration file for ${version}, found ${matches.length}.`
  );

  return path.join("supabase", "migrations", matches[0]);
});

const reviewedLedgerBackfillVersion = "20260714120000";
const betaCompatibilityVersion = "20260615160000";

const topLevelForbiddenPatterns = [
  /\bdelete\s+from\b/i,
  /\binsert\s+into\b/i,
  /\btruncate\b/i,
  /\bupdate\s+[\w".]+\s+/i,
  /\bdrop\s+function\b/i,
  /\bdrop\s+table\b/i,
  /\bdrop\s+column\b/i,
  /\balter\s+table\b[^;]*\bdrop\b/i
];

for (const relativePath of repairMigrations) {
  const absolutePath = path.join(root, relativePath);
  const sql = fs.readFileSync(absolutePath, "utf8");
  const topLevelSql = stripDollarQuotedBodies(sql);
  const violations = [];
  const isReviewedLedgerBackfill = path.basename(relativePath).startsWith(`${reviewedLedgerBackfillVersion}_`);

  if (path.basename(relativePath).startsWith(`${betaCompatibilityVersion}_`)) {
    assert.match(
      sql,
      /target_credit_cost\s+integer\s+default\s+null/i,
      `${relativePath} must preserve production's target_credit_cost DEFAULT NULL compatibility.`
    );
  }

  if (isReviewedLedgerBackfill) {
    assertReviewedLedgerBackfill(sql, relativePath);
  }

  topLevelSql.split(/\r?\n/).forEach((line, index) => {
    const withoutLineComment = line.replace(/--.*$/, "");
    if (/^\s*(grant|revoke)\b/i.test(withoutLineComment)) {
      return;
    }
    for (const pattern of topLevelForbiddenPatterns) {
      if (
        isReviewedLedgerBackfill &&
        pattern.source === /\bupdate\s+[\w".]+\s+/.source &&
        /^\s*update\s+public\.scan_credit_events(?:\s+\w+)?\s*$/i.test(withoutLineComment)
      ) {
        continue;
      }
      if (pattern.test(withoutLineComment)) {
        violations.push(`${relativePath}:${index + 1}: ${line.trim()}`);
      }
    }
  });

  assert.deepEqual(
    violations,
    [],
    `Forbidden top-level migration operation(s):\n${violations.join("\n")}`
  );
}

console.log("Migration repair safety checks passed.");

function assertReviewedLedgerBackfill(sql, relativePath) {
  assert.match(
    sql,
    /^(?:\s*--[^\r\n]*(?:\r?\n|$))*\s*begin\s*;/i,
    `${relativePath} must wrap the reviewed ledger backfill in a transaction.`
  );
  assert.match(sql, /commit\s*;\s*$/i, `${relativePath} must commit only after all ledger changes are defined.`);
  assert.doesNotMatch(
    sql,
    /\b(delete\s+from|truncate|drop\s+(?:table|column|function))\b/i,
    `${relativePath} must not delete/truncate rows or drop tables, columns, or functions.`
  );

  const bodyMatch = sql.match(/do\s+\$migration\$([\s\S]*?)\$migration\$\s*;/i);
  assert.ok(bodyMatch, `${relativePath} must contain the reviewed chronological ledger backfill block.`);
  const updateTargets = [...bodyMatch[1].matchAll(/\bupdate\s+public\.([a-z_]+)/gi)]
    .map((match) => match[1]);
  assert.deepEqual(
    updateTargets,
    ["scan_credit_events", "scan_credit_events"],
    `${relativePath} backfill may update only scan_credit_events debit/refund allocation metadata.`
  );
  assert.match(bodyMatch[1], /order\s+by\s+debit\.user_id,\s*debit\.created_at,\s*debit\.id/i,
    `${relativePath} must allocate legacy debits deterministically.`);
  assert.match(bodyMatch[1], /event_type\s*=\s*'scan_credit_refund'/i,
    `${relativePath} must restore the first matching refund split.`);
}

function stripDollarQuotedBodies(sql) {
  let output = "";
  let index = 0;

  while (index < sql.length) {
    const start = sql.slice(index).match(/\$[A-Za-z0-9_]*\$/);
    if (!start || start.index === undefined) {
      output += sql.slice(index);
      break;
    }

    const tag = start[0];
    const bodyStart = index + start.index;
    const bodyEnd = sql.indexOf(tag, bodyStart + tag.length);

    output += sql.slice(index, bodyStart);
    if (bodyEnd === -1) {
      output += " ".repeat(sql.length - bodyStart);
      break;
    }

    output += preserveLineBreaks(sql.slice(bodyStart, bodyEnd + tag.length));
    index = bodyEnd + tag.length;
  }

  return output;
}

function preserveLineBreaks(value) {
  return value.replace(/[^\r\n]/g, " ");
}
