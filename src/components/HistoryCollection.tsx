import React, { useMemo } from "react";
import { Braces, Clipboard, Image, Link as LinkIcon, Type } from "lucide-react";
import type { Entry, SortMode, ViewMode } from "../types";
import {
  getTimeGroup,
  TIME_GROUP_LABELS,
  type TimeGroup,
} from "../utils/format";
import { ClipCard } from "./ClipCard";

interface HistoryCollectionProps {
  entries: Entry[];
  loading: boolean;
  filter: string;
  query: string;
  viewMode: ViewMode;
  sortBy: SortMode;
  selectedId: string | null;
  now: number;
  canPaste: boolean;
  autoPaste: boolean;
  autoPasteSupported: boolean;
  platform?: string;
  onClearSearch: () => void;
  onSelect: (id: string) => void;
  onActivate: (entry: Entry) => void;
  onPaste: (entry: Entry) => void;
  onCopy: (entry: Entry) => void;
  onToggleFavorite: (entry: Entry) => void;
  onRemove: (entry: Entry) => void;
}

export const HistoryCollection: React.FC<HistoryCollectionProps> = ({
  entries,
  loading,
  filter,
  query,
  viewMode,
  sortBy,
  selectedId,
  now,
  canPaste,
  autoPaste,
  autoPasteSupported,
  platform,
  onClearSearch,
  onSelect,
  onActivate,
  onPaste,
  onCopy,
  onToggleFavorite,
  onRemove,
}) => {
  const sections = useMemo(() => {
    if (sortBy !== "recent") {
      return [
        {
          key: "all",
          label: sortBy === "size" ? "按内容大小排序" : "按最早复制排序",
          items: entries.map((entry, idx) => ({ entry, globalIndex: idx })),
        },
      ];
    }

    const buckets: Record<
      TimeGroup,
      { entry: Entry; globalIndex: number }[]
    > = {
      today: [],
      yesterday: [],
      earlier: [],
    };
    entries.forEach((entry, globalIndex) => {
      buckets[getTimeGroup(entry.updatedAt, now)].push({ entry, globalIndex });
    });

    return (["today", "yesterday", "earlier"] as TimeGroup[])
      .filter((group) => buckets[group].length > 0)
      .map((group) => ({
        key: group,
        label: TIME_GROUP_LABELS[group],
        items: buckets[group],
      }));
  }, [entries, sortBy, now]);

  if (loading) {
    return (
      <div className="empty">
        <Clipboard size={32} />
        <h2>正在读取历史…</h2>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="empty">
        <div className="empty-art">
          <div />
          <div />
          <span>
            <Clipboard size={30} />
          </span>
        </div>
        <h2>
          {query
            ? "没有找到匹配内容"
            : filter === "all"
              ? "从一次复制开始"
              : filter === "starred"
                ? "还没有收藏记录"
                : "当前分类暂无记录"}
        </h2>
        <p>
          {query
            ? "试试其他关键词，或按 Esc 清除搜索条件。"
            : filter === "all"
              ? "复制文字、图片、代码、颜色或文件，Pastelet 会自动分类并保存在本地。"
              : "符合当前筛选条件的剪贴板记录会自动出现在这里。"}
        </p>
        {!query && filter === "all" && (
          <div className="empty-types">
            <span>
              <Type size={13} />
              文本 / 代码
            </span>
            <span>
              <Image size={13} />
              图片
            </span>
            <span>
              <Braces size={13} />
              JSON
            </span>
            <span>
              <LinkIcon size={13} />
              链接 / 文件
            </span>
          </div>
        )}
        {query && (
          <button type="button" className="button" onClick={onClearSearch}>
            清除搜索
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      {sections.map((section) => (
        <section key={section.key} className="time-group">
          <div className="time-group-header">
            <span>{section.label}</span>
            <span>{section.items.length} 条</span>
          </div>
          <div className={`cards ${viewMode === "list" ? "list-view" : ""}`}>
            {section.items.map(({ entry, globalIndex }) => (
              <ClipCard
                key={entry.id}
                entry={entry}
                viewMode={viewMode}
                isSelected={selectedId === entry.id}
                quickNumber={
                  globalIndex < 9 ? globalIndex + 1 : undefined
                }
                query={query}
                now={now}
                canPaste={canPaste}
                autoPaste={autoPaste}
                autoPasteSupported={autoPasteSupported}
                platform={platform}
                onSelect={onSelect}
                onActivate={onActivate}
                onPaste={onPaste}
                onCopy={onCopy}
                onToggleFavorite={onToggleFavorite}
                onRemove={onRemove}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
};
