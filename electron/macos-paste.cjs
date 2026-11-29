// Native macOS focus restoration and Cmd+V synthesis in the main process.
// Only fixed Cmd+V is injected; no arbitrary key sequences cross IPC.

const WATCHED_KEYCODES = [
  55, // Left Command
  54, // Right Command
  56, // Left Shift
  60, // Right Shift
  58, // Left Option
  61, // Right Option
  59, // Left Control
  62, // Right Control
  9,  // kVK_ANSI_V
  36, // kVK_Return
  76, // kVK_ANSI_KeypadEnter
];

const K_VK_ANSI_V = 9;
const K_CG_EVENT_FLAG_MASK_COMMAND = 0x100000;
const K_CG_HID_EVENT_TAP = 0;
const K_CG_EVENT_SOURCE_STATE_PRIVATE = 0;
const K_CG_EVENT_SOURCE_STATE_COMBINED = 1;
const NS_APPLICATION_ACTIVATE_IGNORING_OTHER_APPS = 2;

function createDefaultMacDriver(isTrustedFn) {
  const koffi = require("koffi");
  const objc = koffi.load("/usr/lib/libobjc.A.dylib");
  const appServices = koffi.load(
    "/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices",
  );
  const coreFoundation = koffi.load(
    "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation",
  );

  const objcGetClass = objc.func("void *objc_getClass(const char *name)");
  const selRegisterName = objc.func("void *sel_registerName(const char *str)");
  const msgSendPtr = objc.func("objc_msgSend", "void *", ["void *", "void *"]);
  const msgSendInt = objc.func("objc_msgSend", "int", ["void *", "void *"]);
  const msgSendBool = objc.func("objc_msgSend", "bool", ["void *", "void *"]);
  const msgSendPtrInt = objc.func("objc_msgSend", "void *", [
    "void *",
    "void *",
    "int",
  ]);
  const msgSendBoolUInt = objc.func("objc_msgSend", "bool", [
    "void *",
    "void *",
    "uintptr_t",
  ]);

  const axIsProcessTrusted = appServices.func("bool AXIsProcessTrusted()");
  const cgEventSourceKeyState = appServices.func(
    "bool CGEventSourceKeyState(int32_t stateID, uint16_t key)",
  );
  const cgEventSourceCreate = appServices.func(
    "void *CGEventSourceCreate(int32_t stateID)",
  );
  const cgEventCreateKeyboardEvent = appServices.func(
    "void *CGEventCreateKeyboardEvent(void *source, uint16_t virtualKey, bool keyDown)",
  );
  const cgEventSetFlags = appServices.func(
    "void CGEventSetFlags(void *event, uint64_t flags)",
  );
  const cgEventPost = appServices.func(
    "void CGEventPost(uint32_t tap, void *event)",
  );
  const cfRelease = coreFoundation.func("void CFRelease(void *cf)");

  let selSharedWorkspace;
  let selFrontmostApp;
  let selPid;
  let selRunningAppWithPid;
  let selIsTerminated;
  let selActivateWithOptions;

  function ensureSelectors() {
    if (!selSharedWorkspace) {
      selSharedWorkspace = selRegisterName("sharedWorkspace");
      selFrontmostApp = selRegisterName("frontmostApplication");
      selPid = selRegisterName("processIdentifier");
      selRunningAppWithPid = selRegisterName(
        "runningApplicationWithProcessIdentifier:",
      );
      selIsTerminated = selRegisterName("isTerminated");
      selActivateWithOptions = selRegisterName("activateWithOptions:");
    }
  }

  function lookupRunningApp(pid) {
    ensureSelectors();
    const cls = objcGetClass("NSRunningApplication");
    if (!cls) return null;
    return msgSendPtrInt(cls, selRunningAppWithPid, pid);
  }

  return {
    frontmostPid() {
      ensureSelectors();
      const wsCls = objcGetClass("NSWorkspace");
      if (!wsCls) return 0;
      const ws = msgSendPtr(wsCls, selSharedWorkspace);
      if (!ws) return 0;
      const app = msgSendPtr(ws, selFrontmostApp);
      if (!app) return 0;
      return msgSendInt(app, selPid) || 0;
    },
    isProcessAlive(pid) {
      const app = lookupRunningApp(pid);
      if (!app) return false;
      return !msgSendBool(app, selIsTerminated);
    },
    activatePid(pid) {
      const app = lookupRunningApp(pid);
      if (!app) return false;
      return msgSendBoolUInt(
        app,
        selActivateWithOptions,
        NS_APPLICATION_ACTIVATE_IGNORING_OTHER_APPS,
      );
    },
    modifiersReleased() {
      return !WATCHED_KEYCODES.some((code) =>
        cgEventSourceKeyState(K_CG_EVENT_SOURCE_STATE_COMBINED, code),
      );
    },
    checkTrusted(prompt) {
      if (typeof isTrustedFn === "function") {
        return Boolean(isTrustedFn(Boolean(prompt)));
      }
      return Boolean(axIsProcessTrusted());
    },
    sendCmdV() {
      const source = cgEventSourceCreate(K_CG_EVENT_SOURCE_STATE_PRIVATE);
      const down = cgEventCreateKeyboardEvent(source, K_VK_ANSI_V, true);
      const up = cgEventCreateKeyboardEvent(source, K_VK_ANSI_V, false);
      try {
        if (!down || !up) {
          throw new Error("无法创建系统键盘事件，内容已复制，请按 ⌘+V 手动粘贴");
        }
        cgEventSetFlags(down, K_CG_EVENT_FLAG_MASK_COMMAND);
        cgEventSetFlags(up, K_CG_EVENT_FLAG_MASK_COMMAND);
        cgEventPost(K_CG_HID_EVENT_TAP, down);
        cgEventPost(K_CG_HID_EVENT_TAP, up);
      } finally {
        if (down) cfRelease(down);
        if (up) cfRelease(up);
        if (source) cfRelease(source);
      }
    },
  };
}

function createMacosPaste({
  platform = process.platform,
  ownPid = process.pid,
  driver,
  isTrusted,
  hideApp,
} = {}) {
  if (platform !== "darwin") return null;
  const impl = driver || createDefaultMacDriver(isTrusted);

  const valid = (target) =>
    Boolean(
      target &&
        typeof target.pid === "number" &&
        target.pid > 0 &&
        target.pid !== ownPid &&
        impl.isProcessAlive(target.pid),
    );

  const currentIs = (target) =>
    valid(target) && impl.frontmostPid() === target.pid;

  const modifiersReleased = () => impl.modifiersReleased();

  return {
    remember() {
      const pid = impl.frontmostPid();
      return pid && pid !== ownPid ? { pid } : null;
    },
    valid,
    currentIs,
    modifiersReleased,
    activate(target) {
      if (!valid(target)) {
        throw new Error("原窗口已关闭，请在输入框中重新唤起 Pastelet");
      }
      if (typeof hideApp === "function") hideApp();
      impl.activatePid(target.pid);
    },
    paste(target) {
      if (!impl.checkTrusted(true)) {
        throw new Error(
          "请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 Pastelet；内容已复制，可按 ⌘+V 手动粘贴",
        );
      }
      if (!currentIs(target)) {
        throw new Error("未能返回原窗口，内容已复制，请手动粘贴");
      }
      if (!modifiersReleased()) {
        throw new Error("请松开快捷键后再粘贴");
      }
      impl.sendCmdV();
    },
  };
}

module.exports = { createMacosPaste };
