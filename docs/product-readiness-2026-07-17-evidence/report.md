# Dogfood Report: RoleSift 0.1.36

| Field | Value |
|---|---|
| Date | 17 July 2026 |
| App URL | `http://127.0.0.1:4173` plus public job-source pages |
| Session | `rolesift-readiness`, `rolesift-live-sources`, `rolesift-extension-live` |
| Scope | Public site, auth boundary, responsive pricing, sample scan, packaged extension shell, and live source-layout inspection |

## Summary

| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| **Total** | **0** |

## Coverage

- Desktop and mobile pricing rendered without clipping or console exceptions.
- The sample scan presented an evidence-oriented decision, score, confidence, uncertainty, and next action.
- Invalid email input produced native accessible validation.
- Direct navigation to the protected dashboard redirected to login with the original destination preserved.
- The packaged 0.1.36 extension popup loaded with its expected logged-out actions and build UI.
- Current public Indeed, Lever, Greenhouse, and Workday job pages rendered with the packaged extension loaded. A stale Workday URL showed the provider's search shell; a second current Workday URL rendered the active role.

No reproducible application UI defect was found. Screenshots are in `screenshots/`.

## Boundary

The headless browser could load the unpacked extension but could not accept Chrome's native optional-host permission prompt. Therefore, the final trusted user-click scan transaction on those four public pages remains a manual release check; deterministic extraction, permission, credit, and lifecycle suites cover the same paths in automation.
