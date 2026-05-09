(function () {
  function extractLinkedInJob() {
    if (window.RoleSiftPreview && typeof window.RoleSiftPreview.getCurrentJob === "function") {
      return window.RoleSiftShared.makeExtractedJob({
        ...window.RoleSiftPreview.getCurrentJob(),
        extractorId: "preview-linkedin"
      });
    }

    expandLinkedInJobDetails();

    const text = window.RoleSiftShared.getVisibleText(document.body);
    if (!/linkedin\.com\/jobs/i.test(location.href) && !/Easy Apply|applicants|About the job|Apply/i.test(text)) {
      return null;
    }

    const title =
      readFirstText([
        ".jobs-unified-top-card__job-title h1",
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        ".jobs-details-top-card__job-title",
        "h1"
      ]) || parseLine(text, 0);

    const company =
      readFirstText([
        ".jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name",
        ".jobs-details-top-card__company-url",
        "a[href*='/company/']"
      ]) || parseCompany(text);

    const locationText =
      readFirstText([
        ".job-details-jobs-unified-top-card__primary-description-container",
        ".jobs-unified-top-card__bullet",
        ".jobs-unified-top-card__workplace-type"
      ]) || parseLocation(text);

    const description =
      readRichestText([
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
      ]) || text;
    const rawText = mergeText(description, text);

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

  function expandLinkedInJobDetails() {
    const buttons = Array.from(document.querySelectorAll("button, [role='button']"));
    buttons.forEach((button) => {
      const label = window.RoleSiftShared.cleanText([
        button.getAttribute("aria-label"),
        button.innerText,
        button.textContent
      ].filter(Boolean).join(" "));
      const looksLikeJobDetailsToggle = /show more|see more|more details|read more/i.test(label) &&
        Boolean(button.closest(".jobs-description, #job-details, .jobs-details__main-content, .jobs-search__job-details"));
      if (!looksLikeJobDetailsToggle) return;
      if (button.getAttribute("aria-expanded") === "true") return;
      try {
        button.click();
      } catch (error) {
        // Best-effort only; textContent fallback still catches content LinkedIn leaves in the DOM.
      }
    });
  }

  function parseLine(text, index) {
    return window.RoleSiftShared.cleanText(String(text || "").split("\n")[index] || "");
  }

  function parseCompany(text) {
    const lines = String(text || "").split("\n").map(window.RoleSiftShared.cleanText).filter(Boolean);
    const titleIndex = lines.findIndex((line) => /engineer|manager|designer|developer|analyst|consultant|director|lead/i.test(line));
    return lines[titleIndex + 1] || "";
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
