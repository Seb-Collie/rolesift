# RoleCheck Profile Setup Upload Testing

This checklist covers the private MVP profile setup flow. It is an engineering/testing note, not final legal advice.

## Supported Inputs

- Paste a redacted CV/profile summary.
- Upload a CV file:
  - PDF (`.pdf`)
  - DOCX (`.docx`)
  - TXT (`.txt`)
- Maximum upload size: 5MB.

File parsing happens server-side in `/api/extract-profile`. The raw file/text is held only for the request, converted into text for extraction, and is not saved to the user profile. The saved record is the reviewed structured `job_fit_profile` only.

## Consent Requirements

- Processing consent is required before pasted text or uploaded files are processed.
- Storage consent is required before the reviewed structured job-fit profile is saved.
- Checkboxes must not be pre-selected.
- Consent records are written to `public.consent_records` when the relevant migrations are applied.

## What Is Extracted

RoleCheck keeps only job-fit fields such as:

- education level and degree subject;
- target roles, industries, and locations;
- skills and tools/platforms;
- work/project/commercial/leadership experience summaries;
- certifications;
- work-authorisation context where relevant;
- role preferences and profile completeness.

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
9. Upload a valid PDF file under 5MB; confirm text extraction works or returns a clear “paste text instead” error for unreadable PDFs.
10. Upload a valid DOCX file under 5MB; confirm extraction works or returns a clear DOCX parsing error.
11. Upload an unsupported file type; confirm it is rejected before extraction.
12. Upload an empty or over-5MB file; confirm it is rejected.
13. Paste CV/profile text and confirm the original paste flow still works.
14. Edit extracted profile fields before saving.
15. Try saving without storage consent; confirm it is blocked.
16. Tick storage consent and save; confirm only structured profile fields are saved.
17. Run a Full + CV scan and confirm the extension/site uses `job_fit_profile`, not raw `cv_text`.
18. Use Settings to delete the saved job-fit profile.
19. Confirm admin validation views do not show raw CV text.

## Known Limitations

- PDF extraction uses a lightweight server-side parser and may fail on scanned/image-only PDFs or heavily encoded PDFs. Users should paste text or export as TXT if extraction fails.
- DOCX extraction supports normal `.docx` files containing `word/document.xml`; unusual compression or corrupted files may be rejected.
- No raw CV file storage is implemented by default.
