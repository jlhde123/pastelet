import type { Entry } from "../types.ts";

export interface ParsedFileRef {
  name: string;
  ext: string;
  dir: string;
  raw: string;
}

export interface ParsedColor {
  hex: string;
  rgb: string;
  hsl: string;
  isLight: boolean;
}

export type TimeGroup = "today" | "yesterday" | "earlier";

export const TIME_GROUP_LABELS: Record<TimeGroup, string> = {
  today: "今天",
  yesterday: "昨天",
  earlier: "更早",
};

const DEFAULT_TYPE_TITLES: Record<string, string> = {
  image: "剪切板图片",
  files: "复制的文件",
  rich: "富文本片段",
};

export function isMacPlatform(platform?: string): boolean {
  const value =
    platform ??
    (typeof navigator !== "undefined" ? navigator.platform : "");
  return value === "darwin" || /mac/i.test(value);
}

export function defaultShortcut(platform?: string): string {
  return isMacPlatform(platform) ? "Command+Shift+V" : "Control+Shift+V";
}

export function modSymbol(platform?: string): string {
  return isMacPlatform(platform) ? "⌘" : "Ctrl";
}

export function altSymbol(platform?: string): string {
  return isMacPlatform(platform) ? "⌥" : "Alt";
}

export function shortcutLabel(value: string): string {
  return value
    .split("+")
    .map(
      (key) =>
        ({ Control: "Ctrl", Command: "⌘", Super: "Win", Space: "空格" })[key] ||
        key,
    )
    .join(" + ");
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function formatFullTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getTimeGroup(timestamp: number, now = Date.now()): TimeGroup {
  const todayStart = startOfDay(now);
  if (timestamp >= todayStart) return "today";
  const yesterdayStart = todayStart - 86400000;
  if (timestamp >= yesterdayStart) return "yesterday";
  return "earlier";
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  if (diff < 45 * 1000) return "刚刚";
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;

  const date = new Date(timestamp);
  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const group = getTimeGroup(timestamp, now);
  if (group === "today") return `今天 ${hm}`;
  if (group === "yesterday") return `昨天 ${hm}`;

  const nowDate = new Date(now);
  const md = `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
  if (date.getFullYear() === nowDate.getFullYear()) {
    return `${md} ${hm}`;
  }
  return `${date.getFullYear()}/${md}`;
}

export function parseFileUriList(content: string): ParsedFileRef[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  return lines.map((raw) => {
    let normalized = raw;
    try {
      if (/^file:\/\//i.test(raw)) {
        const u = new URL(raw);
        let pathname = decodeURIComponent(u.pathname);
        if (/^\/[A-Za-z]:\//.test(pathname)) {
          pathname = pathname.slice(1);
        }
        normalized = u.host ? `//${u.host}${pathname}` : pathname;
      } else {
        normalized = decodeURIComponent(raw).replace(/\\/g, "/");
      }
    } catch {
      normalized = raw.replace(/^file:\/\/\/?/i, "").replace(/\\/g, "/");
    }

    const clean = normalized.replace(/\/+$/, "");
    const slashIndex = clean.lastIndexOf("/");
    const name = slashIndex >= 0 ? clean.slice(slashIndex + 1) : clean;
    const dir = slashIndex >= 0 ? clean.slice(0, slashIndex) : "";
    const dotIndex = name.lastIndexOf(".");
    const ext =
      dotIndex > 0 && dotIndex < name.length - 1
        ? name.slice(dotIndex + 1).toUpperCase()
        : "";

    return {
      name: name || raw,
      ext,
      dir,
      raw,
    };
  });
}

