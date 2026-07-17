# RoleSift 0.1.26 release acceptance — 2026-07-16

> Superseded by 0.1.27 after a live SmartRecruiters diagnostic exposed a missing microdata-only location. The 0.1.26 ZIP remains immutable historical evidence and must not be released.

## Status

0.1.26 is a built and extracted release candidate, not an accepted release. Automated source, API, scanner, packaging, and disposable-database gates pass. The acceptance Vercel deployment and fresh headed-Chrome launch were both stopped by the platform approval reviewer before either action occurred. No 0.1.26 backend-reaching scan ran and no acceptance or production ledger data changed.

Production Supabase project `yukuwenauwvijvzvxcsd` was not accessed or modified. The intended isolated target remains acceptance Supabase `asxncwewmytkxmrstpwb` and the acceptance Vercel project `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`.

## Defect and source fix

The live public LinkedIn job `https://www.linkedin.com/jobs/view/4398370231` displayed `Albany, NY`, but 0.1.25 extracted and persisted `Unknown location`. The public guest layout exposes the location as `.topcard__flavor-row .topcard__flavor--bullet`; the scanner only recognised signed-in LinkedIn header selectors. The existing location validator also did not recognise a general US `City, ST` value.

0.1.26 adds the scoped public-header selector to both current-job and production LinkedIn extraction paths, accepts a bounded US `City, ST` location form, and adds a sanitized public-guest fixture that asserts the exact `Albany, NY` value. The fix does not automate LinkedIn controls or relax job-description contamination gates.

## Automated verification

- `npm run test:safe-current-job`: pass.
- `npm run test:production-extractor-routing`: pass, 15 fixtures.
- `npm test`: pass.
- `npm run smoke`: pass, 63/63.
- `npm run env:audit`: 21 pass, 2 existing warnings, 0 failures. The warnings are the local direct-DB environment variable and ignored legacy Stripe price-variable names; no secret values were printed.
- Disposable Postgres acceptance suite: pass. This covered RPC callers, settlement and concurrency, replay of all 49 migrations, beta-credit compatibility, credit-ledger lifecycle/concurrency, and two-user RLS negatives. The replay database was dropped.
- ZIP integrity test: pass.
- Extracted-package reference validator: pass against the extracted ZIP directory.
- Build-directory versus extracted-directory recursive diff: clean.

## Exact package identity

- Version: `0.1.26`
- ZIP: `dist/rolesift-0.1.26-chrome-web-store.zip`
- Extracted directory: `dist/release-acceptance/rolesift-0.1.26-extracted-20260716T220822Z`
- ZIP SHA-256: `0ef04d5894efb37ab95a7bdbfe1cfd9678e6dcf76eaf4c012a424d4972ca201f`
- Extracted `manifest.json` SHA-256: `8d355999bb4754ecd4e5bf4f3b7e186ac6aeed8eb03da00289adc1f313e47a9c`
- Extracted `src/lib/buildInfo.js` SHA-256: `4727f24b2cf19555a4be2cd7cf99a61a2dbd13e9b3e680de9769637cad14ab6e`
- Extracted inventory SHA-256: `ff3f6205617786e665551aafa0dd3240451e19c44b81782bc1389dbe7f4798c8`
- ZIP size: `13,811,344` bytes
- File count: `76`
- Build ID: `private-20260716T220811`
- Build timestamp: `2026-07-16T22:08:11.913Z`
- Popup bundle: `popup-debug-v20`

## Deployment and live-test boundary

The intended 0.1.26 deployment inventory was validated as 122 files: 112 text files and 10 binary files. The Vercel deployment action was rejected by the automatic approval reviewer before Vercel created a deployment. A CLI fallback was not used: it found no credentials, entered a device-login flow, and was cancelled without deploying. The acceptance alias therefore remains on the prior 0.1.25 deployment `dpl_GNec38QW622v3iwabycvitpj9D1i`.

The subsequent request to launch official Chrome for Testing 150.0.7871.124 with a fresh disposable 0.1.26 profile was also rejected by the automatic approval reviewer before the browser started. It was not bypassed.

Consequently:

- no 0.1.26 preliminary live extraction result exists yet;
- no 0.1.26 scan request ID exists;
- no credit debit, completion, refund, or result row was created for 0.1.26;
- User A's remaining two acceptance credits were not spent;
- the exact 0.1.26 ZIP has not yet passed headed-Chrome acceptance.

## Remaining acceptance work

After explicit approval of the blocked deployment and GUI launch actions:

1. Deploy 0.1.26 to the isolated acceptance Vercel project and verify the alias/deployment identity.
2. Load the exact extracted directory in a fresh Chrome-for-Testing profile.
3. Confirm preliminary extraction of the JSM LinkedIn page returns `Software Developer`, `Example Consulting Inc.`, `Albany, NY`, the exact source URL, and the bounded public-guest description without similar-search contamination.
4. Spend User A's remaining two credits on one quick scan, verify the saved result retains `Albany, NY`, and reconcile the request, debit, completion/refund, and result rows against the isolated ledger.
5. Continue the wider 10 LinkedIn plus 10 generic-page, four-provider, three-consecutive-round acceptance target. Additional scan credits will be required after the single remaining User A scan; no administrative grant should occur without explicit authority.
