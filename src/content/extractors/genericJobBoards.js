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

  function extractGenericJobBoard() {
    const config = siteConfigFor(location.hostname);
    if (!config) return null;

    const visibleText = window.RoleSiftShared.getVisibleText(document.body);
    if (!looksLikeJobPage(visibleText, location.pathname)) return null;

    const rawText = mergeText(
      metaContent("description"),
      metaContent("og:description"),
      readRichestText(config.selectors.description),
      visibleText
    );
    if (rawText.length < 220) return null;

    const title = cleanTitle([
      Metadata.extractJsonLdJobMetadata?.(document)?.title,
      readFirstText(config.selectors.title),
      metaContent("og:title"),
      document.title
    ]);
    const company = cleanCompany([
      Metadata.extractJsonLdJobMetadata?.(document)?.company,
      readFirstText(config.selectors.company),
      parseCompanyFromLines(rawText, title)
    ]);
    const locationText =
      readFirstText(config.selectors.location) ||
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

    return window.RoleSiftShared.makeExtractedJob({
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
      sourceSite: config.sourceSite,
      sourceLabel: config.sourceLabel,
      extractionConfidence: confidence,
      extractionWarnings: warnings,
      extractorId: `${config.sourceSite}-generic`
    });
  }

  function siteConfigFor(hostname) {
    const cleanHost = String(hostname || "").replace(/^www\./i, "");
    return SITE_CONFIG.find((config) => config.hostPattern.test(cleanHost)) || null;
  }

  function looksLikeJobPage(text, pathname) {
    const pathLooksRelevant = /job|jobs|vacancy|vacancies|internship|graduate|placement|opportunit/i.test(String(pathname || ""));
    return pathLooksRelevant || JOB_TERMS.test(text);
  }

  function readFirstText(selectors) {
    for (const selector of selectors || []) {
      const node = document.querySelector(selector);
      const text = node ? window.RoleSiftShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function readRichestText(selectors) {
    const candidates = [];
    (selectors || []).forEach((selector) => {
      document.querySelectorAll(selector).forEach((node) => {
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
    if (description.length < 700) warnings.push("Visible job description looks short; selected text fallback may be more accurate.");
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

  window.RoleSiftExtractors = window.RoleSiftExtractors || {};
  window.RoleSiftExtractors.extractGenericJobBoard = extractGenericJobBoard;
})();
