#!/usr/bin/env node

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const {
  CV_EXTRACTION_LIMITS,
  CV_RESOURCE_TEST_HOOKS,
  extractTextFromCvFile
} = require("../api/cv-file-text");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await rejectsResourceLimit(
    docxFile(buildDocx(docxBombXml(CV_EXTRACTION_LIMITS.compressionRatioMinOutputBytes + 1_024))),
    "compressed DOCX ratio bomb",
    "compression_ratio"
  );
  await rejectsResourceLimit(
    docxFile(buildDocx(
      docxBombXml(CV_EXTRACTION_LIMITS.maxDocxInflatedBytes + 1_024),
      { declaredUncompressedSize: 1 }
    )),
    "DOCX output-limit bomb with forged metadata",
    "docx_inflated_bytes"
  );
  await rejectsResourceLimit(
    docxFile(buildDocxWithEntryCount(CV_EXTRACTION_LIMITS.maxDocxArchiveEntries + 1)),
    "DOCX archive-entry excess",
    "docx_archive_entries"
  );

  const pdfBombStream = zlib.deflateSync(
    Buffer.alloc(CV_EXTRACTION_LIMITS.maxPdfStreamInflatedBytes + 1_024, 65),
    { level: 9 }
  );
  await rejectsResourceLimit(
    pdfFile(buildPdf({ stream: pdfBombStream, flate: true })),
    "PDF inflate output bomb",
    "pdf_stream_inflated_bytes"
  );
  const pdfRatioStream = zlib.deflateSync(
    Buffer.alloc(CV_EXTRACTION_LIMITS.compressionRatioMinOutputBytes + 1_024, 66),
    { level: 9 }
  );
  await rejectsResourceLimit(
    pdfFile(buildPdf({ stream: pdfRatioStream, flate: true })),
    "PDF inflate ratio bomb",
    "compression_ratio"
  );
  await rejectsResourceLimit(
    pdfFile(buildPdfWithStreams(CV_EXTRACTION_LIMITS.maxPdfStreams + 1, () => Buffer.from("BT (x) Tj ET", "latin1"))),
    "PDF stream-count excess",
    "pdf_stream_count"
  );

  const aggregateStreamSize = Math.floor(CV_EXTRACTION_LIMITS.maxPdfStreamInflatedBytes * 0.82);
  const aggregateStreams = Math.ceil((CV_EXTRACTION_LIMITS.maxPdfTotalInflatedBytes + 1) / aggregateStreamSize);
  const aggregatePayloads = Array.from({ length: aggregateStreams }, (_, index) => {
    const output = Buffer.alloc(aggregateStreamSize);
    let state = crypto.createHash("sha256").update(`rolesift-cv-limit-${index}`).digest().readUInt32LE(0) || 1;
    for (let offset = 0; offset < output.length; offset += 8) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      output.fill(state & 0xff, offset, Math.min(offset + 8, output.length));
    }
    return zlib.deflateSync(output, { level: 6 });
  });
  await rejectsResourceLimit(
    pdfFile(buildPdfWithStreams(aggregatePayloads.length, (index) => aggregatePayloads[index], { flate: true })),
    "PDF aggregate inflated-byte excess",
    "pdf_total_inflated_bytes"
  );

  await rejectsResourceLimit(
    pdfFile(buildPdf({ declaredPageCount: CV_EXTRACTION_LIMITS.maxPdfPages + 1 })),
    "PDF page-count excess",
    "pdf_page_count"
  );

  await rejectsResourceLimit(
    {
      name: "oversized-text.cv.txt",
      type: "text/plain",
      data_base64: Buffer.alloc(CV_EXTRACTION_LIMITS.maxExtractedTextChars + 1, 67).toString("base64")
    },
    "extracted text excess",
    "extracted_text_chars"
  );

  assertPdfTextItemLimitsAndCooperativeDeadline();

  const validDocx = await extractTextFromCvFile(docxFile(buildDocx(validCvDocxXml())));
  assert.match(validDocx.text, /Education/i);
  assert.match(validDocx.text, /Experience/i);

  const validPdf = await extractTextFromCvFile(pdfFile(buildPdf({ stream: validPdfTextStream() })));
  assert.match(validPdf.text, /Education/i);
  assert.ok(validPdf.text.length >= 250, "valid small PDF should retain useful CV text");

  const validTxt = await extractTextFromCvFile({
    name: "cv.txt",
    type: "text/plain",
    data_base64: Buffer.from(validCvText(), "utf8").toString("base64")
  });
  assert.match(validTxt.text, /Technical Skills/i);

  console.log("CV parser resource-limit checks passed.");
}

