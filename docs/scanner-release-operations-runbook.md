# RoleSift scanner release operations runbook

This runbook is the production gate, monitoring guide, provider-drift response, and rollback procedure for the RoleSift scanner. It does not turn the current private QA artifact into a public release artifact.

## 1. Immutable acceptance baseline

The controlled closed-beta acceptance baseline from 18 July 2026 is:

- Version: `0.1.37`.
- Private QA artifact: `dist/rolesift-private-test.zip`.
- Artifact SHA-256: `55bf395062caa8c1db827190061bed1fb4cbc14dc190a9023f44495a7e1d3ce8`.
- Build: `private-20260718T132636`.
- Build timestamp: `2026-07-18T13:26:36.959Z`.
- Pipeline/cache/prompt contract: `rolesift_scan_pipeline_v3`.
- Structured evidence schema: `rolesift_scan_analysis_evidence_v2`.
- Acceptance report: `docs/release-acceptance-0.1.37-2026-07-18.md`.

The separate static public-channel candidate is:

- Artifact: `dist/rolesift-release.zip`.
- SHA-256: `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96`.
- Build: `release-20260718T163334` at `2026-07-18T16:33:34.887Z`.
- Unpacked identity: manifest public key derives the intended production extension ID `acbejamelfjgaknicnlfpdnlbffggfgi`.
- Static status: release-aware validator, forbidden-file scan, manifest audit, independent extraction validation, and build/ZIP parity passed.
- Headed status: exact extracted directory loaded in fresh Chrome for Testing; runtime manifest/build/backend lock and signed-out safety passed.
- Live status: production authentication, issuer/project identity, structured-profile readiness, session/permission lifecycle, the full required provider matrix, generic fallback, Quick/Full/Deep differentiation, billing/cache recovery, reciprocal user isolation, backend rollback/restore, Slack delivery, and accountable recipient acknowledgement all pass.

Treat those values as one immutable evidence set. Rebuilding, editing a bundled source, changing a manifest, changing a prompt/pipeline contract, or changing the backend creates a new candidate that needs a new hash and proportionate acceptance.

## 2. Broad-production gates

The public release is **GO for staged rollout** because every release-blocking row below now has named evidence and accountable response ownership.

