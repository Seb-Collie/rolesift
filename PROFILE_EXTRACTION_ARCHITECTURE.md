# RoleCheck Profile Extraction Architecture

This document describes the approved privacy-conscious profile extraction architecture for private MVP testing. It is an engineering plan and privacy checklist, not final legal advice.

## Current Implementation Status

- `/api/profile/extract` is the profile extraction endpoint. `/api/extract-profile` remains a legacy alias.
- The current checked-in extractor is server-side and model-backed when `ROLECHECK_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and `OPENAI_PROFILE_MODEL` or `OPENAI_MODEL` are configured. It falls back to the local/heuristic extractor when profile AI is disabled or missing configuration.
- PDF CV uploads are best-effort for MVP testing. They are parsed server-side in the Node API using a parser ladder: `pdf-parse` text modes, direct `pdfjs-dist` positioned text for designed PDFs where item positioning matters, and the older lightweight PDF stream parser only as a final fallback. Some designed, encoded, scanned, or image-only PDFs will still fail local text extraction. When that happens, the frontend should immediately show the paste-CV-text fallback on the same setup screen.
- Paste and TXT are the recommended inputs for highest MVP extraction reliability. TXT files usually extract more reliably than designed PDFs.
- `/api/profile/extract-diagnostics` is a development-only diagnostic endpoint for PDF/CV parsing. It is unavailable in production and must only be enabled with `ENABLE_CV_EXTRACTION_DIAGNOSTICS=true` or `DEBUG_CV_EXTRACTION=true`. By default it returns parser attempts, lengths, ratios, section hints, quality scores, and failure reasons without raw CV text; `DEBUG_CV_EXTRACTION=true` may include a short redacted preview for local debugging only.
- `/api/profile/save` saves the reviewed structured profile. `/api/job-fit-profile` remains a legacy load/save/delete route.
- Raw CV text/files are processed in request memory and are not saved to `public.job_fit_profiles`.
- `public.job_fit_profiles.raw_cv_stored` must remain `false`.

## Model-Backed Architecture

The implemented architecture is:

1. User pastes CV/profile text or uploads a supported CV file.
2. UI shows sensitive-data warnings and beta-test copy.
3. User gives explicit processing consent.
4. Backend authenticates the user.
5. Backend validates file type/size, extracts plain text server-side using the appropriate parser, and normalises the text.
6. Backend quality-checks extracted text using a multi-signal score: length, word count, unique-word count, meaningful-line count, meaningful-word ratio, alphanumeric/symbol/control-character ratios, common CV section hints, line breaks, repeated junk, single-character fragmentation, and binary/XML/base64-noise indicators. `good` text proceeds; `partial` text proceeds with user-visible warnings; `failed` text stops before AI and returns a safe fallback code such as `pdf_text_unreadable` or `pdf_text_fragmented` so the user can paste CV text immediately.
7. Backend sends readable CV/profile text to OpenAI API server-side for structured profile extraction.
8. Backend validates and sanitises the returned CV factual fields.
9. Frontend shows the extracted CV facts for review and editing.
10. User adds job search preferences in a separate step because preferences are usually not present in a CV.
11. User gives separate storage consent.
12. Backend saves only the reviewed structured `JobFitProfile`, combining `cv_facts` and `job_preferences`.
13. Raw CV text/files are discarded and must not be logged, stored, sent to analytics, or shown in admin dashboards.

## Data Sent To OpenAI API

When model-backed extraction is enabled, the request may include:

- extracted CV/profile text submitted by the user;
- minimal extraction instructions;
- a strict JSON shape for the `JobFitProfile`.

Direct PDF/file input to OpenAI is not enabled in the current MVP. Keep `ENABLE_OPENAI_PDF_FILE_FALLBACK=false` / `ENABLE_OPENAI_PDF_FALLBACK=false` until there has been a privacy-copy update, cost review, and evidence-validation review. If enabled later, it would send the PDF file/content to OpenAI API server-side after consent when local parsing fails.

It must not include:

- Supabase access tokens;
- Stripe data;
- service-role keys;
- API keys;
- admin emails;
- analytics identifiers beyond what is strictly needed for the extraction request.

## Data Stored By RoleCheck

RoleCheck should store only the reviewed structured `JobFitProfile`. The current MVP shape is logically split into:

- `cv_facts`: evidence-based details extracted from the CV/profile text;
- `job_preferences`: user-entered preferences collected after CV extraction.

`cv_facts` may include:

- education level;
- degree/subject;
- graduation year;
- education summary;
- experience summaries;
- skills;
- tools/platforms;
- leadership, commercial, project, and certification examples;
- seniority level;
- CV facts completeness;
- missing CV context;
- extraction warnings.

`job_preferences` may include:

- target roles;
- target industries;
- target locations;
- work-authorisation summary where relevant;
- preferred work style;
- role type preferences such as graduate schemes, internships, entry-level roles, or placements;
- availability;
- salary expectation;
- additional preferences.

For backward compatibility, the saved JSON may still expose flat aliases for older scan and dashboard code while the canonical structure moves toward `cv_facts` and `job_preferences`.

RoleCheck should also store consent records where migrations are applied:

- `cv_processing_consent`;
- `profile_storage_consent`;
- consent version;
- consent source;
- timestamp.

## Data Not Stored

The profile extraction flow must not store:

- original CV text;
- uploaded CV files;
- full home address;
- phone number copied from the CV;
- personal email copied from the CV;
- references;
- date of birth;
- passport details;
- National Insurance numbers;
- banking details;
- medical information;
- disability information;
- ethnicity, religion, political opinions, trade union membership, or other unnecessary special-category data.

## Admin Dashboard Privacy

Admin validation dashboards should focus on:

- scan outcomes;
- decision-before and decision-after metrics;
- usefulness and trust scores;
- willingness-to-pay signals;
- repeat-scan intent;
- tester comments;
- aggregate validation metrics.

They should not display raw CV/profile text. If profile context is useful, show only high-level derived fields such as CV facts completeness, preferences completeness, target-role count, or skills count.

## OpenAI Data-Use Note

OpenAI states that data submitted through its API is not used to train or improve OpenAI models by default unless the API customer opts in. RoleCheck should not opt in to model training for submitted CV/profile text before live testing.

## Pre-Testing Checks

- Confirm Vercel has `ROLECHECK_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and either `OPENAI_PROFILE_MODEL` or `OPENAI_MODEL`.
- Confirm `OPENAI_PROFILE_TIMEOUT_MS` and `OPENAI_PROFILE_MAX_OUTPUT_TOKENS` are set or acceptable defaults are being used.
- Leave profile extraction tuning env vars unset. The backend defaults to structured `json_schema` output and intentionally does not send optional reasoning or verbosity settings for profile extraction.
- Confirm the OpenAI account/project has not opted in to model training for submitted CV/profile text before live student testing.
- Confirm `ENABLE_CV_EXTRACTION_DIAGNOSTICS` and `DEBUG_CV_EXTRACTION` are not enabled in production.
- Verify no raw CV/profile text appears in logs, analytics, admin dashboards, Supabase rows, extension storage, or browser local storage after save.
- Re-run the manual profile extraction checklist in `PROFILE_SETUP_TESTING.md`.
