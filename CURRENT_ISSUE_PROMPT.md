# Current Issue Prompt

Implement a Chrome extension fix for RoleSift LinkedIn scanning:

1. LinkedIn job scans must read the complete job description where possible, including content hidden behind LinkedIn "show more" / "see more" controls. If the full text is present in the DOM but not visibly expanded, the extractor should prefer the richest available description text rather than the first truncated visible block.
2. After a scan completes, users must be able to click, select, highlight, and copy text from the RoleSift result panel without accidentally starting another scan or causing the completed result to be replaced by selected text.
3. A deeper scan CTA may still start an intentional upgrade scan, but routine report interaction should never trigger a rescan.

Implementation constraints:

- Keep OpenAI calls server-side only.
- Do not change scan costs or credit rules.
- Preserve existing scan type values: `quick`, `full`, `deep`.
- Keep the fix scoped to extension content/extractor behavior unless backend evidence proves otherwise.
- Verify extension syntax with the existing check/build scripts.
