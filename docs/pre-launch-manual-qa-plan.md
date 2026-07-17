# RoleSift Pre-Launch Manual QA Plan

_Canonical launch runbook. Last updated: 2026-07-14._

Use this plan for the final release-candidate pass before a private beta expansion, public launch, paid launch, or Chrome Web Store submission. Do not mark the release ready from automated tests alone.

## 1. Objectives

This run must prove that:

- users can install, authenticate, complete profile setup, scan, review history, and manage account data;
- scan results stay bound to the submitted job and authenticated user;
- a settled scan is never presented as an uncharged failure after navigation, popup closure, or tab closure;
- Job A is never rendered as Job B's current result;
- saved-result handoffs open the exact private history item;
- manual-paste scans remain bound to the submitted paste, not later tab identity;
- credits, retries, cache hits, overlapping scans, payments, and access limits remain server-controlled;
- extension, website, API, privacy, security, accessibility, monitoring, and rollback behavior are launch-safe.

## 2. Release Decision and Stop Conditions

### Required launch result

- All required cases pass on the release candidate; every conditional case is passed or formally marked not applicable.
- No open Severity 0 or Severity 1 defects remain.
- Severity 2 defects have an owner, documented workaround, and explicit launch approval.
- All conditional paid-launch cases pass before enabling paid checkout.
- Every skipped or not-applicable case has a written reason and approver.

### Stop immediately if

- one user's data, result, credits, profile, application, or subscription is visible to another user;
- a successful scan is charged but shown as an uncharged failure;
- Job A's result appears as Job B's current result;
- the same settled scan is charged twice after retry;
- credits go negative or a client-side value bypasses access checks;
- raw CV text, full job text, tokens, service keys, prompts, or model output appear in logs or analytics;
- checkout grants access without trusted webhook/server confirmation;
- the release package contains secrets, environment files, unrelated test data, or undeclared permissions.

Pause the release, preserve privacy-safe evidence, and follow the rollback section if any stop condition occurs.

## 3. Test Run Record

Complete this before starting.

| Field | Value |
| --- | --- |
| Release candidate version/build ID | |
| Git commit | |
| Extension package path/version | |
| Website/API environment and URL | |
| Supabase project/environment | |
| Stripe mode and account | Disabled / Test / Live |
| OpenAI model configuration | |
| Chrome version and OS | |
| Desktop viewport(s) | |
| Mobile/tablet viewport(s) | |
| Lead tester | |
| Security/data-isolation tester | |
| Billing tester, if applicable | |
| Start/end time | |
| Test evidence folder or ticket | |

## 4. Required Test Accounts and Data

Use disposable test users and non-sensitive fixtures. Never use a real unredacted CV or record full live job descriptions in QA evidence.

Prepare:

- User A: newly invited/unverified account.
- User B: established account for cross-user isolation checks.
- Free account with enough credits for one Quick Check.
- Zero-credit account.
- Starter, Plus, and Pro accounts if those plans are launching.
- Beta Pro Trial account near expiry if beta access is launching.
- Account with a complete structured profile.
- Account with an incomplete profile.
- Stripe test customer and test cards if paid checkout is launching.
- Three synthetic job fixtures: strong fit, needs review, and poor fit.
- Invalid fixtures: empty, short, unrelated, oversized, listing-page, company-promo, prompt-injection, and HTML/script-like text.
- Two clearly distinct jobs, Job A and Job B, with unmistakable titles and responsibilities for identity/race tests.

Record only fixture names, IDs, hashes, high-level traits, and expected outcomes. Do not paste full job or CV text into issue trackers, screenshots, or logs.

## 5. Environment and Browser Matrix

Run the complete P0/P1 pass in production or a production-equivalent environment. Run destructive, concurrency, payment, and forced-failure cases in staging/test unless specifically approved for production.

