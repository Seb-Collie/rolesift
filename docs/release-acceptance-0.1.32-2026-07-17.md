# RoleSift 0.1.32 scanner extraction acceptance — 17 July 2026

## Decision

**FIX ACCEPTED.** RoleSift 0.1.32 resolves the fully opened LinkedIn job-page extraction failure reported against 0.1.31. The fix was verified from the exact extracted release ZIP in official Chrome for Testing with a disposable profile.

The immutable package is:

- ZIP: `dist/rolesift-0.1.32-chrome-web-store.zip`
- SHA-256: `812ada07aeda96ddccb57ca2161258c9b051c6251341fff235c469d62dd2a95a`
- manifest version: `0.1.32`
- build name: `private-test`
- build ID: `private-20260717T143347`
- build timestamp: `2026-07-17T14:33:47.027Z`
- popup bundle: `popup-debug-v21`
- extracted test directory: `dist/release-acceptance/rolesift-0.1.32-extracted-20260717`

The package was not rebuilt or repackaged after its hash was recorded.

## Reported failure

The supplied 0.1.31 diagnostics were captured on the direct route `https://www.linkedin.com/jobs/view/4435659890/`. They established that runtime injection itself succeeded in three frames, but the extraction call returned no frame responses:

- `allFramesInjectionFrameCount: 3`
- `frameResponsesReceived: false`
- `frameResponseCount: 0`
- `frameAggregationRejectionReasons: ["no-frame-responses", ...]`
- no title, company, location, or description reached aggregation
- no backend call or credit reservation occurred

The visible screenshot simultaneously showed the fully opened Natixis job and its About the job section. This ruled out the recovery instruction to open the full page as a useful solution.

## Root cause

0.1.31 invoked `chrome.scripting.executeScript` with `allFrames: true` and wrapped the whole call in one timeout. Chrome resolves an all-frame execution only after all targeted frames have returned. A slow or non-returning child frame therefore caused the single all-frame promise to time out. The timeout wrapper returned `null`, discarding the already-usable top-frame result along with the stalled child.

This explains every diagnostic fact without assuming a selector failure: injection reached three frames, aggregation received zero responses, and the visible top-frame job was never evaluated.

A direct diagnostic of the same live job route using the production extraction helper confirmed that the top frame was healthy. It returned the exact job ID `4435659890`, the Natixis title/company/location, a 3,668-character validated description, and `finalValidationCode: "accepted"` in about 266 ms.

## Implemented solution

The scanner now uses a two-stage frame strategy:

1. Inject and extract from frame 0 only.
2. Validate and immediately accept a valid top-frame result.
3. Run the existing all-frame path only when the top frame has no valid current job, preserving support for genuinely iframe-hosted descriptions.

The same top-frame-first rule is used for the background's post-backend visible-context revalidation. This prevents a successful scan from later being mislabeled stale because an unrelated child frame stalls.

New scanner diagnostics explicitly record whether the top-frame fast path was attempted and selected, response and timeout counts, and whether the all-frame fallback was attempted or timed out.

## Regression protection

The production routing test includes a synthetic direct LinkedIn job whose top frame is valid while every `allFrames` call hangs indefinitely. It asserts that extraction:

- returns the exact top-frame job in under 1.2 seconds;
- selects the top-frame fast path;
- does not invoke the all-frame fallback;
- retains the exact route/job identity.

Static safety checks require both halves of the strategy: top-frame-first extraction and an explicit all-frame fallback. Background race tests require the same ordering for live scan-context validation.

## Exact-package verification

Official Chrome for Testing `150.0.7871.124` loaded only the exact extracted 0.1.32 package in the disposable acceptance profile. The LinkedIn optional host permission was present. Two runs against the exact supplied job route completed in 0.63 s and 0.43 s.

The installed package returned:

| Field | Result |
|---|---|
| Expected/selected job ID | `4435659890` / `4435659890` |
| Identity | Intern – UK Business Management Sales & Structuring · Natixis Corporate & Investment Banking |
| Location | London Area, United Kingdom |
| Description | 3,668 characters |
| Extraction | accepted, `user_initiated_expanded_dom` |
| Top-frame fast path | attempted and selected |
| Top-frame responses | 1 |
| Top-frame timeout | false |
| All-frame fallback | not attempted |
| Backend call | not attempted |
| Credit reservation | not reached |

Evidence: [exact 0.1.32 installed-package screenshot](release-acceptance-0.1.32-evidence/screenshots/natixis-top-frame-fast-path-0.1.32.png).

The live repeat used LinkedIn's public form of the same direct job route because the disposable profile was intentionally unauthenticated. The original report was from the authenticated layout. The defect and fix are layout-independent: both use the same top-frame execution boundary, and the hung-child regression deterministically recreates the failing orchestration condition.

## Verification gates

All gates passed on the final 0.1.32 tree:

- full `npm test`, including 16 production extraction-routing fixtures;
- focused safe-current-job, production-routing, scan-validation, context-race, and message-boundary tests;
- `git diff --check`;
- diagnostic helper syntax check;
- extension package validation on the independently extracted ZIP;
- byte-for-byte comparison of the extracted ZIP and build directory;
- final immutable ZIP SHA-256 recheck.

## Isolation and ledger impact

This investigation and exact-package verification made no backend request and reached no credit reservation. It therefore created no scan, result, ledger event, debit, refund, or grant requiring reconciliation.

Production Supabase `yukuwenauwvijvzvxcsd` was never accessed. Isolated Supabase `asxncwewmytkxmrstpwb` was also not queried or mutated during this extraction-only fix because the installed-package proof stopped before the backend boundary.

## Final conclusion

The problem was not that RoleSift could not identify the visible job description. A stalled child frame caused the all-frame orchestration timeout to discard the valid top-frame answer. 0.1.32 accepts the valid top-frame answer immediately and uses child frames only as a fallback.

**Decision: accept the 0.1.32 extraction fix and use the immutable package identified above.**
