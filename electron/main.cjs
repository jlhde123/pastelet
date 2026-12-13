const {
  app,
  BrowserWindow,
  ipcMain,
  clipboard,
  ClipboardItem,
  globalShortcut,
  dialog,
  Menu,
  Tray,
  nativeImage,
  nativeTheme,
  systemPreferences,
} = require("electron");
const path = require("node:path");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const { trustedSender } = require("./security.cjs");
const { Shortcuts } = require("./shortcuts.cjs");
const { StartupManager, shouldStartHidden } = require("./startup.cjs");
const { createWindowsPaste } = require("./windows-paste.cjs");
const { createMacosPaste } = require("./macos-paste.cjs");
const {
  extractMacFileUriListFromItems,
  augmentMacFileWritePayload,
} = require("./clipboard-files.cjs");
const clipboardSequence = require("./clipboard-sequence.cjs");
const { resolveWindowIconPath, createTrayIcon } = require("./icons.cjs");
const {
  Store,
  makeEntry,
  prune,
  applySettingsPatch,
  MAX_ITEM,
} = require("./core.cjs");
const allowed = [
  "text/plain",
  "text/html",
  "text/rtf",
  "text/uri-list",
  "image/png",
  "image/jpeg",
];
let win,
  rendererNeedsReload = false,
  lastRecovery = 0,
  tray,
  quitting = false,
  store,
  timer,
  lastHash = "",
  busy = false,
  copying = 0,
  pendingPublish = false,
  clipboardGate = null,
  error = "",
  undoEntries = [],
  shortcut = false,
  shortcuts,
  startup,
  nativePaste,
  targetWindow = null,
  pasteBusy = false,
  startHidden = process.argv.includes("--hidden"),
  settingsQueue = Promise.resolve();
const testMode = !app.isPackaged && process.argv.includes("--smoke-test"),
  reviewMode = !app.isPackaged && process.argv.includes("--review-test-data");
if (testMode || reviewMode)
  app.setPath(
    "userData",
    process.env.PASTELET_TEST_DIR || path.join(__dirname, "../.test-data"),
  );
