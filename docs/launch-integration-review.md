# Consolidated launch review candidate

Base: GitHub main `cc6bf2c`. This branch uses fresh commits from that base; private
intermediate launch commits and their historical artifacts are not ancestors.
No main merge, production deployment, paid API call or public marketing action is
part of this integration.

## Included

- Final pre-beta and launch hardening: authentication/recovery boundaries, CV
  parser limits, source-grounded advice, claim validation, scan identity and
  settlement/refund recovery, runtime cloud guards and release packaging.
- Free plus one new £7.99 GBP monthly Pro offer with 200 completed shared scans;
  concurrent quota enforcement, renewal boundaries, replay/refund safety and
  unchanged Free/legacy allowances and per-depth accounting.
- Quick Check default entry, optional deeper analysis, canonical new-sale price,
  price-aware Checkout retry/idempotency, management-only portal and billing holds.
- Protected-preview test-mode guard, with private identity pins now supplied via
  server-only ROLESIFT_STRIPE_SANDBOX_IDENTITY rather than published identifiers.
  Missing pins fail closed; production remains live-only. Existing deployments
  are unchanged; any future preview of this integration needs its pins configured.
- Offline evaluation fixtures, budget/transport guards, migration and concurrency
  checks, CI definitions, synthetic marketing drafts and generic release runbooks.
- Selected draft PR #5 improvements: bounded browser configuration fetch and
  useful invite-code failure messages. Later recovery-proof, consent-version,
  billing and default-scan behavior are preserved.

## Deliberately excluded or replaced

- Draft PR #5's alternate BILLING_MODE/three-plan billing implementation and its
  overlapping migration: incompatible with the final canonical new-Pro quota and
  legacy-recognition model. Whole-PR merge would regress later fixes.
- Older PR privacy versions, password-reset handling without the later recovery
  proof, old UI/extension/package alternatives and stale release claims. Current
  main/final launch implementations supersede these. PR #5 is not modified.
- Historical raw screenshots, logs, acceptance reports, infrastructure IDs/URLs,
  local credential paths and QA customer records. Public AUDIT_REPORT/SHIP_PLAN
  are refreshed summaries; original detailed evidence remains in its local worktrees.
- Uncommitted original-checkout launch drafts: auth timeout/provider evaluation
  work is already represented by later tested launch implementations; stale audit
  and ship-plan drafts are replaced. Nothing in that checkout was changed.
- Older May feature and July productivity worktree drafts: separate unfinished
  efforts, not changes from this launch continuation. Their files and refs remain
  untouched; no broad sweep of local/personal work was performed.
- Generated packages, node_modules, environment files, paired CLI profiles,
  paid-provider output and generated marketing exports.

## Verification

- Node 22 syntax checks and the full guarded application suite.
- API smoke 66/66; migration deployment static checks 31/31; static web build.
- Free/Pro 32 checks and webhook 33 checks, including private Preview identity
  configuration and production fail-closed behavior.
- Fresh disposable PostgreSQL replay, monthly 200/201 limits across all depths,
  concurrency, reservation/refund/retry accounting, renewal/cancellation, legacy
  allowances, billing holds, deletion and RLS checks.
- Full offline decision-quality policy evaluation, fuzz checks and critical mutation checks.
- Marketing structural validation, without publishing or making provider calls.
- Diff/commit-range credential and operational-identifier review; no new binary
  acceptance artifacts. The only infrastructure-like matches are synthetic test
  fixtures, not actual operational values.

The dependency lockfile matches the existing verified installation reused for
local checks. CI installs from the lockfile. No separate TypeScript typechecker
or ESLint command is defined by this JavaScript repository.

Hosted billing remains blocked on sandbox application credentials and an agreed
registered-webhook ingress architecture. Existing local/sandbox/staging evidence
is not certification of this new integrated commit. See SHIP_PLAN.md.
