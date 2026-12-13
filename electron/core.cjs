const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const MAX_ITEM = 10 * 1024 * 1024,
  MAX_TOTAL = 64 * 1024 * 1024;
const DEFAULT_LABELS = {
  image: "剪切板图片",
  files: "复制的文件",
  rich: "富文本片段",
};
function classify(text, formats = []) {
  if (formats.includes("text/uri-list")) return "files";
  if (formats.some((f) => f.startsWith("image/"))) return "image";
  const value = text.trim();
  try {
    const parsed = JSON.parse(value);
    if (parsed !== null && typeof parsed === "object") return "json";
  } catch {}
  if (/^https?:\/\/\S+$/i.test(value)) {
    try {
      new URL(value);
      return "link";
    } catch {}
  }
  if (/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return "color";
  if (formats.includes("text/html") || formats.includes("text/rtf"))
    return "rich";
  if (
    /(?:^|\n)\s*(?:import .+ from |export (?:default |const |function )|(?:const|let|var) \w+\s*=|def \w+\(|function \w+\(|SELECT .+ FROM |<\w+[^>]*>)/im.test(
      value,
    )
  )
    return "code";
  return "text";
}
function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
function computeCanonicalHash(type, content, payloads = [], imageSignature = "") {
  if (type === "files") {
    const uriPayload = payloads.find((p) => p.mime === "text/uri-list");
    const rawUris = uriPayload
      ? Buffer.from(uriPayload.data, "base64").toString("utf8")
      : content;
    const normalizedUris = rawUris
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
      .join("\n");
    return sha256("files:\n" + normalizedUris);
  }
  if (type === "image") {
    if (imageSignature) {
      return sha256("image-pixels:" + imageSignature);
    }
    const imagePayloads = payloads
      .filter((p) => p.mime.startsWith("image/"))
      .sort((a, b) => a.mime.localeCompare(b.mime));
    return sha256("image-bytes:" + JSON.stringify(imagePayloads));
  }
  const normalizedText = String(content || "").replace(/\r\n/g, "\n");
  if (normalizedText.trim().length > 0) {
    return sha256("text:\n" + normalizedText);
  }
  const normalizedRich = [...payloads]
    .sort((a, b) => a.mime.localeCompare(b.mime))
    .map((p) => {
      if (p.mime === "text/html" || p.mime === "text/rtf") {
        const text = Buffer.from(p.data, "base64")
          .toString("utf8")
          .replace(/<meta[^>]*charset[^>]*>/gi, "")
          .replace(/\r\n/g, "\n")
          .trim();
        return { mime: p.mime, text };
      }
      return { mime: p.mime, data: p.data };
    });
  return sha256("rich:\n" + JSON.stringify(normalizedRich));
}
function canonicalKeyForEntry(entry) {
  if (!entry) return "";
  return computeCanonicalHash(
    entry.type,
    entry.content,
    entry.payloads || [],
    entry.imageSignature || "",
  );
}
function hasCustomEntryTitle(entry) {
  const clean = String(entry.title || "").trim();
  if (!clean) return false;
  if (clean === "剪切板片段" || clean === DEFAULT_LABELS[entry.type]) {
    return false;
  }
  const firstLine = String(entry.content || "")
    .trim()
    .split(/\r?\n/)[0]
    ?.slice(0, 90)
    ?.trim();
  if (firstLine && clean === firstLine) return false;
  return true;
}
function mergeEntryPair(primary, duplicate) {
  const title = hasCustomEntryTitle(primary)
    ? primary.title
    : hasCustomEntryTitle(duplicate)
      ? duplicate.title
      : primary.title || duplicate.title;
  const richerPayloads =
    (primary.payloads?.length || 0) >= (duplicate.payloads?.length || 0)
      ? primary.payloads
      : duplicate.payloads;
  const size = richerPayloads.reduce(
    (n, p) => n + Buffer.byteLength(p.data, "base64"),
    0,
  );
  const imageSignature =
    primary.imageSignature || duplicate.imageSignature || undefined;
  const hash = computeCanonicalHash(
    primary.type,
    primary.content,
    richerPayloads,
    imageSignature,
  );
  return {
    ...primary,
    id: duplicate.id || primary.id,
    hash,
    ...(imageSignature ? { imageSignature } : {}),
    title,
    payloads: richerPayloads,
    size: size || primary.size,
    createdAt: Math.min(primary.createdAt, duplicate.createdAt),
    updatedAt: Math.max(primary.updatedAt, duplicate.updatedAt),
    favorite: Boolean(primary.favorite || duplicate.favorite),
    tags: [
      ...new Set([...(duplicate.tags || []), ...(primary.tags || [])]),
    ].slice(0, 8),
    copies: (duplicate.copies || 1) + (primary.copies || 1),
  };
}
function deduplicateEntries(entries) {
  const byKey = new Map();
  const orderedKeys = [];
  for (const raw of entries) {
    const key = canonicalKeyForEntry(raw);
    if (!byKey.has(key)) {
      const normalized = { ...raw, hash: key };
      byKey.set(key, normalized);
      orderedKeys.push(key);
    } else {
      const existing = byKey.get(key);
      const [newer, older] =
        raw.updatedAt > existing.updatedAt ? [raw, existing] : [existing, raw];
      byKey.set(key, mergeEntryPair(newer, older));
    }
  }
  return orderedKeys.map((k) => byKey.get(k));
}
function makeEntry(payloads, now = Date.now(), options = {}) {
  const size = payloads.reduce(
    (n, p) => n + Buffer.byteLength(p.data, "base64"),
    0,
  );
  if (!size) return null;
  if (size > MAX_ITEM) throw new Error("单条内容超过 10 MB，已跳过记录");
  const uriPayload = payloads.find((p) => p.mime === "text/uri-list");
  const plainPayload = payloads.find((p) => p.mime === "text/plain");
  const content = Buffer.from(
    (uriPayload || plainPayload || { data: "" }).data,
    "base64",
  ).toString("utf8");
  const type = classify(
    content,
    payloads.map((p) => p.mime),
  );
  const imageSignature = options.imageSignature || "";
  const hash = computeCanonicalHash(type, content, payloads, imageSignature);
  const title =
    content.trim().split(/\r?\n/)[0]?.slice(0, 90) ||
    DEFAULT_LABELS[type] ||
    "剪切板片段";
  return {
    id: randomUUID(),
    hash,
    ...(imageSignature ? { imageSignature } : {}),
    type,
    title,
    content,
    payloads,
    size,
    createdAt: now,
    updatedAt: now,
    favorite: false,
    tags: [],
    copies: 1,
  };
}
function prune(entries, settings, now = Date.now()) {
  const threshold = settings.retentionDays
    ? now - settings.retentionDays * 86400000
    : 0;
  const kept = entries.filter((e) => e.favorite || e.updatedAt >= threshold);
  let nonFavCount = 0;
  let nonFavTotal = 0;
  for (const e of kept) {
    if (!e.favorite) {
      nonFavCount++;
      nonFavTotal += e.size;
    }
  }
  for (
    let i = kept.length - 1;
    i >= 0 && (nonFavCount > settings.limit || nonFavTotal > MAX_TOTAL);
    i--
  ) {
    if (!kept[i].favorite) {
      nonFavCount--;
      nonFavTotal -= kept[i].size;
      kept.splice(i, 1);
    }
  }
  return kept;
}
function applySettingsPatch(settings, patch, shortcutValue) {
  if (!patch || typeof patch !== "object") throw new Error("无效设置");
  if (patch.paused !== undefined) {
    if (typeof patch.paused !== "boolean") throw new Error("无效暂停状态");
    settings.paused = patch.paused;
  }
  if (patch.theme !== undefined) {
    if (!["light", "dark", "system"].includes(patch.theme))
      throw new Error("无效主题");
    settings.theme = patch.theme;
  }
  if (patch.limit !== undefined) {
    if (![100, 300, 1000].includes(patch.limit))
      throw new Error("无效条数上限");
    settings.limit = patch.limit;
  }
  if (patch.retentionDays !== undefined) {
    if (![0, 7, 30, 90].includes(patch.retentionDays))
      throw new Error("无效保留时长");
    settings.retentionDays = patch.retentionDays;
  }
  if (patch.animations !== undefined) {
    if (typeof patch.animations !== "boolean") throw new Error("无效动画设置");
    settings.animations = patch.animations;
  }
  if (patch.autoPaste !== undefined) {
    if (typeof patch.autoPaste !== "boolean")
      throw new Error("无效自动粘贴设置");
    settings.autoPaste = patch.autoPaste;
  }
  if (patch.viewMode !== undefined) {
    if (!["grid", "list"].includes(patch.viewMode))
      throw new Error("无效视图模式");
    settings.viewMode = patch.viewMode;
  }
  if (patch.sortBy !== undefined) {
    if (!["recent", "old", "size"].includes(patch.sortBy))
      throw new Error("无效排序方式");
    settings.sortBy = patch.sortBy;
  }
  if (patch.sidebarCollapsed !== undefined) {
    if (typeof patch.sidebarCollapsed !== "boolean")
      throw new Error("无效侧栏状态");
    settings.sidebarCollapsed = patch.sidebarCollapsed;
  }
  if (patch.launchAtLogin !== undefined) {
    if (typeof patch.launchAtLogin !== "boolean")
      throw new Error("无效开机启动设置");
    settings.launchAtLogin = patch.launchAtLogin;
  }
  if (shortcutValue) settings.shortcut = shortcutValue;
}
function defaultShortcut(platform = process.platform) {
  return platform === "darwin" ? "Command+Shift+V" : "Control+Shift+V";
}
class Store {
  constructor(dir, { platform = process.platform } = {}) {
    this.file = path.join(dir, "history.json");
    this.favoritesFile = path.join(dir, "favorites.json");
    this.state = {
      version: 1,
      entries: [],
      settings: {
        paused: false,
        theme: "system",
        limit: 300,
        retentionDays: 30,
        shortcut: defaultShortcut(platform),
        animations: true,
        autoPaste: true,
        viewMode: "grid",
        sortBy: "recent",
        sidebarCollapsed: false,
        launchAtLogin: false,
      },
    };
    this.queue = Promise.resolve();
  }
  async load() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const value = JSON.parse(await fs.readFile(this.file, "utf8"));
      if (value.version !== 1 || !Array.isArray(value.entries))
        throw new Error("不支持的数据格式");
      const merged = { ...this.state.settings, ...value.settings };
      if (!["light", "dark", "system"].includes(merged.theme))
        merged.theme = "system";
      if (!["grid", "list"].includes(merged.viewMode)) merged.viewMode = "grid";
      if (!["recent", "old", "size"].includes(merged.sortBy))
        merged.sortBy = "recent";
      merged.sidebarCollapsed = Boolean(merged.sidebarCollapsed);
      merged.launchAtLogin = Boolean(merged.launchAtLogin);
      this.state = {
        ...value,
        settings: merged,
      };
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error(
          "历史文件读取失败，请保留 history.json 并检查文件：" + e.message,
        );
      try {
        const favRaw = JSON.parse(await fs.readFile(this.favoritesFile, "utf8"));
        if (favRaw.version === 1 && Array.isArray(favRaw.entries)) {
          this.state.entries = favRaw.entries.map((entry) => ({
            ...entry,
            favorite: true,
          }));
        }
      } catch {}
    }
    await this.change((s) => {
      s.entries = prune(deduplicateEntries(s.entries), s.settings);
    });
  }
  change(fn) {
    const task = this.queue.then(async () => {
      const next = structuredClone(this.state);
      const result = fn(next);
      await fs.writeFile(this.file + ".tmp", JSON.stringify(next), "utf8");
      await fs.rename(this.file + ".tmp", this.file);
      const favPayload = {
        version: 1,
        entries: next.entries.filter((e) => e.favorite),
      };
      await fs.writeFile(
        this.favoritesFile + ".tmp",
        JSON.stringify(favPayload),
        "utf8",
      );
      await fs.rename(this.favoritesFile + ".tmp", this.favoritesFile);
      this.state = next;
      return result;
    });
    this.queue = task.catch(() => {});
    return task;
  }
  async add(entry) {
    if (!entry) return;
    return this.change((s) => {
      const targetKey = canonicalKeyForEntry(entry);
      const old = s.entries.find(
        (e) => e.hash === targetKey || canonicalKeyForEntry(e) === targetKey,
      );
      s.entries = s.entries.filter(
        (e) => e.hash !== targetKey && canonicalKeyForEntry(e) !== targetKey,
      );
      s.entries.unshift(
        old
          ? mergeEntryPair({ ...entry, copies: 1 }, old)
          : { ...entry, hash: targetKey },
      );
      s.entries = prune(s.entries, s.settings);
    });
  }
  async touch(id, now = Date.now()) {
    if (typeof id !== "string") return;
    return this.change((s) => {
      const current = s.entries.find((e) => e.id === id);
      if (!current) return;
      s.entries = [
        { ...current, updatedAt: now },
        ...s.entries.filter((e) => e.id !== id),
      ];
    });
  }
}
module.exports = {
  classify,
  makeEntry,
  canonicalKeyForEntry,
  deduplicateEntries,
  prune,
  applySettingsPatch,
  defaultShortcut,
  Store,
  MAX_ITEM,
};