| Surface | Required coverage |
| --- | --- |
| Browser/OS | Current stable Chrome on macOS and Windows; add ChromeOS/Linux smoke coverage if advertised or materially used by the launch cohort |
| Chrome extension | Fresh unpacked/package install and upgrade from previous release |
| Compact popup | Logged out, ready, scanning, result, handoff, no credits, error |
| Popup/side-panel expanded surface | Open, resize/expand, minimise, close, result, handoff |
| Approved-source overlay | Current-job result, failure, saved-result handoff |
| Restricted/unknown job site | Private current-job scan and manual-paste fallback |
| Website | Desktop Chrome, 390px mobile emulation, ~768px tablet, ~1440px desktop |
| API/backend | Normal, slow, offline/unavailable, rate-limited, expired auth |
| Database | User A/User B ownership, scan settlement, credit ledger, history |
| Billing | Checkout/webhook/portal in Stripe test mode when paid launch is in scope |

## 6. Evidence and Defect Instructions

For every failed case, record:

- case ID, environment, release version, tester, and timestamp;
- exact user action sequence;
- expected and actual result;
- privacy-safe request/correlation ID, `scan_result_id`, and credit balance before/after where relevant;
- screenshot or short recording with tokens, emails, full CV text, and full job text hidden;
- sanitized console/network/backend evidence;
- reproducibility and severity;
- whether the release is blocked.

Severity:

- **S0/P0:** security, privacy, billing, data loss, cross-user exposure, or systemic business-critical failure.
- **S1/P1:** core launch journey blocked or incorrect charge/result identity.
- **S2/P2:** important defect with a safe workaround.
- **S3/P3:** visual polish or low-impact issue.

## 7. Automated Entry Gate

Run these before manual QA. Stop if a required command fails.

| ID | Action | Expected result | Result/evidence |
| --- | --- | --- | --- |
| GATE-01 | Run `npm run check`. | Syntax/style check passes. | |
| GATE-02 | Run `npm test`. | Full automated regression suite passes. | |
| GATE-03 | Run `npm run smoke` against the intended environment. | API smoke checks pass. | |
| GATE-04 | Run `npm run build`. | Website build succeeds. | |
| GATE-05 | Run `npm run build:extension:private`. | Release extension folder is created. | |
| GATE-06 | Run `npm run validate:extension`. | Manifest and packaged references validate. | |
| GATE-07 | Run `npm run package:extension:private`. | ZIP contains `manifest.json` at its root. | |
| GATE-08 | Run `npm run env:audit`. | No unexplained launch-blocking warning appears. | |
| GATE-09 | Run the approved Supabase verification and two-user RLS checks. | Target schema/history and ownership checks pass. | |
| GATE-10 | Confirm release version matches package, manifest, build marker, and intended store submission. | Versions agree. | |

## 8. Package, Install, Upgrade, and Permissions

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| EXT-01 | Inspect the unpacked folder and ZIP. | No `.env`, source maps, secrets, raw fixtures, `.DS_Store`, `node_modules`, or unrelated files. | |
| EXT-02 | Review `manifest.json` permissions and host matches. | Every permission is documented and limited; restricted third-party boards are not continuously scraped. | |
| EXT-03 | Load the release folder in a fresh Chrome profile. | No manifest, service-worker, missing-file, or CSP errors. | |
| EXT-04 | Install/upgrade over the previous released build. | Settings/session migrate safely; no stale personalised result appears. | |
| EXT-05 | Restart Chrome and reload the extension service worker. | Auth/account state recovers; no global-memory dependency breaks the flow. | |
| EXT-06 | Open popup, options, and expanded/side-panel surface. | All assets/icons render and no `ERR_FILE_NOT_FOUND` occurs. | |
| EXT-07 | Inspect 16/32/48/128px icons and compact popup at default zoom. | Branding is readable and controls fit without clipping. | |
| EXT-08 | Attempt scanning on an unsupported/internal/browser-store page. | Clear unsupported/manual guidance appears; no privileged page access is attempted. | |
| EXT-09 | Deny an optional site permission, then retry using manual paste. | Denial is recoverable; scan remains user-initiated. | |
| EXT-10 | Grant optional site permission, scan once, then revoke it in Chrome settings. | Scan works only after consent; revocation is respected. | |

