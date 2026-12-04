"use strict";
const assert = require('node:assert/strict');
const { ADVICE_FORMS, CURRENT_ADVICE_FORMS } = require('../api/grounded-scan-advice');
const { groundedStrategicAdviceSupported, structuredNarrativeEntrySupported,
  repairStructuredScanSemantics, validateStructuredScanAnalysis } = require('../api/analyze-job');
const { validStructuredScanAnalysis, strategicInsightsForScan } = require('./structured-scan-fixtures');

const context = { jobDescription: 'SQL proficiency is required. Present findings to customers.',
  profileEvidenceText: 'University analytics project. No commercial experience.', profilePresent: true, scanType: 'deep' };
const job = ['SQL proficiency is required', 'Present findings to customers'];
const profile = ['University analytics project'];
const render = (form) => form.replace('«job»', `«${job[0]}»`).replace('«job2»', `«${job[1]}»`).replace('«profile»', `«${profile[0]}»`);
for (const [field, forms] of Object.entries(ADVICE_FORMS)) {
  for (const form of forms) {
    const text = render(form);
    assert(text.length <= (field === 'recruiter_questions' ? 180 : 220), 'forms must survive schema limits');
    assert(groundedStrategicAdviceSupported(field, text, job, profile, context), text);
    assert(!groundedStrategicAdviceSupported(field, `${text} You have ten years at Google.`, job, profile, context));
    assert(!groundedStrategicAdviceSupported(field, text.replace(job[0], 'Kubernetes experience'), job, profile, context));
    assert(!groundedStrategicAdviceSupported(field, text, [], profile, field === 'recruiter_questions' ? { ...context, jobDescription: '' } : context));
    if (form.includes('«profile»')) {
      assert(!groundedStrategicAdviceSupported(field, text, profile, job, context), 'job requirements cannot become candidate facts');
      assert(!groundedStrategicAdviceSupported(field, text.replace(profile[0], 'SQL proficiency is required'), job, profile, context));
    }
  }
}
const fake = 'SQL proficiency is required and a PhD is held';
assert(!groundedStrategicAdviceSupported('screening_risks', `Check how the recruiter assesses «${fake}» before investing in the application.`, [fake], [], context));
assert(!groundedStrategicAdviceSupported('screening_risks', 'Check how the recruiter assesses «candidate age» before investing in the application.', ['candidate age'], []));
assert(!groundedStrategicAdviceSupported('hidden_role_reality', 'The listing combines «SQL proficiency» with «SQL proficiency». Clarify which takes priority in day-to-day work.', job, [], context));

// Negative evidence must remain negative; the deterministic fallback reports it
// without claiming a positive match. Status contradictions still have their own gate.
const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(validStructuredScanAnalysis({
  experience_match_evidence: { status: 'weak', summary: 'Invented experience at Google',
    job_evidence: [], profile_evidence: ['No commercial experience'] }
})), context);
const match = repaired.experience_match_evidence;
assert.match(match.summary, /No commercial experience/);
assert(structuredNarrativeEntrySupported({ value: match.summary, evidence: match.profile_evidence, match }, context));
assert(!structuredNarrativeEntrySupported({ value: match.summary + ' You worked at Google.', evidence: match.profile_evidence, match }, context));
assert(!structuredNarrativeEntrySupported({ value: 'Evidence status: strong.', evidence: [],
  match: { status: 'strong', profile_evidence: [], job_evidence: [] } }, context));
assert(structuredNarrativeEntrySupported({ value: 'The listing does not provide enough grounded evidence for this risk.',
  risk: { level: 'unknown', evidence: '' } }, context));
assert(!structuredNarrativeEntrySupported({ value: 'The listing does not provide enough grounded evidence for this risk.',
  risk: { level: 'low', evidence: '' } }, context));
console.log('PASS source-specific advice, fabricated anchors, appended claims, sensitive claims, length limits and fallback provenance');

const mixedContext = { ...context, jobDescription: 'Essential: confident Excel formulas. SQL is desirable.',
  profileEvidenceText: 'Built Excel reports using SUMIFS formulas. No SQL experience.' };
