const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const shared = require("../src/lib/applicationPlaybookShared");
const { handleApplicationPlaybook, __test } = require("../api/application-playbook");

const PROJECT_ROOT = path.resolve(__dirname, "..");

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function run() {
  testSharedConfig();
  testSanitizers();
  testDashboardAssets();
  testMigration();
  await testAvailabilityGate();
  console.log("Application Playbook checks passed.");
}

function testSharedConfig() {
  assert.equal(shared.APPLICATION_PLAYBOOK_STEPS.length, 7);
  assert.deepEqual(shared.PLAYBOOK_CONTEXT_TYPES, ["scan", "application"]);
  assert.equal(shared.APPLICATION_PLAYBOOK_CREDIT_COSTS.cv_detailed_guide, 5);
  assert.equal(shared.APPLICATION_PLAYBOOK_CREDIT_COSTS.cv_bullet_suggestions, 8);
  assert.equal(shared.APPLICATION_PLAYBOOK_CREDIT_COSTS.cover_letter_draft, 8);
  assert.equal(shared.APPLICATION_PLAYBOOK_CREDIT_COSTS.outreach_message, 3);
  assert.ok(shared.APPLICATION_PLAYBOOK_STEPS.some((step) => step.key === "tailor_cv"));
  assert.ok(shared.APPLICATION_PLAYBOOK_STEPS.some((step) => step.key === "interview_prep"));
}

function testSanitizers() {
  const scan = __test.sanitizeScanContext({
    id: "33333333-3333-4333-8333-333333333333",
    job_title: "Graduate Analyst",
    company: "Example Bank",
    source_url: "https://jobs.example.com/role",
    source_domain: "www.example.com",
    overall_score: 77,
    recommended_action: "apply_after_tailoring",
    matched_skills: ["Excel", "Customer service"],
    missing_skills: ["Stakeholder communication"],
    tailoring_suggestions: ["Move customer-facing evidence higher."],
    result_summary: "Good fit if tailored.",
    result_json: {
      rawJobDescription: "This must not be returned directly.",
      biggestBlocker: "Stakeholder evidence is not obvious.",
      topRequirements: ["Communication", "Data analysis"],
      cvPositioningBullets: ["Show Excel project outcomes."]
    }
  });
  assert.equal(scan.id, "33333333-3333-4333-8333-333333333333");
  assert.equal(scan.job_title, "Graduate Analyst");
  assert.equal(scan.company, "Example Bank");
  assert.equal(scan.score, 77);
  assert.equal(scan.biggest_blocker, "Stakeholder evidence is not obvious.");
  assert.deepEqual(scan.key_requirements.slice(0, 2), ["Communication", "Data analysis"]);
  assert.ok(scan.tailoring_advice.includes("Move customer-facing evidence higher."));
  assert.equal(Object.hasOwn(scan, "result_json"), false);
  assert.equal(JSON.stringify(scan).includes("rawJobDescription"), false);
  assert.equal(JSON.stringify(scan).includes("This must not be returned directly."), false);

  const application = __test.sanitizeApplicationContext({
    id: "22222222-2222-4222-8222-222222222222",
    scan_result_id: "33333333-3333-4333-8333-333333333333",
    job_title: "Graduate Product Analyst",
    company: "Acme",
    source_url: "https://jobs.example.com/apply",
    source_domain: "jobs.example.com",
    score: 88,
    current_stage: "interview_1",
    status: "active",
    deadline: "2026-06-15",
    notes: "Prepare examples."
  });
  assert.equal(application.job_title, "Graduate Product Analyst");
  assert.equal(application.scan_result_id, "33333333-3333-4333-8333-333333333333");
  assert.equal(application.score, 88);
  assert.equal(application.deadline, "2026-06-15");
  assert.equal(Object.hasOwn(application, "user_id"), false);

  assert.equal(__test.normalizeContextType("scan"), "scan");
  assert.equal(__test.normalizeContextType("other"), "");
  assert.equal(__test.cleanStepKey("tailor_cv"), "tailor_cv");
  assert.equal(__test.cleanStepKey("random"), "");
  assert.equal(__test.cleanStepStatus("done"), "done");
  assert.equal(__test.cleanStepStatus("blocked"), "");
}

