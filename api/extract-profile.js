const { requireSupabaseUser } = require("./supabase-auth");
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
const {
  extractJobFitProfileWithAI,
  profileAIAvailable,
  shouldUseProfileAI
} = require("./profile-extraction-ai");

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
    await requireSupabaseUser(req);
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
    