const mixed = validateStructuredScanAnalysis(validStructuredScanAnalysis({
  skills_match_evidence: { status: 'weak', summary: 'Excel evidence and no SQL experience',
    job_evidence: ['confident Excel formulas', 'SQL is desirable'],
    profile_evidence: ['Built Excel reports using SUMIFS formulas', 'No SQL experience'] },
  application_roi: { level: 'medium', reasoning: 'Inference: a statement about unrelated topics and vague candidate support', recommended_time_investment: 'Review' }
}));
for (const [description, blocked] of [
  ['Essential: confident Excel formulas. SQL is desirable.', false],
  ['Essential: confident Excel formulas. SQL proficiency is required.', true]
]) {
  const repaired = repairStructuredScanSemantics(mixed, { ...mixedContext, jobDescription: description });
  assert.equal(repaired.hard_blockers.some(r => /SQL/.test(r.evidence)), blocked);
  assert(!repaired.hard_blockers.some(r => /Excel/.test(r.evidence)));
  assert(!repaired.application_roi.reasoning.includes('unrelated topics'));
}
console.log('PASS mandatory skill resolution stays separate from an unrelated missing preferred skill');

// Current forms remain source-specific and cannot demote a mandatory criterion.
for (const [field, forms] of Object.entries(CURRENT_ADVICE_FORMS)) for (const form of forms) {
  const optional = /^(Treat|Keep)/.test(form);
  const proof = /^(?:For «job», prepare|Lead with)/.test(form);
  const profileAnchors = proof ? ['SQL proficiency from a university analytics project'] : profile;
  const timing = /^(?:Confirm when|First confirm when|Is «)/.test(form);
  const jobAnchors = timing ? ['A degree is required', job[1]] : optional ? ['SQL is desirable', job[1]] : job;
  const text = form.replace('«job»', `«${jobAnchors[0]}»`).replace('«job2»', `«${jobAnchors[1]}»`).replace('«profile»', `«${profileAnchors[0]}»`);
  const ctx = { ...context, jobDescription: `${context.jobDescription} SQL is desirable. A degree is required.`, ...(timing ? { profileEvidenceText: context.profileEvidenceText + ' Final-year BSc student.' } : proof ? { profileEvidenceText: profileAnchors[0] } : {}) };
  assert(text.length <= (field === 'recruiter_questions' ? 180 : 220), text);
  assert(groundedStrategicAdviceSupported(field, text, jobAnchors, profileAnchors, ctx), text);
  assert(!groundedStrategicAdviceSupported(field, text + ' You managed Google.', jobAnchors, profileAnchors, ctx));
  assert(!groundedStrategicAdviceSupported(field, text, [], profileAnchors, field === 'recruiter_questions' ? { ...ctx, jobDescription: '' } : ctx));
  if (optional) for (const required of ['SQL is required', 'SQL is preferred and required']) {
    const candidate = text.replace('SQL is desirable', required);
    assert(!groundedStrategicAdviceSupported(field, candidate, [required], profile, { ...ctx, jobDescription: required }));
  }
}
const { buildProviderPrompt, preparePromptInput, buildLegacyAnalysisFromStructuredScanAnalysis } = require('../api/analyze-job');
const { inputForCase } = require('./provider-decision-quality-eval');
const launchCases = require('./lib/launch-ai-cases').cases();
const precheck = (item) => { const input = inputForCase(item, 'deep'); return JSON.parse(buildProviderPrompt(input, preparePromptInput(input))).requirementChecks; };
const degree = precheck(launchCases[80]).checks;
assert.equal(degree.find(x => x.kind === 'education').status, 'pending');
assert.equal(degree.find(x => /Excel/.test(x.requirement)).status, 'supported');
assert(!degree.some(x => /SQL/.test(x.requirement)));
const alternative = precheck(launchCases[82]);
assert.equal(alternative.totalRequirements, 2);
assert.equal(alternative.checks.find(x => /R for/.test(x.requirement)).status, 'supported');
assert.equal(alternative.checks.find(x => /Python/.test(x.requirement)).status, 'alternative_not_needed');
for (const language of ['R', 'C']) {
  const item = { ...launchCases[82], jobDescription: `Work with consultants to clean datasets and document client requirements. Essential: ${language} for data analysis. The team works on projects for organisations across the country and provides mentoring throughout onboarding. The role involves regular collaboration with colleagues.`, profileEvidenceText: 'Completed a course for data analysis using spreadsheets.' };
  assert.equal(precheck(item).checks[0].status, 'unknown');
  item.profileEvidenceText = `Used ${language} for data analysis in a course project.`;
  assert.equal(precheck(item).checks[0].status, 'supported');
}
const independent = precheck({ ...launchCases[82], jobDescription: launchCases[82].jobDescription + ' SQL is required.' });
assert.equal(independent.checks.find(x => /SQL/.test(x.requirement)).status, 'unknown');
const fixture = validStructuredScanAnalysis();
fixture.strategic_insights.positioning_priorities = [{ insight: 'Resolve eligibility first.', job_evidence: [], profile_evidence: [] }];
fixture.strategic_insights.cv_emphasis = [{ insight: 'Show the reporting method and checks.', job_evidence: [], profile_evidence: [] }];
const deepView = buildLegacyAnalysisFromStructuredScanAnalysis(fixture, { scanType: 'deep' });
assert.deepEqual(deepView.application_strategy.steps.slice(0, 2), ['Resolve eligibility first.', 'Show the reporting method and checks.']);
assert.equal(buildLegacyAnalysisFromStructuredScanAnalysis(fixture, { scanType: 'quick' }).application_strategy, null);
console.log('PASS current advice relevance contract, mandatory prechecks, alternative languages and displayed strategy ordering');

