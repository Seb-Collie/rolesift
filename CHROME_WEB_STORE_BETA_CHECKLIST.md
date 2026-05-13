# Chrome Web Store Private Release Checklist

RoleSift should ship to a private tester group or unlisted selective-access release first. Do not publish publicly until the student access, auth, scan, and credit flows have been observed end to end.

## Listing Basics

- Extension name: `RoleSift - AI Job-Fit Review`
- Short description: `Scan graduate and early-career job listings with Quick Check, Profile Match, and Application Strategy.`
- Distribution: unlisted selective-access release or private tester group.
- Privacy policy URL: `https://rolesift.com/site/privacy-policy.html`
- Support/contact: `https://rolesift.com/site/contact-support.html`; current beta support email placeholder from the public privacy notice is `sebcolliedog@gmail.com`.
- Private install URL: Chrome Web Store private/unlisted link coming soon.
- Supported browser for this release: desktop Google Chrome.
- Not claimed for this release: Edge, Brave, Opera, other Chromium-based browsers, Firefox, Safari, or mobile browsers until installation, auth, and scan QA are completed there.

## Browser Support

- Current support copy: `RoleSift currently supports Google Chrome.`
- Website Chrome users should see the normal `Add RoleSift to Chrome` CTA and Chrome Web Store link.
- Website non-Chrome and mobile users should see desktop-Chrome guidance instead of a misleading install button.
- Unpacked private QA folder: `dist/rolesift-private-test`.
- Chrome Web Store upload ZIP: `dist/rolesift-private-test.zip`.
- Release packaging command: `npm run package:extension:private`; it reruns the private build, validates the package, and writes the upload ZIP.

## Full Description Draft

RoleSift helps students and early-career applicants decide whether a job is worth more application time.

Use the extension on supported job pages or selected job advert text to run:

- Quick Check: fast triage, top signals, blocker, and next action.
- Profile Match: compares the role against your reviewed structured job-fit profile.
- Application Strategy: deeper strategy for priority roles, including risks, CV emphasis, and questions to check.

RoleSift is a decision-support tool. It does not guarantee interviews or job outcomes and is not a replacement for professional careers advice.

## Permissions Justification

- `storage`: stores local extension settings, backend URL, session state, and cached result metadata.
- `identity`: supports Chrome extension auth handoff and redirect handling for signed-in private testers.
- `activeTab`: lets the extension work with the current tab after the user clicks it.
- `scripting`: injects the RoleSift overlay when a supported page has not loaded it yet.
- `contextMenus`: adds "RoleSift: Scan selected job text" for unsupported pages where the user selects the job advert manually.
- `https://linkedin.com/jobs/*` and `https://www.linkedin.com/jobs/*`: scan visible LinkedIn Jobs listing text during private beta.
- `https://www.google.com/*` and `https://www.google.co.uk/*`: scan visible Google Search/Google Jobs listings during private beta; automatic content-script matches remain narrowed to `/search*`.
- `https://www.brightnetwork.co.uk/*` and `https://brightnetwork.co.uk/*`: scan visible Bright Network graduate job listings during private beta.
- `https://www.targetjobs.co.uk/*` and `https://targetjobs.co.uk/*`: scan visible targetjobs graduate job listings during private beta.
- `https://www.prospects.ac.uk/*` and `https://prospects.ac.uk/*`: scan visible Prospects graduate job listings during private beta.
- `https://www.milkround.com/*` and `https://milkround.com/*`: scan visible Milkround graduate job listings during private beta.
- `https://rolesift.com/*` and `https://www.rolesift.com/*`: sync signed-in RoleSift web sessions to the extension and call authenticated account, profile, and scan APIs.
- No `<all_urls>`, localhost, `127.0.0.1`, Edge, Firefox, Safari, mobile, or non-Chrome browser permissions are requested for this private Chrome release.

## Assets Needed

- Extension icons: generated in `src/icons/` and included in the extension package.
- Chrome Web Store screenshots:
  - popup logged-out state
  - popup logged-in scan choices
  - before-scan decision prompt
  - Quick Check result
  - Profile Match or Application Strategy result
  - profile-required/error state
- Optional promo tile after private-release copy is final.

## Tester Instructions

Provide testers with:

1. private install link or approved private build;
2. RoleSift account URL;
3. test account instructions if using shared testers;
4. profile setup instructions;
5. supported page examples;
6. known limitation: PDF CV upload is best-effort; paste/TXT is most reliable;
7. known browser scope: install and scan QA must use desktop Google Chrome;
8. access request route: `/site/contact-support.html#request-access` or `mailto:sebcolliedog@gmail.com` with subject `RoleSift private beta access request`;
9. issue report route: `/site/contact-support.html` or `mailto:sebcolliedog@gmail.com` with subject `RoleSift beta issue report`, with secrets and private CV details redacted.

## Pre-Submission Checks

- `npm run check`
- `npm run build:extension:private`
- `npm run validate:extension`
- `npm run package:extension:private` only when preparing the Chrome Web Store ZIP
- Fresh install from the ZIP or unpacked folder in desktop Google Chrome.
- Log in from extension/options.
- Confirm no API keys, `.env` files, `node_modules`, source maps, or raw test data are included in the ZIP.
- Confirm Quick Check, Profile Match, and Application Strategy show 2/5/10 credit costs before scanning.
- Confirm answering the before-scan decision question does not auto-start a scan.
- Confirm result sections do not show `[object Object]`.
- Confirm failed scans show safe errors and do not claim credits were charged.

## Private Package QA Run - 2026-05-12

