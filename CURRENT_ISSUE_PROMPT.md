# Current Issue Prompt

Improve the colourway of the pages reached from the top navigation dropdowns so they feel consistent with the RoleSift homepage and new logo.

Scope:
- RoleSift dropdown routes: Features, Trust and Security, Pricing.
- Log in/profile dropdown routes: Log in, Create account, Dashboard, Complete profile/setup, Beta feedback, Settings, Extension Options.
- Shared legal/support pages can inherit the improved global styling if they use the same site components.

Goals:
1. Make dropdown destination pages feel like part of the same premium RoleSift product as the homepage.
2. Align page surfaces with the new logo colourway: deep navy, electric blue, cyan, violet, and controlled purple accents.
3. Improve the dropdown menu styling itself so the route transition feels intentional.
4. Keep the pages readable, calm, and SaaS-like rather than overly decorative.
5. Preserve all existing routes, auth logic, payment identifiers, checkout behaviour, dashboard data loading, extension links, and legal content.
6. Avoid new dependencies, environment variables, fake claims, or content rewrites beyond small visual/supporting copy changes if needed.

Implementation notes:
- Prefer shared CSS changes in `site/site.css` over repeating page-specific overrides.
- Keep landing page behaviour intact; the homepage can retain its current layout while sharing the new brand tokens.
- Use the final `src/assets/brand/rolesift-icon-128.png`, favicon, and brand colours.
- Make primary actions, cards, top navigation, dropdowns, auth panels, dashboard panels, setup panels, and pricing hero visually consistent.
- Respect responsive layouts and reduced-motion rules.

Verification:
- Run `npm run check`.
- Run `npm run build:extension:private`.
- Verify representative dropdown destination pages serve locally: `features.html`, `trust-security.html`, `pricing.html`, `login.html`, `create-account.html`, `dashboard.html`, `setup.html`, `settings.html`, and `extension-options.html`.