const { canonicalizeStructuredRecommendedAction } = require('../api/analyze-job');
const blocked = validStructuredScanAnalysis({ hard_blockers: [{ label: 'Unmet mandatory qualification', evidence: 'SQL certification required', severity: 'high' }], application_roi: { level: 'low', reasoning: 'SQL certification required', recommended_time_investment: '60–90 minutes' } });
const decision = canonicalizeStructuredRecommendedAction(blocked);
assert.equal(decision.recommended_action, 'skip');
assert.match(decision.application_roi.recommended_time_investment, /Pause tailoring/);
assert(!buildLegacyAnalysisFromStructuredScanAnalysis(decision, { scanType: 'deep' }).application_strategy.recommended_time_investment.includes('90'));
console.log('PASS time investment follows the canonical eligibility decision');

const promptInput = inputForCase(launchCases[80], 'deep');
const currentPrompt = JSON.parse(buildProviderPrompt(promptInput, preparePromptInput(promptInput)));
assert(!currentPrompt.graduateFitBreakdownRules, 'Do not request obsolete UI fields');
assert(!currentPrompt.tierInstructions.some(x => /deepDive|score out of 10|upgradePrompt|3 concise CV bullet/.test(x)));
assert(!currentPrompt.calibrationInstructions.some(x => /80-100|Use fit bands/.test(x)));
const { buildOpenAIRequestBody } = require('../api/analyze-job');
assert.match(buildOpenAIRequestBody(promptInput, JSON.stringify(currentPrompt)).input[0].content, /select an exact insight template/);
console.log('PASS provider contract requests only current fields and enforces exact advice rendering');

const { renderGroundedAdvice } = require('../api/grounded-scan-advice');
const cvTemplate = CURRENT_ADVICE_FORMS.cv_emphasis[0];
const selected = validStructuredScanAnalysis();
selected.strategic_insights.cv_emphasis = [{ insight: cvTemplate, job_evidence: job, profile_evidence: profile }];
const normalized = validateStructuredScanAnalysis(selected).strategic_insights.cv_emphasis[0];
assert.equal(normalized.insight, render(cvTemplate));
assert(groundedStrategicAdviceSupported('cv_emphasis', normalized.insight, job, profile, context));
assert.equal(renderGroundedAdvice('cv_emphasis', cvTemplate, job, []), null);
assert.equal(renderGroundedAdvice('cv_emphasis', cvTemplate, ['x'.repeat(161)], profile), null);
assert.equal(renderGroundedAdvice('cv_emphasis', cvTemplate, ['SQL «invented»'], profile), null);
const forged = renderGroundedAdvice('cv_emphasis', cvTemplate, ['Kubernetes experience'], ['Google employment']);
assert(!groundedStrategicAdviceSupported('cv_emphasis', forged, ['Kubernetes experience'], ['Google employment'], context));
selected.strategic_insights.cv_emphasis[0].profile_evidence = [];
assert.throws(() => validateStructuredScanAnalysis(selected), /structured schema/);
console.log('PASS template rendering, missing slots, long/injected anchors, fabricated sources and historical prose compatibility');

