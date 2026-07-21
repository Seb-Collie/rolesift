# RoleSift release remediation report — 20 July 2026

## 1. Final verdict

**NO-GO for a monitored public launch today.**  
**Confidence: 94/100.**

The final repository candidate is materially stronger and passes every source, fixture, disposable-database, build, package, and local headed-browser gate executed in this remediation. No repository-actionable P0 or P1 defect remains open in the candidate.

The current production product is still not the candidate. Direct checks and the approved compatibility migration on 20 July show:

- production Supabase now includes `20260720193000`; migrations `20260720200000` and `20260720213000` remain pending behind their mandatory broker-capable application deployment gate;
- the stage-specific production verifier passes 29/29 checks, including the legacy/scoped credit RPC compatibility boundary; the full candidate verifier reports 300 pass, 3 warnings and 41 expected failures for the two deliberately pending migrations;
- the Chrome update service still serves Store version `0.1.4`, while the candidate is `0.1.38`;
- `https://rolesift.com/` does not emit the candidate CSP or companion security headers;
- live public configuration exposes only `paidCheckoutEnabled: false`, and live account creation remains invite-only;
- current public-production preflight fails because acquisition remains `private_beta` and no monitored RoleSift-domain support address is configured locally;
- the live support page still publishes a personal Gmail address;
- external alert delivery, on-call acknowledgement, exact Store-installed authentication, and authenticated production journeys were not authorized or available.

Those are P1 launch gates, not documentation gaps. A **public-free** launch becomes a plausible conditional go only after the staged migrations/code deployment, professional support and monitoring setup, Store publication, and exact-package production acceptance below. Paid launch remains a separate no-go until live Stripe configuration and a dry-run reconciliation are verified.

No application deployment, production environment change, Store upload, live checkout, real charge, alert, email, or destructive production row action was performed. At 21:33 BST, the explicitly approved backward-compatible migration `20260720193000` was applied transactionally and recorded in Supabase migration history; migrations `20260720200000` and `20260720213000` were not applied because the required broker/reconciliation APIs still return 404 in production.

## 2. Exact source and environments assessed

| Boundary | Evidence |
|---|---|
| Repository | Branch `main`; HEAD `2000771633604618021a3fac55c4e5fb07168cb6`; remediation is an uncommitted working-tree candidate built on that commit. |
| Dirty-worktree handling | The pre-existing dirty boundary was preserved. The baseline is in `docs/release-remediation-baseline-2026-07-20.md`; no unrelated work was reset or discarded. |
| Declared/local runtime | Node `v22.22.2`, npm `10.9.7`, macOS arm64. `package.json` declares Node `22.x`. |
| Candidate web | Local production-mode server with `NODE_ENV=production` and `SERVE_DEV_PAGES=false`; Vercel static build passed. |
| Candidate extension | Version `0.1.38`; ID `bcfdfkgonaljdogklcbopkpfflbicdol`; exact ZIP SHA-256 `f23bcf4fc2acbd724fc2a5dd033a46ad36ed8c0e2a7c0e4a25384b88758c977b`; 7,348,235 bytes; 75 files; built by Node `v22.22.2`. |
| Vercel linkage | Local `.vercel/project.json` points to `rolesift-acceptance`, not a proved production project, and reports Node `24.x`; this differs from the repository's Node 22 contract. |
| Live web | `https://rolesift.com`, read-only headed browser and HTTP headers inspected on 20 July 2026. Home and support rendered without browser errors. Live response had HSTS but lacked the candidate CSP and other candidate headers. |
| Live acquisition | `/api/supabase-config` returned paid checkout disabled and did not expose the candidate acquisition/support fields, proving candidate configuration code is not deployed. |
| Live Supabase | Project `yukuwenauwvijvzvxcsd`; session-pooler migration history shows `20260720193000` applied and the other two candidate migrations pending. The after-entitlements verifier is 29/29 green. Exact REST/catalog verification through the pooler reports 300 pass, 3 warnings and 41 failures, all attributable to the deliberately pending deletion/write-broker and Stripe-reconciliation migrations. |
| Disposable PostgreSQL | PostgreSQL 17 on localhost; complete 52-migration replay created and dropped by the acceptance suite. Exact catalog result: 279 pass, 0 warning, 0 failure. |
| Billing | Local Stripe configuration is test mode. Paid switches remain off. No Stripe network mutation or customer operation was performed. |
| Chrome Web Store | Read-only Google update request for item `bcfdfkgonaljdogklcbopkpfflbicdol` redirected to `BCFDFKGONALJDOGKLCBOPKPFFLBICDOL_0_1_4_0.crx`, 2,727,666 bytes. |