const page = path.join(__dirname, "../dist/index.html");
const buildDir = path.join(__dirname, "../build");
function state() {
  return {
    ...store.state,
    error,
    shortcut,
    canUndo: undoEntries.length > 0,
    canPaste: !!nativePaste?.valid(targetWindow),
    autoPasteSupported: !!nativePaste,
    launchAtLoginSupported: !!startup?.supported,
    platform: process.platform,
    version: app.getVersion(),
  };
}
function publish(force = false) {
  if (
    !win ||
    win.isDestroyed() ||
    win.webContents.isDestroyed() ||
    win.webContents.isCrashed()
  )
    return;
  if (!force && !testMode && !win.isVisible()) {
    pendingPublish = true;
    return;
  }
  pendingPublish = false;
  win.webContents.send("changed", state());
}
function handle(name, fn) {
  ipcMain.handle(name, async (event, ...args) => {
    if (!trustedSender(event, win, page)) throw new Error("拒绝未授权请求");
    const result = await fn(...args);
    publish();
    return result;
  });
}
function entry(id) {
  if (typeof id !== "string") throw new Error("无效记录");
  const value = store.state.entries.find((e) => e.id === id);
  if (!value) throw new Error("记录已不存在");
  return value;
}
function computeImageSignature(payloads) {
  const imgPayload = payloads.find((p) => p.mime.startsWith("image/"));
  if (!imgPayload || !nativeImage?.createFromBuffer) return "";
  try {
    const img = nativeImage.createFromBuffer(
      Buffer.from(imgPayload.data, "base64"),
    );
    if (img.isEmpty()) return "";
    const { width, height } = img.getSize();
    return (
      width +
      "x" +
      height +
      ":" +
      createHash("sha256").update(img.toBitmap()).digest("hex")
    );
  } catch {
    return "";
  }
}
async function readClipboardRecord() {
  const items = await clipboard.read();
  const payloads = [];
  let total = 0;
  const macFileUris = await extractMacFileUriListFromItems(
    items,
    process.platform,
  );
  if (macFileUris) {
    const uriBuf = Buffer.from(macFileUris, "utf8");
    total += uriBuf.byteLength;
    if (total > MAX_ITEM) throw new Error("单条内容超过 10 MB，已跳过记录");
    payloads.push({
      mime: "text/uri-list",
      data: uriBuf.toString("base64"),
    });
  }
  const hasFileUri =
    Boolean(macFileUris) ||
    items.some((it) => it.types?.includes("text/uri-list"));
  for (const item of items) {
    for (const mime of allowed) {
      if (
        process.platform === "darwin" &&
        hasFileUri &&
        mime.startsWith("image/")
      )
        continue;
      if (
        item.types.includes(mime) &&
        !payloads.some((p) => p.mime === mime)
      ) {
        const blob = await item.getType(mime);
        total += blob.size;
        if (total > MAX_ITEM)
          throw new Error("单条内容超过 10 MB，已跳过记录");
        payloads.push({
          mime,
          data: Buffer.from(await blob.arrayBuffer()).toString("base64"),
        });
      }
    }
  }
  const imageSignature = computeImageSignature(payloads);
  return makeEntry(payloads, Date.now(), { imageSignature });
}
async function capture(force = false) {
  if (busy || copying > 0 || store.state.settings.paused) return;
  if (!force && !testMode && clipboardGate && !clipboardGate.hasChanged())
    return;
  busy = true;
  try {
    const record = await readClipboardRecord();
    if (!record) {
      lastHash = "";
      if (error) {
        error = "";
        publish();
      }
      return;
    }
    if (record.hash !== lastHash) {
      await store.add(record);
      lastHash = record.hash;
      error = "";
      publish();
    }
  } catch (e) {
    if (error !== e.message) {
      error = e.message;
      publish();
    }
  } finally {
    busy = false;
  }
}
async function copy(id, plain = false) {
  const e = entry(id);
  copying++;
  try {
    if (plain) {
      if (!e.content) throw new Error("这条记录没有纯文本内容");
      await clipboard.writeText(e.content);
    } else {
      const payload = {};
      for (const p of e.payloads) {
        if (allowed.includes(p.mime))
          payload[p.mime] = new Blob([Buffer.from(p.data, "base64")], {
            type: p.mime,
          });
      }
      if (process.platform === "darwin" && e.type === "files") {
        const uriPayload = e.payloads.find((p) => p.mime === "text/uri-list");
        const uriText = uriPayload
          ? Buffer.from(uriPayload.data, "base64").toString("utf8")
          : e.content;
        augmentMacFileWritePayload(payload, uriText, process.platform);
      }
      await clipboard.write([new ClipboardItem(payload)]);
    }
    if (clipboardGate?.hasReader) {
      clipboardGate.sync();
      lastHash = e.hash;
    } else {
      try {
        const echoed = await readClipboardRecord();
        lastHash = echoed ? echoed.hash : e.hash;
      } catch {
        lastHash = e.hash;
      }
    }
  } finally {
    copying--;
  }
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function getWindowsDesktopName() {
  if (process.platform !== "win32") return "Default";
  try {
    const koffi = require("koffi");
    const u = koffi.load("user32.dll");
    const k = koffi.load("kernel32.dll");
    const tid = k.func("uint32_t __stdcall GetCurrentThreadId()")();
    const hDesk = u.func("uintptr_t __stdcall GetThreadDesktop(uint32_t tid)")(
      tid,
    );
    if (!hDesk) return "";
    const buf = new Uint16Array(128);
    const needed = [0];
    const ok = u.func(
      "int __stdcall GetUserObjectInformationW(uintptr_t hObj, int idx, _Out_ uint16_t *buf, uint32_t len, _Out_ uint32_t *needed)",
    )(hDesk, 2, buf, 256, needed);
    if (!ok) return "";
    return Buffer.from(buf.buffer, 0, Math.max(0, needed[0] - 2)).toString(
      "utf16le",
    );
  } catch {
    return "";
  }
}
function bringWindowToFront() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (process.platform === "win32") {
    win.setAlwaysOnTop(true);
    win.show();
    win.focus();
    win.setAlwaysOnTop(false);
  } else if (process.platform === "darwin") {
    app.focus?.({ steal: true });
    win.show();
    win.focus();
  } else {
    win.show();
    win.focus();
  }
  win.webContents.focus();
}
function reveal(rememberTarget = true) {
  if (!win || win.isDestroyed()) return;
  const external = rememberTarget ? nativePaste?.remember() : null;
  targetWindow = external ?? null;
  const entering = !win.isVisible() || win.isMinimized();
  bringWindowToFront();
  if (rendererNeedsReload || win.webContents.isCrashed()) loadInterface();
  else if (entering) win.webContents.send("appear");
  if (!win.webContents.isCrashed()) win.webContents.send("picker-reveal");
  publish(true);
}
async function paste(id, plain = false) {
  if (pasteBusy) throw new Error("正在粘贴，请稍候");
  if (!nativePaste) throw new Error("当前平台不支持自动粘贴，请使用复制");
  const target = targetWindow;
  if (!nativePaste.valid(target))
    throw new Error("请先在目标输入框中按唤起快捷键，再选择内容");
  pasteBusy = true;
  try {
    await copy(id, plain);
    nativePaste.activate(target);
    for (let i = 0; i < 20 && !nativePaste.currentIs(target); i++)
      await delay(25);
    if (!nativePaste.currentIs(target))
      throw new Error("系统未允许切回原窗口，内容已复制，请手动粘贴");
    win.hide();
    // Chromium and other editors restore their focused child after activation.
    await delay(100);
    for (let i = 0; i < 40 && !nativePaste.modifiersReleased(); i++)
      await delay(25);
    nativePaste.paste(target);
    await store.touch(id);
  } catch (e) {
    if (!win.isDestroyed()) {
      bringWindowToFront();
    }
    throw e;
  } finally {
    pasteBusy = false;
  }
}
function changeSettings(patch) {
  const task = settingsQueue.then(async () => {
    if (!patch || typeof patch !== "object") throw new Error("无效设置");
    const save = async (shortcutValue) => {
      await store.change((s) => {
        applySettingsPatch(s.settings, patch, shortcutValue);
        if (patch.limit !== undefined || patch.retentionDays !== undefined)
          s.entries = prune(s.entries, s.settings);
      });
      nativeTheme.themeSource = store.state.settings.theme;
      refreshTrayMenu();
    };
    if (patch.shortcut !== undefined) {
      await shortcuts.replace(patch.shortcut, save);
      shortcut = shortcuts.active;
    } else if (patch.launchAtLogin !== undefined && startup) {
      await startup.setEnabled(patch.launchAtLogin, () => save());
    } else await save();
  });
  settingsQueue = task.catch(() => {});
  return task;
}
function loadInterface() {
  rendererNeedsReload = false;
  win.loadFile(page).catch((error) => {
    if (!quitting && !win.isDestroyed() && error.code !== "ERR_ABORTED")
      rendererNeedsReload = true;
  });
}
function installAppMenu() {
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name || "Pastelet",
        submenu: [
          { label: "打开剪切板历史", click: () => reveal(false) },
          { type: "separator" },
          { role: "hide", label: "隐藏 Pastelet" },
          { role: "hideOthers", label: "隐藏其他" },
          { type: "separator" },
          { role: "quit", label: "退出 Pastelet" },
        ],
      },
      {
        label: "编辑",
        submenu: [
          { role: "undo", label: "撤销" },
          { role: "redo", label: "重做" },
          { type: "separator" },
          { role: "cut", label: "剪切" },
          { role: "copy", label: "复制" },
          { role: "paste", label: "粘贴" },
          { role: "selectAll", label: "全选" },
        ],
      },
    ]),
  );
}
function createWindow() {
  win = new BrowserWindow({
    show: false,
    width: 1060,
    height: 680,
    minWidth: 720,
    minHeight: 500,
    icon: resolveWindowIconPath(buildDir, process.platform),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#13151d" : "#f4f5f9",
    title: "Pastelet · 剪切板历史",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
  }
  win.once("ready-to-show", () => {
    if (!startHidden || !tray || tray.isDestroyed()) {
      bringWindowToFront();
    }
  });
  win.webContents.on("render-process-gone", () => {
    if (quitting || win.isDestroyed()) return;
    rendererNeedsReload = true;
    if (win.isVisible() && Date.now() - lastRecovery > 10000) {
      lastRecovery = Date.now();
      loadInterface();
    }
  });
  installAppMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("will-frame-navigate", (e) => e.preventDefault());
  win.on("blur", () => {
    if (!pasteBusy) targetWindow = null;
  });
  win.on("show", () => {
    if (pendingPublish) publish(true);
  });
  win.on("focus", () => {
    if (pendingPublish) publish(true);
  });
  win.on("closed", () => {
    clearInterval(timer);
    targetWindow = null;
  });
  win.on("close", (event) => {
    if (!quitting && tray && !tray.isDestroyed()) {
      event.preventDefault();
      targetWindow = null;
      win.hide();
    }
  });
  win.on("session-end", () => {
    quitting = true;
  });
  loadInterface();
}
function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const openHistory = () => reveal(false);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { id: "open", label: "打开剪切板历史", click: openHistory },
      { type: "separator" },
      {
        id: "pause",
        label: "暂停自动记录",
        type: "checkbox",
        checked: !!store?.state.settings.paused,
        click: (item) =>
          changeSettings({ paused: item.checked })
            .then(() => publish())
            .catch(() => refreshTrayMenu()),
      },
      {
        id: "autostart",
        label: "开机自动启动",
        type: "checkbox",
        enabled: !!startup?.supported,
        checked: !!store?.state.settings.launchAtLogin,
        click: (item) =>
          changeSettings({ launchAtLogin: item.checked })
            .then(() => publish())
            .catch((e) => {
              error = e.message;
              publish();
              refreshTrayMenu();
            }),
      },
      { type: "separator" },
      {
        id: "version",
        label: `Pastelet v${app.getVersion()}`,
        enabled: false,
      },
      { id: "quit", label: "退出 Pastelet", click: () => app.quit() },
    ]),
  );
}
function installTray() {
  const openHistory = () => reveal(false);
  tray = new Tray(createTrayIcon(nativeImage, buildDir, process.platform));
  tray.setToolTip(`Pastelet v${app.getVersion()} · 剪切板历史`);
  refreshTrayMenu();
  tray.on("click", openHistory);
}
if (!app.isPackaged && process.argv.includes("--paste-fixture"))
  require("./paste-fixture.cjs");
