# RoleSift Logo Alignment Fix Prompt

You are working on the RoleSift website and extension branding surfaces.

Task: fix the RoleSift stacked-card logo/icon optical alignment wherever it appears in the navbar or compact brand lockup, without changing the approved logo artwork, recolouring it, stretching it, or disrupting production flows.

Requirements:
- Product name is RoleSift. Do not use RoleCheck, RoleChecker, RoleShift, rolecheck, or roleshift in user-facing UI.
- Diagnose the true source path before editing; do not patch generated output only.
- Preserve auth, scan, Supabase, Stripe, extension packaging, and routing behaviour.
- Use the final stacked-card RoleSift asset already in the repo.
- Confirm the rendered homepage mark visually matches the approved main logo asset, not a CSS-created variant with an extra tile, recolour, or background treatment.
- Keep the brand link accessible with `aria-label="RoleSift home"`.
- Fix the visual centering by adjusting layout/CSS around the asset first. Only regenerate image assets if the source image itself has asymmetric transparent padding that cannot be corrected cleanly.
- Ensure hover/focus states preserve the same optical offset and do not cause the logo to jump.
- Verify the change survives `npm run build:vercel`.
- Check desktop, tablet, and narrow mobile brand lockups for clipping, overflow, and alignment.
- Do not expose secrets, commit `.env` files, or make destructive changes.

Implementation guidance:
- Inspect `.brand`, `.brand-icon`, mobile media queries, and any shared brand mark classes.
- Prefer a small optical translation and balanced brand-chip padding over broad markup churn.
- If CSS backgrounds, shadows, border radii, or padding make the approved icon look like a different asset, remove those treatments from the logo image itself and keep polish on the surrounding brand link instead.
- Keep the navbar compact and aligned with the existing premium SaaS style.
- After editing, run syntax/build checks and visually verify the local page.
