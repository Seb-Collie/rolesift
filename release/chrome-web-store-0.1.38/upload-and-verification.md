# Authorized upload and post-publication verification

1. Obtain explicit approval for the source commit, version, acquisition mode, production deployment/migrations, Stripe mode, support inbox, and Store upload.
2. On Node 22, run the complete release preflight and reproducibility test. Save `dist/rolesift-release-metadata.json` with the release record.
3. Upload only `dist/rolesift-release.zip` to public item `bcfdfkgonaljdogklcbopkpfflbicdol`. Do not upload the private-test ZIP or unpacked directory.
4. Verify Store dashboard version, requested permissions, disclosures, privacy URL, listing copy, screenshots, regions, visibility, and rollout choice before submission.
5. After approval/publication, retrieve the extension from the public Store in a fresh Chrome profile. Confirm ID, version, permissions, build marker, login, logout, onboarding, all scan tiers, permission denial/grant/revoke, billing visibility, and two-user isolation.
6. Download the Store-served CRX through an approved method, record its hash/inventory, and compare its unpacked functional contents with the submitted candidate. A different container hash alone is not proof of drift.
7. Run the first-24-hours monitoring cadence and pause acquisition if a documented stop trigger fires.

Local candidate testing must be labelled fixture/unpacked evidence, never Store acceptance.
