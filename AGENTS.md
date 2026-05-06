# AGENTS.md

## Project Overview

RoleCheck is a student-focused job-fit scanner with a static web app, Chrome extension, Node/Vercel-style API routes, Supabase auth/data storage, server-side OpenAI analysis, credit-based scan tiers, and CV/profile setup with AI extraction.

Important areas:
- `api/`: backend routes, OpenAI calls, Supabase access, credits, privacy controls.
- `src/`: Chrome extension background/content/popup/options code.
- `site/`: web app pages and profile setup UI.
- `supabase/migrations/`: database/RLS changes.
- `scripts/`: build, smoke, and validation helpers.
- Useful docs: `README.md`, `PRIVACY_MVP.md`, `PROFILE_EXTRACTION_ARCHITECTURE.md`, `PROFILE_SETUP_TESTING.md`, `TESTING.md`.

## Product Principles

- Quick Check is fast triage: verdict, key signals, blocker, next action.
- Profile Match is profile-aware comparison: saved profile versus job.
- Application Strategy is deeper strategy for serious roles.
- Do not turn RoleCheck into a generic CV matcher, cover-letter generator, auto-apply tool, full job tracker, or generic career coach.
- Keep outputs decision-support oriented: High Potential, Needs Review, Low Potential.

## Critical Privacy And Security Rules

- Never expose API keys, Supabase service-role keys, or OpenAI keys client-side.
- Never call OpenAI directly from frontend, popup, content script, or extension code.
- OpenAI calls must happen server-side only.
- CV/profile text may be sent to OpenAI API server-side only after processing consent.
- Do not store raw CV text/files.
- Do not log raw CV/profile/job text.
- Do not send raw CV/profile/job text to analytics.
- Do not show raw CV text in admin dashboards.
- Save only the reviewed structured `JobFitProfile` after storage consent.
- Do not weaken Supabase auth, RLS, ownership checks, or admin checks.

## Credit Rules

Current scan costs:
- Quick Check: 2 credits.
- Profile Match: 5 credits.
- Application Strategy: 10 credits.

Failed scans should not consume credits. Do not change costs unless explicitly requested. Be careful with upgrade/difference charging; only implement it with reliable same-job/session tracking and clear ledger behaviour.

## Scan Mode Rules

- Keep internal mode values stable unless explicitly asked: `quick`, `full`, `deep`.
- User-facing labels should be Quick Check, Profile Match, Application Strategy.
- Historical scan results must remain compatible.
- Quick Check should remain compact.
- Profile Match should visibly compare the saved profile to the job.
- Application Strategy should surface strategic guidance, not just longer text.
- Result renderers must handle old string arrays and newer object arrays without showing `[object Object]`.

## Chrome Extension Rules

- Test both compact popup and expanded overlay when changing extension flow.
- Answering the before-scan decision question must not auto-start a scan.
- The user should confirm scan level and visible credit cost before scanning.
- Do not break extension-to-backend auth/session communication.
- Keep popup/overlay copy concise; extension surfaces are small.

## CV/Profile Extraction Rules

- Paste and TXT should remain reliable fallbacks.
- PDF upload is best-effort unless specifically improving extraction.
- Do not let corrupted PDF text reach AI.
- Do not hallucinate unsupported education, skills, experience, employers, dates, or certifications.
- Extract CV facts separately from user preferences where possible.
- User must review/edit extracted profile before saving.

## Coding Workflow

- Prefer minimal, reviewable diffs.
- Do not rewrite whole files unless necessary.
- Before editing, identify root cause, files to change, proposed fix, and risks.
- Do not mix unrelated fixes in one change.
- Preserve dirty worktree changes you did not make.
- After editing, summarise files changed, behaviour changed, manual tests, and build/lint/typecheck results.

## Commands

- `npm run check`: syntax/type-style check via `node --check`.
- `npm run build:vercel`: build static files into `public/`.
- `npm run build:extension:private`: build private-test extension into `dist/rolecheck-private-test`.
- `npm run smoke`: API smoke tests, expects local server on `127.0.0.1:4173`.
- `npm run dev`: run local Node server.
- `npm run preview`: run local Node server.
- `npm run rls:test`: two-user RLS regression helper.
- `npm run grant:admin-test-credits`: helper for admin test credits.
- `npm run static`: simple Python static server.

## Known Risk Areas

- CV/PDF extraction and quality thresholds.
- OpenAI request construction, schema parsing, and safe error handling.
- Supabase RLS and user ownership boundaries.
- Credit deduction, cache hits, failed scans, and upgrade charging.
- Extension auth/session and backend URL handling.
- Historical scan rendering and backward-compatible result shapes.
- Object rendering in result sections.
- Privacy notices, consent wording, and admin dashboard data exposure.
