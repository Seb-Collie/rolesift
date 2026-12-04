# Carousel production

The ten authoritative six-slide carousels are C01–C10 in `../content/library-source.json`. Run `node marketing/scripts/marketing.mjs build` from the repository root to produce all 60 editable SVGs in `marketing/generated/carousels/` and corresponding production cards. Generated files are not a second source of truth.

Use `../templates/carousel-master.svg` to inspect the reusable layout. The renderer preserves editable text, the existing RoleSift logo, draft marking and numbered slides. Keep copy within its wrap/line-count limits, then inspect real browser rendering at phone size. The 2 December 2026 pass found no out-of-bounds text across all 60 slides; edits require a new check.

No carousel has been posted, scheduled or measured. Product-specific C06/C07 copy remains gated on the approved release and current commercial/privacy information. All sets need founder editorial approval before an exported posting asset is final.
