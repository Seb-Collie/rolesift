const PRIORITY_RANKING_VERSION = "rolesift_priority_v1";

const CATEGORY = Object.freeze({
  APPLY_NEXT: "apply_next",
  QUICK_APPLY: "quick_apply",
  VERIFY_FIRST: "verify_first",
  DROP: "drop"
});

const CATEGORY_LABELS = Object.freeze({
  [CATEGORY.APPLY_NEXT]: "Apply next",
  [CATEGORY.QUICK_APPLY]: "Quick apply",
  [CATEGORY.VERIFY_FIRST]: "Verify first",
  [CATEGORY.DROP]: "Drop"
});

const ACTIVE_STATUS = "considering";
const COMPLETED_STATUSES = new Set(["applied", "skipped", "withdrawn", "interview", "rejected", "offer"]);
const ELIGIBILITY_PATTERN = /\b(eligib|right to work|work authori[sz]ation|visa|sponsor|citizen|residen|degree|qualification|licen[cs]e|security clearance|clearance|driving licen[cs]e|mandatory|required|essential|prerequisite)\b/i;
const MATERIAL_UNCERTAINTY_PATTERN = /\b(eligib|right to work|work authori[sz]ation|visa|sponsor|citizen|residen|degree|qualification|licen[cs]e|security clearance|salary|location|remote|deadline|closing date|start date|mandatory|required|essential|unknown|unclear|not visible|not specified|not confirmed)\b/i;
const UNCERTAIN_PATTERN = /\b(uncertain|unclear|unknown|not visible|not evidenced|not specified|not confirmed|appears|may|might)\b/i;

function buildPriorityPlan(rows = [], options = {}) {
  const now = validDate(options.now) || new Date();
  const capacityMinutes = clampInteger(options.capacityMinutes, 30, 2400, 300);
  const ranked = (Array.isArray(rows) ? rows : [])
    .map((row) => rankPriorityRole(row, { now }))
    .sort(comparePriorityRoles);
  addComparisonReasons(ranked);

  const active = ranked.filter((role) => role.application_status === ACTIVE_STATUS);
  const completed = ranked.filter((role) => role.application_status !== ACTIVE_STATUS);
  const allocation = allocatePriorityActions(active, capacityMinutes);
  const categories = Object.fromEntries(Object.values(CATEGORY).map((category) => [category, []]));
  for (const role of active) categories[role.category].push(role);

  return {
    ranking_version: PRIORITY_RANKING_VERSION,
    capacity_minutes: capacityMinutes,
    allocated_minutes: allocation.allocatedMinutes,
    remaining_minutes: allocation.remainingMinutes,
    over_allocated_minutes: allocation.overAllocatedMinutes,
    ordered_actions: allocation.orderedActions,
    outside_capacity: allocation.outsideCapacity,
    categories,
    active_roles: active,
    completed_roles: completed
  };
}

function rankPriorityRole(input = {}, options = {}) {
  const role = normalizePriorityInput(input, options);
  const reasonCodes = [];
  let category = CATEGORY.DROP;

  if (role.application_status !== ACTIVE_STATUS) {
    reasonCodes.push("status_not_active");
  } else if (role.deadline_state === "expired") {
    reasonCodes.push("deadline_passed");
  } else if (role.eligibility_override === "ineligible") {
    reasonCodes.push("user_confirmed_ineligible");
  } else if (role.confirmed_hard_blockers.length) {
    reasonCodes.push("confirmed_hard_eligibility_failure");
  } else if (role.material_uncertainties.length || role.analysis_freshness === "stale" || role.analysis_confidence === "low") {
    category = CATEGORY.VERIFY_FIRST;
    if (role.eligibility_override === "eligible") reasonCodes.push("user_confirmed_eligible");
    if (role.material_uncertainties.length) reasonCodes.push("material_eligibility_uncertainty");
    if (role.analysis_freshness === "stale") reasonCodes.push("analysis_stale");
    if (role.analysis_confidence === "low") reasonCodes.push("analysis_low_confidence");
  } else if (role.analysis_partial && role.score === null && !role.recommended_action) {
    category = CATEGORY.VERIFY_FIRST;
    reasonCodes.push("historical_analysis_partial");
  } else if (isStrongOpportunity(role)) {
    category = CATEGORY.APPLY_NEXT;
    reasonCodes.push("strong_supported_opportunity");
  } else if (isCredibleQuickOpportunity(role)) {
    category = CATEGORY.QUICK_APPLY;
    reasonCodes.push("credible_lower_effort_opportunity");
  } else {
    reasonCodes.push(role.score !== null && role.score < 50 ? "comparative_value_low" : "application_effort_not_justified");
  }

  if (role.eligibility_override === "eligible" && !reasonCodes.includes("user_confirmed_eligible")) {
    reasonCodes.unshift("user_confirmed_eligible");
  }
  if (role.deadline_state === "urgent") reasonCodes.push("deadline_urgent");
  if (role.source_capture_type === "manual_paste") reasonCodes.push("manual_capture_equal_weight");

  const effortMinutes = actionEffortMinutes(role, category);
  const rankingWeight = priorityWeight(role, category, effortMinutes);
  return {
    ...role,
    category,
    category_label: CATEGORY_LABELS[category],
    recommended_next_action: recommendedNextAction(role, category),
    action_effort_minutes: effortMinutes,
    reason_codes: unique(reasonCodes),
    main_reason: mainReason(role, category),
    verdict_changer: verdictChanger(role, category),
    ranking_weight: rankingWeight,
    comparison_reason: ""
  };
}

