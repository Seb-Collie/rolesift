const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  CATEGORY,
  PRIORITY_RANKING_VERSION,
  buildPriorityPlan,
  rankPriorityRole
} = require("../api/priority-ranking");
const { __test } = require("../api/priority-plan");

const ROOT = path.resolve(__dirname, "..");
const NOW = new Date("2026-07-21T12:00:00Z");

run();

function run() {
  testStrongEligibleRole();
  testHardEligibilityFailure();
  testMaterialUncertainty();
  testQuickApply();
  testUserConfirmationOverridesInference();
  testUrgentDeadlineOrdering();
  testCapacityAllocation();
  testVerificationEffort();
  testCompletedStatusesLeaveCapacity();
  testHistoricalPartialData();
  testCaptureParity();
  testRerankingInputs();
  testStableIdentityAndOwnerPaths();
  testEligibleCandidateScans();
  testStaticSecurityAndMigrationContract();
  console.log("Priority Plan checks passed.");
}

function testEligibleCandidateScans() {
  const existingScan = fixtureScan({ id: uuid(70) });
  const candidateScan = fixtureScan({ id: uuid(71), job_title: "Graduate Risk Analyst", company: "Candidate Co", source_url: "https://jobs.example.com/role/456", job_fingerprint: "b".repeat(64) });
  const candidates = __test.priorityCandidateScans([existingScan, candidateScan], [{
    source_scan_result_id: existingScan.id,
    stable_job_key: __test.stableJobKeyFromScan(existingScan)
  }]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].id, candidateScan.id);
  assert.equal(candidates[0].job_title, "Graduate Risk Analyst");
  assert.equal(Object.hasOwn(candidates[0], "result_json"), false);
}

function testStrongEligibleRole() {
  const role = rankPriorityRole(fixtureRole({
    score: 84,
    eligibility_override: "eligible",
    scan: fixtureScan({ recommended_action: "strong_apply" })
  }), { now: NOW });
  assert.equal(role.category, CATEGORY.APPLY_NEXT);
  assert.match(role.main_reason, /SQL|evidence/i);
  assert.equal(role.ranking_version, PRIORITY_RANKING_VERSION);
}

function testHardEligibilityFailure() {
  const role = rankPriorityRole(fixtureRole({
    scan: fixtureScan({
      overall_score: 91,
      hard_blockers: [{ label: "UK work authorisation is mandatory", evidence: "Candidate does not meet it", severity: "high" }]
    })
  }), { now: NOW });
  assert.equal(role.category, CATEGORY.DROP);
  assert.ok(role.reason_codes.includes("confirmed_hard_eligibility_failure"));
}

function testMaterialUncertainty() {
  const role = rankPriorityRole(fixtureRole({
    scan: fixtureScan({ uncertainty_flags: ["Visa sponsorship is not confirmed"] })
  }), { now: NOW });
  assert.equal(role.category, CATEGORY.VERIFY_FIRST);
  assert.equal(role.action_effort_minutes, 5);
}

function testQuickApply() {
  const role = rankPriorityRole(fixtureRole({
    score: 58,
    estimated_effort_minutes: 30,
    scan: fixtureScan({ recommended_action: "only_apply_if_time" })
  }), { now: NOW });
  assert.equal(role.category, CATEGORY.QUICK_APPLY);
}

function testUserConfirmationOverridesInference() {
  const role = rankPriorityRole(fixtureRole({
    score: 82,
    eligibility_override: "eligible",
    eligibility_note: "I confirmed unrestricted right to work.",
    scan: fixtureScan({
      recommended_action: "strong_apply",
      hard_blockers: [{ label: "Work authorisation unclear", evidence: "Not visible", severity: "high" }],
      uncertainty_flags: ["Visa eligibility is unknown"]
    })
  }), { now: NOW });
  assert.equal(role.category, CATEGORY.APPLY_NEXT);
  assert.ok(role.reason_codes.includes("user_confirmed_eligible"));
}

function testUrgentDeadlineOrdering() {
  const plan = buildPriorityPlan([
    fixtureRole({ id: uuid(1), employer: "Later Corp", score: 90, deadline: "2026-08-10" }),
    fixtureRole({ id: uuid(2), employer: "Urgent Corp", score: 74, deadline: "2026-07-22" })
  ], { now: NOW, capacityMinutes: 300 });
  assert.equal(plan.ordered_actions[0].employer, "Urgent Corp");
  assert.ok(plan.ordered_actions[0].reason_codes.includes("deadline_urgent"));
}

