const MAC_PLIST_MIME =
  'electron application/osclipboard;format="NSFilenamesPboardType"';
const MAC_FILE_URL_MIME =
  'electron application/osclipboard;format="public.file-url"';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(value) {
  return String(value)
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function posixPathToFileUrl(posixPath) {
  const encoded = String(posixPath)
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `file://${encoded.startsWith("/") ? "" : "/"}${encoded}`;
}

function fileUrlToPosixPath(uri) {
  const parsed = new URL(uri);
  if (parsed.protocol !== "file:" || !parsed.pathname.startsWith("/")) {
    throw new Error("Invalid POSIX file URL");
  }
  return decodeURIComponent(parsed.pathname);
}

function parsePlistFilePaths(xml) {
  if (typeof xml !== "string" || !xml.includes("<plist")) return [];
  const arrayMatch = /<array>([\s\S]*?)<\/array>/i.exec(xml);
  if (!arrayMatch) return [];
  const paths = [];
  const regex = /<string>([\s\S]*?)<\/string>/gi;
  let match;
  while ((match = regex.exec(arrayMatch[1])) !== null) {
    const decoded = unescapeXml(match[1]).trim();
    if (decoded.startsWith("/")) paths.push(decoded);
  }
  return paths;
}

function buildPlistFilePaths(paths) {
  const items = paths
    .filter((p) => typeof p === "string" && p.trim().length > 0)
    .map((p) => `  <string>${escapeXml(p)}</string>`)
    .join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<array>",
    items,
    "</array>",
    "</plist>",
  ].join("\n");
}

async function extractMacFileUriListFromItems(
  items,
  platform = process.platform,
) {
  if (platform !== "darwin" || !Array.isArray(items)) return "";
  for (const item of items) {
    if (!Array.isArray(item?.types)) continue;
    try {
      if (item.types.includes(MAC_PLIST_MIME)) {
        const blob = await item.getType(MAC_PLIST_MIME);
        const xml = Buffer.from(await blob.arrayBuffer()).toString("utf8");
        const paths = parsePlistFilePaths(xml);
        if (paths.length > 0) {
          return paths.map((p) => posixPathToFileUrl(p)).join("\r\n");
        }
      }
      if (item.types.includes(MAC_FILE_URL_MIME)) {
        const blob = await item.getType(MAC_FILE_URL_MIME);
        const raw = Buffer.from(await blob.arrayBuffer())
          .toString("utf8")
          .replace(/\0+$/g, "")
          .trim();
        if (raw.startsWith("file://") && !raw.startsWith("file:///.file/id=")) {
          new URL(raw);
          return raw;
        }
      }
    } catch {}
  }
  return "";
}

function augmentMacFileWritePayload(
  payload,
  uriListText,
  platform = process.platform,
) {
  if (platform !== "darwin" || typeof uriListText !== "string") return false;
  const uris = uriListText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("file://") && !line.startsWith("#"));
  if (!uris.length) return false;

  const paths = [];
  for (const uri of uris) {
    try {
      paths.push(fileUrlToPosixPath(uri));
    } catch {}
  }
  if (!paths.length) return false;

  payload[MAC_PLIST_MIME] = new Blob(
    [Buffer.from(buildPlistFilePaths(paths), "utf8")],
    { type: MAC_PLIST_MIME },
  );
  return true;
}

module.exports = {
  MAC_PLIST_MIME,
  MAC_FILE_URL_MIME,
  parsePlistFilePaths,
  buildPlistFilePaths,
  extractMacFileUriListFromItems,
  augmentMacFileWritePayload,
};
