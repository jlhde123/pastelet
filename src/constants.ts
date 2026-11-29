import {
  Type,
  Image,
  Braces,
  Link,
  Code,
  FileText,
  Files,
  Palette,
} from "lucide-react";
import type { Kind, State } from "./types";
import { defaultShortcut } from "./utils/format";

export const KINDS: Record<
  Kind,
  { label: string; shortLabel: string; icon: typeof Type; color: string }
> = {
  text: { label: "普通文本", shortLabel: "文本", icon: Type, color: "blue" },
  image: { label: "图片", shortLabel: "图片", icon: Image, color: "pink" },
  json: { label: "JSON", shortLabel: "JSON", icon: Braces, color: "amber" },
  link: { label: "链接", shortLabel: "链接", icon: Link, color: "green" },
  code: { label: "代码", shortLabel: "代码", icon: Code, color: "purple" },
  rich: { label: "富文本", shortLabel: "富文本", icon: FileText, color: "blue" },
  files: { label: "文件", shortLabel: "文件", icon: Files, color: "amber" },
  color: { label: "颜色", shortLabel: "颜色", icon: Palette, color: "pink" },
};

export const CATEGORY_TABS: { key: string; label: string }[] = [
  { key: "all", label: "全部" },
  ...(Object.entries(KINDS) as [Kind, (typeof KINDS)[Kind]][]).map(
    ([key, meta]) => ({
      key,
      label: meta.shortLabel,
    }),
  ),
];

export const INITIAL_STATE: State = {
  entries: [],
  settings: {
    paused: false,
    theme: "system",
    limit: 300,
    retentionDays: 30,
    shortcut: defaultShortcut(),
    animations: true,
    autoPaste: true,
    viewMode: "grid",
    sortBy: "recent",
    sidebarCollapsed: false,
    launchAtLogin: false,
  },
  error: "",
  shortcut: false,
  canUndo: false,
  canPaste: false,
  autoPasteSupported: false,
  launchAtLoginSupported: false,
};