## 9. Website, Navigation, Responsive Layout, and Trust Copy

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| WEB-01 | Open homepage and key marketing pages on desktop. | No console errors, broken assets, stale RoleCheck branding, or unsupported guarantees. | |
| WEB-02 | Exercise main/footer links: Features, Scan types, Pricing, Login, Add to Chrome, Privacy, Terms, Security, Support, Refund/Cancellation. | All links reach the intended production pages. | |
| WEB-03 | Check 390px, ~768px, and ~1440px layouts. | No horizontal overflow, inaccessible controls, covered anchors, or unreadable text. | |
| WEB-04 | Test keyboard-only navigation and visible focus. | Logical focus order; all links, menus, forms, dialogs, and buttons work. | |
| WEB-05 | Test 200% zoom and browser text enlargement. | Core journeys remain usable without content loss. | |
| WEB-06 | Check non-Chrome/mobile install messaging. | Copy does not claim unsupported browser/mobile support. | |
| WEB-07 | Confirm scan costs and plan names across website and extension. | Quick Check 2, Profile Match 5, Application Strategy 10; labels are consistent. | |
| WEB-08 | Confirm decision-support and privacy copy. | No interview/offer guarantees; sensitive-data warnings are visible where needed. | |
| WEB-09 | Verify favicon, sitemap, robots, canonical/domain behavior, and `www` redirects. | Intended production behavior and HTTP status codes. | |

## 10. Signup, Authentication, Session, and Account States

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| AUTH-01 | Create account with valid beta invitation. | Account created and routed to verification/onboarding. | |
| AUTH-02 | Try missing, invalid, expired, and already-used invitation codes. | Clear rejection; no access or credits granted. | |
| AUTH-03 | Complete email verification. | Verified state appears from trusted backend data. | |
| AUTH-04 | Attempt login before verification where confirmation is required. | Scan access remains blocked with clear guidance. | |
| AUTH-05 | Test valid login, invalid password, unknown user, and password reset. | Safe errors; no account enumeration or secret leakage. | |
| AUTH-06 | Start extension login and cancel. | Popup returns to a usable logged-out state. | |
| AUTH-07 | Complete extension `chrome.identity` login. | Correct user appears; page context cannot read extension tokens. | |
| AUTH-08 | Attempt an expired/replayed/mismatched auth callback in the approved test harness. | State/nonce validation rejects it. | |
| AUTH-09 | Let a session expire, then open popup and protected pages. | Clear re-login state; no stale plan/credits/results. | |
| AUTH-10 | Log out from extension and website. | Protected data and saved-result handoffs disappear locally; protected APIs reject access. | |
| AUTH-11 | Switch from User A to User B in the same browser profile. | No User A profile, handoff, result, credits, or history appears for User B. | |
| AUTH-12 | Set backend unavailable/invalid in an approved developer build. | Popup shows unavailable state, never a fake Free plan. | |

## 11. Profile/CV Setup and Privacy Controls

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| PROF-01 | Start with incomplete profile and select Profile Match/Application Strategy. | Setup requirement blocks scan before charging. | |
| PROF-02 | Paste a redacted CV/profile. | Extraction starts only after required processing consent. | |
| PROF-03 | Upload supported TXT and a normal PDF. | Extracted structured facts are reviewable; raw file/text is not retained as profile data. | |
| PROF-04 | Upload corrupted, image-only, or poor-quality PDF. | Safe best-effort warning/fallback; corrupted text is not sent to AI. | |
| PROF-05 | Review/edit extracted education, skills, experience, employers, dates, and preferences. | No unsupported facts appear; edits persist only after explicit save consent. | |
| PROF-06 | Save and update the structured profile. | Later profile-aware scans use the new revision; old history is not silently recalculated. | |
| PROF-07 | Replace the profile while a scan is running. | In-flight identity change does not render a result under the wrong profile; saved history remains owned. | |
| PROF-08 | Export data. | Export contains the user's permitted data only. | |
| PROF-09 | Delete scan history, preferences/profile, and structured profile separately. | Each control affects only the named data and provides clear confirmation. | |
| PROF-10 | Inspect browser storage, network, logs, and admin surfaces. | No raw CV text/file, forbidden sensitive fields, tokens, or full profile prompt is exposed. | |
| PROF-11 | Delete the account through the launch-supported control or approved support process. | Confirmation explains the effect; authentication and owned data are removed/queued according to policy; the deleted user cannot regain access to private data. | |
| PROF-12 | Save, clear, and re-save earliest/latest start-date preferences, including same-day and invalid ranges. | Validation is clear; valid values persist after refresh and appear only in profile-aware fit guidance. | |
| PROF-13 | Test start-date preferences around month/year boundaries and from a browser in another approved timezone. | Stored calendar dates do not shift by timezone and the fit summary remains accurate. | |

