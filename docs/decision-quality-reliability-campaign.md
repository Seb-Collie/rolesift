# Decision-quality reliability campaign

This campaign is a local-only release gate for RoleSift recommendation safety.
It does not call a model provider, hosted Supabase, Stripe, LinkedIn, or a
production backend. Generated records use synthetic identities and disposable
local PostgreSQL databases.

## Architecture

The versioned corpus definition is in `evals/decision-quality/v1/`. A compact
5,000-row index expands deterministically into complete job/profile pairs. The
20 scenarios span graduate, junior, career-change, regulated, technical, and
ambiguous roles across 10 formatting variants and five mandatory-wording
families. Scenarios cover mandatory skills, alternatives, experience duration,
degrees, eligibility, location, seniority, optional criteria, prompt injection,
fabricated claims, malformed inputs, multi-advert pastes, Unicode, and reordered
sections.

Ground truth comes from explicit scenario rules. The evaluator feeds deliberately
optimistic, seeded structured candidates through the same payload validation,
semantic repair, grounding, and scoring functions used by the API. Three repeats
per case exercise order and recommendation stability. Wilson 95% intervals and
per-scenario/archetype/wording/format strata are written with the raw results.

The property fuzzer generates 20,000 seeded mutations across seven properties.
It tracks coverage signatures and automatically minimizes any failure by line and
token deletion. Curated minimized failures live in `regressions.jsonl`.

Mutation testing uses an in-memory CommonJS load hook, never source-file rewrites.
It targets scan semantics, identity/cache binding, credit costs, authentication,
and payload rejection. Database chaos uses a fully replayed disposable schema and
concurrent `psql` clients. Browser endurance uses Chromium CDP against the private
unpacked extension and synthetic localhost fixtures.

## Current release results

The 2026-08-02 run produced:

- 5,000 cases and 15,000 repeated generation passes in 36.325 seconds, peak RSS
  approximately 103.2 MB.
- False Apply: 0/2,000; False Skip: 0/2,500.
- Fabricated and unsupported claim escapes: 0/250 each.
- Semantic validity: 4,500/4,500; payload false accepts: 0/500; payload false
  rejects: 0/4,500.
- Action/score contradictions: 0; repeat instability: 0/5,000; metamorphic action
  flips: 0/500.
- Fuzzing: 20,007 assertions, 2,359 coverage signatures, 0 failures, 2.191 seconds,
  approximately 71.0 MB peak RSS.
- Mutation: 18/18 killed (scan 4/4, identity 3/3, credit 4/4, auth 4/4,
  payload 3/3), 2.123 seconds.
- Database: 24 randomized rounds; 216 entitlement reservation attempts, 120 wins,
  48 refunds, 96 deletion claims, 28 injected failures, and 24 completed deletions.
  All deterministic settlement, recovery, repair, RLS, migration, and ledger tests
  also passed.
- Browser: 40 popup open/close cycles, 40 worker stop/start cycles, 40 storage
  persistence checks, 0 popup errors, and 100/100 fixture executions. Peak popup
  heap was approximately 2.0 MB and fixture-runner heap 6.4 MB.

Machine-readable performance limits are versioned in
`performance-budgets.json`. The current baselines pass every budget.

## Findings and fixes

No P0 findings remain.

P1 fixes:

- Visa-sponsorship contradictions using “requires” could evade mandatory
  eligibility reconciliation and permit an unsafe positive recommendation.
- Inline/mixed multi-advert pastes could evade payload rejection.

P2 fixes:

- Mandatory-heading state could bleed into role context and benefits, turning
  mentoring, pension, hybrid work, or leave into false requirements.
- “No prior professional experience is necessary” could be parsed as mandatory.
- Evidence items were concatenated before contradiction checks, making one item’s
  negation affect another item and creating order-sensitive false skips.
- Post-coverage repair could weaken an experience match without reconciling
  seniority and application ROI, leaving inconsistent structured output.
- The popup could submit an intentionally empty helper-file list to
  `chrome.scripting.executeScript`; it now executes the self-contained fail-closed
  probe instead.

P3/tooling:

- Repeated `chrome.runtime.reload()` against an unpacked extension is not a stable
  raw-CDP gate: Chromium can block raw-created extension pages while normal browser
  navigation still works. A separate 12-cycle sample with one full reload passed.
  The durable automated gate therefore stresses normal popup wakeups and MV3
  worker termination/restart; store/update lifecycle remains a manual Chrome gate.

## Exact commands

Core seeded campaign (Node 22):

```bash
npm run verify:decision-quality:core
```

Individual deterministic phases:

```bash
npm run eval:decision-quality:generate
npm run eval:decision-quality
npm run fuzz:decision-quality
npm run test:critical-mutations
```

Disposable PostgreSQL acceptance, after starting a local PostgreSQL 17 instance
on port 55432:

```bash
ROLESIFT_DISPOSABLE_DB=1 \
ROLESIFT_REPLAY_ADMIN_DB_URL=postgresql://127.0.0.1:55432/postgres \
PSQL_BIN=/opt/homebrew/opt/postgresql@17/bin/psql \
npm run verify:supabase:local-postgres
```

The chaos defaults are seed `20260804` and 24 rounds. Override with
`ROLESIFT_DB_CHAOS_SEED` and `ROLESIFT_DB_CHAOS_ROUNDS`.

Local browser endurance:

```bash
npm run build:extension:private
python3 -m http.server 8765 --bind 127.0.0.1
agent-browser --session rolesift-endurance \
  --extension "$PWD/dist/rolesift-private-test" \
  open http://127.0.0.1:8765/scripts/fixtures/scanner-agent-browser/run-all.html
agent-browser --session rolesift-endurance get cdp-url
ROLESIFT_ENDURANCE_CDP_PORT=<port-from-cdp-url> npm run test:extension-endurance
```

Finally validate recorded runtime/memory baselines:

```bash
npm run check:reliability-performance
```

## Remaining staging-only risks

The provider-backed runner is versioned in
`scripts/provider-decision-quality-eval.js`; its intended model/tier matrix is in
`evals/decision-quality/v1/provider-matrix.json`. It prepares the exact
production request shape as streamed, hash-verified Batch API shards, records
pre-provider rejection outcomes, captures token/cost/model metadata, applies the
production semantic repair and scoring path, and writes Wilson intervals and
stratified results.

No provider request is possible unless the operator explicitly sets the
disposable-evaluation approval flag and account label. Batch evaluation does not
satisfy the latency or live credit-settlement gates because the provider does
not expose per-request Batch latency and Batch calls bypass the hosted RoleSift
request lifecycle.

- Real provider non-determinism, prompt-version drift, timeouts, and response-shape
  changes require a staging provider matrix; the local optimistic candidate
  generator does not claim provider fidelity.
- Real job-board DOM/login experiments and Chrome site-permission prompts are not
  automated by this local campaign.
- Hosted RLS, CORS, authentication, Stripe webhook, and provider integration
  behaviour require disposable staging identities and explicit authorization.
- Chrome Web Store update, browser restart, suspend-under-idle, and permission
  revocation should be exercised manually against a release package.

The recommended next action before merge is a disposable staging provider run on
the same 5,000-case index, followed by manual Chrome update/permission lifecycle
checks. Do not weaken the zero-tolerance false-Apply, fabrication, payload-accept,
or action-consistency thresholds when provider variance is introduced.
