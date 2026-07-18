const { getAuthenticatedUser, requireAccountEntitlement } = require("./scan-access");
const { recordConsent } = require("./supabase-db");
const {
  MAX_CV_UPLOAD_BYTES,
  extractTextFromCvFile,
  diagnoseCvFileExtraction
} = require("./cv-file-text");
const {
  MAX_EXTRACTION_INPUT_CHARS,
  extractJobFitProfile
} = require("./job-fit-profile-utils");
const { enforceRateLimit } = require("./rate-limit");
const {
  extractJobFitProfileWithAI,
  profileAIAvailable,
  shouldUseProfileAI
} = require("./profile-extraction-ai");
const { allowedCorsOrigin } = require("./cors");

const MAX_BODY_BYTES = 8_000_000;
const MIN_PASTED_CV_CHARS = 80;
const MIN_UPLOADED_CV_CHARS = 500;
const MIN_PARTIAL_UPLOADED_CV_CHARS = 250;
const CV_PROCESSING_CONSENT_TEXT = "I understand that my CV/profile text will be sent to OpenAI API server-side to extract factual CV details for a structured job-fit profile.";
const CONSENT_VERSION = "2026-05-05";
const PROFILE_EXTRACTION_ROUTE_VERSION = "pdf-extraction-debug-v3";

