# RoleSift Public-Beta Production Readiness Audit

Date: 2026-07-11  
Repository: `rolecheck-extension` on `main`  
Verdict: **NOT READY FOR PUBLIC BETA**

This verdict is evidence-based. Local builds, the main automated suite, a clean 47-migration PostgreSQL replay, settlement concurrency tests, beta-credit compatibility, two-user RLS negatives, Stripe webhook tests, API smoke tests, dependency audit, and extension-directory validation passed. Public beta is still blocked because the linked production database is incompatible with the current application contract and because several high-impact account, credit, packaging, and real-browser acceptance conditions remain unresolved.

## Release blockers and findings

| ID | Severity | Status | Finding |
|---|---|---|---|
| DB-01 | P0 | Open | Linked production Supabase is missing 13 local migration versions and 46 catalog/API expectations fail. |
| AI-01 | P1 | Fixed locally | Marked inference bypassed grounding and could create an invented blocker, `skip`, and `high` confidence. |
| CREDIT-01 | P1 | Open — policy required | One-time invite/admin grants recur in every paid-plan week. |
| AUTH-01 | P1 | Open | No self-service password recovery exists. |
| EXT-01 | P1 | Open | The documented Chrome Web Store ZIP is stale while directory validation passes. |
| EXT-02 | P1 | Open | Exact-package real Chrome auth/scan/ledger acceptance is explicitly incomplete. |
| REL-01 | P1 | Open | No checked-in CI workflow enforces tests, artifact freshness, or DB compatibility before deploy. |
| SCAN-01 | P2 | Open | A completed/charged scan can be hidden as a zero-cost stale failure after tab/navigation changes. |
| CACHE-01 | P2 | Open | Malformed current-version cache rows bypass repair and normalize into credible fallback analysis. |
| STRIPE-01 | P2 | Open | Retryable unresolved Stripe events are persisted as terminal `skipped` events. |
| AUTH-02 | P2 | Fixed locally | Extension and backend Supabase auth fetches could wait without an application deadline. |
| SEC-01 | P2 | Open — architecture | Web refresh tokens are script-readable while CSP permits inline scripts and arbitrary HTTPS images. |
| OPS-01 | P2 | Open | Operational events are passive records; no alert delivery or synthetic monitoring is configured. |
| PRIV-01 | P2 | Open | Processor/training sign-off and deterministic telemetry retention remain explicitly incomplete. |
| A11Y-01 | P2 | Fixed locally | Mobile navigation suppressed the only visible keyboard focus treatment. |
| ATS-01 | P3 | Open | SmartRecruiters is unrecognised and named non-LinkedIn ATS coverage lacks dedicated fixtures. |
| OPS-02 | P3 | Open | Scan and operational event tables have no automated retention path. |
| DOC-01 | P3 | Open | Chrome Web Store permission justification describes a web-session sync that runtime code rejects. |
| UI-01 | P3 | Open | Repeated images omit dimensions and CSS contains `transition: all`, creating avoidable CLS/jank risk. |

### DB-01 — production migration state is incompatible with the application

- **Evidence:** `npm run verify:supabase` against the linked production project returned **243 passed / 46 failed**. Missing objects include `scan_results.reservation_event_id`, `complete_scan_credit_reservation`, `reserve_scan_work`, `reserve_scan_result_repair`, `complete_scan_result_repair`, terminal reservation indexes, updated refund/recovery implementations, restricted grants, and beta-credit compatibility overloads. `supabase migration list --linked` shows 13 local-only versions. `npm run verify:supabase:push-ready` and `verify:supabase:push-dry-run` fail.
- **Affected:** `api/scan-access.js:737`, `api/scan-access.js:811`, `api/scan-access.js:874`, `supabase/migrations/20260615160000_capture_beta_credit_compatibility.sql`, `20260615170000_restrict_application_playbook_authenticated_writes.sql`, `20260615171000_restrict_authenticated_table_privileges.sql`, `20260615180000_atomic_scan_result_settlement.sql`, `20260620120000_scan_result_repair_integrity.sql`, `supabase/PRODUCTION_MIGRATION_REPAIR_PLAN.md:17`.
- **Root cause:** production objects and migration metadata diverged; mapped historical versions and five reviewed repair migrations were not completed in the required sequence.
- **Impact / likelihood:** certain release blocker. Current callers can invoke missing settlement/repair RPCs; production retains broader grants and lacks the local atomic save/charge contract.
- **Reproduction:** `npm run verify:supabase`; `supabase migration list --linked`; `npm run verify:supabase:push-ready`.
- **Recommended fix:** execute the reviewed manual sequence in `supabase/PRODUCTION_MIGRATION_REPAIR_PLAN.md`: preapproval, metadata-repair only the eight mapped versions, push-ready/dry-run/terminal-conflict gates, apply only the five reviewed repair migrations, postcheck, then deploy the compatible app.
- **Regression risk:** high if reordered. Do not deploy atomic callers before DB compatibility; retain legacy overloads until caller rollout is proven.

