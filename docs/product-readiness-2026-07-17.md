# RoleSift scanner product-readiness report — 17 July 2026

## Executive decision

**RoleSift 0.1.36 is ready for controlled private-beta release.** The audit found no remaining P0 or P1 code defect in the scanner path. Broad public rollout should remain gated on one final trusted-click, exact-package scan on each optional-host source family because the headless browser could not accept Chrome's native host-permission dialog.

Release artifact:

- package: `dist/rolesift-private-test.zip`
- SHA-256: `48e7cdfd22e846d5826ce0b0abb77a7d3daa72f92c3640276445076edfa65d4c`
- manifest/package version: `0.1.36`
- build ID: `private-20260717T210236`
- build timestamp: `2026-07-17T21:02:36.722Z`
- popup bundle: `popup-debug-v25`
- structured analysis schema: `rolesift_scan_analysis_evidence_v2`
- cache pipeline: `rolesift_scan_pipeline_v3`

## Architecture map

1. The popup captures a trusted user action, verifies authentication/profile state, and requests only the current source's optional host permission.
2. The service worker binds the request to an immutable tab, URL, content, job identity, profile generation, and user identity context.
3. The content scanner identifies the current posting through provider-specific, universal JSON-LD, bounded DOM, dynamic-readiness, or positively identified embedded-ATS paths. Listing pages, stale identities, generic frames, and weak fragments fail closed.
4. The backend authenticates and checks invite/account entitlement before model work, validates source metadata, fingerprints job/profile identity, checks the current cache pipeline, and reserves 2/5/10 credits atomically.
5. The model returns strict evidence JSON. The server validates schema, job evidence, profile evidence, skills, risk-label/evidence consistency, uncertainty, tier evidence, and recommendation consistency; it retries once on invalid output.
6. Deterministic scoring and caps produce the canonical recommendation. Storage and credit settlement complete atomically; failures refund, and idempotent replays do not double-charge.
7. The extension revalidates the live tab, job, profile, and auth identity before rendering or accepting the response.

## Initial condition

The scanner already had substantial lifecycle, extraction, server-side credit, and smoke-test coverage, but it was not yet safe to call product-ready. The audit reproduced launch-significant weaknesses in stale structured-data selection, non-LinkedIn dynamic-page readiness, embedded ATS handling, cache identity, evidence grounding, recommendation consistency, incomplete-evidence confidence, scan-tier value, and profile-extraction entitlement. Several paths could therefore produce a well-formed response that was attached to weak evidence, reused under changed context, or more confident than the extracted page justified.

The initial product condition was best classified as **alpha/internal testing**: promising and broad, but not yet dependable enough for real application decisions without manual scrutiny.

## High-priority defects found and fixed

