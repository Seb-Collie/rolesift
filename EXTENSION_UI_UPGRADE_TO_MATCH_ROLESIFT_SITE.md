# Extension UI Upgrade To Match RoleSift Site

## Summary

The Chrome extension UI was refreshed to better match the current RoleSift website style: premium student-focused SaaS copy, a stronger RoleSift brand lockup, rounded cards, softer shadows, clear scan-depth cards, and verdict-led overlay states.

## Files Changed

- `manifest.json`
- `manifest.private-test.json`
- `src/popup/popup.html`
- `src/popup/popup.css`
- `src/popup/popup.js`
- `src/content/index.js`
- `src/options/options.css`

## Visual System Changes

- Added a stronger dark RoleSift header treatment with the compact `R` mark.
- Matched site-style rounded cards, soft shadows, clean spacing, and blue/green accent treatment.
- Made scan-depth cards clearer and more benefit-led:
  - Quick Check: fast triage
  - Profile Match: saved profile comparison
  - Application Strategy: roles worth tailoring properly
- Improved button hierarchy for primary scan actions and secondary app links.
- Added clearer focus states and preserved reduced-motion behaviour.

## Extension UI States Improved

- Popup first impression now reads as a compact RoleSift control panel.
- Popup includes current-tab guidance, visible credit/account state, scan-depth selection, dashboard/profile/pricing actions, and the decision-aid disclaimer.
- Overlay loading state now uses sharper copy: “Checking fit, blockers, and the next action.”
- Overlay empty state now sets expectations around graduate schemes, internships, and entry-level roles.
- Overlay no-job error now gives a concrete recovery path: select the job description text and scan again.
- Overlay result cards and scan controls received the same visual polish without changing scan logic.

## Icons And Assets

No icon asset replacement was required in this pass. Existing raster icons use the `R` mark and do not contain old text branding.

## Old Brand References

No old-brand or incorrect-name references should remain in the user-facing extension UI. Any legacy backend/storage compatibility is handled in code without showing old branding to users.

## Testing Completed

- `npm run check`
- `npm run build:vercel`
- `npm run build:extension:private`
- `npm run package:extension:private`

## Remaining TODOs

- Manually load `dist/rolesift-private-test` in Chrome and inspect:
  - signed-out popup
  - signed-in popup
  - job detected overlay
  - selected-text fallback
  - Quick Check result
  - Profile Match result
  - Application Strategy result
  - insufficient credits state
- Capture updated Chrome Web Store screenshots after verifying the packaged extension.