function assertPdfTextItemLimitsAndCooperativeDeadline() {
  const item = { str: "evidence", transform: [1, 0, 0, 1, 10, 10], width: 10, height: 10 };
  assert.throws(
    () => CV_RESOURCE_TEST_HOOKS.pdfJsTextContentToText({
      items: Array.from({ length: CV_EXTRACTION_LIMITS.maxPdfTextItemsPerPage + 1 }, () => item)
    }, CV_RESOURCE_TEST_HOOKS.createCvExtractionBudget()),
    (error) => error?.code === "CV_FILE_RESOURCE_LIMIT" && error?.diagnostics?.resourceLimit === "pdf_text_items_per_page"
  );

  const budget = CV_RESOURCE_TEST_HOOKS.createCvExtractionBudget();
  const pages = Math.floor(CV_EXTRACTION_LIMITS.maxPdfTotalTextItems / CV_EXTRACTION_LIMITS.maxPdfTextItemsPerPage);
  for (let page = 0; page < pages; page += 1) {
    CV_RESOURCE_TEST_HOOKS.pdfJsTextContentToText({
      items: Array.from({ length: CV_EXTRACTION_LIMITS.maxPdfTextItemsPerPage }, () => item)
    }, budget);
  }
  assert.throws(
    () => CV_RESOURCE_TEST_HOOKS.pdfJsTextContentToText({ items: [item] }, budget),
    (error) => error?.code === "CV_FILE_RESOURCE_LIMIT" && error?.diagnostics?.resourceLimit === "pdf_text_items_total"
  );

  assert.throws(
    () => CV_RESOURCE_TEST_HOOKS.assertWithinCvExtractionBudget({ deadlineAt: Date.now() - 1 }, "cooperative-deadline-test"),
    (error) => error?.code === "CV_FILE_RESOURCE_LIMIT" && error?.diagnostics?.resourceLimit === "extraction_time_ms"
  );
}

async function rejectsResourceLimit(file, label, expectedReason) {
  await assert.rejects(
    () => extractTextFromCvFile(file),
    (error) => {
      assert.equal(error?.code, "CV_FILE_RESOURCE_LIMIT", `${label} should use the typed resource error`);
      assert.equal(error?.statusCode, 413, `${label} should fail with HTTP 413 semantics`);
      assert.equal(error?.diagnostics?.resourceLimit, expectedReason, `${label} should identify the bounded resource`);
      assert.doesNotMatch(error.message, /A{32}|raw|stream data/i, `${label} should not expose file contents`);
      return true;
    }
  );
}

function docxFile(buffer) {
  return {
    name: "cv.docx",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    data_base64: buffer.toString("base64")
  };
}

function pdfFile(buffer) {
  return {
    name: "cv.pdf",
    type: "application/pdf",
    data_base64: buffer.toString("base64")
  };
}

function validCvText() {
  return [
    "Profile Summary",
    "Graduate analyst with practical experience supporting research, reporting, stakeholder communication, and structured problem solving across university and internship projects.",
    "Education",
    "BSc Economics at Example University with coursework in statistics, financial analysis, data interpretation, and organisational strategy.",
    "Experience",
    "Analyst Intern supporting weekly reporting, customer research, spreadsheet modelling, presentation preparation, and cross-functional project coordination.",
    "Projects",
    "Led a student consulting project, gathered evidence, analysed survey results, presented recommendations, and documented measurable outcomes for the client.",
    "Technical Skills",
    "Excel, SQL, PowerPoint, Python, data visualisation, written communication, teamwork, planning, research, and presentation delivery."
  ].join("\n");
}

