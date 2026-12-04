# Existing-item upload, acceptance and recovery

Follow [SHIP_PLAN steps 1–7](../../SHIP_PLAN.md) before public activation. Access and acceptance gates remain open; this packet is ready for review, not a declaration of launch readiness.

1. Use the authenticated publisher account for the existing RoleSift item `bcfdfkgonaljdogklcbopkpfflbicdol`. Confirm publisher access, current submitted version, visibility, countries and rollout settings. Do not create a replacement item or reuse the private-test ZIP.
2. Compare `dist/rolesift-release-metadata.json` with this packet and run `shasum -a 256 dist/rolesift-release.zip`. Extract the ZIP into an empty temporary directory and run `node scripts/validate-extension-package.js <extracted-directory> --release` under Node 22. The expected hash is in README.md. A passing unpacked directory check alone does not identify the uploaded ZIP.
3. If application code changes, build from the accepted clean source with `npm run package:extension:release`, run `npm run validate:extension:release` and `npm run test:release-reproducibility`, then update the source/hash record and affected acceptance. Existing source is already packaged; do not regenerate just to alter its documentation commit stamp.
4. Upload the public ZIP to the existing item. Enter the reviewed listing, permission/data answers, current assets, privacy/support URLs and privately provisioned reviewer instructions. Inspect all dashboard validation feedback. Uploading and requesting review are separate from public activation.
5. After approval/publication, install from the actual Store into a fresh Chrome profile. Confirm ID, version, build source, permissions and production API origin. Exercise the reviewer journeys and full acceptance matrix; a signed-out unpacked check does not substitute for this.
6. Retrieve the Store-served CRX, record its hash and unpacked inventory, and compare functional file contents with the accepted ZIP. Container/signature differences alone are not a functional mismatch. A matching version number alone is not proof of delivery.
7. Keep private beta and both checkout flags false until every ship-plan gate passes. Then perform only the final reviewed activation and first-day monitoring steps.

## Recovery

Pause checkout/acquisition when the incident runbook requires it. Recover the extension with a compatible corrected package and a version higher than every already-submitted version; inspect the publisher dashboard before choosing that number. Do not blindly restore old API code: the current schema uses server-brokered writes and durable billing-review holds. Any rollback must preserve those protections. Recheck account isolation, settlement and the affected incident path, record the replacement artifact, and verify the actual Store content after delivery.

Official references: [publishing workflow](https://developer.chrome.com/docs/webstore/publish), [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [image requirements](https://developer.chrome.com/docs/webstore/images).
