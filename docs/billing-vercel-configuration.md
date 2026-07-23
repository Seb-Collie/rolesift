# Exact Vercel billing configuration

`BILLING_MODE` is server-only. Never prefix it with `NEXT_PUBLIC_`. Configure Preview and Development as beta unless a short-lived test deployment is deliberately being used for Stripe test mode.

## Beta configuration (current safe state)

Set these values in Vercel Production for beta operation:

```dotenv
BILLING_MODE=beta
BETA_USER_MIGRATION_POLICY=preserve
ROLESIFT_ACQUISITION_MODE=private_beta
PAID_CHECKOUT_ENABLED=false
PUBLIC_PAID_CHECKOUT_ENABLED=false
STRIPE_RECONCILIATION_READY=false
APP_BASE_URL=<production-https-origin>
SITE_URL=<production-https-origin>
ROLESIFT_SUPPORT_EMAIL=<monitored-rolesift-support-address>
```

Stripe keys and Price IDs may remain unset. If existing paying users must manage a historical subscription, keep the server-only Stripe/Supabase credentials needed by the portal and webhook, while checkout stays disabled.

## Paid-launch configuration (future change window only)

After every launch gate in the paid-launch runbook is signed off, set these values together in Vercel Production and redeploy once:

```dotenv
BILLING_MODE=live
BETA_USER_MIGRATION_POLICY=preserve
ROLESIFT_ACQUISITION_MODE=public_paid
PAID_CHECKOUT_ENABLED=true
PUBLIC_PAID_CHECKOUT_ENABLED=true
STRIPE_RECONCILIATION_READY=true
STRIPE_SECRET_KEY=<live-secret-key>
STRIPE_WEBHOOK_SECRET=<live-endpoint-signing-secret>
STRIPE_STARTER_PRICE_ID=<starter-live-price-id>
STRIPE_PLUS_PRICE_ID=<plus-live-price-id>
STRIPE_PRO_PLAN_PRICE_ID=<pro-live-price-id>
STRIPE_BILLING_PORTAL_CONFIGURATION_ID=<live-portal-configuration-id>
APP_BASE_URL=<production-https-origin>
SITE_URL=<production-https-origin>
ROLESIFT_CHECKOUT_SUCCESS_URL=<optional-same-origin-success-url>
ROLESIFT_CHECKOUT_CANCEL_URL=<optional-same-origin-cancel-url>
ROLESIFT_SUPPORT_EMAIL=<monitored-rolesift-support-address>
```

Do not set legacy `STRIPE_PRO_PRICE_ID` or `STRIPE_SPRINT_PRICE_ID`. Do not expose `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `BILLING_MODE`, or migration policy values to client bundles.

Changing only one checkout flag is intentionally invalid and fails closed.

