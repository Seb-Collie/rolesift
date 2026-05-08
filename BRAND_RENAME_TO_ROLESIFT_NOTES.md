# Brand Rename To RoleSift Notes

## Summary

The project branding has been updated to RoleSift across the web app, Chrome extension UI, extension manifest metadata, public copy, prompts, docs, package metadata, generated-icon script names, and safe internal browser/runtime identifiers.

Use:
- Display name: `RoleSift`
- Lowercase/slug: `rolesift`
- Hyphenated: `role-sift`

Do not use similarly spelled alternatives.

## Intentionally Not Fully Renamed

- The production extension/backend origin is now `https://rolesift.com`. Legacy preview-origin compatibility is handled in code without exposing the old brand in user-facing manifests.
- The first Supabase migration keeps the same timestamp/version but now uses the RoleSift filename suffix: `supabase/migrations/20260501000000_create_rolesift_user_data.sql`.
- Historical scan result compatibility still reads the legacy pre-rename result metadata key through dynamic fallback code, while new results write `roleSiftMeta`.
- Legacy browser/extension storage keys are read and migrated to new `rolesift_*` keys where practical, so existing testers are not forced through a hard reset.
- Old generated build artifacts with the previous brand are removed by the private-extension build script. Re-run the extension package command to generate `dist/rolesift-private-test*`.

## Environment Variables

Prefer the new RoleSift names in Vercel/local environments:
- `ROLESIFT_USE_OPENAI`
- `ROLESIFT_USE_OPENAI_PROFILE`
- `ROLESIFT_ALLOWED_ORIGINS`
- `ROLESIFT_APP_BASE_URL`
- `ROLESIFT_CHECKOUT_SUCCESS_URL`
- `ROLESIFT_CHECKOUT_CANCEL_URL`
- `ROLESIFT_SMOKE_BASE_URL`
- `ROLESIFT_RLS_BASE_URL`
- `ROLESIFT_USER_A_TOKEN`
- `ROLESIFT_USER_B_TOKEN`
- `ROLESIFT_USER_A_ID`
- `ROLESIFT_USER_B_ID`
- `ROLESIFT_RLS_RUN_MUTATION`
- `ROLESIFT_RLS_RUN_DESTRUCTIVE`

The backend and test scripts include compatibility fallbacks for previous environment-variable names where they existed, but Vercel should be updated to the new RoleSift names before the next production release.

## Supabase/Auth Manual Updates

- Update Supabase Site URL and Redirect URLs to `https://rolesift.com` and any intentional `https://www.rolesift.com` variant.
- Update any Supabase Auth email templates, sender display names, and project branding in the Supabase dashboard to RoleSift.
- Do not rename existing database tables or applied migration history without a separate migration plan.

## Stripe Manual Updates

- Keep existing Stripe price/product IDs unchanged in code.
- In the Stripe Dashboard, manually rename any older user-facing product names/descriptions to RoleSift if they exist.
- Keep webhook secrets and price env vars unchanged unless the Stripe dashboard configuration is migrated separately.

## Chrome Web Store / Asset Follow-Up

- The tracked store icon file was renamed to `chrome-web-store-assets/rolesift-store-icon-128.png`.
- If any uploaded Chrome Web Store screenshots, listing images, or raster assets outside the repo contain the old wordmark, replace them manually.
- Update the Chrome Web Store listing name, single-purpose statement, privacy policy URL, support text, and test instructions to RoleSift.

## Remaining Old References

No old-brand text should remain in normal source, docs, manifests, or generated extension output. The only retained compatibility is dynamically constructed in code for legacy extension storage migration and historical result parsing.