async function handleExtractProfile(req, res) {
  setCorsHeaders(req, res);
  let parsedBody = null;

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, {
      ok: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Method not allowed.",
      ...routeDebugPayload("method_rejected")
    });
    return;
  }

  try {
    if (!(await enforceRateLimit(req, res, {
      namespace: "extract-profile:ip",
      windowMs: 10 * 60_000,
      max: 30
    }))) return;
    const user = await getAuthenticatedUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "extract-profile:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 10
    }))) return;
    await requireAccountEntitlement(user, user.accessToken);

    const body = parseExtractionBody(req, await readRequestBody(req));
    parsedBody = body;
    if (body.processing_consent !== true && body.processingConsent !== true) {
      sendJson(res, 400, {
        ok: false,
        error: "CV_PROCESSING_CONSENT_REQUIRED",
        message: "Please confirm you understand how your CV/profile text will be processed before continuing.",
        ...routeDebugPayload("consent_required")
      });
      return;
    }
    const input = await extractProfileInput(body);
    const cvText = normaliseCvText(input.text);
    const cvCharacterCount = getCvCharacterCount(cvText);
    const textQuality = input.diagnostics?.readability || null;
    if (input.upload && textQuality?.status === "failed") {
      const fileErrorCode = pdfTextFallbackErrorCode(input.diagnostics);
      sendJson(res, 400, {
        ok: false,
        error: "CV_FILE_UNREADABLE",
        errorCode: fileErrorCode,
        cv_file_error_code: fileErrorCode,
        fallback: "paste_cv_text",
        message: "We could not read enough useful text from this CV. Please paste your CV text manually, upload a TXT version, try a simpler text-based PDF, or choose another file.",
        ...routeDebugPayload("pdf_quality_failed", input.diagnostics, fileErrorCode),
        extraction_text_quality: extractionTextQuality(input.diagnostics, cvCharacterCount),
        extraction_diagnostics: safeExtractionDiagnostics(input.diagnostics)
      });
      return;
    }
    const minCharacters = input.upload ? MIN_UPLOADED_CV_CHARS : MIN_PASTED_CV_CHARS;
    const usablePartialUpload = Boolean(
      input.upload &&
      textQuality?.status !== "failed" &&
      cvCharacterCount >= MIN_PARTIAL_UPLOADED_CV_CHARS &&
      Number(textQuality?.qualityScore || 0) >= 30
    );
    if (cvCharacterCount < minCharacters && !usablePartialUpload) {
      const fileErrorCode = input.upload ? pdfTextFallbackErrorCode(input.diagnostics) : "";
      sendJson(res, 400, {
        ok: false,
        error: input.upload ? "CV_FILE_UNREADABLE" : "CV_TEXT_REQUIRED",
        ...(input.upload ? {
          errorCode: fileErrorCode,
          cv_file_error_code: fileErrorCode,
          fallback: "paste_cv_text"
        } : {}),
        message: input.upload ? "We could not read enough text from this CV. Please upload a simpler PDF/TXT version or paste your CV text manually." : "Paste at least a short redacted CV or profile summary before extracting.",
        ...routeDebugPayload(input.upload ? "cv_text_too_short_after_extraction" : "pasted_text_too_short", input.diagnostics, fileErrorCode)
      });
      return;
    }
    if (cvCharacterCount > MAX_EXTRACTION_INPUT_CHARS) {
      const tooLongMessage = input.upload
        ? `Your extracted CV/profile text is too long. Please shorten it or upload a shorter CV. Current extracted length: ${cvCharacterCount} characters. Maximum: ${MAX_EXTRACTION_INPUT_CHARS}.`
        : `Your pasted CV/profile text is too long. Please shorten it before extracting. Current length: ${cvCharacterCount} characters. Maximum: ${MAX_EXTRACTION_INPUT_CHARS}.`;
      sendJson(res, 413, {
        ok: false,
        error: "CV_TEXT_TOO_LONG",
        ...routeDebugPayload(input.upload ? "extracted_text_too_long" : "pasted_text_too_long", input.diagnostics),
        validationTarget: input.upload ? "extracted_text" : "pasted_text",
        extractedTextLength: cvCharacterCount,
        maxCharacters: MAX_EXTRACTION_INPUT_CHARS,
        message: tooLongMessage
      });
      return;
    }

    const extracted = await extractProfileForRequest(cvText, input.diagnostics);
    const warnings = [
      ...input.warnings,
      ...extracted.warnings
    ];
    maybeLogCvExtractionDiagnostics({
      input,
      body,
      cvText,
      cvCharacterCount,
      extracted
    });
    await recordConsent(req, {
      consentType: "cv_processing_consent",
      consentVersion: body.consent_version || body.consentVersion || CONSENT_VERSION,
      consentText: body.consent_text || body.consentText || CV_PROCESSING_CONSENT_TEXT,
      source: input.source
    });
    sendJson(res, 200, {
      ok: true,
      ...routeDebugPayload(input.upload ? `pdf_quality_${textQuality?.status || "unknown"}` : "pasted_text_extracted", input.diagnostics),
      profile: extracted.profile,
      warnings,
      quality: responseQuality(extracted.quality, cvCharacterCount),
      extraction_text_quality: extractionTextQuality(input.diagnostics, cvCharacterCount),
      profile_quality: extracted.quality || null,
      extraction_engine: extracted.engine || "local",
      raw_cv_stored: false,
      upload: input.upload,
      message: extracted.engine === "openai"
        ? "Review the extracted profile before saving. RoleSift sent the CV/profile text to OpenAI API server-side for extraction and has not stored the original CV."
        : "Review the extracted profile before saving. RoleSift has not stored your original CV."
    });
  } catch (error) {
    maybeLogCvExtractionFailure({ body: parsedBody, error });
    const statusCode = allowedErrorStatus(error.statusCode);
    const extractionErrorCode = error?.code === "CV_FILE_UNREADABLE" ? pdfTextFallbackErrorCode(error.diagnostics) : "";
    sendJson(res, statusCode, {
      ok: false,
      error: profileExtractionErrorCode(error, statusCode),
      ...(extractionErrorCode ? {
        errorCode: extractionErrorCode,
        cv_file_error_code: extractionErrorCode,
        fallback: "paste_cv_text"
      } : {}),
      message: profileExtractionErrorMessage(error, statusCode),
      ...routeDebugPayload(error?.diagnostics ? "profile_extraction_error_with_diagnostics" : "profile_extraction_error", error?.diagnostics, extractionErrorCode),
      ...(error?.diagnostics ? {
        extraction_text_quality: extractionTextQuality(error.diagnostics, error.diagnostics?.extractedTextLengthAfterCleaning || error.diagnostics?.normalisedLength || 0),
        extraction_diagnostics: safeExtractionDiagnostics(error.diagnostics)
      } : {})
    });
  }
}

