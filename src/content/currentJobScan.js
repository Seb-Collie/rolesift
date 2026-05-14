(function () {
  const root = typeof window !== "undefined" ? window : globalThis;
  const DomainPolicy = root.RoleSiftDomainPolicy || {};
  const Shared = root.RoleSiftShared || {};
  const Metadata = root.RoleSiftJobMetadata || {};

  const MIN_EXPANDED_DESCRIPTION_CHARS = 520;
  const MIN_EXTRACTED_JOB_CHARS = 120;
  const MAX_DESCRIPTION_CHARS = 26_000;
  const EXPANSION_LABEL_PATTERN = /\b(?:read more|show more|see more|show full description|view full description|more details|show more details|show job details)\b/i;
  const JOB_KEYWORD_PATTERN = /responsibilit|requirement|qualification|skills?|experience|salary|benefit|about (?:the )?(?:role|job)|job description|what you(?:'|\u2019)?ll do|what you will do|deadline|location|hybrid|remote|on-site|onsite|graduate|internship|placement|application/i;
  const LISTING_SIGNAL_PATTERN = /\b(?:jobs found|job alerts?|recommended jobs|similar jobs|people also viewed|new jobs for you|search results|sort by|filter by)\b/i;
  const TITLE_HINT_PATTERN = /engineer|developer|analyst|consultant|associate|assistant|manager|designer|intern|internship|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|researcher|scientist|accountant|auditor|vacancy|role/i;

  const DESCRIPTION_SELECTORS = [
    "#job-details",
    ".jobs-description-content__text",
    ".jobs-description__content",
    ".jobs-box__html-content",
    ".jobs-description",
    ".jobs-details__main-content",
    ".jobs-search__job-details--container",
    ".jobs-search__job-details",
    ".jobsearch-jobDescriptionText",
    "#jobDescriptionText",
    "[data-testid='jobDescriptionText']",
    "[data-testid*='job-description' i]",
    "[data-testid*='description' i]",
    "[class*='job-description' i]",
    "[id*='job-description' i]",
    "[class*='jobDescription' i]",
    "[id*='jobDescription' i]",
    "[class*='job-detail' i]",
    "[id*='job-detail' i]",
    "[class*='vacancy-description' i]",
    "[class*='description' i]",
    "[id*='description' i]",
    "[itemtype*='JobPosting' i]",
    "[type*='JobPosting' i]",
    "article",
    "main",
    "[role='main']",
    "section"
  ];

  const TITLE_SELECTORS = [
    ".jobs-unified-top-card__job-title h1",
    ".job-details-jobs-unified-top-card__job-title",
    ".jobs-unified-top-card__job-title",
    ".jobs-details-top-card__job-title",
    "[data-testid*='title' i]",
    ".job-title",
    ".vacancy-title",
    "h1"
  ];

  const COMPANY_SELECTORS = [
    ".jobs-unified-top-card__company-name a",
    ".job-details-jobs-unified-top-card__company-name",
    ".jobs-unified-top-card__company-name",
    ".jobs-details-top-card__company-url",
    "a[href*='/company/']",
    "[data-testid*='company' i]",
    ".company-name",
    ".employer-name",
    ".organisation-name",
    ".recruiter-name"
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
    "input",
    "textarea",
    "select",
    "option",
    "[hidden]",
    "[aria-hidden='true']",
    "[role='navigation']",
    "[role='contentinfo']",
    "[style*='display: none' i]",
    "[style*='display:none' i]",
    "[style*='visibility: hidden' i]",
    "[style*='visibility:hidden' i]",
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
    "[class*='social' i]",
    "[class*='share' i]",
    "[data-rolesift-host='true']",
    "#rolesift-extension-root",
    "#rolesift-host"
  ];

  function getCurrentJobReadiness(options = {}) {
    const doc = options.document || root.document;
    const url = currentUrl(options);
    const policy = DomainPolicy.getScanModeForUrl ? DomainPolicy.getScanModeForUrl(url) : null;
    const domain = policy?.domain || policy?.hostname || hostnameFromUrl(url);
    const safeBase = {
      ok: true,
      url,
      sourceUrl: url,
      domain,
      sourceDomain: domain,
      scanMode: policy?.scanMode || "",
      restricted: Boolean(policy?.restricted || !policy?.approvedDirect),
      approvedDirect: Boolean(policy?.approvedDirect),
      manualPasteAvailable: true
    };

    if (!doc?.querySelectorAll) {
      return readinessResult(safeBase, "unknown", false, "RoleSift cannot inspect this tab. Paste the job description instead.");
    }

    const candidate = findBestDescriptionCandidate(doc);
    const title = readJobTitle(doc);
    const company = readCompany(doc, candidate.text, title);
    const source = {
      ...safeBase,
      title,
      company,
      descriptionLength: candidate.text.length,
      containerSelector: candidate.selector || ""
    };

    if (!candidate.node || candidate.text.length < MIN_EXTRACTED_JOB_CHARS) {
      return readinessResult(source, "unknown", false, "Open the full job description on this page first, or paste the job description instead.");
    }

    if (looksLikeSearchResultsPage(doc, candidate.text)) {
      return readinessResult(source, "unknown", false, "Open one specific job advert before scanning. Search results are not scanned.");
    }

    if (findCollapsedExpansionControl(candidate.node)) {
      return readinessResult(source, "collapsed_detected", false, "Open the full job description on this page first. RoleSift does not open or expand job descriptions automatically.");
    }

    if (candidate.text.length >= MIN_EXPANDED_DESCRIPTION_CHARS && JOB_KEYWORD_PATTERN.test(candidate.text)) {
      return readinessResult(source, "expanded_likely", true, "");
    }

    return readinessResult(source, "unknown", false, "RoleSift cannot confirm the full description is open. Paste the job description instead.");
  }

  function extractCurrentJobForScan(options = {}) {
    const doc = options.document || root.document;
    const readiness = getCurrentJobReadiness({ ...options, document: doc });
    if (!readiness.canScanCurrentJob || readiness.descriptionState !== "expanded_likely") {
      return {
        ok: false,
        code: readiness.descriptionState === "collapsed_detected" ? "DESCRIPTION_COLLAPSED" : "DESCRIPTION_STATE_UNKNOWN",
        error: readiness.warning || "Open the full job description on this page first, then scan again.",
        readiness
      };
    }

    const candidate = findBestDescriptionCandidate(doc);
    const description = limitText(candidate.text, MAX_DESCRIPTION_CHARS);
    if (description.length < MIN_EXTRACTED_JOB_CHARS) {
      return {
        ok: false,
        code: "NO_JOB_TEXT",
        error: "RoleSift could not read enough of the current job description. Paste the job description instead.",
        readiness
      };
    }

    const title = usefulJobTitle([readiness.title, readJobTitle(doc)]);
    const company = usefulCompanyName([readiness.company, readCompany(doc, description, title)]);
    const sourceUrl = readiness.sourceUrl || currentUrl(options);
    const sourceDomain = readiness.sourceDomain || hostnameFromUrl(sourceUrl);
    const baseJob = Shared.makeExtractedJob
      ? Shared.makeExtractedJob({
          title,
          company,
          description,
          rawText: description,
          sourceUrl,
          applicationUrl: sourceUrl,
          sourceSite: sourceSiteFromDomain(sourceDomain),
          sourceLabel: sourceDomain,
          extractorId: "current-expanded-job"
        })
      : {
          title,
          company,
          description,
          rawText: description,
          sourceUrl,
          applicationUrl: sourceUrl,
          extractorId: "current-expanded-job"
        };

    return {
      ok: true,
      readiness,
      job: {
        ...baseJob,
        sourceUrl,
        applicationUrl: sourceUrl,
        sourceDomain,
        sourceMode: "user_initiated_expanded_current_job_scan",
        restrictedSource: true,
        eligibleForSharedJobInventory: false,
        descriptionState: "expanded_likely",
        scanQuality: "expanded_current_job",
        extractionMethod: "user_initiated_expanded_dom",
        extractorId: "current-expanded-job"
      }
    };
  }

  function readinessResult(source, descriptionState, canScanCurrentJob, warning) {
    const scanQuality = canScanCurrentJob ? "expanded_current_job" : "partial_or_uncertain";
    return {
      ...source,
      descriptionState,
      description_state: descriptionState,
      scanQuality,
      scan_quality: scanQuality,
      extractionMethod: canScanCurrentJob ? "user_initiated_expanded_dom" : "",
      extraction_method: canScanCurrentJob ? "user_initiated_expanded_dom" : "",
      canScanCurrentJob: Boolean(canScanCurrentJob),
      warning: cleanText(warning || "")
    };
  }

  function findBestDescriptionCandidate(doc) {
    const candidates = [];
    DESCRIPTION_SELECTORS.forEach((selector, index) => {
      safeQueryAll(doc, selector).forEach((node) => {
        if (!node || isHidden(node)) return;
        const text = readNodeVisibleText(node);
        if (!text || text.length < 80) return;
        candidates.push({
          node,
          selector,
          text,
          score: scoreDescriptionCandidate(text, selector, index)
        });
      });
    });
    candidates.sort((a, b) => b.score - a.score || b.text.length - a.text.length);
    return candidates[0] || { node: null, selector: "", text: "", score: 0 };
  }

  function scoreDescriptionCandidate(text, selector, index) {
    const lower = String(text || "").toLowerCase();
    let score = Math.min(text.length, 9_000) / 100;
    score += Math.max(0, DESCRIPTION_SELECTORS.length - index) * 2;
    if (/job-details|jobdescription|job-description|description/i.test(selector)) score += 85;
    if (/responsibilit|what you(?:'|\u2019)?ll do|you will|duties/.test(lower)) score += 55;
    if (/requirement|qualification|skills?|experience/.test(lower)) score += 55;
    if (/salary|benefit|location|hybrid|remote|on-site|onsite|deadline|application/.test(lower)) score += 30;
    if (LISTING_SIGNAL_PATTERN.test(lower)) score -= 80;
    if ((lower.match(/\bapply\b/g) || []).length >= 6) score -= 35;
    return score;
  }

  function readNodeVisibleText(node) {
    if (!node) return "";
    let clone;
    try {
      clone = node.cloneNode(true);
      clone.querySelectorAll(NOISE_SELECTORS.join(", ")).forEach((child) => child.remove());
      return limitText(cleanText(clone.innerText || ""), MAX_DESCRIPTION_CHARS);
    } catch {
      return limitText(cleanText(node.innerText || ""), MAX_DESCRIPTION_CHARS);
    }
  }

  function findCollapsedExpansionControl(container) {
    const controls = safeQueryAll(container, "button, [role='button'], a");
    return controls.find((control) => {
      if (isHidden(control)) return false;
      const label = cleanText([
        control.getAttribute?.("aria-label"),
        control.getAttribute?.("title"),
        control.innerText
      ].filter(Boolean).join(" "));
      if (!EXPANSION_LABEL_PATTERN.test(label)) return false;
      const expanded = String(control.getAttribute?.("aria-expanded") || "").toLowerCase();
      const pressed = String(control.getAttribute?.("aria-pressed") || "").toLowerCase();
      return expanded !== "true" && pressed !== "true";
    }) || null;
  }

  function looksLikeSearchResultsPage(doc, candidateText) {
    const text = cleanText(candidateText || "");
    const path = String(root.location?.pathname || "").toLowerCase();
    const listingPath = /(?:^|\/)(?:search|results|browse|job-search|jobs|vacancies|careers|opportunities|open-positions)(?:\/)?$/i.test(path);
    const listingQuery = /[?&](?:q|query|keyword|keywords|search|location|page|radius|department|category|filter|sort)=/i.test(String(root.location?.search || ""));
    const titleLikeLines = text.split(/\n+/).filter((line) =>
      line.length >= 10 &&
      line.length <= 110 &&
      TITLE_HINT_PATTERN.test(line) &&
      !/responsibilit|requirement|qualification|benefit|about the role|job description/i.test(line)
    ).length;
    const applyCount = (text.match(/\bapply(?: now| today)?\b/gi) || []).length;
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
      /requirement|qualification|person specification|skills?/i,
      /about the role|role overview|job description/i
    ].filter((pattern) => pattern.test(text)).length;
    const cardCount = safeQueryAll(doc, [
      "[data-testid*='job-card' i]",
      "[class*='job-card' i]",
      "[class*='jobCard' i]",
      "[class*='job-list' i] li",
      "[class*='results' i] article"
    ].join(", ")).length;

    return Boolean(
      LISTING_SIGNAL_PATTERN.test(text) ||
      (cardCount >= 4 && sectionSignals < 2) ||
      ((listingPath || listingQuery) && titleLikeLines >= 4 && sectionSignals < 2) ||
      (applyCount >= 6 && titleLikeLines >= 6 && sectionSignals < 2)
    );
  }

  function readJobTitle(doc) {
    const candidates = TITLE_SELECTORS
      .map((selector) => readFirstText(doc, [selector]))
      .concat(titleFromDocument(doc));
    return usefulJobTitle(candidates);
  }

  function readCompany(doc, text, title) {
    const direct = usefulCompanyName(COMPANY_SELECTORS.map((selector) => readFirstText(doc, [selector])));
    if (direct) return direct;
    const lines = String(text || "").split(/\n+/).map(cleanText).filter(Boolean);
    const titleIndex = title ? lines.findIndex((line) => line === title || line.includes(title)) : -1;
    const nearby = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 8) : lines.slice(0, 10);
    return usefulCompanyName(nearby.find((line) => /limited|ltd|llp|plc|group|company|bank|agency|consulting|technology|solutions|university|council/i.test(line)) || "");
  }

  function readFirstText(doc, selectors) {
    for (const selector of selectors) {
      const node = safeQuery(doc, selector);
      const text = node && !isHidden(node) ? cleanText(node.innerText || "") : "";
      if (text) return text;
    }
    return "";
  }

  function titleFromDocument(doc) {
    return cleanText(doc?.title || "").replace(/\s+[-|].*$/, "");
  }

  function usefulJobTitle(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    if (Metadata.firstUsefulJobTitle) return Metadata.firstUsefulJobTitle(list);
    return list.map(cleanText).find(Boolean) || "";
  }

  function usefulCompanyName(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    if (Metadata.firstUsefulCompanyName) return Metadata.firstUsefulCompanyName(list);
    return list.map(cleanText).find(Boolean) || "";
  }

  function safeQuery(rootNode, selector) {
    try {
      return rootNode?.querySelector?.(selector) || null;
    } catch {
      return null;
    }
  }

  function safeQueryAll(rootNode, selector) {
    try {
      return Array.from(rootNode?.querySelectorAll?.(selector) || []);
    } catch {
      return [];
    }
  }

  function isHidden(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hidden || node.getAttribute?.("aria-hidden") === "true") return true;
    const style = node.getAttribute?.("style") || "";
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return true;
    try {
      const computed = root.getComputedStyle?.(node);
      return computed?.display === "none" || computed?.visibility === "hidden";
    } catch {
      return false;
    }
  }

  function currentUrl(options = {}) {
    return cleanText(options.url || root.location?.href || "");
  }

  function hostnameFromUrl(value) {
    if (DomainPolicy.hostnameFromUrl) return DomainPolicy.hostnameFromUrl(value);
    try {
      return new URL(value || "").hostname.toLowerCase();
    } catch {
      return "";
    }
  }

  function sourceSiteFromDomain(domain) {
    const cleanDomain = String(domain || "").replace(/^www\./i, "").toLowerCase();
    if (cleanDomain.includes("linkedin.com")) return "linkedin";
    if (cleanDomain.includes("indeed.")) return "indeed";
    if (cleanDomain.includes("reed.co.uk")) return "reed";
    if (cleanDomain) return cleanDomain.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "unknown";
    return "unknown";
  }

  function cleanText(value) {
    if (Shared.cleanText) return Shared.cleanText(value);
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  function limitText(value, maxChars) {
    const text = cleanText(value);
    return text.length > maxChars ? text.slice(0, maxChars).trim() : text;
  }

  function handleMessage(message, sender, sendResponse) {
    if (!message?.type) return false;
    if (message.type === "ROLESIFT_GET_CURRENT_JOB_READINESS") {
      sendResponse(getCurrentJobReadiness());
      return true;
    }
    if (message.type === "ROLESIFT_EXTRACT_CURRENT_JOB_FOR_SCAN") {
      sendResponse(extractCurrentJobForScan());
      return true;
    }
    return false;
  }

  try {
    root.chrome?.runtime?.onMessage?.addListener?.(handleMessage);
  } catch {
    // Readiness/extraction can still be exercised by tests through the exported API.
  }

  root.RoleSiftCurrentJobScan = {
    getCurrentJobReadiness,
    extractCurrentJobForScan,
    findBestDescriptionCandidate,
    findCollapsedExpansionControl,
    looksLikeSearchResultsPage
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.RoleSiftCurrentJobScan;
  }
})();
