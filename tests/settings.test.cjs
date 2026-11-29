const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { normalizeShortcut, Shortcuts } = require("../electron/shortcuts.cjs");
const { sameLocalFile, trustedSender } = require("../electron/security.cjs");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Store } = require("../electron/core.cjs");
test("快捷键规范化和不完整组合校验", () => {
  assert.equal(normalizeShortcut("Ctrl+Shift+v", "win32"), "Control+Shift+V");
  assert.equal(
    normalizeShortcut("CommandOrControl+Alt+Space", "win32"),
    "Control+Alt+Space",
  );
  assert.equal(
    normalizeShortcut("CommandOrControl+Shift+V", "darwin"),
    "Command+Shift+V",
  );
  for (const key of ["V", "Shift+V", "Control+", "bad+V", "Control+F25"])
    assert.throws(() => normalizeShortcut(key));
});
test("快捷键冲突和持久化失败时保留原绑定，成功后切换", async () => {
  const bound = new Set(),
    api = {
      register: (k) => {
        if (bound.has(k) || k === "Alt+X") return false;
        bound.add(k);
        return true;
      },
      unregister: (k) => bound.delete(k),
    };
  const manager = new Shortcuts(api, () => {});
  manager.start("Ctrl+Shift+V");
  await assert.rejects(
    manager.replace("Alt+X", async () => {}),
    /占用/,
  );
  assert.ok(bound.has("Control+Shift+V"));
  await assert.rejects(
    manager.replace("Alt+Q", async () => {
      throw Error("disk failure");
    }),
  );
  assert.ok(!bound.has("Alt+Q"));
  assert.equal(manager.current, "Control+Shift+V");
  let saved;
  await manager.replace("Alt+Q", async (k) => {
    saved = k;
  });
  assert.equal(saved, "Alt+Q");
  assert.deepEqual([...bound], ["Alt+Q"]);
});
test("IPC 文件校验允许相同文件的解析路径，拒绝前缀绕过、远程页和子框架", () => {
  const expected = path.resolve("dist/index.html"),
    url = pathToFileURL(expected).href;
  assert.ok(sameLocalFile(url, expected, (x) => x));
  assert.ok(!sameLocalFile(url + ".evil", expected, (x) => x));
  assert.ok(!sameLocalFile("https://example.com/", expected, (x) => x));
  assert.ok(!sameLocalFile(url + "?x=1", expected, (x) => x));
  const wc = { mainFrame: { frameTreeNodeId: 1 } },
    win = { webContents: wc, isDestroyed: () => false };
  assert.equal(
    trustedSender(
      { sender: wc, senderFrame: { frameTreeNodeId: 2, url } },
      win,
      expected,
    ),
    false,
  );
  assert.equal(
    trustedSender(
      { sender: {}, senderFrame: { frameTreeNodeId: 1, url } },
      win,
      expected,
    ),
    false,
  );
});
test("旧历史升级保留数据并补全快捷键和动画设置", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-upgrade-"));
  try {
    await fs.writeFile(
      path.join(dir, "history.json"),
      JSON.stringify({
        version: 1,
        entries: [],
        settings: {
          theme: "dark",
          paused: true,
          limit: 100,
          retentionDays: 30,
        },
      }),
    );
    const s = new Store(dir, { platform: "win32" });
    await s.load();
    assert.equal(s.state.settings.theme, "dark");
    assert.equal(s.state.settings.shortcut, "Control+Shift+V");
    assert.equal(s.state.settings.animations, true);
    assert.equal(s.state.settings.autoPaste, true);
    assert.equal(s.state.settings.viewMode, "grid");
    assert.equal(s.state.settings.sortBy, "recent");
    assert.equal(s.state.settings.sidebarCollapsed, false);
    assert.equal(s.state.settings.launchAtLogin, false);

    // macOS 平台缺失快捷键时补全为 Command+Shift+V，已有自定义快捷键则原样保留
    const macDir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-mac-upgrade-"));
    try {
      await fs.writeFile(
        path.join(macDir, "history.json"),
        JSON.stringify({
          version: 1,
          entries: [],
          settings: { theme: "light" },
        }),
      );
      const macStore = new Store(macDir, { platform: "darwin" });
      await macStore.load();
      assert.equal(macStore.state.settings.shortcut, "Command+Shift+V");

      await fs.writeFile(
        path.join(macDir, "history.json"),
        JSON.stringify({
          version: 1,
          entries: [],
          settings: { theme: "light", shortcut: "Alt+Space" },
        }),
      );
      const customMacStore = new Store(macDir, { platform: "darwin" });
      await customMacStore.load();
      assert.equal(customMacStore.state.settings.shortcut, "Alt+Space");
    } finally {
      await fs.rm(macDir, { recursive: true, force: true });
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("开机自启命令解析兼容便携版、目录版与开发版，并在持久化失败时回滚", async () => {
  const { resolveLaunchCommand, StartupManager } = require("../electron/startup.cjs");

  // Portable exe must use PORTABLE_EXECUTABLE_FILE rather than ephemeral %TEMP% execPath
  assert.deepEqual(
    resolveLaunchCommand({
      isPackaged: true,
      execPath: "C:\\Temp\\nsw123\\Pastelet.exe",
      appPath: "C:\\Temp\\nsw123\\resources\\app.asar",
      env: { PORTABLE_EXECUTABLE_FILE: "D:\\Tools\\Pastelet-1.3.1-Windows.exe" },
    }),
    {
      path: "D:\\Tools\\Pastelet-1.3.1-Windows.exe",
      args: ["--hidden"],
    },
  );

  // Unpacked directory build uses permanent execPath
  assert.deepEqual(
    resolveLaunchCommand({
      isPackaged: true,
      execPath: "D:\\Apps\\Pastelet\\Pastelet.exe",
      appPath: "D:\\Apps\\Pastelet\\resources\\app.asar",
      env: {},
    }),
    {
      path: "D:\\Apps\\Pastelet\\Pastelet.exe",
      args: ["--hidden"],
    },
  );

  // Dev mode passes resolved appPath plus --hidden
  const devCmd = resolveLaunchCommand({
    isPackaged: false,
    execPath: "D:\\node_modules\\electron\\dist\\electron.exe",
    appPath: "D:\\projects\\pastelet",
    env: {},
  });
  assert.equal(devCmd.path, "D:\\node_modules\\electron\\dist\\electron.exe");
  assert.deepEqual(devCmd.args, [
    path.resolve("D:\\projects\\pastelet"),
    "--hidden",
  ]);

  // StartupManager commit, rollback on disk failure, and Task Manager disabled detection
  let loginState = { openAtLogin: false, executableWillLaunchAtLogin: false };
  let blockedByTaskManager = false;
  const fakeApp = {
    setLoginItemSettings(opts) {
      loginState = {
        openAtLogin: !!opts.openAtLogin,
        executableWillLaunchAtLogin: blockedByTaskManager
          ? false
          : !!opts.openAtLogin,
      };
    },
    getLoginItemSettings() {
      return loginState;
    },
  };

  const manager = new StartupManager(fakeApp, {
    platform: "win32",
    isPackaged: true,
    execPath: "D:\\Apps\\Pastelet\\Pastelet.exe",
    appPath: "D:\\Apps\\Pastelet\\resources\\app.asar",
    env: {},
  });

  await assert.rejects(
    manager.setEnabled(true, async () => {
      throw new Error("disk write failed");
    }),
    /disk write failed/,
  );
  assert.equal(loginState.openAtLogin, false);

  let persisted = null;
  await manager.setEnabled(true, async (val) => {
    persisted = val;
  });
  assert.equal(persisted, true);
  assert.equal(manager.isEnabled(), true);

  blockedByTaskManager = true;
  await assert.rejects(
    manager.setEnabled(true, async () => {}),
    /任务管理器/,
  );

  // macOS SMAppService 登录项不传 Windows path/args，且支持 wasOpenedAtLogin 静默启动判断
  const { shouldStartHidden } = require("../electron/startup.cjs");
  let macPassedOpts = null;
  let macStatus = "enabled";
  const fakeMacApp = {
    setLoginItemSettings(opts) {
      macPassedOpts = opts;
    },
    getLoginItemSettings(opts) {
      return {
        openAtLogin: macStatus === "enabled",
        status: macStatus,
        wasOpenedAtLogin: true,
        receivedOpts: opts,
      };
    },
  };
  const macManager = new StartupManager(fakeMacApp, {
    platform: "darwin",
    isPackaged: true,
    execPath: "/Applications/Pastelet.app/Contents/MacOS/Pastelet",
    appPath: "/Applications/Pastelet.app/Contents/Resources/app.asar",
    env: {},
  });
  await macManager.setEnabled(true, async () => {});
  assert.deepEqual(macPassedOpts, { openAtLogin: true });
  assert.equal(
    shouldStartHidden({ argv: ["electron"], platform: "darwin", app: fakeMacApp }),
    true,
  );
  assert.equal(
    shouldStartHidden({ argv: ["electron"], platform: "win32", app: fakeMacApp }),
    false,
  );
  macStatus = "requiresApproval";
  await assert.rejects(
    macManager.setEnabled(true, async () => {}),
    /登录项/,
  );
});

test("视图模式、排序与侧边栏状态补丁校验及持久化", async () => {
  const { applySettingsPatch } = require("../electron/core.cjs");
  assert.equal(typeof applySettingsPatch, "function");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-view-pref-"));
  try {
    const s = new Store(dir);
    await s.load();
    await s.change((state) => {
      applySettingsPatch(state.settings, {
        viewMode: "list",
        sortBy: "size",
        sidebarCollapsed: true,
      });
    });
    const reloaded = new Store(dir);
    await reloaded.load();
    assert.equal(reloaded.state.settings.viewMode, "list");
    assert.equal(reloaded.state.settings.sortBy, "size");
    assert.equal(reloaded.state.settings.sidebarCollapsed, true);
    assert.throws(() =>
      applySettingsPatch(reloaded.state.settings, { theme: "neon" }),
    );
    assert.throws(() =>
      applySettingsPatch(reloaded.state.settings, { viewMode: "table" }),
    );
    assert.throws(() =>
      applySettingsPatch(reloaded.state.settings, { sortBy: "random" }),
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("多平台窗口与菜单栏图标解析及 macOS Template 图像标记", async () => {
  const {
    resolveWindowIconPath,
    resolveTrayIconPath,
    createTrayIcon,
  } = require("../electron/icons.cjs");
  const buildDir = path.join(__dirname, "../build");

  assert.ok(resolveWindowIconPath(buildDir, "win32").endsWith("icon.ico"));
  assert.ok(resolveWindowIconPath(buildDir, "darwin").endsWith("icon.png"));
  assert.ok(resolveTrayIconPath(buildDir, "win32").endsWith("icon.ico"));
  assert.ok(
    resolveTrayIconPath(buildDir, "darwin").endsWith("trayTemplate.png"),
  );

  // 校验静态构建图标资源真实存在
  for (const file of [
    "icon.ico",
    "icon.png",
    "icon.icns",
    "trayTemplate.png",
    "trayTemplate@2x.png",
  ]) {
    const stat = await fs.stat(path.join(buildDir, file));
    assert.ok(stat.size > 0, `${file} should exist and be non-empty`);
  }

  let templateMarked = false;
  const img = createTrayIcon(
    {
      createFromPath(p) {
        return {
          path: p,
          setTemplateImage(flag) {
            templateMarked = flag;
          },
        };
      },
    },
    buildDir,
    "darwin",
  );
  assert.equal(templateMarked, true);
  assert.ok(img.path.endsWith("trayTemplate.png"));
});
