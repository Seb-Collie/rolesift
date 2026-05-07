# Beta Pro Trial Setup

RoleSift beta testers can receive a 7-day **Beta Pro Trial** without Stripe billing.

## Current Beta Parameters

- Plan label: Beta Pro Trial
- Effective internal plan: `beta_pro`
- Duration: 7 days from activation
- Weekly credits: 50
- Quick Check: 2 credits
- Profile Match: 5 credits
- Application Strategy: 10 credits
- Application Strategy cap: 2 per week
- No automatic billing
- No automatic renewal

Paid Stripe subscriptions take priority over beta access. Expired or revoked beta access falls back to Free unless the user has an active paid subscription.

## Database Setup

Apply the migration:

```sql
supabase/migrations/20260507000000_create_beta_trials.sql
```

The `beta_trials` table is intentionally separate from `profiles` because profile rows are user-editable under current RLS. Users may read their own beta status, but only service-role code can insert, update, or revoke beta trials.

## Activate A Tester

First ask the tester to create/sign in to a RoleSift account once so a `profiles` row exists.

```bash
npm run beta:activate -- --email tester@example.com
```

Or activate by Supabase auth user id:

```bash
npm run beta:activate -- --user-id 00000000-0000-0000-0000-000000000000
```

The script requires server-only environment variables:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Do not put the service role key in frontend or extension code.

## Revoke A Tester

```bash
npm run beta:activate -- --email tester@example.com --revoke
```

This marks the beta row as `revoked` and sets `expires_at` to now. It does not delete auth users, profiles, consent records, Stripe records, scan history, or the immutable credit ledger.

## Extend A Tester

Run activation again with a new duration from now:

```bash
npm run beta:activate -- --email tester@example.com --days 7
```

This is idempotent for the same user and updates the existing `beta_trials` row.

## Manual SQL Activation

Use this only in the Supabase SQL editor with the correct user id:

```sql
insert into public.beta_trials (
  user_id,
  email,
  status,
  started_at,
  expires_at,
  activated_by
) values (
  '00000000-0000-0000-0000-000000000000',
  'tester@example.com',
  'active',
  now(),
  now() + interval '7 days',
  'manual_sql'
)
on conflict (user_id) do update set
  email = excluded.email,
  status = 'active',
  started_at = now(),
  expires_at = now() + interval '7 days',
  activated_by = 'manual_sql';
```

## Check Beta Status

```sql
select user_id, email, status, started_at, expires_at
from public.beta_trials
order by created_at desc;
```

## Expiry Behaviour

Beta expiry is enforced in the backend account/scan allowance logic using `expires_at`. If a row says `active` but `expires_at` is in the past, the app treats it as expired immediately and best-effort marks it as `expired`.

For active beta testers:

- Credits reset by the existing weekly ledger window.
- Application Strategy usage resets by the existing weekly ledger window.
- `expires_at` is not extended by weekly reset logic.
- No extra 50-credit grant is issued after expiry.

## What To Monitor

- Beta activation count
- Quick/Profile/Application Strategy usage
- Application Strategy cap reached count
- Insufficient credits
- Scan failure rate
- Feedback submission rate
- Whether testers run multiple jobs or stop after one scan

Do not store raw CV text, raw job descriptions, or sensitive profile text in beta feedback or analytics.
