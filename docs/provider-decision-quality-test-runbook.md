# Provider decision-quality test runbook

> **STATUS: DEFERRED — DO NOT RUN**
>
> RoleSift does not currently have the funds to run this test. This document is
> a future operating procedure, not authorization. Do not upload a request file,
> create a Batch job, call disposable staging, or set
> `ROLESIFT_PROVIDER_EVAL_APPROVED=1` until the funding and system approvals in
> this runbook have been completed in writing.

## Why this document exists

The provider evaluation was designed to prove release-candidate reliability
against real model behaviour rather than only the deterministic local harness.
The local corpus, runner, and a complete request set were prepared, but no
provider Batch was submitted because API usage is billed separately from a
Codex or ChatGPT subscription.

This runbook preserves the intended test, the manual start procedure, safety
boundaries, stop conditions, and evidence requirements for a future funded run.
It must be reviewed against the then-current code, model pricing, OpenAI API
documentation, and staging environment before use.

## Non-authorization statement

None of the following authorize expenditure:

- this document;
- the presence of an `OPENAI_API_KEY`;
- an existing prepared request directory;
- an API project budget or alert;
- a passing local evaluation;
- a request to continue general release work.

Starting the provider test requires a separate written approval naming the
exact run ID, API organization/project, maximum authorized spend, approver, and
expiry time. Starting hosted tests separately requires written approval naming
the disposable staging systems and identities.

## Preserved overall test prompt

Use this prompt when commissioning the future campaign:

> Prove RoleSift release-candidate reliability in disposable staging.
>
> Use the committed decision-quality corpus and thresholds from commit
> `62df6f80a247ea612333353f8392f18095d90eb6`.
>
> Work only against explicitly approved staging systems and disposable test
> accounts. Do not access production data, merge, deploy, publish, or weaken
> release thresholds without approval.
>
> Run all 5,000 versioned job/profile cases against every intended production
> model and prompt configuration, with at least three generations per case.
> Measure false Apply, false Skip, fabricated or unsupported claims, semantic
> validity, action/score consistency, latency, token usage, cost, provider
> errors, and repeated-generation instability.
>
> Compare provider results with the deterministic local baseline and identify
> statistically meaningful regressions by scenario, archetype, wording, and
> formatting. Minimize every provider failure into a deterministic fixture
> where possible; otherwise preserve a redacted provider-response fixture and
> exact replay metadata.
>
> Test timeout, malformed-response, rate-limit, retry, cancellation, credit
> settlement/refund, and idempotent replay behaviour against disposable staging
> infrastructure. Exercise hosted authentication, RLS, CORS, account deletion,
> entitlement, webhook, and cache-repair flows with disposable identities only.
>
> Test the exact release extension package through install, update, browser
> restart, service-worker suspension/wakeup, permission grant/revocation, and
> recovery from extension updates.
>
> Establish provider-specific quantitative release thresholds and cost/latency
> budgets without weakening the existing zero-tolerance false-Apply,
> fabrication, invalid-payload, or action-consistency gates. Fix every P0/P1
> issue, add regression coverage, rerun the complete local and staging matrices,
> and produce clean commits.
>
> Stop and report before any production access, deployment, publication, merge,
> or destructive external action.

## Scope of the provider matrix

The versioned matrix is
`evals/decision-quality/v1/provider-matrix.json`. At the time of deferral it
specified:

| Configuration | Model alias | Scan tier | Cases | Repeats | Attempts |
| --- | --- | --- | ---: | ---: | ---: |
| `gpt-5.4-mini-quick` | `gpt-5.4-mini` | Quick | 5,000 | 3 | 15,000 |
| `gpt-5.4-mini-full` | `gpt-5.4-mini` | Full | 5,000 | 3 | 15,000 |
| `gpt-5.4-mini-deep` | `gpt-5.4-mini` | Deep | 5,000 | 3 | 15,000 |

The full matrix therefore contains 45,000 evaluation attempts. The prepared
run rejected 4,500 invalid/multi-advert attempts before provider invocation and
created 40,500 provider requests across seven JSONL shards.

The model aliases and request controls must be compared with the actual
production environment immediately before a future run. Any drift requires a
new versioned matrix and fresh local preparation; do not silently test a model
that is not the intended production configuration.

## Financial record at deferral

No paid provider call was made.

The locally prepared run was:

