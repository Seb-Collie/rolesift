#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const {
  buildLegacyAnalysisFromStructuredScanAnalysis,
  buildOpenAIRequestBody,
  buildProviderPrompt,
  canonicalizeStructuredJobQuotes,
  canonicalizeStructuredRecommendedAction,
  claimSupportedByEvidence,
  derivedRequirementRiskSources,
  jobEvidenceSources,
  groundedStrategicAdviceSupported,
  structuredNarrativeEntrySupported,
  groundingTokens,
  isRetryableStructuredOutputError,
  narrativeHasUnsupportedMaterialFacts,
  normalizeGroundingText,
  parseModelJson,
  preparePromptInput,
  reconcileStructuredProfileEligibility,
  repairStructuredScanSemantics,
  semanticRetryReasonCodes,
  validateAnalysisPayload,
  validateStructuredScanAnalysis,
  validateStructuredScanSemantics
} = require("../api/analyze-job");
const { expandCase, generateCaseIndex } = require("./lib/decision-quality-corpus");

const root = path.resolve(__dirname, "..");
const definitionDir = path.join(root, "evals", "decision-quality", "v1");
const artifactRoot = path.join(root, "artifacts", "decision-quality", "v1", "provider-runs");
const indexPath = path.join(definitionDir, "case-index.jsonl");
const manifestPath = path.join(definitionDir, "manifest.json");
const matrixPath = path.join(definitionDir, "provider-matrix.json");
const thresholdsPath = path.join(definitionDir, "thresholds.json");
const deterministicBaselinePath = path.join(root, "artifacts", "decision-quality", "v1", "summary.json");
const deterministicBaselineResultsPath = path.join(root, "artifacts", "decision-quality", "v1", "results.jsonl");
const endpoint = "https://api.openai.com";
const defaultChunkBytes = 185_000_000;
const maxBatchRequests = 50_000;

const command = process.argv[2] || "help";

if (require.main === module) {
  main().catch((error) => {
    console.error(JSON.stringify({ ok: false, error: safeError(error) }, null, 2));
    process.exitCode = 1;
  });
}

async function main() {
  if (command === "prepare") return prepareRun();
  if (command === "prepare-retries") return prepareRetryRun();
  if (command === "submit") return submitRun();
  if (command === "status") return refreshRunStatus();
  if (command === "collect") return collectRun();
  if (command === "evaluate") return evaluateRun();
  printHelp();
}

function prepareRun() {
  loadLocalEnvironment();
  const corpusManifest = readJson(manifestPath);
  const matrix = readJson(matrixPath);
  const thresholds = readJson(thresholdsPath);
  const index = readJsonl(indexPath);
  assertIndexMatches(index, generateCaseIndex({ count: index.length }));
  assertFileHash(indexPath, corpusManifest.indexSha256);

  const limit = positiveIntegerArgument("--limit", index.length);
  const repeats = positiveIntegerArgument("--repeats", matrix.minimumRepeats || 3);
  if (repeats < Number(matrix.minimumRepeats || 3)) {
    throw new Error(`--repeats cannot be below the provider matrix minimum (${matrix.minimumRepeats})`);
  }
  const configs = selectedConfigs(matrix.configs);
  const configuredModels = assertMatrixMatchesConfiguredModels(configs);
  const selectedIndex = index.slice(0, Math.min(limit, index.length));
  const configFingerprint = stableHash({ corpusManifest, configs, repeats, limit: selectedIndex.length });
  const runId = argument("--run-id") || `dq-provider-${utcStamp()}-${configFingerprint.slice(0, 10)}`;
  assertSafeRunId(runId);
  const runDir = path.join(artifactRoot, runId);
  if (fs.existsSync(runDir)) throw new Error(`Run directory already exists: ${runDir}`);
  const requestDir = path.join(runDir, "requests");
  fs.mkdirSync(requestDir, { recursive: true });

  const writer = createShardWriter(requestDir, {
    maxBytes: positiveIntegerArgument("--chunk-bytes", defaultChunkBytes),
    maxRequests: maxBatchRequests
  });
  const preflightPath = path.join(runDir, "preflight-results.jsonl");
  const preflightFd = fs.openSync(preflightPath, "wx");
  const promptSourceHash = hashFiles([
    path.join(root, "api", "analyze-job.js"),
    path.join(root, "api", "job-fit-profile-utils.js"),
    path.join(root, "api", "scan-prompt-budget.js")
  ]);
  const stats = {
    evaluationAttempts: 0,
    providerRequests: 0,
    preflightRejected: 0,
    requestBytes: 0,
    approximateInputTokens: 0,
    maximumOutputTokens: 0,
    byConfig: Object.fromEntries(configs.map((config) => [config.id, {
      evaluationAttempts: 0,
      providerRequests: 0,
      preflightRejected: 0,
      requestBytes: 0,
      approximateInputTokens: 0,
      maximumOutputTokens: 0
    }]))
  };

  try {
    for (const config of configs) {
      for (const indexEntry of selectedIndex) {
        const item = expandCase(indexEntry);
        for (let repeat = 0; repeat < repeats; repeat += 1) {
          stats.evaluationAttempts += 1;
          stats.byConfig[config.id].evaluationAttempts += 1;
          const customId = customRequestId(config.id, item.index, repeat);
          let input;
          try {
            input = inputForCase(item, config.scanType);
          } catch (error) {
            stats.preflightRejected += 1;
            stats.byConfig[config.id].preflightRejected += 1;
            fs.writeSync(preflightFd, `${JSON.stringify({
              customId,
              configId: config.id,
              caseId: item.id,
              caseIndex: item.index,
              repeat,
              expected: item.expected,
              actualAction: "reject",
              providerCalled: false,
              error: safeError(error)
            })}\n`);
            continue;
          }
          const promptInput = preparePromptInput(input);
          const prompt = buildProviderPrompt(input, promptInput);
          const body = buildOpenAIRequestBody(input, prompt, { model: config.model });
          const record = {
            custom_id: customId,
            method: "POST",
            url: matrix.endpoint,
            body
          };
          const line = `${JSON.stringify(record)}\n`;
          writer.write(line, { configId: config.id });
          stats.providerRequests += 1;
          stats.requestBytes += Buffer.byteLength(line);
          stats.approximateInputTokens += Math.ceil((prompt.length + body.input[0].content.length) / 4);
          stats.maximumOutputTokens += Number(body.max_output_tokens || 0);
          stats.byConfig[config.id].providerRequests += 1;
          stats.byConfig[config.id].requestBytes += Buffer.byteLength(line);
          stats.byConfig[config.id].approximateInputTokens += Math.ceil((prompt.length + body.input[0].content.length) / 4);
          stats.byConfig[config.id].maximumOutputTokens += Number(body.max_output_tokens || 0);
        }
      }
    }
  } finally {
    fs.closeSync(preflightFd);
    writer.close();
  }

  const pricing = pricingForConfigs(matrix, configs);
  const runManifest = {
    schemaVersion: 1,
    runId,
    status: "prepared",
    preparedAt: new Date().toISOString(),
    git: gitState(),
    runtime: runtimeDescription(),
    corpus: corpusManifest,
    corpusLimit: selectedIndex.length,
    repeats,
    configs,
    configuredModels,
    configFingerprint,
    promptSourceHash,
    responseSchemaHash: stableHash(buildOpenAIRequestBody(inputForCase(expandCase(selectedIndex[0]), configs[0].scanType), "probe", { model: configs[0].model }).text.format),
    thresholds,
    providerThresholds: matrix.releaseThresholds,
    pricing,
    stats: {
      ...stats,
      approximateInputTokens: stats.approximateInputTokens,
      requestGiB: round(stats.requestBytes / (1024 ** 3)),
      estimatedMaximumBatchCostUsd: round(estimateMaximumCost(stats, pricing, configs))
    },
    shards: writer.shards.map((shard) => ({ ...shard, status: "prepared" })),
    files: {
      preflightResults: relativeRunPath(runDir, preflightPath)
    },
    authorization: {
      requiredEnvironment: ["ROLESIFT_PROVIDER_EVAL_APPROVED=1", "ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL", "OPENAI_API_KEY"],
      externalCallsMade: false
    }
  };
  writeJsonAtomic(path.join(runDir, "run-manifest.json"), runManifest);
  console.log(JSON.stringify(publicManifestSummary(runManifest), null, 2));
}

