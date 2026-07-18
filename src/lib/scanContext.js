(function (root) {
  const TRACKING_PARAMS = /^(?:utm_.+|fbclid|gclid|mc_[ce]id|ref|trk|trackingId)$/i;

  function cleanText(value) {
    const sharedClean = root.RoleSiftShared?.cleanText;
    if (typeof sharedClean === "function") return sharedClean(value || "");
    return String(value || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function canonicalizeUrl(value = "") {
    const source = String(value || "").trim();
    if (!/^https?:\/\//i.test(source)) return "";
    try {
      const url = new URL(source);
      url.hash = "";
      url.hostname = url.hostname.toLowerCase();
      if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
      [...url.searchParams.keys()].forEach((key) => {
        if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
      });
      url.searchParams.sort();
      if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
      return url.toString();
    } catch {
      return "";
    }
  }

  function providerJobId(job = {}, url = "") {
    const explicit = cleanText(job.providerJobId || job.provider_job_id || job.currentJobIdFromUrl || job.selectedCardJobId || job.jobId || job.job_id || job.externalJobId || job.requisitionId || "");
    if (explicit) return explicit.slice(0, 160);
    const source = canonicalizeUrl(url || job.sourceUrl || job.applicationUrl || "");
    if (!source) return "";
    try {
      const parsed = new URL(source);
      const greenhouseEmbedToken = /(^|\.)greenhouse\.io$/i.test(parsed.hostname) && /^\/embed\/job_app\/?$/i.test(parsed.pathname)
        ? parsed.searchParams.get("token")
        : "";
      const genericQueryId = firstJobIdentityParam(parsed, [
        "currentJobId",
        "jobId",
        "gh_jid"
      ]);
      const indeedQueryId = /(^|\.)indeed\.(?:com|co\.uk)$/i.test(parsed.hostname)
        ? firstJobIdentityParam(parsed, ["jk", "vjk", "fromjk"])
        : "";
      const workdayQueryId = /(^|\.)(?:myworkdayjobs|workday)\.com$/i.test(parsed.hostname)
        ? firstJobIdentityParam(parsed, ["requisitionId", "requisition_id", "reqId"])
        : "";
      const queryId = genericQueryId || indeedQueryId || workdayQueryId || greenhouseEmbedToken;
      if (queryId) return cleanText(queryId).slice(0, 160);
      const linkedIn = parsed.pathname.match(/\/jobs\/view\/(\d+)/i);
      if (linkedIn) return linkedIn[1];
      const greenhouse = parsed.pathname.match(/\/jobs\/(\d+)(?:\/|$)/i);
      if (greenhouse) return greenhouse[1];
      const lever = /(^|\.)lever\.co$/i.test(parsed.hostname)
        ? parsed.pathname.match(/\/([0-9a-f]{8}-[0-9a-f-]{27,})(?:\/|$)/i)
        : null;
      if (lever) return lever[1];
      const workday = /(^|\.)(?:myworkdayjobs|workday)\.com$/i.test(parsed.hostname)
        ? parsed.pathname.match(/\/(?:job|jobs)\/[^/?#]*[_/-]([A-Z]{1,8}\d{3,})(?:\/|$)/i)
        : null;
      if (workday) return workday[1];
    } catch {
      return "";
    }
    return "";
  }

  function firstJobIdentityParam(url, names = []) {
    const expected = new Set(names.map((name) => String(name || "").toLowerCase()));
    for (const [name, value] of url?.searchParams || []) {
      if (expected.has(String(name || "").toLowerCase()) && cleanText(value)) return value;
    }
    return "";
  }

  function contentHash(value = "") {
    const text = cleanText(typeof value === "object" ? value.description || value.descriptionText || value.rawText || value.scanText || "" : value).toLowerCase();
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16).padStart(8, "0")}_${text.length}`;
  }

  function normalizeIdentityText(value = "") {
    return cleanText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 240);
  }

  function create(input = {}) {
    const job = input.job && typeof input.job === "object" ? input.job : {};
    const canonicalUrl = canonicalizeUrl(input.canonicalUrl || input.url || job.sourceUrl || job.applicationUrl || "");
    return Object.freeze({
      tabId: Math.max(0, Number(input.tabId || 0)),
      frameId: input.frameId === undefined || input.frameId === null || input.frameId === ""
        ? -1
        : Number.isFinite(Number(input.frameId)) ? Number(input.frameId) : -1,
      sourceRoute: cleanText(input.sourceRoute || job.sourceMode || job.scanInputMode || "").slice(0, 120),
      canonicalUrl,
      providerJobId: providerJobId({ ...job, providerJobId: input.providerJobId || job.providerJobId }, canonicalUrl),
      title: cleanText(input.title || job.title || job.jobTitle || "").slice(0, 300),
      company: cleanText(input.company || job.company || job.companyName || "").slice(0, 300),
      location: cleanText(input.location || job.location || "").slice(0, 300),
      salary: cleanText(input.salary || job.salary || job.salaryRange || job.compensation || "").slice(0, 300),
      contractType: cleanText(input.contractType || job.contractType || job.employmentType || "").slice(0, 160),
      remoteSignal: cleanText(input.remoteSignal || job.remoteSignal || job.workplaceType || job.workplace_type || job.remoteType || "").slice(0, 160),
      contentHash: cleanText(input.contentHash || contentHash(job)).slice(0, 120),
      requestId: String(input.requestId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120)
    });
  }

  function pageMatches(expected = {}, current = {}) {
    const left = create(expected);
    const right = create(current);
    if (left.tabId && right.tabId && left.tabId !== right.tabId) return false;
    if (left.canonicalUrl && right.canonicalUrl && left.canonicalUrl !== right.canonicalUrl) return false;
    if (left.providerJobId && right.providerJobId && left.providerJobId !== right.providerJobId) return false;
    return true;
  }

  function matches(expected = {}, current = {}) {
    const left = create(expected);
    const right = create(current);
    if (!pageMatches(left, right)) return false;
    if (left.requestId && right.requestId && left.requestId !== right.requestId) return false;
    const frameChanged = left.frameId >= 0 && right.frameId >= 0 && left.frameId !== right.frameId;
    const stableJobSurvivedFrameReload = frameChanged && Boolean(
      left.canonicalUrl && right.canonicalUrl && left.canonicalUrl === right.canonicalUrl &&
      left.providerJobId && right.providerJobId && left.providerJobId === right.providerJobId &&
      left.contentHash && right.contentHash && left.contentHash === right.contentHash
    );
    if (frameChanged && !stableJobSurvivedFrameReload) return false;
    if (left.sourceRoute && right.sourceRoute && left.sourceRoute !== right.sourceRoute) return false;
    if (left.contentHash && right.contentHash && left.contentHash !== right.contentHash) return false;
    const leftTitle = normalizeIdentityText(left.title);
    const rightTitle = normalizeIdentityText(right.title);
    if (leftTitle && rightTitle && leftTitle !== rightTitle) return false;
    const leftCompany = normalizeIdentityText(left.company);
    const rightCompany = normalizeIdentityText(right.company);
    if (leftCompany && rightCompany && leftCompany !== rightCompany) return false;
    for (const key of ["location", "salary", "contractType", "remoteSignal"]) {
      const leftValue = normalizeIdentityText(left[key]);
      const rightValue = normalizeIdentityText(right[key]);
      if (leftValue && rightValue && leftValue !== rightValue) return false;
    }
    return true;
  }

  function resultPageMatches(expected = {}, current = {}) {
    const left = create(expected);
    const right = create(current);
    if (!pageMatches(left, right)) return false;
    if (left.requestId && right.requestId && left.requestId !== right.requestId) return false;
    if (left.sourceRoute && right.sourceRoute && left.sourceRoute !== right.sourceRoute) return false;

    const leftTitle = normalizeIdentityText(left.title);
    const rightTitle = normalizeIdentityText(right.title);
    if (leftTitle && rightTitle && leftTitle !== rightTitle) return false;
    const leftCompany = normalizeIdentityText(left.company);
    const rightCompany = normalizeIdentityText(right.company);
    if (leftCompany && rightCompany && leftCompany !== rightCompany) return false;

    const stableProviderIdentity = Boolean(
      left.providerJobId &&
      right.providerJobId &&
      left.providerJobId === right.providerJobId
    );
    const stableGenericIdentity = Boolean(
      left.canonicalUrl &&
      right.canonicalUrl &&
      left.canonicalUrl === right.canonicalUrl &&
      leftTitle &&
      rightTitle &&
      leftTitle === rightTitle &&
      leftCompany &&
      rightCompany &&
      leftCompany === rightCompany &&
      left.frameId === right.frameId
    );

    // Dynamic job boards can re-render the same posting while a model call is
    // running. Result delivery may tolerate description or display-metadata
    // drift only when the visible job identity remains strong and unchanged.
    // Submission/cache validation continues to use the stricter matches().
    if (stableProviderIdentity || stableGenericIdentity) return true;
    return matches(left, right);
  }

  function candidateAffinity(candidate = {}, active = {}) {
    const candidateContext = create({ url: candidate.url || candidate.sourceUrl || candidate.applicationUrl || "", providerJobId: candidate.providerJobId || candidate.jobId || "", title: candidate.title || candidate.jobTitle || "", company: candidate.company || candidate.companyName || "", contentHash: "" });
    const activeContext = create({ ...active, contentHash: "" });
    let score = 0;
    let conflict = false;
    if (activeContext.providerJobId && candidateContext.providerJobId) {
      if (activeContext.providerJobId === candidateContext.providerJobId) score += 100;
      else conflict = true;
    }
    if (activeContext.canonicalUrl && candidateContext.canonicalUrl) {
      if (activeContext.canonicalUrl === candidateContext.canonicalUrl) score += 80;
      else if (!activeContext.providerJobId || !candidateContext.providerJobId) conflict = true;
    }
    const activeTitle = normalizeIdentityText(activeContext.title);
    const candidateTitle = normalizeIdentityText(candidateContext.title);
    if (activeTitle && candidateTitle) {
      if (activeTitle === candidateTitle || activeTitle.startsWith(`${candidateTitle} `) || candidateTitle.startsWith(`${activeTitle} `)) score += 30;
      else if (activeContext.providerJobId && candidateContext.providerJobId) conflict = true;
    }
    const activeCompany = normalizeIdentityText(activeContext.company);
    const candidateCompany = normalizeIdentityText(candidateContext.company);
    if (activeCompany && candidateCompany && activeCompany === candidateCompany) score += 10;
    return { score, conflict, context: candidateContext };
  }

  const api = { canonicalizeUrl, providerJobId, contentHash, create, pageMatches, matches, resultPageMatches, candidateAffinity, normalizeIdentityText };
  root.RoleSiftScanContext = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
