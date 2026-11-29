import React from "react";
import {
  ClipboardPaste,
  Clock,
  Copy,
  Eye,
  Star,
  Trash2,
} from "lucide-react";
import { KINDS } from "../constants";
import type { Entry, ViewMode } from "../types";
import {
  altSymbol,
  formatBytes,
  formatFullTime,
  formatRelativeTime,
  getFormattedText,
  getImageDataUrl,
  isCustomTitle,
  parseFileUriList,
  parseHexColor,
} from "../utils/format";
import { HighlightText } from "./HighlightText";
import { PreviewRenderer } from "./PreviewRenderer";

interface ClipCardProps {
  entry: Entry;
  viewMode: ViewMode;
  isSelected: boolean;
  quickNumber?: number;
  query: string;
  now: number;
  canPaste: boolean;
  autoPaste: boolean;
  autoPasteSupported: boolean;
  platform?: string;
  onSelect: (id: string) => void;
  onActivate: (entry: Entry) => void;
  onPaste: (entry: Entry) => void;
  onCopy: (entry: Entry) => void;
  onToggleFavorite: (entry: Entry) => void;
  onRemove: (entry: Entry) => void;
}

function getListSummary(entry: Entry): string {
  if (isCustomTitle(entry.title, entry.content, entry.type)) {
    return entry.title;
  }
  if (entry.type === "files") {
    const files = parseFileUriList(entry.content);
    if (files.length > 0) {
      const first = files[0];
      const suffix = files.length > 1 ? ` 等 ${files.length} 个文件` : "";
      return `${first.name}${first.dir ? ` — ${first.dir}` : ""}${suffix}`;
    }
  }
  if (entry.type === "color") {
    const c = parseHexColor(entry.content);
    return c ? `${c.hex} · ${c.rgb} · ${c.hsl}` : entry.content.trim();
  }
  if (entry.type === "image") {
    return entry.title || "剪切板图片";
  }
  const singleLine = getFormattedText(entry, true)
    .replace(/\s+/g, " ")
    .trim();
  return singleLine.slice(0, 180) || entry.title;
}

export const ClipCard: React.FC<ClipCardProps> = ({
  entry,
  viewMode,
  isSelected,
  quickNumber,
  query,
  now,
  canPaste,
  autoPaste,
  autoPasteSupported,
  platform,
  onSelect,
  onActivate,
  onPaste,
  onCopy,
  onToggleFavorite,
  onRemove,
}) => {
  const meta = KINDS[entry.type];
  const Icon = meta.icon;
  const customNamed = isCustomTitle(entry.title, entry.content, entry.type);
  const actionHint =
    canPaste && autoPaste && autoPasteSupported ? "双击或回车粘贴" : "双击或回车复制";

  return (
    <article className={`clip-card ${isSelected ? "focused" : ""}`}>
      <button
        type="button"
        className="card-main"
        onClick={() => onSelect(entry.id)}
        onDoubleClick={() => onActivate(entry)}
        title={`单击查看详情 · ${actionHint}`}
        aria-label={`查看 ${entry.title}`}
      >
        <div className="card-type">
          <span className={`type-icon ${meta.color}`}>
            <Icon size={14} />
          </span>
          <span className="type-name">{meta.label}</span>
          {entry.favorite && <Star size={13} className="star-filled" />}
          {quickNumber !== undefined && (
            <span
              className="quick-index"
              title={`按 ${altSymbol(platform)}+${quickNumber} 快速使用`}
            >
              {altSymbol(platform)}+{quickNumber}
            </span>
          )}
          <span className="card-size">{formatBytes(entry.size)}</span>
        </div>

        {viewMode === "grid" ? (
          <>
            {customNamed && (
              <h3 className="custom-title">
                <HighlightText text={entry.title} query={query} />
              </h3>
            )}
            <div className={`card-preview preview-${entry.type}`}>
              <PreviewRenderer entry={entry} query={query} />
            </div>
            {entry.tags.length > 0 && (
              <div className="entry-tags">
                {entry.tags.slice(0, 4).map((t) => (
                  <span key={t}>
                    #<HighlightText text={t} query={query} />
                  </span>
                ))}
                {entry.tags.length > 4 && <span>+{entry.tags.length - 4}</span>}
              </div>
            )}
          </>
        ) : (
          <div className="list-body">
            {entry.type === "color" && (
              <span
                className="list-color-dot"
                style={{ background: entry.content.trim() }}
              />
            )}
            {entry.type === "image" && getImageDataUrl(entry) && (
              <img
                className="list-thumb"
                src={getImageDataUrl(entry)}
                alt=""
                loading="lazy"
              />
            )}
            <span
              className={`list-summary ${
                entry.type === "code" ||
                entry.type === "json" ||
                entry.type === "color"
                  ? "mono"
                  : ""
              }`}
            >
              <HighlightText text={getListSummary(entry)} query={query} />
            </span>
            {entry.tags.length > 0 && (
              <div className="entry-tags">
                {entry.tags.slice(0, 2).map((t) => (
                  <span key={t}>
                    #<HighlightText text={t} query={query} />
                  </span>
                ))}
                {entry.tags.length > 2 && <span>+{entry.tags.length - 2}</span>}
              </div>
            )}
            <span className="list-size">{formatBytes(entry.size)}</span>
          </div>
        )}
      </button>

      <div className="card-footer">
        <span className="card-time" title={formatFullTime(entry.updatedAt)}>
          <Clock size={12} />
          {formatRelativeTime(entry.updatedAt, now)}
        </span>
        <div className="card-actions">
          <button
            type="button"
            title={entry.favorite ? "取消收藏" : "收藏"}
            className={entry.favorite ? "is-favorite" : ""}
            onClick={() => onToggleFavorite(entry)}
          >
            <Star size={14} />
          </button>
          {autoPasteSupported && (
            <button
              type="button"
              title="粘贴到原窗口"
              onClick={() => onPaste(entry)}
            >
              <ClipboardPaste size={14} />
            </button>
          )}
          <button
            type="button"
            title="查看详情"
            onClick={() => onSelect(entry.id)}
          >
            <Eye size={14} />
          </button>
          <button
            type="button"
            title="复制内容"
            onClick={() => onCopy(entry)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="danger-hover"
            title="删除记录"
            onClick={() => onRemove(entry)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </article>
  );
};
