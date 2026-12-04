#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const policyArgIndex = process.argv.indexOf("--policy");
const policyName = policyArgIndex < 0 ? "v1" : process.argv[policyArgIndex + 1];
if (!["v1", "vnext"].includes(policyName)) throw new Error("--policy must be v1 or vnext");
const policyAdapter = policyName === "vnext" ? require("./lib/decision-quality-policy-vnext") : null;
const prospectiveRun = policyAdapter?.createRunDirectory("mutation");
const artifactDir = prospectiveRun?.directory || path.join(root, "artifacts", "decision-quality", "v1");
const runtimeHash = () => crypto.createHash("sha256").update(fs.readFileSync(path.join(root,"api/analyze-job.js"))).digest("hex");
const runtimeHashBefore = runtimeHash();
let mutationEnv = process.env;
if (policyAdapter) {
  const { assertCleanConfig, buildEnvironment } = require("./qa-launch-run");
  assertCleanConfig();
  mutationEnv = buildEnvironment(process.env, "reliability");
}
const hook = path.join(root, "scripts", "lib", "mutation-hook.js");
const mutants = [
  mutant("scan", "high-blocker-no-longer-forces-skip", "api/analyze-job.js", policyAdapter ? 'if (highHardBlocker) return "skip";' : 'if (highHardBlocker || score < 35) return "skip";', policyAdapter ? 'if (false && highHardBlocker) return "skip";' : 'if (score < 35) return "skip";', "scripts/check-structured-scan-grounding.js"),
  mutant("scan", "mandatory-coverage-validation-disabled", "api/analyze-job.js", "if (mandatoryCoverageFailures.length) {", "if (false && mandatoryCoverageFailures.length) {", "scripts/check-structured-scan-grounding.js"),
  mutant("scan", "sponsorship-contradiction-disabled", "api/analyze-job.js", policyAdapter ? "const negative = candidates.find(segment => profileEvidenceInsufficientForMandatoryRequirement(segment, requirement));" : "if (profileEvidenceInsufficientForMandatoryRequirement(segment, requirement)) return false;", policyAdapter ? "const negative = undefined; // mutation: ignore explicit eligibility contradiction" : "if (false && profileEvidenceInsufficientForMandatoryRequirement(segment, requirement)) return false;", "scripts/check-structured-scan-grounding.js"),
  mutant("scan", "post-coverage-seniority-reconcile-disabled", "api/analyze-job.js", "mandatoryReconciled.seniority_risk?.level === \"low\" &&", "false && mandatoryReconciled.seniority_risk?.level === \"low\" &&", "scripts/check-critical-mutation-contracts.js"),

  mutant("identity", "submitted-fingerprint-mismatch-accepted", "api/analyze-job.js", "if (submittedFingerprint && submittedFingerprint !== fingerprint) {", "if (false && submittedFingerprint && submittedFingerprint !== fingerprint) {", "scripts/check-scan-payload-validation.js"),
  mutant("identity", "identityless-cache-accepted", "api/analyze-job.js", "if (!cachedIdentity.fingerprint) {", "if (false && !cachedIdentity.fingerprint) {", "scripts/check-scan-payload-validation.js"),
  mutant("identity", "mismatched-cache-accepted", "api/analyze-job.js", "if (cachedIdentity.fingerprint !== input.jobIdentity.fingerprint) {", "if (false && cachedIdentity.fingerprint !== input.jobIdentity.fingerprint) {", "scripts/check-scan-payload-validation.js"),

  mutant("credit", "quick-cost-undercharged", "api/scan-access.js", "quick: 2,", "quick: 1,", "scripts/check-scan-credit-costs.js"),
  mutant("credit", "full-cost-undercharged", "api/scan-access.js", "full: 5,", "full: 4,", "scripts/check-scan-credit-costs.js"),
  mutant("credit", "full-cv-cost-undercharged", "api/scan-access.js", "full_cv: 5,", "full_cv: 4,", "scripts/check-scan-credit-costs.js"),
  mutant("credit", "deep-cost-undercharged", "api/scan-access.js", "deep: 10", "deep: 9", "scripts/check-scan-credit-costs.js"),

  mutant("auth", "basic-auth-accepted-as-bearer", "api/supabase-auth.js", "const match = header.match(/^Bearer\\s+(.+)$/i);", "const match = header.match(/^(.+)$/i);", "scripts/check-critical-mutation-contracts.js"),
  mutant("auth", "missing-token-precheck-disabled", "api/supabase-auth.js", "if (!token) {", "if (false && !token) {", "scripts/check-critical-mutation-contracts.js"),
  mutant("auth", "provider-token-rejection-disabled", "api/supabase-auth.js", "if (!response.ok) {\n    const error = new Error(\"Invalid or expired session.\");", "if (false && !response.ok) {\n    const error = new Error(\"Invalid or expired session.\");", "scripts/check-critical-mutation-contracts.js"),
  mutant("auth", "missing-user-id-accepted", "api/supabase-auth.js", "if (!user?.id) {", "if (false && !user?.id) {", "scripts/check-critical-mutation-contracts.js"),

  mutant("payload", "multi-advert-detector-disabled", "api/analyze-job.js", "return repeatedSectionGroups >= 2 ||\n    distinctRoleHeadings.size >= 2 ||\n    completeAdvertHeadings.length >= 2 ||\n    (recommendationMarkers >= 1 && titleLikeCount >= 3) ||\n    ((applyCount >= 5 || viewedPromotedCount >= 5) && titleLikeCount >= 4);", "return false;", "scripts/check-scan-payload-validation.js"),
  mutant("payload", "role-company-heading-signal-disabled", "api/analyze-job.js", "(titleCompanyHeaderPattern.test(line) && /\\b(?:engineer|developer|analyst|consultant|assistant|associate|manager|designer|officer|coordinator|specialist|scientist|nurse|teacher|accountant|adviser|advisor)\\b/i.test(line)) ||", "false ||", "scripts/check-scan-payload-validation.js"),
  mutant("payload", "placeholder-check-disabled", "api/analyze-job.js", "if (placeholderJobTextPattern().test(clean)) return \"placeholder_text\";", "if (false && placeholderJobTextPattern().test(clean)) return \"placeholder_text\";", "scripts/check-scan-payload-validation.js")
];