Confidence is below 100 because authenticated production users, the production Vercel dashboard/logs, live Stripe objects, the Store dashboard, and the final two migration stages were not available for safe end-to-end mutation tests.

## 3. Tests and journeys actually executed

| Check or journey | Final result |
|---|---|
| Full `npm test` on Node 22 | **PASS.** Syntax plus launch/security/neutral-profile gates; acquisition, Stripe reconciliation, deletion, operations, identity, extraction, grounding, scoring, timeout, cache, auth, invite, history, RoleTracker, RolePath, and message-boundary suites. |
| Production-mode HTTP smoke | **65/65 PASS** against the Node 22 local production-mode server. Includes logged-out/expired access, malformed scans, maintenance, incomplete profiles, zero/insufficient credits, concurrency/idempotency, lost responses, AI refunds, cache behavior, replay-safe auth, rate limits, deletion checkout guard, and Stripe checkout/portal fail-closed behavior. |
| Stripe webhooks | **17/17 PASS.** Signatures, live/test isolation, leases, retries, replay, out-of-order events, invoice failure/recovery, cancellation, duplicate subscriptions, and unavailable idempotency storage. |
| Independent Stripe reconciliation | **8/8 PASS.** Dry-run default, apply/live confirmation boundaries, pagination/retries, lease contention, lifecycle matrix, atomic/idempotent entitlement sync, and visible failures. No external Stripe call was made. |
| Durable account deletion | **PASS.** Failure-state matrix, idempotent checkpoints, checkout guard, accepted/pending UX, retry/manual-review behavior, and service-only controls. |
| Static deployment readiness | **23/23 PASS.** Verifies all three files/order, backward-compatible entitlement stage, brokered writes, deletion controls, and service-only reconciliation controls. |
| Disposable PostgreSQL | **PASS.** 52 migrations; settlement compatibility/concurrency; beta credit compatibility; credit-ledger lifecycle/concurrency; reciprocal two-user RLS negatives. |
| Exact replay catalog | **279/279 PASS, 0 warning.** RLS, policies, grants, indexes, constraints, privacy probes, deletion functions, reconciliation tables and service-only RPCs. The suite was fixed so a missing local URL username can no longer silently downgrade catalog checks to warnings. |
| Release acceptance matrix | **PASS across 9 areas.** Supported-source fixtures, restricted/partial/missing content, malicious prompt content, identity evidence, tiers, auth/cache/network/error scenarios. |
| Extractors | **18 production-router fixtures PASS**, plus universal, long-page, LinkedIn replay, payload validation, data minimization, and realistic browser-fixture coverage in the full suite. |
| Identity/cache/session safety | **PASS.** Navigation and job changes reject stale results; cache handoffs are user-bound; logout/user switch cannot expose prior personalized results; original charged cost is preserved for settlement/retry messaging. |
| CSP and launch safety | **PASS.** Candidate production CSP has no `unsafe-inline`; public non-development HTML has no inline scripts/styles; dev-only routes are blocked in production. |
| Release package | **PASS.** Two consecutive builds were byte-identical; reference/secret/private-ID/source-map checks passed; final metadata records Node 22, commit, ID, inventory, size and hash. |
| Dependencies | `npm audit --omit=dev`: **0 vulnerabilities**. |
| Environment audit | **21 pass, 4 warnings, 0 failure.** Warnings: local direct DB credential, ignored legacy Stripe names, acquisition defaulting to private beta, and absent professional support address. No frontend secret reference or obvious hardcoded secret was found. |
| Public launch preflight, current env | **Expected FAIL.** `private_beta`, professional support absent. |
| Synthetic `public_free` preflight | **PASS** with explicit mode and a syntactically valid RoleSift-domain support address. This proves code/config shape only, not mailbox ownership or production configuration. |
| Synthetic `public_paid` preflight | **Expected FAIL.** Canonical paid switch, portal configuration, and reconciliation-ready acknowledgement are absent. |
| Local headed desktop web | Home, pricing, create-account, and support pages rendered under strict production CSP; invite field appeared in private-beta mode; no console/page errors. |
| Local headed mobile web | Home rendered at 390×844; measured document height 5,687 px with contiguous section bounds and no browser errors. |
| Exact unpacked package, headed | Fresh `dist/rolesift-release` popup and options pages loaded under ID `bcf…`; no browser/console errors. The first-run fabricated profile found during this check was fixed, repackaged, and rechecked: all preference fields are now neutral and explicitly defer to the saved website profile. |
| Live production web | Home and support inspected read-only in a headed browser; no browser errors. Live support still points to a personal Gmail address. Live header/config checks prove the candidate is not deployed. |
| Live Supabase migration/API diff | Read-only migration history and service-role REST verifier executed. Missing candidate tables/RPCs reproduced directly; no database mutation occurred. |
| Performance sample | Home cold 41.03 ms, warm p50 0.60 ms/p95 2.14 ms; app asset warm p50 0.96/p95 1.79 ms; unauthenticated account API cold 659.17 ms, warm p50 44.53/p95 80.94 ms. No source maps. |

