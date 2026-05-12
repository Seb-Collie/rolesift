# CODEX_RULES.md

## Project

This repository powers RoleSift, a Chrome extension and web app that helps students and early-career job seekers scan job listings, compare them against their profile/CV/preferences, and decide whether to apply, skip, or investigate further.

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

Do not make broad rewrites unless explicitly instructed.

Do not make speculative changes.

Do not change pricing, credits, auth, Stripe, database schema, extension permissions, or AI/model logic unless explicitly asked or unless fixing a confirmed issue.

Prefer small, reviewable diffs.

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

- loggedIn=true
- trusting userId from request body
- trusting website localStorage as extension auth
- trusting DOM text that says the user is logged in
- trusting arbitrary postMessage events
- accepting auth callbacks without state/nonce validation
- trusting query parameters like ?loggedIn=true or ?userId=123
- trusting plan, credits, tier, or profileComplete from client state

For Chrome extension auth, prefer a verifiable flow using:

- chrome.identity.launchWebAuthFlow()
- chrome.identity.getRedirectURL()
- cryptographically random state/nonce
- server-side/session verification

A secure extension login flow should work like this:

    User clicks login in extension popup
    → Extension background/service worker starts auth
    → Extension generates redirect URL with chrome.identity.getRedirectURL()
    → Extension generates and stores random state/nonce
    → Web auth page handles login/signup securely
    → Auth redirects to the extension chromiumapp.org callback URL
    → launchWebAuthFlow returns final redirect URL to extension
    → Extension validates returned state
    → Extension/backend exchanges or verifies session
    → Backend remains source of truth for protected actions

The extension must not simply open the website, wait for website login, and then assume the user is authenticated.

---

### Chrome extension security

Keep the extension lightweight and secure.

Do not:

- Store AI provider keys in the extension.
- Store Supabase service-role keys in the extension.
- Store Stripe secret keys in the extension.
- Expose sensitive tokens to content scripts unless absolutely necessary.
- Trust job pages for auth state.
- Trust the normal webpage DOM for extension authentication.
- Use broad permissions without justification.
- Add externally_connectable unless strictly required and origin-restricted.
- Use content scripts for billing, credits, or privileged auth logic.
- Send raw CV/profile data to content scripts unless strictly necessary.
- Accept messages from arbitrary webpages as trusted auth/session events.

Content scripts should focus on:

- Detecting supported job pages
- Extracting job information
- Sending job-page data to the extension/background layer
- Rendering safe UI if applicable

Content scripts should not own:

- Billing logic
- Credit deduction
- Subscription verification
- Privileged auth logic
- AI provider calls
- Service-role database operations

Background/service worker should own privileged extension operations where possible.

Remember MV3 service workers can restart. Do not rely on global variables for persistent auth/session state.

Use chrome.storage.local or an appropriate persistent store for necessary extension session state.

All chrome.runtime.onMessage, window.postMessage, externally_connectable, content script messaging, and tab messaging logic should validate sender/origin where applicable.

---

### Credits and scan access

Credit deduction must happen server-side.

Correct scan flow:

    Extension/Web Client
    → Backend verifies session
    → Backend checks plan/credits from database
    → Backend deducts credits transactionally
    → Backend runs scan
    → Backend stores scan result
    → Backend returns result

Never:

- Deduct credits only in the extension.
- Trust client-reported credits.
- Trust client-reported plan/tier.
- Let the client decide whether a scan is allowed.
- Call AI/model providers directly from the extension.
- Allow concurrent scans to bypass credit limits.
- Charge users twice for the same completed scan.
- Let manipulated extension storage unlock paid scans.
- Let manipulated frontend state bypass insufficient-credit checks.
- Rely on frontend-only disabled buttons as credit enforcement.
- Scatter scan credit costs across multiple unrelated files.

Failed scan charging behaviour must be explicit and consistent.

If a scan fails before useful output is generated, the system should either:

- not charge the user, or
- refund/reverse the deduction, or
- clearly document why it is still charged.

The chosen behaviour must be implemented server-side and consistently reflected in UI.

Credit-related code should protect against:

- double-click duplicate scan submissions
- concurrent scan requests
- network retries charging twice
- partial failures after credit deduction
- race conditions
- stale cached credit values
- users changing local storage
- users sending fake plan/credit values in request bodies

Credit costs should be centralised in config where possible.

---

### Stripe and subscriptions

Stripe subscription state must be verified server-side.

Do not:

- Trust client-side plan changes.
- Grant premium access from frontend-only state.
- Skip webhook signature verification.
- Ignore webhook idempotency.
- Hardcode secret Stripe values in client code.
- Allow cancelled/failed subscriptions to retain paid access unless intentionally designed.
- Allow users to spoof premium plan/tier through extension or frontend state.
- Use Stripe checkout success page alone as proof of payment.
- Trust query parameters like ?success=true as subscription proof.

Stripe price IDs and public product IDs should be managed through config, not scattered hardcoded values.

Webhook handling should account for:

- duplicate events
- out-of-order events
- failed payments
- cancellations
- subscription updates
- trial changes, if applicable
- customer identity mapping
- idempotency

Premium access should be derived from trusted backend/database subscription state.

---

### AI/model safety

All AI/model calls must go through the backend.

Do not expose AI provider keys client-side.

Do not call OpenAI, Anthropic, Databricks, or any AI/model provider directly from the Chrome extension.

Prompt handling must account for untrusted job descriptions.

Job description content must not be able to override system/developer instructions.

Treat job listing text, company descriptions, and webpage content as untrusted input.

Prefer structured outputs with schema validation.

AI responses should be validated before being shown to users.

The backend should handle:

- prompt construction
- model selection
- output schema validation
- retries
- timeouts
- cost tracking
- abuse prevention
- error handling
- saving scan results

Avoid logging full CVs, sensitive profile data, or full job descriptions unless there is a clear, privacy-safe reason.

Track scan cost where practical:

- model/provider
- scan type
- input tokens
- output tokens
- estimated cost
- user/plan
- success/failure
- latency
- retry count

Scan depth should meaningfully affect output quality/value, not just labels.

---

### Privacy and user data

Treat CV/profile data as sensitive.

Minimise what is stored.

Do not expose sensitive user data in:

- logs
- analytics events
- frontend error messages
- URLs
- third-party tools
- public client bundles
- content scripts unless necessary

Users should be able to understand what data is stored and why.

Where applicable, support:

- deleting profile/CV data
- deleting scan history
- account deletion
- privacy-friendly analytics
- data export if required later

Analytics events should avoid:

- raw CV text
- raw job descriptions
- detailed personal background
- sensitive profile data
- unnecessary identifiers

Prefer event metadata such as:

- scan type
- success/failure
- plan type
- credit cost
- feature clicked
- conversion step
- latency bucket

Do not make unsupported claims about user data privacy in UI copy.

---

## Product rules

RoleSift should feel:

- Fast
- Trustworthy
- Specific
- Student/early-career focused
- Practical
- Not like a generic ChatGPT wrapper

Every scan result should help the user answer:

- Should I apply?
- Why or why not?
- What is the biggest risk?
- What evidence from my profile matters?
- What should I do next?
- Is a deeper scan worth it?

Avoid vague AI output such as:

- “You may be a good fit.”
- “Consider tailoring your CV.”
- “This role has several requirements.”
- “You should highlight your skills.”
- “This could be a good opportunity.”

Prefer specific, evidence-based guidance.

Good scan outputs should include:

- clear verdict
- reason for verdict
- biggest rejection risk
- strongest fit evidence
- missing/weak evidence
- next recommended action
- whether deeper analysis is useful
- practical tailoring direction

Do not overpromise job success.

Do not imply RoleSift can guarantee interviews, offers, or recruiter decisions.

Frame outputs as decision support, not certainty.

---

## UX rules

### Chrome extension popup

The extension popup should be compact, clear, and action-oriented.

Avoid:

- large empty boxes
- tiny controls inside oversized containers
- unclear premium locks
- excessive scrolling
- hidden primary actions
- vague loading states
- raw technical errors
- overly dense text
- unnecessary setup friction
- unclear credit costs

The primary action should be obvious.

Useful popup states:

1. Logged out
2. Auth in progress
3. Logged in but profile incomplete
4. Logged in and ready to scan
5. Scanning/loading
6. Scan complete
7. Insufficient credits
8. Session expired
9. Error state
10. Unsupported page
11. Job page detected
12. Network/API failure

Logged-out users should see a clear login/create account CTA.

Logged-in users should see:

- plan, if available
- credits, if available
- current page/job detection
- available scan actions
- upgrade CTA where relevant

For Chrome extension popup UI:

- keep primary actions visible without scrolling where possible
- preserve accessibility
- use clear visual hierarchy
- avoid large blank white areas
- keep locked premium states visually intentional
- make credit cost clear before scan
- prevent repeated double-click submissions during scan