else if (!app.requestSingleInstanceLock()) {
  console.log("Pastelet 已在运行，已通知现有实例唤起窗口。");
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) reveal(false);
  });
  app.on("activate", () => {
    if (win) reveal(false);
  });
  app.whenReady().then(async () => {
    if (process.platform === "darwin" && !testMode) {
      app.dock?.hide();
    }
    startHidden = shouldStartHidden({
      argv: process.argv,
      platform: process.platform,
      app,
    });
    store = new Store(app.getPath("userData"), { platform: process.platform });
    try {
      await store.load();
    } catch (e) {
      dialog.showErrorBox("无法读取本地历史", e.message);
      app.quit();
      return;
    }
    handle("state", () => state());
    handle("copy", copy);
    handle("dismiss", () => {
      if (pasteBusy) return;
      const previous = targetWindow;
      targetWindow = null;
      win.hide();
      if (nativePaste?.valid(previous)) nativePaste.activate(previous);
      else if (process.platform === "darwin") app.hide?.();
    });
    handle("paste", paste);
    handle("update", async (id, patch) => {
      entry(id);
      if (!patch || typeof patch !== "object") throw new Error("无效修改");
      await store.change((s) => {
        const e = s.entries.find((e) => e.id === id);
        if (typeof patch.favorite === "boolean") e.favorite = patch.favorite;
        if (typeof patch.title === "string")
          e.title = patch.title.trim().slice(0, 120) || e.title;
        if (
          Array.isArray(patch.tags) &&
          patch.tags.every((t) => typeof t === "string")
        )
          e.tags = [
            ...new Set(
              patch.tags.map((t) => t.trim().slice(0, 24)).filter(Boolean),
            ),
          ].slice(0, 8);
      });
    });
    handle("remove", async (id) => {
      const e = entry(id);
      await store.change((s) => {
        s.entries = s.entries.filter((x) => x.id !== id);
      });
      undoEntries = [e];
    });
    handle("undo", async () => {
      const values = undoEntries;
      await store.change((s) => {
        s.entries = prune(
          [
            ...values,
            ...s.entries.filter((e) => !values.some((v) => v.id === e.id)),
          ].sort((a, b) => b.updatedAt - a.updatedAt),
          s.settings,
        );
      });
      undoEntries = [];
    });
    handle("clear", async () => {
      const result = await dialog.showMessageBox(win, {
        type: "question",
        buttons: ["取消", "清空历史"],
        defaultId: 0,
        cancelId: 0,
        message: "清空所有未收藏的记录？",
        detail: "收藏的内容会保留，操作后可以撤销。",
      });
      if (result.response !== 1) return false;
      const values = store.state.entries.filter((e) => !e.favorite);
      await store.change((s) => {
        s.entries = s.entries.filter((e) => e.favorite);
      });
      undoEntries = values;
      return true;
    });
    handle("settings", changeSettings);
    handle("export", async () => {
      const result = await dialog.showSaveDialog(win, {
        title: "导出剪切板历史",
        defaultPath: "pastelet-backup.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (result.canceled) return false;
      await fs.writeFile(
        result.filePath,
        JSON.stringify(
          { ...store.state, exportedAt: new Date().toISOString() },
          null,
          2,
        ),
      );
      return true;
    });
    if (reviewMode)
      await store.change((s) => {
        s.settings.paused = true;
        s.settings.theme = "light";
      });
    try {
      nativePaste =
        createWindowsPaste() ||
        createMacosPaste({
          isTrusted: (prompt) =>
            systemPreferences?.isTrustedAccessibilityClient
              ? systemPreferences.isTrustedAccessibilityClient(prompt)
              : false,
          hideApp: () => {
            if (win && !win.isDestroyed()) win.hide();
            app.hide?.();
          },
        });
    } catch (e) {
      error = "自动粘贴组件加载失败：" + e.message;
    }
    nativeTheme.themeSource = store.state.settings.theme;
    startup = new StartupManager(app, {
      platform: process.platform,
      isPackaged: app.isPackaged,
      execPath: process.execPath,
      appPath: app.getAppPath(),
      env: process.env,
    });
    if (!testMode && !reviewMode && store.state.settings.launchAtLogin) {
      startup.syncSaved(true);
    }
    createWindow();
    if (process.platform === "win32" || process.platform === "darwin") {
      try {
        installTray();
      } catch {
        tray?.destroy();
        tray = null;
        error =
          process.platform === "darwin"
            ? "无法创建顶部菜单栏图标，关闭窗口时将退出 Pastelet。"
            : "无法创建通知区域图标，关闭窗口时将退出 Pastelet。";
      }
    }
    shortcuts = new Shortcuts(globalShortcut, reveal);
    shortcut = shortcuts.start(store.state.settings.shortcut);
    if (!testMode) {
      const desktopName = getWindowsDesktopName();
      if (desktopName && desktopName.toLowerCase() !== "default") {
        console.warn(
          `[警告] 当前终端运行在隔离桌面环境 (${desktopName})，窗口、全局快捷键和右下角托盘图标均被隔离，无法显示在系统主桌面！请使用系统自带 PowerShell/CMD，或在资源管理器中直接双击 release\\win-unpacked\\Pastelet.exe 启动。`,
        );
      } else {
        const residentHint =
          process.platform === "darwin"
            ? "纯菜单栏驻留模式，关闭窗口后驻留顶部菜单栏"
            : "关闭窗口后驻留右下角托盘";
        console.log(
          `Pastelet 已启动（唤起快捷键：${shortcut ? store.state.settings.shortcut : "注册失败/已被占用"}，${residentHint}）`,
        );
        if (error) console.warn(`[提示] ${error}`);
      }
    }
    if (reviewMode) return;
    if (testMode) {
      await require("./smoke.cjs")({
        app,
        win,
        store,
        capture,
        copy,
        clipboard,
        ClipboardItem,
        reveal,
        paste,
        nativePaste,
        shortcuts,
      });
      return;
    }
    try {
      clipboardGate = clipboardSequence.createSequenceGate(
        clipboardSequence.createClipboardSequenceReader(),
      );
    } catch {
      clipboardGate = clipboardSequence.createSequenceGate(null);
    }
    timer = setInterval(() => capture(false), 800);
    await capture(true);
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" || !tray || tray.isDestroyed())
      app.quit();
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    clearInterval(timer);
    globalShortcut.unregisterAll();
    tray?.destroy();
    tray = null;
  });
}
