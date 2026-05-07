# Current Issue Prompt

Implement a RoleSift overlay drag stability fix:

1. Fix the console error shown on LinkedIn: `Uncaught (in promise) Error: Extension context invalidated` from `src/content/index.js` during overlay drag, especially around `applyPanelPosition(panel)`.
2. If Chrome invalidates the extension context while old page listeners are still active, the drag handlers should clean up their pointer listeners and stop quietly.
3. Keep the collapsed tab drag and expanded panel drag behaviour intact for normal sessions.

Implementation constraints:

- Keep the existing expanded-panel drag behaviour intact.
- Keep the collapsed tab drag behaviour intact.
- Do not change scan logic, costs, auth, backend calls, or result rendering.
- Verify syntax/build with the existing project scripts.
