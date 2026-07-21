(function () {
  const config = window.__ROLESIFT_FIXTURE_CONFIG || {};

  function clean(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function includes(text, needle) {
    return clean(text).toLowerCase().includes(clean(needle).toLowerCase());
  }

  function stableFixtureHash(value) {
    let hash = 2166136261;
    for (const character of clean(value)) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return `fixture-fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
  }

  function canonicalUrl(value) {
    try {
      const url = new URL(value, window.location.href);
      url.hash = "";
      for (const key of [...url.searchParams.keys()]) {
        if (/^(?:utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
      }
      return url.toString();
    } catch {
      return "";
    }
  }

  function safeSummary(result) {
    const job = result?.job || {};
    const readiness = result?.readiness || {};
    const description = clean(job.description || job.rawText || "");
    const expected = config.expected || {};
    const title = clean(job.title || job.jobTitle || readiness.title || "");
    const company = clean(job.company || job.companyName || readiness.company || "");
    const location = clean(job.location || readiness.location || "");
    const providerJobId = clean(job.providerJobId || job.currentJobIdFromUrl || readiness.providerJobId || readiness.currentJobIdFromUrl || "");
    const ok = Boolean(result?.ok);
    const containsExpectedRoleText = expected.mustContain ? includes(description, expected.mustContain) : null;
    const containsForbiddenListText = expected.mustNotContain ? includes(description, expected.mustNotContain) : null;
    const containsPromoText = expected.promoText ? includes(description, expected.promoText) : null;
    const expectationChecks = [
      typeof expected.ok === "boolean" ? ok === expected.ok : true,
      expected.title ? title === clean(expected.title) : true,
      expected.company ? company === clean(expected.company) : true,
      expected.location ? location === clean(expected.location) : true,
      expected.locationAbsent === true ? (!location || location.toLowerCase() === "unknown location") : true,
      expected.providerJobId ? providerJobId === clean(expected.providerJobId) : true,
      expected.mustContain ? containsExpectedRoleText === true : true,
      expected.mustNotContain ? containsForbiddenListText === false : true,
      expected.promoText ? containsPromoText === false : true,
      Number.isFinite(Number(expected.maxDescriptionLength)) ? description.length <= Number(expected.maxDescriptionLength) : true,
      expected.code ? clean(result?.code || "") === clean(expected.code) : true
    ];
    return {
      evidenceType: "fixture",
      fixture: config.id || "",
      user: clean(config.userAlias || "fixture-user"),
      tabFrameIdentity: clean(config.tabFrameIdentity || "fixture-tab:top-frame"),
      canonicalUrl: canonicalUrl(config.sourceUrl || window.location.href),
      contentHash: clean(job.contentHash || readiness.contentHash || "") || stableFixtureHash(description),
      tier: clean(config.tier || "extraction-only"),
      resultId: clean(result?.scanResultId || result?.resultId || ""),
      settlementOutcome: clean(result?.settlementOutcome || "not-submitted-fixture"),
      ok,
      code: result?.code || "",
      error: clean(result?.error || ""),
      title,
      company,
      location,
      provider: clean(job.provider || readiness.provider || ""),
      providerJobId,
      confidence: clean(job.confidence || readiness.confidence || ""),
      selectedExtractionPath: clean(job.selectedExtractionPath || readiness.selectedExtractionPath || ""),
      descriptionLength: description.length,
      containsExpectedRoleText,
      containsForbiddenListText,
      containsPromoText,
      expectationPassed: expectationChecks.every(Boolean),
      backendCallAttempted: Boolean(result?.backendCallAttempted || readiness.backendCallAttempted),
      creditReservationReached: Boolean(result?.creditReservationReached || readiness.creditReservationReached),
      warning: clean(readiness.warning || ""),
      canScanCurrentJob: Boolean(readiness.canScanCurrentJob)
    };
  }

  function renderSummary(summary) {
    const output = document.querySelector("[data-fixture-output]");
    if (output) output.textContent = JSON.stringify(summary, null, 2);
    document.body.dataset.qaRan = "true";
    document.body.dataset.qaOk = summary.ok ? "true" : "false";
    document.body.dataset.qaExpectationPassed = summary.expectationPassed ? "true" : "false";
    document.body.dataset.qaCode = summary.code || "";
    document.body.dataset.qaSelectedPath = summary.selectedExtractionPath || "";
    document.body.dataset.qaDescriptionLength = String(summary.descriptionLength || 0);
  }

  function runScannerFixture() {
    const api = window.RoleSiftCurrentJobScan;
    if (!api?.extractCurrentJobForScan) {
      renderSummary({ fixture: config.id || "", ok: false, code: "SCANNER_API_MISSING", error: "RoleSiftCurrentJobScan was not loaded." });
      return;
    }
    try {
      const result = api.extractCurrentJobForScan({
        document,
        url: config.sourceUrl || window.location.href,
        skipLinkedInReadinessWait: true
      });
      renderSummary(safeSummary(result));
    } catch (error) {
      renderSummary({ fixture: config.id || "", ok: false, code: "FIXTURE_EXCEPTION", error: clean(error?.message || error) });
    }
  }

  window.runScannerFixture = runScannerFixture;
  window.addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector("[data-run-scanner-fixture]");
    if (button) button.addEventListener("click", runScannerFixture);
  });
})();
