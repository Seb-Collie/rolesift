(function () {
  const Metadata = window.RoleSiftJobMetadata || {};

  function extractLinkedInJob() {
    const isLinkedInHost = window.RoleSiftDomainPolicy?.domainMatches?.(
      window.RoleSiftDomainPolicy.hostnameFromUrl(location.href),
      "linkedin.com"
    ) || false;
    if (!isLinkedInHost) return null;

    if (window.RoleSiftPreview && typeof window.RoleSiftPreview.getCurrentJob === "function") {
      return window.RoleSiftShared.makeExtractedJob({
        ...window.RoleSiftPreview.getCurrentJob(),
        extractorId: "preview-linkedin"
      });
    }

    const pageTextForDetection = window.RoleSiftShared.getVisibleText(document.body);
    if (!/\/jobs(?:\/|$)/i.test(location.pathname || "")) {
      return null;
    }

    const listingShell = looksLikeLinkedInListingShell(pageTextForDetection);
    const title = firstUsefulTitle([
      readFirstText([
        ".jobs-unified-top-card__job-title h1",
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        ".jobs-details-top-card__job-title",
        ".jobs-details__main-content h1",
        ".jobs-search__job-details h1"
      ]),
      metadataTitleFromPage()
    ]);
    if (!title && listingShell) return null;

    const description = readRichestText([
      ".jobs-search__job-details--container",
      ".jobs-search__job-details",
      ".jobs-details",
      ".jobs-details__main-content",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      "#job-details",
      ".jobs-description",
      ".jobs-details__main-content"
    ]);
    if (description.length < 120) return null;

    const company = firstUsefulCompany([
      readFirstText([
        ".jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name",
        ".jobs-details-top-card__company-url",
        "a[href*='/company/']"
      ]),
      parseCompany(description, title)
    ]);

    const locationText =
      readFirstText([
        ".topcard__flavor-row .topcard__flavor--bullet",
        ".job-details-jobs-unified-top-card__primary-description-container",
        ".jobs-unified-top-card__bullet",
        ".jobs-unified-top-card__workplace-type"
      ]) || parseLocation(description);
    const rawText = mergeText(description, locationText);

    const salaryRange = window.RoleSiftShared.extractSalary(rawText);

    return window.RoleSiftShared.makeExtractedJob({
      title,
      company,
      location: locationText,
      salaryRange,
      contractType: window.RoleSiftShared.inferContractType(rawText),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(rawText),
      description,
      rawText,
      postingAge: parsePostingAge(rawText),
      applicationUrl: location.href,
      sourceUrl: location.href,
      extractorId: "linkedin-jobs"
    });
  }

  function firstUsefulTitle(values) {
    if (Metadata.firstUsefulJobTitle) return Metadata.firstUsefulJobTitle(values);
    return values.map(window.RoleSiftShared.cleanText).find(Boolean) || "";
  }

  function firstUsefulCompany(values) {
    if (Metadata.firstUsefulCompanyName) return Metadata.firstUsefulCompanyName(values);
    return values.map(window.RoleSiftShared.cleanText).find(Boolean) || "";
  }

  function metadataTitleFromPage() {
    const structured = Metadata.extractJsonLdJobMetadata
      ? Metadata.extractJsonLdJobMetadata(document)
      : null;
    return structured?.title || metaContent("og:title") || metaContent("twitter:title") || document.title || "";
  }

  function metaContent(name) {
    const escaped = window.CSS?.escape ? window.CSS.escape(name) : String(name || "").replace(/"/g, '\\"');
    const node = document.querySelector(`meta[name="${escaped}"], meta[property="${escaped}"]`);
    return window.RoleSiftShared.cleanText(node?.getAttribute?.("content") || "");
  }

  function readFirstText(selectors) {
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const text = node ? window.RoleSiftShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function readRichestText(selectors) {
    const candidates = [];
    selectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((node) => {
        candidates.push(nodeText(node));
      });
    });
    return candidates
      .map(window.RoleSiftShared.cleanText)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)[0] || "";
  }

  function nodeText(node) {
    if (!node) return "";
    const visibleText = node.innerText || "";
    const fullDomText = node.textContent || "";
    return fullDomText.length > visibleText.length ? fullDomText : visibleText;
  }

  function mergeText(...values) {
    return window.RoleSiftShared.cleanText(values.filter(Boolean).join("\n\n"));
  }

  function parseCompany(text, title = "") {
    const lines = String(text || "").split("\n").map(window.RoleSiftShared.cleanText).filter(Boolean);
    const titleIndex = title
      ? lines.findIndex((line) => line.toLowerCase() === title.toLowerCase())
      : lines.findIndex((line) => /engineer|manager|designer|developer|analyst|consultant|director|lead|graduate|intern|associate/i.test(line));
    return firstUsefulCompany(lines.slice(Math.max(0, titleIndex + 1), titleIndex >= 0 ? titleIndex + 7 : 8));
  }

  function looksLikeLinkedInListingShell(text) {
    const path = String(location.pathname || "").toLowerCase();
    const lower = String(text || "").toLowerCase();
    const hasJobDetail = Boolean(document.querySelector([
      ".jobs-search__job-details",
      ".jobs-details__main-content",
      ".jobs-unified-top-card",
      ".job-details-jobs-unified-top-card__job-title"
    ].join(",")));
    return !hasJobDetail && (
      /\/jobs\/(?:search|collections|recommended|people-also-viewed|viewed)/i.test(path) ||
      /\b(?:jobs & opportunities|job alerts|recommended jobs|similar jobs|new jobs for you|search results)\b/i.test(lower)
    );
  }

  function parseLocation(text) {
    const match = String(text || "").match(/([A-Z][A-Za-z .'-]+,\s*(?:UK|United Kingdom|US|USA|Remote|Hybrid)[^\n]*)/);
    return match ? window.RoleSiftShared.cleanText(match[1]) : "";
  }

  function parsePostingAge(text) {
    const match = String(text || "").match(/(\d+\s+(?:hour|day|week|month)s?\s+ago|Just now)/i);
    return match ? match[1] : "";
  }

  window.RoleSiftExtractors = window.RoleSiftExtractors || {};
  window.RoleSiftExtractors.extractLinkedInJob = extractLinkedInJob;
})();
