const path = require("node:path");

function resolveWindowIconPath(buildDir, platform = process.platform) {
  if (platform === "win32") {
    return path.join(buildDir, "icon.ico");
  }
  return path.join(buildDir, "icon.png");
}

function resolveTrayIconPath(buildDir, platform = process.platform) {
  if (platform === "darwin") {
    return path.join(buildDir, "trayTemplate.png");
  }
  if (platform === "win32") {
    return path.join(buildDir, "icon.ico");
  }
  return path.join(buildDir, "icon.png");
}

function createTrayIcon(nativeImage, buildDir, platform = process.platform) {
  const iconPath = resolveTrayIconPath(buildDir, platform);
  if (platform === "darwin" && nativeImage?.createFromPath) {
    const img = nativeImage.createFromPath(iconPath);
    if (typeof img.setTemplateImage === "function") {
      img.setTemplateImage(true);
    }
    return img;
  }
  return iconPath;
}

module.exports = {
  resolveWindowIconPath,
  resolveTrayIconPath,
  createTrayIcon,
};
