import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Keyboard, ShieldCheck, Undo2, X } from "lucide-react";
import { CATEGORY_TABS, KINDS } from "./constants";
import { CommandHeader } from "./components/CommandHeader";
import { DetailPane } from "./components/DetailPane";
import { HistoryCollection } from "./components/HistoryCollection";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { usePasteletState } from "./hooks/usePasteletState";
import type { Kind } from "./types";
import { useHistoryKeyboard } from "./useHistoryKeyboard";
import {
  altSymbol,
  formatBytes,
  modSymbol,
  shortcutLabel,
} from "./utils/format";

export function App() {
  const {
    api,
    state,
    loading,
    now,
    toast,
    setToast,
    updateSettings,
    copyEntry,
    pasteEntry,
    activateEntry,
    copyTextValue,
    toggleFavorite,
    updateEntry,
    removeEntry,
    undoRemove,
    clearHistory,
    exportHistory,
    dismissWindow,
  } = usePasteletState();

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const categoryBarRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const categoryIndex = CATEGORY_TABS.findIndex((tab) => tab.key === filter);

  const selectCategoryIndex = (index: number) => {
    if (categoryBarRef.current?.contains(document.activeElement)) {
      categoryBarRef.current
        .querySelectorAll<HTMLButtonElement>("[role=tab]")
        [index]?.focus();
    } else if (document.activeElement !== searchRef.current) {
      searchRef.current?.focus();
    }
    setSelectedId(null);
    setFilter(CATEGORY_TABS[index].key);
  };

  const switchCategory = (step: number) => {
    const start = categoryIndex < 0 && step < 0 ? 0 : categoryIndex;
    selectCategoryIndex(
      (start + step + CATEGORY_TABS.length) % CATEGORY_TABS.length,
    );
  };

  // Focus search input on launch and shortcut reveal
  useEffect(() => {
    const focusPicker = () => {
      if (dialogRef.current?.open) return;
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    focusPicker();
    return api?.onReveal(focusPicker);
  }, [api]);

  const filteredEntries = useMemo(() => {
    const lowerQ = query.trim().toLowerCase();
    const { sortBy } = state.settings;
    return state.entries
      .filter((e) => {
        const matchesFilter =
          filter === "all" ||
          (filter === "starred" && e.favorite) ||
          (filter.startsWith("tag:") && e.tags.includes(filter.slice(4))) ||
          e.type === filter;
        if (!matchesFilter) return false;
        if (!lowerQ) return true;
        return `${e.title} ${e.content} ${e.tags.join(" ")}`
          .toLowerCase()
          .includes(lowerQ);
      })
      .sort((a, b) =>
        sortBy === "old"
          ? a.updatedAt - b.updatedAt
          : sortBy === "size"
            ? b.size - a.size
            : b.updatedAt - a.updatedAt,
      );
  }, [state.entries, state.settings, filter, query]);

  const chosen = useMemo(
    () => state.entries.find((e) => e.id === selectedId) ?? null,
    [state.entries, selectedId],
  );

  const allTags = useMemo(
    () => [...new Set(state.entries.flatMap((e) => e.tags))],
    [state.entries],
  );

  const regionTitle =
    filter === "all"
      ? "剪切板历史"
      : filter === "starred"
        ? "我的收藏"
        : filter.startsWith("tag:")
          ? filter.slice(4)
          : KINDS[filter as Kind]?.label ?? "剪切板历史";

  const openSettings = () => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  };

  const toggleSidebar = () => {
    updateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed });
  };

  useHistoryKeyboard({
    search: searchRef,
    dialog: dialogRef,
    entries: filteredEntries,
    detail: chosen?.id ?? null,
    query,
    canUndo: state.canUndo,
    switchCategory,
    clearSearch: () => setQuery(""),
    preview: setSelectedId,
    activate: activateEntry,
    copy: copyEntry,
    remove: removeEntry,
    toggleFavorite,
    undo: undoRemove,
    toggleSidebar,
    openSettings,
    hide: dismissWindow,
  });

  const pasteReady =
    state.canPaste && state.settings.autoPaste && state.autoPasteSupported;
  const mod = modSymbol(state.platform);
  const alt = altSymbol(state.platform);
  const totalBytes = useMemo(
    () => state.entries.reduce((n, e) => n + e.size, 0),
    [state.entries],
  );

  return (
    <div
      className={`app-shell ${
        state.settings.sidebarCollapsed ? "sidebar-collapsed" : ""
      }`}
    >
      <Sidebar
        entries={state.entries}
        filter={filter}
        canExport={!!api}
        platform={state.platform}
        version={state.version}
        onSelectFilter={(next) => {
          setSelectedId(null);
          setFilter(next);
        }}
        onExport={exportHistory}
        onOpenSettings={openSettings}
      />

      <main>
        <CommandHeader
          searchRef={searchRef}
          categoryBarRef={categoryBarRef}
          entries={state.entries}
          filteredCount={filteredEntries.length}
          query={query}
          filter={filter}
          categoryIndex={categoryIndex}
          sortBy={state.settings.sortBy}
          viewMode={state.settings.viewMode}
          sidebarCollapsed={state.settings.sidebarCollapsed}
          paused={state.settings.paused}
          hasApi={!!api}
          canPaste={state.canPaste}
          autoPaste={state.settings.autoPaste}
          autoPasteSupported={state.autoPasteSupported}
          platform={state.platform}
          onQueryChange={setQuery}
          onSelectCategoryIndex={selectCategoryIndex}
          onSelectFilter={(next) => {
            setSelectedId(null);
            setFilter(next);
          }}
          onSortChange={(sortBy) => updateSettings({ sortBy })}
          onViewModeChange={(viewMode) => updateSettings({ viewMode })}
          onToggleSidebar={toggleSidebar}
          onTogglePause={() =>
            updateSettings({ paused: !state.settings.paused })
          }
          onOpenSettings={openSettings}
        />

        <div className="main-content">
          {!api && (
            <div className="notice">
              当前是浏览器界面预览。启动桌面客户端即可开启系统剪贴板自动记录与快捷粘贴。
            </div>
          )}
          {state.error && (
            <div className="notice error" role="alert">
              {state.error} · 将自动重试
            </div>
          )}

          <div
            id="history-results"
            role={categoryIndex >= 0 ? "tabpanel" : "region"}
            aria-labelledby={
              categoryIndex >= 0 ? `category-${filter}` : undefined
            }
            aria-label={categoryIndex < 0 ? regionTitle : undefined}
          >
            <HistoryCollection
              entries={filteredEntries}
              loading={loading}
              filter={filter}
              query={query}
              viewMode={state.settings.viewMode}
              sortBy={state.settings.sortBy}
              selectedId={chosen?.id ?? null}
              now={now}
              canPaste={state.canPaste}
              autoPaste={state.settings.autoPaste}
              autoPasteSupported={state.autoPasteSupported}
              platform={state.platform}
              onClearSearch={() => setQuery("")}
              onSelect={setSelectedId}
              onActivate={(entry) => activateEntry(entry, false)}
              onPaste={(entry) => pasteEntry(entry, false)}
              onCopy={(entry) => copyEntry(entry, false)}
              onToggleFavorite={toggleFavorite}
              onRemove={removeEntry}
            />
          </div>
        </div>

        <footer className="statusbar">
          <span className="statusbar-group statusbar-hints">
            <span>
              方向键导航 · Enter/双击{pasteReady ? "粘贴" : "复制"} · {alt}+1..9
              速选 · Space 详情 · Esc 返回
            </span>
          </span>
          <span className="statusbar-group">
            {state.canUndo && (
              <button
                type="button"
                className="undo-btn"
                onClick={undoRemove}
                title={`快捷键 ${mod} + Z`}
              >
                <Undo2 size={12} />
                撤销删除
              </button>
            )}
            <span>
              <ShieldCheck
                size={12}
                style={{ verticalAlign: "-2px", marginRight: 3 }}
              />
              {formatBytes(totalBytes)}
            </span>
            <span>
              {state.shortcut ? (
                <>
                  <Keyboard
                    size={12}
                    style={{ verticalAlign: "-2px", marginRight: 4 }}
                  />
                  {shortcutLabel(state.settings.shortcut)} 唤起
                </>
              ) : api ? (
                "全局快捷键已被占用"
              ) : (
                "桌面端支持快捷唤起"
              )}
            </span>
          </span>
        </footer>
      </main>

      {chosen && (
        <DetailPane
          entry={chosen}
          allTags={allTags}
          query={query}
          canPaste={state.canPaste}
          autoPaste={state.settings.autoPaste}
          autoPasteSupported={state.autoPasteSupported}
          shortcut={state.settings.shortcut}
          onClose={() => setSelectedId(null)}
          onActivate={activateEntry}
          onCopyPlain={(entry) => copyEntry(entry, true)}
          onCopyTextValue={copyTextValue}
          onToggleFavorite={toggleFavorite}
          onUpdateEntry={updateEntry}
          onRemove={removeEntry}
        />
      )}

      <SettingsDialog
        dialogRef={dialogRef}
        settings={state.settings}
        hasApi={!!api}
        autoPasteSupported={state.autoPasteSupported}
        launchAtLoginSupported={state.launchAtLoginSupported}
        platform={state.platform}
        version={state.version}
        onUpdateSettings={updateSettings}
        onExport={exportHistory}
        onClearHistory={clearHistory}
      />

      {toast && (
        <div className="toast" role="status">
          <Check size={15} />
          <span>{toast.message}</span>
          {toast.canUndo && state.canUndo && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                setToast(null);
                undoRemove();
              }}
            >
              撤销 ({mod}+Z)
            </button>
          )}
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="关闭提示"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
