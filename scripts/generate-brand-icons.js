const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const rootDir = path.resolve(__dirname, "..");
const sourceLogoDir = resolveLogoSourceDir();
const brandDir = path.join(rootDir, "src", "assets", "brand");
const assetDir = path.join(rootDir, "src", "assets");
const siteBrandDir = path.join(rootDir, "site", "assets", "brand");
const siteDir = path.join(rootDir, "site");
const lightLogoSourcePath = path.join(sourceLogoDir, "Untitled design (7).png");
const darkLogoSourcePath = path.join(sourceLogoDir, "Untitled design (8).png");
const artworkLogoSourcePath = path.join(sourceLogoDir, "Untitled design (9).png");

const iconSizes = [16, 32, 48, 96, 128, 180, 192, 512];
const genericIconSize = 720;
const canonicalIconSize = 1024;

function resolveLogoSourceDir() {
  for (const dirname of ["logo", "Logo"]) {
    const candidate = path.join(rootDir, dirname);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(rootDir, "logo");
}

async function generateBrandIcons() {
  assertSourceLogo(lightLogoSourcePath);
  assertSourceLogo(darkLogoSourcePath);
  assertSourceLogo(artworkLogoSourcePath);

  fs.mkdirSync(brandDir, { recursive: true });
  syncWordmarkAssets();

  const logo = await loadImage(lightLogoSourcePath);
  const sourceCanvas = createCanvas(logo.width, logo.height);
  const sourceContext = sourceCanvas.getContext("2d");
  sourceContext.drawImage(logo, 0, 0);

  const sourceImageData = sourceContext.getImageData(0, 0, logo.width, logo.height);
  const iconBounds = findIconComponentBounds(sourceImageData, logo.width, logo.height);
  const paddedBounds = addSymmetricPadding(iconBounds, logo.width, logo.height);

  await writeIcon(sourceCanvas, paddedBounds, canonicalIconSize, path.join(brandDir, "rolesift-icon-canonical.png"));
  await writeIcon(sourceCanvas, paddedBounds, genericIconSize, path.join(brandDir, "rolesift-icon.png"));

  for (const size of iconSizes) {
    await writeIcon(sourceCanvas, paddedBounds, size, path.join(brandDir, `rolesift-icon-${size}.png`));
  }

  syncSiteBrandIcons();
}

function assertSourceLogo(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing RoleSift logo source asset: ${path.relative(rootDir, filePath)}`);
  }
}

function syncWordmarkAssets() {
  fs.mkdirSync(assetDir, { recursive: true });
  fs.mkdirSync(brandDir, { recursive: true });
  fs.mkdirSync(siteDir, { recursive: true });
  fs.mkdirSync(siteBrandDir, { recursive: true });

  const targets = [
    [lightLogoSourcePath, path.join(brandDir, "rolesift-logo.png")],
    [lightLogoSourcePath, path.join(brandDir, "rolesift-logo-light.png")],
    [lightLogoSourcePath, path.join(siteBrandDir, "rolesift-logo.png")],
    [lightLogoSourcePath, path.join(siteBrandDir, "rolesift-logo-light.png")],
    [darkLogoSourcePath, path.join(brandDir, "rolesift-logo-dark.png")],
    [darkLogoSourcePath, path.join(assetDir, "rolesift-logo-wordmark.png")],
    [darkLogoSourcePath, path.join(siteBrandDir, "rolesift-logo-dark.png")],
    [darkLogoSourcePath, path.join(siteDir, "rolesift-logo-wordmark.png")],
    [artworkLogoSourcePath, path.join(brandDir, "rolesift-logo-artwork.png")],
    [artworkLogoSourcePath, path.join(siteBrandDir, "rolesift-logo-artwork.png")]
  ];

  for (const [source, destination] of targets) {
    fs.copyFileSync(source, destination);
  }
}

function findIconComponentBounds(imageData, width, height) {
  const data = imageData.data;
  const visited = new Uint8Array(width * height);
  let best = null;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (visited[index] || data[index * 4 + 3] <= 12) continue;

      const component = floodFillAlphaComponent(data, visited, width, height, x, y);
      if (component.count < 1200) continue;

      const componentWidth = component.maxX - component.minX + 1;
      const componentHeight = component.maxY - component.minY + 1;
      const ratio = componentWidth / componentHeight;
      const squareWeight = Math.max(0.2, 1 - Math.abs(1 - ratio));
      const score = component.count * squareWeight;

      if (!best || score > best.score) {
        best = { ...component, score };
      }
    }
  }

  if (!best) {
    throw new Error("Could not locate the RoleSift stacked-card icon inside the canonical logo.");
  }

  return best;
}

function floodFillAlphaComponent(data, visited, width, height, startX, startY) {
  const stack = [[startX, startY]];
  let count = 0;
  let minX = startX;
  let maxX = startX;
  let minY = startY;
  let maxY = startY;

  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= width || y >= height) continue;

    const index = y * width + x;
    if (visited[index]) continue;
    visited[index] = 1;

    if (data[index * 4 + 3] <= 12) continue;

    count += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  return { count, minX, maxX, minY, maxY };
}

function addSymmetricPadding(bounds, canvasWidth, canvasHeight) {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  const padding = Math.ceil(Math.max(width, height) * 0.08);

  return {
    x: Math.max(0, bounds.minX - padding),
    y: Math.max(0, bounds.minY - padding),
    width: Math.min(canvasWidth, bounds.maxX + padding + 1) - Math.max(0, bounds.minX - padding),
    height: Math.min(canvasHeight, bounds.maxY + padding + 1) - Math.max(0, bounds.minY - padding)
  };
}

async function writeIcon(sourceCanvas, bounds, size, outputPath) {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext("2d");
  const maxArtworkSize = size * (size <= 32 ? 0.86 : 0.84);
  const scale = Math.min(maxArtworkSize / bounds.width, maxArtworkSize / bounds.height);
  const drawWidth = Math.round(bounds.width * scale);
  const drawHeight = Math.round(bounds.height * scale);
  const drawX = Math.round((size - drawWidth) / 2);
  const drawY = Math.round((size - drawHeight) / 2);

  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    sourceCanvas,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    drawX,
    drawY,
    drawWidth,
    drawHeight
  );

  fs.writeFileSync(outputPath, await canvas.encode("png"));
}

function syncSiteBrandIcons() {
  fs.mkdirSync(siteBrandDir, { recursive: true });
  const files = [
    "rolesift-icon-canonical.png",
    "rolesift-icon.png",
    ...iconSizes.map((size) => `rolesift-icon-${size}.png`),
    "rolesift-logo.png",
    "rolesift-logo-light.png",
    "rolesift-logo-dark.png",
    "rolesift-logo-artwork.png"
  ];

  for (const file of files) {
    fs.copyFileSync(path.join(brandDir, file), path.join(siteBrandDir, file));
  }
}

if (require.main === module) {
  generateBrandIcons()
    .then(() => {
      console.log(`Generated centered RoleSift brand icons in ${path.relative(rootDir, brandDir)}`);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = { generateBrandIcons };
