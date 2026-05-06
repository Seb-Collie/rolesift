const zlib = require("node:zlib");

const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024;
const SUPPORTED_CV_FILE_TYPES = [".pdf", ".docx", ".txt"];
const MIN_USEFUL_PDF_CHARS = 250;
const DEBUG_PREVIEW_CHARS = 500;
let pdfParseModulePromise = null;
let pdfJsModulePromise = null;

const CV_SECTION_HINTS = [
  { key: "education", pattern: /\b(education|university|degree|bsc|ba|beng|llb|msc|ma|mba|phd|bachelor|master'?s?)\b/i },
  { key: "experience", pattern: /\b(experience|employment|work experience|internship|placement|assistant|associate|volunteer)\b/i },
  { key: "skills", pattern: /\b(skills|technical skills|competencies|tools|software|platforms)\b/i },
  { key: "projects", pattern: /\b(projects?|portfolio|dissertation|research|case study)\b/i },
  { key: "leadership", pattern: /\b(leadership|captain|president|committee|society|mentor|volunteer)\b/i },
  { key: "certifications", pattern: /\b(certifications?|certificate|qualified|award|course)\b/i },
  { key: "achievements", pattern: /\b(achievements?|awards?|funding|competition|scholarship)\b/i },
  { key: "contact", pattern: /\b(email|phone|linkedin|portfolio|contact)\b/i }
];

async function extractTextFromCvFile(file = {}) {
  const fileName = cleanFileName(file.name || file.file_name || file.filename || "");
  const mimeType = String(file.type || file.mime_type || file.mimeType || "").toLowerCase();
  const buffer = decodeBase64File(file.data_base64 || file.base64 || file.content_base64 || file.data || "");
  validateFile(fileName, mimeType, buffer);

  if (isTxt(fileName, mimeType)) {
    const rawText = buffer.toString("utf8");
    const text = cleanExtractedText(rawText);
    const readability = assessExtractedTextReadability(text);
    validateReadableCvText({
      text,
      readability,
      code: "CV_FILE_UNREADABLE",
      message: "We could not read enough useful text from that TXT file. Please paste the CV text manually or choose another file."
    });
    return {
      text,
      diagnostics: extractionDiagnostics(rawText, text, readability, {
        inputType: "txt",
        parser: "plain-text",
        attemptedParsers: ["plain-text"],
        fileName,
        fileSizeBytes: buffer.length
      }),
      warnings: [
        `TXT upload processed from ${fileName}. The original file was not stored.`,
        ...qualityWarningsFromReadability(readability, "TXT")
      ]
    };
  }
  if (isPdf(fileName, mimeType)) {
    const extracted = await extractTextFromPdf(buffer);
    return {
      text: extracted.text,
      diagnostics: extracted.diagnostics,
      warnings: [
        `PDF upload processed from ${fileName}. The original file was not stored.`,
        ...(extracted.warnings || [])
      ]
    };
  }
  if (isDocx(fileName, mimeType)) {
    const extracted = extractTextFromDocx(buffer);
    return {
      text: extracted.text,
      diagnostics: extracted.diagnostics,
      warnings: [
        `DOCX upload processed from ${fileName}. The original file was not stored.`,
        ...(extracted.warnings || [])
      ]
    };
  }

  throw cvUploadError("UNSUPPORTED_CV_FILE_TYPE", "Upload a PDF, DOCX, or TXT CV file.", 415);
}

async function diagnoseCvFileExtraction(file = {}, options = {}) {
  const fileName = cleanFileName(file.name || file.file_name || file.filename || "");
  const mimeType = String(file.type || file.mime_type || file.mimeType || "").toLowerCase();
  const buffer = decodeBase64File(file.data_base64 || file.base64 || file.content_base64 || file.data || "");
  const safeFile = {
    fileName,
    mimeType,
    fileSizeBytes: buffer.length || Number(file.size || file.size_bytes || file.fileSizeBytes || 0) || null
  };

  try {
    const result = await extractTextFromCvFile(file);
    return {
      ...safeFile,
      ok: true,
      selectedParser: result.diagnostics?.parser || null,
      finalQualityStatus: result.diagnostics?.readability?.status || result.diagnostics?.qualityStatus || "unknown",
      finalFailureReason: result.diagnostics?.readability?.reason || "",
      parserAttempts: parserAttemptsFromDiagnostics(result.diagnostics),
      warnings: result.warnings || [],
      redactedPreview: options.includePreview ? redactedCvPreview(result.text) : undefined
    };
  } catch (error) {
    return {
      ...safeFile,
      ok: false,
      error: error.code || "CV_EXTRACTION_DIAGNOSTIC_ERROR",
      selectedParser: error.diagnostics?.parser || null,
      finalQualityStatus: error.diagnostics?.readability?.status || error.diagnostics?.qualityStatus || "failed",
      finalFailureReason: error.diagnostics?.readability?.reason || error.diagnostics?.parserError || error.message || "",
      parserAttempts: parserAttemptsFromDiagnostics(error.diagnostics),
      warnings: []
    };
  }
}

function validateFile(fileName, mimeType, buffer) {
  if (!fileName) throw cvUploadError("CV_FILE_NAME_REQUIRED", "Choose a CV file before extracting.", 400);
  if (!buffer.length) throw cvUploadError("CV_FILE_EMPTY", "The uploaded CV file was empty or unreadable.", 400);
  if (buffer.length > MAX_CV_UPLOAD_BYTES) {
    throw cvUploadError("CV_FILE_TOO_LARGE", "CV upload must be 5MB or smaller.", 413);
  }
  if (!isTxt(fileName, mimeType) && !isPdf(fileName, mimeType) && !isDocx(fileName, mimeType)) {
    throw cvUploadError("UNSUPPORTED_CV_FILE_TYPE", "Upload a PDF, DOCX, or TXT CV file.", 415);
  }
}

function decodeBase64File(value) {
  const text = String(value || "").trim();
  if (!text) return Buffer.alloc(0);
  const base64 = text.includes(",") ? text.split(",").pop() : text;
  if (!/^[a-zA-Z0-9+/=\s_-]+$/.test(base64)) {
    throw cvUploadError("CV_FILE_INVALID", "The uploaded CV file could not be read.", 400);
  }
  return Buffer.from(base64.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, ""), "base64");
}

async function extractTextFromPdf(buffer) {
  const binary = buffer.toString("latin1");
  if (!binary.includes("%PDF")) {
    throw cvUploadError("CV_FILE_INVALID", "That file does not look like a PDF.", 400);
  }

  const candidates = [];
  const primary = await extractTextFromPdfWithParser(buffer);
  if (primary.text) candidates.push(primary);

  const fallbackParser = await extractTextFromPdfWithPdfJs(buffer);
  if (fallbackParser.text) candidates.push(fallbackParser);
  const parserAttempts = [
    ...parserAttemptsFromDiagnostics(primary.diagnostics),
    ...parserAttemptsFromDiagnostics(fallbackParser.diagnostics)
  ];
  const attemptedParsers = dedupeWarnings([
    ...(primary.diagnostics?.attemptedParsers || [primary.diagnostics?.parser].filter(Boolean)),
    ...(fallbackParser.diagnostics?.attemptedParsers || [fallbackParser.diagnostics?.parser].filter(Boolean))
  ]);

  const best = chooseBestPdfTextCandidate(candidates);
  if (best && best.diagnostics?.readability?.status !== "failed") {
    return validatePdfExtraction({
      ...best,
      diagnostics: {
        ...best.diagnostics,
        attemptedParsers,
        parserAttempts
      },
      warnings: dedupeWarnings(best.warnings || [])
    });
  }

  try {
    const fallback = extractTextFromPdfStreams(binary);
    return {
      ...fallback,
      diagnostics: {
        ...fallback.diagnostics,
        attemptedParsers: dedupeWarnings([...attemptedParsers, fallback.diagnostics?.parser].filter(Boolean)),
        parserAttempts: [
          ...parserAttempts,
          ...parserAttemptsFromDiagnostics(fallback.diagnostics)
        ],
        primaryParser: primary.diagnostics || null,
        secondaryParser: fallbackParser.diagnostics || null
      },
      warnings: [
        ...dedupeWarnings([
          ...(primary.warnings || []),
          ...(fallbackParser.warnings || [])
        ]),
        ...(fallback.warnings || [])
      ]
    };
  } catch (error) {
    error.diagnostics = {
      ...(error.diagnostics || {}),
      attemptedParsers: dedupeWarnings([
        ...attemptedParsers,
        error.diagnostics?.parser || "rolecheck-lightweight-pdf-streams"
      ]),
      parserAttempts: [
        ...parserAttempts,
        ...parserAttemptsFromDiagnostics(error.diagnostics)
      ],
      primaryParser: primary.diagnostics || null,
      secondaryParser: fallbackParser.diagnostics || null,
      bestParserBeforeStreamFallback: best?.diagnostics || null
    };
    throw error;
  }
}

async function extractTextFromPdfWithParser(buffer) {
  let parser = null;
  try {
    const { PDFParse } = await loadPdfParseModule();
    parser = new PDFParse({ data: buffer });
    const candidates = [];
    for (const mode of pdfParseModes()) {
      try {
        const result = await parser.getText(mode.params);
        const rawText = String(result?.text || "");
        const candidate = pdfTextCandidate(rawText, {
          inputType: "pdf",
          parser: "pdf-parse",
          parserMode: mode.name,
          attemptedParsers: ["pdf-parse"],
          pages: Number(result?.total || result?.pages?.length || 0) || null
        });
        if (candidate.text) candidates.push(candidate);
      } catch {
        // Try the next text mode. The final error path below stays generic.
      }
    }
    const best = chooseBestPdfTextCandidate(candidates);
    if (!best) {
      return {
        text: "",
        diagnostics: {
          parser: "pdf-parse",
          parserError: "empty_text"
        },
        warnings: ["Primary PDF parser could not extract re