(function () {
  const root = typeof window !== "undefined" ? window : self;
  const LINKEDIN_ABOUT_JOB_SELECTED_PATHS = new Set(["linkedin_about_the_job_anchor", "linkedin_direct_about_job_anchor", "linkedin_about_anchor_first", "linkedin_about_anchor_bounded", "linkedin_active_detail_panel"]);
  const LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH = "linkedin_active_detail_panel";
  const LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS = 400;
  const ANALYSIS_CLIENT_TIMEOUT_MS = 55_000;
  const ANALYSIS_RECONCILIATION_TIMEOUT_MS = 5_000;

  function buildJobIdentity(job = {}, overrides = {}) {
    const sourceUrl = root.RoleSiftShared.cleanText(overrides.sourceUrl || job.sourceUrl || job.applicationUrl || "");
    const title = root.RoleSiftShared.cleanText(overrides.title || job.title || job.jobTitle || "").slice(0, 300);
    const company = root.RoleSiftShared.cleanText(overrides.company || job.company || job.companyName || "").slice(0, 300);
    const description = root.RoleSiftShared.cleanText(overrides.description || job.description || job.rawText || job.scanText || "");
    const existing = job.jobIdentity && typeof job.jobIdentity === "object" && !Array.isArray(job.jobIdentity)
      ? job.jobIdentity
      : {};
    const providerJobId = root.RoleSiftShared.cleanText(
      root.RoleSiftScanContext?.providerJobId?.(job, sourceUrl) ||
      existing.providerJobId ||
      job.providerJobId ||
      job.currentJobIdFromUrl ||
      job.selectedCardJobId ||
      providerJobIdFromClientUrl(sourceUrl) ||
      ""
    ).slice(0, 160);
    const canonicalUrl = canonicalizeJobIdentityUrl(sourceUrl, providerJobId);
    const contentHash = root.RoleSiftScanContext?.contentHash?.(description) || scanIdentityContentHash(description);
    const evidence = [...new Set([
      ...(Array.isArray(existing.evidence) ? existing.evidence : []),
      providerJobId ? "provider_job_id" : "",
      canonicalUrl ? "canonical_url" : "",
      title ? "title" : "",
      company ? "company" : "",
      contentHash ? "content_hash" : "",
      job.selectedCardJobId ? "selected_card_id" : "",
      job.selectedFrameId !== undefined && job.selectedFrameId !== "" ? "selected_frame" : "",
      job.selectedExtractionPath ? "extraction_path" : ""
    ].map((value) => root.RoleSiftShared.cleanText(value).toLowerCase().replace(/[^a-z0-9_.:-]/g, "_").slice(0, 80)).filter(Boolean))].slice(0, 12);
    const identity = {
      version: 1,
      provider: root.RoleSiftShared.cleanText(existing.provider || job.provider || job.sourceSite || "").toLowerCase().slice(0, 80),
      providerJobId,
      canonicalUrl: canonicalUrl.slice(0, 2048),
      title,
      company,
      contentHash: root.RoleSiftShared.cleanText(contentHash).slice(0, 120),
      evidence
    };
    return Object.freeze({
      ...identity,
      fingerprint: fnvIdentityHash([
        identity.version,
        identity.provider,
        identity.providerJobId,
        identity.canonicalUrl,
        identity.title.toLowerCase(),
        identity.company.toLowerCase(),
        identity.contentHash
      ].join("|"))
    });
  }

  function fnvIdentityHash(value = "") {
    const text = String(value || "");
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `identity_v1_${(hash >>> 0).toString(16).padStart(8, "0")}`;
  }

  function scanIdentityContentHash(value = "") {
    const text = root.RoleSiftShared.cleanText(value || "").toLowerCase();
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16).padStart(8, "0")}_${text.length}`;
  }

  function canonicalizeJobIdentityUrl(value = "", acceptedProviderJobId = "") {
    const source = String(value || "").trim();
    try {
      const url = new URL(source);
      if (!/^https?:$/.test(url.protocol)) return "";
      url.username = "";
      url.password = "";
      url.hash = "";
      url.hostname = url.hostname.toLowerCase();
      if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
      for (const [key, item] of [...url.searchParams.entries()]) {
        if (!identityQueryParamAllowed(url.hostname, url.pathname, key, item, acceptedProviderJobId)) url.searchParams.delete(key);
      }
      url.searchParams.sort();
      if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
      return url.toString();
    } catch {
      if (!/^https?:\/\//i.test(source)) return "";
      const withoutHash = source.replace(/#.*$/, "");
      const [rawBase, rawQuery = ""] = withoutHash.split("?", 2);
      const baseMatch = rawBase.match(/^(https?:\/\/)([^/]+)(.*)$/i);
      if (!baseMatch) return "";
      const protocol = baseMatch[1].toLowerCase();
      const host = baseMatch[2].toLowerCase().replace(/:(?:80|443)$/, "");
      const path = (baseMatch[3] || "/").length > 1 ? (baseMatch[3] || "/").replace(/\/+$/, "") : (baseMatch[3] || "/");
      const query = rawQuery.split("&")
        .filter(Boolean)
        .filter((part) => {
          const [rawKey, rawItem = ""] = part.split("=", 2);
          return identityQueryParamAllowed(host, path, decodeURIComponent(rawKey || ""), decodeURIComponent(rawItem || ""), acceptedProviderJobId);
        })
        .sort((a, b) => decodeURIComponent(a.split("=", 1)[0] || "").localeCompare(decodeURIComponent(b.split("=", 1)[0] || "")))
        .join("&");
      return `${protocol}${host}${path}${query ? `?${query}` : ""}`;
    }
  }

  function identityQueryParamAllowed(hostname = "", pathname = "", key = "", value = "", acceptedProviderJobId = "") {
    const host = String(hostname || "").toLowerCase().replace(/:\d+$/, "");
    const name = String(key || "").toLowerCase();
    const item = root.RoleSiftShared.cleanText(value || "");
    const accepted = root.RoleSiftShared.cleanText(acceptedProviderJobId || "");
    if (!item || !accepted || item !== accepted) return false;
    if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return new Set(["currentjobid", "jobid"]).has(name);
    if (host === "indeed.com" || host.endsWith(".indeed.com")) return new Set(["jk", "vjk", "fromjk"]).has(name);
    if (host === "greenhouse.io" || host.endsWith(".greenhouse.io")) {
      return name === "gh_jid" || (name === "token" && /^\/embed\/job_app\/?$/i.test(pathname));
    }
    if (host === "workday.com" || host.endsWith(".workday.com") || host === "myworkdayjobs.com" || host.endsWith(".myworkdayjobs.com")) {
      return new Set(["requisitionid", "requisition_id", "reqid", "jobreqid"]).has(name);
    }
    return new Set(["currentjobid", "jobid", "job_id"]).has(name);
  }

  function providerJobIdFromClientUrl(value = "") {
    try {
      const url = new URL(value);
      const hostname = url.hostname.toLowerCase();
      const names = new Set();
      if (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) {
        names.add("currentjobid");
        names.add("jobid");
      }
      if (hostname === "indeed.com" || hostname.endsWith(".indeed.com")) {
        names.add("jk");
        names.add("vjk");
        names.add("fromjk");
      }
      if (hostname === "greenhouse.io" || hostname.endsWith(".greenhouse.io")) names.add("gh_jid");
      if (hostname === "workday.com" || hostname.endsWith(".workday.com") || hostname === "myworkdayjobs.com" || hostname.endsWith(".myworkdayjobs.com")) {
        ["requisitionid", "requisition_id", "reqid", "jobreqid"].forEach((name) => names.add(name));
      }
      for (const [key, item] of url.searchParams) {
        if (names.has(String(key || "").toLowerCase()) && root.RoleSiftShared.cleanText(item)) return item;
      }
      if (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) {
        return url.pathname.match(/\/jobs\/view\/(\d+)/i)?.[1] || "";
      }
      if (hostname === "greenhouse.io" || hostname.endsWith(".greenhouse.io")) {
        return (/^\/embed\/job_app\/?$/i.test(url.pathname) ? root.RoleSiftShared.cleanText(url.searchParams.get("token") || "") : "") ||
          url.pathname.match(/\/jobs\/(\d+)(?:\/|$)/i)?.[1] || "";
      }
    } catch {
      const source = String(value || "");
      const host = source.match(/^https?:\/\/([^/?#]+)/i)?.[1]?.toLowerCase() || "";
      if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
        const linkedInId = source.match(/[?&](?:currentjobid|jobid)=([^&#]+)/i)?.[1] || "";
        if (linkedInId) return decodeURIComponent(linkedInId);
      }
      if (host === "indeed.com" || host.endsWith(".indeed.com")) {
        const indeedId = source.match(/[?&](?:jk|vjk|fromjk)=([^&#]+)/i)?.[1] || "";
        if (indeedId) return decodeURIComponent(indeedId);
      }
      if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return source.match(/\/jobs\/view\/(\d+)/i)?.[1] || "";
      if (host === "greenhouse.io" || host.endsWith(".greenhouse.io")) {
        const greenhouseId = source.match(/[?&]gh_jid=([^&#]+)/i)?.[1] ||
          (/\/embed\/job_app\/?(?:\?|$)/i.test(source) ? source.match(/[?&]token=([^&#]+)/i)?.[1] || "" : "");
        if (greenhouseId) return decodeURIComponent(greenhouseId);
        return source.match(/\/jobs\/(\d+)(?:\/|$)/i)?.[1] || "";
      }
      if (host === "workday.com" || host.endsWith(".workday.com") || host === "myworkdayjobs.com" || host.endsWith(".myworkdayjobs.com")) {
        const workdayId = source.match(/[?&](?:requisitionid|requisition_id|reqid|jobreqid)=([^&#]+)/i)?.[1] || "";
        if (workdayId) return decodeURIComponent(workdayId);
      }
      return "";
    }
    return "";
  }
  async function analyzeJob(job, profile, scanType, accessToken = "", requestId = "") {
    const backendUrl = String(profile.backendUrl || "").replace(/\/$/, "");
    if (!backendUrl) {
      return root.RoleSiftShared.createMockAnalysis(job, profile, scanType);
    }

    const safeRequestId = sanitizeRequestId(requestId) || createRequestId();
    const scannerDebugEnabled = isScannerDebugRequest(job);
    const payload = buildAnalysisPayload(job, profile, scanType, safeRequestId);
    const url = `${backendUrl}/api/analyze-job`;
    const requestOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(safeRequestId ? { "X-RoleSift-Request-Id": safeRequestId } : {}),
        ...(scannerDebugEnabled ? { "X-RoleSift-Debug-Scanner": "1" } : {}),
        ...(accessToken ? { "Authorization": `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify(payload)
    };
    let response;
    try {
      response = await analysisFetch(url, requestOptions, ANALYSIS_CLIENT_TIMEOUT_MS);
    } catch (error) {
      if (!isAmbiguousAnalysisTransportError(error)) {
        throw apiClientError(
          "RoleSift could not start the scan because the analysis service did not respond. Check your connection and try again.",
          0,
          "SCAN_TRANSPORT_FAILED",
          {
            request_id: safeRequestId,
            correlation_id: safeRequestId,
            settlement_state: "not_started",
            reconciliation_required: false,
            initial_transport_error: error?.code || "",
            cause: error?.details?.cause || error?.message || ""
          }
        );
      }
      try {
        response = await analysisFetch(url, requestOptions, ANALYSIS_RECONCILIATION_TIMEOUT_MS);
      } catch (reconcileError) {
        throw apiClientError(
          "The scan response is still being reconciled. It may still complete, so retry this scan before starting another one.",
          0,
          "SCAN_STATUS_PENDING",
          {
            request_id: safeRequestId,
            correlation_id: safeRequestId,
            settlement_state: "pending",
            reconciliation_required: true,
            initial_transport_error: error?.code || "",
            cause: reconcileError?.message || error.message || ""
          }
        );
      }
    }

    const data = await response.json().catch(() => ({}));
    const responseRequestId = sanitizeRequestId(
      data.request_id ||
      data.correlation_id ||
      response.headers?.get?.("x-rolesift-request-id") ||
      response.headers?.get?.("x-correlation-id") ||
      safeRequestId
    );
    if (!data.request_id) data.request_id = responseRequestId;
    if (!data.correlation_id) data.correlation_id = responseRequestId;
    if (!response.ok) {
      const error = new Error(formatAnalysisError(data, response.status));
      error.statusCode = response.status;
      error.code = data.error || "ANALYSIS_API_FAILED";
      error.details = data;
      throw error;
    }

    const result = data.result || data;
    if (data.usage && result && typeof result === "object") result.serverUsage = data.usage;
    if (result && typeof result === "object") {
      const legacyMeta = result["role" + "CheckMeta"];
      result.roleSiftMeta = {
        ...(legacyMeta && typeof legacyMeta === "object" ? legacyMeta : {}),
        ...(result.roleSiftMeta && typeof result.roleSiftMeta === "object" ? result.roleSiftMeta : {}),
        cached: Boolean(data.cached),
        creditsCharged: Number(data.credits_charged ?? 0),
        cacheStored: data.cache_stored !== false,
        scanResultId: data.scan_result_id || "",
        requestId: data.request_id || safeRequestId,
        correlationId: data.correlation_id || data.request_id || safeRequestId,
        settlementState: data.settlement_state || "saved",
        jobIdentity: data.job_identity || result.roleSiftMeta?.jobIdentity || legacyMeta?.jobIdentity || null,
        jobIdentityFingerprint: data.job_identity?.fingerprint || result.roleSiftMeta?.jobIdentityFingerprint || legacyMeta?.jobIdentityFingerprint || "",
        providerJobId: data.job_identity?.providerJobId || result.roleSiftMeta?.providerJobId || legacyMeta?.providerJobId || "",
        repairApplied: Boolean(data.repair?.applied),
        upgradeApplied: Boolean(data.upgrade?.applied),
        upgradeFromScanType: data.upgrade?.from_scan_type || "",
        upgradeCreditDiscount: Number(data.upgrade?.credit_discount ?? 0),
        nominalCredits: Number(data.upgrade?.target_tier_cost ?? result.roleSiftMeta?.nominalCredits ?? legacyMeta?.nominalCredits ?? 0),
        debugTiming: data.debugTiming && typeof data.debugTiming === "object" ? data.debugTiming : null,
        scannerDebug: data.debugScanner && typeof data.debugScanner === "object" ? data.debugScanner : null
      };
    }
    return result;
  }

  function isAmbiguousAnalysisTransportError(error) {
    // A response timeout is ambiguous because the POST may already have reached
    // the backend. A fetch/CORS/DNS failure with no response is not evidence of
    // server-side work and must not be presented as a pending scan.
    return error?.code === "ANALYSIS_REQUEST_TIMEOUT";
  }

  async function analysisFetch(url, options, timeoutMs) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), Math.max(1, Number(timeoutMs || ANALYSIS_CLIENT_TIMEOUT_MS)))
      : null;
    try {
      return await fetch(url, {
        ...options,
        ...(controller ? { signal: controller.signal } : {})
      });
    } catch (cause) {
      if (cause?.name === "AbortError") {
        throw apiClientError(
          "The scan request exceeded the client response deadline.",
          0,
          "ANALYSIS_REQUEST_TIMEOUT",
          { timeoutMs }
        );
      }
      throw apiClientError(
        "RoleSift could not reach the analysis backend.",
        0,
        "BACKEND_UNAVAILABLE",
        { cause: cause?.message || "" }
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  function createRequestId() {
    const randomUuid = root.crypto?.randomUUID?.();
    if (randomUuid) return sanitizeRequestId(randomUuid);
    return sanitizeRequestId(`scan-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  }

  async function getScanAllowance(backendUrl, accessToken = "") {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl || !accessToken) return null;

    return authenticatedJsonFetch(`${baseUrl}/api/scan-allowance`, accessToken, "SCAN_ALLOWANCE_ERROR", {
      timeoutMs: 6000
    });
  }

  async function getAccountStatus(backendUrl, accessToken = "") {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl || !accessToken) return null;

    return authenticatedJsonFetch(`${baseUrl}/api/account-status`, accessToken, "ACCOUNT_STATUS_ERROR", {
      timeoutMs: 5000,
      retries: 1
    });
  }

  async function getJobFitProfile(backendUrl, accessToken = "") {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl || !accessToken) return null;

    return authenticatedJsonFetch(`${baseUrl}/api/job-fit-profile`, accessToken, "JOB_FIT_PROFILE_ERROR", {
      timeoutMs: 6000
    });
  }

  async function submitScanFeedback(backendUrl, accessToken = "", feedback = {}) {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl || !accessToken) {
      throw apiClientError("Log in before submitting scan feedback.", 401, "AUTHENTICATION_REQUIRED");
    }

    let response;
    try {
      response = await fetch(`${baseUrl}/api/scan-feedback`, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`
        },
        body: JSON.stringify(feedback || {})
      });
    } catch (error) {
      throw apiClientError("Backend unavailable. Check the backend URL in Settings.", 0, "BACKEND_UNAVAILABLE", { cause: error.message || "" });
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw apiClientError(data.message || "Could not save scan feedback.", response.status, data.error || "SCAN_FEEDBACK_ERROR", data);
    }
    return data;
  }

  async function recordScannerFailure(backendUrl, accessToken = "", event = {}) {
    const baseUrl = String(backendUrl || "").replace(/\/$/, "");
    if (!baseUrl || !accessToken) return { ok: false, skipped: true };
    return authenticatedJsonFetch(`${baseUrl}/api/scanner-event`, accessToken, "SCANNER_EVENT_ERROR", {
      timeoutMs: 2500,
      method: "POST",
      body: event
    });
  }

  async function authenticatedJsonFetch(url, accessToken, fallbackCode, options = {}) {
    const retries = Math.max(0, Number(options.retries || 0));
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await authenticatedJsonFetchOnce(url, accessToken, fallbackCode, options);
      } catch (error) {
        lastError = error;
        if (!shouldRetryJsonFetch(error) || attempt >= retries) break;
      }
    }

    throw lastError || apiClientError("RoleSift API request failed.", 0, fallbackCode);
  }

  async function authenticatedJsonFetchOnce(url, accessToken, fallbackCode, options = {}) {
    const timeoutMs = Number(options.timeoutMs || 0);
    let timeoutId = null;
    const controller = typeof AbortController !== "undefined" && timeoutMs > 0
      ? new AbortController()
      : null;

    if (controller) {
      timeoutId = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // Ignore abort errors; the fetch catch block maps them to a controlled API error.
        }
      }, timeoutMs);
    }

    let response;
    try {
      response = await fetch(url, {
        method: options.method || "GET",
        signal: controller?.signal,
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${accessToken}`,
          ...(options.body ? { "Content-Type": "application/json" } : {})
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {})
      });
    } catch (error) {
      const aborted = error?.name === "AbortError";
      throw apiClientError(
        aborted
          ? "RoleSift account status took too long to respond."
          : "Backend unavailable. Check the backend URL in Settings. For local development, start the RoleSift dev server.",
        0,
        aborted ? "REQUEST_TIMEOUT" : "BACKEND_UNAVAILABLE",
        { cause: error.message || "", timeoutMs }
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    const data = await parseJsonResponse(response, fallbackCode);
    if (!response.ok) {
      const code = data.error || (response.status === 401 ? "AUTHENTICATION_REQUIRED" : fallbackCode);
      const message = data.message || data.error || (response.status === 401 ? "Please log in again." : `Backend responded with ${response.status}.`);
      throw apiClientError(message, response.status, code, data);
    }
    return data;
  }

  async function parseJsonResponse(response, fallbackCode) {
    const contentType = response.headers?.get?.("content-type") || "";
    if (contentType && !/application\/json/i.test(contentType)) {
      const body = await response.text().catch(() => "");
      throw apiClientError(
        "RoleSift returned a non-JSON response. Check the API base URL and deployment routing.",
        response.status || 0,
        "NON_JSON_RESPONSE",
        {
          fallbackCode,
          contentType,
          bodyPreview: String(body || "").replace(/\s+/g, " ").slice(0, 160)
        }
      );
    }
    return response.json().catch(() => ({}));
  }

  function shouldRetryJsonFetch(error) {
    return ["BACKEND_UNAVAILABLE", "REQUEST_TIMEOUT", "NON_JSON_RESPONSE"].includes(error?.code || "");
  }

  function apiClientError(message, statusCode, code, details = {}) {
    const error = new Error(message || "RoleSift API request failed.");
    error.statusCode = statusCode;
    error.code = code || "ROLESIFT_API_ERROR";
    error.details = details;
    return error;
  }

  function buildAnalysisPayload(job = {}, profile = {}, scanType = "full", requestId = "") {
    const sourceUrl = root.RoleSiftShared.cleanText(job.sourceUrl || job.applicationUrl || "");
    const sourcePolicy = root.RoleSiftDomainPolicy?.getScanModeForUrl
      ? root.RoleSiftDomainPolicy.getScanModeForUrl(sourceUrl)
      : null;
    const scanInputModeDetails = deriveScanInputMode(job);
    const scanInputMode = scanInputModeDetails.mode;
    const sourceMode = sanitizeSourceMode(job.sourceMode || (
      scanInputMode === "manual_paste" || scanInputMode === "user_selected_section"
        ? "manual_paste"
        : sourcePolicy?.scanMode === root.RoleSiftDomainPolicy?.SCAN_MODES?.approvedDirectScan
          ? "approved_direct_scan"
          : "manual_paste"
    ));
    const sourceDomain = root.RoleSiftShared.cleanText(sourcePolicy?.domain || job.sourceDomain || "");
    const restrictedSource = sourceMode !== "approved_direct_scan" || Boolean(job.restrictedSource || sourcePolicy?.restricted);
    const descriptionState = sanitizeDescriptionState(job.descriptionState || job.description_state || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "approved_direct_scan" ? "expanded_likely" : "unknown"
    ));
    const scanQuality = sanitizeScanQuality(job.scanQuality || job.scan_quality || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "user_initiated_expanded_current_job_scan" ? "expanded_current_job" : "partial_or_uncertain"
    ));
    const extractionMethod = sanitizeExtractionMethod(job.extractionMethod || job.extraction_method || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "approved_direct_scan" ? "approved_direct_source" : "user_initiated_expanded_dom"
    ));
    const metadata = root.RoleSiftJobMetadata?.sanitizeJobMetadata
      ? root.RoleSiftJobMetadata.sanitizeJobMetadata(job)
      : {
          title: root.RoleSiftShared.cleanText(job.title || job.jobTitle || ""),
          company: root.RoleSiftShared.cleanText(job.company || job.companyName || "")
        };
    const jobTitle = metadata.title || "";
    const companyName = metadata.company || "";
    const jobDescription = canonicalJobDescriptionFromJob(job);
    const jobIdentity = buildJobIdentity(job, {
      sourceUrl,
      title: jobTitle,
      company: companyName,
      description: jobDescription
    });
    validateClientJobDescription(jobDescription, {
      sourceMode,
      scanInputMode,
      scanInputModeSource: scanInputModeDetails.source,
      scanQuality,
      extractionMethod,
      sourceUrl,
      sourceDomain,
      title: jobTitle,
      company: companyName,
      selectedExtractionPath: job.selectedExtractionPath,
      fallbackExtractorUsed: job.fallbackExtractorUsed,
      broadDomFallbackUsed: job.broadDomFallbackUsed,
      aboutTheJobFound: job.aboutTheJobFound,
      aboutAnchorOnlyNodeTextLength: job.aboutAnchorOnlyNodeTextLength,
      aboutTheJobSelectedParentPath: job.aboutTheJobSelectedParentPath,
      aboutTheJobSelectedParentTextLength: job.aboutTheJobSelectedParentTextLength,
      activePanelFound: job.activePanelFound,
      activeColumnFound: job.activeColumnFound,
      directJobOpenRequired: job.directJobOpenRequired,
      directJobOpenIsOptional: job.directJobOpenIsOptional,
      actionRequiredCode: job.actionRequiredCode,
      routeType: job.routeType,
      currentJobIdFromUrl: job.currentJobIdFromUrl,
      directJobUrl: job.directJobUrl,
      isDirectJobView: job.isDirectJobView,
      isCollectionOrSearchRoute: job.isCollectionOrSearchRoute,
      directJobLayoutMode: job.directJobLayoutMode,
      activeContainerType: job.activeContainerType,
      publicGuestDirectJobEvidence: job.publicGuestDirectJobEvidence === true,
      rightColumnRequired: job.rightColumnRequired,
      rightColumnSkippedReason: job.rightColumnSkippedReason,
      aboutTheJobSearchScope: job.aboutTheJobSearchScope,
      currentJobIdFromUrl: job.currentJobIdFromUrl,
      roleSpecSignalScore: job.roleSpecSignalScore,
      roleSpecSignals: job.roleSpecSignals,
      employerOverviewScore: job.employerOverviewScore
    });
    const payload = {
      job_text: jobDescription,
      cv_text: "",
      job_fit_profile: null,
      scan_type: scanType,
      scan_input_mode: scanInputMode,
      source_mode: sourceMode,
      source_domain: sourceDomain,
      source_url: sourceUrl,
      restricted_source: restrictedSource,
      eligible_for_shared_job_inventory: Boolean(job.eligibleForSharedJobInventory && sourceMode === "approved_direct_scan" && !restrictedSource),
      description_state: descriptionState,
      scan_quality: scanQuality,
      extraction_method: extractionMethod,
      job_identity: jobIdentity,
      provider_job_id: jobIdentity.providerJobId,
      job_identity_fingerprint: jobIdentity.fingerprint,
      selected_extraction_path: root.RoleSiftShared.cleanText(job.selectedExtractionPath || ""),
      fallback_extractor_used: Boolean(job.fallbackExtractorUsed),
      broad_dom_fallback_used: Boolean(job.broadDomFallbackUsed),
      extraction_mode: root.RoleSiftShared.cleanText(job.extractionMode || ""),
      about_the_job_found: Boolean(job.aboutTheJobFound),
      about_anchor_search_attempted: Boolean(job.aboutAnchorSearchAttempted),
      about_the_job_anchor_path: root.RoleSiftShared.cleanText(job.aboutTheJobAnchorPath || ""),
      about_the_job_anchor_visibility: root.RoleSiftShared.cleanText(job.aboutTheJobAnchorVisibility || ""),
      about_anchor_only_node_text_length: Number(job.aboutAnchorOnlyNodeTextLength || 0),
      about_the_job_selected_parent_path: root.RoleSiftShared.cleanText(job.aboutTheJobSelectedParentPath || ""),
      about_the_job_selected_parent_text_length: Number(job.aboutTheJobSelectedParentTextLength || 0),
      about_the_job_container_path: root.RoleSiftShared.cleanText(job.aboutTheJobContainerPath || ""),
      about_the_job_container_tag: root.RoleSiftShared.cleanText(job.aboutTheJobContainerTag || ""),
      about_the_job_container_text_length: Number(job.aboutTheJobContainerTextLength || 0),
      extracted_about_job_length: Number(job.extractedAboutJobLength || 0),
      about_job_stop_boundary: root.RoleSiftShared.cleanText(job.aboutJobStopBoundary || ""),
      route_type: root.RoleSiftShared.cleanText(job.routeType || ""),
      current_job_id_from_url: root.RoleSiftShared.cleanText(job.currentJobIdFromUrl || ""),
      direct_job_url: root.RoleSiftShared.cleanText(job.directJobUrl || ""),
      direct_job_open_required: Boolean(job.directJobOpenRequired),
      direct_job_open_is_optional: Boolean(job.directJobOpenIsOptional),
      direct_job_open_reason: root.RoleSiftShared.cleanText(job.directJobOpenReason || ""),
      is_direct_job_view: Boolean(job.isDirectJobView),
      is_collection_or_search_route: Boolean(job.isCollectionOrSearchRoute),
      direct_job_layout_mode: root.RoleSiftShared.cleanText(job.directJobLayoutMode || ""),
      active_container_type: root.RoleSiftShared.cleanText(job.activeContainerType || ""),
      public_guest_direct_job_evidence: job.publicGuestDirectJobEvidence === true,
      right_column_required: Boolean(job.rightColumnRequired),
      right_column_skipped_reason: root.RoleSiftShared.cleanText(job.rightColumnSkippedReason || ""),
      about_the_job_search_scope: root.RoleSiftShared.cleanText(job.aboutTheJobSearchScope || ""),
	      only_footer_candidates_detected: Boolean(job.onlyFooterCandidatesDetected),
	      zero_size_candidate_count: Number(job.zeroSizeCandidateCount || 0),
	      initial_candidate_count: Number(job.initialCandidateCount || 0),
	      initial_only_footer_candidates_detected: Boolean(job.initialOnlyFooterCandidatesDetected),
	      initial_document_contains_about_job: Boolean(job.initialDocumentContainsAboutJob),
	      readiness_wait_attempted: Boolean(job.readinessWaitAttempted),
	      readiness_wait_reason: root.RoleSiftShared.cleanText(job.readinessWaitReason || ""),
	      readiness_wait_max_ms: Number(job.readinessWaitMaxMs || 0),
	      readiness_wait_elapsed_ms: Number(job.readinessWaitElapsedMs || 0),
	      readiness_retry_count: Number(job.readinessRetryCount || 0),
	      readiness_resolved: Boolean(job.readinessResolved),
	      readiness_resolved_reason: root.RoleSiftShared.cleanText(job.readinessResolvedReason || ""),
	      post_wait_document_contains_about_job: Boolean(job.postWaitDocumentContainsAboutJob),
	      post_wait_candidate_count: Number(job.postWaitCandidateCount || 0),
	      post_wait_only_footer_candidates_detected: Boolean(job.postWaitOnlyFooterCandidatesDetected),
	      post_wait_active_panel_found: Boolean(job.postWaitActivePanelFound),
	      post_wait_about_the_job_found: Boolean(job.postWaitAboutTheJobFound),
	      post_wait_candidate_classifications: Array.isArray(job.postWaitCandidateClassifications) ? job.postWaitCandidateClassifications.slice(0, 8) : [],
	      final_failure_after_readiness: Boolean(job.finalFailureAfterReadiness),
	      final_auto_scan_state: root.RoleSiftShared.cleanText(job.finalAutoScanState || ""),
	      fallback_primary_action: root.RoleSiftShared.cleanText(job.fallbackPrimaryAction || ""),
	      fallback_secondary_action: root.RoleSiftShared.cleanText(job.fallbackSecondaryAction || ""),
	      job_description_unavailable_reason: root.RoleSiftShared.cleanText(job.jobDescriptionUnavailableReason || ""),
	      clipboard_paste_available: Boolean(job.clipboardPasteAvailable),
	      manual_paste_cta_shown: Boolean(job.manualPasteCtaShown),
	      action_required_code: root.RoleSiftShared.cleanText(job.actionRequiredCode || ""),
      active_panel_found: job.activePanelFound === undefined ? undefined : Boolean(job.activePanelFound),
      active_column_found: Boolean(job.activeColumnFound),
      role_spec_signal_score: Number(job.roleSpecSignalScore || 0),
      job_title: jobTitle,
      company: companyName,
      jobMetadata: {
        title: jobTitle,
        company: companyName,
        location: root.RoleSiftShared.cleanText(job.location || ""),
        salaryRange: root.RoleSiftShared.cleanText(job.salaryRange || ""),
        contractType: root.RoleSiftShared.cleanText(job.contractType || ""),
        remoteSignal: root.RoleSiftShared.cleanText(job.remoteSignal || ""),
        sourceUrl,
        sourceMode,
        scanInputMode,
        scanInputModeSource: scanInputModeDetails.source,
        sourceDomain,
        restrictedSource,
        eligibleForSharedJobInventory: Boolean(job.eligibleForSharedJobInventory && sourceMode === "approved_direct_scan" && !restrictedSource),
        descriptionState,
        scanQuality,
        extractionMethod,
        providerJobId: jobIdentity.providerJobId,
        jobIdentityFingerprint: jobIdentity.fingerprint,
        jobIdentity,
        selectedExtractionPath: root.RoleSiftShared.cleanText(job.selectedExtractionPath || ""),
        fallbackExtractorUsed: Boolean(job.fallbackExtractorUsed),
        fallbackSourceType: root.RoleSiftShared.cleanText(job.fallbackSourceType || ""),
        broadDomFallbackUsed: Boolean(job.broadDomFallbackUsed),
        extractionMode: root.RoleSiftShared.cleanText(job.extractionMode || ""),
        aboutTheJobFound: Boolean(job.aboutTheJobFound),
        aboutTheJobAnchorPath: root.RoleSiftShared.cleanText(job.aboutTheJobAnchorPath || ""),
        aboutAnchorSearchAttempted: Boolean(job.aboutAnchorSearchAttempted),
        aboutTheJobAnchorVisibility: root.RoleSiftShared.cleanText(job.aboutTheJobAnchorVisibility || ""),
        aboutAnchorOnlyNodeTextLength: Number(job.aboutAnchorOnlyNodeTextLength || 0),
        aboutTheJobSelectedParentPath: root.RoleSiftShared.cleanText(job.aboutTheJobSelectedParentPath || ""),
        aboutTheJobSelectedParentTextLength: Number(job.aboutTheJobSelectedParentTextLength || 0),
        aboutTheJobContainerPath: root.RoleSiftShared.cleanText(job.aboutTheJobContainerPath || ""),
        aboutTheJobContainerTag: root.RoleSiftShared.cleanText(job.aboutTheJobContainerTag || ""),
        aboutTheJobContainerTextLength: Number(job.aboutTheJobContainerTextLength || 0),
        extractedAboutJobLength: Number(job.extractedAboutJobLength || 0),
        aboutJobStopBoundary: root.RoleSiftShared.cleanText(job.aboutJobStopBoundary || ""),
        routeType: root.RoleSiftShared.cleanText(job.routeType || ""),
        currentJobIdFromUrl: root.RoleSiftShared.cleanText(job.currentJobIdFromUrl || ""),
        directJobUrl: root.RoleSiftShared.cleanText(job.directJobUrl || ""),
        directJobOpenRequired: Boolean(job.directJobOpenRequired),
        directJobOpenIsOptional: Boolean(job.directJobOpenIsOptional),
        directJobOpenReason: root.RoleSiftShared.cleanText(job.directJobOpenReason || ""),
        isDirectJobView: Boolean(job.isDirectJobView),
        isCollectionOrSearchRoute: Boolean(job.isCollectionOrSearchRoute),
        directJobLayoutMode: root.RoleSiftShared.cleanText(job.directJobLayoutMode || ""),
        activeContainerType: root.RoleSiftShared.cleanText(job.activeContainerType || ""),
        publicGuestDirectJobEvidence: job.publicGuestDirectJobEvidence === true,
        rightColumnRequired: Boolean(job.rightColumnRequired),
        rightColumnSkippedReason: root.RoleSiftShared.cleanText(job.rightColumnSkippedReason || ""),
        aboutTheJobSearchScope: root.RoleSiftShared.cleanText(job.aboutTheJobSearchScope || ""),
	        onlyFooterCandidatesDetected: Boolean(job.onlyFooterCandidatesDetected),
	        zeroSizeCandidateCount: Number(job.zeroSizeCandidateCount || 0),
	        initialCandidateCount: Number(job.initialCandidateCount || 0),
	        initialOnlyFooterCandidatesDetected: Boolean(job.initialOnlyFooterCandidatesDetected),
	        initialDocumentContainsAboutJob: Boolean(job.initialDocumentContainsAboutJob),
	        readinessWaitAttempted: Boolean(job.readinessWaitAttempted),
	        readinessWaitReason: root.RoleSiftShared.cleanText(job.readinessWaitReason || ""),
	        readinessWaitMaxMs: Number(job.readinessWaitMaxMs || 0),
	        readinessWaitElapsedMs: Number(job.readinessWaitElapsedMs || 0),
	        readinessRetryCount: Number(job.readinessRetryCount || 0),
	        readinessResolved: Boolean(job.readinessResolved),
	        readinessResolvedReason: root.RoleSiftShared.cleanText(job.readinessResolvedReason || ""),
	        postWaitDocumentContainsAboutJob: Boolean(job.postWaitDocumentContainsAboutJob),
	        postWaitCandidateCount: Number(job.postWaitCandidateCount || 0),
	        postWaitOnlyFooterCandidatesDetected: Boolean(job.postWaitOnlyFooterCandidatesDetected),
	        postWaitActivePanelFound: Boolean(job.postWaitActivePanelFound),
	        postWaitAboutTheJobFound: Boolean(job.postWaitAboutTheJobFound),
	        postWaitCandidateClassifications: Array.isArray(job.postWaitCandidateClassifications) ? job.postWaitCandidateClassifications.slice(0, 8) : [],
	        finalFailureAfterReadiness: Boolean(job.finalFailureAfterReadiness),
	        finalAutoScanState: root.RoleSiftShared.cleanText(job.finalAutoScanState || ""),
	        fallbackPrimaryAction: root.RoleSiftShared.cleanText(job.fallbackPrimaryAction || ""),
	        fallbackSecondaryAction: root.RoleSiftShared.cleanText(job.fallbackSecondaryAction || ""),
	        jobDescriptionUnavailableReason: root.RoleSiftShared.cleanText(job.jobDescriptionUnavailableReason || ""),
	        clipboardPasteAvailable: Boolean(job.clipboardPasteAvailable),
	        manualPasteCtaShown: Boolean(job.manualPasteCtaShown),
	        actionRequiredCode: root.RoleSiftShared.cleanText(job.actionRequiredCode || ""),
        userActionLabel: root.RoleSiftShared.cleanText(job.userActionLabel || ""),
        activePanelFound: job.activePanelFound === undefined ? undefined : Boolean(job.activePanelFound),
        activeColumnFound: Boolean(job.activeColumnFound),
        activeColumnReason: root.RoleSiftShared.cleanText(job.activeColumnReason || ""),
        activeColumnTextLength: Number(job.activeColumnTextLength || 0),
        titleFound: Boolean(job.titleFound || jobTitle),
        titleSource: root.RoleSiftShared.cleanText(job.titleSource || ""),
        companyFound: Boolean(job.companyFound || companyName),
        companySource: root.RoleSiftShared.cleanText(job.companySource || ""),
        roleSpecSignalScore: Number(job.roleSpecSignalScore || 0),
        roleSpecSignals: Array.isArray(job.roleSpecSignals) ? job.roleSpecSignals.map(root.RoleSiftShared.cleanText).filter(Boolean).slice(0, 20) : [],
        employerOverviewScore: Number(job.employerOverviewScore || 0),
        selectedExtractionPathExpected: "linkedin_about_the_job_anchor|linkedin_direct_about_job_anchor|linkedin_about_anchor_first|linkedin_about_anchor_bounded|linkedin_active_detail_panel"
      },
      preferences: {
        targetSalary: root.RoleSiftShared.cleanText(profile.targetSalary || ""),
        salaryCurrency: root.RoleSiftShared.cleanText(profile.salaryCurrency || "GBP"),
        location: root.RoleSiftShared.cleanText(profile.location || ""),
        maxCommuteMinutes: Number(profile.maxCommuteMinutes || 0),
        remotePreference: root.RoleSiftShared.cleanText(profile.remotePreference || ""),
        preferredContractType: root.RoleSiftShared.cleanText(profile.preferredContractType || ""),
        currentSeniority: root.RoleSiftShared.cleanText(profile.currentSeniority || ""),
        skills: Array.isArray(profile.skills) ? profile.skills.map(root.RoleSiftShared.cleanText).filter(Boolean) : [],
        dealbreakers: Array.isArray(profile.dealbreakers) ? profile.dealbreakers.map(root.RoleSiftShared.cleanText).filter(Boolean) : [],
        careerGoals: root.RoleSiftShared.cleanText(profile.careerGoals || "")
      }
    };
    const safeRequestId = sanitizeRequestId(requestId);
    if (safeRequestId) payload.request_id = safeRequestId;
    if (job.cacheBypass === true || job.forceFreshScan === true) {
      payload.cache_bypass = true;
      payload.cache_bypass_reason = root.RoleSiftShared.cleanText(job.cacheBypassReason || "cached_missing_job_details").slice(0, 80);
    }
    if (isScannerDebugRequest(job)) {
      payload.debug_scanner = true;
      payload.debug_build_marker = scannerDebugBuildMarker(job);
    }
    debugAnalysisPayload("frontend-request-payload", {
      payloadKeys: Object.keys(payload).sort(),
      jobTitle,
      companyName,
      jobDescription,
      scanType,
      sourceUrl,
      provider: job.provider || payload.jobMetadata.sourceSite || payload.source_domain || "",
      scanInputMode,
      scanInputModeSource: scanInputModeDetails.source
    });
    return payload;
  }

  function isScannerDebugRequest(job = {}) {
    try {
      if (job?.debugScanner === true || job?.debugScanner?.enabled === true) return true;
      return root.localStorage?.getItem?.("rolesift_debug_scanner") === "1";
    } catch {
      return false;
    }
  }

  function scannerDebugBuildMarker(job = {}) {
    const build = job?.debugScanner?.build && typeof job.debugScanner.build === "object"
      ? job.debugScanner.build
      : root.RoleSiftBuildInfo || {};
    return {
      packageName: root.RoleSiftShared.cleanText(build.packageName || "rolesift-extension").slice(0, 80),
      packageVersion: root.RoleSiftShared.cleanText(build.packageVersion || "").slice(0, 40),
      buildName: root.RoleSiftShared.cleanText(build.buildName || "").slice(0, 80),
      buildId: root.RoleSiftShared.cleanText(build.buildId || "").slice(0, 80),
      buildTimestamp: root.RoleSiftShared.cleanText(build.buildTimestamp || "").slice(0, 80),
      popupBundleVersion: root.RoleSiftShared.cleanText(build.popupBundleVersion || "").slice(0, 80),
      loadedExtensionUrl: root.RoleSiftShared.cleanText(build.loadedExtensionUrl || "").slice(0, 140)
    };
  }

  function canonicalJobDescriptionFromJob(job = {}) {
    const safeJob = job && typeof job === "object" && !Array.isArray(job) ? job : {};
    const candidates = [
      safeJob.jobDescription,
      safeJob.job_description,
      safeJob.description,
      safeJob.descriptionText,
      safeJob.rawText,
      safeJob.rawExtractedText,
      safeJob.scanText,
      safeJob.extractedText,
      safeJob.postingText,
      safeJob.jobText,
      safeJob.text
    ].map(root.RoleSiftShared.cleanText).filter(Boolean);
    const best = candidates.sort((a, b) => b.length - a.length)[0] || "";
    if (!best && root.RoleSiftShared.jobTextFromJob) {
      const prepared = root.RoleSiftShared.jobTextFromJob(safeJob);
      return stripPreparedJobTextHeaders(prepared);
    }
    return best;
  }

  function stripPreparedJobTextHeaders(value = "") {
    const text = root.RoleSiftShared.cleanText(value);
    const match = text.match(/\bJob description:\s*([\s\S]+)$/i);
    return root.RoleSiftShared.cleanText(match ? match[1] : text);
  }

  function validateClientJobDescription(jobDescription = "", metadata = {}) {
    const reason = invalidClientJobDescriptionReason(jobDescription, metadata);
    if (!reason) return;
    const message = reason === "linkedin_job_description_unavailable"
      ? "LinkedIn has not made the job description available on this page. Paste the job description to scan it, or open the full job page."
      : reason === "linkedin_open_direct_job_required"
      ? "Open the full LinkedIn job page, then scan again."
      : reason === "linkedin_about_job_anchor_missing" || reason === "missing_active_job_identity" || reason === "linkedin_active_panel_missing"
      ? "Could not confidently detect the LinkedIn 'About the job' section. Please paste the job description manually."
      : "RoleSift could not capture enough of the job description to produce a reliable scan. Open the full job description and try again, or paste it manually.";
    const error = apiClientError(
      message,
      400,
      reason === "listing_contamination" ? "JOB_LISTING_PAGE" : "NO_JOB_TEXT",
      { validationReason: reason }
    );
    throw error;
  }

  function invalidClientJobDescriptionReason(jobDescription = "", metadata = {}) {
    const text = root.RoleSiftShared.cleanText(jobDescription);
    const sourceMode = sanitizeSourceMode(metadata.sourceMode || "");
    const scanInputMode = normalizeScanInputMode(metadata.scanInputMode || "", {
      sourceMode,
      extractionMethod: metadata.extractionMethod,
      provider: metadata.provider,
      extractorId: metadata.extractorId
    });
    const isManual = scanInputMode === "manual_paste";
    const isSelectedSection = scanInputMode === "user_selected_section";
    const linkedInReason = invalidLinkedInCurrentJobPayloadReason(text, metadata);
    const strongPublicGuestDirectBody = isStrongLinkedInPublicGuestDirectBody(metadata, text);
    const minChars = (isManual || isSelectedSection)
      ? 120
      : strongPublicGuestDirectBody
        ? LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS
        : 500;
    const readableCurrentJobText = looksLikeReadableCurrentJobScanText(text, metadata);
    if (linkedInReason) return linkedInReason;
    if (placeholderJobTextPattern().test(text)) return "placeholder_text";
    if (isManual || isSelectedSection) {
      if (looksLikeManualPasteListingText(text)) return "listing_contamination";
      if (looksLikeManualEmployerOverviewOnly(text)) return "weak_job_signals";
    } else {
      if (linkedInListContaminationPattern().test(text)) return "listing_contamination";
      if (looksLikeRepeatedJobCards(text)) return "listing_contamination";
    }
    if (text.length < minChars) return "too_short";
    const sectionSignals = [
      /responsibilit|what you(?:'|\u2019)?ll do|duties/i,
      /requirement|qualification|skills?|experience|person specification/i,
      /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time/i,
      /about (?:the )?(?:role|job|company)|role overview|job description|overview/i,
      /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i
    ].filter((pattern) => pattern.test(text)).length;
    if (!isManual && sectionSignals < 2 && !readableCurrentJobText && !strongPublicGuestDirectBody) return "weak_job_signals";
    if ((isManual || isSelectedSection) && sectionSignals < 1) return "weak_job_signals";
    return "";
  }

  function invalidLinkedInCurrentJobPayloadReason(text = "", metadata = {}) {
    const sourceMode = sanitizeSourceMode(metadata.sourceMode || "");
    const scanInputMode = normalizeScanInputMode(metadata.scanInputMode || "", metadata);
    if (scanInputMode !== "unknown" && scanInputMode !== "auto_current_job") return "";
    if (sourceMode !== "user_initiated_expanded_current_job_scan") return "";
    const sourceUrl = root.RoleSiftShared.cleanText(metadata.sourceUrl || "");
    const sourceDomain = root.RoleSiftShared.cleanText(metadata.sourceDomain || "");
    if (!/linkedin\.com/i.test(`${sourceUrl} ${sourceDomain}`)) return "";
    const analysis = linkedInPromoOrRecommendedContentAnalysis(text, {
      title: metadata.title,
      company: metadata.company
    });
    if (analysis.contaminated) return "company_promo_or_recommended_content";
    if (metadata.directJobOpenRequired === true || /^LINKEDIN_(?:OPEN_DIRECT_JOB_(?:REQUIRED|OPTIONAL)|JOB_DESCRIPTION_UNAVAILABLE)$/i.test(metadata.actionRequiredCode || "")) return "linkedin_job_description_unavailable";
    if (metadata.activePanelFound === false || metadata.activeColumnFound === false) return "linkedin_active_panel_missing";
    const selectedExtractionPath = root.RoleSiftShared.cleanText(metadata.selectedExtractionPath || "").toLowerCase();
    if (selectedExtractionPath === "safe_legacy_fallback" || metadata.fallbackExtractorUsed === true || metadata.broadDomFallbackUsed === true) return "legacy_fallback_disabled";
    if (!isAcceptedLinkedInAboutJobPath(selectedExtractionPath)) return "linkedin_about_job_anchor_missing";
    const strongActiveDetailBody = isStrongLinkedInActiveDetailBody({ ...metadata, text, selectedExtractionPath, sourceUrl }, text);
    const strongPublicGuestDirectBody = isStrongLinkedInPublicGuestDirectBody({ ...metadata, text, selectedExtractionPath, sourceUrl }, text);
    if (metadata.aboutTheJobFound !== true && !strongActiveDetailBody && !strongPublicGuestDirectBody) return "linkedin_about_job_anchor_missing";
    if (selectedExtractionPath === "linkedin_about_anchor_bounded" && !/bounded_from_anchor/i.test(metadata.activeContainerType || "")) return "linkedin_unbounded_anchor_extraction";
    const genericValidationShouldClassify =
      placeholderJobTextPattern().test(text) ||
      linkedInListContaminationPattern().test(text) ||
      looksLikeRepeatedJobCards(text) ||
      text.length < 500;
    const readableSingleJobText = looksLikeReadableCurrentJobScanText(text, metadata);
    const title = root.RoleSiftShared.cleanText(metadata.title || "");
    const company = root.RoleSiftShared.cleanText(metadata.company || "");
    const roleSpecSignalScore = Number(metadata.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
    const employerOverviewScore = Number(metadata.employerOverviewScore || analysis.score || 0);
    const titleMissing = !title || /^unknown role$/i.test(title);
    const companyMissing = !company || /^unknown company$/i.test(company);
    const strongDirectAnchorBody = isStrongLinkedInDirectAnchorBody({
      text,
      selectedExtractionPath,
      routeType: metadata.routeType,
      isDirectJobView: metadata.isDirectJobView,
      sourceUrl,
      directJobUrl: metadata.directJobUrl,
      currentJobIdFromUrl: metadata.currentJobIdFromUrl,
      activeContainerType: metadata.activeContainerType,
      aboutTheJobFound: metadata.aboutTheJobFound,
      roleSpecSignalScore
    });
    if ((titleMissing || companyMissing) && !strongDirectAnchorBody && !strongActiveDetailBody && !strongPublicGuestDirectBody) return "missing_active_job_identity";
    if (employerOverviewScore >= 4 && roleSpecSignalScore < 4) return "company_promo_or_recommended_content";
    if (!genericValidationShouldClassify && titleMissing && companyMissing && roleSpecSignalScore < 4) {
      return "weak_job_signals";
    }
    if (!genericValidationShouldClassify && !readableSingleJobText && titleMissing && companyMissing) {
      return "missing_active_job_identity";
    }
    return "";
  }

  function isAcceptedLinkedInAboutJobPath(path = "") {
    return LINKEDIN_ABOUT_JOB_SELECTED_PATHS.has(root.RoleSiftShared.cleanText(path || "").toLowerCase());
  }

  function isStrongLinkedInActiveDetailBody(input = {}, textValue = "") {
    const text = root.RoleSiftShared.cleanText(textValue || input.text || "");
    const selectedPath = root.RoleSiftShared.cleanText(input.selectedExtractionPath || "").toLowerCase();
    const activeContainerType = root.RoleSiftShared.cleanText(input.activeContainerType || "").toLowerCase();
    const routeType = root.RoleSiftShared.cleanText(input.routeType || "").toLowerCase();
    const roleSpecSignalScore = Number(input.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
    const sourceUrl = root.RoleSiftShared.cleanText(`${input.sourceUrl || ""} ${input.directJobUrl || ""}`);
    const supportedRoute = /^(?:jobs-view|direct_job)$/.test(routeType) ||
      /^jobs-(?:collections|search|other)/i.test(routeType) ||
      input.isDirectJobView === true ||
      input.isCollectionOrSearchRoute === true ||
      /\/jobs\/(?:view|collections|search)\b/i.test(sourceUrl);
    return selectedPath === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH &&
      supportedRoute &&
      /(?:direct_job_main_container|collection_right_detail_column)/i.test(activeContainerType) &&
      input.activePanelFound !== false &&
      input.activeColumnFound !== false &&
      text.length >= 500 &&
      roleSpecSignalScore >= 5 &&
      looksLikeReadableCurrentJobScanText(text, input);
  }

  function isStrongLinkedInPublicGuestDirectBody(input = {}, textValue = "") {
    const text = root.RoleSiftShared.cleanText(textValue || input.text || "");
    const selectedPath = root.RoleSiftShared.cleanText(input.selectedExtractionPath || "").toLowerCase();
    const activeContainerType = root.RoleSiftShared.cleanText(input.activeContainerType || "").toLowerCase();
    const routeType = root.RoleSiftShared.cleanText(input.routeType || "").toLowerCase();
    const title = root.RoleSiftShared.cleanText(input.title || "");
    const company = root.RoleSiftShared.cleanText(input.company || "");
    const jobId = root.RoleSiftShared.cleanText(input.currentJobIdFromUrl || "");
    const sourceUrl = root.RoleSiftShared.cleanText(`${input.sourceUrl || ""} ${input.directJobUrl || ""}`);
    const urlJobId = sourceUrl.match(/\/jobs\/view\/(\d+)/i)?.[1] || "";
    const roleSpecSignalScore = Number(input.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
    return selectedPath === LINKEDIN_ACTIVE_DETAIL_PANEL_SELECTED_PATH &&
      input.publicGuestDirectJobEvidence === true &&
      /^(?:jobs-view|direct_job)$/.test(routeType) &&
      input.isDirectJobView === true &&
      input.isCollectionOrSearchRoute !== true &&
      activeContainerType === "direct_job_main_container" &&
      input.activePanelFound !== false &&
      input.activeColumnFound !== false &&
      Boolean(jobId || urlJobId) &&
      (!jobId || !urlJobId || jobId === urlJobId) &&
      Boolean(title && !/^unknown role$/i.test(title)) &&
      Boolean(company && !/^unknown company$/i.test(company)) &&
      text.length >= LINKEDIN_PUBLIC_GUEST_DIRECT_MIN_DESCRIPTION_CHARS &&
      looksLikeReadableCurrentJobScanText(text, input);
  }

  function isStrongLinkedInDirectAnchorBody(input = {}) {
    const text = root.RoleSiftShared.cleanText(input.text || "");
    const sourceUrl = root.RoleSiftShared.cleanText(`${input.sourceUrl || ""} ${input.directJobUrl || ""}`);
    const routeType = root.RoleSiftShared.cleanText(input.routeType || "").toLowerCase();
    const selectedPath = root.RoleSiftShared.cleanText(input.selectedExtractionPath || "").toLowerCase();
    const activeContainerType = root.RoleSiftShared.cleanText(input.activeContainerType || "").toLowerCase();
    const roleSpecSignalScore = Number(input.roleSpecSignalScore || linkedInRoleSpecSignalScore(text));
    const hasDirectJobId = Boolean(root.RoleSiftShared.cleanText(input.currentJobIdFromUrl || "") || /\/jobs\/view\/\d+/i.test(sourceUrl));
    const isLinkedInJobRoute = /^(?:jobs-view|direct_job)$/.test(routeType) ||
      /^jobs-(?:collections|search|other)/i.test(routeType) ||
      input.isDirectJobView === true ||
      /\/jobs\/(?:view|collections|search)\b/i.test(sourceUrl);
    const selectedAnchorPath = selectedPath === "linkedin_about_anchor_bounded" || selectedPath === "linkedin_about_anchor_first";
    const boundedAnchorContainer = /(?:bounded_from_anchor|direct_job_main_container|collection_right_detail_column)/i.test(activeContainerType);
    return isLinkedInJobRoute &&
      hasDirectJobId &&
      selectedAnchorPath &&
      input.aboutTheJobFound === true &&
      boundedAnchorContainer &&
      text.length >= 500 &&
      roleSpecSignalScore >= 5;
  }

  function linkedInPromoOrRecommendedContentAnalysis(text = "", metadata = {}) {
    const cleanValue = root.RoleSiftShared.cleanText(text);
    const firstText = cleanValue.slice(0, 600);
    const openingText = firstText.slice(0, 360);
    const title = root.RoleSiftShared.cleanText(metadata.title || "");
    const company = root.RoleSiftShared.cleanText(metadata.company || "");
    const titleMissing = !title || /^unknown role$/i.test(title);
    const companyMissing = !company || /^unknown company$/i.test(company);
    const weakIdentity = titleMissing || companyMissing;
    const reasons = [];
    let score = 0;

    if (!cleanValue) return { contaminated: false, score: 0, reasons };
    if (titleMissing && companyMissing) {
      score += 3;
      reasons.push("missing-title-and-company");
    } else if (titleMissing || companyMissing) {
      score += 1;
      reasons.push(titleMissing ? "missing-title" : "missing-company");
    }
    if (/\bthe opportunity for challenge and innovation\b/i.test(firstText)) {
      score += 5;
      reasons.push("company-promo-opportunity-copy");
    }
    if (/(?:^|[^\p{L}\p{N}])\d[\d,]*(?:\+| plus)?\s*employees\b/iu.test(firstText) || /\bemployees\s*[·•]/i.test(firstText)) {
      score += 4;
      reasons.push("employee-count-near-start");
    }
    if (/(?:^|[^\p{L}\p{N}])\d[\d,.]*\s*followers\b/iu.test(firstText)) {
      score += 4;
      reasons.push("follower-count-near-start");
    }
    if (/\bcompany\s+alumni(?:\s+work\s+here)?/i.test(firstText) || /\balumni\s+work\s+here/i.test(firstText)) {
      score += 4;
      reasons.push("company-alumni-marker");
    }
    const roleSignals = linkedInRoleSpecSignalCount(cleanValue);
    const cultureOpeningPatterns = [
      /\ba welcoming workplace\b/i,
      /\bwelcoming workplace\b/i,
      /\bthis is a place where you(?:'|\u2019)?ll be able to make a real difference\b/i,
      /\bthis is a place\b/i,
      /\binclusive cult(?:ure)?\b/i
    ];
    const cultureOpeningHits = cultureOpeningPatterns.filter((pattern) => pattern.test(openingText)).length;
    if (cultureOpeningHits > 0) {
      score += cultureOpeningHits >= 2 ? 5 : 4;
      reasons.push("linkedin-company-culture-block");
      reasons.push("welcoming-workplace-company-copy");
    }
    const employerOverviewPatterns = [
      /\bwhy choose\b/i,
      /\bwhy choose hca uk\b/i,
      /\bwe do incredible things\b/i,
      /\bworld-class sites\b/i,
      /\bour purpose\b/i,
      /\bshared values\b/i,
      /\bcollaborative approach\b/i,
      /\bguiding how we shape\b/i,
      /\bwho we are\b/i,
      /\boverview\s*[A-Z][\s\S]{0,80}\b(?:purpose|shared values|collaborative approach)\b/i
    ];
    const employerOverviewHits = employerOverviewPatterns.filter((pattern) => pattern.test(openingText)).length;
    if (employerOverviewHits > 0) {
      score += employerOverviewHits >= 2 ? 5 : 4;
      reasons.push("employer-overview-not-job-description");
    }
    if (/\b(?:recommended jobs|similar jobs|people also viewed|jobs you may be interested in|top job picks for you)\b/i.test(cleanValue)) {
      score += 5;
      reasons.push("recommended-or-similar-jobs-marker");
    }
    if (/\b(?:life at|working at|about us|company overview|our culture|our people|belonging|diversity and inclusion)\b/i.test(openingText)) {
      score += 3;
      reasons.push("company-profile-section-marker");
    }
    if (/\bcompany\b/i.test(firstText) && /\b(?:employees|followers|alumni)\b/i.test(firstText)) {
      score += 2;
      reasons.push("company-profile-metadata-near-start");
    }

    if (weakIdentity && cultureOpeningHits > 0 && roleSignals < 2) {
      score += 2;
      reasons.push("weak-job-signals-company-culture");
    }
    if (weakIdentity && employerOverviewHits > 0 && roleSignals < 2) {
      score += 2;
      reasons.push("weak-job-signals-employer-overview");
    }
    if (roleSignals >= 2 && !weakIdentity) score = Math.max(0, score - 4);
    if (roleSignals >= 3) score = Math.max(0, score - 2);
    return { contaminated: score >= 5, score, reasons };
  }

  function linkedInRoleSpecSignalCount(text = "") {
    return linkedInRoleSpecSignalDetails(text).length;
  }

  function linkedInRoleSpecSignalScore(text = "") {
    return linkedInRoleSpecSignalDetails(text).reduce((sum, signal) => sum + signal.weight, 0);
  }

  function linkedInRoleSpecSignalDetails(text = "") {
    return [
      { weight: 1.5, pattern: /\babout the job\b|\babout the role\b|\brole overview\b|\bjob description\b/i },
      { weight: 2, pattern: /\bresponsibilit|key responsibilities|\bwhat you(?:'|\u2019)?ll do\b|\bwhat you will do\b|\bduties\b|\bday[- ]to[- ]day\b/i },
      { weight: 2, pattern: /\brequirements?|essential criteria\b|\bqualifications?\b|\bminimum qualifications?\b|\bpreferred qualifications?\b/i },
      { weight: 1.5, pattern: /\bskills?\b|\bexperience\b|\bcandidate profile\b|\bmust have\b|\bnice to have\b/i },
      { weight: 1, pattern: /\bemployment type\b|\bseniority level\b|\bjob function\b|\bcontract type\b|\bcontract\b|\bfull-time\b|\bpart-time\b/i },
      { weight: 1, pattern: /\bsalary\b|\bcompensation\b|\bbenefits?\b|\blocation\b|\bremote\b|\bhybrid\b|\bon-site\b|\bonsite\b/i },
      { weight: 1, pattern: /\bapplication process\b|\bapply\b|\bdeadline\b|\bclosing date\b/i },
      { weight: 1.5, pattern: /\byou will\b|\bwe are looking\b|\bthe successful candidate\b|\bworking hours\b|\bstart date\b/i },
      { weight: 1, pattern: /\btools?\b|\btechnolog(?:y|ies)\b|\bprocess(?:es)?\b|\bsystems?\b|\bsoftware\b|\breporting to\b|\bteam\b|\bfunction\b/i },
      { weight: 0.5, pattern: /\bindustries\b/i }
    ].filter((signal) => signal.pattern.test(text));
  }

  function looksLikeReadableCurrentJobScanText(text = "", metadata = {}) {
    const sourceMode = sanitizeSourceMode(metadata.sourceMode || "");
    const extractionMethod = root.RoleSiftShared.cleanText(metadata.extractionMethod || "").toLowerCase();
    const scanQuality = root.RoleSiftShared.cleanText(metadata.scanQuality || "").toLowerCase();
    if (sourceMode !== "user_initiated_expanded_current_job_scan") return false;
    if (extractionMethod !== "user_initiated_expanded_dom") return false;
    if (scanQuality === "manual_paste") return false;
    const cleanValue = root.RoleSiftShared.cleanText(text);
    if (cleanValue.length < 120) return false;
    const lines = cleanValue
      .split(/\n+/)
      .map(root.RoleSiftShared.cleanText)
      .filter(Boolean);
    const sentenceCount = (cleanValue.match(/[.!?](?:\s|$)/g) || []).length;
    const longLineCount = lines.filter((line) => line.length >= 80).length;
    const titleLikeLines = lines.filter((line) =>
      line.length >= 10 &&
      line.length <= 110 &&
      /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice/i.test(line) &&
      !/responsibilit|requirement|qualification|benefit|about the role|about the job|role overview|job description/i.test(line)
    ).length;
    const shortLineRatio = lines.filter((line) => line.length <= 120).length / Math.max(1, lines.length);
    if (titleLikeLines >= 6 && shortLineRatio > 0.72 && longLineCount < 2) return false;
    if (looksLikeRecommendationsFeedWithoutActiveDetail(cleanValue, { titleLikeLines, longLineCount })) return false;
    const currentJobSignals = [
      /about (?:the )?(?:role|job|team|company)|role overview|job description|overview/i,
      /clients?|customers?|stakeholders?|team|service|associate|representative|position|role/i,
      /connects?|deliver(?:s|ing)?|manage(?:s|d|ing)?|support(?:s|ed|ing)?|coordinate(?:s|d|ing)?|communicat(?:e|es|ed|ing|ion)|research/i,
      /salary|benefits?|compensation|location|remote|hybrid|on-site|onsite|full-time|part-time|permanent|contract/i,
      /apply|application|deadline|closing date/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    return currentJobSignals >= 1 && (sentenceCount >= 2 || longLineCount >= 1 || cleanValue.length >= 220);
  }

  function looksLikeRecommendationsFeedWithoutActiveDetail(text = "", stats = {}) {
    const cleanValue = root.RoleSiftShared.cleanText(text);
    if (!cleanValue) return false;
    const titleLikeLines = Number(stats.titleLikeLines || 0);
    const longLineCount = Number(stats.longLineCount || 0);
    const recommendationMarkers = [
      /top job picks for you/i,
      /recommended jobs/i,
      /similar jobs/i,
      /people also viewed/i,
      /jobs you may be interested in/i,
      /based on your profile/i,
      /\b\d{2,}\s+results\b/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    return recommendationMarkers >= 1 && titleLikeLines >= 4 && longLineCount < 2;
  }

  function placeholderJobTextPattern() {
    return /\b(?:job posting details were not visible|job details were not visible|no job description found|unable to detect job description|couldn(?:'|\u2019)?t detect (?:the )?job description|open the full job description|open the active job posting text|rolesift could not|paste the job description manually|scan opened job description|decision aid, not a hiring guarantee)\b/i;
  }

  function linkedInListContaminationPattern() {
    return /\b(?:top job picks for you|based on your profile|jobs based on your profile|viewed\s*[·.]?\s*promoted|actively reviewing applicants|company alumni work here|recommended jobs|similar jobs|people also viewed|jobs you may be interested in|\d{2,}\s+results)\b/i;
  }

  function looksLikeRepeatedJobCards(text = "") {
    const cleanValue = root.RoleSiftShared.cleanText(text);
    const applyCount = (cleanValue.match(/\b(?:Apply|Easy Apply)\b/gi) || []).length;
    const viewedPromotedCount = (cleanValue.match(/\b(?:Viewed|Promoted)\b/gi) || []).length;
    const titleLikeCount = cleanValue.split(/\n+/).filter((line) =>
      line.length >= 8 &&
      line.length <= 120 &&
      /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|representative|sales|client service/i.test(line)
    ).length;
    return (applyCount >= 5 || viewedPromotedCount >= 5) && titleLikeCount >= 4;
  }

  function looksLikeManualPasteListingText(text = "") {
    const cleanValue = root.RoleSiftShared.cleanText(text);
    if (!cleanValue) return false;
    const recommendationMarkers = [
      /\btop job picks for you\b/i,
      /\brecommended jobs\b/i,
      /\bsimilar jobs\b/i,
      /\bpeople also viewed\b/i,
      /\bjobs you may be interested in\b/i,
      /\b\d{2,}\s+results\b/i
    ].filter((pattern) => pattern.test(cleanValue)).length;
    const applyCount = (cleanValue.match(/\b(?:Apply|Easy Apply)\b/gi) || []).length;
    const viewedPromotedCount = (cleanValue.match(/\b(?:Viewed|Promoted)\b/gi) || []).length;
    const titleLikeCount = cleanValue.split(/\n+/).filter((line) =>
      line.length >= 8 &&
      line.length <= 120 &&
      /engineer|developer|analyst|consultant|assistant|associate|manager|designer|intern|graduate|placement|scheme|programme|officer|coordinator|specialist|administrator|trainee|apprentice|representative|sales|client service/i.test(line)
    ).length;
    return (recommendationMarkers >= 1 && titleLikeCount >= 3) ||
      ((applyCount >= 5 || viewedPromotedCount >= 5) && titleLikeCount >= 4);
  }

  function looksLikeManualEmployerOverviewOnly(text = "") {
    const cleanValue = root.RoleSiftShared.cleanText(text);
    const openingText = cleanValue.slice(0, 700);
    if (!openingText) return false;
    const employerSignals = [
      /\bwhy choose\b/i,
      /\boverview\b.{0,120}\b(?:purpose|values|culture|history|collaborative approach)\b/i,
      /\b(?:our purpose|our people|our culture|shared values|company overview|about us|life at|working at|welcoming workplace|inclusive culture|world-class)\b/i
    ].filter((pattern) => pattern.test(openingText)).length;
    return employerSignals >= 1 && linkedInRoleSpecSignalScore(cleanValue) < 4;
  }

  function debugAnalysisPayload(stage, details = {}) {
    try {
      const enabled = root.localStorage?.getItem?.("rolesift_debug_scanner") === "1";
      if (!enabled || !root.console?.debug) return;
      const description = root.RoleSiftShared.cleanText(details.jobDescription || "");
      root.console.debug("[RoleSift scanner payload]", {
        stage,
        payloadKeys: Array.isArray(details.payloadKeys) ? details.payloadKeys : [],
        jobTitle: details.jobTitle || "",
        companyName: details.companyName || "",
        jobDescriptionLength: description.length,
        scanDepth: details.scanType || "",
        sourceUrl: details.sourceUrl || "",
        provider: details.provider || "",
        scanInputMode: details.scanInputMode || "",
        scanInputModeSource: details.scanInputModeSource || "",
        validationResult: details.validationResult || "",
        apiCallAttempted: true
      });
    } catch {
      // Debugging must never affect scan behaviour.
    }
  }

  function sanitizeSourceMode(value) {
    if (root.RoleSiftDomainPolicy?.normalizeSourceMode) return root.RoleSiftDomainPolicy.normalizeSourceMode(value);
    const cleanValue = String(value || "").trim().toLowerCase();
    if (cleanValue === "approved_direct" || cleanValue === "approved_direct_scan") return "approved_direct_scan";
    if (cleanValue === "user_initiated_expanded_current_job_scan") return "user_initiated_expanded_current_job_scan";
    return "manual_paste";
  }

  function deriveScanInputMode(job = {}) {
    const explicit = normalizeScanInputMode(job.scanInputMode || job.scan_input_mode || job.jobMetadata?.scanInputMode || job.jobMetadata?.scan_input_mode || "");
    if (explicit !== "unknown") return { mode: explicit, source: "explicit" };
    const rawSourceMode = root.RoleSiftShared.cleanText(job.sourceMode || job.source_mode || job.jobMetadata?.sourceMode || "");
    const sourceMode = rawSourceMode ? sanitizeSourceMode(rawSourceMode) : "";
    const extractionMethod = root.RoleSiftShared.cleanText(job.extractionMethod || job.extraction_method || job.jobMetadata?.extractionMethod || "").toLowerCase();
    const extractorId = root.RoleSiftShared.cleanText(job.extractorId || job.extractor_id || job.jobMetadata?.extractorId || "").toLowerCase().replace(/-/g, "_");
    const provider = root.RoleSiftShared.cleanText(job.provider || job.sourceProvider || "").toLowerCase().replace(/-/g, "_");
    const selectedPath = root.RoleSiftShared.cleanText(job.selectedExtractionPath || job.selected_extraction_path || job.jobMetadata?.selectedExtractionPath || "").toLowerCase();
    if (provider === "manual_paste" || extractionMethod === "manual_paste" || extractorId === "manual_paste" || sourceMode === "manual_paste") return { mode: "manual_paste", source: provider === "manual_paste" ? "provider" : extractionMethod === "manual_paste" ? "extractionMethod" : extractorId === "manual_paste" ? "extractorId" : "sourceMode" };
    if (/user_selected|selected_section|selection/.test(`${selectedPath} ${extractorId} ${provider}`)) return { mode: "user_selected_section", source: "selection_metadata" };
    if (/structured|json_ld|jobposting|known_ats/.test(`${selectedPath} ${extractorId} ${provider}`) || extractionMethod === "approved_direct_source") return { mode: "structured_job_data", source: "structured_metadata" };
    if (sourceMode === "user_initiated_expanded_current_job_scan" || extractionMethod === "user_initiated_expanded_dom") return { mode: "auto_current_job", source: "sourceMode" };
    return { mode: "unknown", source: "default" };
  }

  function normalizeScanInputMode(value = "", fallback = {}) {
    const cleanValue = root.RoleSiftShared.cleanText(value).toLowerCase().replace(/-/g, "_");
    if (["auto_current_job", "manual_paste", "user_selected_section", "structured_job_data"].includes(cleanValue)) return cleanValue;
    const rawFallbackSourceMode = root.RoleSiftShared.cleanText(fallback.sourceMode || fallback.source_mode || "");
    const fallbackSourceMode = rawFallbackSourceMode ? sanitizeSourceMode(rawFallbackSourceMode) : "";
    const fallbackExtractionMethod = root.RoleSiftShared.cleanText(fallback.extractionMethod || "").toLowerCase();
    const fallbackProvider = root.RoleSiftShared.cleanText(fallback.provider || "").toLowerCase().replace(/-/g, "_");
    const fallbackExtractorId = root.RoleSiftShared.cleanText(fallback.extractorId || "").toLowerCase().replace(/-/g, "_");
    if (fallbackProvider === "manual_paste" || fallbackExtractionMethod === "manual_paste" || fallbackExtractorId === "manual_paste" || fallbackSourceMode === "manual_paste") return "manual_paste";
    if (/user_selected|selected_section|selection/.test(`${fallbackProvider} ${fallbackExtractorId}`)) return "user_selected_section";
    if (/structured|json_ld|jobposting|known_ats/.test(`${fallbackProvider} ${fallbackExtractorId}`) || fallbackExtractionMethod === "approved_direct_source") return "structured_job_data";
    if (fallbackSourceMode === "user_initiated_expanded_current_job_scan" || fallbackExtractionMethod === "user_initiated_expanded_dom") return "auto_current_job";
    return "unknown";
  }

  function sanitizeDescriptionState(value) {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["collapsed_detected", "expanded_likely", "unknown", "manual_paste"].includes(cleanValue)
      ? cleanValue
      : "unknown";
  }

  function sanitizeScanQuality(value) {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["expanded_current_job", "partial_or_uncertain", "manual_paste"].includes(cleanValue)
      ? cleanValue
      : "partial_or_uncertain";
  }

  function sanitizeExtractionMethod(value) {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["user_initiated_expanded_dom", "manual_paste", "approved_direct_source"].includes(cleanValue)
      ? cleanValue
      : "manual_paste";
  }

  function sanitizeRequestId(value) {
    return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
  }

  function formatAnalysisError(data, status) {
    if (data?.error === "SCAN_LIMIT_REACHED") {
      if (data.message) return data.message;
      const allowed = data.creditsAllowed === null ? "unlimited" : data.creditsAllowed;
      if (data.currentPlan === "free") {
        return `Free allowance used (${data.creditsUsed ?? data.scansUsed}/${allowed} lifetime credits). Upgrade when your free scans are used.`;
      }
      const planName = root.RoleSiftShared.planDisplayName
        ? root.RoleSiftShared.planDisplayName(data.planKey || data.currentPlan || "free")
        : (data.planDisplayName || data.currentPlan || "Free");
      return `Not enough credits on ${planName} plan (${data.creditsUsed ?? data.scansUsed}/${allowed}). Upgrade to continue.`;
    }
    if (data?.error === "RATE_LIMITED") return data.message || "Too many scan attempts. Please wait before trying again.";
    if (data?.error === "RATE_LIMIT_UNAVAILABLE") return data.message || "Scan protection is temporarily unavailable. Please try again shortly.";
    if (data?.error === "EMAIL_CONFIRMATION_REQUIRED") return data.message || "Please confirm your email before using free scans.";
    if (data?.error === "SCAN_TYPE_NOT_ALLOWED") return data.message || "This scan type is not included in your current plan.";
    if (
      data?.error === "DEEP_SCAN_LIMIT_REACHED" ||
      data?.error === "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED" ||
      data?.error === "PRO_DEEP_LIMIT_REACHED" ||
      data?.error === "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" ||
      data?.error === "BETA_APPLICATION_STRATEGY_LIMIT_REACHED"
    ) return data.message || "You've used your Application Strategy scans for this week.";
    if (data?.error === "AI_BACKEND_NOT_CONFIGURED") return data.message || "AI backend is not configured. Check server environment variables.";
    if (data?.error === "NO_JOB_TEXT") return data.message || "We could not extract enough job details from this page. Try opening the full job advert.";
    if (data?.error === "JOB_LISTING_PAGE") return data.message || "This looks like a list of jobs rather than one job posting. Open an individual job advert to scan it.";
    if (data?.error === "JOB_TEXT_INVALID") return data.message || "This page does not look like a single job posting. Open a specific job advert and try again.";
    if (data?.error === "PROFILE_SETUP_REQUIRED") return data.message || "Complete your RoleSift profile before scanning jobs.";
    if (data?.error === "PROFILE_REQUIRED") return data.message || "Complete your profile before using Profile Match or Application Strategy scans.";
    if (data?.error === "SCAN_REPAIR_PENDING" || data?.error === "SCAN_ALREADY_IN_PROGRESS" || data?.settlement_state === "pending") {
      return data.message || "The scan is still being processed. Retry shortly to retrieve the result.";
    }
    const category = String(data?.error_category || data?.category || "").toLowerCase();
    if (category === "profile_required") return "Complete your profile before using Profile Match or Application Strategy scans.";
    if (category === "payload_too_large") return "This job posting could not be processed safely.";
    if (category === "rate_limit") return "AI analysis is temporarily busy. Try again shortly.";
    if (category === "authentication/config") return "RoleSift analysis is temporarily unavailable. Please try again later.";
    if (category === "model_unavailable") return "RoleSift analysis is temporarily unavailable. Please try again later.";
    if (category === "timeout") return "This job posting took too long to process. Try Quick Check or paste the main job description.";
    if (category === "safety_rejection") return "We could not analyse this job page safely. Try selected text from the job advert instead.";
    if (category === "invalid_request") return "We could not analyse this job page. Try refreshing or using Quick Check.";
    if (String(data?.error || "").startsWith("OPENAI_")) return data.message || "AI analysis failed. Try again shortly.";
    if (status === 401) return "Log in to RoleSift before running backend scans.";
    return data?.message || data?.error || `Analysis API failed with ${status}`;
  }

  root.RoleSiftApiClient = { analyzeJob, buildAnalysisPayload, buildJobIdentity, getAccountStatus, getJobFitProfile, getScanAllowance, submitScanFeedback, recordScannerFailure };
})();
