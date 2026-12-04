'use strict';
const assert = require('node:assert/strict');
const api = require('../api/analyze-job');
const fixture = require('./fixtures/scanner-analysis/supported-duration-quick.json');
const context = { scanType: 'quick', jobDescription: fixture.jobDescription, jobMetadata: fixture.jobMetadata,
  jobFitProfile: fixture.jobFitProfile, profileEvidenceText: fixture.profileEvidenceText, profilePresent: true };
for (const claim of ['No cvText provided; profile evidence comes from the saved profile summary.',
  'No profile information provided.', 'The CV is missing.', 'jobFitProfile is available but cvText is absent.']) {
  const raw = api.validateStructuredScanAnalysis({ ...fixture.raw, uncertainty_flags: [claim] });
  assert.throws(() => api.validateStructuredScanSemantics(raw, context), error => error.semanticReasons?.includes('PROFILE_CONTEXT_COPY_MISMATCH'));
  const fixed = api.repairStructuredScanSemantics(raw, context);
  assert(!fixed.uncertainty_flags.includes(claim));
  api.validateStructuredScanSemantics(fixed, context);
}
for (const claim of ['No detailed project example is provided.', 'Confirm the application deadline.']) {
  const fixed = api.repairStructuredScanSemantics(api.validateStructuredScanAnalysis({ ...fixture.raw, uncertainty_flags: [claim] }), context);
  assert(fixed.uncertainty_flags.includes(claim), 'Specific uncertainty must not be erased by a whole-profile presence check');
}
console.log('PASS false whole-profile absence and internal-field copy removed; specific uncertainty retained');
