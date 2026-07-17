(function () {
  const root = typeof window !== "undefined"
    ? window
    : (typeof self !== "undefined" ? self : globalThis);

  const BAD_TITLE_EXACT = new Set([
    "0 notifications",
    "notifications",
    "jobs",
    "job",
    "linkedin jobs",
    "top job picks",
    "top job picks for you",
    "jobs & opportunities",
    "jobs and opportunities",
    "jobs opportunities",
    "job opportunities",
    "careers",
    "career page",
    "careers page",
    "career opportunities",
    "jobs page",
    "open positions",
    "open roles",
    "available roles",
    "current vacancies",
    "vacancies",
    "search",
    "search results",
    "job search",
    "home",
    "feed",
    "messages",
    "my network",
    "profile",
    "manual paste",
    "open original",
    "selected text",
    "detected job",
    "current job",
    "unknown role",
    "untitled role",
    "untitled scan",
    "pasted job description",
    "about the role",
    "about the job",
    "role overview",
    "overview",
    "job description",
    "job details",
    "who we are",
    "who you are",
    "what you'll do",
    "what you’ll do",
    "what you will do",
    "responsibilities",
    "requirements",
    "qualifications",
    "minimum requirements",
    "preferred requirements",
    "minimum qualifications",
    "preferred qualifications",
    "in-office expectations",
    "in office expectations",
    "pay and benefits"
  ]);

  const BAD_COMPANY_EXACT = new Set([
    "unknown company",
    "unknown employer",
    "company",
    "companies",
    "jobs",
    "careers",
    "notifications",
    "messages",
    "search",
    "home",
    "feed",
    "manual paste",
    "open original",
    "who we are",
    "who you are",
    "what you'll do",
    "what you’ll do",
    "what you will do",
    "responsibilities",
    "requirements",
    "qualifications",
    "minimum requirements",
    "preferred requirements",
    "minimum qualifications",
    "preferred qualifications",
    "in-office expectations",
    "in office expectations",
    "pay and benefits",
    "im interested",
    "refer a friend",
    "apply for this job"
  ]);

  const TITLE_NOISE_PATTERNS = [
    /^\d+\s+notifications?$/i,
    /^\d+\s+(?:jobs|roles|vacancies|results)\s+found$/i,
    /^(?:jobs?|roles?|vacancies|opportunities)\s*(?:&|and)\s*(?:opportunities|roles|jobs)$/i,
    /^(?:job alerts?|recommended jobs|similar jobs|people also viewed|new jobs for you|top job picks(?: for you)?|based on your profile)$/i,
    /^(?:sort by|filter by|save|saved|share|apply|apply now|easy apply)$/i,
    /^(?:sign in|join now|try premium|premium|promoted|advertisement)$/i,
    /^(?:about the role|about the job|role overview|overview|job description|job details)$/i,
    /^(?:who we are|who you are|what you(?:'|’)?ll do|what you will do|responsibilities|minimum requirements|preferred requirements|minimum qualifications|preferred qualifications|in-?office expectations|pay and benefits)$/i,
    /\b(?:responsibilities|requirements|qualifications|benefits|salary|about the role|about the job|job description)\b/i
  ];

  const COMPANY_NOISE_PATTERNS = [
    /^\d+\s+notifications?$/i,
    /^(?:sort by|filter by|save|saved|share|apply|apply now|easy apply)$/i,
    /^(?:recommended jobs|similar jobs|similar searches|people also viewed|job alerts?)$/i,
    /^(?:who we are|who you are|what you(?:'|’)?ll do|what you will do|responsibilities|requirements|qualifications|minimum requirements|preferred requirements|minimum qualifications|preferred qualifications|in-?office expectations|pay and benefits)$/i
  ];

  function cleanText(value, maxLength = 500) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, Math.max(1, Number(maxLength) || 500));
  }

  function normalizeKey(value) {
    return cleanText(value)
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9&]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripPageTitleSuffix(value) {
    return cleanText(value, 260)
      .replace(/\s*\|\s*(?:linkedin|targetjobs|bright network|prospects|milkround|indeed|greenhouse|lever|workday|careers?|jobs?|vacancies).*$/i, "")
      .replace(/\s+-\s*(?:linkedin|targetjobs|bright network|prospects|milkround|indeed|greenhouse|lever|workday|careers?|jobs?|vacancies).*$/i, "")
      .trim();
  }

  function isUsefulJobTitle(value) {
    const text = stripPageTitleSuffix(value);
    if (!text) return false;
    if (text.length > 180) return false;
    const key = normalizeKey(text);
    if (!key || BAD_TITLE_EXACT.has(key)) return false;
    if (TITLE_NOISE_PATTERNS.some((pattern) => pattern.test(text)) && text.length > 34) return false;
    if (TITLE_NOISE_PATTERNS.slice(0, 6).some((pattern) => pattern.test(text))) return false;
    if (/^\d+$/.test(key)) return false;
    if (key.split(" ").length === 1 && ["notifications", "jobs", "careers", "search"].includes(key)) return false;
    return true;
  }

  function isUsefulCompanyName(value) {
    const text = cleanText(value, 180)
      .replace(/^by\s+/i, "")
      .replace(/\s+\|\s+.*$/, "")
      .trim();
    if (!text) return false;
    if (text.length > 140) return false;
    const key = normalizeKey(text);
    if (!key || BAD_COMPANY_EXACT.has(key)) return false;
    if (COMPANY_NOISE_PATTERNS.some((pattern) => pattern.test(text))) return false;
    return true;
  }

  function sanitizeJobTitle(value) {
    const text = stripPageTitleSuffix(value);
    return isUsefulJobTitle(text) ? text.slice(0, 180) : "";
  }

  function sanitizeCompanyName(value) {
    const text = cleanText(value, 180)
      .replace(/^by\s+/i, "")
      .replace(/\s+\|\s+.*$/, "")
      .trim();
    return isUsefulCompanyName(text) ? text.slice(0, 140) : "";
  }

  function firstUsefulJobTitle(values) {
    for (const value of Array.isArray(values) ? values : Array.from(arguments)) {
      const title = sanitizeJobTitle(value);
      if (title) return title;
    }
    return "";
  }

  function firstUsefulCompanyName(values) {
    for (const value of Array.isArray(values) ? values : Array.from(arguments)) {
      const company = sanitizeCompanyName(value);
      if (company) return company;
    }
    return "";
  }

  function sanitizeJobMetadata(input = {}) {
    const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    return {
      title: firstUsefulJobTitle([
        source.job_title,
        source.jobTitle,
        source.title,
        source.role_title,
        source.roleTitle
      ]),
      company: firstUsefulCompanyName([
        source.company,
        source.company_name,
        source.companyName,
        source.employer,
        source.organization
      ])
    };
  }

  function parseJsonLdJobPostings(doc) {
    if (!doc?.querySelectorAll) return [];
    const nodes = Array.from(doc.querySelectorAll("script[type='application/ld+json']") || []);
    return nodes
      .flatMap((node) => parseJson(node.textContent || ""))
      .flatMap(flattenJsonLd)
      .filter(isJobPostingSchema);
  }

  function extractJsonLdJobMetadata(doc) {
    const posting = parseJsonLdJobPostings(doc)[0] || null;
    if (!posting) return { title: "", company: "" };
    return {
      title: firstUsefulJobTitle([posting.title, posting.name]),
      company: firstUsefulCompanyName([
        posting.hiringOrganization?.name,
        posting.organization?.name,
        posting.employerOverview?.name
      ])
    };
  }

  function parseJson(value) {
    try {
      return [JSON.parse(String(value || ""))];
    } catch {
      return [];
    }
  }

  function flattenJsonLd(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
    if (typeof value !== "object") return [];
    return [
      value,
      ...flattenJsonLd(value["@graph"]),
      ...flattenJsonLd(value.mainEntity),
      ...flattenJsonLd(value.itemListElement),
      ...flattenJsonLd(value.hasPart),
      ...flattenJsonLd(value.item)
    ];
  }

  function isJobPostingSchema(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const type = value["@type"] || value.type;
    const types = Array.isArray(type) ? type : [type];
    return types.some((item) => String(item || "").toLowerCase() === "jobposting");
  }

  const api = {
    cleanText,
    extractJsonLdJobMetadata,
    firstUsefulCompanyName,
    firstUsefulJobTitle,
    isUsefulCompanyName,
    isUsefulJobTitle,
    sanitizeCompanyName,
    sanitizeJobMetadata,
    sanitizeJobTitle
  };

  root.RoleSiftJobMetadata = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