function normalizePriorityInput(input = {}, options = {}) {
  const scan = input.scan && typeof input.scan === "object" ? input.scan : {};
  const result = scan.result_json && typeof scan.result_json === "object" ? scan.result_json : {};
  const structured = result.structuredEvidence && typeof result.structuredEvidence === "object"
    ? result.structuredEvidence
    : result.structured_evidence && typeof result.structured_evidence === "object"
      ? result.structured_evidence
      : {};
  const hardBlockers = riskItems(firstArray(scan.hard_blockers, result.hardBlockers, result.hard_blockers, structured.hard_blockers));
  const softRisks = riskItems(firstArray(scan.soft_risks, result.softRisks, result.soft_risks, structured.soft_risks));
  const uncertaintyFlags = textItems(firstArray(scan.uncertainty_flags, result.uncertaintyFlags, result.uncertainty_flags, structured.uncertainty_flags));
  const override = normalizeEligibility(input.eligibility_override);
  const effectiveHardBlockers = override === "eligible"
    ? hardBlockers.filter((item) => !ELIGIBILITY_PATTERN.test(riskText(item)))
    : hardBlockers;
  const confirmedHardBlockers = effectiveHardBlockers.filter((item) => {
    const severity = normalizeRiskLevel(item.severity);
    return (severity === "high" || severity === "medium") && !UNCERTAIN_PATTERN.test(riskText(item));
  });
  const uncertainHardBlockers = effectiveHardBlockers.filter((item) => UNCERTAIN_PATTERN.test(riskText(item)));
  const materialUncertainties = override === "eligible"
    ? uncertaintyFlags.filter((item) => !ELIGIBILITY_PATTERN.test(item) && MATERIAL_UNCERTAINTY_PATTERN.test(item))
    : unique([
      ...uncertainHardBlockers.map((item) => riskText(item)),
      ...uncertaintyFlags.filter((item) => MATERIAL_UNCERTAINTY_PATTERN.test(item))
    ]);
  const score = nullableScore(input.score ?? scan.overall_score ?? result.overallScore ?? result.scores?.overall ?? result.scores?.cvFit);
  const recommendedAction = cleanToken(input.recommended_action || scan.recommended_action || result.recommendedAction || structured.recommended_action, 80);
  const now = validDate(options.now) || new Date();
  const deadline = cleanDate(input.deadline);
  const createdAt = validDate(scan.created_at || input.analysis_created_at);
  const ageDays = createdAt ? Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 86_400_000)) : null;
  const confidence = normalizeConfidence(input.analysis_confidence || result.confidenceLevel || result.confidence);
  const matchedSkills = textItems(firstArray(scan.matched_skills, result.matchedSkills, result.matched_skills, structured.matched_skills));
  const evidenceItems = textItems(firstArray(
    result.profileEvidence,
    result.topReasons,
    structured.skills_match_evidence?.profile_evidence,
    structured.experience_match_evidence?.profile_evidence
  ));
  const roi = firstObject(scan.application_roi, result.applicationROI, result.applicationRoi, structured.application_roi);
  const estimatedEffort = clampInteger(
    input.estimated_effort_minutes,
    5,
    480,
    estimateEffortMinutes(roi.recommended_time_investment || roi.recommendedTimeInvestment || roi.estimatedEffort, recommendedAction)
  );
  const metadata = firstObject(result.jobMetadata, result.job_metadata);
  const status = normalizeStatus(input.application_status);
  const sourceMode = cleanToken(input.source_mode || scan.source_mode || result.sourceMode, 80);

  return {
    id: cleanText(input.id, 80),
    source_scan_result_id: cleanText(input.source_scan_result_id || scan.id, 80),
    application_id: cleanText(input.application_id, 80),
    job_title: cleanText(input.job_title || scan.job_title || metadata.title, 240) || "Untitled role",
    employer: cleanText(input.employer || input.company || scan.company || metadata.company, 180) || "Unknown employer",
    location: cleanText(input.location || metadata.location || result.location, 180),
    source_url: safeHttpUrl(input.source_url || scan.source_url || scan.job_url),
    source_domain: cleanText(input.source_domain || scan.source_domain, 180),
    source_capture_type: /manual|paste/.test(sourceMode.toLowerCase()) ? "manual_paste" : "automatic_capture",
    source_mode: sourceMode,
    deadline,
    deadline_state: deadlineState(deadline, now),
    days_until_deadline: daysUntil(deadline, now),
    application_status: status,
    status_updated_at: input.status_updated_at || input.updated_at || null,
    eligibility_override: override,
    eligibility_note: cleanText(input.eligibility_note, 500),
    score,
    recommended_action: recommendedAction,
    estimated_effort_minutes: estimatedEffort,
    verification_effort_minutes: clampInteger(input.verification_effort_minutes, 1, 60, 5),
    hard_blockers: hardBlockers,
    soft_risks: softRisks,
    uncertainty_flags: uncertaintyFlags,
    confirmed_hard_blockers: confirmedHardBlockers,
    material_uncertainties: materialUncertainties,
    strongest_fit_evidence: cleanText(input.strongest_fit_evidence, 500) || evidenceItems[0] || matchedSkills[0] || "No strong evidence is recorded yet.",
    most_important_blocker: cleanText(input.most_important_blocker, 500) || riskText(effectiveHardBlockers[0]) || riskText(softRisks[0]) || materialUncertainties[0] || "No material blocker is recorded.",
    analysis_confidence: confidence,
    analysis_freshness: ageDays === null ? "unknown" : ageDays > 90 ? "stale" : ageDays > 30 ? "aging" : "fresh",
    analysis_age_days: ageDays,
    analysis_created_at: createdAt ? createdAt.toISOString() : null,
    analysis_partial: Boolean(input.analysis_partial || !scan.id || !Object.keys(scan).length),
    ranking_version: PRIORITY_RANKING_VERSION
  };
}