export function parseHexColor(value: string): ParsedColor | null {
  const trimmed = value.trim();
  const match = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.exec(
    trimmed,
  );
  if (!match) return null;

  let raw = match[1].toUpperCase();
  if (raw.length === 3 || raw.length === 4) {
    raw = raw
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }

  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  const a = raw.length === 8 ? parseInt(raw.slice(6, 8), 16) : 255;

  const hex = `#${raw}`;
  const rgb =
    a < 255
      ? `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(2)})`
      : `rgb(${r}, ${g}, ${b})`;

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  const hsl = `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
  // Perceptual luminance check for readable foreground contrast
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  const isLight = yiq >= 155;

  return { hex, rgb, hsl, isLight };
}

export function isCustomTitle(
  title: string,
  content: string,
  type: string,
): boolean {
  const cleanTitle = title.trim();
  if (!cleanTitle) return false;
  if (cleanTitle === "剪切板片段" || cleanTitle === DEFAULT_TYPE_TITLES[type]) {
    return false;
  }
  const autoFirstLine = content.trim().split(/\r?\n/)[0]?.slice(0, 90)?.trim();
  if (autoFirstLine && cleanTitle === autoFirstLine) {
    return false;
  }
  return true;
}

export function decodePayloadText(entry: Entry): string {
  const p = entry.payloads.find(
    (item) => item.mime === "text/html" || item.mime === "text/rtf",
  );
  if (!p) return "";
  try {
    return new TextDecoder().decode(
      Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0)),
    );
  } catch {
    return "";
  }
}

export function extractRichSummary(
  content: string,
  rawHtmlOrRtf: string,
): string {
  if (content.trim()) return content.trim();
  if (!rawHtmlOrRtf.trim()) return "富文本内容";

  if (rawHtmlOrRtf.trimStart().startsWith("{\\rtf")) {
    const strippedRtf = rawHtmlOrRtf
      .replace(/\\'[0-9a-fA-F]{2}/g, " ")
      .replace(/\\[a-zA-Z]+\d*\s?/g, " ")
      .replace(/[{}]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return strippedRtf || "RTF 富文本片段";
  }

  const strippedHtml = rawHtmlOrRtf
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();

  return strippedHtml || "HTML 富文本片段";
}

export function splitHighlightSegments(
  text: string,
  query: string,
): { text: string; match: boolean }[] {
  const q = query.trim();
  if (!q || !text) return [{ text, match: false }];

  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  const result: { text: string; match: boolean }[] = [];
  const lowerQ = q.toLowerCase();

  for (const part of parts) {
    if (!part) continue;
    result.push({
      text: part,
      match: part.toLowerCase() === lowerQ,
    });
  }
  return result.length ? result : [{ text, match: false }];
}

const imageUrlCache = new Map<string, string>();
const formattedTextCache = new Map<string, string>();

export function getImageDataUrl(entry: Entry): string | undefined {
  const cached = imageUrlCache.get(entry.hash);
  if (cached) return cached;
  const p = entry.payloads.find((item) => item.mime.startsWith("image/"));
  if (!p) return undefined;
  const url = `data:${p.mime};base64,${p.data}`;
  if (imageUrlCache.size > 200) {
    const oldest = imageUrlCache.keys().next().value;
    if (oldest) imageUrlCache.delete(oldest);
  }
  imageUrlCache.set(entry.hash, url);
  return url;
}

export function getFormattedText(entry: Entry, compactJson = false): string {
  const cacheKey = `${entry.hash}:${compactJson ? "min" : "pretty"}`;
  const cached = formattedTextCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let output = entry.content;
  if (entry.type === "json") {
    try {
      output = JSON.stringify(
        JSON.parse(entry.content),
        null,
        compactJson ? 0 : 2,
      );
    } catch {
      output = entry.content;
    }
  } else if (entry.type === "rich") {
    output = extractRichSummary(entry.content, decodePayloadText(entry));
  } else if (!output) {
    output = decodePayloadText(entry) || "无法预览此格式";
  }

  if (formattedTextCache.size > 500) {
    const oldest = formattedTextCache.keys().next().value;
    if (oldest) formattedTextCache.delete(oldest);
  }
  formattedTextCache.set(cacheKey, output);
  return output;
}
