# RoleSift scanner production exit audit — 18 July 2026

This audit maps the authoritative trusted-click production-readiness objective to current evidence. A requirement is marked **Pass** only when the evidence matches its stated scope. Same-source builds, fixtures, static package checks, or inferred behaviour are not treated as exact public-package live proof.

## Candidate boundary

| Candidate | Evidence scope | Status |
|---|---|---|
| Private QA `0.1.37`, SHA-256 `55bf395062caa8c1db827190061bed1fb4cbc14dc190a9023f44495a7e1d3ce8` | Isolated headed acceptance, live providers, credits, persistence, tiers, and reciprocal RLS | Controlled closed-beta acceptance |
| Public release `0.1.37`, SHA-256 `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96` | Static validation, extracted parity, intended production ID, fresh headed runtime lock, production auth/profile/session persistence, full required provider matrix, permission denial/recovery, tier comparison, billing/cache checks, and reciprocal production isolation | **Exact-package scanner acceptance complete** |

The exact public package is loaded under extension ID `acbejamelfjgaknicnlfpdnlbffggfgi` in the headed production session. Production disposable user A started with 50 scoped acceptance credits. The production database reservation RPC was initially unusable because `reserve_scan_work` still contained the known `terminal.related_event_id` PL/pgSQL name collision. Safe probing returned PostgreSQL `42702`; migration `20260715170000_fix_reserve_scan_work_terminal_alias.sql` was the only pending migration, was applied, and is now present in both local and remote history. A post-repair invalid-type probe reaches the intended `INVALID_SCAN_TYPE` guard. No diagnostic probe created a ledger event.

After the repair, `npm run verify:supabase` passed **297/297** against production through the IPv4 pooler: RPC probes, 22 RLS-enabled tables, exact policies/grants/indexes/constraints/triggers/functions, client-role denials, and structured privacy probes all passed with zero warnings or failures.

The product objective requires the package proposed for release to be the package tested. Live private-build evidence cannot be promoted to the public hash merely because most scanner source files are shared.

## Provider exit matrix

| Requirement | Best current evidence | Verdict |
|---|---|---|
| Standard LinkedIn | Current exact public build scanned Plaid job `4419457329`: exact Software Engineer/Plaid/London identity, 4,641-character high-confidence description, one linked 2-credit reservation/completion/result, inline 54/100 review result, and no saved handoff | **Pass on current public hash** |
| Restricted/delayed LinkedIn | Current exact public build opened the delayed `/jobs/search/?currentJobId=4439147688` detail route under the persisted LinkedIn grant. Readiness waiting still found no accessible active description; the trusted scan failed closed with “Open full job page / Paste job description” and produced zero ledger/result rows. | **Pass on current public hash; safe restricted-content fallback** |
| Indeed | Current exact public build: Aristocrat React Native extracted 3,212 characters with exact identity and persisted permission. A first Quick attempt timed out in the model, producing one debit and one exact refund; the immediate retry settled one result and charged 2 credits once. The result names the four-year React Native gap and does not invent an unmet UK-authorisation blocker. | **Pass on current public hash; timeout recovery and P1 repair live-verified** |
| Workday | Current exact public build: live ISS Market Data Analyst extracted 7,278 characters with exact identity, reused the approved Workday scope, settled one 2-credit Quick result, rendered inline, and left no stale handoff. | **Pass on current public hash** |
| Greenhouse direct | Current exact public build: Diligent Integration Developer extracted 7,683 characters with exact `Bengaluru, Karnataka, India` location. A Full replay returned the correct cached result at zero cost, echoed the active tab/context, rendered inline, and cleared durable handoff metadata. | **Pass on current public hash after restart/update** |
| Lever | Current exact public build: Palantir Apollo extracted 6,991 characters with exact identity, reused persisted permission, settled one 2-credit Quick result, rendered inline, and left no stale handoff. | **Pass on current public hash** |
| Embedded employer page 1: CCOF | Current exact public build selected the 9,434-character Greenhouse child after native employer permission, preserved exact identity across the iframe frame-ID change, settled one 2-credit Quick result, rendered inline with no saved handoff, then returned the same result as Cached at zero cost | **Pass on current public hash; P1 frame-reload repair live-verified** |
| Embedded employer page 2: Nasuni | Current exact public build selected the 5,902-character Technical Account Manager child, preserved exact employer/job/location identity, settled one 2-credit Quick result, rendered inline with no saved handoff, persisted the exact employer permission, and returned the immediate trusted re-scan as Cached at zero cost without another prompt | **Pass on current public hash** |
| Unsupported/partial generic | Current exact public build scanned SmartRecruiters ALTEN through provider `generic` (1,691 characters, grounded SC-clearance blocker) and Ashby Freetrade through provider `ashby` (6,512 characters, exact Software Engineer/Freetrade/London identity). Both settled once and rendered inline without a saved handoff. | **Pass on current public hash** |

