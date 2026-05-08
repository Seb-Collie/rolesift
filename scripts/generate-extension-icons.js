const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const iconDir = path.join(rootDir, "src", "icons");
const brandIconDir = path.join(rootDir, "src", "assets", "brand");
const chromeStoreIconPath = path.join(rootDir, "chrome-web-store-assets", "rolesift-store-icon-128.png");
const { generateBrandIcons } = require("./generate-brand-icons");
const sizes = [16, 32, 48, 128];

async function generateExtensionIcons() {
  await generateBrandIcons();

  fs.mkdirSync(iconDir, { recursive: true });
  for (const size of sizes) {
    const sourcePath = path.join(brandIconDir, `rolesift-icon-${size}.png`);
    const outputPath = path.join(iconDir, `icon-${size}.png`);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Missing final RoleSift icon asset: ${path.relative(rootDir, sourcePath)}`);
    }
    fs.copyFileSync(sourcePath, outputPath);
  }

  fs.mkdirSync(path.dirname(chromeStoreIconPath), { recursive: true });
  fs.copyFileSync(path.join(brandIconDir, "rolesift-icon-128.png"), chromeStoreIconPath);
}

if (require.main === module) {
  generateExtensionIcons()
    .then(() => {
      console.log(`Synced final RoleSift extension icons into ${path.relative(rootDir, iconDir)}`);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = { generateExtensionIcons };
