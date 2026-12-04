# Decisive-blocker density regression

`cases.json` freezes two **saved provider-output structures after the original repair** from the paid, synthetic v15 shard: deep83 (an active ICA qualification is required but the candidate has not passed) and quick85 (five-day London attendance is required but the candidate cannot attend). They failed only the old skill-array count; the other implemented semantic gates passed. These are exact recorded structures, not fabricated passing model answers.

The prospective expectations and 13 negative-control specifications were frozen at **2026-12-02T18:56:44.824Z**, before the decisive-density branch was implemented/tested. Original response runtime was `705cd91d6136a312ac7605715a364d806142ce8eb6afa609c109078cc6698b35`; concurrent unrelated fixes meant runtime at fixture freeze was `5c7c83de57b1a149043b0a4245e0c95d18820c1de5fc32a143b851c8b07e1032`. Both hashes are retained. Fixture SHA256 is `a622960e70faff39c5f9d683801c8f043b16c7bea61609286f9452cd967d0476`; the script pins it so accidental relabelling fails.

Run offline with Node 22:

```sh
node scripts/check-decisive-blocker-density.js
```

The script executes **26 cases / 61 assertions**: two complete positive semantic validations and 24 negative variants. Negative controls assert the specific density gate, not merely any rejection, for unknown/pending/conflicting evidence, invented blockers, positive action, high ROI, no skill signals, no high blocker, absent profile, and insufficient remaining job/profile/quotation evidence. The missing-deep-sections control asserts that the independent paid-tier section gate remains active. Unknown/pending/conflicting inputs use the already frozen paired oracle and separately verify their actual prompt state has no unmet criterion. Quick has no original profile-count minimum, so that particular negative is deliberately tested only in deep mode.

The exception is allowed only for a genuinely resolved material unmet requirement, correctly covered by a grounded high blocker, with Skip/low ROI and at least one skill signal. This suite does not authorize a universal lower floor or the restoration of unsupported matches. It validates the density branch directly against frozen structures; broader raw-response repair is tested/replayed separately.

`missing-gap-records.json` separately preserves full81, full91 and deep91 before/after data and the expected commercial React / production AWS / incident-response gaps. Those are resolver/removal defects, not density-policy examples, and are intentionally excluded from this focused script's acceptance total. Parent owns their resolver regressions and full saved-response replay.

## Observed verification

First complete run on runtime `bacae928153e61d61fd055786252486f76eb089a3429c936c06f83a1ef2b7ebd`: **26/26 cases, 61/61 assertions passed**, with zero provider calls. The corresponding artifact is `artifacts/launch-2026-12-01/ai-acceptance/density-regression-first-run.json`.

An isolated in-memory mutation forcing `hasGroundedDecisiveMandatoryBlocker` to return false caused **exactly the two positive cases** to fail with `INSUFFICIENT_EVIDENCE_DENSITY`; all negative controls retained their expected rejection. No runtime file was changed. Evidence: `density-regression-disabled-branch.json` in the same artifact directory. Script syntax and `git diff --check` passed.

The original paid phase remains recorded as failed. These offline regression results do not approve another submission or establish fresh-model accuracy.
