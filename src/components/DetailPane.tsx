import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ClipboardPaste,
  Copy,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { KINDS } from "../constants";
import type { Entry } from "../types";
import {
  formatBytes,
  formatFullTime,
  isCustomTitle,
  parseFileUriList,
  parseHexColor,
  shortcutLabel,
} from "../utils/format";
import { PreviewRenderer } from "./PreviewRenderer";

interface DetailPaneProps {
  entry: Entry;
  allTags: string[];
  query: string;
  canPaste: boolean;
  autoPaste: boolean;
  autoPasteSupported: boolean;
  shortcut: string;
  onClose: () => void;
  onActivate: (entry: Entry, plain?: boolean) => void;
  onCopyPlain: (entry: Entry) => void;
  onCopyTextValue: (value: string, label: string) => void;
  onToggleFavorite: (entry: Entry) => void;
  onUpdateEntry: (
    id: string,
    patch: Partial<Pick<Entry, "title" | "favorite" | "tags">>,
  ) => Promise<unknown>;
  onRemove: (entry: Entry) => Promise<unknown>;
}

export const DetailPane: React.FC<DetailPaneProps> = ({
  entry,
  allTags,
  query,
  canPaste,
  autoPaste,
  autoPasteSupported,
  shortcut,
  onClose,
  onActivate,
  onCopyPlain,
  onCopyTextValue,
  onToggleFavorite,
  onUpdateEntry,
  onRemove,
}) => {
  const [tagDraft, setTagDraft] = useState("");
  const [compactJson, setCompactJson] = useState(false);
  const [showRawRich, setShowRawRich] = useState(false);
  const [imageBg, setImageBg] = useState<"checker" | "light" | "dark">(
    "checker",
  );

  const meta = KINDS[entry.type];
  const colorInfo = useMemo(
    () => (entry.type === "color" ? parseHexColor(entry.content) : null),
    [entry.content, entry.type],
  );

  const textStats = useMemo(() => {
    if (!entry.content || entry.type === "image" || entry.type === "color") {
      return null;
    }
    const lines = entry.content.split(/\r?\n/).length;
    return `${lines} 行 · ${entry.content.length} 字符`;
  }, [entry.content, entry.type]);

  const unusedTags = useMemo(
    () => allTags.filter((t) => !entry.tags.includes(t)).slice(0, 6),
    [allTags, entry.tags],
  );

  const displayTitle = useMemo(() => {
    if (
      entry.type === "files" &&
      !isCustomTitle(entry.title, entry.content, entry.type)
    ) {
      const files = parseFileUriList(entry.content);
      if (files.length > 0) {
        return files.length > 1
          ? `${files[0].name} 等 ${files.length} 个文件`
          : files[0].name;
      }
    }
    return entry.title;
  }, [entry.content, entry.title, entry.type]);

  const pasteMode = autoPaste && autoPasteSupported && canPaste;

  return (
    <>
      <div
        className="detail-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="detail" aria-label="内容详情">
        <div className="detail-header">
          <div className="detail-header-left">
            <span className={`type-pill ${meta.color}`}>{meta.label}</span>
            {textStats && (
              <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                {textStats}
              </span>
            )}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭详情"
            title="关闭详情 (Esc)"
          >
            <X size={17} />
          </button>
        </div>

        <div className="detail-body">
          <input
            key={entry.id + ":title:" + displayTitle}
            className="title-input"
            aria-label="记录名称"
            defaultValue={displayTitle}
            placeholder="输入自定义标题…"
            maxLength={120}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.currentTarget.blur();
              }
            }}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next && next !== displayTitle && next !== entry.title) {
                onUpdateEntry(entry.id, { title: next });
              } else {
                e.target.value = displayTitle;
              }
            }}
          />

          {(entry.type === "json" ||
            entry.type === "rich" ||
            entry.type === "image") && (
            <div className="detail-preview-toolbar">
              <span>预览选项</span>
              {entry.type === "json" && (
                <div className="mini-tabs">
                  <button
                    type="button"
                    className={!compactJson ? "active" : ""}
                    onClick={() => setCompactJson(false)}
                  >
                    格式化
                  </button>
                  <button
                    type="button"
                    className={compactJson ? "active" : ""}
                    onClick={() => setCompactJson(true)}
                  >
                    单行压缩
                  </button>
                </div>
              )}
              {entry.type === "rich" && (
                <div className="mini-tabs">
                  <button
                    type="button"
                    className={!showRawRich ? "active" : ""}
                    onClick={() => setShowRawRich(false)}
                  >
                    纯文本摘要
                  </button>
                  <button
                    type="button"
                    className={showRawRich ? "active" : ""}
                    onClick={() => setShowRawRich(true)}
                  >
                    原始标记
                  </button>
                </div>
              )}
              {entry.type === "image" && (
                <div className="mini-tabs">
                  <button
                    type="button"
                    className={imageBg === "checker" ? "active" : ""}
                    onClick={() => setImageBg("checker")}
                  >
                    透明格
                  </button>
                  <button
                    type="button"
                    className={imageBg === "light" ? "active" : ""}
                    onClick={() => setImageBg("light")}
                  >
                    浅底
                  </button>
                  <button
                    type="button"
                    className={imageBg === "dark" ? "active" : ""}
                    onClick={() => setImageBg("dark")}
                  >
                    深底
                  </button>
                </div>
              )}
            </div>
          )}

          <div className={`detail-preview preview-${entry.type}`}>
            <PreviewRenderer
              entry={entry}
              full
              query={query}
              compactJson={compactJson}
              showRawRich={showRawRich}
              imageBg={imageBg}
            />
          </div>

          {colorInfo && (
            <div className="color-formats">
              {[
                { label: "HEX", value: colorInfo.hex },
                { label: "RGB", value: colorInfo.rgb },
                { label: "HSL", value: colorInfo.hsl },
              ].map((item) => (
                <div key={item.label} className="color-format-row">
                  <span>{item.value}</span>
                  <button
                    type="button"
                    onClick={() => onCopyTextValue(item.value, item.label)}
                  >
                    复制 {item.label}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="detail-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => onActivate(entry)}
            >
              {pasteMode ? <ClipboardPaste size={15} /> : <Copy size={15} />}
              {pasteMode ? "粘贴到原窗口" : "复制内容"}
            </button>
            <button
              type="button"
              className="button"
              title={
                entry.favorite
                  ? "已收藏（永久保存，不受时长、条数与容量清理影响）"
                  : "收藏并永久保存此记录"
              }
              onClick={() => onToggleFavorite(entry)}
            >
              <Star
                size={15}
                className={entry.favorite ? "star-filled" : ""}
              />
              {entry.favorite ? "已永久收藏" : "永久收藏"}
            </button>
          </div>

          <div className="detail-subactions">
            {entry.content ? (
              <button
                type="button"
                className="text-button"
                onClick={() => onCopyPlain(entry)}
              >
                复制为纯文本 <ArrowUpRight size={13} />
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="text-button danger"
              onClick={() => onRemove(entry).then(() => onClose())}
            >
              <Trash2 size={14} />
              删除记录
            </button>
          </div>

          {autoPaste && autoPasteSupported && (
            <p className="hint">
              {canPaste
                ? "双击卡片或按 Enter 直接返回原输入框粘贴；Shift+Enter 纯文本粘贴。"
                : `在目标输入框中按 ${shortcutLabel(shortcut)} 唤起后，可直接自动粘贴。`}
            </p>
          )}

          <div className="detail-divider" />

          <h4 className="detail-section-title">标签管理</h4>
          {entry.tags.length > 0 && (
            <div className="edit-tags">
              {entry.tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  title="点击移除标签"
                  onClick={() =>
                    onUpdateEntry(entry.id, {
                      tags: entry.tags.filter((x) => x !== t),
                    })
                  }
                >
                  #{t}
                  <X size={11} />
                </button>
              ))}
            </div>
          )}

          <form
            className="add-tag"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = tagDraft.trim();
              if (clean && entry.tags.length < 8) {
                onUpdateEntry(entry.id, {
                  tags: [...entry.tags, clean],
                }).then(() => setTagDraft(""));
              }
            }}
          >
            <input
              placeholder="输入新标签并回车…"
              aria-label="添加标签"
              value={tagDraft}
              maxLength={24}
              onChange={(e) => setTagDraft(e.target.value)}
            />
            <button
              type="submit"
              aria-label="保存标签"
              disabled={!tagDraft.trim() || entry.tags.length >= 8}
            >
              <Plus size={15} />
            </button>
          </form>

          {unusedTags.length > 0 && entry.tags.length < 8 && (
            <div className="suggested-tags">
              {unusedTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    onUpdateEntry(entry.id, { tags: [...entry.tags, t] })
                  }
                >
                  + #{t}
                </button>
              ))}
            </div>
          )}

          <div className="detail-divider" />

          <h4 className="detail-section-title">记录信息</h4>
          <dl className="meta-list">
            <dt>首次复制</dt>
            <dd>{formatFullTime(entry.createdAt)}</dd>
            <dt>最近复制</dt>
            <dd>{formatFullTime(entry.updatedAt)}</dd>
            <dt>内容大小</dt>
            <dd>{formatBytes(entry.size)}</dd>
            <dt>采集次数</dt>
            <dd>{entry.copies} 次</dd>
            <dt>原始格式</dt>
            <dd>{entry.payloads.map((p) => p.mime).join("、")}</dd>
          </dl>

          {entry.type === "files" && (
            <p className="hint">
              保存的是文件路径引用，原文件移动或删除后无法恢复。
            </p>
          )}
        </div>
      </aside>
    </>
  );
};
