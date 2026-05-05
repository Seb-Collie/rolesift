const zlib = require("node:zlib");

const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024;
const SUPPORTED_CV_FILE_TYPES = [".pdf", ".docx", ".txt"];
let pdfParseModulePromise = null;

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

  const parsed = await extractTextFromPdfWithParser(buffer);
  if (parsed.text) return parsed;

  const fallback = extractTextFromPdfStreams(binary);
  return {
    ...fallback,
    diagnostics: {
      ...fallback.diagnostics,
      primaryParser: parsed.diagnostics || null
    },
    warnings: [
      ...(parsed.warnings || []),
      ...(fallback.warnings || [])
    ]
  };
}

async function extractTextFromPdfWithParser(buffer) {
  let parser = null;
  try {
    const { PDFParse } = await loadPdfParseModule();
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    const rawText = String(result?.text || "");
    const text = cleanExtractedText(rawText);
    const diagnostics = extractionDiagnostics(rawText, text, assessExtractedTextReadability(text), {
      parser: "pdf-parse",
      pages: Number(result?.total || result?.pages?.length || 0) || null
    });
    return validatePdfExtraction({
      rawText,
      text,
      diagnostics,
      parser: "pdf-parse"
    });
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
  if (text.length < 80) {
    throw cvUploadError(
      "CV_FILE_UNREADABLE",
      "Could not read enough text from that PDF. Please export it as text, try another PDF, or paste the CV text.",
      400
    );
  }
  const readability = diagnostics.readability || assessExtractedTextReadability(text);
  if (readability.status === "failed") {
    const error = cvUploadError(
      "CV_FILE_UNREADABLE",
      "We could not read this PDF cleanly. Please export it as TXT or paste your CV text manually for a better extraction.",
      400
    );
    error.diagnostics = readability;
    throw error;
  }
  const qualityWarnings = [...warnings];
  if (readability.status === "low") {
    qualityWarnings.push("We extracted limited information from this PDF. Please review carefully or paste your CV text manually for better results.");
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
    .map((line) => line.trim())
    .filter(isUsefulCvTextLine);
  return (options.dedupeAdjacent ? dedupeAdjacentLines(lines) : lines).join("\n").trim();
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
  const languageTagCount = (value.match(/\b[a-z]{2}-[A-Z]{2}\b/g) || []).length;
  const replacementCharCount = (value.match(/\uFFFD/g) || []).length;
  const oneOrTwoLetterTokens = tokens.filter((token) => /^[A-Za-z]{1,2}$/.test(token)).length;
  const meaningfulWords = tokens.filter(isMeaningfulExtractedWord).length;
  const cvSignalCount = countCvSignalWords(value);
  const shortTokenRatio = tokenCount ? oneOrTwoLetterTokens / tokenCount : 1;
  const meaningfulWordRatio = tokenCount ? meaningfulWords / tokenCount : 0;
  const languageTagRatio = tokenCount ? languageTagCount / tokenCount : 0;

  const failed =
    (languageTagCount >= 10 && shortTokenRatio > 0.4) ||
    (languageTagRatio > 0.025 && meaningfulWordRatio < 0.2) ||
    (tokenCount > 200 && meaningfulWordRatio < 0.18 && shortTokenRatio > 0.45) ||
    (cvSignalCount === 0 && tokenCount > 120 && meaningfulWordRatio < 0.25) ||
    replacementCharCount > 20;

  return {
    status: failed ? "failed" : "good",
    tokenCount,
    meaningfulWords,
    meaningfulWordRatio: Number(meaningfulWordRatio.toFixed(3)),
    shortTokenRatio: Number(shortTokenRatio.toFixed(3)),
    languageTagCount,
    replacementCharCount,
    cvSignalCount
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