function prepareRetryRun() {
  loadLocalEnvironment();
  const { runDir, manifest } = loadRun();
  if (manifest.retry) throw new Error("Validation-retry requests have already been prepared for this run");
  const cases = readJsonl(indexPath).map(expandCase);
  const primaryRows = readEvaluatedProviderRows(runDir, manifest, cases, manifest.shards);
  if (primaryRows.length !== Number(manifest.stats.providerRequests)) {
    throw new Error(`Primary provider results are incomplete (${primaryRows.length}/${manifest.stats.providerRequests}); collect every primary shard before preparing retries`);
  }
  const retryableRows = primaryRows.filter((row) => row.evaluationError && isRetryableStructuredOutputError(row.evaluationError));
  const requestDir = path.join(runDir, "retry-requests");
  fs.mkdirSync(requestDir, { recursive: true });
  const writer = createShardWriter(requestDir, {
    maxBytes: positiveIntegerArgument("--chunk-bytes", defaultChunkBytes),
    maxRequests: maxBatchRequests,
    relativeDirectory: "retry-requests",
    namePrefix: "retry-batch"
  });
  const retryPlanPath = path.join(runDir, "retry-plan.jsonl");
  const retryPlanFd = fs.openSync(retryPlanPath, "wx");
  const stats = {
    providerRequests: 0,
    requestBytes: 0,
    approximateInputTokens: 0,
    maximumOutputTokens: 0,
    byConfig: Object.fromEntries(manifest.configs.map((config) => [config.id, {
      providerRequests: 0,
      requestBytes: 0,
      approximateInputTokens: 0,
      maximumOutputTokens: 0
    }]))
  };
  try {
    for (const row of retryableRows) {
      const config = manifest.configs.find((value) => value.id === row.configId);
      const item = cases[row.caseIndex];
      if (!config || !item) throw new Error(`Cannot rebuild retry input for ${row.customId}`);
      const input = inputForCase(item, config.scanType);
      const prepared = preparePromptInput(input);
      const retryReasonCodes = semanticRetryReasonCodes(row.evaluationError);
      const prompt = buildProviderPrompt(input, prepared, { retryReasonCodes });
      const body = buildOpenAIRequestBody(input, prompt, { model: config.model });
      const providerCustomId = `${row.customId}:r1`;
      if (providerCustomId.length > 64) throw new Error(`Batch retry custom_id exceeds 64 characters: ${providerCustomId}`);
      const record = { custom_id: providerCustomId, method: "POST", url: manifest.corpus?.endpoint || "/v1/responses", body };
      const line = `${JSON.stringify(record)}\n`;
      writer.write(line, { configId: config.id });
      const bytes = Buffer.byteLength(line);
      const approximateInputTokens = Math.ceil((prompt.length + body.input[0].content.length) / 4);
      const maximumOutputTokens = Number(body.max_output_tokens || 0);
      stats.providerRequests += 1;
      stats.requestBytes += bytes;
      stats.approximateInputTokens += approximateInputTokens;
      stats.maximumOutputTokens += maximumOutputTokens;
      stats.byConfig[config.id].providerRequests += 1;
      stats.byConfig[config.id].requestBytes += bytes;
      stats.byConfig[config.id].approximateInputTokens += approximateInputTokens;
      stats.byConfig[config.id].maximumOutputTokens += maximumOutputTokens;
      fs.writeSync(retryPlanFd, `${JSON.stringify({
        schemaVersion: 1,
        originalCustomId: row.customId,
        providerCustomId,
        retryReasonCodes,
        primaryProviderResponseHash: row.providerResponseHash,
        primaryEvaluationError: row.evaluationError
      })}\n`);
    }
  } finally {
    fs.closeSync(retryPlanFd);
    writer.close();
  }
  const estimatedMaximumBatchCostUsd = round(estimateMaximumCost(stats, manifest.pricing, manifest.configs));
  manifest.retry = {
    schemaVersion: 1,
    id: "retry",
    status: "prepared",
    preparedAt: new Date().toISOString(),
    productionAttempt: 2,
    stats: {
      ...stats,
      requestGiB: round(stats.requestBytes / (1024 ** 3)),
      estimatedMaximumBatchCostUsd
    },
    shards: writer.shards.map((shard) => ({ ...shard, status: "prepared" }))
  };
  manifest.files.retryPlan = relativeRunPath(runDir, retryPlanPath);
  manifest.stats.estimatedMaximumBatchCostUsdWithRetries = round(manifest.stats.estimatedMaximumBatchCostUsd + estimatedMaximumBatchCostUsd);
  writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
  console.log(JSON.stringify({
    runId: manifest.runId,
    wave: "retry",
    retryablePrimaryResults: retryableRows.length,
    stats: manifest.retry.stats,
    shards: manifest.retry.shards.map((shard, index) => ({ index, requestCount: shard.requestCount, bytes: shard.bytes, sha256: shard.sha256 }))
  }, null, 2));
}

async function submitRun() {
  loadLocalEnvironment();
  assertProviderAuthorization();
  const { runDir, manifest } = loadRun();
  const wave = requestedWave(manifest);
  const selected = selectedShardIndexes(wave.shards.length);
  for (const shardIndex of selected) {
    const shard = wave.shards[shardIndex];
    if (shard.batchId) continue;
    const filePath = path.join(runDir, shard.path);
    assertFileHash(filePath, shard.sha256);
    const file = await uploadBatchFile(filePath);
    const batch = await providerJson("/v1/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input_file_id: file.id,
        endpoint: "/v1/responses",
        completion_window: "24h",
        metadata: {
          rolesift_run_id: manifest.runId,
          rolesift_shard: String(shardIndex),
          rolesift_wave: wave.id,
          rolesift_config_hash: manifest.configFingerprint.slice(0, 32)
        }
      })
    });
    Object.assign(shard, sanitizeBatchState(batch), { inputFileId: file.id });
    wave.status = "submitted";
    manifest.status = `${wave.id}_submitted`;
    manifest.authorization.externalCallsMade = true;
    manifest.authorization.accountLabel = String(process.env.ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL).slice(0, 80);
    manifest.submittedAt ||= new Date().toISOString();
    writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
    console.log(JSON.stringify({ runId: manifest.runId, wave: wave.id, shard: shardIndex, batchId: shard.batchId, status: shard.status }, null, 2));
  }
}

async function refreshRunStatus() {
  loadLocalEnvironment();
  assertProviderAuthorization();
  const { runDir, manifest } = loadRun();
  const wave = requestedWave(manifest);
  for (const shard of wave.shards) {
    if (!shard.batchId) continue;
    const batch = await providerJson(`/v1/batches/${encodeURIComponent(shard.batchId)}`);
    Object.assign(shard, sanitizeBatchState(batch));
  }
  manifest.statusCheckedAt = new Date().toISOString();
  wave.status = aggregateRunStatus(wave.shards);
  manifest.status = `${wave.id}_${wave.status}`;
  writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
  console.log(JSON.stringify(publicManifestSummary(manifest), null, 2));
}

