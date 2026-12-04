# RoleSift marketing preparation — draft workspace

Prepared 2 December 2026. This folder contains a usable first-month library and editable assets, not a claim that the product is launch-ready. Nothing here has been posted, scheduled, sent, advertised or connected to a paid service. All marketing commands are offline; they cannot call an AI provider or consume the separately authorised API budget.

## Start here

From the repository root, with the existing Node installation:

```sh
node marketing/scripts/marketing.mjs build
```

This single command validates the source, builds the local searchable library, generates production cards and editable carousel SVGs, and writes a report from the supplied aggregate performance CSV. Open `marketing/generated/index.html`, or run `node marketing/scripts/marketing.mjs serve` and visit `http://127.0.0.1:4717`. The local server serves only generated assets; it blocks network connections from the page. Stop with Ctrl-C.

The authored source is `content/library-source.json`. Edit that file and rebuild; generated files are intentionally ignored by Git and can be recreated. The complete spoken scripts and slide copy are source-controlled. Do not hand-edit generated outputs as the only copy of a change. The folder is excluded from deployment by the repository's `.vercelignore`; do not publish this internal draft gallery.

## Deliverables

| Deliverable | Location | Readiness |
|---|---|---|
| Positioning, audience hypotheses, voice, claim boundaries | `POSITIONING.md` | Draft for founder approval |
| Dated primary-source competitor and application-guidance research | `RESEARCH.md` | Observed claims separated from inference |
| 20 educational videos + 10 product demos, all fully scripted | `content/library-source.json`, generated `cards/` | Scripts ready to review; recordings/captures pending |
| 10 carousels × 6 slides | Source above; generated `carousels/` | 60 editable SVG assets; review before export |
| 10 founder content ideas with truth conditions | Source above; generated `cards/F*.md` | Founder supplies actual experiences where needed |
| 10 alternate hooks | Source above; generated `hook-variants.md` | No paid tests activated |
| 4 launch/introduction drafts | Source above; generated `launch-drafts.md` | Each has its own publication/status gate; outreach remains unsent |
| 30-day calendar, 12 core posts | `content/calendar.csv`, generated `calendar.md` | Relative preparation plan, not scheduled posts |
| Nine branded editable layouts | `templates/*.svg`, `templates/tokens.json` | Original RoleSift logo/tokens, no new brand |
| Synthetic data and actual-UI capture preparation | `demos/` | Original offline mock plus three accepted recorded-result replays; installed/current-production acceptance remains separate |
| Weekly workflow, six reusable agent instructions, experiments | `workflows/`, `reports/experiments.csv` | No background automation or posting authority |
| Aggregate performance tracker and descriptive report | `reports/performance.csv` | Blank: nothing measured or invented |
| Generated asset register and source hash | Generated `asset-inventory.csv`, `build-manifest.json` | Traceable to authored source |

No finished founder footage, voice recording, live-provider demonstration or rendered video export is claimed. Local HTML/SVG outputs are directly usable production assets. The original fixture is labelled simulated. The separate accepted-output viewer is labelled RECORDED AI RESULT · SYNTHETIC EXAMPLE · OFFLINE REPLAY; it demonstrates recorded content only, without repeating backend, account or billing operations. See `demos/CAPTURE.md` for `demo-recorded` and all-tier capture commands.

## Commands

```sh
node marketing/scripts/marketing.mjs validate
node marketing/scripts/marketing.mjs weekly 1
node marketing/scripts/marketing.mjs report
node marketing/scripts/marketing.mjs demo
node marketing/scripts/marketing.mjs serve
```

`weekly 1` prepares the first relative week and rebuilds the library. Weeks 1–5 are supported; the fifth includes the remaining two days. `report` uses only manually supplied aggregate rows. `demo` copies the actual local popup source into an isolated generated fixture, adds a prominent simulation label and disabled network behavior; see `demos/CAPTURE.md`. None of these commands starts a recurring task.

Optional draft campaign links:

```sh
node marketing/scripts/marketing.mjs url https://example.com/approved-page instagram initial_library v01
```

Replace the example destination with the founder-approved actual page. The command creates a URL string only; it does not visit it, validate availability or collect attribution. Use non-personal slugs. No advertising spend is authorised by creating a link.

See `HANDOVER.md` for the acquisition handover, capability/evidence boundary and common-question replies. `workflows/POST_LAUNCH.md` covers the low-overhead maintenance rhythm without activating recurring work.

## First founder review, in order

1. Approve or amend the promise and audience assumptions in `POSITIONING.md`.
2. Confirm the release/status and access destination. Keep public launch/install/pricing CTAs gated until the actual store/backend acceptance is complete.
3. Approve three initial educational scripts: V01, V02 and V03. They need original fictional examples and a recording, not a live customer account.
4. Record those in one batch; use the title, caption and end-card layouts. Supply true founder observations for F01 if desired.
5. Capture the released manual-paste/profile flows with synthetic data. Replace mock-only shots only after current-candidate QA, and preserve simulation labels if results remain mocked.
6. Review complete exports, sound-off captions, crop, claims and destination. Posting is a separate founder action; these tools never do it.
7. After any real posts, enter actual aggregate metrics with a consistent measurement window. Leave unmeasured values blank. Use the weekly report to choose the next three items.

## Product claims that remain gated

Current intended promise: understand the advert's requirements, relevant profile evidence and uncertainties before choosing a next step. Product scope is manual-paste Chrome extension plus reviewed web profile. Scan costs are 2/5/10 credits. The approved new-sale offer is Free plus £7.99/month Pro with 200 shared completed scans. Pricing copy remains withheld from publication until live availability and release approval are verified.

The current assessment policy distinguishes missing evidence from explicit incompatibility. It is specified prospectively in `docs/launch/ASSESSMENT_POLICY.md`; scripts do not certify that the runtime has passed that policy. Do not publish a mock outcome as evidence that it has. No hiring guarantees, unsupported accuracy/time-saving percentages, automatic job-page capture claims, fabricated customers, testimonials or founder stories.

`workflows/MEASUREMENT.md` records the current attribution limitation. Choosing a channel or persona is a testable hypothesis, not verified demand. All generated cards stay marked draft until a human approves the final export.
