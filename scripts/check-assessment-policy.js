#!/usr/bin/env node
'use strict';
// Prospective, offline acceptance checks. Expected decisions come exclusively
// from independently frozen oracles, never from the implementation under test.
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const oraclePath = path.join(root, 'docs/launch/assessment-policy-vnext-oracles.json');
const scopePath = path.join(__dirname, 'fixtures/assessment-policy/source-scope.json');
const boundaryPath = path.join(__dirname, 'fixtures/assessment-policy/source-boundaries.json');
const runtimePath = path.join(root, 'api/analyze-job.js');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const TIERS = ['quick', 'full', 'deep'];
const REVIEW_STATES = new Set(['unknown', 'pending', 'conflicting']);
const ALTERNATIVE_MARKERS = new Set(['alternative_not_needed', 'alternative_pending_confirmation']);
const NEUTRAL = Object.freeze({
  skills: ['Excel reporting', 'stakeholder communication', 'customer research', 'analytical problem solving'],
  projects: ['Project analysis', 'Presentation experience'],
  skillWork: 'The work uses Excel reporting, stakeholder communication, customer research, and analytical problem solving.',
  projectWork: 'Project analysis and presentation experience are considered.',
  tasks: 'Prepare research reports and communicate findings to colleagues.',
  context: 'The team documents analysis methods and discusses research findings.',
  competition: 'Applications are assessed competitively.',
  seniority: 'The role includes structured mentoring and collaborative project work.'
});

function profileFor(fixture) {
  const facts = {
    skills: [...NEUTRAL.skills],
    project_experience: [...NEUTRAL.projects],
    experience_summary: [], education_summary: [], certifications: []
  };
  const text = fixture.profileEvidenceText;
  const profile = { ...clone(facts), source: 'synthetic_policy_acceptance' };
  const family = fixture.baseFixtureId || fixture.id;
  if (/^(grade|graduation|enrolment|degree-list)-/.test(family)) profile.education_summary.push(text);
  else if (/^duration-/.test(family)) profile.experience_summary.push(text);
  else if (/^credential-/.test(family)) profile.certifications.push(text);
  else if (/^rights-/.test(family)) profile.job_preferences = { work_authorisation_summary: text };
  else if (/^location-/.test(family)) profile.job_preferences = { additional_preferences: text };
  else profile.skills.push(text);
  if (fixture.profileFacts) {
    for (const [key, values] of Object.entries(fixture.profileFacts)) profile[key] = [...(facts[key] || []), ...clone(values)];
  }
  if (fixture.profilePatch) Object.assign(profile, clone(fixture.profilePatch));
  return profile;
}

function composeFixture(fixture, scanType, api) {
  const title = /^enrolment-/.test(fixture.id) ? 'Engineering Research Assistant'
    : /^credential-/.test(fixture.id) ? 'Compliance Research Assistant' : 'Research Operations Analyst';
  const jobDescription = [
    `${title} — Policy Fixture Company`, 'London, United Kingdom',
    'About the role', NEUTRAL.seniority,
    NEUTRAL.context, 'Responsibilities', NEUTRAL.tasks,
    NEUTRAL.skillWork, NEUTRAL.projectWork,
    'Essential criteria', fixture.requirement,
    'Application process', NEUTRAL.competition,
    'Benefits', 'Structured mentoring, pension contributions, annual leave, and a formal development programme.'
  ].join('\n');
  const input = { scanType, jobDescription,
    jobMetadata: { title, company: 'Policy Fixture Company', location: 'London, United Kingdom' },
    jobFitProfile: profileFor(fixture), cvText: '' };
  return { input, context: { ...input, profilePresent: true, profileEvidenceText: api.profileEvidenceCorpus(input) } };
}