### AI-01 — unsupported marked inference bypassed semantic grounding

- **Evidence:** before the fix, a structurally valid result with blocker `Mandatory Kubernetes certification` and evidence `Likely requires Kubernetes certification and five years of production experience` passed validation although the job text contained none of those facts. It produced score 40, `skip`, that invented biggest blocker, and `high` confidence.
- **Affected/root cause:** `api/analyze-job.js:3822` filtered marked inference out of claim grounding, and `isGroundedJobClaimEvidence` auto-accepted it.
- **Impact / likelihood:** high product-trust impact; model language naturally uses “likely/may,” and the blocker drives the central apply decision.
- **Fix applied:** every inferred blocker, risk, seniority/competition summary, and ROI claim now requires source-text grounding. Positive fixtures preserve grounded inference. Regression added at `scripts/check-structured-scan-grounding.js:58`.
- **Verification:** structured grounding, schema, scoring, payload validation, cache repair, syntax checks, and `git diff --check` pass.
- **Regression risk:** legitimate terse inference without a visible premise now fails closed; this is intentional for decision-driving claims.

### CREDIT-01 — one-time grants recur every paid-plan week

- **Evidence:** weekly debit/refund usage is filtered by plan window at `api/scan-access.js:1088`; grant rows are lifetime-summed without a window at `api/scan-access.js:1094-1105`; the lifetime amount is added to every weekly plan base at `api/scan-access.js:348`. Invite redemption inserts one immutable grant at `supabase/migrations/20260510190000_create_invite_code_credit_grants.sql:175`.
- **Root cause:** base-plan spending is windowed but grant allocation/consumption is not recorded.
- **Impact / likelihood:** every historical 75-credit grant can add 75 credits again after each Monday reset, creating unpriced AI usage.
- **Reproduction:** `node scripts/check-one-time-credit-grant-recurrence.js` is an intentionally expected-red diagnostic: paid Starter with 30 weekly base + consumed 30-credit historical grant resolves week A to 0; in week B the debit query resets but the lifetime grant remains, resolving allowance to 60 rather than 30.
- **Recommended fix:** choose and document grant semantics (`lifetime balance`, expiry, or period allocation), migrate legacy grants, and record debit allocation so base and grant consumption are reconstructable. Add week-boundary and plan-transition tests.
- **Regression risk:** high without policy. Simply windowing grants can erase promised unused credit; lifetime netting can consume grants against unrelated historical base debits. No speculative production fix was made.

### AUTH-01 — no password recovery flow

- **Evidence:** `site/login.html:61-70` exposes login and create-account only. `api/auth-routes.js:58-99`, `server.js:239-242`, and `site/supabase-client.js:379-418` contain no recover/reset route or client method. `POST /api/auth/recover` returns route-not-found. `PRODUCTION_QA_CHECKLIST.md:22-30` itself requires password-reset QA.
- **Impact / likelihood:** forgotten credentials permanently block a common beta user workflow and extension login; likelihood is high.
- **Recommended fix:** rate-limited generic recovery response, trusted redirect, recovery-session callback/set-password flow, anti-enumeration behavior, and web/extension re-login E2E tests.
- **Regression risk:** medium; redirect allowlists and recovery-session handling must not create takeover paths.

### EXT-01 — stale Chrome Web Store artifact can pass validation

