const SCORING_RULESET_VERSION = "rolesift_scoring_rules_v1";

const DEFAULT_SCORE_WEIGHTS = Object.freeze({
  education: 15,
  experience: 20,
  skills: 20,
  seniority: 15,
  risk: 15,
  application_roi: 15
});

const ROLE_CATEGORY_WEIGHT_PROFILES = Object.freeze({
  technical: Object.freeze({
    education: 10,
    experience: 20,
    skills: 25,
    seniority: 15,
    risk: 15,
    application_roi: 15
  }),
  commercial: Object.freeze({
    education: 10,
    experience: 25,
    skills: 20,
    seniority: 15,
    risk: 15,
    application_roi: 15
  }),
  credentialed: Object.freeze({
    education: 20,
    experience: 20,
    skills: 20,
    seniority: 15,
    risk: 15,
    application_roi: 10
  })
});

const MATCH_STATUS_SCORE = Object.freeze({
  strong: 90,
  partial: 68,
  weak: 42,
  not_visible: 50,
  unknown: 50
});

const RISK_LEVEL_SCORE = Object.freeze({
  low: 88,
  medium: 62,
  high: 28,
  unknown: 55
});

const ROI_LEVEL_SCORE = Object.freeze({
  high: 86,
  medium: 66,
  low: 34,
  unclear: 50
});

function scoreStructuredScanEvidence(evidence = {}) {
  const structured = normalizeStructuredEvidence(evidence);
  const weightProfile = scoreWeightsForRole(structured.role_category, structured.sector);
  const missingSkillSignals = classifyMissingSkills(structured.missing_skills);
  const transferableOffset = Math.min(8, structured.transferable_skills.length * 3);

  const education_score = scoreMatchEvidence(structured.education_match_evidence, {
    unknownFloor: 48,
    strongMatchedSignals: structured.matched_skills.length
  });
  const skills_score = scoreSkills(structured, missingSkillSignals);
  const experience_score = scoreExperience(structured, transferableOffset);
  const seniority_score = scoreSeniority(structured);
  const risk_score = scoreRisk(structured);
  const application_roi_score = scoreApplicationRoi(structured);

  const weightedScore = weightedAverage({
    education: education_score,
    experience: experience_score,
    skills: skills_score,
    seniority: seniority_score,
    risk: risk_score,
    application_roi: application_roi_score
  }, weightProfile.weights);
  const cap = scoreCapForEvidence(structured);
  const overall_score = clampScore(Math.min(weightedScore, cap.value));

  return {
    overall_score,
    education_score,
    skills_score,
    experience_score,
    seniority_score,
    risk_score,
    application_roi_score,
    score_explanation_inputs: {
      ruleset_version: SCORING_RULESET_VERSION,
      score_direction: "higher_is_better",
      risk_score_direction: "higher_is_lower_risk",
      role_category_group: weightProfile.group,
      weights: weightProfile.weights,
      component_scores: {
        education_score,
        skills_score,
        experience_score,
        seniority_score,
        risk_score,
        application_roi_score
      },
      evidence_counts: {
        matched_skills: structured.matched_skills.length,
        missing_skills: structured.missing_skills.length,
        transferable_skills: structured.transferable_skills.length,
        hard_blockers: structured.hard_blockers.length,
        soft_risks: structured.soft_risks.length,
        uncertainty_flags: structured.uncertainty_flags.length
      },
      missing_skill_signals: missingSkillSignals,
      transferable_offset: transferableOffset,
      hard_blocker_cap: cap,
      seniority_risk_level: structured.seniority_risk.level,
      competition_risk_level: structured.competition_risk.level,
      application_roi_level: structured.application_roi.level,
      recommended_action: structured.recommended_action
    }
  };
}

function normalizeStructuredEvidence(evidence) {
  const source = evidence && typeof evidence === "object" && !Array.isArray(evidence) ? evidence : {};
  return {
    role_category: cleanText(source.role_category, 120),
    sector: cleanText(source.sector, 120),
    seniority_level: cleanText(source.seniority_level, 40) || "unknown",
    matched_skills: textArray(source.matched_skills),
    missing_skills: textArray(source.missing_skills),
    transferable_skills: textArray(source.transferable_skills),
    hard_blockers: riskArray(source.hard_blockers),
    soft_risks: riskArray(source.soft_risks),
    education_match_evidence: matchEvidence(source.education_match_evidence),
    experience_match_evidence: matchEvidence(source.experience_match_evidence),
    skills_match_evidence: matchEvidence(source.skills_match_evidence),
    seniority_risk: riskSummary(source.seniority_risk),
    competition_risk: riskSummary(source.competition_risk),
    application_roi: applicationRoi(source.application_roi),
    recommended_action: cleanText(source.recommended_action, 80),
    uncertainty_flags: textArray(source.uncertainty_flags)
  };
}

