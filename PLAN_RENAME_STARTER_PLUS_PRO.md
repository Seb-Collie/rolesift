# RoleSift Plan Rename: Starter / Plus / Pro

## Summary

RoleSift paid plan names now use:

- `Starter`
- `Plus`
- `Pro`

The old paid plan names were:

- `Starter`
- `Pro`
- `Sprint`

## Old-To-New Mapping

| Old internal key | New internal key | User-facing name |
| --- | --- | --- |
| `free` | `free` | Free |
| `starter` | `starter` | Starter |
| `pro` | `plus` | Plus |
| `sprint` | `pro` | Pro |
| `beta_pro` | `beta_pro` | Beta Pro Trial |

## Supabase Migration Summary

Migration file:

- `supabase/migrations/20260508020000_rename_paid_plans_starter_plus_pro.sql`

The migration:

- Updates `public.profiles.plan = 'plus'` where it previously stored `pro`.
- Updates `public.profiles.plan = 'pro'` where it previously stored `sprint`.
- Applies the same mapping to `public.subscriptions.plan`.
- Preserves Stripe customer IDs and subscription IDs.
- Does not delete credit ledger rows or reset credit usage.
- Adds check constraints so `public.profiles.plan` and `public.subscriptions.plan` allow only:
  - `free`
  - `starter`
  - `plus`
  - `pro`
  - `beta_pro`

Run the migration before enabling new checkout writes in production.

## Stripe Price ID Mapping

Current code maps Stripe prices as follows:

| Public plan | Internal key | Required env var |
| --- | --- | --- |
| Starter | `starter` | `STRIPE_STARTER_PRICE_ID` |
| Plus | `plus` | `STRIPE_PLUS_PRICE_ID` |
| Pro | `pro` | `STRIPE_PRO_PLAN_PRICE_ID` |

Legacy price env vars are no longer accepted at runtime because each Stripe price ID must map to exactly one RoleSift entitlement. Existing Stripe subscriptions should be updated or recreated so their active price IDs match the required public-plan env vars above.

## Compatibility Notes

The lowercase legacy key `sprint` remains only in compatibility code paths that normalize old stored values, webhook metadata, or local extension storage to the new `pro` key.

The old lowercase `pro` key is migrated in Supabase to `plus`. Runtime code treats `pro` as the new Pro key after the migration.

Local extension credit storage now has `planSchemaVersion: 2`; pre-version local `pro` values are treated as old Pro and normalized to `plus`, while pre-version local `sprint` values are normalized to `pro`.

The legacy error code `PRO_DEEP_LIMIT_REACHED` remains accepted by clients for old responses, but new Plus Application Strategy cap responses use `PLUS_APPLICATION_STRATEGY_LIMIT_REACHED`.

## Manual Checks After Deployment

- Confirm Supabase migration has run on production.
- Confirm `public.profiles.plan` contains no `sprint` rows.
- Confirm `public.subscriptions.plan` contains no `sprint` rows.
- Confirm old `pro` rows were intentionally mapped to `plus`.
- Confirm Stripe dashboard product display names are Starter, Plus, and Pro.
- Confirm Vercel/env values are set:
  - `STRIPE_STARTER_PRICE_ID`
  - `STRIPE_PLUS_PRICE_ID`
  - `STRIPE_PRO_PLAN_PRICE_ID`
- Remove legacy Stripe price env vars; they are intentionally ignored:
  - `STRIPE_PRO_PRICE_ID`
  - `STRIPE_SPRINT_PRICE_ID`
- Complete a test checkout for Starter, Plus, and Pro.
- Confirm `/api/account-status` returns `planKey` and `planDisplayName`.
- Confirm the Chrome extension popup displays Free, Starter, Plus, Pro, or Beta Pro Trial.
