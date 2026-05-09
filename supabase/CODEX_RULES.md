# CODEX_RULES.md

## Project

This repository powers **RoleSift**, a Chrome extension and web app that helps students and early-career job seekers scan job listings, compare them against their profile/CV/preferences, and decide whether to apply, skip, or investigate further.

The product promise is:

> Help users avoid wasting time on poor-fit job applications by giving fast, trustworthy, role-specific AI guidance.

The business depends on:

- Secure authentication
- Reliable scan results
- Server-side credit deduction
- Stripe/subscription correctness
- Clean Chrome extension UX
- Safe CV/profile data handling
- Strong privacy/security posture
- Low operational cost per scan
- Clear upgrade incentives
- Maintainable, reviewable code

---

## Core working rule

Before editing code, always:

1. Inspect the relevant files.
2. Understand the existing architecture.
3. Identify the minimal safe change.
4. Avoid duplicate systems.
5. Explain the planned approach briefly.

Do **not** make broad rewrites unless explicitly instructed.

---

## Non-negotiable security rules

### Secrets

Never expose secrets in frontend, extension, public client code, logs, or committed files.

Never place these in client-side code:

- Supabase service-role keys
- Stripe secret keys
- Stripe webhook secrets
- OpenAI API keys
- Anthropic API keys
- Databricks tokens
- Private backend API keys
- Any production secret

Only public/anonymous keys intended for client use may appear client-side, and only if already part of the project’s intended architecture.

If a secret appears exposed, report it immediately and do not print the secret value.

---

### Authentication

Authentication must be verified server-side for protected actions.

The client must never be the source of truth for:

- user ID
- plan
- credits
- subscription status
- profile completion
- scan permissions
- admin status

Do not trust values sent from the extension/web client unless the backend verifies them independently.

Avoid weak auth patterns such as:

- `loggedIn=true`
- trusting `userId` from request body
- trusting website localStorage as extension auth
- trusting DOM text that says the user is logged in
- trusting arbitrary `postMessage` events
- accepting auth callbacks without state/nonce validation

For Chrome extension auth, prefer a verifiable flow using:

- `chrome.identity.launchWebAuthFlow()`
- `chrome.identity.getRedirectURL()`
- cryptographically random state/nonce
- server-side/session verification

---

### Chrome extension security

Keep the extension lightweight and secure.

Do not:

- Store AI provider keys in the extension.
- Store Supabase service-role keys in the extension.
- Expose sensitive tokens to content scripts unless absolutely necessary.
- Trust job pages for auth state.
- Use broad permissions without justification.
- Add `externally_connectable` unless strictly required and origin-restricted.
- Use content scripts for billing, credits, or privileged auth logic.

Content scripts should focus on job-page extraction and UI interaction only.

Background/service worker should own privileged extension operations where possible.

Remember MV3 service workers can restart. Do not rely on global variables for persistent auth/session state.

Use `chrome.storage.local` or an appropriate persistent store for necessary extension session state.

---

### Credits and scan access

Credit deduction must happen server-side.

Correct scan flow:

```text
Extension/Web Client
→ Backend verifies session
→ Backend checks plan/credits from database
→ Backend deducts credits transactionally
→ Backend runs scan
→ Backend stores scan result
→ Backend returns result