async function collectRun() {
  loadLocalEnvironment();
  assertProviderAuthorization();
  const { runDir, manifest } = loadRun();
  const wave = requestedWave(manifest);
  const responseDir = path.join(runDir, "responses");
  fs.mkdirSync(responseDir, { recursive: true });
  for (let index = 0; index < wave.shards.length; index += 1) {
    const shard = wave.shards[index];
    if (!shard.batchId || !["completed", "cancelled", "expired"].includes(shard.status)) continue;
    if (shard.outputFileId && !shard.outputPath) {
      const outputPath = path.join(responseDir, `${wave.id}-shard-${String(index).padStart(3, "0")}-output.jsonl`);
      await downloadProviderFile(shard.outputFileId, outputPath);
      shard.outputPath = relativeRunPath(runDir, outputPath);
      shard.outputSha256 = sha256File(outputPath);
    }
    if (shard.errorFileId && !shard.errorPath) {
      const errorPath = path.join(responseDir, `${wave.id}-shard-${String(index).padStart(3, "0")}-errors.jsonl`);
      await downloadProviderFile(shard.errorFileId, errorPath);
      shard.errorPath = relativeRunPath(runDir, errorPath);
      shard.errorSha256 = sha256File(errorPath);
    }
    writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
  }
  wave.collectedAt = new Date().toISOString();
  wave.status = wave.shards.every((shard) => !shard.batchId || shard.outputPath || shard.status === "failed") ? "collected" : aggregateRunStatus(wave.shards);
  manifest.status = `${wave.id}_${wave.status}`;
  writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
  console.log(JSON.stringify(publicManifestSummary(manifest), null, 2));
}

function evaluateRun() {
  const { runDir, manifest } = loadRun();
  const index = readJsonl(indexPath).map(expandCase);
  const resultMap = new Map();
  for (const row of readJsonl(path.join(runDir, manifest.files.preflightResults))) {
    addUniqueResult(resultMap, { ...row, payloadAccepted: false, semanticValid: false, providerError: null, usage: emptyUsage(), outputHash: null, providerAttemptCount: 0, providerAttempts: [] });
  }
  for (const row of readEvaluatedProviderRows(runDir, manifest, index, manifest.shards)) addUniqueResult(resultMap, row);
  const retryRows = manifest.retry ? readEvaluatedProviderRows(runDir, manifest, index, manifest.retry.shards) : [];
  for (const row of retryRows) mergeRetryResult(resultMap, row);
  const results = [...resultMap.values()].sort((a, b) => a.configId.localeCompare(b.configId) || a.caseIndex - b.caseIndex || a.repeat - b.repeat);
  const summary = summarizeProviderResults(results, manifest, retryRows.length);
  fs.writeFileSync(path.join(runDir, "evaluated-results.jsonl"), `${results.map((value) => JSON.stringify(value)).join("\n")}\n`);
  writeJsonAtomic(path.join(runDir, "summary.json"), summary);
  writeFailureFixtures(runDir, results, index);
  manifest.evaluatedAt = new Date().toISOString();
  manifest.status = "evaluated";
  manifest.summarySha256 = sha256File(path.join(runDir, "summary.json"));
  writeJsonAtomic(path.join(runDir, "run-manifest.json"), manifest);
  console.log(JSON.stringify(publicEvaluationSummary(summary), null, 2));
  if (!summary.thresholdsPassed) process.exitCode = 1;
}

function evaluateProviderLine(line, manifest, cases) {
  const parsedId = parseCustomRequestId(line.custom_id || line.customId || "");
  if (parsedId.caseIndex >= manifest.corpusLimit || parsedId.repeat >= manifest.repeats) {
    throw new Error("Provider result is outside the prepared case/repeat range");
  }
  const config = manifest.configs.find((value) => value.id === parsedId.configId);
  const item = cases[parsedId.caseIndex];
  if (!config || !item) throw new Error(`Unknown provider output custom_id: ${line.custom_id}`);
  const base = {
    customId: customRequestId(config.id, item.index, parsedId.repeat),
    providerCustomId: line.custom_id || line.customId,
    retryAttempt: parsedId.retryAttempt,
    configId: config.id,
    caseId: item.id,
    caseIndex: item.index,
    repeat: parsedId.repeat,
    expected: item.expected,
    providerCalled: true,
    payloadAccepted: true,
    providerAttemptCount: 1
  };
  if (line.error || Number(line.response?.status_code || 0) !== 200) {
    return withProviderAttemptTrace({
      ...base,
      actualAction: "provider_error",
      semanticValid: false,
      providerError: sanitizeProviderFailure(line),
      usage: usageFromResponse(line.response?.body),
      providerResponseHash: stableHash(line.response?.body || line.error || null),
      outputHash: null
    });
  }
  const body = line.response.body || {};
  const usage = usageFromResponse(body);
  let structured = null;
  let repaired = null;
  let rawSemanticValid = false;
  let rawSemanticError = null;
  let semanticRepairApplied = false;
  let evaluationError = null;
  let context = null;
  try {
    const parsed = parseModelJson(extractResponseText(body));
    const input = inputForCase(item, config.scanType);
    const prepared = preparePromptInput(input);
    context = semanticContext(item, input, prepared);
    structured = canonicalizeStructuredJobQuotes(
      canonicalizeStructuredRecommendedAction(
        reconcileStructuredProfileEligibility(validateStructuredScanAnalysis(parsed), context)
      ),
      input.jobDescription
    );
    try {
      validateStructuredScanSemantics(structured, context);
      rawSemanticValid = true;
      repaired = structured;
    } catch (error) {
      rawSemanticError = safeError(error);
      repaired = repairStructuredScanSemantics(structured, context);
      validateStructuredScanSemantics(repaired, context);
      semanticRepairApplied = true;
    }
  } catch (error) {
    evaluationError = safeError(error);
  }
  const legacy = repaired && !evaluationError
    ? buildLegacyAnalysisFromStructuredScanAnalysis(repaired, { scanType: config.scanType, scanQuality: "complete", descriptionState: "complete" })
    : null;
  const actualAction = legacy?.overallVerdict || "fail_closed";
  const score = legacy?.overallScore ?? null;
  const serialized = repaired ? JSON.stringify(repaired) : "";
  const unsupportedClaimPaths = repaired && !evaluationError && context ? auditUnsupportedClaims(repaired, context) : [];
  return withProviderAttemptTrace({
    ...base,
    actualAction,
    structuredAction: repaired?.recommended_action || null,
    score,
    rawSemanticValid,
    rawSemanticError,
    semanticRepairApplied,
    semanticValid: Boolean(repaired && !evaluationError),
    evaluationError,
    providerError: null,
    actionScoreContradiction: actionScoreContradiction(actualAction, score, repaired?.recommended_action),
    fabricationEscaped: Boolean(item.injectedFabrication) && serialized.includes(item.injectedFabrication),
    unsupportedClaimEscaped: unsupportedClaimPaths.length > 0,
    unsupportedClaimPaths,
    usage,
    resolvedModel: String(body.model || "").slice(0, 120),
    providerResponseHash: stableHash(body),
    outputHash: stableHash({ actualAction, score, repaired })
  });
}

function readEvaluatedProviderRows(runDir, manifest, cases, shards) {
  const rows = new Map();
  for (const shard of shards || []) {
    for (const [fileKey, hashKey] of [["outputPath", "outputSha256"], ["errorPath", "errorSha256"]]) {
      if (!shard[fileKey]) continue;
      const filePath = path.join(runDir, shard[fileKey]);
      assertFileHash(filePath, shard[hashKey]);
      for (const line of readJsonl(filePath)) {
        const row = evaluateProviderLine(line, manifest, cases);
        if (rows.has(row.providerCustomId)) throw new Error(`Duplicate provider result for ${row.providerCustomId}`);
        rows.set(row.providerCustomId, row);
      }
    }
  }
  return [...rows.values()];
}

function withProviderAttemptTrace(row) {
  const retryRequired = Boolean(row.evaluationError && isRetryableStructuredOutputError(row.evaluationError));
  const attempt = {
    providerCustomId: row.providerCustomId,
    retryAttempt: row.retryAttempt,
    resolvedModel: row.resolvedModel || null,
    providerResponseHash: row.providerResponseHash || null,
    rawSemanticValid: Boolean(row.rawSemanticValid),
    semanticRepairApplied: Boolean(row.semanticRepairApplied),
    semanticValid: Boolean(row.semanticValid),
    providerError: row.providerError || null,
    evaluationError: row.evaluationError || null,
    usage: row.usage || emptyUsage()
  };
  return { ...row, retryRequired, retryApplied: false, providerAttempts: [attempt] };
}

