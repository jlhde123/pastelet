import React, { useEffect, useMemo, type RefObject } from "react";
import {
  ClipboardPaste,
  LayoutGrid,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Search,
  Settings as SettingsIcon,
  Star,
  X,
} from "lucide-react";
import { CATEGORY_TABS } from "../constants";
import type { Entry, SortMode, ViewMode } from "../types";
import { isMacPlatform, modSymbol } from "../utils/format";

interface CommandHeaderProps {
  searchRef: RefObject<HTMLInputElement | null>;
  categoryBarRef: RefObject<HTMLDivElement | null>;
  entries: Entry[];
  filteredCount: number;
  query: string;
  filter: string;
  categoryIndex: number;
  sortBy: SortMode;
  viewMode: ViewMode;
  sidebarCollapsed: boolean;
  paused: boolean;
  hasApi: boolean;
  canPaste: boolean;
  autoPaste: boolean;
  autoPasteSupported: boolean;
  platform?: string;
  onQueryChange: (value: string) => void;
  onSelectCategoryIndex: (index: number) => void;
  onSelectFilter: (filter: string) => void;
  onSortChange: (sort: SortMode) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleSidebar: () => void;
  onTogglePause: () => void;
  onOpenSettings: () => void;
}

export const CommandHeader: React.FC<CommandHeaderProps> = ({
  searchRef,
  categoryBarRef,
  entries,
  filteredCount,
  query,
  filter,
  categoryIndex,
  sortBy,
  viewMode,
  sidebarCollapsed,
  paused,
  hasApi,
  canPaste,
  autoPaste,
  autoPasteSupported,
  platform,
  onQueryChange,
  onSelectCategoryIndex,
  onSelectFilter,
  onSortChange,
  onViewModeChange,
  onToggleSidebar,
  onTogglePause,
  onOpenSettings,
}) => {
  const countsByType = useMemo(() => {
    const counts: Record<string, number> = { all: entries.length };
    for (const e of entries) {
      counts[e.type] = (counts[e.type] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  useEffect(() => {
    const bar = categoryBarRef.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !tab) return;
    const bounds = bar.getBoundingClientRect();
    const active = tab.getBoundingClientRect();
    if (active.left < bounds.left) bar.scrollLeft += active.left - bounds.left;
    if (active.right > bounds.right)
      bar.scrollLeft += active.right - bounds.right;
  }, [filter, categoryBarRef]);

  const pasteReady = hasApi && canPaste && autoPaste && autoPasteSupported;
  const isMac = isMacPlatform(platform);
  const mod = modSymbol(platform);

  return (
    <header className="command-header">
      <div className="command-row">
        <button
          type="button"
          className="icon-button"
          title={
            sidebarCollapsed
              ? `展开侧边栏 (${mod}+B)`
              : `收起侧边栏进入紧凑模式 (${mod}+B)`
          }
          aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          onClick={onToggleSidebar}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen size={17} />
          ) : (
            <PanelLeftClose size={17} />
          )}
        </button>

        <label className="search">
          <Search size={16} />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="搜索内容、名称或 #标签…"
            aria-label="搜索历史"
          />
          {query ? (
            <button
              type="button"
              className="icon-button search-clear"
              onClick={() => {
                onQueryChange("");
                searchRef.current?.focus();
              }}
              aria-label="清除搜索"
            >
              <X size={14} />
            </button>
          ) : pasteReady ? (
            <span className="mode-badge" title="按 Enter 或双击卡片直接粘贴回原窗口">
              <ClipboardPaste size={12} />
              回车粘贴
            </span>
          ) : (
            <kbd>{isMac ? "⌘ K" : "Ctrl K"}</kbd>
          )}
        </label>

        <div className="header-controls">
          {sidebarCollapsed && (
            <button
              type="button"
              className={`icon-button ${filter === "starred" ? "active" : ""}`}
              title="筛选我的收藏"
              aria-label="我的收藏"
              onClick={() =>
                onSelectFilter(filter === "starred" ? "all" : "starred")
              }
            >
              <Star size={16} />
            </button>
          )}

          <select
            className="sort-select"
            aria-label="排序方式"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
          >
            <option value="recent">最近复制</option>
            <option value="old">最早复制</option>
            <option value="size">文件大小</option>
          </select>

          <div className="view-toggle" role="group" aria-label="视图切换">
            <button
              type="button"
              title="卡片网格视图"
              aria-label="卡片视图"
              className={viewMode === "grid" ? "selected" : ""}
              onClick={() => onViewModeChange("grid")}
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              title="高密度列表视图"
              aria-label="列表视图"
              className={viewMode === "list" ? "selected" : ""}
              onClick={() => onViewModeChange("list")}
            >
              <List size={16} />
            </button>
          </div>

          <button
            type="button"
            className={`status-pill ${paused ? "paused" : ""}`}
            disabled={!hasApi}
            title={
              !hasApi
                ? "浏览器界面预览模式"
                : paused
                  ? "点击恢复剪贴板自动记录"
                  : "正在自动记录剪贴板（点击可暂停）"
            }
            onClick={onTogglePause}
          >
            <span className="dot" />
            <span className="status-text">
              {!hasApi ? "界面预览" : paused ? "已暂停" : "记录中"}
            </span>
            {hasApi && (paused ? <Play size={13} /> : <Pause size={13} />)}
          </button>

          {sidebarCollapsed && (
            <button
              type="button"
              className="icon-button"
              title={`偏好设置 (${mod}+,)`}
              aria-label="偏好设置"
              onClick={onOpenSettings}
            >
              <SettingsIcon size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar">
        <div
          className="chips"
          ref={categoryBarRef}
          role="tablist"
          aria-label="内容分类"
        >
          {CATEGORY_TABS.map(({ key, label }, index) => {
            const count = countsByType[key] ?? 0;
            const selected = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                id={`category-${key}`}
                aria-selected={selected}
                aria-controls="history-results"
                tabIndex={index === Math.max(categoryIndex, 0) ? 0 : -1}
                onKeyDown={(e) => {
                  if (
                    e.ctrlKey ||
                    e.metaKey ||
                    e.altKey ||
                    e.shiftKey ||
                    e.nativeEvent.isComposing
                  ) {
                    return;
                  }
                  const total = CATEGORY_TABS.length;
                  const positions: Record<string, number> = {
                    ArrowLeft: (index + total - 1) % total,
                    ArrowRight: (index + 1) % total,
                    Home: 0,
                    End: total - 1,
                  };
                  const next = positions[e.key];
                  if (next === undefined) return;
                  e.preventDefault();
                  onSelectCategoryIndex(next);
                }}
                onClick={() => onSelectFilter(key)}
                className={selected ? "selected" : ""}
              >
                <span>{label}</span>
                {count > 0 && <span className="chip-count">{count}</span>}
              </button>
            );
          })}
        </div>

        <div className="filter-meta">
          {filter === "starred" && (
            <button
              type="button"
              className="active-filter-tag"
              onClick={() => onSelectFilter("all")}
              title="点击返回全部历史"
            >
              ★ 我的收藏 <X size={11} />
            </button>
          )}
          {filter.startsWith("tag:") && (
            <button
              type="button"
              className="active-filter-tag"
              onClick={() => onSelectFilter("all")}
              title="点击清除标签筛选"
            >
              #{filter.slice(4)} <X size={11} />
            </button>
          )}
          <span className="shortcut-tip" title="按 Ctrl+Tab 快速切换分类">
            Ctrl+Tab 切分类
          </span>
          <span>{filteredCount} 条</span>
        </div>
      </div>
    </header>
  );
};
