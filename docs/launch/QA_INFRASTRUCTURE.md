# Launch QA infrastructure

Updated 2026-12-02. This is the QA-01 infrastructure handover, not a launch approval. The workflows are authored locally; no GitHub run, required-check rule, deployment, or production acceptance is asserted here.

## What is implemented

| Lane | Trigger / command | Evidence it provides |
| --- | --- | --- |
| Application | Pull request, push to `main`, or manual `Launch CI`; `node scripts/qa-launch-run.js fast` | Existing `npm test`, actual loopback HTTP smoke with external services mocked, static migration deployment contracts, static site build. |
| Database | Same workflow, separate job; `node scripts/qa-launch-run.js database` | Real disposable Postgres 17: migration replay, catalog/grant checks, settlement, credit ledger, billing holds, deletion/concurrency chaos, two-user RLS denial tests. |
| Decision reliability | Manual `Launch deep checks`; `node scripts/qa-launch-run.js reliability` | Frozen prospective policy over the unchanged 5,000-case corpus, three repeats, strict unknown/explicit-negative/ambiguity gates, 20,000 fuzz iterations / 20,018 actual assertions, four unmutated baseline suites, 18 critical mutations. No model generation. |
| Package | Manual `Launch deep checks`; `node scripts/qa-launch-run.js package` | Node 22 requirement, clean-source release packaging, manifest/security validation, byte-for-byte repeatability. Produces a local ZIP; does not upload it to Chrome Web Store or deploy. |

The reliability lane runs each mutation target's unmutated test before mutation testing. The existing mutation runner counts any failed child as a killed mutant; a broken baseline must not be reported as successful mutation coverage. Mutation coverage remains limited to those 18 authored changes, not a general proof of correctness.

The reliability lane explicitly selects `--policy vnext`. Its separately reviewed mapping was frozen before evaluation; original v1 expectations and artifacts are preserved. Each invocation writes a unique prospective evidence directory. See [policy mapping, commands and limitations](../../evals/decision-quality/policy-vnext-20261202/README.md).

The large deterministic corpus is synthetic contract coverage. Generated variants and repeated executions are not 15,000 independent user journeys, fresh model answers, or independently adjudicated cases. In particular, old expected outcomes must be reviewed when the missing-evidence versus confirmed-ineligibility policy changes; passing old expectations cannot approve the new policy.

## Isolation and cost controls

- No workflow references production secrets, provider keys, deployment tokens, Stripe accounts, real users, or `pull_request_target`. Permissions are `contents: read`; checkout credential persistence and package-manager caching are disabled. Action versions are pinned to verified upstream commit SHAs.
- Dependency installation uses the lockfile and `npm ci --ignore-scripts --no-audit --no-fund`. This setup step downloads dependencies; the test phase is provider-offline. Hosted CI minutes remain subject to the repository's GitHub plan.
- The runner accepts only four fixed command lists, requires Node 22, rejects root `.env` / `.env.*` files except example/sample/template files, and creates an allowlisted child environment. Inherited provider credentials, proxy settings, remote smoke targets, and arbitrary `NODE_OPTIONS` are removed. User npm configuration is disabled for child commands.
- A preload inherited by child Node processes rejects non-loopback HTTP, HTTPS, fetch, TCP and TLS connections, including HTTP redirects. The self-test verifies those denials and a successful real loopback response. Paid checkout and model-use flags default off; tests may deliberately exercise mocked enabled paths.
- This preload prevents accidental egress in trusted tests; it is **not an operating-system sandbox for malicious code**. Native subprocesses and code deliberately replacing the guard are outside that boundary. Review changes to the command lists and test subprocesses. The local Postgres CLI is explicitly allowed and separately constrained to a disposable loopback URL with no query/hash overrides.
- The database job uses an ephemeral Postgres 17 service with throwaway credentials and a loopback port. Local execution requires both an explicit local URL with a username and `ROLESIFT_DISPOSABLE_DB=1`. The suite creates/drops replay databases and exercises destructive fixture lifecycle operations: never point it at a database containing valuable local data.
- Only sanitized command summaries under `artifacts/launch-ci/*.json` are uploaded, retained for 14 days. They contain commit, dirty-source status, command, exit code and timing; no environment values or raw output. Full synthetic test details remain in their existing local artifact directories. CI console output still comes from the existing test scripts and must retain their no-raw-user-data rules.

