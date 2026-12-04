# Human release acceptance matrix

Automated fixture evidence is necessary but cannot prove Store delivery, real email delivery, live AI behaviour, Stripe live mode, or external alert delivery. Record exact candidate metadata and label every row as `fixture`, `unpacked`, `test service`, or `Store-delivered`. Use [current launch readiness](../SHIP_PLAN.md) for the active candidate. The public package uses manual paste on third-party sites; direct-capture fixtures are development regression coverage, not required beta functionality.

| Boundary | Human check | Required evidence |
|---|---|---|
| Store identity | Install from the public item in a fresh Chrome profile | ID, version, permissions, build marker, Store URL, retrieval timestamp |
| Email verification | Register a disposable authorized account and follow the real verification email | acquisition mode, redacted account alias, timestamps, final onboarding page |
| Auth lifecycle | Log in, expire/refresh, close/reopen, log out, then switch A→B | no A result/profile visible to B; A can recover its saved result after signing back in |
| Providers | Manually paste representative job descriptions from LinkedIn, Indeed, Workday, Greenhouse, Lever and custom ATS; reject incomplete and multi-job text safely | source attribution where supplied, content hash, tier, result ID, settlement outcome; no third-party DOM capture claimed |
| Permissions | Install the public package, inspect its grants, open it on third-party pages and use manual paste; verify no third-party host permission prompt or capture | exact rolesift.com/www.rolesift.com hosts, no wildcard or optional third-party hosts, popup/side-panel manual-paste journey |
| Scan lifecycle | Quick, Profile Match, Application Strategy; duplicate click; popup close/reopen; navigate during scan | 2/5/10 cost, one logical debit, result identity, refund/cache state, no wrong-page render |
| Failures | Network loss, AI timeout/malformed output, session expiry after submission | truthful UI, no second-charge guidance, one refund/terminal, recoverable handoff |
| Isolation | Reciprocal A→B and B→A known-ID reads | explicit zero-row/denial evidence at UI, API, and database boundaries |
| Payments | Test-mode failed payment, recovery, cancellation, renewal, portal | human-readable state, accessible Manage billing, backend entitlement agrees with Stripe test fixture |
| Deletion | Disposable non-production account at each injected partial-failure boundary | state transitions, retry result, stale-session rejection, no real production deletion |
| Monitoring | Dry-run health/alert output followed by one separately authorized real test | machine-readable report, destination owner, acknowledgement; no user/job/CV/payment data |

Stop on cross-user visibility, wrong-job output, unmatched/duplicate settlement, negative credits, hidden payment state, a leaked secret/personal payload, permission expansion, or a candidate mismatch.
