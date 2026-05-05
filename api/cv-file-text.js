const zlib = require("node:zlib");

const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024;
const SUPPORTED_CV_FILE_TYPES = [".pdf", ".docx", ".txt"];
const MIN_USEFUL_PDF_CHARS = 250;
let pdfParseModulePromise = null;
let pdfJsModulePromise = null;

async function extractTextFromCvFile(file = {}) {
  const fileName = cleanFileName(file.name || file.file_name || file.filename || "");
  const mimeType = String(file.type || file.mime_type || file.mimeType || "").toLowerCase();
  const buffer = decodeBase64File(file.data_base64 || file.base64 || file.content_base64 || file.data || "");
  validateFile(fileName, mimeType, buffer);

  if (isTxt(fileName, mimeType)) {
    const rawText = buffer.toString("utf8");
    const text = cleanExtractedText(rawText);
    return {
      text,
      diagnostics: extractionDiagnostics(rawText, text),
      warnings: [`TXT upload processed from ${fileName}. The original file was not stored.`]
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
      warnings: [`DOCX upload processed from ${fileName}. The original file was not stored.`]
    };
  }

  throw cvUploadError("UNSUPPORTED_CV_FILE_TYPE", "Upload a PDF, DOCX, or TXT CV file.", 415);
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

  const best = chooseBestPdfTextCandidate(candidates);
  if (best) {
    return validatePdfExtraction({
      ...best,
      warnings: dedupeWarnings(best.warnings || [])
    });
  }

  const fallback = extractTextFromPdfStreams(binary);
  return {
    ...fallback,
    diagnostics: {
      ...fallback.diagnostics,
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
          parser: "pdf-parse",
          parserMode: mode.name,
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
        warnings: ["Primary PDF parser could not extract readable text; RoleCheck tried a fallback text extractor."]
      };
    }
    return {
      ...best,
      warnings: ["RoleCheck parsed this PDF with the primary PDF parser."]
    };
  } catch (error) {
    return {
      text: "",
      diagnostics: {
        parser: "pdf-parse",
        parserError: classifyPdfParserError(error)
      },
      warnings: ["Primary PDF parser could not read this file; RoleCheck tried a fallback text extractor."]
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

async function extractTextFromPdfWithPdfJs(buffer) {
  let document = null;
  try {
    const pdfjs = await loadPdfJsModule();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true,
      isEvalSupported: false,
      useSystemFonts: true
    });
    document = await loadingTask.promise;
    const pageTexts = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent({ disableNormalization: false });
      pageTexts.push(pdfJsTextContentToText(textContent));
      page.cleanup();
    }
    const rawText = pageTexts.join("\n\n");
    const candidate = pdfTextCandidate(rawText, {
      parser: "pdfjs-dist",
      parserMode: "positioned-items",
      pages: document.numPages || null
    });
    return {
      ...candidate,
      warnings: ["RoleCheck used a secondary PDF parser. Please review the extracted profile carefully."]
    };
  } catch (error) {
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
    }
  }
}

function loadPdfJsModule() {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = import("pdfjs-dist/legacy/build/pdf.mjs");
  }
  return pdfJsModulePromise;
}

function pdfJsTextContentToText(textContent = {}) {
  const items = Array.isArray(textContent.items) ? textContent.items : [];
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
  const text = cleanExtractedText(rawText);
  const readability = assessExtractedTextReadability(text);
  return {
    rawText,
    text,
    diagnostics: extractionDiagnostics(rawText, text, readability, extra),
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

function extractTextFromPdfStreams(binary) {
  const chunks = [];
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n?([\s\S]*?)\r?\n?endstream/g;
  let match;
  while ((match = streamRegex.exec(binary))) {
    const dictionary = match[1] || "";
    let streamBuffer = Buffer.from(match[2] || "", "latin1");
    streamBuffer = trimPdfStreamBytes(streamBuffer);
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        streamBuffer = zlib.inflateSync(streamBuffer);
      } catch {
        continue;
      }
    }
    const streamText = streamBuffer.toString("latin1");
    if (!looksLikePdfTextStream(streamText)) continue;
    const extracted = extractPdfVisibleStrings(streamText);
    if (extracted) chunks.push(extracted);
  }

  const rawText = chunks.join("\n");
  const text = cleanExtractedText(rawText, { dedupeAdjacent: true });
  const diagnostics = extractionDiagnostics(rawText, text, assessExtractedTextReadability(text), {
    parser: "rolecheck-lightweight-pdf-streams",
    pages: null
  });
  return validatePdfExtraction({
    rawText,
    text,
    diagnostics,
    parser: "rolecheck-lightweight-pdf-streams",
    warnings: ["RoleCheck used a fallback PDF parser. Please review the extracted profile carefully."]
  });
}

