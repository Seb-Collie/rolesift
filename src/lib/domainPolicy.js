(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);

  const SCAN_MODES = {
    restrictedManual: "restricted_manual",
    approvedDirect: "approved_direct",
    unknownManualByDefault: "unknown_manual_by_default"
  };

  const SOURCE_MODES = {
    manualPaste: "manual_paste",
    approvedDirect: "approved_direct"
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

  function getScanModeForUrl(url, options = {}) {
    const hostname = hostnameFromUrl(url);
    if (!hostname) {
      return scanModeResult(SCAN_MODES.unknownManualByDefault, "", false, false);
    }

    const restrictedDomain = matchingDomain(hostname, restrictedDomains);
    if (restrictedDomain) {
      return scanModeResult(SCAN_MODES.restrictedManual, hostname, true, false, restrictedDomain);
    }

    const approvedDomains = approvedDomainList(options.approvedDirectScanDomains);
    const approvedDomain = matchingDomain(hostname, approvedDomains);
    if (approvedDomain) {
      return scanModeResult(SCAN_MODES.approvedDirect, hostname, false, true, approvedDomain);
    }

    return scanModeResult(SCAN_MODES.unknownManualByDefault, hostname, false, false);
  }

  function getScanModeForDomain(domain, options = {}) {
    const hostname = normalizeHostname(domain);
    if (!hostname) return scanModeResult(SCAN_MODES.unknownManualByDefault, "", false, false);
    return getScanModeForUrl(`https://${hostname}/`, options);
  }

  function isRestrictedUrl(url) {
    return getScanModeForUrl(url).scanMode === SCAN_MODES.restrictedManual;
  }

  function isApprovedDirectScanUrl(url, options = {}) {
    return getScanModeForUrl(url, options).scanMode === SCAN_MODES.approvedDirect;
  }

  function sourceModeForUrl(url, requestedMode = "") {
    const policy = getScanModeForUrl(url);
    if (String(requestedMode || "").toLowerCase() === SOURCE_MODES.approvedDirect &&
        policy.scanMode === SCAN_MODES.approvedDirect) {
      return SOURCE_MODES.approvedDirect;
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
      manualRequired: scanMode !== SCAN_MODES.approvedDirect
    };
  }

  const api = {
    SCAN_MODES,
    SOURCE_MODES,
    restrictedDomains,
    approvedDirectScanDomains,
    getScanModeForUrl,
    getScanModeForDomain,
    isRestrictedUrl,
    isApprovedDirectScanUrl,
    sourceModeForUrl,
    hostnameFromUrl,
    normalizeHostname,
    matchingDomain,
    domainMatches
  };

  root.RoleSiftDomainPolicy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