async function handleExtractProfileDiagnostics(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (!diagnosticsEndpointEnabled()) {
    sendJson(res, 404, {
      ok: false,
      error: "NOT_FOUND",
      message: "Not found.",
      ...routeDebugPayload("diagnostics_disabled")
    });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, {
      ok: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Method not allowed.",
      ...routeDebugPayload("diagnostics_method_rejected")
    });
    return;
  }

  try {
    const body = parseExtractionBody(req, await readRequestBody(req));
    if (!body.file || typeof body.file !== "object" || Array.isArray(body.file)) {
      sendJson(res, 400, {
        ok: false,
        error: "CV_FILE_REQUIRED",
        message: "Upload a CV file to run extraction diagnostics.",
        ...routeDebugPayload("diagnostics_file_required")
      });
      return;
    }
    const diagnostic = await diagnoseCvFileExtraction(body.file, {
      includePreview: diagnosticsPreviewEnabled()
    });
    sendJson(res, diagnostic.ok ? 200 : 400, {
      ok: diagnostic.ok,
      ...routeDebugPayload(diagnostic.ok ? "diagnostics_complete" : "diagnostics_failed", {
        parser: diagnostic.selectedParser,
        readability: {
          status: diagnostic.finalQualityStatus,
          reason: diagnostic.finalFailureReason
        },
        parserAttempts: diagnostic.parserAttempts,
        attemptedParsers: Array.from(new Set((diagnostic.parserAttempts || []).map((attempt) => attempt.parserName).filter(Boolean)))
      }),
      diagnostic
    });
  } catch (error) {
    const statusCode = allowedErrorStatus(error.statusCode);
    sendJson(res, statusCode, {
      ok: false,
      error: error.code || "CV_EXTRACTION_DIAGNOSTIC_ERROR",
      message: diagnosticErrorMessage(error, statusCode),
      ...routeDebugPayload("diagnostics_error", error?.diagnostics)
    });
  }
}

async function extractProfileInput(body) {
  if (body.file && typeof body.file === "object" && !Array.isArray(body.file)) {
    const extracted = await extractTextFromCvFile(body.file);
    return {
      text: cleanText(extracted.text),
      warnings: extracted.warnings || [],
      diagnostics: extracted.diagnostics || null,
      source: "profile_file_extraction",
      upload: {
        ...safeUploadFileNameDiagnostics(body.file.name || body.file.file_name || body.file.filename || ""),
        fileType: String(body.file.type || body.file.mime_type || body.file.mimeType || ""),
        fileSizeBytes: Number(body.file.size || body.file.size_bytes || body.file.fileSizeBytes || 0) || null,
        raw_cv_stored: false
      }
    };
  }
  return {
    text: cleanText(body.cv_text || body.cvText || body.profile_text || body.profileText || ""),
    warnings: [],
    diagnostics: null,
    source: "profile_extraction",
    upload: null
  };
}

async function extractProfileForRequest(cvText, diagnostics = {}) {
  if (shouldUseProfileAI() && profileAIAvailable()) {
    return extractJobFitProfileWithAI(cvText, {
      extractionQuality: diagnostics?.readability || null
    });
  }

  const extracted = extractJobFitProfile(cvText);
  const warnings = [...(extracted.warnings || [])];
  if (shouldUseProfileAI() && !profileAIAvailable()) {
    warnings.push("AI profile extraction is not configured on this backend, so local extraction was used.");
  }
  return {
    ...extracted,
    warnings,
    engine: "local",
    diagnostics: {
      modelResponseParseSuccess: null
    }
  };
}

