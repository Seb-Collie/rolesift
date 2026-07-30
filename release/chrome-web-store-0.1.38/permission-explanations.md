# Chrome Web Store privacy-practices answers — 0.1.38

Use this copy for the immutable `0.1.38` package only. The answers describe `dist/rolesift-release.zip`, not the broader development tree.

## Single purpose

RoleSift helps students, graduates, and early-career applicants decide how much effort to spend on a job application. After an explicit user action, the extension accepts a pasted job description or reads a job from a RoleSift-approved direct-scan page, sends the selected role information and any user-approved structured profile evidence to the authenticated RoleSift service, and displays Quick Check, Profile Match, or Application Strategy decision support. It does not auto-apply, contact employers, scrape browsing activity in the background, capture restricted third-party pages directly, or call AI providers from the browser.

## Permission justifications

### `storage`

RoleSift uses `chrome.storage` to retain the minimum extension state needed across popup closure and Manifest V3 service-worker restarts: the user's RoleSift session, account/status cache, extension preferences, user-approved structured profile context, safe scan handoff state, and cached RoleSift result metadata. Authentication state is extension-scoped, is not exposed to webpage scripts, and is cleared when the user logs out. RoleSift does not use this permission to read another extension's data or unrelated browser data.

### `identity`

RoleSift uses `chrome.identity.getRedirectURL()` and the user-initiated `chrome.identity.launchWebAuthFlow()` flow to sign the user into their RoleSift account. Chrome returns the verified extension callback to the service worker; RoleSift validates the callback origin and one-time state, exchanges a short-lived single-use code with `https://rolesift.com`, and stores the resulting RoleSift session in extension-scoped storage. The extension does not request the user's Chrome profile email, Google OAuth token, Google password, or other Google account data. This permission is necessary to authenticate the extension without exposing RoleSift credentials or session tokens to ordinary webpage scripts.

### `activeTab`

RoleSift uses temporary `activeTab` access only after the user opens or invokes the extension. It identifies the current tab and its URL so the extension can choose the safe RoleSift-approved direct-scan workflow or present the manual-paste/unsupported-page path. It does not read the user's complete tab list or browsing history, does not monitor tabs for advertising, and does not request persistent access to unrelated sites.

### `scripting`

RoleSift uses `chrome.scripting` to inject only the JavaScript extractor packaged inside the extension, and only after the user explicitly starts a scan on a RoleSift-approved direct-scan page. The extractor reads the current job information needed for the requested analysis. Restricted and unknown third-party sites remain paste-only in this public package. RoleSift does not inject advertising, execute remotely hosted code, or run an always-on third-party page scraper.

### `sidePanel`

RoleSift uses `chrome.sidePanel` to display its packaged job-review interface beside the page the user is considering. The side panel lets the user paste or review job text, choose a scan tier, see the credit cost and data disclosure before starting, and keep the resulting decision support visible while reviewing the job. It opens from an explicit toolbar or extension action and does not itself grant access to page content; page access remains controlled separately by the manifest, `activeTab`, `scripting`, domain policy, and user action.

## Host-permission justifications

### `https://rolesift.com/*`

Required to open the RoleSift login flow, exchange the extension's one-time authentication code, retrieve the signed-in user's account/profile/credit status, submit user-initiated scan and feedback requests, and link to RoleSift privacy, support, settings, history, and account controls over HTTPS. It also permits the packaged RoleSift session bridge and approved direct-scan flow on RoleSift-owned pages.

### `https://www.rolesift.com/*`

Required for the same RoleSift-owned authentication, account, API, legal/support, and approved direct-scan behaviour when a user reaches the `www` form of the production domain. The permission is limited to RoleSift-owned HTTPS pages. The public package requests no third-party job-board host permissions and no `<all_urls>` access.

## Remote-code declaration

Select: **No, I am not using remote code.**

Justification: All executable JavaScript, HTML, CSS, and assets run by the extension are included in the submitted package. The service worker's `importScripts()` calls reference packaged local files only. The extension sends HTTPS requests to the RoleSift backend and renders returned data, but it does not download or execute JavaScript, WebAssembly, `eval` strings, or other remotely hosted code. AI processing occurs server-side; model output is treated as data and is never executed as extension code.

## Data-use disclosures

Chrome defines handling broadly to include collecting, transmitting, using, or sharing. Use the conservative selections below.

### Personally identifiable information — select **Yes**

RoleSift handles the signed-in user's RoleSift account email, account identifier, optional display/profile information, and user-approved structured career evidence so it can authenticate the account, show the correct account and credit state, and provide profile-aware job-fit results. This information is used only to provide, secure, support, and improve the user-facing RoleSift service; it is not sold or used for advertising.

### Financial and payment information — select **Yes**

The extension handles limited RoleSift billing metadata such as plan name, subscription/access status, credit allowance, and credit usage so it can show feature availability and prevent unauthorised scans. It does not request, receive, store, or display card numbers, bank details, or payment authentication data. Stripe handles payment-card information outside the extension.

