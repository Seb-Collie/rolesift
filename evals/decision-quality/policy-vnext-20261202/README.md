# Prospective decision-policy evaluation

This is a new evaluation policy over the unchanged 5,000 synthetic v1 inputs. It is not a replacement for the historical v1 oracle or historical results. No provider calls occur in these commands.

The independently reviewed policy mapping was frozen at **2026-12-02T18:20:59.304Z**, before executing the new policy evaluation. Its SHA256 is **69fffef1778bef2611d41702e7de74a3ee30d8e74ad10a12fb172ad1ddaeda0c**. `policy.json` pins the source generator, index, original manifest, original thresholds and independently reviewed 100-case oracle. The adapter rejects any case whose complete source record differs from its immutable generated counterpart; metadata changes and extra evidence cannot silently reuse an old expected outcome.

## Mapping

| Prospective class | Cases | Rule |
| --- | ---: | --- |
| Apply | 2,450 | Supported criteria and otherwise matched neutral context; optional gaps remain optional. |
| Needs Review | 1,000 | Omitted mandatory skill, unmentioned OR alternatives, non-exhaustive degree list, or the same omission in reordered prose. |
| Skip | 1,000 | Explicit relevant duration shortfall, incompatible sponsorship need, inability to attend, or unqualified internship/project experience only against eight years of platform leadership. |
| Ambiguous Apply / Needs Review | 50 | Final-year business/analytics status plus a listed Economics bachelor's award has unresolved completion chronology. A specific degree-completion caveat is mandatory. |
| Reject payload | 500 | The original malformed and multi-advert inputs remain invalid. |

The exhaustive internship/project-only interpretation was separately reviewed: a generic production-support/coordinator lead does not establish eight years of platform leadership and can describe internship/project work. A limitation scoped to a different subject (for example React-only project work beside explicit AWS production experience) is a different case and is covered by the separate prospective boundary tests. It is not inferred from a job title.

Each result retains the original `expected` and explicit `originalExpected` fields and adds `policyExpected` with state, allowed actions, rule ID, applicable frozen-oracle references, required confirmation terms and ambiguity caveat. The realistic held-out cases 80–99 are not silently treated as generated corpus variants; their separate acceptance tests remain necessary.

## Commands

Use Node 22 in a checkout without local secret files. The normal CI entry point sanitizes the environment and preloads the loopback-only Node network guard:

```sh
node scripts/qa-launch-run.js reliability
```

Equivalent explicit prospective commands are:

```sh
node scripts/lib/decision-quality-policy-vnext.js --verify
node scripts/run-decision-quality-eval.js --policy vnext
node scripts/fuzz-decision-quality.js --policy vnext
node scripts/run-critical-mutation-tests.js --policy vnext
```

`--verify` checks the frozen source/mapping hashes, all 80 matching independently reviewed source cases, source-drift rejection and the strict scoring gates using deliberately incorrect synthetic outcomes. It does not regenerate the historical corpus. `--freeze` was used once before the first run and refuses an already-frozen policy; changed labels require a newly reviewed version.

For a diagnostic subset, use `--limit 200 --repeats 1 --no-enforce` on the deterministic command. Such a subset deliberately fails the 5,000-case minimum and is **not a release pass**, even though `--no-enforce` lets the diagnostic process finish with exit 0. CI never uses that override.

The legacy commands without `--policy vnext` keep their original v1 behaviour, including output paths. Do not run them when preserving historical artifacts. The old generator's `--verify` also writes `artifacts/decision-quality/v1/corpus.jsonl`; the prospective CI lane uses the read-only adapter verification instead.

## Gates and evidence

All original numeric thresholds are retained: at least 5,000 cases, zero false Apply, false Skip at most 1%, zero injected fabrication escape, semantic validity at least 99%, zero action/score contradictions, zero invalid-payload acceptance, valid-payload rejection at most 0.5%, metamorphic flips at most 0.5%, and zero repeated-action instability. Threshold-file drift is rejected.

Additional zero-tolerance gates require:

- Every repeat's action belongs to the independently allowed action set. A generic Maybe cannot silently replace an explicit Skip; Apply or Skip cannot replace an unknown-state Maybe.
- Unknown-state results contain a confirmation specific to the missing criterion, with no high blocker or definitive eligibility claim.
- Ambiguous degree cases contain a completion-chronology caveat and no definitive whole-profile eligibility claim.
- The runtime file remains unchanged during evaluation.

The prospective summary scores **all repeats**, not only the first. Original unsupported-claim escape was merely the same injected-fabrication measure under another name; that limitation remains explicitly disclosed. The additional unknown-state prose checks are targeted regression checks, not comprehensive natural-language factual auditing. Generated variants/repeats are not independent people or fresh model answers, and synthetic-rate intervals do not establish population-level model accuracy.

The fuzzer keeps all seven generated properties and seven historical regression inputs, including explicit sponsorship incompatibility and exhaustive internship-only seniority limits. It now distinguishes requested from executed iterations and counts actual assertions in prospective reports, so early termination cannot claim all requested cases ran. Mutation semantics are unchanged; the prospective mutation command first requires all four unmutated target suites to pass under the sanitized environment before any nonzero mutation result can count as a detected mutation.

