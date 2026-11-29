const path = require("node:path");

function resolveLaunchCommand({
  isPackaged,
  execPath,
  appPath,
  env = {},
}) {
  if (isPackaged) {
    return {
      path: env.PORTABLE_EXECUTABLE_FILE || execPath,
      args: ["--hidden"],
    };
  }
  return {
    path: execPath,
    args: [path.resolve(appPath), "--hidden"],
  };
}

function shouldStartHidden({
  argv = process.argv,
  platform = process.platform,
  app,
}) {
  if (Array.isArray(argv) && argv.includes("--hidden")) return true;
  if (platform === "darwin" && app?.getLoginItemSettings) {
    try {
      return Boolean(app.getLoginItemSettings().wasOpenedAtLogin);
    } catch {
      return false;
    }
  }
  return false;
}

class StartupManager {
  constructor(appApi, runtimeOpts) {
    this.app = appApi;
    this.platform = runtimeOpts.platform || process.platform;
    this.supported = this.platform === "win32" || this.platform === "darwin";
    this.command = resolveLaunchCommand(runtimeOpts);
  }

  _queryOptions() {
    if (this.platform === "darwin") return undefined;
    return {
      path: this.command.path,
      args: this.command.args,
    };
  }

  _applyOptions(openAtLogin) {
    if (this.platform === "darwin") {
      return { openAtLogin };
    }
    return {
      openAtLogin,
      path: this.command.path,
      args: this.command.args,
    };
  }

  isEnabled() {
    if (!this.supported) return false;
    try {
      const opts = this._queryOptions();
      const info = opts
        ? this.app.getLoginItemSettings(opts)
        : this.app.getLoginItemSettings();
      if (typeof info.executableWillLaunchAtLogin === "boolean") {
        return Boolean(info.openAtLogin && info.executableWillLaunchAtLogin);
      }
      return Boolean(info.openAtLogin);
    } catch {
      return false;
    }
  }

  syncSaved(desired) {
    if (!this.supported || !desired) return false;
    try {
      this.app.setLoginItemSettings(this._applyOptions(true));
      return this.isEnabled();
    } catch {
      return false;
    }
  }

  async setEnabled(next, commit) {
    if (typeof next !== "boolean") throw new Error("无效开机启动设置");
    if (!this.supported)
      throw new Error("当前系统环境暂不支持配置开机自动启动");

    const prev = this.isEnabled();
    this.app.setLoginItemSettings(this._applyOptions(next));

    if (next) {
      const opts = this._queryOptions();
      const verify = opts
        ? this.app.getLoginItemSettings(opts)
        : this.app.getLoginItemSettings();
      if (this.platform === "darwin") {
        if (verify.status === "requiresApproval" || !verify.openAtLogin) {
          throw new Error(
            "请在 macOS「系统设置 → 通用 → 登录项」中允许 Pastelet 在后台运行",
          );
        }
      } else {
        if (verify.openAtLogin && verify.executableWillLaunchAtLogin === false) {
          throw new Error(
            "Windows 任务管理器「启动应用」中已禁用 Pastelet，请先在系统设置或任务管理器中重新启用",
          );
        }
        if (!verify.openAtLogin) {
          throw new Error("系统阻止了开机自启注册（可能受安全软件拦截）");
        }
      }
    }

    try {
      await commit(next);
    } catch (e) {
      try {
        this.app.setLoginItemSettings(this._applyOptions(prev));
      } catch {}
      throw e;
    }
  }
}

module.exports = { resolveLaunchCommand, shouldStartHidden, StartupManager };
