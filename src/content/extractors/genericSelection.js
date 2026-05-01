(function () {
  function hasSelection() {
    return Boolean(getSelectedText());
  }

  function getSelectedText() {
    return window.RoleCheckShared.cleanText(String(window.getSelection ? window.getSelection() : ""));
  }

  function extractFromText(text, sourceUrl) {
    const rawText = window.RoleCheckShared.cleanText(text);
    if (!rawText) return null;

    const lines = rawText.split("\n").map(window.RoleCheckShared.cleanText).filter(Boolean);
    const title = lines.find((line) => /engineer|manager|designer|developer|analyst|consultant|director|lead|assistant/i.test(line)) || lines[0] || "Selected job";
    const company = lines.find((line) => /ltd|limited|inc|llc|solutions|group|bank|studio|agency|technologies|systems/i.test(line)) || "Unknown company";
    const locationLine = lines.find((line) => /remote|hybrid|london|manchester|birmingham|uk|united kingdom|new york|san francisco/i.test(line)) || "";

    return window.RoleCheckShared.makeExtractedJob({
      title,
      company,
      location: locationLine,
      salaryRange: window.RoleCheckShared.extractSalary(rawText),
      contractType: window.RoleCheckShared.inferContractType(rawText),
      remoteSignal: window.RoleCheckShared.inferRemoteSignal(rawText),
      description: rawText,
      rawText,
      applicationUrl: sourceUrl || location.href,
      sourceUrl: sourceUrl || location.href,
      extractorId: "generic-selection"
    });
  }

  function extractFromSelection() {
    return extractFromText(getSelectedText(), location.href);
  }

  window.RoleCheckSelection = {
    hasSelection,
    getSelectedText,
    extractFromText,
    extractFromSelection
  };
})();