function allocatePriorityActions(activeRoles = [], capacityMinutes = 300) {
  let remaining = Math.max(0, Number(capacityMinutes) || 0);
  let allocated = 0;
  const orderedActions = [];
  const outsideCapacity = [];
  for (const role of activeRoles) {
    if (role.category === CATEGORY.DROP) continue;
    const minutes = Math.max(1, Number(role.action_effort_minutes) || 1);
    const action = { ...role, allocated: false };
    if (minutes <= remaining) {
      action.allocated = true;
      orderedActions.push(action);
      allocated += minutes;
      remaining -= minutes;
    } else {
      outsideCapacity.push(action);
    }
  }
  return {
    allocatedMinutes: allocated,
    remainingMinutes: remaining,
    overAllocatedMinutes: Math.max(0, allocated - capacityMinutes),
    orderedActions,
    outsideCapacity
  };
}

function comparePriorityRoles(a, b) {
  return b.ranking_weight - a.ranking_weight ||
    deadlineSortValue(a) - deadlineSortValue(b) ||
    (b.score ?? -1) - (a.score ?? -1) ||
    a.action_effort_minutes - b.action_effort_minutes ||
    a.job_title.localeCompare(b.job_title);
}

function addComparisonReasons(roles) {
  for (let index = 0; index < roles.length; index += 1) {
    const role = roles[index];
    const next = roles[index + 1];
    if (!next || role.application_status !== ACTIVE_STATUS) {
      role.comparison_reason = role.main_reason;
      continue;
    }
    if (role.deadline_state === "urgent" && next.deadline_state !== "urgent") {
      role.comparison_reason = `Ranks above ${next.employer} because its deadline is sooner.`;
    } else if (role.category !== next.category) {
      role.comparison_reason = `Ranks above ${next.employer} because it is a ${role.category_label.toLowerCase()} action.`;
    } else if ((role.score ?? -1) > (next.score ?? -1)) {
      role.comparison_reason = `Ranks above ${next.employer} because the saved evidence is stronger.`;
    } else {
      role.comparison_reason = `Ranks above ${next.employer} because it needs less time for a comparable decision.`;
    }
  }
}

