const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { __test } = require("../api/applications-data");
const {
  APPLICATION_STAGES,
  getApplicationStageLabel,
  getApplicationStatusFromStage
} = require("../api/application-stages");

const PROJECT_ROOT = path.resolve(__dirname, "..");

run();

function run() {
  testStageSystem();
  testApplicationSanitization();
  testApplicationPaths();
  testApplicationPatch();
  testManualApplicationRow();
  testApplicationRowFromScan();
  testDashboardAssets();
  testMigration();
  console.log("Applications dashboard checks passed.");
}

function testStageSystem() {
  assert.deepEqual(APPLICATION_STAGES.map((stage) => stage.value), [
    "applied",
    "online_tests",
    "assessment_centre",
    "interview_1",
    "interview_2",
    "interview_3",
    "interview_4",
    "offer",
    "rejected",
    "withdrawn"
  ]);
  assert.equal(getApplicationStageLabel("assessment_centre"), "Assessment Centre");
  assert.equal(getApplicationStatusFromStage("offer"), "successful");
  assert.equal(getApplicationStatusFromStage("rejected"), "rejected");
  assert.equal(getApplicationStatusFromStage("withdrawn"), "withdrawn");
  assert.equal(getApplicationStatusFromStage("interview_2"), "active");
}

function testApplicationSanitization() {
  const row = fixtureApplicationRow();
  const application = __test.sanitizeApplication(row);
  assert.equal(application.id, row.id);
  assert.equal(application.scan_result_id, row.scan_result_id);
  assert.equal(application.job_title, "Graduate Analyst");
  assert.equal(application.company, "Acme");
  assert.equal(application.source_url, "https://jobs.example.com/role");
  assert.equal(application.source_domain, "jobs.example.com");
  assert.equal(application.score, 83);
  assert.equal(application.current_stage, "interview_2");
  assert.equal(application.stage_label, "2nd Interview");
  assert.equal(application.status, "active");
  assert.equal(application.notes, "Prepare commercial awareness examples.");
  assert.equal(Object.hasOwn(application, "user_id"), false);
  assert.equal(Object.hasOwn(application, "deleted_at"), false);

  const badHistorical = __test.sanitizeApplication({
    ...row,
    job_title: "0 notifications",
    company: "Notifications"
  });
  assert.equal(badHistorical.job_title, "Untitled role");
  assert.equal(badHistorical.company, "");
}

function testApplicationPaths() {
  const userId = "11111111-1111-4111-8111-111111111111";
  const appId = "22222222-2222-4222-8222-222222222222";
  const scanId = "33333333-3333-4333-8333-333333333333";
  const listPath = __test.applicationsListPath(userId, 500);
  assert.match(listPath, /applications\?user_id=eq\.11111111-1111-4111-8111-111111111111/);
  assert.match(listPath, /deleted_at=is\.null/);
  assert.match(listPath, /limit=100/);
  assert.match(listPath, /offset=0/);
  assert.doesNotMatch(listPath, /result_json/);
  assert.doesNotMatch(listPath, /user_id,scan_result_id/);

  const pagedListPath = __test.applicationsListPath(userId, 20, 40);
  assert.match(pagedListPath, /limit=20&offset=40/);

  const lookaheadPath = __test.applicationsListPath(userId, 101, 0, { allowLookahead: true });
  assert.match(lookaheadPath, /limit=101&offset=0/, "applications pagination should fetch one lookahead row at the maximum page size");

  const byScanPath = __test.applicationByScanPath(userId, scanId);
  assert.match(byScanPath, /user_id=eq\.11111111-1111-4111-8111-111111111111/);
  assert.match(byScanPath, /scan_result_id=eq\.33333333-3333-4333-8333-333333333333/);
  assert.match(byScanPath, /deleted_at=is\.null/);

  const byIdPath = __test.applicationByIdPath(userId, appId);
  assert.match(byIdPath, /user_id=eq\.11111111-1111-4111-8111-111111111111/);
  assert.match(byIdPath, /id=eq\.22222222-2222-4222-8222-222222222222/);

  const scanPath = __test.scanForApplicationPath(userId, scanId);
  assert.match(scanPath, /scan_results\?user_id=eq\.11111111-1111-4111-8111-111111111111/);
  assert.match(scanPath, /id=eq\.33333333-3333-4333-8333-333333333333/);
  assert.match(scanPath, /deleted_at=is\.null/);
  assert.match(scanPath, /result_json/);
}

