const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const iconDir = path.join(rootDir, "src", "icons");
const brandIconDir = path.join(rootDir, "src", "assets", "brand");
const sizes = [16, 32, 48, 128];

function generateExtensionIcons() {
  fs.mkdirSync(iconDir, { recursive: true });
  for (const size of sizes) {
    const sourcePath = path.join(brandIconDir, `rolesift-icon-${size}.png`);
    const outputPath = path.join(iconDir, `icon-${size}.png`);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Missing final RoleSift icon asset: ${path.relative(rootDir, sourcePath)}`);
    }
    fs.copyFileSync(sourcePath, outputPath);
  }
}

if (require.main === module) {
  generateExtensionIcons();
  console.log(`Synced final RoleSift extension icons into ${path.relative(rootDir, iconDir)}`);
}

module.exports = { generateExtensionIcons };
