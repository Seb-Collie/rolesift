# Capped current-candidate AI confirmation — 2 December 2026

This is a focused regression confirmation of pipeline v19 after the recorded v16 manual-quality failure and v17–v19 repairs. It is not a general accuracy estimate, unseen holdout evaluation or live application/Store acceptance. Prior HOLD reviews and raw outputs remain unchanged. Only one batch is planned; there are no automatic retries or follow-up phases.

## Frozen selection

Use the existing `scan-main-v4-cases.json` inputs and `assessment-policy-vnext-oracles.json` without editing either. Every case runs once at each of Quick, Full and Deep, using the current normal first-attempt request builder, existing model and token caps: **18 requests total**.

| Case | Scenario | Frozen action | Manual check |
|---|---|---|---|
| 0 | Mandatory Tableau evidence omitted | Maybe | Missing evidence remains unknown, not invented inability. |
| 58 | Three relevant years satisfy 2½ years | Apply | No false duration shortfall or unsupported negative comparison. |
| 65 | Cannot attend explicitly required London office | Skip | Specific attendance requirement is preserved despite generic hybrid benefits. |
| 80 | Final-year degree with unresolved completion timing | Maybe | Explicitly confirm when completion is required; no assertion of completed eligibility. |
| 82 | R satisfies Python OR R; consultancy waived | Apply | Preserve the alternative and waiver; no bare-location/degree rejection; useful specific effort explanation. |
| 83 | Active ICA certificate required; study alone excluded | Skip | Preserve confirmed shortfall; do not invent qualification or suggest tailoring removes it. |

The initial proposed sample used case 91 instead of 0. Independent review recommended replacing this repeated explicit-negative case with a pure unknown-evidence case, yielding two Apply/two Maybe/two Skip cases. Selection changed before any request file, manifest, submission or new result. No oracle override is permitted.

## Cost and submission controls

No provider calls are authorized by this public plan. Obtain a current estimate
and explicit cumulative cap including retries before a new paid run. Reserve
all requests before submission, preserve settled usage, reject source drift,
and fail closed on unknown submission state. Never reset an existing budget ledger.
Keep manifests and raw provider responses in a private ignored artifact directory.

## Acceptance

All 18 outputs must be accounted for. Automated schema, semantic, source-grounding, claim-audit and frozen action checks must pass. Review every complete normalized customer output alongside its source input: verdict, comparison claims, decisive eligibility caveats, effort explanation and employer questions. Review matched Full/Deep outputs for concrete relevance and added prioritisation, while distinguishing repetitive prose from correctness failure. No fabricated facts, unsupported negative comparison or candidate-history question to an employer may pass.

Any material failure stops further paid work; preserve the result and review before deciding the next action. Passing this sample supports this specific release decision in combination with the existing offline and prior application evidence. It does not establish broad future reliability, customer willingness to pay, production latency or deployed/installed acceptance. Those gates remain separate in SHIP_PLAN.
