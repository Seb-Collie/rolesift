# RoleCheck Profile Setup Upload Testing

This checklist covers the private MVP profile setup flow. It is an engineering/testing note, not final legal advice.

## Supported Inputs

- Paste a redacted CV/profile summary. This is the recommended MVP path for best extraction accuracy.
- Upload a CV file:
  - PDF (`.pdf`)
  - DOCX (`.docx`)
  - TXT (`.txt`)
- Maximum upload size: 5MB.

File parsing happens server-side in `/api/profile/extract` (`/api/extract-profile` remains as a legacy alias). The raw file/text is held only for the request, converted into text for extraction, and is not saved to the user profile. The saved record is the reviewed structured `job_fit_profile` only via `/api/profile/save`.

PDF uploads are best-effort. They are extracted server-side with a parser ladder in the Node API: `pdf-parse` modes first, direct `pdfjs-dist` positioned-text fallback for some designed/FlowCV-style PDFs, then the older lightweight PDF stream parser only as a final fallback. RoleCheck records parser attempts as safe metadata, chooses the best readable output, then classifies the text as `good`, `partial`, or `failed` using a multi-signal quality score. `partial` extractions may continue with a visible review warning; `failed` extractions stop before AI extraction and should show an inline paste-CV-text fallback panel on the same setup screen.

TXT files usually extract more reliably than designed PDFs. If a PDF fails as fragmented, corrupted, scanned, image-only, or unreadable, the user should paste the CV text into the fallback panel and run the same backend extraction flow from pasted text.

Model-backed extraction is enabled when `ROLECHECK_USE_OPENAI_PROFILE=true`, `OPENAI_API_KEY`, and `OPENAI_PROFILE_MODEL` or `OPENAI_MODEL` are configured. In that mode `/api/profile/extract` sends CV/profile text to OpenAI API server-side after clear processing consent and returns only a structured `JobFitProfile`. If profile AI config is missing, the route can fall back to local extraction and returns `extraction_engine: "local"`. See `PROFILE_EXTRACTION_ARCHITECTURE.md`.

## Consent Requirements

- Processing consent is required before pasted text or uploaded files are processed.
- Storage consent is required before the reviewed structured job-fit profile is saved.
- Checkboxes must not be pre-selected.
- Consent records are written to `public.consent_records` when the relevant migrations are applied.

## What Is Extracted

RoleCheck extracts only CV-factual job-fit fields in the CV review step, such as:

- education level and degree subject;
- graduation year and education summary;
- skills and tools/platforms;
- work/project/commercial/leadership experience summaries;
- certifications;
- seniority level;
- CV facts completeness;
- missing CV context and extraction warnings.

Target roles, target industries, target locations, work-authorisation/right-to-work summary, role type preferences, preferred work style, availability, salary expectations, and additional preferences are collected manually in the preferences step after extraction.

## What Is Not Stored

The MVP flow should not store:

- raw CV files;
- full CV text;
- full home address;
- phone number;
- personal email copied from the CV;
- date of birth;
- passport or National Insurance numbers;
- banking details;
- medical, disability, ethnicity, religion, political opinions, or trade union information;
- references.

## Manual Test Checklist

