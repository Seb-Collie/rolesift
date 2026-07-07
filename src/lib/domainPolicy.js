(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);

  const SCAN_MODES = {
    restrictedExpandedCurrentJobScan: "restricted_expanded_current_job_scan",
    approvedDirectScan: "approved_direct_scan",
    manualPasteFallback: "manual_paste_fallback",
    unknownManualOrExpandedScanDefault: "unknown_manual_or_expanded_scan_default",

    // Backwards-compatible aliases used by older extension/backend code.
    restrictedManual: "restricted_expanded_current_job_scan",
    approvedDirect: "approved_direct_scan",
    unknownManualByDefault: "unknown_manual_or_expanded_scan_default"
  };

  const SOURCE_MODES = {
    userInitiatedExpandedCurrentJobScan: "user_initiated_expanded_current_job_scan",
    manualPaste: "manual_paste",
    approvedDirectScan: "approved_direct_scan",

    // Backwards-compatible alias for pre-policy-hardening payloads.
    approvedDirect: "approved_direct_scan"
  };

  const LEGACY_SOURCE_MODES = {
    approvedDirect: "approved_direct",
    restrictedManual: "restricted_manual",
    unknownManualByDefault: "unknown_manual_by_default"
  };

  const DESCRIPTION_STATES = {
    collapsedDetected: "collapsed_detected",
    expandedLikely: "expanded_likely",
    unknown: "unknown",
    manualPaste: "manual_paste"
  };

  const SCAN_QUALITIES = {
    expandedCurrentJob: "expanded_current_job",
    partialOrUncertain: "partial_or_uncertain",
    manualPaste: "manual_paste"
  };

  const EXTRACTION_METHODS = {
    userInitiatedExpandedDom: "user_initiated_expanded_dom",
    manualPaste: "manual_paste",
    approvedDirectSource: "approved_direct_source"
  };

  const restrictedDomains = Object.freeze([
    "linkedin.com",
    "www.linkedin.com",
    "indeed.com",
    "uk.indeed.com",
    "glassdoor.com",
    "glassdoor.co.uk",
    "reed.co.uk",
    "www.reed.co.uk",
    "totaljobs.com",
    "www.totaljobs.com",
    "milkround.com",
    "www.milkround.com",
    "gradcracker.com",
    "www.gradcracker.com",
    "brightnetwork.co.uk",
    "www.brightnetwork.co.uk",
    "targetjobs.co.uk",
    "www.targetjobs.co.uk",
    "groupgti.com",
    "prospects.ac.uk",
    "www.prospects.ac.uk"
  ]);

  const approvedDirectScanDomains = Object.freeze([
    "rolesift.com",
    "www.rolesift.com",
    "localhost",
    "127.0.0.1"
  ]);

  const scannerProviderDomains = Object.freeze([
    ["linkedin", ["linkedin.com"]],
    ["indeed", ["indeed.com", "indeed.co.uk"]],
    ["greenhouse", ["greenhouse.io", "greenhouse.com"]],
    ["lever", ["lever.co"]],
    ["workday", ["workdayjobs.com", "myworkdayjobs.com"]],
    ["ashby", ["ashbyhq.com"]],
    ["welcome_to_the_jungle", ["otta.com", "welcometothejungle.com"]],
    ["brightnetwork", ["brightnetwork.co.uk"]],
    ["targetjobs", ["targetjobs.co.uk"]],
    ["handshake", ["handshake.co.uk", "joinhandshake.com"]],
    ["gradcracker", ["gradcracker.com"]]
  ]);

  function getScanModeForUrl(url, options = {}) {
    const hostname = hostnameFromUrl(url);
    if (!hostname) {
      return scanModeResult(SCAN_MODES.unknownManualOrExpandedScanDefault, "", false, false);
    }

    const restrictedDomain = matchingDomain(hostname, restrictedDomains);
    if (restrictedDomain) {
      return scanModeResult(SCAN_MODES.restrictedExpandedCurrentJobScan, hostname, true, false, restrictedDomain);
    }

    const approvedDomains = approvedDomainList(options.approvedDirectScanDomains);
    const approvedDomain = matchingDomain(hostname, approvedDomains);
    if (approvedDomain) {
      return scanModeResult(SCAN_MODES.approvedDirectScan, hostname, false, true, approvedDomain);
    }

    return scanModeResult(SCAN_MODES.unknownManualOrExpandedScanDefault, hostname, false, false);
  }

  function getScanModeForDomain(domain, options = {}) {
    const hostname = normalizeHostname(domain);
    if (!hostname) return scanModeResult(SCAN_MODES.unknownManualOrExpandedScanDefault, "", false, false);
    return getScanModeForUrl(`https://${hostname}/`, options);
  }

  function isRestrictedUrl(url) {
    return getScanModeForUrl(url).scanMode === SCAN_MODES.restrictedExpandedCurrentJobScan;
  }

  function isApprovedDirectScanUrl(url, options = {}) {
    return getScanModeForUrl(url, options).scanMode === SCAN_MODES.approvedDirectScan;
  }

  function sourceModeForUrl(url, requestedMode = "") {
    const policy = getScanModeForUrl(url);
    const mode = normalizeSourceMode(requestedMode);
    if (mode === SOURCE_MODES.approvedDirectScan && policy.scanMode === SCAN_MODES.approvedDirectScan) {
      return SOURCE_MODES.approvedDirectScan;
    }
    if (mode === SOURCE_MODES.userInitiatedExpandedCurrentJobScan && policy.scanMode !== SCAN_MODES.approvedDirectScan) {
      return SOURCE_MODES.userInitiatedExpandedCurrentJobScan;
    }
    return SOURCE_MODES.manualPaste;
  }

  function normalizeSourceMode(value = "") {
    const cleanValue = String(value || "").trim().toLowerCase();
    if (cleanValue === SOURCE_MODES.approvedDirectScan || cleanValue === LEGACY_SOURCE_MODES.approvedDirect) {
      return SOURCE_MODES.approvedDirectScan;
    }
    if (cleanValue === SOURCE_MODES.userInitiatedExpandedCurrentJobScan) {
      return SOURCE_MODES.userInitiatedExpandedCurrentJobScan;
    }
    return SOURCE_MODES.manualPaste;
  }

  function hostnameFromUrl(url) {
    const value = String(url || "").trim();
    if (!value) return "";
    try {
      return normalizeHostname(new URL(value).hostname);
    } catch {
      return normalizeHostname(value);
    }
  }

  function normalizeHostname(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^\/\//, "")
      .split(/[/?#:]/)[0]
      .replace(/\.+$/, "");
  }

  function matchingDomain(hostname, domains) {
    const host = normalizeHostname(hostname);
    if (!host) return "";
    return approvedDomainList(domains).find((domain) => domainMatches(host, domain)) || "";
  }

  function domainMatches(hostname, domain) {
    const host = normalizeHostname(hostname);
    const cleanDomain = normalizeHostname(domain);
    if (!host || !cleanDomain) return false;
    return host === cleanDomain || host.endsWith(`.${cleanDomain}`);
  }

  function scannerProviderForUrl(url) {
    const hostname = hostnameFromUrl(url);
    if (!hostname) return "unknown";
    for (const [provider, domains] of scannerProviderDomains) {
      if (domains.some((domain) => domainMatches(hostname, domain))) return provider;
    }
    return "generic";
  }

  function approvedDomainList(domains) {
    const source = Array.isArray(domains) && domains.length ? domains : approvedDirectScanDomains;
    return [...new Set(source.map(normalizeHostname).filter(Boolean))];
  }

  function scanModeResult(scanMode, hostname, restricted, approvedDirect, matchedDomain = "") {
    return {
      scanMode,
      hostname,
      domain: hostname,
      matchedDomain,
      restricted: Boolean(restricted),
      approvedDirect: Boolean(approvedDirect),
      manualRequired: scanMode !== SCAN_MODES.approvedDirectScan
    };
  }

  const api = {
    SCAN_MODES,
    SOURCE_MODES,
    LEGACY_SOURCE_MODES,
    DESCRIPTION_STATES,
    SCAN_QUALITIES,
    EXTRACTION_METHODS,
    restrictedDomains,
    approvedDirectScanDomains,
    scannerProviderDomains,
    getScanModeForUrl,
    getScanModeForDomain,
    isRestrictedUrl,
    isApprovedDirectScanUrl,
    sourceModeForUrl,
    normalizeSourceMode,
    hostnameFromUrl,
    normalizeHostname,
    matchingDomain,
    domainMatches,
    scannerProviderForUrl
  };

  root.RoleSiftDomainPolicy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
