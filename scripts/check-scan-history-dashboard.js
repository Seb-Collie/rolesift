const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { __test } = require("../api/dashboard-data");

const PROJECT_ROOT = path.resolve(__dirname, "..");

run();

function run() {
  testApiSanitization();
  testTitleFallbacks();
  testScoreFallbacks();
  testInsights();
  testOwnerScopedPaths();
  testDashboardAssets();
  console.log("Scan history dashboard checks passed.");
}

function testApiSanitization() {
  const row = fixtureScanRow();
  assert.equal(__test.sanitizeScanResult(row).scans_charged, null);
  for (const scansCharged of [0, 1]) {
    const monthly = { ...row, result_json: { ...row.result_json, roleSiftMeta: { billingModel: 'pro_200_monthly', scansCharged } } };
    assert.equal(__test.sanitizeScanResult(monthly).scans_charged, scansCharged);
    assert.equal(__test.sanitizeScanResult(monthly).credits_charged, row.credits_charged || 0);
  }
  const list = __test.sanitizeScanResult(row, { detail: false });
  assert.equal(list.id, row.id);
  assert.equal(list.job_title, "Graduate Analyst");
  assert.equal(list.company, "Acme");
  assert.equal(list.source_domain, "linkedin.com");
  assert.equal(list.restricted_source, true);
  assert.equal(list.private_to_user, true);
  assert.equal(list.scan_quality, "partial_or_uncertain");
  assert.equal(list.overall_score, 72);
  assert.deepEqual(list.matched_skills, ["Excel", "SQL"]);
  assert.deepEqual(list.missing_skills, ["Python"]);
  assert.equal(Object.hasOwn(list, "result_json"), false);
  assert.equal(Object.hasOwn(list, "full_scan_result"), false);
  assert.equal(Object.hasOwn(list, "job_text"), false);
  assert.equal(Object.hasOwn(list, "tailoring_suggestions"), false);

  const detail = __test.sanitizeScanResult(row, { detail: true });
  assert.deepEqual(detail.tailoring_suggestions, ["Lead with your SQL projects"]);
  assert.equal(Object.hasOwn(detail, "result_json"), false);
  assert.equal(Object.hasOwn(detail.safe_result_content, "summary"), true);
  assert.equal(Object.hasOwn(detail.full_scan_result, "job_text"), false);
  assert.equal(Object.hasOwn(detail.full_scan_result, "rawPrompt"), false);
  assert.deepEqual(detail.full_scan_result.topReasons, ["Relevant analyst exposure"]);
  assert.deepEqual(detail.full_scan_result.applicationROI, {
    recommendation: "Apply after tailoring",
    estimatedEffort: "Medium"
  });
  assert.deepEqual(detail.full_scan_result.hiddenRoleReality, {
    recruiterSignals: ["Likely spreadsheet-heavy"]
  });
  assert.equal(detail.full_scan_result.roleSiftMeta, undefined);
}

function testTitleFallbacks() {
  const normal = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "Graduate Product Analyst",
    result_json: { jobMetadata: { title: "Ignored fallback" } }
  });
  assert.equal(normal.job_title, "Graduate Product Analyst");

  const extractedFallback = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "Pasted job description",
    result_json: { jobMetadata: { title: "Marketing Intern", company: "Northstar" } }
  });
  assert.equal(extractedFallback.job_title, "Marketing Intern");
  assert.equal(extractedFallback.company, "Acme");

  const missing = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "",
    company: "",
    result_json: {}
  });
  assert.equal(missing.job_title, "Untitled scan");

  const badDescriptionTitle = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "Responsibilities include owning all reporting requirements, qualifications, benefits and job description content for this long paragraph.",
    result_json: {}
  });
  assert.equal(badDescriptionTitle.job_title, "Untitled scan");

  const notificationTitle = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "0 notifications",
    result_json: { jobMetadata: { title: "Graduate Product Analyst", company: "Example Analytics" } }
  });
  assert.equal(notificationTitle.job_title, "Graduate Product Analyst");
  assert.equal(notificationTitle.company, "Acme");

  const genericTitle = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    job_title: "Jobs & opportunities",
    company: "Notifications",
    result_json: {}
  });
  assert.equal(genericTitle.job_title, "Untitled scan");
  assert.equal(genericTitle.company, "Unknown company");
}

function testScoreFallbacks() {
  const structuredScore = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    overall_score: 0,
    result_json: { overallScore: 84 }
  });
  assert.equal(structuredScore.overall_score, 84);

  const storedScore = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    overall_score: 69,
    result_json: { overallScore: 84 }
  });
  assert.equal(storedScore.overall_score, 69);

  const nestedScore = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    overall_score: null,
    result_json: { scores: { cvFit: 77 } }
  });
  assert.equal(nestedScore.overall_score, 77);

  const trueZero = __test.sanitizeScanResult({
    ...fixtureScanRow(),
    overall_score: 0,
    result_json: {}
  });
  assert.equal(trueZero.overall_score, 0);
}

