# Prospective assessment-policy test migration

Date: 2026-12-02. Basis: the new user brief's distinction between missing, pending, conflicting and explicitly disqualifying evidence; the independently frozen `assessment-policy-vnext-oracles.json`; and case-by-case REV-01 adjudication. This records prospective changes, not a restatement of historical test results.

## Preserved evidence and new harness

The original 100 acceptance inputs/expected outcomes, 5,000-case v1 corpus and historical provider results have not been relabelled by this QA work. The new offline `scripts/check-assessment-policy.js` reads all **39 frozen paired fixtures** verbatim and separately adds **3 preference-scope cases** and **7 source-boundary cases**, independently reviewed before accepting their expected outcomes. New fixtures live under `scripts/fixtures/assessment-policy/`.

Every case runs through Quick, Profile and Strategy prompt construction, structured semantic repair, legacy action conversion and semantic validation. Neutral otherwise-matched role/profile context supplies sufficient real fixture evidence without adding another mandatory criterion. A separate neutral control validates the baseline in all three tiers. The raw response starts in both an optimistic state and a pessimistic state with a stale high blocker; outcomes must converge to the frozen policy. Expected actions never come from the runtime resolver.

The harness additionally requires a criterion-specific confirmation for unknown/pending/conflicting states, rejects definitive eligibility claims and high blockers for unresolved cases, rejects high blockers for supported cases, and verifies that the runtime file did not change during execution. It makes no provider request and inherits the Node egress guard. `--case FIXTURE_ID` supports focused diagnosis; `--json` emits detailed results with source/oracle hashes. These are deterministic repair tests, not evidence of fresh model quality or browser operation.

## Policy changes and retained negative controls

| Test area | Prospective expectation and reason | Retained counterexample |
| --- | --- | --- |
| Omitted skill or credential | Unknown / Needs Review with a specific confirmation. A profile that lists Excel does not prove Tableau or SQL is absent. | Explicit `No SQL query writing experience` or `No Kubernetes certification` remains a high blocker for that mandatory criterion. |
| Non-exhaustive education | A listed lower, different, planned, failed, withdrawn or not-attained award does not establish that no other qualifying award exists. Confirm the required qualification. | Explicit `No degree` still means Skip. Explicitly current study cannot satisfy a stated already-completed requirement for that course. |
| Qualification timing | A relevant current student with unspecified completion timing remains pending / Needs Review. `completion_needs_confirmation` becomes the explicit `pending` prompt state. | A stated completed-at-application constraint remains enforceable. |
| Conflicting degree records | Positive and negative statements about the same award remain conflicting / Needs Review when no chronology resolves them. | `No longer enrolled at university` is an explicit temporal update, not an unresolved simultaneous claim; a current-enrolment criterion remains unmet. |
| Other awards / subject scope | Completed Geography BA does not prove absence of a Geography master's or Economics bachelor's. An unrelated in-progress Chemistry MSc must not negate an already completed Geography BA. | An explicit qualification absence or relevant shortfall still blocks. |
| OR routes and independent criteria | A supported OR route suffices; an unmentioned route remains unresolved. A separate mandatory criterion must remain visible even if an OR route is satisfied/pending. | Explicit negatives for every permitted Python/R route remain blocking; a separately stated short software-experience duration remains blocking. |
| Source boundaries | Target roles, target locations and learning preferences are not proof of proficiency or attendance. Dates and durations belong to their own award/activity. | One-day-only availability fails a five-day requirement; one relevant analytics year does not become three because an unrelated retail total is three. |
| Strategy and display | Resolve unknown eligibility before tailoring; do not reopen supported alternatives or use optional-criterion language for mandatory criteria. | A supplied, explicit high-blocker renderer fixture still produces Skip and prioritises resolving eligibility. |

REV-01 specifically adjudicated that `BA Geography [not attained]` alone is non-exhaustive, `Final-year Sociology undergraduate [planned]` does not prove current enrolment or deny every other course, and `Final-year Sociology undergraduate; No longer enrolled at university` contains a resolving temporal update. Those expectations were set independently of observed runtime behaviour.

## Existing test files migrated by QA-01

- `scripts/check-degree-eligibility.js`: separates omitted/non-exhaustive awards from explicit negatives, updates prompt states, tests conflicting records and temporal updates, and adds explicit Kubernetes/software-duration counterexamples so changing omission handling cannot erase genuine blockers. Removed the obsolete hard-coded case-count display.
- `scripts/check-generic-skill-evidence.js`: preserves positive capability mappings and independently distinguishes narrow activity denials (unknown) from explicit whole-capability absence (unmet); changes an omitted independent SQL requirement to a medium confirmation and adds explicit SQL-absence coverage. For example, never using Excel does not rule out Google Sheets, never writing Python scripts does not rule out another coding language, and never presenting membership trends does not rule out other communication. These must be exactly unknown; explicit absence of analytical communication/problem-solving or project-coordination experience remains unmet.
- `scripts/check-grounded-scan-advice.js`: updates pending and unknown prompt-state expectations for omitted language/SQL evidence. Keeps source grounding, supported alternatives, explicit all-route negatives, fabricated-claim rejection and strategy ordering checks.
- `scripts/check-eligibility-advice.js`: updates the pending prompt-state name. The direct high-blocker renderer fixture is labelled as a confirmed shortfall so it does not encode omission as a disqualifier.
- `scripts/check-profile-evidence-boundaries.js`: preference-only SQL is unknown, gets a medium confirmation and cannot be promoted to a skill or a high disqualifier. Existing Unicode, source-hash, long-fact and unrelated-negation tests remain.

No runtime implementation was edited by this QA subtask. Runtime failures were sent to the parent implementation task; expected labels were not changed to silence those failures. The shared structured-grounding migration is owned by REV-01 and is documented separately below when its final notes are available.

## Verification snapshot

On Node 22.22.2, **2026-12-02 18:11:20–18:11:22 UTC**, the prospective harness passed **147 fixture/tier executions**, **294 repaired variants** and **1,210 assertions**, with zero provider calls. Runtime `api/analyze-job.js` SHA256: `0fee9a3ddfaf8f6600c23e0edb8793650d8ea29429e17647ea6e6daba8f2f4b6`. Oracle file SHA256: `53a6bc012dba37c087b6c8548d46951cf79b611247ffe0b96db807d816295060`. Runtime content was unchanged during that run.

All five migrated scripts above passed focused guarded execution at this integration point before the subsequent REV-01 tightening of generic activity-denial expectations. The tightened generic-skill expectations require a fresh pass and must not accept either unknown or unmet interchangeably. This is a source snapshot while the parent task is integrating other repairs; final-source package tests and release checks still need the final integration run. An earlier run correctly failed provenance because the runtime changed while it was executing; that run was not counted as a pass.

The harness caught and the implementation task subsequently fixed invalid generated confirmation text, stale process-text blockers, contradictory high ROI with a disqualifier, same-award conflicts, unrelated negative contamination and OR/independent-criterion integration errors. The 7 additional boundary cases also cover unrelated-award graduation dates, an AND criterion after a graduation year, unrelated transport limitations, AWS versus React-specific limits, and total/subset duration attribution.

## Historical corpus migration boundary

The 5,000-case v1 corpus must remain historical. A new prospective evaluator must preserve each original expected outcome, attach independently justified policy expectations separately, identify ambiguous cases with permitted actions and required caveats, and write a distinct versioned result directory. Re-running a changed policy against old labels does not measure the new policy correctly; rewriting the old labels to obtain a pass would destroy the audit trail. The adapter design is a separate review task, not implemented by this document.