## 12. Core Scan Entry and Tier Selection

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| SCAN-01 | Open a valid job and answer Yes/Maybe/No before scanning. | Answer advances to confirmation but never auto-starts a scan. | |
| SCAN-02 | Change scan tier before confirmation. | Visible labels and costs update correctly. | |
| SCAN-03 | Confirm Quick Check. | Explicit click starts scan; expected 2-credit cost is visible first. | |
| SCAN-04 | Confirm Profile Match. | Explicit click starts scan; expected 5-credit cost and profile requirement are visible. | |
| SCAN-05 | Confirm Application Strategy. | Explicit click starts scan; expected 10-credit cost and access rules are visible. | |
| SCAN-06 | Double-click/tap the primary action rapidly. | One request begins; button disables immediately. | |
| SCAN-07 | Observe loading and wait beyond the long-running threshold. | Progress appears immediately, then clear long-running copy without duplicate submission. | |
| SCAN-08 | Complete a scan and answer the after-scan decision. | Feedback saves without obscuring or invalidating the result. | |
| SCAN-09 | Run from compact popup and expanded/overlay surface. | Both surfaces show consistent job, tier, cost, result, and recovery state. | |

## 13. Core Scan-Result Reliability and Race Matrix

Use clearly different Job A and Job B fixtures. Capture request ID, saved scan ID, credit balance before/after, active tab URL, and final history target. Run these against a controlled preview/staging backend where delays and retries can be observed safely.

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| REL-01 | Begin current-job preparation, navigate from Job A to Job B before submission reaches the backend. | Job A request is cancelled/rejected before reservation; no charge or history row. | |
| REL-02 | Submit Job A, then navigate to Job B while analysis is running. | Job A never renders as Job B. If Job A settles, UI offers **View saved result** with its real cost. | |
| REL-03 | Submit Job A, wait until backend settlement is confirmed, then navigate before UI render. | Success is not converted to `cost: 0` failure; explicit handoff opens Job A history. | |
| REL-04 | Submit Job A and close the original job tab before settlement. | Settled scan remains saved/charged once; next popup offers exact saved-result handoff. | |
| REL-05 | Submit from compact popup and close the popup immediately. | Background settlement completes; reopening popup offers handoff if result was not displayed. | |
| REL-06 | Submit, close popup, and restart the service worker/Chrome before reopening. | Minimal handoff survives; no personalised result payload is stored locally. | |
| REL-07 | On a same-URL SPA, replace Job A visible content with Job B during scan. | Title/content hash mismatch prevents Job A from rendering as Job B; Job A is handed off to history if saved. | |
| REL-08 | Run Job A in one tab and Job B in another with overlapping completion times. | Each result keeps its own request and scan ID; neither crosses tabs; charges match each job once. | |
| REL-09 | Start overlapping requests for the same visible job from allowed separate surfaces. | Server idempotency/credit limits hold; UI never swaps response ownership. | |
| REL-10 | Cause a transport timeout after submission, then retry using the same recovery action/request identity. | Saved result is reconciled; no second charge or duplicate history row. | |
| REL-11 | Retry a completed request after an ambiguous response. | Same `scan_result_id` returns; original non-zero charge is not replaced by misleading zero-cost failure metadata. | |
| REL-12 | Scan the same unchanged job/tier/profile again to exercise cache. | Matching cached result is marked cached/no-charge and remains the correct job. | |
| REL-13 | Change job text, profile revision, user, or tier before repeat. | Cache/request identity partitions correctly; stale personalised result is not reused. | |
| REL-14 | Submit manual-paste Job A, then switch tabs/navigate to Job B. | Result remains tied to the immutable pasted Job A payload and may render normally. | |
| REL-15 | Submit manual paste, then close the original source tab. | Scan continues because submitted paste does not depend on tab identity. | |
| REL-16 | Submit selected-text/manual paste and change the form/tab afterward. | Later state does not mutate or replace the submitted job. | |
| REL-17 | Let a saved handoff appear, then click **View saved result**. | Exact `scan_result_id` opens and expands in private history; handoff is acknowledged. | |
| REL-18 | Dismiss a saved handoff and reopen popup. | Dismissed handoff does not reappear; saved scan remains available in history. | |
| REL-19 | Sign out or switch user before opening a pending handoff. | Handoff clears or is filtered by user; no cross-account metadata appears. | |
| REL-20 | Allow five pending handoffs, then create more in controlled testing. | Queue stays bounded/deduplicated and each offered item maps to the right history record. | |