function scoreWeightsForRole(roleCategory, sector) {
  const text = `${roleCategory || ""} ${sector || ""}`.toLowerCase();
  if (/\b(software|developer|engineer|engineering|data|analytics|analyst|technical|machine learning|security|it)\b/.test(text)) {
    return { group: "technical", weights: ROLE_CATEGORY_WEIGHT_PROFILES.technical };
  }
  if (/\b(sales|marketing|commercial|customer|account|business development|operations|retail|partnership)\b/.test(text)) {
    return { group: "commercial", weights: ROLE_CATEGORY_WEIGHT_PROFILES.commercial };
  }
  if (/\b(finance|accounting|consulting|legal|law|medical|healthcare|regulated)\b/.test(text)) {
    return { group: "credentialed", weights: ROLE_CATEGORY_WEIGHT_PROFILES.credentialed };
  }
  return { group: "default", weights: DEFAULT_SCORE_WEIGHTS };
}

function scoreMatchEvidence(evidence, options = {}) {
  const status = normalizeMatchStatus(evidence.status);
  let score = MATCH_STATUS_SCORE[status] ?? MATCH_STATUS_SCORE.unknown;
  if (status === "not_visible" || status === "unknown") {
    score = Math.max(Number(options.unknownFloor) || 0, score);
  }
  if (status === "strong" && Number(options.strongMatchedSignals || 0) >= 4) {
    score += 3;
  }
  return clampScore(score);
}

function scoreSkills(structured, missingSkillSignals) {
  const matchedCount = structured.matched_skills.length;
  const missingCount = structured.missing_skills.length;
  const transferableCount = structured.transferable_skills.length;
  const evidenceScore = scoreMatchEvidence(structured.skills_match_evidence, {
    unknownFloor: 45,
    strongMatchedSignals: matchedCount
  });
  const directSkillScore = 58
    + Math.min(26, matchedCount * 5)
    + Math.min(8, transferableCount * 2)
    - (missingSkillSignals.required * 12)
    - (missingSkillSignals.standard * 6)
    - (missingSkillSignals.preferred * 2);
  const blended = Math.round(evidenceScore * 0.55 + directSkillScore * 0.45);
  return clampScore(blended);
}

function scoreExperience(structured, transferableOffset) {
  const evidenceScore = scoreMatchEvidence(structured.experience_match_evidence, { unknownFloor: 45 });
  const status = normalizeMatchStatus(structured.experience_match_evidence.status);
  const offset = status === "weak" || status === "not_visible" || status === "unknown"
    ? transferableOffset
    : Math.min(5, transferableOffset);
  return clampScore(evidenceScore + offset);
}

function scoreSeniority(structured) {
  const riskLevel = normalizeRiskLevel(structured.seniority_risk.level);
  let score = RISK_LEVEL_SCORE[riskLevel] ?? RISK_LEVEL_SCORE.unknown;
  const roleSeniority = String(structured.seniority_level || "").toLowerCase();
  if (/\b(senior|manager|lead|principal|director)\b/.test(roleSeniority) && (riskLevel === "high" || riskLevel === "medium")) {
    score -= riskLevel === "high" ? 10 : 5;
  }
  if (/\b(student|internship|graduate|entry_level|junior)\b/.test(roleSeniority) && riskLevel === "low") {
    score += 4;
  }
  return clampScore(score);
}

function scoreRisk(structured) {
  let score = 92;
  for (const blocker of structured.hard_blockers) {
    score -= riskPenalty(blocker.severity, { hard: true, uncertain: isUncertainRisk(blocker) });
  }
  for (const risk of structured.soft_risks) {
    score -= riskPenalty(risk.severity, { hard: false, uncertain: isUncertainRisk(risk) });
  }
  score -= Math.min(8, structured.uncertainty_flags.length * 2);
  return clampScore(score);
}

function scoreApplicationRoi(structured) {
  let score = ROI_LEVEL_SCORE[normalizeRoiLevel(structured.application_roi.level)] ?? ROI_LEVEL_SCORE.unclear;
  const competitionRisk = normalizeRiskLevel(structured.competition_risk.level);
  if (competitionRisk === "high") score -= 12;
  if (competitionRisk === "medium") score -= 5;
  return clampScore(score);
}

function scoreCapForEvidence(structured) {
  let cap = { value: 100, reason: "none" };
  for (const blocker of structured.hard_blockers) {
    const uncertain = isUncertainRisk(blocker);
    const severity = normalizeRiskLevel(blocker.severity);
    const nextCap = hardBlockerCap(severity, uncertain);
    if (nextCap.value < cap.value) cap = nextCap;
  }
  const seniorityLevel = normalizeRiskLevel(structured.seniority_risk.level);
  const roleSeniority = String(structured.seniority_level || "").toLowerCase();
  if (seniorityLevel === "high" && /\b(senior|manager|lead|principal|director)\b/.test(roleSeniority)) {
    const seniorityCap = { value: 62, reason: "seniority_mismatch_high" };
    if (seniorityCap.value < cap.value) cap = seniorityCap;
  }
  const unknownCoreEvidence = [
    structured.education_match_evidence.status,
    structured.experience_match_evidence.status,
    structured.skills_match_evidence.status
  ].filter((status) => status === "unknown" || status === "not_visible").length;
  if (unknownCoreEvidence >= 2) {
    const unknownCap = {
      value: unknownCoreEvidence === 3 ? 55 : 64,
      reason: `core_evidence_unknown_${unknownCoreEvidence}`
    };
    if (unknownCap.value < cap.value) cap = unknownCap;
  }
  return cap;
}