function testInsights() {
  const scans = [
    __test.sanitizeScanResult({ ...fixtureScanRow(), id: "scan-one", overall_score: 72 }),
    __test.sanitizeScanResult({
      ...fixtureScanRow(),
      id: "scan-two",
      job_title: "Data Intern",
      company: "Beta",
      source_domain: "greenhouse.io",
      overall_score: 91,
      matched_skills: ["SQL", "Tableau"],
      missing_skills: ["Python"],
      recommended_action: "strong_apply"
    }),
    __test.sanitizeScanResult({
      ...fixtureScanRow(),
      id: "scan-three",
      job_title: "Ops Analyst",
      company: "Gamma",
      overall_score: 54,
      matched_skills: ["Excel"],
      missing_skills: ["Python", "Stakeholder management"],
      recommended_action: "skip"
    })
  ];

  const insights = __test.buildScanHistoryInsights(scans);
  assert.equal(insights.pattern_ready, true);
  assert.equal(insights.average_score, 72.3);
  assert.equal(insights.highest_scoring_scan.id, "scan-two");
  const matchedCounts = Object.fromEntries(insights.common_matched_skills.map((item) => [item.label, item.count]));
  assert.equal(matchedCounts.SQL, 2);
  assert.equal(matchedCounts.Excel, 2);
  assert.equal(insights.common_missing_skills[0].label, "Python");
  assert.equal(insights.common_missing_skills[0].count, 3);
}

function testOwnerScopedPaths() {
  const listPath = __test.scanHistoryListPath("user-123", 500);
  assert.match(listPath, /user_id=eq\.user-123/);
  assert.match(listPath, /deleted_at=is\.null/);
  assert.match(listPath, /limit=50/);
  assert.doesNotMatch(listPath, /result_json/);
  assert.doesNotMatch(listPath, /tailoring_suggestions/);

  const listPathWithStructuredFallbacks = __test.scanHistoryListPath("user-123", 500, { includeScoreFallbackJson: true });
  assert.match(listPathWithStructuredFallbacks, /result_json/);
  assert.doesNotMatch(listPathWithStructuredFallbacks, /tailoring_suggestions/);

  const listPathWithFullDetail = __test.scanHistoryListPath("user-123", 500, { includeResultJson: true });
  assert.match(listPathWithFullDetail, /result_json/);
  assert.match(listPathWithFullDetail, /tailoring_suggestions/);

  const pagedListPath = __test.scanHistoryListPath("user-123", 50, { offset: 100 });
  assert.match(pagedListPath, /limit=50&offset=100/, "scan history should support bounded pagination offsets");

  const lookaheadPath = __test.scanHistoryListPath("user-123", 51, { offset: 100, allowLookahead: true });
  assert.match(lookaheadPath, /limit=51&offset=100/, "scan history pagination should fetch one lookahead row at the maximum page size");

  const detailPath = __test.scanHistoryDetailPath("user-123", "scan_12345678");
  assert.match(detailPath, /user_id=eq\.user-123/);
  assert.match(detailPath, /id=eq\.scan_12345678/);
  assert.match(detailPath, /deleted_at=is\.null/);
  assert.match(detailPath, /result_json/);
  assert.match(detailPath, /tailoring_suggestions/);

  const deletePath = __test.scanHistorySoftDeletePath("user-123", "scan_12345678");
  assert.match(deletePath, /user_id=eq\.user-123/);
  assert.match(deletePath, /id=eq\.scan_12345678/);
  assert.match(deletePath, /deleted_at=is\.null/);
}

