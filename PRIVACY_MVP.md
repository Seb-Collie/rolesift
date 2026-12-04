# RoleSift MVP Privacy Notes

This document describes the privacy posture for private MVP testing. It is a product and engineering checklist, not final legal advice.

## CV and Profile Handling

- RoleSift does not store the original CV text or CV file after extraction in the MVP flow.
- Users can paste a redacted CV/short profile summary or upload a PDF/DOCX/TXT CV up to 5MB on `/site/setup.html`. Paste or TXT is recommended for MVP accuracy; PDF upload is best-effort because some designed, encoded, scanned, or image-only PDFs cannot be read cleanly without OCR/direct file processing.
- The backend extracts plain text in request memory, sends CV/profile text to OpenAI API server-side after processing consent when `ROLESIFT_USE_OPENAI_PROFILE=true`, and returns only CV-factual job-fit fields for review.
- If local PDF text extraction fails, the backend must stop before AI extraction and return a safe fallback response. The frontend should show an inline paste-CV-text fallback so the user can complete setup without RoleSift storing the failed PDF or corrupted extracted text.
- Users must tick explicit processing consent before extraction.
- Users must review the extracted profile and tick explicit storage consent before saving.
- Saved profile data is limited to structured career-fit fields. The canonical MVP shape separates `cv_facts` such as education level, degree subject, skills, experience summary, tools/platforms, project examples, certifications, leadership examples, profile completeness, and missing CV context from `job_preferences` such as target roles, target industries, target locations, right-to-work summary, role type preferences, work style, availability, salary expectation, and additional preferences.
- The saved `job_fit_profiles.raw_cv_stored` flag is always `false`.
- Scan and profile-extraction requests explicitly set OpenAI Responses `store: false`, including retries, to opt out of optional provider response/application-state storage. This does not establish Zero Data Retention or disable separate abuse-monitoring retention. See [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).
- Model-backed profile extraction now runs server-side when configured with `ROLESIFT_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and a profile extraction model. If profile AI env vars are missing, the endpoint can fall back to the local extractor and reports `extraction_engine: "local"`.

## Data Deliberately Not Stored

The MVP extraction flow should not store:

- full CV text;
- uploaded CV files;
- full home address;
- phone number;
- personal email copied from the CV;
- references;
- date of birth;
- passport details;
- National Insurance numbers;
- banking details;
- medical information;
- disability information;
- ethnicity, religion, trade union membership, or other special category data.

If users paste sensitive details, RoleSift excludes them from the structured profile where detected and shows a warning.

## Consent and Deletion

- Before extraction in the current backend, the user must confirm: “I understand that my CV/profile text will be sent to OpenAI API server-side to extract factual CV details for a structured job-fit profile.”
- Before saving the combined profile, the user must confirm: “I agree that RoleSift can save my reviewed CV details and job search preferences as my structured job-fit profile for future scans. I can delete it later.”
- `cv_processing_consent` and `profile_storage_consent` are recorded in `public.consent_records`.
- Apply `supabase/migrations/20260505010000_add_consent_record_context.sql` so consent records can include `consent_version` and `source`.
- `/site/settings.html` includes a “Delete job-fit profile” privacy control.
- `DELETE /api/job-fit-profile` deletes only the authenticated user’s saved structured profile.
- `DELETE /api/delete-profile-data` also deletes user-owned `job_fit_profiles` rows where RLS permits deletion.

## Backend and RLS

- The migration `supabase/migrations/20260505000000_create_job_fit_profiles.sql` creates `public.job_fit_profiles`.
- The migration `supabase/migrations/20260505010000_add_consent_record_context.sql` adds consent context fields to `public.consent_records`.
- RLS is enabled.
- Authenticated users can select, insert, update, and delete only their own row using `auth.uid() = user_id`.
- Authenticated users can insert/select only their own consent records under the existing `consent_records` RLS policies.
- Service-role keys remain server-only and must not be exposed to the website or Chrome extension.

## Scan Flow

- Full + CV and Deep scans should use the saved structured `job_fit_profile` where available.
- If no saved structured profile exists, one-off raw CV/profile context can still be sent for a scan only with `processing_consent: true`, and it must not be persisted by RoleSift unless the user has explicitly consented to saving a structured profile.
- `/api/analyze-job` receives `job_fit_profile` and avoids storing raw CV text or raw job descriptions in scan result cache rows.

## AI Profile Extraction Data Flow

1. User pastes or uploads CV/profile information.
2. User gives processing consent.
3. Backend authenticates the user and extracts/normalises text server-side.
4. Backend sends CV/profile text to OpenAI API server-side for profile extraction.
5. OpenAI returns structured extraction output.
6. Backend validates and sanitises the extracted CV facts.
7. Frontend shows CV facts review/edit UI.
8. User manually adds job search preferences that are usually not in a CV.
9. User gives storage consent.
10. Backend saves only the reviewed structured `JobFitProfile`, combining `cv_facts` and `job_preferences`.
11. Raw CV text/file is discarded and must not be stored, logged, sent to analytics, or shown in admin dashboards.

## Admin and Analytics

- Admin validation dashboards must not show raw CV text.
- Admin dashboards may show high-level non-sensitive fields only when necessary, such as CV facts completeness, preferences completeness, target roles count, or skills count.
- Raw CV/profile text must not be sent to analytics.
- Raw CV/profile text must not be printed to console logs or included in error messages.

## Remaining Privacy Work Before Wider Launch

- Final legal review of privacy policy, terms, cookie policy, and processor wording.
- Decide whether saved CV storage is needed at all. If it is, implement a separate explicit consent, encryption, retention, export, and deletion flow.
- Add automated tests for extraction redaction and RLS ownership.
- Review OpenAI data-processing configuration and retention terms before public launch, and confirm RoleSift has not opted in to model training for submitted CV/profile text before live student testing.
