# Acquisition modes and support runbook

RoleSift has one authoritative server-side launch variable: `ROLESIFT_ACQUISITION_MODE`.

| Mode | Signup | Invite code | Free allowance | Paid checkout |
| --- | --- | --- | --- | --- |
| `private_beta` | Open only with a valid code | Required | Invite-specific allowance | Disabled |
| `public_free` | Open after email confirmation | Not required | Configured Free lifetime credits | Disabled |
| `public_paid` | Open after email confirmation | Not required | Configured Free lifetime credits | Enabled only after all billing and reconciliation gates pass |

An unset mode safely defaults to `private_beta`. Contradictory checkout flags make configuration invalid. The website reads the public projection from `/api/supabase-config`; signup, scan entitlement, and checkout routes enforce the same server configuration. A client cannot select or override the mode.

## Recommended monitored launch

Prepare, but do not apply without release authorization:

```text
ROLESIFT_ACQUISITION_MODE=public_free
PAID_CHECKOUT_ENABLED=false
PUBLIC_PAID_CHECKOUT_ENABLED=false
ROLESIFT_SUPPORT_EMAIL=support@rolesift.com
```

Then run:

```bash
node scripts/check-acquisition-config.js
node scripts/public-launch-preflight.js --public-production --expect-mode=public_free
```

The preflight prints only booleans, mode names, environment-variable names, and safe error text. It never prints tokens, keys, webhook secrets, database URLs, or the configured email address.

## Public paid gate

Do not select `public_paid` until all of these are true:

- `PAID_CHECKOUT_ENABLED=true` and `PUBLIC_PAID_CHECKOUT_ENABLED=true`.
- Stripe secret and webhook keys are configured in the correct environment.
- `STRIPE_PRO_MONTHLY_PRICE_ID` selects the sole new-sale offer: Pro, £7.99 GBP every month. Keep Starter, Plus and old Pro price mappings for existing subscriptions.
- `ROLESIFT_PRO_OFFER_READY=true` is permitted only after approving the new-offer quota and completing the checks in `free-pro-foundation.md`; default false.
- The pinned billing portal configuration is active, disallows subscription updates/plan switching, supports period-end cancellation, payment-method updates and invoice history. Validate this before deploying the foundation so existing customers retain portal access.
- Reconciliation fixtures, dry-run output, ownership, and recovery procedures have passed; then set `STRIPE_RECONCILIATION_READY=true`.
- Production uses live-mode Stripe configuration.

Invalid paid configuration prevents the Node server and Vercel build from starting. The public config endpoint also fails closed, so purchasing is never advertised from an unverified configuration.

## Signup abuse and capacity controls

Signup is protected by the shared persistent rate limiter twice: the normal 10-attempt/10-minute auth bucket and a 20-attempt/hour account-creation capacity bucket per network identity. If the shared limiter is unavailable, signup fails closed with `503` rather than bypassing abuse protection. Supabase email confirmation remains required before a Free account can scan.

## Support inbox ownership checklist

Before a public mode switch, record completion outside the repository:

- Create and verify the RoleSift-domain mailbox; Codex does not create it.
- Name one primary owner and one backup owner.
- Require MFA and recovery access for both owners.
- Confirm billing, privacy, security, deletion, and login requests are triaged separately.
- Set an initial acknowledgement target of one business day and an urgent security/billing target of four working hours.
- Test inbound and reply delivery from an address outside the RoleSift domain.
- Document holiday/absence cover and escalation to the founder.
- Never request passwords, card numbers, API keys, national ID numbers, or full unredacted CVs.

`node scripts/public-launch-preflight.js --public-production` fails when the support address is missing, malformed, placeholder-like, or outside the `rolesift.com` domain. It validates configuration only; it cannot prove inbox ownership or delivery.
