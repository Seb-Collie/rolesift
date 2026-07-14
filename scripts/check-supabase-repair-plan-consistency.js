#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const planPath = path.join(root, "supabase", "PRODUCTION_MIGRATION_REPAIR_PLAN.md");
const packagePath = path.join(root, "package.json");
const migrationsDir = path.join(root, "supabase", "migrations");
const productionRunbook = require(path.join(root, "scripts", "check-supabase-production-runbook.js"));

main();

function main() {
  const plan = read(planPath);
  const packageJson = JSON.parse(read(packagePath));
  const historicalVersions = arrayConst(
    "scripts/check-supabase-mapped-history.js",
    "expectedHistoricalLocalOnlyVersions"
  );
  const preflightLocalOnly = arrayConst(
    "scripts/check-supabase-repair-preflight.js",
    "expectedLocalOnlyVersions"
  );
  const pushReadyVersions = arrayConst(
    "scripts/check-supabase-push-ready.js",
    "expectedPendingRepairVersions"
  );
  const dryRunVersions = arrayConst(
    "scripts/check-supabase-push-dry-run.js",
    "expectedPendingVersions"
  );
  const expectedRedLocalOnly = arrayConst(
    "scripts/check-supabase-pre-repair-expected-red.js",
    "expectedLocalOnlyVersions"
  );

  assert.deepEqual(dryRunVersions, pushReadyVersions, "push-ready and dry-run expected repair versions differ.");
  assert.deepEqual(
    preflightLocalOnly,
    [...historicalVersions, ...pushReadyVersions],
    "preflight local-only versions must be historical versions followed by pending repair versions."
  );
  assert.deepEqual(
    expectedRedLocalOnly,
    preflightLocalOnly,
    "expected-red local-only versions must match the reviewed preflight local-only versions."
  );
  assertPreapprovalBundle();
  assertPostcheckBundle();

  const localMigrationVersions = fs.readdirSync(migrationsDir)
    .filter((name) => /^\d{14}_.+\.sql$/.test(name))
    .map((name) => name.slice(0, 14));

  for (const version of preflightLocalOnly) {
    assert.ok(
      localMigrationVersions.includes(version),
      `Version ${version} is referenced by the repair plan but has no local migration file.`
    );
  }

  const repairCommandVersions = extractRepairCommandVersions(plan);
  assert.deepEqual(
    repairCommandVersions,
    historicalVersions,
    "The migration repair command must mark only the mapped historical versions as applied."
  );
  assertProductionSequenceOrder(plan);
  assertProductionRunbook(productionRunbook, historicalVersions, pushReadyVersions);
  assertPackageScripts(packageJson);

  for (const version of preflightLocalOnly) {
    assert.ok(plan.includes(`\`${version}\``), `Repair plan does not mention version ${version}.`);
  }

  for (const version of pushReadyVersions) {
    assert.match(
      plan,
      new RegExp(`Expected new migrations:[\\s\\S]*\\\`${version}\\\``),
      `Repair plan does not list ${version} in the expected db push sequence.`
    );
  }

  console.log("Supabase repair plan consistency checks passed.");
}

