const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const rootDir = path.resolve(__dirname, "..");
const iconDir = path.join(rootDir, "src", "icons");
const sizes = [16, 32, 48, 128];

function generateExtensionIcons() {
  fs.mkdirSync(iconDir, { recursive: true });
  for (const size of sizes) {
    const filePath = path.join(iconDir, `icon-${size}.png`);
    fs.writeFileSync(filePath, makePng(size));
  }
}

function makePng(size) {
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = 1 + x * 4;
      const [r, g, b, a] = pixel(size, x, y);
      row[offset] = r;
      row[offset + 1] = g;
      row[offset + 2] = b;
      row[offset + 3] = a;
    }
    rows.push(row);
  }

  const raw = Buffer.concat(rows);
  const chunks = [
    chunk("IHDR", ihdr(size)),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ];
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}

function pixel(size, x, y) {
  const nx = x / (size - 1);
  const ny = y / (size - 1);
  const radius = 0.18;
  const dx = nx < radius ? radius - nx : nx > 1 - radius ? nx - (1 - radius) : 0;
  const dy = ny < radius ? radius - ny : ny > 1 - radius ? ny - (1 - radius) : 0;
  if (dx * dx + dy * dy > radius * radius) return [0, 0, 0, 0];

  const bg = gradient(nx, ny);
  if (isRolecheckMark(nx, ny)) return [255, 255, 255, 255];
  if (isAccentCut(nx, ny)) return [96, 165, 250, 255];
  return bg;
}

function gradient(nx, ny) {
  const mix = Math.max(0, Math.min(1, nx * 0.55 + ny * 0.35));
  return [
    Math.round(15 + mix * 19),
    Math.round(23 + mix * 61),
    Math.round(42 + mix * 111),
    255
  ];
}

function isRolecheckMark(nx, ny) {
  const vertical = nx >= 0.24 && nx <= 0.34 && ny >= 0.22 && ny <= 0.78;
  const top = nx >= 0.30 && nx <= 0.66 && ny >= 0.22 && ny <= 0.32;
  const bowlRight = nx >= 0.60 && nx <= 0.70 && ny >= 0.28 && ny <= 0.48;
  const middle = nx >= 0.30 && nx <= 0.64 && ny >= 0.46 && ny <= 0.56;
  const diagonal = nx >= 0.45 && nx <= 0.74 && ny >= 0.54 && ny <= 0.80 && Math.abs(ny - (0.33 + nx * 0.63)) < 0.055;
  return vertical || top || bowlRight || middle || diagonal;
}

function isAccentCut(nx, ny) {
  return nx >= 0.68 && nx <= 0.78 && ny >= 0.18 && ny <= 0.82;
}

function ihdr(size) {
  const buffer = Buffer.alloc(13);
  buffer.writeUInt32BE(size, 0);
  buffer.writeUInt32BE(size, 4);
  buffer[8] = 8;
  buffer[9] = 6;
  buffer[10] = 0;
  buffer[11] = 0;
  buffer[12] = 0;
  return buffer;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

if (require.main === module) {
  generateExtensionIcons();
  console.log(`Generated extension icons in ${path.relative(rootDir, iconDir)}`);
}

module.exports = { generateExtensionIcons };
