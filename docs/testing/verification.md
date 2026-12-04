# Portfolio verification

Review date: **4 December 2026**. Application baseline: main `cc6bf2c`.
The portfolio branch changes documentation and presentation, not application code.

## Checks run

| Check | Result |
|---|---|
| `npm test` | Passed: existing regression and syntax checks |
| `npm run smoke` | Passed: local API smoke checks |
| `npm run verify:migration-deployment` | Passed: migration deployment consistency checks |
| `npm run build:vercel` | Passed: static production build, no deployment |
| `npm run package:extension:release` | Passed: release ZIP generated locally |
| `npm run validate:extension:release` | Passed: package validation |
| `npm run test:release-reproducibility` | Passed: reproducible release packaging |

Dependencies were installed from the lockfile with Node.js 22. Tests ran with a
clean environment, AI and checkout disabled, and an external local network guard
from the launch-review tooling. That guard was test isolation tooling, not
candidate application code added to this branch. No paid API requests or real
transactions were made. Generated packages and raw logs are not committed.

There is no separate TypeScript or ESLint suite in this baseline; syntax checking
must not be described as either. Migration consistency checks are not a fresh
hosted database migration or production RLS acceptance.

## Interface evidence

Public sample pages and a local synthetic extension fixture supplied the images.
The sample and README were checked at desktop and 390-pixel mobile width,
with no horizontal document overflow. Both Mermaid diagrams parsed successfully;
all 75 local Markdown links resolved and all README images loaded. No production
account was created and no scan was submitted. See [image provenance](../../assets/screenshots/README.md).

## What this does not certify

- Fresh end-to-end authenticated production signup, recovery or AI scans.
- The accuracy or usefulness of provider-generated results on a representative dataset.
- The current deployed commit matching every source capability.
- Hosted Stripe webhook configuration, live billing or the new candidate's quota.
- Chrome Web Store approval, distribution or an installed Store package.
- Retention, customer outcomes or profitable usage at the proposed allowance.

Earlier candidate and sandbox tests remain evidence for their own versions and
scopes. The exact integrated release still needs hosted acceptance before launch.
