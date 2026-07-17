# RoleSift extension release acceptance — 0.1.15

Date: 2026-07-15 (Europe/London)

Overall verdict: **BLOCKED — artifact integrity, isolated backend, authentication, profile, manual scan, credit lifecycle, history, isolation, and logout passed; direct LinkedIn extraction and generic metadata accuracy failed.**

The exact Chrome Web Store ZIP was extracted into a fresh acceptance directory and that extracted directory—not the build directory—was validated and loaded in a headed official Chrome for Testing runtime. The unchanged package was routed at the network layer from its hard-coded `rolesift.com` origin to an isolated Vercel/Supabase environment. No authenticated request or write reached production.

## Release identity

| Field | Value |
|---|---|
| Package | `dist/rolesift-0.1.15-chrome-web-store.zip` |
| Extension version | `0.1.15` |
| Manifest version | `3` |
| Manifest-derived extension ID | `acbejamelfjgaknicnlfpdnlbffggfgi` |
| Build name | `private-test` |
| Build ID | `private-20260715T123656` |
| Build timestamp | `2026-07-15T12:36:56.202Z` |
| Popup bundle marker | `popup-debug-v20` |
| Source Git commit recorded by build | `4351bb571ab1bac881e041708246925df4926efc` |
| Source Git describe recorded by build | `confirmed-ui-2026-05-18-31-g4351bb5-dirty` |
| Tracked diff SHA-256 recorded by build | `a120f6eaeb5b740db4b9fd0870df5208b39571f12414762c44312a1ac48810a0` |
| Release-input SHA-256 recorded by build | `6201dbb91a8c19541426d14634276c7d1ced314177f4ce4e692ea70c9ec62d2d` |

## Artifact hashes and extracted-ZIP validation

| Item | SHA-256 / value |
|---|---|
| Versioned ZIP | `2de331dc80b142a58d8b630df55963e1d5de73b0f565d2181f46d79a08ceebd3` |
| ZIP size | `13,808,978` bytes |
| Extracted directory | `dist/release-acceptance/rolesift-0.1.15-extracted` |
| Extracted file count | `76` |
| Extracted byte count | `16,501,874` bytes |
| Extracted inventory SHA-256 | `db85e307540d13159f3df6af15384f100c3089881d5d3a2c0100b5eda4238640` |
| Extracted `manifest.json` | `1d919751636b13d7db4b54460f24c832a32a4755b5aeae9d081c31a47b414385` |
| Extracted `src/lib/buildInfo.js` | `2f4353ba3fae0fc0fe8029c42bc357cc582dcb2f01757979494ed1369ff696e9` |

Final validation rerun:

| Check | Result |
|---|---|
| ZIP decompression integrity (`unzip -t`) | PASS |
| Package validator against extracted directory | PASS |
| Manifest parse and version/ID | PASS |
| Archive inventory, traversal, symlink, forbidden-content and secret checks | PASS |
| Exact ZIP SHA-256 unchanged after browser testing | PASS |

## Isolated environment identity

| Component | Acceptance identity |
|---|---|
| Supabase project | `asxncwewmytkxmrstpwb` |
| Production Supabase project, excluded from writes | `yukuwenauwvijvzvxcsd` |
| Vercel project | `rolesift-acceptance` / `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw` |
| Vercel deployment | `dpl_9TJwuysWqnKK98p7HwTqDZn8w7du` |
| Deployment Git commit | `1a4131b5c9cf05e72715a792aeb85b52b2c58e83` |
| Acceptance hostname | `rolesift-acceptance-sebcolliedog-4120s-projects.vercel.app` |
| Browser route | `rolesift.com` and `www.rolesift.com` mapped to the acceptance hostname by local mitmproxy; extracted package unchanged |
| Browser runtime | Headed Chrome for Testing 149 with the exact extracted ZIP directory loaded |

The acceptance Supabase schema contains 22 RLS-enabled public tables, 39 policies, and the full 49-migration history after the forward fix described below. Final `supabase db push --linked --dry-run` reported the remote database up to date.

## Acceptance database defect found and repaired

Initial authenticated scans returned `503 CREDIT_RESERVATION_UNAVAILABLE`. Vercel runtime logs showed the failure occurred before OpenAI, in the credit-reservation stage.

A rollback-only direct RPC diagnostic exposed the underlying PostgreSQL error:

`column reference "terminal.related_event_id" is ambiguous`

`reserve_scan_work` declared a PL/pgSQL row variable named `terminal` and also used `terminal` as a table alias. A new forward-only migration renames only the table alias:

| Field | Value |
|---|---|
| Migration | `supabase/migrations/20260715170000_fix_reserve_scan_work_terminal_alias.sql` |
| Migration SHA-256 | `292464c8970c0a8330cd2b6aa18852958a0d22c0f4cea742f3f9b042ac3bd58f` |
| Applied target | Acceptance project `asxncwewmytkxmrstpwb` only |
| Rollback-only verification | PASS — returned a new `-2` reservation and 6 remaining |
| Diagnostic residue | PASS — zero diagnostic events; balance remained 8 |
| Migration replay | PASS — 49 migrations |
| Disposable local Postgres suite | PASS — 242 catalog checks, settlement/concurrency, beta credits, ledger lifecycle, and two-user RLS |

No production migration or production data change was performed.

## Required end-to-end matrix