function testDashboardAssets() {
  const app = read("site/app.js");
  const css = read("site/site.css");
  const html = read("site/playbook.html");
  const server = read("server.js");
  const vercel = read("vercel.json");
  const packageJson = read("package.json");

  assert.match(html, /id="applicationPlaybookDashboard"/);
  assert.match(html, /applicationPlaybookShared\.js/);
  assert.match(app, /function renderApplicationPlaybookDashboard/);
  assert.match(app, /fetchApplicationPlaybookContext/);
  assert.match(app, /data-playbook-context-select/);
  assert.match(app, /data-playbook-step-status/);
  assert.match(app, /Detailed generation is planned for Phase 2/);
  assert.match(app, /window\.__rolesiftPlaybookState\.token = ""/);
  assert.match(css, /playbook-selector-card/);
  assert.match(css, /playbook-step/);
  assert.match(server, /isRolePathEnabled\(\)/);
  assert.match(server, /\/api\/application-playbook/);
  assert.match(vercel, /\/dashboard\/playbook\/\?[^\n]*\/api\/index\.js/);
  assert.match(vercel, /\/site\/playbook\.html[^\n]*\/api\/index\.js/);
  assert.match(app, /rolePathUiEnabled\(\)/);
  assert.match(app, /data-rolepath-entry/);
  assert.match(packageJson, /test:application-playbook/);
}

async function testAvailabilityGate() {
  const envNames = [
    "ROLESIFT_ACQUISITION_MODE",
    "ROLESIFT_ROLEPATH_ENABLED",
    "PAID_CHECKOUT_ENABLED",
    "PUBLIC_PAID_CHECKOUT_ENABLED",
    "ROLESIFT_RATE_LIMIT_STORE"
  ];
  const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  try {
    Object.assign(process.env, {
      ROLESIFT_ACQUISITION_MODE: "private_beta",
      ROLESIFT_ROLEPATH_ENABLED: "true",
      PAID_CHECKOUT_ENABLED: "false",
      PUBLIC_PAID_CHECKOUT_ENABLED: "false",
      ROLESIFT_RATE_LIMIT_STORE: "memory"
    });
    const disabled = await invokePlaybookHandler();
    assert.equal(disabled.statusCode, 404);
    assert.equal(disabled.body.error, "ROLEPATH_DISABLED");

    process.env.ROLESIFT_ACQUISITION_MODE = "public_free";
    process.env.ROLESIFT_ROLEPATH_ENABLED = "true";
    const enabled = await invokePlaybookHandler();
    assert.equal(enabled.statusCode, 401, "enabled RolePath must proceed to its existing authentication gate");
    assert.equal(enabled.body.error, "AUTHENTICATION_REQUIRED");
  } finally {
    for (const name of envNames) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
}

async function invokePlaybookHandler() {
  const result = { statusCode: 0, headers: {}, body: null };
  const req = {
    method: "GET",
    url: "/api/application-playbook?context_type=scan&context_id=33333333-3333-4333-8333-333333333333",
    headers: {},
    socket: { remoteAddress: "127.0.0.1" }
  };
  const res = {
    setHeader(name, value) {
      result.headers[name] = value;
    },
    writeHead(statusCode, headers = {}) {
      result.statusCode = statusCode;
      Object.assign(result.headers, headers);
    },
    end(body = "") {
      result.body = body ? JSON.parse(body) : null;
    }
  };
  await handleApplicationPlaybook(req, res);
  return result;
}

function testMigration() {
  const migration = read("supabase/migrations/20260601090000_create_application_playbook_steps.sql");
  assert.match(migration, /create table if not exists public\.application_playbook_steps/);
  assert.match(migration, /context_type in \('scan', 'application'\)/);
  assert.match(migration, /application_playbook_steps_user_context_step_uidx/);
  assert.match(migration, /alter table public\.application_playbook_steps enable row level security/);
  assert.match(migration, /grant select on public\.application_playbook_steps to authenticated/);
  assert.match(migration, /grant all on public\.application_playbook_steps to service_role/);
  assert.doesNotMatch(migration, /grant insert, update|grant all on public\.application_playbook_steps to authenticated/);
}

function read(relativePath) {
  return fs.readFileSync(path.join(PROJECT_ROOT, relativePath), "utf8");
}
