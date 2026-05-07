# Current Issue Prompt

Implement a RoleSift collapsed overlay placement improvement:

1. Move the small collapsed RoleSift overlay tab higher than the bottom-right default so it sits above LinkedIn's standard messaging pop-up/tray.
2. Let users click and drag the collapsed tab across the screen, with bounds clamped to the visible viewport or preview host.
3. A normal click should still open the RoleSift panel, but dragging the tab should not accidentally open it after pointer release.

Implementation constraints:

- Keep the existing expanded-panel drag behaviour intact.
- Do not change scan logic, costs, auth, backend calls, or result rendering.
- Keep the collapsed tab usable on mobile and inside the RoleSift preview frame.
- Verify syntax/build with the existing project scripts.
