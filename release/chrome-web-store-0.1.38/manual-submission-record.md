# Manual submission record — 0.1.38

## Immutable upload candidate

- Public item ID: `bcfdfkgonaljdogklcbopkpfflbicdol`
- File: `dist/rolesift-release.zip`
- Version: `0.1.38`
- Source commit: `9a8de3887b3d3005bea5e60d4e12c858fb00f7b9`
- Source dirty when built: `false`
- File count: `45`
- SHA-256: `4e296d4708aa097757f5d8c3116a92f9385ec74286c6c6055dadb753e2ad8fbe`

Do not rebuild the archive merely because later audit-evidence commits exist. The metadata and hash above identify the privacy-remediated candidate. Exact-package Chrome acceptance is still required before submission.

Package-content check on 23 July 2026: Chrome for Testing loaded the generated `dist/rolesift-release` contents at the fixed public extension ID, showed `v0.1.38`, and confirmed the pre-scan disclosure and Privacy Notice control are present. Stable Google Chrome blocked command-line loading of the unpacked directory, so the remaining exact-ZIP acceptance step is the user's normal manual Chrome upload/install workflow.

## Mandatory gates before clicking Submit for review

- [ ] The live `/api/supabase-config` response exposes the monitored support mailbox `support@rolesift.com`.
- [ ] `ROLESIFT_PRIVACY_CONTROLLER_NAME` contains the controller's full legal name and the live public config exposes it.
- [ ] `ROLESIFT_PRIVACY_CONTROLLER_ADDRESS` contains the controller's postal address and the live public config exposes it.
- [ ] `https://rolesift.com/site/privacy-policy.html` describes restricted/unknown third-party sites as paste-only, the approved RoleSift direct-scan flow, and the absence of optional third-party host access.
- [ ] The Store privacy URL is reachable while signed out.
- [ ] Permission explanations match `manifest.release.json`.
- [ ] The five 1280×800 PNGs under `chrome-web-store-assets/screenshots/store-ready/` have been reviewed at 100%.
- [ ] Listing, privacy, data-use, regions, and visibility fields have been reviewed against the exact ZIP.

Live check on 23 July 2026: the support email and both controller fields were empty in public config, while the public privacy notice was dated 4 May 2026 and exposed a personal Gmail address. Uploading the ZIP as a saved draft is safe, but do not submit it for review until the privacy website and production configuration are corrected.

Source update on 24 July 2026: support, privacy, terms, trust/security, cancellation, refund, Chrome Store checklist, and configuration guidance now identify `support@rolesift.com`. Production still requires deployment and a fresh live check before this gate can be marked complete.

## Safe production-policy update

Read-only Vercel inspection on 23 July 2026 identified:

- Production project: `rolesift` (`prj_SuAVIlx9U54lkPR2f8gvzBeiEDZt`)
- Current production deployment: `dpl_9XbJzDRpweRzrw8NLFVpcmY5Zqv9`
- Current production source commit: `f54f4511ecfd87756fe5ff2abffda2968d8b7b57`
- Current production branch: `main`

Do not deploy the scanner branch wholesale to fix the privacy notice. That branch also contains billing code and the unapplied `20260722210000_complete_billing_lifecycle.sql` migration.

The safe release path is a production patch based on `f54f4511ecfd87756fe5ff2abffda2968d8b7b57` that changes only the extension-data wording in:

- `site/privacy-policy.html`
- `site/security.html`
- `site/trust-security.html`

Previously prepared narrow wording hotfix:

- Branch: `agent/store-policy-hotfix`
- Commit: `498b039dde4c636612d3c62800c0d3da191e13a3`
- Diff: three static HTML files, six insertions, six deletions
- Validation: clean whitespace check; no stale opened/selected-page or context-menu/third-party-host wording remains in the three policy pages

That earlier hotfix is no longer sufficient for the full privacy remediation. The complete source state is commit `9a8de3887b3d3005bea5e60d4e12c858fb00f7b9` (privacy implementation commits `ed1947e` and `9a8de38`); it must be isolated and previewed against production commit `f54f4511ecfd87756fe5ff2abffda2968d8b7b57` before promotion so unrelated billing and database work is excluded.

## Latest external check

Read-only check on 23 July 2026:

- `https://rolesift.com/api/supabase-config`: HTTP 200; `supportEmail`, `privacyControllerName`, and `privacyControllerAddress` are empty while invite-only signup remains enabled.
- `https://rolesift.com/site/privacy-policy.html`: HTTP 200; dated 4 May 2026, exposes a personal Gmail address, and still describes stale opened/selected job-page capture.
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
