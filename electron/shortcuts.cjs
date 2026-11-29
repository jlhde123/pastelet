function normalizeShortcut(value, platform = process.platform) {
  if (typeof value !== "string" || value.length > 100)
    throw new Error("快捷键格式无效");
  const parts = value.split("+"),
    key = parts.pop();
  const aliases = {
    Ctrl: "Control",
    Control: "Control",
    CommandOrControl: platform === "darwin" ? "Command" : "Control",
    Cmd: "Command",
    Command: "Command",
    Alt: "Alt",
    Shift: "Shift",
    Meta: "Super",
    Super: "Super",
  };
  if (
    !parts.length ||
    parts.some((p) => !aliases[p]) ||
    !key ||
    !/^([A-Za-z0-9]|F(?:[1-9]|1\d|2[0-4])|Space)$/.test(key)
  )
    throw new Error(
      "请使用 Ctrl / Alt / Command 等修饰键，加字母、数字、空格或 F1–F24",
    );
  const modifiers = [...new Set(parts.map((p) => aliases[p]))];
  if (!modifiers.some((p) => p !== "Shift"))
    throw new Error("快捷键至少需要 Ctrl、Alt 或 Command 等修饰键");
  return ["Control", "Command", "Super", "Alt", "Shift"]
    .filter((p) => modifiers.includes(p))
    .concat(key.length === 1 ? key.toUpperCase() : key)
    .join("+");
}
class Shortcuts {
  constructor(native, callback) {
    this.native = native;
    this.callback = callback;
    this.current = "";
    this.active = false;
  }
  start(value) {
    this.current = normalizeShortcut(value);
    this.active = this.native.register(this.current, this.callback);
    return this.active;
  }
  async replace(value, commit) {
    const next = normalizeShortcut(value),
      old = this.current;
    if (next === old && this.active) {
      await commit(next);
      return;
    }
    let registered = false;
    try {
      registered = this.native.register(next, this.callback);
    } catch {}
    if (!registered)
      throw new Error(
        "这个快捷键已被其他程序或系统占用，请换一组；原快捷键仍然保留",
      );
    try {
      await commit(next);
    } catch (e) {
      this.native.unregister(next);
      throw e;
    }
    if (this.active && old && old !== next) this.native.unregister(old);
    this.current = next;
    this.active = true;
  }
}
module.exports = { normalizeShortcut, Shortcuts };
