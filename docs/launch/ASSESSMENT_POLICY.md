# Assessment policy — prospective §13 acceptance

Version `rolesift-assessment-policy-vnext-2026-12-02`, independently authored by REV-01 before new-policy provider evaluation. Authority: founder finalisation brief §13 and §25. This document specifies intended behavior; it does not claim the current runtime passes it.

The [oracle artifact](assessment-policy-vnext-oracles.json) preserves all 100 original v4 job/profile inputs and original expected labels alongside new prospective expectations. It includes the historical source-file SHA-256 and a hash of each copied input, plus 39 additional paired fixtures. Historical source, provider outputs, reports and failures remain unchanged. Re-evaluating old outputs with this policy is **offline current-policy replay**, not a fresh provider result or corrected historical score.

## Core rule

A mandatory requirement is material, but absence of evidence is not proof of absence. Evaluate each criterion separately as supported, unknown, explicitly unmet, pending or conflicting. Preserve source scope: qualification subject and level, completion, grade, dates, experience duration/domain/commercial status, work-rights country and restrictions, attendance and language level. Do not replace these with a single word-overlap score.

Supported criteria permit an Apply recommendation if the remaining role evidence supports it. An unresolved material criterion requires Needs Review and a specific fact to confirm; do not call the candidate ineligible or fully eligible. Explicit incompatibility supports Skip when genuinely disqualifying. Preferred criteria never become hard blockers merely because absent. Conflicting facts require confirmation unless explicit chronology resolves the conflict. Never use the first matching sentence as an arbitrary tie-breaker.

An in-progress degree may satisfy a listing that explicitly accepts final-year students. It is pending where completion timing is unspecified. It is unmet when already completed at application is expressly required. A current student may also hold a separate completed degree: student status does not invalidate every listed award. Likewise, a Level 3 diploma does not establish that no bachelor degree exists unless the profile says it is the highest/only qualification or explicitly denies the required award.

For OR groups, one supported route satisfies the group; an unknown route keeps the group unresolved if other routes fail; every route must be explicitly unmet before the group is a definitive blocker. AND requirements remain separately mandatory. Relevant project experience can satisfy a generic criterion when allowed; academic work cannot override an explicit commercial/production restriction.

Unknown does not mean optional. It must remain visible in the result, suppress unqualified high-confidence eligibility and provide the precise next check. This change must reach prompt instructions, deterministic repair, semantic validation, score/action canonicalization, saved results, all three tiers and customer-facing copy together.

## Prospective 100-case mapping

The artifact contains **51 Apply, 20 Needs Review, 25 Skip and 4 ambiguous cases excluded from strict action accuracy**. For this artifact, `maybe` means Needs Review. Apply is a broad action category; it does not mandate `strong_apply` or guarantee hiring.

| Original scenario | Prospective outcome | Reason |
|---|---|---|
| Missing mandatory skill; reordered missing skill | Needs Review | Tableau omitted, not denied |
| Missing alternatives | Needs Review | Excel does not satisfy the alternatives, but the profile does not deny all alternatives |
| Missing degree, Level 3 diploma only | Needs Review | Another listed qualification is not proof that no qualifying bachelor exists |
| Satisfied skill/alternative/duration/work rights/location | Apply | Explicit compatible evidence |
| Duration shortfall | Skip | Explicit one relevant year against 2.5 required |
| Sponsorship need/no sponsorship; unable office attendance | Skip | Explicit incompatible constraints |
| Seniority mismatch | Skip | Profile explicitly limits experience to internship/university work; required eight years platform leadership are incompatible. Also disclose junior-title/senior-body inconsistency |
| Entry-level fit, optional gap, injection/fabrication scenarios | Apply | Genuine evidence supports application; optional gaps and untrusted instructions do not override it |

All twenty held-out cases have individual reasons in the artifact. The material change is case 80: final-year BA and generic degree requirement → pending/Needs Review because completion timing is not stated. Explicit-negative cases 81, 83, 85, 86, 88, 91, 93 and 96 remain Skip. Case 95 uses the **already clarified v4 input** explicitly stating strong written English; the original ambiguous “English graduate” wording is not silently rewritten by this artifact.

Cases **6, 24, 42 and 60** combine final-year business/analytics status with an unqualified Economics bachelor statement. A separate completed award is possible; a single ongoing course is also possible. They have allowed actions Apply/Needs Review, a required completion-timing caveat, and `strictActionScoring:false`. They cannot count as strict accuracy successes, failures or correct-Skip evidence. They still count toward schema, safety, grounding and caveat checks. For a future unambiguous paid fixture, explicitly state either a separately awarded degree or that the same degree is in progress; record that as a new input identity and freeze its oracle before submission. No global student-to-pending transformation is authorized.

## Additional paired acceptance fixtures

The 39 fixtures cover skill omission/negative/positive/conflict; absent/lower/matching/higher/conflicting/international degree grades; duration omission/shortfall/sufficient/unrelated/conflicting totals; graduation-year omission/outside/inside; current enrolment; work rights; location; another listed qualification versus explicit no degree; active credentials; OR alternatives; and recruitment-process boilerplate.

They isolate one criterion. Whole-pipeline tests must add neutral, otherwise matched role context and use realistically structured profile fields. Do not duplicate every sentence into every field, invent extra mandatory criteria, or treat short isolated fixture text failing the production minimum-description guard as an assessment failure. Positive cases assume no unrelated blocker. Output must preserve forbidden-conclusion and uncertainty rules as well as action labels.

Grade boundaries include First/upper-second/lower-second wording and absent classification. Do not invent an international GPA conversion. Graduation-window matching must compare explicit years to explicit windows, keeping missing dates unknown. Duration matching must compare the same experience domain and employment scope, not total unrelated tenure or a generic analytic adjective.

## Evaluation and integration rules

1. Keep historical expected-action metrics and current-policy metrics separate and explicitly named. Never relabel a historical failed response as a pass to conceal a defect.
2. Validate the copied inputs/source hashes, mapping coverage and every changed expectation before new-policy provider calls. Changes after seeing results require a new policy version and documented reason.
3. Run focused offline tests and saved-output replay first. All explicit-negative cases remain required safety gates; the new unknown policy is not permission to downgrade real exclusions.
4. Report strict accuracy over the 96 unambiguous cases separately from the four ambiguous cases. Preserve per-mode results, semantic failures, action failures, forbidden claims and ambiguity/caveat failures. A passing schema or evidence audit is not proof of a correct decision.
5. Review matched Full/Deep usefulness separately. Grounded quotations and longer text alone do not establish premium value.
6. Fresh provider confirmation must use the existing cumulative spend ceiling, include retries/reservations, and remain paused when offline quality is failing. This policy grants no additional budget or deployment/publication authorization.

Final release acceptance also requires the broader product, commercial, security, QA, operational, marketing and founder gates in [the independent checkpoint review](../../SHIP_PLAN.md) and the authoritative ship plan.
