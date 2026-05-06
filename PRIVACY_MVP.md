# RoleCheck MVP Privacy Notes

This document describes the privacy posture for private MVP testing. It is a product and engineering checklist, not final legal advice.

## CV and Profile Handling

- RoleCheck does not store the original CV text or CV file after extraction in the MVP flow.
- Users can paste a redacted CV/short profile summary or upload a PDF/DOCX/TXT CV up to 5MB on `/site/setup.html`. Paste or TXT is recommended for MVP accuracy; PDF upload is best-effort because some designed, encoded, scanned, or image-only PDFs cannot be read cleanly without OCR/direct file processing.
- The backend extracts plain text in request memory, sends CV/profile text to OpenAI API server-side after processing consent when `ROLECHECK_USE_OPENAI_PROFILE=true`, and returns only CV-factual job-fit fields for review.
- If local PDF text extraction fails, the backend must stop before AI extraction and return a safe fallback response. The frontend should show an inline paste-CV-text fallback so the user can complete setup without RoleCheck storing the failed PDF or corrupted extracted text.
- Users must tick explicit processing consent before extraction.
- Users must review the extracted profile and tick explicit storage consent before saving.
- Saved profile data is limited to structured career-fit fields. The canonical MVP shape separates `cv_facts` such as education level, degree subject, skills, experience summary, tools/platforms, project examples, certifications, leadership examples, profile completeness, and missing CV context from `job_preferences` such as target roles, target industries, target locations, right-to-work summary, role type preferences, work style, availability, salary expectation, and additional preferences.
- The saved `job_fit_profiles.raw_cv_stored` flag is always `false`.
- Model-backed profile extraction now runs server-side when configured with `ROLECHECK_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and a profile extraction model. If profile AI env vars are missing, the endpoint can fall back to the local extractor and reports `extraction_engine: "local"`.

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

If users paste sensitive details, RoleCheck excludes them from the structured profile where detected and shows a warning.

## Consent and Deletion

- Before extraction in the current backend, the user must confirm: “I understand that my CV/profile text will be sent to OpenAI API server-side to extract factual CV details for a structured job-fit profile.”
- Before saving the combined profile, the user must confirm: “I agree that RoleCheck can save my reviewed CV details and job search preferences as my structured job-fit profile for future scans. I can delete it later.”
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

- Ful