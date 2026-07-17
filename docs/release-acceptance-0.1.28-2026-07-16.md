# RoleSift 0.1.28 release acceptance — 2026-07-16

> Superseded by 0.1.29 after a live public LinkedIn diagnostic exposed unsupported slugged direct-job URLs and a visibly rendered public page beneath a stale `aria-hidden` ancestor. The 0.1.28 ZIP remains immutable historical evidence and must not be released.

## Status

0.1.28 was an immutable release candidate. Automated gates passed, its extracted ZIP validated cleanly and was byte-identical to the build directory, and scanner sources taken only from that extraction passed no-cost live-DOM diagnostics on one LinkedIn job plus ten generic jobs across five provider families. Three expired or unavailable pages also failed closed before any backend or credit path.

It is not release-accepted. The extracted directory has not been loaded as the installed extension in a fresh headed Chrome profile, the isolated acceptance backend has not been redeployed to 0.1.28, and no 0.1.28 backend-reaching request or ledger reconciliation exists. The platform approval reviewer previously stopped deployment and fresh GUI launch before either action occurred; those actions must not be retried without renewed explicit user approval.

Production Supabase `yukuwenauwvijvzvxcsd` was not accessed or modified. The intended isolated targets remain Supabase `asxncwewmytkxmrstpwb` and Vercel project `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`.

## Defect fixed in this candidate

