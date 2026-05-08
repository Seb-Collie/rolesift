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
  const samples = size < 48 ? 3 : 2;
  const accum = [0, 0, 0, 0];
  for (let sampleY = 0; sampleY < samples; sampleY += 1) {
    for (let sampleX = 0; sampleX < samples; sampleX += 1) {
      const nx = (x + (sampleX + 0.5) / samples) / size;
      const ny = (y + (sampleY + 0.5) / samples) / size;
      const rgba = samplePixel(nx, ny);
      accum[0] += rgba[0];
      accum[1] += rgba[1];
      accum[2] += rgba[2];
      accum[3] += rgba[3];
    }
  }
  const count = samples * samples;
  return accum.map((value) => Math.round(value / count));
}

function samplePixel(nx, ny) {
  if (!insideRoundedRect(nx - 0.5, ny - 0.5, 0.94, 0.94, 0.22)) return [0, 0, 0, 0];

  let color = tileGradient(nx, ny);
  const cards = [
    { cx: 0.32, cy: 0.62, width: 0.36, height: 0.54, radius: 0.07, angle: -14, from: [31, 182, 255], to: [36, 72, 216], alpha: 0.96 },
    { cx: 0.47, cy: 0.56, width: 0.36, height: 0.56, radius: 0.07, angle: -7, from: [119, 184, 255], to: [124, 60, 255], alpha: 0.97 },
    { cx: 0.64, cy: 0.49, width: 0.37, height: 0.59, radius: 0.07, angle: 7, from: [36, 240, 245], to: [136, 77, 255], alpha: 1, front: true }
  ];

  for (const card of cards) {
    const local = rotatePoint(nx - card.cx, ny - card.cy, -card.angle);
    if (!insideRoundedRect(local.x, local.y, card.width, card.height, card.radius)) continue;
    color = blend(cardGradient(card, local.x, local.y), color, card.alpha);
    if (card.front && isSparkCutout(local.x, local.y, card)) {
      color = [7, 17, 38, 255];
    }
  }

  return color;
}

function tileGradient(nx, ny) {
  const baseMix = clamp(nx * 0.34 + ny * 0.52);
  let color = lerpColor([7, 11, 28], [21, 42, 102], baseMix);
  color = addGlow(color, nx, ny, 0.87, 0.18, [32, 199, 211], 0.26);
  color = addGlow(color, nx, ny, 0.18, 0.12, [124, 92, 255], 0.18);
  return [...color, 255];
}

function cardGradient(card, localX, localY) {
  const diagonal = clamp((localX / card.width + localY / card.height + 1) / 2);
  return [...lerpColor(card.from, card.to, diagonal), 255];
}

function isSparkCutout(localX, localY, card) {
  const x = localX - card.width * 0.03;
  const y = localY + card.height * 0.01;
  const vertical = Math.abs(x) / (card.width * 0.075) + Math.abs(y) / (card.height * 0.21) <= 1;
  const horizontal = Math.abs(x) / (card.width * 0.21) + Math.abs(y) / (card.height * 0.075) <= 1;
  return vertical || horizontal;
}

function insideRoundedRect(localX, localY, width, height, radius) {
  const dx = Math.abs(localX) - width / 2 + radius;
  const dy = Math.abs(localY) - height / 2 + radius;
  if (dx <= 0 && dy <= 0) return true;
  return Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2 <= radius ** 2;
}

function rotatePoint(x, y, degrees) {
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: x * cos - y * sin,
    y: x * sin + y * cos
  };
}

function blend(foreground, background, alpha) {
  return [
    Math.round(foreground[0] * alpha + background[0] * (1 - alpha)),
    Math.round(foreground[1] * alpha + background[1] * (1 - alpha)),
    Math.round(foreground[2] * alpha + background[2] * (1 - alpha)),
    255
  ];
}

function lerpColor(from, to, amount) {
  return [
    Math.round(from[0] + (to[0] - from[0]) * amount),
    Math.round(from[1] + (to[1] - from[1]) * amount),
    Math.round(from[2] + (to[2] - from[2]) * amount)
  ];
}

function addGlow(color, nx, ny, gx, gy, glowColor, strength) {
  const distance = Math.hypot(nx - gx, ny - gy);
  const amount = clamp((0.62 - distance) / 0.62) * strength;
  return lerpColor(color, glowColor, amount);
}

function clamp(value) {
  return Math.max(0, Math.min(1, value));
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

module.exports = { generateExtensionIcons, makePng };