### Authentication information — select **Yes**

The extension handles a short-lived one-time authentication code and the resulting RoleSift access/refresh session needed to keep the user signed in and authorise RoleSift API requests. Callback origin and state are validated, the code is single-use, session data remains extension-scoped, and webpage scripts cannot read it. RoleSift passwords and Google credentials are not collected by the extension.

### Personal communications — select **No**

The extension does not read email, direct messages, chat content, or other private communications. A support link may open the user's mail client, but the extension does not read or collect the resulting message.

### Location — select **Yes**

RoleSift may handle a job's stated location and location/work-style preferences the user deliberately includes in their structured profile because these facts affect job fit. The extension does not request device geolocation, GPS, precise live location, or background location access.

### Web history — select **Yes**

RoleSift may handle the URL of the current job page the user explicitly chooses to scan so the result can be tied to the correct role and safely reopened. It does not collect the user's general browsing history, visited-page list, background navigation, or unrelated URLs, and it does not use job URLs for advertising.

### User activity — select **Yes**

RoleSift handles user-initiated extension actions needed to operate the service, such as chosen scan tier, scan request/status, feedback, result handoff, and credit/account events. This information is used for the requested feature, security, allowance integrity, reliability, and privacy-safe product improvement—not advertising or cross-site tracking.

### Website content — select **Yes**

RoleSift handles job description text, job title/company/location metadata, and an optional job URL that the user pastes or explicitly chooses to scan on an approved direct-scan page. For profile-aware scans it also uses the user's reviewed structured profile evidence. The extension shows a disclosure before the scan begins. Restricted and unknown third-party pages are paste-only in `0.1.38`; RoleSift does not scrape their content in the background.

### Health information — select **No**

RoleSift does not request or need health or medical information. Its interface and privacy notice tell users not to submit medical, disability, or other unnecessary sensitive information.

### Form data or user-generated content — select **Yes if the dashboard presents either category separately**

RoleSift handles information the user deliberately enters for the requested feature, including pasted job text, reviewed structured career/profile facts and preferences, scan choices, and optional feedback. It is used to provide and improve the requested job-fit analysis and account experience. RoleSift does not use this content for advertising or sell it. This content is already covered by the personally identifiable information, user activity, and website content answers above; select the additional category if Chrome displays it as a separate disclosure field.

## Data-use purposes

- **App functionality:** Yes — authentication, account/credit state, user-requested job analysis, profile-aware results, history handoff, feedback, export, and deletion controls.
- **Personalisation:** Yes — only to compare a selected job with the user's reviewed structured job-fit profile and preferences when the user chooses a profile-aware scan.
- **Account management:** Yes — sign-in, session continuity, plan/credit display, support, export, and deletion.
- **Security and fraud prevention:** Yes — callback validation, access enforcement, rate limits, credit integrity, abuse prevention, and privacy-safe operational diagnosis.
- **Analytics/product improvement:** Yes, limited — privacy-safe operational events and user-submitted feedback may be used to improve reliability and the disclosed RoleSift feature; raw CV files/text, full job text, authentication tokens, and payment-card data are excluded from analytics/operational logs.
- **Developer advertising or marketing:** No.
- **Personalised, retargeted, or interest-based advertising:** No.
- **Creditworthiness or lending:** No.

## Processing and sharing explanation

The extension sends personal or sensitive data only over HTTPS to the RoleSift backend when needed for authentication or a user-requested feature. RoleSift uses Supabase for authentication/database services and Vercel for hosting/backend execution. When the user explicitly requests AI profile extraction or a scan, the RoleSift backend may send the necessary CV/profile or job-fit content to the OpenAI API; the extension never calls OpenAI directly and contains no AI-provider key. Stripe handles payment processing outside the extension; the extension receives only limited server-owned plan, subscription, and credit state.

Raw CV files/text are not retained by the current profile setup after extraction. A reviewed structured profile is saved only after a separate confirmation. Scan/account records are retained and made available for export/deletion according to the RoleSift Privacy Notice and legal/security retention limits.

## Limited Use certifications

Certify all of the following because they match the `0.1.38` behaviour and source privacy notice:

- RoleSift does not sell extension user data.
- RoleSift uses and transfers extension user data only to provide, secure, support, or improve the disclosed single-purpose job-fit service, to comply with law, or for permitted security/transaction circumstances.
- RoleSift does not use or transfer extension user data for personalised, retargeted, or interest-based advertising.
- RoleSift does not use or transfer extension user data to determine creditworthiness or for lending.
- Human access is prohibited except with the user's affirmative agreement for support, when necessary for security/abuse investigation, to comply with law, or for aggregated and anonymised internal operations.

## Privacy-policy URL

`https://rolesift.com/site/privacy-policy.html`

Do not submit until that public URL is reachable while signed out and reproduces the current controller, support, extension-data, processor, retention, export/deletion, complaint, consent, and Limited Use disclosures.
