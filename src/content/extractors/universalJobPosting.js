(function () {
  const MAX_UNIVERSAL_RAW_TEXT_CHARS = 18_000;
  const MAX_CANDIDATE_TEXT_CHARS = 40_000;
  const MIN_DESCRIPTION_CHARS = 260;
  const ACCEPT_CONFIDENCE = 0.68;
  const MAX_CANDIDATES = 90;

  const REJECTION_MESSAGES = {
    LISTING_PAGE: "This looks like a list of jobs rather than one job posting. Open an individual job advert to scan it.",
    NON_JOB_PAGE: "This page does not look like a single job posting. Open a specific job advert and try again.",
    WEAK_EXTRACTION: "We could not extract enough job details from this page. Try opening the full job advert."
  };

  const JOB_KEYWORD_PATTERN = /apply|salary|location|responsibilit|requirement|qualification|benefits?|job description|role overview|about the role|about this role|about the job|what you(?:'|')ll do|what you will do|what we(?:'|')re looking for|experience|skills?|deadline|closing date|employment type|hybrid|remote|internship|graduate|placement|vacancy/i;
  const JOB_TITLE_PATTERN = /engineer|developer|analyst|consultant|associate|assistant|manager|designer|intern|internship|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|researcher|scientist|accountant|auditor|vacancy|role/i;
  const GENERIC_TITLE_PATTERN = /^(?:\d+\s+notifications?|jobs?|careers?|vacancies|opportunities|jobs?\s*(?:&|and)\s*opportunities|search results?|job search|open positions?|current vacancies|job alerts?|recommended jobs|similar jobs|new jobs for you|join us|join our team|available roles|all jobs)$/i;
  const LISTING_PATH_PATTERN = /(?:^|\/)(?:search|results|browse|job-search|jobs|vacancies|careers|opportunities|open-positions)(?:\/)?$/i;
  const LISTING_QUERY_PATTERN = /[?&](?:q|query|keyword|keywords|search|location|page|radius|department|category|filter|sort)=/i;

  const CANDIDATE_SELECTORS = [
    "main",
    "article",
    "[role='main']",
    "[itemtype*='JobPosting' i]",
    "[type*='JobPosting' i]",
    "[data-testid*='job-description' i]",
    "[data-testid*='description' i]",
    "[class*='job-description' i]",
    "[id*='job-description' i]",
    "[class*='jobDescription' i]",
    "[id*='jobDescription' i]",
    "[class*='posting' i]",
    "[id*='posting' i]",
    "[class*='vacancy' i]",
    "[id*='vacancy' i]",
    "[class*='job-detail' i]",
    "[id*='job-detail' i]",
    "[class*='job_content' i]",
    "[class*='job-content' i]",
    "[class*='description' i]",
    "[id*='description' i]",
    "[class*='content' i]",
    "section"
  ];

  const NOISE_SELECTORS = [
    "script",
    "style",
    "noscript",
    "svg",
    "iframe",
    "canvas",
    "nav",
    "footer",
    "aside",
    "[role='navigation']",
    "[role='contentinfo']",
    "[aria-hidden='true']",
    "[hidden]",
    "input",
    "textarea",
    "select",
    "[class*='cookie' i]",
    "[id*='cookie' i]",
    "[class*='banner' i]",
    "[id*='banner' i]",
    "[class*='advert' i]",
    "[id*='advert' i]",
    "[class*='recommend' i]",
    "[id*='recommend' i]",
    "[class*='similar' i]",
    "[id*='similar' i]",
    "[class*='related' i]",
    "[id*='related' i]",
    "[class*='comment' i]",
    "[id*='comment' i]",
    "[class*='message' i]",
    "[id*='message' i]",
    "[class*='recruiter' i]",
    "[id*='recruiter' i]",
    "[class*='profile' i]",
    "[id*='profile' i]",
    "[class*='social' i]",
    "[class*='share' i]",
    "[data-rolesift-host='true']",
    "#rolesift-extension-root",
    "#rolesift-host"
  ];

  let lastRejection = null;

  function extractJsonLdJobPosting(options = {}) {
    lastRejection = null;
    const selection = options.resolvedSelection || resolveCurrentJobSelection();
    if (selection.ambiguous) {
      return reject("WEAK_EXTRACTION", { source: "jsonld", reason: selection.reason || "selected-job-identity-ambiguous" });
    }
    const postings = readJsonLdJobPostings();
    if (!postings.length) return null;

    const listingSignals = detectListingPageSignals();
    const candidates = postings
      .map((posting) => jobFromJsonLd(posting, selection))
      .filter(Boolean)
      .filter((candidate) => !candidate.identityConflict)
      .sort((a, b) => b.identityScore - a.identityScore || b.confidence - a.confidence);
    const best = candidates[0] || null;
    if (postings.length > 1 && (!best || best.identityScore <= 0)) {
      return reject(listingSignals.strong ? "LISTING_PAGE" : "WEAK_EXTRACTION", {
        source: "jsonld",
        jsonLdPostingCount: postings.length,
        listingSignals,
        reason: "ambiguous-jobposting-identity"
      });
    }
    if (listingSignals.strong && best.identityScore < 30) {
      return reject("LISTING_PAGE", { source: "jsonld", jsonLdPostingCount: postings.length, listingSignals });
    }
    if (!best || best.descriptionText.length < MIN_DESCRIPTION_CHARS) {
      return reject("WEAK_EXTRACTION", { source: "jsonld", listingSignals });
    }
    if (best.confidence < ACCEPT_CONFIDENCE) {
      return reject("WEAK_EXTRACTION", { source: "jsonld", confidence: best.confidence, listingSignals });
    }
    return best.job;
  }

  function extractUniversalDomJob(options = {}) {
    lastRejection = null;
    const selection = options.resolvedSelection || resolveCurrentJobSelection();
    if (selection.ambiguous) {
      return reject("WEAK_EXTRACTION", { source: "universal-dom", reason: selection.reason || "selected-job-identity-ambiguous" });
    }
    if (selection.available && selection.text) {
      if (selection.text.length < MIN_DESCRIPTION_CHARS) {
        return reject("WEAK_EXTRACTION", { source: "resolved-current-job", reason: "resolved-description-too-short" });
      }
      const resolvedJob = makeJob({
        source: "resolved-current-job",
        title: cleanTitle(selection.title),
        company: cleanCompany(selection.company),
        location: cleanText(selection.location),
        descriptionText: selection.text,
        confidence: selection.confirmed ? 0.92 : 0.78,
        providerJobId: selection.providerJobId,
        selectedIdentityFingerprint: selection.fingerprint,
        warnings: selection.confirmed ? [] : ["Selected job identity has limited provider signals."],
        detectedFields: { selectedIdentitySource: selection.source || "" },
        extractorId: "resolved-current-job"
      });
      if (!resolvedJob.title || !JOB_KEYWORD_PATTERN.test(selection.text)) {
        return reject("WEAK_EXTRACTION", { source: "resolved-current-job", reason: "resolved-job-fields-weak" });
      }
      return resolvedJob;
    }
    const listingSignals = detectListingPageSignals();
    const candidates = collectDomCandidates(selection.root || document)
      .map((candidate) => scoreDomCandidate(candidate, listingSignals))
      .filter((candidate) => candidate.text.length >= MIN_DESCRIPTION_CHARS)
      .sort((a, b) => b.score - a.score);
    const best = candidates[0] || null;

    if (!best) {
      return reject(listingSignals.strong ? "LISTING_PAGE" : "NON_JOB_PAGE", { source: "universal-dom", listingSignals });
    }

    const title = cleanTitle(selection.title || readJobTitle(best.node, Boolean(selection.root)));
    const company = cleanCompany(selection.company || readJobCompany(best.node, best.text, title, Boolean(selection.root)));
    const locationText = selection.location || readJobLocation(best.node, best.text, Boolean(selection.root));
    const salary = window.RoleSiftShared.extractSalary(best.text);
    const confidence = confidenceForDomCandidate({
      text: best.text,
      title,
      company,
      location: locationText,
      salary,
      score: best.score,
      listingSignals
    });

    if (listingSignals.strong && confidence < 0.82) {
      return reject("LISTING_PAGE", { source: "universal-dom", confidence, listingSignals });
    }

    if (!JOB_KEYWORD_PATTERN.test(best.text) && !JOB_TITLE_PATTERN.test(title || "")) {
      return reject("NON_JOB_PAGE", { source: "universal-dom", confidence, listingSignals });
    }

    if (confidence < ACCEPT_CONFIDENCE) {
      return reject("WEAK_EXTRACTION", { source: "universal-dom", confidence, listingSignals });
    }

    const warnings = [];
    if (confidence < 0.78) warnings.push("Universal extraction matched this page with moderate confidence.");
    if (!company) warnings.push("Company name could not be confidently isolated.");
    if (!locationText) warnings.push("Location could not be confidently isolated.");

    return makeJob({
      source: "universal-dom",
      title: title || readDocumentTitle(),
      company,
      location: locationText,
      salary,
      descriptionText: best.text,
      confidence,
      warnings,
      detectedFields: {
        containerSelector: best.selector,
        listingSignals: listingSignals.strong ? "possible-listing-signals" : "",
        selectedIdentitySource: selection.source || ""
      },
      providerJobId: selection.providerJobId,
      selectedIdentityFingerprint: selection.fingerprint,
      extractorId: "universal-dom-job"
    });
  }

  function detectListingPageRejection() {
    const signals = detectListingPageSignals();
    if (!signals.strong) return null;
    return rejection("LISTING_PAGE", { listingSignals: signals });
  }

  function getLastUniversalRejection() {
    return lastRejection;
  }

  function reject(code, details = {}) {
    lastRejection = rejection(code, details);
    return null;
  }

  function rejection(code, details = {}) {
    const safeCode = REJECTION_MESSAGES[code] ? code : "NON_JOB_PAGE";
    return {
      code: safeCode,
      message: REJECTION_MESSAGES[safeCode],
      helpText: REJECTION_MESSAGES[safeCode],
      details
    };
  }

  function readJsonLdJobPostings() {
    return safeQueryAll("script[type='application/ld+json']")
      .flatMap((node) => parseJsonLd(node.textContent || ""))
      .flatMap(flattenJsonLd)
      .filter(isJobPostingSchema);
  }

  function parseJsonLd(value) {
    const source = String(value || "").trim();
    if (!source) return [];
    try {
      return [JSON.parse(source)];
    } catch {
      return [];
    }
  }

  function flattenJsonLd(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
    if (typeof value !== "object") return [];
    const nested = [
      value["@graph"],
      value.mainEntity,
      value.itemListElement,
      value.hasPart
    ].flatMap(flattenJsonLd);
    const item = value.item && typeof value.item === "object" ? flattenJsonLd(value.item) : [];
    return [value, ...nested, ...item];
  }

  function isJobPostingSchema(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const type = value["@type"] || value.type;
    const types = Array.isArray(type) ? type : [type];
    return types.some((item) => String(item || "").toLowerCase() === "jobposting");
  }

  function jobFromJsonLd(posting, selection = {}) {
    const title = cleanTitle(readSchemaText(posting.title || posting.name));
    let company = cleanCompany(readSchemaText(posting.hiringOrganization?.name || posting.organization?.name || posting.employerOverview?.name));
    const locationText = cleanText(locationFromSchema(posting.jobLocation || posting.applicantLocationRequirements));
    const salary = cleanText(salaryFromSchema(posting.baseSalary || posting.estimatedSalary));
    const descriptionParts = [
      htmlToText(posting.description),
      schemaFieldText(posting.responsibilities),
      schemaFieldText(posting.qualifications),
      schemaFieldText(posting.skills),
      schemaFieldText(posting.experienceRequirements),
      schemaFieldText(posting.educationRequirements),
      schemaFieldText(posting.incentiveCompensation),
      schemaFieldText(posting.benefits),
      schemaFieldText(posting.jobBenefits)
    ].filter(Boolean);
    const descriptionText = limitText(prepareBody(descriptionParts.join("\n\n")), MAX_UNIVERSAL_RAW_TEXT_CHARS);
    company = cleanCompany(workdayBrandCompany(document, descriptionText) || company);
    const deadline = cleanText(posting.validThrough || posting.applicationDeadline || "");
    const employmentType = schemaFieldText(posting.employmentType);
    const confidence = confidenceForStructuredJob({
      title,
      company,
      location: locationText,
      salary,
      descriptionText,
      deadline,
      employmentType
    });

    if (!title || descriptionText.length < MIN_DESCRIPTION_CHARS) return null;

    const declaredSourceUrl = cleanText(posting.url || posting.sameAs || "");
    const providerJobId = window.RoleSiftScanContext?.providerJobId?.({}, declaredSourceUrl || window.location.href) || "";
    const job = makeJob({
      source: "jsonld",
      title,
      company,
      location: locationText,
      salary,
      descriptionText,
      confidence,
      deadline,
      jobType: employmentType,
      applicationUrl: declaredSourceUrl || window.location.href,
      sourceUrl: window.location.href,
      providerJobId,
      selectedIdentityFingerprint: selection.fingerprint || "",
      warnings: confidence < 0.78 ? ["Structured job data was present, but some common fields were missing."] : [],
      detectedFields: {
        jsonLdType: "JobPosting",
        datePosted: cleanText(posting.datePosted || ""),
        validThrough: deadline
      },
      extractorId: "jsonld-job-posting"
    });

    const identity = jsonLdIdentityAffinity({
      ...job,
      applicationUrl: declaredSourceUrl,
      sourceUrl: declaredSourceUrl
    }, selection);
    return {
      job,
      confidence,
      descriptionText,
      identityScore: identity.score,
      identityConflict: identity.conflict
    };
  }

  function workdayBrandCompany(doc, descriptionText = "") {
    if (!/(?:^|\.)myworkdayjobs\.com$/i.test(String(window.location?.hostname || ""))) return "";
    const description = cleanText(descriptionText).toLowerCase();
    return safeQueryAll("img[alt]")
      .map((node) => cleanText(node.getAttribute?.("alt") || node.alt || ""))
      .filter((value) => value && value.length <= 80 && !/^(?:careers?\s*home|home|logo|company logo|image)$/i.test(value))
      .find((value) => description.includes(value.toLowerCase())) || "";
  }

  function jsonLdIdentityAffinity(job = {}, selection = {}) {
    const active = {
      url: window.location.href,
      providerJobId: selection.providerJobId || "",
      title: selection.title || readDocumentTitle(),
      company: selection.company || "",
      contentHash: ""
    };
    if (window.RoleSiftScanContext?.candidateAffinity) {
      return window.RoleSiftScanContext.candidateAffinity({
        url: job.applicationUrl || job.sourceUrl || "",
        title: job.title || "",
        company: job.company || ""
      }, active);
    }
    const canonical = (value) => {
      try {
        const url = new URL(String(value || ""), window.location.href);
        url.hash = "";
        return url.toString().replace(/\/$/, "");
      } catch {
        return "";
      }
    };
    const currentUrl = canonical(window.location.href);
    const candidateUrl = canonical(job.applicationUrl || job.sourceUrl || "");
    let score = currentUrl && candidateUrl && currentUrl === candidateUrl ? 100 : 0;
    const pageTitle = cleanTitle(readDocumentTitle()).toLowerCase();
    const jobTitle = cleanTitle(job.title || "").toLowerCase();
    if (pageTitle && jobTitle && (pageTitle === jobTitle || pageTitle.startsWith(`${jobTitle} `))) score += 30;
    return { score, conflict: Boolean(currentUrl && candidateUrl && currentUrl !== candidateUrl && score === 0) };
  }

  function confidenceForStructuredJob(fields) {
    let score = 0.55;
    if (fields.title && !isGenericTitle(fields.title)) score += 0.18;
    if (fields.company) score += 0.12;
    if (fields.location) score += 0.08;
    if (fields.salary || fields.deadline || fields.employmentType) score += 0.07;
    if (fields.descriptionText.length >= 700) score += 0.18;
    if (fields.descriptionText.length >= 1_200) score += 0.08;
    if (/requirement|qualification|skills?|experience/i.test(fields.descriptionText)) score += 0.08;
    if (/responsibilit|what you(?:'|')ll do|you will|about the role/i.test(fields.descriptionText)) score += 0.06;
    return clampConfidence(score);
  }

  function collectDomCandidates(scope = document) {
    const candidates = [];
    const seen = new Set();
    CANDIDATE_SELECTORS.forEach((selector, index) => {
      safeQueryAll(selector, scope).forEach((node) => {
        if (candidates.length >= MAX_CANDIDATES) return;
        if (!node || seen.has(node) || isRoleSiftNode(node) || isHiddenNode(node)) return;
        seen.add(node);
        const text = textFromNode(node);
        if (!text) return;
        candidates.push({
          node,
          selector,
          priority: Math.max(1, CANDIDATE_SELECTORS.length - index),
          text
        });
      });
    });

    return candidates;
  }

  function scoreDomCandidate(candidate, listingSignals) {
    const text = candidate.text;
    const lower = text.toLowerCase();
    let score = Math.min(text.length, 8_000) / 100;
    score += Number(candidate.priority || 0) * 3;
    score += keywordCount(lower, /responsibilit|requirement|qualification|benefit|salary|location|deadline|application|about the role|job description|experience|skills?/g) * 12;
    if (JOB_KEYWORD_PATTERN.test(text)) score += 45;
    if (headingForNode(candidate.node)) score += 25;
    if (hasApplyCallToAction(candidate.node, text)) score += 18;
    if (/graduate|internship|placement|scheme|programme|entry.level/i.test(text)) score += 12;
    if (/cookies|privacy policy|terms of use|subscribe|newsletter/i.test(lower)) score -= 25;
    if (/similar jobs|recommended jobs|related jobs|more vacancies/i.test(lower)) score -= 35;
    if (candidate.selector === "body") score -= text.length > 25_000 ? 45 : 18;
    if (listingSignals.strong) score -= 35;
    return { ...candidate, score };
  }

  function confidenceForDomCandidate(fields) {
    let score = 0.3;
    if (fields.title && !isGenericTitle(fields.title)) score += 0.18;
    if (fields.company) score += 0.12;
    if (fields.location) score += 0.08;
    if (fields.salary) score += 0.04;
    if (fields.text.length >= 700) score += 0.16;
    if (fields.text.length >= 1_200) score += 0.08;
    if (/requirement|qualification|skills?|experience/i.test(fields.text)) score += 0.1;
    if (/responsibilit|what you(?:'|')ll do|you will|about the role|job description/i.test(fields.text)) score += 0.08;
    if (/apply|application|deadline|closing date/i.test(fields.text)) score += 0.05;
    if (JOB_TITLE_PATTERN.test(fields.title || "")) score += 0.04;
    if (fields.listingSignals.strong) score -= 0.22;
    if (isGenericTitle(fields.title)) score -= 0.16;
    if (fields.text.length < 500) score -= 0.12;
    if (fields.score > 220) score += 0.05;
    return clampConfidence(score);
  }

  function detectListingPageSignals() {
    const pathAndQuery = `${window.location.pathname || ""}${window.location.search || ""}`;
    const urlLooksListing = LISTING_PATH_PATTERN.test(window.location.pathname || "") ||
      LISTING_QUERY_PATTERN.test(pathAndQuery) ||
      /\/(?:search|results|browse)\//i.test(pathAndQuery);
    const heading = cleanText(document.querySelector("h1, h2")?.innerText || document.querySelector("h1, h2")?.textContent || "");
    const genericHeading = isGenericTitle(heading);
    const jobCardCount = countUniqueNodes([
      "[class*='job-card' i]",
      "[class*='job_list' i]",
      "[class*='job-list' i]",
      "[data-testid*='job-card' i]",
      "[data-testid*='jobCard' i]",
      "li[class*='job' i]",
      "article[class*='job' i]"
    ]);
    const applyButtonCount = countControlsMatching(/^apply(?: now| today)?$/i);
    const jobLinkCount = countJobLikeLinks();
    const bodyText = cleanText((document.body?.innerText || document.body?.textContent || "").slice(0, 30_000));
    const jobsFoundText = /\b\d{2,}\s+(?:jobs|vacancies|roles|results)\b/i.test(bodyText);

    const strong = Boolean(
      (urlLooksListing && (jobCardCount >= 5 || jobLinkCount >= 8 || applyButtonCount >= 5 || jobsFoundText)) ||
      jobCardCount >= 9 ||
      jobLinkCount >= 12 ||
      (genericHeading && (jobCardCount >= 4 || jobLinkCount >= 6)) ||
      (applyButtonCount >= 7 && jobLinkCount >= 5)
    );

    return {
      strong,
      urlLooksListing,
      genericHeading,
      jobCardCount,
      applyButtonCount,
      jobLinkCount,
      jobsFoundText
    };
  }

  function countUniqueNodes(selectors) {
    const seen = new Set();
    selectors.forEach((selector) => {
      safeQueryAll(selector).forEach((node) => {
        if (!isRoleSiftNode(node) && !isHiddenNode(node)) seen.add(node);
      });
    });
    return seen.size;
  }

  function countControlsMatching(pattern) {
    return safeQueryAll("a, button, [role='button']")
      .map((node) => cleanText(node.innerText || node.textContent || node.getAttribute?.("aria-label") || ""))
      .filter((label) => pattern.test(label))
      .length;
  }

  function countJobLikeLinks() {
    const seen = new Set();
    safeQueryAll("a[href]").forEach((node) => {
      const href = String(node.getAttribute?.("href") || "");
      const label = cleanText(node.innerText || node.textContent || "");
      if (!label || label.length < 8 || label.length > 140) return;
      if (!/\/(?:job|jobs|vacanc|career|position|opening|role)s?(?:\/|$|\?)/i.test(href)) return;
      if (/apply|save|share|view|learn more|read more/i.test(label)) return;
      if (JOB_TITLE_PATTERN.test(label) || /\b(?:graduate|intern|analyst|assistant|manager|engineer|developer)\b/i.test(label)) {
        seen.add(`${href}|${label.toLowerCase()}`);
      }
    });
    return seen.size;
  }

  function textFromNode(node) {
    if (!node) return "";
    let text = "";
    try {
      const clone = typeof node.cloneNode === "function" ? node.cloneNode(true) : null;
      if (clone?.querySelectorAll) {
        clone.querySelectorAll(NOISE_SELECTORS.join(",")).forEach((item) => item.remove());
        text = clone.innerText || clone.textContent || "";
      }
    } catch {
      text = "";
    }
    if (!text) text = node.innerText || node.textContent || "";
    return limitText(prepareBody(text), MAX_CANDIDATE_TEXT_CHARS);
  }

  function prepareBody(text) {
    if (window.RoleSiftShared.prepareJobAdvertBody) {
      return window.RoleSiftShared.prepareJobAdvertBody(text, { maxChars: MAX_UNIVERSAL_RAW_TEXT_CHARS }).text;
    }
    return cleanText(text);
  }

  function makeJob(fields) {
    const rawText = limitText(prepareBody(fields.descriptionText || ""), MAX_UNIVERSAL_RAW_TEXT_CHARS);
    const job = window.RoleSiftShared.makeExtractedJob({
      title: fields.title || "Detected job",
      company: fields.company || "",
      location: fields.location || "",
      salaryRange: fields.salary || "",
      contractType: fields.jobType || window.RoleSiftShared.inferContractType(rawText),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(rawText),
      description: rawText,
      rawText,
      deadline: fields.deadline || parseDeadline(rawText),
      jobType: fields.jobType || "",
      applicationUrl: fields.applicationUrl || window.location.href,
      sourceUrl: fields.sourceUrl || window.location.href,
      extractionConfidence: fields.confidence,
      extractionWarnings: fields.warnings || [],
      extractorId: fields.extractorId
    });
    job.extractionSource = fields.source;
    job.detectedFields = fields.detectedFields || {};
    job.providerJobId = cleanText(fields.providerJobId || "");
    job.selectedIdentityFingerprint = cleanText(fields.selectedIdentityFingerprint || "");
    job.selectedIdentityConfirmed = Boolean(fields.providerJobId || fields.selectedIdentityFingerprint);
    return job;
  }

  function readJobTitle(root, scopedOnly = false) {
    const heading = cleanTitle(headingForNode(root));
    if (heading && !isGenericTitle(heading)) return heading;
    if (scopedOnly) return "";
    const pageHeading = cleanTitle(document.querySelector("h1")?.innerText || document.querySelector("h1")?.textContent || "");
    if (pageHeading && !isGenericTitle(pageHeading)) return pageHeading;
    return readDocumentTitle();
  }

  function headingForNode(node) {
    const heading = node?.querySelector?.("h1, h2, [role='heading']");
    return cleanText(heading?.innerText || heading?.textContent || "");
  }

  function readDocumentTitle() {
    return cleanTitle(metaContent("og:title") || metaContent("twitter:title") || document.title || "");
  }

  function readJobCompany(root, text, title, scopedOnly = false) {
    const microdata = readJobMicrodataCompany(root) || (scopedOnly ? "" : readJobMicrodataCompany(document));
    if (microdata) return microdata;
    const selectors = [
      "[data-testid*='company' i]",
      "[class*='company' i]",
      "[id*='company' i]",
      "[class*='employer' i]",
      "[id*='employer' i]",
      "[class*='organisation' i]",
      "[class*='organization' i]",
      "a[href*='/company/']",
      "a[href*='/companies/']",
      "a[href*='/organisations/']",
      "a[href*='/organizations/']"
    ];
    for (const selector of selectors) {
      const value = cleanCompany(root?.querySelector?.(selector)?.innerText || root?.querySelector?.(selector)?.textContent || (scopedOnly ? "" : document.querySelector(selector)?.innerText) || (scopedOnly ? "" : document.querySelector(selector)?.textContent) || "");
      if (value && value !== title) return value;
    }
    const lines = linesFromText(text);
    const titleIndex = title ? lines.findIndex((line) => line.toLowerCase() === title.toLowerCase()) : -1;
    const nearby = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 7) : lines.slice(0, 10);
    return cleanCompany(nearby.find((line) =>
      /limited|ltd|llp|plc|inc|group|company|bank|agency|consulting|technology|solutions|university|council|partners|studio|labs|systems/i.test(line) &&
      !JOB_KEYWORD_PATTERN.test(line)
    ) || "");
  }

  function readJobMicrodataCompany(scope) {
    const organizationNode = scope?.querySelector?.("[itemprop='hiringOrganization']");
    if (!organizationNode) return "";
    const nameNode = organizationNode.querySelector?.("[itemprop='name']");
    return cleanCompany(
      nameNode?.getAttribute?.("content") ||
      nameNode?.innerText ||
      nameNode?.textContent ||
      organizationNode.getAttribute?.("content") ||
      ""
    );
  }

  function readJobLocation(root, text, scopedOnly = false) {
    const microdata = readJobMicrodataLocation(root) || (scopedOnly ? "" : readJobMicrodataLocation(document));
    if (microdata) return microdata;
    const selectors = [
      "[data-testid*='location' i]",
      "[class*='location' i]",
      "[id*='location' i]",
      "[class*='workplace' i]"
    ];
    for (const selector of selectors) {
      const value = cleanText(root?.querySelector?.(selector)?.innerText || root?.querySelector?.(selector)?.textContent || (scopedOnly ? "" : document.querySelector(selector)?.innerText) || (scopedOnly ? "" : document.querySelector(selector)?.textContent) || "");
      if (isLocationLine(value)) return value.slice(0, 180);
    }
    const providerHeader = scopedOnly ? "" : greenhouseHeaderLocation();
    if (providerHeader) return providerHeader;
    return (linesFromText(text).find(isLocationLine) || "").slice(0, 180);
  }

  function greenhouseHeaderLocation() {
    if (!/(?:^|\.)greenhouse\.(?:io|com)$/i.test(String(window.location?.hostname || ""))) return "";
    const title = cleanTitle(readJobTitle(document));
    if (!title) return "";
    const lines = linesFromText(document.body?.innerText || document.body?.textContent || "");
    const titleIndex = lines.findIndex((line) => line.toLowerCase() === title.toLowerCase());
    if (titleIndex < 0) return "";
    return (lines.slice(titleIndex + 1, titleIndex + 6).find((line) => {
      if (/^(?:new|apply|apply now|back to jobs|share)$/i.test(line)) return false;
      return isLocationLine(line) || isPlausibleCommaSeparatedHeaderLocation(line);
    }) || "").slice(0, 180);
  }

  function isPlausibleCommaSeparatedHeaderLocation(value = "") {
    const text = cleanText(value);
    if (!text || text.length > 140 || /\d|https?:|@|[;:]/i.test(text)) return false;
    if (JOB_KEYWORD_PATTERN.test(text) || /\b(?:apply|responsibilit|requirement|qualification|experience|salary|benefit|working hours)\b/i.test(text)) return false;
    const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) return false;
    return parts.every((part) => part.length >= 2 && part.length <= 60 && /^[A-Za-zÀ-ÖØ-öø-ÿ .'-]+$/.test(part));
  }

  function readJobMicrodataLocation(scope) {
    const locationNode = scope?.querySelector?.("[itemprop='jobLocation']");
    if (!locationNode) return "";
    const formattedNode = locationNode.querySelector?.("[formattedaddress]");
    const formatted = cleanText(formattedNode?.getAttribute?.("formattedaddress") || "");
    const addressPart = (itemprop) => {
      const node = locationNode.querySelector?.(`[itemprop='${itemprop}']`);
      return cleanText(node?.getAttribute?.("content") || node?.innerText || node?.textContent || "");
    };
    const locality = addressPart("addressLocality");
    const region = addressPart("addressRegion");
    const country = addressPart("addressCountry");
    const value = cleanText(formatted || [locality, region, country].filter(Boolean).join(", ") || locality).slice(0, 180);
    return value && !/\b(?:apply|refer a friend|share this job|job location)\b/i.test(value) ? value : "";
  }

  function isLocationLine(value) {
    const text = cleanText(value);
    return text.length <= 180 && /\b(remote|hybrid|on-site|onsite|london|manchester|birmingham|bristol|edinburgh|glasgow|leeds|cardiff|newcastle|uk|united kingdom|united states|new york|san francisco|berlin|paris|amsterdam|dublin)\b/i.test(text);
  }

  function hasApplyCallToAction(node, text) {
    if (/apply now|apply today|submit application/i.test(text)) return true;
    return Boolean(node?.querySelector?.("a[href*='apply' i], button, [role='button']"));
  }

  function parseDeadline(text) {
    const match = String(text || "").match(/(?:closing date|deadline|apply by|applications close)\s*:?\s*([^\n.]{3,80})/i);
    return match ? cleanText(match[1]) : "";
  }

  function metaContent(name) {
    const escaped = cssEscape(name);
    const node = document.querySelector(`meta[name="${escaped}"], meta[property="${escaped}"]`);
    return cleanText(node?.getAttribute?.("content") || "");
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return window.CSS.escape(value);
    return String(value || "").replace(/"/g, '\\"');
  }

  function htmlToText(value) {
    const source = String(value || "");
    if (!source) return "";
    try {
      const element = document.createElement("div");
      element.innerHTML = source;
      return cleanText(element.textContent || "");
    } catch {
      return cleanText(source.replace(/<[^>]+>/g, " "));
    }
  }

  function schemaFieldText(value) {
    if (Array.isArray(value)) return cleanText(value.map(schemaFieldText).filter(Boolean).join("\n"));
    if (value && typeof value === "object") return cleanText(value.name || value.text || value.value || value.description || "");
    return cleanText(value || "");
  }

  function readSchemaText(value) {
    return schemaFieldText(value);
  }

  function locationFromSchema(value) {
    if (Array.isArray(value)) return value.map(locationFromSchema).filter(Boolean).join("; ");
    if (!value || typeof value !== "object") return cleanText(value || "");
    const address = value.address || value;
    if (typeof address === "string") return cleanText(address);
    return cleanText([
      address.streetAddress,
      address.addressLocality,
      address.addressRegion,
      address.postalCode,
      address.addressCountry?.name || address.addressCountry
    ].filter(Boolean).join(", ")) || cleanText(value.name || "");
  }

  function salaryFromSchema(value) {
    if (!value) return "";
    if (typeof value === "string" || typeof value === "number") return cleanText(value);
    const currency = cleanText(value.currency || value.salaryCurrency || value.value?.currency || "GBP");
    const rawValue = value.value || value;
    if (typeof rawValue === "number" || typeof rawValue === "string") return cleanText(`${currency} ${rawValue}`);
    const min = rawValue.minValue || rawValue.min_value || "";
    const max = rawValue.maxValue || rawValue.max_value || "";
    const unit = cleanText(rawValue.unitText || rawValue.unit_text || "");
    if (min && max) return cleanText(`${currency} ${min} - ${max}${unit ? ` ${unit}` : ""}`);
    if (rawValue.value) return cleanText(`${currency} ${rawValue.value}${unit ? ` ${unit}` : ""}`);
    return "";
  }

  function cleanTitle(value) {
    const text = cleanText(value)
      .replace(/\s*\|\s*.*$/, "")
      .replace(/\s+-\s+(?:careers?|jobs?|vacancies|greenhouse|lever|workday|linkedin|indeed).*$/i, "")
      .slice(0, 180);
    return window.RoleSiftJobMetadata?.sanitizeJobTitle
      ? window.RoleSiftJobMetadata.sanitizeJobTitle(text)
      : text;
  }

  function cleanCompany(value) {
    const text = cleanText(value)
      .replace(/^by\s+/i, "")
      .replace(/\s+\|\s+.*$/, "")
      .slice(0, 160);
    return window.RoleSiftJobMetadata?.sanitizeCompanyName
      ? window.RoleSiftJobMetadata.sanitizeCompanyName(text)
      : text;
  }

  function isGenericTitle(value) {
    const text = cleanText(value);
    if (window.RoleSiftJobMetadata?.isUsefulJobTitle) return !window.RoleSiftJobMetadata.isUsefulJobTitle(text);
    return !text || GENERIC_TITLE_PATTERN.test(text) || text.length < 4;
  }

  function linesFromText(text) {
    return String(text || "")
      .split("\n")
      .map(cleanText)
      .filter(Boolean);
  }

  function keywordCount(text, pattern) {
    return (String(text || "").match(pattern) || []).length;
  }

  function safeQueryAll(selector, scope = document) {
    try {
      return Array.from(scope?.querySelectorAll?.(selector) || []);
    } catch {
      return [];
    }
  }

  function isRoleSiftNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.dataset?.rolesiftHost === "true") return true;
    if (node.id === "rolesift-extension-root" || node.id === "rolesift-host") return true;
    return Boolean(node.closest?.("#rolesift-extension-root, #rolesift-host, [data-rolesift-host='true']"));
  }

  function isHiddenNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hidden || node.getAttribute?.("aria-hidden") === "true") return true;
    const style = node.getAttribute?.("style") || "";
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return true;
    try {
      const computed = window.getComputedStyle?.(node);
      return computed?.display === "none" || computed?.visibility === "hidden";
    } catch {
      return false;
    }
  }

  function limitText(text, maxChars) {
    const clean = cleanText(text);
    if (clean.length <= maxChars) return clean;
    const clipped = clean.slice(0, maxChars);
    const boundary = Math.max(clipped.lastIndexOf("\n"), clipped.lastIndexOf(". "), clipped.lastIndexOf(" "));
    if (boundary > Math.floor(maxChars * 0.72)) return cleanText(clipped.slice(0, boundary + 1));
    return cleanText(clipped);
  }

  function cleanText(value) {
    if (window.RoleSiftShared?.cleanText) return window.RoleSiftShared.cleanText(value);
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  function clampConfidence(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(0.98, Number(number.toFixed(2))));
  }

  function resolveCurrentJobSelection() {
    const resolver = window.RoleSiftExtractors?.resolveCurrentJobSelection;
    if (typeof resolver !== "function") return { available: false, ambiguous: false, root: null, text: "" };
    return resolver(document, window.location.href) || { available: false, ambiguous: false, root: null, text: "" };
  }

  window.RoleSiftExtractors = window.RoleSiftExtractors || {};
  window.RoleSiftExtractors.extractJsonLdJobPosting = extractJsonLdJobPosting;
  window.RoleSiftExtractors.extractUniversalDomJob = extractUniversalDomJob;
  window.RoleSiftExtractors.detectListingPageRejection = detectListingPageRejection;
  window.RoleSiftExtractors.getUniversalJobPostingRejection = getLastUniversalRejection;
})();