---

### Web app

The web app should handle:

- secure login/signup
- onboarding
- profile/CV setup
- billing/subscription management
- privacy/account settings
- detailed scan history, if present
- support/contact
- account deletion/data controls

Do not force the Chrome extension to handle complex account setup inside a tiny popup.

The website should support the extension, but the extension should remain the main scanning experience.

---

### Premium/locked features

Locked premium features should create desire without making the free experience feel broken.

Locked areas should:

- preview value clearly
- show a lock icon or clear paid state
- explain what upgrading unlocks
- route to an upgrade/deeper scan flow
- avoid exposing paid content unintentionally
- avoid feeling deceptive or artificially crippled

Quick Scan should provide enough value to build trust, while deeper scans should feel meaningfully better.

Premium scan/deeper scan features should be clearly differentiated.

Examples of premium/deeper insight areas:

- recruiter red flags
- biggest rejection risk
- application ROI
- tailoring heatmap
- hidden role reality
- fit evidence breakdown
- interview angle
- CV tailoring priorities

---

## Code quality rules

Prefer:

- small, reviewable diffs
- existing project patterns
- shared config
- typed APIs
- schema validation
- clear error handling
- reusable components
- accessible UI
- server-side source of truth
- minimal permissions
- explicit tests or QA steps
- clear naming
- separation of concerns
- predictable data flow

Avoid:

- duplicate auth clients
- duplicate API clients
- duplicate pricing/credit logic
- hardcoded pricing scattered across files
- hardcoded production URLs
- magic numbers for credits/plans
- large unrequested refactors
- changing unrelated files
- introducing new dependencies without justification
- weakening TypeScript types
- swallowing errors silently
- exposing raw errors to users
- breaking existing flows to implement new ones
- creating new systems when existing ones can be extended safely

Use TypeScript types where available.

Avoid unsafe any unless clearly justified.

Validate API responses where practical.

---

## Config rules

Use environment/config files for:

- API base URLs
- web app URLs
- Supabase URL
- Supabase anon key
- Stripe public keys/price IDs
- scan credit costs
- model/provider config
- extension redirect paths
- auth callback paths
- feature flags
- plan limits

Do not hardcode production-only values if the repo supports dev/staging/prod.

Do not commit .env files containing secrets.

Do not add secrets to examples.

Use .env.example only for placeholder variable names.

---

## Database rules

If modifying database logic or migrations, check:

- RLS policies
- server-side-only operations
- credit transaction safety
- subscription sync
- indexes for common queries
- idempotency for Stripe events
- audit trail for credit changes
- deletion/cascade behaviour
- whether sensitive data is unnecessarily stored
- whether scan history is linked correctly
- whether user deletion is handled safely

Do not add permissive RLS policies.

Do not expose protected tables directly to the client unless explicitly safe.

Credit and billing records should be reconstructable for debugging.

For credits, prefer an auditable ledger or transaction record if practical.

For Stripe, persist webhook events or idempotency keys if practical.

---

## Analytics and instrumentation rules

Analytics should help answer:

- Are users completing onboarding?
- Are users logging in successfully from the extension?
- Are users scanning jobs?
- Which scan levels are used?
- Where do scans fail?
- Are locked features driving upgrades?
- Are users running out of credits?
- Are paid plans protecting margin?
- Are users returning?

Useful events include:

- extension_installed
- signup_started
- signup_completed
- profile_started
- profile_completed
- extension_login_started
- extension_login_completed
- extension_login_failed
- job_detected
- scan_started
- scan_completed
- scan_failed
- scan_depth_selected
- locked_feature_clicked
- upgrade_clicked
- checkout_started
- subscription_started
- subscription_cancelled
- credits_deducted
- insufficient_credits
- scan_upgraded
- result_saved
- result_closed

Analytics must not include raw CV text, raw job descriptions, or sensitive user details.

---

## Testing rules

When changing code, run relevant checks if available.

Look for and use existing scripts such as:

- npm run lint
- npm run typecheck
- npm run test
- npm run build
- npm run build:extension
- npm run test:e2e

If a script does not exist, state that it does not exist.

If a check fails, report:

- command
- failure summary
- likely cause
- whether caused by this change
- recommended next step

Do not hide failing checks.

For high-risk areas, add or update tests where practical:

- auth
- credits
- Stripe
- extension messaging
- scan API
- AI output parsing
- profile completion
- subscription gating

If automated testing is not available, provide a manual QA checklist.

---

## Manual QA requirements

Every feature/fix should include a manual QA checklist.

For extension-related work, include checks such as:

- install/load unpacked extension
- open supported job page
- open popup logged out
- login flow
- cancelled login flow
- profile incomplete state
- scan button visibility
- run quick scan
- run deeper scan if relevant
- credits deducted correctly
- insufficient credits state
- logout
- session expiry
- reload extension/service worker restart
- unsupported page behaviour
- double-click scan prevention
- network failure handling

For billing-related work, include:

- checkout started
- subscription created
- webhook received
- plan updated server-side
- premium access granted
- cancellation handled
- failed payment handled
- client cannot spoof premium state

For auth-related work, include:

- successful login
- cancelled login
- expired session
- invalid token
- logout
- callback state mismatch
- backend rejection without auth
- extension storage manipulation does not grant access

For credit-related work, include:

- valid scan deducts correct credits
- failed scan behaviour matches intended policy
- duplicate scan requests do not double-charge
- insufficient credits blocks scan server-side
- changing local storage credits does not bypass backend
- plan/credit values are fetched from server source of truth

---

## Output format after every task

After completing a task, report:

Summary:
- What changed

Files changed:
- path/to/file
- path/to/file

Security notes:
- Any security-sensitive areas touched
- How auth/credits/billing/privacy were protected

Checks run:
- command: pass/fail/not available

Manual QA:
- Step 1
- Step 2
- Step 3

Risks/follow-ups:
- Any remaining concerns

If no code changes were made, say so clearly.

---

## Audit mode

When asked to audit, review first and avoid code changes unless explicitly instructed.

Audit reports should classify findings:

- P0: exploitable/security-breaking/business-breaking
- P1: serious production blocker
- P2: important but not launch-blocking
- P3: polish/improvement

For each finding, include:

- severity
- area
- file(s)
- problem
- why it matters
- recommended fix
- whether fixed or only reported

Do not make sweeping fixes during an audit unless specifically requested.

---

## Builder / auditor / QA separation

For important changes, think in three passes.

### Builder pass

Implement the smallest safe change that satisfies the requirement.

### Auditor pass

Check for:

- auth bypass
- client-side trust
- exposed secrets
- credit abuse
- Stripe spoofing
- overbroad permissions
- privacy leakage
- broken edge cases
- race conditions
- unsafe message handling
- insecure token storage

### QA pass

Confirm:

- tests/checks pass
- manual journey works
- UI states are clear
- failure cases behave safely
- no unrelated flows were broken
- no broad permissions or secrets were introduced

Do not merge builder work mentally without auditor and QA review.

---

## Areas requiring extra caution

Treat these as high-risk areas:

- authentication
- Chrome extension permissions
- content script messaging
- credit deduction
- Stripe checkout/webhooks/subscriptions
- Supabase RLS/policies
- AI/model provider calls
- CV/profile data
- scan result scoring
- environment variables/secrets
- onboarding and account deletion
- pricing/plan logic
- analytics involving user behaviour
- database migrations
- admin functions

Changes to these areas require stronger explanation, tests, and QA.

---

## What not to do

Do not:

- rewrite the app without being asked
- create a second auth system
- create a second credit system
- bypass backend verification
- put secrets in client code
- over-request extension permissions
- trust the webpage for extension auth
- trust client-reported plan/credits
- make pricing changes without explicit instruction
- hide failing tests
- leave raw debug logs in production paths
- introduce dependencies casually
- copy competitor assets/text
- make unsupported claims in UI copy
- overpromise job application success
- make the product feel like a generic AI wrapper
- create unreviewable mega-diffs
- change unrelated UI while fixing backend bugs
- change backend logic while only asked for UI polish unless required
- remove features without reporting why

---

## RoleSift positioning reminder

The product is not just an AI job scanner.

It is a job-search decision layer that helps users quickly decide where their application effort is actually worth spending.

Prioritise features and fixes that improve:

1. Trust
2. Scan accuracy
3. Time saved
4. Conversion to paid/deeper scans
5. Retention
6. Margin protection
7. Privacy/security
8. Maintainability
9. Extension usability
10. Product differentiation

The strongest positioning is:

> Fast, job-page-native decision support for students who do not want to waste hours applying to poor-fit roles.

Keep that in mind when making product, UX, copy, and technical decisions.