function allowedErrorStatus(statusCode) {
  if ([400, 401, 403, 413, 415, 502, 503].includes(Number(statusCode))) return Number(statusCode);
  return 500;
}

function profileExtractionErrorCode(error, statusCode) {
  if (statusCode === 401) return "AUTHENTICATION_REQUIRED";
  return error.code || (statusCode >= 500 ? "PROFILE_EXTRACTION_ERROR" : "PROFILE_EXTRACTION_REQUEST_ERROR");
}

function profileExtractionErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before extracting a job-fit profile.";
  if (statusCode >= 500 && error.exposeMessage) return error.message || "Could not extract a job-fit profile from that input.";
  if (statusCode >= 500) return "Could not extract a job-fit profile from that input.";
  return error.message || "Could not extract a job-fit profile from that input.";
}

function parseExtractionBody(req, bodyBuffer) {
  const contentType = String(req.headers["content-type"] || "");
  if (/multipart\/form-data/i.test(contentType)) return parseMultipartBody(bodyBuffer, contentType);
  return parseJsonBody(bodyBuffer.toString("utf8"));
}

function parseJsonBody(text) {
  try {
    const data = text ? JSON.parse(text) : {};
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      const error = new Error("Request body must be a JSON object.");
      error.statusCode = 400;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.statusCode) throw error;
    const invalid = new Error("Request body must be valid JSON.");
    invalid.statusCode = 400;
    throw invalid;
  }
}

function parseMultipartBody(buffer, contentType) {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundary = boundaryMatch?.[1] || boundaryMatch?.[2] || "";
  if (!boundary) {
    const error = new Error("Multipart upload boundary is missing.");
    error.statusCode = 400;
    throw error;
  }
  const body = {};
  const delimiter = Buffer.from(`--${boundary}`);
  for (const rawPart of splitBuffer(buffer, delimiter)) {
    const part = trimMultipartBoundaryPart(rawPart);
    if (!part.length) continue;
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd < 0) continue;
    const headerText = part.subarray(0, headerEnd).toString("utf8");
    let content = part.subarray(headerEnd + 4);
    if (content.length >= 2 && content[content.length - 2] === 13 && content[content.length - 1] === 10) {
      content = content.subarray(0, content.length - 2);
    }
    const disposition = headerText.match(/content-disposition:\s*form-data;([^\r\n]+)/i)?.[1] || "";
    const fieldName = disposition.match(/name="([^"]+)"/i)?.[1] || "";
    const fileName = disposition.match(/filename="([^"]*)"/i)?.[1] || "";
    const mimeType = headerText.match(/content-type:\s*([^\r\n]+)/i)?.[1]?.trim() || "";
    if (!fieldName) continue;
    if (fileName || ["file", "cv", "cvFile"].includes(fieldName)) {
      body.file = {
        name: fileName || "uploaded-cv",
        type: mimeType,
        size: content.length,
        data_base64: content.toString("base64")
      };
    } else {
      body[fieldName] = content.toString("utf8").trim();
    }
  }
  body.processing_consent = booleanFormValue(body.processing_consent ?? body.processingConsent ?? body.processing_consent_checked);
  return body;
}

function splitBuffer(buffer, delimiter) {
  const parts = [];
  let start = 0;
  let index = buffer.indexOf(delimiter, start);
  while (index !== -1) {
    if (index > start) parts.push(buffer.subarray(start, index));
    start = index + delimiter.length;
    index = buffer.indexOf(delimiter, start);
  }
  if (start < buffer.length) parts.push(buffer.subarray(start));
  return parts;
}

function trimMultipartBoundaryPart(part) {
  let start = 0;
  let end = part.length;
  while (start < end && (part[start] === 13 || part[start] === 10 || part[start] === 45)) start += 1;
  while (end > start && (part[end - 1] === 13 || part[end - 1] === 10 || part[end - 1] === 45)) end -= 1;
  return part.subarray(start, end);
}