Not executed: a new uninvited production signup; email confirmation; authenticated production onboarding; real current-model scans; actual Store-installed `0.1.38`; authenticated Quick/Profile Match/Application Strategy on every live provider; live cross-device behavior; two authorized production users; Stripe test-customer checkout/refund/deletion on the production deployment; a live alert; or destructive cleanup. These require deployment, credentials, publication, external ownership, or explicit destructive-test authorization.

## 4. Changes made during the audit and remediation

The initial audit fixes documented in `docs/release-readiness-audit-2026-07-20.md` remain in the candidate: public Store identity, generic extraction integrity, entitlement-scope isolation, webhook leases/timeouts, billing portal UX, security headers, brokered writes, account reauthentication, data export coverage, package pruning, and copy correction.

This remediation pass additionally delivered:

1. **Authoritative acquisition modes and support configuration**
   - Added `private_beta`, `public_free`, and `public_paid` server-source-of-truth modes.
   - Public signup bypasses invites only in public modes; private beta continues to require access codes.
   - Invalid combinations fail closed; public-paid requires complete Stripe configuration and reconciliation readiness.
   - Added signup capacity control, shared web/extension public config, support-address validation, preflight tooling, and an operations runbook.

2. **Independent Stripe reconciliation**
   - Added central subscription policy for active, trialing, past-due, unpaid, pending, scheduled cancellation, cancelled, refunded, partially refunded, disputed, recovered, duplicate, stale, and missing-data states.
   - Added dry-run-first one-user/customer/all reconciliation; bounded reads, pagination, retries, leases, privacy-safe audit, machine-readable summaries, guarded apply, and live-mode confirmation barriers.
   - Added atomic subscription/profile entitlement synchronization and clearer payment-attention UX.

3. **Durable account deletion**
   - Replaced the one-shot cross-system deletion path with leased, durable states for request, reauthentication, billing, database, Auth, retry, completion, and manual review.
   - Added idempotent service-only RPCs, checkout blocking after acceptance, operator inspect/retry tooling, pending UX, and recovery documentation.