- **Evidence:** `CHROME_WEB_STORE_BETA_CHECKLIST.md:21-23` names `dist/rolesift-private-test.zip` as the upload artifact, while `package.json:78` validates only the directory. ZIP `popup.js` and `currentJobScan.js` hashes differ from the built directory/source; ZIP mtime is 2026-05-31 while the directory was rebuilt 2026-07-11; all manifests still report 0.1.15. Directory validation passes.
- **Impact / likelihood:** high probability of uploading obsolete scanner/auth code under the same version, defeating validation and rollback identity.
- **Recommended fix:** package immediately before release, unzip and validate/hash the ZIP, require version/build-ID change, and add an artifact-freshness CI gate.
- **Regression risk:** low.

### EXT-02 — exact-package real Chrome acceptance is incomplete

- **Evidence:** `CHROME_WEB_STORE_BETA_CHECKLIST.md:88-90` says `release blocked`; `:141-169` records that automated installation failed and leaves fresh install, extension callback login, invited/non-invited gates, live job sources, backend scan, failure refund, and ledger reconciliation incomplete.
- **Impact / likelihood:** the public beta’s main surface lacks passing evidence for its real packaged auth/scan/credit path. Likelihood cannot be asserted because the behavior is unproven.
- **Recommended fix:** run and record the complete checklist against the exact final ZIP in real Chrome with disposable accounts and ledger reconciliation.
- **Regression risk:** none; verification only.

### REL-01 — no automated release gate

- **Evidence:** `git ls-files .github` returns no files. Tests and production verifier commands exist in `package.json:20-79`, but no checked-in CI invokes them. The stale ZIP and live DB drift demonstrate the practical consequence.
- **Impact / likelihood:** incompatible app/DB deployments and stale artifacts are not blocked automatically.
- **Recommended fix:** CI on supported Node 22 running `npm test`, builds, package/ZIP freshness validation, migration replay, and a protected deployment gate requiring linked-history/catalog compatibility. Production-mutating steps remain manual approvals.
- **Regression risk:** low if secrets and destructive DB commands stay out of untrusted PR jobs.

### SCAN-01 — post-settlement stale suppression hides a paid result

- **Evidence:** backend settles and stores before returning at `api/analyze-job.js:400-529`. Background then revalidates live tab identity at `src/background/index.js:1700-1716` and can return `staleScanContextResponse` declaring cost 0 (`:1097-1117`). Popup current-job and manual-paste paths discard after response at `src/popup/popup.js:2810-2815` and `:4010-4017`; manual paste is unnecessarily bound to active tab at `:3951-3956`.
- **Impact / likelihood:** during 20–60 second scans, navigation/tab close can leave a saved, charged result hidden behind a zero-cost stale message. Retry may find cache but trust and discoverability suffer.
- **Reproduction:** submit paid scan, change/close the bound tab after backend settlement but before post-response identity check; observe stale UI and no result handoff.
- **Recommended fix:** distinguish pre-submit cancellation from post-settlement saved result; refresh allowance and offer an explicit history/result handoff without rendering Job A into Job B. Decouple immutable manual paste from tab identity after submission.
- **Regression risk:** medium; preserve the invariant that an old job result never renders into a new page context.

### CACHE-01 — malformed current-pipeline cache is treated as valid

- **Evidence:** `findCachedScanCandidate` checks pipeline version at `api/analyze-job.js:3196-3220`; `cachedScanLooksLikeMissingJobDetails` treats any object-valued structured result as usable at `:3251-3284`. `{structuredScanAnalysis:{}, roleSiftMeta:{pipelineVersion:current}}` normalizes to a 50-point `Needs Review` with generic “Analysis completed” rather than invalidating/repairing.
- **Impact / likelihood:** partial/corrupt rows can serve a credible fabricated result for the cache lifetime.
- **Recommended fix:** validate cached schema and semantic/scoring contract before return; store a validation version/hash and reserve repair for invalid rows.
- **Regression risk:** medium; validation evolution must remain version-aware so valid historical results are not needlessly invalidated.

### STRIPE-01 — unresolved authoritative state becomes permanently skipped