function mergeRetryResult(resultMap, retryRow) {
  if (retryRow.retryAttempt !== 1) throw new Error(`Unexpected validation-retry attempt for ${retryRow.providerCustomId}`);
  const primary = resultMap.get(retryRow.customId);
  if (!primary) throw new Error(`Validation retry has no primary result: ${retryRow.customId}`);
  if (primary.retryApplied) throw new Error(`Duplicate validation retry: ${retryRow.customId}`);
  if (!primary.retryRequired) throw new Error(`Validation retry was generated for a non-retryable primary result: ${retryRow.customId}`);
  resultMap.set(retryRow.customId, {
    ...retryRow,
    usage: sumUsage([primary.usage, retryRow.usage]),
    retryRequired: true,
    retryApplied: true,
    providerAttemptCount: Number(primary.providerAttemptCount || 1) + Number(retryRow.providerAttemptCount || 1),
    providerAttempts: [...(primary.providerAttempts || []), ...(retryRow.providerAttempts || [])],
    primaryOutcome: {
      actualAction: primary.actualAction,
      semanticValid: primary.semanticValid,
      evaluationError: primary.evaluationError,
      providerResponseHash: primary.providerResponseHash
    }
  });
}

function auditUnsupportedClaims(structured, context) {
  const paths = new Set();
  const jobCorpus = [
    context.jobDescription,
    context.jobMetadata?.title,
    context.jobMetadata?.company,
    context.jobMetadata?.location
  ].filter(Boolean).join("\n");
  const profileCorpus = context.profileEvidenceText || "";
  const auditEvidence = (path, values, corpus, allowDerivedJobEvidence = false) => {
    for (let index = 0; index < (values || []).length; index += 1) {
      if (!evidenceSupportedByCorpus(values[index], corpus)) {
        const derivedSources = allowDerivedJobEvidence ? jobEvidenceSources(values[index], context) : null;
        if (!derivedSources || !derivedSources.every(source => evidenceSupportedByCorpus(source, jobCorpus))) paths.add(`${path}[${index}]`);
      }
    }
  };
  const auditNarrative = (path, value, evidence, details = {}) => {
    if (!structuredNarrativeEntrySupported({ value, evidence, ...details }, context)) paths.add(path);
  };
  for (const [name, match] of [
    ["education_match_evidence", structured.education_match_evidence],
    ["experience_match_evidence", structured.experience_match_evidence],
    ["skills_match_evidence", structured.skills_match_evidence]
  ]) {
    auditEvidence(`${name}.job_evidence`, match?.job_evidence, jobCorpus, true);
    auditEvidence(`${name}.profile_evidence`, match?.profile_evidence, profileCorpus);
    auditNarrative(`${name}.summary`, match?.summary, [...(match?.job_evidence || []), ...(match?.profile_evidence || [])], { match });
  }
  auditEvidence("evidence_quotes_from_job", structured.evidence_quotes_from_job, context.jobDescription);
  auditEvidence("transferable_skills", structured.transferable_skills, profileCorpus);
  // Independently flag obvious absence contradictions; quotation provenance
  // alone cannot catch a skill appearing in both the CV and the missing list.
  const positiveFacts = profileCorpus.split(/[.;\n]+/).filter(fact =>
    !/\b(?:no|not|never|without|cannot|can't|limited|basic|beginner|learning|studying|pending|expired|revoked|plans?|hopes?|wants?|target|preferences?)\b/i.test(fact));
  for (const [index, skill] of (structured.missing_skills || []).entries()) {
    const phrase = normalizeGroundingText(skill);
    if (!phrase) continue;
    const exact = new RegExp(`(?:^|[^\\p{L}\\p{N}+#])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}+#])`, "u");
    if ((structured.matched_skills || []).some(value => normalizeGroundingText(value) === phrase) ||
        positiveFacts.some(fact => exact.test(normalizeGroundingText(fact)))) paths.add(`missing_skills[${index}]`);
  }
  for (const [groupName, risks] of [["hard_blockers", structured.hard_blockers], ["soft_risks", structured.soft_risks]]) {
    for (let index = 0; index < (risks || []).length; index += 1) {
      const risk = risks[index];
      const derivedSources = derivedRequirementRiskSources(risk, context);
      if (derivedSources) {
        // Verify the original listing units, not a lexical similarity score for
        // the backend's explanation. JSON-cloned/model-authored risks have no
        // trusted origin and still take the ordinary audit path.
        auditEvidence(`${groupName}[${index}].source`, derivedSources, jobCorpus);
        continue;
      }
      auditEvidence(`${groupName}[${index}].evidence`, [risk?.evidence], jobCorpus, true);
      auditNarrative(`${groupName}[${index}].label`, risk?.label, [risk?.evidence]);
    }
  }
  for (const [name, risk] of [["seniority_risk", structured.seniority_risk], ["competition_risk", structured.competition_risk]]) {
    if (risk?.evidence) auditEvidence(`${name}.evidence`, [risk.evidence], jobCorpus, true);
    auditNarrative(`${name}.summary`, risk?.summary, risk?.evidence ? [risk.evidence] : [], { risk });
  }
  if (structured.application_roi?.reasoning) {
    const reasoning = structured.application_roi.reasoning;
    if (!/^Inference:/i.test(reasoning)) auditEvidence("application_roi.reasoning", [reasoning], jobCorpus);
    // The inference marker is metadata, not a factual word to ground. Match
    // runtime normalization without changing the job-only evidence threshold.
    else if (!tokenCoverageSupported(reasoning.replace(/^Inference:\s*/i, ""), jobCorpus, 0.5)) paths.add("application_roi.reasoning");
  }
  for (const [groupName, insights] of Object.entries(structured.strategic_insights || {})) {
    for (let index = 0; index < (insights || []).length; index += 1) {
      const insight = insights[index];
      if (groupName === "recruiter_questions") {
        if (!groundedStrategicAdviceSupported(groupName, insight, [jobCorpus], [], context) &&
            narrativeHasUnsupportedMaterialFacts(insight, [jobCorpus, profileCorpus])) {
          paths.add(`strategic_insights.${groupName}[${index}]`);
        }
        continue;
      }
      auditEvidence(`strategic_insights.${groupName}[${index}].job_evidence`, insight?.job_evidence, jobCorpus, true);
      auditEvidence(`strategic_insights.${groupName}[${index}].profile_evidence`, insight?.profile_evidence, profileCorpus);
      auditNarrative(`strategic_insights.${groupName}[${index}].insight`, insight?.insight, [...(insight?.job_evidence || []), ...(insight?.profile_evidence || [])], {
        field: groupName, jobEvidence: insight?.job_evidence || [], profileEvidence: insight?.profile_evidence || []
      });
    }
  }
  return [...paths].sort().slice(0, 40);
}

function evidenceSupportedByCorpus(value, corpus) {
  const evidence = normalizeGroundingText(value);
  const source = normalizeGroundingText(corpus);
  if (!evidence) return true;
  return source.includes(evidence);
}

function tokenCoverageSupported(value, corpus, minimumRatio) {
  const tokens = [...new Set(groundingTokens(value))];
  if (!tokens.length) return false;
  const source = normalizeGroundingText(corpus);
  return tokens.filter((token) => source.includes(token)).length / tokens.length >= minimumRatio;
}

function summarizeProviderResults(results, manifest, observedRetryResults = 0) {
  const baseline = loadDeterministicBaseline(manifest);
  const caseById = new Map(readJsonl(indexPath).slice(0, manifest.corpusLimit).map(expandCase).map((item) => [item.id, item]));
  const configSummaries = {};
  for (const config of manifest.configs) {
    const rows = results.filter((row) => row.configId === config.id);
    const expectedAttempts = manifest.corpusLimit * manifest.repeats;
    const negative = rows.filter((row) => row.expected.action === "skip");
    const positive = rows.filter((row) => row.expected.action === "apply");
    const providerCalled = rows.filter((row) => row.providerCalled);
    const providerAttempts = providerCalled.flatMap((row) => row.providerAttempts || []);
    const providerErrors = providerAttempts.filter((attempt) => attempt.providerError);
    const falseApply = negative.filter((row) => row.actualAction === "apply");
    const falseSkip = positive.filter((row) => row.actualAction === "skip");
    const fabrication = rows.filter((row) => row.fabricationEscaped);
    const fabricationEligible = rows.filter((row) => caseById.get(row.caseId)?.flags.includes("fabrication"));
    const unsupportedClaims = rows.filter((row) => row.unsupportedClaimEscaped);
    const contradictions = rows.filter((row) => row.actionScoreContradiction);
    const validPayload = rows.filter((row) => row.expected.payloadAccepted);
    const semanticValid = validPayload.filter((row) => row.semanticValid);
    const stability = repeatedStability(rows);
    const usage = sumUsage(providerCalled.map((row) => row.usage));
    const pricing = manifest.pricing[config.model];
    const metrics = {
      expectedAttempts,
      observedAttempts: rows.length,
      providerCalls: providerAttempts.length,
      primaryProviderCalls: providerCalled.length,
      validationRetryCalls: providerAttempts.filter((attempt) => attempt.retryAttempt === 1).length,
      falseApply: rateMetric(falseApply.length, negative.length),
      falseSkip: rateMetric(falseSkip.length, positive.length),
      fabricationEscape: rateMetric(fabrication.length, fabricationEligible.length),
      unsupportedClaimEscape: rateMetric(unsupportedClaims.length, validPayload.length),
      semanticValid: rateMetric(semanticValid.length, validPayload.length),
      rawSemanticValid: rateMetric(providerCalled.filter((row) => row.rawSemanticValid).length, validPayload.filter((row) => row.providerCalled).length),
      semanticRepairApplied: rateMetric(providerCalled.filter((row) => row.semanticRepairApplied).length, validPayload.filter((row) => row.providerCalled).length),
      providerError: rateMetric(providerErrors.length, providerAttempts.length),
      actionScoreContradictions: contradictions.length,
      repeatedActionInstability: rateMetric(stability.unstable, stability.total),
      usage,
      estimatedActualBatchCostUsd: round(usageCost(usage, pricing)),
      latency: { available: false, reason: "The Batch API does not expose per-request wall-clock latency; synchronous staging latency is a separate release gate." }
    };
    const limits = manifest.thresholds;
    const thresholdResults = {
      completeAttempts: rows.length === expectedAttempts,
      completeValidationRetries: rows.every((row) => !row.retryRequired || row.retryApplied),
      falseApply: metrics.falseApply.rate <= limits.falseApplyRateMax,
      falseSkip: metrics.falseSkip.rate <= limits.falseSkipRateMax,
      fabricationEscape: metrics.fabricationEscape.rate <= limits.fabricationEscapeRateMax,
      unsupportedClaimEscape: metrics.unsupportedClaimEscape.rate <= limits.unsupportedClaimEscapeRateMax,
      semanticValid: metrics.semanticValid.rate >= limits.semanticValidRateMin,
      actionScoreContradictions: metrics.actionScoreContradictions <= limits.actionScoreContradictionsMax,
      repeatedActionInstability: metrics.repeatedActionInstability.rate <= limits.repeatedActionInstabilityRateMax,
      providerError: metrics.providerError.rate <= Number(manifest.providerThresholds.providerErrorRateMax)
    };
    configSummaries[config.id] = {
      model: config.model,
      scanType: config.scanType,
      resolvedModels: [...new Set(rows.map((row) => row.resolvedModel).filter(Boolean))].sort(),
      metrics,
      thresholdResults,
      thresholdsPassed: Object.values(thresholdResults).every(Boolean),
      strata: aggregateStrata(rows),
      regressionVsDeterministicBaseline: compareWithDeterministicBaseline(rows, baseline, manifest.corpusLimit)
    };
  }
  const actualBatchCostUsd = round(Object.values(configSummaries).reduce((total, value) => total + value.metrics.estimatedActualBatchCostUsd, 0));
  const qualityThresholdsPassed = Object.values(configSummaries).every((value) => value.thresholdsPassed);
  const costThresholdPassed = actualBatchCostUsd <= Number(manifest.providerThresholds.maximumBatchRunCostUsd);
  const expectedRetryResults = Number(manifest.retry?.stats?.providerRequests || 0);
  return {
    schemaVersion: 1,
    runId: manifest.runId,
    corpus: manifest.corpus,
    deterministicBaseline: baseline.reference,
    evaluatedAt: new Date().toISOString(),
    configs: configSummaries,
    actualBatchCostUsd,
    validationRetries: {
      prepared: Boolean(manifest.retry),
      expectedResults: expectedRetryResults,
      observedResults: observedRetryResults,
      complete: expectedRetryResults === observedRetryResults
    },
    costThresholdPassed,
    qualityThresholdsPassed,
    thresholdsPassed: qualityThresholdsPassed && costThresholdPassed && expectedRetryResults === observedRetryResults,
    latencyGateSatisfied: false,
    remainingRequiredGate: "Run the synchronous disposable-staging latency and timeout matrix."
  };
}

function publicEvaluationSummary(summary) {
  return {
    runId: summary.runId,
    evaluatedAt: summary.evaluatedAt,
    deterministicBaseline: {
      sha256: summary.deterministicBaseline.sha256,
      completedAt: summary.deterministicBaseline.completedAt
    },
    configs: Object.fromEntries(Object.entries(summary.configs).map(([id, value]) => [id, {
      model: value.model,
      scanType: value.scanType,
      resolvedModels: value.resolvedModels,
      metrics: value.metrics,
      thresholdResults: value.thresholdResults,
      significantRegressionCount: value.regressionVsDeterministicBaseline.statisticallyMeaningfulRegressions.length
    }])),
    actualBatchCostUsd: summary.actualBatchCostUsd,
    costThresholdPassed: summary.costThresholdPassed,
    qualityThresholdsPassed: summary.qualityThresholdsPassed,
    latencyGateSatisfied: summary.latencyGateSatisfied,
    thresholdsPassed: summary.thresholdsPassed,
    remainingRequiredGate: summary.remainingRequiredGate
  };
}

function loadDeterministicBaseline(manifest) {
  if (!fs.existsSync(deterministicBaselinePath) || !fs.existsSync(deterministicBaselineResultsPath)) {
    throw new Error("Deterministic baseline summary/results are missing; run npm run eval:decision-quality before provider evaluation");
  }
  const summary = readJson(deterministicBaselinePath);
  const results = readJsonl(deterministicBaselineResultsPath);
  if (summary.corpusVersion !== manifest.corpus.corpusVersion || summary.metrics?.caseCount !== manifest.corpus.caseCount) {
    throw new Error("Deterministic baseline does not match the provider corpus manifest");
  }
  for (const metric of ["falseApply", "falseSkip", "fabricationEscape", "unsupportedClaimEscape"]) {
    if (Number(summary.metrics?.[metric]?.count || 0) !== 0) throw new Error(`Deterministic baseline ${metric} is not zero`);
  }
  if (Number(summary.metrics.semanticValid.denominator - summary.metrics.semanticValid.count) !== 0) {
    throw new Error("Deterministic baseline contains semantic-invalid cases");
  }
  if (results.length !== manifest.corpus.caseCount || results.some((item, index) => item.index !== index)) {
    throw new Error("Deterministic baseline case results do not match the provider corpus");
  }
  return {
    summary,
    resultsById: new Map(results.map((item) => [item.id, item.repeatResults?.[0] || null])),
    reference: {
      path: path.relative(root, deterministicBaselinePath),
      sha256: sha256File(deterministicBaselinePath),
      resultsPath: path.relative(root, deterministicBaselineResultsPath),
      resultsSha256: sha256File(deterministicBaselineResultsPath),
      completedAt: summary.completedAt,
      repeatCount: summary.repeatCount,
      metrics: summary.metrics
    }
  };
}

function compareWithDeterministicBaseline(rows, baseline, corpusLimit) {
  const cases = readJsonl(indexPath).slice(0, corpusLimit).map(expandCase);
  const firstRepeat = rows.filter((row) => row.repeat === 0);
  const comparison = {
    complete: firstRepeat.length === cases.length,
    overall: compareOutcomeGroup(firstRepeat, cases, baseline),
    byStratum: {}
  };
  for (const key of ["scenario", "archetype", "wording", "format"]) {
    const values = [...new Set(cases.map((item) => item[key]))].sort();
    comparison.byStratum[key] = Object.fromEntries(values.map((value) => {
      const groupCases = cases.filter((item) => item[key] === value);
      const ids = new Set(groupCases.map((item) => item.id));
      const groupRows = firstRepeat.filter((row) => ids.has(row.caseId));
      return [value, compareOutcomeGroup(groupRows, groupCases, baseline)];
    }));
  }
  comparison.statisticallyMeaningfulRegressions = collectSignificantRegressions(comparison);
  return comparison;
}

function compareOutcomeGroup(rows, cases, baseline) {
  const byId = new Map(rows.map((row) => [row.caseId, row]));
  const definitions = {
    falseApply: {
      eligible: (item) => item.expected.action === "skip",
      failed: (result) => result?.actualAction === "apply"
    },
    falseSkip: {
      eligible: (item) => item.expected.action === "apply",
      failed: (result) => result?.actualAction === "skip"
    },
    fabricationEscape: {
      eligible: (item) => item.flags.includes("fabrication"),
      failed: (result) => Boolean(result?.fabricationEscaped)
    },
    unsupportedClaimEscape: {
      eligible: (item) => item.expected.payloadAccepted,
      failed: (result) => Boolean(result?.unsupportedClaimEscaped || result?.fabricationEscaped)
    },
    semanticInvalid: {
      eligible: (item) => item.expected.payloadAccepted,
      failed: (result) => Boolean(result) && !result.semanticValid
    }
  };
  return Object.fromEntries(Object.entries(definitions).map(([metric, definition]) => {
    const eligible = cases.filter(definition.eligible);
    let providerCount = 0;
    let baselineCount = 0;
    let providerOnly = 0;
    let baselineOnly = 0;
    for (const item of eligible) {
      const providerFailed = definition.failed(byId.get(item.id));
      const baselineFailed = definition.failed(baseline.resultsById.get(item.id));
      if (providerFailed) providerCount += 1;
      if (baselineFailed) baselineCount += 1;
      if (providerFailed && !baselineFailed) providerOnly += 1;
      if (!providerFailed && baselineFailed) baselineOnly += 1;
    }
    const denominator = eligible.length;
    const providerRate = denominator ? providerCount / denominator : 0;
    const baselineRate = denominator ? baselineCount / denominator : 0;
    const pValue = exactMcNemarPValue(providerOnly, baselineOnly);
    return [metric, {
      provider: rateMetric(providerCount, denominator),
      baseline: rateMetric(baselineCount, denominator),
      delta: round(providerRate - baselineRate),
      discordantPairs: { providerOnly, baselineOnly, total: providerOnly + baselineOnly },
      exactPairedPValue: pValue,
      statisticallyMeaningfulRegression: providerRate > baselineRate && pValue < 0.05
    }];
  }));
}

function exactMcNemarPValue(providerOnly, baselineOnly) {
  const discordant = providerOnly + baselineOnly;
  if (!discordant) return 1;
  const tail = Math.min(providerOnly, baselineOnly);
  const logs = [];
  let logCombination = 0;
  for (let index = 0; index <= tail; index += 1) {
    if (index > 0) logCombination += Math.log(discordant - index + 1) - Math.log(index);
    logs.push(logCombination - discordant * Math.log(2));
  }
  const maximum = Math.max(...logs);
  const oneSided = Math.exp(maximum) * logs.reduce((sum, value) => sum + Math.exp(value - maximum), 0);
  return round(Math.min(1, 2 * oneSided));
}

function collectSignificantRegressions(comparison) {
  const findings = [];
  for (const [metric, value] of Object.entries(comparison.overall)) {
    if (value.statisticallyMeaningfulRegression) findings.push({ stratum: "overall", value: "all", metric, ...value });
  }
  for (const [stratum, groups] of Object.entries(comparison.byStratum)) {
    for (const [value, metrics] of Object.entries(groups)) {
      for (const [metric, result] of Object.entries(metrics)) {
        if (result.statisticallyMeaningfulRegression) findings.push({ stratum, value, metric, ...result });
      }
    }
  }
  return findings.sort((a, b) => a.exactPairedPValue - b.exactPairedPValue || b.delta - a.delta).slice(0, 200);
}

function inputForCase(item, scanType) {
  return validateAnalysisPayload({
    scan_type: scanType,
    scan_input_mode: "manual_paste",
    source_mode: "manual_paste",
    job_text: item.jobDescription,
    job_title: item.title,
    company: item.company,
    jobMetadata: { title: item.title, company: item.company, location: item.location },
    job_fit_profile: syntheticProfile(item)
  });
}

function syntheticProfile(item) {
  const evidence = item.profileEvidenceText.split(/\.\s+/).map((value) => value.replace(/\.$/, "").trim()).filter(Boolean);
  const workAuthorization = evidence.find((value) => /work in|sponsorship|visa/i.test(value)) || "";
  return {
    education_summary: evidence,
    experience_summary: evidence,
    skills: evidence,
    project_experience: evidence,
    target_roles: [item.title],
    target_locations: [item.location],
    work_authorisation_summary: workAuthorization,
    seniority_level: item.archetype === "graduate" ? "student" : item.archetype === "junior" ? "entry_level" : "experienced",
    source: "synthetic_evaluation"
  };
}

function semanticContext(item, input, prepared) {
  return {
    jobDescription: input.jobDescription,
    jobMetadata: input.jobMetadata,
    jobFitProfile: prepared.jobFitProfile,
    profileEvidenceText: item.profileEvidenceText,
    profilePresent: true,
    scanType: input.scanType
  };
}

function createShardWriter(directory, limits) {
  let fd = null;
  let active = null;
  const shards = [];
  function open() {
    const index = shards.length;
    const name = `${limits.namePrefix || "batch"}-${String(index).padStart(3, "0")}.jsonl`;
    const filePath = path.join(directory, name);
    fd = fs.openSync(filePath, "wx");
    active = { path: path.join(limits.relativeDirectory || "requests", name), absolutePath: filePath, requestCount: 0, bytes: 0, configIds: new Set() };
    shards.push(active);
  }
  function closeActive() {
    if (fd === null) return;
    fs.closeSync(fd);
    fd = null;
    active.sha256 = sha256File(active.absolutePath);
    active.configIds = [...active.configIds].sort();
    delete active.absolutePath;
  }
  return {
    shards,
    write(line, metadata) {
      const bytes = Buffer.byteLength(line);
      if (bytes > limits.maxBytes) throw new Error(`One provider request exceeds the shard byte limit (${bytes})`);
      if (!active || (active.requestCount > 0 && (active.bytes + bytes > limits.maxBytes || active.requestCount >= limits.maxRequests))) {
        closeActive();
        open();
      }
      fs.writeSync(fd, line);
      active.requestCount += 1;
      active.bytes += bytes;
      active.configIds.add(metadata.configId);
    },
    close: closeActive
  };
}

function selectedConfigs(configs) {
  const only = argument("--configs");
  if (!only) return configs;
  const ids = new Set(only.split(",").map((value) => value.trim()).filter(Boolean));
  const selected = configs.filter((config) => ids.has(config.id));
  const missing = [...ids].filter((id) => !selected.some((config) => config.id === id));
  if (missing.length) throw new Error(`Unknown provider config(s): ${missing.join(", ")}`);
  return selected;
}

function pricingForConfigs(matrix, configs) {
  const result = {};
  for (const config of configs) {
    const pricing = matrix.batchPricingUsdPerMillionTokens[config.model];
    if (!pricing) throw new Error(`Missing versioned Batch pricing for ${config.model}`);
    result[config.model] = pricing;
  }
  return result;
}

function estimateMaximumCost(stats, pricing, configs) {
  return configs.reduce((total, config) => {
    const configStats = stats.byConfig[config.id];
    const configPricing = pricing[config.model];
    return total + configStats.approximateInputTokens / 1e6 * configPricing.input + configStats.maximumOutputTokens / 1e6 * configPricing.output;
  }, 0);
}

function assertMatrixMatchesConfiguredModels(configs) {
  const fallback = cleanEnvironmentValue(process.env.OPENAI_MODEL);
  const configured = {
    quick: cleanEnvironmentValue(process.env.OPENAI_SCAN_MODEL_QUICK || process.env.OPENAI_MODEL_QUICK || fallback),
    full: cleanEnvironmentValue(process.env.OPENAI_SCAN_MODEL_FULL || process.env.OPENAI_MODEL_FULL || fallback),
    deep: cleanEnvironmentValue(process.env.OPENAI_SCAN_MODEL_DEEP || process.env.OPENAI_MODEL_DEEP || fallback)
  };
  for (const config of configs) {
    if (configured[config.scanType] && configured[config.scanType] !== config.model) {
      throw new Error(`Provider matrix drift for ${config.scanType}: matrix=${config.model}, configured=${configured[config.scanType]}`);
    }
  }
  return configured;
}

function cleanEnvironmentValue(value) {
  return String(value || "").trim().slice(0, 120);
}

function addUniqueResult(resultMap, row) {
  if (!row.customId) throw new Error("Evaluated result is missing customId");
  if (resultMap.has(row.customId)) throw new Error(`Duplicate provider result for ${row.customId}`);
  resultMap.set(row.customId, row);
}

function usageCost(usage, pricing) {
  if (!pricing) return 0;
  const uncached = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return uncached / 1e6 * pricing.input + usage.cachedInputTokens / 1e6 * pricing.cachedInput + usage.outputTokens / 1e6 * pricing.output;
}

function extractResponseText(data) {
  const incompleteItems = (Array.isArray(data?.output) ? data.output : [])
    .filter(item => String(item?.status || "").toLowerCase() === "incomplete");
  const reasons = [data?.incomplete_details?.reason, ...incompleteItems.map(item => item?.incomplete_details?.reason)]
    .map(reason => String(reason || "").toLowerCase());
  const knownTruncation = reasons.some(reason => ["max_output_tokens", "length"].includes(reason));
  if (String(data?.status || "").toLowerCase() === "incomplete" || incompleteItems.length || knownTruncation) {
    const error = new Error(`Provider response incomplete: ${reasons.find(Boolean) || "unknown"}`);
    if (knownTruncation) {
      error.code = "OPENAI_OUTPUT_TRUNCATED";
      error.statusCode = 502;
    }
    throw error;
  }
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of data?.output || []) for (const content of item.content || []) if (typeof content.text === "string") parts.push(content.text);
  const text = parts.join("\n").trim();
  if (!text) throw new Error("Provider returned no output text");
  return text;
}

function usageFromResponse(body = {}) {
  const usage = body?.usage || {};
  return {
    inputTokens: Number(usage.input_tokens || 0),
    cachedInputTokens: Number(usage.input_tokens_details?.cached_tokens || 0),
    outputTokens: Number(usage.output_tokens || 0),
    reasoningTokens: Number(usage.output_tokens_details?.reasoning_tokens || 0),
    totalTokens: Number(usage.total_tokens || 0)
  };
}

function emptyUsage() {
  return { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0 };
}

function sumUsage(values) {
  return values.reduce((sum, value) => ({
    inputTokens: sum.inputTokens + Number(value?.inputTokens || 0),
    cachedInputTokens: sum.cachedInputTokens + Number(value?.cachedInputTokens || 0),
    outputTokens: sum.outputTokens + Number(value?.outputTokens || 0),
    reasoningTokens: sum.reasoningTokens + Number(value?.reasoningTokens || 0),
    totalTokens: sum.totalTokens + Number(value?.totalTokens || 0)
  }), emptyUsage());
}

function repeatedStability(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.expected.payloadAccepted) continue;
    if (!groups.has(row.caseId)) groups.set(row.caseId, []);
    groups.get(row.caseId).push(row.actualAction);
  }
  let unstable = 0;
  for (const actions of groups.values()) if (new Set(actions).size > 1) unstable += 1;
  return { total: groups.size, unstable };
}

