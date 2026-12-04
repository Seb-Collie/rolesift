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
    return `sha256_${sha256Hex(text)}_${text.length}`;
  }

  function identityHash(value = "") {
    return `identity_v2_${sha256Hex(String(value || ""))}`;
  }

  function sha256Hex(value = "") {
    const bytes = [];
    for (const character of String(value || "")) {
      const codePoint = character.codePointAt(0);
      if (codePoint <= 0x7f) bytes.push(codePoint);
      else if (codePoint <= 0x7ff) bytes.push(0xc0 | (codePoint >>> 6), 0x80 | (codePoint & 0x3f));
      else if (codePoint >= 0xd800 && codePoint <= 0xdfff) bytes.push(0xef, 0xbf, 0xbd);
      else if (codePoint <= 0xffff) bytes.push(0xe0 | (codePoint >>> 12), 0x80 | ((codePoint >>> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
      else bytes.push(0xf0 | (codePoint >>> 18), 0x80 | ((codePoint >>> 12) & 0x3f), 0x80 | ((codePoint >>> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    }
    const bitLength = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const highBits = Math.floor(bitLength / 0x100000000);
    const lowBits = bitLength >>> 0;
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((highBits >>> shift) & 0xff);
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((lowBits >>> shift) & 0xff);

    const constants = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const hash = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const words = new Uint32Array(64);
    const rotateRight = (value, count) => (value >>> count) | (value << (32 - count));
    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let index = 0; index < 16; index += 1) {
        const cursor = offset + index * 4;
        words[index] = ((bytes[cursor] << 24) | (bytes[cursor + 1] << 16) | (bytes[cursor + 2] << 8) | bytes[cursor + 3]) >>> 0;
      }
      for (let index = 16; index < 64; index += 1) {
        const s0 = rotateRight(words[index - 15], 7) ^ rotateRight(words[index - 15], 18) ^ (words[index - 15] >>> 3);
        const s1 = rotateRight(words[index - 2], 17) ^ rotateRight(words[index - 2], 19) ^ (words[index - 2] >>> 10);
        words[index] = (words[index - 16] + s0 + words[index - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = hash;
      for (let index = 0; index < 64; index += 1) {
        const sum1 = (rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)) >>> 0;
        const choice = ((e & f) ^ (~e & g)) >>> 0;
        const temp1 = (h + sum1 + choice + constants[index] + words[index]) >>> 0;
        const sum0 = (rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)) >>> 0;
        const majority = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        const temp2 = (sum0 + majority) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0; hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0; hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0; hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0; hash[7] = (hash[7] + h) >>> 0;
    }
    return Array.from(hash).map((value) => value.toString(16).padStart(8, "0")).join("");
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
      left.providerJobId === right.providerJobId &&
      left.contentHash &&
      right.contentHash &&
      !/_0$/.test(left.contentHash) &&
      left.contentHash === right.contentHash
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
      left.frameId === right.frameId &&
      left.contentHash &&
      right.contentHash &&
      !/_0$/.test(left.contentHash) &&
      left.contentHash === right.contentHash
    );

    // Provider IDs prevent one listing from crossing into another route, but a
    // provider can reuse an ID or replace its visible description. Final result
    // delivery therefore remains content-bound for every source. Display-only
    // metadata may drift while the extracted content hash remains exact.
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

  const api = { canonicalizeUrl, providerJobId, contentHash, identityHash, create, pageMatches, matches, resultPageMatches, candidateAffinity, normalizeIdentityText };
  root.RoleSiftScanContext = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