1. Log in and open `/site/dashboard.html`.
2. Confirm the dashboard shows a prominent “Set up profile” / “Complete profile” CTA.
3. Open `/site/setup.html`.
4. Try extracting without ticking processing consent; confirm it is blocked.
5. Click “Choose CV file”; confirm the native file picker opens.
6. Select a valid TXT file under 5MB; confirm the selected filename appears.
7. Click “Remove file”; confirm the selected file clears and paste mode remains available.
8. Upload a valid TXT file under 5MB; confirm extraction returns a review screen.
9. Upload a valid text-based PDF file under 5MB; confirm text extraction works, or shows a partial warning when only limited text is available.
10. Upload a valid DOCX file under 5MB; confirm extraction works or returns a clear DOCX parsing error.
11. Upload an unsupported file type; confirm it is rejected before extraction.
12. Upload an empty or over-5MB file; confirm it is rejected.
13. Paste CV/profile text and confirm the original paste flow still works.
14. Confirm the extracted review screen shows CV facts only; target roles, target industries, target locations, work authorisation, and role preferences should not appear as extracted CV fields.
15. Edit extracted CV fact fields and continue to preferences.
16. Add target roles, target industries, target locations, work-authorisation/right-to-work summary, role type preferences, work style, availability, salary expectation, and any extra preferences as needed.
17. Try saving without storage consent; confirm it is blocked.
18. Tick storage consent and save; confirm only structured profile fields are saved.
19. Confirm the wizard moves to “Profile setup complete” and shows extension setup, dashboard, scan, and edit-profile actions.
20. Run a Full + CV scan and confirm the extension/site uses `job_fit_profile.cv_facts` plus `job_fit_profile.job_preferences`, not raw `cv_text`.
21. Run Full + CV without a saved structured profile; confirm it says to complete the profile first.
22. Use Settings to delete the saved job-fit profile.
23. Confirm admin validation views do not show raw CV text.
24. With profile AI env vars configured, confirm the extraction response includes `extraction_engine: "openai"`.
25. Temporarily disable profile AI in a local environment and confirm the route falls back safely to `extraction_engine: "local"` without storing raw CV text.

## Extraction Quality Checks

- Degree / subject should be an actual degree or subject line, not the candidate name.
- Exact education, dates, certifications, locations, and work-authorisation fields should be evidence-based. Unsupported exact fields, such as a degree subject not present in the extracted text, should be blanked and listed in `unsupported_fields_removed`.
- A CV that does not explicitly say `BSc Economics` must not save `BSc Economics`; the user can add missing education manually on the review screen if it is accurate.
- Partial source text should make AI extraction more conservative and should add warnings rather than confident unsupported fields.
- Skills and tools should be meaningful values, not single-letter junk such as only `r`.
- Experience, project, commercial, and leadership fields should contain short evidence lines where the CV includes them.
- If RoleCheck extracts limited but usable PDF text, the review screen should warn the user and suggest reviewing carefully or pasting CV text manually.
- If PDF text extraction is unreadable, image-only, or artifact-heavy, RoleCheck should stop before AI extraction and show the inline paste fallback panel with the title “This PDF could not be read clearly”, a large textarea, “Extract from pasted text”, and “Choose another file”. It should not show a sparse profile with blank skills/tools/education as if extraction succeeded.
- Fragmented but readable PDF text should be reconstructed where possible and classified as `partial`, not failed, when it has enough real words, healthy alphabetic/alphanumeric ratios, CV-like section hints, or meaningful CV signal terms. The review screen should open with a warning instead of forcing paste/TXT fallback.
- `DEBUG_CV_EXTRACTION=true` may be used locally to log safe extraction metadata and a short redacted preview. Do not enable this in production.
- Development-only diagnostics are available at `POST /api/profile/extract-diagnostics` when `NODE_ENV !== "production"` and either `ENABLE_CV_EXTRACTION_DIAGNOSTICS=true` or `DEBUG_CV_EXTRACTION=true`. The endpoint returns safe parser metadata, quality scores, and failure reasons without raw CV text. A redacted 500-character preview is included only when `DEBUG_CV_EXTRACTION=true`.

## Known Limitations

- PDF extraction uses the server-side `pdf-parse` library, a direct `pdfjs-dist` positioned-text fallback, and the older lightweight stream parser only as a final fallback. It may still fail on scanned/image-only PDFs, password-protected files, or unusually encoded layouts. Users should paste text or export as TXT if extraction fails.
- Direct OpenAI PDF/file fallback is not enabled in this MVP. Keep `ENABLE_OPENAI_PDF_FILE_FALLBACK=false` unless a later privacy, cost, and evidence-validation review approves sending the PDF file/content to OpenAI API server-side after consent.
- DOCX extraction supports normal `.docx` files containing `word/document.xml`; unusual compression or corrupted files may be rejected.
- No raw CV file storage is implemented by default.
- Profile AI uses server-only OpenAI env vars; do not expose them to the frontend or extension.
