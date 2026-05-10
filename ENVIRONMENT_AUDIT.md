# RoleSift Production Environment Audit

Run this local check before promoting a production deployment:

```bash
npm run env:audit
```

The script reads environment variables, including `.env.local` when present, but it never prints secret values.

## Required Production Variables

Public-safe:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `EXTENSION_ID`
- `ROLESIFT_ALLOWED_ORIGINS`

Server-only secrets:
- `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `OPENAI_API_KEY`
- `EXTENSION_AUTH_CODE_SECRET`

Optional/local-only direct database variables:
- `SUPABASE_DB_URL`
- `DATABASE_URL`
- `POSTGRES_URL`
- `DIRECT_URL`
- `PGPASSWORD`

Direct database variables must never be exposed to frontend code, extension code, `NEXT_PUBLIC_*` variables, screenshots, logs, or committed files.

## Manual Vercel Check

1. Open Vercel Project Settings -> Environment Variables.
2. Confirm the required production variables above exist for the Production environment.
3. Confirm server-only secrets are not duplicated with `NEXT_PUBLIC_` prefixes.
4. Confirm `ROLESIFT_ALLOWED_ORIGINS` contains exact origins only, for example `https://rolesift.com`, with no wildcard.
5. Confirm `EXTENSION_ID` matches the published Chrome extension ID.
6. Confirm Stripe variables are all from the same Stripe mode, test or live, for the deployment being checked.
7. Redeploy after changing production environment variables.

Do not paste secret values into issue trackers, chat, commits, or audit reports. Report only whether each value is present, missing, or malformed.
