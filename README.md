# RoleCheck - AI Job-Fit Review

RoleCheck is a Chrome Extension MVP inspired by the public Base44 prototype at `https://role-check-pro.base44.app/`. It injects a compact overlay into job pages and reviews a role for salary realism, contract clarity, scam or ghost-job risk, role expectations, career value, commute/flexibility, and CV fit.

This version is intentionally no-build: it uses plain JavaScript, HTML, and CSS so it can be loaded into Chrome immediately.

## What Is Included

- Chrome Extension Manifest V3 configuration.
- LinkedIn Jobs extractor.
- Google Search / Google Jobs fallback extractor.
- Selected-text fallback parser.
- Floating pill and slim side-panel overlay.
- Popup with credit balance and quick actions.
- Options page for CV, job preferences, backend URL, and credit plan.
- Local credit system:
  - Quick scan: 2 credits
  - Full + CV scan: 5 credits
  - Deep scan: 10 credits
  - Same-job re-scan: 1 credit
  - Dev testing plan: 10,000 credits, unlocked locally with a tester access code.
- Mock analysis engine so the extension works without a backend.
- Backend API abstraction for later AI integration.
- Static graduate-focused marketing website at `site/index.html`.
- Mock local login page at `site/login.html`.
- Student insights dashboard at `site/dashboard.html`.
- Developer/admin preview dashboard at `site/developer-dashboard.html`.
- Preview sandbox at `preview/index.html`.

## File Structure

```text
rolecheck-extension/
  manifest.json
  index.html
  site/
    index.html
    setup.html
    developer.html
    login.html
    dashboard.html
    developer-dashboard.html
    app.js
    site.css
    site.js
  src/
    background/index.js
    content/index.js
    content/extractors/googleJobs.js
    content/extractors/linkedinJobs.js
    content/extractors/genericSelection.js
    lib/shared.js
    lib/apiClient.js
    popup/popup.html
    popup/popup.css
    popup/popup.js
    options/options.html
    options/options.css
    options/options.js
    prompts/jobAnalysisPrompt.js
  preview/
    index.html
    preview.css
    preview.js
```

## Local Website And Preview

From this folder:

```bash
python3 -m http.server 4173
```

Then open:

```text
http://127.0.0.1:4173/
```

Useful local pages:

```text
http://127.0.0.1:4173/site/index.html
http://127.0.0.1:4173/site/login.html
http://127.0.0.1:4173/site/dashboard.html
http://127.0.0.1:4173/site/developer-dashboard.html
http://127.0.0.1:4173/site/setup.html
http://127.0.0.1:4173/site/developer.html
http://127.0.0.1:4173/preview/index.html
http://127.0.0.1:4173/src/options/options.html
```

The website is now positioned for students, graduates, and early-career applicants doing high-volume applications. The preview simulates a LinkedIn job page and loads the same content overlay used by the extension.
The site, login, dashboards, preview, setup page, options page, and developer guide all link back to each other so you can move through the project without touching the file tree.

## Mock Login And Dashboards

The login and dashboards are static prototype screens only:

- Student login stores a mock local session in `localStorage`.
- The student dashboard shows mock job-search metrics: jobs scanned, apply/skip/risky decisions, applications planned/completed, weekly usage, remaining scans, salary realism, contract breakdown, CV fit, and next actions.
- Developer dashboard uses a local sub-login code: `rolecheck-dev`.
- Developer setup pages and extension setup pages do not require login.
- Developer dashboard metrics and plan editing are mock/local only.

Do not treat this as production authentication. Production would require secure backend auth, server-side authorization, encrypted storage, audit logs, deletion controls, and a privacy policy before storing CV/profile/job application data.

## Load As A Chrome Extension

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this `rolecheck-extension` folder.
5. Visit a supported page:
   - `https://www.linkedin.com/jobs/...`
   - Google Search pages with job results.
   - Any normal `http` or `https` page using the right-click selected-text fallback.

## Test Checklist