const providerSchema = buildOpenAIRequestBody(promptInput, JSON.stringify(currentPrompt)).text.format.schema.properties.strategic_insights.properties;
for (const [field, forms] of Object.entries(CURRENT_ADVICE_FORMS)) {
  for (const form of forms) {
    const branch = providerSchema[field].items.anyOf.find(x => x.properties.insight.enum[0] === form);
    assert.equal(branch.properties.job_evidence.minItems, form.includes('«job2»') ? 2 : 1);
    assert.equal(branch.properties.profile_evidence.minItems, form.includes('«profile»') ? 1 : 0);
  }
}
fixture.strategic_insights.positioning_priorities = [{ insight: 'Lead with existing evidence.' }, { insight: 'First resolve «SQL required» before heavy tailoring; ask what evidence or alternative route the employer accepts.' }];
assert.match(buildLegacyAnalysisFromStructuredScanAnalysis(fixture, { scanType: 'deep' }).application_strategy.steps[0], /^First resolve/);
console.log('PASS provider schema requires every selected template slot and the displayed strategy prioritises eligibility');

const longProfile = 'Built Excel reports using SUMIFS, pivot tables and charts for a university society';
const renderedLong = renderGroundedAdvice('cv_emphasis', cvTemplate, ['Maintain Excel reports and explain weekly sales trends to colleagues'], [longProfile]);
assert(renderedLong.length <= 440);
assert(renderedLong.includes(longProfile));
assert(renderedLong.includes('Maintain Excel reports and explain weekly sales trends to colleagues'));
for (const [, anchor] of renderedLong.matchAll(/«([^»]+)»/g)) {
  const source = longProfile.includes(anchor) ? longProfile : 'Maintain Excel reports and explain weekly sales trends to colleagues';
  assert(source.includes(anchor));
  assert(!/[a-z]/i.test(source[source.indexOf(anchor) + anchor.length] || ''), 'No word may be cut in the displayed quote');
}
console.log('PASS long exact evidence renders bounded display quotes without cutting words or adding facts');

// A short selected quotation must not hide the complete supplied skills evidence.
const altCase = launchCases[82];
const altContext = { jobDescription: altCase.jobDescription, profileEvidenceText: altCase.profileEvidenceText, profilePresent: true, scanType: 'quick' };
const altScan = validStructuredScanAnalysis({
  strategic_insights: { screening_risks: [], cv_emphasis: [], hidden_role_reality: [], positioning_priorities: [], recruiter_questions: [] },
  skills_match_evidence: { status: 'strong', summary: 'Used R and dplyr', profile_evidence: ['Used R and dplyr'], job_evidence: ['experience using Python OR R'] },
  transferable_skills: ['report writing', 'summary statistics']
});
const altRepair = repairStructuredScanSemantics(validateStructuredScanAnalysis(altScan), altContext);
assert(!altRepair.hard_blockers.some(x => /Python|R for data analysis/.test(x.evidence)), 'The full R evidence satisfies the accepted alternative');
assert(!altRepair.transferable_skills.includes('report writing'), 'A paraphrase is not an exact profile quotation');
assert(altRepair.transferable_skills.includes('summary statistics'));
const negatedAlt = repairStructuredScanSemantics(validateStructuredScanAnalysis(altScan), { ...altContext, profileEvidenceText: 'No R experience for data analysis. No Python experience. Wrote a report explaining missing data and summary statistics.' });
assert(negatedAlt.hard_blockers.some(x => x.severity === 'high'), 'Full-profile contradictions must remain blocking');
const falseQuote = validStructuredScanAnalysis({ skills_match_evidence: { status: 'strong', summary: 'Used R for production data analysis', profile_evidence: ['Used R for production data analysis'], job_evidence: ['experience using Python OR R'] } });
assert(!repairStructuredScanSemantics(validateStructuredScanAnalysis(falseQuote), altContext).skills_match_evidence.profile_evidence.includes('Used R for production data analysis'));
console.log('PASS full-profile alternative resolution, explicit negation and literal profile/transferable quotations');

