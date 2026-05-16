(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);
  const PLAN_CONFIG = {
    free: {
      key: "free",
      displayName: "Free",
      paid: false,
      lifetimeCredits: 8
    },
    starter: {
      key: "starter",
      displayName: "Starter",
      paid: true,
      weeklyCredits: 30
    },
    plus: {
      key: "plus",
      displayName: "Plus",
      paid: true,
      weeklyCredits: 60
    },
    pro: {
      key: "pro",
      displayName: "Pro",
      paid: true,
      weeklyCredits: 100
    },
    beta_pro: {
      key: "beta_pro",
      displayName: "Early Access Pro",
      paid: false,
      trialDays: 7,
      weeklyCredits: 50
    }
  };
  const LEGACY_PLAN_KEY_MAP = {
    sprint: "pro"
  };
  const PLAN_LIMITS = {
    free: PLAN_CONFIG.free.lifetimeCredits,
    starter: PLAN_CONFIG.starter.weeklyCredits,
    beta_pro: PLAN_CONFIG.beta_pro.weeklyCredits,
    plus: PLAN_CONFIG.plus.weeklyCredits,
    pro: PLAN_CONFIG.pro.weeklyCredits
  };

  const PRODUCTION_APP_URL = "https://rolesift.com";
  const LEGACY_PRODUCTION_APP_URLS = [`https://${"role" + "check"}-five.vercel.app`];
  const LOCAL_DEV_APP_URL = "http://127.0.0.1:4173";

  const SCAN_COSTS = {
    quick: 2,
    full_cv: 5,
    full: 5,
    deep: 10
  };

  const RESCAN_COST = 0;
  const MAX_SCAN_JOB_TEXT_CHARS = 28_000;
  const MAX_SCAN_JOB_BODY_CHARS = 26_000;
  const JOB_TEXT_NOISE_PATTERN = /^(?:see more|show more|show less|apply now|easy apply|save|saved|share|follow|sign in|join now|cookie|cookies|privacy|terms|recommended jobs|similar jobs|people also viewed|jobs you may be interested in|promoted|report this job|set alert|job alert|views?|applicants?|connections?|premium|try premium|message|connect)$/i;
  const JOB_TEXT_IMPORTANT_PATTERN = /responsibilit|requirement|qualification|skills?|experience|salary|benefit|about (?:the )?(?:role|job|company)|what you(?:'|’)ll do|what we(?:'|’)re looking for|you will|deadline|location|start date|start|intake|graduate|intern|placement|training|application|selection|visa|right to work|hybrid|remote|on-site|onsite/i;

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
    plan: "free",
    planSchemaVersion: 2
  };

  const DEFAULT_PERMISSIONS = {};
  const LOCAL_BACKEND_PERMISSION_PATTERN = /^http:\/\/(?:localhost|127\.0\.0\.1)\//i;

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

  function normalizePlanKey(plan) {
    const cleanPlan = String(plan || "free").trim().toLowerCase();
    const mappedPlan = LEGACY_PLAN_KEY_MAP[cleanPlan] || cleanPlan;
    return Object.prototype.hasOwnProperty.call(PLAN_CONFIG, mappedPlan) ? mappedPlan : "free";
  }

  function planDisplayName(plan) {
    return PLAN_CONFIG[normalizePlanKey(plan)]?.displayName || PLAN_CONFIG.free.displayName;
  }

  function extensionAllowsDeveloperBackendControls(manifest) {
    const source = manifest && typeof manifest === "object" ? manifest : {};
    const permissions = [
      ...(Array.isArray(source.host_permissions) ? source.host_permissions : []),
      ...((Array.isArray(source.content_scripts) ? source.content_scripts : [])
        .flatMap((script) => Array.isArray(script?.matches) ? script.matches : []))
    ];
    return permissions.some((pattern) => LOCAL_BACKEND_PERMISSION_PATTERN.test(String(pattern || "")));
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

  function jobTextFromJob(job = {}) {
    return prepareJobTextForScan(job).text;
  }

  function prepareJobTextForScan(job = {}, options = {}) {
    const safeJob = job && typeof job === "object" && !Array.isArray(job) ? job : {};
    const maxChars = clampNumber(options.maxChars, 4_000, MAX_SCAN_JOB_TEXT_CHARS, MAX_SCAN_JOB_TEXT_CHARS);
    const maxBodyChars = Math.max(1_000, Math.min(maxChars - 1_200, MAX_SCAN_JOB_BODY_CHARS));
    if (safeJob.scanText && typeof safeJob.scanText === "string") {
      const preparedScanText = prepareJobAdvertBody(safeJob.scanText, { maxChars });
      return {
        text: preparedScanText.text,
        source: safeJob.scanTextMeta?.source || "prepared",
        wasTruncated: Boolean(safeJob.scanTextMeta?.wasTruncated || preparedScanText.wasTruncated),
        confidence: safeJob.scanTextMeta?.confidence || "high",
        originalLength: Number(safeJob.scanTextMeta?.originalLength || preparedScanText.originalLength || preparedScanText.text.length),
        finalLength: preparedScanText.text.length,
        extractionTimedOut: Boolean(safeJob.scanTextMeta?.extractionTimedOut)
      };
    }
    const candidates = [
      safeJob.description,
      safeJob.descriptionText,
      safeJob.rawText,
      safeJob.rawExtractedText,
      safeJob.requirementsText,
      safeJob.applicationProcessText
    ]
      .map(cleanText)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const bestListingText = candidates.find((text) => text.length >= 40) || candidates[0] || "";
    const body = prepareJobAdvertBody(bestListingText, { maxChars: maxBodyChars });
    const parts = [
      safeJob.title || safeJob.jobTitle ? `Job title: ${cleanText(safeJob.title || safeJob.jobTitle)}` : "",
      safeJob.company || safeJob.companyName ? `Company: ${cleanText(safeJob.company || safeJob.companyName)}` : "",
      safeJob.location ? `Location: ${cleanText(safeJob.location)}` : "",
      safeJob.salaryRange || safeJob.salary ? `Salary: ${cleanText(safeJob.salaryRange || safeJob.salary)}` : "",
      safeJob.jobType || safeJob.contractType ? `Job type: ${cleanText(safeJob.jobType || safeJob.contractType)}` : "",
      safeJob.deadline ? `Deadline: ${cleanText(safeJob.deadline)}` : "",
      body.text ? `Job description:\n${body.text}` : ""
    ].filter(Boolean);
    const finalText = truncateJobAdvertText(cleanText(parts.join("\n")), maxChars);
    const source = safeJob.extractorId?.includes("selection")
      ? "selection"
      : safeJob.extractorId?.includes("fallback")
        ? "heuristic-visible-text"
        : "known-selector";
    return {
      text: finalText.text,
      source,
      wasTruncated: Boolean(body.wasTruncated || finalText.wasTruncated),
      confidence: body.confidence,
      originalLength: Math.max(body.originalLength, finalText.originalLength),
      finalLength: finalText.text.length,
      extractionTimedOut: false
    };
  }

  function prepareJobAdvertBody(text = "", options = {}) {
    const maxChars = clampNumber(options.maxChars, 1_000, MAX_SCAN_JOB_BODY_CHARS, MAX_SCAN_JOB_BODY_CHARS);
    const normalized = dedupeJobAdvertText(stripJobPageNoise(text));
    const truncated = truncateJobAdvertText(normalized, maxChars);
    return {
      ...truncated,
      confidence: confidenceForPreparedJobText(normalized, truncated.wasTruncated)
    };
  }

  function stripJobPageNoise(text = "") {
    const cleaned = cleanText(text)
      .replace(/\b(?:This website uses cookies|Accept all cookies|Reject all cookies|Manage preferences)\b.*?(?=\n|$)/gi, "")
      .replace(/\b(?:Sign in|Join now) to view.*?(?=\n|$)/gi, "")
      .replace(/\bSimilar jobs\b[\s\S]{0,1200}$/i, "")
      .replace(/\bRecommended jobs\b[\s\S]{0,1200}$/i, "");
    return cleanText(cleaned);
  }

  function dedupeJobAdvertText(text = "") {
    const lines = String(text || "")
      .replace(/\r/g, "\n")
      .split(/\n+/)
      .map((line) => cleanText(line))
      .filter(Boolean);
    const seen = new Set();
    const kept = [];
    for (const line of lines) {
      if (JOB_TEXT_NOISE_PATTERN.test(line)) continue;
      const key = line.toLowerCase().replace(/[^a-z0-9£$€%]+/g, " ").trim();
      if (!key || (key.length < 4 && !/\d/.test(key))) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(line);
    }
    return cleanText(kept.join("\n"));
  }

  function truncateJobAdvertText(text = "", maxChars = MAX_SCAN_JOB_BODY_CHARS) {
    const clean = cleanText(text);
    const safeMax = Math.max(1_000, Number(maxChars || MAX_SCAN_JOB_BODY_CHARS));
    if (clean.length <= safeMax) {
      return { text: clean, wasTruncated: false, originalLength: clean.length };
    }
    const prefixBudget = Math.max(1_200, Math.floor(safeMax * 0.48));
    const prefix = trimAtTextBoundary(clean.slice(0, prefixBudget));
    const selected = [];
    const seen = new Set(prefix.toLowerCase().split(/\n+/).map((line) => line.trim()).filter(Boolean));
    const blocks = clean
      .split(/\n{2,}|\n(?=(?:responsibilities|requirements|qualifications|benefits|about|salary|location|how to apply|application|selection|start date|deadline)\b)/i)
      .map((block) => cleanText(block))
      .filter((block) => block.length >= 40 && JOB_TEXT_IMPORTANT_PATTERN.test(block))
      .sort((a, b) => blockPriority(b) - blockPriority(a));
    let remaining = safeMax - prefix.length - 32;
    for (const block of blocks) {
      if (remaining <= 160) break;
      const key = block.toLowerCase().slice(0, 180);
      if (seen.has(key) || prefix.includes(block.slice(0, Math.min(120, block.length)))) continue;
      const next = block.length > remaining ? trimAtTextBoundary(block.slice(0, remaining)) : block;
      if (next.length < 40) continue;
      selected.push(next);
      seen.add(key);
      remaining -= next.length + 2;
    }
    const combined = cleanText([
      prefix,
      selected.length ? "Relevant later sections:" : "",
      ...selected
    ].filter(Boolean).join("\n\n"));
    return {
      text: trimAtTextBoundary(combined.slice(0, safeMax)),
      wasTruncated: true,
      originalLength: clean.length
    };
  }

  function blockPriority(block = "") {
    const lower = String(block || "").toLowerCase();
    let score = 0;
    if (/responsibilit|what you(?:'|’)ll do|you will/.test(lower)) score += 8;
    if (/requirement|qualification|skills?|experience/.test(lower)) score += 7;
    if (/salary|benefit|location|hybrid|remote|on-site|onsite|right to work|visa/.test(lower)) score += 5;
    if (/deadline|application|selection|how to apply|start date|intake/.test(lower)) score += 4;
    if (/about (?:the )?(?:role|job|company)|graduate|intern|placement|training/.test(lower)) score += 3;
    return score;
  }

  function trimAtTextBoundary(text = "") {
    const value = cleanText(text);
    if (value.length < 120) return value;
    const boundary = Math.max(
      value.lastIndexOf("\n"),
      value.lastIndexOf(". "),
      value.lastIndexOf("; "),
      value.lastIndexOf(", "),
      value.lastIndexOf(" ")
    );
    if (boundary < Math.floor(value.length * 0.72)) return value;
    return cleanText(value.slice(0, boundary + 1));
  }

  function confidenceForPreparedJobText(text = "", wasTruncated = false) {
    const length = String(text || "").length;
    if (length > 900 && JOB_TEXT_IMPORTANT_PATTERN.test(text) && !wasTruncated) return "high";
    if (length > 500 && JOB_TEXT_IMPORTANT_PATTERN.test(text)) return "medium";
    return "low";
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, Math.round(number)));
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
    const description = cleanText(
      [overrides.description, rawText]
        .map(cleanText)
        .filter(Boolean)
        .sort((a, b) => b.length - a.length)[0] || ""
    );
    const combined = `${overrides.title || ""}\n${overrides.company || ""}\n${overrides.location || ""}\n${rawText}`;
    const sourceUrl = overrides.sourceUrl || overrides.pageUrl || (typeof location !== "undefined" ? location.href : "");
    const pageUrl = overrides.pageUrl || sourceUrl;
    const title = cleanText(overrides.title || overrides.jobTitle) || "Unknown role";
    const company = cleanText(overrides.company || overrides.companyName) || "Unknown company";
    const locationText = cleanText(overrides.location) || "Unknown location";
    const salaryRange = cleanText(overrides.salaryRange || overrides.salary) || extractSalary(combined);
    const jobType = cleanText(overrides.jobType) || overrides.contractType || inferContractType(combined);

    return {
      sourceSite: cleanText(overrides.sourceSite) || sourceSiteFromUrl(sourceUrl),
      sourceLabel: cleanText(overrides.sourceLabel) || sourceLabelFromSite(overrides.sourceSite || sourceSiteFromUrl(sourceUrl)),
      pageUrl,
      jobTitle: title,
      companyName: company,
      salary: salaryRange,
      deadline: cleanText(overrides.deadline) || "",
      jobType,
      descriptionText: description,
      requirementsText: cleanText(overrides.requirementsText) || "",
      applicationProcessText: cleanText(overrides.applicationProcessText) || "",
      rawExtractedText: rawText,
      extractionConfidence: normalizeExtractionConfidence(overrides.extractionConfidence),
      extractionWarnings: normalizeExtractionWarnings(overrides.extractionWarnings),
      title,
      company,
      location: locationText,
      salaryRange,
      contractType: overrides.contractType || inferContractType(combined),
      remoteSignal: overrides.remoteSignal || inferRemoteSignal(combined),
      description,
      benefits: overrides.benefits || inferBenefits(combined),
      requiredSkills: overrides.requiredSkills || extractSkills(combined),
      yearsExperience: overrides.yearsExperience || inferYearsExperience(combined),
      applicationUrl: overrides.applicationUrl || pageUrl,
      postingAge: cleanText(overrides.postingAge) || "",
      recruiterSignals: overrides.recruiterSignals || [],
      sourceUrl,
      rawText,
      extractedAt: Date.now(),
      extractorId: overrides.extractorId || "unknown"
    };
  }

  function sourceSiteFromUrl(value) {
    try {
      const host = new URL(value || "").hostname.replace(/^www\./i, "").toLowerCase();
      if (host.includes("linkedin.com")) return "linkedin";
      if (host.includes("google.")) return "google_jobs";
      if (host.includes("brightnetwork.co.uk")) return "brightnetwork";
      if (host.includes("targetjobs.co.uk")) return "targetjobs";
      if (host.includes("prospects.ac.uk")) return "prospects";
      if (host.includes("milkround.com")) return "milkround";
      return host || "unknown";
    } catch {
      return "unknown";
    }
  }

  function sourceLabelFromSite(value) {
    const site = String(value || "").toLowerCase();
    return {
      linkedin: "LinkedIn",
      google_jobs: "Google Jobs",
      brightnetwork: "Bright Network",
      targetjobs: "targetjobs",
      prospects: "Prospects",
      milkround: "Milkround"
    }[site] || "Job listing";
  }

  function normalizeExtractionConfidence(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return null;
    return Math.max(0, Math.min(1, numeric));
  }

  function normalizeExtractionWarnings(value) {
    if (!Array.isArray(value)) return [];
    return unique(value.map(cleanText)).slice(0, 8);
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
    const hasClearRole = textContainsAny(lower, ["responsibilities", "requirements", "you will", "what you'll do"]);
    if (hasClearRole) positives.push("Responsibilities and requirements are described.");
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
      scores.cvFit >= 70 ? "CV evidence appears aligned with the active job posting requirements." : "CV fit needs proof or bridging before applying.",
      scores.salaryRealism >= 70 ? "Salary signal is usable for application triage." : "Salary or compensation clarity is weak.",
      flags[0]?.title || positives[0] || "Role quality needs a closer read."
    ]).slice(0, 3);
    const cvPositioningBullets = scanType === "quick" ? [] : unique([
      matchedSkills.length ? `Lead with evidence around ${matchedSkills.slice(0, 3).join(", ")}.` : "Lead with measurable outcomes that map to the role responsibilities.",
      missingSkills.length ? `Address gaps directly: ${missingSkills.slice(0, 3).join(", ")}.` : "Keep the CV focused on role outcomes rather than a generic skill list.",
      "Use one short application angle that connects your profile to the job's first-90-day needs."
    ]);
    const briefTailoringPlan = scanType === "quick" ? unique([
      matchedSkills.length ? `Lead with visible overlap around ${matchedSkills.slice(0, 2).join(", ")}.` : "Lead with the strongest evidence that matches the role's visible responsibilities.",
      missingSkills.length ? `If accurate, make evidence for ${missingSkills.slice(0, 2).join(", ")} easier to see.` : "Keep the CV opening specific to this role rather than generic motivation.",
      scores.salaryRealism < 55 ? "Check salary or compensation before spending heavy tailoring time." : "Use one measurable example that proves the main role requirement."
    ]).slice(0, 3) : [];
    const summaryCautions = unique([
      flags[0]?.title ? `${flags[0].title}: ${flags[0].detail || "Check this before applying."}` : "",
      missing[0] ? `Not visible: ${missing[0]}` : "",
      scores.salaryRealism < 55 ? "Salary or compensation clarity is weak." : "",
      scores.roleExpectationClarity < 55 ? "Role responsibilities may need clarification." : "",
      scores.cvFit < 55 ? "Visible CV-to-role fit needs stronger proof." : ""
    ]).slice(0, 3);
    const screeningRisks = scanType === "quick" ? [] : buildScreeningRisks(job, profile, {
      hasSalary,
      hasClearContract,
      matchedSkills,
      missingSkills,
      flags
    });
    const cvEmphasis = scanType === "quick" ? [] : buildCvEmphasis(job, profile, {
      matchedSkills,
      missingSkills,
      hasClearRole
    });
    const plusAnalysis = scanType === "quick" ? null : buildPlusAnalysis(verdict, job, profile, scores, {
      flags,
      missing,
      matchedSkills,
      missingSkills,
      screeningRisks,
      cvEmphasis,
      hasClearRole
    });
    const applicationStrategyPlan = scanType === "deep" ? buildApplicationStrategyPlan(verdict, job, profile, {
      scores,
      missing,
      missingSkills,
      questions
    }) : null;
    const proStrategy = scanType === "deep" ? buildProStrategy(verdict, job, profile, scores, {
      flags,
      missing,
      matchedSkills,
      missingSkills,
      questions,
      plusAnalysis
    }) : null;

    const result = {
      scanType,
      overallVerdict: verdict,
      overallScore: clamp(average),
      fitBand: getFitBand({ overallScore: clamp(average), overallVerdict: verdict }, verdict),
      confidence: job.description.length > 500 ? "medium" : "low",
      summary: buildSummary(verdict, job, scores, scanType),
      calibration: {
        scoreRationale: "Local fallback calibration balances role clarity, safety, CV overlap, and whether gaps look like blockers or trainable issues.",
        hardBlockers: flags
          .filter((item) => item.severity === "high")
          .map((item) => item.title)
          .slice(0, scanType === "quick" ? 2 : 5),
        strongRequirements: matchedSkills.slice(0, scanType === "quick" ? 2 : 5),
        trainableGaps: missingSkills.slice(0, scanType === "quick" ? 2 : 5),
        niceToHaves: missing.slice(0, scanType === "quick" ? 2 : 4),
        transferableEvidence: matchedSkills.slice(0, scanType === "quick" ? 2 : 5),
        recruiterRealityCheck: scanType === "quick" ? [] : missingSkills.slice(0, 4).map((skill) => ({
          gap: skill,
          category: "trainable_gap",
          recruiterImpact: missingSkills.length >= 3 ? "medium" : "low",
          reasoning: "The fallback scan treats this as a visible gap to address, not a hard blocker unless the listing makes it mandatory.",
          mitigation: "Bridge it with adjacent evidence if accurate, or ask whether it is essential."
        }))
      },
      scores,
      flags,
      topReasons,
      summaryCautions,
      briefTailoringPlan,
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
      screeningRisks,
      cvEmphasis,
      lockedPreviews: scanType === "quick" ? defaultLockedPreviews() : [],
      plusAnalysis,
      proStrategy,
      upgradePrompt: scanType === "quick"
        ? "Need more certainty? A Plus scan can show your rejection risks and recruiter red flags."
        : scanType === "full"
          ? "Want the full application strategy? Pro can show how to position your CV and what the recruiter likely cares about."
          : "",
      applicationStrategyPlan,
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

  function buildScreeningRisks(job, profile, context) {
    const risks = [];
    if (context.missingSkills.length) {
      risks.push({
        risk: "Visible skill gap",
        why_it_matters: `The listing appears to ask for ${context.missingSkills.slice(0, 3).join(", ")}, but those are not clearly evidenced in the saved profile.`,
        severity: context.missingSkills.length >= 3 ? "high" : "medium",
        evidence: {
          profile: "Saved profile does not clearly evidence these skills",
          job: context.missingSkills.slice(0, 3).join(", ")
        }
      });
    }
    if (!context.hasSalary) {
      risks.push({
        risk: "Salary is not visible",
        why_it_matters: "Hidden salary makes it harder to judge whether a tailored application is worth the time.",
        severity: "medium",
        evidence: { profile: cleanText(profile.targetSalary ? `Target salary ${profile.targetSalary}` : ""), job: "No clear salary range detected" }
      });
    }
    if (!context.hasClearContract) {
      risks.push({
        risk: "Contract type is unclear",
        why_it_matters: "A vague contract signal can hide fixed-term, commission-heavy, or non-standard work arrangements.",
        severity: "medium",
        evidence: { profile: cleanText(profile.preferredContractType || ""), job: "No clear contract type detected" }
      });
    }
    const highFlag = context.flags.find((item) => item.severity === "high");
    if (highFlag) {
      risks.push({
        risk: highFlag.title,
        why_it_matters: highFlag.detail,
        severity: "high",
        evidence: { profile: "", job: highFlag.category }
      });
    }
    if (!risks.length) {
      risks.push({
        risk: "No major screening risks visible",
        why_it_matters: "No clear profile-vs-job blocker was visible from the available saved profile and listing information.",
        severity: "low",
        evidence: { profile: "", job: "" }
      });
    }
    return risks.slice(0, 4);
  }

  function buildCvEmphasis(job, profile, context) {
    const points = [];
    if (context.matchedSkills.length) {
      points.push({
        point: `Bring forward evidence around ${context.matchedSkills.slice(0, 3).join(", ")}`,
        reason: "These are visible overlap points between the saved profile and the listing.",
        source: "both"
      });
    }
    if (context.hasClearRole) {
      points.push({
        point: "Use examples that map to the listed responsibilities",
        reason: "The role gives enough responsibility detail to make a generic CV weaker than targeted evidence.",
        source: "job"
      });
    }
    if (profile.careerGoals) {
      points.push({
        point: "Connect the application to your stated career direction",
        reason: "This helps make the role choice feel intentional rather than opportunistic.",
        source: "profile"
      });
    }
    if (context.missingSkills.length) {
      points.push({
        point: "Address missing requirements honestly",
        reason: `If accurate, add evidence for ${context.missingSkills.slice(0, 2).join(" and ")}; otherwise avoid claiming them.`,
        source: "both"
      });
    }
    if (!points.length) {
      points.push({
        point: "Lead with measurable outcomes",
        reason: "The scan did not find enough specific overlap, so concrete results will matter more than generic claims.",
        source: "profile"
      });
    }
    return points.slice(0, 5);
  }

  function defaultLockedPreviews() {
    return [
      { title: "Recruiter Red Flags", teaser: "Plus can show what a recruiter may question." },
      { title: "Biggest Rejection Risk", teaser: "Plus can identify the main reason this may be deprioritised." },
      { title: "Application ROI", teaser: "Plus can estimate whether the effort is likely worth it." },
      { title: "Tailoring Heatmap", teaser: "Pro can rank what to strengthen before applying." },
      { title: "Hidden Role Reality", teaser: "Pro can translate what the role likely involves day to day." }
    ];
  }

  function buildPlusAnalysis(verdict, job, profile, scores, context) {
    const recruiterRedFlags = unique([
      context.missingSkills.length ? `Missing or weak evidence for ${context.missingSkills.slice(0, 2).join(" and ")}.` : "",
      context.flags[0]?.title ? `${context.flags[0].title}: ${context.flags[0].detail}` : "",
      Number(scores.cvFit) < 60 ? "The profile-to-role match may not look competitive without stronger proof." : "",
      !context.hasClearRole ? "The listing does not make role scope very concrete." : ""
    ]).filter(Boolean).slice(0, 4);
    const biggestRisk = context.screeningRisks[0]
      ? {
        risk: context.screeningRisks[0].risk,
        reasoning: context.screeningRisks[0].why_it_matters,
        severity: context.screeningRisks[0].severity
      }
      : {
        risk: verdict === "apply" ? "Evidence may still need sharper positioning" : "Competitiveness is uncertain",
        reasoning: "The scan needs role-specific proof to judge likely screening strength.",
        severity: verdict === "skip" ? "high" : "medium"
      };
    const effortLevel = verdict === "apply" ? "High" : verdict === "skip" ? "Low" : "Medium";
    const roiScore = clamp(Math.round((scores.cvFit + scores.careerValue + scores.roleExpectationClarity + scores.scamRisk) / 40), 1, 10);
    return {
      recruiterRedFlags,
      biggestRejectionRisk: biggestRisk,
      effortRecommendation: {
        level: effortLevel,
        recommended_time_investment: effortLevel === "High" ? "35-50 minutes if this is a priority role." : effortLevel === "Low" ? "5-10 minutes only if a key blocker changes." : "15-30 minutes to clarify the main uncertainty first.",
        reasoning: "Effort recommendation balances active job posting fit, risk, clarity, and likely competitiveness."
      },
      applicationRoi: {
        score: roiScore,
        reasoning: "ROI reflects fit quality, likely effort, career value, and visible risk."
      },
      roleStyleMatch: {
        tags: unique([
          /client|customer|stakeholder/i.test(`${job.title} ${job.description} ${job.rawText}`) ? "client-facing" : "",
          /target|quota|kpi|sales/i.test(`${job.title} ${job.description} ${job.rawText}`) ? "KPI-heavy" : "",
          /startup|scaleup|fast-paced/i.test(`${job.title} ${job.description} ${job.rawText}`) ? "startup-like" : "structured",
          job.remoteSignal === "remote" ? "remote" : job.remoteSignal === "hybrid" ? "hybrid" : ""
        ]).filter(Boolean).slice(0, 6),
        summary: "Role style is inferred from the active job posting tone and requirements, not external company research."
      },
      whatToEmphasise: context.cvEmphasis
    };
  }

  function buildProStrategy(verdict, job, profile, scores, context) {
    const strongEvidence = context.matchedSkills.length
      ? `Evidence around ${context.matchedSkills.slice(0, 3).join(", ")}.`
      : "Measurable experience that maps to the role requirements.";
    const mainGap = context.missingSkills[0] || context.missing[0] || "the clearest role-specific requirement";
    return {
      hiddenRoleReality: /sales|development representative|sdr|business development/i.test(`${job.title} ${job.description}`)
        ? "The role likely involves repeated outreach, pipeline discipline, and handling rejection, not just general communication."
        : "The role likely rewards direct evidence against the listed responsibilities more than broad enthusiasm.",
      recruiterPriorities: unique([
        "Proof that the candidate can handle the main day-to-day responsibilities.",
        "Evidence that reduces training or screening risk.",
        context.missingSkills.length ? `Confidence around ${context.missingSkills.slice(0, 2).join(" and ")}.` : "Clear motivation for this specific role."
      ]).slice(0, 5),
      shortlistReasons: unique([
        context.matchedSkills.length ? `The profile shows ${context.matchedSkills.slice(0, 3).join(", ")}.` : "",
        Number(scores.roleExpectationClarity) >= 70 ? "The listing gives enough detail to tailor directly." : "",
        Number(scores.careerValue) >= 70 ? "The role appears to have useful career value." : ""
      ]).filter(Boolean).slice(0, 4),
      rejectionReasons: unique([
        context.missingSkills.length ? `Missing evidence for ${context.missingSkills.slice(0, 3).join(", ")}.` : "",
        context.flags[0]?.title || "",
        Number(scores.cvFit) < 55 ? "The saved profile may not look competitive enough without stronger proof." : ""
      ]).filter(Boolean).slice(0, 4),
      tailoringPriorityHeatmap: [
        { area: "Role-specific evidence", priority: "Critical", reason: strongEvidence },
        { area: "Main gap", priority: "Important", reason: `Address ${mainGap} honestly if accurate.` },
        { area: "Generic motivation", priority: "Low Priority", reason: "Keep this short unless it supports direct role fit." }
      ],
      mostImportantMissingCvLine: `Add or strengthen one line proving ${mainGap}, if accurate.`,
      applicationStrategy: {
        positioningAngle: verdict === "apply"
          ? "Position as a low-risk candidate with clear evidence for the role's core work."
          : "Position around the strongest overlap, but do not overinvest until the main blocker is clarified.",
        cvBulletIdeas: [
          `Led with ${strongEvidence}`,
          `Quantified impact or ownership tied to ${job.title || "the target role"}.`,
          `Addressed ${mainGap} with honest evidence rather than keyword stuffing.`
        ],
        linkedinMessageAngle: "Ask a short clarifying question about the main blocker before investing in heavy tailoring."
      },
      finalDecision: {
        decision: verdict === "apply" ? "Apply With Tailoring" : verdict === "skip" ? "Skip" : "Only Apply If Interested",
        confidence: Number(scores.roleExpectationClarity) >= 70 ? "High" : "Medium",
        reasoning: buildApplicationAdvice(verdict, "deep", scores, context.missingSkills)
      }
    };
  }

  function buildApplicationStrategyPlan(verdict, job, profile, context) {
    const hasHighRisk = context.scores.scamRisk < 55;
    const strategyLabel = hasHighRisk
      ? "clarify_first"
      : verdict === "apply"
        ? "light_tailor"
        : verdict === "skip"
          ? "deprioritise"
          : "clarify_first";
    return {
      strategy_label: strategyLabel,
      strategy_title: {
        quick_apply: "Quick apply with light tailoring",
        light_tailor: "Lightly tailor around the strongest overlap",
        tailor_heavily: "Tailor heavily if this is a priority role",
        clarify_first: "Clarify the main uncertainty first",
        deprioritise: "Deprioritise unless the blocker changes"
      }[strategyLabel],
      summary: buildApplicationAdvice(verdict, "deep", context.scores, context.missingSkills),
      recommended_time_investment: verdict === "apply"
        ? "30-45 minutes if the role remains aligned."
        : "10-15 minutes to clarify first; 45-60 minutes only if the answer improves.",
      steps: unique([
        context.missing.length ? `Clarify ${context.missing.slice(0, 2).join(" and ")} before tailoring heavily.` : "",
        context.missingSkills.length ? `If applying, bridge ${context.missingSkills.slice(0, 2).join(" and ")} with honest evidence if you have it.` : "",
        "Lead with the profile evidence that most directly matches the role requirements.",
        "Stop if salary, contract type, seniority, or application route remains too vague."
      ]).slice(0, 5),
      recruiter_questions: unique(context.questions).slice(0, 3)
    };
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
    const scanType = String(safeResult.scanType || "").toLowerCase();
    const isQuick = scanType === "quick";
    const verdict = getDecisionVerdict(safeResult);
    const topReasons = buildTopReasons(safeResult, verdict);
    const biggestBlocker = getBiggestBlocker(safeResult, verdict);
    const summaryCautions = buildSummaryCautions(safeResult, verdict, biggestBlocker);
    const briefTailoringPlan = buildBriefTailoringPlan(safeResult, verdict, biggestBlocker);
    const confidenceLevel = getConfidenceLevel(safeResult, job);
    return {
      ...safeResult,
      decisionVerdict: verdict,
      decisionLabel: getDecisionLabel(verdict),
      starterDecisionLabel: getStarterDecisionLabel(safeResult, verdict),
      fitBand: getFitBand(safeResult, verdict),
      planBadge: scanPlanBadge(scanType),
      verdictExplanation: getVerdictExplanation(safeResult, verdict),
      recommendedNextStep: getRecommendedNextStep(safeResult, verdict),
      topReasons,
      biggestBlocker,
      summaryCautions,
      briefTailoringPlan: isQuick ? briefTailoringPlan : arrayOfText(safeResult.briefTailoringPlan || safeResult.brief_tailoring_plan, 3),
      howToImproveFit: buildHowToImproveFit(safeResult, verdict, biggestBlocker),
      timeWorthiness: getTimeWorthiness(verdict),
      estimatedTimeSaved: getEstimatedTimeSaved(verdict),
      confidenceLevel,
      lockedPreviews: isQuick ? normalizeLockedPreviews(safeResult.lockedPreviews) : [],
      screeningRisks: isQuick ? [] : Array.isArray(safeResult.screeningRisks) ? safeResult.screeningRisks : [],
      cvEmphasis: isQuick ? [] : Array.isArray(safeResult.cvEmphasis) ? safeResult.cvEmphasis : [],
      applicationStrategyPlan: scanType === "deep" ? safeResult.applicationStrategyPlan || null : null,
      graduateFitBreakdown: isQuick ? [] : buildGraduateFitBreakdown(safeResult, job, profile, verdict)
    };
  }

  function getDecisionVerdict(result) {
    const verdict = String(result?.decisionVerdict || result?.overallVerdict || "").toLowerCase();
    if (verdict === "apply" || verdict === "strong_fit" || verdict === "strong fit" || verdict === "competitive_fit" || verdict === "competitive fit" || verdict === "high_potential") return "apply";
    if (verdict === "skip" || verdict === "high_risk" || verdict === "avoid" || verdict === "poor_fit" || verdict === "poor fit" || verdict === "low_fit" || verdict === "low fit" || verdict === "low_potential") return "skip";
    if (verdict === "maybe" || verdict === "partial_fit" || verdict === "partial fit" || verdict === "possible_fit" || verdict === "possible fit" || verdict === "stretch_fit" || verdict === "stretch fit" || verdict === "needs_review") return "maybe";

    const decision = String(result?.decision || result?.starterDecisionLabel || result?.decisionLabel || result?.shouldApply?.decision || "").toLowerCase();
    if (decision.includes("high potential") || decision.includes("strong fit") || decision.includes("competitive fit")) return "apply";
    if (decision.includes("needs review") || decision.includes("partial fit") || decision.includes("possible fit") || decision.includes("stretch fit") || decision.includes("weak fit")) return "maybe";
    if (decision.includes("low potential") || decision.includes("poor fit") || decision.includes("low fit") || decision.includes("avoid")) return "skip";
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

  function getStarterDecisionLabel(result, verdict = getDecisionVerdict(result)) {
    const direct = cleanText(result?.starterDecisionLabel || result?.starterVerdictLabel || "");
    if (["High Potential", "Possible Fit", "Weak Fit", "Avoid"].includes(direct)) return direct;
    const score = Number(result?.overallScore ?? result?.fitScore);
    if (verdict === "apply") return "High Potential";
    if (verdict === "skip") return Number.isFinite(score) && score < 38 ? "Avoid" : "Weak Fit";
    return Number.isFinite(score) && score < 55 ? "Weak Fit" : "Possible Fit";
  }

  function getFitBand(result, verdict = getDecisionVerdict(result)) {
    const direct = cleanText(result?.fitBand || result?.fit_band || result?.calibration?.fitBand || result?.scoreCalibration?.fitBand).toLowerCase();
    if (direct.includes("strong")) return "Strong Fit";
    if (direct.includes("competitive")) return "Competitive Fit";
    if (direct.includes("possible")) return "Possible Fit";
    if (direct.includes("stretch")) return "Stretch Fit";
    if (direct.includes("low")) return "Low Fit";
    const score = Number(result?.overallScore ?? result?.fitScore);
    if (verdict === "skip" && Number.isFinite(score) && score < 35) return "Low Fit";
    if (!Number.isFinite(score)) return verdict === "apply" ? "Competitive Fit" : verdict === "skip" ? "Stretch Fit" : "Possible Fit";
    if (score >= 80) return "Strong Fit";
    if (score >= 65) return "Competitive Fit";
    if (score >= 50) return "Possible Fit";
    if (score >= 35) return "Stretch Fit";
    return "Low Fit";
  }

  function scanPlanBadge(scanType) {
    return {
      quick: "Quick Fit Check",
      full: "Fit + Risk Analysis",
      deep: "Full Application Strategy"
    }[String(scanType || "").toLowerCase()] || "Fit + Risk Analysis";
  }

  function normalizeLockedPreviews(value) {
    const source = Array.isArray(value) && value.length ? value : defaultLockedPreviews();
    return source
      .map((item) => {
        const object = item && typeof item === "object" && !Array.isArray(item) ? item : {};
        const title = cleanText(object.title || object.name || item);
        if (!title) return null;
        return {
          title,
          teaser: cleanText(object.teaser || object.summary || object.description || "Unlock a deeper scan to see this analysis.")
        };
      })
      .filter(Boolean)
      .slice(0, 5);
  }

  function getVerdictDisplayLabel(verdict) {
    return {
      apply: "High Potential",
      maybe: "Needs Review",
      skip: "Low Potential",
      high_risk: "Low Potential",
      strong_fit: "High Potential",
      competitive_fit: "High Potential",
      possible_fit: "Needs Review",
      stretch_fit: "Needs Review",
      low_fit: "Low Potential",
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
      if (Number(scores.cvFit) >= 70) fallback.push("Your profile appears to match the active job posting requirements.");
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

  function buildSummaryCautions(result, verdict = getDecisionVerdict(result), blocker = "") {
    const direct = arrayOfText(result?.summaryCautions || result?.summary_cautions, 3)
      .map((item) => sentenceLimit(item, 140));
    if (direct.length) return direct;

    const cautions = [];
    if (blocker && !/no single blocker/i.test(blocker)) cautions.push(blocker);

    const flags = Array.isArray(result?.flags) ? result.flags : [];
    flags.forEach((flagItem) => {
      const title = cleanText(flagItem?.title || flagItem?.risk || "");
      const detail = cleanText(flagItem?.detail || flagItem?.reason || flagItem?.summary || "");
      const text = title && detail ? `${title}: ${detail}` : title || detail;
      if (text) cautions.push(text);
    });

    const screeningRisks = Array.isArray(result?.screeningRisks)
      ? result.screeningRisks
      : Array.isArray(result?.screening_risks)
        ? result.screening_risks
        : [];
    screeningRisks.forEach((riskItem) => {
      const risk = cleanText(riskItem?.risk || riskItem?.title || "");
      const why = cleanText(riskItem?.why_it_matters || riskItem?.whyItMatters || riskItem?.summary || riskItem?.detail || "");
      const text = risk && why ? `${risk}: ${why}` : risk || why;
      if (text) cautions.push(text);
    });

    arrayOfText(result?.missingInformation || result?.missingRequirements || result?.cvGaps, 3)
      .forEach((item) => cautions.push(`Not visible: ${item}`));

    const lowest = lowestScore(result?.scores || {});
    if (lowest && Number(lowest.value) < 60) {
      cautions.push(`${lowest.label} is still uncertain in this scan.`);
    }

    if (!cautions.length && verdict === "apply") cautions.push("Still tailor the application around evidence that directly matches the role.");
    if (!cautions.length && verdict === "skip") cautions.push("Only revisit this if the main fit or clarity issue changes.");
    if (!cautions.length) cautions.push("Clarify the biggest unknown before investing heavy application time.");

    return unique(cautions)
      .map((item) => sentenceLimit(item, 140))
      .slice(0, 3);
  }

  function buildBriefTailoringPlan(result, verdict = getDecisionVerdict(result), blocker = "") {
    const direct = arrayOfText(result?.briefTailoringPlan || result?.brief_tailoring_plan, 3);
    if (direct.length) return direct;
    const suggestions = buildHowToImproveFit(result, verdict, blocker);
    if (suggestions.length) return suggestions.slice(0, 3);
    if (verdict === "apply") {
      return [
        "Lead with the strongest evidence that matches the role's visible responsibilities.",
        "Keep the CV opening specific to the role outcome rather than generic motivation."
      ];
    }
    if (verdict === "skip") {
      return [
        "Do not spend heavy tailoring time unless the blocker changes.",
        "Save effort for roles with clearer fit or stronger evidence."
      ];
    }
    return [
      "Clarify the main blocker before spending time on a full tailored application.",
      "If applying, make the strongest matching evidence visible early."
    ];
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
        "The active job posting text looks clear enough to tailor against.",
        "No single blocker outweighs the likely value of applying."
      ],
      maybe: [
        "There is enough signal to investigate, but not enough for a blind long application.",
        "One blocker should be clarified before tailoring.",
        "A short recruiter question may save a full application."
      ],
      skip: [
        "The likely application effort is higher than the active job posting fit.",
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
      fitCriterion("Experience fit", scoreLabel(scores.cvFit), comparisonSummaryForFactor("Experience fit", result, job, profile)),
      fitCriterion("Degree / subject relevance", result?.degreeRelevance || inferredDegreeRelevance(text, profile), comparisonSummaryForFactor("Degree / subject relevance", result, job, profile)),
      fitCriterion("Skills match", scoreLabel(scores.cvFit), comparisonSummaryForFactor("Skills match", result, job, profile)),
      fitCriterion("Seniority fit", seniorityFitLabel(job, profile, scores), comparisonSummaryForFactor("Seniority fit", result, job, profile)),
      fitCriterion("Application effort", applicationEffortLabel(verdict), comparisonSummaryForFactor("Application effort", result, job, profile)),
      fitCriterion("Competitiveness", competitivenessLabel(scores, verdict), comparisonSummaryForFactor("Competitiveness", result, job, profile)),
      fitCriterion("Location / right-to-work", hasRightToWork ? "Check details" : scoreLabel(scores.commuteFlexibility), comparisonSummaryForFactor("Location / right-to-work", result, job, profile)),
      fitCriterion("Start date fit", startDateFitLabel(job, profile), comparisonSummaryForFactor("Start date fit", result, job, profile)),
      fitCriterion("Deadline urgency", hasDeadline ? "Check deadline" : "Not visible", comparisonSummaryForFactor("Deadline urgency", result, job, profile)),
      fitCriterion("Transferable fit", transferableFitLabel(result), comparisonSummaryForFactor("Transferable fit", result, job, profile))
    ];
    return breakdown;
  }

  function fitCriterion(label, value, detail) {
    return { label, value: cleanText(value || "Unknown"), detail, summary: detail };
  }

  function comparisonSummaryForFactor(label, result = {}, job = {}, profile = {}) {
    const factor = canonicalFitFactor(label);
    const profileSignals = profileSignalsForBreakdown(profile);
    const jobSignals = jobSignalsForBreakdown(job);
    const matchedSkills = arrayOfText(result.cvFitNotes?.matchedSkills || result.matchedStrengths, 4);
    const missingSkills = arrayOfText(result.cvFitNotes?.missingSkills || result.missingRequirements || result.cvGaps, 4);
    const transferable = arrayOfText(result.transferableStrengths, 3);

    if (factor === "skills") {
      if (matchedSkills.length && missingSkills.length) return `Your profile evidences ${humanList(matchedSkills, 3)}, while the role also asks for ${humanList(missingSkills, 3)}.`;
      if (matchedSkills.length) return `Your profile shows ${humanList(matchedSkills, 3)}, which supports the active job posting requirements.`;
      if (missingSkills.length) return `The role asks for ${humanList(missingSkills, 3)}, but those skills are not clearly evidenced in the saved profile.`;
      return `Your saved profile shows ${humanList(profileSignals.skills, 3, "limited visible skills")}; the listing shows ${humanList(jobSignals.skills, 3, "no clear skill list")}.`;
    }
    if (factor === "experience") {
      if (profileSignals.experience.length && jobSignals.experience.length) return `Your profile shows ${humanList(profileSignals.experience, 2)}, while the listing appears to expect ${humanList(jobSignals.experience, 2)}.`;
      if (profileSignals.experience.length) return `Your profile includes ${humanList(profileSignals.experience, 2)}, but the listing does not make experience requirements very specific.`;
      if (jobSignals.experience.length) return `The listing appears to expect ${humanList(jobSignals.experience, 2)}, but your saved profile has limited comparable experience evidence.`;
      return "Experience fit is unclear because the listing or saved profile does not include enough comparable evidence.";
    }
    if (factor === "degree") {
      if (profileSignals.education && jobSignals.degree.length) return `The listing references ${humanList(jobSignals.degree, 2)}; your profile shows ${profileSignals.education}.`;
      if (profileSignals.education) return `Your profile shows ${profileSignals.education}, while the listing does not state a clear degree or subject requirement.`;
      if (jobSignals.degree.length) return `The listing references ${humanList(jobSignals.degree, 2)}, but your saved profile does not include a clear degree or subject.`;
      return "Degree relevance is not visible because neither the role nor saved profile gives enough degree-specific evidence.";
    }
    if (factor === "seniority") {
      if (profileSignals.seniority && jobSignals.seniority) return `Your profile appears ${profileSignals.seniority}, while the listing reads as ${jobSignals.seniority}.`;
      if (jobSignals.seniority) return `The listing reads as ${jobSignals.seniority}, but the saved profile does not show a clear seniority level.`;
      return "Seniority fit is unclear because the saved profile and listing do not show enough level evidence.";
    }
    if (factor === "effort") {
      if (missingSkills.length) return `A tailored application would need to address gaps such as ${humanList(missingSkills, 2)} before this looks efficient.`;
      return "Application effort depends on whether the saved evidence can be tied to the active job posting's most important requirements.";
    }
    if (factor === "competitiveness") {
      if (jobSignals.seniority || jobSignals.experience.length) return `Competitiveness is driven by visible expectations like ${humanList([jobSignals.seniority, ...jobSignals.experience].filter(Boolean), 2)} against your saved profile evidence.`;
      return "Competitiveness is not clearly evidenced from the listing, so treat this as a practical uncertainty rather than a firm ranking.";
    }
    if (factor === "location") {
      const profileLocation = humanList([profileSignals.locations, profileSignals.workAuthorisation].flat().filter(Boolean), 2, "");
      const jobLocation = humanList([jobSignals.location, jobSignals.rightToWork].flat().filter(Boolean), 2, "");
      if (profileLocation && jobLocation) return `Your profile shows ${profileLocation}, while the listing shows ${jobLocation}.`;
      if (jobLocation) return `The listing shows ${jobLocation}, but your saved profile does not include matching location or right-to-work preferences.`;
      return "Location and right-to-work fit are not visible because the saved profile or listing lacks enough information.";
    }
    if (factor === "start_date") {
      const profileStart = profileSignals.startDate;
      const jobStart = jobSignals.startDate;
      if (!profileStart.summary) return "Start date fit is unknown because no start date preference is saved in the profile.";
      if (!jobStart.summary) return "Start date fit is unknown because the listing does not mention a clear start date, intake, or urgency signal.";
      if (jobStart.immediate && profileStart.type === "available_immediately") return "The listing suggests an immediate start, and your saved profile says you are available immediately.";
      if (jobStart.immediate && ["after_graduation", "specific_date"].includes(profileStart.type)) return "Start date risk may be medium because the listing suggests an immediate start but your saved profile shows later availability.";
      return `Your saved availability is ${profileStart.summary}; the listing timing signal is ${jobStart.summary}.`;
    }
    if (factor === "deadline") {
      if (jobSignals.deadline) return `The listing includes a deadline signal: ${jobSignals.deadline}. Check timing before investing in a tailored application.`;
      return "Deadline urgency is not visible in the listing, so there is no deadline evidence to prioritise against.";
    }
    if (factor === "transferable") {
      if (transferable.length && missingSkills.length) return `Your transferable evidence includes ${humanList(transferable, 2)}, which may help bridge gaps such as ${humanList(missingSkills, 2)}.`;
      if (profileSignals.projects.length) return `Your project evidence includes ${humanList(profileSignals.projects, 2)}, but the scan needs clearer links to the role requirements.`;
      return "Transferable fit needs more evidence from projects, coursework, placements, societies, or part-time work.";
    }
    return "Not enough profile or job evidence was available to compare this factor.";
  }

  function canonicalFitFactor(label) {
    const text = cleanText(label).toLowerCase();
    if (/skill/.test(text)) return "skills";
    if (/experience/.test(text)) return "experience";
    if (/degree|subject|education/.test(text)) return "degree";
    if (/seniority|level/.test(text)) return "seniority";
    if (/effort|application/.test(text)) return "effort";
    if (/competitive|competition/.test(text)) return "competitiveness";
    if (/location|right|work|visa|sponsor/.test(text)) return "location";
    if (/start|intake|availability|graduation|course end/.test(text)) return "start_date";
    if (/deadline|urgency|closing/.test(text)) return "deadline";
    if (/transferable|coursework|project/.test(text)) return "transferable";
    return "unknown";
  }

  function profileSignalsForBreakdown(profile = {}) {
    const savedProfile = profile.jobFitProfile && typeof profile.jobFitProfile === "object"
      ? profile.jobFitProfile
      : profile.job_fit_profile && typeof profile.job_fit_profile === "object"
        ? profile.job_fit_profile
        : profile;
    const facts = savedProfile.cv_facts && typeof savedProfile.cv_facts === "object" ? savedProfile.cv_facts : savedProfile;
    const preferences = savedProfile.job_preferences && typeof savedProfile.job_preferences === "object" ? savedProfile.job_preferences : savedProfile;
    return {
      education: cleanText([facts.degree_subject, facts.education_level].filter(Boolean).join(" / ")),
      skills: unique([...arrayOfText(facts.skills, 8), ...arrayOfText(facts.tools_platforms, 6), ...arrayOfText(profile.skills, 6)]),
      experience: arrayOfText([...arrayOfText(facts.experience_summary, 4), ...arrayOfText(facts.commercial_experience, 4)], 4).map((item) => sentenceLimit(item, 90)),
      projects: arrayOfText(facts.project_experience, 3).map((item) => sentenceLimit(item, 90)),
      seniority: seniorityLabel(facts.seniority_level || profile.currentSeniority || profile.current_seniority),
      locations: arrayOfText(preferences.target_locations || profile.location ? [preferences.target_locations, profile.location].flat() : [], 3),
      workAuthorisation: cleanText(preferences.work_authorisation_summary),
      startDate: profileStartDateSignals(preferences)
    };
  }

  function jobSignalsForBreakdown(job = {}) {
    const text = cleanText([job.title, job.location, job.description, job.rawText].filter(Boolean).join("\n"));
    return {
      skills: SKILL_KEYWORDS.filter((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(text)).slice(0, 6),
      experience: unique((text.match(/\b\d+\+?\s*(?:years?|yrs?)\b[^.;\n]{0,60}/gi) || []).map(cleanText)).slice(0, 3),
      degree: unique((text.match(/\b(?:degree|bachelor'?s?|master'?s?|msc|ma|ba|bsc|stem|business|economics|engineering|computer science|marketing|finance|analytics)\b[^.;\n]{0,80}/gi) || []).map((item) => sentenceLimit(item, 90))).slice(0, 3),
      seniority: /senior|lead|principal|manager/i.test(text) ? "a senior or manager-level role" : /\b(2\+|3\+|4\+|5\+|\d+\s*years?)\b/i.test(text) ? "a role with explicit experience expectations" : /graduate|entry[- ]level|junior|internship|placement/i.test(text) ? "student, graduate, or entry-level" : "",
      location: cleanText(job.location || (text.match(/\b(London|Manchester|Birmingham|Leeds|Bristol|Remote|Hybrid|UK[- ]wide)\b/i) || [])[0] || ""),
      rightToWork: /sponsorship/i.test(text) ? "sponsorship mentioned" : /right to work|work authori[sz]ation|visa/i.test(text) ? "right-to-work or visa requirement mentioned" : "",
      deadline: sentenceLimit((text.match(/\b(?:deadline|closing date|closes|apply by)[:\s-]*[^.;\n]{0,80}/i) || [])[0] || "", 100),
      startDate: jobStartDateSignals(text)
    };
  }

  function profileStartDateSignals(preferences = {}) {
    const type = cleanText(preferences.start_availability_type || "").toLowerCase();
    const date = cleanText(preferences.earliest_start_date || preferences.graduation_or_course_end_date || "");
    const window = cleanText(preferences.preferred_start_window || "").replace(/_/g, " ");
    const summary = [type.replace(/_/g, " "), date, window].filter(Boolean).join(" · ");
    return { type, summary };
  }

  function jobStartDateSignals(text = "") {
    const clean = cleanText(text);
    const immediate = /\b(?:immediate start|start immediately|start asap|as soon as possible|urgent start)\b/i.test(clean);
    const match = clean.match(/\b(?:start date|starts|commencing|commences|graduate scheme intake|graduate intake|summer intake|autumn intake|september intake)[:\s-]*[^.;\n]{0,80}/i);
    return {
      immediate,
      summary: sentenceLimit((match && match[0]) || (immediate ? "immediate start" : ""), 100)
    };
  }

  function startDateFitLabel(job = {}, profile = {}) {
    const profileStart = profileSignalsForBreakdown(profile).startDate;
    const jobStart = jobSignalsForBreakdown(job).startDate;
    if (!profileStart.summary || !jobStart.summary) return "Unknown";
    if (jobStart.immediate && profileStart.type === "available_immediately") return "Strong";
    if (jobStart.immediate && ["after_graduation", "specific_date"].includes(profileStart.type)) return "Risk";
    return "Possible";
  }

  function humanList(items, limit = 3, fallback = "not visible") {
    const values = arrayOfText(items, limit).map((item) => sentenceLimit(item, 80)).filter(Boolean);
    if (!values.length) return fallback;
    if (values.length === 1) return values[0];
    if (values.length === 2) return `${values[0]} and ${values[1]}`;
    return `${values.slice(0, -1).join(", ")}, and ${values[values.length - 1]}`;
  }

  function seniorityLabel(value = "") {
    return {
      student: "student-level",
      recent_graduate: "recent graduate-level",
      entry_level: "entry-level",
      experienced: "experienced",
      unknown: ""
    }[String(value || "").toLowerCase()] || cleanText(value);
  }

  function escapeRegExp(value = "") {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
      ? value.map(formatResultItemText).filter(Boolean).slice(0, limit)
      : [];
  }

  function formatResultItemText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return cleanText(value);
    if (Array.isArray(value)) return value.map(formatResultItemText).filter(Boolean).join(", ");
    if (typeof value !== "object") return cleanText(value);

    const title = firstCleanText(value.point, value.title, value.risk, value.requirement, value.factor, value.name, value.text);
    const detail = firstCleanText(value.why_it_matters, value.whyItMatters, value.reason, value.summary, value.detail, value.description);
    const evidence = formatEvidenceText(value.evidence || value);
    const meta = [
      value.severity ? `Severity: ${cleanText(value.severity)}` : "",
      value.confidence ? `Confidence: ${cleanText(value.confidence)}` : "",
      value.source ? `Source: ${cleanText(value.source)}` : "",
      evidence
    ].filter(Boolean).join(". ");

    const main = title && detail && title !== detail
      ? `${title} - ${detail}`
      : title || detail;
    if (main && meta) return `${main}. ${meta}`;
    if (main) return main;
    if (meta) return meta;
    return "";
  }

  function formatEvidenceText(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    const profile = firstCleanText(value.profile, value.profileEvidence);
    const job = firstCleanText(value.job, value.jobEvidence);
    return [
      profile ? `Profile: ${profile}` : "",
      job ? `Job: ${job}` : ""
    ].filter(Boolean).join(". ");
  }

  function firstCleanText(...values) {
    for (const value of values) {
      const text = cleanText(value);
      if (text && text !== "[object Object]") return text;
    }
    return "";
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

  const exported = {
    PLAN_CONFIG,
    LEGACY_PLAN_KEY_MAP,
    PLAN_LIMITS,
    SCAN_COSTS,
    RESCAN_COST,
    PRODUCTION_APP_URL,
    LEGACY_PRODUCTION_APP_URLS,
    LOCAL_DEV_APP_URL,
    DEFAULT_PROFILE,
    DEFAULT_CREDITS,
    DEFAULT_PERMISSIONS,
    normalizePlanKey,
    planDisplayName,
    extensionAllowsDeveloperBackendControls,
    cleanText,
    getVisibleText,
    jobTextFromJob,
    prepareJobTextForScan,
    prepareJobAdvertBody,
    dedupeJobAdvertText,
    truncateJobAdvertText,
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
    getStarterDecisionLabel,
    getFitBand,
    getVerdictDisplayLabel,
    scanPlanBadge,
    getVerdictExplanation,
    getRecommendedNextStep,
    buildTopReasons,
    getBiggestBlocker,
    buildSummaryCautions,
    buildBriefTailoringPlan,
    buildHowToImproveFit,
    getTimeWorthiness,
    getEstimatedTimeSaved,
    getConfidenceLevel,
    buildGraduateFitBreakdown,
    clamp
  };
  root.RoleSiftShared = exported;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})();
