# RoleSift Plan Credit Allowance Update

Date: 2026-05-08

## Summary

Paid weekly credit allowances were increased for Starter and Plus:

| Plan | Old allowance | New allowance |
| --- | ---: | ---: |
| Starter | 20 credits/week | 30 credits/week |
| Plus | 50 credits/week | 60 credits/week |
| Pro | 100 credits/week | Unchanged |

Free and Beta Pro Trial were not changed.

## Scan Costs

Scan costs are unchanged:

- Quick Check / Starter scan: 2 credits
- Profile Match / Plus scan: 5 credits
- Application Strategy / Pro scan: 10 credits

## Implementation Notes

- Shared frontend/extension fallback plan limits are defined in `src/lib/shared.js`.
- Server-side allowance enforcement is defined in `api/scan-access.js` and now reads Starter, Plus, and Pro allowances from the shared plan config.
- Account status, dashboard summary, scan allowance API, popup, and overlay displays use backend allowance responses where possible.
- Website pricing copy was updated to show Starter at 30 weekly credits and Plus at 60 weekly credits.

## Supabase Migration

No Supabase migration is required for the current schema.

The active allowance is calculated dynamically from `api/scan-access.js` and credit usage is read from `scan_credit_events` or legacy `usage_events`. The searched migrations do not define a stored `weekly_credit_limit`, `credits_remaining`, or paid-plan allowance column that needs updating.

If a future production database adds a stored allowance column, update active Starter and Plus rows without resetting current balances:

```sql
-- Only use if a future schema actually has this column.
update public.profiles
set weekly_credit_limit = 30
where plan = 'starter';

update public.profiles
set weekly_credit_limit = 60
where plan = 'plus';
```

## Stripe

No Stripe price IDs, checkout routes, or webhook mappings changed.

Manual Stripe dashboard action may be needed if product descriptions currently mention the old allowances:

- Starter: update visible description to 30 credits/week.
- Plus: update visible description to 60 credits/week.
- Pro: leave unchanged.

## Testing

Run:

```bash
npm run build:vercel
npm run smoke
npm run check
npm run build:extension:private
npm run package:extension:private
npm run validate:extension
```

Manual QA:

- Confirm Starter account status shows 30 weekly credits.
- Confirm Plus account status shows 60 weekly credits.
- Confirm Pro remains unchanged.
- Confirm Quick/Profile Match/Application Strategy still cost 2/5/10 credits.