- **Evidence:** a subscription retrieval 404 becomes `null` at `api/stripe-webhook.js:397`; unresolved state returns `skipped` at `:160`; `skipped` is persisted terminally at `:321`; replay is treated as duplicate at `:293`.
- **Impact / likelihood:** transient retrieval inconsistency can acknowledge a signed event with HTTP 200 and prevent that event ID from ever syncing entitlement; user access depends on a later event.
- **Reproduction:** make `subscriptions.retrieve` return 404 for a valid `checkout.session.completed`, then succeed on replay; replay exits duplicate.
- **Recommended fix:** separate permanent `ignored` from `retryable_unresolved`; return non-2xx or persist reclaimable failure for unresolved authoritative objects. Add 404-then-success replay test.
- **Regression risk:** low-to-medium; truly unsupported event types must remain terminally ignored.

### AUTH-02 — Supabase auth fetches lacked deadlines

- **Evidence:** never-resolving mocked fetches left `src/lib/supabaseAuth.js` refresh and `api/supabase-auth.js` user verification pending; Vercel max duration is 60 seconds (`vercel.json:2-11`).
- **Impact:** stalled auth can strand extension scan messages, tie up protected endpoints, and amplify provider-outage resource use.
- **Fix applied:** bounded abortable fetches and timeout-safe session handling with focused regression coverage.
- **Regression risk:** timeouts must tolerate real Supabase latency and must not erase refresh state on transient network failure.

### SEC-01 — script-readable refresh token under permissive CSP

- **Evidence:** `site/supabase-client.js:270-301` stores and reads access/refresh tokens in localStorage. `vercel.json:92-101` allows `script-src 'self' 'unsafe-inline'` and `img-src ... https:`. The exposure is reproducible with `localStorage.getItem('rolesift_supabase_session')`; sampled renderers escaped user data and no current injection source was proven.
- **Impact / likelihood:** any future same-origin XSS or compromised served script can take long-lived account credentials and exfiltrate them. Consequence high; present exploit likelihood not proven.
- **Recommended fix:** server-managed Secure HttpOnly SameSite web session/BFF; at minimum external/nonced/hashed scripts, narrowed image destinations, token rotation/lifetime review, CSP reporting.
- **Regression risk:** high for auth architecture; extension trusted-context storage is a separate design.

### OPS-01 / PRIV-01 / OPS-02 — incomplete operational and privacy closure

- **Evidence:** `api/monitoring.js:12-35` logs/persists only; `PRODUCTION_QA_CHECKLIST.md:152-161` and `docs/beta-launch-checklist.md:79-85` leave alerts unchecked. `PRIVACY_MVP.md:83-88` leaves processor/legal, OpenAI retention/training, redaction, and RLS sign-off incomplete. `scan_events`, `operational_error_events`, and `stripe_webhook_events` are append-oriented and have no purge scheduler/path.
- **Impact / likelihood:** incidents may remain unnoticed; retention/processor posture cannot be evidenced; indexed telemetry grows indefinitely.
- **Recommended fix:** configured alert destinations and synthetic probes; per-table retention policy and scheduled service-role cleanup; preserve credit ledger and Stripe idempotency for the required horizon; record processor/training sign-off and update public notice.
- **Regression risk:** medium for cleanup; never purge reconstructive billing records and keep webhook IDs beyond realistic replay/dispute windows.

### A11Y-01 — mobile keyboard focus was invisible

- **Evidence:** focusable mobile links are created at `site/app.js:1097-1104`; `site/site.css:20077-20083` overrode the global focus ring with `outline:none` and `box-shadow:none` at mobile width.
- **Fix applied:** a high-contrast `:focus-visible` outline/inset ring and background was restored; pointer focus is unchanged. `scripts/check-launch-safety.js` now protects the rule.
- **Regression risk:** low.

### ATS-01 — claimed provider coverage is not proven