function validatePdfExtraction({ text, diagnostics, parser, warnings = [] }) {
  const readability = diagnostics.readability || assessExtractedTextReadability(text);
  if (text.length < MIN_USEFUL_PDF_CHARS) {
    const error = cvUploadError(
      "CV_FILE_UNREADABLE",
      "We could not read enough useful text from this PDF. Please upload a simpler text-based PDF, export as TXT, or paste your CV text manually.",
      400
    );
    error.diagnostics = {
      ...diagnostics,
      readability
    };
    throw error;
  }
  if (readability.status === "failed") {
    const error = cvUploadError(
      "CV_FILE_UNREADABLE",
      "We could not read enough useful text from this PDF. Please upload a simpler text-based PDF, export as TXT, or paste your CV text manually.",
      400
    );
    error.diagnostics = {
      ...diagnostics,
      readability
    };
    throw error;
  }
  const qualityWarnings = [...warnings];
  if (readability.status === "partial" || readability.status === "low") {
    qualityWarnings.push("We extracted limited information from this PDF. Please review carefully or paste your CV text manually for better results.");
    qualityWarnings.push(...(readability.warnings || []));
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

function extractTextFromDocx(buffer) {
  const xml = readZipEntry(buffer, "word/document.xml");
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
  const text = cleanExtractedText(rawText);
  if (text.length < 80) {
    throw cvUploadError("CV_FILE_UNREADABLE", "Could not read enough text from that DOCX. Please paste the CV text instead.", 400);
  }
  return {
    text,
    diagnostics: extractionDiagnostics(rawText, text)
  };
}

function readZipEntry(buffer, targetName) {
  const eocdOffset = findEndOfCentralDirectory(buffer);
  if (eocdOffset < 0) throw cvUploadError("CV_FILE_INVALID", "That file does not look like a valid DOCX.", 400);
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);
  let offset = centralDirectoryOffset;
  while (offset + 46 < buffer.length && buffer.readUInt32LE(offset) === 0x02014b50) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (name === targetName) {
      return readZipLocalEntry(buffer, localHeaderOffset, compressedSize, method).toString("utf8");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return "";
}

function readZipLocalEntry(buffer, offset, compressedSize, method) {
  if (buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw cvUploadError("CV_FILE_INVALID", "The DOCX file structure could not be read.", 400);
  }
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  const data = buffer.subarray(dataStart, dataStart + compressedSize);
  if (method === 0) return data;
  if (method === 8) return zlib.inflateRawSync(data);
  throw cvUploadError("CV_FILE_UNSUPPORTED_COMPRESSION", "That DOCX compression format is not supported. Please paste the CV text instead.", 415);
}

function findEndOfCentralDirectory(buffer) {
  for (let offset = buffer.length - 22; offset >= 0 && offset > buffer.length - 66000; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  return -1;
}

function cleanExtractedText(value, options = {}) {
  const lines = String(value || "")
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .split(/\n+/)
    .flatMap(splitLongExtractedLine)
    .map((line) => line.trim())
    .filter(isUsefulCvTextLine);
  return (options.dedupeAdjacent ? dedupeAdjacentLines(lines) : lines).join("\n").trim();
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
    readability,
    ...extra
  };
}

function assessExtractedTextReadability(text) {
  const value = String(text || "");
  const tokens = value.split(/\s+/).filter(Boolean);
  const tokenCount = tokens.length;
  const lineBreakCount = (value.match(/\n/g) || []).length;
  const languageTagCount = (value.match(/\b[a-z]{2}-[A-Z]{2}\b/g) || []).length;
  const replacementCharCount = (value.match(/\uFFFD/g) || []).length;
  const oneOrTwoLetterTokens = tokens.filter((token) => /^[A-Za-z]{1,2}$/.test(token)).length;
  const meaningfulWords = tokens.filter(isMeaningfulExtractedWord).length;
  const alnumCount = (value.match(/[A-Za-z0-9]/g) || []).length;
  const alphaCount = (value.match(/[A-Za-z]/g) || []).length;
  const controlCount = (value.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g) || []).length;
  const cvSignalCount = countCvSignalWords(value);
  const noise = detectPdfExtractionNoise(value);
  const shortTokenRatio = tokenCount ? oneOrTwoLetterTokens / tokenCount : 1;
  const meaningfulWordRatio = tokenCount ? meaningfulWords / tokenCount : 0;
  const languageTagRatio = tokenCount ? languageTagCount / tokenCount : 0;
  const alphanumericRatio = value.length ? alnumCount / value.length : 0;
  const alphabeticRatio = value.length ? alphaCount / value.length : 0;
  const controlCharacterRatio = value.length ? controlCount / value.length : 0;
  const warnings = [];
  let status = "good";
  let reason = "";

  if (value.length < MIN_USEFUL_PDF_CHARS || tokenCount < 45 || meaningfulWords < 25) {
    status = "failed";
    reason = "too_little_readable_text";
  } else if (
    replacementCharCount > 20 ||
    noise.xmlLikeCount > 12 ||
    noise.noiseRatio > 0.45 ||
    (noise.base64RunCount > 2 && meaningfulWordRatio < 0.35 && cvSignalCount < 2)
  ) {
    status = "failed";
    reason = "binary_or_corrupt_text";
  } else if (meaningfulWordRatio < 0.12 && shortTokenRatio > 0.6) {
    status = "failed";
    reason = "fragmented_text_noise";
  } else if (cvSignalCount === 0 && meaningfulWords < 50 && tokenCount > 80) {
    status = "failed";
    reason = "metadata_or_non_cv_text";
  }

  if (status !== "failed") {
    if (value.length < 900 || tokenCount < 140 || meaningfulWords < 80) {
      warnings.push("The extracted PDF text is short, so some CV fields may be incomplete.");
    }
    if (shortTokenRatio > 0.34 || languageTagRatio > 0.015 || noise.noiseRatio > 0.16 || noise.base64RunCount > 2) {
      warnings.push("The PDF text looked partially fragmented. Review extracted fields carefully.");
    }
    if (cvSignalCount < 2) {
      warnings.push("Few common CV sections were detected in the extracted PDF text.");
    }
    if (meaningfulWordRatio < 0.35) {
      warnings.push("The extracted PDF text had a low useful-word ratio.");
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
    meaningfulWords,
    meaningfulWordRatio: Number(meaningfulWordRatio.toFixed(3)),
    alphanumericRatio: Number(alphanumericRatio.toFixed(3)),
    alphabeticRatio: Number(alphabeticRatio.toFixed(3)),
    shortTokenRatio: Number(shortTokenRatio.toFixed(3)),
    languageTagCount,
    languageTagRatio: Number(languageTagRatio.toFixed(3)),
    replacementCharCount,
    controlCharacterRatio: Number(controlCharacterRatio.toFixed(3)),
    lineBreakCount,
    cvSignalCount,
    noiseRatio: Number(noise.noiseRatio.toFixed(3)),
    xmlLikeCount: noise.xmlLikeCount,
    base64RunCount: noise.base64RunCount
  };
}

function detectPdfExtractionNoise(text = "") {
  const value = String(text || "");
  const compact = value.replace(/\s/g, "");
  const xmlLikeCount = (value.match(/<\/?[a-z][^>]{0,80}>/gi) || []).length;
  const base64RunCount = (compact.match(/[A-Za-z0-9+/=_-]{120,}/g) || []).length;
  const symbolCount = (value.match(/[^\w\s.,;:()/'’&+\-–—]/g) || []).length;
  const noiseRatio = value.length ? symbolCount / value.length : 1;
  return {
    hasBinaryNoise: xmlLikeCount > 12 || base64RunCount > 2 || noiseRatio > 0.45,
    noiseRatio,
    xmlLikeCount,
    base64RunCount
  };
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

module.exports = {
  MAX_CV_UPLOAD_BYTES,
  SUPPORTED_CV_FILE_TYPES,
  extractTextFromCvFile
};