4. **Strict content security policy**
   - Externalized public inline scripts and moved inline styles into classes.
   - Candidate production CSP now removes both script and style `unsafe-inline` while retaining Supabase connectivity and denying objects/frames.
   - Added repository-wide public HTML assertions and matching local/Vercel headers.

5. **Deterministic release packaging and Store handoff**
   - Stable commit/timestamp build markers, normalized mtimes, sorted `zip -X` inventory, and repeat-build SHA assertion.
   - Added release metadata containing version, ID, source commit, Node/platform, SHA, size, count and full inventory.
   - Added Store release notes, single-purpose description, permission/data-use/privacy checklists, screenshots, upload verification, and emergency rollback guidance under `release/chrome-web-store-0.1.38/`.

6. **Operational readiness**
   - Extended privacy-safe health telemetry for model timeouts/schema failures, credit duplicates/refunds, webhook leases/failures, Stripe divergence, deletion failures, and HTTP 401/403/429/503 spikes.
   - Added first-24-hours cadence, launch pause triggers, named-operator expectations, and external-scheduler guidance for environments without five-minute cron.
   - Added repeatable asset/route performance measurement.

7. **Result-integrity cleanup found by headed testing**
   - Removed the fabricated first-run “senior React developer, London, £70k” local persona.
   - Added neutral options that defer to the authenticated website profile and a focused regression test.
   - Restored the HTML `hidden` attribute as a high-specificity application-state boundary after headed checks showed component CSS could reveal mutually exclusive acquisition CTAs and release-hidden developer backend controls.
   - When support is absent, the candidate now says public launch is disabled and hides non-functional support actions instead of presenting self-links.

8. **Verification quality**
   - Fixed disposable catalog URLs to make the effective Postgres username explicit, preventing exact catalog checks from silently becoming warnings.
   - Extended production verification and staged deployment readiness to the reconciliation migration, tables, indexes, grants and service-only RPCs.

Primary new implementation files are:

- `api/account-deletion.js`
- `api/acquisition-config.js`
- `api/stripe-reconciliation.js`
- `api/stripe-subscription-policy.js`
- `supabase/migrations/20260720193000_isolate_scan_credit_entitlements.sql`
- `supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql`
- `supabase/migrations/20260720213000_stripe_reconciliation_controls.sql`
- `scripts/account-deletion-operator.js`
- `scripts/reconcile-stripe-subscriptions.js`
- `scripts/public-launch-preflight.js`
- `scripts/check-account-deletion-state-machine.js`
- `scripts/check-acquisition-config.js`
- `scripts/check-migration-deployment-readiness.js`
- `scripts/check-neutral-extension-profile-defaults.js`
- `scripts/check-release-acceptance-matrix.js`
- `scripts/check-release-reproducibility.js`
- `scripts/check-security-data-controls.js`
- `scripts/check-stripe-reconciliation.js`
- `scripts/measure-release-performance.js`

The final working tree contains 96 modified/untracked status entries, including inherited evidence directories and this report. `git status --short` is the authoritative exact file inventory; no commit was created because the user did not request one.

## 5. Finding ledger

### Closed findings

