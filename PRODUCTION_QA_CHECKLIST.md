# RoleSift Production QA Checklist

Use this checklist before beta expansion, paid launch, and every Chrome Web Store submission. The [current ship plan](SHIP_PLAN.md) and [0.1.39 submission packet](release/chrome-web-store-0.1.39/README.md) take precedence over historical direct-capture checks. Public third-party scanning is manual paste.

## Website

- [ ] Open `https://rolesift.com/` and `/site/index.html`.
- [ ] Confirm homepage headline, product preview, pricing teaser, and final CTA render correctly.
- [ ] Confirm navbar links work: Features, Scan types, Pricing, Log in, Add to Chrome in desktop Google Chrome.
- [ ] Confirm non-Chrome desktop and mobile browsers show desktop-Chrome install guidance rather than a misleading Chrome Web Store install button.
- [ ] Confirm `Scan types` opens `/site/pricing.html#scan-types` and the sticky navbar does not cover the section heading.
- [ ] Confirm `/site/features.html` renders as a complete feature page.
- [ ] Confirm `/site/pricing.html` shows Free, Starter, Plus, Pro, and Beta Pro Trial where relevant.
- [ ] Confirm credit examples match scan costs: Quick Check = 2, Profile Match = 5, Application Strategy = 10.
- [ ] Confirm `/site/login.html`, `/site/create-account.html`, `/site/setup.html`, `/site/dashboard.html`, and `/site/settings.html` load without console errors.
- [ ] Confirm all footer legal/support links load.
- [ ] Confirm no unsupported claims about interviews, offers, or hiring guarantees appear.
- [ ] Confirm mobile layout at 390px, tablet layout around 768px, and desktop layout around 1440px.
- [ ] Confirm no horizontal overflow on mobile.
- [ ] Confirm favicon files return 200 from root and `/site/` paths.

## Authentication

- [ ] Create a new account.
- [ ] Confirm email verification flow works from the production domain.
- [ ] Log in and confirm dashboard access.
- [ ] Log out and confirm protected pages redirect or display a signed-out state.
- [ ] Test password reset and confirm redirect URLs are production-safe.
- [ ] Confirm Supabase Auth dashboard includes production and localhost redirect URLs.
- [ ] Confirm extension sign-in handoff keeps the session available to popup and overlay.

## Profile Setup And Privacy Controls

- [ ] Complete profile setup with redacted CV/profile text.
- [ ] Upload a supported CV file and confirm extraction warnings are understandable.
- [ ] Confirm raw CV input can be cleared from the browser.
- [ ] Save the reviewed structured profile.
- [ ] Confirm Profile Match and Application Strategy can use the saved structured profile.
- [ ] Export account data from Settings.
- [ ] Delete scan history from Settings.
- [ ] Delete profile/preferences from Settings.
- [ ] Delete saved structured profile from Settings.

## Billing And Plans

- [ ] Confirm paid checkout stays disabled in private beta unless intentionally enabled.
- [ ] Confirm `PAID_CHECKOUT_ENABLED=false` blocks authenticated direct API checkout with the disabled checkout message.
- [ ] Confirm `PUBLIC_PAID_CHECKOUT_ENABLED=false` keeps pricing CTAs in the invite-only/disabled state.
- [ ] Confirm public paid launch sets both `PAID_CHECKOUT_ENABLED=true` and `PUBLIC_PAID_CHECKOUT_ENABLED=true`.
- [ ] In test mode, create checkout sessions for Starter, Plus, and Pro.
- [ ] Confirm Stripe Checkout uses the correct price for each plan.
- [ ] Confirm invalid plan keys and client-supplied price/customer/return URL fields are rejected before Stripe session creation.
- [ ] Confirm Stripe webhook signature verification succeeds.
- [ ] Confirm checkout completion updates `subscriptions` and `profiles.plan`.
- [ ] Confirm old paid subscriptions still map to the intended new public plan names.
- [ ] Confirm cancelled or unpaid subscriptions downgrade access as expected.
- [ ] Confirm expired/cancelled checkout sessions and unmapped Stripe prices do not grant paid access.
- [ ] Confirm success page does not grant plan access without webhook/server verification.
- [ ] Confirm customer portal settings are correct if portal is enabled.

## Credits And Scan Limits

- [ ] Free user gets 8 lifetime credits and Quick Check only.
- [ ] Starter gets 30 weekly credits and cannot run Application Strategy.
- [ ] Plus gets 60 weekly credits and the configured Application Strategy cap.
- [ ] Pro gets 100 weekly credits and full scan depth access.
- [ ] Beta Pro Trial gets the intended beta allowance and expiry behaviour.
- [ ] Quick Check deducts 2 credits.
- [ ] Profile Match deducts 5 credits.
- [ ] Application Strategy deducts 10 credits.
- [ ] Cached repeat scans do not double-charge unexpectedly.
- [ ] Failed scans either do not deduct credits or are refunded as intended.
- [ ] Simultaneous scan attempts cannot push credits negative.
- [ ] Weekly reset works at the expected week boundary.
- [ ] Insufficient-credit errors are clear in website, popup, and overlay.

## Chrome Extension

