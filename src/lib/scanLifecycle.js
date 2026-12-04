(function (root) {
  const SAVED_RESULT_HANDOFF_STATE = "saved_result_handoff";
  const CURRENT_RESULT_STATE = "current_result";
  const STALE_RESULT_STATE = "stale_result";
  const DEFAULT_HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;
  const DEFAULT_HANDOFF_LIMIT = 5;
  const PENDING_SETTLEMENT_CODES = new Set([
    "SCAN_STATUS_PENDING",
    "SCAN_REPAIR_PENDING",
    "SCAN_ALREADY_IN_PROGRESS"
  ]);
  const TERMINAL_SETTLEMENT_STATES = new Set([
    "saved",
    "completed",
    "already_completed",
    "refunded",
    "stale_refunded",
    "not_started"
  ]);
  const POPUP_DEBUG_BOOLEAN_FIELDS = new Set([
    "contentScriptLoaded", "scanButtonClicked", "extractorFunctionCalled", "titleFound", "companyFound",
    "locationFound", "directJobOpenRequired", "directJobOpenIsOptional", "scanUserInitiated",
    "activeTabAvailable", "activeTabInjectionAttempted", "activeTabInjectionSucceeded",
    "runtimeInjectionAttempted", "runtimeInjectionSucceeded", "allFramesInjectionAttempted",
    "pageAccessGranted", "optionalHostPermissionRequired", "optionalHostPermissionRequested",
    "optionalHostPermissionGranted", "injectionRetriedAfterPermission", "manualPasteFallbackShown",
    "scanHistorySaveAttempted", "scanHistorySaveSucceeded", "clipboardPasteAvailable",
    "manualPasteCtaShown", "apiCallAttempted"
  ]);
  const POPUP_DEBUG_NUMBER_FIELDS = new Set(["descriptionLength", "frameResultCount"]);
  const POPUP_DEBUG_ARRAY_FIELDS = new Set([
    "postWaitCandidateClassifications", "rejectionReasons", "contaminationReasons", "finalPayloadKeys"
  ]);
  const POPUP_DEBUG_STRING_FIELDS = new Set([
    "currentUrl", "providerDetected", "directJobUrl", "permissionModel", "injectionErrorCode",
    "injectionErrorMessage", "permissionOrInjectionError", "optionalHostPermissionPattern",
    "finalAutoScanState", "fallbackPrimaryAction", "fallbackSecondaryAction",
    "jobDescriptionUnavailableReason", "confidence", "error"
  ]);
  const POPUP_DEBUG_TRUE_LATCH_FIELDS = new Set([
    "scanButtonClicked", "scanUserInitiated", "activeTabAvailable", "activeTabInjectionAttempted",
    "activeTabInjectionSucceeded", "runtimeInjectionAttempted", "runtimeInjectionSucceeded",
    "allFramesInjectionAttempted", "pageAccessGranted", "optionalHostPermissionRequested",
    "optionalHostPermissionGranted", "injectionRetriedAfterPermission", "manualPasteFallbackShown",
    "backendScanAttempted", "scanHistorySaveAttempted", "scanHistorySaveSucceeded",
    "extractionMessageSent", "extractionResponseReceived", "contentScriptLoaded", "extractorFunctionCalled",
    "apiCallAttempted", "frameResponsesReceived", "topFrameFastPathAttempted", "topFrameFastPathSelected",
    "allFramesFallbackAttempted"
  ]);

  function cleanId(value = "") {
    return String(value || "").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 160);
  }

  function cleanScanType(value = "") {
    const normalized = String(value || "").trim().toLowerCase();
    return ["quick", "full", "deep"].includes(normalized) ? normalized : "full";
  }

  function isManualSubmission(context = {}) {
    return /manual_paste|user_selected_section|selected_text/i.test(String(context.sourceRoute || ""));
  }

  function settlementStatus(response = {}) {
    const source = response && typeof response === "object" && !Array.isArray(response) ? response : {};
    const code = String(source.code || source.error || "").trim().toUpperCase();
    let state = String(
      source.settlementState ||
      source.settlement_state ||
      source.result?.roleSiftMeta?.settlementState ||
      source.result?.roleSiftMeta?.settlement_state ||
      source.result?.["role" + "CheckMeta"]?.settlementState ||
      source.result?.["role" + "CheckMeta"]?.settlement_state ||
      ""
    ).trim().toLowerCase();
    const reconciliationPreflightFailure = source.pendingReconciliation === true && state === "not_started" && source.ok !== true;
    const pending = state === "pending" || PENDING_SETTLEMENT_CODES.has(code) || reconciliationPreflightFailure;
    if (pending && !state) state = "pending";
    const terminal = !pending && Boolean(
      TERMINAL_SETTLEMENT_STATES.has(state) ||
      source.ok === true ||
      source.savedResultHandoff
    );
    return Object.freeze({ state, pending, terminal });
  }

  function settledResult(result = {}) {
    if (!result || typeof result !== "object" || Array.isArray(result)) return null;
    const meta = result.roleSiftMeta || result["role" + "CheckMeta"] || {};
    const scanResultId = cleanId(meta.scanResultId || meta.scan_result_id || "");
    const settlementState = String(meta.settlementState || meta.settlement_state || "").trim().toLowerCase();
    if (!scanResultId || !["saved", "completed", "already_completed"].includes(settlementState)) return null;
    return {
      scanResultId,
      requestId: cleanId(meta.requestId || meta.request_id || ""),
      settlementState,
      jobIdentityFingerprint: cleanId(meta.jobIdentity?.fingerprint || meta.jobIdentityFingerprint || "")
    };
  }

  function resultDeliveryState(contextValid, result = {}) {
    if (contextValid) return CURRENT_RESULT_STATE;
    return settledResult(result) ? SAVED_RESULT_HANDOFF_STATE : STALE_RESULT_STATE;
  }

  function createSavedResultHandoff(input = {}) {
    const rawCompletedAt = Number(input.completedAt);
    const completedAt = Number.isFinite(rawCompletedAt) && rawCompletedAt > 0 ? rawCompletedAt : 0;
    return Object.freeze({
      scanResultId: cleanId(input.scanResultId),
      requestId: cleanId(input.requestId),
      userId: cleanId(input.userId),
      scanType: cleanScanType(input.scanType),
      creditsCharged: Math.max(0, Number(input.creditsCharged || 0)),
      completedAt,
      jobIdentityFingerprint: cleanId(input.jobIdentityFingerprint || input.jobIdentity?.fingerprint || "")
    });
  }

  function mergeSavedResultHandoffs(existing = [], candidate = null, options = {}) {
    const now = Math.max(0, Number(options.now || Date.now()));
    const ttlMs = Math.max(1, Number(options.ttlMs || DEFAULT_HANDOFF_TTL_MS));
    const limit = Math.max(1, Number(options.limit || DEFAULT_HANDOFF_LIMIT));
    const candidates = [...(Array.isArray(existing) ? existing : []), ...(candidate ? [candidate] : [])]
      .map(createSavedResultHandoff)
      .filter((item) => item.scanResultId && item.userId && item.completedAt > now - ttlMs)
      .sort((a, b) => b.completedAt - a.completedAt);
    const byScanResultId = new Map();
    for (const item of candidates) {
      const latest = byScanResultId.get(item.scanResultId);
      if (!latest) {
        byScanResultId.set(item.scanResultId, item);
        continue;
      }
      byScanResultId.set(item.scanResultId, createSavedResultHandoff({
        ...latest,
        creditsCharged: Math.max(latest.creditsCharged, item.creditsCharged)
      }));
    }
    return [...byScanResultId.values()].slice(0, limit);
  }

  function popupDebugEventPayload(event, details = {}) {
    const source = details && typeof details === "object" && !Array.isArray(details) ? details : {};
    const payload = { event: String(event || "").slice(0, 120) };
    for (const [key, value] of Object.entries(source)) {
      if (POPUP_DEBUG_BOOLEAN_FIELDS.has(key)) {
        payload[key] = Boolean(value);
      } else if (POPUP_DEBUG_NUMBER_FIELDS.has(key)) {
        const numeric = Number(value);
        payload[key] = Number.isFinite(numeric) ? numeric : 0;
      } else if (POPUP_DEBUG_ARRAY_FIELDS.has(key)) {
        payload[key] = Array.isArray(value) ? value.slice(0, key === "finalPayloadKeys" ? 200 : 12) : [];
      } else if (POPUP_DEBUG_STRING_FIELDS.has(key)) {
        payload[key] = String(value || "").slice(0, 500);
      }
    }
    return payload;
  }

  function mergePopupDebugStage(previous = {}, next = {}) {
    const prior = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {};
    const update = next && typeof next === "object" && !Array.isArray(next) ? next : {};
    const merged = { ...prior, ...update };
    for (const key of POPUP_DEBUG_TRUE_LATCH_FIELDS) {
      if (prior[key] === true && update[key] === false) merged[key] = true;
    }
    return merged;
  }

  const api = {
    CURRENT_RESULT_STATE,
    SAVED_RESULT_HANDOFF_STATE,
    STALE_RESULT_STATE,
    isManualSubmission,
    settlementStatus,
    settledResult,
    resultDeliveryState,
    createSavedResultHandoff,
    mergeSavedResultHandoffs,
    popupDebugEventPayload,
    mergePopupDebugStage
  };
  root.RoleSiftScanLifecycle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
