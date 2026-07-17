(function (root) {
  const SAVED_RESULT_HANDOFF_STATE = "saved_result_handoff";
  const CURRENT_RESULT_STATE = "current_result";
  const STALE_RESULT_STATE = "stale_result";
  const DEFAULT_HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;
  const DEFAULT_HANDOFF_LIMIT = 5;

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

  function settledResult(result = {}) {
    if (!result || typeof result !== "object" || Array.isArray(result)) return null;
    const meta = result.roleSiftMeta || result["role" + "CheckMeta"] || {};
    const scanResultId = cleanId(meta.scanResultId || meta.scan_result_id || "");
    const settlementState = String(meta.settlementState || meta.settlement_state || "").trim().toLowerCase();
    if (!scanResultId || !["saved", "completed", "already_completed"].includes(settlementState)) return null;
    return {
      scanResultId,
      requestId: cleanId(meta.requestId || meta.request_id || ""),
      settlementState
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
      completedAt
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

  const api = {
    CURRENT_RESULT_STATE,
    SAVED_RESULT_HANDOFF_STATE,
    STALE_RESULT_STATE,
    isManualSubmission,
    settledResult,
    resultDeliveryState,
    createSavedResultHandoff,
    mergeSavedResultHandoffs
  };
  root.RoleSiftScanLifecycle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