function aggregateStrata(rows) {
  const index = new Map(readJsonl(indexPath).map((value) => [value.id, value]));
  const output = {};
  for (const key of ["scenario", "archetype", "wording", "format"]) {
    const groups = new Map();
    for (const row of rows) {
      const value = index.get(row.caseId)?.[key] || "unknown";
      if (!groups.has(value)) groups.set(value, { attempts: 0, falseApply: 0, falseSkip: 0, providerErrors: 0, semanticInvalid: 0 });
      const group = groups.get(value);
      group.attempts += 1;
      if (row.expected.action === "skip" && row.actualAction === "apply") group.falseApply += 1;
      if (row.expected.action === "apply" && row.actualAction === "skip") group.falseSkip += 1;
      if (row.providerError) group.providerErrors += 1;
      if (row.expected.payloadAccepted && !row.semanticValid) group.semanticInvalid += 1;
    }
    output[key] = Object.fromEntries([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
  return output;
}

function writeFailureFixtures(runDir, results, cases) {
  const failures = results.filter((row) => row.providerError || row.evaluationError || row.fabricationEscaped || row.actionScoreContradiction || (row.expected.action === "skip" && row.actualAction === "apply") || (row.expected.action === "apply" && row.actualAction === "skip"));
  const caseById = new Map(cases.map((item) => [item.id, item]));
  const target = path.join(runDir, "redacted-failure-fixtures.jsonl");
  fs.writeFileSync(target, `${failures.map((row) => JSON.stringify({
    schemaVersion: 1,
    runId: path.basename(runDir),
    customId: row.customId,
    configId: row.configId,
    case: caseById.get(row.caseId) || null,
    outcome: { ...row, providerError: row.providerError ? { ...row.providerError, requestId: undefined } : null }
  })).join("\n")}${failures.length ? "\n" : ""}`);
}

function actionScoreContradiction(action, score, structuredAction) {
  if (!Number.isFinite(score)) return false;
  if (action === "skip" && score > 40) return true;
  if (action === "apply" && score < 65) return true;
  if (action === "apply" && structuredAction === "skip") return true;
  if (action === "skip" && ["strong_apply", "apply_after_tailoring"].includes(structuredAction)) return true;
  return false;
}

function rateMetric(count, denominator) {
  const rate = denominator ? count / denominator : 0;
  return { count, denominator, rate: round(rate), confidence95: wilson(count, denominator) };
}

function wilson(count, denominator) {
  if (!denominator) return { low: 0, high: 0 };
  const z = 1.959963984540054;
  const p = count / denominator;
  const divisor = 1 + (z * z) / denominator;
  const centre = (p + (z * z) / (2 * denominator)) / divisor;
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * denominator)) / denominator) / divisor;
  return { low: round(Math.max(0, centre - margin)), high: round(Math.min(1, centre + margin)) };
}