None of these lanes submits a paid AI evaluation. This implementation consumed **$0 in provider API usage**. The user's earlier $10 total authorization, including retries, and reported $8 account balance do not reset when CI is introduced. Any live evaluation remains a separate, explicitly budgeted operation using the persisted spend ledger and the lower available remaining limit.

## Running locally

Use a clean checkout without local secret files and Node 22. Do not copy production configuration into it.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/qa-launch-self-test.js
node scripts/qa-launch-run.js fast
node scripts/qa-launch-run.js reliability
```

`--plan` prints the selected command list without running it, for example `node scripts/qa-launch-run.js reliability --plan`. The database plan still requires its explicit disposable target. The package lane requires a committed, clean source tree and system `zip` / `unzip`; it writes `dist/rolesift-release.zip` and therefore replaces an existing candidate in that checkout.

For a new, empty local Postgres 17 instance owned by the tester:

```sh
ROLESIFT_DISPOSABLE_DB=1 \
ROLESIFT_REPLAY_ADMIN_DB_URL='postgresql://LOCAL_TEST_USER@127.0.0.1:LOCAL_TEST_PORT/postgres' \
node scripts/qa-launch-run.js database
```

Replace the two placeholders with the temporary instance's user and port. The principal needs local role/database creation privileges. Set `PSQL_BIN` to a trusted local `psql` binary if it is not on `PATH`. Prefer a temporary cluster or the workflow's ephemeral service, not a developer's shared database. Local macOS `initdb` may need a valid locale such as `LC_ALL=C` and `--encoding=UTF8`.

## Coverage and remaining gaps

| Critical journey / risk | Implemented regression evidence | Still needs real-system acceptance |
| --- | --- | --- |
| Registration, login, expiry, logout, onboarding | Existing auth timeout, site auth-flow, entitlement/invite and HTTP denial fixtures in the fast lane. | Fresh registration, actual email delivery/confirmation/reset, cookie/session behaviour across browser and installed extension on the deployed candidate. |
| Paste/TXT/PDF CV and profile review/save | Parser resource limits, profile evidence/qualification boundaries, malformed-input and entitlement/recovery fixtures. | Representative browser upload/review/edit/save, supported and unsupported PDFs, cancellation/retry and verified storage consent. Paid extraction quality is separate. |
| Quick / Profile / Strategy scan | Structured result, payload validation, grounding/calibration/cache/history regressions and deterministic corpus. | Current-model quality on independently labelled cases; real UI rendering across all three modes and the final deployed revision. Contract fixtures cannot certify provider semantics. |
| Optional requirements, missing/unknown evidence, duration, degree equivalence | Independently reviewed prospective oracles, 147 cases across three tiers / 294 stale-response repairs / 1,210 assertions, plus strict prospective 5,000-case gates. | Fresh provider responses and browser acceptance on the final deployed candidate. The generated corpus covers reviewed archetype transformations; it does not replace held-out realistic cases or human review. |
| Credit costs, failed scans, retries and duplicate requests | 2/5/10 cost contracts, loopback API tests with mocked dependencies; actual Postgres settlement/idempotency/concurrency and ledger tests. | Final candidate against the intended test environment, including service/provider timeout and recovery paths. |
| Upgrade, checkout, portal, invoices, webhook retries | Mocked Stripe checkout/webhook/reconciliation/account-deletion contract tests; actual disposable SQL for billing holds and atomic writes. | Stripe test-mode hosted checkout/portal/webhook lifecycle on the candidate; separate live configuration validation and founder launch decision. No actual Stripe transaction is covered by these CI jobs. |
| Isolation, security, privacy, injection and abuse | Auth/ownership/URL/CORS/rate-limit/message-boundary/input-validation fixtures, data-minimization checks, actual two-user SQL/RLS denials and grant/search-path tests. | Deployed configuration/CSP/log review, live two-user acceptance where required, and independent security review. This is not a penetration test or comprehensive dependency-vulnerability audit. |
| Account deletion | API state-machine fixtures and actual disposable SQL deletion/lease/concurrency/rollback chaos. | End-to-end removal involving hosted Auth, billing, storage and any other configured integrations, including partial failures. |
| Extension popup/overlay, navigation and supported job sites | Existing extraction snapshots, content/message/cache/race tests. | Installed final package in Chromium, real browser job pages, popup plus overlay, auth, empty/error/loading states, accessibility and narrow screens. |
| Performance and resilience | Timeout/resource-bound tests, deterministic evaluation timing, seeded DB contention/chaos. | Real browser endurance, hosted cold/warm latency, representative load and provider failures. Local timing is not a hosted service SLO. |
| Release, backup, rollback, alerts | Static site build and manually triggered package/reproducibility validation. | Deployment smoke, migration/rollback approval, database backup/restore drill, actual monitoring/alert delivery and recovery runbook exercise. |

## Separate browser, live-AI and release checks

The existing `scripts/test-extension-lifecycle-endurance.js` is a **real Chromium CDP harness**, not a VM-only test. It requires a dedicated browser with the candidate extension loaded, a loopback fixture server and local page target, and `ROLESIFT_ENDURANCE_CDP_PORT`. It writes a synthetic storage probe into that browser's extension profile. Use a disposable browser profile; do not aim it at a user's ordinary browser. It is intentionally absent from the automatic workflows because those prerequisites are not provisioned. Node egress protection does not constrain network requests made by a separate browser process.

After preparing that isolated browser environment, run the existing endurance command with its CDP port and retain its lifecycle/fixture result. The aggregate `check:reliability-performance` additionally needs its database and browser artifact prerequisites; do not run it as a standalone substitute for those checks.

Live AI evaluations must be planned and run outside these offline lanes: synthetic inputs only, current deployed/model/prompt version recorded, independent expected outcomes, cost reservation before requests, usage accounting including retries, and stop before the remaining authorized cap. CI deliberately has no workflow input that enables provider calls or accepts a provider key.

Package validation is not publication. Before any release, use a clean final commit, rerun the required lanes, independently review the outcome, build the candidate, verify the installed artifact and deployed source agree, and complete the manual commercial/operational gates in the ship plan. Do not relax a failed gate solely to get a green badge.

## Verification performed during implementation

On 2026-12-02, Node 22.22.2, base commit `f2a9ae8f053bb50d13acd830cd40d39f7fbb9d96` with concurrent uncommitted runtime changes:

- QA isolation self-test passed, including child-process inheritance, remote database/query-override rejection, blocked provider requests and successful real loopback HTTP.
- Existing auth-timeout and scan-timeout checks, **66/66** loopback API smoke cases, **29/29** static migration deployment contracts and static build passed through the sanitized environment/preload.
- The database lane passed at **17:50:45–17:51:04 UTC**, on a new Postgres **17.10** cluster: all **57** migrations replayed, catalog **319 passed / 0 warnings / 0 failures**, deployment contracts **45/45**, settlement/ledger/billing/function-hardening/RLS suites, and **24** seeded deletion/entitlement chaos rounds. The replay database and temporary cluster were removed. A sandbox shared-memory restriction required a narrowly scoped local execution escalation; no external database was contacted.
- The preliminary reliability run passed corpus generation, deterministic evaluation (**5,000 cases / 15,000 executions**), fuzz (**20,007 assertions**) and **18/18** mutations. It then exposed the missing Chromium prerequisite. The unsupported automatic endurance step was removed and baseline prerequisites were added. These historical v1 results are harness compatibility evidence only; they do not certify the prospective policy. See the later prospective verification below.
- Both workflow files parsed successfully as YAML. This is local syntax validation, not GitHub Actions execution or full actionlint validation. The new package lane has not been executed in the dirty shared worktree, because its existing clean-source requirement is intentional and it would replace the recorded candidate ZIP.
- A full `npm test` was not repeated for this infrastructure subtask; final integration must run it on the completed source. No production change or provider request was made.

The newer runner includes `workingTreeDirty` in future JSON summaries. The first local database/reliability reports above predate that metadata addition and must be read with the dirty-source qualification here. Do not use their base commit alone as proof of final-source acceptance.

## Prospective policy verification — final local snapshot

The complete guarded reliability lane passed at **2026-12-02 18:38:18–18:40:12 UTC** on Node 22.22.2, base commit `3ae217e7676046df7fcafaa825d85634fe167611` with recorded dirty-source status. Runtime SHA256 remained **`705cd91d6136a312ac7605715a364d806142ce8eb6afa609c109078cc6698b35`** throughout each stage:

- **5,000 cases / 15,000 deterministic executions:** all 17 original and prospective gates passed; zero false Apply, false Skip, strict action mismatches, missing criterion confirmations/ambiguity caveats, injected fabrication escape or invalid payload acceptance; all 13,500 accepted-payload executions semantically valid.
- **20,000 fuzz iterations / 20,018 actual assertions:** zero failures, with original explicit-negative properties retained.
- **18/18 critical mutations detected**, after all four unmodified target suites passed. The original late-seniority mutant first survived; the preserved report exposed missing provider-unknown coverage. The strengthened test retains the original case and checks all four provider statuses in both original and consistent senior-role contexts. No mutant was dropped or relabelled.
- All eight historical v1 artifact hashes remained unchanged. Frozen mapping/source/threshold checks, isolation self-test, modified script syntax and `git diff --check` passed. A preceding run that overlapped a runtime edit correctly failed provenance and remains invalid integration evidence.

Exact evidence paths, frozen mapping rationale, original survivor report and final source hashes are in the [prospective policy record](../../evals/decision-quality/policy-vnext-20261202/README.md). `artifacts/launch-ci/reliability.json` records the completed local lane. These totals supersede the preliminary v1 compatibility totals **only for prospective policy acceptance**; historical outputs remain historical. Fresh provider/browser acceptance and observed GitHub CI are separate gaps. This work made no provider calls and consumed **$0** in API usage.

## Enabling and maintaining the gates

1. Review and commit the workflow/scripts with the final application changes; push through the repository's normal approved process. These local files alone do not activate remote CI. A read-only remote HEAD lookup confirmed `main` is the default branch for the configured origin.
2. Observe the first GitHub run on the intended repository and branch. Resolve any runner/dependency or application failures without injecting production credentials. No successful remote run has been observed by this subtask.
3. Once the checks exist, a repository administrator can require **Offline application checks** and **Disposable Postgres contracts** in the branch ruleset and require review before merging. This administrative change has not been performed.
4. Run **Launch deep checks** manually for a release candidate; review both reliability and package jobs. Keep the commit, artifact hash and independently reviewed manual evidence with the release record.
5. Add regression cases when a bug is found. Keep human-labelled AI cases separate from generated expectations; revisit labels when product policy changes. Recheck the guard when introducing HTTP libraries, child processes or additional commands. Review upstream action updates before changing pinned SHAs.

Workflow references: [GitHub Postgres service containers](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers), [checkout permission and credential settings](https://github.com/actions/checkout), [Node setup and package-manager caching](https://github.com/actions/setup-node). These inform the workflow configuration; they are not evidence of a completed run for RoleSift.

## Remote publication boundary — rechecked 2 December

The configured `Seb-Collie/rolecheck` origin resolves to the public repository `Seb-Collie/rolesift`, default branch `main`; the connected account has write access. No branch was pushed or remote workflow dispatched during this check. Local handover documents contain founder-specific operational/commercial information, so a public release diff needs review before publishing those commits. Main-project previews are now Vercel-authenticated, but they still share production environment entries and are not isolated test infrastructure. Existing local CI results are not described as observed GitHub runs.
