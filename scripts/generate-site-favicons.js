const fs = require("node:fs");
const path = require("node:path");
const { makePng } = require("./generate-extension-icons");

const rootDir = path.resolve(__dirname, "..");
const siteDir = path.join(rootDir, "site");
const faviconTargets = [
  rootDir,
  siteDir
];

function generateSiteFavicons() {
  const favicon48 = makePng(48);
  const favicon96 = makePng(96);
  const favicon192 = makePng(192);
  const appleTouch = makePng(180);
  const faviconIco = makeIco([16, 32, 48].map((size) => ({ size, png: makePng(size) })));

  for (const targetDir of faviconTargets) {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, "favicon-48x48.png"), favicon48);
    fs.writeFileSync(path.join(targetDir, "favicon-96x96.png"), favicon96);
    fs.writeFileSync(path.join(targetDir, "favicon-192x192.png"), favicon192);
    fs.writeFileSync(path.join(targetDir, "apple-touch-icon.png"), appleTouch);
    fs.writeFileSync(path.join(targetDir, "favicon.ico"), faviconIco);
  }
}

function makeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const directory = Buffer.alloc(entries.length * 16);
  let offset = header.length + directory.length;
  entries.forEach((entry, index) => {
    const base = index * 16;
    directory[base] = entry.size === 256 ? 0 : entry.size;
    directory[base + 1] = entry.size === 256 ? 0 : entry.size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(entry.png.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });

  return Buffer.concat([header, directory, ...entries.map((entry) => entry.png)]);
}

if (require.main === module) {
  generateSiteFavicons();
  console.log("Generated root and site favicon assets");
}

module.exports = { generateSiteFavicons };
