export type Kind =
  | "text"
  | "image"
  | "json"
  | "link"
  | "code"
  | "rich"
  | "files"
  | "color";

export type ViewMode = "grid" | "list";
export type SortMode = "recent" | "old" | "size";

export interface Entry {
  id: string;
  hash: string;
  type: Kind;
  title: string;
  content: string;
  payloads: { mime: string; data: string }[];
  size: number;
  createdAt: number;
  updatedAt: number;
  favorite: boolean;
  tags: string[];
  copies: number;
}

export interface Settings {
  paused: boolean;
  theme: "light" | "dark" | "system";
  limit: number;
  retentionDays: number;
  shortcut: string;
  animations: boolean;
  autoPaste: boolean;
  viewMode: ViewMode;
  sortBy: SortMode;
  sidebarCollapsed: boolean;
  launchAtLogin: boolean;
}

export interface State {
  entries: Entry[];
  settings: Settings;
  error: string;
  shortcut: boolean;
  canUndo: boolean;
  canPaste: boolean;
  autoPasteSupported: boolean;
  launchAtLoginSupported: boolean;
  platform?: string;
  version?: string;
}

export interface API {
  dismiss: () => Promise<void>;
  onReveal: (callback: () => void) => () => void;
  onAppear: (callback: () => void) => () => void;
  state: () => Promise<State>;
  copy: (id: string, plain?: boolean) => Promise<void>;
  paste: (id: string, plain?: boolean) => Promise<void>;
  update: (
    id: string,
    patch: Partial<Pick<Entry, "title" | "favorite" | "tags">>,
  ) => Promise<void>;
  remove: (id: string) => Promise<void>;
  undo: () => Promise<void>;
  settings: (patch: Partial<Settings>) => Promise<void>;
  clear: () => Promise<boolean>;
  export: () => Promise<boolean>;
  onChange: (fn: (state: State) => void) => () => void;
}

declare global {
  interface Window {
    pastelet?: API;
  }
}
