# Permission explanations

- `storage`: retain the minimum extension session, preferences, safe scan handoff state, and cached account status across MV3 worker restarts.
- `identity`: run the Chrome Identity web-auth callback and validate the extension login state.
- `activeTab`: identify the active tab after the user opens RoleSift so the extension can choose the safe direct-scan or manual-paste workflow.
- `scripting`: inject the packaged extractor only after an explicit scan action on a RoleSift-approved direct-scan page. Restricted and unknown third-party sites remain paste-only.
- `sidePanel`: display the RoleSift decision interface in Chrome's side panel.
- `https://rolesift.com/*` and `https://www.rolesift.com/*`: authenticate with and call the RoleSift service.

The 0.1.38 public package does not request `tabs`, `contextMenus`, clipboard access, optional host permissions, or always-on access to third-party job sites.
