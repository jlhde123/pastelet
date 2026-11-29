// Native APIs remain in the main process. No arbitrary handles or key sequences
// are exposed over IPC; the only injected sequence is Ctrl+V.
function createWindowsPaste() {
  if (process.platform !== "win32") return null;
  const koffi = require("koffi"),
    user32 = koffi.load("user32.dll");
  const foreground = user32.func("uintptr_t __stdcall GetForegroundWindow()");
  const processOf = user32.func(
    "uint32_t __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32_t *pid)",
  );
  const isWindow = user32.func("int __stdcall IsWindow(uintptr_t hwnd)");
  const visible = user32.func("int __stdcall IsWindowVisible(uintptr_t hwnd)");
  const iconic = user32.func("int __stdcall IsIconic(uintptr_t hwnd)");
  const show = user32.func("int __stdcall ShowWindow(uintptr_t hwnd, int cmd)");
  const activate = user32.func(
    "int __stdcall SetForegroundWindow(uintptr_t hwnd)",
  );
  const keyState = user32.func("int16_t __stdcall GetAsyncKeyState(int key)");
  const send = user32.func(
    "uint32_t __stdcall SendInput(uint32_t count, const void *inputs, int size)",
  );
  const pidOf = (hwnd) => {
    const pid = [0];
    processOf(hwnd, pid);
    return pid[0];
  };
  const valid = (target) =>
    !!target && !!isWindow(target.hwnd) && pidOf(target.hwnd) === target.pid;
  const currentIs = (target) =>
    valid(target) && BigInt(foreground()) === BigInt(target.hwnd);
  const modifiersReleased = () =>
    ![0x10, 0x11, 0x12, 0x5b, 0x5c, 0x56, 0x0d].some(
      (k) => (keyState(k) & 0x8000) !== 0,
    );
  return {
    remember() {
      const hwnd = foreground();
      if (!hwnd || !visible(hwnd)) return null;
      const pid = pidOf(hwnd);
      return pid && pid !== process.pid ? { hwnd, pid } : null;
    },
    valid,
    currentIs,
    modifiersReleased,
    activate(target) {
      if (!valid(target))
        throw new Error("原窗口已关闭，请在输入框中重新唤起 Pastelet");
      if (iconic(target.hwnd)) show(target.hwnd, 9);
      activate(target.hwnd);
    },
    paste(target) {
      if (!currentIs(target))
        throw new Error("未能返回原窗口，内容已复制，请手动粘贴");
      if (!modifiersReleased()) throw new Error("请松开快捷键后再粘贴");
      const stride = process.arch === "ia32" ? 28 : 40,
        offset = process.arch === "ia32" ? 4 : 8;
      const events = Buffer.alloc(stride * 4);
      [
        [0x11, 0],
        [0x56, 0],
        [0x56, 2],
        [0x11, 2],
      ].forEach(([key, flags], i) => {
        events.writeUInt32LE(1, i * stride);
        events.writeUInt16LE(key, i * stride + offset);
        events.writeUInt32LE(flags, i * stride + offset + 4);
      });
      if (send(4, events, stride) !== 4)
        throw new Error(
          "系统阻止了自动粘贴（目标可能以管理员身份运行）；内容已复制，可手动粘贴",
        );
    },
  };
}
module.exports = { createWindowsPaste };