Status: **release blocked**. Packaging and static/security checks passed, and one auth/CORS release blocker was fixed, but real Chrome manual install/auth/live job-site scan QA is still incomplete.

### Package Build Evidence

- Built private package with `npm run build:extension:private`.
- Built Chrome Web Store ZIP with `npm run package:extension:private`.
- Artifact folder: `dist/rolesift-private-test`.
- Artifact ZIP: `dist/rolesift-private-test.zip`.
- ZIP SHA-256: `5cbfcec54e75db9c0610225d12046e6b141c1ad0bcf08c2fb09dffbb0b93cdcd`.
- `npm run validate:extension` passed against `dist/rolesift-private-test`.
- Generated `dist/rolesift-private-test/manifest.json` is copied from `manifest.private-test.json`, uses MV3, version `0.1.14`, production RoleSift origins, production job-site host permissions, and no localhost host/content permissions.

### Package Content Review

- `unzip -l dist/rolesift-private-test.zip` showed 76 packaged entries.
- No `.env*`, `.DS_Store`, `node_modules`, `package.json`, `package-lock.json`, `__tests__`, `fixtures`, or `*.map` files were present in the package folder.
- Secret-pattern scan of the packaged folder returned no matching paths for service-role, Stripe secret, OpenAI, Anthropic, Databricks, DB URL, private-key, or `process.env` patterns.
- Source map references were not found in the package.
- Local secrets and `.DS_Store` files exist outside the package and were not printed; they were excluded from the generated ZIP.

### Manifest And Permissions Review

- Requested extension permissions: `storage`, `identity`, `activeTab`, `contextMenus`, `scripting`.
- Host permissions are limited to LinkedIn Jobs, Google Search/Jobs, Bright Network, targetjobs, Prospects, Milkround, and RoleSift origins; no `<all_urls>` permission is present.
- Automatic content scripts run on LinkedIn Jobs, Google Search/Jobs, Bright Network, targetjobs, Prospects, Milkround, and RoleSift site auth/profile-context pages.
- The context-menu selected-text path can inject on arbitrary `http`/`https` pages only after user action.
- Backend remains source of truth for auth, account status, scan authorization, scan costs, and credit deduction.

### Fix Applied During QA

- Fixed private-extension CORS handling so production can allow explicitly configured private Chrome extension origins and `ROLESIFT_EXTENSION_IDS` while still rejecting arbitrary Chrome extension origins.
- Files changed: `api/cors.js`, `scripts/smoke-api.js`, `scripts/audit-env.js`.
- Targeted check now allows `chrome-extension://acbejamelfjgaknicnlfpdnlbffggfgi` when explicitly configured.
- `npm run test:message-boundaries` passed after the fix.

### Automated Validation Evidence

- `npm run check` passed.
- `npm run test:message-boundaries` passed.
- `npm run test:scan-validation` passed.
- `npm run test:invite-codes` passed.
- `npm run test:universal-extraction` passed.
- `npm run test:long-page-extraction` passed.
- `npm run test:profile-summary` passed.
- `npm run test:cv-update-flow` passed.
- `npm run test:scan-calibration` passed.
- `npm run smoke` passed 45/45.
- `npm run env:audit` passed with 21 pass, 2 warnings, 0 failures. Warnings were local/server-only `SUPABASE_DB_URL` presence and legacy Stripe price env names.
- `npm run verify:supabase` initially failed under sandboxed network, then passed with network access: 189 pass, 0 warnings, 0 failures.
- `npm run rls:test` was not runnable because `ROLESIFT_USER_A_TOKEN` and `ROLESIFT_USER_B_TOKEN` are not configured for two disposable users.

### Manual Chrome QA Attempt

- Attempted to launch a temporary Chrome profile with the packaged extension loaded from `dist/rolesift-private-test`.
- Browser under test: Chrome `148.0.7778.97`.
- Command-line extension loading did **not** install the extension in this Chrome build. Opening `chrome-extension://acbejamelfjgaknicnlfpdnlbffggfgi/src/popup/popup.html` returned `ERR_BLOCKED_BY_CLIENT`.
- Retried with `--enable-unsafe-extension-debugging`; the extension page was still blocked.
- This does **not** count as a completed manual install. Use the real desktop Chrome `chrome://extensions` > Developer mode > Load unpacked flow, or a Chrome-for-Testing build that still supports automated extension loading.

### Manual QA Still Required Before Wider Release

- Fresh manual install in desktop Google Chrome from the unpacked private package or uploaded private Chrome Web Store item.
- Open extension popup while signed out.
- Start secure login from the extension and complete login.
- Confirm redirect returns to the extension context and account status refreshes.
- Test one valid invited/private-access account.
- Test one signed-in account without access and confirm the access-code flow.
- Confirm stale cached access-blocked state clears after successful access/login.
- Test live LinkedIn job page.
- Test at least one additional supported production job site from the manifest.
- Test unsupported/non-job page safe failure with no intrusive UI.
- Confirm public install CTAs link to Chrome Web Store in desktop Chrome and show desktop-Chrome guidance on mobile/non-Chrome browsers.
- Confirm Quick Check, Profile Match, and Application Strategy display `2/5/10` costs before scanning.
- Run allowed scan levels if credits permit.
- Confirm scan request reaches backend and successful result renders without `[object Object]`.
- Confirm failed scan shows a safe useful error and does not claim credits were charged.
- Confirm credit deduction/admin ledger matches actual scan level.
- Confirm navigation between job posts does not break the overlay.
- Capture/update Chrome Web Store screenshots and private listing evidence.
