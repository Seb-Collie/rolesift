(function () {
  const roles = [
    role("00000000-0000-4000-8000-000000000001", "Graduate Data & Commercial Strategy Analyst", "Gartner", "apply_next", 75, 88, "2026-07-23", "Strong SQL project evidence and directly relevant stakeholder analysis."),
    role("00000000-0000-4000-8000-000000000002", "Technology Consulting Graduate — Cloud Transformation", "Deloitte", "apply_next", 90, 82, "2026-07-29", "Relevant client-facing project work and cloud platform evidence."),
    role("00000000-0000-4000-8000-000000000003", "Deals Advisory Graduate Programme with an exceptionally long role title used to verify wrapping", "KPMG UK Early Careers and Graduate Recruitment", "verify_first", 5, 76, "2026-07-22", "Commercial research experience matches the role."),
    role("00000000-0000-4000-8000-000000000004", "Graduate Customer Success Specialist", "HubSpot", "quick_apply", 30, 61, null, "Transferable customer communication evidence is credible."),
    role("00000000-0000-4000-8000-000000000005", "Senior Quantitative Research Lead", "Northstar Capital", "drop", 0, 38, null, "Some analytical skills transfer, but the seniority gap is material.")
  ];
  roles[2].source_capture_type = "manual_paste";
  roles[2].material_uncertainty = "Visa sponsorship is not confirmed";
  roles[2].most_important_blocker = "Visa sponsorship is not confirmed.";
  roles[2].verdict_changer = "Confirmation that the employer sponsors the candidate’s visa route.";
  roles[4].most_important_blocker = "The role requires eight years of directly relevant leadership experience.";
  roles[4].verdict_changer = "A substantially more junior vacancy or new senior leadership evidence.";
  const completed = [{ ...role("00000000-0000-4000-8000-000000000006", "Graduate Operations Analyst", "ExampleCloud", "apply_next", 75, 80, null, "Relevant operations evidence."), application_status: "applied" }];
  const fixtureState = new URLSearchParams(window.location.search).get("state") || "full";
  if (fixtureState === "empty") {
    roles.splice(0);
    completed.splice(0);
  } else if (fixtureState === "complete") {
    roles.splice(0);
  } else if (fixtureState === "one") {
    roles.splice(1);
    completed.splice(0);
  } else if (fixtureState === "partial") {
    roles.splice(1);
    completed.splice(0);
    Object.assign(roles[0], {
      source_scan_result_id: null,
      source_url: "",
      location: "",
      deadline: null,
      deadline_state: "unknown",
      strongest_fit_evidence: "",
      most_important_blocker: "",
      verdict_changer: "",
      analysis_confidence: "unknown",
      analysis_freshness: "unknown"
    });
  }
  let capacityMinutes = 300;

  window.RoleSiftAuth = {
    async getUser() { return { id: "00000000-0000-4000-8000-000000000099", email: "qa@rolesift.test" }; },
    async getAccessToken() { return "qa-priority-plan-token"; },
    getSession() { return { user: { id: "00000000-0000-4000-8000-000000000099", email: "qa@rolesift.test" } }; }
  };

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function (input, options = {}) {
    const url = typeof input === "string" ? input : input.url;
    if (url.startsWith("/api/priority-plan")) {
      if (fixtureState === "error") {
        return jsonResponse({ ok: false, message: "Priority Plan is temporarily unavailable. Retry in a moment." }, 503);
      }
      const method = String(options.method || "GET").toUpperCase();
      const id = new URL(url, window.location.origin).searchParams.get("id");
      const body = options.body ? JSON.parse(options.body) : {};
      if (method === "PATCH" && body.weekly_capacity_minutes) capacityMinutes = body.weekly_capacity_minutes;
      if (method === "PATCH" && id) {
        const target = roles.find((item) => item.id === id);
        if (target) Object.assign(target, body, { action_effort_minutes: body.estimated_effort_minutes || target.action_effort_minutes });
      }
      if (method === "DELETE" && id) {
        const index = roles.findIndex((item) => item.id === id);
        if (index >= 0) roles.splice(index, 1);
      }
      return jsonResponse({ ok: true, settings: { weekly_capacity_minutes: capacityMinutes }, plan: makePlan() });
    }
    if (url.startsWith("/api/scan-allowance") || url.startsWith("/api/account-status")) {
      return jsonResponse({ ok: true, plan: "plus", plan_label: "Plus", credits_remaining: 42, creditsAllowed: 60, creditsRemaining: 42 });
    }
    return nativeFetch(input, options);
  };

  function makePlan() {
    let remaining = capacityMinutes;
    const ordered = [];
    const outside = [];
    for (const item of roles.filter((entry) => entry.category !== "drop").sort((a, b) => b.ranking_weight - a.ranking_weight)) {
      if (item.action_effort_minutes <= remaining) {
        ordered.push({ ...item, allocated: true });
        remaining -= item.action_effort_minutes;
      } else outside.push({ ...item, allocated: false });
    }
    return {
      ranking_version: "rolesift_priority_v1",
      capacity_minutes: capacityMinutes,
      allocated_minutes: capacityMinutes - remaining,
      remaining_minutes: remaining,
      over_allocated_minutes: 0,
      ordered_actions: ordered,
      outside_capacity: outside,
      categories: {
        apply_next: roles.filter((item) => item.category === "apply_next"),
        quick_apply: roles.filter((item) => item.category === "quick_apply"),
        verify_first: roles.filter((item) => item.category === "verify_first"),
        drop: roles.filter((item) => item.category === "drop")
      },
      active_roles: roles,
      completed_roles: completed
    };
  }

  function role(id, jobTitle, employer, category, minutes, score, deadline, evidence) {
    const labels = { apply_next: "Apply next", quick_apply: "Quick apply", verify_first: "Verify first", drop: "Drop" };
    return {
      id,
      source_scan_result_id: id,
      job_title: jobTitle,
      employer,
      location: "London / Hybrid",
      source_url: "https://jobs.example.com/graduate-role",
      source_domain: "jobs.example.com",
      source_capture_type: "automatic_capture",
      application_status: "considering",
      eligibility_override: "unknown",
      eligibility_note: "",
      estimated_effort_minutes: Math.max(30, minutes),
      verification_effort_minutes: 5,
      action_effort_minutes: minutes,
      score,
      deadline,
      deadline_state: deadline === "2026-07-22" ? "urgent" : deadline ? "soon" : "unknown",
      category,
      category_label: labels[category],
      recommended_next_action: category === "verify_first" ? `Verify sponsorship before applying to ${employer}.` : category === "drop" ? "Do not allocate application time unless the blocker changes." : `Prepare a focused application for ${employer}.`,
      main_reason: evidence,
      comparison_reason: category === "verify_first" ? "Ranks highly because the urgent check only needs five minutes." : evidence,
      strongest_fit_evidence: evidence,
      most_important_blocker: category === "drop" ? "The seniority requirement is not met." : "No material blocker is recorded.",
      verdict_changer: "New verified eligibility or profile evidence.",
      analysis_confidence: "high",
      analysis_freshness: "fresh",
      ranking_weight: { apply_next: 320, verify_first: 310, quick_apply: 220, drop: 0 }[category]
    };
  }

  function jsonResponse(payload, status = 200) {
    return Promise.resolve(new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } }));
  }
})();
