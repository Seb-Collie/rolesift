# RoleSift Development And Deployment

RoleSift is mostly a static website, Chrome extension, and small Node API server. It does not use a bundler such as Vite, Webpack, or Next.js.

`npm run build` is therefore not a compile step. It is a deployment-prep step that copies the static website, extension-accessible assets, preview files, favicon files, `robots.txt`, and `sitemap.xml` into `public/` for Vercel/static hosting checks.

The supported production web topology is the allowlisted `npm run build:vercel` artifact plus the Vercel API handler. `server.js` is the local development and test server. Its production-mode guard mirrors the public allowlist for smoke testing and does not publish extension source trees; the only `src/` file it serves in production mode is `src/lib/applicationPlaybookShared.js`, which is loaded by the public RolePath page.

## Node Runtime

Use Node 22 for local and production parity.

```bash
nvm install 22
nvm use
node -v
```

Expected:

```text
v22.x
```

The repo includes:

```text
.nvmrc -> 22
package.json engines.node -> 22.x
```

If your terminal shows Node 24.x, run `nvm use` from this folder before running scripts. Also set the Vercel project Node runtime/build setting to Node 22.x.

## Current NPM Scripts

```bash
npm run dev
npm run preview
npm run check
npm test
npm run smoke
npm run build
npm run build:vercel
npm run build:extension
npm run build:extension:private
npm run validate:extension
npm run package:extension
npm run package:extension:private
npm run favicons
npm run rls:test
npm run grant:admin-test-credits
npm run beta:activate
npm run static
```

## Run Locally

Install dependencies once:

```bash
npm install
```

Start the local Node server:

```bash
nvm use
npm run dev
```

Open:

```text
http://127.0.0.1:4173/
http://127.0.0.1:4173/site/index.html
http://127.0.0.1:4173/site/pricing.html
http://127.0.0.1:4173/site/features.html
http://127.0.0.1:4173/site/login.html
http://127.0.0.1:4173/site/setup.html
http://127.0.0.1:4173/site/dashboard.html
http://127.0.0.1:4173/admin/validation
```

Use `npm run dev` rather than `npm run static` for normal testing. The Node server serves static files and API routes. The Python static server only serves files and cannot handle `/api/*`.

## Test The Website

Run syntax checks:

```bash
nvm use
npm run check
```

Run a deployment static copy:

```bash
npm run build
```

The build output is:

```text
public/
```

Run API smoke checks:

```bash
npm run smoke
```

`npm run smoke` auto-starts `server.js` on a free local port by default, verifies API JSON responses, then shuts the server down. This avoids accidentally testing a static file server, which returns HTML for `/api/*`.

To test an already-running server instead:

```bash
ROLESIFT_SMOKE_BASE_URL=http://127.0.0.1:4173 npm run smoke
```

The smoke suite can run its protected-endpoint, method, invalid-payload, disabled paid-checkout, missing OpenAI config, and missing Stripe config checks without committed secrets. Full AI, Stripe, and Supabase end-to-end scans require local or Vercel test environment variables. Use `PAID_CHECKOUT_ENABLED=true` for backend Stripe Checkout QA and `PUBLIC_PAID_CHECKOUT_ENABLED=true` only when validating live pricing-page CTAs.

For manual QA, use the checklist:

```text
PRODUCTION_QA_CHECKLIST.md
```

## Test The Extension

Build the unpacked private-test extension:

```bash
npm run build:extension
```

Validate manifest and HTML asset references:

```bash
npm run validate:extension
```

Load this folder in Chrome:

```text
dist/rolesift-private-test
```

Chrome path:

```text
chrome://extensions -> Developer mode -> Load unpacked
```

Manual checks:

- Popup opens.
- Options page opens.
- Signed-out state links to login.
- Signed-in state shows plan and credits.
- Overlay opens on supported job pages.
- Selected text fallback works.
- Scan type cards show Quick Check, Profile Match, and Application Strategy.

## Package For Chrome Web Store

Use the public release package for the existing public Store item. The generic `package:extension` alias builds the separate private-test package and must not be used for this submission.

```bash
nvm use
npm run package:extension:release
npm run validate:extension:release
npm run test:release-reproducibility
```

Upload `dist/rolesift-release.zip` only after the [current ship gates](SHIP_PLAN.md) pass. Record its exact source and SHA-256 from `dist/rolesift-release-metadata.json`. The [0.1.39 submission packet](release/chrome-web-store-0.1.39/README.md) describes the manual-paste public candidate, reviewer access and Store-delivery verification. Private QA packages remain separate.

## Deploy To Vercel

Before deploying:

```bash
nvm use
npm run check
npm run build
npm run build:extension
npm run validate:extension
```

Recommended Vercel settings:

- Node runtime/build version: Node 22.x
- Build command: `npm run build`
- Output/static directory: `public` if using a static output setting
- API entry: `api/index.js` via `vercel.json`

Production environment variables must be configured in Vercel, not committed:

- Supabase public URL and anon key
- Supabase service role key
- OpenAI API/model settings
- Stripe secret key and webhook secret
- Stripe price IDs
- RoleSift allowed origins and app URLs

After deployment, verify:

```text
https://rolesift.com/
https://rolesift.com/favicon.ico
https://rolesift.com/favicon-48x48.png
https://rolesift.com/favicon-96x96.png
https://rolesift.com/favicon-192x192.png
https://rolesift.com/apple-touch-icon.png
https://rolesift.com/robots.txt
https://rolesift.com/sitemap.xml
```

## Recommended Pre-Launch Command Flow

```bash
nvm use
npm install
npm run check
npm run build
npm run build:extension
npm run validate:extension
npm run package:extension
```

Then complete manual Supabase, Stripe, Vercel, Chrome Web Store, and browser QA from `PRODUCTION_QA_CHECKLIST.md`.