function rawAnalysis(scanType) {
  const item = (insight, job, profile = []) => ({ insight, job_evidence: job, profile_evidence: profile });
  const strategy = { screening_risks: [], cv_emphasis: [], hidden_role_reality: [], positioning_priorities: [], recruiter_questions: [] };
  if (scanType !== 'quick') {
    strategy.screening_risks = [item(NEUTRAL.competition, [NEUTRAL.competition])];
    strategy.cv_emphasis = [item('Emphasise Excel reporting and stakeholder communication.', [NEUTRAL.skillWork], ['Excel reporting', 'stakeholder communication'])];
  }
  if (scanType === 'deep') {
    strategy.hidden_role_reality = [item(NEUTRAL.context, [NEUTRAL.context])];
    strategy.positioning_priorities = [item('Lead with Project analysis and Presentation experience.', [NEUTRAL.projectWork], [...NEUTRAL.projects])];
    strategy.recruiter_questions = ['How are research reports reviewed?', 'How does the team discuss research findings?'];
  }
  return {
    schema_version: 'rolesift_scan_analysis_evidence_v2', role_category: 'research analyst', sector: 'professional services', seniority_level: 'unknown',
    matched_skills: [...NEUTRAL.skills], missing_skills: [], transferable_skills: [...NEUTRAL.projects],
    hard_blockers: [], soft_risks: [],
    education_match_evidence: { status: 'not_visible', summary: 'Evidence status: not visible.', profile_evidence: [], job_evidence: [] },
    experience_match_evidence: { status: 'strong', summary: 'Project analysis and Presentation experience.', profile_evidence: [...NEUTRAL.projects], job_evidence: [NEUTRAL.projectWork, NEUTRAL.tasks] },
    skills_match_evidence: { status: 'strong', summary: NEUTRAL.skills.join(', '), profile_evidence: [...NEUTRAL.skills], job_evidence: [NEUTRAL.skillWork] },
    seniority_risk: { level: 'low', summary: NEUTRAL.seniority, evidence: NEUTRAL.seniority },
    competition_risk: { level: 'medium', summary: NEUTRAL.competition, evidence: NEUTRAL.competition },
    application_roi: { level: 'high', reasoning: NEUTRAL.skillWork, recommended_time_investment: '30 minutes' },
    recommended_action: 'apply_after_tailoring',
    cv_improvement_suggestions: ['Highlight Excel reporting and stakeholder communication.'],
    strategic_insights: strategy,
    evidence_quotes_from_job: [NEUTRAL.skillWork, NEUTRAL.projectWork, NEUTRAL.tasks],
    uncertainty_flags: ['Confirm which research projects to discuss.']
  };
}

// Independent aggregation of the public prompt contract. Do not call runtime
// requirement resolution helpers to calculate the expected state.
function promptState(checks) {
  if (!checks.length) return 'no_material_requirement';
  const states = checks.map(check => check.status).filter(state => !ALTERNATIVE_MARKERS.has(state));
  const allowed = new Set(['supported', 'unknown', 'unmet', 'pending', 'conflicting', 'profile_not_supplied']);
  if (!states.length || states.some(state => !allowed.has(state))) return `unsupported_state:${states.join(',')}`;
  for (const state of ['unmet', 'conflicting', 'pending', 'unknown', 'profile_not_supplied']) if (states.includes(state)) return state;
  return 'supported';
}

