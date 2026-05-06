(function () {
  function extractGoogleJob() {
    const text = window.RoleSiftShared.getVisibleText(document.body);
    const isLikelyGoogleJobs =
      /google\./i.test(location.hostname) &&
      (/Jobs|job alert|Apply|salary|posted/i.test(text) || /search/i.test(location.pathname));

    if (!isLikelyGoogleJobs) return null;

    const title =
      readByRoleHeading() ||
      readFirstText(["[data-job-title]", ".BjJfJf", "h1", "h2"]) ||
      "Detected Google job";

    const company =
      readFirstText(["[data-company-name]", ".vNEEBe", ".nJlQNd"]) ||
      parseAfterTitle(text, title) ||
      "Unknown company";

    const locationText =
      readFirstText(["[data-location]", ".Qk80Jf", ".oNwCmf"]) ||
      parseLocation(text);

    const description =
      readFirstText(["[data-job-description]", ".HBvzbc", ".YgLbBe"]) ||
      text;

    return window.RoleSiftShared.makeExtractedJob({
      title,
      company,
      location: locationText,
      salaryRange: window.RoleSiftShared.extractSalary(text),
      contractType: window.RoleSiftShared.inferContractType(text),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(text),
      description,
      rawText: text,
      postingAge: parsePostingAge(text),
      applicationUrl: location.href,
      sourceUrl: location.href,
      extractorId: "google-jobs"
    });
  }

  function readByRoleHeading() {
    const headings = Array.from(document.querySelectorAll('[role="heading"], h1, h2, h3'));
    const candidate = headings
      .map((node) => window.RoleSiftShared.cleanText(node.innerText || node.textContent || ""))
      .find((value) => /engineer|manager|designer|developer|analyst|consultant|director|lead|assistant/i.test(value));
    return candidate || "";
  }

  function readFirstText(selectors) {
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const text = node ? window.RoleSiftShared.cleanText(node.innerText || node.textContent || "") : "";
      if (text) return text;
    }
    return "";
  }

  function parseAfterTitle(text, title) {
    const lines = String(text || "").split("\n").map(window.RoleSiftShared.cleanText).filter(Boolean);
    const index = lines.findIndex((line) => line === title);
    return index >= 0 ? lines[index + 1] || "" : "";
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
  window.RoleSiftExtractors.extractGoogleJob = extractGoogleJob;
})();