| ID | Severity | Impact / reproduction | Root cause | Fix | Verification |
|---|---:|---|---|---|---|
| C-01 | P1 | Beta usage could consume a newly purchased paid allowance. Reproduced in entitlement transition fixtures. | Credits were window-scoped, not entitlement-scoped. | Added free/invite/beta/paid scope and compatible scoped RPCs. | 52-migration replay, ledger lifecycle/concurrency, settlement, and beta compatibility pass. |
| C-02 | P1 | A missed or unfinished webhook could acknowledge incomplete work or leave stale billing state. | Terminal and processing duplicate states were conflated; no independent reconciliation existed. | Retryable webhook leases/timeouts plus independent dry-run/apply reconciliation and central policy. | Webhook 17/17 and reconciliation 8/8. |
| C-03 | P1 | Authenticated clients could bypass API validation on protected writes. | Broad table grants and direct client writes. | Server brokers, ownership checks, revoked writes, exact grants. | Disposable two-user RLS and 279 exact catalog checks pass. |
| C-04 | P1 | Account deletion could partially complete across Stripe/database/Auth without durable recovery. | One-shot cross-system operation. | Leased state machine, checkpoints, retries/manual review, operator tooling. | Deletion failure matrix, checkout guard, replay and exact service-only grants pass. |
| C-05 | P1 | Public signup/paid state could diverge between UI and backend. | Independent flags and invite assumptions. | Authoritative acquisition modes, shared public config, capacity/support/preflight gates. | 22 acquisition checks, smoke, site-auth and synthetic mode fixtures pass. |
| C-06 | P1 | Scan result/cache could cross navigation or account changes; settlement messaging could lose original cost. | Result state was not fully bound to user and scan identity. | User-bound handoffs, generation/context checks, minimal storage, original-cost preservation. | Cache-isolation and popup-race suites pass. |
| C-07 | P1 | A fresh extension supplied false career facts that could bias recommendations. Headed exact-package options showed the fabricated persona. | Prototype sample data was shipped as `DEFAULT_PROFILE`. | Neutral first-run defaults and “Use saved website profile” options. | Focused regression, full suite, rebuilt exact-package headed snapshot. |
| C-08 | P1 | Generic extraction could treat benefits/markup as location and corrupt identity/grounding. | Broad fallback location matching. | Bounded header parsing and prose/markup rejection. | Router, browser fixtures, validation, grounding and identity suites pass. |
| C-09 | P1 | Sensitive account changes lacked current-password proof; deletion controls were dead/incomplete. | Direct client Auth updates and missing route/handler. | Reauthentication broker and durable deletion UI/API. | Site-auth, security, smoke and deletion suites pass. |
| C-10 | P2 | Candidate CSP depended on inline code and could not remove `unsafe-inline`. | Inline scripts/styles in public HTML. | External JS and class-based CSS; strict headers. | Launch/security checks plus headed pages show no CSP errors. |
| C-11 | P2 | Release ZIP changed between equivalent builds and lacked auditable metadata. | Volatile markers, mtimes and unsorted/default zip metadata. | Stable build inputs, normalized files, sorted `zip -X`, metadata. | Byte-identical hash `f23bcf…` across two builds. |
| C-12 | P2 | Exact database verification silently degraded to warnings on a local URL without username. | libpq default-user behavior differed from verifier validation. | Explicit effective local username in replay URL. | Exact verifier increased from a warning-only path to 279/279 pass. |
| C-13 | P2 | Payment failure/cancellation status and recovery path were unclear. | Raw provider states and missing visible portal control. | Central presentation policy, payment-attention copy, Manage billing. | Policy, webhook, reconciliation, site-auth and smoke checks pass. |
| C-14 | P2 | Operational health omitted deletion/reconciliation and several launch-critical anomalies. | Monitoring predated the new workflows. | Extended health queries/thresholds and first-24-hours runbook. | Health self-test and alert-route static checks pass. Live delivery remains R-06. |
| C-15 | P2 | Public Store artifact carried unused source artwork and risked wrong/private identity. | Recursive packaging and shared manifest identity. | Public key/ID assertions, forbidden-file checks, source-art exclusion. | ID `bcf…`, 7.35 MB ZIP, 75-file inventory, reference validation. |
| C-16 | P1 | Headed pages showed mutually exclusive acquisition actions and release-hidden backend controls because `hidden` elements were still rendered. | High-specificity component `display` rules overrode the browser's hidden rule. | Added a stronger global hidden-state boundary and support-aware visibility logic. | Fresh browser shows all unavailable support/public controls at `display:none`; final exact package hides developer backend controls. |

No P0 was found.

