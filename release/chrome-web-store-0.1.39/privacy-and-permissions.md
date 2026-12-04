# Manifest-matched permissions and data-use review

Checked against the pinned ZIP's `manifest.json` and packaged code. These are draft technical explanations, not an owner certification of every production data practice. Chrome requires accurate purpose, permission, remote-code and data-use disclosures: [official privacy-field guidance](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

## Permission explanations

| Declared permission | Draft explanation / implementation |
|---|---|
| `storage` | Keep the signed-in extension session, preferences, account status and safe pending/result handoff state. Used by packaged `supabaseAuth.js` and the background worker; trusted-context access is configured. |
| `identity` | Open Chrome's web-auth flow and validate the callback state for RoleSift login. The backend exchanges a one-time code; credentials are not supplied by job-board pages. |
| `activeTab` | Obtain context for the tab where the user invokes RoleSift and maintain the intended role/return context. This does not mean the public package automatically reads third-party job descriptions. |
| `scripting` | Support packaged, user-invoked overlay/context code on RoleSift's own approved origin. Third-party public scanning is manual paste; do not describe this as broad job-board extraction. Verify the retained first-party path in signed-in package acceptance. |
| `sidePanel` | Show the RoleSift scanner alongside the user's browsing session. |
| `https://rolesift.com/*`, `https://www.rolesift.com/*` | Communicate with the RoleSift backend and run the first-party auth bridge. |

The release does **not** declare `tabs`, `contextMenus`, or optional broad HTTP/HTTPS host permissions. Existing historical material lists these incorrectly for the current public candidate. Do not paste those justifications into the dashboard. Private-test permissions are a different manifest.

## Remote code

Packaged extension JavaScript implements the extension. RoleSift API responses and server-side AI analysis are data, not code loaded for execution in the extension. Confirm the final uploaded artifact contains no remote script execution before selecting the dashboard's “No” answer. Do not infer remote-code use merely from authenticated API requests.

## Data-flow mapping for the Store form

| Data | Actual purpose and destination to disclose |
|---|---|
| Email/account identifiers and authentication session | RoleSift account login; Supabase Auth, RoleSift API and extension session storage. Never publish test credentials in listing text or screenshots. |
| Pasted job description and job/source metadata | User-requested analysis through the RoleSift backend and OpenAI. This is not background collection of general browsing history. |
| Reviewed structured profile and preferences | Profile-aware analysis and saved account setup, with the implemented processing/storage consent controls. |
| Raw CV input on the website | Transient parsing/AI extraction after consent; reviewed structured facts are saved, not raw CV files/text. Do not describe temporary processing as “never received.” |
| Scan results, job/application metadata and credit usage | History, user-requested application planning, allowance enforcement, account isolation and recovery. |
| Subscription/customer/payment references | Stripe-hosted billing and server-side entitlement handling. Card entry is hosted by Stripe; do not claim RoleSift stores card details. |
| Technical/error/usage records | Service reliability, security and billing reconciliation. Raw CV/job/profile text must not be copied into analytics or operational logs. |

Select the dashboard's current data categories based on the entire service flow and actual production processors. The table does not replace checking the form labels or the owner's declarations about selling, advertising, unrelated use and human access.

## Owner review before certification

- [ ] Public privacy URL and support page work without login; controller/address/support values are correct.
- [ ] Form answers agree with the deployed policy, processing contracts and current practices.
- [ ] Extension Limited Use statements and actual use/transfer of data agree.
- [ ] No raw CV persistence or sensitive text in analytics/logs; retention and export/deletion wording match implementation.
- [ ] Deletion can finish with the production billing configuration. Minimal deletion/audit records and provider retention exceptions are accurately disclosed.
- [ ] Final artifact permissions, code and screenshots match this packet.

Policy: https://rolesift.com/site/privacy-policy.html
Support: https://rolesift.com/site/contact-support.html