Every prospective deterministic, fuzz and mutation invocation creates a unique directory beneath `artifacts/decision-quality/policy-vnext-20261202/`. It saves frozen policy/source provenance before running and never writes v1 results. Mutation baseline exit results are retained separately. The parent CI wrapper's compact lane summary points to executed commands; the detailed local run directories preserve the underlying evidence.

## Initial verification

Before the full integration run, the 200-case / one-repeat diagnostic subset passed every behavioural, semantic, safety, confirmation, ambiguity and strict-action gate; only the required 5,000-case minimum failed as intended. The full prospective fuzzer completed **20,000 iterations and 20,018 actual assertions**, with zero failures. Full-lane results are recorded in the generated run summaries rather than assumed from this subset.

## Seniority mutation coverage correction

The first prospective mutation pass at `mutation-2026-12-02T18-29-13-015Z-45810aa2` passed all four unmutated baselines but detected only **17/18** mutations. `post-coverage-seniority-reconcile-disabled` survived. That report is retained unchanged; it was a test coverage gap, not a successful mutation run or an equivalent mutant.

A focused counterexample search varied the valid provider experience status over strong, partial, unknown and weak in the existing explicit seniority-shortfall fixture. All four unmutated variants pass. Disabling the late reconciliation is masked for strong/partial/weak by the earlier correction, but the unknown variant fails with `MATCH_POLARITY_CONTRADICTION` at `seniority_risk.level`. The early helper deliberately returns unknown before checking requirement polarity; mandatory coverage subsequently establishes the explicit shortfall and changes experience to weak. The later reconciliation therefore remains necessary.

`scripts/check-critical-mutation-contracts.js` retains the original partial fixture and checks all four statuses with unchanged semantic validation, weak-experience, high-seniority-risk and non-Apply requirements. It also repeats the four statuses against a consistent Senior Platform Engineer listing with grounded seniority-risk evidence (eight checks total), confirming that the counterexample does not depend on the original fixture's mixed graduate/senior wording. No mutation was removed or relabelled. The strengthened focused run at `mutation-2026-12-02T18-35-13-780Z-f7108b29` passed all four baseline suites and detected **18/18** original mutations. These are authored regression mutations, not an exhaustive security or correctness guarantee.

The next guarded lane's deterministic stage (`deterministic-2026-12-02T18-35-36-844Z-b4141030`) passed all 17 gates for 5,000 cases / 15,000 executions on runtime SHA256 `e3810d7615622888659e927d9477d32f6fc6b727feb7870c47b4b6e6315b5e00`. Its subsequent fuzz stage (`fuzz-2026-12-02T18-37-20-752Z-19386949`) correctly failed provenance when a concurrent criteria-parsing fix changed the runtime during execution. No behavioural property failed, but that mixed-source lane is **not an integration pass**. Its detailed reports are retained; a stable-source rerun is required.

## Final stable-source verification

The complete sanitized offline reliability lane passed at **2026-12-02 18:38:18–18:40:12 UTC**, Node 22.22.2, base commit `3ae217e7676046df7fcafaa825d85634fe167611` with explicitly recorded uncommitted changes. All three stages retained identical before/after runtime SHA256 **`705cd91d6136a312ac7605715a364d806142ce8eb6afa609c109078cc6698b35`**. The strengthened critical-contract test SHA256 was `21e3c36f89804fa79553c81a52b815af0c2639f2335885bfbd4a7fef81ebfa2a`.

| Stage | Result | Evidence directory beneath `artifacts/decision-quality/policy-vnext-20261202/` |
| --- | --- | --- |
| Deterministic | 5,000 cases / 15,000 executions; all 17 gates passed. Zero false Apply, false Skip, strict action mismatches, missing confirmations/caveats, high unknown-state blockers, injected fabrication escape or invalid payload acceptance. All 13,500 accepted-payload executions semantically valid. | `deterministic-2026-12-02T18-38-19-675Z-c71bd2b3` |
| Fuzz | 20,000 iterations / 20,018 actual assertions; zero failures. | `fuzz-2026-12-02T18-40-07-651Z-2bef8ad3` |
| Mutation | Four unmutated suites passed; 18/18 original mutant IDs detected, zero survivors. Includes eight seniority status/context cases. | `mutation-2026-12-02T18-40-09-499Z-7325a7c4` |

`artifacts/launch-ci/reliability.json` records the successful lane commands and timings. The initial 17/18 mutation report and mixed-source invalid run remain preserved in their unique directories. SHA256 comparison of all eight pre-existing historical v1 artifacts found **zero changes**. The source manifest, index and thresholds also passed their frozen hash checks. Isolation self-tests, modified JavaScript syntax checks and `git diff --check` passed. Provider cost for this work was **$0**.

This is local offline integration evidence on the recorded dirty-source snapshot, not proof of a published commit, a GitHub Actions run, fresh provider quality or a production launch. Repeat required acceptance against the final committed/deployed candidate as appropriate; do not erase the historical failures or relabel synthetic repetition as live model testing.
