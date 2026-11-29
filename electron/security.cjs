const { fileURLToPath } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
// Windows portable launches can expose an 8.3 path in Chromium and a long
// path in Node. Compare resolved file identities, never URL prefixes.
function sameLocalFile(
  url,
  expected,
  resolve = fs.realpathSync,
  platform = process.platform,
) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "file:" || parsed.search || parsed.hash)
      return false;
    const canonical = (p) => {
      const resolved = path.normalize(resolve(p));
      return platform === "win32" ? resolved.toLowerCase() : resolved;
    };
    return canonical(fileURLToPath(parsed)) === canonical(expected);
  } catch {
    return false;
  }
}
function trustedSender(event, window, expected) {
  return (
    !!window &&
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame?.frameTreeNodeId ===
      window.webContents.mainFrame.frameTreeNodeId &&
    sameLocalFile(event.senderFrame.url, expected)
  );
}
module.exports = { sameLocalFile, trustedSender };