- run ID: `dq-provider-62df6f8-20260802`;
- provider requests: 40,500;
- approximate input tokens: 213,044,256;
- maximum output-token ceiling: 102,600,000;
- conservative Batch cost ceiling at the versioned prices: **USD $621.483192**;
- external calls recorded by the manifest: `false`.

This was a ceiling based on maximum output allowances, not a quote or a promise
of actual spend. A production-equivalent validation-retry wave could increase
the ceiling. Prices, cached-input treatment, taxes, exchange rates, output
lengths, and model availability may change. Recalculate the cost from a freshly
prepared manifest and current provider pricing before seeking approval.

OpenAI API usage is billed to the API organization/project that owns the key,
separately from ChatGPT/Codex subscriptions. See OpenAI's current
[billing separation guidance](https://help.openai.com/en/articles/9039756-billing-settings-in-chatgpt-vs-platform)
and [Batch API reference](https://platform.openai.com/docs/api-reference/batch/object?api-mode=responses).

## Required approvals and prerequisites

Do not proceed unless every checkbox is true.

### Funding and billing

- [ ] A finance-authorized maximum spend has been recorded in USD.
- [ ] The approved ceiling includes the first wave, possible validation retry
      wave, taxes, and contingency.
- [ ] The exact API organization and disposable project are named.
- [ ] The API billing owner has confirmed sufficient prepaid balance or an
      acceptable payment method.
- [ ] Project and organization spend controls have been reviewed.
- [ ] Alerts are configured below the authorized ceiling.
- [ ] If hard spend-limit enforcement is available, it is enabled and tested.
- [ ] The operator understands that a notification-only budget is not a hard
      cap and requests may continue after the threshold.

OpenAI's project documentation should be checked on the day of execution;
budget behaviour has changed over time. See
[Managing projects in the API platform](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).

### Isolation and credentials

- [ ] A dedicated disposable API project exists for this campaign.
- [ ] A fresh project-scoped API key has been created with only the permissions
      needed for files and Batch operations.
- [ ] The key is supplied through the shell or an approved secret manager and
      will never be committed, copied into an artifact, or pasted into a report.
- [ ] The account label is non-secret and uniquely identifies the approved
      disposable project.
- [ ] The hosted-test environment is explicitly confirmed as non-production.
- [ ] Disposable staging users, database, payments, webhooks, and extension
      identities have been named and approved.
- [ ] Production hostnames, project IDs, database references, and credentials
      are listed in a denylist for the operator.

### Code and evaluator readiness

- [ ] The worktree is clean and the exact candidate commit is recorded.
- [ ] Node 22 is active.
- [ ] The corpus index and generator reproduce commit `62df6f8` exactly.
- [ ] The provider runner has been code-reviewed and its tests pass.
- [ ] Production-equivalent second-attempt validation retry handling is complete
      and tested before provider submission.
- [ ] Unsupported-claim measurement is independent from the injected
      fabrication-sentinel metric.
- [ ] Failure fixtures retain redacted provider output and exact replay hashes.
- [ ] The deterministic baseline has been freshly regenerated and passes all
      committed thresholds.
- [ ] Current model pricing and context/output limits have been verified from
      primary provider documentation.

At the time this runbook was created, unfinished local evaluator-hardening edits
existed in `api/analyze-job.js` and
`scripts/provider-decision-quality-eval.js`. A future operator must either finish
and review that work or deliberately restore the last reviewed implementation.
Do not run from an unreviewed dirty worktree.

## Manual start procedure

The commands below are instructions for a future funded operator. **Do not run
them under the current deferral.**

### 1. Record the authorization

Create a ticket or signed run record containing:

```text
RoleSift provider evaluation authorization
Run ID:
Candidate commit:
Corpus commit: 62df6f80a247ea612333353f8392f18095d90eb6
API organization:
Disposable API project:
Non-secret account label:
Approved maximum total spend (USD):
Approval expires at (UTC):
Approver name/role:
Staging systems approved:
Production systems explicitly excluded:
Cancellation owner:
```

The approval must say explicitly that it authorizes OpenAI API charges. General
approval to test RoleSift is insufficient.

### 2. Establish a clean, reproducible local state

```bash
cd /path/to/rolesift
git status --short
git rev-parse HEAD
nvm use 22
node --version
npm run eval:decision-quality:generate
npm run eval:decision-quality
npm run fuzz:decision-quality
npm run test:critical-mutations
```

Expected conditions:

- `git status --short` is empty;
- the candidate commit is the one named in the approval;
- Node reports version 22;
- the corpus contains exactly 5,000 cases;
- every committed local release threshold passes;
- no command above contacts the model provider.

If any condition fails, stop. Do not compensate by editing or weakening a
threshold during the run.

### 3. Prepare a fresh provider request set locally

Choose a new immutable run ID that includes the candidate commit and UTC date:

```bash
npm run eval:decision-quality:provider -- prepare \
  --run-id dq-provider-<candidate>-<yyyymmdd> \
  --limit 5000 \
  --repeats 3
```

Preparation is local-only. It must leave
`authorization.externalCallsMade` as `false` in:

```text
artifacts/decision-quality/v1/provider-runs/<run-id>/run-manifest.json
```

Manually inspect the manifest and verify:

- candidate commit, branch, runtime, and dirty flag;
- corpus version, seed, index hash, and expanded-corpus hash;
- prompt-source and response-schema hashes;
- all intended configurations and production model aliases;
- 5,000 cases and at least three repeats;
- exact attempt, preflight-rejection, and provider-request totals;
- every shard has a SHA-256 hash and remains within provider file/request limits;
- pricing timestamp and source;
- first-wave and maximum retry-wave cost estimates;
- the combined ceiling is below the written funding authorization;
- `externalCallsMade` is `false`.

Keep the old prepared run only as historical evidence. Never submit an old
request set merely because it is already available.

### 4. Optional low-cost plumbing pilot

A pilot is permitted only if the written funding approval explicitly includes
it. A pilot does not satisfy the 5,000-case release gate.

Prepare a separate pilot run ID and a small case count. Do not mutate or reuse
the full-run manifest. Verify upload, structured output, collection, retry-wave,
redaction, and evaluation behaviour. Set a separate pilot spend ceiling and
stop after the approved request count.

Do not interpret a passing pilot as evidence that the full matrix passes.

### 5. Load the approved credentials without printing them

In a private shell, export a project-scoped key through the approved secret
mechanism. Do not put the key in shell history, command output, screenshots, or
the run record.

Set the two explicit safety gates only after rechecking the approval:

```bash
export ROLESIFT_PROVIDER_EVAL_APPROVED=1
export ROLESIFT_PROVIDER_EVAL_ACCOUNT_LABEL='<approved-non-secret-label>'
```

`OPENAI_API_KEY` must point to the named disposable project. Confirm the project
identity in the API dashboard without displaying the secret value.

### 6. Submit one shard only

Never begin with `--all`.

```bash
npm run eval:decision-quality:provider -- submit \
  --run-id <approved-run-id> \
  --shard 0
```

Immediately record:

- UTC submission time;
- Batch ID and input file ID;
- shard index and SHA-256;
- API project/account label;
- request count;
- current project usage;
- operator and approver.

Check status and cost telemetry before submitting another shard:

```bash
npm run eval:decision-quality:provider -- status \
  --run-id <approved-run-id>
```

Submit further shards individually only while all stop conditions remain false
and cumulative exposure remains within the approved ceiling. `--all` should be
reserved for a separately reviewed automation environment with effective hard
spend enforcement.

### 7. Collect and evaluate the first wave

After every submitted shard reaches a terminal state:

```bash
npm run eval:decision-quality:provider -- collect \
  --run-id <approved-run-id>

npm run eval:decision-quality:provider -- evaluate \
  --run-id <approved-run-id>
```

Do not ignore failed, expired, or missing request lines. Completeness is a
release gate.

If the reviewed runner supports a production-equivalent validation retry wave,
prepare that wave only from first-attempt retryable failures, inspect its
manifest and incremental ceiling, obtain additional approval if needed, and
submit it one shard at a time. Do not synthesize success by applying local repair
where production would make a second provider call.

### 8. Cancel safely if required

The current runner does not provide a cancellation command. A future operator
may cancel an in-progress Batch using the provider API only after identifying
the exact disposable-project Batch ID. OpenAI documents cancellation as:

```bash
curl -X POST "https://api.openai.com/v1/batches/<exact-batch-id>/cancel" \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -H "Content-Type: application/json"
```

Cancellation can take time and partial results may remain available. Treat work
already completed as potentially billable, collect the terminal status, and
record the final usage. Never cancel by guessing an ID or while authenticated to
an unverified project.

### 9. Run the separate disposable-staging matrix

Batch results do not prove synchronous latency, hosted request behaviour, or
credit settlement. Only after separate staging authorization:

- run synchronous Quick, Full, and Deep latency samples;
- exercise timeout, malformed response, rate limit, validation retry, provider
  cancellation, client cancellation, and idempotent replay;
- prove each credit reservation is settled once, refunded once on eligible
  failure, and never double-spent;
- exercise hosted authentication, RLS, CORS, account deletion, entitlement,
  webhook, and cache-repair flows using disposable identities;
- retain sanitized request IDs, timestamps, logs, database assertions, and
  before/after balances;
- stop immediately if any hostname, database reference, user, or credential is
  not on the approved staging inventory.

### 10. Test the exact extension package

Build once from the approved candidate commit, record the ZIP SHA-256, and use
that exact artifact for all lifecycle checks:

- clean install;
- upgrade from the prior release package;
- full browser restart with an explicit persistent test profile;
- service-worker suspension and wakeup;
- permission grant, revocation, and restoration;
- disable/re-enable;
- recovery from extension update;
- repeated popup/extraction cycles;
- confirmation that signed-out/offline flows fail safely;
- confirmation that no unapproved network origin is contacted.

An unpacked-extension reload is not a substitute for a real version-to-version
upgrade test. Chrome Web Store publication or production update is explicitly
out of scope without separate approval.

## Stop conditions

Stop all new submissions and notify the cancellation owner if any of these
occurs:

- cumulative actual plus committed exposure approaches the approved ceiling;
- billing attribution or API project identity is uncertain;
- the project budget is alert-only when hard enforcement was required;
- a shard or retry wave was not included in the approved estimate;
- the manifest, corpus, prompt, schema, model, or source commit hash drifts;
- any production hostname, database, account, data, or credential appears;
- false Apply, fabrication, invalid-payload acceptance, or action-consistency
  count is non-zero;
- provider errors exceed the versioned budget;
- results are missing or duplicated;
- a P0/P1 security, credit, deletion, authorization, or privacy issue appears;
- the operator cannot prove which Batch IDs are active.

If a stop condition occurs, do not weaken a threshold, silently drop cases,
resubmit an entire matrix, or switch accounts. Preserve evidence, calculate the
remaining exposure, cancel exact active Batch IDs if authorized, and report.

## Release thresholds that must not be weakened

The authoritative values remain in
`evals/decision-quality/v1/thresholds.json` and
`evals/decision-quality/v1/provider-matrix.json`. At deferral they included:

| Gate | Threshold |
| --- | ---: |
| False Apply rate | 0 |
| Fabrication escape rate | 0 |
| Unsupported-claim escape rate | 0 |
| Action/score contradictions | 0 |
| Invalid-payload false acceptance | 0 |
| False Skip rate | at most 1% |
| Semantic validity | at least 99% |
| Repeated action instability | 0 |
| Provider error rate | at most 0.5% |
| Quick synchronous p95 | at most 15 seconds |
| Full synchronous p95 | at most 25 seconds |
| Deep synchronous p95 | at most 32 seconds |

Future pricing or model variance is not a reason to relax a decision-quality
gate. Any change requires a separately reviewed threshold-version change and
explicit approval.

## Required evidence and final deliverables

Retain, hash, and reference:

- approval record and funding ceiling;
- exact run IDs, seeds, commands, timestamps, commit and branch;
- environment description without secret values;
- corpus, prompt-source, schema, request-shard, response, and package hashes;
- API organization/project label and all Batch IDs;
- request counts, terminal states, token usage, actual cost, and resolved model
  snapshots;
- Wilson confidence intervals and per-stratum results;
- exact paired comparison with the deterministic baseline;
- ranked P0-P3 failures;
- minimized deterministic fixtures or redacted provider-response fixtures with
  replay metadata;
- staging security/database/credit results;
- synchronous cost and latency baselines;
- exact-package Chrome lifecycle results;
- fixes, regression coverage, and complete rerun evidence;
- remaining risks and an explicit ship/no-ship recommendation.

Do not commit secrets, raw personal data, production identifiers, or unredacted
provider responses. Do not push, merge, deploy, publish, or access production as
part of this procedure.

## Current decision

**NO-GO: unfunded.** Keep the campaign deferred. Local-only work may resume only
when explicitly requested, and paid/provider or hosted-staging work may begin
only after the separate written approvals above.
