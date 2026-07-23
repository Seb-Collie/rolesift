# Manual submission record — 0.1.38

## Immutable upload candidate

- Public item ID: `bcfdfkgonaljdogklcbopkpfflbicdol`
- File: `dist/rolesift-release.zip`
- Version: `0.1.38`
- Source commit: `641671ddeb51a9667ef1c651e7f78b3c7de39dc5`
- Source dirty when built: `false`
- File count: `45`
- SHA-256: `b2c1b52e8d41325f7f86b2fd371e608386ff1652d4d722fd3da5b29a5bc6714b`

Do not rebuild the archive merely because later audit-evidence commits exist. The metadata and hash above identify the browser-accepted candidate.

## Mandatory gates before clicking Submit for review

- [ ] `ROLESIFT_SUPPORT_EMAIL` is a monitored RoleSift-domain mailbox and the live `/api/supabase-config` response exposes it.
- [ ] `https://rolesift.com/site/privacy-policy.html` describes restricted/unknown third-party sites as paste-only, the approved RoleSift direct-scan flow, and the absence of optional third-party host access.
- [ ] The Store privacy URL is reachable while signed out.
- [ ] Permission explanations match `manifest.release.json`.
- [ ] The five 1280×800 PNGs under `chrome-web-store-assets/screenshots/store-ready/` have been reviewed at 100%.
- [ ] Listing, privacy, data-use, regions, and visibility fields have been reviewed against the exact ZIP.

Live check on 23 July 2026: the support email was empty and the public privacy notice still described opened/selected job-page capture. Uploading the ZIP as a saved draft is safe, but do not submit that draft for review until both are corrected.

## Latest external check

Read-only check on 23 July 2026:

- `https://rolesift.com/api/supabase-config`: HTTP 200; `supportEmail` is empty.
- `https://rolesift.com/site/privacy-policy.html`: HTTP 200; still describes opened/selected job-page capture and does not state the 0.1.38 paste-only restricted-site policy.
- Public Chrome Web Store item: HTTP 200; still shows version 0.1.4 and does not mention 0.1.38.

This proves that 0.1.38 has not been accidentally published. It cannot prove whether an authenticated dashboard draft has been uploaded or submitted for review.

## Dashboard submission evidence

- [ ] Existing public item selected; no new item was created.
- [ ] Dashboard accepted the ZIP and displayed version `0.1.38`.
- [ ] No unexpected permission or host-access warning appeared.
- [ ] **Automatically publish when approved** is unchecked.
- [ ] **Submit for review** was clicked.
- [ ] Dashboard status shows the item is in review or pending review.
- [ ] The current public version remains unchanged; no **Publish** action was used.

Submission timestamp (UTC):

Submitted by:

Dashboard status:

Evidence screenshot path:

Notes:
