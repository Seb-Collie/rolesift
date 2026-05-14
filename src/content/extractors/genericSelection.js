(function () {
  function hasSelection() {
    return Boolean(getSelectedText());
  }

  function getSelectedText() {
    return window.RoleSiftShared.cleanText(String(window.getSelection ? window.getSelection() : ""));
  }

  function extractFromText(text, sourceUrl) {
    const rawText = window.RoleSiftShared.cleanText(text);
    if (!rawText) return null;

    const lines = rawText.split("\n").map(window.RoleSiftShared.cleanText).filter(Boolean);
    const title = firstUsefulTitle([
      lines.find((line) => /engineer|manager|designer|developer|analyst|consultant|director|lead|assistant|graduate|intern|associate/i.test(line)),
      lines[0]
    ]);
    const company = firstUsefulCompany(lines.find((line) => /ltd|limited|inc|llc|solutions|group|bank|studio|agency|technologies|systems/i.test(line)) || "");
    const locationLine = lines.find((line) => /remote|hybrid|london|manchester|birmingham|uk|united kingdom|new york|san francisco/i.test(line)) || "";

    return window.RoleSiftShared.makeExtractedJob({
      title,
      company,
      location: locationLine,
      salaryRange: window.RoleSiftShared.extractSalary(rawText),
      contractType: window.RoleSiftShared.inferContractType(rawText),
      remoteSignal: window.RoleSiftShared.inferRemoteSignal(rawText),
      description: rawText,
      rawText,
      applicationUrl: sourceUrl || location.href,
      sourceUrl: sourceUrl || location.href,
      sourceMode: "manual_paste",
      sourceDomain: window.RoleSiftDomainPolicy?.hostnameFromUrl?.(sourceUrl || location.href) || "",
      restrictedSource: true,
      eligibleForSharedJobInventory: false,
      extractorId: "generic-selection"
    });
  }

  function extractFromSelection() {
    return extractFromText(getSelectedText(), location.href);
  }

  function firstUsefulTitle(values) {
    if (window.RoleSiftJobMetadata?.firstUsefulJobTitle) return window.RoleSiftJobMetadata.firstUsefulJobTitle(values);
    return values.map(window.RoleSiftShared.cleanText).find(Boolean) || "";
  }

  function firstUsefulCompany(value) {
    if (window.RoleSiftJobMetadata?.firstUsefulCompanyName) return window.RoleSiftJobMetadata.firstUsefulCompanyName([value]);
    return window.RoleSiftShared.cleanText(value);
  }

  window.RoleSiftSelection = {
    hasSelection,
    getSelectedText,
    extractFromText,
    extractFromSelection
  };
})();
