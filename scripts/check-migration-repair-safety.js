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

  topLevelSql.split(/\r?\n/).forEach((line, index) => {
    const withoutLineComment = line.replace(/--.*$/, "");
    if (/^\s*(grant|revoke)\b/i.test(withoutLineComment)) {
      return;
    }
    for (const pattern of topLevelForbiddenPatterns) {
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
