# Extension File Not Found Fix

## Root Cause

The checked-in and packaged RoleSift manifests correctly point to `src/popup/popup.html`, and that file exists in both the source tree and `dist/rolesift-private-test`.

The `ERR_FILE_NOT_FOUND` popup is therefore most consistent with Chrome still loading a stale unpacked extension folder, especially an older generated folder that was removed during the RoleSift packaging step. The RoleSift build now outputs `dist/rolesift-private-test`; old generated folders should not be loaded in Chrome.

## Files Changed

- `scripts/validate-extension-package.js`
- `scripts/package-extension-private.js`
- `package.json`

## Correct Unpacked Folder

Load this folder in `chrome://extensions`:

```text
dist/rolesift-private-test
```

Do not load an old `dist/rolecheck-private-test` folder or any renamed/deleted generated folder.

## Correct Build Commands

```bash
npm run build:extension:private
npm run validate:extension
npm run package:extension:private
```

`npm run package:extension:private` rebuilds the extension, validates manifest file references, and creates the upload ZIP.

## Chrome Web Store Upload ZIP

Upload:

```text
dist/rolesift-private-test.zip
```

## What Validation Checks

The validation script checks:

- `action.default_popup`
- `options_page`
- background service worker
- content script JS/CSS paths
- icon paths
- non-glob web accessible resources
- popup/options HTML `src` and `href` references

## Remaining TODOs

- In Chrome, remove any stale unpacked extension still loaded from old generated folders.
- Load unpacked from `dist/rolesift-private-test`.
- Click the extension icon and confirm the popup opens.
- Open the options page and confirm settings load.
- Open a supported job page and confirm the overlay injects.