- Website homepage loads at `/site/index.html`.
- Login page loads at `/site/login.html`.
- Student dashboard loads after local mock login.
- Developer dashboard unlocks with `rolecheck-dev`.
- Setup/profile page loads at `/site/setup.html`.
- Extension sandbox loads at `/preview/index.html`.
- RoleCheck pill opens in the sandbox.
- Full + CV scan returns a mock result and deducts credits.
- Options page saves profile/CV locally.
- Popup opens from the Chrome toolbar after loading unpacked.
- Selected-text scan appears in the right-click menu on normal pages.
- No real API keys are present in the extension.

## Backend Contract

The extension works with mocks until a backend URL is configured in Options. When configured, it posts to:

```text
POST {backendUrl}/api/analyze-job
```

Payload:

```json
{
  "job": {},
  "profile": {},
  "scanType": "quick"
}
```

Expected response shape:

```json
{
  "overallVerdict": "apply",
  "overallScore": 84,
  "confidence": "medium",
  "summary": "Short verdict.",
  "scores": {
    "cvFit": 79,
    "salaryRealism": 88,
    "contractClarity": 82,
    "scamRisk": 95,
    "careerValue": 80,
    "commuteFlexibility": 86,
    "roleExpectationClarity": 78
  },
  "flags": [],
  "positiveSignals": [],
  "missingInformation": [],
  "questionsToAsk": [],
  "cvFitNotes": {
    "matchedSkills": [],
    "missingSkills": [],
    "seniorityAssessment": "",
    "applicationAdvice": ""
  },
  "deepDive": {
    "expectationAudit": [],
    "careerValueRead": [],
    "riskReview": [],
    "applicationStrategy": [],
    "pricing": {
      "estimatedBackendCost": "$0.08-$0.25 per deep scan",
      "consumerCreditCharge": "10 credits",
      "profitabilityNote": "Keep backend cost below about $0.12-$0.15, or charge 12-15 credits."
    }
  }
}
```

## Privacy Note

CV text and preferences are stored in `chrome.storage.local`. If no backend URL is configured, scans are mocked locally. If a backend URL is configured, job data and the profile fields needed for the chosen scan may be sent to that backend. Do not claim "CV never leaves the browser" once a real backend is enabled unless CV matching is performed fully on-device.

## Credits And Tester Access

Credits in this MVP are not purchased or issued by a payment provider. They are local counters stored in `chrome.storage.local` under `rolecheck_credits`, with the available amount coming from `PLAN_LIMITS` in `src/lib/shared.js`.

The public website now markets subscriptions as scans rather than credits:

- Free: 8 scans lifetime.
- Starter: 10 scans weekly.
- Pro: 20 scans weekly.
- Graduate Sprint: 40 scans weekly.

Prototype price assumptions use GPT-5.4 mini standard pricing from OpenAI: `$0.75 / 1M input tokens` and `$4.50 / 1M output tokens`. Estimated scan costs are approximately:

- Quick scan: `$0.0038`.
- Full + CV scan: `$0.0099`.
- Deep scan: `$0.0203`.
- Average weighted scan mix: about `$0.0084` per scan before SaaS overhead.

Doubling raw API cost produces prices that are too low for support, payment fees, storage, product maintenance, and margin, so the prototype uses a 4x+ SaaS floor and rounds to student-friendly subscription prices.

The dev testing plan is guarded by a local tester permission stored under `rolecheck_permissions`. In Settings, enter the tester access code and then choose `Dev Testing` to reset the local balance to 10,000 credits.

This is a development convenience, not production-grade entitlement security. Once accounts and payments are added, credit balances and tester/admin permissions should be validated server-side so users cannot grant themselves credits by editing local extension storage.

## Next Production Steps

- Replace `https://api.rolecheck.example/*` in `manifest.json` with your real backend host.
- Add account authentication and server-side credit balances.
- Add a privacy policy and terms page.
- Replace mock salary heuristics with a real salary benchmark source.
- Run Chrome Web Store permission review with narrow host permissions once the unpacked extension is stable.
