(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const PLAN_LIMITS = {
    free: 8,
    starter: 20,
    pro: 50,
    sprint: 100
  };

  const PRODUCTION_APP_URL = "https://rolecheck-five.vercel.app";
  const LOCAL_DEV_APP_URL = "http://127.0.0.1:4173";

  const SCAN_COSTS = {
    quick: 2,
    full_cv: 5,
    full: 5,
    deep: 10
  };

  const RESCAN_COST = 0;

  const DEFAULT_PROFILE = {
    targetSalary: "70000",
    salaryCurrency: "GBP",
    location: "London, UK",
    maxCommuteMinutes: 45,
    remotePreference: "hybrid",
    preferredContractType: "full-time",
    careerGoals: "Find clear, realistic roles with strong learning value and good long-term progression.",
    currentSeniority: "senior",
    dealbreakers: ["commission-only", "unpaid trial", "unclear salary"],
    cvText: "",
    backendUrl: PRODUCTION_APP_URL,
    backendUrlMode: "production",
    skills: ["React", "TypeScript", "JavaScript", "Node.js", "CSS", "Testing"]
  };

  const DEFAULT_CREDITS = {
    remaining: PLAN_LIMITS.free,
    totalUsed: 0,
    lastReset: Date.now(),
    plan: "free"
  };

  const DEFAULT_PERMISSIONS = {};

  const SKILL_KEYWORDS = [
    "React",
    "TypeScript",
    "JavaScript",
    "Node.js",
    "Next.js",
    "GraphQL",
    "Python",
    "AWS",
    "Docker",
    "Kubernetes",
    "PostgreSQL",
    "Figma",
    "Tailwind",
    "Jest",
    "Playwright",
    "CI/CD",
    "Agile",
    "SEO",
    "CRM",
    "Salesforce",
    "SQL",
    "Excel",
    "Machine Learning"
  ];

  function clamp(value, min = 0, max = 100) {
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  function cleanText(value) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function getVisibleText(root) {
    return cleanText((root || document.body).innerText || "");
  }

  function unique(values) {
    return Array.from(new Set(values.filter(Boolean)));
  }

  function inferRemoteSignal(text) {
    const lower = String(text || "").toLowerCase();
    if (lower.includes("hybrid")) return "hybrid";
    if (lower.includes("remote")) return "remote";
    if (lower.includes("on-site") || lower.includes("onsite") || lower.includes("office-based")) return "on-site";
    return "unknown";
  }

  function inferContractType(text) {
    const lower = String(text || "").toLowerCase();
    if (lower.includes("freelance")) return "freelance";
    if (lower.includes("contractor") || lower.includes("contract role") || lower.includes("fixed-term")) return "contract";
    if (lower.includes("part-time") || lower.includes("part time")) return "part-time";
    if (lower.includes("full-time") || lower.includes("full time") || lower.includes("permanent")) return "full-time";
    return "unknown";
  }

  function extractSalary(text) {
    const source = String(text || "");
    const patterns = [
      /(?:GBP|£)\s?([\d,]{2,})(?:\s?[-–]\s?(?:GBP|£)?\s?([\d,]{2,}))?/i,
      /([\d,]{2,})\s?k\s?[-–]\s?([\d,]{2,})\s?k/i,
      /salary\s*:?\s*(?:GBP|£)?\s?([\d,]{2,})(?:\s?[-–]\s?(?:GBP|£)?\s?([\d,]{2,}))?/i
    ];

    for (const pattern of patterns) {
      const match = source.match(pattern);
      if (!match) continue;
      const first = normalizeSalaryNumber(match[1]);
      const second = match[2] ? normalizeSalaryNumber(match[2]) : "";
      if (!first) continue;
      return second ? `GBP ${first.toLocaleString()} - ${second.toLocaleString()}` : `GBP ${first.toLocaleString()}+`;
    }

    if (/competitive salary|salary competitive/i.test(source)) return "Competitive";
    return "";
  }

  function normalizeSalaryNumber(value) {
    if (!value) return 0;
    const raw = String(value).replace(/,/g, "");
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0;
    return parsed < 1000 ? parsed * 1000 : parsed;
  }

  function salaryMidpoint(salaryRange) {
    const numbers = String(salaryRange || "")
      .match(/\d[\d,]*/g)
      ?.map(normalizeSalaryNumber)
      .filter(Boolean) || [];
    if (numbers.length >= 2) return (numbers[0] + numbers[1]) / 2;
    return numbers[0] || 0;
  }

  function extractSkills(text) {
    const lower = String(text || "").toLowerCase();
    return SKILL_KEYWORDS.filter((skill) => lower.includes(skill.toLowerCase()));
  }

  function inferYearsExperience(text) {
    const match = String(text || "").match(/(\d+)\+?\s*(?:years|yrs)/i);
    return match ? `${match[1]}+ years` : "";
  }

  function textContainsAny(text, needles) {
    const lower = String(text || "").toLowerCase();
    return needles.some((needle) => lower.includes(needle));
  }

  function computeJobHash(job) {
    const input = [
      job.title,
      job.company,
      job.location,
      job.salaryRange,
      job.description || job.rawText
    ].join("|").toLowerCase();

    let hash = 5381;
    for (let index = 0; index < input.length; index += 1) {
      hash = ((hash << 5) + hash) + input.charCodeAt(index);
      hash |= 0;
    }
    return `job_${Math.abs(hash)}`;
  }

  function getScanCost(scanType, isRescan) {
    if (isRescan) return RESCAN_COST;
    return SCAN_COSTS[scanType] || SCAN_COSTS.full;
  }

  function makeExtractedJob(overrides) {
    const rawText = cleanText(overrides.rawText || overrides.description || "");
    const description = cleanText(overrides.description || rawText);
    const combined = `${overrides.title || ""}\n${overrides.company || ""}\n${overrides.location || ""}\n${rawText}`;

    return {
      title: cleanText(overrides.title) || "Unknown role",
      company: cleanText(overrides.company) || "Unknown company",
      location: cleanText(overrides.location) || "Unknown location",
      salaryRange: cleanText(overrides.salaryRange) || extractSalary(combined),
      contractType: overrides.contractType || inferContractType(combined),
      remoteSignal: overrides.remoteSignal || inferRemoteSignal(combined),
      description,
      benefits: overrides.benefits || inferBenefits(combined),
      requiredSkills: overrides.requiredSkills || extractSkills(combined),
      yearsExperience: overrides.yearsExperience || inferYearsExperience(combined),
      applicationUrl: overrides.applicationUrl || location.href,
      postingAge: cleanText(overrides.postingAge) || "",
      recruiterSignals: overrides.recruiterSignals || [],
      sourceUrl: overrides.sourceUrl || location.href,
      rawText,
      extractedAt: Date.now(),
      extractorId: overrides.extractorId || "unknown"
    };
  }

  function inferBenefits(text) {
    const benefits = [];
    const checks = [
      ["learning budget", "Learning budget"],
      ["private health", "Private health insurance"],
      ["health insurance", "Health insurance"],
      ["equity", "Equity"],
      ["holiday", "Holiday allowance"],
      ["flexible working", "Flexible working"],
      ["pension", "Pension"],
      ["bonus", "Bonus"]
    ];
    checks.forEach(([needle, label]) => {
      if (String(text || "").toLowerCase().includes(needle)) benefits.push(label);
    });
    return unique(benefits);
  }

  function createMockAnalysis(job, profile, scanType) {
    const text = `${job.title} ${job.company} ${job.location} ${job.salaryRange} ${job.description} ${job.rawText}`;
    const lower = text.toLowerCase();
    const targetSalary = normalizeSalaryNumber(profile.targetSalary);
    const midpoint = salaryMidpoint(job.salaryRange);
    const hasSalary = Boolean(job.salaryRange);
    const hasKnownCompany = job.company && !/unknown|confidential|startup xyz/i.test(job.company);
    const hasClearContract = job.contractType && job.contractType !== "unknown";
    const hasRemoteMatch = profile.remotePreference === "any" || job.remoteSignal === "unknown" || job.remoteSignal === profile.remotePreference || (profile.remotePreference === "hybrid" && job.remoteSignal === "remote");
    const matchedSkills = unique((profile.skills || []).filter((skill) => lower.includes(String(skill).toLowerCase())));
    const jobSkills = job.requiredSkills && job.requiredSkills.length ? job.requiredSkills : extractSkills(text);
    const missingSkills = jobSkills.filter((skill) => !matchedSkills.includes(skill)).slice(0, 6);

    const flags = [];
    const positives = [];
    const missing = [];
    const questions = [];

    let salaryRealism = hasSalary ? 76 : 35;
    if (hasSalary && targetSalary && midpoint) {
      salaryRealism = midpoint >= targetSalary ? 88 : Math.max(35, 72 - ((targetSalary - midpoint) / targetSalary) * 70);
    }
    if (!hasSalary) {
      flags.push(flag("medium", "salary", "No salary listed", "Missing salary makes it harder to judge whether the role is worth prioritising."));
      missing.push("Salary range");
      questions.push("What is the approved salary range for this role?");
    } else {
      positives.push("Salary range is visible.");
    }

    let scamRisk = 92;
    if (!hasKnownCompany) scamRisk -= 22;
    if (textContainsAny(lower, ["whatsapp", "telegram", "crypto", "upfront fee", "training fee", "payment to apply"])) scamRisk -= 45;
    if (textContainsAny(lower, ["urgent hiring", "no experience needed", "earn up to", "work from your phone"])) scamRisk -= 18;
    if (scamRisk < 70) {
      flags.push(flag("high", "scam", "Suspicious hiring signals", "The posting includes language or contact patterns that should be checked before applying."));
      questions.push("Can you confirm the company domain and official application process?");
    } else if (hasKnownCompany) {
      positives.push("Company identity is clear.");
    }

    let contractClarity = hasClearContract ? 82 : 45;
    if (!hasClearContract) {
      flags.push(flag("medium", "contract", "Contract type is unclear", "The posting does not clearly state whether the role is permanent, fixed-term, contract, or freelance."));
      missing.push("Contract type");
      questions.push("Is this a permanent, fixed-term, contractor, or freelance role?");
    } else {
      positives.push(`Contract type appears to be ${job.contractType}.`);
    }

    let roleExpectationClarity = 72;
    if (job.description.length > 900) roleExpectationClarity += 10;
    if (textContainsAny(lower, ["wear many hats", "fast-paced environment", "rockstar", "ninja", "must be comfortable with ambiguity"])) {
      roleExpectationClarity -= 22;
      flags.push(flag("medium", "expectations", "Broad role expectations", "The wording suggests the role may stretch beyond a clearly defined job scope."));
    }
    if (textContainsAny(lower, ["responsibilities", "requirements"])) positives.push("Responsibilities and requirements are described.");
    else missing.push("Specific responsibilities");

    let careerValue = 68;
    if (textContainsAny(lower, ["mentor", "lead", "learning budget", "progression", "ownership", "strategy", "technical decisions"])) careerValue += 14;
    if (textContainsAny(lower, ["repetitive", "temporary", "commission-only"])) careerValue -= 20;

    let commuteFlexibility = hasRemoteMatch ? 84 : 52;
    if (job.remoteSignal === "remote") positives.push("Remote-friendly role.");
    if (job.remoteSignal === "hybrid") positives.push("Hybrid working is specified.");
    if (!hasRemoteMatch) {
      flags.push(flag("medium", "commute", "Flexibility mismatch", "The listed working pattern may not match the applicant's preference."));
      questions.push("How many days per week are expected in the office?");
    }

    let cvFit = 55 + matchedSkills.length * 8 - missingSkills.length * 4;
    if (/senior|lead|principal|staff/i.test(job.title) && /junior|entry/i.test(profile.currentSeniority)) cvFit -= 25;
    if (scanType === "quick") cvFit = Math.min(cvFit, 72);

    const scores = {
      cvFit: clamp(cvFit),
      salaryRealism: clamp(salaryRealism),
      contractClarity: clamp(contractClarity),
      scamRisk: clamp(scamRisk),
      careerValue: clamp(careerValue),
      commuteFlexibility: clamp(commuteFlexibility),
      roleExpectationClarity: clamp(roleExpectationClarity)
    };

    const severeFlags = flags.filter((item) => item.severity === "high").length;
    const average = Object.values(scores).reduce((sum, value) => sum + value, 0) / Object.values(scores).length;
    let verdict = "maybe";
    if (scores.scamRisk < 55 || severeFlags > 0) verdict = "high_risk";
    else if (average >= 78 && scores.cvFit >= 70) verdict = "apply";
    else if (average < 52 || scores.cvFit < 45) verdict = "skip";

    if (!questions.length) {
      questions.push("What would success look like in the first 90 days?");
      questions.push("How is the team structured and who would this role report to?");
    }

    if (scanType === "deep") {
      questions.push("What are the biggest challenges this role is expected to solve in year one?");
      questions.push("How does compensation progress after the first review cycle?");
      questions.push("Which requirements are genuine filters versus nice-to-have experience?");
      questions.push("How much of this role is hands-on delivery versus coordination, support, or firefighting?");
      questions.push("What measurable outcomes would make this hire successful after 30, 60, and 90 days?");
      questions.push("Why is the role open now, and what happened to the previous person or team structure?");
      questions.push("What is the budgeted salary band and what evidence would place a candidate at the top of it?");
    }

    const deepDive = scanType === "deep"
      ? buildDeepDive(job, profile, scores, {
        flags,
        missing,
        positives,
        matchedSkills,
        missingSkills,
        hasSalary,
        hasRemoteMatch,
        hasClearContract
      })
      : null;
    const topReasons = unique([
      scores.cvFit >= 70 ? "CV evidence appears aligned with visible role requirements." : "CV fit needs proof or bridging before applying.",
      scores.salaryRealism >= 70 ? "Salary signal is usable for application triage." : "Salary or compensation clarity is weak.",
      flags[0]?.title || positives[0] || "Role quality needs a closer read."
    ]).slice(0, 3);
    const cvPositioningBullets = scanType === "quick" ? [] : unique([
      matchedSkills.length ? `Lead with evidence around ${matchedSkills.slice(0, 3).join(", ")}.` : "Lead with measurable outcomes that map to the role responsibilities.",
      missingSkills.length ? `Address gaps directly: ${missingSkills.slice(0, 3).join(", ")}.` : "Keep the CV focused on role outcomes rather than a generic skill list.",
      "Use one short application angle that connects your profile to the job's first-90-day needs."
    ]);

    const result = {
      overallVerdict: verdict,
      overallScore: clamp(average),
      confidence: job.description.length > 500 ? "medium" : "low",
      summary: buildSummary(verdict, job, scores, scanType),
      scores,
      flags,
      topReasons,
      positiveSignals: unique(positives).slice(0, scanType === "deep" ? 12 : 8),
      missingInformation: unique(missing).slice(0, scanType === "deep" ? 12 : 8),
      questionsToAsk: unique(questions).slice(0, scanType === "deep" ? 10 : 4),
      cvFitNotes: {
        matchedSkills: matchedSkills.slice(0, 8),
        missingSkills,
        seniorityAssessment: assessSeniority(job, profile),
        applicationAdvice: buildApplicationAdvice(verdict, scanType, scores, missingSkills)
      },
      cvEvidence: scanType === "quick" ? [] : matchedSkills.slice(0, 8).map((skill) => `Visible CV/profile evidence: ${skill}.`),
      missingRequirements: scanType === "quick" ? [] : missingSkills,
      transferableStrengths: scanType === "quick" ? [] : matchedSkills.slice(0, 5),
      weaknessesToAddress: scanType === "quick" ? [] : unique([...missingSkills, ...missing]).slice(0, 8),
      cvPositioningBullets,
      applicationAngle: scanType === "quick" ? "" : buildApplicationAdvice(verdict, scanType, scores, missingSkills),
      shouldApply: {
        decision: verdictLabelForMock(verdict),
        reasoning: buildSummary(verdict, job, scores, scanType),
        confidence: job.description.length > 500 ? "medium" : "low"
      },
      deepDive
    };
    return enrichDecisionAnalysis(result, job, profile);
  }

  function verdictLabelForMock(verdict) {
    return getVerdictDisplayLabel(verdict);
  }

  function flag(severity, category, title, detail) {
    return { severity, category, title, detail };
  }

  function buildSummary(verdict, job, scores, scanType) {
    if (scanType === "deep") {
      if (verdict === "apply") return `${job.title} at ${job.company} looks promising based on the available profile and job information. The deeper read suggests good fit, acceptable risk, and enough clarity to justify tailored effort.`;
      if (verdict === "high_risk") return "Deep Scan found risk indicators that should be resolved before sharing personal details, completing tests, or speaking outside official channels.";
      if (verdict === "skip") return "Deep Scan suggests this role may not be the best use of application time unless new information changes the main blocker.";
      if (scores.salaryRealism < 55) return "Deep Scan sees possible value, but salary realism and missing commercial detail need to be clarified before investing application time.";
      return "Deep Scan found a mixed role. Treat it as worth a targeted question round before deciding whether to prioritise it.";
    }
    if (verdict === "apply") return `${job.title} at ${job.company} looks promising based on fit, safety, and role clarity signals.`;
    if (verdict === "high_risk") return "This role has risk indicators that should be checked before sharing personal details or prioritising it.";
    if (verdict === "skip") return "This role may not be the best use of application time based on the current profile and job-quality signals.";
    if (scores.salaryRealism < 55) return "This could be worth exploring, but salary realism is a concern.";
    return "This role has a mixed profile. Review the flags before deciding whether to prioritise it.";
  }

  function assessSeniority(job, profile) {
    const title = String(job.title || "").toLowerCase();
    const seniority = String(profile.currentSeniority || "").toLowerCase();
    if (title.includes("senior") && ["senior", "lead", "staff"].includes(seniority)) return "Seniority appears aligned.";
    if ((title.includes("staff") || title.includes("principal")) && !["staff", "lead", "executive"].includes(seniority)) return "The title may be above the current profile level.";
    if ((title.includes("junior") || title.includes("entry")) && ["senior", "lead", "staff"].includes(seniority)) return "The role may be below the applicant's current level.";
    return "Seniority fit is plausible but should be confirmed in the interview.";
  }

  function buildApplicationAdvice(verdict, scanType, scores = {}, missingSkills = []) {
    if (scanType === "deep") {
      if (verdict === "apply") {
        const skillAdvice = missingSkills.length
          ? `Bridge weaker areas directly: ${missingSkills.slice(0, 3).join(", ")}.`
          : "Use the opening paragraph to connect your strongest matched skills to the role outcome.";
        return `Prioritise this with a tailored CV, a short evidence-led cover note, and a salary question ready. ${skillAdvice}`;
      }
      if (verdict === "high_risk") return "Pause before applying. Verify employer identity, salary, contract status, and official application route first.";
      if (verdict === "skip") return "Deprioritise this unless a referral, unusually strong employer interest, or a strategic career angle changes the expected value.";
      if (scores.salaryRealism < 55) return "Ask salary and flexibility questions before writing a tailored application. If they avoid specifics, preserve credits and time.";
      return "Send a short clarifying message first, then prioritise it only if the answers improve salary, scope, and fit confidence.";
    }
    if (verdict === "apply") return "Prioritise this if the role matches your current search preferences.";
    if (verdict === "high_risk") return "Do not share sensitive information until the employer identity and application path are verified.";
    if (verdict === "skip") return "Deprioritise this unless there is a specific strategic reason, such as a referral or unusually strong company interest.";
    return "Ask the listed questions first, then decide whether the application is worth the time.";
  }

  function buildDeepDive(job, profile, scores, context) {
    const riskCount = context.flags.length;
    const missingCount = context.missing.length;
    const matchedCount = context.matchedSkills.length;
    const missingSkillCount = context.missingSkills.length;
    const targetSalary = normalizeSalaryNumber(profile.targetSalary);
    const midpoint = salaryMidpoint(job.salaryRange);

    const salaryRead = context.hasSalary
      ? midpoint && targetSalary
        ? midpoint >= targetSalary
          ? "Salary appears compatible with the stated target. Confirm band ceiling, bonus, equity, and review timing."
          : "Salary appears below target. Confirm whether the band is flexible before investing a tailored application."
        : "Salary is present, but the role still needs compensation structure and progression detail."
      : "No salary is visible. Treat this as a commercial unknown until a recruiter gives the approved range.";

    return {
      expectationAudit: [
        scores.roleExpectationClarity >= 75
          ? "Responsibilities look reasonably clear, but ask which outcomes matter most in the first quarter."
          : "Role scope is not clear enough for a confident application. Ask for success metrics, ownership boundaries, and team structure.",
        context.hasClearContract
          ? `Contract appears to be ${job.contractType}. Confirm probation, notice period, and whether the role is permanent or fixed-term.`
          : "Contract type is not explicit. Clarify employment status before discussing start dates or tests.",
        context.hasRemoteMatch
          ? "Flexibility broadly matches the profile, but confirm exact office expectations and whether they change by team."
          : "Working pattern may conflict with the profile. Ask about office days, commute expectations, and exceptions."
      ],
      careerValueRead: [
        scores.careerValue >= 75
          ? "Career value looks promising if the role includes ownership, mentoring, or strategic decisions."
          : "Career value is uncertain. Look for evidence of progression, learning budget, promotion path, and durable skills.",
        matchedCount
          ? `Strongest evidence to lead with: ${context.matchedSkills.slice(0, 4).join(", ")}.`
          : "CV fit is provisional because few explicit skill matches were found.",
        missingSkillCount
          ? `Weak areas to address or de-risk: ${context.missingSkills.slice(0, 4).join(", ")}.`
          : "No major skill gaps were detected from the visible posting text."
      ],
      riskReview: [
        riskCount ? `${riskCount} risk signal(s) need attention before applying.` : "No major risk signals were detected in this mock scan.",
        missingCount ? `${missingCount} important information item(s) are missing.` : "The posting provides enough information for an initial decision.",
        salaryRead
      ],
      applicationStrategy: [
        "Use a two-stage approach: clarify commercial and scope unknowns first, then tailor the CV only if the answers are specific.",
        "Lead the CV with evidence that maps directly to the job outcomes, not a generic skill list.",
        "If the employer requests a large unpaid task before salary or identity is confirmed, treat that as a stop signal."
      ],
      compensationRisks: [salaryRead],
      interviewRisks: [
        "Avoid unpaid tasks unless salary, scope, and employer identity are confirmed first.",
        "Ask how many stages the process has and what each stage measures."
      ],
      negotiationQuestions: [
        "What is the approved salary band and what evidence places a candidate at the top?",
        "How are probation, training, and review timelines handled?",
        "Which requirements are hard filters versus nice-to-have experience?"
      ],
      effortWorthiness: scores.cvFit >= 70 && scores.scamRisk >= 70 ? "high" : scores.scamRisk < 55 ? "low" : "medium",
      decisionSummary: scores.scamRisk < 55 ? "Low Potential until risk signals are resolved." : scores.cvFit >= 70 ? "High Potential with a tailored CV." : "Needs Review until the missing information improves.",
      whatWouldChangeRecommendation: [
        "A clearer salary band.",
        "Specific first-90-day outcomes.",
        "Confirmation of official application route and hiring process."
      ],
      positioningStrategy: [
        "Lead with matched skills and measurable outcomes.",
        "Connect the CV summary to the role's likely first-quarter problems."
      ],
      doNotEmphasise: [
        "Generic enthusiasm without evidence.",
        "Skills that are not visible in the job requirements."
      ],
      granularScores: {
        scopeClarity: scores.roleExpectationClarity,
        compensationConfidence: scores.salaryRealism,
        applicationEffortValue: Math.round((scores.cvFit + scores.careerValue + scores.scamRisk) / 3)
      }
    };
  }

  function enrichDecisionAnalysis(result, job = {}, profile = {}) {
    const safeResult = result && typeof result === "object" ? result : {};
    const verdict = getDecisionVerdict(safeResult);
    const topReasons = buildTopReasons(safeResult, verdict);
    const biggestBlocker = getBiggestBlocker(safeResult, verdict);
    const confidenceLevel = getConfidenceLevel(safeResult, job);
    return {
      ...safeResult,
      decisionVerdict: verdict,
      decisionLabel: getDecisionLabel(verdict),
      verdictExplanation: getVerdictExplanation(safeResult, verdict),
      recommendedNextStep: getRecommendedNextStep(safeResult, verdict),
      topReasons,
      biggestBlocker,
      howToImproveFit: buildHowToImproveFit(safeResult, verdict, biggestBlocker),
      timeWorthiness: getTimeWorthiness(verdict),
      estimatedTimeSaved: getEstimatedTimeSaved(verdict),
      confidenceLevel,
      graduateFitBreakdown: buildGraduateFitBreakdown(safeResult, job, profile, verdict)
    };
  }

  function getDecisionVerdict(result) {
    const verdict = String(result?.decisionVerdict || result?.overallVerdict || "").toLowerCase();
    if (verdict === "apply" || verdict === "strong_fit" || verdict === "high_potential") return "apply";
    if (verdict === "skip" || verdict === "high_risk" || verdict === "avoid" || verdict === "poor_fit" || verdict === "low_potential") return "skip";
    if (verdict === "maybe" || verdict === "partial_fit" || verdict === "needs_review") return "maybe";

    const decision = String(result?.decision || result?.shouldApply?.decision || "").toLowerCase();
    if (decision.includes("high potential") || decision.includes("strong fit")) return "apply";
    if (decision.includes("needs review") || decision.includes("partial fit")) return "maybe";
    if (decision.includes("low potential") || decision.includes("poor fit")) return "skip";
    if (isConditionalApplyDecision(decision)) return "maybe";
    if (isNegativeApplyDecision(decision) || decision.includes("skip") || decision.includes("avoid")) return "skip";
    if (decision.includes("apply")) return "apply";
    if (decision.includes("maybe")) return "maybe";

    const score = Number(result?.overallScore ?? result?.fitScore);
    if (Number.isFinite(score)) {
      if (score >= 75) return "apply";
      if (score >= 50) return "maybe";
      return "skip";
    }
    return "maybe";
  }

  function getDecisionLabel(verdict) {
    return getVerdictDisplayLabel(getDecisionVerdict({ decisionVerdict: verdict }));
  }

  function getVerdictDisplayLabel(verdict) {
    return {
      apply: "High Potential",
      maybe: "Needs Review",
      skip: "Low Potential",
      high_risk: "Low Potential",
      strong_fit: "High Potential",
      partial_fit: "Needs Review",
      poor_fit: "Low Potential",
      high_potential: "High Potential",
      needs_review: "Needs Review",
      low_potential: "Low Potential"
    }[String(verdict || "").toLowerCase()] || "Needs Review";
  }

  function getVerdictExplanation(result, verdict = getDecisionVerdict(result)) {
    if (result?.verdictExplanation) return cleanText(result.verdictExplanation);
    const summary = cleanText(result?.summary || result?.shouldApply?.reasoning || "");
    if (summary) return sentenceLimit(summary, 145);
    return {
      apply: "This role looks promising based on your profile and the available job information.",
      maybe: "This role may be worth considering, but there are gaps or uncertainties to check before investing time.",
      skip: "This role may not be the best use of application time unless you can address the main blocker."
    }[verdict] || "This role needs a quick decision review before you spend time applying.";
  }

  function getRecommendedNextStep(result, verdict = getDecisionVerdict(result)) {
    const direct = cleanText(result?.recommendedNextStep || result?.nextStep || "");
    if (direct) return sentenceLimit(direct, 160);
    const blocker = getBiggestBlocker(result, verdict);
    if (verdict === "apply") return "Prioritise this, but tailor the first CV/profile evidence to the role rather than sending a generic version.";
    if (verdict === "skip") return "Deprioritise this for now unless new information directly fixes the blocker.";
    return `Check this before investing in the full application: ${sentenceLimit(blocker, 95)}`;
  }

  function buildTopReasons(result, verdict = getDecisionVerdict(result)) {
    const reasons = arrayOfText(result?.topReasons, 3).map((reason) => sentenceLimit(reason, 130));
    if (reasons.length >= 3) return reasons.slice(0, 3);

    const scores = result?.scores || {};
    const flags = Array.isArray(result?.flags) ? result.flags : [];
    const positives = arrayOfText(result?.positiveSignals, 4);
    const missing = arrayOfText(result?.missingInformation, 4);
    const fallback = [];

    if (verdict === "apply") {
      if (Number(scores.cvFit) >= 70) fallback.push("Your profile appears to match the visible role requirements.");
      if (Number(scores.scamRisk) >= 75) fallback.push("The listing does not show obvious scam or unsafe contact signals.");
      if (Number(scores.roleExpectationClarity) >= 70) fallback.push("The role expectations are clear enough to tailor a focused application.");
    } else if (verdict === "skip") {
      if (flags[0]?.title) fallback.push(flags[0].title);
      if (Number(scores.cvFit) < 50) fallback.push("The CV-to-role fit looks weak for the time a tailored application would take.");
      if (Number(scores.salaryRealism) < 55) fallback.push("Salary or compensation detail is too unclear for confident prioritisation.");
    } else {
      if (flags[0]?.title) fallback.push(flags[0].title);
      if (missing[0]) fallback.push(`Missing information: ${missing[0]}.`);
      fallback.push("A short clarification step should come before a full application.");
    }

    return unique([...reasons, ...fallback, ...positives, ...fallbackReasonsForVerdict(verdict)]).slice(0, 3);
  }

  function getBiggestBlocker(result, verdict = getDecisionVerdict(result)) {
    if (result?.biggestBlocker) return cleanText(result.biggestBlocker);
    const flags = Array.isArray(result?.flags) ? result.flags : [];
    const highFlag = flags.find((flagItem) => flagItem?.severity === "high") || flags[0];
    if (highFlag?.title || highFlag?.detail) return cleanText(`${highFlag.title || "Risk flag"}: ${highFlag.detail || "Check this before applying."}`);
    const missingRequirements = arrayOfText(result?.missingRequirements, 1);
    if (missingRequirements[0]) return `Missing requirement to address: ${missingRequirements[0]}.`;
    const scores = result?.scores || {};
    const lowest = lowestScore(scores);
    if (lowest) return `${lowest.label} is the weakest signal in this scan.`;
    if (verdict === "apply") return "No single blocker stands out, but the application still needs tailored evidence.";
    if (verdict === "skip") return "The expected application effort looks higher than the likely value of applying.";
    return "The role needs more evidence before it deserves a full application.";
  }

  function buildHowToImproveFit(result, verdict = getDecisionVerdict(result), blocker = "") {
    const direct = arrayOfText(result?.howToImproveFit, 4);
    if (direct.length) return direct;
    const suggestions = [];
    const positioning = arrayOfText(result?.cvPositioningBullets, 3);
    const gaps = arrayOfText(result?.missingRequirements || result?.cvGaps || result?.weaknessesToAddress, 3);
    const questions = arrayOfText(result?.questionsToAsk, 2);
    if (positioning.length) suggestions.push(...positioning);
    if (gaps.length) suggestions.push(`Add or highlight evidence for: ${gaps.slice(0, 2).join(", ")}.`);
    if (questions.length) suggestions.push(`Ask before applying: ${questions[0]}`);
    if (/salary|compensation/i.test(blocker)) suggestions.push("Confirm the salary range before spending time on a tailored application.");
    if (!suggestions.length && verdict === "apply") suggestions.push("Tailor the CV opening summary to the role's first 90 days.");
    if (!suggestions.length && verdict === "skip") suggestions.push("Save the role only if a referral or recruiter reply changes the expected value.");
    if (!suggestions.length) suggestions.push("Clarify the biggest unknown first, then decide whether the role deserves a tailored application.");
    return unique(suggestions).slice(0, 4);
  }

  function getTimeWorthiness(verdict) {
    return {
      apply: "Worth prioritising",
      maybe: "Worth checking first",
      skip: "Lower priority"
    }[verdict] || "Worth checking first";
  }

  function getEstimatedTimeSaved(verdict) {
    const values = {
      apply: {
        range: "0-15 minutes",
        minutesLow: 0,
        minutesHigh: 15,
        copy: "Time saved by confirming this is worth prioritising."
      },
      maybe: {
        range: "20-40 minutes",
        minutesLow: 20,
        minutesHigh: 40,
        copy: "Time saved by clarifying what to fix before you tailor."
      },
      skip: {
        range: "45-75 minutes",
        minutesLow: 45,
        minutesHigh: 75,
        copy: "Time saved if you deprioritise this application."
      }
    };
    return values[verdict] || values.maybe;
  }

  function isConditionalApplyDecision(decision) {
    return /(?:apply only if|only apply if|apply if|worth applying if|maybe apply)/i.test(decision);
  }

  function isNegativeApplyDecision(decision) {
    if (/(?:not suitable|not a fit|not recommended|poor fit|low value)/i.test(decision)) return true;
    return /(?:do not|don't|not worth|should not|shouldn't|not recommended|avoid|skip|no)\s+(?:\w+\s+){0,4}apply/i.test(decision) ||
      /(?:do not|don't|should not|shouldn't)\s+(?:spend|waste|start)/i.test(decision);
  }

  function fallbackReasonsForVerdict(verdict) {
    return {
      apply: [
        "The fit signal is strong enough to justify prioritising this role.",
        "The visible listing quality looks clear enough to tailor against.",
        "No single blocker outweighs the likely value of applying."
      ],
      maybe: [
        "There is enough signal to investigate, but not enough for a blind long application.",
        "One blocker should be clarified before tailoring.",
        "A short recruiter question may save a full application."
      ],
      skip: [
        "The likely application effort is higher than the visible fit.",
        "The scan found fit, clarity, or risk signals that reduce application value.",
        "Only revisit this role if new information improves the case."
      ]
    }[verdict] || [
      "The role needs more evidence before it deserves a full application.",
      "Clarify the biggest unknown before spending time applying.",
      "Use this scan as a decision gate, not a generic match score."
    ];
  }

  function getConfidenceLevel(result, job = {}) {
    const direct = String(result?.confidenceLevel || result?.confidence || result?.shouldApply?.confidence || "").toLowerCase();
    if (["high", "medium", "low"].includes(direct)) return capitalizeWord(direct);
    const textLength = cleanText(job.description || job.rawText || "").length;
    if (textLength > 1200 && result?.scores) return "High";
    if (textLength < 300) return "Low";
    return "Medium";
  }

  function buildGraduateFitBreakdown(result, job = {}, profile = {}, verdict = getDecisionVerdict(result)) {
    const scores = result?.scores || {};
    const text = `${job.title || ""} ${job.description || job.rawText || ""}`.toLowerCase();
    const hasDeadline = /deadline|closing date|closes|apply by/i.test(text);
    const hasRightToWork = /right to work|visa|sponsorship|uk work/i.test(text);
    const breakdown = [
      fitCriterion("Experience fit", scoreLabel(scores.cvFit), "Does your profile show enough evidence for the stated requirements?"),
      fitCriterion("Degree / subject relevance", result?.degreeRelevance || inferredDegreeRelevance(text, profile), "Checks whether the listing names a subject, degree, or evidence route."),
      fitCriterion("Skills match", scoreLabel(scores.cvFit), "Visible skills and CV/profile evidence matched against the role."),
      fitCriterion("Seniority fit", seniorityFitLabel(job, profile, scores), "Flags junior roles that read mid-level, or entry profiles facing senior expectations."),
      fitCriterion("Application effort", applicationEffortLabel(verdict), "Whether this deserves a tailored application or a quick recruiter question first."),
      fitCriterion("Competitiveness", competitivenessLabel(scores, verdict), "A practical read on how hard this may be for a student or graduate applicant."),
      fitCriterion("Location / right-to-work", hasRightToWork ? "Check details" : scoreLabel(scores.commuteFlexibility), "Uses visible location, flexibility, visa, and right-to-work signals where present."),
      fitCriterion("Deadline urgency", hasDeadline ? "Check deadline" : "Not visible", "RoleCheck only marks this when the listing exposes a deadline signal."),
      fitCriterion("Transferable fit", transferableFitLabel(result), "Whether coursework, projects, placements, societies, or part-time experience can bridge gaps.")
    ];
    return breakdown;
  }

  function fitCriterion(label, value, detail) {
    return { label, value: cleanText(value || "Unknown"), detail };
  }

  function inferredDegreeRelevance(text, profile = {}) {
    const roles = String(profile.targetRoles || profile.target_roles || "").toLowerCase();
    if (/degree|bachelor|masters|msc|bsc|ba\b|stem|computer science|engineering|economics|marketing|business/.test(text)) return "Relevant if evidenced";
    if (roles && text.includes(roles.split(",")[0]?.trim())) return "Likely relevant";
    return "Not specified";
  }

  function seniorityFitLabel(job = {}, profile = {}, scores = {}) {
    const title = String(job.title || "").toLowerCase();
    const profileLevel = String(profile.currentSeniority || profile.current_seniority || "").toLowerCase();
    if (/senior|lead|principal|manager/.test(title) && /student|graduate|junior|entry|intern/.test(profileLevel)) return "Weak";
    if (Number(scores.cvFit) >= 75) return "Strong";
    if (Number(scores.cvFit) >= 50) return "Okay";
    return "Weak";
  }

  function applicationEffortLabel(verdict) {
    return {
      apply: "Worth prioritising",
      maybe: "Clarify first",
      skip: "Lower priority"
    }[verdict] || "Clarify first";
  }

  function competitivenessLabel(scores = {}, verdict) {
    const blended = averageNumbers([scores.cvFit, scores.careerValue, scores.roleExpectationClarity]);
    if (verdict === "apply" && blended >= 70) return "Manageable";
    if (verdict === "skip" || blended < 50) return "High";
    return "Medium";
  }

  function transferableFitLabel(result = {}) {
    const strengths = arrayOfText(result.transferableStrengths, 2);
    if (strengths.length) return "Usable";
    const matched = arrayOfText(result.cvFitNotes?.matchedSkills || result.matchedStrengths, 2);
    if (matched.length) return "Some evidence";
    return "Needs proof";
  }

  function scoreLabel(value) {
    const score = Number(value);
    if (!Number.isFinite(score)) return "Unknown";
    if (score >= 75) return "Strong";
    if (score >= 50) return "Okay";
    return "Weak";
  }

  function lowestScore(scores = {}) {
    const labels = {
      cvFit: "CV fit",
      salaryRealism: "Salary realism",
      contractClarity: "Contract clarity",
      scamRisk: "Safety",
      careerValue: "Career value",
      commuteFlexibility: "Location/flexibility",
      roleExpectationClarity: "Role clarity"
    };
    return Object.entries(labels)
      .map(([key, label]) => ({ key, label, value: Number(scores[key]) }))
      .filter((item) => Number.isFinite(item.value))
      .sort((a, b) => a.value - b.value)[0] || null;
  }

  function arrayOfText(value, limit = 6) {
    return Array.isArray(value)
      ? value.map(cleanText).filter(Boolean).slice(0, limit)
      : [];
  }

  function averageNumbers(values) {
    const cleanValues = values.map(Number).filter(Number.isFinite);
    if (!cleanValues.length) return 0;
    return cleanValues.reduce((sum, value) => sum + value, 0) / cleanValues.length;
  }

  function sentenceLimit(value, maxLength) {
    const text = cleanText(value);
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength - 1).trim()}...`;
  }

  function capitalizeWord(value) {
    const text = cleanText(value).toLowerCase();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  }

  root.RoleCheckShared = {
    PLAN_LIMITS,
    SCAN_COSTS,
    RESCAN_COST,
    PRODUCTION_APP_URL,
    LOCAL_DEV_APP_URL,
    DEFAULT_PROFILE,
    DEFAULT_CREDITS,
    DEFAULT_PERMISSIONS,
    cleanText,
    getVisibleText,
    unique,
    inferRemoteSignal,
    inferContractType,
    extractSalary,
    extractSkills,
    inferYearsExperience,
    computeJobHash,
    getScanCost,
    makeExtractedJob,
    createMockAnalysis,
    enrichDecisionAnalysis,
    getDecisionVerdict,
    getDecisionLabel,
    getVerdictDisplayLabel,
    getVerdictExplanation,
    getRecommendedNextStep,
    buildTopReasons,
    getBiggestBlocker,
    buildHowToImproveFit,
    getTimeWorthiness,
    getEstimatedTimeSaved,
    getConfidenceLevel,
    buildGraduateFitBreakdown,
    clamp
  };
})();
