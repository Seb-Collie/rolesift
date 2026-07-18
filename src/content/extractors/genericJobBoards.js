(function () {
  const Metadata = window.RoleSiftJobMetadata || {};

  const SITE_CONFIG = [
    {
      hostPattern: /(^|\.)brightnetwork\.co\.uk$/i,
      sourceSite: "brightnetwork",
      sourceLabel: "Bright Network",
      selectors: {
        title: ["h1", "[data-testid*='title' i]", ".job-title", ".opportunity-title"],
        company: ["[data-testid*='company' i]", ".company-name", ".organisation-name", "a[href*='/organisation']"],
        location: ["[data-testid*='location' i]", ".location", ".job-location"],
        description: ["main", "article", "[data-testid*='description' i]", ".job-description", ".opportunity-description"]
      }
    },
    {
      hostPattern: /(^|\.)targetjobs\.co\.uk$/i,
      sourceSite: "targetjobs",
      sourceLabel: "targetjobs",
      selectors: {
        title: ["h1", "[data-testid*='title' i]", ".job-title", ".vacancy-title"],
        company: ["[data-testid*='company' i]", ".company-name", ".employer-name", "a[href*='/organisations/']"],
        location: ["[data-testid*='location' i]", ".location", ".job-location"],
        description: ["main", "article", "[data-testid*='description' i]", ".job-description", ".vacancy-description"]
      }
    },
    {
      hostPattern: /(^|\.)prospects\.ac\.uk$/i,
      sourceSite: "prospects",
      sourceLabel: "Prospects",
      selectors: {
        title: ["h1", "[data-testid*='title' i]", ".job-title", ".vacancy-title"],
        company: ["[data-testid*='company' i]", ".company-name", ".employer-name", "a[href*='/employer-profiles/']"],
        location: ["[data-testid*='location' i]", ".location", ".job-location"],
        description: ["main", "article", "[data-testid*='description' i]", ".job-description", ".vacancy-description"]
      }
    },
    {
      hostPattern: /(^|\.)milkround\.com$/i,
      sourceSite: "milkround",
      sourceLabel: "Milkround",
      selectors: {
        title: ["h1", "[data-testid*='title' i]", ".job-title"],
        company: ["[data-testid*='company' i]", ".company-name", ".recruiter-name", "a[href*='/company/']"],
        location: ["[data-testid*='location' i]", ".location", ".job-location"],
        description: ["main", "article", "[data-testid*='description' i]", ".job-description"]
      }
    }
  ];

  const JOB_TERMS = /graduate|internship|placement|entry.level|scheme|vacancy|job|apply|role|requirements|responsibilities/i;
  const ACTIVE_DETAIL_ROOT_SELECTORS = [
    "[data-rolesift-active-job='true']",
    "[aria-current='true'][class*='detail' i]",
    "[aria-selected='true'][class*='detail' i]",
    "[data-selected='true'][class*='detail' i]",
    "[class*='active' i][class*='job-detail' i]",
    "[class*='selected' i][class*='job-detail' i]"
  ];

  function extractGenericJobBoard(options = {}) {
    const config = siteConfigFor(location.hostname);
    if (!config) return null;

    const selection = options.resolvedSelection || resolveCurrentJobSelection(document, location.href);
    if (selection.ambiguous) return null;
    const scope = selection.root || document;

    const visibleText = window.RoleSiftShared.getVisibleText(document.body);
    if (!looksLikeJobPage(visibleText, location.pathname)) return null;

    const rawText = selection.text || (selection.root
      ? readRichestText(config.selectors.description, scope)
      : mergeText(
          metaContent("description"),
          metaContent("og:description"),
          readRichestText(config.selectors.description, scope)
        ));
    if (rawText.length < 220) return null;

    const title = cleanTitle([
      selection.title,
      selection.root ? "" : Metadata.extractJsonLdJobMetadata?.(document)?.title,
      readFirstText(config.selectors.title, scope),
      selection.root ? "" : metaContent("og:title"),
      selection.root ? "" : document.title
    ]);
    const company = cleanCompany([
      selection.company,
      selection.root ? "" : Metadata.extractJsonLdJobMetadata?.(document)?.company,
      readFirstText(config.selectors.company, scope),
      parseCompanyFromLines(rawText, title)
    ]);
    const locationText =
      selection.location ||
      readFirstText(config.selectors.location, scope) ||
      parseLocation(rawText);

    const requirementsText = extractSection(rawText, [
      "requirements",
      "what we look for",
      "what you'll need",
      "what you will need",
      "person specification",
      "skills"
    ]);
    const applicationProcessText = extractSection(rawText, [
      "application process",
      "how to apply",
      "apply",
      "selection process",
      "recruitment process"
    ]);
    const deadline = parseDeadline(rawText);
    const warnings = extractionWarnings({ title, company, description: rawText, requirementsText, deadline });
    const confidence = extractionConfidence({ title, company, description: rawText, requirementsText, applicationProcessText });
    const jobType = inferJobType(rawText);

    const job = window.RoleSiftShared.makeExtractedJob({
      title,
      company,
      location: locationText,
      salaryRange: window.RoleSiftShared.extractSalary(rawText),
      contractType: window.RoleSiftShared.inferContractType(rawText),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(rawText),
      description: rawText,
      rawText,
      requirementsText,
      applicationProcessText,
      deadline,
      jobType,
      applicationUrl: location.href,
      sourceUrl: location.href,
      providerJobId: selection.providerJobId || "",
      selectedIdentityFingerprint: selection.fingerprint || "",
      selectedIdentityConfirmed: Boolean(selection.confirmed),
      sourceSite: config.sourceSite,
      sourceLabel: config.sourceLabel,
      extractionConfidence: confidence,
      extractionWarnings: warnings,
      extractorId: `${config.sourceSite}-generic`
    });
    job.providerJobId = window.RoleSiftShared.cleanText(selection.providerJobId || "");
    job.selectedIdentityFingerprint = window.RoleSiftShared.cleanText(selection.fingerprint || "");
    job.selectedIdentityConfirmed = Boolean(selection.confirmed);
    return job;
  }

  function siteConfigFor(hostname) {
    const cleanHost = String(hostname || "").replace(/^www\./i, "");
    return SITE_CONFIG.find((config) => config.hostPattern.test(cleanHost)) || null;
  }

  function looksLikeJobPage(text, pathname) {
    const pathLooksRelevant = /job|jobs|vacancy|vacancies|internship|graduate|placement|opportunit/i.test(String(pathname || ""));
    return pathLooksRelevant || JOB_TERMS.test(text);
  }

  function readFirstText(selectors, scope = document) {
    for (const selector of selectors || []) {
      const node = scope?.querySelector?.(selector);
      const text = node ? window.RoleSiftShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function readRichestText(selectors, scope = document) {
    const candidates = [];
    (selectors || []).forEach((selector) => {
      scope?.querySelectorAll?.(selector)?.forEach((node) => {
        candidates.push(node.innerText || node.textContent || "");
      });
    });
    return candidates
      .map(window.RoleSiftShared.cleanText)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)[0] || "";
  }

  function metaContent(name) {
    const selector = `meta[name="${cssEscape(name)}"], meta[property="${cssEscape(name)}"]`;
    const node = document.querySelector(selector);
    return window.RoleSiftShared.cleanText(node?.getAttribute("content") || "");
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return window.CSS.escape(value);
    return String(value || "").replace(/"/g, '\\"');
  }

  function mergeText(...values) {
    return window.RoleSiftShared.cleanText(values.filter(Boolean).join("\n\n"));
  }

  function cleanTitle(value) {
    const values = Array.isArray(value) ? value : [value];
    const cleaned = values.map((item) => window.RoleSiftShared.cleanText(item)
      .replace(/\s*\|\s*(Bright Network|targetjobs|Prospects|Milkround).*$/i, "")
      .replace(/\s*-\s*(Bright Network|targetjobs|Prospects|Milkround).*$/i, "")
      .slice(0, 180));
    return Metadata.firstUsefulJobTitle ? Metadata.firstUsefulJobTitle(cleaned) : cleaned.find(Boolean) || "";
  }

  function cleanCompany(value) {
    const values = Array.isArray(value) ? value : [value];
    const cleaned = values.map((item) => window.RoleSiftShared.cleanText(item)
      .replace(/^by\s+/i, "")
      .replace(/\s+\|\s+.*$/, "")
      .slice(0, 140));
    return Metadata.firstUsefulCompanyName ? Metadata.firstUsefulCompanyName(cleaned) : cleaned.find(Boolean) || "";
  }

  function parseCompanyFromLines(text, title) {
    const lines = linesFromText(text);
    const titleIndex = lines.findIndex((line) => line === title);
    const nearby = titleIndex >= 0 ? lines.slice(titleIndex + 1, titleIndex + 6) : lines.slice(0, 8);
    return nearby.find((line) => /limited|ltd|llp|plc|group|company|bank|agency|consulting|technology|solutions|university|council/i.test(line)) || "";
  }

  function parseLocation(text) {
    const lines = linesFromText(text);
    return lines.find((line) => /remote|hybrid|london|manchester|birmingham|bristol|edinburgh|glasgow|leeds|uk|united kingdom/i.test(line)) || "";
  }

  function parseDeadline(text) {
    const match = String(text || "").match(/(?:closing date|deadline|apply by|applications close)\s*:?\s*([^\n.]{3,80})/i);
    return match ? window.RoleSiftShared.cleanText(match[1]) : "";
  }

  function inferJobType(text) {
    const lower = String(text || "").toLowerCase();
    if (lower.includes("graduate scheme") || lower.includes("graduate programme")) return "graduate scheme";
    if (lower.includes("internship")) return "internship";
    if (lower.includes("placement")) return "placement";
    if (lower.includes("entry-level") || lower.includes("entry level")) return "entry-level";
    return "";
  }

  function extractSection(text, headings) {
    const source = String(text || "");
    const headingPattern = headings.map(escapeRegExp).join("|");
    const regex = new RegExp(`(?:^|\\n)\\s*(?:${headingPattern})\\s*:?\\s*\\n?([\\s\\S]{0,1800})`, "i");
    const match = source.match(regex);
    if (!match) return "";
    const value = match[1].split(/\n\s*(?:benefits|salary|about us|how to apply|application process|closing date|deadline|location)\s*:?\s*\n/i)[0];
    return window.RoleSiftShared.cleanText(value).slice(0, 1800);
  }

  function extractionConfidence({ title, company, description, requirementsText, applicationProcessText }) {
    let score = 0.35;
    if (title) score += 0.18;
    if (company) score += 0.14;
    if (description.length > 700) score += 0.18;
    if (requirementsText) score += 0.1;
    if (applicationProcessText) score += 0.05;
    return Math.min(0.95, Number(score.toFixed(2)));
  }

  function extractionWarnings({ title, company, description, requirementsText, deadline }) {
    const warnings = [];
    if (!title) warnings.push("Job title could not be confidently isolated.");
    if (!company) warnings.push("Company name could not be confidently isolated.");
    if (description.length < 700) warnings.push("Opened job description text looks short; selected active job posting text may be more accurate.");
    if (!requirementsText) warnings.push("Requirements section was not clearly labelled.");
    if (!deadline) warnings.push("Application deadline was not clearly visible.");
    return warnings;
  }

  function linesFromText(text) {
    return String(text || "")
      .split("\n")
      .map(window.RoleSiftShared.cleanText)
      .filter(Boolean);
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function resolveCurrentJobSelection(doc = document, url = location.href) {
    const helper = window.RoleSiftCurrentJobScan;
    if (typeof helper?.extractActiveJobPosting === "function") {
      try {
        const extracted = helper.extractActiveJobPosting(doc, url) || null;
        if (extracted?.selectedIdentityConflict) {
          return selectionRejection(extracted.selectedIdentityConflictReason || "selected-job-identity-conflict");
        }
        const text = window.RoleSiftShared.cleanText(extracted?.jobDescription || "");
        if (extracted && text) {
          const roots = extracted.containerSelector
            ? visibleNodes(doc, [extracted.containerSelector])
            : [];
          return makeResolvedSelection({
            root: roots.length === 1 ? roots[0] : null,
            title: extracted.jobTitle,
            company: extracted.companyName,
            location: extracted.location,
            providerJobId: extracted.providerJobId,
            text,
            confirmed: extracted.selectedIdentityConfirmed !== false || Boolean(extracted.providerJobId),
            source: "current-job-scan"
          }, url);
        }
      } catch {
        return selectionRejection("current-job-resolver-failed");
      }
    }

    const roots = visibleNodes(doc, ACTIVE_DETAIL_ROOT_SELECTORS);
    if (!roots.length) return { available: false, ambiguous: false, root: null, text: "" };
    const candidates = roots.map((root) => selectionFromRoot(root, url));
    const urlJobId = window.RoleSiftScanContext?.providerJobId?.({}, url) || "";
    const matching = urlJobId ? candidates.filter((candidate) => candidate.providerJobId === urlJobId) : [];
    const viable = matching.length ? matching : candidates;
    if (viable.length !== 1) return selectionRejection("multiple-active-detail-roots");
    if (urlJobId && viable[0].providerJobId && viable[0].providerJobId !== urlJobId) {
      return selectionRejection("active-detail-url-identity-mismatch");
    }
    return makeResolvedSelection({ ...viable[0], confirmed: true, source: "active-detail-root" }, url);
  }

  function selectionFromRoot(root, url) {
    const providerJobId = providerJobIdFromRoot(root, url);
    const title = readFirstText(["h1", "h2", "[role='heading']", "[data-testid*='title' i]", "[class*='title' i]"], root);
    const company = readFirstText(["[data-testid*='company' i]", "[class*='company' i]", "[class*='employer' i]", "[class*='organisation' i]"], root);
    const locationText = readFirstText(["[data-testid*='location' i]", "[class*='location' i]"], root);
    const text = window.RoleSiftShared.cleanText(root?.innerText || root?.textContent || "");
    return { root, providerJobId, title, company, location: locationText, text };
  }

  function providerJobIdFromRoot(root, url) {
    const direct = ["data-jk", "data-job-id", "data-jobid", "data-requisition-id", "data-requisitionid", "data-external-job-id"]
      .map((name) => window.RoleSiftShared.cleanText(root?.getAttribute?.(name) || ""))
      .find(Boolean);
    if (direct) return direct;
    const links = Array.from(root?.querySelectorAll?.("a[href], form[action]") || []);
    for (const link of links) {
      const value = link?.href || link?.action || link?.getAttribute?.("href") || link?.getAttribute?.("action") || "";
      const id = window.RoleSiftScanContext?.providerJobId?.({}, value);
      if (id) return id;
    }
    return window.RoleSiftScanContext?.providerJobId?.({}, url) || "";
  }

  function makeResolvedSelection(input = {}, url = location.href) {
    const providerJobId = window.RoleSiftShared.cleanText(input.providerJobId || "");
    const title = window.RoleSiftShared.cleanText(input.title || "");
    const company = window.RoleSiftShared.cleanText(input.company || "");
    const text = window.RoleSiftShared.cleanText(input.text || "");
    const context = window.RoleSiftScanContext?.create?.({
      url,
      sourceRoute: "legacy-approved-direct",
      job: { providerJobId, title, company, description: text }
    });
    return {
      available: true,
      ambiguous: false,
      root: input.root || null,
      title,
      company,
      location: window.RoleSiftShared.cleanText(input.location || ""),
      providerJobId,
      text,
      confirmed: Boolean(input.confirmed),
      source: input.source || "",
      fingerprint: context ? [context.providerJobId, context.canonicalUrl, context.title, context.company, context.contentHash].join("|") : ""
    };
  }

  function selectionRejection(reason) {
    return { available: true, ambiguous: true, reason, root: null, text: "", confirmed: false, fingerprint: "" };
  }

  function visibleNodes(doc, selectors) {
    const nodes = [];
    const seen = new Set();
    for (const selector of selectors || []) {
      let matches = [];
      try { matches = Array.from(doc?.querySelectorAll?.(selector) || []); } catch {}
      for (const node of matches) {
        if (!node || seen.has(node) || isHidden(node)) continue;
        seen.add(node);
        nodes.push(node);
      }
    }
    return nodes;
  }

  function isHidden(node) {
    if (!node) return true;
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

  window.RoleSiftExtractors = window.RoleSiftExtractors || {};
  window.RoleSiftExtractors.resolveCurrentJobSelection = resolveCurrentJobSelection;
  window.RoleSiftExtractors.extractGenericJobBoard = extractGenericJobBoard;
})();
