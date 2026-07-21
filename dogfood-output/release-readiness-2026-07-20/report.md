# Dogfood Report: RoleSift release readiness

| Field | Value |
|-------|-------|
| **Date** | 2026-07-20 |
| **App URLs** | `http://127.0.0.1:4173`, `https://rolesift.com` |
| **Sessions** | `rolesift-local-release`, `rolesift-production-release` |
| **Scope** | Public landing/auth/onboarding/legal/support/account surfaces, responsive behaviour, errors, console and network evidence |

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 2 |
| Medium | 0 |
| Low | 0 |
| **Total** | **2** |

## Issues

### ISSUE-001 — Public acquisition journey stops at invite-only account creation

- **Severity:** High
- **Category:** Functional / release gate
- **Journey:** Landing or pricing → Google Chrome CTA / account creation
- **Evidence:** `screenshots/production-pricing.png` and `screenshots/production-create-account.png`
- **Observed:** The public marketing and pricing surfaces advertise the product and its scan plans, while account creation requires an access code and explicitly states that access is invite-only. Production also reports paid checkout as disabled.
- **Impact:** A member of the intended public-launch audience without a pre-issued invite cannot complete the principal acquisition and onboarding journey.
- **Expected:** Before a public launch, either self-service account creation and the intended purchase/free-access path must be enabled and acceptance-tested, or all public CTAs and launch messaging must accurately route users into an explicit waitlist/private-beta journey.
- **Status:** Open external/configuration launch blocker. No live access or billing configuration was changed during this audit.

### ISSUE-002 — Public Chrome Web Store install serves obsolete 0.1.4

- **Severity:** High
- **Category:** Functional / distribution
- **Journey:** Public website → Add to Chrome → first scan
- **Evidence:** Website CTAs point to item `bcfdfkgonaljdogklcbopkpfflbicdol`; Google's read-only update endpoint returned `BCFDFKGONALJDOGKLCBOPKPFFLBICDOL_0_1_4_0.crx` (2,727,666 bytes, SHA-256 `3fae83a5372feccc52383523f56a9e91a638408385d2ed770f8b08f5215a54d6`). Its manifest reports version `0.1.4`, broad permanent job-board host permissions, no optional scan-anywhere permission model, and no side panel. The current candidate is `0.1.38`.
- **Impact:** A new public user receives an obsolete build that does not represent the audited scanner, permission model, or current product journey.
- **Expected:** Upload and publish the exact audited `0.1.38` public ZIP to this existing item, verify the item/package version and disclosures, then complete headed install/auth/provider acceptance from the Store-delivered package.
- **Status:** Candidate identity corrected during this audit so its manifest key now resolves to the existing Store item ID. Publication/review remains an external manual blocker and was not performed.

## Additional browser evidence

- Desktop and 390 × 844 mobile landing pages rendered without visible layout failures.
- A logged-out visit to `/site/dashboard.html` redirected to `/site/login.html?from=%2Fsite%2Fdashboard.html`.
- The Chrome Web Store listing could not be inspected past Google's regional consent wall in the isolated browser; `screenshots/chrome-web-store-listing.png` and `screenshots/chrome-web-store-listing-after-consent.png` record that limitation.
