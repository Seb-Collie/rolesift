'use strict';
require('./qa-launch-network-guard.cjs');
const assert = require('node:assert/strict');
const api = require('../api/analyze-job');
const examples = [
  ['At least 2½ years of relevant analytics experience is required.', 'Three years of relevant analytics experience, including one year at Company A.', 'supported'],
  ['At least 2½ years of relevant analytics experience is required.', 'Three years of retail experience, including one year of relevant analytics experience.', 'unmet'],
  ['At least 2½ years of relevant analytics experience is required.', 'Relevant analytics project with no stated duration.', 'unknown'],
  ['A completed BSc Economics with first-class or 2:1 honours is required.', 'Completed BSc Economics with a 2:1 classification.', 'supported'],
  ['A completed BSc Economics with first-class or 2:1 honours is required.', 'Completed BSc Economics with a 2:2 classification.', 'unmet'],
  ['Analytical communication experience is required.', 'No analytical communication experience.', 'unmet'],
  ['Analytical communication experience is required.', 'Analytical communication experience.', 'supported']
];
let checks = 0;
for (const [requirement, fact, expected] of examples) {
  for (const heading of ['', 'Essential: ', 'Essential criteria: ', 'Essential criteria:\n', 'Requirements: ']) {
    for (const scanType of ['quick', 'full', 'deep']) {
      const input = {scanType, scanInputMode:'manual_paste', sourceMode:'manual_paste',
        jobDescription:'Research Analyst at Example Company. The role involves preparing research reports and discussing findings with colleagues. The team documents its research methods and shares findings at regular meetings. Benefits include pension contributions, annual leave and structured mentoring. ' + heading + requirement,
        jobMetadata:{title:'Research Analyst',company:'Example Company',location:'London'},
        jobFitProfile:{education_summary:[fact],experience_summary:[fact],skills:[fact],project_experience:[fact]},cvText:''};
      const prompt = JSON.parse(api.buildProviderPrompt(input, api.preparePromptInput(input)));
      assert.equal(prompt.requirementChecks.checks.length, 1, 'Heading must not become another criterion');
      assert.equal(prompt.requirementChecks.checks[0].status, expected, `${heading}${requirement} / ${fact} / ${scanType}`);
      checks++;
    }
  }
}
console.log(`PASS ${checks} inline/newline heading, tier and evidence-state checks`);