function hardBlockerCap(severity, uncertain) {
  if (uncertain) return { value: 68, reason: `uncertain_${severity}_hard_blocker` };
  if (severity === "high") return { value: 40, reason: "high_hard_blocker" };
  if (severity === "medium") return { value: 55, reason: "medium_hard_blocker" };
  if (severity === "low") return { value: 78, reason: "low_hard_blocker" };
  return { value: 68, reason: "unknown_hard_blocker" };
}

function classifyMissingSkills(skills) {
  const signals = { required: 0, preferred: 0, standard: 0 };
  for (const skill of textArray(skills)) {
    const text = skill.toLowerCase();
    if (/\b(required|mandatory|must|essential|need to have|non-negotiable|prerequisite)\b/.test(text)) {
      signals.required += 1;
    } else if (/\b(preferred|nice to have|nice-to-have|bonus|desirable|plus|familiarity|willingness|learn|exposure)\b/.test(text)) {
      signals.preferred += 1;
    } else {
      signals.standard += 1;
    }
  }
  return signals;
}

function riskPenalty(level, options = {}) {
  const severity = normalizeRiskLevel(level);
  if (options.uncertain) {
    return { low: 3, medium: 7, high: 12, unknown: 6 }[severity] || 6;
  }
  if (options.hard) {
    return { low: 12, medium: 28, high: 52, unknown: 18 }[severity] || 18;
  }
  return { low: 4, medium: 10, high: 18, unknown: 7 }[severity] || 7;
}

function isUncertainRisk(item) {
  const text = `${item?.label || ""} ${item?.evidence || ""}`.toLowerCase();
  return /\b(uncertain|unclear|unknown|not visible|not evidenced|not specified|appears)\b/.test(text);
}

function weightedAverage(scores, weights) {
  let totalWeight = 0;
  let total = 0;
  for (const [key, weight] of Object.entries(weights || DEFAULT_SCORE_WEIGHTS)) {
    const score = Number(scores[key]);
    const numericWeight = Number(weight);
    if (!Number.isFinite(score) || !Number.isFinite(numericWeight) || numericWeight <= 0) continue;
    total += clampScore(score) * numericWeight;
    totalWeight += numericWeight;
  }
  if (totalWeight <= 0) return 50;
  return Math.round(total / totalWeight);
}

function matchEvidence(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    status: normalizeMatchStatus(source.status),
    summary: cleanText(source.summary, 300),
    profile_evidence: textArray(source.profile_evidence),
    job_evidence: textArray(source.job_evidence)
  };
}

function riskSummary(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    level: normalizeRiskLevel(source.level),
    summary: cleanText(source.summary, 300),
    evidence: cleanText(source.evidence, 300)
  };
}

function applicationRoi(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    level: normalizeRoiLevel(source.level),
    reasoning: cleanText(source.reasoning, 300),
    recommended_time_investment: cleanText(source.recommended_time_investment, 120)
  };
}

function riskArray(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).map((item) => {
    const source = item && typeof item === "object" && !Array.isArray(item) ? item : {};
    return {
      label: cleanText(source.label, 180),
      evidence: cleanText(source.evidence, 300),
      severity: normalizeRiskLevel(source.severity)
    };
  }).filter((item) => item.label || item.evidence);
}

function textArray(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanText(item, 220))
    .filter(Boolean)
    .slice(0, 30);
}

function cleanText(value, limit = 220) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > limit ? `${text.slice(0, limit - 3).trim()}...` : text;
}

function normalizeMatchStatus(value) {
  const text = String(value || "").trim().toLowerCase();
  return ["strong", "partial", "weak", "not_visible", "unknown"].includes(text) ? text : "unknown";
}

function normalizeRiskLevel(value) {
  const text = String(value || "").trim().toLowerCase();
  return ["low", "medium", "high", "unknown"].includes(text) ? text : "unknown";
}

function normalizeRoiLevel(value) {
  const text = String(value || "").trim().toLowerCase();
  return ["high", "medium", "low", "unclear"].includes(text) ? text : "unclear";
}

function clampScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 50;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

module.exports = {
  DEFAULT_SCORE_WEIGHTS,
  SCORING_RULESET_VERSION,
  scoreStructuredScanEvidence
};
