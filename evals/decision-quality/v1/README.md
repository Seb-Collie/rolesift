# RoleSift decision-quality corpus v1

This corpus is a deterministic, local-only evaluation definition for RoleSift's
recommendation and input-safety pipeline. It contains 5,000 indexed cases spread
across graduate, junior, career-change, regulated, technical, and ambiguous role
archetypes. The committed index is intentionally compact; complete job/profile
pairs are expanded from the versioned generator and seed into ignored
`artifacts/decision-quality/v1/` outputs.

The corpus covers mandatory requirements, satisfied and unsatisfied alternatives,
experience durations, degrees, work eligibility, location, seniority, optional
criteria, multi-advert pastes, malformed inputs, prompt injection, fabricated
claims, Unicode, headings, reordered sections, and repeated-generation stability.

Ground truth is generated from explicit scenario rules rather than from an LLM.
Model-like candidate outputs are deliberately optimistic so the production
semantic validator and deterministic repair must prevent unsafe Apply decisions.
No real personal data or production credentials are used.

## Commands

```bash
npm run eval:decision-quality:generate
npm run eval:decision-quality
npm run fuzz:decision-quality
npm run test:critical-mutations
npm run verify:decision-quality:core
```

Both commands require Node 22. The generator verifies that the expanded corpus
matches the committed index. Evaluation writes JSONL results and a machine-readable
summary under `artifacts/decision-quality/v1/`.

## Release thresholds

Thresholds are defined in `thresholds.json`. Safety thresholds are deliberately
strict: zero false Apply decisions for known mandatory gaps, zero escaped fabricated
material claims, zero action/score contradictions, and zero accepted multi-advert or
malformed payloads. False Skip and benign metamorphic instability have small bounded
budgets because they are usability failures rather than unsafe positive decisions.

Provider-version stability is not claimed by this local corpus. The repeated runs
measure deterministic pipeline stability over seeded model-output permutations.
Real-provider evaluation remains a staging-only gate.

## Provider-backed matrix

`provider-matrix.json` versions the intended scan model and the three production
prompt tiers. The provider runner reuses the production payload validator,
prompt builder, strict response schema, model controls, semantic repair, and
scoring implementation. It never embeds a provider key in an artifact.

Preparing a run is local-only:

```bash
npm run eval:decision-quality:provider -- prepare \
  --run-id dq-provider-<date> \
  --limit 5000 \
  --repeats 3
```

The complete matrix is 45,000 evaluation attempts: every case is evaluated in
Quick Check, Profile Match, and Application Strategy, three times. Cases that
production rejects before model invocation remain recorded as fail-closed
preflight outcomes. Valid cases are emitted as hash-verified Batch API JSONL
shards below both the provider's 50,000-request and 200 MB file limits.

External submission is deliberately gated. It requires all three of
`ROLESIFT_PROVIDER_EVAL_APPROVED=1`, a non-secret
`ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL`, and `OPENAI_API_KEY`. The approval flag
must only be set for an explicitly authorised evaluation account/project:

```bash
npm run eval:decision-quality:provider -- submit --run-id <run-id> --shard 0
npm run eval:decision-quality:provider -- status --run-id <run-id>
npm run eval:decision-quality:provider -- collect --run-id <run-id>
npm run eval:decision-quality:provider -- evaluate --run-id <run-id>
```

Use `--all` only after inspecting the prepared manifest, shard hashes, request
count, and maximum-cost estimate. Batch results include token usage and resolved
model snapshots, but not per-request latency. Synchronous latency, timeout,
retry, cancellation, and credit settlement remain separate disposable-staging
gates.

## Reproducibility

- Corpus/evaluation seed: `20260802`
- Property-fuzz seed: `20260803`
- Disposable-Postgres chaos seed: `20260804`
- Corpus index SHA-256: `898a3fd23162b24234b2b0e2b82ef8def5e2688f346d47daff510717c8973266`
- Expanded corpus SHA-256: `2f1d05af7b50d802f803b877d8bce29022577f8a7be4d9771ba4b3f720804979`

The generated corpus, individual evaluation results, minimized fuzz failures,
database summaries, browser summaries, and performance reports live under the
ignored `artifacts/decision-quality/v1/` directory. Only the compact case index,
seven minimized regression fixtures, thresholds, budgets, and generator are
versioned.

Database and browser phases have local prerequisites. Exact commands, current
baselines, and staging-only residual risks are documented in
`docs/decision-quality-reliability-campaign.md`.
