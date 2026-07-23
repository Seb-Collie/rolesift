# Scanner audit — 23 July 2026

## Scope

- Manual copy/paste from popup and side-panel entry points.
- Frontend validation, duplicate suppression, context binding, result rendering, and retry behavior.
- Backend source policy, payload validation, profile/entitlement checks, credit reservation, settlement, refund, caching, persistence, privacy, and operational health.
- Chrome Web Store 0.1.38 package and submission material.

## Findings

### Fixed: clipboard fallback could start a scan without final confirmation

`pasteFromClipboardFallback()` previously called `startManualScan()` immediately when clipboard text met the minimum length. If clipboard access were enabled in a future build, that path could spend credits before the user reviewed the pasted text, selected tier, and visible cost.

The fallback now places text in the manual form, focuses it, and waits for the user to click Scan. A regression test bounds the function and rejects any direct `startManualScan()` call from this path.

Severity: medium. The 0.1.38 public manifest does not request clipboard permission, so the defective path was dormant in the current Store package.

### Fixed: Store permission explanation did not match the release manifest

The draft submission material described `tabs`, `contextMenus`, and broad optional host permissions. The 0.1.38 release manifest requests none of them.

The permission explanation, single-purpose text, public privacy/security copy, and release notes now describe the actual package: storage, identity, activeTab, scripting, sidePanel, RoleSift hosts, paste-only restricted/unknown third-party sites, and no always-on third-party host access. The release-acceptance test now checks the disclosure against `manifest.release.json`.

Severity: high for Store submission accuracy; no scanner runtime impact.

### Fixed: Store screenshot candidates contradicted paste-only policy

The draft artwork showed a restricted LinkedIn page without explaining that the user must copy and paste its job description. It also contained an unverified “20-second” timing claim, two job-title/body mismatches, invalid legacy raster dimensions, and an overlapping 10-credit label.

The first candidate frame now shows the restricted-site copy/paste handoff, the second explicitly follows pasted text, the timing claim and example text are corrected, and five PNG candidates export at the required 1280×800 dimensions. The release-acceptance test checks their exact filenames, PNG headers, dimensions, paste-flow copy, and absence of the timing claim. These remain illustrative candidates until the final exact-package fresh-profile visual review; the release checklist prevents treating them as final acceptance evidence.

Severity: high for Store submission accuracy; no scanner runtime impact.

## Manual paste acceptance evidence

- Text under 120 cleaned characters stays blocked.
- Valid single-job text is accepted at 120 characters.
- Text is bounded at 30,000 characters.
- Listing/search-page contamination, placeholder text, employer-overview-only text, and weak non-job text fail before credit reservation or model work.
- The popup creates an immutable manual scan context with no tab identity dependency.
- Duplicate activation is suppressed while a request is active.
- Pasted text remains available after a failed scan for editing or retry.
- Stale responses are not rendered against a different job.
- Cached matching results cost zero; invalid cache entries are repaired without double charging.
- Raw CV text and raw job descriptions are excluded from durable scanner storage and operational logs.
- Results are escaped before HTML rendering and object-shaped model fields are normalized instead of displaying `[object Object]`.

## Automated verification

- `npm test`: pass.
- `npm run smoke`: 65/65 pass.
- Scanner payload, source policy, host permission, current-job, routing, extraction, minimization, cache, timeout, prompt budget, grounding, context race, scoring, calibration, result-schema, credit-cost, and message-boundary suites: pass.
- `npm run build:vercel`: pass.
- `npm run package:extension:release`: pass.
- `npm run validate:extension:release`: pass.
- `npm run test:release-reproducibility`: pass.
- Five Store screenshot candidates: 1280×800 PNG validation pass.
- `git diff --check`: pass.

Expected negative-path diagnostics were emitted by timeout/network/semantic-invalid fixtures; those tests passed by failing closed and refunding or avoiding reservation.

## Exact-package evidence

The final reviewed package loaded in a fresh headed Chrome profile under production extension ID `bcfdfkgonaljdogklcbopkpfflbicdol`. Chrome reported version 0.1.38, source `dist/rolesift-release`, only the two RoleSift host permissions, and no broad third-party host access. The signed-out popup rendered at 420×800 with version 0.1.38 and no page error. Evidence:

- `screenshots/final-exact-package-details.png`
- `screenshots/final-0138-fresh-popup.png`

The final clean archive is:

- Version: 0.1.38
- SHA-256: `b2c1b52e8d41325f7f86b2fd371e608386ff1652d4d722fd3da5b29a5bc6714b`
- Files: 45
- Extension ID: `bcfdfkgonaljdogklcbopkpfflbicdol`
- Source commit: `641671ddeb51a9667ef1c651e7f78b3c7de39dc5`
- Source dirty: no
- Reproducible: yes

The signed-in interaction pass used the established deterministic browser-only state shim against the same packaged popup files; the shim is not included in the release and performs no backend mutation. Evidence confirms:

- 119 cleaned characters remained blocked; 120 was accepted.
- A 414-character realistic job description remained editable until explicit scan confirmation.
- Quick Check showed a 2-credit cost before activation.
- A synthetic double activation produced exactly one scan request.
- Loading and result states rendered, the paste remained available, and the deterministic balance changed from 34 to 29.
- A transport failure kept all pasted text, retained the 34-credit balance, and stated that no credits were used.
- The visible retry produced the second request, rendered the result, and changed the deterministic balance to 29.

Evidence:

- `screenshots/final-0138-119-char-blocked.png`
- `screenshots/final-0138-valid-paste-reviewed.png`
- `screenshots/final-0138-scan-step-2-loading.png`
- `screenshots/final-0138-scan-step-3-result.png`
- `screenshots/final-0138-failure-no-charge.png`
- `screenshots/final-0138-retry-success.png`

The guarded production-disposable setup could not refresh its pre-marked QA accounts because the local Supabase service-role credential returned HTTP 403. No real user data was changed and no production credits were spent.

## Remaining Store gates

1. Configure and monitor `ROLESIFT_SUPPORT_EMAIL`; production currently returns an empty support address.
2. Deploy the corrected public privacy/security copy and verify it unauthenticated.
3. Complete the Store privacy, permission, screenshots, regions, visibility, and rollout review against the exact ZIP.
4. Upload only the clean `dist/rolesift-release.zip` and submit 0.1.38 for review with deferred publishing.

No upload was attempted with the dirty or incompletely accepted archive.
