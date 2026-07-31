#!/usr/bin/env node

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const contract = require("../api/privacy-contract");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

assert.equal(contract.PRIVACY_NOTICE_VERSION, "2026-07-31");
assert.equal(contract.TERMS_VERSION, "2026-07-31");
assert.equal(contract.MINIMUM_USER_AGE, 18);

const extractProfile = read("api/extract-profile.js");
assert.match(extractProfile, /consentType:\s*CV_PROCESSING_CONFIRMATION_TYPE/);
assert.match(extractProfile, /consentVersion:\s*PRIVACY_NOTICE_VERSION/);
assert.match(extractProfile, /consentText:\s*CV_PROCESSING_CONFIRMATION_TEXT/);
const extractRecord = markedSection(extractProfile, "await recordConsent(req, {", "});");
assert.doesNotMatch(extractRecord, /body\.(?:consent_text|consentText|consent_version|consentVersion)/);

const database = read("api/supabase-db.js");
const profileSaveRecord = markedSection(database, "async function saveJobFitProfile", "const profileJson");
assert.match(profileSaveRecord, /PROFILE_STORAGE_CONFIRMATION_TYPE/);
assert.match(profileSaveRecord, /PROFILE_STORAGE_CONFIRMATION_TEXT/);
assert.doesNotMatch(profileSaveRecord, /input\.(?:consent_text|consentText|consent_version|consentVersion|source_context|sourceContext)/);

const auth = read("api/auth-routes.js");
assert.match(auth, /termsAccepted[\s\S]*Terms to create an account/);
assert.match(auth, /ageConfirmed[\s\S]*at least/);
assert.match(auth, /terms_version:\s*TERMS_VERSION/);
assert.match(auth, /privacy_notice_version_presented:\s*PRIVACY_NOTICE_VERSION/);
assert.match(auth, /age_18_confirmed:\s*true/);

const signup = read("site/create-account.html");
assert.match(signup, /id="signupAgeConfirmed"[^>]*required/);
assert.match(signup, /id="signupTermsAccepted"[^>]*required/);
assert.match(signup, /Privacy Notice/);

const setup = read("site/setup.html");
assert.ok(setup.includes(contract.CV_PROCESSING_CONFIRMATION_TEXT));
assert.ok(setup.includes(contract.PROFILE_STORAGE_CONFIRMATION_TEXT));
assert.match(setup, /not used to train its models unless the customer opts in/);
assert.match(setup, /up to 30 days/);

const popup = read("src/popup/popup.html");
const popupJs = read("src/popup/popup.js");
assert.match(popup, /Before you scan/);
assert.match(popup, /RoleSift servers and OpenAI/);
assert.match(popup, /short job excerpts/);
assert.match(popup, /does not store the full submitted job description/);
assert.match(popupJs, /privacyNoticeButton[\s\S]*privacy-policy\.html/);
const clipboardHandler = markedSection(popupJs, "async function pasteFromClipboardFallback", "async function loadInitialState");
assert.doesNotMatch(clipboardHandler, /startManualScan\s*\(/, "Pasting clipboard text must never start or charge a scan");
assert.match(clipboardHandler, /Review the job description, scan depth, and credit cost, then click Scan/);

const app = read("site/app.js");
assert.match(app, /defaults = \{ necessary: true, analytics: false, marketing: false \}/);
assert.doesNotMatch(app, /data-cookie-(?:accept|reject)/);
assert.doesNotMatch(app, /\{ necessary: true, analytics: true, marketing: true \}/);
assert.match(app, /document\.addEventListener\("click"[\s\S]*closest\("a\[data-cookie-settings\]"\)/);
assert.match(app, /privacyControllerName/);
assert.match(app, /privacyControllerAddress/);

const policy = read("site/privacy-policy.html");
for (const phrase of [
  "Last updated 31 July 2026",
  "controller of personal information",
  "Purposes and lawful bases",
  "up to 30 days",
  "does not opt submitted API content into model training",
  "short exact excerpts",
  "does not store the full submitted job description",
  "Chrome Web Store Limited Use",
  "does not sell extension user data",
  "aged 18 or over",
  "acknowledge a data-protection complaint within 30 days",
  "within one month where required by law"
]) {
  assert.ok(policy.includes(phrase), `Privacy Notice must include: ${phrase}`);
}
assert.doesNotMatch(policy, /opened job description text|selected active job posting text/i);

const cookiePolicy = read("site/cookie-policy.html");
assert.match(cookiePolicy, /does not currently set optional analytics/);
assert.match(cookiePolicy, /keeps those categories off and unavailable/);

const terms = read("site/terms.html");
assert.match(terms, /must be at least 18/);
assert.match(terms, /By creating an account, you agree to these Terms/);
assert.match(terms, /AI-generated output can be incomplete/);

const acquisition = read("api/acquisition-config.js");
assert.match(acquisition, /signupEnabled = acquisitionConfigured && \(!isProductionRuntime\(env\) \|\| privacyControllerConfigured\)/);
assert.match(auth, /SIGNUP_PRIVACY_CONFIGURATION_REQUIRED/);

console.log("Privacy and consent contract checks passed.");

function markedSection(source, start, end) {
  const startIndex = source.indexOf(start);
  assert.notEqual(startIndex, -1, `Missing start marker: ${start}`);
  const endIndex = source.indexOf(end, startIndex);
  assert.notEqual(endIndex, -1, `Missing end marker: ${end}`);
  return source.slice(startIndex, endIndex + end.length);
}