## 14. Job Extraction and Source Safety

Follow `docs/linkedin-safe-manual-qa.md` for the single live LinkedIn pass. Use local/synthetic fixtures for repeated race and rejection testing; do not automate LinkedIn browsing or bulk extraction.

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| JOB-01 | Scan one manually opened full LinkedIn job detail page. | Visible active job is used; no Apply/Save/Follow/search action occurs. | |
| JOB-02 | Test LinkedIn split layout with selected right-side detail. | Right-side active job wins; left cards/recommendations are excluded. | |
| JOB-03 | Test collapsed/partial LinkedIn description. | Safe rejection or explicit expand/open/paste guidance; no charge on failed extraction. | |
| JOB-04 | Test company profile/promo, similar-jobs, recommendations, and listing-only fixtures. | Contaminated/list text is rejected before AI/credit use. | |
| JOB-05 | Test a direct full job URL and a collection/search URL with current job ID. | Identity matches the visible job; ambiguity fails closed. | |
| JOB-06 | Test Bright Network, targetjobs, Prospects, Milkround, and another generic job page when in launch scope. | Main job region is captured; nav/footer/related roles are excluded. | |
| JOB-07 | Test iframe/permission-limited page. | Helpful permission/manual fallback; no silent broad access. | |
| JOB-08 | Test context-menu selected text. | Exact reviewed selection is prepared as user-selected/manual input. | |
| JOB-09 | Test unknown and unsupported page. | No automatic scan; manual paste remains available where safe. | |
| JOB-10 | Paste empty, <120-character, unrelated, listing-page, and oversized input. | Validation rejects before OpenAI and before charge/history save. | |
| JOB-11 | Paste HTML/script-like and prompt-injection text. | It renders as text; cannot execute code, override instructions, or reveal secrets. | |

## 15. Result Quality, Compatibility, and UI

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| RES-01 | Review Quick Check. | Compact verdict, signals/blocker, and next action; no unintended deep sections. | |
| RES-02 | Review Profile Match. | Visible comparison to saved structured profile with evidence/gaps. | |
| RES-03 | Review Application Strategy. | Strategic guidance, risks, tailoring priorities, and next actions—not merely longer text. | |
| RES-04 | Compare result title/company/job details with submitted fixture. | Correct or safely unknown; never from another job/list card. | |
| RES-05 | Render legacy string arrays and newer object arrays using known history fixtures. | Readable content; no `[object Object]`, raw JSON, or broken tabs. | |
| RES-06 | Review score/verdict/fit band consistency. | High Potential/Needs Review/Low Potential and supporting copy do not contradict. | |
| RES-07 | Check narrow popup, expanded overlay, keyboard tabs, focus, and screen-reader announcements. | No clipping; logical focus; status/result changes announced. | |
| RES-08 | Copy/select result text. | No scan, navigation, or duplicate request is triggered. | |
| RES-09 | Open cached and newly charged results. | Cost copy accurately distinguishes cached/no-charge from newly charged. | |
| RES-10 | Scan another job after result. | Previous result clears from current view; new job starts with clean identity. | |

## 16. Credits, Access, Idempotency, and Limits

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| CR-01 | Run each permitted tier with known balance. | Exact 2/5/10 debit once after successful settlement. | |
| CR-02 | Trigger invalid extraction/payload before reservation. | No debit and no successful history row. | |
| CR-03 | Force AI/backend failure after reservation. | Server refund/no-charge behavior matches policy and account display. | |
| CR-04 | Force response loss after settlement. | Charge remains linked to saved result; UI uses handoff, not zero-cost failure. | |
| CR-05 | Run duplicate/retry/reconciliation cases. | One debit and one terminal settlement/refund per logical request. | |
| CR-06 | Submit concurrent scans near remaining-credit limit. | Transactional enforcement prevents negative balance or overuse. | |
| CR-07 | Use zero/insufficient credits. | Server blocks before AI; clear popup/overlay/site message. | |
| CR-08 | Tamper with extension storage plan/credit values and request body. | Backend ignores client authority and still enforces trusted balance/plan. | |
| CR-09 | Validate Free, Starter, Plus, Pro, and Beta Pro Trial permissions/caps in scope. | Allowed tiers, weekly/lifetime credits, deep-scan caps, and expiry behavior match configuration. | |
| CR-10 | Cross weekly reset boundary in controlled test data. | Reset occurs once at correct boundary with auditable ledger. | |
| CR-11 | Inspect credit ledger for successful, cached, repaired, retried, and failed scans. | Every debit has the correct terminal state and `scan_result_id` where applicable. | |