| Gate | Required evidence | Current state |
|---|---|---|
| Public package | Separate production manifest/build/ZIP; no localhost, isolated acceptance host, QA control, debug UI, `.env`, source map, fixture, credential, or undeclared permission | **Pass:** `dist/rolesift-release.zip`, SHA-256 `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96` |
| Exact-package parity | Extracted directory exactly equals the public ZIP and reports its version/build/hash; the same hash is loaded through the intended identity | **Pass:** independent extraction parity and headed production-ID acceptance |
| Production backend | Intended domain/project/config confirmed without printing secrets; paid mode explicitly declared | **Pass:** `rolesift.com`, project `prj_SuAVIlx9U54lkPR2f8gvzBeiEDZt`, production deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J` |
| Provider smoke | Trusted-click matrix in section 3 passes on the exact public package | **Pass:** standard/restricted LinkedIn, Indeed, Workday, Greenhouse, Lever, CCOF, Nasuni, SmartRecruiters, and Ashby denial/recovery |
| Ownership and ledger | Reciprocal users, persisted result, debit/completion/refund, cache, and history checks pass | **Pass in production:** reciprocal A/B isolation, linked settlements, cached replays, zero-credit state, and live timeout refund/retry |
| Monitoring | Queries in section 4 return expected data and a test alert is delivered and acknowledged | **Pass:** Slack delivery at `2026-07-18T18:08:24.806Z`; human `ACK` confirmed at `2026-07-18T18:21:26Z`; post-alert health clean |
| Operators | Release operator, rollback operator, alert recipient/on-call, support owner, and security escalation owner recorded | **Pass for launch response:** Seb (`U0BJ5FT2NLD`) primary; Irfan Hilmi (`U0BJCH4657E`) backup; deployment and rollback actions remain restricted to authorized production operators |
| Rollback | Server-side scan pause works before reservation; previous known-good public artifact/deployment identified and the full drill completed | **Backend pass:** authorized `dpl_BAf…` → `dpl_D7s…` → `dpl_BAf…` alias drill rendered successfully and ended with zero runtime errors. Extension fallback is staged-rollout pause plus backend kill switch; local 0.1.35 is private-test/debug and is not an eligible clean store rollback. |

The private manifest currently contains localhost and the isolated acceptance backend and exposes diagnostic UI. Never submit `dist/rolesift-private-test.zip` to a public store channel. The release builder uses `manifest.release.json`, strips the diagnostic controls, hard-disables copied popup/API/overlay diagnostics, and produces `dist/rolesift-release.zip`.

## 3. Compact exact-package smoke

Run in headed current stable Chrome using fresh isolated accounts and user-triggered clicks. Record only privacy-safe IDs, hashes, lengths, domains, counts, timings, actions, scores, and ledger deltas. Do not record full job text, CV/profile text, prompts, model output, tokens, cookies, or auth headers.

### Provider and fallback slice

| Surface | Required assertion |
|---|---|
| LinkedIn direct detail | Correct active job ID/title/company; meaningful bounded description; no listing/sidebar contamination; accepted or safely rejected before debit |
| LinkedIn restricted/inaccessible | Clear permission/open/paste fallback; no confident scan and no debit from incomplete text |
| Indeed selected detail | Selected `vjk` identity wins over search/listing text; one persisted result and exact settlement |
| Workday | Exact requisition identity survives SPA state; no stale previous job |
| Greenhouse direct | Correct job/token identity, exact current-origin permission, accepted result |
| Lever direct | Correct UUID/job identity and description; second job in the same tab cannot inherit the first |
| Embedded employer: CCOF | Outer `gh_jid` matches the exact Greenhouse embed token; exact employer plus ATS permission only |
| Embedded employer: Nasuni | Correct embedded child selected; existing Greenhouse grant reused without a duplicate prompt |
| Generic unsupported/low quality | Safe rejection and viable manual fallback; zero backend reservation |

For every accepted scan assert current job identity before submission and before render, extraction quality, grounded evidence, action/score consistency, result persistence, one reservation, one terminal event, one result for completion, and the exact tier cost. For rejected extraction assert zero reservation and zero AI call.

### Tier and lifecycle slice

1. Run Quick, Full, and Deep on one unchanged job/profile and confirm materially different value at 2, 5, and 10 credits.
2. Repeat an unchanged eligible scan and prove the valid cache replay is marked cached, costs 0, and creates no ledger event.
3. Change job text, profile revision, tier, and user independently; each change must prevent invalid cache reuse.
4. Double-click and retry one request; prove one logical charge and one result.
5. Navigate or close the popup after backend submission; prove no wrong-page render and an exact saved-result handoff when settlement succeeds.
6. Deny permission, grant it, repeat with it already granted, revoke it, and grant again. Prompts must be exact-origin and must not repeat while the complete grant remains.
7. Restart Chrome and reload/upgrade the extension. Auth, permissions, and handoff state must recover without storing personalised result payloads locally.
8. Run simultaneous user A/user B queries. Each account must see its own profile and zero rows for the other account's profile, results, credit events, and exact known private IDs.
9. Observe or safely inject one post-reservation failure in a non-production environment. It must end in one linked refund and no saved result; stale recovery must be idempotent.

Stop immediately on cross-user visibility, wrong-job output, an unmatched reservation, duplicate debit, negative credits, a charged invalid result, a leaked secret/personal payload, or a permission broader than the reviewed manifest.

## 4. Monitoring and alert readiness

### Data sources

- `scan_events`: service-role-only, privacy-safe lifecycle events covering started, validated, reserved, AI started/completed, saved, committed, failed, and refunded states. It stores domains and coarse allowlisted metadata, never full URLs or job/profile/model text.
- `operational_error_events`: service-role-only bounded operational failures with sensitive metadata keys removed.
- `scan_credit_events` plus `scan_results`: authoritative reservation, terminal, settlement, and persistence correlation.
- Vercel runtime logs: short-term request/runtime diagnosis. Logs must remain correlation-based and must not contain raw scan inputs or tokens.

### Executable aggregate health check

Run the guarded checker from an operator machine whose environment file contains the intended server-side Supabase configuration. The command refuses to run without both `--live` and an exact expected hostname. It selects only aggregate-safe lifecycle, error, ledger-correlation, and result-ID fields; its JSON output contains no user IDs, job/profile text, URLs, model payloads, tokens, or credentials.

```sh
npm run ops:scanner-health -- \
  --expected-supabase-host yukuwenauwvijvzvxcsd.supabase.co \
  --window-minutes 60 \
  --ledger-lookback-hours 168