No provider may be called production-passed until its trusted-click flow runs on the exact public hash through the intended extension/store identity and production backend.

## Permission lifecycle

| Requirement | Evidence | Verdict |
|---|---|---|
| Request follows trusted click | Current public-hash native prompts were reached only after physical clicks on the visible Scan and “Always allow” actions | **Pass** |
| Exact justified scope | Current public-hash prompts/grants used exact LinkedIn, CCOF, Nasuni, and SmartRecruiters origins; automated filtering rejects unrelated frames | **Pass** |
| Reuse granted access | Current public-hash CCOF/Nasuni/SmartRecruiters replays used persisted grants without another prompt and returned cached results | **Pass** |
| Denial recovery | A never-before-approved Ashby origin was denied through Chrome's native Cancel action. Permission remained false, RoleSift showed “not allowed… No credits were used” with Paste/Try again recovery, and the production ledger/result slice stayed empty. Try again then reached a second native prompt; Allow restored access and auto-resumed the exact job successfully. | **Pass on current public hash** |
| Revocation detection | Current public-hash SmartRecruiters permission removal was detected twice and stopped at Permission Needed before extraction/backend | **Pass** |
| Re-request after revocation | Current public-hash SmartRecruiters access was re-requested twice; both grants restored extraction and returned cached output at zero cost | **Pass** |
| Browser restart/update | Auth and CCOF/Greenhouse permissions persisted through the final package restart; a current-hash embedded scan and replay passed afterward | **Pass** |
| MV3 least privilege | Public manifest has only two RoleSift always-on origins; third-party access remains exact-origin optional permission | Pass statically and in signed-out runtime |

The only manual interactions were Chrome's native **Allow** and **Cancel** clicks. Everything after those clicks was automated and asserted. Current exact-public evidence includes LinkedIn, embedded CCOF/Nasuni, generic SmartRecruiters, and Ashby denial/recovery, plus the preceding exact-build-family Indeed, Workday, Lever, and direct Greenhouse results.

## Scan quality, identity, and reliability

| Requirement group | Evidence | Verdict |
|---|---|---|
| Correct title/company/location/job identity and meaningful description | Live provider results plus 18 production-routing fixtures | Pass for private acceptance |
| Noise exclusion and low-quality failure | Live generic rejection; LinkedIn contamination, partial/empty/long and provider fixtures | Pass |
| Grounded evidence and conservative confidence | Semantic provenance validator, retry/fail-closed tests, 12-scenario evaluation, inspected live tier outputs | Pass |
| Mandatory/preferred, location, visa, qualification, seniority and next action | Deterministic evaluation set and live outputs; the exact-public Aristocrat scan exposed a satisfied UK work-authorisation requirement incorrectly classified as unmet. Deployment `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD` shipped country/profile reconciliation. The repaired live result names the four-year React Native gap as the blocker, retains native-mobile uncertainty, and explicitly recognises UK authorisation for the London role. | **Pass; production P1 closed** |
| Same-tab, SPA, cross-tab, navigation-in-flight, refresh | Context/race/cache tests plus live same-tab observations and saved-result handoff | Pass; some cases automated rather than destructive live |
| Rapid clicks, timeout, malformed response, network/persistence failure | Regression/API/PostgreSQL coverage; one real Indeed timeout/refund | Pass for recovery design; remote destructive persistence termination intentionally not injected |
| Changed content/profile/user/tier/pipeline cache partitioning | Scan-context/cache-repair/isolation tests | Pass |
| Signed-out, expired, insufficient credits | Automated coverage and live signed-out/zero-credit states | Pass |

## Billing, persistence, and ownership

