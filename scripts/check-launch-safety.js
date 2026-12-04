#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  checkReservationRecovery();
  checkAtomicScanSettlement();
  checkAtomicScanRepair();
  checkTimeoutBudget();
  checkServerEntitlementGates();
  checkRolePathBetaGate();
  checkAdminTestCreditConfig();
  checkDeletedCacheFilter();
  checkSignupRecovery();
  checkPasteScannerContract();
  checkSetupStatusAccessibility();
  checkPublicWebArtifactContract();
  checkMobileNavigationFocus();
  checkLocalXlsxAndCsp();
  checkSafePublicFallbacks();
  await checkGeneratedWorkbook();
  console.log("Launch safety checks passed.");
}

function checkRolePathBetaGate() {
  const acquisition = require("../api/acquisition-config");
  assert.equal(acquisition.isRolePathEnabled({
    ROLESIFT_ACQUISITION_MODE: "private_beta",
    ROLESIFT_ROLEPATH_ENABLED: "true"
  }), false, "Private beta must override an accidental RolePath enable flag.");
  assert.equal(acquisition.isRolePathEnabled({
    ROLESIFT_ACQUISITION_MODE: "public_free"
  }), false, "RolePath must fail closed when not explicitly enabled.");
  assert.equal(acquisition.isRolePathEnabled({
    ROLESIFT_ACQUISITION_MODE: "public_free",
    ROLESIFT_ROLEPATH_ENABLED: "true"
  }), true, "RolePath must remain reversibly available after beta.");

  const api = read("api/application-playbook.js");
  const handlerStart = api.indexOf("async function handleApplicationPlaybook");
  const handlerEnd = api.indexOf("async function readOwnedPlaybookContext", handlerStart);
  const handler = api.slice(handlerStart, handlerEnd);
  const gateIndex = handler.indexOf("if (!isRolePathEnabled())");
  const rateLimitIndex = handler.indexOf("enforceRateLimit");
  const authIndex = handler.indexOf("getAuthenticatedUser");
  assert.ok(gateIndex >= 0 && gateIndex < rateLimitIndex, "RolePath API must fail before rate limiting.");
  assert.ok(gateIndex >= 0 && gateIndex < authIndex, "RolePath API must fail before authentication or data access.");

  const vercel = JSON.parse(read("vercel.json"));
  const route = (src) => vercel.routes.find((entry) => entry.src === src);
  assert.equal(route("/dashboard/playbook/?")?.dest, "/api/index.js");
  assert.equal(route("/site/playbook.html")?.dest, "/api/index.js");

  const app = read("site/app.js");
  assert.match(app, /rolePathEnabled:\s*false/);
  assert.match(app, /rolePathUiEnabled\(\) \? `<article class="dashboard-card wide">[\s\S]*?RolePath/);
  assert.match(app, /data-rolepath-entry/);

  const features = read("site/features.html");
  assert.match(features, /<article class="feature-tile" data-rolepath-entry hidden>[\s\S]*?<h3>RolePath<\/h3>/);
  assert.match(features, /<div class="flow-card-intro" data-rolepath-entry hidden>[\s\S]*?stroke="url\(#playbookgrad\)"/);
  assert.doesNotMatch(features, /<div class="flow-card-intro" data-rolepath-entry hidden>[\s\S]*?stroke="url\(#scangrad\)"/);
  assert.match(features, /application-playbook-preview[^>]*data-rolepath-entry hidden/);
  const productionHtml = fs.readdirSync(path.join(root, "site"))
    .filter((name) => name.endsWith(".html") && !name.startsWith("dev-"));
  for (const name of productionHtml) {
    const html = read(path.join("site", name));
    const previewLinks = html.match(/<a[^>]*href="\/site\/features\.html#playbook-preview"[^>]*>/g) || [];
    for (const link of previewLinks) {
      assert.match(link, /data-rolepath-entry/);
      assert.match(link, /\shidden(?:\s|>)/);
    }
  }
  assert.ok(fs.existsSync(path.join(root, "site", "playbook.html")), "RolePath production source must be preserved.");
  assert.ok(fs.existsSync(path.join(root, "site", "dev-playbook.html")), "RolePath developer preview must be preserved.");
}

function checkSafePublicFallbacks() {
  const image = require("../api/generate-image");
  assert.equal(
    image.__test.safeErrorMessage(new Error("connect ECONNREFUSED internal-image-host"), 500),
    "Image generation is temporarily unavailable."
  );

  const options = read("src/options/options.js");
  assert.doesNotMatch(options, /remaining:\s*47|plan:\s*["']pro["']/, "public options fallback must not fabricate a paid account");
  assert.doesNotMatch(options, /START_EXTENSION_AUTH_FLOW[\s\S]{0,300}authenticated:\s*true/, "public options fallback must not simulate successful authentication");

  const siteRoot = path.join(root, "site");
  const productionPages = fs.readdirSync(siteRoot).filter((name) => name.endsWith(".html") && !name.startsWith("dev-"));
  for (const name of productionPages) {
    const html = fs.readFileSync(path.join(siteRoot, name), "utf8");
    assert.ok((html.match(/<footer\b/g) || []).length <= 1, `${name} should expose at most one footer landmark`);
    const skipTarget = html.match(/class="skip-link" href="#([^"]+)"/)?.[1];
    assert.ok(skipTarget, `${name} should include a keyboard skip link`);
    assert.match(html, new RegExp(`id=["']${skipTarget}["']`), `${name} skip link should reference an existing target`);
    for (const imageTag of html.match(/<img\b[^>]*>/g) || []) {
      if (!/\bsrc=/.test(imageTag)) continue;
      assert.match(imageTag, /\bwidth="\d+"/, `${name} static images should reserve intrinsic width`);
      assert.match(imageTag, /\bheight="\d+"/, `${name} static images should reserve intrinsic height`);
    }
  }

  const css = read("site/site.css");
  assert.doesNotMatch(css, /transition:\s*all\b/, "site transitions should name the properties they animate");
  assert.match(css, /\.faq-item > summary:focus-visible[\s\S]*outline:\s*3px solid/, "FAQ disclosures should retain a visible keyboard focus ring");
}

function checkSetupStatusAccessibility() {
  const setup = read("site/setup.html");
  const app = read("site/app.js");
  assert.match(setup, /id="setupSaveStatus"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"/, "setup must expose a persistent live status target");
  assert.match(setup, /id="jobFitProfileStatus"[^>]*role="status"[^>]*aria-live="polite"/, "CV extraction status must be announced");
  assert.match(app, /placeSetupStatusInActiveStep\(state\.step\)/, "setup status must move into the active wizard step");
  assert.match(app, /Please enter your first name before continuing[\s\S]{0,120}control:\s*nameInput/, "missing first name must identify its invalid control");
  assert.match(app, /showSetupFieldError\(consent,\s*"Please confirm you agree to save/, "missing storage consent must use the active setup error region");
  assert.match(app, /control\.setAttribute\("aria-describedby",[\s\S]{0,180}control\.setAttribute\("aria-invalid",\s*"true"\)[\s\S]{0,120}control\.focus/, "setup errors must associate and focus the invalid control");
  assert.match(app, /if \(nextStep > state\.step\) \{[\s\S]{0,260}validateSetupStep\(s, state\)/, "forward step-indicator navigation must validate every unfinished prior step");
  assert.doesNotMatch(app, /nextStep !== 3/, "first-run users must not bypass name and CV setup through the third step indicator");
  const saveHandler = app.slice(app.indexOf("async function handleSaveJobFitProfile"), app.indexOf("function renderJobFitProfileReview"));
  assert.doesNotMatch(saveHandler, /renderJobFitProfileStatus/, "step-four save feedback must not be written into the hidden CV extraction step");
}

function checkPublicWebArtifactContract() {
  const {
    copyPublicArtifacts,
    listFiles,
    verifyPublicArtifact,
    verifyNavbarFixMarker
  } = require("./build-vercel");
  const artifactRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rolesift-public-artifact-"));
  try {
    copyPublicArtifacts(root, artifactRoot);
    verifyPublicArtifact(artifactRoot);
    verifyNavbarFixMarker(artifactRoot);

    const inventory = listFiles(artifactRoot);
    for (const required of [
      "site/index.html",
      "site/admin-validation.html",
      "site/setup.html",
      "site/playbook.html",
      "site/app.js",
      "site/site.css",
      "site/assets/brand/rolesift-logo-dark.png",
      "src/lib/applicationPlaybookShared.js"
    ]) {
      assert.ok(inventory.includes(required), `public artifact must retain ${required}`);
    }
    assert.equal(inventory.some((file) => /^preview\//i.test(file)), false, "public artifact must exclude the preview sandbox");
    assert.deepEqual(
      inventory.filter((file) => /^site\/admin-/i.test(file)),
      ["site/admin-validation.html"],
      "public artifact must expose only the authenticated admin validation page"
    );
    assert.equal(inventory.some((file) => /^site\/(?:dev-|developer)/i.test(file)), false, "public artifact must exclude developer pages");
    assert.deepEqual(inventory.filter((file) => file.startsWith("src/")), ["src/lib/applicationPlaybookShared.js"], "public artifact must not publish extension source trees");

    const forbiddenFixture = path.join(artifactRoot, "site", "dev-regression-fixture.html");
    fs.writeFileSync(forbiddenFixture, "fixture", "utf8");
    assert.throws(() => verifyPublicArtifact(artifactRoot), /Forbidden development\/test artifact/, "post-build inventory verification must reject a newly introduced fixture");
  } finally {
    fs.rmSync(artifactRoot, { recursive: true, force: true });
  }

  const vercel = JSON.parse(read("vercel.json"));
  const buildSources = vercel.builds.map((build) => build.src);
  const routes = new Map(vercel.routes.map((route) => [route.src, route]));
  assert.equal(buildSources.includes("preview/**"), false, "Vercel must not publish the preview sandbox");
  assert.equal(buildSources.includes("src/popup/**"), false, "Vercel must not publish extension popup source");
  assert.equal(buildSources.includes("src/content/**"), false, "Vercel must not publish extension content-script source");
  assert.ok(buildSources.includes("src/lib/applicationPlaybookShared.js"), "Vercel must retain the RolePath shared browser library");
  assert.equal(routes.get("/preview/(.*)")?.status, 404, "Vercel must fail closed for preview sandbox routes");
  assert.equal(routes.get("/site/developer(.*)")?.status, 404, "Vercel must fail closed for developer routes");
  assert.equal(routes.get("/admin/validation/?")?.dest, "/site/admin-validation.html", "Vercel must retain the authenticated admin validation route");
  assert.equal(routes.get("/site/admin-(?!validation\\.html$)(.*)")?.status, 404, "Vercel must fail closed for other static admin pages");
  const vercelIgnore = read(".vercelignore");
  assert.doesNotMatch(vercelIgnore, /^site\/admin-\*$/m, "Vercel ignore rules must not remove admin validation");
  assert.match(vercelIgnore, /^site\/admin-image-generator\*$/m, "Vercel ignore rules must keep local admin image tools private");
  const server = read("server.js");
  assert.match(server, /SERVE_DEV_PAGES === "1" && process\.env\.NODE_ENV !== "production" && !process\.env\.VERCEL/, "the local developer-page override must be ignored in production and on Vercel");
  assert.match(server, /\^preview\(\?:\\\/\|\$\)/, "production Node serving must also block the preview sandbox");
  assert.match(server, /\^site\\\/admin-\(\?!validation\\\.html\$\)/, "production Node serving must expose only admin validation");
}

function checkAdminTestCreditConfig() {
  const admin = require("../api/admin-validation");
  const previousEmail = process.env.ADMIN_TEST_CREDIT_EMAIL;
  const previousAmount = process.env.ADMIN_TEST_CREDIT_AMOUNT;
  try {
    process.env.ADMIN_TEST_CREDIT_EMAIL = "acceptance+rolesift-test-user@example.com";
    process.env.ADMIN_TEST_CREDIT_AMOUNT = "300";
    assert.equal(admin.adminTestCreditEmail(), "acceptance+rolesift-test-user@example.com");
    assert.equal(admin.adminTestCreditAmount(), 300);
    process.env.ADMIN_TEST_CREDIT_AMOUNT = "1001";
    assert.throws(() => admin.adminTestCreditAmount(), /integer from 1 to 1000/);
  } finally {
    if (previousEmail === undefined) delete process.env.ADMIN_TEST_CREDIT_EMAIL;
    else process.env.ADMIN_TEST_CREDIT_EMAIL = previousEmail;
    if (previousAmount === undefined) delete process.env.ADMIN_TEST_CREDIT_AMOUNT;
    else process.env.ADMIN_TEST_CREDIT_AMOUNT = previousAmount;
  }
}

function checkAtomicScanSettlement() {
  const sql = read("supabase/migrations/20260615180000_atomic_scan_result_settlement.sql");
  assert.match(sql, /^\s*--[\s\S]*\bbegin;\s*$/im);
  assert.match(sql, /\bcommit;\s*$/i);
  assert.match(sql, /create or replace function public\.complete_scan_credit_reservation/i);
  assert.match(sql, /perform pg_advisory_xact_lock\(hashtext\(target_user_id::text\)::bigint\)/i);
  assert.match(sql, /insert into public\.scan_results[\s\S]*insert into public\.scan_credit_events/i);
  assert.match(sql, /idempotency_state := 'already_completed'/i);
  assert.match(sql, /idempotency_state := 'already_refunded'/i);
  assert.match(sql, /event_type = 'scan_completed'[\s\S]*idempotency_state := 'already_completed'/i);
  assert.match(sql, /set deleted_at = coalesce\(result\.deleted_at, now\(\)\)/i);
  assert.match(sql, /create or replace function public\.recover_stale_scan_credit_reservations[\s\S]*result\.reservation_event_id = debit_row\.id/i);
  assert.match(sql, /grant execute on function public\.complete_scan_credit_reservation\(uuid, uuid, jsonb, text, text, text\)[\s\S]*to service_role/i);
  assert.match(sql, /grant execute on function public\.refund_scan_credit_reservation\(uuid, uuid, text, uuid\)[\s\S]*to service_role/i);

  const analyze = read("api/analyze-job.js");
  assert.match(analyze, /storeScanResult\([\s\S]*reservation: creditReservation/);
  assert.match(analyze, /creditReservationFinalized = true/);

  const access = read("api/scan-access.js");
  assert.match(access, /async function completeScanCreditReservation/);
  assert.match(access, /rpc\/complete_scan_credit_reservation/);
  assert.match(access, /attempt < 2/);
  assert.match(access, /refundOutcome\?\.completed|completed: idempotencyState === "already_completed"/);
}

function checkReservationRecovery() {
  const sql = read("supabase/migrations/20260612090000_recover_stale_scan_reservations.sql");
  assert.match(sql, /^\s*--[\s\S]*\bbegin;\s*$/im);
  assert.match(sql, /\bcommit;\s*$/i);
  assert.match(sql, /create or replace function public\.recover_stale_scan_credit_reservations/i);
  assert.match(sql, /debit\.source like '%:reserved'/i);
  assert.match(sql, /created_at <= now\(\) - make_interval/i);
  assert.match(sql, /completed\.related_event_id = debit\.id[\s\S]*completed\.event_type = 'scan_completed'/i);
  assert.match(sql, /idempotency_state := 'stale_refunded'/i);
  assert.match(sql, /idempotency_state := 'completed_replay'/i);
  assert.match(sql, /idempotency_state := 'completed_without_cache'/i);
  assert.match(sql, /candidate\.created_at > now\(\) - interval '2 minutes'/i);
  assert.match(sql, /grant execute on function public\.recover_stale_scan_credit_reservations\(uuid, integer\)[\s\S]*to service_role/i);

  const access = read("api/scan-access.js");
  assert.match(access, /recoverStaleScanCreditReservations\(userId\)/);
  assert.match(access, /"completed_replay"[\s\S]*"completed_without_cache"[\s\S]*"stale_refunded"/);

  const analyze = read("api/analyze-job.js");
  assert.match(analyze, /SCAN_RESERVATION_EXPIRED/);
  assert.match(analyze, /SCAN_RESULT_UNAVAILABLE/);
}

function checkTimeoutBudget() {
  const analyze = read("api/analyze-job.js");
  assert.match(analyze, /SCAN_EXECUTION_BUDGET_MS = 44_000/);
  assert.match(analyze, /POST_AI_EXECUTION_RESERVE_MS = 10_000/);
  assert.match(analyze, /DEFAULT_DATABASE_STAGE_TIMEOUT_MS = 6_000/);
  assert.match(analyze, /REFUND_STAGE_TIMEOUT_MS = 5_000/);
  assert.match(analyze, /boundedTimedStage/);
  assert.match(analyze, /queueBestEffortTelemetry/);
  assert.match(analyze, /deep: 34_000/);
  assert.match(analyze, /MAX_OPENAI_TIMEOUT_MS = 36_000/);
  assert.match(analyze, /remainingProviderBudget < MIN_OPENAI_TIMEOUT_MS/);
}

function checkServerEntitlementGates() {
  const access = read("api/scan-access.js");
  const history = read("api/dashboard-data.js");
  const applications = read("api/applications-data.js");
  const guard = read("site/page-guard.js");
  const historyStart = history.indexOf("async function handleScanHistory");
  const historyEnd = history.indexOf("async function getDashboardContext", historyStart);
  assert.match(access, /async function requireAccountEntitlement/);
  assert.match(history.slice(historyStart, historyEnd), /await requireAccountEntitlement\(context\.user, context\.accessToken\)/);
  assert.match(applications, /await requireAccountEntitlement\(context\.user, context\.accessToken\)/);
  assert.match(guard, /if \(!token\) return \{ blocked: true, reason: "service_unavailable" \}/);
  assert.match(guard, /if \(!account\?\.ok\) return \{ blocked: true, reason: "service_unavailable" \}/);
  assert.match(guard, /catch \{[\s\S]*return \{ blocked: true, reason: "service_unavailable" \}/);
}

function checkDeletedCacheFilter() {
  const analyze = read("api/analyze-job.js");
  const cacheStart = analyze.indexOf("async function findCachedScanCandidate");
  const cacheEnd = analyze.indexOf("function cachedScanLooksLikeMissingJobDetails", cacheStart);
  assert.match(analyze.slice(cacheStart, cacheEnd), /deleted_at: "is\.null"/);
}

function checkAtomicScanRepair() {
  const sql = read("supabase/migrations/20260620120000_scan_result_repair_integrity.sql");
  assert.match(sql, /create or replace function public\.reserve_scan_result_repair/i);
  assert.match(sql, /create or replace function public\.complete_scan_result_repair/i);
  assert.match(sql, /create or replace function public\.reserve_scan_work/i);
  assert.match(sql, /perform pg_advisory_xact_lock\(hashtext\(target_user_id::text\)::bigint\)/i);
  assert.match(sql, /credits_delta[\s\S]*0[\s\S]*analyze-job-cache-repair:reserved/i);
  assert.match(sql, /update public\.scan_results[\s\S]*result_json = payload\.result_json/i);
  assert.match(sql, /target_user_id, 'scan_completed', null, 0, target_invalid_scan_result_id/i);
  assert.match(sql, /revoke all on function public\.reserve_scan_result_repair[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.complete_scan_result_repair[\s\S]*to service_role/i);
}

function checkSignupRecovery() {
  const auth = read("api/auth-routes.js");
  assert.match(auth, /data\.inviteRecoveryRequired = !data\.inviteCodeStatus\?\.ok/);
  assert.doesNotMatch(auth, /if \(!data\.inviteCodeStatus\?\.ok\) throw accessCodeError/);
  assert.match(read("site/app.js"), /if \(!inviteStatus\?\.ok\)[\s\S]*invite-access\.html/);
}

function checkPasteScannerContract() {
  const app = read("site/app.js");
  assert.match(app, /allowance\?\.scanCreditCosts/);
  assert.match(app, /allowance\?\.allowedScanTypes/);
  assert.match(app, /X-RoleSift-Request-Id/);
  assert.match(app, /request_id: requestId/);
  assert.match(app, /form\.dataset\.scanRequestId/);
}

function checkMobileNavigationFocus() {
  const css = read("site/site.css");
  const focusRule = css.match(/\.mobile-nav-panel \.nav-link:focus-visible[\s\S]*?\}/)?.[0] || "";
  assert.match(focusRule, /outline:\s*3px solid/i);
  assert.doesNotMatch(focusRule, /outline:\s*(?:none|0)/i);
}

function checkLocalXlsxAndCsp() {
  const app = read("site/app.js");
  const applications = read("site/applications.html");
  const vercel = read("vercel.json");
  const config = JSON.parse(vercel);
  const csp = config.headers[0].headers.find((header) => header.key === "Content-Security-Policy")?.value || "";
  const scriptDirective = csp.split(";").find((directive) => directive.trim().startsWith("script-src")) || "";
  assert.doesNotMatch(app, /cdn\.sheetjs\.com|window\.XLSX/);
  assert.match(applications, /\/site\/xlsx-export\.js/);
  assert.equal(scriptDirective.trim(), "script-src 'self'");
  assert.doesNotMatch(csp, /'unsafe-inline'/);
  assert.doesNotMatch(scriptDirective, /https:/);

  const publicHtml = fs.readdirSync(path.join(root, "site"))
    .filter((name) => name.endsWith(".html") && !name.startsWith("dev-"));
  for (const name of publicHtml) {
    const html = read(path.join("site", name));
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${name} must not contain inline scripts`);
    assert.doesNotMatch(html, /<style\b/i, `${name} must not contain inline style blocks`);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `${name} must not contain inline style attributes`);
  }
}

async function checkGeneratedWorkbook() {
  const sandbox = {
    Blob,
    TextEncoder,
    URL: {
      createObjectURL: () => "blob:test",
      revokeObjectURL: () => {}
    },
    document: {},
    setTimeout,
    window: { setTimeout }
  };
  vm.runInNewContext(read("site/xlsx-export.js"), sandbox, { filename: "site/xlsx-export.js" });
  const blob = sandbox.window.RoleSiftXlsxExport.createWorkbookBlob([
    { Company: "A & B", "Job Title": "Graduate Analyst" }
  ], { sheetName: "Applications" });
  assert.equal(blob.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const entries = readStoredZipEntries(Buffer.from(await blob.arrayBuffer()));
  assert.ok(entries.has("[Content_Types].xml"));
  assert.ok(entries.has("xl/workbook.xml"));
  assert.ok(entries.has("xl/worksheets/sheet1.xml"));
  const worksheet = entries.get("xl/worksheets/sheet1.xml").toString("utf8");
  assert.match(worksheet, /Graduate Analyst/);
  assert.match(worksheet, /A &amp; B/);
}

function readStoredZipEntries(buffer) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const compression = buffer.readUInt16LE(offset + 8);
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    assert.equal(compression, 0);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    entries.set(name, buffer.subarray(dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}
