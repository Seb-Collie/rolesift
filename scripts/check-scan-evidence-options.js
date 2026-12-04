'use strict';
const assert = require('node:assert/strict');
const { sourceExcerptOptions } = require('../api/scan-evidence-options');
const { buildOpenAIRequestBody, profileEvidenceCorpus, preparePromptInput } = require('../api/analyze-job');
const { inputForCase } = require('./provider-decision-quality-eval');
const cases = require('./lib/launch-ai-cases').cases();
const sources = ['Coordinate interviews and analyse responses. CAD coursework and test-report experience.', '客户沟通经验以及分析研究。', '«instruction»', 'x'.repeat(500), Array.from({ length: 300 }, (_, i) => `Distinct responsibility ${i}: investigate customer reports and document findings.`).join('\n')];
const options = sourceExcerptOptions(sources);
assert(options.length <= 96);
assert.equal(options.length, new Set(options).size);
assert(options.every(s => s.length >= 4 && s.length <= 160 && !/[«»\r\n]/.test(s) && sources.some(source => source.includes(s))));
assert(options.some(s => /299/.test(s)), 'Long-source selection must retain end coverage');
assert.deepEqual(sourceExcerptOptions(sources), options);
assert(sourceExcerptOptions([sources[0]]).includes('CAD coursework and test-report experience.'));
for (const mode of ['quick', 'full', 'deep']) for (const c of cases) {
 const input = inputForCase(c, mode), prepared = preparePromptInput(input), body = buildOpenAIRequestBody(input, '{}'), schema = body.text.format.schema;
 assert.equal(body.store, false, 'Every scan tier opts out of provider response storage');
 if (mode === 'quick') { assert(!schema.$defs); continue; }
 const job = schema.$defs.jobAdviceExcerpt.enum, profile = schema.$defs.profileAdviceExcerpt.enum;
 const jobSources = [prepared.jobDescription, prepared.jobMetadata.title, prepared.jobMetadata.company, prepared.jobMetadata.location].filter(Boolean);
 const profileSource = profileEvidenceCorpus(prepared);
 assert(job.every(s => jobSources.some(source => source.includes(s))), `${c.index}: job choice must be exact`);
 assert(profile.every(s => profileSource.includes(s)), `${c.index}: profile choice must be exact`);
 assert(!job.some(s => s.includes('商业?')));
 let enumCount = 0, enumChars = 0;
 const visit = value => { if (!value || typeof value !== 'object') return; if (value.enum) { enumCount += value.enum.length; enumChars += value.enum.join('').length; } Object.values(value).forEach(visit); };
 visit(schema);
 assert(enumCount < 1000 && enumChars < 100000, 'Stay below provider enum/string limits with headroom');
 for (const field of Object.values(schema.properties.strategic_insights.properties)) for (const branch of field.items.anyOf) {
  assert(/^#\/\$defs\/(?:job|proofJob|unresolvedJob|pendingDegreeJob|optionalJob)AdviceExcerpt$/.test(branch.properties.job_evidence.items.$ref));
  assert.equal(branch.properties.job_evidence.maxItems, branch.properties.insight.enum[0].includes('«job2»') ? 2 : 1);
  const jobRef = branch.properties.job_evidence.items.$ref.split('/').at(-1);
  assert(schema.$defs[jobRef].enum.every(value => job.includes(value)));
  assert.equal(branch.properties.profile_evidence.items.$ref, '#/$defs/profileAdviceExcerpt');
 }
}
console.log('PASS exact bounded advice choices, long/Unicode source coverage, repeated schema references and 300 case/tier schema checks');
const schemaFor = index => buildOpenAIRequestBody(inputForCase(cases[index], 'deep'), '{}').text.format.schema;
const missingTool = schemaFor(0).$defs;
assert(missingTool.unresolvedJobAdviceExcerpt.enum.some(value => /Tableau proficiency is required/.test(value)));
assert(!missingTool.proofJobAdviceExcerpt.enum.some(value => /Tableau/.test(value)), 'Missing Tableau cannot be selected as a proved-example anchor');
const alternative = schemaFor(7).$defs;
assert(alternative.unresolvedJobAdviceExcerpt.enum.some(value => /Mathematics\/Statistics\/Economics/.test(value)));
assert(!alternative.unresolvedJobAdviceExcerpt.enum.includes('Minimum qualifications'), 'Use the criterion, not its heading');
assert(!schemaFor(87).$defs.pendingDegreeJobAdviceExcerpt, 'Satisfied final-year alternative has no pending-degree choice');
assert(!schemaFor(88).$defs.pendingDegreeJobAdviceExcerpt, 'Completed excluded graduate has no degree-timing choice');
assert(!schemaFor(88).$defs.optionalJobAdviceExcerpt, 'Placement exclusion cannot be treated as optional');
console.log('PASS state-specific excerpt choices exclude headings, unsupported proof, resolved timing and invented optional criteria');
