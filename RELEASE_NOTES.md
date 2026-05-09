# RoleSift Release Notes

## 0.1.8

- Extension login callbacks now return a short-lived backend exchange code instead of Supabase tokens in the Chromium redirect URL.
- Website-localStorage session syncing into the extension is disabled; the background Chrome Identity flow is the extension auth authority.
- Added the server-side `EXTENSION_AUTH_CODE_SECRET` placeholder for encrypting extension auth exchange codes.

## 0.1.7

- Extension login now uses Chrome's secure web auth flow, returning to the original job tab after RoleSift web login or account creation.
- Popup and options account access no longer collect passwords inside the extension; the extension stores only the minimum Supabase session needed for backend-verified scans.

## 0.1.6

- Long job pages are cleaned, deduplicated, and safely trimmed to the most relevant job advert content before scanning.
- The overlay now shows a subtle notice when a long page is trimmed, and only blocks scanning if RoleSift cannot isolate usable advert text.

## 0.1.5

- Quick Scan results now show locked deeper-scan tabs so users can see which Profile Match and Application Strategy insights are available before upgrading scan depth.
- Locked result tabs include accessible lock states, explanatory copy, and deeper-scan CTAs without exposing gated analysis content.

## 0.1.4

- Extension refreshes detected job metadata when the active tab, URL, or job-board DOM changes.
- Scan feedback form collapses after a successful submission and shows a confirmation.
- Extension popup, options page, overlay, and loading mark now use the shared RoleSift logo asset.
- Homepage deeper-scan example tabs are clickable and focus the matching insight card.
- Account and dashboard summary cards wrap long values such as email addresses inside their card boundaries.
