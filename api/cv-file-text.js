const zlib = require("node:zlib");

const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024;
const SUPPORTED_CV_FILE_TYPES = [".pdf", ".docx", ".txt"];
const MIN_USEFUL_PDF_CHARS = 250;
const DEBUG_PREVIEW_CHARS = 500;
const MAX_CV_EXTRACTED_TEXT_CHARS = 200_000;
const MAX_DOCX_INFLATED_BYTES = 2 * 1024 * 1024;
const MAX_DOCX_ARCHIVE_ENTRIES = 2_048;
const MAX_PDF_PAGES = 50;
const MAX_PDF_STREAMS = 256;
const MAX_PDF_STREAM_INFLATED_BYTES = 4 * 1024 * 1024;
const MAX_PDF_TOTAL_INFLATED_BYTES = 16 * 1024 * 1024;
const MAX_PDF_TEXT_ITEMS_PER_PAGE = 5_000;
const MAX_PDF_TOTAL_TEXT_ITEMS = 25_000;
const MAX_COMPRESSION_RATIO = 100;
const COMPRESSION_RATIO_MIN_OUTPUT_BYTES = 256 * 1024;
const MAX_CV_EXTRACTION_TIME_MS = 8_000;
const CV_EXTRACTION_LIMITS = Object.freeze({
  maxExtractedTextChars: MAX_CV_EXTRACTED_TEXT_CHARS,
  maxDocxInflatedBytes: MAX_DOCX_INFLATED_BYTES,
  maxDocxArchiveEntries: MAX_DOCX_ARCHIVE_ENTRIES,
  maxPdfPages: MAX_PDF_PAGES,
  maxPdfStreams: MAX_PDF_STREAMS,
  maxPdfStreamInflatedBytes: MAX_PDF_STREAM_INFLATED_BYTES,
  maxPdfTotalInflatedBytes: MAX_PDF_TOTAL_INFLATED_BYTES,
  maxPdfTextItemsPerPage: MAX_PDF_TEXT_ITEMS_PER_PAGE,
  maxPdfTotalTextItems: MAX_PDF_TOTAL_TEXT_ITEMS,
  maxCompressionRatio: MAX_COMPRESSION_RATIO,
  compressionRatioMinOutputBytes: COMPRESSION_RATIO_MIN_OUTPUT_BYTES,
  maxExtractionTimeMs: MAX_CV_EXTRACTION_TIME_MS
});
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
  const extractionBudget = createCvExtractionBudget();
  const fileName = cleanFileName(file.name || file.file_name || file.filename || "");
  const mimeType = String(file.type || file.mime_type || file.mimeType || "").toLowerCase();
  const buffer = decodeBase64File(file.data_base64 || file.base64 || file.content_base64 || file.data || "");
  const safeFileNameDiagnostics = safeFileNameDiagnosticsFromName(fileName);
  validateFile(fileName, mimeType, buffer);

  if (isTxt(fileName, mimeType)) {
    const rawText = buffer.toString("utf8");
    assertExtractedTextWithinLimit(rawText, "plain-text");
    assertWithinCvExtractionBudget(extractionBudget, "plain-text");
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
        ...safeFileNameDiagnostics,
        fileSizeBytes: buffer.length
      }),
      warnings: [
        "TXT upload processed. The original file was not stored.",
        ...qualityWarningsFromReadability(readability, "TXT")
      ]
    };
  }
  if (isPdf(fileName, mimeType)) {
    const extracted = await extractTextFromPdf(buffer, extractionBudget);
    return {
      text: extracted.text,
      diagnostics: extracted.diagnostics,
      warnings: [
        "PDF upload processed. The original file was not stored.",
        ...(extracted.warnings || [])
      ]
    };
  }
  if (isDocx(fileName, mimeType)) {
    const extracted = extractTextFromDocx(buffer, extractionBudget);
    return {
      text: extracted.text,
      diagnostics: extracted.diagnostics,
      warnings: [
        "DOCX upload processed. The original file was not stored.",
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
    ...safeFileNameDiagnosticsFromName(fileName),
    mimeType,
    fileSizeBytes: buffer.length || Number(file.size || file.size_bytes || file.fileSizeBytes || 0) || null
  };
  const includePreview = diagnosticPreviewAllowed(options);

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
      ...(includePreview ? { redactedPreview: redactedCvPreview(result.text) } : {})
    };
  } catch (error) {
    return {
      ...safeFile,
      ok: false,
      error: error.code || "CV_EXTRACTION_DIAGNOSTIC_ERROR",
      selectedParser: error.diagnostics?.parser || null,
      finalQualityStatus: error.diagnostics?.readability?.status || error.diagnostics?.qualityStatus || "failed",
      finalFailureReason: safeDiagnosticFailureReason(error),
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

async function extractTextFromPdf(buffer, extractionBudget = createCvExtractionBudget()) {
  const binary = buffer.toString("latin1");
  if (!binary.includes("%PDF")) {
    throw cvUploadError("CV_FILE_INVALID", "That file does not look like a PDF.", 400);
  }
  validatePdfResourceEnvelope(binary, extractionBudget);

  const candidates = [];
  const primary = await extractTextFromPdfWithParser(buffer, extractionBudget);
  if (primary.text) candidates.push(primary);

  const fallbackParser = await extractTextFromPdfWithPdfJs(buffer, extractionBudget);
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
    const fallback = extractTextFromPdfStreams(binary, extractionBudget);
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
        error.diagnostics?.parser || "rolesift-lightweight-pdf-streams"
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

async function extractTextFromPdfWithParser(buffer, extractionBudget) {
  let parser = null;
  try {
    const { PDFParse } = await loadPdfParseModule();
    parser = new PDFParse({ data: buffer });
    const info = await withCvExtractionDeadline(
      () => parser.getInfo({ parsePageInfo: false }),
      extractionBudget,
      "pdf-parse-info"
    );
    assertPdfPageCount(Number(info?.total || 0), "pdf-parse");
    const candidates = [];
    for (const mode of pdfParseModes()) {
      try {
        const result = await withCvExtractionDeadline(
          () => parser.getText(mode.params),
          extractionBudget,
          `pdf-parse-${mode.name}`
        );
        const rawText = String(result?.text || "");
        assertPdfPageCount(Number(result?.total || result?.pages?.length || info?.total || 0), "pdf-parse");
        assertExtractedTextWithinLimit(rawText, "pdf-parse");
        const candidate = pdfTextCandidate(rawText, {
          inputType: "pdf",
          parser: "pdf-parse",
          parserMode: mode.name,
          attemptedParsers: ["pdf-parse"],
          pages: Number(result?.total || result?.pages?.length || info?.total || 0) || null,
          extractionBudget
        });
        if (candidate.text) candidates.push(candidate);
      } catch (error) {
        if (isCvResourceLimitError(error)) throw error;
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
        warnings: ["Primary PDF parser could not extract readable text; RoleSift tried a fallback text extractor."]
      };
    }
    return {
      ...best,
      warnings: ["RoleSift parsed this PDF with the primary PDF parser."]
    };
  } catch (error) {
    if (isCvResourceLimitError(error)) throw error;
    return {
      text: "",
      diagnostics: {
        parser: "pdf-parse",
        parserError: classifyPdfParserError(error)
      },
      warnings: ["Primary PDF parser could not read this file; RoleSift tried a fallback text extractor."]
    };
  } finally {
    if (parser) await parser.destroy().catch(() => {});
  }
}

function loadPdfParseModule() {
  if (!pdfParseModulePromise) {
    pdfParseModulePromise = import("pdf-parse");
  }
  return pdfParseModulePromise;
}

async function extractTextFromPdfWithPdfJs(buffer, extractionBudget) {
  let document = null;
  let loadingTask = null;
  try {
    const pdfjs = await loadPdfJsModule();
    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true,
      isEvalSupported: false,
      useSystemFonts: true
    });
    document = await withCvExtractionDeadline(
      () => loadingTask.promise,
      extractionBudget,
      "pdfjs-load"
    );
    assertPdfPageCount(document.numPages, "pdfjs-dist");
    const pageTexts = [];
    let extractedTextChars = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      assertWithinCvExtractionBudget(extractionBudget, "pdfjs-page");
      const page = await withCvExtractionDeadline(
        () => document.getPage(pageNumber),
        extractionBudget,
        "pdfjs-page"
      );
      try {
        const textContent = await withCvExtractionDeadline(
          () => page.getTextContent({ disableNormalization: false }),
          extractionBudget,
          "pdfjs-text"
        );
        const pageText = pdfJsTextContentToText(textContent, extractionBudget);
        extractedTextChars += pageText.length;
        assertExtractedTextWithinLimit({ length: extractedTextChars }, "pdfjs-dist");
        pageTexts.push(pageText);
      } finally {
        page.cleanup();
      }
    }
    const rawText = pageTexts.join("\n\n");
    assertExtractedTextWithinLimit(rawText, "pdfjs-dist");
    const candidate = pdfTextCandidate(rawText, {
      inputType: "pdf",
      parser: "pdfjs-dist",
      parserMode: "positioned-items",
      attemptedParsers: ["pdfjs-dist"],
      pages: document.numPages || null,
      extractionBudget
    });
    return {
      ...candidate,
      warnings: ["RoleSift used a secondary PDF parser. Please review the extracted profile carefully."]
    };
  } catch (error) {
    if (isCvResourceLimitError(error)) throw error;
    return {
      text: "",
      diagnostics: {
        parser: "pdfjs-dist",
        parserError: classifyPdfParserError(error)
      },
      warnings: ["Secondary PDF parser could not read this file."]
    };
  } finally {
    if (document) {
      await document.destroy().catch(() => {});
    } else if (loadingTask?.destroy) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

function loadPdfJsModule() {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = import("pdfjs-dist/legacy/build/pdf.mjs");
  }
  return pdfJsModulePromise;
}

function pdfJsTextContentToText(textContent = {}, extractionBudget = null) {
  const items = Array.isArray(textContent.items) ? textContent.items : [];
  if (items.length > MAX_PDF_TEXT_ITEMS_PER_PAGE) {
    throw cvResourceLimitError("pdf_text_items_per_page", "pdfjs-dist", {
      observed: items.length,
      limit: MAX_PDF_TEXT_ITEMS_PER_PAGE
    });
  }
  if (extractionBudget) {
    extractionBudget.pdfTextItems += items.length;
    if (extractionBudget.pdfTextItems > MAX_PDF_TOTAL_TEXT_ITEMS) {
      throw cvResourceLimitError("pdf_text_items_total", "pdfjs-dist", {
        observed: extractionBudget.pdfTextItems,
        limit: MAX_PDF_TOTAL_TEXT_ITEMS
      });
    }
  }
  const positioned = items
    .filter((item) => typeof item?.str === "string" && item.str.trim())
    .map((item) => ({
      str: item.str,
      x: Number(item.transform?.[4] || 0),
      y: Number(item.transform?.[5] || 0),
      width: Math.max(0, Number(item.width || 0)),
      height: Math.max(1, Number(item.height || item.transform?.[3] || 1))
    }));
  return mergePdfPositionedText(positioned);
}

function mergePdfPositionedText(items = []) {
  const sorted = [...items].sort((a, b) => {
    const yDiff = b.y - a.y;
    if (Math.abs(yDiff) > 2) return yDiff;
    return a.x - b.x;
  });
  const lines = [];
  for (const item of sorted) {
    const existing = lines.find((line) => Math.abs(line.y - item.y) <= Math.max(2.5, line.height * 0.45, item.height * 0.45));
    if (existing) {
      existing.items.push(item);
      existing.y = (existing.y + item.y) / 2;
      existing.height = Math.max(existing.height, item.height);
    } else {
      lines.push({ y: item.y, height: item.height, items: [item] });
    }
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) => mergePdfLineItems(line.items, line.height))
    .filter(Boolean)
    .join("\n");
}

