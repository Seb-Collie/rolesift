(function initApplicationPlaybookShared(root, factory) {
  const config = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = config;
  } else {
    root.RoleSiftPlaybookConfig = config;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApplicationPlaybookShared() {
  const PLAYBOOK_CONTEXT_TYPES = ["scan", "application"];

  const PLAYBOOK_STEP_STATUSES = ["not_started", "in_progress", "done", "optional"];

  const APPLICATION_PLAYBOOK_STEPS = [
    {
      key: "understand_role",
      title: "Understand The Role",
      shortTitle: "Understand",
      purpose: "Work out what the employer is really looking for before you spend time applying.",
      included: [
        "Plain-English role summary",
        "Top requirements to check",
        "Why the saved scan gave this verdict"
      ],
      paidActions: []
    },
    {
      key: "tailor_cv",
      title: "Tailor Your CV",
      shortTitle: "CV",
      purpose: "Choose the honest evidence your CV should make easiest to spot.",
      included: [
        "5 CV focus points",
        "3 things to avoid",
        "Basic tailoring checklist"
      ],
      paidActions: ["cv_detailed_guide", "cv_bullet_suggestions"]
    },
    {
      key: "cover_letter_answers",
      title: "Cover Letter / Answers",
      shortTitle: "Answers",
      purpose: "Decide what your written answers should prove without inventing experience.",
      included: [
        "Cover letter themes",
        "Role motivation points",
        "Simple answer outline"
      ],
      paidActions: ["cover_letter_outline", "cover_letter_draft"]
    },
    {
      key: "apply",
      title: "Apply",
      shortTitle: "Apply",
      purpose: "Move from analysis to a clean, trackable application.",
      included: [
        "Readiness checklist",
        "Job link and deadline checks",
        "Application tracker actions"
      ],
      paidActions: []
    },
    {
      key: "optional_outreach",
      title: "Optional Outreach",
      shortTitle: "Outreach",
      purpose: "Decide whether contacting someone is useful, relevant, and respectful.",
      included: [
        "When outreach is useful",
        "Who to contact",
        "Short etiquette checklist"
      ],
      paidActions: ["outreach_message"]
    },
    {
      key: "follow_up",
      title: "Follow-Up",
      shortTitle: "Follow-up",
      purpose: "Know when to follow up after applying and what to record.",
      included: [
        "Suggested timing",
        "Follow-up checklist",
        "Next-step note"
      ],
      paidActions: ["follow_up_message"]
    },
    {
      key: "interview_prep",
      title: "Interview Prep",
      shortTitle: "Interview",
      purpose: "Prepare for likely themes once the role is moving forward.",
      included: [
        "Likely interview themes",
        "Simple prep checklist",
        "STAR evidence planning"
      ],
      paidActions: ["interview_prep_pack"]
    }
  ];

  const APPLICATION_PLAYBOOK_CREDIT_COSTS = {
    cv_detailed_guide: 5,
    cv_bullet_suggestions: 8,
    cover_letter_outline: 3,
    cover_letter_draft: 8,
    outreach_message: 3,
    follow_up_message: 3,
    interview_prep_pack: 5
  };

  const APPLICATION_PLAYBOOK_ACTION_LABELS = {
    cv_detailed_guide: "Detailed CV Guide",
    cv_bullet_suggestions: "CV Bullet Suggestions",
    cover_letter_outline: "Cover Letter Outline",
    cover_letter_draft: "Full Cover Letter Draft",
    outreach_message: "Outreach Message Draft",
    follow_up_message: "Follow-Up Message Draft",
    interview_prep_pack: "Interview Prep Pack"
  };

  return {
    PLAYBOOK_CONTEXT_TYPES,
    PLAYBOOK_STEP_STATUSES,
    APPLICATION_PLAYBOOK_STEPS,
    APPLICATION_PLAYBOOK_CREDIT_COSTS,
    APPLICATION_PLAYBOOK_ACTION_LABELS
  };
});