function testDashboardAssets() {
  const app = read("site/app.js");
  const css = read("site/site.css");
  const html = read("site/scan-history.html");
  const devHtml = read("site/dev-scan-history.html");
  const server = read("server.js");
  const vercel = read("vercel.json");

  assert.match(html, /id="scanHistoryDashboard"/);
  assert.match(devHtml, /insights:\s*\{\s*average_score:/, "dev fixture must use the production scan-history insight contract");
  assert.doesNotMatch(devHtml, /average_overall_score/, "dev fixture must not drift to the obsolete average score key");
  assert.match(html, /class="skip-link" href="#scanHistoryDashboard"/);
  assert.match(app, /function renderScanHistoryDashboard/);
  assert.match(app, /function initDashboardShell/);
  assert.match(app, /dashboard-sidebar-link/);
  assert.match(app, /function renderPlansDashboard/);
  assert.match(app, /dashboard-head-title-with-icon[\s\S]*>Plans<\/h1>/);
  assert.match(app, /function renderScanHistoryTable/);
  assert.match(app, /function renderFullScanResult/);
  assert.match(app, /function toggleScanHistoryDetail/);
  assert.match(app, /function closeScanHistoryDetail/);
  assert.match(app, /function clearPrivateDashboardState/);
  assert.match(app, /state\.selectedScanId !== scanId/);
  assert.match(app, /state\.detailLoadingId === scanId/);
  assert.match(app, /function renderScanHistoryDrawer/);
  assert.match(app, /record-drawer-wide/);
  assert.match(app, /scan-history-expanded-panel/);
  assert.doesNotMatch(app, /class="scan-history-modal"/);
  assert.doesNotMatch(app, /data-scan-close/);
  assert.match(app, /data-scan-row/);
  assert.match(app, /data-scan-add-application/);
  assert.match(app, /function handleScanHistoryAddApplication/);
  assert.match(app, /Saved scan decision/);
  assert.match(app, /function scanHistoryResultView/);
  assert.match(app, /Blockers & gaps/);
  assert.match(app, /View complete saved analysis/);
  assert.match(app, /scanHistoryTierLabel/);
  assert.match(app, /label: "Quick Check"[\s\S]*label: "Profile Match"[\s\S]*label: "Application Strategy"/, "paste-job scan tiers should use the public product names");
  assert.match(app, /Cached · 0 credits/);
  assert.match(app, /data-scan-view/);
  assert.match(app, /data-scan-load-more/);
  assert.match(app, /function loadMoreScanHistory/);
  assert.match(app, /params\.set\("offset"/);
  assert.match(app, /Date\.parse\(a\.created_at[\s\S]*Date\.parse\(b\.created_at/, "default history order should sort newest scans first");
  assert.match(app, /aria-controls="scanHistoryFilterPanel"[\s\S]*aria-controls="scanHistorySortPanel"/, "filter and sort toggles should identify their popup panels");
  assert.doesNotMatch(app, /result_summary\.replace\(\/\^\[\^\.\]\+\\\.\\s\*\//);
  assert.match(app, /This scan is private to your account/);
  assert.match(app, /This scan may be based on an incomplete job description/);
  assert.match(app, /Scan history storage is being prepared/);
  assert.match(app, /method: "DELETE"/);
  assert.match(css, /max-width: none/);
  assert.match(css, /scan-history-expanded-panel[\s\S]*max-height: min\(760px, 72vh\)/);
  assert.match(css, /scan-history-expanded-panel[\s\S]*border-left: 3px solid #3465e8/);
  assert.match(css, /\.record-drawer-wide/);
  assert.match(css, /\.responsive-record-cards/);
  assert.match(css, /scan-decision-product/);
  assert.match(css, /record-title-button/);
  assert.match(css, /grid-template-areas:[\s\S]*"title title"[\s\S]*"score recommendation"/);
  assert.doesNotMatch(css, /\.scan-history-table \{[\s\S]{0,180}min-width: 980px !important/, "mobile scan history must not restore the legacy wide table");
  assert.match(css, /body\.dashboard-app-page \.pricing-grid \.featured/);
  assert.doesNotMatch(css, /scan-history-modal/);
  assert.match(server, /\/dashboard\/scans/);
  assert.match(vercel, /\/dashboard\/scans\/\?/);
}

function fixtureScanRow() {
  return {
    id: "scan_12345678",
    scan_type: "full_cv",
    job_title: "Graduate Analyst",
    company: "Acme",
    job_url: "https://www.linkedin.com/jobs/view/123",
    source_domain: "www.linkedin.com",
    source_url: "https://www.linkedin.com/jobs/view/123",
    source_mode: "user_initiated_expanded_current_job_scan",
    restricted_source: true,
    description_state: "expanded_likely",
    scan_quality: "partial_or_uncertain",
    extraction_method: "user_initiated_expanded_dom",
    overall_score: 72,
    recommendation: "Apply after tailoring",
    recommended_action: "apply_after_tailoring",
    matched_skills: ["Excel", "SQL"],
    missing_skills: ["Python"],
    red_flags: [{ title: "Salary unclear", severity: "medium", detail: "No range listed." }],
    tailoring_suggestions: ["Lead with your SQL projects"],
    result_summary: "Good fit, but tailor around data projects.",
    private_to_user: true,
    result_json: {
      job_text: "Sensitive full job text must not be returned.",
      rawPrompt: "Internal prompt must not be returned.",
      topReasons: ["Relevant analyst exposure"],
      applicationROI: {
        recommendation: "Apply after tailoring",
        estimatedEffort: "Medium"
      },
      hiddenRoleReality: {
        recruiterSignals: ["Likely spreadsheet-heavy"]
      },
      roleSiftMeta: {
        scanResultId: "scan_12345678"
      },
      scores: { cvFit: 70 },
      summary: "Fallback summary"
    },
    credits_charged: 1,
    created_at: "2026-05-14T10:00:00.000Z"
  };
}

function read(relativePath) {
  return fs.readFileSync(path.join(PROJECT_ROOT, relativePath), "utf8");
}