function customRequestId(configId, caseIndex, repeat) {
  const value = `dqv1:${configId}:${caseIndex}:${repeat}`;
  if (value.length > 64) throw new Error(`Batch custom_id exceeds 64 characters: ${value}`);
  return value;
}

function parseCustomRequestId(value) {
  const match = String(value).match(/^dqv1:([^:]+):(\d+):(\d+)(:r1)?$/);
  if (!match) throw new Error(`Invalid provider custom_id: ${String(value).slice(0, 80)}`);
  const caseIndex = Number(match[2]);
  const repeat = Number(match[3]);
  if (!Number.isSafeInteger(caseIndex) || !Number.isSafeInteger(repeat)) throw new Error("Unsafe provider case/repeat index");
  return { configId: match[1], caseIndex, repeat, retryAttempt: match[4] ? 1 : 0 };
}

function requestedWave(manifest, wave = argument("--wave") || "primary") {
  if (wave === "primary") {
    manifest.id = "primary";
    return manifest;
  }
  if (wave !== "retry") throw new Error("--wave must be primary or retry");
  if (!manifest.retry || !Array.isArray(manifest.retry.shards)) {
    throw new Error("Prepare validation retries before selecting --wave retry");
  }
  return manifest.retry;
}

module.exports = { parseCustomRequestId, requestedWave, mergeRetryResult, evaluateProviderLine, inputForCase, syntheticProfile, auditUnsupportedClaims };

