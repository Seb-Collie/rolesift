# Free and Pro foundation

New-sale Pro is £7.99 GBP monthly with **200 completed scans total per Stripe
billing period**, shared across Quick Check, Profile Match and Application Strategy.
A deeper analysis after a Quick Check is another scan. Idempotent replay is free;
failed/refunded operations do not use quota. No rollover or overage billing.

Free stays at 8 lifetime credits (4 Quick Checks). Legacy Starter/Plus/Pro retain
30/60/100 weekly credits, existing price recognition and cancellation/renewal
behavior. Internal depth costs remain 2/5/10 for accounting and budget safeguards.

The canonical new-sale price is STRIPE_PRO_MONTHLY_PRICE_ID. Legacy price variables
are recognition-only. The server validates 799 pence, GBP and a monthly interval.
Management-only portal configuration disables plan switching and immediate cancel.
ROLESIFT_PRO_OFFER_READY remains false until migration and hosted billing gates pass.
The monthly quota migration is additive; replaying webhooks cannot reset usage.

Quick Check is the default entry point. Optional deeper analysis remains available
when appropriate without removing internal scan modes or existing safety limits.

## Protected Preview configuration

Vercel Preview sets NODE_ENV=production. Test billing requires both
ROLESIFT_STRIPE_SANDBOX_PREVIEW=true and private server-side JSON in
ROLESIFT_STRIPE_SANDBOX_IDENTITY with projectId, supabaseUrl, projectSlug and teamSlug.
Populate these from the verified isolated project, never from request headers.
The project ID and database URL must match; the generated VERCEL_URL must consist
of that project slug, a deployment hash and that team slug. Missing or malformed
pins fail closed. This public integration externalizes previously private identity
pins: an operator must supply them before using it for future Preview billing.

Only test application keys, prices and signed event objects are accepted there.
Production remains live-only regardless of the opt-in. Hosted webhook idempotency
requirements remain enabled. The verified Preview origin supplies return URLs and
same-origin CORS. These settings do not enable checkout or remove site protection.

Run npm test and the disposable PostgreSQL lane for quota boundaries, concurrency,
refund/retry identity, renewal, legacy entitlements and billing safeguards. Hosted
Checkout, registered webhook delivery and live setup remain separate launch gates.
