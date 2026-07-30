# RoleSift invite-only beta first-user audit

Date: 29 July 2026  
Candidate: private extension v0.1.38  
Verdict: **PASS**

The repository-actionable first-user findings discovered in this loop are fixed and verified. Two independent reset-state journeys completed against an isolated local Supabase project and the packaged private extension: one real 360px action-popup/manual-paste journey and one side-panel/supported-page journey. Each used a distinct one-use invite and account, saved a reviewed structured profile without retaining raw CV text, authenticated the extension, required an explicit pre-scan decision and final Scan confirmation, produced a live Quick Check result and next action, and settled exactly one 2-credit debit. No production data or participant account was touched.

## Final journey map

1. Open the invitation URL. Email and access code prefill; the participant supplies a RoleSift-only password and explicitly confirms Terms and age eligibility.
2. Confirm the email and log in. Invalid, expired, missing, inactive, or exhausted codes fail before account creation and explain how to recover.
3. Complete profile setup. The participant reviews extracted facts, edits inaccuracies, consents separately to CV processing and structured-profile storage, and is warned that an unsaved extraction is page-local.
4. Follow the invited beta guide. Load the supplied unpacked package, verify v0.1.38, and pin RoleSift. The public Store version is never substituted during private beta.
5. Open the compact popup and authenticate the extension separately. Cancellation, expiry, and retry remain recoverable.
6. Use an approved job page when direct capture is explicitly available; otherwise paste the full job description. Both compact and side-panel surfaces expose the same flow.
7. Answer “Before seeing the result, would you apply?”, choose **Quick Check — 2 credits**, review the data notice, then explicitly choose Scan. Selecting Yes/Maybe/No never starts a scan.
8. Read the verdict, blocker, evidence, and suggested next action. Failure states state whether the scan started/charged and preserve a retry route.

## Finding ledger

| Severity | Finding and participant impact | Root cause / fix | Verification | Status |
|---|---|---|---|---|
| P1 | Toolbar click opened only a side panel, so the required compact journey was unavailable. | Restored `action.default_popup`, disabled action-to-panel takeover, and added an explicit trusted-click “Open side panel” control. | Real Chrome action popup and distinct side-panel target. | Fixed |
| P1 | Private-beta participants could be sent to the stale Store build instead of v0.1.38. | All static Store links now fail closed to the invited guide; public-mode hydration alone may upgrade them to the Store. | No RoleSift Store URL remains in site HTML; live guide navigation passed. | Fixed |
| P1 | Side-panel open could lose the Chrome user gesture while awaiting a tab query. | `chrome.sidePanel.open` is invoked synchronously inside the click handler. | Trusted live click opened `popup.html?surface=sidepanel`. | Fixed |
| P1 | Profile completion made Dashboard compete with extension setup and implied website login connected the extension. | Made beta extension setup primary and documented extension-specific authentication. | Source contract plus live guide review. | Fixed |
| P1 regression | Responsive CSS made the real action popup 25px wide. | Restored a 360px intrinsic action-popup width and used the explicit `surface=sidepanel` marker for fluid side-panel sizing. | Fresh real popup 360px wide; side panel 360px viewport with no overflow. | Fixed |
| P2 | Signup configuration could wait indefinitely and leave an ambiguous form. | Added an 8-second abort signal and fail-closed, no-account-created recovery copy. | Auth/source contracts and full test suite. | Fixed |
| P2 | Invalid/expired code feedback gave no next action. | Added check-code, fresh-invitation, and support recovery guidance. | Restarted local API returned the actionable 403 message; browser live region retest recorded below. | Fixed |
| P2 | Deep-linked signed-out users could appear to enter an active profile wizard. | Signed-out setup now redirects/gates to Log in or Join before any wizard entry. | Browser showed login/join only; wizard absent. | Fixed |
| P2 | Unsaved extracted facts disappeared on navigation without warning. | Added visible page-local warning and `beforeunload` protection scoped to unsaved extraction state. | Source contract and accessibility review. | Fixed |
| P2 a11y | Dynamic account/invite/profile statuses were not consistently announced. | Added polite status live regions and focused setup errors. | Source contract, narrow keyboard pass, accessibility review. | Fixed |
| P2 | Install CTA accessible name differed from its visible label. | Removed the private-mode overriding `aria-label`. | Visible and computed name both “Follow beta install steps”. | Fixed |
| P2 | Compact/side-panel popup bypassed the documented Yes/Maybe/No pre-scan decision. | Added a keyboard-operable radio group, disabled Scan until chosen, and passed the choice into the overlay without auto-start. | Deterministic packaged state: disabled before choice; Maybe selected; state remained ready; explicit 2-credit Scan enabled. | Fixed |
| P2 | Release-matrix script output could be mistaken for executed browser/Postgres evidence. | Relabelled it as a contract inventory and explicitly requires separate execution. | Script output now states this boundary. | Fixed |
| P2 | The result-overlay wordmark was broken on job pages outside RoleSift because its packaged image was web-accessible only on RoleSift origins. | Exposed only the four brand images to HTTP/HTTPS pages through a per-session dynamic resource URL; no permanent host access was added. | Rebuilt package loaded a dynamic asset URL at 2658×984; cached supported-page replay showed the logo and stated “no credits charged.” | Fixed |

