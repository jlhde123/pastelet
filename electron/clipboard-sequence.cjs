// Lightweight OS clipboard change-counter reader.
// Checking an integer change counter avoids polling clipboard.read(), Base64
// encoding, image decoding, and SHA-256 hashing when the clipboard is idle.

function createClipboardSequenceReader({ platform = process.platform } = {}) {
  if (platform === "darwin") {
    const koffi = require("koffi");
    const objc = koffi.load("/usr/lib/libobjc.A.dylib");
    const objcGetClass = objc.func("void *objc_getClass(const char *name)");
    const selRegisterName = objc.func("void *sel_registerName(const char *str)");
    const msgSendPtr = objc.func("objc_msgSend", "void *", ["void *", "void *"]);
    const msgSendLong = objc.func("objc_msgSend", "intptr_t", [
      "void *",
      "void *",
    ]);

    let clsPasteboard = null;
    let selGeneral = null;
    let selChangeCount = null;

    return function readMacChangeCount() {
      try {
        if (!clsPasteboard) {
          clsPasteboard = objcGetClass("NSPasteboard");
          selGeneral = selRegisterName("generalPasteboard");
          selChangeCount = selRegisterName("changeCount");
        }
        if (!clsPasteboard) return null;
        const pb = msgSendPtr(clsPasteboard, selGeneral);
        if (!pb) return null;
        return Number(msgSendLong(pb, selChangeCount));
      } catch {
        return null;
      }
    };
  }

  if (platform === "win32") {
    const koffi = require("koffi");
    const user32 = koffi.load("user32.dll");
    const getSeq = user32.func(
      "uint32_t __stdcall GetClipboardSequenceNumber()",
    );
    return function readWinSequenceNumber() {
      try {
        return Number(getSeq());
      } catch {
        return null;
      }
    };
  }

  return null;
}

function createSequenceGate(reader) {
  let lastSeq = null;
  const hasReader = typeof reader === "function";

  return {
    hasReader,
    hasChanged() {
      if (!hasReader) return true;
      const seq = reader();
      if (typeof seq !== "number" || Number.isNaN(seq)) return true;
      if (lastSeq !== null && seq === lastSeq) return false;
      lastSeq = seq;
      return true;
    },
    sync() {
      if (!hasReader) return;
      const seq = reader();
      if (typeof seq === "number" && !Number.isNaN(seq)) {
        lastSeq = seq;
      }
    },
    reset() {
      lastSeq = null;
    },
  };
}

module.exports = { createClipboardSequenceReader, createSequenceGate };
