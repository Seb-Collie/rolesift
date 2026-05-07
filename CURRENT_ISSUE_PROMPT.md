# Current Issue Prompt

Implement the new RoleSift logo and loading identity across the website and Chrome extension.

Reference direction:
- Use the supplied logo image as the brand direction: deep navy base, electric blue/cyan/purple gradients, stacked cards, and the four-point star cutout on the front card.
- Keep the existing RoleSift name and product positioning, but make the visual identity feel closer to the supplied logo.
- Use the small app-icon version from the reference for compact logo placements.
- Use the star/card symbol as the animated loading symbol during scans, loading states, and extension UI waiting states.

Goals:
1. Replace the old single-letter `R` mark in website navigation, extension popup, extension options, LinkedIn overlay, favicon, and generated extension icons.
2. Add reusable logo assets rather than pasting the supplied raster image into every surface.
3. Keep the website colourway aligned with the reference: navy, blue, cyan, violet, and controlled purple accents.
4. Preserve the current product copy, routes, auth, payments, dashboard, extension scan behaviour, and privacy/legal pages.
5. Update scan/loading affordances so the RoleSift star/card mark animates instead of generic circular spinners where practical.
6. Keep all assets lightweight and local. Do not add new dependencies or environment variables.
7. Preserve accessibility: decorative marks should be `aria-hidden`, and text labels should remain available where needed.

Implementation notes:
- Prefer SVG/CSS for website and extension UI marks.
- Continue using generated PNGs for Chrome manifest icons.
- If backend/payment identifiers exist, do not touch them.
- Keep changes scoped and easy to review.
- Verify with `npm run check` and `npm run build:extension:private`.
