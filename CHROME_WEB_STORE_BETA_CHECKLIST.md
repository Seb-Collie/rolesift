# Chrome Web Store Beta Checklist

RoleCheck should ship as an unlisted or private beta first. Do not publish publicly until the student beta flow has been observed end to end.

## Listing Basics

- Extension name: `RoleCheck - AI Job-Fit Review`
- Short description: `Scan graduate and early-career job listings with Quick Check, Profile Match, and Application Strategy.`
- Distribution: unlisted beta or private tester group.
- Privacy policy URL: `https://rolecheck-five.vercel.app/site/privacy-policy.html`
- Support/contact: use the support email or contact page listed on the RoleCheck site.
- Beta install URL: Chrome Web Store beta link coming soon.

## Full Description Draft

RoleCheck helps students and early-career applicants decide whether a job is worth more application time.

Use the extension on supported job pages or selected job advert text to run:

- Quick Check: fast triage, top signals, blocker, and next action.
- Profile Match: compares the role against your reviewed structured job-fit profile.
- Application Strategy: deeper strategy for priority roles, including risks, CV emphasis, and questions to check.

RoleCheck is a decision-support tool. It does not guarantee interviews or job outcomes and is not a replacement for professional careers advice.

## Permissions Justification

- `storage`: stores local extension settings, backend URL, session state, and cached result metadata.
- `activeTab`: lets the extension work with the current tab after the user clicks it.
- `scripting`: injects the RoleCheck overlay when a supported page has not loaded it yet.
- `contextMenus`: adds "RoleCheck: Scan selected job text" for unsupported pages where the user selects the job advert manually.
- Host permissions: limited to supported job sites and the RoleCheck web app/backend.

## Assets Needed

- Extension icons: generated in `src/icons/` and included in the extension package.
- Chrome Web Store screenshots:
  - popup logged-out state
  - popup logged-in scan choices
  - before-scan decision prompt
  - Quick Check result
  - Profile Match or Application Strategy result
  - profile-required/error state
- Optional promo tile after beta copy is final.

## Tester Instructions

Provide testers with:

1. beta install link or approved private build;
2. RoleCheck account URL;
3. test account instructions if using shared testers;
4. profile setup instructions;
5. supported page examples;
6. known limitation: PDF CV upload is best-effort; paste/TXT is most reliable.

## Pre-Submission Checks

- `npm run check`
- `npm run build:extension:private`
- `npm run package:extension:private`
- Fresh install from the ZIP or unpacked folder.
- Log in from extension/options.
- Confirm no API keys, `.env` files, `node_modules`, source maps, or raw test data are included in the ZIP.
- Confirm Quick Check, Profile Match, and Application Strategy show 2/5/10 credit costs before scanning.
- Confirm answering the before-scan decision question does not auto-start a scan.
- Confirm result sections do not show `[object Object]`.
- Confirm failed scans show safe errors and do not claim credits were charged.