| Required case | Status | Evidence |
|---|---|---|
| Disposable login | PASS | User A logged into the site from the vault, completed the website-to-extension code exchange, and the exact popup showed signed in, Invite Access, 8/8. |
| Profile setup | PASS | User A saved basic details, AI-extracted synthetic CV facts, explicit processing/storage consent, and job preferences. Acceptance DB: 1 `profiles` row and 1 `job_fit_profiles` row. |
| LinkedIn direct job scan | **FAIL / RELEASE BLOCKER** | On a live public Neat LinkedIn job, permission was granted and the full description expanded. Two controlled retries returned `LinkedIn job description unavailable` and incorrectly identified a Cambridge Consultants similar-job card. No backend reservation or charge occurred. |
| Generic direct job scan | **PARTIAL / RELEASE BLOCKER** | Live Stripe role completed and saved, but extracted title/company were wrong: `In-office expectations` / `Pay and benefits` instead of `Backend / API Engineer, Payouts` / `Stripe`. Body evidence and URL were otherwise correct. |
| Manual paste | PASS | Public LinkedIn Neat role text pasted into the exact extension produced a saved 55/100 Quick result. |
| Correct credit deduction | PASS | Each successful Quick scan created one `-2` reservation and one linked zero-delta completion. Effective balance 8 → 6 → 4. |
| Insufficient credits | PASS | At 4/8, selecting the 5-credit Plus scan disabled `Scan pasted job — 5 credits`; event count remained unchanged at 6. |
| Failure and refund | PASS | A test-only manual job was rejected as `OPENAI_SEMANTIC_INVALID`: one `-2` reservation and one linked `+2` refund, same request ID; balance restored to 8 before later successes. |
| Saved history | PASS | User A history showed 2 scans and both exact saved results. |
| Cross-account history isolation | PASS | User B UI showed `0 scans` / `No scans yet`; DB independently showed 0 events, 0 results, 8 credits. |
| Logout | PASS | Exact popup changed to signed-out state and displayed `Logged out.` |
| Per-scan ledger reconciliation | PASS | All three backend-reaching logical scans have one reservation and exactly one linked terminal event. Pre-backend LinkedIn failures and insufficient-credit preflight produced no ledger row. |

## Exact ledger reconciliation

All IDs below belong to the isolated acceptance project.

### 1. Controlled semantic failure and refund

| Field | Value |
|---|---|
| Request ID | `popup_mrmbc9bq_a0qhs6` |
| Reservation event | `69e6f06a-036c-4458-9b5a-d9484c4a5e2e` |
| Reservation delta | `-2` |
| Terminal event | `423c0c00-a700-4bf6-8567-1f96153d5190` |
| Terminal type/delta | `scan_credit_refund`, `+2` |
| Terminal link | `related_event_id` equals reservation event |
| Reason | `refund:OPENAI_SEMANTIC_INVALID` |
| Saved result | none |

### 2. Live generic Stripe scan

| Field | Value |
|---|---|
| Request ID | `popup_mrmbfdk1_e2zi0p` |
| Reservation event | `ec632aae-42c3-427b-a573-4d10785cfbf1` |
| Reservation delta | `-2` |
| Terminal event | `389552b4-eda4-4294-8de3-892bda9cc7b9` |
| Terminal type/delta | `scan_completed`, `0` |
| Terminal link | `related_event_id` equals reservation event |
| Saved result | `d8d091e8-19c1-4335-8180-91d1b335fda8` |
| Balance | `8 → 6` |

### 3. Manual LinkedIn-text fallback

| Field | Value |
|---|---|
| Request ID | `popup_mrmbj7t0_67eccq` |
| Reservation event | `c6782d39-295f-4dcc-a5d7-3c8ae026b9ed` |
| Reservation delta | `-2` |
| Terminal event | `3a0250e1-2602-4fb5-9665-de6bf894b423` |
| Terminal type/delta | `scan_completed`, `0` |
| Terminal link | `related_event_id` equals reservation event |
| Saved result | `924d7da3-54d4-42bd-8bda-2c1123bd8079` |
| Balance | `6 → 4` |

Final User A reconciliation: 6 ledger events, 2 saved results, 4 effective credits. Final User B reconciliation: 0 events, 0 results, 8 effective credits.

## Production-safety record

- All authenticated site, extension, profile, scan, history, and ledger traffic was routed to the acceptance Vercel/Supabase projects.
- Before authenticated testing, one incorrectly specified proxy rule made logged-out read-only connections to `rolesift.com`; it was corrected before login and before any POST or write.
- One local `.env.local` read-only SQL check reached the production Supabase project, returned zero matching acceptance rows, and was stopped immediately. All subsequent ledger queries used the explicitly linked acceptance ref.
- No production account, profile, credit, scan, history, environment variable, migration, or deployment was created or modified.

## Release blockers

1. **LinkedIn direct extraction is not release-acceptable.** The exact package could see the live job page but failed to capture its main description and selected a similar-job card instead. The supported manual fallback works, but it does not satisfy direct LinkedIn scan acceptance.
2. **Generic metadata extraction is not release-acceptable.** The live Stripe scan charged, completed, and saved correctly, but persisted section headings as job title/company. This corrupts saved-history identity even though the body analysis is usable.

The package must not be accepted for Chrome Web Store release until both extraction defects are fixed, a new versioned ZIP is built, and the LinkedIn/generic cases are rerun against that new exact hash. The credit-reservation migration should remain part of the backend release and must be present before the next acceptance run.
