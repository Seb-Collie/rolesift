# RoleSift Chrome Web Store submission — 0.1.38

This folder contains the human-reviewed submission material for the public item `bcfdfkgonaljdogklcbopkpfflbicdol`. It does not authorize an upload or publication.

Build and verify with Node 22:

```sh
npm run package:extension:release
npm run validate:extension:release
node scripts/check-release-reproducibility.js
```

The generated upload file is `dist/rolesift-release.zip`; its machine-readable inventory and SHA-256 are in `dist/rolesift-release-metadata.json`. Regenerate both immediately before the authorized upload and compare the metadata to the release record.

Files in this folder:

- `release-notes.md`
- `single-purpose-description.md`
- `permission-explanations.md`
- `data-use-disclosure-checklist.md`
- `privacy-policy-checklist.md`
- `screenshot-checklist.md`
- `upload-and-verification.md`
- `manual-submission-record.md`
- `emergency-rollback.md`