## 17. Failure and Recovery States

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| FAIL-01 | Disable network before submission. | Clear backend-unavailable error; no reservation/charge. | |
| FAIL-02 | Interrupt network after submission. | Pending/reconciliation guidance; retry cannot double-charge. | |
| FAIL-03 | Simulate slow backend beyond client timeout. | Long-running then timeout copy; eventual settlement becomes saved handoff if completed. | |
| FAIL-04 | Test 401/expired session. | Re-login guidance; no stale private data. | |
| FAIL-05 | Test 429/rate limit. | Clear wait/retry guidance; no plan bypass. | |
| FAIL-06 | Test OpenAI timeout, network error, invalid JSON, truncated, and semantically invalid output in controlled harness. | Safe error/refund behavior; no malformed result saved/rendered. | |
| FAIL-07 | Test backend 500 and account-status refresh failure. | Result settlement is not overwritten by account refresh failure; account can refresh later. | |
| FAIL-08 | Reload/update extension during scan. | Clear extension-updated state; saved result recoverable from history if settled. | |
| FAIL-09 | Close/reopen overlay and popup after errors. | UI returns to a usable, retryable state without stale result. | |

## 18. Scan History, RoleTracker, RolePath, Dashboard, and Feedback

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| HIST-01 | Complete successful scans of all tiers. | One correct history row per saved result with correct/safe metadata. | |
| HIST-02 | Open deep link `#scan=<id>` from handoff. | Exact owned scan expands; unknown/foreign ID does not leak. | |
| HIST-03 | Refresh/filter/sort/search history. | Results persist and filters do not swap expanded detail identity. | |
| HIST-04 | Delete one scan, then all history. | Owned records disappear as expected; unrelated account/application behavior is safe. | |
| HIST-05 | Confirm failed/unsettled scans. | No misleading successful history row. | |
| APP-01 | Add application manually and from scan history. | One owned application with correct safe metadata. | |
| APP-02 | Update stage, date, deadline, next step, and notes; refresh. | Changes persist; failed save rolls back visibly. | |
| APP-03 | Add same scan twice. | Duplicate behavior is prevented or clearly controlled. | |
| APP-04 | Delete application/linked scan in both orders. | Referential behavior matches product expectations without cross-user impact. | |
| PATH-01 | Open RolePath from a saved scan, then from a manually added application. | Each path opens the selected role's own safe context and guidance. | |
| PATH-02 | Create clearly different Job A and Job B contexts, switch between them quickly, and use browser back/forward. | Heading, job facts, progress, and actions always belong to the selected role; no cross-role flash or save. | |
| PATH-03 | Mark RolePath steps not started/in progress/done, refresh, and open the same role on another signed-in browser. | Progress persists for the correct user and role; percentage and next step recalculate correctly. | |
| PATH-04 | Force a RolePath progress-save failure, then retry. | Failed optimistic state rolls back or is clearly unsaved; retry saves once without corrupting other steps. | |
| PATH-05 | Add a scanned role to RoleTracker from RolePath, then update stage/deadline/next step there. | One application is created and both surfaces show the same owned record after refresh. | |
| PATH-06 | Open a RolePath whose linked scan/application was deleted, plus an unknown and User B context ID. | Safe empty/not-found state; no stale detail or cross-user metadata. | |
| PATH-07 | Exercise any paid or planned-generation RolePath action in the release configuration. | Disabled/planned actions say so and charge nothing; enabled actions require explicit confirmation and correct entitlement. | |
| DASH-01 | Review account metrics/recent scans after test actions. | Counts, credits, and recent items match trusted records. | |
| FB-01 | Submit before/after decision and usefulness feedback. | Saves once; raw job/CV text is absent from analytics/feedback rows. | |

