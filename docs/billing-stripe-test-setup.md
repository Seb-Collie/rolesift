# Stripe test-mode setup

Do all billing rehearsal in a Stripe test-mode account. Never paste live keys into local, Preview, or test environments.

## Products and recurring prices

Create three monthly GBP recurring prices and add the shown metadata to both the Product/Price where Stripe permits it:

| RoleSift plan | Amount | Server env var | Metadata |
| --- | ---: | --- | --- |
| Starter | £4.99/month | `STRIPE_STARTER_PRICE_ID` | `rolesift_plan=starter` |
| Plus | £8.99/month | `STRIPE_PLUS_PRICE_ID` | `rolesift_plan=plus` |
| Pro | £14.99/month | `STRIPE_PRO_PLAN_PRICE_ID` | `rolesift_plan=pro` |

Use a unique Price ID for every plan. Configure the Stripe Customer Portal, copy its test-mode configuration ID into `STRIPE_BILLING_PORTAL_CONFIGURATION_ID`, and allow payment-method updates, cancellation at period end, and supported plan changes.

## Local environment

Copy `.env.example` to `.env.local` and populate placeholders with test resources only. For an end-to-end paid rehearsal use:

```dotenv
BILLING_MODE=live
ROLESIFT_ACQUISITION_MODE=public_paid
PAID_CHECKOUT_ENABLED=true
PUBLIC_PAID_CHECKOUT_ENABLED=true
STRIPE_RECONCILIATION_READY=true
STRIPE_SECRET_KEY=<test-secret-key>
STRIPE_WEBHOOK_SECRET=<local-cli-webhook-secret>
STRIPE_STARTER_PRICE_ID=<starter-test-price-id>
STRIPE_PLUS_PRICE_ID=<plus-test-price-id>
STRIPE_PRO_PLAN_PRICE_ID=<pro-test-price-id>
STRIPE_BILLING_PORTAL_CONFIGURATION_ID=<test-portal-configuration-id>
```

This is test-mode configuration, not permission to change Vercel Production.

Run the app and Stripe CLI forwarding in separate terminals:

```sh
npm run dev
stripe listen --forward-to http://127.0.0.1:4173/api/stripe-webhook
```

Subscribe the deployed test webhook to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_succeeded` (compatibility; the invoice ID prevents a second grant)
- `invoice.payment_failed`
- `charge.refunded`
- `refund.created`
- `refund.updated`
- `charge.dispute.created`

## Required rehearsal

Use Stripe test clocks where practical. Exercise Starter, Plus, and Pro checkout; tampered plan/price fields; duplicate and out-of-order delivery; renewal; failure and recovery; scheduled and immediate cancellation; upgrade/downgrade; full refund; portal access; and two concurrent scan requests against the final remaining credits.

After each paid invoice, confirm one `billing_credit_ledger` `invoice_paid` row for that invoice, current authoritative state in `subscriptions`, and no credit grant for failed invoices. A success URL alone must change nothing.