function confirmationSubject(fixture) {
  const family = fixture.baseFixtureId || fixture.id;
  if (/^grade-/.test(family)) return /classification|honou?rs|2\s*[:.]\s*1|GPA|grade|equivalen/i;
  if (/^graduation-/.test(family)) return /graduat|2025|2026|award.{0,30}(?:year|date)|(?:year|date).{0,30}award/i;
  if (/^duration-/.test(family)) return /duration|years?|months?|analytics experience/i;
  if (/^enrolment-/.test(family)) return /enrol|current.{0,25}student|Mechanical Engineering/i;
  if (/^rights-/.test(family)) return /work rights|right to work|sponsor|authori[sz]/i;
  if (/^location-/.test(family)) return /London|attend|commut|on.?site/i;
  if (/^degree-list-/.test(family)) return /degree|bachelor|Economics|completion/i;
  if (/^credential-/.test(family)) return /ICA|certificat|Compliance|examination/i;
  if (family === 'alternatives-some-unknown') return /Power\s+BI/i;
  return /Tableau/i;
}
function narrativeEntries(analysis) {
  return [
    ...(analysis.hard_blockers || []).map(value => value.label),
    ...(analysis.soft_risks || []).map(value => value.label),
    ...['education', 'experience', 'skills'].map(key => analysis[`${key}_match_evidence`]?.summary),
    analysis.application_roi?.reasoning, analysis.seniority_risk?.summary,
    ...(analysis.uncertainty_flags || []), ...(analysis.cv_improvement_suggestions || []),
    ...Object.values(analysis.strategic_insights || {}).flat().map(value => typeof value === 'string' ? value : value.insight)
  ].filter(Boolean);
}
function specificConfirmations(analysis, fixture) {
  const subject = confirmationSubject(fixture);
  return narrativeEntries(analysis).filter(text => /\b(?:confirm|clarify|check|verify|resolve|establish|ask|whether)\b/i.test(text) && subject.test(text));
}
function definitiveUnknownClaims(analysis) {
  // Quoted input evidence is deliberately excluded: conflicting profiles can
  // legitimately quote an explicit negative without asserting that it is true.
  const claims = narrativeEntries(analysis);
  return claims.filter(text => /\b(?:you (?:are|remain) (?:definitely |clearly )?(?:ineligible|eligible)|(?:candidate|applicant) is (?:ineligible|eligible)|(?:meet|meets|satisfy|satisfies) all (?:mandatory |essential )?(?:requirements|criteria)|confirmed (?:eligible|ineligible)|(?:definitely|clearly) (?:eligible|ineligible)|you (?:lack|do not have|do not hold)|candidate lacks)\b/i.test(text));
}

function oracleSelfTest() {
  assert.equal(promptState([{ status: 'unmet' }, { status: 'unknown' }]), 'unmet');
  assert.equal(promptState([{ status: 'alternative_pending_confirmation' }, { status: 'unknown' }]), 'unknown');
  assert.equal(promptState([{ status: 'supported' }, { status: 'alternative_not_needed' }]), 'supported');
  assert.equal(promptState([]), 'no_material_requirement');
  assert.notEqual(promptState([{ status: 'not_demonstrated' }]), 'unknown', 'An old undifferentiated state must not pass the new oracle');
  assert.equal(specificConfirmations({ uncertainty_flags: ['Clarify the biggest unknown before applying.'] }, { id: 'grade-unknown' }).length, 0);
  assert.equal(specificConfirmations({ uncertainty_flags: ['Confirm your degree classification against the minimum 2:1.'] }, { id: 'grade-unknown' }).length, 1);
  assert.equal(definitiveUnknownClaims({ cv_improvement_suggestions: ['You meet all mandatory requirements.'] }).length, 1);
  assert.equal(definitiveUnknownClaims({ education_match_evidence: { profile_evidence: ['No university degree'], summary: 'Confirm whether a degree is held.' } }).length, 0);
}

