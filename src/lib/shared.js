(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const PLAN_LIMITS = {
    free: 8,
    starter: 20,
    pro: 50,
    sprint: 100,
    dev_testing: 10000
  };

  const DEV_CREDITS_ACCESS_CODE = "ROLECHECK_DEV_TESTER";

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
    backendUrl: "http://127.0.0.1:4173",
    skills: ["React", "TypeScript", "JavaScript", "Node.js", "CSS", "Testing"]
  };

  const DEFAULT_CREDITS = {
    remaining: PLAN_LIMITS.free,
    totalUsed: 0,
    lastReset: Date.now(),
    plan: "free"
  };

  const DEFAULT_PERMISSIONS = {
    devCredits: false
  };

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
      flags.push(flag("medium", "salary", "No salary listed", "Missing salary makes it harder to judge whether the role is worth applying to."));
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

    return {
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
  }

  function verdictLabelForMock(verdict) {
    return {
      apply: "Apply",
      maybe: "Maybe",
      skip: "Skip",
      high_risk: "Skip"
    }[verdict] || "Maybe";
  }

  function flag(severity, category, title, detail) {
    return { severity, category, title, detail };
  }

  function buildSummary(verdict, job, scores, scanType) {
    if (scanType === "deep") {
      if (verdict === "apply") return `${job.title} at ${job.company} looks worth a serious application. The deeper read suggests good fit, acceptable risk, and enough clarity to justify tailored effort.`;
      if (verdict === "high_risk") return "Deep Scan found risk indicators that should be resolved before sharing personal details, completing tests, or speaking outside official channels.";
      if (verdict === "skip") return "Deep Scan suggests this role is unlikely to repay the application effort unless there is a strong strategic reason to pursue it.";
      if (scores.salaryRealism < 55) return "Deep Scan sees possible value, but salary realism and missing commercial detail need to be clarified before investing application time.";
      return "Deep Scan found a mixed role. Treat it as worth a targeted question round before deciding whether to apply.";
    }
    if (verdict === "apply") return `${job.title} at ${job.company} looks worth applying to. Fit, safety, and role clarity are all strong.`;
    if (verdict === "high_risk") return "This role has risk indicators that should be checked before sharing personal details or applying.";
    if (verdict === "skip") return "This role appears to be a weak fit against the applicant profile or job quality signals.";
    if (scores.salaryRealism < 55) return "This could be worth exploring, but salary realism is a concern.";
    return "This role has a mixed profile. Review the flags before deciding whether to apply.";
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
        return `Apply with a tailored CV, a short evidence-led cover note, and a salary question ready. ${skillAdvice}`;
      }
      if (verdict === "high_risk") return "Pause before applying. Verify employer identity, salary, contract status, and official application route first.";
      if (verdict === "skip") return "Do not spend a full application on this unless a referral, unusually strong employer interest, or a strategic career angle changes the expected value.";
      if (scores.salaryRealism < 55) return "Ask salary and flexibility questions before writing a tailored application. If they avoid specifics, preserve credits and time.";
      return "Send a short clarifying message first, then apply only if the answers improve salary, scope, and fit confidence.";
    }
    if (verdict === "apply") return "Apply if the role matches your current search priorities.";
    if (verdict === "high_risk") return "Do not share sensitive information until the employer identity and application path are verified.";
    if (verdict === "skip") return "Only apply if there is a specific strategic reason, such as a referral or unusually strong company interest.";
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
      decisionSummary: scores.scamRisk < 55 ? "Skip until risk signals are resolved." : scores.cvFit >= 70 ? "Apply now with a tailored CV." : "Apply only if the missing information improves.",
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

  root.RoleCheckShared = {
    PLAN_LIMITS,
    SCAN_COSTS,
    RESCAN_COST,
    DEV_CREDITS_ACCESS_CODE,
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
    clamp
  };
})();