| Severity | Problem and root cause | Resolution | Regression proof |
|---|---|---|---|
| P1 | A single URL-less stale JSON-LD object could be accepted on a listing page. | Current-page identity is now required; listing pages remain vetoed. | Safe-current-job adversarial fixtures. |
| P1 | Non-LinkedIn SPAs could be read before their description stabilised. | Added bounded provider-neutral readiness and a quiet/stability window; partial text remains low quality. | Lever partial-to-expanded, stable partial, Workday timeout, already-expanded fixtures. |
| P1 | Generic iframe fallback rejected legitimate embedded ATS postings. | Added bounded readable-frame inspection requiring frame-local `JobPosting` data and two independent identity matches. | Embedded ATS success plus mismatched, generic, listing, and unreadable rejection cases. |
| P1 | Location, salary, contract, workplace signal, and provider ID did not all invalidate scan/cache identity. | Added recommendation-affecting metadata to live context and backend fingerprints. | Context/cache isolation tests. |
| P1 | Obsolete pipeline results could survive material scoring/schema changes. | Enforced pipeline matching and advanced the cache pipeline to v3. | Cache repair and prompt-budget tests. |
| P1 | Unsupported profile facts, skills, and blocker labels could pass semantic validation. | Added profile-corpus grounding, dual-source matched-skill grounding, missing/transferable-skill grounding, and label/evidence checks. | Oxford/Google/Kubernetes/driving-licence adversarial fixtures. |
| P1 | The model's action influenced score and could contradict the displayed verdict. | Removed action from scoring, derived one canonical action from grounded evidence and backend score, and reused it everywhere. | Conservative-action calibration and boundary cases. |
| P1 | Unknown core evidence could still produce a confident Apply. | Added uncertainty requirements, 55/64 score caps, and extraction/uncertainty confidence caps. | Unknown-core and incomplete-extraction evaluations. |
| P1 | “May only apply if…” incorrectly weakened a mandatory blocker. | Removed modal-word guessing from blocker certainty. | Mandatory work-authorisation regression. |
| P1 | Calibration rules existed in source but were absent from the runtime prompt. | Runtime prompts now include the actual calibration contract. | Parsed runtime-prompt assertion. |
| P1 | Quick, Full, and Deep mostly differed by hiding fields; Deep strategy was templated. | Added strict provenance-linked tier insights. Quick must be empty, Full must add screening/CV evidence, and Deep must add hidden-role, positioning, and recruiter-question value. | Tier semantic checks and product-value evaluation. |
| P1 | Profile extraction required authentication but not invite/account entitlement. | Entitlement now runs before CV access or AI work and returns the existing 403 contract. | Blocked and entitled profile-extraction tests. |
| P2 | Unsupported model quotes were silently removed. | Unsupported quotes now cause semantic retry/refund; only duplicates are canonicalised. | Invalid-then-valid retry and persistent-invalid refund tests. |
| P2 | Stored source URLs could retain email, tokens, tracking values, credentials, or fragments. | Storage now removes credentials, fragments, and all non-job-ID query parameters. | URL minimisation/cache-isolation fixture. |

## Files and systems changed

- Extraction and page identity: `src/content/currentJobScan.js`, `src/lib/scanContext.js`, production-routing and safe-current-job fixtures.
- Browser lifecycle and permission safety: popup, background, API client, lifecycle, host-permission helper, manifests, race tests, and package validation.
- Analysis and recommendation: `api/analyze-job.js`, `api/scan-scoring.js`, `api/scan-prompt-budget.js`, structured-result fixtures, grounding, scoring, calibration, cache, timeout, and smoke tests.
- Access and financial safety: `api/extract-profile.js`, server-side entitlement coverage, existing reservation/settlement/refund paths, invite tests, and disposable PostgreSQL acceptance.
- Release surface: package/build metadata advanced to 0.1.36 and `popup-debug-v25`; structured-analysis and cache-pipeline versions advanced so obsolete output cannot be silently reused.
- Product evaluation and evidence: a 12-scenario recommendation evaluator, live-source browser evidence, this readiness report, and the dogfood report.

## Recommendation evaluation

The aggregate suite now includes a 12-scenario decision matrix covering strong, moderate, and weak matches; wrong location; visa ambiguity; mandatory qualification; preferred skill; missing salary/contract; seniority mismatch; incomplete extraction; competitive-but-worthwhile roles; and suspicious listings.

Results:

- strong match: prioritised Apply, score at least 80;
- weak match: never surfaced as Apply;
- high-severity eligibility, location, qualification, seniority, or scam blocker: canonical Skip, score capped at 40;
- ambiguous visa evidence: confidence reduced without inventing a blocker;
- preferred tooling and missing salary/contract: cautions without an automatic Skip;
- incomplete extraction: low confidence;
- competitive but otherwise strong role: still worth applying;
- identical structured input: byte-stable deterministic score output;
- Quick/Full/Deep: premium data is absent from Quick, practical evidence appears in Full, and evidence-linked hidden-role/positioning strategy appears in Deep.

## Before-and-after scan quality