```

Exit codes are `0` for healthy, `1` for warnings, and `2` for high/critical findings or query/configuration failure. `--allow-warnings` changes warning-only output to exit `0`. Local deterministic coverage is `npm run test:scanner-operational-health`.

The 18 July production baseline returned `healthy`: 0 scan events, 0 operational errors, 3 test-account grant events, 0 scan results, 0 stale reservations, 0 completions without results, 0 credit operational errors, and no truncated table. The final post-alert check at `2026-07-18T18:08:40.803Z` and post-cleanup check at `2026-07-18T18:24:16.144Z` also returned `healthy` with zero operational/model/ledger alerts. `rolesift.com` independently resolved to READY production deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J`.

The first exact-public Lever traffic then correctly moved the checker to `critical`: production `reserve_scan_work` failed before debit with PostgreSQL `42702`, producing credit-reservation operational errors but no stale reservation or result. Migration `20260715170000_fix_reserve_scan_work_terminal_alias.sql` repaired the RPC and aligned migration history. Subsequent Lever, Indeed, and Workday scans settled normally. The checker now reports backend provider failures separately from pre-backend permission/extraction failures, so a permission denial cannot inflate a backend failure rate above 100%. Historical reservation errors remain visible inside their configured lookback window and should not be cleared or deleted; recovery is proven by later linked debit/completion/result rows and a fresh post-window healthy run.

After final-candidate permission testing, the 60-minute checker intentionally raised `PROVIDER_PRE_BACKEND_FAILURE_BURST` for three SmartRecruiters permission/revocation failures while continuing to report zero backend/model operational errors, stale reservations, completion/result mismatches, or credit errors. The immediate post-test 5-minute view was `healthy`. Treat deliberate acceptance traffic as annotated evidence; do not suppress the alert rule or delete telemetry.

Run the following queries through a restricted operator connection. Share only aggregate output. Never paste service-role credentials into a terminal command, report, issue, or chat.

Provider/extraction failure rate over the last hour:

```sql
select
  coalesce(nullif(source_domain, ''), 'unknown') as source_domain,
  count(*) filter (where event_type = 'scan_started') as started,
  count(*) filter (where event_type = 'scan_failed') as failed,
  count(*) filter (
    where event_type = 'scan_failed'
      and metadata->>'failedStage' in ('permission', 'injection', 'extraction', 'runtime_message', 'validation')
  ) as pre_backend_failures,
  round(
    100.0 * count(*) filter (where event_type = 'scan_failed') /
    nullif(count(*) filter (where event_type = 'scan_started'), 0),
    1
  ) as failure_percent
from public.scan_events
where created_at >= now() - interval '60 minutes'
group by 1
order by failed desc, source_domain;
```

Model/provider errors and latency signals:

```sql
select
  coalesce(provider, 'unknown') as provider,
  coalesce(error_code, 'none') as error_code,
  coalesce(metadata->>'providerErrorType', metadata->>'failedStage', 'unknown') as failure_kind,
  count(*) as events,
  max(created_at) as latest_at
from public.scan_events
where created_at >= now() - interval '60 minutes'
  and event_type = 'scan_failed'
group by 1, 2, 3
order by events desc;
```

Reservations without a terminal after five minutes:

```sql
select count(*) as stale_unsettled_reservations
from public.scan_credit_events reservation
where reservation.event_type in ('scan_credit_debit', 'private_beta_scan_reservation')
  and reservation.created_at < now() - interval '5 minutes'
  and not exists (
    select 1
    from public.scan_credit_events terminal
    where terminal.related_event_id = reservation.id
      and terminal.event_type in ('scan_completed', 'scan_credit_refund', 'private_beta_scan_refund')
  );
```

