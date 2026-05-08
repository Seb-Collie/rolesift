# RoleSift Account Status and Extension Auth

## Current Architecture

RoleSift uses the website login session as the source of truth, then syncs that session into the Chrome extension through the `siteAuthBridge` content script on `https://rolesift.com`.

The extension cannot directly read normal website `localStorage` from its popup or background service worker. Instead:

1. The user logs in on `https://rolesift.com`.
2. The website stores the Supabase session in site storage.
3. `src/content/siteAuthBridge.js` runs on RoleSift pages and sends the safe session payload to the extension background script.
4. `src/background/index.js` stores the session in `chrome.storage.local`.
5. The popup/background use the access token to call `/api/account-status`.

If the user logs in on the website but has not loaded a RoleSift page with the extension installed/enabled, the extension may still need the user to open the login/dashboard page once so the bridge can sync the session.

## API Base URL

The production API base URL is defined in:

- `src/lib/shared.js` as `PRODUCTION_APP_URL`

For production and private-test builds, the intended backend is:

- `https://rolesift.com`

Development builds may use:

- `http://127.0.0.1:4173`

Private-test and store-style manifests do not request localhost host permissions. If a packaged build still has an old local backend URL in extension storage, the background script now migrates that URL back to production automatically.

## Account Status Response Flow

The popup requests `GET_BOOTSTRAP` from the background script.

The background script now:

- loads profile/auth/local credits immediately,
- returns a recent cached account-status payload when available,
- refreshes `/api/account-status` in the background,
- broadcasts `ROLESIFT_ACCOUNT_STATUS_UPDATED` to an open popup,
- times out slow account-status bootstrap work rather than blocking the popup shell.

The popup then requests `REFRESH_ACCOUNT_STATUS` if the background is still refreshing.

Expected account-status response fields include:

- `planKey`
- `planDisplayName`
- `creditsRemaining`
- `weeklyCreditLimit`
- `allowed_scan_types`
- `scan_costs`
- `subscription_status`
- beta/private-beta fields where applicable

## User-Facing States

The popup should map backend/auth conditions to clear states:

- `AUTHENTICATION_REQUIRED`: show sign-in messaging.
- `BACKEND_URL_MISSING`: prompt the user to check extension settings.
- `ACCOUNT_STATUS_REFRESHING`: show "Checking account...".
- `REQUEST_TIMEOUT`: show a temporary timeout message and allow retry.
- `NON_JSON_RESPONSE`: explain that the API URL/routing is wrong.
- `BACKEND_UNAVAILABLE`: show a connection/retry message.
- successful account status: show plan and credits.

Avoid showing the generic "Account status unavailable" unless no more specific cause is known.

## Troubleshooting

If a signed-in user still sees account-status problems:

1. Open `https://rolesift.com/site/dashboard.html` once with the extension enabled so the site auth bridge can sync the session.
2. Open extension options and confirm the backend URL is `https://rolesift.com`.
3. Reload the extension if it was updated while a RoleSift or job-board page was already open.
4. Check that `/api/account-status` returns JSON, not an HTML page.
5. Confirm Vercel env vars for Supabase are set in production.

