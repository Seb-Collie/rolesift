(function () {
  const CONTENT_SCRIPT_VERSION = "0.1.14";
  const HOST_ID = "rolesift-extension-root";
  const LEGACY_HOST_ID = "rolesift-host";
  const EXTENSION_SCAN_TIMEOUT_MS = 75_000;
  const LONG_JOB_SCAN_NOTICE_DELAY_MS = 2_500;
  const LONG_JOB_SCAN_NOTICE_TEXT = "This is a long job posting, so the scan may take a little longer.";
  const TRUNCATED_JOB_NOTICE_TEXT = "This scan is using the most relevant parts of a long job posting.";
  const SCAN_TIMEOUT_TITLE = "Scan status not confirmed.";
  const SCAN_TIMEOUT_HELP_TEXT = "RoleSift stopped waiting, but this scan may still complete. Credit settlement is not confirmed yet. Check the same scan request before starting another scan.";
  const SCAN_LOADING_TITLE = "Scanning this role";
  const SCAN_LOADING_SUBTITLE = "We're reading the job description, comparing it to your profile, and building your fit report.";
  const SCAN_LOADING_STEPS = [
    "Finding the job details",
    "Reading the role requirements",
    "Comparing against your profile",
    "Building your RoleSift report"
  ];
  const MIN_SCAN_JOB_TEXT_CHARS = 120;
  const NON_JOB_PAGE_MESSAGE = "This page does not look like a single job posting. Open a specific job advert and try again.";
  const NO_USABLE_JOB_TEXT_TITLE = "We could not extract enough job details from this page. Try opening the full job advert.";
  const NO_USABLE_JOB_TEXT_HELP_TEXT = "Try opening the full job advert or select the main job description text.";
  const domainPolicy = window.RoleSiftDomainPolicy;
  const currentDomainPolicy = domainPolicy?.getScanModeForUrl?.(window.location.href);

  if (!window.RoleSiftPreview && (!domainPolicy?.SCAN_MODES?.approvedDirect || currentDomainPolicy?.scanMode !== domainPolicy.SCAN_MODES.approvedDirect)) {
    removeStaleRoleSiftHosts();
    return;
  }

  if (window.__ROLESIFT_LOADED__) {
    if (typeof window.__ROLESIFT_DISPOSE__ === "function") {
      try {
        window.__ROLESIFT_DISPOSE__("content script reinjected");
      } catch {
        removeStaleRoleSiftHosts();
      }
    } else {
      removeStaleRoleSiftHosts();
    }
  }
  window.__ROLESIFT_LOADED__ = true;
  window.__ROLESIFT_LOADED_VERSION__ = CONTENT_SCRIPT_VERSION;

  const Shared = window.RoleSiftShared;
  const DEBUG_OVERLAY = overlayDebugEnabled();
  let rolesiftDisposed = false;
  let rolesiftDisposedLogWritten = false;
  let rolesiftRuntimeMessageListener = null;
  const rolesiftTimeouts = new Set();
  const rolesiftObservers = new Set();
  const rolesiftListeners = new Set();

  const state = {
    overlayState: "idle",
    currentJob: null,
    result: null,
    resultJobHash: "",
    resultScanType: "",
    profile: contentSafeProfileState(Shared.DEFAULT_PROFILE),
    credits: { ...Shared.DEFAULT_CREDITS },
    panelOpen: Boolean(window.RoleSiftPreview),
    panelExpanded: false,
    panelPosition: null,
    activeTab: "decision",
    lockedTabNotice: "",
    scanType: "quick",
    error: "",
    errorCode: "",
    errorDetails: null,
    extractionRejection: null,
    lastCost: null,
    lastElapsedMs: null,
    lastTiming: null,
    resultCached: false,
    cacheStored: null,
    serverUsage: null,
    accountStatus: null,
    backendAvailable: false,
    backendError: "",
    backendMessage: "",
    backendStatusCode: 0,
    backendRefreshing: false,
    accountStatusCached: false,
    accountStatusFetchedAt: 0,
    previewMode: Boolean(window.RoleSiftPreview),
    isRescan: false,
    scanInFlight: false,
    activeScanRequestId: "",
    pendingScanRequestId: "",
    activeScanContext: null,
    resultScanContext: null,
    scanStatusMessage: "",
    validation: createValidationState()
  };

  let lastKnownPageUrl = window.location.href;
  let lastBroadcastJobSignature = "";

  const previewFrame = window.RoleSiftPreview ? document.querySelector(".preview-browser") : null;
  const host = ensureOverlayHost();
  const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
  const style = ensureShadowStyle(shadow);
  const app = ensureShadowApp(shadow);

  window.__ROLESIFT_DISPOSE__ = markContentScriptDisposed;

  const bootReady = boot().catch((error) => {
    if (isExtensionInvalidatedError(error)) {
      markContentScriptDisposed("extension context invalidated during boot");
      return null;
    }
    throw error;
  });

  function overlayDebugEnabled() {
    try {
      const searchEnabled = new URLSearchParams(window.location.search).get("rolesift_debug_overlay") === "true";
      const localEnabled = window.localStorage?.getItem("rolesift_debug_overlay") === "true";
      return Boolean(searchEnabled || localEnabled);
    } catch (error) {
      return false;
    }
  }

  function debugOverlay(event, detail = {}) {
    if (!DEBUG_OVERLAY) return;
    const safeState = typeof state !== "undefined" ? state : {};
    console.info("[RoleSift overlay]", event, {
      reason: detail.reason || "",
      overlayState: detail.overlayState || safeState.overlayState || "",
      activeTab: detail.activeTab || safeState.activeTab || "",
      host: detail.host || "",
      jobChanged: Boolean(detail.jobChanged),
      hasResult: Boolean(detail.hasResult ?? safeState.result),
      panelOpen: Boolean(detail.panelOpen ?? safeState.panelOpen)
    });
  }

  function debugScanTiming(timing) {
    if (!DEBUG_OVERLAY || !timing) return;
    try {
      console.info("[RoleSift scan timing]", timing);
    } catch {
      // Debug logging must never affect scan flow.
    }
  }

  function ensureOverlayHost() {
    const existingHost = document.getElementById(HOST_ID) || document.getElementById(LEGACY_HOST_ID);
    const hostNode = existingHost || document.createElement("div");
    hostNode.id = HOST_ID;
    hostNode.dataset.rolesiftHost = "true";
    hostNode.dataset.rolesiftOverlayVersion = CONTENT_SCRIPT_VERSION;

    if (previewFrame) {
      hostNode.className = "rolesift-preview-host";
      Object.assign(hostNode.style, {
        position: "absolute",
        inset: "0",
        pointerEvents: "none",
        zIndex: "20"
      });
      if (hostNode.parentNode !== previewFrame) previewFrame.appendChild(hostNode);
    } else {
      hostNode.classList.remove("rolesift-preview-host");
      Object.assign(hostNode.style, {
        position: "fixed",
        inset: "0",
        pointerEvents: "none",
        zIndex: "2147483647"
      });
      if (!hostNode.isConnected || hostNode.parentNode !== document.documentElement) {
        document.documentElement.appendChild(hostNode);
      }
    }

    document.querySelectorAll(`#${HOST_ID}, #${LEGACY_HOST_ID}`).forEach((node) => {
      if (node !== hostNode) node.remove();
    });

    debugOverlay(existingHost ? "host_reused" : "host_created", { host: hostNode.id });
    return hostNode;
  }

  function ensureShadowStyle(root) {
    let styleNode = root.querySelector("style[data-rolesift-overlay-style]");
    if (!styleNode) {
      styleNode = document.createElement("style");
      styleNode.dataset.rolesiftOverlayStyle = "true";
      root.appendChild(styleNode);
    }
    styleNode.textContent = getOverlayCss();
    return styleNode;
  }

  function ensureShadowApp(root) {
    let appNode = root.querySelector(".rc-root");
    if (!appNode) {
      appNode = document.createElement("div");
      appNode.className = "rc-root";
      root.appendChild(appNode);
    }
    return appNode;
  }

  async function boot() {
    if (isContentScriptInactive()) return;
    bindRuntimeMessages();
    detectJob();
    render({ reason: "boot", animate: true });
    bindPageListeners();
    loadBootstrap()
      .then((updated) => {
        if (!updated || isContentScriptInactive()) return;
        render({ reason: "bootstrap_refreshed", preserveScroll: true });
      })
      .catch((error) => handleKnownExtensionError(error, "bootstrap"));
  }

  async function loadBootstrap() {
    const response = await sendMessage({ type: "GET_BOOTSTRAP" });
    if (isContentScriptInactive()) return false;
    if (response?.ok) {
      state.profile = contentSafeProfileState(response.profile);
      state.credits = { ...Shared.DEFAULT_CREDITS, ...(response.credits || {}) };
      applyBackendOverlayState(response);
      return true;
    }
    return false;
  }

  function applyBackendOverlayState(nextState = {}) {
    if (!nextState || typeof nextState !== "object" || Array.isArray(nextState)) return;
    if (Object.prototype.hasOwnProperty.call(nextState, "scanAllowance")) {
      state.serverUsage = nextState.scanAllowance || null;
    }
    if (Object.prototype.hasOwnProperty.call(nextState, "accountStatus")) {
      state.accountStatus = nextState.accountStatus?.ok ? nextState.accountStatus : null;
    }
    state.backendAvailable = Boolean(nextState.backendAvailable);
    state.backendError = Shared.cleanText ? Shared.cleanText(nextState.backendError || "") : String(nextState.backendError || "");
    state.backendMessage = Shared.cleanText ? Shared.cleanText(nextState.backendMessage || "") : String(nextState.backendMessage || "");
    state.backendStatusCode = Number(nextState.backendStatusCode || 0);
    state.backendRefreshing = Boolean(nextState.backendRefreshing);
    state.accountStatusCached = Boolean(nextState.accountStatusCached);
    state.accountStatusFetchedAt = Number(nextState.accountStatusFetchedAt || 0);
  }

  function bindPageListeners() {
    addTrackedEventListener(document, "selectionchange", debounce(() => {
      if (isContentScriptInactive()) return;
      if (state.result || state.overlayState === "scanning") return;
      if (window.RoleSiftSelection?.hasSelection()) {
        state.overlayState = state.currentJob ? state.overlayState : "job_detected";
        render({ reason: "selectionchange", preserveScroll: true });
      }
    }, 250));

    const observer = new MutationObserver(debounce((mutations) => {
      if (isContentScriptInactive()) return;
      if (mutations.length && mutations.every(mutationTouchesRoleSift)) return;
      const beforeHash = state.currentJob ? Shared.computeJobHash(state.currentJob) : "";
      detectJob({ preserveResultJob: true });
      const afterHash = state.currentJob ? Shared.computeJobHash(state.currentJob) : "";
      const jobChanged = shouldResetForJobChange(beforeHash, afterHash);
      debugOverlay("page_mutation_detected", {
        reason: "mutation",
        jobChanged,
        hasResult: Boolean(state.result)
      });
      if (jobChanged) {
        invalidateActiveScanForContextChange();
        resetResult();
        resetValidation();
        render({ reason: "job_changed", preserveScroll: false });
        notifyJobContextChanged("dom_job_changed");
      } else if (!state.result && beforeHash !== afterHash) {
        resetValidation();
        render({ reason: "job_detected", preserveScroll: true });
        notifyJobContextChanged("dom_job_detected");
      }
    }, 800));
    observer.observe(document.body, { childList: true, subtree: true });
    trackObserver(observer);

    bindLocationChangeListeners();

    if (window.RoleSiftPreview) {
      addTrackedEventListener(window, "rolesift-preview-job-change", () => {
        if (isContentScriptInactive()) return;
        detectJob();
        resetResult();
        resetValidation();
        state.overlayState = "job_detected";
        render({ reason: "preview_job_change", preserveScroll: false });
        notifyJobContextChanged("preview_job_change");
      });
    }
  }

  function bindRuntimeMessages() {
    if (state.previewMode || window.RoleSiftPreview) return;
    if (!isExtensionContextValid()) return;
    rolesiftRuntimeMessageListener = (message, sender, sendResponse) => {
      handleRuntimeMessage(message)
        .then((response) => {
          if (response !== undefined) sendResponse(response);
        })
        .catch((error) => {
          if (isExtensionInvalidatedError(error)) {
            markContentScriptDisposed("runtime message handler invalidated");
            sendResponse({ ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" });
            return;
          }
          sendResponse({ ok: false, error: error.message || "RoleSift content script error." });
        });
      return true;
    };
    try {
      chrome.runtime.onMessage.addListener(rolesiftRuntimeMessageListener);
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("runtime listener unavailable");
        return;
      }
      throw error;
    }
  }

  async function handleRuntimeMessage(message) {
    if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
    if (!message?.type) return { ok: false, error: "Missing RoleSift content message type." };

    if (message.type === "SCAN_SELECTED_TEXT") {
      await bootReady;
      if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      const job = window.RoleSiftSelection.extractFromText(message.text, message.sourceUrl);
      if (job) {
        state.currentJob = job;
        resetResult();
        resetValidation();
        state.panelOpen = true;
        state.overlayState = "job_detected";
        state.validation.feedbackStatus = "Choose a scan level, then confirm to start.";
        render({ reason: "selected_text_job", preserveScroll: false });
        notifyJobContextChanged("selected_text_job");
      }
      return { ok: Boolean(job), detected: Boolean(job) };
    }

    if (message.type === "GET_SCAN_CONTEXT") {
      await bootReady;
      if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      detectJob();
      return {
        ok: true,
        detected: Boolean(state.currentJob),
        title: state.currentJob?.title || "",
        company: state.currentJob?.company || "",
        location: state.currentJob?.location || "",
        hasSelection: Boolean(window.RoleSiftSelection?.hasSelection()),
        rejectionCode: state.extractionRejection?.code || "",
        rejectionReason: state.extractionRejection?.message || ""
      };
    }

    if (message.type === "OPEN_PANEL") {
      await bootReady;
      if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      detectJob();
      state.panelOpen = true;
      render({ reason: "open_panel", preserveScroll: true });
      return { ok: true, detected: Boolean(state.currentJob) };
    }

    if (message.type === "SCAN_CURRENT_JOB" || message.type === "OPEN_OVERLAY_AND_START_SCAN") {
      await bootReady;
      if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      detectJob();
      state.panelOpen = true;
      state.panelExpanded = message.type === "OPEN_OVERLAY_AND_START_SCAN" ? true : state.panelExpanded;
      state.scanType = normalizeScanType(message.scanType || state.scanType);
      state.validation.feedbackStatus = state.validation.decisionBefore
        ? `Confirm ${scanDisplayLabel(state.scanType)} to start.`
        : "Answer the before-scan question, then confirm the scan level.";
      render({ reason: "open_panel_scan_prompt", preserveScroll: true });
      return { ok: true, detected: Boolean(state.currentJob) };
    }

    if (message.type === "OPEN_OVERLAY_STATUS") {
      await bootReady;
      if (isContentScriptInactive()) return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED" };
      showOverlayStatus(message.status || {});
      return { ok: true };
    }
    if (message.type === "ROLESIFT_ACCOUNT_STATUS_UPDATED") {
      const nextState = message.state || {};
      if (nextState.profile) state.profile = contentSafeProfileState(nextState.profile);
      applyBackendOverlayState(nextState);
      render({ reason: "account_status_updated", preserveScroll: true });
      return { ok: true };
    }
    return { ok: false, error: "Unhandled RoleSift content message." };
  }

  function detectJob(options = {}) {
    if (isContentScriptInactive()) return null;
    let job = null;
    state.extractionRejection = null;
    if (state.previewMode && window.RoleSiftPreview?.getCurrentJob) {
      job = window.RoleSiftPreview.getCurrentJob();
    }
    const resolvedSelection = resolveLegacyCurrentJobSelection();
    if (resolvedSelection.ambiguous) {
      state.extractionRejection = {
        code: "JOB_IDENTITY_AMBIGUOUS",
        message: "RoleSift could not confirm which job is selected. Select the job again and retry.",
        helpText: "Select the intended job again and wait for its details to finish loading."
      };
    }
    const provider = window.RoleSiftDomainPolicy?.scannerProviderForUrl?.(window.location.href) || "generic";
    if (!resolvedSelection.ambiguous && provider === "linkedin" && window.RoleSiftExtractors?.extractLinkedInJob) {
      job = window.RoleSiftExtractors.extractLinkedInJob();
    }
    if (!resolvedSelection.ambiguous && !job && provider !== "linkedin" && /(^|\.)google\./i.test(window.location.hostname || "") && window.RoleSiftExtractors?.extractGoogleJob) {
      job = window.RoleSiftExtractors.extractGoogleJob();
    }
    if (!resolvedSelection.ambiguous && !job && window.RoleSiftExtractors?.extractGenericJobBoard) {
      const genericJob = window.RoleSiftExtractors.extractGenericJobBoard({ resolvedSelection });
      const listingRejection = genericJob && window.RoleSiftExtractors.detectListingPageRejection
        ? window.RoleSiftExtractors.detectListingPageRejection()
        : null;
      if (listingRejection) state.extractionRejection = listingRejection;
      else job = genericJob;
    }
    if (!resolvedSelection.ambiguous && !job && window.RoleSiftExtractors?.extractJsonLdJobPosting) {
      job = window.RoleSiftExtractors.extractJsonLdJobPosting({ resolvedSelection });
      if (!job && window.RoleSiftExtractors.getUniversalJobPostingRejection) {
        state.extractionRejection = window.RoleSiftExtractors.getUniversalJobPostingRejection();
      }
    }
    if (!resolvedSelection.ambiguous && !job && window.RoleSiftExtractors?.extractUniversalDomJob) {
      job = window.RoleSiftExtractors.extractUniversalDomJob({ resolvedSelection });
      if (!job && window.RoleSiftExtractors.getUniversalJobPostingRejection) {
        state.extractionRejection = window.RoleSiftExtractors.getUniversalJobPostingRejection();
      }
    }
    if (!job && options.preserveResultJob && state.result && state.currentJob) {
      state.overlayState = "score_ready";
      return state.currentJob;
    }
    if (!job && !state.result && window.RoleSiftSelection?.hasSelection()) {
      job = window.RoleSiftSelection.extractFromSelection();
    }

    if (job) job = sanitizeDetectedJobMetadata(job);
    state.currentJob = job;
    if (state.result) state.overlayState = "score_ready";
    else if (job) state.overlayState = "job_detected";
    else state.overlayState = "idle";
    return state.currentJob;
  }

  async function prepareCurrentJobForScan(extensionTiming) {
    const attempts = [0, 350, 900];
    let bestJob = prepareJobObjectForScan(state.currentJob);
    let bestLength = jobTextLength(bestJob);
    const expectedContext = state.activeScanContext || window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: "content_overlay",
      requestId: state.activeScanRequestId || "legacy-preflight",
      job: bestJob || {}
    });

    for (const delay of attempts) {
      if (isContentScriptInactive()) return { ok: false, job: null, length: 0 };
      if (delay > 0) await trackedDelay(delay);
      const detected = withContentTiming(extensionTiming, "detectJobMs", () => detectJob({ preserveResultJob: false }));
      const candidate = prepareJobObjectForScan(enrichJobWithPageFallback(detected || state.currentJob));
      const candidateLength = jobTextLength(candidate);
      const candidateContext = candidate ? window.RoleSiftScanContext.create({
        url: window.location.href,
        sourceRoute: "content_overlay",
        requestId: expectedContext.requestId,
        job: candidate
      }) : null;
      if (candidateContext && !window.RoleSiftScanContext.resultPageMatches(expectedContext, candidateContext)) {
        return {
          ok: false,
          code: "ACTIVE_JOB_CHANGED",
          error: "The selected job changed while RoleSift was reading it. Start the scan again on the current job.",
          job: null,
          length: 0
        };
      }
      if (candidateLength > bestLength) {
        bestJob = candidate;
        bestLength = candidateLength;
      }
      if (candidateLength >= MIN_SCAN_JOB_TEXT_CHARS) {
        state.currentJob = candidate;
        return { ok: true, job: candidate, length: candidateLength };
      }
    }

    if (window.RoleSiftSelection?.hasSelection()) {
      const selectedJob = prepareJobObjectForScan(window.RoleSiftSelection.extractFromSelection());
      const selectedLength = jobTextLength(selectedJob);
      if (selectedLength > bestLength) {
        bestJob = selectedJob;
        bestLength = selectedLength;
      }
      if (selectedLength >= MIN_SCAN_JOB_TEXT_CHARS) {
        state.currentJob = selectedJob;
        return { ok: true, job: selectedJob, length: selectedLength };
      }
    }

    if (bestJob) state.currentJob = bestJob;
    return { ok: false, job: bestJob, length: bestLength };
  }

  function prepareJobObjectForScan(job) {
    if (!job) return null;
    const safeJob = sanitizeDetectedJobMetadata(job);
    const prepared = Shared.prepareJobTextForScan
      ? Shared.prepareJobTextForScan(safeJob)
      : { text: Shared.jobTextFromJob ? Shared.jobTextFromJob(safeJob) : Shared.cleanText(safeJob.description || safeJob.rawText || ""), wasTruncated: false };
    const sourceMode = normalizeSourceMode(safeJob.sourceMode || sourceModeForPreparedJob(safeJob));
    const restrictedSource = sourceMode !== "approved_direct_scan" || Boolean(safeJob.restrictedSource || currentDomainPolicy?.restricted);
    const descriptionState = sanitizeDescriptionState(safeJob.descriptionState || safeJob.description_state || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "approved_direct_scan" ? "expanded_likely" : "unknown"
    ));
    const scanQuality = sanitizeScanQuality(safeJob.scanQuality || safeJob.scan_quality || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "user_initiated_expanded_current_job_scan" ? "expanded_current_job" : "partial_or_uncertain"
    ));
    const extractionMethod = sanitizeExtractionMethod(safeJob.extractionMethod || safeJob.extraction_method || (
      sourceMode === "manual_paste" ? "manual_paste" : sourceMode === "approved_direct_scan" ? "approved_direct_source" : "user_initiated_expanded_dom"
    ));
    return {
      ...safeJob,
      scanText: prepared.text,
      scanTextMeta: prepared,
      scanTextWasTruncated: Boolean(prepared.wasTruncated),
      sourceMode,
      sourceDomain: job.sourceDomain || currentDomainPolicy?.domain || currentDomainPolicy?.hostname || "",
      restrictedSource,
      eligibleForSharedJobInventory: job.eligibleForSharedJobInventory === undefined
        ? sourceMode === "approved_direct_scan" && !restrictedSource
        : Boolean(job.eligibleForSharedJobInventory && sourceMode === "approved_direct_scan" && !restrictedSource),
      descriptionState,
      scanQuality,
      extractionMethod,
      extractionWarnings: [
        ...(Array.isArray(safeJob.extractionWarnings) ? safeJob.extractionWarnings : []),
        prepared.wasTruncated ? TRUNCATED_JOB_NOTICE_TEXT : ""
      ].filter(Boolean)
    };
  }

  function sanitizeDetectedJobMetadata(job = {}) {
    const source = job && typeof job === "object" ? job : {};
    const metadata = window.RoleSiftJobMetadata?.sanitizeJobMetadata
      ? window.RoleSiftJobMetadata.sanitizeJobMetadata(source)
      : {
          title: Shared.cleanText(source.title || source.jobTitle || ""),
          company: Shared.cleanText(source.company || source.companyName || "")
        };
    return {
      ...source,
      title: metadata.title || "",
      jobTitle: metadata.title || "",
      company: metadata.company || "",
      companyName: metadata.company || ""
    };
  }

  function sourceModeForPreparedJob(job = {}) {
    if (job.sourceMode) return job.sourceMode;
    const extractorId = String(job.extractorId || "").toLowerCase();
    if (extractorId.includes("selection") || extractorId.includes("manual")) return "manual_paste";
    return "approved_direct_scan";
  }

  function normalizeSourceMode(value = "") {
    if (domainPolicy?.normalizeSourceMode) return domainPolicy.normalizeSourceMode(value);
    const cleanValue = String(value || "").trim().toLowerCase();
    if (cleanValue === "approved_direct" || cleanValue === "approved_direct_scan") return "approved_direct_scan";
    if (cleanValue === "user_initiated_expanded_current_job_scan") return "user_initiated_expanded_current_job_scan";
    return "manual_paste";
  }

  function sanitizeDescriptionState(value = "") {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["collapsed_detected", "expanded_likely", "unknown", "manual_paste"].includes(cleanValue) ? cleanValue : "unknown";
  }

  function sanitizeScanQuality(value = "") {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["expanded_current_job", "partial_or_uncertain", "manual_paste"].includes(cleanValue) ? cleanValue : "partial_or_uncertain";
  }

  function sanitizeExtractionMethod(value = "") {
    const cleanValue = String(value || "").trim().toLowerCase();
    return ["user_initiated_expanded_dom", "manual_paste", "approved_direct_source"].includes(cleanValue) ? cleanValue : "manual_paste";
  }

  function enrichJobWithPageFallback(job) {
    if (!job && !isSupportedJobPageForFallback()) return null;
    if (/^(?:jsonld-job-posting|universal-dom-job|resolved-current-job)$/i.test(String(job?.extractorId || ""))) return job;
    const resolvedSelection = resolveLegacyCurrentJobSelection();
    if (resolvedSelection.ambiguous) return null;
    const fallbackText = resolvedSelection.text || readBestPageJobText(resolvedSelection.root || document);
    if (!job && fallbackText.length < 80) return null;
    const current = job || {};
    const bestDescription = resolvedSelection.available
      ? Shared.cleanText(resolvedSelection.text || current.description || current.descriptionText || current.rawText || current.rawExtractedText || fallbackText)
      : [current.description, current.descriptionText, current.rawText, current.rawExtractedText, fallbackText]
          .map(Shared.cleanText)
          .filter(Boolean)
          .sort((a, b) => b.length - a.length)[0] || "";
    if (!bestDescription) return job || null;
    const enrichedJob = Shared.makeExtractedJob({
      ...current,
      title: usefulJobTitle([resolvedSelection.title, current.title, current.jobTitle, resolvedSelection.available ? "" : readPageTitleFallback()]),
      company: usefulCompanyName([resolvedSelection.company, current.company, current.companyName, resolvedSelection.available ? "" : readPageCompanyFallback()]),
      location: resolvedSelection.location || current.location || "",
      description: bestDescription,
      rawText: resolvedSelection.available
        ? bestDescription
        : Shared.prepareJobAdvertBody
          ? Shared.prepareJobAdvertBody([current.rawText || current.rawExtractedText || "", fallbackText].filter(Boolean).join("\n\n")).text
          : Shared.cleanText([current.rawText || current.rawExtractedText || "", fallbackText].filter(Boolean).join("\n\n")),
      sourceUrl: current.sourceUrl || window.location.href,
      applicationUrl: current.applicationUrl || window.location.href,
      providerJobId: resolvedSelection.providerJobId || current.providerJobId || "",
      selectedIdentityFingerprint: resolvedSelection.fingerprint || current.selectedIdentityFingerprint || "",
      selectedIdentityConfirmed: Boolean(resolvedSelection.confirmed || current.selectedIdentityConfirmed),
      extractorId: current.extractorId || "page-fallback"
    });
    enrichedJob.providerJobId = Shared.cleanText(resolvedSelection.providerJobId || current.providerJobId || "");
    enrichedJob.selectedIdentityFingerprint = Shared.cleanText(resolvedSelection.fingerprint || current.selectedIdentityFingerprint || "");
    enrichedJob.selectedIdentityConfirmed = Boolean(resolvedSelection.confirmed || current.selectedIdentityConfirmed);
    return enrichedJob;
  }

  function readBestPageJobText(scope = document) {
    const selectors = [
      ".jobs-search__job-details--container",
      ".jobs-search__job-details",
      ".jobs-details",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-box__html-content",
      "#job-details",
      ".jobs-description",
      "main",
      "article",
      "[class*='job' i]",
      "[id*='job' i]",
      "[class*='description' i]",
      "[id*='description' i]"
    ];
    const candidates = [];
    selectors.forEach((selector, index) => {
      scope?.querySelectorAll?.(selector)?.forEach((node) => {
        if (isRoleSiftNode(node)) return;
        if (isFallbackHiddenNode(node)) return;
        const text = readCleanPageFallbackText(node);
        if (text) candidates.push({
          text,
          selector,
          priority: Math.max(1, selectors.length - index)
        });
      });
    });
    const preparedCandidates = candidates
      .map((candidate) => {
        const prepared = Shared.prepareJobAdvertBody
          ? Shared.prepareJobAdvertBody(candidate.text)
          : { text: Shared.cleanText(candidate.text), wasTruncated: false };
        return {
          ...candidate,
          prepared,
          score: pageJobTextCandidateScore(prepared.text, candidate)
        };
      })
      .filter((candidate) => candidate.prepared.text.length >= 80)
      .filter((candidate) => /apply|responsibilities|requirements|about the job|job description|graduate|intern|role|qualifications|benefits/i.test(candidate.prepared.text))
      .sort((a, b) => b.score - a.score);
    return preparedCandidates[0]?.prepared.text || "";
  }

  function resolveLegacyCurrentJobSelection() {
    const resolver = window.RoleSiftExtractors?.resolveCurrentJobSelection;
    if (typeof resolver !== "function") return { available: false, ambiguous: false, root: null, text: "" };
    try {
      return resolver(document, window.location.href) || { available: false, ambiguous: false, root: null, text: "" };
    } catch {
      return { available: true, ambiguous: true, reason: "selected-job-resolver-failed", root: null, text: "" };
    }
  }

  function pageJobTextCandidateScore(text = "", candidate = {}) {
    const lower = String(text || "").toLowerCase();
    let score = Math.min(String(text || "").length, 8_000) / 100;
    score += Number(candidate.priority || 0) * 10;
    if (/responsibilit|what you(?:'|\u2019)ll do|you will/.test(lower)) score += 45;
    if (/requirement|qualification|skills?|experience/.test(lower)) score += 45;
    if (/salary|benefit|location|hybrid|remote|on-site|onsite|right to work|visa/.test(lower)) score += 20;
    if (/deadline|application|selection|how to apply|start date|intake/.test(lower)) score += 15;
    if (/similar jobs|recommended jobs|people also viewed|cookies|advertisement/.test(lower)) score -= 35;
    if (candidate.selector === "body" && String(candidate.text || "").length > 60_000) score -= 30;
    return score;
  }

  function readCleanPageFallbackText(node) {
    if (!node) return "";
    const clone = node.cloneNode(true);
    clone.querySelectorAll([
      "script",
      "style",
      "noscript",
      "svg",
      "iframe",
      "canvas",
      "nav",
      "footer",
      "aside",
      "input",
      "textarea",
      "select",
      "option",
      "[hidden]",
      "[aria-hidden='true']",
      "[role='navigation']",
      "[role='contentinfo']",
      "[style*='display: none' i]",
      "[style*='display:none' i]",
      "[style*='visibility: hidden' i]",
      "[style*='visibility:hidden' i]",
      "[class*='cookie' i]",
      "[id*='cookie' i]",
      "[class*='banner' i]",
      "[id*='banner' i]",
      "[class*='advert' i]",
      "[id*='advert' i]",
      "[class*='recommend' i]",
      "[id*='recommend' i]",
      "[class*='similar' i]",
      "[id*='similar' i]",
      "[class*='related' i]",
      "[id*='related' i]",
      "[class*='comment' i]",
      "[id*='comment' i]",
      "[class*='message' i]",
      "[id*='message' i]",
      "[class*='recruiter' i]",
      "[id*='recruiter' i]",
      "[class*='profile' i]",
      "[id*='profile' i]",
      "[class*='social' i]",
      "[class*='share' i]",
      `#${HOST_ID}`,
      `#${LEGACY_HOST_ID}`,
      "[data-rolesift-host='true']",
      "[data-rolesift-overlay-style]"
    ].join(", ")).forEach((node) => node.remove());
    return Shared.cleanText(clone.innerText || clone.textContent || "");
  }

  function isFallbackHiddenNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    if (node.hidden || node.getAttribute("aria-hidden") === "true") return true;
    const style = node.getAttribute("style") || "";
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return true;
    try {
      const computed = window.getComputedStyle?.(node);
      return computed?.display === "none" || computed?.visibility === "hidden";
    } catch {
      return false;
    }
  }

  function readPageTitleFallback() {
    return usefulJobTitle([document.querySelector("h1")?.innerText, document.title]);
  }

  function readPageCompanyFallback() {
    const text = readBestPageJobText();
    const lines = String(text || "").split("\n").map(Shared.cleanText).filter(Boolean);
    return usefulCompanyName(lines.slice(0, 8).find((line) => /ltd|limited|llp|plc|group|company|bank|agency|consulting|technology|solutions|university|council/i.test(line)) || "");
  }

  function usefulJobTitle(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    if (window.RoleSiftJobMetadata?.firstUsefulJobTitle) return window.RoleSiftJobMetadata.firstUsefulJobTitle(list);
    return list.map(Shared.cleanText).find(Boolean) || "";
  }

  function usefulCompanyName(values) {
    const list = Array.isArray(values) ? values : Array.from(arguments);
    if (window.RoleSiftJobMetadata?.firstUsefulCompanyName) return window.RoleSiftJobMetadata.firstUsefulCompanyName(list);
    return list.map(Shared.cleanText).find(Boolean) || "";
  }

  function isSupportedJobPageForFallback() {
    return Boolean(domainPolicy?.SCAN_MODES?.approvedDirect && currentDomainPolicy?.scanMode === domainPolicy.SCAN_MODES.approvedDirect);
  }

  function jobTextLength(job) {
    if (!job) return 0;
    const text = Shared.jobTextFromJob ? Shared.jobTextFromJob(job) : Shared.cleanText(job.description || job.rawText || "");
    return text.length;
  }

  function trackedDelay(delay) {
    if (rolesiftDisposed) return Promise.resolve();
    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        rolesiftTimeouts.delete(timeoutId);
        resolve();
      }, Math.max(0, Number(delay || 0)));
      rolesiftTimeouts.add(timeoutId);
    });
  }

  function waitForOverlayPaint() {
    return new Promise((resolve) => {
      const frame = typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (callback) => setTimeout(callback, 0);
      frame(() => setTimeout(resolve, 0));
    });
  }

  function startLongScanNoticeTimer(requestId) {
    if (rolesiftDisposed) return null;
    const timeoutId = setTimeout(() => {
      rolesiftTimeouts.delete(timeoutId);
      if (isContentScriptInactive() || state.activeScanRequestId !== requestId || state.overlayState !== "scanning") return;
      state.scanStatusMessage = LONG_JOB_SCAN_NOTICE_TEXT;
      render({ reason: "long_scan_notice", preserveScroll: true });
    }, LONG_JOB_SCAN_NOTICE_DELAY_MS);
    rolesiftTimeouts.add(timeoutId);
    return timeoutId;
  }

  function clearTrackedTimeout(timeoutId) {
    if (!timeoutId) return;
    clearTimeout(timeoutId);
    rolesiftTimeouts.delete(timeoutId);
  }

  function withScanTimeout(promise, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        rolesiftTimeouts.delete(timeoutId);
        const error = new Error(SCAN_TIMEOUT_TITLE);
        error.code = "SCAN_TIMEOUT";
        error.category = "timeout";
        reject(error);
      }, Math.max(1_000, Number(timeoutMs || EXTENSION_SCAN_TIMEOUT_MS)));
      rolesiftTimeouts.add(timeoutId);
      Promise.resolve(promise)
        .then((value) => {
          clearTrackedTimeout(timeoutId);
          resolve(value);
        })
        .catch((error) => {
          clearTrackedTimeout(timeoutId);
          reject(error);
        });
    });
  }

  function clearActiveScanRequest(requestId) {
    if (state.activeScanRequestId !== requestId) return;
    state.activeScanRequestId = "";
    state.activeScanContext = null;
    state.scanStatusMessage = "";
  }

  function invalidateActiveScanForContextChange() {
    if (!state.activeScanRequestId && !state.pendingScanRequestId) return;
    const pendingRequestId = state.pendingScanRequestId;
    state.activeScanRequestId = "";
    state.activeScanContext = null;
    state.scanStatusMessage = "";
    if (pendingRequestId) {
      state.pendingScanRequestId = pendingRequestId;
      state.overlayState = "error";
      state.errorCode = "SCAN_STATUS_PENDING";
      state.error = "A scan from the previous page still has an unconfirmed settlement state.";
      state.errorDetails = { requestId: pendingRequestId, helpText: "Check that scan status before starting a scan for this job." };
      return;
    }
    state.overlayState = state.currentJob ? "job_detected" : "idle";
  }

  function discardStaleScanResponse(requestId, savedResultHandoff = null) {
    if (state.activeScanRequestId && state.activeScanRequestId !== requestId) return;
    clearActiveScanRequest(requestId);
    resetResult();
    if (savedResultHandoff?.scanResultId) {
      state.overlayState = "error";
      state.errorCode = "SAVED_RESULT_HANDOFF";
      state.error = "This scan finished and was saved.";
      state.errorDetails = {
        scanResultId: savedResultHandoff.scanResultId,
        helpText: "The job page changed, so RoleSift did not show the saved result as the current job."
      };
      render({ reason: "saved_result_handoff", preserveScroll: false });
      return;
    }
    state.overlayState = state.currentJob ? "job_detected" : "idle";
    state.scanStatusMessage = "The active job changed. Start a new scan for this job.";
    render({ reason: "stale_scan_context_discarded", preserveScroll: false });
  }

  function mutationTouchesRoleSift(mutation) {
    return [mutation.target, ...mutation.addedNodes, ...mutation.removedNodes].some(isRoleSiftNode);
  }

  function isRoleSiftNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    if (node === host) return true;
    if (node.id === HOST_ID || node.id === LEGACY_HOST_ID) return true;
    return Boolean(node.closest?.(`#${HOST_ID}, #${LEGACY_HOST_ID}`));
  }

  function shouldResetForJobChange(previousHash, nextHash) {
    if (!nextHash) return false;
    const anchorHash = state.resultJobHash || previousHash || "";
    if (!anchorHash) return false;
    if (anchorHash === nextHash) return false;
    const pinnedContext = state.activeScanContext || state.resultScanContext;
    if (!pinnedContext || !state.currentJob) return true;
    const visibleContext = window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: pinnedContext.sourceRoute || "content_overlay",
      requestId: pinnedContext.requestId || "",
      job: state.currentJob
    });
    return !window.RoleSiftScanContext.resultPageMatches(pinnedContext, visibleContext);
  }

  function bindLocationChangeListeners() {
    const checkUrlChange = debounce((reason) => {
      if (isContentScriptInactive()) return;
      if (window.location.href === lastKnownPageUrl) return;
      const beforeHash = state.currentJob ? Shared.computeJobHash(state.currentJob) : "";
      lastKnownPageUrl = window.location.href;
      detectJob({ preserveResultJob: true });
      const afterHash = state.currentJob ? Shared.computeJobHash(state.currentJob) : "";
      const jobChanged = shouldResetForJobChange(beforeHash, afterHash);
      if (jobChanged) {
        invalidateActiveScanForContextChange();
        resetResult();
        resetValidation();
        render({ reason: "url_job_changed", preserveScroll: false });
      } else if (!state.result && beforeHash !== afterHash) {
        resetValidation();
        render({ reason: "url_job_detected", preserveScroll: true });
      }
      notifyJobContextChanged(reason || "url_changed");
    }, 350);

    ["pushState", "replaceState"].forEach((method) => {
      const original = window.history?.[method];
      if (typeof original !== "function" || original.__rolesiftPatched) return;
      const patched = function patchedHistoryState(...args) {
        const result = original.apply(this, args);
        if (!isContentScriptInactive()) checkUrlChange(method);
        return result;
      };
      patched.__rolesiftPatched = true;
      window.history[method] = patched;
    });

    addTrackedEventListener(window, "popstate", () => checkUrlChange("popstate"));
    addTrackedEventListener(window, "hashchange", () => checkUrlChange("hashchange"));
  }

  const notifyJobContextChanged = debounce((reason) => {
    if (isContentScriptInactive()) return;
    const signature = jobContextSignature();
    if (signature === lastBroadcastJobSignature) return;
    lastBroadcastJobSignature = signature;
    void sendMessage({
      type: "ROLESIFT_JOB_CONTEXT_CHANGED",
      reason,
      url: window.location.href,
      detected: Boolean(state.currentJob),
      title: state.currentJob?.title || "",
      company: state.currentJob?.company || "",
      location: state.currentJob?.location || "",
      jobHash: state.currentJob ? Shared.computeJobHash(state.currentJob) : "",
      hasSelection: Boolean(window.RoleSiftSelection?.hasSelection())
    }).catch(handleKnownExtensionError);
  }, 250);

  function jobContextSignature() {
    return [
      window.location.href,
      state.currentJob ? Shared.computeJobHash(state.currentJob) : "",
      state.currentJob?.title || "",
      state.currentJob?.company || "",
      state.currentJob?.location || "",
      window.RoleSiftSelection?.hasSelection() ? "selection" : ""
    ].join("|");
  }

  async function runScan(scanType, options = {}) {
    if (state.scanInFlight || state.overlayState === "scanning") return;
    state.scanInFlight = true;
    try {
      await runScanImpl(scanType, options);
    } catch (error) {
      if (!isContentScriptInactive()) {
        const requestId = state.activeScanRequestId || "";
        state.overlayState = "error";
        state.errorCode = "RUNTIME_MESSAGE_FAILED";
        state.errorDetails = {
          code: "RUNTIME_MESSAGE_FAILED",
          helpText: "Retry the scan. If it still fails, refresh the job page and reopen RoleSift."
        };
        state.error = "RoleSift lost contact with the extension while scanning.";
        state.panelOpen = true;
        clearActiveScanRequest(requestId);
        trackRoleSiftEvent("scan_failed", {
          scanType: normalizeScanType(scanType),
          code: "RUNTIME_MESSAGE_FAILED",
          stage: "runtime_message"
        });
        render({ reason: "runtime_message_failed", preserveScroll: false });
      }
    } finally {
      if (!isContentScriptInactive()) state.scanInFlight = false;
    }
  }

  async function runScanImpl(scanType, options = {}) {
    if (isContentScriptInactive()) return;
    const normalizedScanType = normalizeScanType(scanType);
    const scanStartedAt = nowMs();
    const requestId = Shared.cleanText(options.requestId || "") || createScanRequestId();
    if (state.pendingScanRequestId === requestId) state.pendingScanRequestId = "";
    const extensionTiming = {
      detectJobMs: 0,
      messageRoundTripMs: 0,
      renderResultMs: 0,
      perceivedTotalMs: 0
    };
    if (!state.currentJob) {
      withContentTiming(extensionTiming, "detectJobMs", () => detectJob());
      if (!state.currentJob) {
        const rejection = state.extractionRejection || null;
        state.error = rejection?.message || NON_JOB_PAGE_MESSAGE;
        state.errorCode = rejection?.code || "NO_JOB_DETECTED";
        state.errorDetails = {
          code: rejection?.code || "NO_JOB_DETECTED",
          helpText: rejection?.helpText || rejection?.message || NON_JOB_PAGE_MESSAGE
        };
        state.overlayState = "error";
        state.panelOpen = true;
        extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
        state.lastTiming = buildScanTimingPayload(null, {
          requestId,
          scanType: normalizedScanType,
          extensionTiming,
          job: state.currentJob,
          profile: state.profile
        });
        withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "no_job_error", preserveScroll: false }));
        extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
        state.lastTiming = buildScanTimingPayload(state.lastTiming, {
          requestId,
          scanType: normalizedScanType,
          extensionTiming,
          job: state.currentJob,
          profile: state.profile
        });
        trackRoleSiftEvent("scan_failed", {
          scanType: normalizedScanType,
          code: state.errorCode,
          stage: "extraction"
        });
        debugScanTiming(state.lastTiming);
        return;
      }
    }

    state.scanType = normalizedScanType;
    if (!state.validation.decisionBefore) {
      state.validation.pendingScanType = normalizedScanType;
      state.validation.feedbackStatus = "Choose your before-scan decision to start.";
      state.panelOpen = true;
      state.overlayState = "job_detected";
      render({ reason: "before_decision_required", preserveScroll: true });
      return;
    }

    state.validation = {
      ...state.validation,
      decisionAfter: "",
      usefulnessScore: 0,
      resultUsefulSimple: "",
      pendingScanType: "",
      feedbackStatus: "",
      feedbackError: "",
      feedbackSubmitting: false,
      feedbackSubmitted: false
    };
    state.overlayState = "scanning";
    state.error = "";
    state.errorCode = "";
    state.errorDetails = null;
    state.activeScanRequestId = requestId;
    state.activeScanContext = window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: "content_overlay",
      requestId,
      job: state.currentJob || {}
    });
    state.scanStatusMessage = "";
    state.panelOpen = true;
    render({ reason: "scan_start_requested", preserveScroll: false });
    await waitForOverlayPaint();
    if (isContentScriptInactive() || state.activeScanRequestId !== requestId) return;

    let preparedJob;
    try {
      preparedJob = await prepareCurrentJobForScan(extensionTiming);
    } catch {
      if (isContentScriptInactive() || state.activeScanRequestId !== requestId) return;
      state.error = jobTextReadFailureMessage();
      state.errorCode = "JOB_EXTRACTION_FAILED";
      state.errorDetails = {
        code: "JOB_EXTRACTION_FAILED",
        helpText: NO_USABLE_JOB_TEXT_HELP_TEXT
      };
      state.overlayState = "error";
      state.panelOpen = true;
      extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
      state.lastTiming = buildScanTimingPayload(null, {
        requestId,
        scanType: normalizedScanType,
        extensionTiming,
        job: state.currentJob,
        profile: state.profile
      });
      clearActiveScanRequest(requestId);
      trackRoleSiftEvent("scan_failed", {
        scanType: normalizedScanType,
        code: "JOB_EXTRACTION_FAILED",
        stage: "extraction"
      });
      withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "job_text_extraction_failed", preserveScroll: false }));
      return;
    }
    if (!preparedJob.ok) {
      state.error = preparedJob.error || jobTextReadFailureMessage();
      state.errorCode = preparedJob.code || "NO_JOB_TEXT";
      state.errorDetails = {
        code: state.errorCode,
        jobChars: preparedJob.length,
        helpText: preparedJob.code === "ACTIVE_JOB_CHANGED"
          ? "Keep the intended job selected, then start the scan again."
          : NO_USABLE_JOB_TEXT_HELP_TEXT
      };
      state.overlayState = "error";
      state.panelOpen = true;
      extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
      state.lastTiming = buildScanTimingPayload(null, {
        requestId,
        scanType: normalizedScanType,
        extensionTiming,
        job: state.currentJob,
        profile: state.profile
      });
      clearActiveScanRequest(requestId);
      trackRoleSiftEvent("scan_failed", {
        scanType: normalizedScanType,
        code: state.errorCode,
        stage: "validation",
        jobChars: preparedJob.length
      });
      withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "job_text_too_short", preserveScroll: false }));
      debugOverlay("job_text_too_short", {
        reason: "scan_preflight",
        hasResult: false
      });
      return;
    }

    const scanJob = preparedJob.job;
    const scanContext = window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: "content_overlay",
      requestId,
      job: scanJob
    });
    state.activeScanContext = scanContext;
    const livePreSubmitContext = window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: "content_overlay",
      requestId,
      job: state.currentJob || {}
    });
    if (!window.RoleSiftScanContext.matches(scanContext, livePreSubmitContext)) {
      discardStaleScanResponse(requestId);
      return;
    }

    state.scanStatusMessage = scanJob?.scanTextWasTruncated || scanJob?.scanTextMeta?.wasTruncated
      ? LONG_JOB_SCAN_NOTICE_TEXT
      : "";
    render({ reason: "scan_started", preserveScroll: true });
    trackRoleSiftEvent("scan_started", {
      scanType: normalizedScanType,
      decisionBefore: state.validation.decisionBefore
    });

    const longScanNoticeTimer = state.scanStatusMessage ? null : startLongScanNoticeTimer(requestId);
    let response;
    try {
      response = await withScanTimeout(
        withAsyncContentTiming(extensionTiming, "messageRoundTripMs", () => sendMessage({
          type: "SCAN_JOB",
          requestId,
          scanContext,
          job: scanJob,
          scanType: normalizedScanType
        })),
        EXTENSION_SCAN_TIMEOUT_MS
      );
    } catch (error) {
      clearTrackedTimeout(longScanNoticeTimer);
      if (isContentScriptInactive() || state.activeScanRequestId !== requestId) return;
      if (error?.code === "SCAN_TIMEOUT") {
        state.overlayState = "error";
        state.errorCode = "SCAN_STATUS_PENDING";
        state.errorDetails = {
          code: "SCAN_STATUS_PENDING",
          errorCategory: "timeout",
          helpText: SCAN_TIMEOUT_HELP_TEXT,
          settlementState: "pending",
          reconciliationRequired: true,
          requestId
        };
        state.error = SCAN_TIMEOUT_TITLE;
        state.pendingScanRequestId = requestId;
        await sendMessage({
          type: "REMEMBER_PENDING_SCAN",
          pending: { requestId, scanType: normalizedScanType, mode: "current_job", sourceRoute: "content_overlay", job: scanJob, scanContext }
        }).catch(() => null);
        trackRoleSiftEvent("scan_failed", {
          scanType: normalizedScanType,
          code: "SCAN_STATUS_PENDING"
        });
        extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
        state.lastTiming = buildScanTimingPayload(null, {
          requestId,
          scanType: normalizedScanType,
          extensionTiming,
          job: state.currentJob,
          profile: state.profile,
          cacheHit: false,
          cacheStored: null
        });
        clearActiveScanRequest(requestId);
        withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "scan_timeout", preserveScroll: false }));
        debugScanTiming(state.lastTiming);
        return;
      }
      clearActiveScanRequest(requestId);
      throw error;
    }
    clearTrackedTimeout(longScanNoticeTimer);
    if (isContentScriptInactive()) return;
    if (state.activeScanRequestId !== requestId) return;

    const settlement = window.RoleSiftScanLifecycle.settlementStatus(response);
    const responsePendingSettlement = settlement.pending;
    if (!response?.ok && responsePendingSettlement) {
      state.overlayState = "error";
      state.errorCode = "SCAN_STATUS_PENDING";
      state.errorDetails = response || null;
      state.error = scanErrorMessage(response);
      state.pendingScanRequestId = response?.requestId || requestId;
      if (response?.credits) state.credits = response.credits;
      clearActiveScanRequest(requestId);
      withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "scan_pending", preserveScroll: false }));
      return;
    }
    if (!response?.ok && response?.pendingReconciliation && settlement.terminal) {
      state.overlayState = "error";
      state.errorCode = response?.code || "SCAN_FAILED";
      state.errorDetails = response || null;
      state.error = scanErrorMessage(response);
      state.pendingScanRequestId = "";
      if (response?.credits) state.credits = response.credits;
      clearActiveScanRequest(requestId);
      withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "scan_reconciled_terminal", preserveScroll: false }));
      return;
    }

    const liveRenderJob = detectJob({ preserveResultJob: false }) || state.currentJob || {};
    const liveRenderContext = window.RoleSiftScanContext.create({
      url: window.location.href,
      sourceRoute: "content_overlay",
      requestId,
      job: liveRenderJob
    });
    if (!window.RoleSiftScanContext.resultPageMatches(scanContext, liveRenderContext) ||
        !window.RoleSiftScanContext.matches(scanContext, response?.scanContext || {})) {
      discardStaleScanResponse(requestId, response?.savedResultHandoff || null);
      return;
    }

    if (!response?.ok) {
      state.overlayState = "error";
      const pendingSettlement = settlement.pending;
      state.errorCode = pendingSettlement ? "SCAN_STATUS_PENDING" : response?.code || "";
      state.errorDetails = response || null;
      state.error = scanErrorMessage(response);
      if (pendingSettlement) {
        state.pendingScanRequestId = response?.requestId || requestId;
      }
      if (response?.credits) state.credits = response.credits;
      trackRoleSiftEvent("scan_failed", {
        scanType: normalizedScanType,
        code: response?.code || "SCAN_FAILED"
      });
      extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
      state.lastTiming = buildScanTimingPayload(response?.timing || response?.debugTiming || null, {
        requestId,
        scanType: normalizedScanType,
        extensionTiming,
        job: state.currentJob,
        profile: state.profile,
        cacheHit: response?.cached || response?.isRescan,
        cacheStored: response?.cacheStored
      });
      withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "scan_failed", preserveScroll: false }));
      extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
      state.lastTiming = buildScanTimingPayload(state.lastTiming, {
        requestId,
        scanType: normalizedScanType,
        extensionTiming,
        job: state.currentJob,
        profile: state.profile,
        cacheHit: response?.cached || response?.isRescan,
        cacheStored: response?.cacheStored
      });
      debugScanTiming(state.lastTiming);
      clearActiveScanRequest(requestId);
      return;
    }

    state.result = Shared.enrichDecisionAnalysis({ ...(response.result || {}), scanType: normalizedScanType }, scanJob, state.profile);
    state.resultJobHash = Shared.computeJobHash(scanJob);
    state.resultScanContext = scanContext;
    state.resultScanType = normalizedScanType;
    state.credits = response.credits || state.credits;
    state.lastCost = response.cost;
    state.lastElapsedMs = response.elapsedMs;
    extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
    state.lastTiming = buildScanTimingPayload(response.timing || response.result?.roleSiftMeta?.debugTiming || null, {
      requestId,
      scanType: normalizedScanType,
      extensionTiming,
      job: state.currentJob,
      profile: state.profile,
      cacheHit: response.cached || response.isRescan,
      cacheStored: response.cacheStored
    });
    if (state.result?.roleSiftMeta && typeof state.result.roleSiftMeta === "object") {
      state.result.roleSiftMeta.debugTiming = state.lastTiming;
    }
    const responseMeta = response.result?.roleSiftMeta || response.result?.["role" + "CheckMeta"] || {};
    state.resultCached = Boolean(response.cached || response.isRescan || responseMeta.cached);
    state.cacheStored = response.cacheStored ?? responseMeta.cacheStored ?? null;
    state.serverUsage = response.serverUsage || response.result?.serverUsage || null;
    state.accountStatus = response.accountStatus?.ok ? response.accountStatus : state.accountStatus;
    if (state.serverUsage) {
      state.backendAvailable = true;
      state.backendError = "";
      state.backendMessage = "";
      state.backendRefreshing = false;
    }
    state.isRescan = Boolean(response.isRescan);
    state.overlayState = "score_ready";
    state.activeTab = "decision";
    state.lockedTabNotice = "";
    const sectionPresence = scanSectionPresence(state.result);
    trackRoleSiftEvent("scan_completed", {
      scanType: normalizedScanType,
      scan_mode: normalizedScanType,
      verdict: decisionVerdict(state.result),
      verdict_label: decisionLabel(state.result),
      cached: state.resultCached,
      ...sectionPresence
    });
    trackRoleSiftEvent(`verdict_${decisionVerdict(state.result)}`, {
      scanType: normalizedScanType,
      verdict_label: decisionLabel(state.result),
      cached: state.resultCached
    });
    trackRoleSiftEvent("result_viewed", {
      scanType: normalizedScanType,
      scan_mode: normalizedScanType,
      verdict: decisionVerdict(state.result),
      verdict_label: decisionLabel(state.result),
      ...sectionPresence
    });
    withContentTiming(extensionTiming, "renderResultMs", () => render({ reason: "scan_completed", preserveScroll: false }));
    extensionTiming.perceivedTotalMs = elapsedSince(scanStartedAt);
    state.lastTiming = buildScanTimingPayload(state.lastTiming, {
      requestId,
      scanType: normalizedScanType,
      extensionTiming,
      job: state.currentJob,
      profile: state.profile,
      cacheHit: response.cached || response.isRescan,
      cacheStored: response.cacheStored
    });
    if (state.result?.roleSiftMeta && typeof state.result.roleSiftMeta === "object") {
      state.result.roleSiftMeta.debugTiming = state.lastTiming;
    }
    const savedScanResultId = responseMeta.scanResultId || responseMeta.scan_result_id || "";
    if (savedScanResultId) {
      sendMessage({ type: "ACK_SAVED_SCAN_HANDOFF", scanResultId: savedScanResultId }).catch(() => {});
    }
    debugScanTiming(state.lastTiming);
    clearActiveScanRequest(requestId);
  }

  function scanSectionPresence(result = {}) {
    return {
      has_screening_risks: Array.isArray(result.screeningRisks) && result.screeningRisks.length > 0,
      has_cv_emphasis: Array.isArray(result.cvEmphasis) && result.cvEmphasis.length > 0,
      has_application_strategy: Boolean(result.applicationStrategyPlan),
      has_plus_analysis: Boolean(result.plusAnalysis),
      has_pro_strategy: Boolean(result.proStrategy)
    };
  }

  function contentSafeProfileState(profile = {}) {
    const safeProfile = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
    return {
      backendUrl: Shared.cleanText(safeProfile.backendUrl || Shared.DEFAULT_PROFILE.backendUrl || ""),
      backendUrlMode: Shared.cleanText(safeProfile.backendUrlMode || Shared.DEFAULT_PROFILE.backendUrlMode || "production")
    };
  }

  function showOverlayStatus(status) {
    detectJob();
    state.panelOpen = true;
    state.panelExpanded = Boolean(status.expand ?? true);
    state.overlayState = status.state || "error";
    state.errorCode = status.code || "";
    state.error = status.message || "RoleSift needs attention.";
    state.errorDetails = {
      ...(status.details || {}),
      helpText: status.helpText || "",
      setupUrl: status.setupUrl || "",
      upgradeUrl: status.upgradeUrl || ""
    };
    render({ reason: "overlay_status", preserveScroll: true });
  }

  function resetResult() {
    state.scanType = "quick";
    state.result = null;
    state.resultJobHash = "";
    state.resultScanContext = null;
    state.resultScanType = "";
    state.lastCost = null;
    state.lastElapsedMs = null;
    state.lastTiming = null;
    state.resultCached = false;
    state.cacheStored = null;
    state.error = "";
    state.errorCode = "";
    state.errorDetails = null;
    state.lockedTabNotice = "";
  }

  function createValidationState() {
    return {
      decisionBefore: "",
      decisionAfter: "",
      usefulnessScore: 0,
      resultUsefulSimple: "",
      pendingScanType: "",
      feedbackStatus: "",
      feedbackError: "",
      feedbackSubmitting: false,
      feedbackSubmitted: false
    };
  }

  function resetValidation() {
    state.validation = createValidationState();
  }

  function scanErrorMessage(response) {
    if (!response) return "Scan failed.";
    if (response.code === "SCAN_TIMEOUT" || response.code === "SCAN_STATUS_PENDING") return response.error || SCAN_TIMEOUT_TITLE;
    if (isPayloadTooLargeError(response)) return "This job posting could not be processed safely.";
    if (response.code === "NO_JOB_TEXT") return jobTextReadFailureMessage();
    if (response.code === "SCAN_LIMIT_REACHED") {
      if (response.error) return response.error;
      const allowed = response.creditsAllowed === null ? "unlimited" : response.creditsAllowed;
      if (response.currentPlan === "free") {
        return `Free allowance used (${response.creditsUsed ?? response.scansUsed}/${allowed} lifetime credits). Upgrade when your free scans are used.`;
      }
      return `Not enough credits on ${response.currentPlan || "free"} plan (${response.creditsUsed ?? response.scansUsed}/${allowed}). Upgrade to continue.`;
    }
    if (response.code === "RATE_LIMITED") {
      return response.error || "Too many scan attempts. Please wait before trying again.";
    }
    if (response.code === "RATE_LIMIT_UNAVAILABLE") {
      return response.error || "Scan protection is temporarily unavailable. Please try again shortly.";
    }
    if (response.code === "PROFILE_SETUP_REQUIRED") {
      return response.error || "Complete your RoleSift profile before scanning jobs.";
    }
    if (response.code === "EMAIL_CONFIRMATION_REQUIRED") {
      return response.error || "Please confirm your email before using free scans.";
    }
    if (response.code === "SCAN_TYPE_NOT_ALLOWED") {
      return response.error || "This scan type is not included in your current plan.";
    }
    if (
      response.code === "DEEP_SCAN_LIMIT_REACHED" ||
      response.code === "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED" ||
      response.code === "PRO_DEEP_LIMIT_REACHED" ||
      response.code === "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" ||
      response.code === "BETA_APPLICATION_STRATEGY_LIMIT_REACHED"
    ) {
      return response.error || "You've used your Application Strategy scans for this week.";
    }
    if (response.loggedOut) return "Log in to scan this job.";
    return response.error || "Scan failed.";
  }

  function isPayloadTooLargeError(source = {}) {
    const code = String(source.code || source.error || state.errorCode || "").toUpperCase();
    const category = String(
      source.errorCategory ||
      source.error_category ||
      source.category ||
      state.errorDetails?.errorCategory ||
      state.errorDetails?.error_category ||
      state.errorDetails?.category ||
      ""
    ).toLowerCase();
    return category === "payload_too_large" || code === "OPENAI_OUTPUT_TRUNCATED" || code === "PAYLOAD_TOO_LARGE";
  }

  function jobTextReadFailureMessage() {
    return NO_USABLE_JOB_TEXT_TITLE;
  }

  function render(options = {}) {
    if (isContentScriptInactive()) return;
    const snapshot = capturePanelUiState(options);
    const stableRender = app.hasChildNodes() && options.animate !== true;
    app.classList.toggle("rc-stable-render", stableRender);
    app.dataset.renderReason = options.reason || "render";
    app.innerHTML = `
      ${state.panelOpen ? renderPanel() : ""}
    `;
    restorePanelUiState(snapshot);
    debugOverlay("render", {
      reason: options.reason || "render",
      overlayState: state.overlayState,
      activeTab: state.activeTab,
      hasResult: Boolean(state.result)
    });
  }

  function renderKeepingPanelPosition(reason = "stable_update") {
    render({ reason, preserveScroll: true });
  }

  function capturePanelUiState(options = {}) {
    const shouldPreserveScroll = Boolean(options.preserveScroll);
    const panelBody = shouldPreserveScroll ? app.querySelector(".rc-panel-body") : null;
    const activeElement = shadow.activeElement;
    return {
      scrollTop: panelBody ? panelBody.scrollTop : null,
      hadFocusInPanel: Boolean(activeElement && app.contains(activeElement)),
      focusedAction: activeElement?.dataset?.action || "",
      focusedTab: activeElement?.dataset?.tab || "",
      focusedScanType: activeElement?.dataset?.scanType || "",
      focusedValidationBefore: activeElement?.dataset?.validationBefore || ""
    };
  }

  function restorePanelUiState(snapshot = {}) {
    if (isContentScriptInactive()) return;
    if (snapshot.scrollTop !== null && snapshot.scrollTop !== undefined) {
      const nextPanelBody = app.querySelector(".rc-panel-body");
      if (nextPanelBody) {
        nextPanelBody.scrollTop = Math.min(snapshot.scrollTop, Math.max(0, nextPanelBody.scrollHeight - nextPanelBody.clientHeight));
      }
    }

    const focusSelector = focusRestoreSelector(snapshot);
    const nextFocusTarget = (focusSelector ? app.querySelector(focusSelector) : null) ||
      (snapshot.hadFocusInPanel ? app.querySelector("[data-focus-fallback]") : null);
    if (nextFocusTarget) {
      safeRequestAnimationFrame(() => {
        if (!isContentScriptInactive()) nextFocusTarget.focus({ preventScroll: true });
      });
    }
  }

  function focusRestoreSelector(snapshot = {}) {
    if (snapshot.focusedTab) return `[data-tab="${cssEscape(snapshot.focusedTab)}"]`;
    if (snapshot.focusedScanType) return `[data-scan-type="${cssEscape(snapshot.focusedScanType)}"]`;
    if (snapshot.focusedValidationBefore) return `[data-validation-before="${cssEscape(snapshot.focusedValidationBefore)}"]`;
    if (snapshot.focusedAction) return `[data-action="${cssEscape(snapshot.focusedAction)}"]`;
    return "";
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function renderPanel() {
    const sizeLabel = state.panelExpanded ? "Compact" : "Expand";
    const sizeActionLabel = state.panelExpanded ? "Collapse report" : "Expand report";
    const positionStyle = panelPositionStyle();
    const planLabel = scanPlanLabel();
    const creditLabel = scanCreditLabel();
    const wordmarkUrl = escapeHtml(extensionAssetUrl("src/assets/brand/rolesift-logo.png"));
    return `
      <aside class="rc-panel ${state.panelExpanded ? "rc-panel-expanded" : "rc-panel-compact"}" ${positionStyle ? `style="${positionStyle}"` : ""} aria-label="RoleSift review panel" aria-busy="${state.overlayState === "scanning" ? "true" : "false"}">
        <header class="rc-panel-head">
          <div class="rc-brand">
            <div>
              <img class="rc-wordmark" src="${wordmarkUrl}" alt="RoleSift">
              <div class="rc-subtitle">${state.currentJob ? escapeHtml(shortJobLine(state.currentJob)) : "Graduate job-fit scanner"}</div>
            </div>
          </div>
          <div class="rc-head-status" aria-label="Current plan ${escapeHtml(planLabel)}, ${escapeHtml(creditLabel)}" title="${escapeHtml(scanAllowanceLabel())}">
            <span>${escapeHtml(planLabel)}</span>
            <small>${escapeHtml(creditLabel)}</small>
          </div>
          <div class="rc-head-actions">
            <button class="rc-size-btn" data-action="toggle-panel-size" aria-label="${sizeActionLabel}" title="${sizeActionLabel}">${sizeLabel}</button>
            <button class="rc-icon-btn" data-action="close-panel" aria-label="Close">x</button>
          </div>
        </header>
        <div class="rc-panel-body">
          ${renderPanelBody()}
        </div>
      </aside>
    `;
  }

  function scanAllowanceLabel() {
    if (state.previewMode) return "Preview mode";
    if (state.profile.backendUrl) {
      if (state.serverUsage) {
        return `${formatPlanName(state.serverUsage.currentPlan)} · ${scanUsageLabel(state.serverUsage)}`;
      }
      if (isAccountStatusChecking()) return "Checking account status";
      if (state.backendMessage) return state.backendMessage;
      return "Server credits";
    }
    return `${state.credits.remaining} / ${Shared.PLAN_LIMITS[state.credits.plan] || state.credits.remaining}`;
  }

  function scanPlanLabel() {
    if (state.previewMode) return "Preview";
    if (state.profile.backendUrl && state.serverUsage) return formatPlanName(state.serverUsage.currentPlan);
    if (state.profile.backendUrl) return "Account";
    return formatPlanName(state.credits.plan);
  }

  function scanCreditLabel() {
    if (state.previewMode) return "No credits used";
    if (state.profile.backendUrl && state.serverUsage) return scanUsageLabel(state.serverUsage);
    if (state.profile.backendUrl && isAccountStatusChecking()) return "Checking credits";
    if (state.profile.backendUrl) return "Credits unavailable";
    const allowance = Shared.PLAN_LIMITS[state.credits.plan] || state.credits.remaining;
    return `${state.credits.remaining} / ${allowance} local credits`;
  }

  function isAccountStatusChecking() {
    return state.backendRefreshing || state.backendError === "ACCOUNT_STATUS_REFRESHING";
  }

  function scanUsageLabel(usage) {
    if (usage?.scanQuota) return `${usage.scanQuota.remaining} / 200 scans this billing period`;
    if (normalizePlanKey(usage?.currentPlan || usage?.planKey) === "beta") {
      const remaining = creditsRemaining(usage);
      return `${remaining} invite-access credits remaining`;
    }
    if (usage.currentPlan === "free") {
      const remaining = creditsRemaining(usage);
      if (remaining === 0) return "No free scans remaining";
      const quickScans = Math.floor(remaining / 2);
      return `${quickScans} free Quick ${quickScans === 1 ? "scan" : "scans"}`;
    }
    if (usage.creditsAllowed === null || usage.scansAllowed === null) return "Unlimited credits";
    const remaining = creditsRemaining(usage);
    return `${remaining} credits this week`;
  }

  function creditsRemaining(usage) {
    if (usage?.scanQuota) return usage.scanQuota.remaining;
    if (!usage || usage.creditsAllowed === null || usage.scansAllowed === null) return null;
    if (Number.isFinite(usage.creditsRemaining)) return Math.max(0, usage.creditsRemaining);
    if (Number.isFinite(usage.creditsAllowed) && Number.isFinite(usage.creditsUsed)) {
      return Math.max(0, Number(usage.creditsAllowed || 0) - Number(usage.creditsUsed || 0));
    }
    if (Number.isFinite(usage.scansRemaining)) return Math.max(0, usage.scansRemaining);
    return Math.max(0, Number(usage.scansAllowed || 0) - Number(usage.scansUsed || 0));
  }

  function creditsRemainingForScan(scanType, usage) {
    return creditsRemaining(usage);
  }

  function scanCostsFromUsage(usage) {
    if (usage?.scanQuota) return { quick: 1, full: 1, full_cv: 1, deep: 1 };
    const costs = usage?.scanCreditCosts || usage?.scan_costs || {};
    const fullCost = Number(costs.full_cv ?? costs.full ?? Shared.SCAN_COSTS.full);
    return {
      quick: numericScanCost(costs.quick, Shared.SCAN_COSTS.quick),
      full: numericScanCost(fullCost, Shared.SCAN_COSTS.full),
      full_cv: numericScanCost(fullCost, Shared.SCAN_COSTS.full_cv || Shared.SCAN_COSTS.full),
      deep: numericScanCost(costs.deep, Shared.SCAN_COSTS.deep)
    };
  }

  function numericScanCost(value, fallback) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, numeric) : Math.max(0, Number(fallback || 0));
  }

  function scanCreditCost(scanType, usage = state.serverUsage) {
    const normalizedScanType = normalizeScanType(scanType);
    const costs = scanCostsFromUsage(usage);
    return costs[normalizedScanType] ?? costs.full;
  }

  function privateBetaLimitMessage(scanType, usage) {
    const plan = normalizePlanKey(usage?.currentPlan || usage?.planKey);
    if (plan !== "beta") return "";
    if (normalizeScanType(scanType) === "full") return "You do not have enough invite-access credits for another Profile Match.";
    if (normalizeScanType(scanType) === "deep") return "You do not have enough invite-access credits for Application Strategy.";
    return "You do not have enough invite-access credits for this scan. Please submit feedback or contact RoleSift support for more access.";
  }

  function scanAccessBlock(scanType, usage, explicitCost) {
    if (!usage) {
      if (isAccountStatusChecking()) {
        return {
          code: "ACCOUNT_STATUS_REFRESHING",
          message: "Checking account status.",
          helpText: "Credits will appear as soon as RoleSift finishes syncing your account.",
          showPricing: false
        };
      }
      if (state.backendError === "AUTHENTICATION_REQUIRED") {
        return {
          code: "AUTHENTICATION_REQUIRED",
          message: "Log in to RoleSift to scan.",
          helpText: "Open the extension popup and sign in again.",
          showPricing: false
        };
      }
      return {
        code: "ACCOUNT_STATUS_UNAVAILABLE",
        message: state.backendMessage || "Account status unavailable.",
        helpText: "Open Extension Settings to confirm the backend connection.",
        showPricing: false
      };
    }

    const normalizedScanType = normalizeScanType(scanType);
    const plan = normalizePlanKey(usage.currentPlan || usage.planKey || "free");
    if (accountRequiresSetup(usage)) {
      return {
        code: "PROFILE_SETUP_REQUIRED",
        message: "Complete your profile to start scanning.",
        helpText: "RoleSift needs your preferences before it can judge whether a job is worth your time.",
        showPricing: false,
        showSetup: true,
        setupUrl: usage.setupUrl || usage.setup_url || "/site/setup.html"
      };
    }
    if (usage.requiresConfirmedEmail && usage.emailConfirmed === false) {
      return {
        code: "EMAIL_CONFIRMATION_REQUIRED",
        message: "Please confirm your email before using free scans.",
        helpText: "Open your confirmation email, then return to RoleSift.",
        showPricing: false
      };
    }

    if (usage.privateBetaBlocked || usage.private_beta_blocked) {
      return {
        code: usage.privateBetaStatus === "expired" || usage.private_beta_status === "expired" ? "INVITE_ACCESS_EXPIRED" : "INVITE_ACCESS_REQUIRED",
        message: usage.privateBetaMessage || usage.private_beta_message || "Access is currently invite-only. Use the account that was invited or request a fresh access code.",
        helpText: "Use the invited email or request access.",
        showPricing: false
      };
    }

    if (!serverAllowsScanType(normalizedScanType, usage)) {
      return {
        code: "SCAN_TYPE_NOT_ALLOWED",
        message: disallowedScanMessage(plan, normalizedScanType, usage),
        helpText: "Choose an included scan type or upgrade your plan.",
        showPricing: true
      };
    }

    if (normalizedScanType === "deep" && ["plus", "beta_pro"].includes(plan)) {
      const allowed = usage.deepScansAllowed;
      const used = Number(usage.deepScansUsed || 0);
      if (allowed !== null && allowed !== undefined && used >= Number(allowed)) {
        const isEarlyAccess = plan === "beta_pro";
        return {
          code: isEarlyAccess ? "EARLY_ACCESS_APPLICATION_STRATEGY_LIMIT_REACHED" : "PLUS_APPLICATION_STRATEGY_LIMIT_REACHED",
          message: isEarlyAccess
            ? "Your Early Access Pro plan includes 2 Application Strategy scans per week."
            : "You've used your Plus Application Strategy scans for this week. Upgrade to Pro for more Application Strategy scans.",
          helpText: "Quick Check and Profile Match remain available if you have credits.",
          showPricing: true
        };
      }
    }

    const remaining = creditsRemainingForScan(normalizedScanType, usage);
    const cost = explicitCost === undefined || explicitCost === null
      ? scanCreditCost(normalizedScanType, usage)
      : Number(explicitCost || 0);
    if (usage?.scanQuota && remaining < cost) return { code: "MONTHLY_SCAN_LIMIT_REACHED", message: "All 200 scans are used or in progress for this billing period.", helpText: "Your allowance renews with your subscription. No overage charges apply.", showPricing: false };
    if (remaining !== null && remaining < cost) {
      return {
        code: "SCAN_LIMIT_REACHED",
        message: privateBetaLimitMessage(normalizedScanType, usage) || (remaining === 0 ? "No credits remaining." : "Not enough credits for this scan."),
        helpText: "View plans to continue with this scan type.",
        showPricing: true
      };
    }

    return null;
  }

  function serverAllowsScanType(scanType, usage) {
    const allowed = usage.allowedScanTypes || [];
    if (!allowed.length) return true;
    const publicType = normalizeScanType(scanType) === "full" ? "full_cv" : normalizeScanType(scanType);
    return allowed.includes(publicType);
  }

  function accountRequiresSetup(usage) {
    return Boolean(usage && (
      usage.setupRequired ||
      usage.setup_required ||
      usage.profileComplete === false ||
      usage.profile_complete === false
    ));
  }

  function disallowedScanMessage(plan, scanType, usage = null) {
    if (plan === "beta" && scanType !== "quick") return "This invite-access account is not approved for this scan level.";
    if (plan === "free" && usage?.betaExpired && scanType !== "quick") return "Your Early Access Pro period has ended. Profile Match and Application Strategy require a paid plan.";
    if (plan === "starter" && scanType === "deep") return "Application Strategy scans are not included in Starter.";
    if (plan === "free" && scanType !== "quick") return "Free users can only use Quick Check.";
    if (scanType === "deep") return "This scan type requires Pro or an eligible existing subscription.";
    return "This scan type is not included in your current plan.";
  }

  function normalizePlanKey(plan) {
    const cleanPlan = String(plan || "free").trim().toLowerCase();
    if (cleanPlan === "beta") return "beta";
    if (Shared.normalizePlanKey) return Shared.normalizePlanKey(cleanPlan);
    if (cleanPlan === "sprint") return "pro";
    return ["free", "starter", "plus", "beta_pro", "pro"].includes(cleanPlan) ? cleanPlan : "free";
  }

  function formatPlanName(plan) {
    const cleanPlan = normalizePlanKey(plan);
    if (cleanPlan === "beta") return "Invite Access";
    return Shared.planDisplayName ? Shared.planDisplayName(cleanPlan) : {
      free: "Free",
      starter: "Starter",
      plus: "Plus",
      beta_pro: "Early Access Pro",
      pro: "Pro"
    }[cleanPlan] || "Free";
  }

  function renderPanelBody() {
    if (state.overlayState === "scanning") {
      return `
        <div class="rc-empty rc-loading-state" role="status" aria-live="polite" aria-atomic="true" tabindex="-1" data-focus-fallback>
          <span class="rc-spinner" aria-hidden="true"></span>
          <h2>${escapeHtml(SCAN_LOADING_TITLE)}</h2>
          <p>${escapeHtml(SCAN_LOADING_SUBTITLE)}</p>
          <div class="rc-loading-steps" aria-label="Scan progress">
            ${SCAN_LOADING_STEPS.map((step) => `<span>${escapeHtml(step)}</span>`).join("")}
          </div>
          ${state.scanStatusMessage ? `<p class="rc-loading-note">${escapeHtml(state.scanStatusMessage)}</p>` : ""}
        </div>
      `;
    }

    if (state.overlayState === "error") {
      const title = errorTitleText();
      const help = errorBodyText(title);
      return `
        <div class="rc-alert" role="alert" aria-live="assertive" aria-atomic="true" tabindex="-1" data-focus-fallback>
          <strong>${escapeHtml(title)}</strong>
          ${help ? `<p>${escapeHtml(help)}</p>` : ""}
          ${renderErrorAction()}
        </div>
        ${renderScanControls()}
      `;
    }

    if (!state.result) {
      return `
        <div class="rc-empty">
          <div class="rc-outline-shield" aria-hidden="true">R</div>
          <h2>Open a job listing to scan</h2>
          <p>RoleSift works best on graduate schemes, internships, and entry-level roles. First, tell us what you would do before seeing the result.</p>
        </div>
        ${renderScanControls()}
      `;
    }

    return `
      <p class="rc-sr-only" role="status" aria-live="polite" aria-atomic="true">Scan complete. ${escapeHtml(decisionLabel(state.result))} result ready.</p>
      <div class="rc-result-state" tabindex="-1" data-focus-fallback>
        ${renderVerdict()}
        ${renderResultNotice()}
        ${isQuickScanResult() ? renderTabContent() : renderTabs()}
        ${isQuickScanResult() ? renderTabs() : renderTabContent()}
        ${isQuickScanResult() ? renderLockedPreviewCards() : ""}
        ${renderResultUpsell()}
        ${renderValidationFeedback()}
        <p class="rc-meta">${escapeHtml(resultMetaText())}</p>
      </div>
    `;
  }

  function isQuickScanResult() {
    return normalizeScanType(state.resultScanType || state.scanType) === "quick";
  }

  function isProfileAwareScanResult() {
    const scanType = normalizeScanType(state.resultScanType || state.scanType);
    return scanType === "full" || scanType === "deep";
  }

  function isDeepScanResult() {
    return normalizeScanType(state.resultScanType || state.scanType) === "deep";
  }

  function resultTabs() {
    const quickLockedTabs = [
      resultTab("decision", "Summary"),
      resultTab("profile", "Profile Match", {
        locked: true,
        requiredScanType: "full",
        lockedLabel: "Available in Profile Match",
        lockedDescription: "Profile Match unlocks recruiter red flags, rejection risk, role-style fit, and what to emphasise before applying."
      }),
      resultTab("scores", "Breakdown", {
        locked: true,
        requiredScanType: "full",
        lockedLabel: "Available in Profile Match",
        lockedDescription: "Profile Match gives a profile-aware breakdown instead of the quick triage summary."
      }),
      resultTab("questions", "Questions", {
        locked: true,
        requiredScanType: "full",
        lockedLabel: "Available in Profile Match",
        lockedDescription: "Profile Match suggests what to check with the employer before spending time tailoring."
      }),
      resultTab("strategy", "Application Strategy", {
        locked: true,
        requiredScanType: "deep",
        lockedLabel: "Available in Application Strategy",
        lockedDescription: "Application Strategy unlocks hidden role reality, recruiter priorities, and a tailoring heatmap."
      })
    ];
    if (isDeepScanResult()) {
      return [
        resultTab("decision", "Summary"),
        resultTab("strategy", "Application Strategy"),
        resultTab("scores", "Breakdown"),
        resultTab("questions", "Questions")
      ];
    }
    if (isProfileAwareScanResult()) {
      return [
        resultTab("decision", "Summary"),
        resultTab("profile", "Profile Match"),
        resultTab("scores", "Breakdown"),
        resultTab("questions", "Questions")
      ];
    }
    return quickLockedTabs;
  }

  function resultTab(id, label, options = {}) {
    return {
      id,
      label,
      locked: Boolean(options.locked),
      requiredScanType: normalizeScanType(options.requiredScanType || "full"),
      lockedLabel: options.lockedLabel || "Unlock with a deeper scan",
      lockedDescription: options.lockedDescription || "Upgrade scan depth to view this insight."
    };
  }

  function activeResultTab() {
    const tabs = resultTabs();
    const activeTab = tabs.find((tab) => tab.id === state.activeTab && !tab.locked);
    return activeTab ? activeTab.id : tabs.find((tab) => !tab.locked)?.id || "decision";
  }

  function lockedTabById(tabId = "") {
    return resultTabs().find((tab) => tab.locked && tab.id === tabId) || null;
  }

  function showLockedTabNotice(tabId = "") {
    const tab = lockedTabById(tabId);
    if (!tab) return;
    state.lockedTabNotice = tab.id;
    trackRoleSiftEvent("locked_result_tab_clicked", {
      tab: tab.id,
      requiredScanType: tab.requiredScanType,
      currentScanType: normalizeScanType(state.resultScanType || state.scanType)
    });
    renderKeepingPanelPosition("locked_result_tab_clicked");
  }

  function errorHelpText() {
    if (state.errorCode === "SCAN_TIMEOUT" || state.errorCode === "SCAN_STATUS_PENDING") return SCAN_TIMEOUT_HELP_TEXT;
    if (isPayloadTooLargeError()) return "Try Quick Check, select the job description text, or paste the main job description.";
    if (state.errorDetails?.helpText) return state.errorDetails.helpText;
    if (state.errorCode === "SCAN_LIMIT_REACHED") return "Your server-side credit allowance cannot cover this scan. Local settings cannot override this.";
    if (state.errorCode === "RATE_LIMITED") return "This anti-abuse limit also applies to Pro users. Wait a moment, then try again.";
    if (state.errorCode === "PROFILE_SETUP_REQUIRED") return "RoleSift needs your preferences before it can judge whether a job is worth your time.";
    if (state.errorCode === "PROFILE_REQUIRED") return "Complete your RoleSift profile before using Profile Match or Application Strategy scans.";
    if (state.errorCode === "NO_JOB_DETECTED") return "Try selecting the job description text on the page, then scan again. RoleSift works best on graduate schemes, internships, and entry-level listings.";
    if (state.errorCode === "OPENAI_INVALID_JSON") return "The AI response could not be turned into a clean RoleSift result. No successful scan should be saved; try again, or choose a shorter selected-text scan.";
    if (state.errorCode === "OPENAI_OUTPUT_TRUNCATED") return "The scan result was cut off before it became valid JSON. Try a shorter job description/profile context or use Profile Match instead of Application Strategy.";
    if (String(state.errorCode || "").startsWith("OPENAI_")) return "This is an AI backend issue rather than a login or profile setting problem. Try again shortly.";
    if (state.errorDetails?.loggedOut) return "Open settings or the web app login page, then scan again.";
    return "Try selected-text scan or open the options page to check your backend login and profile settings.";
  }

  function errorTitleText() {
    if (state.errorCode === "SCAN_TIMEOUT" || state.errorCode === "SCAN_STATUS_PENDING") return SCAN_TIMEOUT_TITLE;
    if (isPayloadTooLargeError()) return "This job posting could not be processed safely.";
    return state.error || "Something went wrong.";
  }

  function errorBodyText(title = "") {
    const help = errorHelpText();
    if (sameMessage(title, help)) {
      if (state.errorCode === "SCAN_TIMEOUT" || state.errorCode === "SCAN_STATUS_PENDING") return SCAN_TIMEOUT_HELP_TEXT;
      if (isPayloadTooLargeError()) return "Try Quick Check, select the job description text, or paste the main job description.";
      return "";
    }
    return help;
  }

  function sameMessage(first = "", second = "") {
    const normalize = (value) => String(value || "")
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    return Boolean(normalize(first)) && normalize(first) === normalize(second);
  }

  function renderErrorAction() {
    if (state.errorCode === "SCAN_STATUS_PENDING" && state.pendingScanRequestId) {
      return `<button class="rc-secondary-action" data-action="retry-pending-scan">Check scan status</button>`;
    }
    if (state.errorCode === "SAVED_RESULT_HANDOFF" && state.errorDetails?.scanResultId) {
      return `<button class="rc-secondary-action" data-action="open-saved-result" data-scan-result-id="${escapeHtml(state.errorDetails.scanResultId)}">View saved result</button>`;
    }
    if (state.errorCode === "PROFILE_SETUP_REQUIRED") {
      const setupUrl = state.errorDetails?.setupUrl || "/site/setup.html";
      return `<button class="rc-secondary-action" data-action="open-profile-setup" data-setup-url="${escapeHtml(setupUrl)}">Finish setup</button>`;
    }
    if (state.errorDetails?.settlementState === "refunded") {
      return `<button class="rc-secondary-action" data-action="retry-refunded-scan">Try scan again</button>`;
    }
    if (state.errorCode !== "SCAN_LIMIT_REACHED" && !state.errorDetails?.upgradeUrl) return "";
    const upgradeUrl = state.errorDetails?.upgradeUrl || "/site/pricing.html";
    return `<button class="rc-secondary-action" data-action="open-upgrade" data-upgrade-url="${escapeHtml(upgradeUrl)}">View plans</button>`;
  }

  function resultMetaText() {
    const elapsed = state.lastElapsedMs ? ` · ${(state.lastElapsedMs / 1000).toFixed(1)}s` : "";
    if (state.resultCached) return `Loaded previous scan — ${state.serverUsage?.scanQuota ? "0 scans used" : "no credits charged"}${elapsed}`;
    if (state.serverUsage?.scanQuota) return `${scanDisplayLabel(state.scanType)} · 1 scan used${elapsed}`;
    if (state.previewMode) return `${scanDisplayLabel(state.scanType)} preview scan · no credits used${elapsed}`;
    if (state.serverUsage) {
      const charged = Number.isFinite(state.lastCost) ? `${state.lastCost} credits used · ` : "";
      return `${scanDisplayLabel(state.scanType)} scan · ${charged}${formatPlanName(state.serverUsage.currentPlan)} plan · ${scanUsageLabel(state.serverUsage)}${elapsed}`;
    }
    return `${scanDisplayLabel(state.scanType)} scan · ${state.lastCost || scanCreditCost(state.scanType)} credits used${elapsed}`;
  }

  function renderResultNotice() {
    const notices = [];
    if (state.resultCached) {
      notices.push(`<div class="rc-cache-note">Loaded previous scan — ${state.serverUsage?.scanQuota ? "0 scans used" : "no credits charged"}.</div>`);
    }
    if (state.currentJob?.scanTextWasTruncated || state.currentJob?.scanTextMeta?.wasTruncated) {
      notices.push(`<div class="rc-cache-note rc-cache-soft">${escapeHtml(TRUNCATED_JOB_NOTICE_TEXT)}</div>`);
    }
    if (state.profile.backendUrl && state.cacheStored === false) {
      notices.push(`<div class="rc-cache-note rc-cache-warning">Scan completed, but result caching is unavailable until the Supabase migration is applied.</div>`);
    }
    return notices.join("");
  }

  function renderVerdict() {
    const result = state.result;
    const verdict = decisionVerdict(result);
    const score = Number(result.overallScore ?? result.fitScore);
    const scoreLabel = Number.isFinite(score) ? Math.round(score) : "--";
    const fitBand = result.fitBand || (Shared.getFitBand ? Shared.getFitBand(result, verdict) : "");
    const heading = isQuickScanResult() ? starterDecisionLabel(result) : decisionLabel(result);
    return `
      <section class="rc-verdict rc-verdict-${verdict}">
        <div>
          <span class="rc-verdict-kicker">${escapeHtml(tierSummaryKicker())}</span>
          <h2>${escapeHtml(heading)}</h2>
          <p>${escapeHtml(result.verdictExplanation || result.summary)}</p>
          <small>${escapeHtml(result.timeWorthiness || timeWorthiness(verdict))}</small>
        </div>
        <strong class="rc-verdict-score"><span>Fit score</span>${escapeHtml(scoreLabel)}<small>/100</small>${fitBand ? `<b>${escapeHtml(fitBand)}</b>` : ""}</strong>
      </section>
    `;
  }

  function tierSummaryKicker() {
    const scanType = normalizeScanType(state.resultScanType || state.scanType);
    return scanDisplayLabel(scanType);
  }

  function renderResultUpsell() {
    if (!state.result) return "";
    const currentType = normalizeScanType(state.resultScanType || state.scanType);
    const profileMatchCost = scanCostForType("full");
    const strategyCost = scanCostForType("deep");
    const upsell = {
      quick: {
        scanType: "full",
        title: "Need more certainty?",
        body: profileMatchCost.isUpgrade
          ? "Profile Match can show recruiter red flags, rejection risk, effort level, and application ROI. You only pay the difference because this job already has a Quick Check."
          : "Profile Match can show recruiter red flags, rejection risk, effort level, and application ROI.",
        cta: `Run Profile Match — ${scanCostLabel(profileMatchCost.cost, Boolean(state.profile.backendUrl), profileMatchCost.isUpgrade)}`
      },
      full: {
        scanType: "deep",
        title: "Want the full application strategy?",
        body: strategyCost.isUpgrade
          ? "Application Strategy shows hidden role reality, recruiter priorities, tailoring heatmap, and final decision reassurance. You only pay the difference from your completed scan."
          : "Application Strategy shows hidden role reality, recruiter priorities, tailoring heatmap, and final decision reassurance.",
        cta: `Run Application Strategy — ${scanCostLabel(strategyCost.cost, Boolean(state.profile.backendUrl), strategyCost.isUpgrade)}`
      }
    }[currentType];
    if (!upsell) return "";
    if (state.serverUsage?.scanQuota && state.serverUsage.scanQuota.remaining < 1) {
      return '<p class="rc-limit-inline">All 200 scans are used or in progress for this billing period. Your allowance renews with your subscription.</p>';
    }
    return `
      <div class="rc-upsell-card">
        <div class="rc-upsell-copy">
          ${renderInsightIcon("zap", "accent", "section")}
          <div>
            ${renderSectionHeading(upsell.title, "deeperScan")}
            <p>${escapeHtml(upsell.body)}</p>
          </div>
        </div>
        <button type="button" data-action="upsell-scan" data-upsell-scan-type="${escapeHtml(upsell.scanType)}">
          ${renderInsightIcon("searchCheck", "button", "small")}
          <span>${escapeHtml(upsell.cta)}</span>
        </button>
      </div>
    `;
  }

  function renderLockedPreviewCards() {
    const previews = Array.isArray(state.result?.lockedPreviews) && state.result.lockedPreviews.length
      ? state.result.lockedPreviews
      : [
        { title: "Recruiter Red Flags", teaser: "Profile Match can show what a recruiter may question." },
        { title: "Biggest Rejection Risk", teaser: "Profile Match can identify the main reason this may be deprioritised." },
        { title: "Application ROI", teaser: "Profile Match can estimate whether the effort is likely worth it." },
        { title: "Tailoring Heatmap", teaser: "Application Strategy can rank what to strengthen before applying." },
        { title: "Hidden Role Reality", teaser: "Application Strategy can translate what the role likely involves day to day." }
      ];
    return `
      <section class="rc-locked-preview" aria-label="Deeper scan previews">
        ${renderSectionHeading("Optional deeper analysis", "locked", "h3")}
        <div>
          ${previews.slice(0, 5).map((item) => {
            const title = item.title || "Deeper analysis";
            const icon = iconMetaForSection("locked", title);
            return `
            <article>
              <span class="rc-locked-pill">${renderInsightIcon("lock", "locked", "tiny")} Locked</span>
              <div class="rc-locked-title">
                ${renderInsightIcon(icon.icon, icon.tone, "small")}
                <strong>${escapeHtml(title)}</strong>
              </div>
              <p>${escapeHtml(item.teaser || "Unlock a deeper scan to see this analysis.")}</p>
            </article>
          `;
          }).join("")}
        </div>
      </section>
    `;
  }

  function renderInsightIcon(iconKey, tone = "neutral", size = "section") {
    const safeIcon = ICON_PATHS[iconKey] ? iconKey : "info";
    const safeTone = ["positive", "warning", "danger", "accent", "locked", "neutral", "button"].includes(tone) ? tone : "neutral";
    const safeSize = ["section", "small", "tiny"].includes(size) ? size : "section";
    return `<svg class="rc-insight-icon rc-icon-${safeTone} rc-icon-${safeSize}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[safeIcon]}</svg>`;
  }

  function renderSectionHeading(label, sectionKey, tag = "strong") {
    const meta = iconMetaForSection(sectionKey, label);
    const tagName = tag === "h3" ? "h3" : "strong";
    return `<${tagName} class="rc-section-heading">${renderInsightIcon(meta.icon, meta.tone, tagName === "h3" ? "section" : "small")}<span>${escapeHtml(label)}</span></${tagName}>`;
  }

  function renderStatusIcon(status) {
    const meta = iconMetaForStatus(status);
    return renderInsightIcon(meta.icon, meta.tone, "tiny");
  }

  function iconMetaForStatus(status = "") {
    const text = String(status || "").toLowerCase();
    if (/possible[_ -]?match/.test(text)) return { icon: "info", tone: "neutral" };
    if (/strong|high|good|relevant|usable|worth|apply|clear|low risk/.test(text)) return { icon: "checkCircle", tone: "positive" };
    if (/mismatch|avoid|reject|rejected|bad|low potential/.test(text)) return { icon: "octagonAlert", tone: "danger" };
    if (/risk|weak|urgent|high risk|medium/.test(text)) return { icon: "triangleAlert", tone: "warning" };
    if (/unknown|not visible|unclear|missing|not evidenced/.test(text)) return { icon: "circleHelp", tone: "neutral" };
    return { icon: "info", tone: "neutral" };
  }

  function iconMetaForSection(sectionKey = "", label = "") {
    const key = String(sectionKey || "").replace(/[\s_-]/g, "").toLowerCase();
    const text = String(label || "").toLowerCase();
    if (key === "topsignals" || /top signals|positive|shortlisted/.test(text)) return { icon: "trendingUp", tone: "positive" };
    if (key === "cautions" || /caution|risk flags|missing information/.test(text)) return { icon: "triangleAlert", tone: "warning" };
    if (key === "target" || key === "improvements" || /improve|emphasise|emphasize|cv positioning|profile match value|application angle/.test(text)) return { icon: "target", tone: "accent" };
    if (key === "recruiterredflags" || /red flags|screening risks/.test(text)) return { icon: "flag", tone: "warning" };
    if (key === "rejectionrisk" || /rejection|rejected/.test(text)) return { icon: "octagonAlert", tone: "warning" };
    if (key === "applicationroi" || /roi|effort|time-worthiness|estimated time/.test(text)) return { icon: "gauge", tone: "accent" };
    if (key === "tailoringheatmap" || /heatmap|tailoring|strategy|priority|positioning/.test(text)) return { icon: "flame", tone: "accent" };
    if (key === "hiddenrolereality" || /hidden role|reality|expectation audit|deep detail/.test(text)) return { icon: "eye", tone: "neutral" };
    if (key === "startdatefit" || /start date|intake|deadline|questions/.test(text)) return { icon: "calendarCheck", tone: "accent" };
    if (key === "salaryfit" || /salary|compensation|negotiation/.test(text)) return { icon: "pound", tone: "accent" };
    if (key === "locationfit" || /location|work setup|right-to-work|commute|flex/.test(text)) return { icon: "mapPin", tone: "neutral" };
    if (key === "locked" || /unlock|locked/.test(text)) return { icon: "lock", tone: "locked" };
    if (key === "deeperscan" || /certainty|deeper scan|full application|plus analysis|pro/.test(text)) return { icon: "zap", tone: "accent" };
    if (/score|breakdown|graduate fit|profile vs job/.test(text)) return { icon: "barChart", tone: "accent" };
    if (/final decision|overall read|recommended next step|decision summary/.test(text)) return { icon: "searchCheck", tone: "accent" };
    return { icon: "info", tone: "neutral" };
  }

  const ICON_PATHS = {
    trendingUp: '<path d="M3 17l6-6 4 4 7-8"/><path d="M14 7h6v6"/>',
    checkCircle: '<path d="M9 12l2 2 4-5"/><circle cx="12" cy="12" r="9"/>',
    circleHelp: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 1.1c0 1.8-2.5 2-2.5 3.4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><path d="M12 7h.01"/>',
    triangleAlert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 9v5"/><path d="M12 17h.01"/>',
    alertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><path d="M12 17h.01"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    flag: '<path d="M5 21V5"/><path d="M5 5c4-2 7 2 11 0v9c-4 2-7-2-11 0"/>',
    octagonAlert: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8l5-5z"/><path d="M12 8v5"/><path d="M12 17h.01"/>',
    gauge: '<path d="M4 14a8 8 0 0 1 16 0"/><path d="M12 14l4-4"/><path d="M6.3 19a9 9 0 0 1 11.4 0"/>',
    flame: '<path d="M12 22c4 0 7-3 7-7 0-3-2-5-4-7 .2 2-1 3.5-2.6 4.5C11 10 10 7 12 3 8 5 5 9 5 15c0 4 3 7 7 7z"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    calendarCheck: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/><path d="M3 9h18"/><path d="M9 15l2 2 4-5"/>',
    pound: '<path d="M16 7a4 4 0 0 0-7 2v8"/><path d="M7 13h7"/><path d="M7 18h10"/>',
    mapPin: '<path d="M12 21s7-5 7-11a7 7 0 0 0-14 0c0 6 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v2"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z"/>',
    searchCheck: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/><path d="M8.5 11l1.8 1.8 3.4-4"/>',
    barChart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'
  };

  /*
   * Keep icon selection frontend-controlled. These SVGs are a fixed whitelist;
   * no AI/user-provided icon names are imported or rendered as raw markup.
   */

  function renderTabs() {
    const tabs = resultTabs();
    const activeTab = activeResultTab();
    return `
      <div class="rc-tabs" role="tablist">
        ${tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const lockedCopy = `${tab.lockedLabel}. ${tab.lockedDescription}`;
          return `
          <button
            type="button"
            class="${isActive ? "active" : ""}${tab.locked ? " rc-tab-locked" : ""}"
            ${tab.locked ? `data-locked-tab="${escapeHtml(tab.id)}" aria-disabled="true" title="${escapeHtml(lockedCopy)}"` : `data-tab="${escapeHtml(tab.id)}"`}
            role="tab"
            aria-selected="${isActive ? "true" : "false"}"
            aria-controls="rc-result-tab-panel"
          >
            <span class="rc-tab-label">${escapeHtml(tab.label)}</span>
            ${tab.locked ? `<span class="rc-tab-lock" aria-hidden="true">${renderInsightIcon("lock", "locked", "tiny")}</span><span class="rc-sr-only">Locked. ${escapeHtml(lockedCopy)}</span>` : ""}
          </button>
        `;
        }).join("")}
      </div>
      ${renderLockedTabNotice()}
    `;
  }

  function renderLockedTabNotice() {
    const tab = lockedTabById(state.lockedTabNotice);
    if (!tab) return "";
    if (state.serverUsage?.scanQuota && state.serverUsage.scanQuota.remaining < 1) return '<p class="rc-limit-inline">No scans remaining this billing period.</p>';
    const cta = tab.requiredScanType === "deep" ? "Run Application Strategy" : "Run Profile Match";
    return `
      <div class="rc-locked-tab-hint" role="status">
        <div>
          ${renderSectionHeading(tab.lockedLabel, "locked")}
          <p>${escapeHtml(tab.lockedDescription)}</p>
        </div>
        <button type="button" data-action="upsell-scan" data-upsell-scan-type="${escapeHtml(tab.requiredScanType)}">
          ${renderInsightIcon("searchCheck", "button", "tiny")}
          <span>${escapeHtml(cta)}</span>
        </button>
      </div>
    `;
  }

  function renderTabContent() {
    const activeTab = activeResultTab();
    const content = activeTab === "strategy"
      ? renderStrategyTab()
      : activeTab === "profile"
        ? renderProfileMatchTab()
        : activeTab === "questions"
          ? renderQuestions()
          : activeTab === "decision"
            ? renderDecision()
            : renderScores();
    return `<div id="rc-result-tab-panel" role="tabpanel">${content}</div>`;
  }

  function renderDecision() {
    const result = state.result;
    const scanResultId = result?.roleSiftMeta?.scanResultId || result?.["role" + "CheckMeta"]?.scanResultId || "";
    const verdict = decisionVerdict(result);
    const blocker = result.biggestBlocker || Shared.getBiggestBlocker(result);
    const summary = result.summary || result.verdictExplanation || "";
    const improvements = normaliseResultList(
      isQuickScanResult()
        ? result.briefTailoringPlan || result.brief_tailoring_plan || result.howToImproveFit || Shared.buildBriefTailoringPlan?.(result, verdict, blocker)
        : result.howToImproveFit || Shared.buildHowToImproveFit(result, verdict, blocker),
      4
    );
    const cautions = summaryCautionsForResult(result, blocker);
    return `
      <section class="rc-section rc-decision-section">
        <div class="rc-next-step">
          ${renderSectionHeading("Recommended next step", "overallRead")}
          <p>${escapeHtml(recommendedNextStep(result))}</p>
        </div>
        ${cautions.length ? `
          <div class="rc-mini-card rc-blocker-card">
            ${renderSectionHeading("Blockers & gaps", "cautions")}
            <ul>${cautions.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </div>
        ` : ""}
        ${renderTopReasons()}
        ${summary ? `
          <div class="rc-mini-card">
            ${renderSectionHeading("Overall read", "overallRead")}
            <p>${escapeHtml(summary)}</p>
          </div>
        ` : ""}
        <div class="rc-mini-card">
          ${renderSectionHeading("What to improve or emphasise", "improvements")}
          <ul>${improvements.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
        <div class="rc-value-grid">
          <article>
            <span>Time-worthiness</span>
            <strong>${escapeHtml(result.timeWorthiness || timeWorthiness(decisionVerdict(result)))}</strong>
          </article>
          <article>
            <span>Confidence</span>
            <strong>${escapeHtml(result.confidenceLevel || confidenceLevel(result))}</strong>
          </article>
        </div>
        ${scanResultId ? `<button class="rc-primary rc-priority-plan-action" data-action="add-to-priority-plan" data-scan-result-id="${escapeHtml(scanResultId)}">Add to Priority Plan</button>` : ""}
      </section>
    `;
  }

  function summaryCautionsForResult(result, blocker = "") {
    const verdict = decisionVerdict(result);
    return normaliseResultList(
      result.summaryCautions ||
        result.summary_cautions ||
        Shared.buildSummaryCautions?.(result, verdict, blocker) ||
        (blocker ? [blocker] : []),
      3
    );
  }

  function renderTierValueSections() {
    if (!isProfileAwareScanResult()) return "";
    return `
      ${renderProfileVsJobSummary()}
      ${renderApplicationStrategyPlan()}
      ${renderScreeningRisks()}
      ${renderCvEmphasis()}
    `;
  }

  function renderProfileMatchTab() {
    return `
      <section class="rc-section rc-profile-match-section">
        ${renderPlusAnalysisSections()}
        ${renderProfileVsJobSummary()}
        ${renderScreeningRisks()}
        ${renderCvEmphasis()}
        ${renderFullCvExtras()}
      </section>
    `;
  }

  function renderStrategyTab() {
    return `
      <section class="rc-section rc-strategy-section">
        ${renderProStrategySections()}
        ${renderApplicationStrategyPlan()}
        ${renderScreeningRisks()}
        ${renderCvEmphasis()}
        ${renderDeepDive()}
      </section>
    `;
  }

  function renderPlusAnalysisSections() {
    const plus = state.result?.plusAnalysis;
    if (!plus || typeof plus !== "object") return "";
    const redFlags = normaliseResultList(plus.recruiterRedFlags, 4);
    const emphasis = Array.isArray(plus.whatToEmphasise) ? plus.whatToEmphasise : [];
    const roleTags = normaliseResultList(plus.roleStyleMatch?.tags, 6);
    const hasContent = redFlags.length || plus.biggestRejectionRisk || plus.effortRecommendation || plus.applicationRoi || roleTags.length || emphasis.length;
    if (!hasContent) return "";
    return `
      <div class="rc-tier-extra rc-plus-analysis">
        ${renderSectionHeading("Profile Match · Fit + Risk Analysis", "deeperScan", "h3")}
        ${redFlags.length ? `
          <article>
            ${renderSectionHeading("Recruiter red flags", "recruiterRedFlags")}
            <ul>${redFlags.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </article>
        ` : ""}
        ${plus.biggestRejectionRisk ? `
          <article class="rc-blocker-card">
            ${renderSectionHeading("Biggest rejection risk", "rejectionRisk")}
            <p>${escapeHtml(formatResultItem(plus.biggestRejectionRisk))}</p>
          </article>
        ` : ""}
        ${plus.effortRecommendation ? `
          <article>
            ${renderSectionHeading("Effort recommendation", "applicationRoi")}
            <p>${escapeHtml(effortRecommendationLabel(plus.effortRecommendation))}</p>
          </article>
        ` : ""}
        ${plus.applicationRoi ? `
          <article>
            ${renderSectionHeading("Application ROI", "applicationRoi")}
            <p>${escapeHtml(applicationRoiLabel(plus.applicationRoi))}</p>
          </article>
        ` : ""}
        ${(roleTags.length || plus.roleStyleMatch?.summary) ? `
          <article>
            ${renderSectionHeading("Company culture / role style match", "locationFit")}
            ${roleTags.length ? `<div class="rc-tags">${roleTags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
            ${plus.roleStyleMatch?.summary ? `<p>${escapeHtml(plus.roleStyleMatch.summary)}</p>` : ""}
          </article>
        ` : ""}
        ${emphasis.length ? `
          <article>
            ${renderSectionHeading("What to emphasise if applying", "improvements")}
            <ul>${emphasis.slice(0, 5).map((item) => `<li>${escapeHtml(formatResultItem(item))}</li>`).join("")}</ul>
          </article>
        ` : ""}
      </div>
    `;
  }

  function renderProStrategySections() {
    const pro = state.result?.proStrategy;
    if (!pro || typeof pro !== "object") return "";
    const priorities = normaliseResultList(pro.recruiterPriorities, 5);
    const shortlist = normaliseResultList(pro.shortlistReasons, 4);
    const rejected = normaliseResultList(pro.rejectionReasons, 4);
    const heatmap = Array.isArray(pro.tailoringPriorityHeatmap) ? pro.tailoringPriorityHeatmap : [];
    const bullets = normaliseResultList(pro.applicationStrategy?.cvBulletIdeas, 3);
    const hasContent = pro.hiddenRoleReality || priorities.length || shortlist.length || rejected.length || heatmap.length || pro.mostImportantMissingCvLine || pro.applicationStrategy?.positioningAngle || pro.finalDecision;
    if (!hasContent) return "";
    return `
      <div class="rc-tier-extra rc-pro-strategy">
        ${renderSectionHeading("Pro · Full Application Strategy", "deeperScan", "h3")}
        ${pro.hiddenRoleReality ? `
          <article>
            ${renderSectionHeading("Hidden role reality", "hiddenRoleReality")}
            <p>${escapeHtml(pro.hiddenRoleReality)}</p>
          </article>
        ` : ""}
        ${priorities.length ? `
          <article>
            ${renderSectionHeading("What the recruiter actually cares about", "target")}
            <ul>${priorities.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </article>
        ` : ""}
        ${shortlist.length ? `
          <article>
            ${renderSectionHeading("Why you could get shortlisted", "topSignals")}
            <ul>${shortlist.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </article>
        ` : ""}
        ${rejected.length ? `
          <article>
            ${renderSectionHeading("Why you could get rejected", "rejectionRisk")}
            <ul>${rejected.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </article>
        ` : ""}
        ${heatmap.length ? `
          <article>
            ${renderSectionHeading("Tailoring priority heatmap", "tailoringHeatmap")}
            <div class="rc-heatmap-list">
              ${heatmap.slice(0, 6).map((item) => `
                <div>
                  <span>${escapeHtml(item.priority || "Important")}</span>
                  <strong>${escapeHtml(item.area || "Profile area")}</strong>
                  <small>${escapeHtml(item.reason || "Strengthen this if accurate.")}</small>
                </div>
              `).join("")}
            </div>
          </article>
        ` : ""}
        ${pro.mostImportantMissingCvLine ? `
          <article class="rc-blocker-card">
            ${renderSectionHeading("Most important missing CV line", "cautions")}
            <p>${escapeHtml(pro.mostImportantMissingCvLine)}</p>
          </article>
        ` : ""}
        ${(pro.applicationStrategy?.positioningAngle || bullets.length || pro.applicationStrategy?.linkedinMessageAngle) ? `
          <article>
            ${renderSectionHeading("Application strategy", "tailoringHeatmap")}
            ${pro.applicationStrategy?.positioningAngle ? `<p>${escapeHtml(pro.applicationStrategy.positioningAngle)}</p>` : ""}
            ${bullets.length ? `<ul>${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
            ${pro.applicationStrategy?.linkedinMessageAngle ? `<p>Message angle: ${escapeHtml(pro.applicationStrategy.linkedinMessageAngle)}</p>` : ""}
          </article>
        ` : ""}
        ${pro.finalDecision ? `
          <article>
            ${renderSectionHeading("Final decision", "overallRead")}
            <p>${escapeHtml(finalDecisionLabel(pro.finalDecision))}</p>
          </article>
        ` : ""}
      </div>
    `;
  }

  function renderProfileVsJobSummary() {
    if (!isProfileAwareScanResult()) return "";
    const result = state.result || {};
    const notes = result.cvFitNotes || {};
    const summary = result.shouldApply?.reasoning ||
      notes.applicationAdvice ||
      notes.seniorityAssessment ||
      result.summary ||
      "RoleSift compared the saved structured profile with the active job posting text.";
    return `
      <div class="rc-mini-card rc-profile-vs-job-card">
        ${renderSectionHeading("Profile vs job", "profileVsJob")}
        <p>${escapeHtml(summary)}</p>
      </div>
    `;
  }

  function renderScreeningRisks() {
    const risks = Array.isArray(state.result.screeningRisks)
      ? state.result.screeningRisks
      : Array.isArray(state.result.screening_risks)
        ? state.result.screening_risks
        : [];
    if (!risks.length) return "";
    return `
      <div class="rc-tier-extra rc-screening-risks">
        ${renderSectionHeading("Likely screening risks", "recruiterRedFlags", "h3")}
        ${risks.slice(0, 4).map((risk) => {
          const isObject = risk && typeof risk === "object" && !Array.isArray(risk);
          const title = isObject ? firstResultText(risk.risk, risk.title, risk.point, risk.requirement) : formatResultItem(risk);
          const detail = isObject ? firstResultText(risk.why_it_matters, risk.whyItMatters, risk.summary, risk.detail, risk.reason) : "";
          const severity = isObject ? cleanResultText(risk.severity || "medium") : "medium";
          const evidence = isObject ? riskEvidenceLabel(risk) : "";
          return `
          <article>
            ${renderSectionHeading(title || "Visible screening risk", "recruiterRedFlags")}
            <p>${escapeHtml(detail || (isObject ? formatResultItem(risk) : "This may need checking before investing application time."))}</p>
            <span>${escapeHtml(severity)} risk${evidence ? ` · ${escapeHtml(evidence)}` : ""}</span>
          </article>
        `;
        }).join("")}
      </div>
    `;
  }

  function renderCvEmphasis() {
    const points = Array.isArray(state.result.cvEmphasis)
      ? state.result.cvEmphasis
      : Array.isArray(state.result.cv_emphasis)
        ? state.result.cv_emphasis
        : [];
    if (!points.length) return "";
    return `
      <div class="rc-tier-extra rc-cv-emphasis">
        ${renderSectionHeading("What to emphasise in your CV/application", "improvements", "h3")}
        ${points.slice(0, 5).map((item) => {
          const isObject = item && typeof item === "object" && !Array.isArray(item);
          const title = isObject ? firstResultText(item.point, item.title, item.requirement) : formatResultItem(item);
          const detail = isObject ? firstResultText(item.reason, item.summary, item.detail) : "";
          return `
          <article>
            ${renderSectionHeading(title || "Evidence to emphasise", "improvements")}
            ${detail ? `<p>${escapeHtml(detail)}</p>` : ""}
            <span>${escapeHtml(emphasisSourceLabel(isObject ? item.source : ""))}</span>
          </article>
        `;
        }).join("")}
      </div>
    `;
  }

  function renderApplicationStrategyPlan() {
    if (!isDeepScanResult()) return "";
    const strategy = state.result.applicationStrategyPlan || state.result.application_strategy;
    if (!strategy || typeof strategy !== "object") return "";
    const steps = normaliseResultList(strategy.steps, 5);
    const questions = normaliseResultList(strategy.recruiter_questions || strategy.recruiterQuestions, 3);
    if (!strategy.summary && !steps.length && !questions.length) return "";
    return `
      <div class="rc-tier-extra rc-application-strategy">
        ${renderSectionHeading("Application strategy", "tailoringHeatmap", "h3")}
        <article>
          ${renderSectionHeading(strategy.strategy_title || strategy.strategyTitle || strategyTitleLabel(strategy.strategy_label || strategy.strategyLabel), "tailoringHeatmap")}
          ${strategy.summary ? `<p>${escapeHtml(strategy.summary)}</p>` : ""}
          ${strategy.recommended_time_investment || strategy.recommendedTimeInvestment ? `<span>${escapeHtml(strategy.recommended_time_investment || strategy.recommendedTimeInvestment)}</span>` : ""}
          ${steps.length ? `<ul>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ul>` : ""}
        </article>
        ${questions.length ? `
          <article>
            ${renderSectionHeading("Questions to clarify", "startDateFit")}
            <ul>${questions.map((question) => `<li>${escapeHtml(question)}</li>`).join("")}</ul>
          </article>
        ` : ""}
      </div>
    `;
  }

  function riskEvidenceLabel(risk = {}) {
    if (!risk || typeof risk !== "object" || Array.isArray(risk)) return "";
    const profile = risk.evidence?.profile || risk.profileEvidence;
    const job = risk.evidence?.job || risk.jobEvidence;
    if (profile && job) return "profile + job evidence";
    if (profile) return "profile evidence";
    if (job) return "job evidence";
    return "";
  }

  function emphasisSourceLabel(value) {
    const source = String(value || "both").toLowerCase();
    if (source === "profile") return "Based on saved profile";
    if (source === "job") return "Based on job listing";
    return "Based on profile + job";
  }

  function strategyTitleLabel(value) {
    return {
      quick_apply: "Quick apply with light tailoring",
      light_tailor: "Lightly tailor before applying",
      tailor_heavily: "Tailor heavily if this is a priority role",
      clarify_first: "Clarify key uncertainty first",
      deprioritise: "Deprioritise unless the blocker changes"
    }[String(value || "").toLowerCase()] || "Application strategy";
  }

  function effortRecommendationLabel(value = {}) {
    if (!value || typeof value !== "object") return formatResultItem(value);
    return [
      value.level ? `${value.level} effort` : "",
      value.recommended_time_investment || value.recommendedTimeInvestment || "",
      value.reasoning || value.reason || ""
    ].filter(Boolean).join(" - ");
  }

  function applicationRoiLabel(value = {}) {
    if (!value || typeof value !== "object") return formatResultItem(value);
    const score = Number(value.score ?? value.value);
    const scoreLabel = Number.isFinite(score) ? `${Math.round(score)}/10` : "ROI score not visible";
    return [scoreLabel, value.reasoning || value.reason || value.summary || ""].filter(Boolean).join(" - ");
  }

  function finalDecisionLabel(value = {}) {
    if (!value || typeof value !== "object") return formatResultItem(value);
    const confidence = value.confidence ? `Confidence: ${value.confidence}` : "";
    return [value.decision || "Apply With Tailoring", confidence, value.reasoning || value.reason || ""].filter(Boolean).join(" - ");
  }

  function renderScores() {
    const scores = state.result.scores;
    const rows = [
      ["CV Match", scores.cvFit],
      ["Salary Realism", scores.salaryRealism],
      ["Contract Clarity", scores.contractClarity],
      ["Scam Safety", scores.scamRisk],
      ["Career Value", scores.careerValue],
      ["Commute/Flex", scores.commuteFlexibility],
      ["Role Clarity", scores.roleExpectationClarity]
    ];

    return `
      <section class="rc-section">
        ${renderSectionHeading("Graduate Fit Breakdown", "scoreBreakdown", "h3")}
        ${renderGraduateFitBreakdown()}
        ${renderSectionHeading("Score Breakdown", "scoreBreakdown", "h3")}
        ${rows.map(([label, value]) => `
          <div class="rc-score-row">
            <span>${escapeHtml(label)}</span>
            <div class="rc-bar"><i style="width:${value}%; background:${scoreColor(value)}"></i></div>
            <strong>${value}</strong>
          </div>
        `).join("")}
        ${renderPositiveSignals()}
      </section>
    `;
  }

  function renderGraduateFitBreakdown() {
    const items = state.result.graduateFitBreakdown || Shared.buildGraduateFitBreakdown(state.result, state.currentJob, state.profile, decisionVerdict(state.result));
    return `
      <div class="rc-fit-grid">
        ${items.slice(0, 10).map((item) => {
          const isObject = item && typeof item === "object" && !Array.isArray(item);
          const factor = isObject ? firstResultText(item.factor, item.label, item.name, item.title) : "Fit factor";
          const status = isObject ? firstResultText(item.status, item.value, item.rating) : "Unknown";
          const summary = isObject ? fitBreakdownSummary(item) : formatResultItem(item);
          const factorMeta = iconMetaForSection("fitFactor", factor);
          return `
          <article>
            <span class="rc-fit-factor">${renderInsightIcon(factorMeta.icon, factorMeta.tone, "tiny")}${escapeHtml(factor || "Fit factor")}</span>
            <strong class="rc-fit-status">${renderStatusIcon(status)}${escapeHtml(status || "Unknown")}</strong>
            <small>${escapeHtml(summary || "Not enough profile or job evidence was available to compare this factor.")}</small>
          </article>
        `;
        }).join("")}
      </div>
    `;
  }

  function fitBreakdownSummary(item = {}) {
    const detail = firstResultText(item.summary, item.detail, item.description) || formatResultItem(item);
    if (detail && !isGenericFitBreakdownDetail(detail)) return detail;
    return "Not enough profile or job evidence was available to compare this factor.";
  }

  function isGenericFitBreakdownDetail(value = "") {
    const text = String(value || "").toLowerCase();
    return [
      "visible skills and cv/profile evidence matched against the role",
      "flags junior roles that read mid-level",
      "whether this deserves a tailored application",
      "a practical read on how hard this may be",
      "checks whether the listing names",
      "uses visible location, flexibility, visa",
      "rolesift only marks this when",
      "whether coursework, projects, placements",
      "does your profile show enough evidence",
      "compare the user's",
      "compare this profile",
      "1-2 sentence comparison"
    ].some((phrase) => text.includes(phrase));
  }

  function renderTopReasons() {
    const reasons = normaliseResultList(state.result.topReasons, 3);
    if (!reasons.length) return "";
    return `
      <div class="rc-mini-card">
        ${renderSectionHeading("Top signals", "topSignals")}
        <ul>${reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>
      </div>
    `;
  }

  function renderFlags() {
    const flags = state.result.flags || [];
    const missing = normaliseResultList(state.result.missingInformation, 8);
    return `
      <section class="rc-section">
        ${renderSectionHeading("Risk Flags", "cautions", "h3")}
        ${flags.length ? flags.map((flag) => `
          <article class="rc-flag rc-flag-${flag.severity}">
            ${renderSectionHeading(flag.title || "Risk flag", "cautions")}
            <p>${escapeHtml(flag.detail)}</p>
            <span>${escapeHtml(flag.category)} · ${escapeHtml(flag.severity)}</span>
          </article>
        `).join("") : `<div class="rc-good">${renderStatusIcon("strong match")} No major risk flags in this scan.</div>`}
        ${missing.length ? `${renderSectionHeading("Missing Information", "cautions", "h3")}<ul class="rc-list">${missing.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
      </section>
    `;
  }

  function renderQuestions() {
    const notes = state.result.cvFitNotes || {};
    const questions = normaliseResultList(state.result.questionsToAsk, 10);
    const matchedSkills = normaliseResultList(notes.matchedSkills, 12);
    return `
      <section class="rc-section">
        ${renderSectionHeading("Questions To Ask", "startDateFit", "h3")}
        <ul class="rc-list">${questions.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        ${renderSectionHeading("CV Fit Notes", "profileVsJob", "h3")}
        <p class="rc-note">${escapeHtml(notes.seniorityAssessment || "")}</p>
        <p class="rc-note">${escapeHtml(notes.applicationAdvice || "")}</p>
        ${matchedSkills.length ? `<div class="rc-tags">${matchedSkills.map((skill) => `<span>${escapeHtml(skill)}</span>`).join("")}</div>` : ""}
      </section>
    `;
  }

  function renderFullCvExtras() {
    const result = state.result || {};
    const shouldShow = state.scanType !== "quick" && (
      result.cvEvidence?.length ||
      result.missingRequirements?.length ||
      result.transferableStrengths?.length ||
      result.weaknessesToAddress?.length ||
      result.cvPositioningBullets?.length ||
      result.applicationAngle ||
      result.shouldApply?.reasoning
    );
    if (!shouldShow) return "";
    const groups = [
      ["CV evidence", result.cvEvidence],
      ["Missing requirements", result.missingRequirements],
      ["Transferable strengths", result.transferableStrengths],
      ["Gaps to address", result.weaknessesToAddress],
      ["CV positioning", result.cvPositioningBullets]
    ];
    return `
      <div class="rc-tier-extra">
        ${renderSectionHeading("Profile Match Value", "profileVsJob", "h3")}
        ${result.shouldApply?.reasoning ? `
          <article>
            ${renderSectionHeading(result.shouldApply.decision || decisionLabel(result), "overallRead")}
            <p>${escapeHtml(result.shouldApply.reasoning)}</p>
            <span>Confidence: ${escapeHtml(result.shouldApply.confidence || result.confidence || "low")}</span>
          </article>
        ` : ""}
        ${result.applicationAngle ? `
          <article>
            ${renderSectionHeading("Tailored application angle", "tailoringHeatmap")}
            <p>${escapeHtml(result.applicationAngle)}</p>
          </article>
        ` : ""}
        ${groups.map(([title, items]) => {
          const list = normaliseResultList(items, 5);
          return list.length ? `
          <article>
            ${renderSectionHeading(title, title)}
            <ul>${list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </article>
        ` : "";
        }).join("")}
      </div>
    `;
  }

  function renderDeepDive() {
    const deepDive = state.result.deepDive;
    if (!deepDive) return "";
    const hasStrategyPlan = Boolean(state.result.applicationStrategyPlan || state.result.application_strategy);
    const groups = [
      ["Expectation Audit", deepDive.expectationAudit],
      ["Career Value Read", deepDive.careerValueRead],
      ["Risk Review", deepDive.riskReview],
      ["Application Strategy", hasStrategyPlan ? [] : deepDive.applicationStrategy],
      ["Compensation Risks", deepDive.compensationRisks],
      ["Interview / Task Risks", deepDive.interviewRisks],
      ["Negotiation Questions", deepDive.negotiationQuestions],
      ["What Would Change This", deepDive.whatWouldChangeRecommendation],
      ["Positioning Strategy", deepDive.positioningStrategy],
      ["Do Not Emphasise", deepDive.doNotEmphasise]
    ];
    const groupArticles = groups
      .map(([title, items]) => renderDeepDiveListArticle(title, items))
      .join("");
    const granularScoreItems = renderGranularScoreItems(deepDive.granularScores);
    return `
      <div class="rc-deep-dive">
        ${renderSectionHeading("Deep detail", "hiddenRoleReality", "h3")}
        ${(deepDive.decisionSummary || deepDive.effortWorthiness) ? `
          <article>
            ${renderSectionHeading("Decision summary", "overallRead")}
            ${deepDive.decisionSummary ? `<p>${escapeHtml(deepDive.decisionSummary)}</p>` : ""}
            ${deepDive.effortWorthiness ? `<p>Application effort: ${escapeHtml(deepDive.effortWorthiness)}</p>` : ""}
          </article>
        ` : ""}
        ${groupArticles}
        ${granularScoreItems ? `
          <article>
            ${renderSectionHeading("Granular scores", "scoreBreakdown")}
            <ul>${granularScoreItems}</ul>
          </article>
        ` : ""}
      </div>
    `;
  }

  function renderDeepDiveListArticle(title, items) {
    if (!Array.isArray(items) || !items.length) return "";
    const listItems = normaliseResultList(items, 8)
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join("");
    return `
      <article>
        ${renderSectionHeading(title, title)}
        <ul>${listItems}</ul>
      </article>
    `;
  }

  function renderGranularScoreItems(granularScores) {
    if (!granularScores || typeof granularScores !== "object") return "";
    return Object.entries(granularScores)
      .slice(0, 8)
      .map(([label, value]) => `<li>${escapeHtml(label)}: ${escapeHtml(formatScoreValue(value))}</li>`)
      .join("");
  }

  function formatScoreValue(value) {
    if (Array.isArray(value)) return normaliseResultList(value, 8).join(", ");
    if (value && typeof value === "object") return formatResultItem(value);
    return cleanResultText(value);
  }

  function renderPositiveSignals() {
    const signals = normaliseResultList(state.result.positiveSignals, 5);
    if (!signals.length) return "";
    return `
      <div class="rc-positive">
        ${renderSectionHeading("Positive Signals", "topSignals", "h3")}
        ${signals.map((signal) => `<span>${escapeHtml(signal)}</span>`).join("")}
      </div>
    `;
  }

  function renderValidationBeforePrompt() {
    const choices = [
      ["yes", "Yes"],
      ["maybe", "Maybe"],
      ["no", "No"]
    ];
    return `
      <div class="rc-validation-card ${state.validation.decisionBefore ? "is-complete" : ""}">
        <strong>Before seeing the result, would you apply to this job?</strong>
        <div class="rc-choice-row" role="radiogroup" aria-label="Would you apply before seeing the result?">
          ${choices.map(([value, label]) => `
            <button type="button" role="radio" aria-checked="${state.validation.decisionBefore === value ? "true" : "false"}" tabindex="${state.validation.decisionBefore === value || (!state.validation.decisionBefore && value === "yes") ? "0" : "-1"}" class="rc-choice ${state.validation.decisionBefore === value ? "active" : ""}" data-validation-before="${value}">
              ${escapeHtml(label)}
            </button>
          `).join("")}
        </div>
        <p>${state.validation.decisionBefore ? `Before scan: ${escapeHtml(beforeDecisionLabel(state.validation.decisionBefore))}` : "One tap. This helps test whether RoleSift changes real application decisions."}</p>
      </div>
    `;
  }

  function renderValidationFeedback() {
    if (!state.result) return "";
    if (state.validation.feedbackSubmitted) {
      return `
        <section class="rc-validation-card rc-feedback-card rc-feedback-card-submitted" aria-live="polite">
          <strong>Thanks — feedback submitted.</strong>
          <p>Your scan feedback has been saved.</p>
        </section>
      `;
    }
    const afterChoices = [
      ["apply", "Prioritise"],
      ["maybe", "Consider after checking gaps"],
      ["skip", "Deprioritise"]
    ];
    return `
      <section class="rc-validation-card rc-feedback-card">
        <strong>Quick feedback</strong>
        <p>Did this result change what you would do?</p>
        <div class="rc-choice-row rc-choice-row-wide">
          ${afterChoices.map(([value, label]) => `
            <button type="button" class="rc-choice ${state.validation.decisionAfter === value ? "active" : ""}" data-validation-after="${value}">
              ${escapeHtml(label)}
            </button>
          `).join("")}
        </div>
        ${renderChoicePicker("useful-simple", "Was this result useful?", state.validation.resultUsefulSimple, [["yes", "Yes"], ["somewhat", "Somewhat"], ["no", "No"]])}
        <button class="rc-primary rc-feedback-submit" data-action="submit-feedback" ${feedbackSubmitDisabled() ? "disabled" : ""}>${state.validation.feedbackSubmitting ? "Saving feedback..." : "Save feedback"}</button>
        ${renderFeedbackStatus()}
      </section>
    `;
  }

  function renderChoicePicker(name, label, selected, choices) {
    return `
      <div class="rc-feedback-picker">
        <span>${escapeHtml(label)}</span>
        <div class="rc-choice-row rc-choice-row-small">
          ${choices.map(([value, optionLabel]) => `
            <button type="button" class="rc-choice ${selected === value ? "active" : ""}" data-feedback-choice="${name}" data-feedback-value="${value}">
              ${escapeHtml(optionLabel)}
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }

  function renderFeedbackStatus() {
    if (state.validation.feedbackError) return `<p class="rc-feedback-status error">${escapeHtml(state.validation.feedbackError)}</p>`;
    if (state.validation.feedbackStatus) return `<p class="rc-feedback-status">${escapeHtml(state.validation.feedbackStatus)}</p>`;
    return "";
  }

  function feedbackSubmitDisabled() {
    return state.validation.feedbackSubmitting ||
      state.validation.feedbackSubmitted ||
      !state.validation.decisionBefore ||
      !state.validation.decisionAfter;
  }

  function scanCostForType(scanType) {
    const normalizedScanType = normalizeScanType(scanType);
    const costs = scanCostsFromUsage(state.profile.backendUrl ? state.serverUsage : null);
    const fullCost = costs[normalizedScanType] || costs.full;
    const activeHash = state.currentJob ? Shared.computeJobHash(state.currentJob) : "";
    const currentResultType = normalizeScanType(state.resultScanType || "");
    const currentResultCost = costs[currentResultType] || 0;
    const sameJobResult = Boolean(state.result && activeHash && activeHash === state.resultJobHash);

    if (sameJobResult && normalizedScanType === currentResultType) {
      return {
        cost: Shared.RESCAN_COST,
        fullCost,
        isRescan: true,
        isUpgrade: false,
        fromScanType: currentResultType
      };
    }

    if (sameJobResult && currentResultCost > 0 && fullCost > currentResultCost) {
      return {
        cost: Math.max(0, fullCost - currentResultCost),
        fullCost,
        isRescan: false,
        isUpgrade: true,
        fromScanType: currentResultType
      };
    }

    return {
      cost: fullCost,
      fullCost,
      isRescan: false,
      isUpgrade: false,
      fromScanType: ""
    };
  }

  function renderScanControls() {
    const options = [
      ["quick", "Quick Check", "Fast triage", "Verdict, blocker, next action"],
      ["full", "Profile Match", "Fit + risk", "Red flags, ROI, emphasis"],
      ["deep", "Application Strategy", "Full strategy", "Strategy, heatmap, final decision"]
    ].filter(([type]) => Boolean(state.result) || type === "quick");
    const usesBackend = Boolean(!state.previewMode && state.profile.backendUrl);
    const remainingServerCredits = usesBackend && state.serverUsage ? creditsRemaining(state.serverUsage) : null;
    const selectedCost = scanCostForType(state.scanType);
    const quickScanCost = scanCreditCost("quick", state.serverUsage);
    const notEnoughForAnyScan = usesBackend && selectedCost.cost > 0 && remainingServerCredits !== null && remainingServerCredits < quickScanCost;
    const selectedBlock = usesBackend ? scanAccessBlock(state.scanType, state.serverUsage, selectedCost.cost) : null;
    const selectedHardBlock = Boolean(selectedBlock);
    const scanBusy = state.scanInFlight || state.overlayState === "scanning";

    return `
      <div class="rc-scan-controls">
        ${state.result ? "" : renderValidationBeforePrompt()}
        ${selectedBlock ? `
          <div class="rc-limit-inline">
            <strong>${escapeHtml(selectedBlock.message)}</strong>
            ${selectedBlock.showSetup ? `<button class="rc-secondary-action" data-action="open-profile-setup" data-setup-url="${escapeHtml(selectedBlock.setupUrl || "/site/setup.html")}">Finish setup</button>` : ""}
            ${selectedBlock.showPricing ? `<button class="rc-secondary-action" data-action="open-upgrade" data-upgrade-url="/site/pricing.html">View plans</button>` : ""}
          </div>
        ` : notEnoughForAnyScan ? `
          <div class="rc-limit-inline">
            <strong>Not enough credits remaining</strong>
            <button class="rc-secondary-action" data-action="open-upgrade" data-upgrade-url="/site/pricing.html">View plans</button>
          </div>
        ` : ""}
        <div class="rc-scan-types" role="radiogroup" aria-label="${state.result ? "Optional deeper analysis" : "Quick Check first"}">
          ${options.map(([type, label, hint, promise]) => {
            const typeCost = scanCostForType(type);
            const typeBlock = usesBackend ? scanAccessBlock(type, state.serverUsage, typeCost.cost) : null;
            const disabled = Boolean(typeBlock);
            return `
            <button role="radio" aria-checked="${state.scanType === type ? "true" : "false"}" tabindex="${state.scanType === type ? "0" : "-1"}" class="${state.scanType === type ? "active" : ""}" data-scan-type="${type}" title="${escapeHtml(`${hint}: ${promise}`)}" ${disabled ? "disabled" : ""}>
              <span>${label}</span>
              <em>${escapeHtml(hint)}</em>
              <small>${scanCostLabel(typeCost.cost, usesBackend, typeCost.isUpgrade)}</small>
            </button>
          `;
          }).join("")}
        </div>
        <button class="rc-primary" data-action="scan" ${scanBusy || selectedHardBlock || !state.validation.decisionBefore ? "disabled" : ""}>${scanBusy ? "Scanning..." : selectedCost.isRescan ? "Re-scan" : "Scan this job"}${scanBusy ? "" : primaryScanCostLabel(selectedCost.cost, selectedCost.isUpgrade)}</button>
      </div>
    `;
  }

  function scanCostLabel(typeCost, usesBackend, isUpgrade = false) {
    if (state.previewMode) return "No credits";
    if (typeCost === 0) return "No charge";
    if (state.serverUsage?.scanQuota) return `${typeCost} ${typeCost === 1 ? "scan" : "scans"}`;
    return `${isUpgrade ? "+" : ""}${typeCost} credits`;
  }

  function primaryScanCostLabel(buttonCost, isUpgrade = false) {
    if (state.previewMode) return "";
    if (state.serverUsage?.scanQuota) return ` · ${buttonCost} ${buttonCost === 1 ? "scan" : "scans"}`;
    if (buttonCost === 0) return " · no charge";
    return ` · ${isUpgrade ? "+" : ""}${buttonCost} credits`;
  }

  addTrackedEventListener(app, "click", (event) => {
    if (isContentScriptInactive()) return;
    const target = event.target.closest("button");
    if (!target) return;

    const action = target.dataset.action;
    const scanType = target.dataset.scanType;
    const tab = target.dataset.tab;
    const decisionBefore = target.dataset.validationBefore;
    const decisionAfter = target.dataset.validationAfter;
    const feedbackChoice = target.dataset.feedbackChoice;

    if (decisionBefore) {
      state.validation.decisionBefore = decisionBefore;
      state.validation.feedbackStatus = "";
      state.validation.feedbackError = "";
      trackRoleSiftEvent("decision_before_submitted", {
        decisionBefore,
        scanType: state.scanType
      });
      trackRoleSiftEvent("scan_decision_before_submitted", {
        decisionBefore,
        scanType: state.scanType
      });
      state.validation.pendingScanType = "";
      state.validation.feedbackStatus = `Choose or confirm ${scanDisplayLabel(state.scanType)} to start.`;
      renderKeepingPanelPosition("decision_before");
      return;
    }

    if (decisionAfter) {
      state.validation.decisionAfter = decisionAfter;
      state.validation.feedbackSubmitted = false;
      state.validation.feedbackSubmitting = false;
      state.validation.feedbackStatus = "";
      state.validation.feedbackError = "";
      trackRoleSiftEvent("decision_after_submitted", {
        decisionBefore: state.validation.decisionBefore,
        decisionAfter,
        verdict: decisionVerdict(state.result)
      });
      trackRoleSiftEvent("scan_decision_after_submitted", {
        scanType: state.resultScanType || state.scanType,
        decisionBefore: state.validation.decisionBefore,
        decisionAfter,
        verdict: decisionVerdict(state.result)
      });
      if (decisionChanged(state.validation.decisionBefore, decisionAfter)) {
        trackRoleSiftEvent("decision_changed", {
          decisionBefore: state.validation.decisionBefore,
          decisionAfter,
          verdict: decisionVerdict(state.result)
        });
      }
      renderKeepingPanelPosition("decision_after");
      return;
    }

    if (feedbackChoice) {
      const value = target.dataset.feedbackValue || "";
      if (feedbackChoice === "useful-simple") {
        state.validation.resultUsefulSimple = value;
        state.validation.usefulnessScore = simpleUsefulnessScore(value);
      }
      state.validation.feedbackSubmitted = false;
      state.validation.feedbackSubmitting = false;
      state.validation.feedbackStatus = "";
      state.validation.feedbackError = "";
      renderKeepingPanelPosition("feedback_choice");
      return;
    }

    if (action === "close-panel") {
      state.panelOpen = false;
      state.panelExpanded = false;
      render({ reason: "close_panel", preserveScroll: false });
    }
    if (action === "toggle-panel-size") {
      state.panelExpanded = !state.panelExpanded;
      renderKeepingPanelPosition("toggle_panel_size");
    }
    if (action === "scan") {
      startScanWithChecks(state.scanType, "primary");
      return;
    }
    if (action === "retry-pending-scan") {
      const requestId = state.pendingScanRequestId;
      if (!requestId) return;
      void runScan(state.scanType, { requestId }).catch(handleKnownExtensionError);
      return;
    }
    if (action === "retry-refunded-scan") {
      void runScan(state.scanType).catch(handleKnownExtensionError);
      return;
    }
    if (action === "upsell-scan") {
      const nextScanType = normalizeScanType(target.dataset.upsellScanType || "");
      const fromScanType = state.resultScanType || state.scanType;
      state.scanType = nextScanType;
      state.lockedTabNotice = "";
      state.validation.pendingScanType = "";
      trackRoleSiftEvent("deeper_scan_cta_clicked", {
        fromScanType,
        toScanType: nextScanType
      });
      startScanWithChecks(nextScanType, "upsell");
      return;
    }
    if (action === "submit-feedback") {
      void submitValidationFeedback().catch(handleKnownExtensionError);
      return;
    }
    if (action === "open-upgrade") {
      openUpgradePage(target.dataset.upgradeUrl || "/site/pricing.html");
    }
    if (action === "open-profile-setup") {
      openSetupPage(target.dataset.setupUrl || "/site/setup.html");
    }
    if (action === "open-saved-result") {
      openSavedResultPage(target.dataset.scanResultId || "");
    }
    if (action === "add-to-priority-plan") {
      openPriorityPlanPage(target.dataset.scanResultId || "");
    }
    if (scanType) {
      state.scanType = scanType;
      renderKeepingPanelPosition("scan_type_selected");
    }
    if (target.dataset.lockedTab) {
      showLockedTabNotice(target.dataset.lockedTab);
      return;
    }
    if (tab) {
      state.activeTab = tab;
      state.lockedTabNotice = "";
      renderKeepingPanelPosition("result_tab_selected");
    }
  });

  addTrackedEventListener(app, "keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const current = event.target.closest('[role="radio"][data-validation-before], [role="radio"][data-scan-type]');
    if (!current) return;
    const attribute = current.dataset.validationBefore ? "data-validation-before" : "data-scan-type";
    const choices = Array.from(app.querySelectorAll(`[role="radio"][${attribute}]`)).filter((choice) => !choice.disabled);
    if (!choices.length) return;
    event.preventDefault();
    const currentIndex = Math.max(0, choices.indexOf(current));
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? choices.length - 1
        : (currentIndex + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + choices.length) % choices.length;
    const nextChoice = choices[nextIndex];
    if (nextChoice.dataset.validationBefore) {
      state.validation.decisionBefore = nextChoice.dataset.validationBefore;
      state.validation.feedbackStatus = `Choose or confirm ${scanDisplayLabel(state.scanType)} to start.`;
      trackRoleSiftEvent("decision_before_submitted", { decisionBefore: state.validation.decisionBefore, scanType: state.scanType });
      trackRoleSiftEvent("scan_decision_before_submitted", { decisionBefore: state.validation.decisionBefore, scanType: state.scanType });
      renderKeepingPanelPosition("decision_before_keyboard");
      safeRequestAnimationFrame(() => {
        app.querySelector(`[data-validation-before="${cssEscape(state.validation.decisionBefore)}"]`)?.focus({ preventScroll: true });
      });
      return;
    }
    state.scanType = nextChoice.dataset.scanType;
    renderKeepingPanelPosition("scan_type_keyboard");
    safeRequestAnimationFrame(() => {
      app.querySelector(`[data-scan-type="${cssEscape(state.scanType)}"]`)?.focus({ preventScroll: true });
    });
  });

  function startScanWithChecks(scanType, source = "primary") {
    if (state.scanInFlight || state.overlayState === "scanning") return;
    const normalizedScanType = normalizeScanType(scanType);
    const selectedCost = scanCostForType(normalizedScanType);
    if (!state.validation.decisionBefore) {
      state.validation.pendingScanType = normalizedScanType;
      state.validation.feedbackStatus = "Choose what you would do before seeing the result.";
      renderKeepingPanelPosition("before_decision_missing");
      return;
    }
    const selectedBlock = !state.previewMode && state.profile.backendUrl
      ? scanAccessBlock(normalizedScanType, state.serverUsage, selectedCost.cost)
      : null;
    if (selectedBlock) {
      state.overlayState = "error";
      state.errorCode = selectedBlock.code;
      state.errorDetails = {
        code: selectedBlock.code,
        helpText: selectedBlock.helpText,
        setupUrl: selectedBlock.setupUrl || "",
        upgradeUrl: selectedBlock.showPricing ? "/site/pricing.html" : ""
      };
      state.error = selectedBlock.message;
      render({ reason: "scan_access_blocked", preserveScroll: true });
      return;
    }
    if (state.result) trackRoleSiftEvent("scan_again_clicked", { scanType: normalizedScanType, source });
    void runScan(normalizedScanType).catch(handleKnownExtensionError);
  }

  async function submitValidationFeedback() {
    if (isContentScriptInactive()) return;
    if (feedbackSubmitDisabled()) return;
    state.validation.feedbackStatus = "Saving scan feedback...";
    state.validation.feedbackError = "";
    state.validation.feedbackSubmitting = true;
    renderKeepingPanelPosition("feedback_saving");

    const payload = buildValidationPayload();
    const response = await sendMessage({
      type: "SUBMIT_SCAN_FEEDBACK",
      feedback: payload
    });
    if (isContentScriptInactive()) return;

    if (!response?.ok) {
      state.validation.feedbackStatus = "";
      state.validation.feedbackError = response?.error || "Could not save feedback.";
      state.validation.feedbackSubmitting = false;
      renderKeepingPanelPosition("feedback_save_failed");
      return;
    }

    state.validation.feedbackSubmitted = true;
    state.validation.feedbackSubmitting = false;
    state.validation.feedbackStatus = "Thanks — feedback submitted.";
    state.validation.feedbackError = "";
    trackRoleSiftEvent("feedback_submitted", {
      scanType: payload.scan_type,
      verdict: payload.verdict,
      decisionChanged: decisionChanged(payload.decision_before, payload.decision_after),
      resultUsefulSimple: state.validation.resultUsefulSimple || "",
      usefulnessScore: payload.usefulness_score
    });
    renderKeepingPanelPosition("feedback_saved");
  }

  function simpleUsefulnessScore(value) {
    if (value === "yes") return 10;
    if (value === "somewhat") return 6;
    if (value === "no") return 2;
    return 0;
  }

  function buildValidationPayload() {
    const result = state.result || {};
    const meta = result.roleSiftMeta || result["role" + "CheckMeta"] || {};
    return {
      scan_result_id: meta.scanResultId || "",
      scan_type: state.resultScanType || state.scanType,
      job_title: state.currentJob?.title || "",
      company: state.currentJob?.company || "",
      verdict: decisionVerdict(result),
      decision_before: state.validation.decisionBefore,
      decision_after: state.validation.decisionAfter,
      usefulness_score: state.validation.usefulnessScore,
      estimated_minutes_saved: null
    };
  }

  addTrackedEventListener(app, "pointerdown", startOverlayDrag);

  function startOverlayDrag(event) {
    if (isContentScriptInactive()) return;
    startPanelDrag(event);
  }

  function startPanelDrag(event) {
    const header = event.target.closest(".rc-panel-head");
    if (!header || event.target.closest("button")) return;

    const panel = event.target.closest(".rc-panel");
    if (!panel) return;

    event.preventDefault();
    const hostRect = getOverlayDragBounds();
    const panelRect = panel.getBoundingClientRect();
    const drag = {
      startX: event.clientX,
      startY: event.clientY,
      originLeft: panelRect.left - hostRect.left,
      originTop: panelRect.top - hostRect.top,
      panelWidth: panelRect.width,
      panelHeight: panelRect.height,
      hostRect
    };

    panel.classList.add("rc-panel-dragging");
    try {
      panel.setPointerCapture?.(event.pointerId);
    } catch (error) {
      // Pointer capture is best-effort across extension/preview contexts.
    }
    safeAddElementListener(panel, "pointermove", onPanelDragMove);
    safeAddElementListener(panel, "pointerup", stopPanelDrag);
    safeAddElementListener(panel, "pointercancel", stopPanelDrag);

    function onPanelDragMove(moveEvent) {
      try {
        moveEvent.preventDefault();
        const nextLeft = drag.originLeft + moveEvent.clientX - drag.startX;
        const nextTop = drag.originTop + moveEvent.clientY - drag.startY;
        state.panelPosition = {
          left: clampPanelPosition(nextLeft, 8, drag.hostRect.width - drag.panelWidth - 8),
          top: clampPanelPosition(nextTop, 8, drag.hostRect.height - drag.panelHeight - 8)
        };
        applyPanelPosition(panel);
      } catch (error) {
        handleOverlayDragError(error, stopPanelDrag);
      }
    }

    function stopPanelDrag() {
      safeRemoveClass(panel, "rc-panel-dragging");
      try {
        panel.releasePointerCapture?.(event.pointerId);
      } catch (error) {
        // Pointer capture is best-effort across extension/preview contexts.
      }
      safeRemoveElementListener(panel, "pointermove", onPanelDragMove);
      safeRemoveElementListener(panel, "pointerup", stopPanelDrag);
      safeRemoveElementListener(panel, "pointercancel", stopPanelDrag);
    }
  }

  function openUpgradePage(path) {
    trackRoleSiftEvent("pricing_interest_clicked", { source: "upgrade_cta", path });
    const backendUrl = String(state.profile.backendUrl || "").replace(/\/$/, "");
    const targetUrl = backendUrl
      ? `${backendUrl}${path === "/pricing" ? "/site/pricing.html" : path}`
      : path;
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  }

  function openSetupPage(path) {
    trackRoleSiftEvent("profile_setup_clicked", { source: "scan_gate" });
    const backendUrl = String(state.profile.backendUrl || "").replace(/\/$/, "");
    const safePath = String(path || "/site/setup.html").startsWith("/") ? String(path || "/site/setup.html") : "/site/setup.html";
    const targetUrl = backendUrl ? `${backendUrl}${safePath}` : safePath;
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  }

  function openSavedResultPage(scanResultId = "") {
    const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
    if (!cleanScanResultId) return;
    const backendUrl = String(state.profile.backendUrl || "").replace(/\/$/, "");
    const path = `/site/scan-history.html#scan=${encodeURIComponent(cleanScanResultId)}`;
    window.open(backendUrl ? `${backendUrl}${path}` : path, "_blank", "noopener,noreferrer");
    sendMessage({ type: "ACK_SAVED_SCAN_HANDOFF", scanResultId: cleanScanResultId }).catch(() => {});
  }

  function openPriorityPlanPage(scanResultId = "") {
    const cleanScanResultId = String(scanResultId || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
    if (!cleanScanResultId) return;
    const backendUrl = String(state.profile.backendUrl || "").replace(/\/$/, "");
    const path = `/dashboard/priority-plan?add=${encodeURIComponent(cleanScanResultId)}`;
    window.open(backendUrl ? `${backendUrl}${path}` : path, "_blank", "noopener,noreferrer");
  }

  function panelPositionStyle() {
    if (!state.panelPosition) return "";
    return `left:${state.panelPosition.left}px; top:${state.panelPosition.top}px; right:auto; bottom:auto;`;
  }

  function applyPanelPosition(panel) {
    if (!state.panelPosition) return;
    panel.style.left = `${state.panelPosition.left}px`;
    panel.style.top = `${state.panelPosition.top}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function getOverlayDragBounds() {
    if (host.classList.contains("rolesift-preview-host")) {
      const rect = host.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function clampPanelPosition(value, min, max) {
    return clampOverlayPosition(value, min, max);
  }

  function clampOverlayPosition(value, min, max) {
    const safeMax = Math.max(min, max);
    return Math.max(min, Math.min(safeMax, Math.round(value)));
  }

  function removeStaleRoleSiftHosts() {
    try {
      document.querySelectorAll(`#${HOST_ID}, #${LEGACY_HOST_ID}, [data-rolesift-host="true"]`).forEach((node) => {
        try {
          node.remove();
        } catch {
          // Stale overlay cleanup is best-effort.
        }
      });
    } catch {
      // Stale overlay cleanup must never block content-script boot.
    }
  }

  function isExtensionContextValid() {
    if (state?.previewMode || window.RoleSiftPreview) return true;
    try {
      return Boolean(
        typeof chrome !== "undefined" &&
        chrome.runtime &&
        chrome.runtime.id
      );
    } catch {
      return false;
    }
  }

  function isContentScriptInactive() {
    if (rolesiftDisposed) return true;
    if (!isExtensionContextValid()) {
      markContentScriptDisposed("extension context unavailable");
      return true;
    }
    return false;
  }

  function markContentScriptDisposed(reason = "extension context invalidated") {
    if (rolesiftDisposed) return;
    if (state.scanInFlight || state.overlayState === "scanning") {
      const requestId = state.activeScanRequestId || "";
      state.scanInFlight = false;
      state.overlayState = "error";
      state.errorCode = "EXTENSION_CONTEXT_INVALIDATED";
      state.errorDetails = {
        code: "EXTENSION_CONTEXT_INVALIDATED",
        helpText: "Refresh the job page, reopen RoleSift, and retry the scan."
      };
      state.error = "RoleSift was updated or reloaded while scanning.";
      state.panelOpen = true;
      clearActiveScanRequest(requestId);
      try {
        app.dataset.renderReason = "extension_context_invalidated";
        app.innerHTML = state.panelOpen ? renderPanel() : "";
      } catch {
        // Teardown must continue even if the stale overlay cannot be redrawn.
      }
    }
    rolesiftDisposed = true;
    clearTrackedTimeouts();
    disconnectTrackedObservers();
    removeTrackedEventListeners();
    removeRuntimeMessageListener();
    if (DEBUG_OVERLAY && !rolesiftDisposedLogWritten) {
      rolesiftDisposedLogWritten = true;
      try {
        console.info("RoleSift content script disposed: extension context invalidated", { reason });
      } catch {
        // Debug logging must never affect page behaviour.
      }
    }
  }

  function clearTrackedTimeouts() {
    rolesiftTimeouts.forEach((timeoutId) => {
      try {
        clearTimeout(timeoutId);
      } catch {
        // Ignore teardown errors.
      }
    });
    rolesiftTimeouts.clear();
  }

  function disconnectTrackedObservers() {
    rolesiftObservers.forEach((observer) => {
      try {
        observer.disconnect();
      } catch {
        // Ignore teardown errors.
      }
    });
    rolesiftObservers.clear();
  }

  function removeTrackedEventListeners() {
    rolesiftListeners.forEach((listener) => {
      try {
        listener.node?.removeEventListener?.(listener.type, listener.handler, listener.options);
      } catch {
        // Ignore teardown errors.
      }
    });
    rolesiftListeners.clear();
  }

  function removeRuntimeMessageListener() {
    if (!rolesiftRuntimeMessageListener) return;
    try {
      if (typeof chrome !== "undefined" && chrome.runtime?.onMessage?.removeListener) {
        chrome.runtime.onMessage.removeListener(rolesiftRuntimeMessageListener);
      }
    } catch {
      // Runtime may already be invalidated.
    }
    rolesiftRuntimeMessageListener = null;
  }

  function addTrackedEventListener(node, type, handler, options) {
    try {
      node?.addEventListener?.(type, handler, options);
      if (node) rolesiftListeners.add({ node, type, handler, options });
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("listener registration invalidated");
        return;
      }
      throw error;
    }
  }

  function trackObserver(observer) {
    if (observer) rolesiftObservers.add(observer);
  }

  function trackedSetTimeout(callback, delay) {
    if (rolesiftDisposed) return null;
    const timeoutId = setTimeout(() => {
      rolesiftTimeouts.delete(timeoutId);
      if (isContentScriptInactive()) return;
      callback();
    }, delay);
    rolesiftTimeouts.add(timeoutId);
    return timeoutId;
  }

  function clearTrackedTimeout(timeoutId) {
    if (!timeoutId) return;
    try {
      clearTimeout(timeoutId);
    } catch {
      // Ignore teardown errors.
    }
    rolesiftTimeouts.delete(timeoutId);
  }

  function safeRequestAnimationFrame(callback) {
    if (isContentScriptInactive()) return;
    try {
      requestAnimationFrame(() => {
        if (!isContentScriptInactive()) callback();
      });
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("animation frame invalidated");
        return;
      }
      throw error;
    }
  }

  function handleKnownExtensionError(error) {
    if (isExtensionInvalidatedError(error)) {
      markContentScriptDisposed("async flow invalidated");
      return;
    }
    throw error;
  }

  function safeRemoveClass(node, className) {
    try {
      node?.classList?.remove(className);
    } catch (error) {
      if (!isExtensionContextInvalidatedError(error)) throw error;
    }
  }

  function safeAddElementListener(node, type, handler) {
    try {
      node?.addEventListener?.(type, handler);
      if (node) rolesiftListeners.add({ node, type, handler, options: undefined });
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("element listener registration invalidated");
        return;
      }
      throw error;
    }
  }

  function safeRemoveElementListener(node, type, handler) {
    try {
      node?.removeEventListener?.(type, handler);
      for (const listener of rolesiftListeners) {
        if (listener.node === node && listener.type === type && listener.handler === handler) {
          rolesiftListeners.delete(listener);
        }
      }
    } catch (error) {
      if (!isExtensionInvalidatedError(error)) throw error;
    }
  }

  function handleOverlayDragError(error, cleanup) {
    const extensionContextInvalidated = isExtensionInvalidatedError(error);
    try {
      cleanup?.();
    } catch (cleanupError) {
      if (!isExtensionInvalidatedError(cleanupError)) throw cleanupError;
    }
    if (extensionContextInvalidated) {
      markContentScriptDisposed("overlay drag invalidated");
      return;
    }
    throw error;
  }

  function isExtensionInvalidatedError(error) {
    try {
      const message = String(error?.message || error || "").toLowerCase();
      return (
        message.includes("extension context invalidated") ||
        message.includes("extension context was invalidated") ||
        message.includes("receiving end does not exist") ||
        message.includes("the message port closed before a response was received")
      );
    } catch (readError) {
      return true;
    }
  }

  function isExtensionContextInvalidatedError(error) {
    return isExtensionInvalidatedError(error);
  }

  function hasChromeRuntime() {
    if (state.previewMode || window.RoleSiftPreview) return false;
    return isExtensionContextValid() && typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage;
  }

  function extensionAssetUrl(path) {
    if (state.previewMode || window.RoleSiftPreview) return `/${String(path || "").replace(/^\/+/, "")}`;
    if (!isExtensionContextValid()) return path;
    try {
      return chrome.runtime.getURL(path);
    } catch (error) {
      if (isExtensionInvalidatedError(error)) markContentScriptDisposed("asset url invalidated");
      return path;
    }
  }

  function nowMs() {
    try {
      return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
    } catch {
      return Date.now();
    }
  }

  function elapsedSince(startedAt) {
    return numericTiming(nowMs() - Number(startedAt || 0));
  }

  function withContentTiming(timing, key, action) {
    const startedAt = nowMs();
    try {
      return action();
    } finally {
      setContentTiming(timing, key, nowMs() - startedAt);
    }
  }

  async function withAsyncContentTiming(timing, key, action) {
    const startedAt = nowMs();
    try {
      return await action();
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("timed async action invalidated");
        return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED", code: "EXTENSION_CONTEXT_INVALIDATED" };
      }
      throw error;
    } finally {
      setContentTiming(timing, key, nowMs() - startedAt);
    }
  }

  function setContentTiming(timing, key, value) {
    try {
      if (timing && key) timing[key] = numericTiming(value);
    } catch {
      // Timing must never affect scan flow.
    }
  }

  function createScanRequestId() {
    return safeTimingString(`scan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);
  }

  function buildScanTimingPayload(baseTiming, context = {}) {
    const timing = safeTimingObject(baseTiming);
    const extensionTiming = safeTimingObject(context.extensionTiming);
    const extension = {
      ...safeTimingObject(timing.extension),
      detectJobMs: numericTiming(extensionTiming.detectJobMs),
      messageRoundTripMs: numericTiming(extensionTiming.messageRoundTripMs),
      renderResultMs: numericTiming(extensionTiming.renderResultMs),
      perceivedTotalMs: numericTiming(extensionTiming.perceivedTotalMs)
    };
    const cache = {
      ...safeTimingObject(timing.cache)
    };
    if (context.cacheHit !== undefined) cache.hit = Boolean(context.cacheHit);
    if (context.cacheStored !== undefined) cache.stored = context.cacheStored === null ? null : Boolean(context.cacheStored);
    if (cache.hit === undefined) cache.hit = Boolean(timing.cacheHit);
    if (cache.stored === undefined) cache.stored = null;

    return {
      ...timing,
      requestId: safeTimingString(timing.requestId || context.requestId || createScanRequestId()),
      scanType: normalizeScanType(timing.scanType || context.scanType || "full"),
      totalMs: numericTiming(extension.perceivedTotalMs || timing.totalMs),
      extension,
      input: {
        ...safeTimingObject(timing.input),
        ...scanInputCounts(context.job, context.profile)
      },
      cache
    };
  }

  function scanInputCounts(job = {}, profile = {}) {
    const safeJob = job && typeof job === "object" ? job : {};
    const safeProfile = profile && typeof profile === "object" ? profile : {};
    const jobText = Shared.jobTextFromJob
      ? Shared.jobTextFromJob(safeJob)
      : Shared.cleanText(safeJob.description || safeJob.descriptionText || safeJob.rawText || safeJob.rawExtractedText || [
        safeJob.title,
        safeJob.jobTitle,
        safeJob.company,
        safeJob.companyName,
        safeJob.location,
        safeJob.salaryRange,
        safeJob.salary,
        safeJob.contractType,
        safeJob.jobType,
        safeJob.remoteSignal,
        Array.isArray(safeJob.requiredSkills) ? safeJob.requiredSkills.join(", ") : "",
        Array.isArray(safeJob.benefits) ? safeJob.benefits.join(", ") : ""
      ].filter(Boolean).join("\n"));
    const cvText = Shared.cleanText(safeProfile.cvText || safeProfile.cv_text || "");
    const jobFitProfile = safeProfile.jobFitProfile || safeProfile.job_fit_profile || null;
    const profilePresent = Boolean(
      jobFitProfile ||
      cvText ||
      safeProfile.currentSeniority ||
      safeProfile.careerGoals ||
      (Array.isArray(safeProfile.skills) && safeProfile.skills.length)
    );
    return {
      jobChars: jobText.length,
      profilePresent,
      cvChars: cvText.length
    };
  }

  function safeTimingObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  }

  function safeTimingString(value) {
    return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120);
  }

  function numericTiming(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0;
  }

  function sendMessage(message) {
    if (hasChromeRuntime()) return safeRuntimeMessage(message);
    return previewMessage(message);
  }

  async function safeRuntimeMessage(message) {
    if (!isExtensionContextValid()) {
      markContentScriptDisposed("runtime unavailable");
      return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED", code: "EXTENSION_CONTEXT_INVALIDATED" };
    }
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (isExtensionInvalidatedError(error)) {
        markContentScriptDisposed("runtime invalidated");
        return { ok: false, error: "EXTENSION_CONTEXT_INVALIDATED", code: "EXTENSION_CONTEXT_INVALIDATED" };
      }
      throw error;
    }
  }

  async function previewMessage(message) {
    const key = "rolesift_preview_state";
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const credits = { remaining: "∞", totalUsed: 0, lastReset: Date.now(), plan: "preview" };
    const profile = saved.profile || { ...Shared.DEFAULT_PROFILE, cvText: "Senior frontend engineer with React, TypeScript, testing, accessibility, and product experience." };
    const cache = saved.cache || {};
    const feedback = Array.isArray(saved.feedback) ? saved.feedback : [];

    if (message.type === "GET_BOOTSTRAP") return { ok: true, profile, credits };
    if (message.type === "SCAN_JOB") {
      const hash = Shared.computeJobHash(message.job);
      const cacheKey = `${hash}:${message.scanType}`;
      const isRescan = isRecentPreviewCacheEntry(cache[cacheKey], message.scanType);
      const result = isRescan ? cache[cacheKey].result : Shared.createMockAnalysis(message.job, profile, message.scanType);
      cache[cacheKey] = { result, scanType: message.scanType, cachedAt: Date.now() };
      localStorage.setItem(key, JSON.stringify({ profile, cache, feedback }));
      await new Promise((resolve) => setTimeout(resolve, 900));
      return { ok: true, result, scanContext: message.scanContext || null, credits, cost: 0, isRescan, elapsedMs: 1900, previewMode: true };
    }
    if (message.type === "SUBMIT_SCAN_FEEDBACK") {
      feedback.unshift({
        ...(message.feedback || {}),
        id: `preview-${Date.now()}`,
        created_at: new Date().toISOString()
      });
      localStorage.setItem(key, JSON.stringify({ profile, cache, feedback: feedback.slice(0, 100) }));
      return { ok: true, feedback_id: feedback[0].id, preview: true };
    }
    return { ok: false, error: "Preview message not implemented." };
  }

  function shortJobLine(job) {
    return `${job.title} · ${job.company}`;
  }

  function normalizeScanType(scanType) {
    const cleanType = String(scanType || "full").toLowerCase();
    if (cleanType === "full_cv") return "full";
    if (["quick", "full", "deep"].includes(cleanType)) return cleanType;
    return "full";
  }

  function scanDisplayLabel(scanType) {
    return {
      quick: "Quick Check",
      full: "Profile Match",
      full_cv: "Profile Match",
      deep: "Application Strategy"
    }[String(scanType || "").toLowerCase()] || "Profile Match";
  }

  function verdictLabel(verdict) {
    return Shared.getVerdictDisplayLabel ? Shared.getVerdictDisplayLabel(verdict) : legacyVerdictLabel(verdict);
  }

  function decisionVerdict(result) {
    return Shared.getDecisionVerdict(result);
  }

  function decisionLabel(result) {
    return Shared.getDecisionLabel(decisionVerdict(result));
  }

  function starterDecisionLabel(result) {
    if (Shared.getStarterDecisionLabel) return Shared.getStarterDecisionLabel(result, decisionVerdict(result));
    const direct = String(result?.starterDecisionLabel || "");
    return direct || decisionLabel(result);
  }

  function scanPlanBadge(scanType = state.resultScanType || state.scanType) {
    if (Shared.scanPlanBadge) return Shared.scanPlanBadge(normalizeScanType(scanType));
    return {
      quick: "Quick Fit Check",
      full: "Fit + Risk Analysis",
      deep: "Full Application Strategy"
    }[normalizeScanType(scanType)] || "Fit + Risk Analysis";
  }

  function timeWorthiness(verdict) {
    return Shared.getTimeWorthiness(verdict);
  }

  function confidenceLevel(result) {
    return Shared.getConfidenceLevel(result, state.currentJob);
  }

  function recommendedNextStep(result) {
    if (Shared.getRecommendedNextStep) return Shared.getRecommendedNextStep(result, decisionVerdict(result));
    const verdict = decisionVerdict(result);
    if (verdict === "apply") return "Prioritise this, but tailor your first evidence to this role.";
    if (verdict === "skip") return "Deprioritise this unless new information fixes the blocker.";
    return "Clarify the blocker before investing in the full application.";
  }

  function legacyVerdictLabel(verdict) {
    return {
      apply: "High Potential",
      maybe: "Needs Review",
      skip: "Low Potential",
      high_risk: "Low Potential"
    }[verdict] || "Needs Review";
  }

  function beforeDecisionLabel(value) {
    return {
      yes: "Yes, I would apply",
      maybe: "Maybe",
      no: "No"
    }[value] || "";
  }

  function decisionChanged(before, after) {
    const mappedBefore = {
      yes: "apply",
      maybe: "maybe",
      no: "skip"
    }[before] || "";
    return Boolean(mappedBefore && after && mappedBefore !== after);
  }

  function scoreColor(value) {
    if (value >= 78) return "#54b883";
    if (value >= 55) return "#f4c64f";
    return "#ef6b6b";
  }

  function capitalize(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function normaliseResultList(value, limit = 8) {
    const source = Array.isArray(value) ? value : value === null || value === undefined || value === "" ? [] : [value];
    return source
      .map(formatResultItem)
      .filter(Boolean)
      .slice(0, limit);
  }

  function formatResultItem(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return cleanResultText(value);
    if (Array.isArray(value)) return value.map(formatResultItem).filter(Boolean).join(", ");
    if (typeof value !== "object") return cleanResultText(value);

    const title = firstResultText(value.point, value.title, value.risk, value.requirement, value.factor, value.name, value.text);
    const detail = firstResultText(value.why_it_matters, value.whyItMatters, value.reasoning, value.reason, value.teaser, value.summary, value.detail, value.description);
    const evidence = formatEvidenceText(value.evidence || value);
    const meta = [
      value.severity ? `Severity: ${cleanResultText(value.severity)}` : "",
      value.confidence ? `Confidence: ${cleanResultText(value.confidence)}` : "",
      value.source ? `Source: ${cleanResultText(value.source)}` : "",
      evidence
    ].filter(Boolean).join(". ");
    const main = title && detail && title !== detail
      ? `${title} - ${detail}`
      : title || detail;

    if (main && meta) return `${main}. ${meta}`;
    if (main) return main;
    if (meta) return meta;
    return "Evidence available but could not be displayed clearly.";
  }

  function formatEvidenceText(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    const profile = firstResultText(value.profile, value.profileEvidence);
    const job = firstResultText(value.job, value.jobEvidence);
    return [
      profile ? `Profile: ${profile}` : "",
      job ? `Job: ${job}` : ""
    ].filter(Boolean).join(". ");
  }

  function firstResultText(...values) {
    for (const value of values) {
      const text = cleanResultText(value);
      if (text && text !== "[object Object]") return text;
    }
    return "";
  }

  function cleanResultText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") return "";
    return String(value)
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function isRecentPreviewCacheEntry(entry, scanType) {
    if (!entry || entry.scanType !== scanType) return false;
    const cachedAt = Number(entry.cachedAt || 0);
    return Number.isFinite(cachedAt) && cachedAt > 0 && Date.now() - cachedAt < 30 * 24 * 60 * 60 * 1000;
  }

  function debounce(fn, delay) {
    let timeout = null;
    return (...args) => {
      clearTrackedTimeout(timeout);
      timeout = trackedSetTimeout(() => {
        if (isContentScriptInactive()) return;
        try {
          fn(...args);
        } catch (error) {
          handleKnownExtensionError(error);
        }
      }, delay);
    };
  }

  function trackRoleSiftEvent(name, detail = {}) {
    if (rolesiftDisposed) return;
    if (name !== "scan_failed" || !hasChromeRuntime()) return;
    const jobChars = jobTextLength(state.currentJob || {});
    chrome.runtime.sendMessage({
      type: "RECORD_SCANNER_FAILURE",
      event: {
        stage: detail.stage || "validation",
        errorCode: detail.code || "RUNTIME_MESSAGE_FAILED",
        sourceUrl: window.location.href,
        provider: window.RoleSiftDomainPolicy?.scannerProviderForUrl?.(window.location.href) || "generic",
        scanType: detail.scanType || state.scanType || "full",
        requestId: state.activeScanRequestId || "",
        jobChars
      }
    }).catch(() => {});
  }

  function getOverlayCss() {
    const logoUrl = extensionAssetUrl("src/assets/brand/rolesift-icon-128.png").replace(/"/g, "%22");
    return `
      :host { all: initial; }
      * { box-sizing: border-box; }
      .rc-root { --rc-ink: #111827; --rc-muted: #66758b; --rc-line: #e3e9f2; --rc-soft: #f5f7fb; --rc-blue: #3465e8; --rc-cyan: #24d9f0; --rc-violet: #7c5cff; --rc-green: #54b883; --rc-amber: #f4c64f; --rc-red: #ef6b6b; --rc-shadow: 0 28px 70px rgba(15,23,42,.24); font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--rc-ink); letter-spacing: 0; }
      .rc-root button:focus-visible { outline: 3px solid rgba(52,101,232,.32); outline-offset: 2px; }
      .rc-root.rc-stable-render .rc-panel,
      .rc-root.rc-stable-render .rc-empty,
      .rc-root.rc-stable-render .rc-loading-steps span,
      .rc-root.rc-stable-render .rc-cache-note,
      .rc-root.rc-stable-render .rc-section,
      .rc-root.rc-stable-render .rc-locked-preview,
      .rc-root.rc-stable-render .rc-validation-card,
      .rc-root.rc-stable-render .rc-upsell-card { animation: none !important; }
      .rc-panel { pointer-events: auto; position: fixed; right: 18px; bottom: 72px; width: 430px; max-width: calc(100vw - 36px); height: min(650px, calc(100vh - 104px)); background: #fff; border: 1px solid #dce6f1; border-radius: 22px; box-shadow: var(--rc-shadow); z-index: 2147483646; overflow: hidden; display: flex; flex-direction: column; animation: rc-overlay-in .22s ease both; transition: box-shadow .18s ease, border-color .18s ease, opacity .18s ease; }
      .rc-panel-expanded { right: 20px; bottom: 20px; width: min(720px, calc(100vw - 40px)); height: min(800px, calc(100vh - 40px)); }
      .rc-panel-head { min-height: 78px; flex: 0 0 auto; display: grid; grid-template-columns: minmax(0, 1fr) minmax(112px, auto) auto; align-items: center; gap: 12px; padding: 14px; border-bottom: 1px solid rgba(255,255,255,.12); background: radial-gradient(circle at 12% 8%, rgba(36,240,245,.18), transparent 34%), radial-gradient(circle at 92% 12%, rgba(124,92,255,.2), transparent 32%), linear-gradient(135deg, #070b1c 0, #101a3a 58%, #152a66 100%); cursor: grab; user-select: none; touch-action: none; }
      .rc-panel-dragging .rc-panel-head { cursor: grabbing; }
      .rc-brand { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 auto; }
      .rc-brand > div { min-width: 0; }
      .rc-shield { --rc-logo-x: -4px; --rc-logo-y: -1px; position: relative; width: 42px; height: 42px; flex: 0 0 42px; display: inline-grid; place-items: center; border-radius: 16px; background: #091126; color: #fff; font-size: 13px; font-weight: 950; overflow: hidden; box-shadow: 0 12px 26px rgba(0,0,0,.18); isolation: isolate; }
      .rc-shield::before, .rc-outline-shield::before, .rc-spinner::before { content: ""; position: absolute; inset: 0; background: transparent url("${logoUrl}") center / 100% 100% no-repeat; transform: translate(var(--rc-logo-x, 0), var(--rc-logo-y, 0)); transform-origin: center; pointer-events: none; }
      .rc-wordmark { display: block; width: 138px; height: 32px; object-fit: contain; object-position: left center; }
      .rc-title { font-size: 15px; font-weight: 950; color: #fff; }
      .rc-subtitle { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: #cbd5e1; margin-top: 3px; }
      .rc-head-status { min-width: 0; max-width: 154px; justify-self: end; align-self: center; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; border: 0; border-radius: 0; background: transparent; color: #e2e8f0; padding: 0 2px; line-height: 1.12; cursor: default; box-shadow: none; }
      .rc-head-status span, .rc-head-status small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rc-head-status span { color: #f8fbff; font-size: 11px; font-weight: 900; letter-spacing: .01em; }
      .rc-head-status small { color: rgba(203,213,225,.76); font-size: 10px; font-weight: 750; }
      .rc-head-actions { display: flex; align-items: center; gap: 7px; flex: 0 0 auto; }
      .rc-size-btn { min-height: 30px; border: 1px solid rgba(255,255,255,.22); border-radius: 999px; background: rgba(255,255,255,.1); color: #fff; padding: 0 10px; font-size: 11px; font-weight: 900; cursor: pointer; transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease, color .16s ease, background-color .16s ease; }
      .rc-size-btn:hover { border-color: rgba(255,255,255,.6); background: rgba(255,255,255,.16); color: #fff; }
      .rc-size-btn:active, .rc-icon-btn:active, .rc-primary:active, .rc-secondary-action:active { transform: translateY(1px) scale(.99); }
      .rc-icon-btn { width: 28px; height: 28px; border: 0; border-radius: 999px; background: rgba(255,255,255,.08); color: #cbd5e1; cursor: pointer; font-size: 18px; }
      .rc-panel-body { min-height: 0; flex: 1 1 auto; overflow-y: auto; padding: 18px 16px 20px; scrollbar-gutter: stable; background: radial-gradient(circle at 12% -8%, rgba(52,101,232,.11), transparent 32%), linear-gradient(180deg, #fff 0, #f5f7fb 100%); }
      .rc-empty { min-height: 248px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: #75839a; gap: 10px; animation: rc-fade-up .22s ease both; }
      .rc-empty h2 { margin: 0; font-size: 15px; color: #172033; }
      .rc-empty p { margin: 0; max-width: 260px; font-size: 12px; line-height: 1.55; }
      .rc-outline-shield { --rc-logo-x: -6px; --rc-logo-y: -1px; position: relative; width: 54px; height: 54px; margin: 0 auto; border: 1px solid rgba(255,255,255,.16); border-radius: 19px; display: grid; place-items: center; color: #fff; background: #091126; box-shadow: 0 12px 24px rgba(15,23,42,.12); font-size: 16px; font-weight: 950; overflow: hidden; isolation: isolate; }
      .rc-spinner { --rc-logo-x: -6px; --rc-logo-y: -1px; position: relative; width: 58px; height: 58px; border: 1px solid rgba(255,255,255,.16); border-radius: 20px; background: #091126; box-shadow: 0 18px 42px rgba(15,23,42,.18); overflow: hidden; isolation: isolate; animation: rc-loader-float 1.7s ease-in-out infinite; }
      .rc-spinner::after { content: ""; position: absolute; inset: 3px; border-radius: 18px; border: 2px solid rgba(255,255,255,.16); border-top-color: rgba(36,240,245,.92); border-right-color: rgba(124,92,255,.74); animation: rc-spinner-ring .85s linear infinite; pointer-events: none; }
      .rc-loading-state { min-height: 330px; padding: 18px 10px; }
      .rc-loading-state h2 { font-size: 18px; }
      .rc-loading-state p { max-width: 360px; }
      .rc-loading-steps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: min(390px, 100%); margin-top: 6px; }
      .rc-loading-steps span { display: flex; align-items: center; gap: 8px; text-align: left; border: 1px solid #dce6f1; border-radius: 13px; background: rgba(255,255,255,.88); padding: 9px 10px; color: #334155; font-size: 11px; font-weight: 850; line-height: 1.25; box-shadow: 0 8px 16px rgba(15,23,42,.04); animation: rc-soft-pop .42s ease both; }
      .rc-loading-steps span::before { content: ""; flex: 0 0 auto; width: 9px; height: 9px; border-radius: 50%; background: linear-gradient(135deg, var(--rc-green), var(--rc-cyan)); box-shadow: 0 0 0 4px rgba(84,184,131,.12); }
      .rc-loading-steps span:nth-child(2) { animation-delay: .08s; }
      .rc-loading-steps span:nth-child(3) { animation-delay: .16s; }
      .rc-loading-steps span:nth-child(4) { animation-delay: .24s; }
      .rc-loading-note { border-radius: 12px; background: #eef7ff; border: 1px solid #d8e9fb; padding: 9px 10px; color: #42526a !important; font-weight: 800; }
      .rc-verdict { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; border-radius: 18px; padding: 16px; margin-bottom: 14px; border: 1px solid #e6edf5; box-shadow: 0 14px 30px rgba(15,23,42,.075); }
      .rc-verdict > div { min-width: 0; }
      .rc-verdict h2 { margin: 4px 0 0; color: #111827; font-size: 30px; line-height: 1; letter-spacing: 0; }
      .rc-verdict p { margin: 7px 0 0; font-size: 12px; line-height: 1.48; color: #526176; overflow-wrap: anywhere; }
      .rc-verdict strong { flex: 0 0 auto; font-size: 30px; line-height: 1; color: #111827; }
      .rc-verdict small { display: block; margin-top: 8px; font-size: 11px; font-weight: 800; color: #66758a; }
      .rc-verdict strong small { display: inline; margin-top: 0; font-size: 12px; color: #8b98aa; }
      .rc-verdict-score { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 2px; min-width: 68px; border: 1px solid rgba(15,23,42,.08); border-radius: 12px; background: rgba(255,255,255,.62); padding: 9px 10px; font-size: 22px !important; }
      .rc-verdict-score span { color: #64748b; font-size: 9px; font-weight: 900; text-transform: uppercase; }
      .rc-verdict-score small { font-size: 10px !important; color: #8b98aa; }
      .rc-verdict-score b { max-width: 88px; color: #334155; font-size: 10px; line-height: 1.15; text-align: right; }
      .rc-verdict-kicker { display: inline-flex; align-items: center; border-radius: 999px; background: rgba(255,255,255,.68); padding: 5px 8px; font-size: 10px; font-weight: 950; text-transform: uppercase; letter-spacing: .03em; color: #172033; }
      .rc-verdict-apply { background: linear-gradient(135deg, #effdf5 0, #f8fffb 100%); border-color: #b9efd1; }
      .rc-verdict-maybe { background: linear-gradient(135deg, #fff9e8 0, #fffdf5 100%); border-color: #f7dc82; }
      .rc-verdict-skip, .rc-verdict-high_risk { background: linear-gradient(135deg, #fff1f1 0, #fffafa 100%); border-color: #f5b4b4; }
      .rc-quick-verdict h2 { font-size: 26px; }
      .rc-quick-section { margin-bottom: 2px; }
      .rc-cache-note { margin: -2px 0 12px; padding: 10px 11px; border: 1px solid #c7e7d2; border-radius: 14px; background: #f0fdf5; color: #197647; font-size: 12px; font-weight: 800; animation: rc-fade-up .22s ease both; }
      .rc-cache-soft { border-color: #d8e2ef; background: #f8fafc; color: #64748b; }
      .rc-cache-warning { border-color: #fde68a; background: #fffaf0; color: #92400e; }
      .rc-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; border-bottom: 0; margin: 0 0 14px; padding: 4px; border-radius: 22px; background: #eef3f8; box-shadow: inset 0 1px 0 rgba(255,255,255,.72); }
      .rc-tabs button { display: inline-flex; min-width: 0; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 999px; background: transparent; padding: 9px 8px; font-size: 12px; font-weight: 800; color: #69778c; cursor: pointer; transition: background-color .16s ease, color .16s ease, box-shadow .16s ease, transform .16s ease; }
      .rc-tabs button:active { transform: scale(.99); }
      .rc-tabs button.active { color: #111827; background: #fff; box-shadow: 0 6px 14px rgba(15,23,42,.08); }
      .rc-tabs button:focus-visible { outline: 3px solid rgba(52,101,232,.24); outline-offset: 2px; }
      .rc-tabs button.rc-tab-locked { color: #7b8799; background: rgba(255,255,255,.34); border: 1px dashed rgba(100,116,139,.2); cursor: help; }
      .rc-tabs button.rc-tab-locked:hover, .rc-tabs button.rc-tab-locked:focus-visible { color: #475569; background: rgba(255,255,255,.78); box-shadow: 0 6px 14px rgba(15,23,42,.06); }
      .rc-tab-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rc-tab-lock { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; }
      .rc-locked-tab-hint { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: -4px 0 14px; border: 1px solid #d8e2ef; border-radius: 14px; background: linear-gradient(135deg, #f8fafc, #fff); padding: 11px; box-shadow: 0 8px 18px rgba(15,23,42,.04); animation: rc-fade-up .2s ease both; }
      .rc-locked-tab-hint p { margin: 4px 0 0; color: #64748b; font-size: 12px; line-height: 1.4; }
      .rc-locked-tab-hint button { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: linear-gradient(135deg, #0b1f4d, #624cf0); color: #fff; padding: 8px 11px; font-size: 11px; font-weight: 900; cursor: pointer; box-shadow: 0 10px 20px rgba(52,101,232,.18); }
      .rc-locked-tab-hint button:focus-visible { outline: 3px solid rgba(52,101,232,.24); outline-offset: 2px; }
      .rc-sr-only { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; margin: -1px !important; overflow: hidden !important; clip: rect(0, 0, 0, 0) !important; white-space: nowrap !important; border: 0 !important; }
      .rc-section { animation: rc-fade-up .24s ease both; }
      .rc-section h3 { margin: 12px 0 9px; color: #8b98aa; font-size: 10px; font-weight: 900; letter-spacing: 0; text-transform: uppercase; }
      .rc-section-heading { display: flex !important; align-items: center; gap: 8px; min-width: 0; color: #172033; line-height: 1.25; }
      .rc-section-heading span { min-width: 0; overflow-wrap: anywhere; }
      h3.rc-section-heading { color: #64748b; }
      .rc-insight-icon { flex: 0 0 auto; display: inline-block; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .rc-icon-small { width: 16px; height: 16px; }
      .rc-icon-tiny { width: 14px; height: 14px; }
      .rc-icon-positive { color: #1f9d63; }
      .rc-icon-warning { color: #d97706; }
      .rc-icon-danger { color: #dc2626; }
      .rc-icon-accent { color: #3465e8; }
      .rc-icon-neutral, .rc-icon-locked { color: #64748b; }
      .rc-icon-button { color: currentColor; }
      .rc-value-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
      .rc-value-grid article, .rc-fit-grid article { min-width: 0; border: 1px solid #e5ebf3; border-radius: 14px; background: rgba(255,255,255,.94); padding: 10px; box-shadow: 0 8px 18px rgba(15,23,42,.04); }
      .rc-value-grid span, .rc-fit-grid span { display: block; color: #8b98aa; font-size: 10px; font-weight: 900; text-transform: uppercase; }
      .rc-value-grid strong, .rc-fit-grid strong { display: block; margin-top: 4px; color: #172033; font-size: 13px; line-height: 1.25; overflow-wrap: anywhere; }
      .rc-value-grid small, .rc-fit-grid small { display: block; margin-top: 5px; color: #64748b; font-size: 11px; line-height: 1.35; }
      .rc-next-step { margin: 0 0 12px; border: 1px solid #d8e7ff; border-radius: 14px; background: #f4f8ff; padding: 11px; box-shadow: 0 8px 18px rgba(52,101,232,.05); }
      .rc-next-step strong { display: block; color: #172033; font-size: 12px; margin-bottom: 5px; }
      .rc-next-step p { margin: 0; color: #405066; font-size: 12px; line-height: 1.45; }
      .rc-blocker-card { border-color: #fde68a; background: #fffaf0; }
      .rc-blocker-card p { margin: 0; color: #614700; font-size: 12px; line-height: 1.45; }
      .rc-profile-vs-job-card p { margin: 0; color: #526176; font-size: 12px; line-height: 1.45; }
      .rc-fit-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 2px 0 14px; }
      .rc-fit-grid .rc-fit-factor { display: flex; align-items: center; gap: 6px; }
      .rc-fit-grid .rc-fit-status { display: flex; align-items: center; gap: 6px; }
      .rc-score-row { display: grid; grid-template-columns: minmax(94px, 112px) minmax(0, 1fr) 30px; gap: 9px; align-items: center; margin: 9px 0; font-size: 12px; color: #506177; }
      .rc-score-row span { min-width: 0; overflow-wrap: anywhere; }
      .rc-bar { height: 6px; background: #edf1f6; border-radius: 999px; overflow: hidden; }
      .rc-bar i { display: block; height: 100%; border-radius: inherit; }
      .rc-score-row strong { text-align: right; color: #172033; }
      .rc-positive { margin-top: 16px; display: flex; gap: 6px; flex-wrap: wrap; }
      .rc-positive h3 { width: 100%; margin-bottom: 2px; }
      .rc-positive span, .rc-tags span { padding: 5px 8px; border-radius: 999px; background: #e9f8f0; color: #197647; font-size: 11px; font-weight: 700; }
      .rc-positive .rc-section-heading span { padding: 0; border-radius: 0; background: transparent; color: inherit; font-size: inherit; font-weight: inherit; }
      .rc-mini-card { margin: 13px 0 4px; padding: 11px; border: 1px solid #e5ebf3; border-radius: 14px; background: rgba(255,255,255,.92); box-shadow: 0 8px 18px rgba(15,23,42,.04); }
      .rc-mini-card strong { display: block; color: #172033; font-size: 12px; margin-bottom: 6px; }
      .rc-mini-card .rc-section-heading, .rc-next-step .rc-section-heading { margin-bottom: 6px; }
      .rc-mini-card p { margin: 0; color: #526176; font-size: 12px; line-height: 1.45; }
      .rc-mini-card ul { margin: 0; padding-left: 17px; color: #526176; font-size: 12px; line-height: 1.5; }
      .rc-tailoring-card { border-color: #bfdbfe; background: #f7fbff; }
      .rc-flag { padding: 12px; border-radius: 12px; margin-bottom: 9px; border: 1px solid #edf1f6; background: #f8fafc; transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease; }
      .rc-flag:hover { transform: translateY(-1px); box-shadow: 0 8px 18px rgba(15,23,42,.06); }
      .rc-flag strong { display: block; color: #172033; font-size: 13px; margin-bottom: 4px; }
      .rc-flag .rc-section-heading { margin-bottom: 5px; }
      .rc-flag p { margin: 0 0 7px; color: #526176; font-size: 12px; line-height: 1.45; }
      .rc-flag span { color: #8996a8; font-size: 10px; font-weight: 800; text-transform: uppercase; }
      .rc-flag-high { border-color: #fecaca; background: #fff5f5; }
      .rc-flag-medium { border-color: #fde68a; background: #fffaf0; }
      .rc-good { display: flex; align-items: center; gap: 7px; padding: 11px; border-radius: 10px; background: #effdf5; color: #197647; font-size: 12px; font-weight: 700; }
      .rc-list { margin: 0; padding-left: 18px; color: #526176; font-size: 12px; line-height: 1.6; }
      .rc-note { margin: 0 0 8px; color: #526176; font-size: 12px; line-height: 1.5; }
      .rc-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
      .rc-tier-extra { display: grid; gap: 9px; margin: 13px 0 14px; }
      .rc-tier-extra article { border: 1px solid #e5ebf3; border-radius: 10px; background: #fbfcfe; padding: 10px; }
      .rc-tier-extra strong { display: block; color: #172033; font-size: 12px; margin-bottom: 5px; }
      .rc-tier-extra .rc-section-heading { margin-bottom: 6px; }
      .rc-tier-extra p { margin: 0; color: #526176; font-size: 12px; line-height: 1.45; }
      .rc-tier-extra article > span { display: block; margin-top: 6px; color: #8b98aa; font-size: 10px; font-weight: 800; text-transform: uppercase; }
      .rc-tier-extra ul { margin: 0; padding-left: 17px; color: #526176; font-size: 12px; line-height: 1.5; }
      .rc-locked-preview { margin: 12px 0; animation: rc-fade-up .24s ease both; }
      .rc-locked-preview h3 { margin: 0 0 8px; color: #8b98aa; font-size: 10px; font-weight: 900; text-transform: uppercase; }
      .rc-locked-preview > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .rc-locked-preview article { min-width: 0; border: 1px dashed #cbd5e1; border-radius: 12px; background: linear-gradient(135deg, #f8fafc, #fff); padding: 10px; }
      .rc-locked-preview .rc-locked-pill { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 7px; border-radius: 999px; background: #eef3f8; color: #64748b; padding: 3px 7px; font-size: 9px; font-weight: 900; text-transform: uppercase; }
      .rc-locked-title { display: flex; align-items: center; gap: 7px; min-width: 0; margin-bottom: 4px; }
      .rc-locked-title strong { min-width: 0; margin: 0 !important; overflow-wrap: anywhere; }
      .rc-locked-preview strong { display: block; color: #172033; font-size: 12px; margin-bottom: 4px; }
      .rc-locked-preview p { margin: 0; color: #64748b; font-size: 11px; line-height: 1.35; }
      .rc-heatmap-list { display: grid; gap: 7px; }
      .rc-heatmap-list div { border: 1px solid #e5ebf3; border-radius: 9px; background: #fff; padding: 8px; }
      .rc-heatmap-list span { display: inline-flex; margin: 0 0 4px; border-radius: 999px; background: #eef3f8; color: #526176; padding: 3px 7px; font-size: 9px; font-weight: 900; text-transform: uppercase; }
      .rc-heatmap-list strong { margin-bottom: 3px; }
      .rc-heatmap-list small { display: block; color: #64748b; font-size: 11px; line-height: 1.35; }
      .rc-deep-dive { display: grid; gap: 9px; margin: 12px 0 14px; }
      .rc-deep-dive article { border: 1px solid #e5ebf3; border-radius: 10px; background: #f8fafc; padding: 10px; }
      .rc-deep-dive strong { display: block; color: #172033; font-size: 12px; margin-bottom: 6px; }
      .rc-deep-dive .rc-section-heading { margin-bottom: 6px; }
      .rc-deep-dive ul { margin: 0; padding-left: 17px; color: #526176; font-size: 12px; line-height: 1.5; }
      .rc-deep-dive p { margin: 5px 0 0; color: #526176; font-size: 12px; line-height: 1.45; }
      .rc-validation-card { margin: 0 0 11px; padding: 12px; border: 1px solid #dbeafe; border-radius: 16px; background: #f7fbff; color: #172033; animation: rc-fade-up .22s ease both; box-shadow: 0 8px 18px rgba(52,101,232,.04); }
      .rc-validation-card.is-complete { border-color: #c7e7d2; background: #f3fcf7; }
      .rc-validation-card strong { display: block; margin-bottom: 8px; color: #172033; font-size: 12px; line-height: 1.35; }
      .rc-validation-card p { margin: 8px 0 0; color: #64748b; font-size: 11px; line-height: 1.4; }
      .rc-feedback-card { margin: 12px 0 14px; background: linear-gradient(135deg, #fffdf5 0, #fff9e8 100%); border-color: #f6d365; box-shadow: 0 14px 28px rgba(146,100,0,.09); }
      .rc-feedback-card > p { margin: -2px 0 10px; color: #7c5f16; }
      .rc-feedback-card-submitted { background: linear-gradient(135deg, #f0fdf4 0, #ecfeff 100%); border-color: rgba(27,191,117,.34); box-shadow: 0 14px 30px rgba(27,191,117,.1); }
      .rc-feedback-card-submitted > p { margin: 7px 0 0; color: #197647; }
      .rc-choice-row { display: flex; flex-wrap: wrap; gap: 7px; }
      .rc-choice-row-wide .rc-choice { flex: 1 1 110px; }
      .rc-choice-row-small .rc-choice { flex: 1 1 auto; min-height: 30px; padding: 0 8px; font-size: 10px; }
      .rc-choice { min-height: 34px; border: 1px solid #dce6f1; border-radius: 999px; background: #fff; color: #526176; padding: 0 11px; font-size: 11px; font-weight: 900; cursor: pointer; transition: transform .16s ease, border-color .16s ease, background-color .16s ease, color .16s ease, box-shadow .16s ease; }
      .rc-choice:hover:not(:disabled) { transform: translateY(-1px); border-color: #111827; color: #111827; box-shadow: 0 7px 16px rgba(15,23,42,.06); }
      .rc-choice.active { background: #111827; border-color: #111827; color: #fff; }
      .rc-feedback-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 10px; }
      .rc-feedback-picker { min-width: 0; border: 1px solid #e5ebf3; border-radius: 10px; background: #f8fafc; padding: 9px; }
      .rc-feedback-picker > span, .rc-feedback-field span { display: block; margin-bottom: 7px; color: #64748b; font-size: 10px; font-weight: 900; text-transform: uppercase; }
      .rc-score-picks { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
      .rc-score-picks button { min-height: 25px; border: 1px solid #dce6f1; border-radius: 7px; background: #fff; color: #526176; font-size: 10px; font-weight: 900; cursor: pointer; transition: background-color .16s ease, color .16s ease, border-color .16s ease; }
      .rc-score-picks button.active { background: #111827; border-color: #111827; color: #fff; }
      .rc-feedback-field { display: block; margin-top: 10px; }
      .rc-feedback-field textarea { width: 100%; resize: vertical; min-height: 54px; border: 1px solid #dce6f1; border-radius: 10px; background: #fff; color: #172033; padding: 9px; font: 12px/1.45 Inter, system-ui, sans-serif; outline: none; }
      .rc-feedback-field textarea:focus { border-color: #111827; box-shadow: 0 0 0 3px rgba(17,24,39,.08); }
      .rc-feedback-submit { margin-top: 11px; }
      .rc-feedback-status { margin: 8px 0 0; color: #197647; font-size: 11px; font-weight: 800; }
      .rc-feedback-status.error { color: #991b1b; }
      .rc-alert { border: 1px solid #fecaca; background: linear-gradient(135deg, #fff5f5 0, #fffafa 100%); border-radius: 16px; padding: 14px; color: #991b1b; font-size: 12px; line-height: 1.45; box-shadow: 0 12px 24px rgba(153,27,27,.06); }
      .rc-alert p { margin: 6px 0 0; color: #7f1d1d; }
      .rc-secondary-action { margin-top: 10px; min-height: 32px; border: 1px solid #fecaca; border-radius: 7px; background: #fff; color: #991b1b; padding: 0 11px; font-weight: 900; cursor: pointer; }
      .rc-secondary-action:hover { border-color: #991b1b; }
      .rc-priority-plan-action { width: 100%; margin-top: 14px; min-height: 42px; }
      .rc-upsell-card { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 12px 0; padding: 12px; border: 1px solid #d8e7ff; border-radius: 16px; background: linear-gradient(135deg, #f4f8ff 0, #fff 100%); box-shadow: 0 12px 24px rgba(52,101,232,.06); animation: rc-fade-up .22s ease both; }
      .rc-upsell-card strong { display: block; color: #172033; font-size: 12px; margin-bottom: 3px; }
      .rc-upsell-copy { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
      .rc-upsell-copy > div { min-width: 0; }
      .rc-upsell-card .rc-section-heading { margin-bottom: 4px; }
      .rc-upsell-card p { margin: 0; color: #526176; font-size: 11px; line-height: 1.4; }
      .rc-upsell-card button { flex: 0 0 auto; min-height: 32px; border: 0; border-radius: 8px; background: #111827; color: #fff; padding: 0 10px; font-size: 11px; font-weight: 900; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
      .rc-scan-controls { position: sticky; bottom: 0; z-index: 2; margin: 18px -16px -20px; padding: 14px 16px 16px; border-top: 1px solid #edf2f7; background: linear-gradient(180deg, rgba(255,255,255,.76), #fff 26%); backdrop-filter: blur(12px); box-shadow: 0 -18px 34px rgba(245,247,251,.88); }
      .rc-limit-inline { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px; margin-bottom: 9px; border: 1px solid #fecaca; border-radius: 9px; background: #fff5f5; color: #991b1b; font-size: 12px; }
      .rc-scan-types { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 9px; }
      .rc-scan-types button { min-width: 0; min-height: 62px; border: 1px solid #dce3ec; background: rgba(255,255,255,.94); border-radius: 14px; padding: 9px 6px; color: #526176; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; transition: transform .16s ease, border-color .16s ease, background-color .16s ease, color .16s ease, box-shadow .16s ease; }
      .rc-scan-types button:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 18px rgba(15,23,42,.06); }
      .rc-scan-types button.active { background: radial-gradient(circle at 14% 10%, rgba(36,240,245,.18), transparent 34%), linear-gradient(135deg, #071126 0, #183ead 62%, #7c5cff 100%); border-color: #111827; color: #fff; box-shadow: 0 12px 24px rgba(49,92,255,.18); }
      .rc-scan-types button:disabled, .rc-primary:disabled { opacity: .5; cursor: not-allowed; }
      .rc-scan-types span { max-width: 100%; font-size: 12px; font-weight: 800; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
      .rc-scan-types em { font-style: normal; max-width: 100%; color: inherit; opacity: .72; font-size: 9px; font-weight: 800; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
      .rc-scan-types small { font-size: 10px; opacity: .78; }
      .rc-primary { width: 100%; min-height: 44px; border: 0; border-radius: 14px; background: radial-gradient(circle at 14% 12%, rgba(36,240,245,.18), transparent 34%), linear-gradient(135deg, #071126 0, #183ead 62%, #7c5cff 100%); color: #fff; font-weight: 950; cursor: pointer; transition: transform .16s ease, box-shadow .16s ease, opacity .16s ease; }
      .rc-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(15,23,42,.13); }
      .rc-meta { margin: 8px 0 0; text-align: center; color: #8b98aa; font-size: 11px; }
      :host(.rolesift-preview-host) { display: block; }
      :host(.rolesift-preview-host) .rc-root { position: relative; width: 100%; height: 100%; }
      :host(.rolesift-preview-host) .rc-panel { position: absolute; right: 18px; bottom: 18px; width: 430px; max-width: min(430px, calc(100% - 36px)); height: min(620px, calc(100% - 36px)); border: 1px solid #d8e1ea; border-radius: 22px; box-shadow: 0 20px 52px rgba(15,23,42,.18); z-index: 3; }
      :host(.rolesift-preview-host) .rc-panel-expanded { top: 16px; right: 16px; bottom: 16px; width: min(650px, calc(100% - 32px)); max-width: calc(100% - 32px); height: auto; }
      @keyframes rc-overlay-in { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
      @keyframes rc-fade-up { from { opacity: 0; transform: translateY(7px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes rc-soft-pop { from { opacity: 0; transform: translateY(4px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
      @keyframes rc-spin { to { transform: rotate(360deg); } }
      @keyframes rc-star-pulse { 0%, 100% { opacity: .72; transform: translate(-50%, -50%) scale(.86) rotate(0deg); } 48% { opacity: 1; transform: translate(-50%, -50%) scale(1.16) rotate(45deg); } }
      @keyframes rc-star-dot-pulse { 0%, 100% { opacity: .72; transform: scale(.86) rotate(0deg); } 48% { opacity: 1; transform: scale(1.16) rotate(45deg); } }
      @keyframes rc-loader-float { 0%, 100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-3px) rotate(2deg); } }
      @keyframes rc-spinner-ring { to { transform: rotate(360deg); } }
      @media (max-width: 900px) { :host(.rolesift-preview-host) .rc-panel, :host(.rolesift-preview-host) .rc-panel-expanded { left: 16px; width: auto; max-width: none; } }
      @media (max-width: 560px) { .rc-panel-head { grid-template-columns: minmax(0, 1fr) auto; } .rc-head-status { display: none; } }
      @media (max-width: 520px) { .rc-panel, .rc-panel-expanded { left: 10px; right: 10px; bottom: 10px; width: auto; max-width: none; height: min(620px, calc(100vh - 20px)); } .rc-value-grid, .rc-fit-grid, .rc-feedback-grid, .rc-locked-preview > div { grid-template-columns: 1fr; } .rc-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); border-radius: 18px; } .rc-tabs button { padding-left: 5px; padding-right: 5px; font-size: 11px; } .rc-locked-tab-hint { align-items: stretch; flex-direction: column; } .rc-locked-tab-hint button { width: 100%; } .rc-upsell-card { align-items: stretch; flex-direction: column; } }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; transition-duration: .01ms !important; } .rc-panel, .rc-empty, .rc-loading-steps span, .rc-cache-note, .rc-section { animation: none !important; } }
    `;
  }
})();
