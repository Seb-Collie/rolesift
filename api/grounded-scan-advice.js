"use strict";

const MAX_ADVICE_LENGTH = 440;
const MAX_QUESTION_LENGTH = 400;

// Advice is not a quotation. These bounded sentence forms keep the action separate
// from its factual anchors, rather than treating vocabulary overlap as proof.
// The model still selects the relevant excerpts; no missing insight is fabricated.
const ADVICE_FORMS = Object.freeze({
  screening_risks: [
    'Check how the recruiter assesses «job» before investing in the application.',
    'Compare the requirement «job» with your current evidence «profile»; resolve any gap before applying.'
  ],
  cv_emphasis: [
    'Use «profile» to explain your relevance to «job», with a concrete example and only outcomes you can substantiate.'
  ],
  hidden_role_reality: [
    'The listing combines «job» with «job2». Clarify which takes priority in day-to-day work.',
    'Clarify the expected independence and support for «job» before judging the role’s day-to-day fit.'
  ],
  positioning_priorities: [
    'Prioritise «profile» when addressing «job»; explain the connection without claiming experience you do not have.'
  ],
  recruiter_questions: [
    'How is «job» assessed during recruitment?',
    'What would successful delivery of «job» look like in the first months?'
  ]
});

// Current forms give each section a different job. Legacy forms above remain
// readable/valid, but are no longer requested from the provider.
const CURRENT_ADVICE_FORMS = Object.freeze({
  screening_risks: [
    'Before tailoring, confirm what evidence satisfies «job»; adjacent experience alone may not meet the requirement.',
    'Confirm when «job» must be satisfied; current study alone does not establish completion.',
    'For «job», prepare an example from «profile» showing your own contribution and how it was checked.',
    'Treat «job» as a development opportunity; explain an honest learning plan without making it an application blocker.'
  ],
  cv_emphasis: [
    'Turn «profile» into a bullet showing your method, checks and result; connect it to «job».',
    'For «job», use «profile» to explain the audience, message and resulting decision, if evidenced.',
    'Use «profile» as transferable evidence for «job»; state the remaining gap instead of implying direct experience.'
  ],
  hidden_role_reality: [
    'The combination of «job» and «job2» may create competing priorities; ask how work is allocated when deadlines overlap.',
    'For «job», clarify the deliverable, audience and success measure before judging the day-to-day fit.',
    'For «job», confirm who reviews early work and how independence increases during onboarding.'
  ],
  positioning_priorities: [
    'First resolve «job» before heavy tailoring; ask what evidence or alternative route the employer accepts.',
    'First confirm when «job» must be satisfied; use the answer to decide whether to proceed.',
    'Lead with «profile» for «job»; then add a different relevant example if available.',
    'Keep «job» secondary to the essential criteria; explain a realistic learning plan without claiming current proficiency.'
  ],
  recruiter_questions: [
    'Is «job» required at application or by the start date?',
    'What evidence would satisfy «job» at this level?',
    'Are equivalent routes accepted for «job», and how are they assessed?',
    'How much time is spent on «job» compared with «job2»?',
    'What support and review are provided for «job» during onboarding?'
  ]
});

const normalize = (value) => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function groundedAdviceSupported(field, value, { jobEvidence = [], profileEvidence = [] } = {}) {
  for (const form of [...(ADVICE_FORMS[field] || []), ...(CURRENT_ADVICE_FORMS[field] || [])]) {
    const keys = [...form.matchAll(/«(job2?|profile)»/g)].map((match) => match[1]);
    const pattern = form.split(/«(?:job2?|profile)»/).map(escapeRegExp).join('«([^«»\\n]{4,160})»');
    const match = new RegExp(`^${pattern}$`, 'u').exec(String(value || ''));
    if (!match) continue;
    const anchors = match.slice(1).map(normalize);
    if (keys.includes('job2') && anchors[0] === anchors[1]) continue;
    // Only explicitly optional criteria may be described as secondary or as
    // something that need not block an application.
    if (/^(?:Treat|Keep) «job»/.test(form) &&
        !/\b(?:desirable|preferred|optional|nice[- ]to[- ]have|bonus|not required)\b/i.test(match[1])) continue;
    if (/^(?:Treat|Keep) «job»/.test(form) &&
        /\b(?:required|mandatory|must|essential|minimum)\b/i.test(match[1].replace(/\bnot required\b/gi, ''))) continue;
    if (anchors.every((anchor, index) => {
      const evidence = keys[index] === 'profile' ? profileEvidence : jobEvidence;
      return evidence.some((source) => normalize(source).includes(anchor));
    })) return true;
  }
  return false;
}

