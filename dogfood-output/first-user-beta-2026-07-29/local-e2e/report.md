# Local packaged-extension E2E closure — 2026-07-29

Environment:

- RoleSift app/API: `http://127.0.0.1:4173`
- Local Supabase API: `http://127.0.0.1:54321`
- Local Postgres verification: `127.0.0.1:54322/postgres` (disposable credentials omitted)
- Read-only job fixture: `http://127.0.0.1:4177/generic-job-page.html`
- Package: `dist/rolesift-private-test`, version `0.1.38`, extension ID `acbejamelfjgaknicnlfpdnlbffggfgi`

## Compact journey

- Fresh agent-browser session: `rolesift-local-compact`
- Account: `compact.20260729@example.test`
- Invite: `LOCAL-COMPACT-20260729`
- Extension Options switched to `http://127.0.0.1:4173` before account work.
- Website signup succeeded and redirected to `/site/setup.html`.
- Synthetic non-sensitive CV text was pasted, processed by the local profile extractor, reviewed, consented, and saved.
- Extension web-auth login succeeded against the local backend.
- Real `chrome.action.openPopup()` surface measured `360×600` during the scan result.
- Manual job: Graduate Product Analyst, Example Labs, London; 405 pasted characters.
- Before-scan choice: Yes. Scan: Quick Check, explicit `Scan pasted job — 2 credits` confirmation.
- Result: High Potential, 79/100, recommended action `apply_after_tailoring`; visible next action: tailor the saved profile/CV evidence before applying.
- Visible balance moved from 30 to 28 invite-access credits.
- Screenshot: `compact-quick-result.png`.

## Expanded / supported-page journey

- Fresh agent-browser session: `rolesift-local-expanded`
- Account: `expanded.20260729@example.test`
- Invite: `LOCAL-EXPANDED-20260729`
- Extension Options switched to `http://127.0.0.1:4173` before account work.
- Website signup and a second independent synthetic CV/profile setup completed successfully.
- Trusted compact `Open side panel` click created `popup.html?surface=sidepanel` at `360×721`.
- Side-panel auth succeeded and direct extraction found `Graduate Support Analyst` on the local supported fixture.
- Before-scan choice: Maybe. Scan: Quick Check. Side-panel CTA handed off to the supported-page overlay, which retained the selection and required the final explicit `Scan this job · 2 credits` confirmation.
- Result: Possible Fit; recommended next step: check the evidence gap before investing in a full application.
- Visible balance moved from 30 to 28 invite-access credits; result footer reported `Quick Check scan · 2 credits used ... 6.3s`.
- Screenshot: `expanded-supported-quick-result.png`.

## Database observations

Read-only verification command:

```sh
psql "$LOCAL_DISPOSABLE_DB_URL" -P pager=off -c "select ... from auth.users ...; select ... from public.scan_results ...; select ... from public.scan_credit_events ...;"
```

- Compact user ID: `c7bb3fa6-3dd9-45c7-b225-b567d97c8dde`
- Compact result ID: `69eaff6f-bbf3-4c4e-b758-3f4b188ca1d7`; `quick`; `manual_paste`; 2 credits; `apply_after_tailoring`.
- Expanded user ID: `0a0a105c-21ef-4dd8-823b-042e1919b04f`
- Expanded result ID: `bee328eb-6465-462a-b0d8-810105b1f30b`; `quick`; `approved_direct_scan`; 2 credits; `apply_after_tailoring`.
- Each account has exactly one `invite_code_credit_grant` (+30), one `scan_credit_debit` (-2), and one `scan_completed` event linked to its result.
- Both structured profiles have `raw_cv_stored=false`, a non-null consent timestamp, and a non-null `rolesift-compact-profile-summary-v1` summary.

## Asset-fix retest

The first supported-page screenshot exposed a broken overlay wordmark (`naturalWidth=0`). The manifests were then patched so the brand-only web-accessible-resource rule covers HTTP and HTTPS origins and uses a dynamic URL; private and release packages were rebuilt and their contracts passed.

The existing expanded Chrome profile was retained. Developer mode's explicit Reload control reloaded the rebuilt unpacked extension, then the same fixture and selections were replayed. The server returned the previous scan with the visible message `Loaded previous scan — no credits charged.` The repaired wordmark loaded from a dynamic extension URL with `naturalWidth=2658` and `naturalHeight=984`.

Post-replay database verification still showed exactly one result, one `scan_credit_debit`, and one `scan_completed` event for the expanded account. The displayed balance remained 28.

- Fixed screenshot: `expanded-supported-quick-result-brand-fixed.png`.
- Residual blocker: none in the two requested local journeys.
