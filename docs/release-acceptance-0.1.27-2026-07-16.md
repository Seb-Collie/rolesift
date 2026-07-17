# RoleSift 0.1.27 release acceptance — 2026-07-16

> Superseded by 0.1.28 after the live Experian SmartRecruiters page exposed CTA text being selected as the company and a custom-element formatted address being discarded. The 0.1.27 ZIP remains immutable historical evidence and must not be released.

## Status

0.1.27 was a built and extracted release candidate. Automated gates passed, and the immutable extracted scanner sources passed no-cost diagnostic replay against four already-open live public page states. It was not release-accepted: the extracted directory was not loaded as the installed extension in a fresh headed Chrome profile, the acceptance backend was not redeployed to 0.1.27, and no 0.1.27 backend-reaching scan or ledger reconciliation exists.

The platform approval reviewer stopped both deployment and fresh GUI launch attempts before either action occurred. Those actions must not be retried until the user provides the renewed explicit approval requested in the task.

Production Supabase `yukuwenauwvijvzvxcsd` was not accessed or modified. The intended isolated targets remain Supabase `asxncwewmytkxmrstpwb` and Vercel project `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`.

## Defects fixed in this candidate

### Public LinkedIn location

The public JSM LinkedIn page displayed `Albany, NY`, but 0.1.25 persisted `Unknown location`. The public guest layout uses `.topcard__flavor-row .topcard__flavor--bullet`, and the existing location validator did not accept a general US `City, ST` form. The source fix adds the scoped public selector, the bounded US location form, and a sanitized regression fixture.

### SmartRecruiters microdata-only location

The live ALTEN SmartRecruiters page exposed no visible text inside its `jobLocation` element. Its location existed in a custom element's `formattedaddress="London, United Kingdom"` attribute and schema.org address meta values. The initial 0.1.26 diagnostic therefore returned an empty location.

0.1.27 reads the bounded `jobLocation` microdata attributes in both the safe current-job extractor and the universal extractor. The sanitized production-route fixture reproduces the custom element plus `addressLocality`, `addressRegion`, and `addressCountry` meta values. Production extractor routing now passes 16 fixtures and asserts location identity.

## Automated verification

- `npm test`: pass.
- Safe current-job checks: pass.
- Production extractor routing: pass, 16 fixtures.
- Universal extraction, snapshot replay, scan validation, cache isolation/race, structured grounding/scoring, auth, dashboard, applications, playbook, and message-boundary checks: pass.
- `npm run smoke`: pass, 63/63.
- `npm run env:audit`: 21 pass, 2 existing warnings, 0 failures. No secret values were printed.
- Disposable Postgres acceptance suite: pass. It covered RPC callers, settlement/concurrency, all 49 migrations, beta-credit compatibility, credit-ledger lifecycle/concurrency, and two-user RLS negatives. The replay database was dropped.
- ZIP decompression integrity: pass.
- Extracted-package reference validator: pass against the extracted directory.
- Build-directory versus extracted-directory recursive diff: clean.

## Exact package identity

- Version: `0.1.27`
- ZIP: `dist/rolesift-0.1.27-chrome-web-store.zip`
- Extracted directory: `dist/release-acceptance/rolesift-0.1.27-extracted-20260716T221736Z`
- ZIP SHA-256: `f30388442c8c8bf0db5fa32f4354d2bbf17eadaa8d1a6d034138add9e727a71f`
- Extracted `manifest.json` SHA-256: `031575ca1a3e1c27afef0f49bc25547f11a9f62efa3e74c37084fa347ab5a868`
- Extracted `src/lib/buildInfo.js` SHA-256: `7350c74720b4e92e0399e788996eb908594e946bf0c11440f5991032cdaf919d`
- Extracted inventory SHA-256: `697bf008ece1aaf1b0b2600f4bd14400725d73fc044682545457261062bb8ef8`
- ZIP size: `13,811,740` bytes
- File count: `76`
- Build ID: `private-20260716T221729`
- Build timestamp: `2026-07-16T22:17:29.841Z`
- Popup bundle: `popup-debug-v20`

## Immutable extracted-source live diagnostics

These checks injected only the scanner files from the immutable extracted 0.1.27 directory into already-open public page states in disposable Chrome. They did not load 0.1.27 as the installed extension, press a scan button, call the backend, reserve credits, or create history. They are strong live-DOM diagnostics but do not count as exact-extension acceptance rounds.

| Page/provider | Expected and extracted identity | Description/path evidence | Backend/ledger |
|---|---|---|---|
| JSM Consulting public LinkedIn, `https://www.linkedin.com/jobs/view/4398370231` | `Software Developer`; `JSM Consulting Inc.`; `Albany, NY`; exact URL | 817 chars; `linkedin_active_detail_panel`; `direct_job_main_container`; high confidence; public guest direct-job evidence | No backend call; no reservation; cost 0 |
| Quantcast Lever, `https://jobs.lever.co/quantcast/eeb6b265-5eaa-40ab-86a1-bc7ef0ff09d4` | `Software Engineer`; `Quantcast`; `London`; exact URL | 3,136 chars; structured JobPosting; high confidence | No backend call; no reservation; cost 0 |
| Diligent Greenhouse, `https://job-boards.greenhouse.io/diligentcorporation/jobs/5824846004` | `Software Engineer (NodeJS, Typescript)`; `Diligent Corporation`; `London, England, United Kingdom`; exact URL | 7,280 chars; bounded description container; high confidence | No backend call; no reservation; cost 0 |
| ALTEN SmartRecruiters, `https://jobs.smartrecruiters.com/ALTEN/744000122066743-backend-software-engineer-` | `Linux Software Engineer`; `ALTEN`; `London, United Kingdom`; exact URL | 1,691 chars; bounded job-description container; high confidence after microdata repair | No backend call; no reservation; cost 0 |

No full raw job description, account credential, cookie, token, or CV content was recorded.

## Coverage accounting

Current-candidate diagnostic coverage is one LinkedIn individual-job page and three generic pages across three provider families. Exact-extension headed-Chrome coverage for 0.1.27 remains zero because the platform reviewer blocked the required fresh launch. Prior-version scans are useful regression evidence but cannot satisfy current-candidate acceptance after source changed.

The full goal therefore remains open: 10 live LinkedIn pages, 10 live generic pages across at least four providers, and three consecutive complete rounds are not yet proven for the exact 0.1.27 package.

## Deployment and ledger boundary

- The acceptance alias still points at prior deployment `dpl_GNec38QW622v3iwabycvitpj9D1i` from 0.1.25.
- No 0.1.27 Vercel deployment exists.
- No 0.1.27 request ID, debit, completion, refund, or saved result exists.
- User A's remaining two acceptance credits were preserved.
- No administrative credit grant was performed.

## Next authorized work

After renewed explicit approval:

1. Deploy 0.1.27 only to the isolated acceptance Vercel project and record the deployment/alias identity.
2. Launch official Chrome for Testing with a fresh disposable profile and load the exact extracted 0.1.27 directory.
3. Repeat preliminary extraction on the four live pages above from the installed extension and add at least one fourth generic provider.
4. Use User A's remaining two credits for one exact-package quick scan, verify saved identity/location/history, and reconcile the isolated ledger.
5. Obtain explicit authority before any acceptance-only administrative credit grant needed for the remaining backend-reaching matrix.
6. Continue until all 10 plus 10 pages and three consecutive complete exact-package rounds are proven.