const questionFixture = validStructuredScanAnalysis();
questionFixture.strategic_insights.recruiter_questions = [{ insight: CURRENT_ADVICE_FORMS.recruiter_questions[1], job_evidence: ['SQL proficiency is required'], profile_evidence: [] }];
const normalizedQuestion = validateStructuredScanAnalysis(questionFixture).strategic_insights.recruiter_questions[0];
assert.equal(typeof normalizedQuestion, 'string');
assert(groundedStrategicAdviceSupported('recruiter_questions', normalizedQuestion, [], [], context));
assert(!groundedStrategicAdviceSupported('recruiter_questions', normalizedQuestion.replace('SQL proficiency is required', 'AWS certification is required'), [], [], context));
questionFixture.strategic_insights.recruiter_questions[0].job_evidence = [];
assert.throws(() => validateStructuredScanAnalysis(questionFixture), /structured schema/);
assert(!/«[^»]+(?: for a| to| either| customer)»/.test(renderedLong));
console.log('PASS question template rendering, direct-source verification, missing anchors and natural phrase boundaries');

// All model-selected alternatives and negation survive rendering and saved JSON.
const longCriterion = 'One of Tableau, Power BI, or Looker proficiency is required; Excel skills alone do not satisfy this requirement.';
const intact = renderGroundedAdvice('cv_emphasis', CURRENT_ADVICE_FORMS.cv_emphasis[2], [longCriterion], [longProfile]);
assert(intact.includes(`«${longCriterion}»`) && intact.includes(`«${longProfile}»`));
assert(intact.length <= 440 && intact.length > 220);
const intactFixture = validStructuredScanAnalysis({ strategic_insights: { ...strategicInsightsForScan('deep'),
  cv_emphasis: [{ insight: CURRENT_ADVICE_FORMS.cv_emphasis[2], job_evidence: [longCriterion], profile_evidence: [longProfile] }],
  recruiter_questions: [{ insight: CURRENT_ADVICE_FORMS.recruiter_questions[3], job_evidence: [longCriterion, longProfile], profile_evidence: [] }]
} });
const once = validateStructuredScanAnalysis(intactFixture);
const twice = validateStructuredScanAnalysis(JSON.parse(JSON.stringify(once)));
assert.equal(twice.strategic_insights.cv_emphasis[0].insight, intact);
assert(twice.strategic_insights.recruiter_questions[0].includes(longCriterion));
assert(twice.strategic_insights.recruiter_questions[0].includes(longProfile));
assert(groundedStrategicAdviceSupported('cv_emphasis', intact, [longCriterion], [longProfile], { jobDescription: longCriterion, profileEvidenceText: longProfile, profilePresent: true, scanType: 'deep' }));
console.log('PASS full alternatives/negation in selected anchors survive rendering and historical JSON round trips');

for (const scanType of ['quick', 'full', 'deep']) {
  const tierInput = inputForCase(launchCases[82], scanType);
  const tierSchema = buildOpenAIRequestBody(tierInput, buildProviderPrompt(tierInput)).text.format.schema.properties.strategic_insights.properties;
  assert.equal(tierSchema.screening_risks.minItems, scanType === 'quick' ? 0 : 1);
  assert.equal(tierSchema.cv_emphasis.minItems, scanType === 'quick' ? 0 : 1);
  assert.equal(tierSchema.recruiter_questions.minItems, scanType === 'deep' ? 2 : 0);
  assert.equal(tierSchema.hidden_role_reality.maxItems, scanType === 'deep' ? 2 : 0);
  assert.equal(tierSchema.positioning_priorities.maxItems, scanType === 'deep' ? 2 : 0);
}
console.log('PASS provider schema requires paid-tier sections and prevents premium leakage into Quick');

const formulaFixture = validStructuredScanAnalysis({ matched_skills: ['Excel formulas'] });
for (const [profileEvidenceText, expected] of [
  ['Built Excel reports using SUMIFS, pivot tables and charts.', true],
  ['Used Excel XLOOKUP for reporting.', true],
  ['Used Excel for data entry.', false],
  ['Used SUMIFS in Google Sheets.', false],
  ['Never used Excel SUMIFS.', false]
]) {
  const repaired = repairStructuredScanSemantics(validateStructuredScanAnalysis(formulaFixture), {
    jobDescription: 'Essential: confident Excel formulas. Graduate reporting role.', profileEvidenceText, profilePresent: true, scanType: 'quick'
  });
  assert.equal(repaired.matched_skills.includes('Excel formulas'), expected, profileEvidenceText);
}
console.log('PASS formula evidence is consistent across requirement and skill checks without inventing Excel proficiency');