function isStrongOpportunity(role) {
  if (["strong_apply", "apply_after_tailoring"].includes(role.recommended_action) && (role.score === null || role.score >= 62)) return true;
  return role.score !== null && role.score >= 70;
}

function isCredibleQuickOpportunity(role) {
  if (role.recommended_action === "skip") return false;
  if (["only_apply_if_time", "save_for_later"].includes(role.recommended_action)) return true;
  return role.score !== null && role.score >= 50 && role.estimated_effort_minutes <= 45;
}

function priorityWeight(role, category, effortMinutes) {
  const categoryWeight = {
    [CATEGORY.APPLY_NEXT]: 300,
    [CATEGORY.VERIFY_FIRST]: 250,
    [CATEGORY.QUICK_APPLY]: 200,
    [CATEGORY.DROP]: 0
  }[category] || 0;
  const urgency = role.deadline_state === "urgent" ? 90 : role.deadline_state === "soon" ? 35 : 0;
  const score = role.score === null ? 0 : Math.round(role.score / 5);
  const efficiency = category === CATEGORY.VERIFY_FIRST ? Math.max(0, 15 - effortMinutes) : Math.max(0, 10 - Math.round(effortMinutes / 15));
  return role.application_status === ACTIVE_STATUS ? categoryWeight + urgency + score + efficiency : -100;
}

function actionEffortMinutes(role, category) {
  if (category === CATEGORY.VERIFY_FIRST) return role.verification_effort_minutes;
  if (category === CATEGORY.DROP) return 0;
  return role.estimated_effort_minutes;
}

function recommendedNextAction(role, category) {
  if (category === CATEGORY.APPLY_NEXT) return `Prepare a tailored application for ${role.employer}.`;
  if (category === CATEGORY.QUICK_APPLY) return `Submit a focused quick application to ${role.employer}.`;
  if (category === CATEGORY.VERIFY_FIRST) return role.material_uncertainties[0]
    ? `Verify: ${sentenceFragment(role.material_uncertainties[0])}`
    : `Refresh the evidence before spending application time.`;
  if (role.application_status !== ACTIVE_STATUS) return `No current-week action; status is ${statusLabel(role.application_status)}.`;
  return `Do not allocate application time unless the key blocker changes.`;
}

function mainReason(role, category) {
  if (role.application_status !== ACTIVE_STATUS) return `This role is ${statusLabel(role.application_status)} and does not use current weekly capacity.`;
  if (role.deadline_state === "expired") return "The recorded deadline has passed.";
  if (role.eligibility_override === "ineligible") return role.eligibility_note || "You confirmed that an essential eligibility requirement is not met.";
  if (role.confirmed_hard_blockers.length) return riskText(role.confirmed_hard_blockers[0]);
  if (category === CATEGORY.VERIFY_FIRST) return role.material_uncertainties[0] || (role.analysis_freshness === "stale" ? "The saved analysis is stale." : "The saved evidence is not confident enough yet.");
  if (category === CATEGORY.APPLY_NEXT) return role.strongest_fit_evidence;
  if (category === CATEGORY.QUICK_APPLY) return `${role.strongest_fit_evidence} The lower effort keeps it credible within limited time.`;
  return role.most_important_blocker || "Other saved roles offer better evidence for the time required.";
}

function verdictChanger(role, category) {
  if (category === CATEGORY.VERIFY_FIRST) return role.material_uncertainties[0] || "A fresh analysis with complete eligibility evidence.";
  if (category === CATEGORY.DROP) return role.eligibility_note || role.most_important_blocker || "New evidence that removes the current blocker.";
  if (category === CATEGORY.QUICK_APPLY) return "Stronger profile evidence or a nearer deadline could move this to Apply next.";
  return "A new hard eligibility failure or material blocker would lower this recommendation.";
}