### Remaining P1 launch blockers

| ID | Impact / direct evidence | Root cause | Required fix | Required verification |
|---|---|---|---|---|
| R-01 Candidate code and remaining migrations are not live | Production now has scoped credit RPCs, but still lacks deletion state/RPCs and reconciliation tables/RPCs. The full candidate verifier has 41 expected failures tied to migrations 2–3. Applying migration 2 before the broker-capable app would break current direct writes. | The compatibility stage was approved and completed; application deployment was not authorized and the live candidate APIs return 404. | Follow `docs/staged-database-deployment-runbook.md`: deploy and prove broker-capable code, then apply revocation/deletion and reconciliation controls and run forward-only postchecks. | Remote history contains all three; production verifier fully green; broker actions, reciprocal two-user denials, deletion and dry-run reconciliation pass. |
| R-02 Store serves obsolete `0.1.4` | Public update service still serves `0.1.4`, not audited `0.1.38`; new users cannot receive the candidate scanner/permissions. | Candidate not uploaded/reviewed/published. | Upload the exact SHA-identified ZIP to existing item `bcf…`, complete disclosure/review and stage rollout. | Re-fetch CRX, prove version/ID/hash-compatible content, install fresh and execute the exact-package matrix. |
| R-03 Public acquisition/support configuration fails | Current preflight fails; private invite remains required and no monitored RoleSift-domain support address is configured. Live support uses personal Gmail. | Product remains private beta and external mailbox ownership is unresolved. | Provision/verify support mailbox; explicitly choose `public_free` first or complete the stronger `public_paid` gate; update production env only during approved launch change. | Current-env public preflight passes; fresh uninvited account reaches onboarding; every CTA and support link is truthful. |
| R-04 Authenticated production principal journey is unproved | No authorized disposable users were available for signup, email confirmation, profile, all tiers/providers, history, cross-device, export/deletion or reciprocal isolation on the deployed candidate. | Candidate is not deployed/published and production mutation credentials were unavailable. | Execute `docs/release-human-acceptance-matrix.md` with two disposable users after R-01/R-02. | Evidence binds user, tab/frame, URL/provider ID, content hash, tier, result ID and settlement; both-direction isolation attempts fail. |
| R-05 Paid launch is not ready | Synthetic `public_paid` preflight fails; current key is test-mode, portal config and reconciliation-ready acknowledgement are absent, and live population dry-run was not run. | Paid launch was intentionally kept off. | Keep paid off; after migration/deploy, validate live-mode env without exposing values, run dry-run reconciliation, execute test-customer lifecycle, approve refund/dispute policy, then separately authorize activation. | All plan checkout/portal/renewal/failure/recovery/cancel/refund/duplicate/out-of-order/missed-webhook cases pass with no real charge during acceptance. |
| R-06 Monitoring and response are not operationally proven | Code/runbook exist, but no live alert was sent, no ACK was collected, no production Vercel logs/drain were inspected, and no external five-minute scheduler/on-call rota is configured here. | External integrations and operator ownership were outside authorization. | Configure alert destination, privacy-safe scheduler, named primary/backup and pause authority; perform an authorized test alert immediately before launch. | Alert received and ACKed within five minutes; health query works after migrations; dashboard/log access and pause path are demonstrated. |

### Remaining P2/P3 items