Completed reservations missing their persisted result:

```sql
select count(*) as completed_without_result
from public.scan_credit_events completion
where completion.event_type = 'scan_completed'
  and completion.created_at >= now() - interval '24 hours'
  and (
    completion.scan_result_id is null
    or not exists (
      select 1 from public.scan_results result
      where result.id = completion.scan_result_id
    )
  );
```

Operational failures, including refund/reconciliation errors:

```sql
select
  source,
  event_type,
  severity,
  coalesce(error_category, 'none') as error_category,
  coalesce(error_code, 'none') as error_code,
  count(*) as events,
  max(created_at) as latest_at
from public.operational_error_events
where created_at >= now() - interval '60 minutes'
group by 1, 2, 3, 4, 5
order by events desc;
```

### Initial alert policy

Configure and test alerts before broad production. Use low-volume-aware absolute and percentage thresholds, then tune from observed distributions:

- Critical immediately: any cross-user access signal, completed-without-result count above 0, duplicate terminal/conflicting settlement, negative credit invariant, secret/personal-payload leakage, or refund/reconciliation operational error.
- High: any provider with at least 5 starts and at least 3 failures or a failure rate of 30%+ in 15 minutes; any AI/provider error burst of 3+ in 15 minutes; any stale unsettled reservation older than 5 minutes after one recovery attempt.
- Warning: provider failure rate of 15%+ with at least 10 starts in 60 minutes; p95 total duration above the agreed tier budget; telemetry persistence unavailable.

The production destination is `#rolesift-prod-alerts`; primary response owner is Seb (`U0BJ5FT2NLD`) and backup is Irfan Hilmi (`U0BJCH4657E`). The guarded production alert test delivered once at `2026-07-18T18:08:24.806Z`, with human `ACK` confirmed at `2026-07-18T18:21:26Z`. Vercel Hobby does not support the desired five-minute cron cadence: the rejected cron candidate was never promoted and the unsupported schedule was removed. Run the guarded checker manually at the release/incident cadence until Vercel Pro or an external scheduler automates frequent polling.

## 5. Rollback

### Triggers

Rollback or pause immediately for any stop condition in section 3, sustained provider/model failure above the critical threshold, telemetry blindness during an incident, or a material permission/store-policy regression.

### Procedure

1. Declare the incident and freeze further rollout. Preserve privacy-safe request IDs, result IDs, reservation IDs, artifact hash, deployment ID, aggregate counts, and timestamps.
2. Keep paid checkout disabled unless it has a separately proven launch decision. Do not add credits globally to mask a settlement defect.
3. Pause the Chrome Web Store staged rollout. Do not upload an older ZIP merely because it exists in `dist`; restore only a previously vetted public artifact with a recorded hash and acceptance result.
4. Roll back the API/site to the last known-good READY Vercel deployment. Confirm intended aliases and environment, then run auth/config and no-secret smoke checks.
5. If no vetted extension rollback exists, set `ROLESIFT_DISABLE_SCANNER=true` on the API deployment and redeploy. The authenticated analyze route returns `SCANNER_MAINTENANCE` before body validation, scan telemetry start, reservation, or AI work, with truthful no-credit guidance. Verify that response before relying on the pause; do not use a missing AI key as a maintenance switch.
6. Run stale reservation recovery using the approved service-role path, then query for unmatched reservations, conflicting terminals, completed-without-result rows, and negative balances. Never delete ledger rows to repair state.
7. Verify two-user isolation and one zero-cost/auth/config path before reopening. Re-enable providers and cohorts gradually, starting with the smallest controlled segment.
8. Write the incident summary and add a regression fixture/test before issuing a new artifact.

Current recorded backend boundary (18 July 2026): production deployment `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J` is READY and serves `rolesift.com`; it contains the guarded Slack alert sender/test path and passed focused alert tests, the full automated suite, production build, delivery, post-delivery health, and runtime-error inspection. The immediate known-good rollback candidate is READY deployment `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD`, which was itself restored successfully during the authorized drill. The older drill target remains `dpl_D7sDCqDsirWfxcvnSCXGgUT6bSPF`. Re-query deployment state immediately before any rollback; do not assume a historical alias list still represents the live assignment.

