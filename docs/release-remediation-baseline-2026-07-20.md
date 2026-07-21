# Release remediation baseline — 2026-07-20

This snapshot was captured before the second release-remediation pass. It records the inherited dirty worktree rather than claiming a clean commit.

## Source boundary

- Branch: `main`
- HEAD: `2000771633604618021a3fac55c4e5fb07168cb6`
- Runtime used for checks: Node `v22.22.2`, npm `10.9.7`
- Package/extension version: `0.1.38`
- Release extension ID: `bcfdfkgonaljdogklcbopkpfflbicdol`
- Vercel link: project `rolesift-acceptance`, project id `prj_cHELsjYyqKmBOHYLFh8n6PdMfUtw`, team id `team_moa2iiESFooaXyk0qqsig6hO`
- Vercel project metadata currently says Node `24.x`; the repository declares Node `22.x` and all acceptance commands in this pass use Node 22.
- Local Supabase CLI: `2.98.2` (newer `2.109.1` advertised, not upgraded during baseline)
- Linked Supabase migration lookup: unavailable in this environment because no CLI access token was available and the direct database hostname did not resolve. The preceding read-only audit observed production through `20260715170000`; this pass does not treat that historical observation as a new live verification.

## Inherited dirty boundary

The worktree already contained 34 modified or untracked paths at baseline. They are preserved as user/inherited work. The exact list is available from `git status --short` in the task transcript and is restated in the final remediation report.

## Configuration state (values redacted)

- Acquisition mode: no explicit `ROLESIFT_ACQUISITION_MODE` at baseline.
- Explicit invite requirement: unset at baseline; the existing application behaved as private invite-only access.
- Paid checkout switches: backend, public UI, and RoleSift checkout switch all disabled.
- Stripe secret mode: test.
- Stripe webhook test configuration: present.
- Support email environment configuration: absent; personal/hardcoded support copy remained repository-actionable.
- Environment audit: 21 pass, 2 warnings, 0 failures. Warnings were direct DB credentials being present locally and unused legacy Stripe price names.

## Test and artifact evidence

| Check | Baseline result |
|---|---|
| Full `npm test` | PASS under Node 22 |
| Syntax/check chain | PASS (included in full suite) |
| Vercel static production build | PASS |
| Release extension build/package validation | PASS |
| HTTP smoke suite | PASS 64/64 with `NODE_ENV=production` and `SERVE_DEV_PAGES=false`; a deliberately non-production local launch exposed dev pages and scored 63/64, confirming the production guard matters |
| Stripe webhook fixture suite | PASS 17/17 |
| Disposable PostgreSQL migration replay | PASS, 51 migrations |
| Settlement concurrency | PASS |
| Beta/paid credit compatibility | PASS |
| Credit-ledger lifecycle/concurrency | PASS |
| Reciprocal/two-user RLS negatives | PASS |
| Environment/security audit | PASS with 2 warnings described above |
| Extractor and scan fixtures | PASS as part of full suite |
| Local browser home-page render | PASS; no browser errors were reported |

Baseline screenshot: `dogfood-output/release-remediation-2026-07-20/baseline-home.png`.

## Baseline release package

The pre-remediation package was valid but not reproducible across repeated builds, which is itself a release-tooling defect to fix.

- Path: `dist/rolesift-release.zip`
- SHA-256 in this capture: `7b4b1fda4e26915c2430e0e1774dd3c437f2ae61918073899e9573cb73e03314`
- Size: `7,351,706` bytes
- Entries: 89

This local ZIP is not evidence of the package served by the Chrome Web Store.
