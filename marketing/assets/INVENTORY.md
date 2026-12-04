# Marketing asset inventory

Prepared 2 December 2026. All entries are drafts; no external publication approval is implied.

| Asset | Count | Authoritative source | Generated/use location | Status |
|---|---:|---|---|---|
| Educational full video scripts | 20 | `content/library-source.json`, V01–V20 | `generated/cards/V*.md` | Copy and shot lists complete; recording/review pending |
| Full product demonstration scripts | 10 | Same source, D01–D10 | `generated/cards/D*.md` | Current-release capture/acceptance gates explicit |
| Six-slide educational carousels | 10 | Same source, C01–C10 | `generated/cards/C*.md` | Full slide copy complete |
| Editable carousel SVG slides | 60 | Carousel source + offline renderer | `generated/carousels/C*/01.svg` through `06.svg` | Generated, bounds checked; founder review pending |
| Founder content ideas | 10 | Same source, F01–F10 | `generated/cards/F*.md` | Recording prompts, truth conditions and captions complete |
| Alternate advertising/organic hooks | 10 | Same source, H01–H10 | `generated/hook-variants.md` | Linked to full scripts; no paid test authorised |
| Full launch/introduction variations | 4 | Same source, L01–L04 | `generated/launch-drafts.md` | Prelaunch/beta/public/unsent outreach gates explicit |
| Editable production templates | 9 | `templates/*.svg` | Self-contained copies in `generated/templates/` | Title/end/frame/overlay/principle/carousel/feature/launch/thumbnail |
| Calendar | 30 relative days | `content/calendar.csv` | `generated/calendar.md` | 12 core posts, optional reuse and review days; unscheduled |
| Actual local UI screenshots | 2 current successful captures | `demos/capture.mjs` + `demos/fixtures.json` | `generated/captures/manual-paste-synthetic.png`, `quick-result-simulated.png` | Internal visual evidence only; synthetic and simulated labels |
| Accepted recorded AI result screenshots | 12 full-page + 3 viewport across 3 tiers | `demos/recorded-replay.mjs`, `demos/capture-recorded.mjs` | `generated/recorded-replay/captures/<run>/` | Unchanged accepted synthetic results; persistent offline replay label; founder approval pending |
| Searchable local library | 1 | `scripts/marketing.mjs` | `generated/index.html` | Offline, 50 production cards plus launch/hooks/calendar links |
| Recorded or narrated videos | 0 | — | — | Not claimed; founder recording/editing remains |
| Live AI product demonstrations | 0 | — | — | Not claimed; approved provider/QA evidence required |
| Measured campaign results | 0 rows | `reports/performance.csv` | `reports/performance-report.md` | Unmeasured, not zero performance |

The generated CSV inventory contains 121 rows: 50 production cards, 60 slide assets, nine templates and two aggregate copy documents. The source build manifest carries a SHA-256 of the authored content. Demo provenance separately records actual source hashes and the checked-out Git head; it is not a deployed-release hash.

Existing logo artwork comes from `src/assets/brand/rolesift-logo-light.png`. Source SVG templates reference it to avoid repeating large raster files in Git. Portable generated files embed that original artwork. Generated files and captures are ignored by Git and excluded from deployment; rebuild before use. No paid images, stock assets, competitor visuals or customer images were added.

Previous failed capture diagnostics remain in generated/captures/ for inspection and are not counted as successful assets. The successful result mock still displays unsupported-for-marketing default UI claims; see reports/VERIFICATION.md before any export.
