# RoleSift Beta Launch Checklist

_Last updated: 2026-05-31_

Use this as the go/no-go checklist before inviting student beta users.

## Go/No-Go Criteria

- **Go for small beta** only if scanner, auth, credits, scan history, applications, and extension install/auth all pass the manual checks below in a staging or production-equivalent environment.
- **No-go for paid launch** until Stripe checkout/webhook replay, production Supabase RLS two-user isolation, and the current Chrome Web Store package version are verified.
- **No-go for broad beta** if production logs contain raw job descriptions, raw CV text, auth tokens, or server secrets.

## Pre-Launch Technical Checks

- [ ] Complete `docs/pre-launch-manual-qa-plan.md`, attach the test run record/evidence, and obtain final go/no-go sign-off.
- [ ] `npm run check` passes.
- [ ] `npm test` passes.
- [ ] `npm run smoke` passes.
- [ ] `npm run build` passes.
- [ ] `npm run build:extension` passes.
- [ ] `npm run validate:extension` passes.
- [ ] `npm run env:audit` passes or warnings are understood.
- [ ] `npm run verify:supabase` passes against the target database.
- [ ] `npm run rls:test` passes with two real test users.
- [ ] Chrome Web Store package version matches the repo/package version intended for beta.

## Scanner Checks

- [ ] LinkedIn visible job page scans the active job detail, not the left job list.
- [ ] LinkedIn split layout scans the right-side selected job detail.
- [ ] Collapsed LinkedIn descriptions produce an instruction to expand/open the full job if required.
- [ ] Generic supported job page scans the main job description.
- [ ] Company promo/recommendations/navigation text is rejected or ignored.
- [ ] Empty, weak, unrelated, or oversized job text is rejected before AI usage.
- [ ] Scan loading appears immediately after click and duplicate scans are blocked.
- [ ] Long-running scans show recovery copy.
- [ ] Failed extraction does not deduct credits or save misleading history.
- [ ] Successful scans deduct the intended server-side credit cost and save correct or safely unknown metadata.

## Auth and Account Checks

- [ ] New invited user can create an account.
- [ ] Existing user can log in and reach dashboard/settings/history/applications.
- [ ] Logged-out users see clear login or invite guidance.
- [ ] Logout is visible and clears session state.
- [ ] Account status shows correct plan, credits, and beta/private access state.
- [ ] Authenticated APIs derive user identity server-side.
- [ ] User A cannot access User B scan history, applications, profile, credits, or subscription state.

## Stripe and Credits Checks

- [ ] Paid checkout remains disabled if the limited-access launch switch is off.
- [ ] Checkout accepts only server-allowlisted plans/prices when enabled.
- [ ] Tampered checkout plan/price requests fail safely.
- [ ] Stripe webhook rejects missing/invalid signatures.
- [ ] Stripe webhook duplicate events do not double-grant credits.
- [ ] Subscription/account display updates only from trusted server/webhook state.
- [ ] No client-side path can self-grant credits or subscription status.

## Extension Checks

- [ ] Extension installs or loads unpacked without manifest warnings.
- [ ] Extension auth uses the expected server exchange and does not expose tokens to page scripts.
- [ ] Scan is initiated only by an explicit user action.
- [ ] Unsupported pages show a clear unsupported/manual-paste path.
- [ ] No-credits state blocks scan cleanly.
- [ ] Backend failure and extraction failure both recover to a retryable UI.
- [ ] Extension package validation passes and required permissions are justified.

## Privacy and Security Checks

- [ ] Production logs do not include raw job descriptions, raw CV text, tokens, secrets, or full user profile data.
- [ ] Sensitive API responses use `Cache-Control: no-store`.
- [ ] Public CORS is restricted to configured site/extension origins for protected routes.
- [ ] Static serving blocks repo files, backend code, dotfiles, and mock dev pages.
- [ ] Dynamic user, scan, and application text renders as text, not HTML.
- [ ] Prompt-injection style job text cannot override server instructions or leak secrets.
- [ ] Browser security headers are present on web routes.

## Monitoring Checks

- [ ] OpenAI latency/failure rate is visible through operational logs or dashboard checks.
- [ ] Stripe webhook failures are visible.
- [ ] Supabase API/RLS errors are visible.
- [ ] Scan validation failures are counted without raw text.
- [ ] Support contact path is monitored during beta.

## Rollback Plan

- [ ] Keep the previous extension package available.
- [ ] Keep paid checkout disabled until payment QA is complete.
- [ ] If scanner quality regresses, disable public scan CTAs and direct users to manual paste or pause invites.
- [ ] If auth/data-isolation issues appear, pause beta invites and revoke affected sessions/tokens.
- [ ] If Stripe webhook issues appear, disable paid checkout and reconcile subscription/credit rows manually from Stripe.

## Known Risks

- Chrome Web Store currently must be checked against the repo package version before relying on it for beta distribution.
- Real LinkedIn DOM behaviour can only be proven by manual browser QA.
- Production Supabase RLS correctness requires environment-backed two-user tests.
- Stripe live readiness requires dashboard/CLI webhook verification.
- Public support/legal contact details should be reviewed before broad launch.