- [ ] Build and identify the public package with `npm run package:extension:release`.
- [ ] Validate the exact extracted ZIP and record its source, version, SHA and inventory.
- [ ] Load the extracted public ZIP unpacked in Chrome; later repeat acceptance with the actual Store-installed item.
- [ ] Confirm browser support copy says Google Chrome is currently supported and does not claim Edge, Brave, Opera, Firefox, Safari, or mobile browser support.
- [ ] Keep `npm run package:extension:private` and `dist/rolesift-private-test.zip` for separate private QA; never upload them to the public item.
- [ ] Confirm popup opens without `ERR_FILE_NOT_FOUND`.
- [ ] Confirm options page opens.
- [ ] Confirm icons render at 16, 32, 48, and 128px.
- [ ] Confirm signed-out popup state is clear and links to login.
- [ ] Confirm signed-in popup shows plan, credits, and scan types correctly.
- [ ] Confirm overlay can open, minimise, expand, close, and drag.
- [ ] Confirm overlay logo fits in all states.
- [ ] Confirm selecting/copying text after a completed scan does not trigger another scan.
- [ ] Confirm extension handles expired sessions cleanly.
- [ ] Confirm extension handles unsupported pages cleanly.

## Job Site Extraction

- [ ] LinkedIn job detail page: title, company, location, and full description extract correctly.
- [ ] LinkedIn search/results job panel: expanded/truncated job content is captured where possible.
- [ ] Bright Network role page: normalized extraction payload is populated.
- [ ] targetjobs role page: normalized extraction payload is populated.
- [ ] Prospects role page: normalized extraction payload is populated.
- [ ] Milkround role page: normalized extraction payload is populated.
- [ ] Google job result fallback still works.
- [ ] Selected text fallback works from context menu.
- [ ] Extraction warnings are useful and not overly technical.
- [ ] Backend accepts non-LinkedIn source metadata.

## API And Security

- [ ] `/api/account-status` requires auth and returns `planKey`, `planDisplayName`, credits, scan costs, and caps.
- [ ] `/api/analyze-job` requires auth and validates request size.
- [ ] `/api/analyze-job` enforces credits server-side.
- [ ] `/api/create-checkout-session` requires auth and rejects disabled checkout.
- [ ] `/api/stripe-webhook` rejects invalid signatures.
- [ ] Stripe webhook delivery creates a `stripe_webhook_events` row before applying side effects.
- [ ] Replaying the same Stripe event returns success without re-applying subscription changes.
- [ ] Failed/stale Stripe webhook events can be retried and update attempts/status safely.
- [ ] Scan failures create privacy-safe `operational_error_events` rows.
- [ ] Webhook failures create privacy-safe `operational_error_events` rows.
- [ ] Unexpected API exceptions create privacy-safe `operational_error_events` rows.
- [ ] CORS allows only intended website and extension origins.
- [ ] No service role key is bundled into website or extension assets.
- [ ] No Stripe secret or OpenAI key is exposed to browser code.
- [ ] Error responses do not include raw CV, profile, job text, prompts, or model output.
- [ ] Rate limiting and abuse controls are verified under realistic traffic.

## Supabase

- [ ] Apply all migrations in order to staging and production.
- [ ] If any migration was applied through Supabase SQL Editor, confirm migration history still matches the remote schema before the next `supabase db push`.
- [ ] Confirm RLS is enabled on user data tables.
- [ ] Confirm users can read only their own profiles, scans, subscriptions, and credit events.
- [ ] Confirm authenticated clients cannot update `profiles.plan`.
- [ ] Confirm service-role webhook updates can still update plan/subscription rows.
- [ ] Confirm `profiles.plan` and `subscriptions.plan` contain only allowed current plan keys.
- [ ] Confirm `stripe_webhook_events` and `operational_error_events` exist with RLS enabled and no anon/authenticated grants.
- [ ] Run the two-user RLS test script with safe test accounts.

## Legal, SEO, And Store Readiness

- [ ] Privacy Policy matches actual data flow and providers.
- [ ] Terms avoid hiring guarantees.
- [ ] Cookie Policy matches actual analytics/cookies.
- [ ] Cancellation/refund copy matches Stripe flow.
- [ ] Trust & Security page matches implemented controls.
- [ ] Submit sitemap to Google Search Console.
- [ ] Request reindexing after favicon deployment.
- [ ] Confirm Chrome Web Store listing has accurate single-purpose, data-use, permission, privacy, and support text.
- [ ] Confirm Chrome Web Store and website copy set expectations before install: current supported browser is Google Chrome.
- [ ] Upload fresh screenshots/GIFs from the current product.

## Deployment And Monitoring

- [ ] Vercel production Node runtime is set to Node 22.x.
- [ ] Production domain and `www` behaviour are correct.
- [ ] Vercel env vars are production values, not test/local values.
- [ ] Stripe live/test env vars are separated.
- [ ] Supabase production project URL and anon key are correct.
- [ ] OpenAI model/env settings are production-ready.
- [ ] Vercel, Supabase, Stripe, and extension errors are monitored.
- [ ] A founder/operator receives scan failure and webhook failure alerts.
