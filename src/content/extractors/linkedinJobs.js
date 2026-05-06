(function () {
  function extractLinkedInJob() {
    if (window.RoleSiftPreview && typeof window.RoleSiftPreview.getCurrentJob === "function") {
      return window.RoleSiftShared.makeExtractedJob({
        ...window.RoleSiftPreview.getCurrentJob(),
        extractorId: "preview-linkedin"
      });
    }

    const text = window.RoleSiftShared.getVisibleText(document.body);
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

    const salaryRange = window.RoleSiftShared.extractSalary(text);

    return window.RoleSiftShared.makeExtractedJob({
      title,
      company,
      location: locationText,
      salaryRange,
      contractType: window.RoleSiftShared.inferContractType(text),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(text),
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
      const text = node ? window.RoleSiftShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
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