function testApplicationPatch() {
  assert.deepEqual(__test.buildApplicationPatch({ current_stage: "offer" }), {
    current_stage: "offer",
    status: "successful"
  });
  assert.deepEqual(__test.buildApplicationPatch({ currentStage: "withdrawn" }), {
    current_stage: "withdrawn",
    status: "withdrawn"
  });
  assert.deepEqual(__test.buildApplicationPatch({
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    source_url: "https://www.example.com/jobs/123",
    nextStep: "Complete online test",
    nextStepDate: "2026-06-01",
    application_date: "2026-05-30",
    deadline: "",
    notes: "Follow up"
  }), {
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    source_url: "https://www.example.com/jobs/123",
    source_domain: "example.com",
    application_date: "2026-05-30",
    next_step: "Complete online test",
    next_step_date: "2026-06-01",
    deadline: null,
    notes: "Follow up"
  });
  assert.throws(() => __test.buildApplicationPatch({ current_stage: "custom" }), /valid application stage/);
  assert.throws(() => __test.buildApplicationPatch({ deadline: "tomorrow" }), /YYYY-MM-DD/);
  assert.throws(() => __test.buildApplicationPatch({ job_title: "0 notifications" }), /job title/);
}

function testManualApplicationRow() {
  const manual = __test.applicationRowFromManual({
    job_title: "Graduate Data Analyst",
    company: "Example Analytics",
    source_url: "https://jobs.example.com/role",
    current_stage: "online_tests",
    next_step: "Complete online test",
    next_step_date: "2026-06-01"
  }, "11111111-1111-4111-8111-111111111111");
  assert.equal(manual.user_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(manual.scan_result_id, null);
  assert.equal(manual.job_title, "Graduate Data Analyst");
  assert.equal(manual.company, "Example Analytics");
  assert.equal(manual.current_stage, "online_tests");
  assert.equal(manual.status, "active");
  assert.equal(manual.next_step, "Complete online test");
  assert.equal(manual.next_step_date, "2026-06-01");
  assert.throws(
    () => __test.applicationRowFromManual({ job_title: "0 notifications" }, "11111111-1111-4111-8111-111111111111"),
    /job title/
  );
}

function testApplicationRowFromScan() {
  const row = __test.applicationRowFromScan({
    id: "33333333-3333-4333-8333-333333333333",
    job_title: "Graduate Product Analyst",
    company: "Example Analytics",
    source_url: "https://www.linkedin.com/jobs/view/123",
    source_domain: "www.linkedin.com",
    recommendation: "apply_after_tailoring",
    result_json: {
      scores: { overall: 82 },
      jobMetadata: {
        title: "Wrong fallback should not replace stored title",
        company: "Wrong fallback should not replace stored company"
      }
    }
  }, "11111111-1111-4111-8111-111111111111");
  assert.equal(row.user_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(row.scan_result_id, "33333333-3333-4333-8333-333333333333");
  assert.equal(row.job_title, "Graduate Product Analyst");
  assert.equal(row.company, "Example Analytics");
  assert.equal(row.source_url, "https://www.linkedin.com/jobs/view/123");
  assert.equal(row.source_domain, "linkedin.com");
  assert.equal(row.score, 82);
  assert.equal(row.current_stage, "applied");
  assert.equal(row.status, "active");

  const fallbackRow = __test.applicationRowFromScan({
    id: "33333333-3333-4333-8333-333333333333",
    job_title: "0 notifications",
    company: "Notifications",
    source_url: "https://jobs.example.com/role",
    result_json: {
      jobMetadata: {
        title: "Graduate Operations Analyst",
        company: "ExampleCloud Ltd"
      }
    }
  }, "11111111-1111-4111-8111-111111111111");
  assert.equal(fallbackRow.job_title, "Graduate Operations Analyst");
  assert.equal(fallbackRow.company, "ExampleCloud Ltd");
}

function testDashboardAssets() {
  const app = read("site/app.js");
  const css = read("site/site.css");
  const html = read("site/applications.html");
  const scanHistoryHtml = read("site/scan-history.html");
  const server = read("server.js");
  const vercel = read("vercel.json");
  const packageJson = read("package.json");

  assert.match(html, /id="applicationsDashboard"/);
  assert.match(scanHistoryHtml, /id="scanHistoryDashboard"/);
  assert.match(app, /function renderApplicationsDashboard/);
  assert.match(app, /data-scan-add-application/);
  assert.match(app, /function handleScanHistoryAddApplication/);
  assert.match(read("api/applications-data.js"), /serviceRole: true/);
  assert.match(app, /function renderApplicationsTable/);
  assert.match(app, /function renderApplicationDrawer/);
  assert.match(app, /function loadMoreApplications/);
  assert.match(app, /data-applications-load-more/);
  assert.match(app, /data-plan-cards/);
  assert.match(app, /data-application-manual-toggle/);
  assert.match(app, /function renderApplicationsTabs/);
  assert.match(app, /data-application-tab/);
  assert.match(app, /function handleManualApplicationSubmit/);
  assert.match(app, /data-application-stage/);
  assert.match(app, /data-application-view-scan/);
  assert.match(app, /renderScanHistoryDetail\(cache\.scan/);
  assert.match(app, /Applications/);
  assert.match(css, /applications-table/);
  assert.match(css, /application-stage-select/);
  assert.match(css, /record-drawer/);
  assert.match(app, /applications-mobile-cards/);
  assert.match(css, /responsive-record-cards/);
  assert.match(server, /\/api\/applications/);
  assert.match(server, /\/dashboard\/applications/);
  assert.match(vercel, /\/dashboard\/applications\/\?/);
  assert.match(packageJson, /test:applications-dashboard/);
}

function testMigration() {
  const migration = read("supabase/migrations/20260514120000_create_applications_tracker.sql");
  const grantsMigration = read("supabase/migrations/20260514130000_revoke_applications_authenticated_write_grants.sql");
  const verifier = read("scripts/verify-supabase-production.js");
  const rlsHarness = read("scripts/rls-two-user-test.js");

  assert.match(migration, /create table if not exists public\.applications/);
  assert.match(migration, /scan_result_id uuid null references public\.scan_results\(id\) on delete set null/);
  assert.match(migration, /applications_user_scan_result_active_uidx/);
  assert.match(migration, /alter table public\.applications enable row level security/);
  assert.match(migration, /applications_select_own/);
  assert.match(migration, /applications_insert_own/);
  assert.match(migration, /applications_update_own/);
  assert.doesNotMatch(migration, /applications_delete_own/);
  assert.match(migration, /grant select on public\.applications to authenticated/);
  assert.doesNotMatch(migration, /grant select, insert, update/);
  assert.match(grantsMigration, /revoke insert, update, delete, truncate on public\.applications from authenticated/);
  assert.match(grantsMigration, /grant all on public\.applications to service_role/);
  assert.match(migration, /online_tests/);
  assert.match(migration, /assessment_centre/);
  assert.match(migration, /interview_4/);
  assert.match(verifier, /name: "applications"/);
  assert.match(verifier, /applications_user_scan_result_active_uidx/);
  assert.match(rlsHarness, /verifyApplicationsIsolation/);
}

function fixtureApplicationRow() {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    user_id: "11111111-1111-4111-8111-111111111111",
    scan_result_id: "33333333-3333-4333-8333-333333333333",
    job_title: "Graduate Analyst",
    company: "Acme",
    source_url: "https://jobs.example.com/role",
    source_domain: "www.jobs.example.com",
    score: 83.4,
    recommendation: "apply_after_tailoring",
    current_stage: "interview_2",
    status: "active",
    application_date: "2026-05-14",
    deadline: "2026-06-01",
    notes: "Prepare commercial awareness examples.",
    next_step: "First interview prep",
    next_step_date: "2026-05-20",
    created_at: "2026-05-14T10:00:00.000Z",
    updated_at: "2026-05-14T10:00:00.000Z",
    deleted_at: null
  };
}

function read(relativePath) {
  return fs.readFileSync(path.join(PROJECT_ROOT, relativePath), "utf8");
}
