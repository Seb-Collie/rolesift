# Local development without cloud credentials

Use **Node.js 22** and npm. This project is JavaScript; `npm run check` runs syntax
checks rather than TypeScript compilation or ESLint. Start from a fresh checkout
so an existing `.env.local` cannot silently point tests at a hosted service.

```sh
git clone https://github.com/Seb-Collie/rolesift.git
cd rolesift
node --version
npm ci --ignore-scripts --no-audit --no-fund
```

Dependency installation needs registry access. The checks below use local fixtures
and do not require OpenAI, Stripe or Supabase cloud credentials. They are not a
network sandbox: use an isolated development environment if you need enforced
network isolation.

## Use a credential-free shell for local work

`server.js` reads `.env.local` if present. Do not copy a production environment file
into this checkout. The helper below clears inherited environment variables,
keeps paid services and checkout disabled, and uses loopback URLs.

```sh
test ! -f .env.local || { echo "Use a fresh checkout without .env.local"; exit 1; }

run_local() {
  env -i PATH="$PATH" LANG=C NODE_ENV=test \
    ROLESIFT_ACQUISITION_MODE=private_beta \
    ROLESIFT_USE_OPENAI=false ROLESIFT_USE_OPENAI_PROFILE=false \
    PAID_CHECKOUT_ENABLED=false PUBLIC_PAID_CHECKOUT_ENABLED=false \
    ROLESIFT_DISABLE_OPERATIONAL_MONITORING=true \
    HOST=127.0.0.1 PORT=4173 \
    APP_BASE_URL=http://127.0.0.1:4173 SITE_URL=http://127.0.0.1:4173 \
    "$@"
}

run_local npm test
run_local npm run smoke
run_local npm run verify:migration-deployment
run_local npm run build:vercel
```

The smoke script starts a local server when needed. Do not run it while an
unrelated process occupies its local port. The static build writes `public/`;
that directory is generated output, not a deployment.

For a local web preview:

```sh
run_local npm run dev
```

Open `http://127.0.0.1:4173`. Public pages and sample UI can be inspected without
credentials. Real sign-in, saved profiles, provider-generated scans and billing
will not work without explicitly configured isolated services. Disabled AI is not
a substitute model and should not be described as real inference.

## Extension packaging

The release package is a build artifact, not proof of Chrome Web Store publication.
It embeds the production app origin, so generating it offline is safe but using it
to sign in or scan would contact the configured service.

```sh
run_local npm run package:extension:release
run_local npm run validate:extension:release
run_local npm run test:release-reproducibility
```

The ZIP and metadata are written under `dist/`. For local extension development,
inspect [`scripts/build-extension-private.js`](../../scripts/build-extension-private.js)
and [`manifest.private-test.json`](../../manifest.private-test.json) before loading
an unpacked build. Confirm the backend destination rather than assuming a private
build is isolated. Test both the compact popup and expanded side panel when
changing extension behavior.

## Database checks

The PostgreSQL suite requires `psql` and a **disposable local PostgreSQL server**
whose test role can create databases and roles. It bootstraps test roles, replays
migrations, tests settlement/credits/RLS and drops its generated replay database.
It is unsuitable for a shared or production database, even if reachable through a
local tunnel.

With a disposable server you created on loopback port 5432:

```sh
run_local env \
  ROLESIFT_DISPOSABLE_DB=1 \
  ROLESIFT_REPLAY_ADMIN_DB_URL=postgresql://postgres@127.0.0.1:5432/postgres \
  npm run verify:supabase:local-postgres
```

Use the actual local test username, port and password if your disposable server
requires them. Never substitute a hosted database URL. The suite validates SQL
behavior; it does not certify hosted Auth configuration or live data state.

## Connected development is a separate step

[`.env.example`](../../.env.example) documents names, not working credentials.
Only after the local checks should an authorized developer configure a separate
sandbox: isolated Auth/database, test-mode Stripe objects and explicitly budgeted
AI access. Keep private values out of Git, browser code, fixtures and screenshots.
Do not run operational, reconciliation, grant, deployment or paid-evaluation
commands merely to inspect the portfolio.

See [`package.json`](../../package.json) for the exact available commands and
[`AGENTS.md`](../../AGENTS.md) for repository-specific development constraints.
