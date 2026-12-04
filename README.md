# RoleSift

### Decide which graduate applications are worth tailoring.

RoleSift helps students and recent graduates compare a job advert with their
profile, understand the evidence for a fit, spot possible blockers and choose a
next step before investing time in an application.

**[Explore RoleSift](https://rolesift.com) · [See a sample result](https://rolesift.com/site/index.html#sample-scan) · [Architecture](docs/architecture/overview.md) · [Run locally](docs/development/local-setup.md)**

> **Current status:** private beta; public paid checkout is disabled. This
> repository documents the implementation on main. The separate Free/Pro launch
> candidate is still under review. [Availability and evidence](docs/product/status.md).

![RoleSift public sample showing fit signals and a suggested next step](assets/screenshots/public-sample-scan.png)

*Actual public sample page, captured 4 December 2026. Illustrative content, not a
customer result or evidence of a personalised production scan. The visible time-saving
estimate is unvalidated sample copy, not a measured outcome.*

## The problem and the product

Graduate applicants face many listings with unclear requirements and uneven
information. Tailoring every application is expensive in time; a score without
reasons is not enough to choose well.

RoleSift puts the decision before the application:

1. **Review your profile.** Extract and edit structured CV facts, then confirm what
   to save. Preferences remain distinct from evidence about your experience.
2. **Bring a job description.** The Chrome extension supports manual paste. Choose
   Quick Check, Profile Match or Application Strategy according to the decision
   you need to make.
3. **Act on the evidence.** Read the fit signals, possible blockers, uncertainties
   and next action. Return to saved results when comparing opportunities.

This is decision support. It does not apply on your behalf, verify an employer's
intentions or promise an interview. Missing information and extraction errors
still require judgement.

<details>
<summary>See the extension and dashboard previews</summary>

![RoleSift extension with a synthetic graduate role](assets/screenshots/extension-main-fixture.png)

*Actual extension UI from this branch's main baseline, rendered locally with the
existing mock fixture and fictitious job/account data. No scan was submitted;
credits shown belong to the fixture. This is not Chrome Web Store acceptance.*

![RoleSift dashboard sample showing saved scan history](assets/screenshots/public-dashboard-preview.png)

*Actual public dashboard preview with demonstration data, not an authenticated
customer dashboard. [Image provenance](assets/screenshots/README.md).*

</details>

## Founder ownership and discovery

As **Founder**, Seb has taken responsibility across problem definition, customer
discovery, product design, full-stack implementation, AI workflows, deployment,
quality assurance, pricing and go-to-market planning. The work connects product
choices to engineering and operating constraints: useful outputs, explicit
consent, predictable retries and bounded API costs.

Seb reports **20+ prospective-customer interviews** and **1,000+ development/test
scans**. These are discovery and development activity, not independently audited
traction, paying users, revenue or hiring outcomes. The next proof is whether
people make better application choices, return and find enough value to pay.

Development is **AI-assisted**. RoleSift is a co-founded project: the
[Our Story page](https://rolesift.com/site/our-story.html) credits Sebastian and
Irfan, with contributor attribution preserved in Git history. Product ownership
is not a claim of sole authorship.

[Product hypothesis, discovery and contribution detail →](docs/product/product-and-discovery.md)

## How it is built

```mermaid
flowchart LR
    W[Web app] --> A[Node.js API on Vercel]
    E[Chrome extension] --> A
    A --> G[Auth, ownership, consent and allowance checks]
    G --> S[Supabase Auth and PostgreSQL]
    G --> B[Bounded server-side OpenAI requests]
    B --> V[Validate result and settle or refund credits]
    V --> S
    A --> P[Stripe Checkout and portal]
    P --> H[Signed billing webhooks]
    H --> S
```

**Stack:** JavaScript, HTML/CSS, Node.js 22, Chrome Manifest V3, Supabase
Auth/PostgreSQL, OpenAI API, Stripe and Vercel. The web app uses browser-native
JavaScript; it is not a React or Next.js application.

| Engineering decision | Why it matters | Tradeoff |
|---|---|---|
| Reviewed structured profiles | Users can correct extraction and control what is saved | An extra step; parser quality needs testing |
| Server-side AI with bounded context and output | Keeps credentials off clients and makes cost/latency explicit | More context is not automatically better advice |
| Validation and scoring after generation | Fluent model text is not treated as sufficient evidence | Rules and older output shapes need regression coverage |
| Reserve, settle and refund credits | Retries and failed work have an explicit accounting lifecycle | Concurrency and reconciliation add complexity |
| Shared local/hosted API handlers | Reduces divergence in business rules | Hosted configuration still requires separate acceptance |
| Manual-paste public extension workflow | Predictable input with a smaller supported capture surface | More effort than automatic page capture |

[Detailed architecture and source map →](docs/architecture/overview.md)

## Verification and release status

The portfolio review ran the existing local test suite, API smoke checks,
migration deployment verification, static production build, extension release
packaging/validation and reproducibility checks: **all passed**. These checks used
local fixtures with paid services disabled; they are not a live AI quality study
or hosted billing acceptance.

The unmerged [launch integration candidate](https://github.com/Seb-Collie/rolesift/tree/codex/launch-integration-20261204)
contains a Quick Check-first entry point and a £7.99/month Pro offer with 200
shared completed scans per billing period. **That is candidate functionality,
not the current public pricing.** Hosted acceptance, distribution and commercial
launch gates remain separate.

Chrome Web Store availability was not verified. Use the public sample to inspect
the proposition; local extension packaging is for development and review.

[Verification scope](docs/testing/verification.md) · [Product status](docs/product/status.md) · [Security and privacy](docs/security/README.md)

## Explore the repository

| Path | Purpose |
|---|---|
| [`site/`](site) | Web app, profile setup, dashboard and public product pages |
| [`src/`](src) | Extension popup, side panel, background and content code |
| [`api/`](api) and [`server.js`](server.js) | Shared request handlers and local server |
| [`supabase/migrations/`](supabase/migrations) | Database schema, policies and accounting functions |
| [`scripts/`](scripts) | Regression checks, fixtures and build tooling |
| [`docs/`](docs/README.md) | Curated architecture, setup, product and verification guides |

Start with the [credential-free local setup](docs/development/local-setup.md).
Cloud sign-in, saved profiles, real inference and payments require explicitly
configured isolated services. Do not use production credentials to browse or test
this portfolio.
