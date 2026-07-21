# RoleSift public-launch release-readiness audit

> Superseded for final status by `docs/release-remediation-report-2026-07-20.md`. This document preserves the earlier audit boundary and findings before the remediation pass.

Date: 20 July 2026  
Verdict: **NO-GO**  
Confidence: **96/100**

## 1. Executive verdict

RoleSift is not ready for a monitored public launch today. The current source candidate is materially stronger than the live system and its broad automated verification is green, but the principal public journey still fails before a user can reach the audited scanner:

1. The Chrome Web Store item linked by the production website still serves RoleSift `0.1.4`, while the audited candidate is `0.1.38`.
2. Production account creation remains invite-only and production reports paid checkout disabled.
3. The fixes made in this audit are not deployed. The linked production database lacks both new migrations, and production static pages still omit the candidate security headers.
4. There is no independent Stripe-to-database subscription reconciliation command or approved downgrade/refund policy.
5. The exact Store-delivered `0.1.38` package has not completed a headed, authenticated, multi-provider Quick/Full/Deep acceptance pass.

Those are P1 release blockers. Under the requested launch rule, a principal-journey failure or credible incorrect-entitlement risk requires **NO-GO**, regardless of the passing source suite.

The high confidence reflects direct evidence: production asset hashes, read-only Supabase probes, the Store update service and downloaded CRX, headed browser checks, 64 HTTP smoke cases, all source tests, and a clean 51-migration disposable PostgreSQL replay. Confidence is not 100 because no authorized current-candidate production account, Stripe test customer, Chrome Web Store dashboard, or production Vercel dashboard/log session was available.

## 2. Exact commit and environments assessed

| Area | Exact boundary assessed |
|---|---|
| Repository | `main`, HEAD `2000771633604618021a3fac55c4e5fb07168cb6` (`scanner debug page removed`) plus the uncommitted audit fixes listed below |
| Pre-existing work preserved | `scripts/check-site-auth-flow.js`, `site/app.js`, `site/site.css`, and `dogfood-output/nav-overlap-fix/` were already dirty before this audit; the audit built around them and did not discard them |
| Local runtime | macOS; Node `v24.15.0`; npm `11.12.1`; package engine declares Node `22.x` |
| Candidate web build | `npm run build:vercel` passed from the final working tree |
| Candidate extension | RoleSift `0.1.38`; build `release-20260720T190443`; production ID `bcfdfkgonaljdogklcbopkpfflbicdol`; ZIP SHA-256 `1d84dd3bb1ae96e36da6d064912fbd2b206fb6718a25a139bb7ce56ff46bb7e8`; size 7.0 MB |
| Production web | `https://rolesift.com`; `/src/popup/popup.html` SHA-1 `3725b4c6df21763612b68a9a28384387cb47365f`, equal to HEAD, proving the inspected live static release is the committed HEAD rather than the uncommitted candidate |
| Production Supabase | `yukuwenauwvijvzvxcsd.supabase.co`; remote migration history ends at `20260715170000`; `20260720193000` and `20260720200000` are pending |
| Production billing | Public config reports `paidCheckoutEnabled: false`; local environment contains Stripe test-mode credentials; no real checkout or charge was attempted |
| Chrome Web Store | Website item ID `bcfdfkgonaljdogklcbopkpfflbicdol`; Google update service returned `BCFDFKGONALJDOGKLCBOPKPFFLBICDOL_0_1_4_0.crx`, 2,727,666 bytes, SHA-256 `3fae83a5372feccc52383523f56a9e91a638408385d2ed770f8b08f5215a54d6` |
| Vercel tooling | Local `.vercel/project.json` points to `rolesift-acceptance`, not the production project; production was assessed by direct HTTP/browser evidence, not by modifying or inspecting the production dashboard |

## 3. Tests and journeys actually executed