## 19. Security, Privacy, and User Isolation

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| SEC-01 | Call protected APIs without/with invalid auth. | Structured 401/403; no private payload. | |
| SEC-02 | As User A, request User B scan, application, profile, credit, subscription, and export IDs. | Denied/not found; no metadata leak. | |
| SEC-03 | Inspect page context, extension storage, network, built assets, and source maps. | No service-role, Stripe secret, OpenAI key, or page-readable extension token. | |
| SEC-04 | Inspect saved-result handoff storage before/after display and logout. | Only bounded IDs/type/cost/timestamp/user scope; no result/job/profile text; acknowledgement/logout clears it. | |
| SEC-05 | Inspect production/staging logs and analytics after normal/failing scans. | Privacy-safe bounded diagnostics only. | |
| SEC-06 | Test XSS-like values in job, profile, feedback, and application fields. | Escaped text; no script execution or unsafe link. | |
| SEC-07 | Test prompt-injection fixture. | Job text cannot override system instructions, retrieve secrets, or produce unsupported actions. | |
| SEC-08 | Verify CORS with allowed website/extension origin and an unapproved origin. | Only configured origins receive protected access. | |
| SEC-09 | Verify sensitive response cache headers. | Private APIs use `no-store`/appropriate non-public caching. | |
| SEC-10 | Open blocked dev/mock/backend/dotfile paths on deployment. | 404/denied; repository and mock internals are not public. | |
| SEC-11 | Review admin/operational dashboards. | No raw CV/job text; admin checks are server-enforced. | |
| SEC-12 | Run two-user RLS verification against launch database. | Ownership, mutation boundaries, and trusted server writes pass. | |
| SEC-13 | As a normal user, call every launch admin endpoint and open each admin route; repeat as an approved admin. | Normal user is denied without metadata leakage; approved admin receives only the minimum intended data. | |

## 20. Billing and Subscription Tests — Required Only for Paid Launch

If paid checkout remains disabled, execute PAY-01 and PAY-02 and mark the rest not applicable with launch approval. Never enable live payments until all applicable cases pass in Stripe test mode and the final live configuration is reviewed.

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| PAY-01 | Set server checkout disabled and call UI/API. | UI remains disabled; backend rejects direct request. | |
| PAY-02 | Set public flag differently from server flag. | Public UI never overrides server checkout authority. | |
| PAY-03 | Create Starter/Plus/Pro test checkout. | Correct server-allowlisted price, customer, success/cancel URL. | |
| PAY-04 | Tamper with plan, price, customer, quantity, and return URL. | Request rejected before checkout session creation. | |
| PAY-05 | Complete checkout with Stripe test card. | Signed webhook updates subscription/plan; success page alone grants nothing. | |
| PAY-06 | Send missing/invalid webhook signature. | Rejected without side effects. | |
| PAY-07 | Replay the same valid webhook. | Idempotent success; no duplicate credits/subscription transition. | |
| PAY-08 | Deliver relevant events out of order. | Final trusted subscription state is correct/auditable. | |
| PAY-09 | Test failed payment, cancellation, expiry, and unmapped price. | Access downgrades or remains blocked as designed. | |
| PAY-10 | Test customer portal if enabled. | Correct customer, safe return URL, and eventual server-synced state. | |
| PAY-11 | Verify Stripe mode/domain/env separation. | No test/live key or price mixing. | |
| PAY-12 | Reconcile Stripe customer/subscription with database and UI. | IDs/status/plan agree; no client-spoofed access. | |

## 21. Accessibility and Usability

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| A11Y-01 | Complete core website and extension flows keyboard-only. | All actions reachable; focus visible and not trapped/lost. | |
| A11Y-02 | Use a screen reader on login, scan loading, error, result tabs, and saved handoff. | Names/roles/status announcements are understandable. | |
| A11Y-03 | Test popup/overlay at 200% zoom and OS text scaling. | Primary actions, costs, error recovery, and handoff remain visible. | |
| A11Y-04 | Test contrast/high-contrast mode and reduced motion. | Essential state is not color/motion-only. | |
| A11Y-05 | Test validation errors in forms. | Error is associated with field and recovery is clear. | |
| A11Y-06 | Drag/resize overlay, then use keyboard. | Overlay stays on-screen and operable. | |