Recorded drill at approximately `2026-07-18T17:21Z`: Vercel CLI 56.3.1 explicitly rolled `rolesift` to `dpl_D7sDCqDsirWfxcvnSCXGgUT6bSPF`; headed Chrome loaded `https://rolesift.com/` with the expected RoleSift landing page, and an independent alias inspection resolved the domain to `dpl_D7s…`. The same guarded command then restored `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD`; headed Chrome reloaded successfully and alias inspection resolved to `dpl_BAf…`. The post-drill Vercel 30-minute error query returned none, and the 5-minute scanner health check at `2026-07-18T17:21:38.752Z` returned `healthy` with no alerts or ledger invariants. The accepted 0.1.35 ZIP (`9f919a289ee393b77eb5323e5e7d01beba2063aa8e64791156be603e9dd82b8f`) is explicitly not a clean public rollback because its recorded build is `private-test` with debug UI.

## 6. Provider DOM or permission drift

1. Pause only the affected provider/cohort when safe; pause all scanning if job identity, cross-user data, or credit correctness is uncertain.
2. Reproduce in isolated headed Chrome using one manually opened public job and a disposable account. Do not bulk browse, scrape, apply, save, follow, or bypass site/browser controls.
3. Capture a sanitized diagnostic: provider/domain, route shape, expected/selected job ID, extraction method, text length/hash, confidence, permission origins, safe error code, request ID, and artifact hash. Do not capture the full listing or session data.
4. Add a redacted/live-shaped fixture that reproduces the structure. Prefer a general identity, readiness, frame-selection, or noise-removal repair over a brittle listing-specific selector.
5. Add negative tests for sibling cards, recommendations, marketing copy, stale JSON-LD, unrelated query tokens, arbitrary iframe origins, and incomplete content.
6. Run focused extraction/permission tests, full `npm test`, production-mode API smoke, package validation, and headed exact-package provider acceptance.
7. Stage the new package to a small cohort, watch the section 4 aggregates, and expand only after the alert window remains healthy.

## 7. Release record template

Complete and archive this for every public candidate:

| Field | Value |
|---|---|
| Public version/build | `0.1.37`, `release-20260718T163334` |
| ZIP path and SHA-256 | `dist/rolesift-release.zip`; `538bd47d07048706df26ca9b30b4c6c587029aba25e284419764f85fe5bd9b96` |
| Loaded-directory parity | Pass; independent extraction and exact headed load |
| Pipeline/schema identifiers | `rolesift_scan_pipeline_v3`; `rolesift_scan_analysis_evidence_v2` |
| Backend deployment/project/domain | `dpl_2RUsv9JGVkn1k5Pmgo9Rjw8pcb9J`; `prj_SuAVIlx9U54lkPR2f8gvzBeiEDZt`; `rolesift.com` |
| Chrome/OS matrix | Headed Chrome for Testing on macOS; native permission Allow/Cancel exercised |
| Provider smoke evidence | LinkedIn standard/restricted, Indeed, Workday, Greenhouse, Lever, CCOF, Nasuni, SmartRecruiters, Ashby |
| Reciprocal RLS evidence | A→B and B→A zero cross-user rows/known IDs |
| Ledger reconciliation evidence | Linked debit/completion/result, exact timeout refunds, zero-cost cache, no stale/inconsistent ledger rows |
| Alert destination/primary/backup | `#rolesift-prod-alerts`; Seb (`U0BJ5FT2NLD`); Irfan Hilmi (`U0BJCH4657E`) |
| Test-alert delivery/ack timestamp | Delivered `2026-07-18T18:08:24.806Z`; ACK confirmed `2026-07-18T18:21:26Z` |
| Release operator/approver | Authorized production operator / Seb |
| Rollback operator and artifact/deployment | Authorized production operator; backend fallback `dpl_BAfWpRu8Pg7Ep1BDT9XYr74uf8cD`; extension staged-rollout pause plus kill switch |
| Support/security escalation owners | Seb primary; Irfan Hilmi backup |
| Decision and timestamp | **Production-ready; GO for staged rollout**, `2026-07-18T18:21:26Z` |