| Evidence | Result |
|---|---|
| `npm test` | PASS. Includes syntax checks and launch safety; job metadata/domain/permission flows; universal, long-page and LinkedIn extraction; payload validation; cache repair/isolation; navigation races; prompt budgets/timeouts; structured schema, grounding, scoring and calibration; credit costs; profile extraction; auth timeouts; invite codes; history, RoleTracker and RolePath; extension message boundaries. |
| HTTP smoke | PASS, 64/64. Covered arbitrary extension-origin rejection, protected static paths, logged-out APIs, expired access, malformed/incomplete scans, zero/insufficient credits, duplicate and lost responses, cache behavior, atomic settlement, AI failure refunds, invite reservations, auth-code replay, rate limiting, checkout/portal safety and Stripe mode/price validation. |
| Stripe webhook suite | PASS, 17/17. Covered signature rejection, test/live separation, duplicate IDs, logical replay, unfinished processing lease, out-of-order events, failed/succeeded invoices, cancellation, duplicate subscriptions and unavailable idempotency storage. |
| Disposable PostgreSQL | PASS. Clean replay of all 51 migrations; RPC caller checks; settlement and concurrency; beta-credit compatibility; beta-to-paid entitlement isolation; refund and overspend behavior; two-user RLS denials; service-only account deletion. |
| Supabase production verifier | Expected candidate/live diff: 57 PASS, 2 WARN, 2 FAIL. The only failures are missing `get_scan_credit_balance_scoped` and `get_scan_credit_deep_usage`, both supplied by pending migration `20260720193000`. Direct catalog SQL could not run because the configured direct database hostname did not resolve; REST and linked migration checks did run. |
| Dependency and environment audit | `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities. Environment audit: 21 PASS, 2 WARN, 0 FAIL; warnings are the server-only direct DB URL and ignored legacy Stripe price variable names. No obvious hardcoded secret or frontend secret reference was found. |
| Web/extension builds | `npm run build:vercel`, `npm run package:extension:release`, and `npm run validate:extension:release`: PASS. Release diagnostics are disabled; only RoleSift permanent hosts remain; arbitrary HTTP/HTTPS access is optional and user-triggered. |
| Realistic extractor browser fixtures | PASS, 25/25. Separate production extractor router: 18/18. The adversarial generic page now yields `Leeds, hybrid`; benefits prose and script-like text yield `Unknown location`. |
| Headed browser, production | Desktop and 390×844 landing pages rendered; pricing and invite-only account page inspected; logged-out dashboard redirected to login; no console/runtime errors on inspected pages; basic landmark, alt text and accessible-name checks passed on pricing. |
| Headed browser, final local candidate | Landing rendered without missing alt text or unnamed buttons; logged-out Settings redirected to login; updated privacy notice rendered; unauthenticated account deletion and account update both returned 401. |
| Production security/API probes | Protected APIs returned 401; untrusted Origin received no allowed CORS origin; `/site/dev-dashboard.html` returned 404. Production static pages expose HSTS but not candidate CSP, frame, nosniff, referrer or permissions headers. |
| Production health | `healthy` at `2026-07-20T19:07:14.018Z`: 0 scan events, 1 warning operational event, 33 credit events and 15 results in the configured windows; no model failures, stale reservations, completion/result mismatch or credit operational error. The warning was this audit's unauthenticated `/api/analyze-job` probe. |

Not executed directly: self-service signup without an invite; authenticated onboarding on the final candidate; a Store-installed `0.1.38` extension; live LinkedIn, Indeed, Workday, Greenhouse, Lever and embedded/custom scans on the exact current package; two real production users; cross-device session persistence; test-mode Stripe checkout/portal/refund/account deletion against the production deployment; destructive production cleanup. These require authorized credentials, publication, deployment, or explicit destructive-test approval.

## 4. Changes made and findings closed

| ID | Severity | Impact and reproduction evidence | Root cause | Fix | Verification after fix |
|---|---|---|---|---|---|
| F-01 | P1 | The public release manifest key resolved to private-test ID `acbe…`, not the Store item `bcf…`; exact Store authentication could diverge. | Release and private-test manifests reused one public key. | Recovered the public Store key from the signed public CRX, updated `manifest.release.json`, validator and acceptance tooling, and added ID regression assertions. Chrome recommends that the unpacked manifest key derive the same ID as the Store item: [official manifest-key guidance](https://developer.chrome.com/docs/extensions/reference/manifest/key). | Packaged `0.1.38` now derives `bcfdfkgonaljdogklcbopkpfflbicdol`; message-boundary and release validation pass. Live publication remains R-01. |
| F-02 | P1 | Generic extraction returned benefits prose or injected markup as job location, contaminating cache identity and grounded output. | A broad location regex matched the word “hybrid” anywhere in fallback text. | Added bounded `Company - Location` header recovery and line-shape/markup/prose rejection. | Safe-current-job, 18 router fixtures, 25 browser fixtures, payload validation, grounding, cache isolation and popup race suites pass. |
| F-03 | P1 | Five 10-credit beta scans followed by Starter purchase left paid usage at 50/30, so a newly paying user received zero paid allowance. | Credit usage was scoped only by time window, not entitlement source/epoch. | Migration `20260720193000_isolate_scan_credit_entitlements.sql` adds `free`, `invite`, `beta_pro` and `paid` scopes plus scoped balance/deep-use RPCs; server callers use them. | 51-migration replay, beta-to-paid regression, refunds and concurrent overspend checks pass. |
| F-04 | P1 | A replay received during an unfinished Stripe webhook lease returned HTTP 200, allowing Stripe to treat incomplete work as delivered. | Duplicate handling did not distinguish terminal rows from active processing rows; upstream calls were unbounded. | Active processing replays now return 503 + `Retry-After`; Stripe and Supabase operations have bounded timeouts/retries. | Webhook suite 17/17 and smoke pass. |
| F-05 | P1 | Cancellation/recovery documentation told users to use Settings, but no visible billing portal control existed. | JavaScript listener existed without matching DOM element. | Added visible Manage billing and View plans controls using the authenticated stored-customer portal route. | Site-auth regression and smoke portal cases pass. |
| F-06 | P1 | Production static pages lacked CSP, frame protection, nosniff, referrer and permissions headers, increasing token-bearing page exposure. | `vercel.json` declared `headers`, but the legacy explicit `routes` path did not apply them to live static responses. | Added a continuing wildcard route with the security header set. Vercel documents response headers in project configuration and route rules: [official `vercel.json` reference](https://vercel.com/docs/project-configuration/vercel-json). | New launch-safety regression and build pass; local server emits its equivalent headers. Production remains unchanged until deploy (R-02). |
| F-07 | P1 | Authenticated users could write several product/telemetry tables directly through Supabase, bypassing API validation and rate limits. | RLS ownership was treated as a complete write boundary and broad authenticated grants remained. | Brokered profile/CV/job/usage/consent/feedback writes through authenticated service handlers; revoked direct authenticated INSERT/UPDATE; verified scan ownership before feedback insert. | Security/data checks and disposable two-user RLS negative tests pass. |
| F-08 | P1 | Settings displayed a “Delete my account” card with no working handler or deletion route. | Only narrower privacy deletions were implemented. | Added password + exact `DELETE` confirmation, rate-limited API, Stripe metadata/customer closure, and service-only transactional RoleSift/Auth deletion RPC; updated privacy/support copy. | Auth/security tests, smoke auth boundary, 51-migration deletion semantics and headed privacy check pass. |
| F-09 | P1 | The current-password field was ignored during email/password changes. A stolen session could change credentials without reauthentication. | Frontend called Supabase user update directly and omitted current-password verification. | Added authenticated server broker and password grant verification; client now requires and sends current password; successful sensitive updates clear password inputs. | Site-auth, auth-timeout and security/data regressions pass. |
| F-10 | P1 | Data export omitted feedback, early-access, application playbook and service-held operational/billing records associated with the user. | Export was limited to ten user-RLS-visible tables. | Server-authenticated export now includes all identified associated tables and truthful notes. | Security/data export assertions, syntax and smoke pass. |
| F-11 | P2 | Public ZIP was 13 MB and carried two unused 4 MB editable artwork files. | Recursive release copy included source artwork never referenced at runtime. | Excluded full-resolution artwork and made its absence a release-validator invariant. | ZIP is 7.0 MB; validation passes; referenced runtime assets remain. |
| F-12 | P3 | Landing metadata said “an Job-fit scanner.” | Copy typo. | Changed to “a job-fit scanner.” | Final static build passes. |

No P0 was found.

## 5. Remaining findings

### P1 — release blockers

| ID | Impact and reproduction evidence | Root cause | Required fix | Verification required |
|---|---|---|---|---|
| R-01 Store serves obsolete build | Every production CTA points to item `bcf…`; Google's update endpoint serves `0.1.4`, whose manifest has broad permanent job-board access, no optional scan-anywhere model and no side panel. New public users therefore do not receive the audited scanner. | Current candidate was never published to the existing item; prior acceptance used private-test ID `acbe…`. | Upload the exact SHA-256-identified `0.1.38` ZIP to item `bcf…`, update disclosures/screenshots/privacy, pass review and publish/stage it. | Re-fetch Store CRX and prove `0.1.38`; fresh headed install from Store; confirm ID/version/permissions/build marker; execute full auth/provider/tier matrix. |
| R-02 Candidate fixes are not live | Live assets match HEAD, both new migrations are pending, candidate RPC verification fails 2 checks, and live static pages still expose only HSTS. Fixed security, deletion, credit and webhook behavior is therefore absent from production. | Deployment and production migration changes were outside authorization. | Use the staged deployment plan below; apply migrations and code in a maintenance window; do not enable acquisition before postchecks. | Production build hash, migration list, 59/59 REST verifier, RLS probes, header curls, smoke, health and runtime logs. |
| R-03 Public acquisition is blocked | Account creation explicitly requires an access code; public config says checkout is disabled. A normal visitor cannot complete landing → signup → onboarding. | Product remains configured as a controlled private beta while marketing/pricing surfaces look launch-oriented. | Choose and implement one truthful public path: self-service free signup/waitlist, and—if paid launch is intended—validated live checkout. Do not merely remove the access-code check without abuse/capacity review. | Fresh uninvited account from landing through verified email/onboarding/first scan; or explicit waitlist journey with all CTAs/copy aligned. |
| R-04 No independent Stripe reconciliation | A missed webhook can leave database entitlement stale indefinitely; webhook processing is robust, but there is no authorized scheduled/manual source-of-truth reconciliation command. | Downgrade, multiple-customer, missing-metadata and refund/cancellation policies are undefined. | Approve policy; implement service-only dry-run/apply reconciliation with audit log, bounded Stripe reads and idempotent repairs; define operator/schedule. | Test active, trialing, past_due, unpaid, canceled, duplicate-customer/subscription, missing metadata and out-of-order cases against Stripe test mode. |
| R-05 Exact current-package acceptance incomplete | Automated fixtures are strong, but `0.1.38` has not been Store-installed and authenticated across all supported sources, three tiers, permission denial/revoke, navigation races, cache, cross-device and two-user isolation. | Publication and disposable production credentials were unavailable; previous exact-package evidence is for `0.1.37`/private-test identity. | Run the manual matrix below on the exact Store candidate with authorized disposable users and clean it up. | Signed evidence tying every result to user, tab/frame, URL, provider ID, content hash, tier and charge; reciprocal two-user denials. |

### P2 — important follow-ups with workarounds

| ID | Impact / evidence | Required treatment and workaround |
|---|---|---|
| R-06 Support channel readiness | Public privacy/support pages use a personal Gmail address and `site/contact.html` contains a TODO to replace it before public launch. Monitoring/ownership of that mailbox was not verified. | Provision and test a monitored RoleSift-domain support/privacy/security inbox, or formally approve the existing mailbox with named primary/backup, SLA and access controls before launch. |
| R-07 Sign-out/user switch after backend submission | If the user signs out or switches accounts after a scan is submitted, settlement may correctly charge the original account while the UI discards the response and can show misleading zero-cost failure copy. | Add a charged-settlement UI regression and retain privacy-safe original-user/request settlement status without showing result data to a new user. Current workaround: refresh account/history after re-login before retrying. |
| R-08 Account deletion spans Stripe and Supabase | Stripe customer deletion happens before the transactional database/Auth deletion. If Stripe succeeds and the database step fails, the account is preserved but billing state has already changed. | Add an audited deletion state machine/recovery job. Current safe behavior preserves the account and tells the user to retry/contact support; validate the partial-failure path before paid launch. |
| R-09 Payment failure/refund UX and policy | `past_due` can render as raw `Past_due`, plan display may read Free, and refunds are reviewed case by case without automated entitlement reconciliation. | Add explicit “payment needs attention” copy/Manage billing CTA, define refund effects on entitlement/credits, and test invoice recovery. The new Settings portal is the interim recovery route. |
| R-10 Monitoring cadence and dashboard access | Privacy-safe telemetry and Slack alert code exist; a 18 July test/ACK is documented, and this run's health is green. There is no five-minute Vercel Hobby cron and this audit could not inspect current production Vercel logs/drains or re-send Slack. | Assign named on-call owners and use the manual first-24-hour cadence below or an external scheduler. Re-test delivery/ACK immediately before launch. |
| R-11 Performance/environment parity | Live `site/app.js` is ~459 KB and `src/popup/popup.js` ~320 KB unminified; local verification used Node 24 while package engines specify Node 22. Response timings were acceptable in one UK probe, but cold/runtime parity is unproven. | Test production build on Node 22, record cold-function and model latency percentiles, then bundle/split/minify large browser scripts if needed. |
| R-12 CSP remains transitional | Candidate CSP adds meaningful protection but permits `'unsafe-inline'` for scripts/styles because current pages use inline markup/styles. | Move inline scripts/styles to hashed/nonced or external assets, then remove `'unsafe-inline'`. Until then retain the other CSP directives, escaping tests and frame protections. |

### P3 — cleanup

- Remove ignored `STRIPE_PRO_PRICE_ID` and `STRIPE_SPRINT_PRICE_ID` after confirming no external operator still depends on them.
- Update older private-beta/store checklists that still refer to obsolete package versions or private-test identity; preserve historical acceptance documents as history, not current proof.
- Upgrade Supabase CLI from 2.98.2 after validating behavior in a disposable environment.

## 6. Manual checks required before any public traffic

1. **Freeze and identify artifacts.** Commit the candidate; record commit, Vercel deployment ID, two migration hashes, ZIP SHA-256 and Store item ID. Build using Node 22 and confirm the ZIP hash from a clean checkout.
2. **Stage database/code safely.** Put scanning/account mutations into a maintenance window. Apply `20260720193000` first, deploy the candidate, verify credit calls and server-brokered writes, then apply `20260720200000` to revoke direct writes. If the tooling can only push both migrations together, keep maintenance active from migration start through code deployment and postchecks.
3. **Production postchecks.** Run `supabase migration list --linked`, `npm run verify:supabase`, production smoke, header curls and scanner health. Confirm all candidate RPCs exist and direct authenticated writes are denied.
4. **Stripe test-mode acceptance.** With a disposable user/customer, execute Starter/Plus/Pro checkout, duplicate checkout, portal, renewal, failed payment, recovery, cancellation, refund policy, duplicate/out-of-order webhooks and missed-webhook reconciliation. Confirm no real charge and clean up only with explicit authorization.
5. **Resolve acquisition mode.** For public launch, prove an uninvited user can reach the intended free/waitlist path. Enable paid checkout only after live Stripe key/price/portal/webhook configuration and reconciliation pass a separate approval gate.
6. **Publish the exact extension.** Upload the audited ZIP to item `bcf…`; verify listing privacy/data-use/single-purpose/permissions and screenshots; wait for review; retrieve the Store CRX and compare version/content.
7. **Run exact Store-package E2E.** Use two authorized disposable users. Test signup/email verification/onboarding, extension auth/session refresh/logout, Quick/Full/Deep on LinkedIn, Indeed, Workday, Greenhouse, Lever and embedded/custom ATS, manual paste, permission deny/grant/revoke, restricted/partial pages, missing text, navigation during scan, retry/cache, reopen/cross-device and network failure.
8. **Prove identity/isolation.** For each scan record user, tab/frame, canonical URL/provider ID, content hash, result ID and charge. Attempt User A access to User B results, profile, applications, credits, subscription and export in both directions.
9. **Privacy/account deletion.** Export the disposable user's data, delete scan/profile subsets, then exercise full deletion with a Stripe test customer. Verify Auth removal, associated database rows, Stripe cancellation/retention copy, stale session rejection and partial-failure recovery.
10. **Operations/support.** Verify the monitored support inbox, named primary/backup, Slack alert delivery and human ACK; inspect Vercel runtime errors/log drain and Supabase health immediately before opening traffic.

## 7. Production differences not verified or not changed

- No production deployment, migration, environment variable, billing flag, Stripe object, Store submission, email, Slack message or destructive production row was changed.
- Local Vercel linkage is the acceptance project; the exact current production deployment ID, runtime version, env scopes, log drains, domain alias ownership and rollback alias were not available from the dashboard.
- Direct production Postgres catalog SQL was blocked by DNS resolution of the configured direct host. Linked migration history and service-role REST checks were available.
- OpenAI production model names, live latency/cost distributions, provider retention settings and opt-in state were not printed or changed. Source uses server-side Responses calls, strict JSON Schema, bounded tokens/timeouts and explicit untrusted-content instructions, consistent with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [OpenAI safety guidance](https://developers.openai.com/api/docs/guides/safety-best-practices); a current real-model tier matrix remains required.
- Chrome Web Store dashboard status, review warnings, disclosure answers, screenshots and staged rollout controls were not accessible; only public Store/update artifacts were inspected.

## 8. Deployment, rollback and first-24-hours monitoring plan

### Staged deployment

1. Record current production deployment/alias and take database/config snapshots.
2. Enable a maintenance/access gate for scans and account mutations.
3. Apply credit-scope migration `20260720193000`; run credit RPC probes.
4. Deploy the candidate web/API; run unauthenticated smoke, an authorized disposable scan and brokered-write checks.
5. Apply write-boundary/account-deletion migration `20260720200000`; run two-user/RPC postchecks.
6. Verify headers, logs, health, billing disabled state and support/alert routing.
7. Publish/stage the Store package only after web/database checks pass; expand Store rollout after the exact-package matrix remains healthy.

### Rollback

- Before step 5, the old production deployment can be re-aliased after health checks because the credit-scope migration is designed to remain backward compatible.
- After step 5, do **not** blindly roll back to the current live HEAD: it expects direct authenticated database writes that migration `20260720200000` revokes. Prefer a forward fix retaining the trusted brokers. If an old-code rollback is unavoidable, require explicit security approval for a reviewed forward compensating migration that temporarily restores only the exact old column privileges, and reapply the broker boundary after recovery.
- Database migrations are forward-only; do not delete migration history or manually down-migrate production.
- Chrome Web Store cannot practically downgrade a published version. Prepare a higher-version rollback package containing the last accepted safe code and retain its exact source/hash. The currently published `0.1.4` is not an acceptable rollback target.
- Immediate rollback/maintenance triggers: cross-user visibility, wrong job/result identity, incorrect/non-refundable charge, completed scan without result, stale reservation, auth/session leak, data loss, webhook divergence, or material error spike.

### First 24 hours

- First hour: run scanner health and inspect Vercel/Supabase/Stripe operational state every 5 minutes.
- Hours 2–6: every 15 minutes; hours 6–24: hourly. Use an external scheduler or named human operator because five-minute Vercel Hobby cron is unavailable.
- Watch provider pre-backend/backend failures, OpenAI failures/timeouts/schema rejection, p50/p95 latency and tokens, stale reservations, completed-without-result, credit refunds/failures, duplicate charges, webhook `processing`/`failed`, Stripe-vs-database divergence, auth 401/403/429/503 spikes, account deletion failures and support volume.
- Route alerts to `#rolesift-prod-alerts`; require named primary/backup and ACK within five minutes. Record every launch anomaly and user impact.
- Pause acquisition and Store rollout on any P0/P1 trigger. Preserve logs/IDs, disable scans if charging or identity is uncertain, and execute the rollback rule above.