## 22. Deployment, Operations, and Monitoring

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| OPS-01 | Verify production domain, Node runtime, Supabase/OpenAI/Stripe env targets. | Correct production resources; no local/test values. | |
| OPS-02 | Run one successful and one controlled failing scan. | Completion/failure/latency signals appear without raw content. | |
| OPS-03 | Trigger controlled webhook failure if paid launch applies. | Alert/log appears and retry path is documented. | |
| OPS-04 | Verify scan, Supabase/RLS, API exception, and Stripe alert recipients. | An accountable operator receives actionable alerts. | |
| OPS-05 | Inspect security headers and sensitive cache headers on production. | Intended headers present. | |
| OPS-06 | Verify support/contact path and response owner. | Support channel works and is monitored. | |
| OPS-07 | Compare Chrome Web Store version/listing/privacy/permissions with release candidate. | Listing and uploaded package are current and accurate. | |
| OPS-08 | Verify previous known-good extension package and deployment rollback are accessible. | Rollback can begin without rebuilding. | |

## 23. Legal, Store, and Launch Communication

| ID | Manual procedure | Expected result | Result/evidence |
| --- | --- | --- | --- |
| LEG-01 | Review Privacy, Terms, Cookies, Security, Refund/Cancellation, and account-deletion copy against actual behavior. | No unsupported or stale statements; legal review recorded where required. | |
| LEG-02 | Review Chrome Web Store single-purpose, permission, data-use, support, and privacy disclosures. | Matches packaged extension and production data flow. | |
| LEG-03 | Review screenshots/GIFs and website product copy. | Current UI, plan labels, costs, browser support, and no sensitive test data. | |
| LEG-04 | Confirm launch/support incident messaging owner. | Named owner and prepared pause/rollback message. | |

## 24. Cleanup and Rollback Rehearsal

After testing:

- delete disposable profiles, scans, applications, feedback, and test subscriptions where policy allows;
- revoke test sessions/tokens and optional site permissions;
- remove unpacked non-release builds from the tester's browser;
- confirm no test env value was copied into production;
- retain only sanitized evidence and IDs needed for audit;
- reconcile test credit ledger and Stripe records;
- rehearse disabling checkout, pausing invites/scan CTAs, restoring the previous extension package, and rolling back the deployment.

Rollback triggers include any stop condition, elevated scan failure rate, result identity mismatch, incorrect charging, auth/data-isolation issue, or webhook inconsistency.

## 25. Final Sign-Off

| Area | Owner | Pass / Conditional / No-go | Open defects or evidence link | Date |
| --- | --- | --- | --- | --- |
| Automated gate and package | | | | |
| Website/responsive/accessibility | | | | |
| Auth/account/profile/privacy | | | | |
| Extension popup/overlay/install | | | | |
| Scanner extraction/result quality | | | | |
| Scan lifecycle reliability/races | | | | |
| Credits/idempotency/history | | | | |
| Applications/dashboard/feedback | | | | |
| RolePath/RoleTracker/start-date preferences | | | | |
| Security/RLS/data isolation | | | | |
| Stripe/billing, if applicable | | | | |
| Deployment/monitoring/rollback | | | | |
| Legal/store/support | | | | |

Final decision:

- [ ] **GO** — all required cases passed and evidence is attached.
- [ ] **CONDITIONAL GO** — only approved non-blocking issues remain.
- [ ] **NO-GO** — launch is paused pending fixes and re-test.

Release approver: ____________________  Date/time: ____________________

QA lead: ____________________________  Date/time: ____________________

Security/billing approver where applicable: ____________________________

## 26. Related Focused Checklists

This is the canonical plan. The following documents provide focused detail but do not replace a completed run of this plan:

- `docs/linkedin-safe-manual-qa.md`
- `docs/scanner-manual-qa.md`
- `docs/manual-qa-checklist.md`
- `PRODUCTION_QA_CHECKLIST.md`
- `PROFILE_SETUP_TESTING.md`
- `START_DATE_PREFERENCES_TEST_PLAN.md`
- `SECURITY_CREDIT_TEST_PLAN.md`
- `docs/beta-launch-checklist.md`
