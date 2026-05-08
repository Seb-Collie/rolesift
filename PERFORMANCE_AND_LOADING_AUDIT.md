# RoleSift Performance and Loading Audit

## Summary

This pass focused on the website and extension paths that made RoleSift feel slow before a scan could start.

The largest extension issue was that the popup waited for a full background bootstrap, including a live `/api/account-status` call, before rendering the usable state. If that API call was slow, misrouted, timed out, or returned HTML, the popup collapsed into a generic unavailable state.

The largest website issue was that marketing pages waited for account/navigation enrichment at the end of the shared page bootstrap. That auth enrichment is useful, but it is not needed for the first render of public pages.

## Root Causes Found

- Popup startup blocked on a live account-status request.
- Account-status fetches had no timeout or retry policy.
- Non-JSON API responses were silently treated as generic failures.
- Packaged extension installs could retain stale local backend URLs even though private-test/store manifests do not request localhost permissions.
- The popup rendered one generic unavailable message for sign-in, backend, timeout, and non-JSON cases.
- Public pages ran profile-menu/account enrichment as part of the awaited DOMContentLoaded chain.
- The content overlay waited for extension bootstrap before detecting the job and rendering its shell.

## Fixes Made

- Popup shell now renders immediately.
- Background bootstrap returns recent cached account status first when available.
- Fresh account status refreshes in the background and updates the popup when it arrives.
- Account-status requests now use timeout handling and one retry.
- API client now detects non-JSON responses and reports a routing/base-URL error.
- Packaged extension builds now migrate stale local backend URLs back to production when localhost permissions are not present.
- Popup account states now distinguish signed out, checking, timeout, non-JSON, backend unavailable, and successful account states.
- Public marketing nav/profile enrichment no longer blocks initial page rendering.
- The content overlay now detects the current job and renders first, then updates plan/credit metadata after bootstrap refreshes.
- `/api/account-status` has opt-in development timing logs through `ROLESIFT_DEBUG_TIMING=true`.

## Remaining Bottlenecks

- Account-status still performs multiple Supabase reads. It is acceptable for beta, but the next scale step is to consolidate account summary reads into one database function or cached view.
- The shared website `site/app.js` is still large and loaded on many public pages. A future split between marketing-only JS and authenticated-app JS would improve first-load performance.
- The extension still injects content scripts on supported pages if the content script does not respond. That is necessary for reliability, but job detection should stay lightweight and avoid full extraction until scan time.

## Manual Verification

Recommended manual checks:

1. Open the homepage and confirm content paints before account/nav enrichment completes.
2. Clear extension storage, open the popup, and confirm the signed-out state appears quickly.
3. Log in on `https://rolesift.com`, open the dashboard once, then open the extension popup and confirm plan/credits load.
4. Temporarily set a bad backend URL and confirm the popup shows a specific controlled error.
5. Temporarily block network and confirm cached account data appears when available.