- **Evidence:** `src/lib/domainPolicy.js:81-93` includes Indeed/Greenhouse/Lever/Workday/Ashby but not SmartRecruiters; `jobs.smartrecruiters.com` resolves to generic. Repository search finds no SmartRecruiters implementation/fixture. Provider-specific current-job logic exists only for LinkedIn (`src/content/currentJobScan.js:1007-1020`); existing production routing fixtures do not cover the named ATS list.
- **Impact:** SmartRecruiters attribution/telemetry is wrong and provider-specific regressions cannot be claimed tested. Generic JSON-LD/DOM may work; extraction failure was not proven.
- **Recommended fix:** add provider mapping and sanitized captured fixtures for every named ATS across dynamic, collapsed, iframe, and stale-page variants.
- **Regression risk:** low.

### DOC-01 / UI-01 — low-severity release polish

- `CHROME_WEB_STORE_BETA_CHECKLIST.md:39-46` says permissions sync signed-in web sessions, while `src/background/index.js:342-348` rejects `SYNC_SITE_AUTH_SESSION`; update disclosure to describe Chrome identity and sanitized profile-context/API access.
- Representative images omit `width`/`height` (`site/index.html:20`, `site/index.html:298`, `src/popup/popup.html:13`), allowing avoidable layout shift. `site/site.css:14289`, `14597`, `14672`, and later rules use `transition: all`; specify the actual composited properties.

## Proven call chains and invariants

### Scan and credits

Client scan → server bearer validation → account entitlement → stale reservation recovery → work reservation/idempotency → per-user advisory lock → credit/private-beta reservation → OpenAI structured analysis → semantic grounding → deterministic score → atomic result insert + completion event → response. Failure before useful result routes to idempotent refund.

Local migration replay proves the intended final functions serialize per user, enforce one terminal event, atomically link result/reservation, and protect service-role RPCs. This intended invariant is **not yet live in production** (DB-01).

### Stripe

Authenticated checkout → server-owned plan/price/customer → Stripe idempotency → signed webhook → durable event claim → current authoritative Stripe customer/subscription read → deterministic subscription selection → service-role subscription/profile update.

Signature verification, live/test isolation, server-owned price mapping, duplicate claim, out-of-order current-state refresh, and paid access derivation passed tests. Retry classification remains defective (STRIPE-01).

### Auth and security

Protected routes revalidate bearer token server-side and derive user ID there. Extension auth codes are AES-GCM protected, state/audience-bound, two-minute TTL, and production shared replay-store fail-closed. Extension messages are sender-scoped; arbitrary extension origins are rejected in production CORS. Static path traversal/dotfiles are blocked. No tracked secret or user-controlled SSRF target was found. Password recovery, auth timeout, and web-session hardening findings are described above.

## Verification executed

Passed:

- `npm test`
- `npm run smoke` — 63/63
- `npm run build:vercel`
- `npm run build:extension:private`
- `npm run validate:extension`
- `npm run test:stripe-webhook` — 14/14
- `npm run test:scan-credit-costs`
- `npm run env:audit` — 21 pass, 2 warnings, 0 fail
- `npm audit --omit=dev --audit-level=low` — 0 vulnerabilities
- disposable PostgreSQL acceptance suite: 47 migrations, real settlement concurrency, beta-credit compatibility, two-user RLS negatives
- `npm run verify:supabase:expected-red`
- repair-plan, mapped-history, and production-runbook consistency checks
- desktop/mobile localhost browser load of home, pricing, login, and protected setup redirect; no console exceptions observed on the completed checks

Expected release-blocker failures:

- `npm run verify:supabase` — 243 passed / 46 failed against linked production
- `npm run verify:supabase:push-ready`
- `npm run verify:supabase:push-dry-run`
- linked migration history shows 13 local-only versions

Browser QA stopped when the automation tool reached its usage limit. The completed page checks are evidence; scroll-trigger behavior that could not be rechecked is explicitly not reported as a defect.

## Release decision

Do not open public beta until, at minimum:

1. DB-01 repair sequence completes and the full production verifier/postcheck is green.
2. CREDIT-01 receives an explicit grant-allocation/expiry policy, data migration, and week-boundary tests.
3. AUTH-01 password recovery ships and passes E2E.
4. EXT-01/EXT-02 final ZIP freshness and real Chrome auth/scan/refund/ledger acceptance pass on the exact artifact.
5. REL-01 blocks incompatible deployments and stale packages automatically.
6. Remaining P2 issues are fixed or formally risk-accepted with owners, dates, and monitored rollback/runbooks.
