# Permission explanations

- `storage`: retain the minimum extension session, preferences, safe scan handoff state, and cached account status across MV3 worker restarts.
- `identity`: run the Chrome Identity web-auth callback and validate the extension login state.
- `tabs`: identify the active tab and detect navigation so a result is never attached to the wrong role.
- `activeTab`: inspect the page only after the user invokes RoleSift.
- `contextMenus`: expose the explicit user-invoked RoleSift scan entry point.
- `scripting`: inject the packaged extractor into the active page after the user starts a scan.
- `sidePanel`: display the RoleSift decision interface in Chrome's side panel.
- `https://rolesift.com/*` and `https://www.rolesift.com/*`: authenticate with and call the RoleSift service.
- Optional `http://*/*` and `https://*/*`: requested per origin when the user elects to scan a page outside the built-in supported flow; denial leaves manual paste available. This is not always-on access.
