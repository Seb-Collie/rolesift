# Measurement contract — no invented funnel

Prepared 2 December 2026. `site/app.js` currently dispatches a local `rolesift:analytics` browser event through `trackRoleSiftEvent`. This marketing work has not verified a durable event collector, consent-aware campaign persistence, cross-device identity, payment attribution or a reporting warehouse. The default cookie preferences leave optional analytics and marketing disabled. A UTM string alone does not implement any of those capabilities.

## Available now

Enter aggregate platform statistics manually in `reports/performance.csv`. Use one row per content/platform/publication/window. Set `window_hours` consistently (for example, 168 hours after publication). Leave unavailable numbers blank; zero means the source actually reported zero. Do not record usernames, emails, raw comments, CV text, account identifiers or link tokens.

`node marketing/scripts/marketing.mjs report` derives only row-level saves per 1,000 views and completion rate when the source supplies both numerator and denominator. It does not infer missing denominators, join users across systems or report statistical winners. Source platform definitions can differ; note changes in `notes`.

The CSV has conversion columns for future verified aggregates. Leave them blank today. If supplied later, `attribution_basis` must name the verified method and window, e.g. an approved aggregate cohort export. Never infer paid conversions from link clicks or attribute all new subscribers to a post published the same day. Do not enter spend unless actually incurred; nothing in this workflow purchases media.

## Interface requested for future implementation — not implemented here

| Event | Proposed meaning | Required acceptance before marketing reports it |
|---|---|---|
| approved landing visit | Visit with permitted campaign attribution | Consent design, bot treatment, retention, destination and deduplication documented |
| signup completed | Account creation completed, not button clicked | Actual auth success; no email/PII in marketing event payload |
| profile reviewed and saved | User-reviewed structured profile saved successfully | Server confirmation; no raw CV or profile content in payload |
| first successful scan | First saved, settled successful scan | Stable event ID; retry deduplication; no failed scan counted |
| paid conversion | Verified first paid subscription transaction | Server-side verified payment event; refunds/trials/cancellations defined; aggregate-only reporting |

Implementation belongs to the product/analytics owner after an explicit scope decision. Marketing code does not add tracking or change consent. Reconcile actual event definitions against the current runtime; these names are proposed meanings, not existing installed event names.

## Weekly decision method

1. Read the source platform aggregates at a comparable age. Record raw counts and missing values.
2. Look for relevant questions and saves before optimising raw views. Summarise questions without personal data.
3. Compare one planned change at a time where possible. Format changes and audience/distribution differences are confounders.
4. For small samples, report “inconclusive” and retain the counts. There is no arbitrary minimum here that makes a noisy result statistically valid.
5. Select the next three low-cost concepts based on descriptive evidence and the founder's capacity. Do not activate spend or declare ROI without a separate approved budget and verified conversion data.

`reports/experiments.csv` provides six unrun hypotheses. Hooks H01–H10 are reusable draft variants, including possible later paid creative, but are not authorised ad campaigns.
