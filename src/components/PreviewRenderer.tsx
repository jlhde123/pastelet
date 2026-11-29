import React, { useState } from "react";
import { ArrowUpRight, Link as LinkIcon } from "lucide-react";
import type { Entry } from "../types";
import {
  decodePayloadText,
  getFormattedText,
  getImageDataUrl,
  parseFileUriList,
  parseHexColor,
} from "../utils/format";
import { HighlightText } from "./HighlightText";

const imageDimCache = new Map<string, { w: number; h: number }>();

interface PreviewRendererProps {
  entry: Entry;
  full?: boolean;
  query?: string;
  compactJson?: boolean;
  showRawRich?: boolean;
  imageBg?: "checker" | "light" | "dark";
}

export const PreviewRenderer: React.FC<PreviewRendererProps> = ({
  entry,
  full = false,
  query = "",
  compactJson = false,
  showRawRich = false,
  imageBg = "checker",
}) => {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(
    () => imageDimCache.get(entry.hash) ?? null,
  );

  if (entry.type === "image") {
    const src = getImageDataUrl(entry);
    const bgClass =
      imageBg === "light"
        ? "bg-light"
        : imageBg === "dark"
          ? "bg-dark"
          : "";
    return (
      <div className={`image-preview ${bgClass}`}>
        {src && (
          <img
            src={src}
            alt={entry.title}
            loading="lazy"
            onLoad={(ev) => {
              const target = ev.currentTarget;
              if (target.naturalWidth && target.naturalHeight) {
                const value = {
                  w: target.naturalWidth,
                  h: target.naturalHeight,
                };
                imageDimCache.set(entry.hash, value);
                setDims(value);
              }
            }}
          />
        )}
        {dims && (
          <span className="image-dim-badge">
            {dims.w} × {dims.h}
          </span>
        )}
      </div>
    );
  }

  if (entry.type === "color") {
    const parsed = parseHexColor(entry.content);
    const swatch = parsed?.hex ?? entry.content.trim();
    return (
      <div
        className={`color-preview ${parsed?.isLight ? "ink-dark" : "ink-light"}`}
        style={{ background: swatch }}
      >
        <span className="color-chip-label">{swatch}</span>
        {parsed && <span className="color-sub">{parsed.rgb}</span>}
      </div>
    );
  }

  if (entry.type === "link") {
    const trimmed = entry.content.trim();
    let hostname = trimmed;
    try {
      hostname = new URL(trimmed).hostname || trimmed;
    } catch {
      // Fallback for non-standard URLs
    }
    return (
      <div className="link-preview">
        <div className="link-host-row">
          <div className="link-symbol">
            <LinkIcon size={15} />
          </div>
          <strong>
            <HighlightText text={hostname} query={query} />
          </strong>
          <ArrowUpRight
            size={15}
            style={{ marginLeft: "auto", color: "var(--muted)" }}
          />
        </div>
        <span className="link-url-text">
          <HighlightText text={trimmed} query={query} />
        </span>
      </div>
    );
  }

  if (entry.type === "files") {
    const files = parseFileUriList(entry.content);
    if (files.length > 0) {
      const visible = full ? files : files.slice(0, 2);
      const remaining = files.length - visible.length;
      return (
        <div
          className="files-preview"
          style={full ? { height: "auto", padding: "12px" } : undefined}
        >
          {visible.map((file, idx) => (
            <div key={idx}>
              <div className="file-item-row">
                <span className="file-ext-badge">{file.ext || "FILE"}</span>
                <span className="file-name-text" title={file.name}>
                  <HighlightText text={file.name} query={query} />
                </span>
              </div>
              {file.dir && (
                <div className="file-dir-text" title={file.dir}>
                  <HighlightText text={file.dir} query={query} />
                </div>
              )}
            </div>
          ))}
          {remaining > 0 && (
            <span className="file-more-count">+{remaining} 个其他文件</span>
          )}
        </div>
      );
    }
  }

  const text =
    entry.type === "rich" && showRawRich && full
      ? decodePayloadText(entry) || entry.content
      : getFormattedText(entry, compactJson);

  const displayed = full ? text : text.slice(0, 500);
  const isMono =
    entry.type === "json" ||
    entry.type === "code" ||
    (entry.type === "rich" && showRawRich);

  return (
    <pre className={`${isMono ? "code-preview" : ""} ${full ? "full" : ""}`}>
      <HighlightText text={displayed} query={query} />
    </pre>
  );
};