const startedNs = process.hrtime.bigint();
const baselineResults = [];
if (policyAdapter) {
  for (const test of [...new Set(mutants.map(item => item.test))]) {
    const baseline = spawnSync(process.execPath, [path.join(root,test)], { cwd: root, env: mutationEnv, encoding: "utf8", timeout: 30_000 });
    baselineResults.push({ test, exitCode: baseline.status, signal: baseline.signal || null, errorCode: baseline.error?.code || null });
    fs.writeFileSync(path.join(artifactDir,"baseline-results.json"), JSON.stringify(baselineResults,null,2)+"\n");
    if (baseline.status !== 0 || baseline.error) throw new Error(`Unmutated baseline failed: ${test}\n${(baseline.stdout + baseline.stderr).slice(-1600)}`);
  }
}
if (policyAdapter) {
  const preflight = mutants.map(item => ({ id: item.id, occurrences: fs.readFileSync(path.join(root,item.file),"utf8").split(item.from).length - 1 }));
  fs.writeFileSync(path.join(artifactDir,"mutation-preflight.json"),JSON.stringify(preflight,null,2)+"\n");
  const stale = preflight.filter(item => item.occurrences !== 1);
  if (stale.length) throw new Error(`Mutation source preflight failed: ${JSON.stringify(stale)}`);
}
const results = mutants.map(runMutant);
const runtimeHashAfter = runtimeHash();
const modules = {};
for (const result of results) {
  const moduleResult = modules[result.module] || { total: 0, killed: 0, survived: 0, score: 0 };
  moduleResult.total += 1;
  moduleResult[result.status] += 1;
  modules[result.module] = moduleResult;
}
for (const value of Object.values(modules)) value.score = round(value.killed / value.total);
const totalKilled = results.filter((value) => value.status === "killed").length;
const summary = {
  schemaVersion: 1,
  mutationCount: results.length,
  killed: totalKilled,
  survived: results.length - totalKilled,
  score: round(totalKilled / results.length),
  modules,
  durationMs: round(Number(process.hrtime.bigint() - startedNs) / 1e6),
  results,
  ...(policyAdapter ? { policyProvenance: prospectiveRun.metadata, runnerSha256: crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex"), baselineResults, runtimeHashBefore, runtimeHashAfter, outputDirectory: path.relative(root,artifactDir) } : {}),
  passed: totalKilled === results.length && (!policyAdapter || runtimeHashBefore === runtimeHashAfter)
};
fs.mkdirSync(artifactDir, { recursive: true });
fs.writeFileSync(path.join(artifactDir, "mutation-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
if (!summary.passed) process.exitCode = 1;

function runMutant(definition) {
  const target = path.join(root, definition.file);
  const source = fs.readFileSync(target, "utf8");
  const occurrences = source.split(definition.from).length - 1;
  if (occurrences !== 1) throw new Error(`${definition.id} source occurrence mismatch: ${occurrences}`);
  const run = spawnSync(process.execPath, ["--require", hook, path.join(root, definition.test)], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: {
      ...mutationEnv,
      ROLESIFT_MUTATION_TARGET: target,
      ROLESIFT_MUTATION_FROM: Buffer.from(definition.from).toString("base64"),
      ROLESIFT_MUTATION_TO: Buffer.from(definition.to).toString("base64")
    }
  });
  const killed = run.status !== 0 || run.signal || run.error;
  return {
    module: definition.module,
    id: definition.id,
    file: definition.file,
    test: definition.test,
    status: killed ? "killed" : "survived",
    exitCode: run.status,
    signal: run.signal || null,
    outputTail: `${run.stdout || ""}\n${run.stderr || ""}`.trim().slice(-800)
  };
}

function mutant(moduleName, id, file, from, to, test) {
  return { module: moduleName, id, file, from, to, test };
}

function round(value) {
  return Math.round(value * 1e6) / 1e6;
}
