(function () {
  const root = typeof self !== "undefined" ? self : globalThis;

  const POPUP_PATHS = new Set([
    "/src/popup/popup.html"
  ]);
  const OPTIONS_PATHS = new Set([
    "/src/options/options.html"
  ]);

  const POPUP_MESSAGE_TYPES = new Set([
    "GET_BOOTSTRAP",
    "REFRESH_ACCOUNT_STATUS",
    "GET_PROFILE",
    "GET_CREDITS",
    "GET_ACTIVE_TAB_CONTEXT",
    "GET_PENDING_MANUAL_SELECTION",
    "GET_PENDING_SCAN",
    "REMEMBER_PENDING_SCAN",
    "CLEAR_PENDING_SCAN",
    "ACK_SAVED_SCAN_HANDOFF",
    "RECORD_SCANNER_FAILURE",
    "AUTH_LOGOUT",
    "START_EXTENSION_AUTH_FLOW",
    "SCAN_JOB"
  ]);

  const OPTIONS_MESSAGE_TYPES = new Set([
    "GET_BOOTSTRAP",
    "REFRESH_ACCOUNT_STATUS",
    "GET_PROFILE",
    "SAVE_PROFILE",
    "SET_BACKEND_URL",
    "GET_CREDITS",
    "RESET_LOCAL_DATA",
    "AUTH_LOGOUT",
    "START_EXTENSION_AUTH_FLOW",
    "TEST_BACKEND_CONNECTION"
  ]);

  const JOB_CONTENT_SCRIPT_MESSAGE_TYPES = new Set([
    "GET_BOOTSTRAP",
    "SCAN_JOB",
    "GET_PENDING_SCAN",
    "REMEMBER_PENDING_SCAN",
    "CLEAR_PENDING_SCAN",
    "SUBMIT_SCAN_FEEDBACK",
    "ACK_SAVED_SCAN_HANDOFF",
    "ROLESIFT_JOB_CONTEXT_CHANGED",
    "RECORD_SCANNER_FAILURE"
  ]);

  const SITE_BRIDGE_MESSAGE_TYPES = new Set([
    "SYNC_SITE_PROFILE_CONTEXT"
  ]);

  function authorizeMessage(message, sender = {}, options = {}) {
    const type = sanitizeMessageType(message?.type);
    if (!type) {
      return deny("MISSING_MESSAGE_TYPE", "Missing message type.", sender, options);
    }

    const context = senderContext(sender, options.runtimeId);
    const allowed = allowedMessageTypesForContext(context);
    if (allowed?.has(type)) {
      return { ok: true, context };
    }
    if (context.kind === "site_bridge" && isSupportedJobContentUrl(parseUrl(context.url)) && JOB_CONTENT_SCRIPT_MESSAGE_TYPES.has(type)) {
      return {
        ok: true,
        context: {
          ...context,
          kind: "job_content_script"
        }
      };
    }

    return deny(
      "MESSAGE_NOT_ALLOWED",
      "This extension context is not allowed to send that message.",
      sender,
      options,
      context
    );
  }

  function allowedMessageTypesForContext(context) {
    if (context.kind === "popup") return POPUP_MESSAGE_TYPES;
    if (context.kind === "options") return OPTIONS_MESSAGE_TYPES;
    if (context.kind === "job_content_script") return JOB_CONTENT_SCRIPT_MESSAGE_TYPES;
    if (context.kind === "site_bridge") return SITE_BRIDGE_MESSAGE_TYPES;
    return null;
  }

  function senderContext(sender = {}, runtimeId = "") {
    const ownRuntimeId = String(runtimeId || root.chrome?.runtime?.id || "").trim();
    if (sender.id && ownRuntimeId && sender.id !== ownRuntimeId) {
      return { kind: "external", url: safeSenderUrl(sender) };
    }

    const url = parseUrl(safeSenderUrl(sender));
    if (!url) return { kind: "unknown", url: "" };

    if (url.protocol === "chrome-extension:" && (!ownRuntimeId || url.hostname === ownRuntimeId)) {
      if (POPUP_PATHS.has(url.pathname)) return { kind: "popup", url: url.toString() };
      if (OPTIONS_PATHS.has(url.pathname)) return { kind: "options", url: url.toString() };
      return { kind: "extension_page", url: url.toString() };
    }

    if (!sender.tab?.id) return { kind: "unknown", url: url.toString() };
    if (isTrustedSiteBridgeUrl(url)) return { kind: "site_bridge", url: url.toString(), tabId: sender.tab.id };
    if (isSupportedJobContentUrl(url)) return { kind: "job_content_script", url: url.toString(), tabId: sender.tab.id };
    return { kind: "content_script", url: url.toString(), tabId: sender.tab.id };
  }

  function safeSenderUrl(sender = {}) {
    return String(sender.url || sender.origin || sender.documentUrl || sender.tab?.url || "").trim();
  }

  function isTrustedSiteBridgeUrl(url) {
    const origin = url.origin.replace(/\/$/, "");
    return origin === "https://rolesift.com" ||
      origin === "https://www.rolesift.com" ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  }

  function isSupportedJobContentUrl(url) {
    if (!url) return false;
    const policy = root.RoleSiftDomainPolicy?.getScanModeForUrl?.(url.toString());
    if (policy) return policy.scanMode === root.RoleSiftDomainPolicy.SCAN_MODES.approvedDirect;
    return /^https:\/\/(www\.)?rolesift\.com\//i.test(url.toString()) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url.toString());
  }

  function isUserInvokedUniversalJobContentUrl(url) {
    return isSupportedJobContentUrl(url);
  }

  function sanitizeMessageType(type) {
    if (typeof type !== "string") return "";
    const rawType = String(type || "");
    if (!/^[A-Z0-9_:-]{1,80}$/.test(rawType)) return "";
    return rawType;
  }

  function scanContextTarget(message = {}, sender = {}, context = {}) {
    const claimed = message?.scanContext && typeof message.scanContext === "object"
      ? message.scanContext
      : {};
    const senderOwnsJobDocument = context?.kind === "job_content_script";
    const rawTabId = senderOwnsJobDocument ? sender?.tab?.id : claimed.tabId;
    const rawFrameId = senderOwnsJobDocument ? sender?.frameId : claimed.frameId;
    const tabId = Number(rawTabId);
    const frameId = Number(rawFrameId);
    return {
      tabId: Number.isFinite(tabId) && tabId > 0 ? tabId : 0,
      frameId: Number.isFinite(frameId) && frameId >= 0 ? frameId : 0,
      binding: senderOwnsJobDocument ? "sender_job_document" : "trusted_extension_context"
    };
  }

  function parseUrl(value) {
    try {
      return value ? new URL(value) : null;
    } catch {
      return null;
    }
  }

  function deny(code, error, sender, options, context = null) {
    return {
      ok: false,
      context: context || senderContext(sender, options.runtimeId),
      response: { ok: false, code, error }
    };
  }

  root.RoleSiftMessageSecurity = {
    authorizeMessage,
    senderContext,
    allowedMessageTypesForContext,
    isTrustedSiteBridgeUrl,
    isSupportedJobContentUrl,
    isUserInvokedUniversalJobContentUrl,
    scanContextTarget
  };
})();