function validCvDocxXml() {
  const paragraphs = validCvText()
    .split("\n")
    .map((line) => `<w:p><w:r><w:t>${xmlEscape(line)}</w:t></w:r></w:p>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`;
}

function docxBombXml(size) {
  return `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>${"A".repeat(size)}</w:t></w:r></w:p></w:body></w:document>`;
}

function buildDocx(xml, options = {}) {
  const name = Buffer.from("word/document.xml", "utf8");
  const content = Buffer.from(xml, "utf8");
  const compressed = zlib.deflateRawSync(content, { level: 9 });
  const crc = crc32(content);
  const declaredSize = Number.isFinite(options.declaredUncompressedSize)
    ? options.declaredUncompressedSize
    : content.length;

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(declaredSize, 22);
  local.writeUInt16LE(name.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(declaredSize, 24);
  central.writeUInt16LE(name.length, 28);

  const centralDirectoryOffset = local.length + name.length + compressed.length;
  const centralDirectorySize = central.length + name.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralDirectorySize, 12);
  eocd.writeUInt32LE(centralDirectoryOffset, 16);

  return Buffer.concat([local, name, compressed, central, name, eocd]);
}

function buildDocxWithEntryCount(entryCount) {
  const localName = Buffer.from("placeholder", "utf8");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(localName.length, 26);
  const localPart = Buffer.concat([local, localName]);
  const centralParts = [];
  for (let index = 0; index < entryCount; index += 1) {
    const name = Buffer.from(`entry-${String(index).padStart(4, "0")}`, "utf8");
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(0, 42);
    centralParts.push(central, name);
  }
  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralDirectory, eocd]);
}

function buildPdf(options = {}) {
  const declaredPageCount = Number(options.declaredPageCount || 1);
  const stream = Buffer.isBuffer(options.stream)
    ? options.stream
    : Buffer.from(options.stream || "BT /F1 12 Tf 72 720 Td (Education Experience Skills Projects) Tj ET", "latin1");
  const streamDictionary = `<< /Length ${stream.length}${options.flate ? " /Filter /FlateDecode" : ""} >>`;
  const objects = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
    Buffer.from(`<< /Type /Pages /Kids [3 0 R] /Count ${declaredPageCount} >>`, "latin1"),
    Buffer.from("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "latin1"),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "latin1"),
    Buffer.concat([
      Buffer.from(`${streamDictionary}\nstream\n`, "latin1"),
      stream,
      Buffer.from("\nendstream", "latin1")
    ])
  ];
  return assemblePdf(objects);
}

function buildPdfWithStreams(streamCount, streamForIndex, options = {}) {
  const objects = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "latin1"),
    Buffer.from("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>", "latin1")
  ];
  for (let index = 0; index < streamCount; index += 1) {
    const stream = streamForIndex(index);
    objects.push(Buffer.concat([
      Buffer.from(`<< /Length ${stream.length}${options.flate ? " /Filter /FlateDecode" : ""} >>\nstream\n`, "latin1"),
      stream,
      Buffer.from("\nendstream", "latin1")
    ]));
  }
  return assemblePdf(objects);
}

function assemblePdf(objects) {
  const parts = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets = [0];
  let length = parts[0].length;
  objects.forEach((object, index) => {
    offsets.push(length);
    const wrapped = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, "latin1"),
      object,
      Buffer.from("\nendobj\n", "latin1")
    ]);
    parts.push(wrapped);
    length += wrapped.length;
  });
  const xrefOffset = length;
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    "0000000000 65535 f \n",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  ].join("");
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}

function validPdfTextStream() {
  const lines = validCvText().split("\n");
  const operations = ["BT", "/F1 10 Tf", "72 750 Td"];
  lines.forEach((line, index) => {
    if (index) operations.push("0 -18 Td");
    operations.push(`(${pdfEscape(line)}) Tj`);
  });
  operations.push("ET");
  return Buffer.from(operations.join("\n"), "latin1");
}

function xmlEscape(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function pdfEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