No remaining repository-actionable P0/P1 was found in the reviewed journey.

## Browser and package evidence

- Compact action popup after final sizing fix: [rebuilt-fixed-final-action-popup-cdp.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/extension-agent/rebuilt-fixed-final-action-popup-cdp.png)
- Expanded side panel at `?surface=sidepanel`: [rebuilt-fixed-final-side-panel-cdp.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/extension-agent/rebuilt-fixed-final-side-panel-cdp.png)
- Pre-scan choice gate and disabled explicit Scan: [rebuilt-final-prescan-choice-gate.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/extension-agent/rebuilt-final-prescan-choice-gate.png)
- Successful deterministic Quick Check result and next action: [rebuilt-exact-quick-result-next-action.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/extension-agent/rebuilt-exact-quick-result-next-action.png)
- Failed-scan/no-charge recovery: [rebuilt-exact-quick-failure-no-charge-retry.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/extension-agent/rebuilt-exact-quick-failure-no-charge-retry.png)
- Private-beta guide: [4175-r2-download-extension-after-fix.png](/Users/sebcollie/Projects/Rolecheck/dogfood-output/first-user-beta-2026-07-29/web-agent/screenshots/4175-r2-download-extension-after-fix.png)
- Narrow guide/keyboard pass: [4175-r2-download-extension-narrow-full.png](/Users/sebcollie/Projects/Rolecheck/dogfood-output/first-user-beta-2026-07-29/web-agent/screenshots/4175-r2-download-extension-narrow-full.png)
- Signed-out setup gate: [4175-r3-setup-unauth-gate.png](/Users/sebcollie/Projects/Rolecheck/dogfood-output/first-user-beta-2026-07-29/web-agent/screenshots/4175-r3-setup-unauth-gate.png)
- Matching install CTA name: [4175-r3-install-cta-label-match.png](/Users/sebcollie/Projects/Rolecheck/dogfood-output/first-user-beta-2026-07-29/web-agent/screenshots/4175-r3-install-cta-label-match.png)
- Actionable invalid-code live region after server restart: [4175-r4-invalid-code-actionable-after-restart.png](/Users/sebcollie/Projects/Rolecheck/dogfood-output/first-user-beta-2026-07-29/web-agent/screenshots/4175-r4-invalid-code-actionable-after-restart.png)
- Live compact/manual Quick Check result: [compact-quick-result.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/local-e2e/compact-quick-result.png)
- Live expanded/supported-page result after the brand fix: [expanded-supported-quick-result-brand-fixed.png](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/local-e2e/expanded-supported-quick-result-brand-fixed.png)
- Full local packaged-extension ledger: [local-e2e/report.md](/Users/sebcollie/Projects/Rolecheck/rolecheck-extension/dogfood-output/first-user-beta-2026-07-29/local-e2e/report.md)

The compact and expanded resets are two live local-account end-to-end runs. The compact account scanned a 405-character manual paste and received a 79/100 High Potential result with `apply_after_tailoring`. The expanded account scanned the supported fixture as `approved_direct_scan` and received a Possible Fit result with a concrete check-first next action. Both moved from 30 to 28 credits. A post-fix cached replay kept the second account at 28 and displayed “Loaded previous scan — no credits charged.”

## Automated verification actually executed

- `npm test` — passed after the final changes.
- `npm run build:vercel` — passed.
- `npm run build:extension:private` — passed.
- `npm run validate:extension` — passed against `dist/rolesift-private-test`.
- `npm run test:first-user-journey` — passed and is now part of `npm test`.
- Focused auth, timeout, invite, profile-entitlement, domain-policy, host-permission, scan-context, credit-cost, message-boundary, extraction, cache, timeout/refund, and result-contract suites — passed.
- Disposable PostgreSQL acceptance — 55 migrations replayed; catalog/privacy verifier 316 passed/0 warned/0 failed; staged readiness 37 passed/0 failed; settlement concurrency, beta-credit compatibility, credit-ledger lifecycle/concurrency, and two-user RLS negative tests passed. The disposable replay database was dropped and the server stopped.
- Local packaged E2E — two invite redemptions, two distinct authenticated users, two consented structured profiles with `raw_cv_stored=false`, two private Quick Check results, and for each account exactly one +30 grant, one -2 debit, and one linked zero-delta completion. Manual-paste and approved-direct source modes both passed.

## Acceptance closure

No P0 or P1 remains in the audited first-user journey. The P2 wordmark defect found during the second live result was fixed, rebuilt, and visually retested. The two clean reset-state journeys satisfy the requested invite → signup/auth → reviewed profile → extension setup/auth → successful Quick Check → understood result/next-action chain.

Production deployment, invite sending, Store publication, and real participant data mutation remained out of scope and were not performed. Production email delivery and production monitoring are operational launch checks rather than repository acceptance blockers; delayed/failed auth, confirmation, configuration, provider, no-charge retry, and expired/invalid invite behaviors remain covered by the focused browser and automated negative-path evidence.

## Participant instructions

Participants need only their invitation email, access code, and supplied v0.1.38 package/link. The product guide now contains the unpacked-install steps, extension login requirement, supported/manual input rule, profile requirement, exact 2/5/10-credit costs, privacy notice, and retry/support routes. No developer-only operating instructions should be necessary.