function testCapacityAllocation() {
  const plan = buildPriorityPlan([
    fixtureRole({ id: uuid(3), employer: "Alpha", score: 90, estimated_effort_minutes: 75 }),
    fixtureRole({ id: uuid(4), employer: "Beta", score: 85, estimated_effort_minutes: 90 }),
    fixtureRole({ id: uuid(5), employer: "Gamma", score: 80, estimated_effort_minutes: 75 })
  ], { now: NOW, capacityMinutes: 165 });
  assert.equal(plan.allocated_minutes, 165);
  assert.equal(plan.remaining_minutes, 0);
  assert.equal(plan.ordered_actions.length, 2);
  assert.equal(plan.outside_capacity.length, 1);
}

function testVerificationEffort() {
  const plan = buildPriorityPlan([
    fixtureRole({ id: uuid(6), employer: "Verify Ltd", verification_effort_minutes: 5, scan: fixtureScan({ uncertainty_flags: ["Security clearance eligibility is unknown"] }) }),
    fixtureRole({ id: uuid(7), employer: "Apply Ltd", score: 88, estimated_effort_minutes: 75 })
  ], { now: NOW, capacityMinutes: 80 });
  assert.equal(plan.allocated_minutes, 80);
  assert.equal(plan.ordered_actions.find((role) => role.employer === "Verify Ltd").action_effort_minutes, 5);
}

function testCompletedStatusesLeaveCapacity() {
  const plan = buildPriorityPlan([
    fixtureRole({ id: uuid(8), application_status: "applied", estimated_effort_minutes: 120 }),
    fixtureRole({ id: uuid(9), application_status: "rejected", estimated_effort_minutes: 120 }),
    fixtureRole({ id: uuid(10), application_status: "skipped", estimated_effort_minutes: 120 })
  ], { now: NOW, capacityMinutes: 120 });
  assert.equal(plan.allocated_minutes, 0);
  assert.equal(plan.active_roles.length, 0);
  assert.equal(plan.completed_roles.length, 3);
}

function testHistoricalPartialData() {
  const role = rankPriorityRole({
    id: uuid(11),
    job_title: "Historical role",
    employer: "Archive Co",
    application_status: "considering",
    analysis_partial: true,
    scan: {}
  }, { now: NOW });
  assert.equal(role.category, CATEGORY.VERIFY_FIRST);
  assert.ok(role.reason_codes.includes("historical_analysis_partial"));
  assert.equal(role.location, "");
}

function testCaptureParity() {
  const automatic = rankPriorityRole(fixtureRole({ source_mode: "approved_direct_scan", score: 76 }), { now: NOW });
  const manual = rankPriorityRole(fixtureRole({ source_mode: "manual_paste", score: 76 }), { now: NOW });
  assert.equal(automatic.category, manual.category);
  assert.equal(automatic.ranking_weight, manual.ranking_weight);
  assert.equal(manual.source_capture_type, "manual_paste");
}

function testRerankingInputs() {
  const base = fixtureRole({ score: 82, estimated_effort_minutes: 90 });
  assert.equal(rankPriorityRole(base, { now: NOW }).category, CATEGORY.APPLY_NEXT);
  assert.equal(rankPriorityRole({ ...base, eligibility_override: "ineligible" }, { now: NOW }).category, CATEGORY.DROP);
  assert.equal(rankPriorityRole({ ...base, application_status: "offer" }, { now: NOW }).action_effort_minutes, 0);
  assert.equal(rankPriorityRole({ ...base, deadline: "2026-07-20" }, { now: NOW }).category, CATEGORY.DROP);
  assert.equal(rankPriorityRole({ ...base, scan: fixtureScan({ created_at: "2026-01-01T00:00:00Z" }) }, { now: NOW }).category, CATEGORY.VERIFY_FIRST);
}