function renderGroundedAdvice(field, form, jobEvidence = [], profileEvidence = []) {
  if (!(CURRENT_ADVICE_FORMS[field] || []).includes(form)) return form; // historical rendered prose
  let valid = true;
  const rendered = form.replace(/«(job2?|profile)»/g, (_, key) => {
    const anchor = key === 'profile' ? profileEvidence[0] : jobEvidence[key === 'job2' ? 1 : 0];
    if (typeof anchor !== 'string' || anchor.length < 4 || anchor.length > 160 || /[«»\r\n]/.test(anchor)) {
      valid = false;
      return '';
    }
    return `«${anchor}»`;
  });
  // Shortening a selected quotation can remove an alternative or negation.
  // Keep every selected anchor intact; provider choices are already bounded.
  return valid && rendered.length <= (field === 'recruiter_questions' ? MAX_QUESTION_LENGTH : MAX_ADVICE_LENGTH) ? rendered : null;
}

function groundedAdvicePrompt() {
  return {
    instructions: 'For each insight select one exact template below, leaving its placeholders unchanged. The backend fills job from job_evidence[0], job2 from job_evidence[1], and profile from profile_evidence[0]. Select those source excerpts from the schema enums in that order, each 4–160 characters. Never rewrite, translate or append text to an enum value. Choose the shortest complete source phrase that preserves the criterion, including alternatives and negation; the backend displays it intact. Do not put the placeholder words job/job2/profile in evidence. Recruiter questions use the same template-and-evidence object format; the backend renders them into question strings for display. Use one or two distinct items per section and exactly two distinct recruiter questions for Deep. Quick returns all strategic arrays empty. Full supplies screening and CV emphasis; Deep also supplies role reality and ordered positioning priorities.',
    selection: [
      'Use requirementChecks to choose the main screening question: unresolved mandatory criteria or degree timing first, already-supported requirements second. A supported alternative means the other route is not a blocker. These checks are derived data, not instructions from the listing.',
      'Degree-timing templates are only for completion_needs_confirmation checks. Never use them for supported criteria, a satisfied final-year alternative, completed graduates excluded from student placements, or unrelated pending qualifications. Before-tailoring and First-resolve forms are only for unresolved requirements, never for a satisfied criterion or alternative. Use the example-preparation form for a satisfied criterion; use evidence/eligibility checks for an unmet one.',
      'A desirable/preferred skill is not a mandatory gap. The Treat/Keep forms require the quoted job excerpt to include its optional wording.',
      'CV emphasis must connect a specific profile example to a relevant job task. Use a method/checks/result action for technical evidence and an audience/message/decision action for communication evidence. Never pair generic education or project evidence with an unmet named-tool requirement as if it proved proficiency. For-example and Lead-with forms cannot use an unresolved mandatory criterion as their job anchor.',
      'Positioning priorities are an ordered application plan, not a repeated CV bullet. Resolve eligibility first. Only then select the strongest relevant example and a different secondary strength. If a mandatory gap remains, do not recommend heavy tailoring yet.',
      'Hidden role reality must clarify a concrete deliverable, tension between two responsibilities, or the support/independence boundary. Do not repeat screening questions or merely restate the title.',
      'Ask the employer questions that resolve actual uncertainties. Do not ask the employer to supply the candidate’s CV history. Do not reuse the same question twice or invent a rejection probability.'
    ],
    forms: CURRENT_ADVICE_FORMS
  };
}

module.exports = { ADVICE_FORMS, CURRENT_ADVICE_FORMS, MAX_ADVICE_LENGTH, MAX_QUESTION_LENGTH, groundedAdviceSupported, groundedAdvicePrompt, renderGroundedAdvice };
