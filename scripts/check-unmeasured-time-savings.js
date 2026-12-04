#!/usr/bin/env node
// Offline regression: legacy verdict heuristics must never become measured outcomes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Shared = require('../src/lib/shared');
const dashboard = require('../api/dashboard-data').__test;
const admin = require('../api/admin-validation');
const feedback = require('../api/scan-feedback').__test;
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const unmeasured = { range: 'Not measured', minutesLow: null, minutesHigh: null, copy: 'Time savings have not been measured.' };
const historic = { range: '45-75 minutes', minutesLow: 45, minutesHigh: 75, copy: 'Time saved if you deprioritise this application.' };

for (const verdict of ['apply', 'maybe', 'skip', undefined]) {
  assert.deepEqual(Shared.getEstimatedTimeSaved(verdict), unmeasured);
  const result = {
    decisionVerdict: verdict || 'maybe', summary: 'Review relevant evidence.',
    recommendedNextStep: 'Confirm the required licence.', timeWorthiness: 'Worth checking first',
    confidenceLevel: 'Medium', topReasons: ['Relevant project'], howToImproveFit: ['Use supported evidence'],
    estimatedTimeSaved: historic, overallScore: 60
  };
  const scan = { id: 'legacy-scan', user_id: 'user-a', job_title: 'Analyst', company: 'Example', result_json: result };
  const safe = dashboard.sanitizeScanResult(scan, { detail: true });
  assert.deepEqual(safe.estimated_time_saved, unmeasured);
  assert.deepEqual(safe.full_scan_result.estimatedTimeSaved, unmeasured);
  assert.equal(safe.full_scan_result.recommendedNextStep, result.recommendedNextStep);
  assert.deepEqual(result.estimatedTimeSaved, historic, 'read sanitization must not rewrite historical input');

  for (const field of ['estimated_minutes_saved', 'estimatedMinutesSaved']) {
    const row = feedback.buildFeedbackRow({ decision_before: 'yes', decision_after: 'skip', usefulness_score: 8, [field]: 60 }, 'user-a');
    assert.equal(row.estimated_minutes_saved, null, 'old client numeric input must be ignored');
    assert.equal(row.usefulness_score, 8);
    assert.equal(row.decision_before, 'yes');
    assert.equal(row.user_id, 'user-a');
  }
  const event = { user_id: 'user-a', estimated_minutes_saved: 60, decision_before: 'yes', decision_after: 'skip', usefulness_score: 8, trust_score: 9 };
  const outcome = admin.__test.sanitizeOutcomeRow({ scan, event });
  assert.equal(outcome.estimated_time_saved_minutes, null);
  assert.equal(outcome.usefulness_score, 8);
  const metrics = admin.calculateValidationMetrics([scan], [event], [{ ...outcome, estimated_time_saved_minutes: 60 }]);
  assert.equal(metrics.estimated_total_minutes_saved, null, 'even legacy pre-sanitized rows cannot feed totals');
  assert.equal(metrics.estimated_total_hours_saved, null);
  assert.equal(metrics.total_scans, 1);
  assert.equal(metrics.feedback_submissions, 1);
  assert.equal(metrics.average_usefulness_score, 8);
  const personal = dashboard.buildMetrics([], [safe], [event]);
  assert.equal(personal.estimated_minutes_saved, null);
  assert.equal(personal.estimated_hours_saved, null);
  assert.equal(personal.total_scans, 1);

  const context = {
    result, state: { result, currentJob: {}, validation: { decisionBefore: 'yes', decisionAfter: 'skip', usefulnessScore: 8 } },
    RoleSiftShared: Shared, Shared, manualResultState: {},
    manualDecisionVerdict: () => verdict || 'maybe', decisionVerdict: () => verdict || 'maybe',
    escapeHtml: value => String(value ?? ''), firstResultText: (...values) => values.find(Boolean),
    normaliseResultList: value => Array.isArray(value) ? value : [],
    renderManualTextCard: (title, body) => `<p>${title}: ${body}</p>`,
    renderManualListCard: (title, items) => `<p>${title}: ${items.join(', ')}</p>`,
    isQuickScanResult: () => false, summaryCautionsForResult: () => [],
    renderSectionHeading: label => `<strong>${label}</strong>`, renderTopReasons: () => '',
    recommendedNextStep: () => result.recommendedNextStep,
    timeWorthiness: Shared.getTimeWorthiness, confidenceLevel: () => 'Medium',
    decisionLabel: () => 'Needs Review', starterDecisionLabel: () => 'Needs Review', tierSummaryKicker: () => 'Profile Match'
  };
  vm.createContext(context);
  evaluateFunction('src/popup/popup.js', 'renderManualValue', context);
  evaluateFunction('src/popup/popup.js', 'renderManualDecisionTab', context);
  for (const name of ['renderVerdict', 'renderDecision', 'buildValidationPayload']) evaluateFunction('src/content/index.js', name, context);
  const compact = vm.runInContext('renderManualDecisionTab(result)', context);
  const expanded = vm.runInContext('renderVerdict() + renderDecision()', context);
  for (const html of [compact, expanded]) {
    assert.doesNotMatch(html, /Estimated time saved|45-75|Time saved if/i);
    assert.match(html, /Worth checking first/);
    assert.match(html, /Confirm the required licence/);
    assert.match(html, /Medium/);
  }
  assert.equal(vm.runInContext('buildValidationPayload().estimated_minutes_saved', context), null);
}
const emptyPersonal = dashboard.buildMetrics([], []);
assert.equal(emptyPersonal.total_scans, 0);
assert.equal(emptyPersonal.estimated_minutes_saved, null, 'not measured is distinct from measured zero');
for (const file of ['site/index.html', 'site/features.html', 'site/app.js', 'site/site.js']) {
  assert.doesNotMatch(read(file), /estimated[ _]time[ _]saved|estimated_total_hours_saved|formatMinutesSaved|formatHoursSaved|[0-9].{0,15}minutes saved/i, file);
}
console.log('PASS unmeasured time-savings regression: legacy inputs, both renderers, feedback, history, totals and site claims.');

function evaluateFunction(file, name, context) {
  const source = read(file);
  const declaration = new RegExp(`^( *)function ${name}\\(`, 'm').exec(source);
  assert.ok(declaration, `${name} exists`);
  const from = declaration.index;
  const close = source.indexOf(`\n${declaration[1]}}`, from);
  assert.ok(close > from, `${name} closes`);
  vm.runInContext(source.slice(from, close + declaration[1].length + 2), context, { filename: file });
}