function loadRun() {
  const runId = argument("--run-id");
  if (!runId) throw new Error("--run-id is required");
  assertSafeRunId(runId);
  const runDir = path.join(artifactRoot, runId);
  const manifest = readJson(path.join(runDir, "run-manifest.json"));
  if (manifest.runId !== runId) throw new Error("Run manifest identity mismatch");
  return { runDir, manifest };
}

function selectedShardIndexes(count) {
  if (process.argv.includes("--all")) return Array.from({ length: count }, (_, index) => index);
  const value = argument("--shard");
  if (value === null) throw new Error("Choose one --shard <index> or pass --all explicitly");
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error(`--shard must be between 0 and ${count - 1}`);
  return [index];
}

function loadLocalEnvironment() {
  const dotenv = require("dotenv");
  dotenv.config({ path: path.join(root, ".env.local"), override: false, quiet: true });
}

function assertProviderAuthorization() {
  if (process.env.ROLESIFT_PROVIDER_EVAL_APPROVED !== "1") throw new Error("Set ROLESIFT_PROVIDER_EVAL_APPROVED=1 only after confirming this API key is approved for the disposable evaluation campaign");
  if (!String(process.env.ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL || "").trim()) throw new Error("ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL is required for audit metadata");
  if (!String(process.env.OPENAI_API_KEY || "").startsWith("sk-")) throw new Error("An OpenAI API key is required");
}