function mergePdfLineItems(items = [], lineHeight = 10) {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let line = "";
  let previous = null;
  for (const item of sorted) {
    const value = item.str.replace(/\s+/g, " ").trim();
    if (!value) continue;
    if (!line) {
      line = value;
      previous = item;
      continue;
    }
    const gap = previous ? item.x - (previous.x + previous.width) : 0;
    const needsSpace = shouldInsertPdfTextSpace(line, value, gap, lineHeight);
    line += `${needsSpace ? " " : ""}${value}`;
    previous = item;
  }
  return line.trim();
}

function shouldInsertPdfTextSpace(current = "", next = "", gap = 0, lineHeight = 10) {
  if (!current || !next) return false;
  if (/\s$/.test(current) || /^\s/.test(next)) return false;
  if (/^[,.;:!?)]/.test(next)) return false;
  if (/[(/[{+&-]$/.test(current)) return false;
  if (current.length === 1 && next.length === 1 && gap < Math.max(6, lineHeight * 0.5)) return false;
  return gap > Math.max(2.5, lineHeight * 0.22);
}

function pdfParseModes() {
  return [
    { name: "default", params: {} },
    { name: "page-joined", params: { pageJoiner: "\n\n" } },
    { name: "spaced-items", params: { itemJoiner: " ", cellSeparator: " ", pageJoiner: "\n\n" } },
    { name: "loose-lines", params: { lineEnforce: false, cellSeparator: " ", pageJoiner: "\n\n" } }
  ];
}

function pdfTextCandidate(rawText, extra = {}) {
  assertWithinCvExtractionBudget(extra.extractionBudget, extra.parser || "pdf-parser");
  assertExtractedTextWithinLimit(rawText, extra.parser || "pdf-parser");
  const diagnosticsExtra = { ...extra };
  delete diagnosticsExtra.extractionBudget;
  const text = cleanExtractedText(rawText);
  const readability = assessExtractedTextReadability(text);
  return {
    rawText,
    text,
    diagnostics: extractionDiagnostics(rawText, text, readability, diagnosticsExtra),
    parser: extra.parser || "pdf-parser",
    warnings: []
  };
}

function chooseBestPdfTextCandidate(candidates = []) {
  return candidates
    .filter((candidate) => candidate && candidate.text)
    .sort((a, b) => pdfTextCandidateScore(b) - pdfTextCandidateScore(a))[0] || null;
}

function dedupeWarnings(warnings = []) {
  return Array.from(new Set(warnings.filter(Boolean)));
}

function pdfTextCandidateScore(candidate = {}) {
  const readability = candidate.diagnostics?.readability || assessExtractedTextReadability(candidate.text);
  const statusScore = { good: 3, partial: 2, failed: 0 }[readability.status] ?? 0;
  return (statusScore * 10000) +
    (Number(readability.meaningfulWords || 0) * 8) +
    (Number(readability.cvSignalCount || 0) * 250) +
    Math.min(String(candidate.text || "").length, 8000) -
    Math.round(Number(readability.shortTokenRatio || 0) * 500) -
    Math.round(Number(readability.noiseRatio || 0) * 1000);
}

function validatePdfResourceEnvelope(binary, extractionBudget) {
  assertWithinCvExtractionBudget(extractionBudget, "pdf-resource-preflight");
  assertPdfPageCount(declaredPdfPageCount(binary), "pdf-resource-preflight");

  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n?([\s\S]*?)\r?\n?endstream/g;
  let match;
  let streamCount = 0;
  let totalInflatedBytes = 0;
  while ((match = streamRegex.exec(binary))) {
    streamCount += 1;
    if (streamCount > MAX_PDF_STREAMS) {
      throw cvResourceLimitError("pdf_stream_count", "pdf-resource-preflight", {
        observed: streamCount,
        limit: MAX_PDF_STREAMS
      });
    }
    assertWithinCvExtractionBudget(extractionBudget, "pdf-resource-preflight");
    const dictionary = match[1] || "";
    const compressed = trimPdfStreamBytes(Buffer.from(match[2] || "", "latin1"));
    if (!/\/FlateDecode\b/.test(dictionary)) {
      if (compressed.length > MAX_PDF_STREAM_INFLATED_BYTES) {
        throw cvResourceLimitError("pdf_stream_inflated_bytes", "pdf-resource-preflight", {
          observed: compressed.length,
          limit: MAX_PDF_STREAM_INFLATED_BYTES
        });
      }
      totalInflatedBytes += compressed.length;
      if (totalInflatedBytes > MAX_PDF_TOTAL_INFLATED_BYTES) {
        throw cvResourceLimitError("pdf_total_inflated_bytes", "pdf-resource-preflight", {
          observed: totalInflatedBytes,
          limit: MAX_PDF_TOTAL_INFLATED_BYTES
        });
      }
      continue;
    }
    const remaining = MAX_PDF_TOTAL_INFLATED_BYTES - totalInflatedBytes;
    if (remaining <= 0) {
      throw cvResourceLimitError("pdf_total_inflated_bytes", "pdf-resource-preflight", {
        observed: totalInflatedBytes,
        limit: MAX_PDF_TOTAL_INFLATED_BYTES
      });
    }
    try {
      const outputLimitReason = remaining < MAX_PDF_STREAM_INFLATED_BYTES
        ? "pdf_total_inflated_bytes"
        : "pdf_stream_inflated_bytes";
      const inflated = inflateWithOutputLimit(
        compressed,
        Math.min(MAX_PDF_STREAM_INFLATED_BYTES, remaining),
        outputLimitReason,
        "pdf-resource-preflight"
      );
      assertCompressionRatio(compressed.length, inflated.length, "pdf-resource-preflight");
      totalInflatedBytes += inflated.length;
    } catch (error) {
      if (isCvResourceLimitError(error)) throw error;
      // Some valid PDFs apply another filter before FlateDecode. The main
      // parsers retain their page, text, item, and deadline limits below.
    }
  }
}

function declaredPdfPageCount(binary) {
  let count = (String(binary || "").match(/\/Type\s*\/Page\b/g) || []).length;
  const pagesNodeRegex = /\/Type\s*\/Pages\b(?:(?!endobj)[\s\S]){0,1024}?\/Count\s+(\d+)/g;
  let match;
  while ((match = pagesNodeRegex.exec(String(binary || "")))) {
    count = Math.max(count, Number(match[1] || 0));
  }
  return count;
}

function extractTextFromPdfStreams(binary, extractionBudget) {
  const chunks = [];
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n?([\s\S]*?)\r?\n?endstream/g;
  let match;
  let streamCount = 0;
  let totalInflatedBytes = 0;
  let extractedTextChars = 0;
  while ((match = streamRegex.exec(binary))) {
    streamCount += 1;
    if (streamCount > MAX_PDF_STREAMS) {
      throw cvResourceLimitError("pdf_stream_count", "rolesift-lightweight-pdf-streams", {
        observed: streamCount,
        limit: MAX_PDF_STREAMS
      });
    }
    assertWithinCvExtractionBudget(extractionBudget, "rolesift-lightweight-pdf-streams");
    const dictionary = match[1] || "";
    let streamBuffer = Buffer.from(match[2] || "", "latin1");
    streamBuffer = trimPdfStreamBytes(streamBuffer);
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        const compressedBytes = streamBuffer.length;
        const remaining = MAX_PDF_TOTAL_INFLATED_BYTES - totalInflatedBytes;
        const outputLimitReason = remaining < MAX_PDF_STREAM_INFLATED_BYTES
          ? "pdf_total_inflated_bytes"
          : "pdf_stream_inflated_bytes";
        streamBuffer = inflateWithOutputLimit(
          streamBuffer,
          Math.min(MAX_PDF_STREAM_INFLATED_BYTES, Math.max(0, remaining)),
          outputLimitReason,
          "rolesift-lightweight-pdf-streams"
        );
        assertCompressionRatio(compressedBytes, streamBuffer.length, "rolesift-lightweight-pdf-streams");
        totalInflatedBytes += streamBuffer.length;
        if (totalInflatedBytes > MAX_PDF_TOTAL_INFLATED_BYTES) {
          throw cvResourceLimitError("pdf_total_inflated_bytes", "rolesift-lightweight-pdf-streams", {
            observed: totalInflatedBytes,
            limit: MAX_PDF_TOTAL_INFLATED_BYTES
          });
        }
      } catch (error) {
        if (isCvResourceLimitError(error)) throw error;
        continue;
      }
    } else {
      if (streamBuffer.length > MAX_PDF_STREAM_INFLATED_BYTES) {
        throw cvResourceLimitError("pdf_stream_inflated_bytes", "rolesift-lightweight-pdf-streams", {
          observed: streamBuffer.length,
          limit: MAX_PDF_STREAM_INFLATED_BYTES
        });
      }
      totalInflatedBytes += streamBuffer.length;
      if (totalInflatedBytes > MAX_PDF_TOTAL_INFLATED_BYTES) {
        throw cvResourceLimitError("pdf_total_inflated_bytes", "rolesift-lightweight-pdf-streams", {
          observed: totalInflatedBytes,
          limit: MAX_PDF_TOTAL_INFLATED_BYTES
        });
      }
    }
    const streamText = streamBuffer.toString("latin1");
    if (!looksLikePdfTextStream(streamText)) continue;
    const extracted = extractPdfVisibleStrings(streamText);
    if (extracted) {
      extractedTextChars += extracted.length;
      assertExtractedTextWithinLimit({ length: extractedTextChars }, "rolesift-lightweight-pdf-streams");
      chunks.push(extracted);
    }
  }

  const rawText = chunks.join("\n");
  assertExtractedTextWithinLimit(rawText, "rolesift-lightweight-pdf-streams");
  assertWithinCvExtractionBudget(extractionBudget, "rolesift-lightweight-pdf-streams");
  const text = cleanExtractedText(rawText, { dedupeAdjacent: true });
  const diagnostics = extractionDiagnostics(rawText, text, assessExtractedTextReadability(text), {
    inputType: "pdf",
    parser: "rolesift-lightweight-pdf-streams",
    attemptedParsers: ["rolesift-lightweight-pdf-streams"],
    pages: null
  });
  return validatePdfExtraction({
    rawText,
    text,
    diagnostics,
    parser: "rolesift-lightweight-pdf-streams",
    warnings: ["RoleSift used a fallback PDF parser. Please review the extracted profile carefully."]
  });
}