| Severity | Item | Impact / workaround |
|---:|---|---|
| P2 | Live security headers are behind the candidate. | Production currently lacks candidate CSP/frame/nosniff/referrer/permissions policy. R-01 deployment closes this; keep acquisition closed until header curls pass. |
| P2 | Runtime/project parity is not proved. | Local Vercel link is `rolesift-acceptance` and reports Node 24 while source requires Node 22. Set and verify production Node 22 before building/deploying. |
| P2 | Large browser assets. | `site/site.css` is 522,921 bytes and `currentJobScan.js` 554,875 bytes uncompressed, though gzip is 76,885 and 98,625 bytes and local route timing is fast. Monitor real cold/load percentiles; split only after launch-critical gates. |
| P2 | Production two-user mutation probes remain unavailable. | Exact catalog SQL now works through the Supabase session pooler, but that is not a substitute for authenticated post-deploy reciprocal-user tests. |
| P3 | Legacy Stripe env names remain in external/local env. | Runtime ignores them and regression proves no plan mapping. Remove `STRIPE_PRO_PRICE_ID` and `STRIPE_SPRINT_PRICE_ID` from approved env scopes after operator confirmation; retain denylist/tests. |
| P3 | Supabase CLI update is available. | Current CLI 2.98.2 was sufficient for read-only history. Upgrade only in a disposable environment after launch remediation. |

## 6. Production configuration/deployment differences not verified or not changed

- The exact production Vercel project ID, deployment ID, Node runtime, env scopes, log drains, rollback alias and observability access were not available from the linked acceptance project.
- Production's direct IPv6 Postgres hostname remained unreachable from this environment; an authenticated Supabase session-pooler route was verified and used for exact read-only catalog checks and the approved compatibility migration.
- OpenAI live model selection, provider retention settings, opt-in state, production latency/token/cost distribution and a current real-model tier matrix were not inspected or changed.
- Chrome Web Store dashboard disclosures, review warnings, screenshots, rollout controls and owner access were not available; the public update artifact was inspected.
- Support mailbox ownership, access controls, SLA and human coverage were not available.
- Stripe live keys, price objects, portal configuration, customers, subscriptions and reconciliation population were not read or mutated.

## 7. Precise manual/external steps required

1. **Freeze the candidate.** Review the dirty inventory, commit it, run all final gates from a clean checkout with Node 22, and record commit, ZIP SHA, Vercel project/deployment and Store item.
2. **Align production runtime.** Link/inspect the actual production Vercel project; set Node 22; verify environment scopes without printing values; preserve current deployment for rollback.
3. **Provision operations.** Create and test a monitored RoleSift-domain support address, alert destination, external scheduler and named primary/backup. Keep acquisition private.
4. **Compatibility migration — completed 20 July 2026.** `20260720193000` was applied transactionally and recorded; 116 debit rows and 44 terminal rows were backfilled. Migration history and the 29/29 after-entitlements verifier confirm old/candidate credit RPC compatibility.
5. **Deploy broker-capable candidate code.** Paid checkout remains disabled. Verify profile/CV/job/profile-summary/consent/feedback brokers, scans, refunds, headers and logs on authorized disposable users.
6. **Apply remaining controls in order.** Apply `20260720200000` then `20260720213000`; never roll old direct-write code back afterward. Run post-deployment readiness, exact verifier, reciprocal RLS, deletion-state and reconciliation dry-run checks.
7. **Choose launch mode.** Recommended first launch is `public_free` with paid checkout off. Set explicit acquisition/support configuration and require current-env public preflight to pass. Treat `public_paid` as a later separately approved release.
8. **Publish exact extension.** Upload `dist/rolesift-release.zip` with SHA `f23bcf…` to item `bcf…`; complete the prepared disclosures/screenshots; stage rollout; retrieve the Store CRX and compare version/identity/content.
9. **Run full human acceptance.** Two disposable users, clean browser profiles, actual Store package, all scan tiers and supported providers, restricted/manual pages, permission denial/grant/revoke, navigation, network, retry/cache/reopen/cross-device, reciprocal isolation, export and deletion.
10. **Prove operations.** Send an authorized test alert, collect human ACK, inspect Vercel/Supabase/Stripe state, run health checks, confirm rollback/pause authority, then open a small monitored cohort.

## 8. Rollback and first-24-hours monitoring

The detailed procedure is in `docs/staged-database-deployment-runbook.md`, `docs/first-24-hours-launch-runbook.md`, and `release/chrome-web-store-0.1.38/emergency-rollback.md`.

Key boundaries:

- Before `20260720200000`, the old deployment can be re-aliased because `20260720193000` retains compatible RPCs.
- After `20260720200000`, do **not** blindly restore old code or broadly re-grant authenticated writes. Roll forward with broker-capable code.
- After `20260720213000`, preserve lease/audit records and keep paid acquisition disabled until reconciliation divergence is explained.
- Store rollback requires a higher-version safe package; do not use obsolete `0.1.4` as a rollback target.
- Immediately pause acquisition/scanning on cross-user visibility, wrong job/result identity, incorrect or non-refundable charge, completed scan without result, stale reservation, entitlement divergence, data loss, deletion/manual-review spike, or material 401/403/429/503/model-error spike.

Cadence:

- first hour: every 5 minutes;
- hours 2–6: every 15 minutes;
- hours 6–24: hourly;
- retain request/result/provider IDs and privacy-safe diagnostics, never raw CV/job text, secrets or payment payloads.

## 9. Concise launch checklist

- [x] Full Node 22 source suite passes.
- [x] Production-mode smoke passes 65/65.
- [x] Webhook 17/17, reconciliation 8/8 and deletion state matrix pass.
- [x] 52-migration replay, concurrency, reciprocal RLS and 279 exact catalog checks pass.
- [x] Strict candidate CSP, environment/secret checks and dependency audit pass.
- [x] Exact candidate package is reproducible, validated and headed-browser checked.
- [x] Repository-actionable P0/P1 findings are closed.
- [ ] Candidate reviewed, committed and reproduced from a clean checkout.
- [ ] Production Vercel runtime/project/environment aligned to Node 22.
- [ ] Three migrations staged and production verifier fully green.
- [ ] Candidate deployed and live security headers/logs verified.
- [ ] Professional support, alerts, scheduler and on-call ACK proven.
- [ ] Public acquisition mode explicitly selected and current-env preflight green.
- [ ] Store serves exact audited `0.1.38` package.
- [ ] Two-user exact Store-package production acceptance passes.
- [ ] Paid launch, if desired, passes its separate Stripe/reconciliation gate.
- [ ] Rollback/pause owner and first-24-hours rota confirmed.

## 10. Product ratings

| Dimension | Candidate | Current live product | Basis |
|---|---:|---:|---|
| Reliability | 8.7/10 | 6.5/10 | Candidate has strong identity, timeout, settlement, replay, reconciliation and deletion recovery; live now has entitlement isolation but still lacks the broker/reconciliation migrations and new code. |
| Security | 9.0/10 | 6.5/10 | Candidate has strict CSP, brokered writes, exact RLS/grants and reauthentication; live headers and controls lag. |
| UX | 8.2/10 | 6.2/10 | Candidate has coherent modes, payment/deletion states and neutral first-run profile; live signup/Store/support remain dead ends for public users. |
| Result value | 8.5/10 | 7.3/10 | Grounding, conservative scoring, prompt-injection, identity and provider fixtures are strong; exact real-model/Store production matrix remains. |
| Overall launch readiness | **7.8/10 candidate** | **5.2/10 current** | Source is close; distribution, deployment, operations and authenticated production proof are still blocking. |

## 11. Evidence locations

- Baseline: `docs/release-remediation-baseline-2026-07-20.md`
- Initial audit: `docs/release-readiness-audit-2026-07-20.md`
- Human matrix: `docs/release-human-acceptance-matrix.md`
- Database deployment: `docs/staged-database-deployment-runbook.md`
- Stripe operations: `docs/stripe-reconciliation-runbook.md`
- Acquisition/support: `docs/acquisition-modes-and-support-runbook.md`
- First 24 hours: `docs/first-24-hours-launch-runbook.md`
- Store handoff: `release/chrome-web-store-0.1.38/`
- Final package metadata: `dist/rolesift-release-metadata.json`
- Headed screenshots: `dogfood-output/release-remediation-2026-07-20/`
