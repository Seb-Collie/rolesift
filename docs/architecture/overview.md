# Architecture and engineering decisions

This page describes the implementation on `main`, the base of this documentation
branch. It is not a statement that every route or feature is enabled in production.
The separate [launch integration candidate](https://github.com/Seb-Collie/rolesift/tree/codex/launch-integration-20261204)
adds further hardening, a Quick Check-first flow and monthly scan quotas; those
changes are not silently attributed to `main` or the live service here.

## System map

```mermaid
flowchart TD
    User[Student or graduate] --> Web[Web app: static HTML, CSS and JavaScript]
    User --> Extension[Chrome extension: popup and side panel]
    Web --> API[Node.js API handlers on Vercel]
    Extension --> API
    API --> Access[Authentication, ownership, consent and allowance checks]
    Access --> Auth[Supabase Auth]
    Access --> Data[Supabase REST API and PostgreSQL]
    Data --> RLS[Row policies and controlled database functions]
    Access --> Budget[Input bounds, prompt budget and timeout controls]
    Budget --> AI[OpenAI API: server-side inference]
    AI --> Validate[Structured response validation and scoring]
    Validate --> Settle[Persist result and settle or refund credits]
    Settle --> Data
    Settle --> Web
    Settle --> Extension
    API --> Checkout[Stripe Checkout and billing portal]
    Checkout --> Stripe[Stripe]
    Stripe --> Webhook[Signed webhook and duplicate-event handling]
    Webhook --> Data
```

The diagram groups responsibilities rather than showing every function call.
Some database operations run with the user's token under row policies; trusted
accounting and billing operations use server-only credentials and narrower
application checks. Row Level Security is not a substitute for authorization in
privileged server paths.

## Actual stack

| Layer | Implementation | Source entry points |
|---|---|---|
| Web | Static HTML/CSS and browser JavaScript; no React or Next.js dependency | [`site/`](../../site), [`site/app.js`](../../site/app.js) |
| Extension | Chrome Manifest V3, service worker, popup, side panel and options | [`manifest.release.json`](../../manifest.release.json), [`src/`](../../src) |
| API | Node.js 22, native HTTP/fetch, shared route handlers; Vercel adapter | [`server.js`](../../server.js), [`api/index.js`](../../api/index.js), [`vercel.json`](../../vercel.json) |
| Identity and persistence | Supabase Auth, REST API and PostgreSQL migrations | [`api/supabase-auth.js`](../../api/supabase-auth.js), [`api/supabase-db.js`](../../api/supabase-db.js), [`supabase/migrations/`](../../supabase/migrations) |
| AI | Server-side OpenAI requests, structured output processing and mode-specific limits | [`api/analyze-job.js`](../../api/analyze-job.js), [`api/scan-prompt-budget.js`](../../api/scan-prompt-budget.js), [`api/profile-extraction-ai.js`](../../api/profile-extraction-ai.js) |
| Billing | Stripe Node SDK, Checkout, portal, signed webhooks and reconciliation | [`api/create-checkout-session.js`](../../api/create-checkout-session.js), [`api/stripe-webhook.js`](../../api/stripe-webhook.js), [`api/stripe-reconciliation.js`](../../api/stripe-reconciliation.js) |
| Verification | Node assertion-based scripts, synthetic browser fixtures and disposable PostgreSQL tests | [`package.json`](../../package.json), [`scripts/`](../../scripts) |

Model selection is deployment configuration. This repository does not establish
which model is currently serving production, nor does a model name establish
accuracy. Main uses credit allowances and per-depth costs; the candidate's new
£7.99/200-scan offer must not be read as live pricing.

## The implemented workflow

1. The user signs in and supplies profile information. CV extraction requires
   processing confirmation; the user reviews the structured result before saving.
2. The user supplies a job description and requests Quick Check, Profile Match or
   Application Strategy. Public-channel extension packaging deliberately uses
   manual paste; research and private-build capture code is not a promise of
   automatic capture from arbitrary job sites.
3. The backend checks identity, access, input shape and available allowance. It
   reserves credits under a request identity before work that could incur cost.
4. Server-side inference receives bounded job/profile context. Output parsing,
   validation and scoring translate the response into the product's decision
   support. The user sees supporting evidence, caveats and a next step—not a hiring
   prediction or a promise of employer acceptance.
5. A successful result is saved and the reservation settled. Failure paths attempt
   refunds; pending requests can be reconciled instead of blindly submitted again.
6. Billing events update entitlement state through signed webhook handling and
   reconciliation. A browser redirect alone is not proof of a paid subscription.

## Decisions and tradeoffs

| Decision | Why it helps | Cost or limitation |
|---|---|---|
| Share API handlers between local Node and Vercel | One place to enforce request and accounting rules | Local, hosted and browser behavior still need separate verification |
| Manual-paste public extension workflow | Predictable input and smaller supported capture surface | More user effort; private capture capabilities are not universal site support |
| Review structured CV facts before saving | Gives the user control over extraction errors and minimizes retained source text | Adds an onboarding step; parser quality remains format-dependent |
| Separate model output from validation/scoring | Avoids treating fluent prose as sufficient product evidence | Handwritten rules need regression coverage and can reject useful outputs |
| Reserve/settle/refund accounting | Handles asynchronous work, retries and provider failures explicitly | More lifecycle states and concurrency cases than a simple counter |
| Tiered context and output budgets | Makes latency, cost and depth a deliberate product decision | More context or spend does not automatically produce better advice |
| Keep paid checkout gated by configuration | Allows testing without implying public purchase availability | A working implementation is not a completed commercial launch |

## Privacy and assurance boundaries

The intended persistence model stores reviewed structured profiles and derived
results, rather than raw CV documents. Source text may still be processed by the
AI provider after the user's confirmation; this is data minimization, not a claim
that data never leaves the device. Raw-input field rejection, consent checks,
export/deletion paths and restricted client messages are implemented in code.

API credentials for OpenAI, Stripe and privileged database access belong on the
server. Public Supabase configuration is not equivalent to a privileged key.
Database policies, ownership checks, signed webhooks, request identifiers and
allowed-origin controls address different boundaries; none alone proves the
system secure. See the public security summary and verification notes for the
scope and limits of the current review.