function testStableIdentityAndOwnerPaths() {
  const scanA = fixtureScan({
    id: uuid(12),
    result_json: { roleSiftMeta: { jobIdentity: { provider: "linkedin", providerJobId: "12345" } } }
  });
  const scanB = fixtureScan({
    id: uuid(13),
    result_json: { roleSiftMeta: { jobIdentity: { provider: "linkedin", providerJobId: "12345" } } }
  });
  assert.equal(__test.stableJobKeyFromScan(scanA), __test.stableJobKeyFromScan(scanB));
  const pathValue = __test.priorityRoleByIdPath(uuid(90), uuid(91));
  assert.match(pathValue, new RegExp(`user_id=eq\\.${uuid(90)}`));
  assert.match(pathValue, new RegExp(`id=eq\\.${uuid(91)}`));
  assert.match(pathValue, /deleted_at=is\.null/);
  assert.equal(__test.parsePriorityPlanRequest(`/api/priority-plan?id=${uuid(91)}`).id, uuid(91));
  assert.equal(__test.priorityErrorCode({ code: "INTERNAL_DB_HOST" }, 500), "PRIORITY_PLAN_ERROR");
  assert.equal(__test.priorityErrorMessage(new Error("internal database detail"), 500), "Could not update your Priority Plan.");
}

function testStaticSecurityAndMigrationContract() {
  const api = read("api/priority-plan.js");
  const migration = read("supabase/migrations/20260721100000_create_priority_plan.sql");
  const privilegeMigration = read("supabase/migrations/20260722190000_restrict_priority_plan_authenticated_privileges.sql");
  const server = read("server.js");
  const vercel = read("vercel.json");
  const html = read("site/priority-plan.html");
  const app = read("site/app.js");
  const css = read("site/site.css");
  const popup = read("src/popup/popup.js");
  const overlay = read("src/content/index.js");
  assert.match(api, /getAuthenticatedUser/);
  assert.match(api, /requireAccountEntitlement/);
  assert.match(api, /serviceRole: true/);
  assert.match(api, /user_id=eq\./);
  assert.doesNotMatch(api, /analyze-job|reserve_scan|scan_credit/);
  assert.match(migration, /create table if not exists public\.priority_plan_roles/);
  assert.match(migration, /priority_plan_roles_user_stable_job_active_uidx/);
  assert.match(migration, /priority_plan_roles_select_own/);
  assert.match(migration, /revoke insert, update, delete, truncate on public\.priority_plan_roles from authenticated/);
  assert.match(privilegeMigration, /revoke all privileges on table[\s\S]*public\.priority_plan_settings[\s\S]*public\.priority_plan_roles[\s\S]*public\.priority_plan_events[\s\S]*from authenticated/);
  assert.match(privilegeMigration, /grant select on table[\s\S]*public\.priority_plan_settings[\s\S]*public\.priority_plan_roles[\s\S]*public\.priority_plan_events[\s\S]*to authenticated/);
  assert.match(server, /\/api\/priority-plan/);
  assert.match(server, /\/dashboard\/priority-plan/);
  assert.match(vercel, /\/dashboard\/priority-plan/);
  assert.match(html, /id="priorityPlanDashboard"/);
  assert.match(html, /Skip to Priority Plan/);
  assert.match(app, /Know which applications deserve your time\./);
  assert.match(app, /\[120, 300, 600\]/);
  assert.match(app, /Apply next/);
  assert.match(app, /Quick apply/);
  assert.match(app, /Verify first/);
  assert.match(app, /Drop/);
  assert.match(app, /data-scan-add-priority/);
  assert.match(app, /Save and recalculate/);
  assert.match(css, /priority-category-drop/);
  assert.match(css, /@media \(max-width: 480px\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(popup, /Add to Priority Plan/);
  assert.match(overlay, /add-to-priority-plan/);
}

function fixtureRole(overrides = {}) {
  return {
    id: uuid(20),
    job_title: "Graduate Data Analyst",
    employer: "Example Analytics",
    application_status: "considering",
    eligibility_override: "unknown",
    estimated_effort_minutes: 75,
    verification_effort_minutes: 5,
    score: 78,
    scan: fixtureScan(),
    ...overrides
  };
}

function fixtureScan(overrides = {}) {
  return {
    id: uuid(30),
    job_fingerprint: "a".repeat(64),
    job_title: "Graduate Data Analyst",
    company: "Example Analytics",
    source_url: "https://jobs.example.com/role/123",
    source_domain: "jobs.example.com",
    source_mode: "approved_direct_scan",
    overall_score: 78,
    recommended_action: "apply_after_tailoring",
    matched_skills: ["SQL", "Excel"],
    hard_blockers: [],
    soft_risks: [],
    uncertainty_flags: [],
    application_roi: { recommended_time_investment: "60-75 minutes" },
    result_json: { topReasons: ["Strong SQL project evidence"] },
    created_at: "2026-07-20T10:00:00Z",
    ...overrides
  };
}

function uuid(number) {
  return `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}