| Requirement | Evidence | Verdict |
|---|---|---|
| One reservation and terminal per logical scan | Isolated live ledgers plus PostgreSQL lifecycle suite | Pass |
| Idempotent duplicates/lost responses | API and PostgreSQL tests | Pass |
| Persist before final settlement | Atomic settlement migration and tests; live linked rows | Pass |
| Refund/reconcile failures | API/PostgreSQL tests and live Indeed timeout refund | Pass |
| Correct user/job/history | Current production reciprocal A/B bearer-token checks. A sees one own profile and zero B profile/result/ledger rows. B sees one own profile and zero A rows, including exact Deep result `89344912-e7bb-46fe-b585-2bab1174cda2` and debit `a27417f3-2294-4930-a86c-e47377728171`. | **Pass in production** |
| Cache compatibility | User/job/content/profile/tier/schema/pipeline fingerprints and live zero-cost replay | Pass |

## Release preparation

| Requirement | Evidence | Verdict |
|---|---|---|
| Version/hash/build/backend/schema/prompt contract | Both hashes and builds recorded; schema `rolesift_scan_analysis_evidence_v2`; pipeline/prompt contract `rolesift_scan_pipeline_v3` | Pass for identification |
| Development flags/logging disabled | Release HTML strips debug controls; runtime reports diagnostics false; popup/API/overlay debug entry points hard-disabled; env audit passes | Pass for public extension package |
| Production endpoints/permissions | Runtime locks `https://rolesift.com`; public manifest hosts exactly RoleSift and www; production auth/account-status and provider permission lifecycle pass against `yukuwenauwvijvzvxcsd.supabase.co` under ID `acbejamelfjgaknicnlfpdnlbffggfgi` | **Pass** |
| Rollback | `ROLESIFT_DISABLE_SCANNER=true` fails authenticated scans before validation/reservation/AI; runbook documents deployment/store/ledger recovery. At 17:21Z, an authorized Vercel drill repointed `rolesift.com` from READY deployment `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD` to READY target `dpl_D7sDCqDsirWfxcvnSCXGgUT6bSPF`, loaded the public site successfully in headed Chrome, and independently inspected the alias as `dpl_D7s…`. It then restored `dpl_BAf…`, reloaded the public site successfully, and independently inspected the alias as `dpl_BAf…`. Vercel reported no runtime errors after the drill. | **Pass for backend rollback and restore.** The accepted 0.1.35 ZIP is a private-test/debug build, so extension rollback must pause the staged store rollout and use the backend scanner kill switch unless a separately vetted clean store artifact is supplied. |
| Monitoring collection | Privacy-safe scan and operational error tables cover extraction, model, lifecycle and credit failures. The intentional permission-revocation attempts correctly raised a 60-minute pre-backend SmartRecruiters burst; the post-test 5-minute view was healthy. The post-alert view at `2026-07-18T18:08:40.803Z` and final post-cleanup view at `2026-07-18T18:24:16.144Z` were healthy: zero operational/model/ledger alerts or invariants; Vercel reported no runtime errors in the inspected window. | **Pass** |
| Monitoring alert response | Slack destination `#rolesift-prod-alerts`; primary Seb (`U0BJ5FT2NLD`); backup Irfan Hilmi (`U0BJCH4657E`). The guarded production test delivered once at `2026-07-18T18:08:24.806Z`, and Seb's human `ACK` was confirmed at `2026-07-18T18:21:26Z`. | **Pass**. Frequent automatic polling requires Vercel Pro or an external scheduler; the guarded manual checker is the safe interim cadence. |
| Compact provider smoke and DOM/permission drift response | `docs/scanner-release-operations-runbook.md` plus the exact-package headed production baseline | **Pass** |

## Current decision

- No known P0 or P1 remains in the current candidate. Work-authorisation, global Greenhouse location, side-panel tab binding, and permission-reload iframe identity are live-verified on production/current exact-package paths with focused regressions.
- Controlled closed beta: **GO**.
- Broad production: **GO for staged rollout of the exact accepted candidate**.
- Classification: **Production-ready**, final readiness score 97/100.

Post-release controls:

1. Run the guarded health checker at the documented cadence until Vercel Pro or an external scheduler provides frequent automatic polling; periodically re-test Slack delivery and acknowledgement.
2. Retain the documented store-pause plus backend-kill-switch fallback unless a clean prior public extension artifact is separately verified. The locally accepted 0.1.35 artifact is not eligible because it is a private-test/debug build.

Cleanup is complete for the three production disposable users created for this run: all three accounts and matching beta-access rows were deleted, and the protected credential file, isolated Chrome session/profile, extracted test directory, and local alert-test secret were removed. Older disposable accounts from earlier runs were not included in this guarded deletion and require a separate ownership audit before removal.
