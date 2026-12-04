# Steps remaining before public paid launch

The application can run in protected staging. Public paid launch is not yet approved.

1. Review and merge this candidate only after CI and owner review. This branch push
   does not merge main or release the product.
2. Configure an isolated protected preview with its private identity pins and a
   sandbox Stripe application key. Keep public checkout and paid providers disabled.
3. Resolve registered signed-webhook ingress without removing site-wide protection.
4. On the reviewed preview, verify fresh sign-in, test Checkout at £7.99/month,
   one subscription, 200 shared completed scans, renewal, cancellation, payment
   recovery, management-only portal and legacy billing. Keep real and mock evidence separate.
5. Complete deferred recovery-email testing and final browser/extension acceptance
   against the exact releasable build. Do not run paid AI without a separately
   approved estimate and cumulative retry-inclusive cap.
6. Approve unit economics: 200 Application Strategy scans at £7.99 may be
   uneconomic. Preserve the approved allowance and provider budget limits; no overages.
7. Complete legal/support information, monitoring/rollback readiness, live Stripe
   configuration and Store review. Obtain explicit public-release approval before
   promoting a deployment, opening checkout, publishing or posting marketing.

Free retains its existing allowance; legacy subscribers are not migrated.
Current offer details and preview configuration are in docs/free-pro-foundation.md.