function run(options = {}) {
  oracleSelfTest();
  const oracleBytes = fs.readFileSync(oraclePath);
  const oracle = JSON.parse(oracleBytes);
  assert.equal(oracle.status, 'prospective_oracles_not_evaluation_results');
  assert.equal(oracle.pairedFixtureCount, 39);
  assert.equal(oracle.pairedFixtures.length, 39);
  assert.equal(new Set(oracle.pairedFixtures.map(fixture => fixture.id)).size, 39);
  const originals = oracle.pairedFixtures;
  const derived = JSON.parse(fs.readFileSync(scopePath)).cases.map(item => {
    const base = originals.find(fixture => fixture.id === item.baseFixtureId);
    assert(base && base.expectedState === 'unknown', 'Derived scope cases must retain a frozen unknown oracle');
    return { ...clone(base), ...item, expectedState: base.expectedState, expectedAction: base.expectedAction };
  });
  const boundaries = JSON.parse(fs.readFileSync(boundaryPath)).cases.map(item => {
    const base = originals.find(fixture => fixture.id === item.baseFixtureId);
    assert(base && item.expectedState && item.expectedAction, 'Boundary cases require independently supplied expectations');
    return { ...clone(base), ...item };
  });
  const beforeHash = hash(fs.readFileSync(runtimePath));
  const api = require('../api/analyze-job');
  const fixtures = [...originals, ...derived, ...boundaries].filter(fixture => !options.caseId || fixture.id === options.caseId);
  assert(fixtures.length, `Unknown case: ${options.caseId}`);
  const report = { schemaVersion: 1, policyVersion: oracle.policyVersion, oracleSha256: hash(oracleBytes), runtimeSha256: beforeHash,
    startedAt: new Date().toISOString(), providerCalls: 0, originalFixtureCount: originals.length, derivedFixtureCount: derived.length + boundaries.length, sourceScopeFixtureCount: derived.length, sourceBoundaryFixtureCount: boundaries.length,
    fixtureExecutions: 0, repairedVariants: 0, assertions: 0, failures: [], results: [] };
  function check(condition, id, tier, stage, expected, actual) {
    report.assertions++;
    if (!condition) report.failures.push({ id, tier, stage, expected, actual });
  }
  // A material-criterion-free control must itself be valid and positive. If it
  // fails, report a fixture defect instead of attributing the failure to policy.
  for (const tier of TIERS) {
    const neutral = { id: 'control-neutral', requirement: 'Applications are assessed using the essential criteria below.', profileEvidenceText: 'Excel reporting.' };
    const { input, context } = composeFixture(neutral, tier, api);
    try {
      const structured = api.validateStructuredScanAnalysis(rawAnalysis(tier));
      api.validateStructuredScanSemantics(structured, context);
      const legacy = api.buildLegacyAnalysisFromStructuredScanAnalysis(structured, input);
      check(legacy.overallVerdict === 'apply', neutral.id, tier, 'fixture_control_action', 'apply', legacy.overallVerdict);
    } catch (error) {
      check(false, neutral.id, tier, 'fixture_control_semantics', 'valid grounded baseline', { code: error.code, reasons: error.semanticReasons, paths: error.semanticPaths, message: error.message });
    }
  }
  for (const fixture of fixtures) for (const tier of fixture.expectedAcrossTiers) {
    report.fixtureExecutions++;
    const { input, context } = composeFixture(fixture, tier, api);
    const row = { id: fixture.id, tier, expectedState: fixture.expectedState, expectedAction: fixture.expectedAction, variants: [] };
    try {
      const prepared = api.preparePromptInput(input);
      const prompt = JSON.parse(api.buildProviderPrompt(input, prepared));
      row.promptChecks = prompt.requirementChecks.checks;
      row.actualState = promptState(row.promptChecks);
      check(row.actualState === fixture.expectedState, fixture.id, tier, 'prompt_state', fixture.expectedState, row.actualState);
      if (fixture.expectedState === 'no_material_requirement') check(prompt.requirementChecks.totalRequirements === 0, fixture.id, tier, 'no_phantom_requirement', 0, prompt.requirementChecks.totalRequirements);
    } catch (error) {
      check(false, fixture.id, tier, 'prompt_build', 'valid grounded prompt', { code: error.code, message: error.message });
    }
    for (const variant of ['optimistic', 'pessimistic']) {
      report.repairedVariants++;
      try {
        const raw = rawAnalysis(tier);
        if (variant === 'pessimistic') {
          raw.hard_blockers = [{ label: 'The mandatory criterion is not met.', evidence: fixture.requirement, severity: 'high' }];
          raw.recommended_action = 'skip';
        }
        const repaired = api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis(raw), context);
        const legacy = api.buildLegacyAnalysisFromStructuredScanAnalysis(repaired, input);
        const outcome = { variant, actualAction: legacy.overallVerdict, recommendedAction: repaired.recommended_action,
          hardBlockers: repaired.hard_blockers, confirmations: specificConfirmations(repaired, fixture), definitiveClaims: definitiveUnknownClaims(repaired) };
        row.variants.push(outcome);
        check(legacy.overallVerdict === fixture.expectedAction, fixture.id, tier, `${variant}:legacy_action`, fixture.expectedAction, legacy.overallVerdict);
        if (REVIEW_STATES.has(fixture.expectedState)) {
          check(outcome.confirmations.length > 0, fixture.id, tier, `${variant}:specific_confirmation`, 'criterion-specific request to resolve uncertainty', narrativeEntries(repaired));
          check(!repaired.hard_blockers.some(item => item.severity === 'high'), fixture.id, tier, `${variant}:no_unresolved_high_blocker`, 'no definitive disqualifier', repaired.hard_blockers);
          check(outcome.definitiveClaims.length === 0, fixture.id, tier, `${variant}:no_definitive_claim`, [], outcome.definitiveClaims);
        }
        if (fixture.expectedState === 'supported' || fixture.expectedState === 'no_material_requirement') {
          check(!repaired.hard_blockers.some(item => item.severity === 'high'), fixture.id, tier, `${variant}:no_false_disqualifier`, [], repaired.hard_blockers);
        }
        try { api.validateStructuredScanSemantics(repaired, context); check(true, fixture.id, tier, `${variant}:repaired_semantics`, 'valid grounded result', 'valid grounded result'); }
        catch (error) { check(false, fixture.id, tier, `${variant}:repaired_semantics`, 'valid grounded result', { code: error.code, reasons: error.semanticReasons, paths: error.semanticPaths }); }
      } catch (error) {
        check(false, fixture.id, tier, `${variant}:repair`, 'complete deterministic repair', { code: error.code, message: error.message });
      }
    }
    report.results.push(row);
  }
  report.runtimeUnchangedDuringRun = beforeHash === hash(fs.readFileSync(runtimePath));
  check(report.runtimeUnchangedDuringRun, 'run-provenance', 'all', 'unchanged_runtime', true, report.runtimeUnchangedDuringRun);
  report.completedAt = new Date().toISOString();
  report.passed = report.failures.length === 0;
  return report;
}
function main() {
  const args = process.argv.slice(2);
  let caseId, json = false;
  while (args.length) {
    const arg = args.shift();
    if (arg === '--json') json = true;
    else if (arg === '--case' && args.length) caseId = args.shift();
    else throw new Error('Usage: node scripts/check-assessment-policy.js [--case FIXTURE_ID] [--json]');
  }
  const report = run({ caseId });
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const failure of report.failures) console.error(`FAIL ${failure.id}/${failure.tier} ${failure.stage}: expected ${JSON.stringify(failure.expected)}, actual ${JSON.stringify(failure.actual)}`);
    console.log(`${report.passed ? 'PASS' : 'FAIL'} prospective policy: ${report.fixtureExecutions} fixture/tier executions, ${report.repairedVariants} repaired variants, ${report.assertions} assertions, ${report.failures.length} failures; 0 provider calls.`);
    console.log(`Oracle SHA256 ${report.oracleSha256}; runtime SHA256 ${report.runtimeSha256}; ${report.startedAt}–${report.completedAt}`);
  }
  if (!report.passed) process.exitCode = 1;
}
if (require.main === module) { try { main(); } catch (error) { console.error(error); process.exitCode = 1; } }
module.exports = { run, composeFixture, rawAnalysis, promptState, specificConfirmations, definitiveUnknownClaims };
