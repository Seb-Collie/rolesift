const assert = require("node:assert/strict");
const { validateProfileAgainstEvidence, profileSummaryForPrompt } = require("../api/job-fit-profile-utils");
const { validateStructuredScanAnalysis, repairStructuredScanSemantics } = require("../api/analyze-job");
const { validStructuredScanAnalysis } = require("./structured-scan-fixtures");

const name = "ICA Certificate in Compliance";
const cases = [
  [`Currently studying for the ${name}; has not passed the examination.`, "not attained"],
  [`Currently studying for the ${name}.`, "in progress"],
  [`Planning to take the ${name}.`, "planned"],
  [`${name} expired in 2024.`, "not current"],
  [`Failed the ${name} examination.`, "not attained"],
  [`I do not hold the ${name}.`, "not attained"],
  [`Earned the ${name} in 2025.`, ""],
  [`${name}`, ""]
];
for (const [source, status] of cases) {
  const checked = validateProfileAgainstEvidence({ certifications: [name] }, source);
  assert.deepEqual(checked.certifications, [status ? `${name} [${status}]` : name], source);
  assert.deepEqual(checked.cv_facts.certifications, checked.certifications);
  const again = validateProfileAgainstEvidence(checked, source);
  assert.deepEqual(again.certifications, checked.certifications, "qualification status must be idempotent");
  if (status) {
    for (const scanType of ["quick", "full", "deep"]) {
      assert(JSON.stringify(profileSummaryForPrompt(checked, { scanType })).includes(`[${status}]`));
    }
  }
}
for (const join of ["; ", ". ", " and "]) {
  const checked = validateProfileAgainstEvidence({certifications:["AWS certification", "Kubernetes certification"]},
    `Earned AWS certification${join}currently studying for Kubernetes certification.`);
  assert.deepEqual(checked.certifications, ["AWS certification", "Kubernetes certification [in progress]"]);
}
assert.deepEqual(validateProfileAgainstEvidence({certifications:["Unmentioned certificate"]}, "BSc Computing").certifications, []);
const conflict = validateProfileAgainstEvidence({certifications:[name]}, `Earned ${name}. ${name} expired.`);
assert.deepEqual(conflict.certifications, [`${name} [status unclear]`]);
const inventedAchievement = validateProfileAgainstEvidence({certifications:[name], education_summary:[`Earned ${name}`]}, `Currently studying for ${name}; has not passed the examination.`);
assert.deepEqual(inventedAchievement.education_summary, [`${name} [not attained]`]);
const qualifiedStatement = `Currently studying for the ${name}; has not passed the examination.`;
const preserved = validateProfileAgainstEvidence({certifications:[qualifiedStatement]}, qualifiedStatement);
assert.equal(preserved.certifications.length,1);
assert(preserved.certifications[0].includes('has not passed'));

// A matching credential name must not satisfy a mandatory credential after its
// status has survived extraction, serialization and prompt-summary construction.
for (const status of ["in progress", "not attained", "not current", "planned", "status unclear"]) {
  const context = {jobDescription:"Kubernetes certification is required.", profileEvidenceText:`Kubernetes certification. Kubernetes certification [${status}]`, profilePresent:true, scanType:"quick"};
  const raw = validateStructuredScanAnalysis(validStructuredScanAnalysis());
  const repaired = repairStructuredScanSemantics(raw, context);
  assert(repaired.hard_blockers.some(x=>/Kubernetes/i.test(x.evidence)), status);
  assert(!["strong_apply", "apply_after_tailoring"].includes(repaired.recommended_action), status);
}
console.log("PASS qualification status, mixed credentials, prompt preservation and mandatory matching");