// Employer-facing questions must come from validated role questions, not notes
// about the candidate's evidence. Empty validated questions must stay empty.
{
  const api = require('../api/analyze-job');
  const selectedQuestions = [
    'What evidence would satisfy «SQL proficiency is required» at this level?',
    'What support and review are provided for «Present findings to customers» during onboarding?'
  ];
  for (const selected of [selectedQuestions, []]) {
    for (const scanType of ['full', 'deep']) {
      const scan = api.validateStructuredScanAnalysis(validStructuredScanAnalysis({
        uncertainty_flags: ['No paid cloud infrastructure employment is stated in the profile.',
          'The profile shows study toward the ICA certificate, but not completion.',
          'client requirements documentation is not evidenced', 'Salary is not visible'],
        strategic_insights: { ...strategicInsightsForScan(scanType), recruiter_questions: selected }
      }));
      const before = JSON.stringify(scan);
      const input = { ...context, cvText: context.profileEvidenceText, scanType };
      const legacy = api.buildLegacyAnalysisFromStructuredScanAnalysis(scan, input);
      const normalized = api.normalizeAnalysisResult(legacy, 'offline_question_regression', input);
      assert.deepEqual(legacy.questionsToAsk, selected, 'Never turn uncertainty flags into employer questions');
      assert.deepEqual(normalized.questionsToAsk, selected);
      if (scanType === 'deep') {
        assert.deepEqual(normalized.applicationStrategyPlan.recruiter_questions, selected);
        assert.equal(normalized.proStrategy.applicationStrategy.linkedinMessageAngle, selected[0] || '',
          'No candidate-fact fallback may become employer outreach');
      }
      assert.equal(JSON.stringify(scan), before, 'Presentation must preserve validated evidence');
    }
  }
  // Exercise the actual popup question renderer: normalized questions can also
  // appear in the strategy array, but each formatted question must appear once.
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const popupFile = path.join(__dirname, '../src/popup/popup.js');
  const popupSource = fs.readFileSync(popupFile, 'utf8');
  const rendererNames = ['normaliseResultList', 'formatResultItem', 'formatEvidenceText',
    'firstResultText', 'cleanResultText', 'escapeHtml', 'renderManualTextCard',
    'renderManualListCard', 'renderManualScreeningRisks', 'renderManualQuestionsTab'];
  const rendererSource = rendererNames.map(name => {
    const start = new RegExp('^function ' + name + '\\(', 'm').exec(popupSource);
    assert(start, 'Actual popup renderer helper must exist: ' + name);
    const end = popupSource.indexOf('\n}', start.index);
    assert(end > start.index, 'Actual popup renderer helper must terminate: ' + name);
    return popupSource.slice(start.index, end + 2);
  }).join('\n');
  const rendererContext = vm.createContext({});
  vm.runInContext(rendererSource, rendererContext, { filename: popupFile });
  for (const selected of [selectedQuestions, []]) {
    const result = { questionsToAsk: selected, applicationStrategyPlan: { recruiter_questions: selected },
      uncertainty_flags: ['No paid cloud employment is evidenced.'],
      cvFitNotes: { seniorityAssessment: 'No paid cloud employment is evidenced.' } };
    const before = JSON.stringify(result);
    rendererContext.result = result;
    const html = vm.runInContext('renderManualQuestionsTab(result)', rendererContext);
    const questionCard = html.match(/<article[^>]*>\s*<h3>Questions to ask<\/h3>([\s\S]*?)<\/article>/)?.[1] || '';
    const rendered = Array.from(questionCard.matchAll(/<li>([\s\S]*?)<\/li>/g), match => match[1]);
    assert.deepEqual(rendered, selected, 'Popup must preserve selected question order exactly once, with no candidate-fact fallback');
    if (!selected.length) assert(questionCard.includes('No specific questions were returned for this scan.'));
    assert.equal(JSON.stringify(result), before, 'Popup deduplication must not mutate semantic/source arrays');
  }
  console.log('PASS employer questions retain validated selection, omit candidate-fact fallbacks and preserve raw evidence');
}