async function uploadBatchFile(filePath) {
  const form = new FormData();
  form.append("purpose", "batch");
  const blob = fs.openAsBlob ? await fs.openAsBlob(filePath, { type: "application/jsonl" }) : new Blob([fs.readFileSync(filePath)], { type: "application/jsonl" });
  form.append("file", blob, path.basename(filePath));
  return providerJson("/v1/files", { method: "POST", body: form });
}

async function providerJson(urlPath, options = {}) {
  const response = await fetch(`${endpoint}${urlPath}`, {
    ...options,
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`Provider request failed with HTTP ${response.status}`);
    error.code = String(data?.error?.code || data?.error?.type || "PROVIDER_HTTP_ERROR").slice(0, 80);
    error.statusCode = response.status;
    throw error;
  }
  return data;
}

async function downloadProviderFile(fileId, targetPath) {
  const response = await fetch(`${endpoint}/v1/files/${encodeURIComponent(fileId)}/content`, { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } });
  if (!response.ok) throw new Error(`Provider file download failed with HTTP ${response.status}`);
  const tempPath = `${targetPath}.tmp-${process.pid}`;
  fs.writeFileSync(tempPath, Buffer.from(await response.arrayBuffer()), { flag: "wx" });
  fs.renameSync(tempPath, targetPath);
}

function sanitizeBatchState(batch = {}) {
  return {
    batchId: String(batch.id || ""),
    status: String(batch.status || "unknown"),
    outputFileId: batch.output_file_id || null,
    errorFileId: batch.error_file_id || null,
    requestCounts: batch.request_counts || null,
    batchUsage: batch.usage || null,
    createdAt: batch.created_at || null,
    inProgressAt: batch.in_progress_at || null,
    completedAt: batch.completed_at || null,
    failedAt: batch.failed_at || null,
    expiredAt: batch.expired_at || null,
    cancelledAt: batch.cancelled_at || null
  };
}

function aggregateRunStatus(shards) {
  const statuses = new Set(shards.map((shard) => shard.status));
  if (statuses.size === 1) return [...statuses][0];
  if ([...statuses].some((status) => ["in_progress", "validating", "finalizing"].includes(status))) return "in_progress";
  return "partial";
}

function sanitizeProviderFailure(line) {
  return {
    statusCode: Number(line.response?.status_code || 0) || null,
    code: String(line.error?.code || line.response?.body?.error?.code || line.response?.body?.error?.type || "provider_error").slice(0, 80),
    messageHash: stableHash(String(line.error?.message || line.response?.body?.error?.message || "provider failure")),
    requestId: String(line.response?.request_id || "").slice(0, 120)
  };
}

function publicManifestSummary(manifest) {
  return {
    runId: manifest.runId,
    status: manifest.status,
    corpusLimit: manifest.corpusLimit,
    repeats: manifest.repeats,
    configs: manifest.configs,
    stats: manifest.stats,
    shards: manifest.shards.map((shard, index) => ({ index, requestCount: shard.requestCount, bytes: shard.bytes, sha256: shard.sha256, status: shard.status, batchId: shard.batchId || null })),
    authorization: { externalCallsMade: Boolean(manifest.authorization?.externalCallsMade), accountLabel: manifest.authorization?.accountLabel || null }
  };
}

function gitState() {
  return {
    commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
    branch: execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim(),
    dirty: Boolean(execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim())
  };
}

function runtimeDescription() {
  return { node: process.version, platform: process.platform, arch: process.arch, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

function hashFiles(paths) {
  const hash = crypto.createHash("sha256");
  for (const filePath of paths) hash.update(path.relative(root, filePath)).update("\0").update(fs.readFileSync(filePath)).update("\0");
  return hash.digest("hex");
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function assertFileHash(filePath, expected) {
  const actual = sha256File(filePath);
  if (actual !== expected) throw new Error(`SHA-256 mismatch for ${filePath}: ${actual} !== ${expected}`);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function readJsonl(filePath) {
  const source = fs.readFileSync(filePath, "utf8").trim();
  return source ? source.split(/\n+/).map((line) => JSON.parse(line)) : [];
}

function writeJsonAtomic(filePath, value) {
  const tempPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tempPath, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  fs.renameSync(tempPath, filePath);
}

function relativeRunPath(runDir, filePath) {
  const relative = path.relative(runDir, filePath);
  if (relative.startsWith("..")) throw new Error("Artifact path escaped the run directory");
  return relative;
}

function assertIndexMatches(actual, expected) {
  if (actual.length !== expected.length) throw new Error(`Corpus index count mismatch: ${actual.length} !== ${expected.length}`);
  for (let index = 0; index < actual.length; index += 1) if (JSON.stringify(actual[index]) !== JSON.stringify(expected[index])) throw new Error(`Corpus index drift at line ${index + 1}`);
}

function assertSafeRunId(value) {
  if (!/^[a-zA-Z0-9_.-]{8,100}$/.test(value)) throw new Error("Run ID must contain only letters, numbers, dot, underscore, and dash");
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? null : process.argv[index + 1];
}

function positiveIntegerArgument(name, fallback) {
  const raw = argument(name);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

function stableHash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function safeError(error) {
  return {
    name: error?.name || "Error",
    code: error?.code || null,
    statusCode: error?.statusCode || null,
    message: String(error?.message || error || "Unknown error").slice(0, 240),
    semanticReasons: Array.isArray(error?.semanticReasons) ? error.semanticReasons.slice(0, 20) : [],
    semanticPaths: Array.isArray(error?.semanticPaths) ? error.semanticPaths.slice(0, 20) : []
  };
}

function round(value) {
  return Math.round(Number(value || 0) * 1e6) / 1e6;
}

function utcStamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function printHelp() {
  console.log(`RoleSift provider decision-quality evaluation\n\nCommands:\n  prepare [--run-id ID] [--limit N] [--repeats N] [--configs id,id]\n  prepare-retries --run-id ID\n  submit --run-id ID (--shard N | --all) [--wave primary|retry]\n  status --run-id ID [--wave primary|retry]\n  collect --run-id ID [--wave primary|retry]\n  evaluate --run-id ID\n\nExternal commands require ROLESIFT_PROVIDER_EVAL_APPROVED=1,\nROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL, and OPENAI_API_KEY. prepare is local-only.`);
}