## 9. Concise launch checklist

- [x] Final source tests, smoke, build and package validation pass.
- [x] 51-migration disposable replay, concurrency and two-user RLS pass.
- [x] Candidate P1 fixes and regressions are present.
- [ ] Candidate committed and reproduced with Node 22.
- [ ] Both migrations applied and production verifier fully green.
- [ ] Candidate deployed; security headers and runtime logs verified.
- [ ] Public signup/waitlist path is truthful and complete.
- [ ] Stripe policy, reconciliation and test-mode lifecycle pass.
- [ ] Store item serves exact audited `0.1.38`+ package under `bcf…`.
- [ ] Exact Store-package provider/tier/two-user E2E passes.
- [ ] Export and full account deletion pass with disposable Stripe customer.
- [ ] Monitored support channel and alert ACK verified.
- [ ] Rollback artifact/operator and first-24-hour rota confirmed.

## 10. Product ratings

| Dimension | Rating | Basis |
|---|---:|---|
| Reliability | 7.5/10 | Strong idempotency, refunds, timeout, cache and concurrency coverage; live Store/version and deployment gaps dominate. |
| Security | 8.0/10 candidate; 6.5/10 live | Candidate brokers writes, reauthenticates sensitive changes, adds deletion and headers; live lacks those changes and CSP remains transitional. |
| UX | 7.0/10 | Public pages are visually polished and responsive; invite/checkout, obsolete Store install, raw payment states and support readiness create major dead ends. |
| Result value | 7.8/10 | Strong structured schema, deterministic scoring, grounding, adversarial and tier-differentiation tests; exact current real-provider/model acceptance is missing. |
| Overall public-launch readiness | 5.0/10 | The code candidate is promising, but public acquisition, distribution, deployment and billing reconciliation gates are open. |

## 11. Evidence artifacts

- Browser report: `dogfood-output/release-readiness-2026-07-20/report.md`
- Browser screenshots: `dogfood-output/release-readiness-2026-07-20/screenshots/`
- New migrations: `supabase/migrations/20260720193000_isolate_scan_credit_entitlements.sql`, `supabase/migrations/20260720200000_broker_user_writes_and_delete_account.sql`
- Security/data regression: `scripts/check-security-data-controls.js`
- Release validator and package builder: `scripts/validate-extension-package.js`, `scripts/build-extension-release.js`
