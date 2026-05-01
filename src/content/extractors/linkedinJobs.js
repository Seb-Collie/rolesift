(function () {
  function extractLinkedInJob() {
    if (window.RoleCheckPreview && typeof window.RoleCheckPreview.getCurrentJob === "function") {
      return window.RoleCheckShared.makeExtractedJob({
        ...window.RoleCheckPreview.getCurrentJob(),
        extractorId: "preview-linkedin"
      });
    }

    const text = window.RoleCheckShared.getVisibleText(document.body);
    if (!/linkedin\.com\/jobs/i.test(location.href) && !/Easy Apply|applicants|About the job/i.test(text)) {
      return null;
    }

    const title =
      readFirstText([
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        "h1"
      ]) || parseLine(text, 0);

    const company =
      readFirstText([
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name",
        "a[href*='/company/']"
      ]) || parseCompany(text);

    const locationText =
      readFirstText([
        ".job-details-jobs-unified-top-card__primary-description-container",
        ".jobs-unified-top-card__bullet",
        ".jobs-unified-top-card__workplace-type"
      ]) || parseLocation(text);

    const description =
      readFirstText([
        ".jobs-description-content__text",
        ".jobs-box__html-content",
        "#job-details"
      ]) || text;

    const salaryRange = window.RoleCheckShared.extractSalary(text);

    return window.RoleCheckShared.makeExtractedJob({
      title,
      company,
      location: locationText,
      salaryRange,
      contractType: window.RoleCheckShared.inferContractType(text),
      remoteSignal: window.RoleCheckShared.inferRemoteSignal(text),
      description,
      rawText: text,
      postingAge: parsePostingAge(text),
      applicationUrl: location.href,
      sourceUrl: location.href,
      extractorId: "linkedin-jobs"
    });
  }

  function readFirstText(selectors) {
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const text = node ? window.RoleCheckShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function parseLine(text, index) {
    return window.RoleCheckShared.cleanText(String(text || "").split("\n")[index] || "");
  }

  function parseCompany(text) {
    const lines = String(text || "").split("\n").map(window.RoleCheckShared.cleanText).filter(Boolean);
    const titleIndex = lines.findIndex((line) => /engineer|manager|designer|developer|analyst|consultant|director|lead/i.test(line));
    return lines[titleIndex + 1] || "";
  }

  function parseLocation(text) {
    const match = String(text || "").match(/([A-Z][A-Za-z .'-]+,\s*(?:UK|United Kingdom|US|USA|Remote|Hybrid)[^\n]*)/);
    return match ? window.RoleCheckShared.cleanText(match[1]) : "";
  }

  function parsePostingAge(text) {
    const match = String(text || "").match(/(\d+\s+(?:hour|day|week|month)s?\s+ago|Just now)/i);
    return match ? match[1] : "";
  }

  window.RoleCheckExtractors = window.RoleCheckExtractors || {};
  window.RoleCheckExtractors.extractLinkedInJob = extractLinkedInJob;
})();

