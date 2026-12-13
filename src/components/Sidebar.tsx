import React, { useMemo } from "react";
import {
  Clipboard,
  Download,
  Settings as SettingsIcon,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { Entry } from "../types";
import { formatBytes, isMacPlatform, modSymbol } from "../utils/format";

interface SidebarProps {
  entries: Entry[];
  filter: string;
  canExport: boolean;
  platform?: string;
  version?: string;
  onSelectFilter: (filter: string) => void;
  onExport: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  entries,
  filter,
  canExport,
  platform,
  version,
  onSelectFilter,
  onExport,
  onOpenSettings,
}) => {
  const starredCount = useMemo(
    () => entries.filter((e) => e.favorite).length,
    [entries],
  );

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      for (const t of e.tags) {
        map.set(t, (map.get(t) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const totalBytes = useMemo(
    () => entries.reduce((sum, e) => sum + e.size, 0),
    [entries],
  );

  return (
    <aside className="sidebar" aria-label="侧边导航">
      <div className="brand">
        <div className="brand-icon">
          <Clipboard size={17} />
        </div>
        <div>
          <h1>Pastelet</h1>
          <small>{version ? `v${version} · 本地剪贴板历史` : "本地剪贴板历史"}</small>
        </div>
      </div>

      <div className="sidebar-scroll">
        <div className="nav-section">
          <div className="nav-label">资料库</div>
          <nav>
            <button
              type="button"
              className={filter === "all" ? "active" : ""}
              onClick={() => onSelectFilter("all")}
            >
              <Clipboard size={15} />
              <span>全部历史</span>
              <span className="nav-count">{entries.length}</span>
            </button>
            <button
              type="button"
              className={filter === "starred" ? "active" : ""}
              onClick={() =>
                onSelectFilter(filter === "starred" ? "all" : "starred")
              }
            >
              <Star size={15} />
              <span>我的收藏</span>
              <span className="nav-count">{starredCount}</span>
            </button>
          </nav>
        </div>

        <div className="nav-section">
          <div className="nav-label">
            <span>标签筛选</span>
            <span>{tagCounts.length}</span>
          </div>
          <div className="tag-nav">
            {tagCounts.length > 0 ? (
              tagCounts.map(([tag, count]) => {
                const key = `tag:${tag}`;
                const active = filter === key;
                return (
                  <button
                    key={tag}
                    type="button"
                    className={active ? "active" : ""}
                    onClick={() => onSelectFilter(active ? "all" : key)}
                  >
                    <span className="tag-hash">#</span>
                    <span className="tag-name">{tag}</span>
                    <span className="nav-count">{count}</span>
                  </button>
                );
              })
            ) : (
              <p className="tag-empty">
                在详情栏为记录添加标签，即可在此处按主题归档筛选。
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="sidebar-bottom">
        <div
          className="nav-label"
          style={{ padding: "4px 9px 6px", fontWeight: 400 }}
          title="数据仅存储在当前设备本地"
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <ShieldCheck size={13} />
            本地存储
          </span>
          <span>{formatBytes(totalBytes)}</span>
        </div>
        <button
          type="button"
          disabled={!canExport}
          onClick={onExport}
          title="将剪贴板历史导出为 JSON 备份"
        >
          <Download size={15} />
          <span>导出历史</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          title={`打开偏好设置 (${modSymbol(platform)} + ,)`}
        >
          <SettingsIcon size={15} />
          <span>偏好设置</span>
          <span className="kbd-hint">
            {isMacPlatform(platform) ? "⌘," : "Ctrl+,"}
          </span>
        </button>
      </div>
    </aside>
  );
};
