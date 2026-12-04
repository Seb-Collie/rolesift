# Product and evidence status

Status checked for this portfolio review on **4 December 2026**. The public site,
GitHub main and an unmerged review branch are distinct artifacts; a passing local
test or a screenshot does not establish that the same code is deployed.

| Surface | What is established | Important limit |
|---|---|---|
| [rolesift.com](https://rolesift.com) | Public product pages and sample/preview content are available. The latest read-only configuration check reported private-beta access and paid checkout disabled. | This is not evidence of an open paid launch or a fresh authenticated production scan. |
| GitHub main, `cc6bf2c` | Contains the web app, Chrome extension, Node API, profile workflow, Supabase integration and credit-based scan/billing implementation. This portfolio work starts from that main baseline. | Source presence is not proof that every path is live, accepted or defect-free. Public pricing still shows the earlier credit-plan presentation. |
| [Launch integration candidate](https://github.com/Seb-Collie/rolesift/tree/codex/launch-integration-20261204), `4f90911` | Contains launch hardening, Quick Check first, and Free plus £7.99/month Pro with 200 shared completed scans per monthly Stripe period. Offline checks and separate sandbox/staging evidence are recorded with that work. | This candidate is not merged into main and must not be presented as current live pricing or live functionality. |
| Protected staging and Stripe sandbox | Earlier isolated checks exercised sign-in/access, test billing lifecycle and quota behaviour, with evidence scopes recorded separately. | The integrated candidate still needs its own complete hosted acceptance. Registered protected-webhook ingress and sandbox application configuration remain gates. |
| Portfolio imagery | Actual rendered public samples or explicitly labelled synthetic local previews can demonstrate the interface. | Sample data is not a customer result. Chrome Web Store availability and the currently installed public package were not verified for this portfolio. |
| Discovery activity | Founder reports 20+ prospective-customer interviews and 1,000+ development/test scans. | Self-reported development/discovery activity; no claim of active users, paid customers, revenue, retention or hiring outcomes. |

## Remaining product proof

- Test the exact release candidate through the full hosted signup, scan, billing
  and recovery journeys, with no reliance on earlier source versions.
- Confirm whether deeper analysis changes applicants’ decisions and is worth its
  incremental cost. Do not substitute an automated pass rate for user value.
- Verify published pricing, billing entitlements, support information and extension
  distribution together before an open launch.
- Collect consented, attributable outcome and retention evidence before making
  traction or effectiveness claims.

This documentation update changes presentation only. It does not deploy the
integration candidate, open checkout, change entitlements or approve public launch.