function validatePdfExtraction({ text, diagnostics, parser, warnings = [] }) {
  const readability = diagnostics.readability || assessExtractedTextReadability(text);
  validateReadableCvText({
    text,
    readability,
    diagnostics,
    minChars: MIN_USEFUL_PDF_CHARS,
    code: "CV_FILE_UNREADABLE",
    message: "We could not read enough useful text from this PDF. Please upload a simpler text-based PDF, export as TXT, or paste your CV text manually."
  });
  const qualityWarnings = [...warnings];
  if (readability.status === "partial" || readability.status === "low") {
    qualityWarnings.push(...qualityWarningsFromReadability(readability, "PDF"));
  }
  return {
    text,
    diagnostics: {
      ...diagnostics,
      parser
    },
    warnings: qualityWarnings
  };
}

function classifyPdfParserError(error) {
  const name = String(error?.name || "");
  const message = String(error?.message || "");
  if (/module|cannot find|not found|import|require/i.test(`${name} ${message}`)) return "parser_unavailable";
  if (/password/i.test(`${name} ${message}`)) return "password_protected";
  if (/invalid|format/i.test(`${name} ${message}`)) return "invalid_pdf";
  return "parser_error";
}

function looksLikePdfTextStream(text) {
  return /\bBT\b/.test(text) && /(\bTj\b|\bTJ\b|["'])/.test(text);
}

function trimPdfStreamBytes(buffer) {
  let start = 0;
  let end = buffer.length;
  if (buffer[start] === 0x0d && buffer[start + 1] === 0x0a) start += 2;
  else if (buffer[start] === 0x0a) start += 1;
  if (buffer[end - 2] === 0x0d && buffer[end - 1] === 0x0a) end -= 2;
  else if (buffer[end - 1] === 0x0a || buffer[end - 1] === 0x0d) end -= 1;
  return buffer.subarray(start, end);
}

function extractPdfVisibleStrings(text) {
  const values = [];
  values.push(...extractPdfLiteralStrings(text));
  values.push(...extractPdfHexStrings(text));
  const cleaned = values
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter((value) => value.length > 1 && /[a-zA-Z0-9]/.test(value));
  return mergePdfTextFragments(cleaned).join("\n");
}

function mergePdfTextFragments(values) {
  const lines = [];
  let current = "";
  for (const value of values) {
    const fragment = value.trim();
    if (!fragment) continue;
    const shouldBreak = current &&
      (
        current.length + fragment.length > 150 ||
        /[.!?]$/.test(current) ||
        isLikelyCvHeadingFragment(fragment)
      );
    if (shouldBreak) {
      lines.push(current);
      current = fragment;
    } else {
      current = current ? `${current} ${fragment}` : fragment;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function isLikelyCvHeadingFragment(value = "") {
  return /^(education|experience|employment|projects?|skills|technical skills|leadership|certifications?|awards?|profile|summary)$/i.test(value.trim());
}

function extractPdfLiteralStrings(text) {
  const values = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "(") continue;
    let value = "";
    let depth = 1;
    index += 1;
    for (; index < text.length; index += 1) {
      const char = text[index];
      if (char === "\\") {
        const next = text[index + 1] || "";
        value += pdfEscape(next);
        index += 1;
        continue;
      }
      if (char === "(") depth += 1;
      if (char === ")") {
        depth -= 1;
        if (!depth) break;
      }
      value += char;
    }
    values.push(value);
  }
  return values;
}

function extractPdfHexStrings(text) {
  const values = [];
  const hexRegex = /<([0-9a-fA-F\s]{4,})>/g;
  let match;
  while ((match = hexRegex.exec(text))) {
    const hex = match[1].replace(/\s/g, "");
    if (hex.length % 2 !== 0) continue;
    const bytes = Buffer.from(hex, "hex");
    const value = bytes[0] === 0xfe && bytes[1] === 0xff
      ? decodeUtf16Be(bytes.subarray(2))
      : bytes.toString("utf8");
    values.push(value);
  }
  return values;
}

function pdfEscape(char) {
  return {
    n: "\n",
    r: "\r",
    t: "\t",
    b: "",
    f: "",
    "(": "(",
    ")": ")",
    "\\": "\\"
  }[char] ?? char;
}

function decodeUtf16Be(buffer) {
  const codes = [];
  for (let index = 0; index + 1 < buffer.length; index += 2) {
    codes.push(buffer.readUInt16BE(index));
  }
  return String.fromCharCode(...codes);
}

function extractTextFromDocx(buffer, extractionBudget = createCvExtractionBudget()) {
  const xml = readZipEntry(buffer, "word/document.xml", extractionBudget);
  if (!xml) {
    throw cvUploadError("CV_FILE_UNREADABLE", "Could not read the DOCX document text. Please paste the CV text or upload a simpler DOCX.", 400);
  }
  const rawText = xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, "\"")
      .replace(/&apos;/g, "'");
  assertExtractedTextWithinLimit(rawText, "docx-document-xml");
  assertWithinCvExtractionBudget(extractionBudget, "docx-document-xml");
  const text = cleanExtractedText(rawText);
  const readability = assessExtractedTextReadability(text);
  validateReadableCvText({
    text,
    readability,
    code: "CV_FILE_UNREADABLE",
    message: "Could not read enough useful text from that DOCX. Please paste the CV text or upload a simpler DOCX."
  });
  return {
    text,
    diagnostics: extractionDiagnostics(rawText, text, readability, {
      inputType: "docx",
      parser: "docx-document-xml",
      attemptedParsers: ["docx-document-xml"],
      fileSizeBytes: buffer.length
    }),
    warnings: qualityWarningsFromReadability(readability, "DOCX")
  };
}

function readZipEntry(buffer, targetName, extractionBudget) {
  const eocdOffset = findEndOfCentralDirectory(buffer);
  if (eocdOffset < 0) throw cvUploadError("CV_FILE_INVALID", "That file does not look like a valid DOCX.", 400);
  if (eocdOffset + 22 > buffer.length) {
    throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
  }
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (centralDirectoryOffset < 0 || centralDirectoryOffset + 46 > buffer.length) {
    throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
  }
  let offset = centralDirectoryOffset;
  let entryCount = 0;
  while (offset + 46 <= buffer.length && buffer.readUInt32LE(offset) === 0x02014b50) {
    entryCount += 1;
    if (entryCount > MAX_DOCX_ARCHIVE_ENTRIES) {
      throw cvResourceLimitError("docx_archive_entries", "docx-document-xml", {
        observed: entryCount,
        limit: MAX_DOCX_ARCHIVE_ENTRIES
      });
    }
    assertWithinCvExtractionBudget(extractionBudget, "docx-document-xml");
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const nextOffset = offset + 46 + nameLength + extraLength + commentLength;
    if (nextOffset > buffer.length) {
      throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
    }
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (name === targetName) {
      return readZipLocalEntry(
        buffer,
        localHeaderOffset,
        compressedSize,
        uncompressedSize,
        method,
        extractionBudget
      ).toString("utf8");
    }
    offset = nextOffset;
  }
  return "";
}

function readZipLocalEntry(buffer, offset, compressedSize, uncompressedSize, method, extractionBudget) {
  if (offset < 0 || offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
  }
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  if (dataStart > buffer.length || compressedSize > buffer.length - dataStart) {
    throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
  }
  if (uncompressedSize > MAX_DOCX_INFLATED_BYTES) {
    throw cvResourceLimitError("docx_inflated_bytes", "docx-document-xml", {
      observed: uncompressedSize,
      limit: MAX_DOCX_INFLATED_BYTES
    });
  }
  assertCompressionRatio(compressedSize, uncompressedSize, "docx-document-xml");
  assertWithinCvExtractionBudget(extractionBudget, "docx-document-xml");
  const data = buffer.subarray(dataStart, dataStart + compressedSize);
  if (method === 0) {
    if (data.length > MAX_DOCX_INFLATED_BYTES) {
      throw cvResourceLimitError("docx_inflated_bytes", "docx-document-xml", {
        observed: data.length,
        limit: MAX_DOCX_INFLATED_BYTES
      });
    }
    return data;
  }
  if (method === 8) {
    try {
      const inflated = inflateRawWithOutputLimit(
        data,
        MAX_DOCX_INFLATED_BYTES,
        "docx_inflated_bytes",
        "docx-document-xml"
      );
      assertCompressionRatio(data.length, inflated.length, "docx-document-xml");
      return inflated;
    } catch (error) {
      if (isCvResourceLimitError(error)) throw error;
      throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
    }
  }
  throw cvUploadError("CV_FILE_UNSUPPORTED_COMPRESSION", "That DOCX compression format is not supported. Please paste the CV text instead.", 415);
}

function findEndOfCentralDirectory(buffer) {
  for (let offset = buffer.length - 22; offset >= 0 && offset > buffer.length - 66000; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  return -1;
}

function inflateWithOutputLimit(buffer, maxOutputLength, reason, parser) {
  return inflateBounded(zlib.inflateSync, buffer, maxOutputLength, reason, parser);
}

function inflateRawWithOutputLimit(buffer, maxOutputLength, reason, parser) {
  return inflateBounded(zlib.inflateRawSync, buffer, maxOutputLength, reason, parser);
}

function inflateBounded(inflate, buffer, maxOutputLength, reason, parser) {
  if (!Number.isFinite(maxOutputLength) || maxOutputLength <= 0) {
    throw cvResourceLimitError(reason, parser, { observed: 1, limit: Math.max(0, Number(maxOutputLength || 0)) });
  }
  try {
    return inflate(buffer, { maxOutputLength });
  } catch (error) {
    if (error?.code === "ERR_BUFFER_TOO_LARGE" || /larger than/i.test(String(error?.message || ""))) {
      throw cvResourceLimitError(reason, parser, {
        observed: maxOutputLength + 1,
        limit: maxOutputLength
      });
    }
    throw error;
  }
}

function assertCompressionRatio(compressedBytes, uncompressedBytes, parser) {
  const compressed = Math.max(0, Number(compressedBytes || 0));
  const uncompressed = Math.max(0, Number(uncompressedBytes || 0));
  if (uncompressed < COMPRESSION_RATIO_MIN_OUTPUT_BYTES) return;
  const ratio = uncompressed / Math.max(1, compressed);
  if (ratio <= MAX_COMPRESSION_RATIO) return;
  throw cvResourceLimitError("compression_ratio", parser, {
    observed: Number(ratio.toFixed(2)),
    limit: MAX_COMPRESSION_RATIO
  });
}

function assertPdfPageCount(pageCount, parser) {
  const observed = Math.max(0, Number(pageCount || 0));
  if (observed <= MAX_PDF_PAGES) return;
  throw cvResourceLimitError("pdf_page_count", parser, {
    observed,
    limit: MAX_PDF_PAGES
  });
}

function assertExtractedTextWithinLimit(value, parser) {
  const observed = typeof value === "object" && value !== null && Number.isFinite(Number(value.length))
    ? Number(value.length)
    : String(value || "").length;
  if (observed <= MAX_CV_EXTRACTED_TEXT_CHARS) return;
  throw cvResourceLimitError("extracted_text_chars", parser, {
    observed,
    limit: MAX_CV_EXTRACTED_TEXT_CHARS
  });
}

function createCvExtractionBudget() {
  return {
    deadlineAt: Date.now() + MAX_CV_EXTRACTION_TIME_MS,
    pdfTextItems: 0
  };
}

function assertWithinCvExtractionBudget(extractionBudget, parser) {
  if (!extractionBudget || Date.now() <= extractionBudget.deadlineAt) return;
  throw cvResourceLimitError("extraction_time_ms", parser, {
    observed: MAX_CV_EXTRACTION_TIME_MS + 1,
    limit: MAX_CV_EXTRACTION_TIME_MS
  });
}

async function withCvExtractionDeadline(operation, extractionBudget, parser) {
  assertWithinCvExtractionBudget(extractionBudget, parser);
  const remainingMs = Math.max(1, Number(extractionBudget?.deadlineAt || 0) - Date.now());
  let timeoutId = null;
  const timeout = new Promise((resolve, reject) => {
    timeoutId = setTimeout(() => {
      reject(cvResourceLimitError("extraction_time_ms", parser, {
        observed: MAX_CV_EXTRACTION_TIME_MS + 1,
        limit: MAX_CV_EXTRACTION_TIME_MS
      }));
    }, remainingMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(operation), timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function cleanExtractedText(value, options = {}) {
  const lines = String(value || "")
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r/g, "\n")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .split(/\n+/)
    .map(reconstructFragmentedCvLine)
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .split(/\n+/)
    .flatMap(splitLongExtractedLine)
    .map((line) => line.trim())
    .filter(isUsefulCvTextLine);
  return (options.dedupeAdjacent ? dedupeAdjacentLines(lines) : lines).join("\n").trim();
}

function reconstructFragmentedCvLine(line = "") {
  const value = String(line || "").trim();
  if (!value) return "";
  return reconstructKnownFragmentedPhrases(value);
}

function reconstructKnownFragmentedPhrases(line = "") {
  let value = String(line || "");
  const phrases = [
    "education",
    "experience",
    "employment",
    "work experience",
    "msc",
    "bsc",
    "ba",
    "ma",
    "mba",
    "phd",
    "skills",
    "technical skills",
    "projects",
    "leadership",
    "certifications",
    "achievements",
    "university",
    "degree",
    "profile",
    "summary",
    "volunteer",
    "internship",
    "management",
    "marketing",
    "analysis",
    "research",
    "coursework"
  ];
  for (const phrase of phrases) {
    const pattern = new RegExp(`\\b${fragmentedPhrasePattern(phrase)}\\b`, "gi");
    value = value.replace(pattern, phrase);
  }
  return value;
}

function fragmentedPhrasePattern(phrase = "") {
  return String(phrase || "")
    .split(/\s+/)
    .map((word) => word.split("").map(escapeRegex).join("\\s*"))
    .join("\\s+");
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function splitLongExtractedLine(line = "") {
  const text = String(line || "").trim();
  if (text.length <= 500) return [text];
  const sectionSplit = text
    .split(/(?=\b(?:profile|summary|education|experience|employment|work experience|projects?|skills|technical skills|leadership|certifications?|awards?|interests)\b\s*:?\s*)/i)
    .map((item) => item.trim())
    .filter(Boolean);
  const source = sectionSplit.length > 1 ? sectionSplit : [text];
  return source.flatMap(chunkLongTextAtWordBoundaries);
}

function chunkLongTextAtWordBoundaries(text = "") {
  const value = String(text || "").trim();
  if (value.length <= 500) return [value];
  const chunks = [];
  let remaining = value;
  while (remaining.length > 500) {
    const breakpoint = Math.max(
      remaining.lastIndexOf(". ", 480),
      remaining.lastIndexOf("; ", 480),
      remaining.lastIndexOf(", ", 480),
      remaining.lastIndexOf(" ", 480)
    );
    const end = breakpoint > 160 ? breakpoint + 1 : 480;
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function isUsefulCvTextLine(line) {
  if (!line || line.length < 2) return false;
  if (line.length > 500) return false;
  const compact = line.replace(/\s/g, "");
  if (compact.length > 120 && !/\s/.test(line)) return false;
  if (/[A-Za-z0-9+/=_-]{160,}/.test(compact)) return false;
  const alnum = (line.match(/[A-Za-z0-9]/g) || []).length;
  const letters = (line.match(/[A-Za-z]/g) || []).length;
  const controls = (line.match(/[\u0000-\u001f\u007f]/g) || []).length;
  if (controls / Math.max(line.length, 1) > 0.02) return false;
  if (alnum / Math.max(line.length, 1) < 0.35) return false;
  if (line.length > 30 && letters < 4) return false;
  return true;
}

function dedupeAdjacentLines(lines) {
  const result = [];
  for (const line of lines) {
    if (result[result.length - 1] !== line) result.push(line);
  }
  return result;
}

function extractionDiagnostics(rawText, cleanText, readability = null, extra = {}) {
  return {
    extractedTextLengthBeforeCleaning: String(rawText || "").length,
    extractedTextLengthAfterCleaning: String(cleanText || "").length,
    rawLength: String(rawText || "").length,
    normalisedLength: String(cleanText || "").length,
    wordCount: readability?.wordCount ?? readability?.tokenCount ?? null,
    sectionHintsFound: readability?.sectionHintsFound || [],
    qualityStatus: readability?.status || null,
    qualityScore: readability?.qualityScore ?? null,
    readability,
    ...extra
  };
}

function parserAttemptsFromDiagnostics(diagnostics = {}) {
  if (!diagnostics) return [];
  if (Array.isArray(diagnostics.parserAttempts) && diagnostics.parserAttempts.length) return diagnostics.parserAttempts;
  const attempts = [];
  if (diagnostics.primaryParser) attempts.push(...parserAttemptsFromDiagnostics(diagnostics.primaryParser));
  if (diagnostics.secondaryParser) attempts.push(...parserAttemptsFromDiagnostics(diagnostics.secondaryParser));
  if (diagnostics.bestParserBeforeStreamFallback) attempts.push(...parserAttemptsFromDiagnostics(diagnostics.bestParserBeforeStreamFallback));
  if (diagnostics.parser || diagnostics.parserError || diagnostics.readability || diagnostics.rawLength != null) {
    attempts.push(parserAttemptFromDiagnostics(diagnostics));
  }
  return attempts.filter(Boolean);
}

function parserAttemptFromDiagnostics(diagnostics = {}) {
  const readability = diagnostics.readability || {};
  const status = readability.status || diagnostics.qualityStatus || (diagnostics.parserError ? "failed" : "unknown");
  return {
    parserName: diagnostics.parser || "unknown",
    parserMode: diagnostics.parserMode || null,
    success: Boolean(!diagnostics.parserError && status !== "failed" && Number(diagnostics.normalisedLength || diagnostics.extractedTextLengthAfterCleaning || 0) > 0),
    pages: diagnostics.pages ?? null,
    rawTextLength: Number(diagnostics.rawLength || diagnostics.extractedTextLengthBeforeCleaning || 0),
    normalisedTextLength: Number(diagnostics.normalisedLength || diagnostics.extractedTextLengthAfterCleaning || 0),
    wordCount: Number(readability.wordCount || readability.tokenCount || diagnostics.wordCount || 0),
    uniqueWordCount: Number(readability.uniqueWordCount || 0),
    alphaRatio: ratioOrNull(readability.alphabeticRatio),
    digitRatio: ratioOrNull(readability.digitRatio),
    alphanumericRatio: ratioOrNull(readability.alphanumericRatio),
    symbolRatio: ratioOrNull(readability.noiseRatio),
    whitespaceRatio: ratioOrNull(readability.whitespaceRatio),
    controlCharacterRatio: ratioOrNull(readability.controlCharacterRatio),
    lineCount: Number(readability.lineCount || readability.lineBreakCount || 0) || (Number(diagnostics.normalisedLength || diagnostics.extractedTextLengthAfterCleaning || 0) > 0 ? 1 : 0),
    averageLineLength: Number(readability.averageLineLength || 0),
    singleCharacterLineCount: Number(readability.singleCharacterLineCount || 0),
    repeatedCharacterScore: ratioOrNull(readability.repeatedCharacterScore || readability.repeatedJunkRatio),
    sectionHintsFound: Array.isArray(readability.sectionHintsFound) ? readability.sectionHintsFound : [],
    qualityScore: Number.isFinite(Number(readability.qualityScore ?? diagnostics.qualityScore)) ? Number(readability.qualityScore ?? diagnostics.qualityScore) : null,
    qualityStatus: status,
    failureReason: diagnostics.parserError || readability.reason || "",
    failedChecks: Array.isArray(readability.failedChecks) ? readability.failedChecks : [],
    warningChecks: Array.isArray(readability.warningChecks) ? readability.warningChecks : [],
    finalReason: readability.finalReason || readability.reason || diagnostics.parserError || ""
  };
}

function ratioOrNull(value) {
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

function assessExtractedTextReadability(text) {
  const value = String(text || "");
  const tokens = value.split(/\s+/).filter(Boolean);
  const tokenCount = tokens.length;
  const lines = value.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const lineBreakCount = (value.match(/\n/g) || []).length;
  const whitespaceCount = (value.match(/\s/g) || []).length;
  const languageTagCount = (value.match(/\b[a-z]{2}-[A-Z]{2}\b/g) || []).length;
  const replacementCharCount = (value.match(/\uFFFD/g) || []).length;
  const oneOrTwoLetterTokens = tokens.filter((token) => /^[A-Za-z]{1,2}$/.test(token)).length;
  const meaningfulWords = tokens.filter(isMeaningfulExtractedWord).length;
  const meaningfulLineCount = lines.filter(isMeaningfulCvLineForQuality).length;
  const uniqueWordCount = new Set(tokens.map((token) => token.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, "")).filter((token) => token.length >= 3)).size;
  const singleCharacterLineCount = lines.filter((line) => /^[A-Za-z]$/.test(line)).length;
  const averageLineLength = lines.length
    ? Math.round(lines.reduce((sum, line) => sum + line.length, 0) / lines.length)
    : 0;
  const alnumCount = (value.match(/[A-Za-z0-9]/g) || []).length;
  const alphaCount = (value.match(/[A-Za-z]/g) || []).length;
  const digitCount = (value.match(/[0-9]/g) || []).length;
  const controlCount = (value.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g) || []).length;
  const cvSignalCount = countCvSignalWords(value);
  const sectionHintsFound = detectCvSectionHints(value);
  const noise = detectPdfExtractionNoise(value);
  const shortTokenRatio = tokenCount ? oneOrTwoLetterTokens / tokenCount : 1;
  const meaningfulWordRatio = tokenCount ? meaningfulWords / tokenCount : 0;
  const languageTagRatio = tokenCount ? languageTagCount / tokenCount : 0;
  const alphanumericRatio = value.length ? alnumCount / value.length : 0;
  const alphabeticRatio = value.length ? alphaCount / value.length : 0;
  const digitRatio = value.length ? digitCount / value.length : 0;
  const whitespaceRatio = value.length ? whitespaceCount / value.length : 0;
  const controlCharacterRatio = value.length ? controlCount / value.length : 0;
  const qualityScore = calculateCvTextQualityScore({
    valueLength: value.length,
    tokenCount,
    meaningfulWords,
    meaningfulLineCount,
    sectionHintCount: sectionHintsFound.length,
    alphanumericRatio,
    alphabeticRatio,
    controlCharacterRatio,
    shortTokenRatio,
    languageTagRatio,
    replacementCharCount,
    noise
  });
  const warnings = [];
  const failedChecks = [];
  const warningChecks = [];
  let status = "good";
  let reason = "";
  const recoverableFragmentedText = hasRecoverableFragmentedText({
    valueLength: value.length,
    tokenCount,
    meaningfulWords,
    uniqueWordCount,
    meaningfulLineCount,
    cvSignalCount,
    sectionHintCount: sectionHintsFound.length,
    alphanumericRatio,
    alphabeticRatio,
    controlCharacterRatio,
    shortTokenRatio,
    noise,
    qualityScore
  });

  if (
    value.length < MIN_USEFUL_PDF_CHARS ||
    (tokenCount < 45 && sectionHintsFound.length < 2) ||
    (meaningfulWords < 25 && sectionHintsFound.length < 2)
  ) {
    status = "failed";
    reason = "too_little_readable_text";
    failedChecks.push("too_little_readable_text");
  } else if (
    !recoverableFragmentedText &&
    (
      replacementCharCount > 20 ||
      noise.xmlLikeCount > 12 ||
      noise.noiseRatio > 0.45 ||
      noise.repeatedJunkRatio > 0.22 ||
      (noise.base64RunCount > 2 && meaningfulWordRatio < 0.35 && cvSignalCount < 2)
    )
  ) {
    status = "failed";
    reason = "binary_or_corrupt_text";
    failedChecks.push("binary_or_corrupt_text");
  } else if (!recoverableFragmentedText && meaningfulWordRatio < 0.12 && shortTokenRatio > 0.6) {
    status = "failed";
    reason = "fragmented_text_noise";
    failedChecks.push("fragmented_text_noise");
  } else if (sectionHintsFound.length === 0 && cvSignalCount === 0 && meaningfulWords < 50 && tokenCount > 80) {
    status = "failed";
    reason = "metadata_or_non_cv_text";
    failedChecks.push("metadata_or_non_cv_text");
  } else if (!recoverableFragmentedText && qualityScore < 30) {
    status = "failed";
    reason = "low_cv_text_quality";
    failedChecks.push("low_cv_text_quality");
  }

  if (status !== "failed") {
    if (value.length < 900 || tokenCount < 140 || meaningfulWords < 80 || qualityScore < 58) {
      warnings.push("The extracted CV text is short or incomplete, so some fields may need editing.");
      warningChecks.push("short_or_incomplete_text");
    }
    if (shortTokenRatio > 0.34 || languageTagRatio > 0.015 || noise.noiseRatio > 0.16 || noise.repeatedJunkRatio > 0.12 || noise.base64RunCount > 2) {
      warnings.push("The extracted CV text looked partially fragmented. Review extracted fields carefully.");
      warningChecks.push("partial_fragmentation");
    }
    if (sectionHintsFound.length < 2 && cvSignalCount < 2) {
      warnings.push("Few common CV sections were detected in the extracted CV text.");
      warningChecks.push("few_cv_sections");
    }
    if (meaningfulWordRatio < 0.35) {
      warnings.push("The extracted CV text had a low useful-word ratio.");
      warningChecks.push("low_meaningful_word_ratio");
    }
    if (meaningfulLineCount < 6 && tokenCount > 100) {
      warnings.push("The extracted CV text had few meaningful lines, which can happen with designed PDFs.");
      warningChecks.push("few_meaningful_lines");
    }
    if (warnings.length) {
      status = "partial";
      reason = "limited_pdf_text_quality";
    }
  }

  return {
    status,
    reason,
    warnings,
    tokenCount,
    wordCount: tokenCount,
    uniqueWordCount,
    meaningfulWords,
    meaningfulLineCount,
    meaningfulWordRatio: Number(meaningfulWordRatio.toFixed(3)),
    alphanumericRatio: Number(alphanumericRatio.toFixed(3)),
    alphabeticRatio: Number(alphabeticRatio.toFixed(3)),
    alphaRatio: Number(alphabeticRatio.toFixed(3)),
    digitRatio: Number(digitRatio.toFixed(3)),
    shortTokenRatio: Number(shortTokenRatio.toFixed(3)),
    languageTagCount,
    languageTagRatio: Number(languageTagRatio.toFixed(3)),
    replacementCharCount,
    controlCharacterRatio: Number(controlCharacterRatio.toFixed(3)),
    whitespaceRatio: Number(whitespaceRatio.toFixed(3)),
    lineBreakCount,
    lineCount: lines.length,
    averageLineLength,
    singleCharacterLineCount,
    cvSignalCount,
    sectionHintsFound,
    qualityScore,
    noiseRatio: Number(noise.noiseRatio.toFixed(3)),
    symbolRatio: Number(noise.noiseRatio.toFixed(3)),
    repeatedJunkRatio: Number(noise.repeatedJunkRatio.toFixed(3)),
    repeatedCharacterScore: Number(noise.repeatedJunkRatio.toFixed(3)),
    xmlLikeCount: noise.xmlLikeCount,
    base64RunCount: noise.base64RunCount,
    failedChecks,
    warningChecks,
    finalReason: reason
  };
}

function hasRecoverableFragmentedText(metrics = {}) {
  const readableCharacters = metrics.alphanumericRatio >= 0.46 &&
    metrics.alphabeticRatio >= 0.34 &&
    Number(metrics.controlCharacterRatio || 0) < 0.03 &&
    Number(metrics.noise?.noiseRatio || 0) < 0.28 &&
    Number(metrics.noise?.base64RunCount || 0) <= 2 &&
    Number(metrics.noise?.xmlLikeCount || 0) <= 8;
  const usefulContent = metrics.meaningfulWords >= 40 ||
    metrics.uniqueWordCount >= 35 ||
    metrics.cvSignalCount >= 2 ||
    metrics.sectionHintCount >= 1 ||
    metrics.meaningfulLineCount >= 5;
  const enoughText = metrics.tokenCount >= 80 || metrics.valueLength >= 700;
  return Boolean(readableCharacters && usefulContent && enoughText && metrics.qualityScore >= 18);
}

function detectPdfExtractionNoise(text = "") {
  const value = String(text || "");
  const compact = value.replace(/\s/g, "");
  const xmlLikeCount = (value.match(/<\/?[a-z][^>]{0,80}>/gi) || []).length;
  const base64RunCount = (compact.match(/[A-Za-z0-9+/=_-]{120,}/g) || []).length;
  const symbolCount = (value.match(/[^\w\s.,;:()/'’&+\-–—]/g) || []).length;
  const repeatedJunkCount = (value.match(/(?:\b[A-Za-z]\b[\s,;|/-]*){18,}/g) || []).join("").length;
  const noiseRatio = value.length ? symbolCount / value.length : 1;
  const repeatedJunkRatio = value.length ? repeatedJunkCount / value.length : 0;
  return {
    hasBinaryNoise: xmlLikeCount > 12 || base64RunCount > 2 || noiseRatio > 0.45 || repeatedJunkRatio > 0.22,
    noiseRatio,
    repeatedJunkRatio,
    xmlLikeCount,
    base64RunCount
  };
}

function validateReadableCvText({ text, readability, diagnostics = {}, minChars = MIN_USEFUL_PDF_CHARS, code, message }) {
  if (String(text || "").length < minChars || readability.status === "failed") {
    const error = cvUploadError(code, message, 400);
    error.diagnostics = {
      ...diagnostics,
      readability
    };
    throw error;
  }
}

function qualityWarningsFromReadability(readability = {}, label = "CV") {
  if (readability.status !== "partial" && readability.status !== "low") return [];
  return [
    `We extracted limited information from this ${label}. Please review carefully or paste your CV text manually for better results.`,
    ...(readability.warnings || [])
  ];
}

function detectCvSectionHints(text = "") {
  return CV_SECTION_HINTS
    .filter((hint) => hint.pattern.test(text))
    .map((hint) => hint.key);
}

function isMeaningfulCvLineForQuality(line = "") {
  const value = String(line || "").trim();
  if (value.length < 8) return false;
  const words = value.split(/\s+/).filter((word) => /[A-Za-z]{2,}/.test(word));
  if (words.length < 3) return false;
  const alnum = (value.match(/[A-Za-z0-9]/g) || []).length;
  return alnum / Math.max(value.length, 1) >= 0.45;
}

function calculateCvTextQualityScore(metrics = {}) {
  let score = 0;
  score += Math.min(24, (metrics.tokenCount / 220) * 24);
  score += Math.min(22, (metrics.meaningfulWords / 150) * 22);
  score += Math.min(18, metrics.sectionHintCount * 3);
  score += Math.min(12, metrics.meaningfulLineCount * 1.2);
  score += Math.min(8, Math.max(0, metrics.alphanumericRatio - 0.35) * 20);
  score += Math.min(6, Math.max(0, metrics.alphabeticRatio - 0.25) * 16);
  score -= Math.min(18, Number(metrics.noise?.noiseRatio || 0) * 70);
  score -= Math.min(14, Number(metrics.shortTokenRatio || 0) * 18);
  score -= Math.min(12, Number(metrics.languageTagRatio || 0) * 240);
  score -= Math.min(16, Number(metrics.noise?.repeatedJunkRatio || 0) * 80);
  score -= Math.min(12, Number(metrics.controlCharacterRatio || 0) * 160);
  score -= Math.min(10, Number(metrics.replacementCharCount || 0) * 0.6);
  if (metrics.noise?.base64RunCount > 2) score -= 8;
  if (metrics.valueLength < 700) score -= 8;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function isMeaningfulExtractedWord(token) {
  const clean = String(token || "").replace(/^[^\w]+|[^\w]+$/g, "");
  if (!/^[A-Za-z][A-Za-z'’.-]{2,}$/.test(clean)) return false;
  if (/^[a-z]{2}-[A-Z]{2}$/.test(clean)) return false;
  if (/^(com|www|http|https|pdf|cid|obj|endobj|stream|endstream)$/i.test(clean)) return false;
  return true;
}

function countCvSignalWords(text) {
  const value = String(text || "").toLowerCase();
  const signals = [
    "education",
    "university",
    "degree",
    "experience",
    "employment",
    "project",
    "skills",
    "leadership",
    "certification",
    "internship",
    "graduate",
    "profile",
    "summary",
    "course",
    "coursework",
    "commercial",
    "management",
    "marketing",
    "analysis",
    "workshop",
    "volunteer"
  ];
  return signals.reduce((count, signal) => count + (value.includes(signal) ? 1 : 0), 0);
}

function cleanFileName(value) {
  return String(value || "")
    .split(/[\\/]/)
    .pop()
    .replace(/[^\w .()\-]/g, "")
    .trim()
    .slice(0, 160);
}

function safeFileNameDiagnosticsFromName(fileName) {
  return {
    fileExtension: safeFileExtension(fileName)
  };
}

function safeFileExtension(fileName) {
  const cleanName = cleanFileName(fileName).toLowerCase();
  const extension = cleanName.match(/\.([a-z0-9]{1,12})$/)?.[1] || "";
  return extension ? `.${extension}` : "";
}

function diagnosticPreviewAllowed(options = {}) {
  return Boolean(options.includePreview) && localDevelopmentOrTestRuntime();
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

function safeDiagnosticFailureReason(error = {}) {
  const reason = error?.diagnostics?.readability?.reason ||
    error?.diagnostics?.parserError ||
    error?.code ||
    "cv_extraction_failed";
  return safeDiagnosticToken(reason);
}

function safeDiagnosticToken(value) {
  const token = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return token || "cv_extraction_failed";
}

function isTxt(fileName, mimeType) {
  return fileName.toLowerCase().endsWith(".txt") || mimeType === "text/plain";
}

function isPdf(fileName, mimeType) {
  return fileName.toLowerCase().endsWith(".pdf") || mimeType === "application/pdf";
}

function isDocx(fileName, mimeType) {
  return fileName.toLowerCase().endsWith(".docx") ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

function cvUploadError(code, message, statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function cvResourceLimitError(reason, parser, details = {}) {
  const error = cvUploadError(
    "CV_FILE_RESOURCE_LIMIT",
    "This CV is too complex to process safely. Upload a simpler PDF, DOCX, or TXT file, or paste the CV text manually.",
    413
  );
  error.diagnostics = {
    parser: String(parser || "cv-file-parser").slice(0, 80),
    resourceLimit: String(reason || "resource_limit").slice(0, 80),
    observed: Number.isFinite(Number(details.observed)) ? Number(details.observed) : null,
    limit: Number.isFinite(Number(details.limit)) ? Number(details.limit) : null
  };
  return error;
}

function isCvResourceLimitError(error) {
  return error?.code === "CV_FILE_RESOURCE_LIMIT";
}

function redactedCvPreview(text) {
  return String(text || "")
    .slice(0, DEBUG_PREVIEW_CHARS)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b(?:\+?44\s?|0)(?:\d[\s-]?){9,11}\b/g, "[phone]")
    .replace(/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi, "[national-insurance]")
    .replace(/\b\d{1,4}\s+[A-Za-z][A-Za-z\s]{3,}\s+(road|street|avenue|lane|drive|close|way|court|place|gardens)\b[^,\n;.]*/gi, "[address]");
}

module.exports = {
  MAX_CV_UPLOAD_BYTES,
  SUPPORTED_CV_FILE_TYPES,
  CV_EXTRACTION_LIMITS,
  extractTextFromCvFile,
  diagnoseCvFileExtraction,
  CV_RESOURCE_TEST_HOOKS: Object.freeze({
    createCvExtractionBudget,
    assertWithinCvExtractionBudget,
    pdfJsTextContentToText
  })
};