function arrayConst(relativePath, constName) {
  const source = read(path.join(root, relativePath));
  const match = source.match(new RegExp(`const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  assert.ok(match, `Could not find array const ${constName} in ${relativePath}.`);
  return [...match[1].matchAll(/"(\d{14})"/g)].map((entry) => entry[1]);
}

function extractRepairCommandVersions(plan) {
  const match = plan.match(/supabase migration repair --linked --status applied \\\n([\s\S]*?)\n\s*```/);
  assert.ok(match, "Could not find migration repair command block in repair plan.");
  return [...match[1].matchAll(/\b(\d{14})\b/g)].map((entry) => entry[1]);
}

function assertProductionSequenceOrder(plan) {
  const orderedNeedles = [
    "npm run verify:supabase:preapproval",
    "supabase migration list --linked",
    "supabase migration repair --linked --status applied",
    "npm run verify:supabase:push-ready",
    "npm run verify:supabase:push-dry-run",
    "npm run verify:supabase:terminal-conflicts",
    "supabase db push --linked",
    "npm run verify:supabase:repair-postcheck",
    "npm run verify:supabase:history-aligned"
  ];
  let previousIndex = -1;

  for (const needle of orderedNeedles) {
    const index = plan.indexOf(needle);
    assert.notEqual(index, -1, `Repair plan is missing production sequence command: ${needle}`);
    assert.ok(
      index > previousIndex,
      `Repair plan production sequence has ${needle} out of order.`
    );
    previousIndex = index;
  }
}

function assertProductionRunbook(runbook, historicalVersions, pendingRepairVersions) {
  const commandFirstLines = runbook.commands.map((entry) => entry.command.split("\n")[0]);
  assert.deepEqual(commandFirstLines, [
    "npm run verify:supabase:preapproval",
    "supabase migration list --linked",
    "supabase migration repair --linked --status applied \\",
    "npm run verify:supabase:push-ready",
    "npm run verify:supabase:push-dry-run",
    "npm run verify:supabase:terminal-conflicts",
    "supabase db push --linked",
    "npm run verify:supabase:repair-postcheck"
  ], "Production runbook command sequence changed.");
  assert.deepEqual(
    runbook.historicalRepairVersions,
    historicalVersions,
    "Production runbook historical repair versions must match mapped-history versions."
  );
  assert.deepEqual(
    runbook.pendingRepairVersions,
    pendingRepairVersions,
    "Production runbook pending repair versions must match push-ready versions."
  );
}

function assertPreapprovalBundle() {
  const source = read(path.join(root, "scripts/check-supabase-repair-preapproval.js"));
  const runNpmScripts = [...source.matchAll(/runNpm\("([^"]+)"/g)].map((entry) => entry[1]);
  assert.deepEqual(runNpmScripts, [
    "verify:rpc-callers",
    "verify:migration-repair-safety",
    "verify:supabase:repair-plan",
    "verify:supabase:production-runbook",
    "verify:supabase:terminal-conflicts",
    "verify:supabase:credit-ledger-preflight",
    "verify:supabase:local-postgres",
    "verify:supabase:expected-red",
    "verify:supabase:mapped-history",
    "verify:supabase:pre-repair-diff",
    "verify:supabase:repair-preflight"
  ], "Preapproval verifier bundle changed.");

  assert.ok(
    source.includes('process.env.ROLESIFT_DISPOSABLE_DB'),
    "Preapproval verifier must require disposable replay mode."
  );
  assert.ok(
    source.includes("isLocalPostgresUrl(adminDbUrl)"),
    "Preapproval verifier must require a local replay admin database URL."
  );
  assert.ok(
    source.indexOf("replayDatabaseName = createDisposableReplay()") <
      source.indexOf('runNpm("verify:supabase:pre-repair-diff"'),
    "Preapproval verifier must create a disposable replay before running the production-to-replay diff."
  );
}

function assertPostcheckBundle() {
  const source = read(path.join(root, "scripts/check-supabase-repair-postcheck.js"));
  const runNpmScripts = [...source.matchAll(/runNpm\("([^"]+)"/g)].map((entry) => entry[1]);
  assert.deepEqual(runNpmScripts, [
    "verify:supabase:history-aligned",
    "verify:supabase",
    "verify:supabase:rls-live-readonly",
    "verify:supabase:credit-ledger-postcheck",
    "verify:supabase:diff",
    "verify:supabase:diff"
  ], "Post-repair verifier bundle changed.");

  assert.ok(
    source.indexOf('runNpm("verify:supabase:history-aligned"') <
      source.indexOf('runNpm("verify:supabase"'),
    "Post-repair verifier must check migration history before production schema verification."
  );
  assert.ok(
    source.includes('process.env.ROLESIFT_DISPOSABLE_DB'),
    "Post-repair verifier must require disposable replay mode when it creates its own replay."
  );
  assert.ok(
    source.includes("isLocalPostgresUrl(adminDbUrl)"),
    "Post-repair verifier must require a local replay admin database URL when it creates its own replay."
  );
  assert.ok(
    source.indexOf("replayDatabaseName = createDisposableReplay()") <
      source.lastIndexOf('runNpm("verify:supabase:diff"'),
    "Post-repair verifier must create a disposable replay before running the production-to-replay diff."
  );
  assert.ok(
    source.includes("ROLESIFT_REPLAY_DB_URL: replayUrl"),
    "Post-repair verifier must pass the disposable replay URL into the production-to-replay diff."
  );
}

function assertPackageScripts(packageJson) {
  const requiredScripts = new Map([
    ["verify:rpc-callers", "node scripts/check-rpc-callers.js"],
    ["verify:migration-repair-safety", "node scripts/check-migration-repair-safety.js"],
    ["verify:supabase:migration-replay", "node scripts/check-supabase-migration-replay.js"],
    ["verify:supabase:local-postgres", "node scripts/check-supabase-local-postgres-suite.js"],
    ["verify:supabase:repair-plan", "node scripts/check-supabase-repair-plan-consistency.js"],
    ["verify:supabase:mapped-history", "node scripts/check-supabase-mapped-history.js"],
    ["verify:supabase:pre-repair-diff", "node scripts/check-supabase-pre-repair-diff.js"],
    ["verify:supabase:expected-red", "node scripts/check-supabase-pre-repair-expected-red.js"],
    ["verify:supabase:production-runbook", "node scripts/check-supabase-production-runbook.js"],
    ["verify:supabase:terminal-conflicts", "node scripts/check-supabase-terminal-conflicts.js"],
    ["verify:supabase:preapproval", "node scripts/check-supabase-repair-preapproval.js"],
    ["verify:supabase:repair-preflight", "node scripts/check-supabase-repair-preflight.js"],
    ["verify:supabase:credit-ledger-preflight", "node scripts/check-supabase-credit-ledger-state.js pre"],
    ["verify:supabase:push-ready", "node scripts/check-supabase-push-ready.js"],
    ["verify:supabase:push-dry-run", "node scripts/check-supabase-push-dry-run.js"],
    ["verify:supabase:history-aligned", "node scripts/check-supabase-history-aligned.js"],
    ["verify:supabase:rls-live-readonly", "node scripts/check-supabase-live-rls-readonly.js"],
    ["verify:supabase:credit-ledger-postcheck", "node scripts/check-supabase-credit-ledger-state.js post"],
    ["verify:supabase:repair-postcheck", "node scripts/check-supabase-repair-postcheck.js"],
    ["verify:supabase", "node scripts/verify-supabase-production.js"],
    ["verify:supabase:diff", "node scripts/compare-supabase-catalogs.js"]
  ]);

  for (const [scriptName, command] of requiredScripts) {
    assert.equal(
      packageJson.scripts[scriptName],
      command,
      `package.json must expose ${scriptName} as ${command}.`
    );

    const fileMatch = command.match(/^node\s+([^\s]+)/);
    assert.ok(fileMatch, `${scriptName} must invoke a Node.js verifier file.`);
    const filePath = fileMatch[1];
    assert.ok(fs.existsSync(path.join(root, filePath)), `${scriptName} verifier file is missing: ${filePath}.`);
    if (command === `node ${filePath}`) {
      assert.ok(
        packageJson.scripts.check.includes(`node --check ${filePath}`),
        `npm run check must syntax-check ${filePath}.`
      );
    }
  }
}

function read(filePath) {
  return fs.readFileSync(filePath, "utf8");
}