| Case | Before | After |
|---|---|---|
| Incomplete or ambiguous core requirement | A positive model action could help lift the score and still yield a confident Apply. | Unknown core evidence requires explicit uncertainty, caps the score, and prevents high confidence; the backend derives the one displayed action. |
| Unsupported candidate strength | A plausible but absent profile fact or skill could survive validation. | Every candidate fact and matched skill must resolve to supplied profile evidence, and transferable/missing skills must resolve to either job or profile evidence. |
| Mandatory eligibility wording | “May only apply if…” could be treated as merely uncertain because of the modal word. | The complete requirement is evaluated as a mandatory blocker and produces the deterministic Skip cap when unmet. |
| Full versus Deep | Higher tiers could mostly reveal extra fields while Deep strategy remained templated. | Full must add evidence-linked screening and CV guidance; Deep must additionally add grounded hidden-role reality, positioning priorities, and recruiter questions. |
| Dynamic or embedded job page | Partial non-LinkedIn content could be scanned early, while safe embedded ATS content was rejected. | The scanner waits for stable content and accepts an embedded posting only when frame-local `JobPosting` data and two independent identity signals agree. |

Representative outputs are now concise enough to expose the decision, score, confidence, blockers, uncertainties, evidence, and next action at a glance. They fail closed instead of converting missing source data into persuasive prose.

## Final product assessment

| Dimension | Score | Evidence and remaining weakness |
|---|---:|---|
| Extraction reliability | 8.6/10 | Adversarial identity, dynamic readiness, partial/long-page, SPA, frame, and provider-routing coverage passes. Live trusted-click acceptance remains manual for 0.1.36. |
| Recommendation accuracy | 8.7/10 | Canonical deterministic action and the 12-scenario matrix pass; a repeated real-model calibration batch is still advisable. |
| Evidence grounding | 9.2/10 | Job quotes, profile claims, skills, blockers, and tier insights are provenance-checked; unsupported output retries then refunds. |
| Eligibility and blocker detection | 8.9/10 | Mandatory eligibility, location, qualification, seniority, and scam cases are capped consistently; genuinely ambiguous evidence remains uncertain. |
| Confidence calibration | 8.5/10 | Extraction quality, unknown core evidence, and uncertainty constrain confidence; production distributions still need monitoring. |
| Cross-site coverage | 8.3/10 | LinkedIn, Indeed, Workday, Greenhouse, Lever, generic pages, SPA routes, and embedded ATS paths have automated coverage; exact-package live completion is outstanding. |
| Reliability and recovery | 9.0/10 | Immutable scan context, stale-response rejection, idempotency, cache repair, refresh/navigation, timeout, and restart/update tests pass. |
| Credit and billing safety | 9.3/10 | Atomic reservation/settlement/refund, duplicate-request, concurrency, persistence-failure, timeout, and PostgreSQL acceptance paths pass. |
| Security and privacy | 9.0/10 | Auth, invite entitlement, RLS, least-privilege optional hosts, message boundaries, and URL minimisation pass. Proxy trust remains an operational deployment task. |
| UX clarity | 8.5/10 | Loading, permission, auth, retry, fallback, unsupported, uncertainty, and completion states are covered; native permission acceptance cannot be automated headlessly. |
| Speed | 8.2/10 | Bounded readiness, cache reuse, prompt budgets, and tier costs are tested; no new production latency percentile study was run. |
| Value of Quick scan | 8.3/10 | Fast grounded decision with blockers, evidence, uncertainty, and next action, without premium leakage. |
| Value of Full scan | 8.8/10 | Adds grounded screening-risk and CV-emphasis guidance that directly improves an application decision. |
| Value of Deep scan | 8.8/10 | Adds evidence-linked hidden-role, positioning, and recruiter-question strategy; real-user usefulness should still be monitored. |
| Overall user trust | 8.8/10 | Fail-closed extraction and semantic validation substantially reduce persuasive-but-wrong output; residual live-provider drift remains. |
| Overall product readiness | 8.7/10 | Meets the controlled-beta stop conditions with no known P0/P1 code defect; broad rollout has one explicit manual gate. |