function estimateEffortMinutes(value, recommendedAction = "") {
  const text = cleanText(value, 160).toLowerCase();
  const numbers = [...text.matchAll(/\b(\d{1,3})\b/g)].map((match) => Number(match[1])).filter((number) => number >= 5 && number <= 480);
  if (numbers.length) return Math.max(...numbers);
  if (/\b(high|substantial|deep|extensive)\b/.test(text)) return 120;
  if (/\b(low|light|quick|minimal)\b/.test(text)) return 30;
  if (/\b(medium|moderate)\b/.test(text)) return 75;
  if (recommendedAction === "only_apply_if_time") return 30;
  if (recommendedAction === "strong_apply") return 90;
  return 60;
}

function deadlineState(deadline, now) {
  const days = daysUntil(deadline, now);
  if (days === null) return "unknown";
  if (days < 0) return "expired";
  if (days <= 2) return "urgent";
  if (days <= 7) return "soon";
  return "future";
}

function daysUntil(deadline, now) {
  if (!deadline) return null;
  const target = validDate(`${deadline}T23:59:59.999Z`);
  if (!target) return null;
  return Math.floor((target.getTime() - now.getTime()) / 86_400_000);
}

function deadlineSortValue(role) {
  if (role.days_until_deadline === null) return Number.MAX_SAFE_INTEGER;
  return role.days_until_deadline;
}

function firstArray(...values) {
  return values.find((value) => Array.isArray(value)) || [];
}

function firstObject(...values) {
  return values.find((value) => value && typeof value === "object" && !Array.isArray(value)) || {};
}

function riskItems(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).map((item) => {
    if (typeof item === "string") return { label: cleanText(item, 220), evidence: "", severity: "unknown" };
    return {
      label: cleanText(item?.label || item?.title || item?.name, 220),
      evidence: cleanText(item?.evidence || item?.detail || item?.reason, 400),
      severity: normalizeRiskLevel(item?.severity || item?.level)
    };
  }).filter((item) => item.label || item.evidence);
}

function riskText(item) {
  if (!item) return "";
  if (typeof item === "string") return cleanText(item, 500);
  return cleanText([item.label || item.title, item.evidence || item.detail].filter(Boolean).join(": "), 500);
}

function textItems(value) {
  if (!Array.isArray(value)) return [];
  return unique(value.map((item) => typeof item === "string" ? cleanText(item, 500) : riskText(item)).filter(Boolean)).slice(0, 30);
}

function normalizeEligibility(value) {
  const token = cleanToken(value, 40);
  return ["eligible", "ineligible", "unknown"].includes(token) ? token : "unknown";
}

function normalizeStatus(value) {
  const token = cleanToken(value, 40);
  if (token === "interview_1" || token === "interview_2" || token === "interview_3" || token === "interview_4") return "interview";
  if (token === "successful") return "offer";
  if (token === "active") return ACTIVE_STATUS;
  return token === ACTIVE_STATUS || COMPLETED_STATUSES.has(token) ? token : ACTIVE_STATUS;
}

function statusLabel(value) {
  return {
    considering: "still being considered",
    applied: "already applied",
    skipped: "skipped",
    withdrawn: "withdrawn",
    interview: "at interview",
    rejected: "rejected",
    offer: "at offer"
  }[value] || "not active";
}

function normalizeRiskLevel(value) {
  const token = cleanToken(value, 20);
  return ["low", "medium", "high"].includes(token) ? token : "unknown";
}

function normalizeConfidence(value) {
  const token = cleanToken(value, 30);
  if (/high|strong/.test(token)) return "high";
  if (/low|weak/.test(token)) return "low";
  return "medium";
}

function nullableScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : null;
}

function clampInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.round(number)));
}

function cleanDate(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !validDate(`${text}T00:00:00Z`)) return null;
  return text;
}

function validDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function safeHttpUrl(value) {
  const text = cleanText(value, 2000);
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function cleanToken(value, limit = 80) {
  return cleanText(value, limit).toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
}

function cleanText(value, limit = 500) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.slice(0, Math.max(0, limit));
}

function sentenceFragment(value) {
  const text = cleanText(value, 240);
  return text ? text.replace(/[.!?]+$/, "") : "the missing fact";
}

function unique(values) {
  return [...new Set((values || []).filter(Boolean))];
}

module.exports = {
  ACTIVE_STATUS,
  CATEGORY,
  CATEGORY_LABELS,
  PRIORITY_RANKING_VERSION,
  allocatePriorityActions,
  buildPriorityPlan,
  estimateEffortMinutes,
  normalizePriorityInput,
  rankPriorityRole
};
