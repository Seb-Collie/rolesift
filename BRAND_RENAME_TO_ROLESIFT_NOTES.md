# Brand Rename To RoleSift Notes

## Summary

The project branding has been updated from RoleCheck to RoleSift across the web app, Chrome extension UI, extension manifest metadata, public copy, prompts, docs, package metadata, generated-icon script names, and safe internal browser/runtime identifiers.

Use:
- Display name: `RoleSift`
- Lowercase/slug: `rolesift`
- Hyphenated: `role-sift`

Do not use similarly spelled alternatives.

## Intentionally Not Fully Renamed

- The deployed Vercel preview origin still uses `https://rolecheck-five.vercel.app`. It remains in `src/lib/shared.js`, extension manifests, extension options, docs, and packaging scripts so the current deployed app and Chrome extension continue to work. Replace it only after the RoleSift production domain is configured.
- The applied Supabase migration filename `supabase/migrations/20260501000000_create_rolecheck_user_data.sql` was not renamed to avoid migration-history risk. The SQL content and comments now use RoleSift wording.
- Historical scan result compatibility still reads the legacy `roleCheckMeta` result key through dynamic fallback code, while new results write `roleSiftMeta`.
- Legacy browser/extension storage keys are read and migrated to new `rolesift_*` keys where practical, so existing testers are not forced through a hard reset.
- Old generated build artifacts under `dist/rolecheck-private-test*` are ignored/stale outputs. Re-run the extension package command to generate `dist/rolesift-private-test*`.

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

The backend and test scripts include compatibility fallbacks for the previous `ROLECHECK_*` names where they existed, but Vercel should be updated to the new names before the next production release.

## Supabase/Auth Manual Updates

- Update Supabase Site URL and Redirect URLs to the final RoleSift production domain when available.
- Update any Supabase Auth email templates, sender display names, and project branding in the Supabase dashboard from RoleCheck to RoleSift.
- Do not rename existing database tables or applied migration history without a separate migration plan.

## Stripe Manual Updates

- Keep existing Stripe price/product IDs unchanged in code.
- In the Stripe Dashboard, manually rename user-facing product names/descriptions from RoleCheck to RoleSift if they exist.
- Keep webhook secrets and price env vars unchanged unless the Stripe dashboard configuration is migrated separately.

## Chrome Web Store / Asset Follow-Up

- The tracked store icon file was renamed to `chrome-web-store-assets/rolesift-store-icon-128.png`.
- If any uploaded Chrome Web Store screenshots, listing images, or raster assets outside the repo contain the old RoleCheck wordmark, replace them manually.
- Update the Chrome Web Store listing name, single-purpose statement, privacy policy URL, support text, and test instructions to RoleSift.

## Remaining Old References

Any remaining `rolecheck` text should be limited to:
- the legacy Vercel preview URL,
- the intentionally preserved Supabase migration filename,
- this migration note,
- ignored stale build output in `dist/`.
