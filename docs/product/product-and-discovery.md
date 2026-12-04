# Product, discovery and founder ownership

RoleSift helps students and recent graduates decide **which applications are worth
tailoring**. It compares a job advert with a reviewed profile, surfaces fit evidence
and possible blockers, and suggests a next step before the applicant invests more time.

The product hypothesis is that better prioritisation is useful before writing yet
another application. Whether RoleSift improves application choices or outcomes is
still a validation question, not a demonstrated customer result.

## The implemented experience

1. Create and review a structured profile, with separate processing and storage
   confirmation. Extracted CV facts are editable before saving.
2. Supply the job description in the Chrome extension. Manual paste is a supported
   workflow; no automatic capture or Store-availability claim is needed to try the
   public [sample](https://rolesift.com/site/index.html#sample-scan).
3. Choose the appropriate depth and confirm the scan. **Quick Check** provides
   triage; **Profile Match** compares the role with saved profile evidence;
   **Application Strategy** provides more detailed application guidance.
4. Review the verdict, evidence, uncertainties and recommended next action.
   Results and dashboard views support returning to a decision later.

These capabilities are implemented in the repository. The public sample and
screenshots illustrate the experience; they do not prove a live personalised scan
or a hiring outcome. See [current status](status.md) for availability and candidate changes.

RoleSift supports a decision, not an automated application or a promise of interview
success. Missing profile information can materially affect a result. Users need to
check the original advert and review the profile rather than treating a score as fact.

## What discovery establishes—and what it does not

Seb reports **20+ prospective-customer interviews** and **1,000+ development/test
scans** during product development. These figures are founder-reported activity,
not independently audited traction. Test scans are not paying customers, unique
users or evidence of retention, and interview participation is not willingness to pay.

The next useful evidence is more specific than a larger scan count:

- Can an applicant explain why they would pursue or deprioritise a role after a scan?
- Does deeper analysis add a useful decision beyond Quick Check?
- Where do users correct the profile or disagree with the result?
- Will users return, recommend the workflow or pay for it at an economically viable price?

No interview quotations, customer identities or invented testimonials are published here.

## Seb’s contribution as Founder

Seb describes taking RoleSift from the initial problem through product definition,
full-stack implementation, deployment and commercial planning. His ownership spans:

| Area | Work and judgement demonstrated |
|---|---|
| Product and discovery | Defining the graduate job-selection problem, conducting interviews, choosing a focused decision workflow and iterating the experience. |
| Engineering and AI | Connecting the web app, extension and backend; shaping profile extraction and scan workflows; working on structured outputs, evidence checks and failure handling. |
| Cost and reliability | Treating token usage, retry costs, bounded requests and credit settlement as product constraints, rather than assuming an API call is a reliable or fixed-cost result. |
| Infrastructure and trust | Integrating authentication, database access, payments and deployment; organising regression checks and separating local, sandbox and production evidence. |
| Commercial execution | Exploring pricing, defining entitlement boundaries, preparing positioning and go-to-market materials, and retaining launch gates where evidence is incomplete. |

Development is **AI-assisted**. Using coding and AI tools is part of the process;
source review, tests and explicit acceptance criteria are necessary to assess the
result. This is a statement of product ownership, not a claim that every line of
code was written without assistance.

RoleSift is a co-founded project. The public [Our Story page](https://rolesift.com/site/our-story.html)
credits Sebastian and Irfan, and repository contributions remain attributable in
Git history. Seb’s end-to-end involvement should not be read as sole authorship or
as erasing co-founder and contributor work.

## Commercial judgement

The product separates a low-commitment first check from deeper analysis when a role
merits it. That creates a clear question for validation: is the additional analysis
useful enough to justify its cost to both the applicant and the business?

Pricing experiments, usage limits and operating costs need to agree before launch.
A subscription allowance does not guarantee profitable usage, and more model text
does not automatically mean more customer value. The unmerged Free/Pro candidate
simplifies the offer, but it must pass hosted billing and economics review before
being described as publicly available. Internal unit economics and operational
playbooks are intentionally not reproduced in this portfolio.

## Source anchors

- [Public sample and product introduction](../../site/index.html)
- [Extension input and scan choices](../../src/popup/popup.html)
- [Profile setup](../../site/setup.html)
- [Scan request and settlement flow](../../api/analyze-job.js)
- [Founder/team story](../../site/our-story.html)
