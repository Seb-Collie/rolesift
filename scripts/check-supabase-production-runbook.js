#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const planPath = path.join(root, "supabase", "PRODUCTION_MIGRATION_REPAIR_PLAN.md");

const historicalRepairVersions = [
  "20260513120000",
  "20260513130000",
  "20260514100000",
  "20260514110000",
  "20260514120000",
  "20260514130000",
  "20260516100000",
  "20260601090000"
];

const pendingRepairVersions = [
  "20260615160000",
  "20260615170000",
  "20260615171000",
  "20260615180000",
  "20260620120000",
  "20260714120000"
];

const commands = [
  {
    title: "Preapproval gate",
    command: "npm run verify:supabase:preapproval",
    stopUnless: "passes with a fresh local disposable replay and current read-only production catalog checks"
  },
  {
    title: "Linked migration list reinspection",
    command: "supabase migration list --linked",
    stopUnless: "shows no remote-only versions and the same fourteen reviewed local-only versions"
  },
  {
    title: "Metadata repair for mapped historical migrations",
    command: [
      "supabase migration repair --linked --status applied \\",
      `  ${historicalRepairVersions.slice(0, 4).join(" ")} \\`,
      `  ${historicalRepairVersions.slice(4).join(" ")}`
    ].join("\n"),
    stopUnless: "manual review confirms every repaired version maps to existing production objects"
  },
  {
    title: "Post-metadata push readiness",
    command: "npm run verify:supabase:push-ready",
    stopUnless: "only the six reviewed repair migrations remain local-only"
  },
  {
    title: "Linked push dry-run",
    command: "npm run verify:supabase:push-dry-run",
    stopUnless: "the dry-run output includes only the six reviewed repair migrations"
  },
  {
    title: "Terminal-conflict recheck",
    command: "npm run verify:supabase:terminal-conflicts",
    stopUnless: "all bounded terminal-conflict counts are zero"
  },
  {
    title: "Apply reviewed repair migrations",
    command: "supabase db push --linked",
    stopUnless: "the preceding dry-run output was reviewed and limited to the six repair migrations"
  },
  {
    title: "Post-repair verification",
    command: "npm run verify:supabase:repair-postcheck",
    stopUnless: "history, production verifier, and production-to-replay catalog diff all pass"
  }
];

if (require.main === module) {
  main();
}

module.exports = {
  commands,
  historicalRepairVersions,
  pendingRepairVersions
};

function main() {
  const plan = fs.readFileSync(planPath, "utf8");
  assertPlanContainsReviewedCommands(plan);
  printRunbook();
}

function assertPlanContainsReviewedCommands(plan) {
  for (const { command } of commands) {
    const firstLine = command.split("\n")[0];
    assert.ok(
      plan.includes(firstLine),
      `Repair plan is missing reviewed command: ${firstLine}`
    );
  }

  for (const version of [...historicalRepairVersions, ...pendingRepairVersions]) {
    assert.ok(plan.includes(`\`${version}\``), `Repair plan is missing migration version ${version}.`);
  }

  const repairBlock = commands.find((entry) => entry.title.startsWith("Metadata repair")).command;
  const repairVersions = [...repairBlock.matchAll(/\b(\d{14})\b/g)].map((entry) => entry[1]);
  assert.deepEqual(
    repairVersions,
    historicalRepairVersions,
    "Metadata repair command must include only mapped historical migrations."
  );
}

function printRunbook() {
  console.log("Supabase production repair runbook (manual approval required)");
  console.log("Do not run mutating steps until the repair plan has been reviewed.");
  console.log("");

  commands.forEach((entry, index) => {
    console.log(`${index + 1}. ${entry.title}`);
    console.log(indent(entry.command));
    console.log(`   Stop unless: ${entry.stopUnless}.`);
    console.log("");
  });

  console.log(`Reviewed pending repair migrations: ${pendingRepairVersions.join(", ")}`);
  console.log("Supabase production runbook checks passed.");
}

function indent(value) {
  return String(value)
    .split("\n")
    .map((line) => `   ${line}`)
    .join("\n");
}