function booleanFormValue(value) {
  if (value === true) return true;
  const cleanValue = String(value || "").trim().toLowerCase();
  return ["true", "1", "yes", "on"].includes(cleanValue);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        const error = new Error(`CV upload payload is too large. Upload a ${Math.round(MAX_CV_UPLOAD_BYTES / (1024 * 1024))}MB PDF, DOCX, or TXT file, or paste a shorter profile summary.`);
        error.statusCode = 413;
        error.code = "CV_UPLOAD_PAYLOAD_TOO_LARGE";
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function cleanText(value) {
  return normaliseCvText(value);
}

function normaliseCvText(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getCvCharacterCount(text) {
  return String(text || "").length;
}

function responseQuality(quality = {}, extractedTextLength = 0) {
  const lowQuality = Boolean(quality.lowQuality);
  return {
    status: lowQuality ? "low" : "good",
    warnings: Array.isArray(quality.warnings) ? quality.warnings : [],
    fieldsPopulatedCount: Number(quality.fieldsPopulatedCount || 0),
    arraysPopulatedCount: Number(quality.arraysPopulatedCount || 0),
    extractedTextLength: Number(extractedTextLength || 0)
  };
}

function extractionTextQuality(diagnostics = {}, extractedTextLength = 0) {
  const readability = diagnostics?.readability || {};
  return {
    status: readability.status || "unknown",
    reason: readability.reason || "",
    warnings: Array.isArray(readability.warnings) ? readability.warnings : [],
    qualityScore: Number.isFinite(Number(readability.qualityScore)) ? Number(readability.qualityScore) : null,
    extractedTextLength: Number(extractedTextLength || diagnostics?.extractedTextLengthAfterCleaning || 0),
    wordCount: Number(readability.wordCount || readability.tokenCount || 0),
    meaningfulLineCount: Number(readability.meaningfulLineCount || 0),
    cvSignalCount: Number(readability.cvSignalCount || 0),
    sectionHintsFound: Array.isArray(readability.sectionHintsFound) ? readability.sectionHintsFound : [],
    attemptedParsers: Array.isArray(diagnostics?.attemptedParsers) ? diagnostics.attemptedParsers : [],
    parser: diagnostics?.parser || null,
    parserMode: diagnostics?.parserMode || null,
    pages: diagnostics?.pages || null
  };
}

function safeExtractionDiagnostics(diagnostics = {}) {
  const readability = diagnostics?.readability || {};
  return {
    selectedParser: diagnostics?.parser || null,
    parserMode: diagnostics?.parserMode || null,
    pages: diagnostics?.pages || null,
    attemptedParsers: Array.isArray(diagnostics?.attemptedParsers) ? diagnostics.attemptedParsers : [],
    parserAttempts: Array.isArray(diagnostics?.parserAttempts) ? diagnostics.parserAttempts : [],
    rawTextLength: Number(diagnostics?.rawLength || diagnostics?.extractedTextLengthBeforeCleaning || 0),
    normalisedTextLength: Number(diagnostics?.normalisedLength || diagnostics?.extractedTextLengthAfterCleaning || 0),
    wordCount: Number(readability.wordCount || readability.tokenCount || diagnostics?.wordCount || 0),
    uniqueWordCount: Number(readability.uniqueWordCount || 0),
    qualityScore: Number.isFinite(Number(readability.qualityScore ?? diagnostics?.qualityScore)) ? Number(readability.qualityScore ?? diagnostics?.qualityScore) : null,
    qualityStatus: readability.status || diagnostics?.qualityStatus || null,
    failureReason: readability.reason || diagnostics?.parserError || "",
    sectionHintsFound: Array.isArray(readability.sectionHintsFound) ? readability.sectionHintsFound : [],
    alphaRatio: Number.isFinite(Number(readability.alphaRatio || readability.alphabeticRatio)) ? Number(readability.alphaRatio || readability.alphabeticRatio) : null,
    alphanumericRatio: Number.isFinite(Number(readability.alphanumericRatio)) ? Number(readability.alphanumericRatio) : null,
    digitRatio: Number.isFinite(Number(readability.digitRatio)) ? Number(readability.digitRatio) : null,
    symbolRatio: Number.isFinite(Number(readability.noiseRatio)) ? Number(readability.noiseRatio) : null,
    whitespaceRatio: Number.isFinite(Number(readability.whitespaceRatio)) ? Number(readability.whitespaceRatio) : null,
    lineBreakCount: Number(readability.lineBreakCount || 0),
    lineCount: Number(readability.lineCount || 0),
    averageLineLength: Number(readability.averageLineLength || 0),
    singleCharacterLineCount: Number(readability.singleCharacterLineCount || 0),
    repeatedCharacterScore: Number.isFinite(Number(readability.repeatedCharacterScore || readability.repeatedJunkRatio)) ? Number(readability.repeatedCharacterScore || readability.repeatedJunkRatio) : null,
    failedChecks: Array.isArray(readability.failedChecks) ? readability.failedChecks : [],
    warningChecks: Array.isArray(readability.warningChecks) ? readability.warningChecks : [],
    finalReason: readability.finalReason || readability.reason || diagnostics?.parserError || ""
  };
}

function routeDebugPayload(stage = "unknown", diagnostics = {}, frontendErrorCode = "") {
  const extractionDebug = extractionDebugSummary(diagnostics, stage, frontendErrorCode);
  return {
    routeVersion: PROFILE_EXTRACTION_ROUTE_VERSION,
    debugStage: extractionDebug.debugStage,
    frontendErrorCode: extractionDebug.frontendErrorCode,
    debug_enabled: diagnosticsPreviewEnabled(),
    extraction_debug: extractionDebug
  };
}

function extractionDebugSummary(diagnostics = {}, stage = "unknown", frontendErrorCode = "") {
  const safe = safeExtractionDiagnostics(diagnostics || {});
  const attemptedParsers = Array.isArray(safe.attemptedParsers) ? safe.attemptedParsers : [];
  const parserAttempts = Array.isArray(safe.parserAttempts) ? safe.parserAttempts : [];
  return {
    routeVersion: PROFILE_EXTRACTION_ROUTE_VERSION,
    debugStage: stage,
    parserAttemptsCount: parserAttempts.length || attemptedParsers.length,
    attemptedParsers,
    selectedParser: safe.selectedParser || null,
    qualityStatus: safe.qualityStatus || null,
    qualityScore: safe.qualityScore,
    failureReason: safe.failureReason || safe.finalReason || "",
    wordCount: safe.wordCount,
    normalisedLength: safe.normalisedTextLength,
    sectionHintsFound: safe.sectionHintsFound || [],
    frontendErrorCode: frontendErrorCode || frontendErrorCodeForExtractionFailure(safe)
  };
}

function frontendErrorCodeForExtractionFailure(diagnostics = {}) {
  const status = String(diagnostics?.qualityStatus || "").toLowerCase();
  const reason = String(diagnostics?.failureReason || diagnostics?.finalReason || "").toLowerCase();
  const attemptsText = JSON.stringify(diagnostics?.parserAttempts || diagnostics?.attemptedParsers || []).toLowerCase();
  if (/parser_unavailable|module|import|cannot find|not found/.test(attemptsText)) return "parser_unavailable";
  if (status === "partial") return "partial_extraction";
  if (/fragmented/.test(reason)) return "failed_fragmented";
  if (/binary|corrupt|xml|base64/.test(reason)) return "failed_corrupt";
  if (/too_little|unreadable|empty/.test(reason)) return "failed_unreadable";
  if (status === "failed") return "failed_unreadable";
  if (status === "good") return "good";
  return "unknown";
}

function pdfTextFallbackErrorCode(diagnostics = {}) {
  const safe = safeExtractionDiagnostics(diagnostics || {});
  const reason = String(safe.failureReason || safe.finalReason || "").toLowerCase();
  if (/fragmented|binary|corrupt|xml|base64|noise/.test(reason)) return "pdf_text_fragmented";
  if (/too_little|unreadable|empty|metadata/.test(reason)) return "pdf_text_unreadable";
  return "pdf_text_unreadable";
}

function maybeLogCvExtractionDiagnostics({ input, body, cvText, cvCharacterCount, extracted }) {
  const quality = extracted.quality || {};
  const readability = input.diagnostics?.readability || {};
  const safePayload = {
    fileExtension: input.upload?.fileExtension || null,
    fileType: input.upload?.fileType || null,
    fileSizeBytes: input.upload?.fileSizeBytes || null,
    parser: input.diagnostics?.parser || null,
    parserMode: input.diagnostics?.parserMode || null,
    pages: input.diagnostics?.pages || null,
    extractedTextLengthAfterCleaning: cvCharacterCount,
    extractedTextLengthBeforeCleaning: input.diagnostics?.extractedTextLengthBeforeCleaning ?? null,
    wordCount: readability.wordCount ?? readability.tokenCount ?? null,
    qualityScore: readability.qualityScore ?? null,
    alphanumericRatio: readability.alphanumericRatio ?? null,
    alphabeticRatio: readability.alphabeticRatio ?? null,
    symbolRatio: readability.noiseRatio ?? null,
    controlCharacterRatio: readability.controlCharacterRatio ?? null,
    lineBreakCount: readability.lineBreakCount ?? null,
    meaningfulLineCount: readability.meaningfulLineCount ?? null,
    cvSignalCount: readability.cvSignalCount ?? null,
    sectionHintsFound: readability.sectionHintsFound || [],
    attemptedParsers: input.diagnostics?.attemptedParsers || [],
    extractionTextQualityStatus: readability.status || null,
    extractionTextQualityReason: readability.reason || null,
    validationTarget: input.upload ? "extracted_text" : "pasted_text",
    firstPassFieldCompletenessScore: quality.completenessScore ?? null,
    extractionWarningCount: (extracted.warnings || []).length,
    modelResponseParseSuccess: extracted.diagnostics?.modelResponseParseSuccess ?? null,
    fieldsPopulatedCount: quality.fieldsPopulatedCount ?? null,
    arraysPopulatedCount: quality.arraysPopulatedCount ?? null
  };
  if (body?.file && typeof body.file === "object") {
    safePayload.uploadedFileSizeBytes = Number(body.file.size || body.file.size_bytes || 0) || null;
    safePayload.mimeType = String(body.file.type || body.file.mime_type || body.file.mimeType || "");
  }
  if (diagnosticsPreviewEnabled()) {
    safePayload.redactedPreview = redactedCvPreview(cvText);
  }
  console.info("RoleSift CV extraction diagnostics", safePayload);
}

function maybeLogCvExtractionFailure({ body, error }) {
  if (!body?.file || typeof body.file !== "object") return;
  const diagnostics = error?.diagnostics || {};
  const readability = diagnostics.readability || diagnostics;
  const fileNameDiagnostics = safeUploadFileNameDiagnostics(body.file.name || body.file.file_name || body.file.filename || "");
  console.warn("RoleSift CV extraction failed", {
    fileExtension: fileNameDiagnostics.fileExtension,
    fileType: String(body.file.type || body.file.mime_type || body.file.mimeType || ""),
    fileSizeBytes: Number(body.file.size || body.file.size_bytes || body.file.fileSizeBytes || 0) || null,
    parser: diagnostics.parser || null,
    parserMode: diagnostics.parserMode || null,
    pages: diagnostics.pages || null,
    extractedTextLengthBeforeCleaning: diagnostics.extractedTextLengthBeforeCleaning ?? null,
    extractedTextLengthAfterCleaning: diagnostics.extractedTextLengthAfterCleaning ?? null,
    wordCount: readability.wordCount ?? readability.tokenCount ?? null,
    qualityScore: readability.qualityScore ?? null,
    alphanumericRatio: readability.alphanumericRatio ?? null,
    alphabeticRatio: readability.alphabeticRatio ?? null,
    symbolRatio: readability.noiseRatio ?? null,
    controlCharacterRatio: readability.controlCharacterRatio ?? null,
    lineBreakCount: readability.lineBreakCount ?? null,
    meaningfulLineCount: readability.meaningfulLineCount ?? null,
    cvSignalCount: readability.cvSignalCount ?? null,
    sectionHintsFound: readability.sectionHintsFound || [],
    attemptedParsers: diagnostics.attemptedParsers || [],
    qualityStatus: readability.status || null,
    qualityReason: readability.reason || null,
    errorCode: error?.code || null
  });
}

function diagnosticsEndpointEnabled() {
  if (String(process.env.NODE_ENV || "").toLowerCase() === "production") return false;
  return isTruthyEnv(process.env.ENABLE_CV_EXTRACTION_DIAGNOSTICS) || isTruthyEnv(process.env.DEBUG_CV_EXTRACTION);
}

function diagnosticsPreviewEnabled() {
  return isTruthyEnv(process.env.DEBUG_CV_EXTRACTION) && localDevelopmentOrTestRuntime();
}

function localDevelopmentOrTestRuntime() {
  const nodeEnv = String(process.env.NODE_ENV || "").trim().toLowerCase();
  if (nodeEnv !== "development" && nodeEnv !== "test") return false;
  return !hostedOrCiRuntime();
}

function hostedOrCiRuntime() {
  return [
    "CI",
    "VERCEL",
    "VERCEL_ENV",
    "NOW_REGION",
    "AWS_REGION",
    "AWS_LAMBDA_FUNCTION_NAME",
    "NETLIFY",
    "RENDER",
    "FLY_APP_NAME",
    "K_SERVICE",
    "FUNCTION_TARGET"
  ].some((key) => String(process.env[key] || "").trim());
}

function isTruthyEnv(value) {
  return ["true", "1", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

function redactedCvPreview(text) {
  return String(text || "")
    .slice(0, 500)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b(?:\+?44\s?|0)(?:\d[\s-]?){9,11}\b/g, "[phone]")
    .replace(/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi, "[national-insurance]")
    .replace(/\b\d{1,4}\s+[A-Za-z][A-Za-z\s]{3,}\s+(road|street|avenue|lane|drive|close|way|court|place|gardens)\b[^,\n;.]*/gi, "[address]");
}

function cleanUploadFileName(value) {
  return String(value || "")
    .split(/[\\/]/)
    .pop()
    .replace(/[^\w .()\-]/g, "")
    .trim()
    .slice(0, 160);
}

function safeUploadFileNameDiagnostics(value) {
  const cleanFileName = cleanUploadFileName(value).toLowerCase();
  return {
    fileExtension: safeUploadFileExtension(cleanFileName)
  };
}

function safeUploadFileExtension(fileName) {
  const extension = String(fileName || "").match(/\.([a-z0-9]{1,12})$/)?.[1] || "";
  return extension ? `.${extension}` : "";
}

function diagnosticErrorMessage(error = {}, statusCode = 500) {
  const messages = {
    CV_FILE_NAME_REQUIRED: "Choose a CV file before extracting.",
    CV_FILE_EMPTY: "The uploaded CV file was empty or unreadable.",
    CV_FILE_TOO_LARGE: "CV upload must be 5MB or smaller.",
    CV_FILE_INVALID: "The uploaded CV file could not be read.",
    UNSUPPORTED_CV_FILE_TYPE: "Upload a PDF, DOCX, or TXT CV file.",
    CV_FILE_UNREADABLE: "Could not read enough useful text from that CV."
  };
  if (messages[error?.code]) return messages[error.code];
  if (statusCode >= 500) return "Could not run CV extraction diagnostics.";
  return "Could not run CV extraction diagnostics.";
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = {
  handleExtractProfile,
  handleExtractProfileDiagnostics
};
