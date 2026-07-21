# Dogfood Report: RoleSift release extension

| Field | Value |
|---|---|
| Date | 2026-07-21 |
| App URL | Installed `dist/rolesift-release` candidate |
| Session | `rolesift-release-v2` |
| Scope | Install permissions, restricted/unknown/approved scan surfaces, paste validation, compact popup layout |

## Summary

| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| **Total** | **0** |

## Issues

No reproducible issue remained in the candidate after the install-permission correction. The pass verified:

- exact unpacked release candidate version and host disclosures;
- signed-out and expired-session states;
- LinkedIn restricted paste-only state;
- unknown-domain paste-only state;
- approved-domain direct state;
- 120/30,000-character boundaries and disabled short-input submit;
- hostile pasted markup rendered as text (`window.__rolesiftXss` remained unset);
- one backend call after a synthetic double activation;
- no-charge failure copy and successful retry;
- standard successful result rendering;
- stale-job saved-result handoff instead of rendering the old result as current;
- 400×600 popup and 420×800 side-panel dimensions with no horizontal overflow.

The signed-in states used the deterministic local visual shim in `scripts/fixtures/popup-visual-mock.js`; the exact installed package was separately used for manifest disclosures and signed-out LinkedIn/unknown/approved opening. No production account, credit, backend mutation, or LinkedIn DOM extraction was used.
