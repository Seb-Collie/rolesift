(function () {
  const encoder = new TextEncoder();
  const crcTable = buildCrcTable();

  function download(rows, options = {}) {
    const blob = createWorkbookBlob(rows, options);
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = cleanFilename(options.filename || "rolesift-applications.xlsx");
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function createWorkbookBlob(rows, options = {}) {
    const normalizedRows = Array.isArray(rows) ? rows : [];
    const headers = collectHeaders(normalizedRows);
    const files = workbookFiles(headers, normalizedRows, cleanSheetName(options.sheetName || "Applications"));
    return new Blob([createZip(files)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  }

  function workbookFiles(headers, rows, sheetName) {
    return [
      ["[Content_Types].xml", contentTypesXml()],
      ["_rels/.rels", packageRelationshipsXml()],
      ["docProps/app.xml", appPropertiesXml()],
      ["docProps/core.xml", corePropertiesXml()],
      ["xl/workbook.xml", workbookXml(sheetName)],
      ["xl/_rels/workbook.xml.rels", workbookRelationshipsXml()],
      ["xl/worksheets/sheet1.xml", worksheetXml(headers, rows)]
    ];
  }

  function worksheetXml(headers, rows) {
    const dataRows = headers.length
      ? [headers, ...rows.map((row) => headers.map((header) => row?.[header] ?? ""))]
      : [];
    const rowXml = dataRows.map((values, rowIndex) => {
      const cells = values.map((value, columnIndex) => (
        `<c r="${cellReference(columnIndex, rowIndex)}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(formatCellValue(value))}</t></is></c>`
      )).join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    }).join("");
    const lastCell = headers.length && dataRows.length
      ? cellReference(headers.length - 1, dataRows.length - 1)
      : "A1";
    return xmlDocument(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCell}"/><sheetData>${rowXml}</sheetData></worksheet>`
    );
  }

  function contentTypesXml() {
    return xmlDocument(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>'
    );
  }

  function packageRelationshipsXml() {
    return xmlDocument(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>'
    );
  }

  function workbookRelationshipsXml() {
    return xmlDocument(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>'
    );
  }

  function workbookXml(sheetName) {
    return xmlDocument(
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
      '</workbook>'
    );
  }

  function corePropertiesXml() {
    const timestamp = new Date().toISOString();
    return xmlDocument(
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:creator>RoleSift</dc:creator><cp:lastModifiedBy>RoleSift</cp:lastModifiedBy>' +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:modified>` +
      '</cp:coreProperties>'
    );
  }

  function appPropertiesXml() {
    return xmlDocument(
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      '<Application>RoleSift</Application></Properties>'
    );
  }

  function createZip(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const { time, date } = dosDateTime(new Date());

    files.forEach(([name, content]) => {
      const nameBytes = encoder.encode(name);
      const data = encoder.encode(content);
      const checksum = crc32(data);
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true);
      localView.setUint16(10, time, true);
      localView.setUint16(12, date, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, data.length, true);
      localView.setUint32(22, data.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localHeader.set(nameBytes, 30);
      localParts.push(localHeader, data);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(centralHeader.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0x0800, true);
      centralView.setUint16(12, time, true);
      centralView.setUint16(14, date, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, data.length, true);
      centralView.setUint32(24, data.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);
      centralParts.push(centralHeader);
      offset += localHeader.length + data.length;
    });

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, files.length, true);
    endView.setUint16(10, files.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, end]);
  }

  function collectHeaders(rows) {
    const headers = [];
    const seen = new Set();
    rows.forEach((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return;
      Object.keys(row).forEach((key) => {
        if (seen.has(key)) return;
        seen.add(key);
        headers.push(key);
      });
    });
    return headers;
  }

  function cellReference(columnIndex, rowIndex) {
    let column = "";
    let current = columnIndex + 1;
    while (current > 0) {
      current -= 1;
      column = String.fromCharCode(65 + (current % 26)) + column;
      current = Math.floor(current / 26);
    }
    return `${column}${rowIndex + 1}`;
  }

  function formatCellValue(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }

  function cleanSheetName(value) {
    return String(value || "Applications").replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 31) || "Applications";
  }

  function cleanFilename(value) {
    const filename = String(value || "rolesift-applications.xlsx").replace(/[\\/:*?"<>|]/g, "-").trim();
    return filename.toLowerCase().endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  }

  function xmlDocument(body) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`;
  }

  function escapeXml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function dosDateTime(value) {
    const year = Math.max(1980, value.getFullYear());
    return {
      time: (value.getHours() << 11) | (value.getMinutes() << 5) | Math.floor(value.getSeconds() / 2),
      date: ((year - 1980) << 9) | ((value.getMonth() + 1) << 5) | value.getDate()
    };
  }

  function buildCrcTable() {
    return Array.from({ length: 256 }, (_, index) => {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) {
        value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
      }
      return value >>> 0;
    });
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  window.RoleSiftXlsxExport = {
    createWorkbookBlob,
    download
  };
})();
