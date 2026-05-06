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

1