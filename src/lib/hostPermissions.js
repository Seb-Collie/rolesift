(function () {
  const root = typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : globalThis);

  const SUPPORTED_PROVIDER_LABELS = Object.freeze({
    linkedin: "LinkedIn",
    indeed: "Indeed",
    greenhouse: "Greenhouse",
    lever: "Lever",
    workday: "Workday"
  });

  function permissionDescriptorForUrl(url = "", domainPolicy = root.RoleSiftDomainPolicy, options = {}) {
    const parsed = parseWebUrl(url);
    if (!parsed) return emptyDescriptor();
    const hostname = parsed.hostname.toLowerCase();
    const originPattern = `${parsed.protocol}//${hostname}/*`;
    const provider = domainPolicy?.scannerProviderForUrl?.(parsed.href) || "generic";
    const basePatterns = supportedRequestPatterns(provider, hostname, parsed.protocol) || [originPattern];
    const embedded = supportedEmbeddedFrameOrigins(options.additionalOrigins, domainPolicy);
    const requestPatterns = [...new Set([...basePatterns, ...embedded.patterns])];
    const embeddedProviderLabels = [...new Set(embedded.providers.map((item) => SUPPORTED_PROVIDER_LABELS[item]).filter(Boolean))];
    const baseLabel = SUPPORTED_PROVIDER_LABELS[provider] || hostname;
    return {
      provider,
      providerLabel: embeddedProviderLabels.length ? `${baseLabel} and ${embeddedProviderLabels.join(" / ")}` : baseLabel,
      supportedProvider: Boolean(SUPPORTED_PROVIDER_LABELS[provider]),
      hostname,
      originPattern,
      requestPatterns,
      requestPattern: requestPatterns[0] || originPattern,
      embeddedOriginPatterns: embedded.patterns,
      embeddedProviders: embedded.providers,
      scope: embedded.patterns.length
        ? "embedded_supported_provider"
        : requestPatterns.length > 1 || requestPatterns[0] !== originPattern ? "supported_provider" : "exact_origin"
    };
  }

  function supportedEmbeddedFrameOrigins(origins = [], domainPolicy = root.RoleSiftDomainPolicy) {
    const patterns = [];
    const providers = [];
    for (const value of Array.isArray(origins) ? origins.slice(0, 20) : []) {
      const parsed = parseWebUrl(value);
      if (!parsed || parsed.protocol !== "https:") continue;
      const provider = domainPolicy?.scannerProviderForUrl?.(parsed.href) || "generic";
      if (!new Set(["greenhouse", "lever", "workday"]).has(provider)) continue;
      const hostname = parsed.hostname.toLowerCase();
      const pattern = `${parsed.protocol}//${hostname}/*`;
      if (!patterns.includes(pattern)) patterns.push(pattern);
      if (!providers.includes(provider)) providers.push(provider);
    }
    return { patterns, providers };
  }

  function supportedRequestPatterns(provider, hostname, protocol) {
    if (protocol !== "https:") return null;
    if (provider === "linkedin" && (hostname === "linkedin.com" || hostname === "www.linkedin.com")) {
      return ["https://linkedin.com/*", "https://www.linkedin.com/*"];
    }
    if (provider === "indeed") return [`https://${hostname}/*`];
    if (provider === "greenhouse" && isDedicatedGreenhouseJobHost(hostname)) return [`https://${hostname}/*`];
    if (provider === "lever" && (hostname === "jobs.lever.co" || hostname.endsWith(".jobs.lever.co"))) {
      return [`https://${hostname}/*`];
    }
    if (provider === "workday") {
      if (hostname === "myworkdayjobs.com" || hostname.endsWith(".myworkdayjobs.com")) {
        return ["https://*.myworkdayjobs.com/*"];
      }
      if (hostname === "workdayjobs.com" || hostname.endsWith(".workdayjobs.com")) {
        return ["https://*.workdayjobs.com/*"];
      }
    }
    return null;
  }

  function isDedicatedGreenhouseJobHost(hostname = "") {
    return hostname === "boards.greenhouse.io" ||
      hostname === "job-boards.greenhouse.io" ||
      hostname.endsWith(".job-boards.greenhouse.io") ||
      hostname === "job-boards.greenhouse.com" ||
      hostname.endsWith(".job-boards.greenhouse.com");
  }

  async function containsCurrentOrigin(permissionsApi, descriptor) {
    if (!permissionsApi?.contains || !descriptor?.originPattern) return false;
    return Boolean(await permissionsApi.contains({ origins: [descriptor.originPattern] }));
  }

  async function containsRequestedAccess(permissionsApi, descriptor) {
    if (!permissionsApi?.contains || !descriptor?.requestPatterns?.length) return false;
    return Boolean(await permissionsApi.contains({ origins: descriptor.requestPatterns }));
  }

  async function requestPersistentAccess(permissionsApi, descriptor, options = {}) {
    if (!permissionsApi?.request || !descriptor?.requestPatterns?.length) {
      return { granted: false, requested: false, alreadyGranted: false, reason: "permissions_api_unavailable" };
    }
    const prechecked = options.precheckedCurrentOriginAccess;
    const alreadyGranted = prechecked === true || (prechecked === undefined && await containsRequestedAccess(permissionsApi, descriptor));
    if (alreadyGranted) {
      return { granted: true, requested: false, alreadyGranted: true, descriptor };
    }
    const granted = Boolean(await permissionsApi.request({ origins: descriptor.requestPatterns }));
    return { granted, requested: true, alreadyGranted: false, descriptor };
  }

  function parseWebUrl(url = "") {
    try {
      const parsed = new URL(String(url || ""));
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
    } catch {
      return null;
    }
  }

  function emptyDescriptor() {
    return {
      provider: "unknown",
      providerLabel: "this site",
      supportedProvider: false,
      hostname: "",
      originPattern: "",
      requestPatterns: [],
      requestPattern: "",
      embeddedOriginPatterns: [],
      embeddedProviders: [],
      scope: "none"
    };
  }

  const api = {
    SUPPORTED_PROVIDER_LABELS,
    permissionDescriptorForUrl,
    supportedEmbeddedFrameOrigins,
    containsCurrentOrigin,
    containsRequestedAccess,
    requestPersistentAccess,
    isDedicatedGreenhouseJobHost
  };

  root.RoleSiftHostPermissions = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
