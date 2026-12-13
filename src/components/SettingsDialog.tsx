import React, { useEffect, useState, type RefObject } from "react";
import { Download, ShieldCheck, Trash2, X } from "lucide-react";
import type { Settings, ViewMode } from "../types";
import {
  altSymbol,
  defaultShortcut,
  isMacPlatform,
  shortcutLabel,
} from "../utils/format";

interface SettingsDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  settings: Settings;
  hasApi: boolean;
  autoPasteSupported: boolean;
  launchAtLoginSupported: boolean;
  platform?: string;
  version?: string;
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void>;
  onExport: () => void;
  onClearHistory: () => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  dialogRef,
  settings,
  hasApi,
  autoPasteSupported,
  launchAtLoginSupported,
  platform,
  version,
  onUpdateSettings,
  onExport,
  onClearHistory,
}) => {
  const isMac = isMacPlatform(platform);
  const alt = altSymbol(platform);
  const platformDefaultShortcut = defaultShortcut(platform);
  const [shortcutDraft, setShortcutDraft] = useState(settings.shortcut);
  const [settingsError, setSettingsError] = useState("");
  const [shortcutSavedMessage, setShortcutSavedMessage] = useState("");
  const [savingShortcut, setSavingShortcut] = useState(false);

  useEffect(() => {
    setShortcutDraft(settings.shortcut);
  }, [settings.shortcut]);

  const applySetting = async (
    patch: Partial<Settings>,
    showSuccess?: string,
  ) => {
    setSettingsError("");
    if (!showSuccess) setShortcutSavedMessage("");
    try {
      await onUpdateSettings(patch);
      if (showSuccess) setShortcutSavedMessage(showSuccess);
    } catch (e) {
      setSettingsError(e instanceof Error ? e.message : String(e));
    }
  };

  const recordShortcut = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab" || e.key === "Escape") return;
    e.stopPropagation();
    e.preventDefault();
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;

    const key =
      e.code === "Space"
        ? "Space"
        : /^Key[A-Z]$/.test(e.code)
          ? e.code.slice(3)
          : /^Digit[0-9]$/.test(e.code)
            ? e.code.slice(5)
            : /^F\d{1,2}$/.test(e.key)
              ? e.key
              : "";

    if (!key || !(e.ctrlKey || e.altKey || e.metaKey)) {
      setSettingsError(
        isMac
          ? "请按下 ⌘ / ⌥ / Ctrl 等修饰键与字母、数字、空格或功能键的组合"
          : "请按下 Ctrl / Alt 等修饰键与字母、数字、空格或功能键的组合",
      );
      return;
    }

    const modifiers = [
      e.ctrlKey ? "Control" : "",
      e.metaKey ? (isMac ? "Command" : "Super") : "",
      e.altKey ? "Alt" : "",
      e.shiftKey ? "Shift" : "",
    ].filter(Boolean);

    setShortcutDraft([...modifiers, key].join("+"));
    setSettingsError("");
    setShortcutSavedMessage("");
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => {
        if (e.target === dialogRef.current) dialogRef.current.close();
      }}
    >
      <div className="dialog-heading">
        <h2>
          偏好设置
          {version && (
            <span
              style={{
                fontSize: "12px",
                fontWeight: 500,
                color: "var(--muted)",
                marginLeft: 8,
              }}
            >
              v{version}
            </span>
          )}
        </h2>
        <button
          type="button"
          className="icon-button"
          onClick={() => dialogRef.current?.close()}
          aria-label="关闭设置"
        >
          <X size={18} />
        </button>
      </div>

      <div className="dialog-body">
        {settingsError && (
          <p className="settings-error" role="alert">
            {settingsError}
          </p>
        )}
        {shortcutSavedMessage && !settingsError && (
          <p className="settings-success" role="status">
            {shortcutSavedMessage}
          </p>
        )}

        <div className="settings-group">
          <div className="settings-group-title">系统启动与快捷粘贴</div>
          <div className="setting-row">
            <div>
              <strong>开机自动启动</strong>
              <p>
                {isMac
                  ? "登录系统后自动在后台静默启动，驻留顶部菜单栏随时唤起"
                  : "登录系统后自动在后台静默启动，驻留右下角托盘随时唤起"}
              </p>
            </div>
            <input
              className="setting-switch"
              type="checkbox"
              aria-label="开机自动启动"
              checked={settings.launchAtLogin}
              disabled={!hasApi || !launchAtLoginSupported}
              onChange={(e) =>
                applySetting(
                  { launchAtLogin: e.currentTarget.checked },
                  e.currentTarget.checked
                    ? "已开启开机自动启动"
                    : "已关闭开机自动启动",
                )
              }
            />
          </div>

          <div className="setting-row shortcut-setting">
            <div>
              <strong>全局唤起快捷键</strong>
              <p>点击下方输入框后按下新组合键，保存立即生效</p>
            </div>
            <div className="shortcut-editor">
              <input
                aria-label="录制唤起快捷键"
                readOnly
                value={shortcutLabel(shortcutDraft)}
                onKeyDown={recordShortcut}
              />
              <button
                type="button"
                className="button primary"
                disabled={!hasApi || savingShortcut}
                onClick={async () => {
                  setSavingShortcut(true);
                  try {
                    await applySetting(
                      { shortcut: shortcutDraft },
                      "快捷键已更新",
                    );
                  } finally {
                    setSavingShortcut(false);
                  }
                }}
              >
                {savingShortcut ? "保存中…" : "保存快捷键"}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={!hasApi}
                onClick={() => {
                  setShortcutDraft(platformDefaultShortcut);
                  applySetting(
                    { shortcut: platformDefaultShortcut },
                    "已恢复默认快捷键",
                  );
                }}
              >
                恢复默认
              </button>
            </div>
          </div>

          <div className="setting-row">
            <div>
              <strong>选择后自动粘贴</strong>
              <p>
                {isMac
                  ? `从输入框唤起后，双击卡片、按 Enter 或 ${alt}+1..9 直接粘贴（需授予辅助功能权限）`
                  : `从输入框唤起后，双击卡片、按 Enter 或 ${alt}+1..9 直接粘贴`}
              </p>
            </div>
            <input
              className="setting-switch"
              type="checkbox"
              aria-label="选择后自动粘贴"
              checked={settings.autoPaste}
              disabled={!hasApi || !autoPasteSupported}
              onChange={(e) =>
                applySetting({ autoPaste: e.currentTarget.checked })
              }
            />
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">界面与显示</div>
          <div className="setting-row">
            <div>
              <strong>外观主题</strong>
              <p>适配明亮或暗色桌面环境</p>
            </div>
            <select
              aria-label="外观"
              value={settings.theme}
              disabled={!hasApi}
              onChange={(e) =>
                applySetting({
                  theme: e.currentTarget.value as Settings["theme"],
                })
              }
            >
              <option value="system">跟随系统</option>
              <option value="light">浅色</option>
              <option value="dark">深色</option>
            </select>
          </div>

          <div className="setting-row">
            <div>
              <strong>默认浏览视图</strong>
              <p>网格适合预览图片代码，列表适合键盘高速检索</p>
            </div>
            <select
              aria-label="默认浏览视图"
              value={settings.viewMode}
              onChange={(e) =>
                applySetting({ viewMode: e.currentTarget.value as ViewMode })
              }
            >
              <option value="grid">卡片网格</option>
              <option value="list">紧凑列表</option>
            </select>
          </div>

          <div className="setting-row">
            <div>
              <strong>窗口与界面动画</strong>
              <p>启用窗口唤起与抽屉面板过渡动效</p>
            </div>
            <input
              className="setting-switch"
              type="checkbox"
              aria-label="窗口与界面动画"
              checked={settings.animations}
              disabled={!hasApi}
              onChange={(e) =>
                applySetting({ animations: e.currentTarget.checked })
              }
            />
          </div>
        </div>

        <div className="settings-group">
          <div className="settings-group-title">存储与清理策略</div>
          <div className="setting-row">
            <div>
              <strong>历史记录上限</strong>
              <p>仅限制未收藏记录；已收藏内容永久保存，不计入条数与容量上限</p>
            </div>
            <select
              aria-label="历史记录上限"
              value={settings.limit}
              disabled={!hasApi}
              onChange={(e) =>
                applySetting({ limit: Number(e.currentTarget.value) })
              }
            >
              {[100, 300, 1000].map((n) => (
                <option key={n} value={n}>
                  {n} 条
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <div>
              <strong>自动保留时长</strong>
              <p>修改后立即清理过期未收藏记录，已收藏内容永久保留</p>
            </div>
            <select
              aria-label="保留时长"
              value={settings.retentionDays}
              disabled={!hasApi}
              onChange={(e) =>
                applySetting({ retentionDays: Number(e.currentTarget.value) })
              }
            >
              <option value={7}>7 天</option>
              <option value={30}>30 天</option>
              <option value={90}>90 天</option>
              <option value={0}>不限时间</option>
            </select>
          </div>
        </div>

        <div className="privacy-box">
          <ShieldCheck size={18} style={{ marginTop: 2 }} />
          <div>
            <strong>离线存储，仅留存在当前设备</strong>
            <p>
              不联网、不上传云端。历史与收藏以未加密 JSON 保存在本地应用数据目录（普通历史上限 64 MB，收藏内容永久保存并独立备份至 favorites.json）。复制密码前可点击顶栏暂停记录。
            </p>
          </div>
        </div>

        <div className="dialog-footer-actions">
          <button
            type="button"
            className="button"
            disabled={!hasApi}
            onClick={onExport}
          >
            <Download size={14} />
            导出 JSON 备份
          </button>
          <button
            type="button"
            className="button danger-outline"
            disabled={!hasApi}
            onClick={onClearHistory}
          >
            <Trash2 size={14} />
            清空未收藏历史
          </button>
        </div>
      </div>
    </dialog>
  );
};