The live Experian SmartRecruiters page exposed its employer through `[itemprop='hiringOrganization']` with a nested `meta[itemprop='name']`, and its location through a custom `spl-job-location` element's bounded `formattedaddress` attribute. Generic link-based company heuristics instead selected the CTA label `I'm interested`, while the formatted address was discarded by a city-only final filter.

0.1.28 prioritizes bounded hiring-organization microdata, rejects application CTA labels as company names, preserves trusted structured addresses, and applies the same behavior to the universal extractor. The sanitized Experian-style production fixture asserts `Experian` and `Boulevard "Tsarigradsko shose" 86, Sofia, Bulgaria` without retaining any live page content.

## Automated verification

- `npm test`: pass, including job metadata, 16 production-routing fixtures, safe current-job extraction, universal extraction, LinkedIn snapshot replay, scan validation, grounding/refund logic, auth, dashboards, and extension message boundaries.
- `npm run smoke`: pass, 63/63.
- `npm run env:audit`: 21 pass, 2 existing warnings, 0 failures. No secret values were printed.
- Disposable Postgres acceptance suite: pass. It covered RPC callers, settlement/concurrency, all 49 migrations, beta-credit compatibility, credit-ledger lifecycle/concurrency, and two-user RLS negatives. The replay database was dropped.
- ZIP decompression integrity: pass.
- Extracted-package reference validator: pass against the fresh extracted directory.
- Build-directory versus extracted-directory recursive diff: clean.

## Exact package identity

- Version: `0.1.28`
- ZIP: `dist/rolesift-0.1.28-chrome-web-store.zip`
- Extracted directory: `dist/release-acceptance/rolesift-0.1.28-extracted-20260716T222852Z`
- ZIP SHA-256: `8b772397382c1fabc427d5dcf1ae27b8066614b9450061f7b8f8740764689e9a`
- Extracted `manifest.json` SHA-256: `546eb25d963a2a46fff6c4f073182bdbefe5684ff98be74e193af5f56a2e4f4d`
- Extracted `src/lib/buildInfo.js` SHA-256: `c30a559a2d87932387952be4c6ac12300ea741278269979f73d1462102cb7abc`
- Extracted inventory SHA-256: `67288e7d5d87d11bc2f1c4326bd43aa044eddc43950aa53b8ceaabeced8e91af`
- ZIP size: `13,812,036` bytes
- File count: `76`
- Build ID: `private-20260716T222841`
- Build timestamp: `2026-07-16T22:28:41.482Z`
- Popup bundle: `popup-debug-v20`

The inventory digest is the SHA-256 of the lexically sorted list of every extracted file's relative path and SHA-256.

## Immutable extracted-source live diagnostics

These checks injected only `domainPolicy.js`, `jobMetadata.js`, `shared.js`, `scanContext.js`, and `currentJobScan.js` from the immutable extracted 0.1.28 directory into already-open public page states in disposable Chrome. They did not load 0.1.28 as the installed extension, press a scan button, call the backend, reserve credits, or create history. They are live-DOM diagnostic evidence, not exact-installed-extension acceptance rounds.

| Page/provider | Extracted identity | Description | Backend/ledger |
|---|---|---:|---|
| JSM Consulting, LinkedIn | `Software Developer`; `JSM Consulting Inc.`; `Albany, NY`; exact job URL | 817 chars | No call; no reservation; cost 0 |
| Quantcast, Lever | `Software Engineer`; `Quantcast`; `London`; exact job URL | 3,136 chars | No call; no reservation; cost 0 |
| Diligent, Greenhouse | `Software Engineer (NodeJS, Typescript)`; `Diligent Corporation`; `London, England, United Kingdom`; exact job URL | 7,280 chars | No call; no reservation; cost 0 |
| ALTEN, SmartRecruiters | `Linux Software Engineer`; `ALTEN`; `London, United Kingdom`; exact job URL | 1,691 chars | No call; no reservation; cost 0 |
| Notion, Ashby | `Software Engineer, New Grad`; `Notion`; `San Francisco, California, United States`; exact job URL | 7,358 chars | No call; no reservation; cost 0 |
| Edenred/PPS UK, Workday | `Software Engineer`; `PPS UK`; `United Kingdom - London - Paddington (PPS), United Kingdom`; exact job URL | 3,938 chars | No call; no reservation; cost 0 |
| Wolt, Greenhouse | `Software Engineer`; `Wolt - English`; `London, United Kingdom`; exact job URL | 2,695 chars | No call; no reservation; cost 0 |
| TodayTix Group, Lever | `Software Engineer`; `TodayTix Group`; `London, UK`; exact job URL | 9,909 chars | No call; no reservation; cost 0 |
| Experian, SmartRecruiters | `Software Engineer`; `Experian`; `Boulevard "Tsarigradsko shose" 86, Sofia, Bulgaria`; exact job URL | 4,957 chars | No call; no reservation; cost 0 |
| Jane Street, Greenhouse | `Software Engineer`; `Jane Street`; `London, England, United Kingdom`; exact job URL | 2,066 chars | No call; no reservation; cost 0 |
| Ashby, Ashby | `Staff Platform Engineer - EU`; `Ashby`; `European Union`; exact job URL | 17,891 chars | No call; no reservation; cost 0 |

No raw job description, account credential, cookie, token, or CV content was recorded.

## Fail-closed diagnostics

The extracted 0.1.28 sources returned `LOW_CONFIDENCE_EXTRACTION` for an expired Monaco Ashby job, an expired Axle Ashby job shell, and an Octopus Lever 404 page. Each rejection occurred with no backend call, no credit reservation, and cost 0.

## Coverage accounting

Current-candidate extracted-source diagnostics now cover one LinkedIn individual-job page and ten valid generic pages across five provider families: Lever, Greenhouse, SmartRecruiters, Ashby, and Workday. Exact installed-extension headed-Chrome coverage for 0.1.28 remains zero. Prior-version backend scans and current-source injection diagnostics cannot satisfy the exact-package acceptance requirement.

The full target remains open: 10 live LinkedIn pages, 10 live generic pages across at least four providers, and three consecutive complete rounds must be executed through the exact installed 0.1.28 package and reconciled where they reach the backend.

## Deployment and ledger boundary

- The isolated acceptance alias still points at prior deployment `dpl_GNec38QW622v3iwabycvitpj9D1i` from 0.1.25.
- No 0.1.28 Vercel deployment exists.
- No 0.1.28 request ID, debit, completion, refund, or saved-result row exists.
- User A's remaining two acceptance credits were preserved.
- No administrative credit grant was performed.
- Production data was not accessed or changed.

## Next authorized work

After renewed explicit approval:

1. Deploy 0.1.28 only to the isolated acceptance Vercel project and record deployment and alias identity.
2. Launch official Chrome for Testing with a fresh disposable profile and load the exact extracted 0.1.28 directory.
3. Repeat the 11 successful preliminary extractions through the installed extension.
4. Use User A's remaining two acceptance credits for one exact-package quick scan; verify saved identity, location, history, and the isolated request/debit/completion/result rows.
5. Obtain explicit authority before any acceptance-only administrative credit grant required for the remaining backend-reaching matrix.
6. Continue until all 10 plus 10 pages and three consecutive complete exact-package rounds are proven, including manual paste, insufficient-credit, failure/refund, history, and logout cases.