**Overall scanner product score: 88/100.**

**Classification: Closed beta.** A user can reasonably rely on the scanner to support real application decisions when it reports adequate extraction quality and grounded evidence. It should remain decision support rather than a substitute for reading unusual eligibility terms, and a low-confidence or incomplete result should be treated as a prompt to use the offered fallback or inspect the listing directly.

The three strongest product qualities are:

1. Strict evidence provenance and fail-closed handling of unsupported model output.
2. Deterministic identity, lifecycle, cache, and financial-safety controls across tabs and retries.
3. Practical tier differentiation that turns a score into an actionable application plan.

The three largest remaining weaknesses are:

1. Public job providers can change markup or permission behaviour outside the repository's control.
2. The exact 0.1.36 trusted-click scan matrix still requires a human Chrome session.
3. Real-model calibration, latency, and retry distributions need observation under controlled production traffic.

Compared with the initial state, users should see fewer wrong-job and prematurely analysed pages, no confident recommendation from unknown core evidence, clearer mandatory blockers, evidence they can verify, consistent score/action language, and substantially more useful Full and Deep guidance.

## Verification completed

- `npm test` — PASS, including the 12-scenario product-readiness evaluation and all scanner, cache, auth, lifecycle, privacy, history, and message-boundary suites.
- `npm run smoke` — PASS, 63/63 API scenarios.
- `npm run build` — PASS.
- `npm run package:extension` — PASS; package validation ran during packaging.
- `git diff --check` — PASS.
- disposable PostgreSQL acceptance — PASS: 49 migrations, RPC caller signatures, settlement/idempotency/concurrency, beta-credit compatibility, ledger lifecycle, and two-user RLS. The catalog verifier emitted two expected environment-format warnings but zero failures.
- Browser dogfood — PASS with no reproducible app UI issue on desktop/mobile public pages, sample output, invalid-login validation, and the protected dashboard redirect.
- Live source-layout inspection with the packaged extension loaded — PASS for current Indeed, Lever, Greenhouse, and Workday postings. Deterministic production routing remains 16/16.
- Earlier exact-package 0.1.35 LinkedIn stateful acceptance remains useful historical proof, but it is not treated as exact-package proof for 0.1.36.

Browser evidence and the zero-issue dogfood report are in [product-readiness-2026-07-17-evidence](product-readiness-2026-07-17-evidence/report.md).

## Residual risks and operating recommendations

No open P0/P1 code defect remains. Residual P2/operational risks are:

1. Perform and record a trusted-click 0.1.36 scan on LinkedIn, Indeed, Workday, Greenhouse, Lever, and a generic embedded ATS page before broad rollout. Verify exact identity, no contamination, one backend call, correct 2/5/10 settlement, render, history, cache replay, and diagnostics.
2. Run a small repeated live-model calibration batch through the real authenticated product before changing the release channel. The automated suite proves deterministic backend scoring and adversarial response rejection, but deliberately does not spend production OpenAI or user credits.
3. Configure deployment proxy trust explicitly before using forwarded IPs for rate-limit identity. The current application-level limiter should not be the only abuse control.
4. Schedule stale reservation recovery independently of user traffic; request-driven recovery is safe but does not guarantee prompt cleanup during inactivity.
5. Monitor semantic-retry rate, cache repair rate, extraction fallback rate, refund rate, per-provider failure rate, and confidence distribution by tier. A rising retry or partial-extraction rate should stop rollout.

## Release gate

- **Controlled private beta:** GO.
- **Broad production:** CONDITIONAL GO after the exact-package multi-source trusted-click matrix above.
- **Rollback trigger:** any wrong-job result, repeated same-job loop, unsupported factual evidence reaching UI, debit without saved result/refund, duplicate debit/history row, or premium-content leak into Quick.
