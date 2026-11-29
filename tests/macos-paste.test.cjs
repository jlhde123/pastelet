const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createMacosPaste } = require("../electron/macos-paste.cjs");

test("非 darwin 平台返回 null，darwin 平台真实加载 FFI 符号成功", () => {
  assert.equal(createMacosPaste({ platform: "win32" }), null);
  if (process.platform === "darwin") {
    const real = createMacosPaste({ platform: "darwin" });
    assert.ok(real);
    assert.equal(typeof real.remember, "function");
    assert.equal(typeof real.valid, "function");
    assert.equal(typeof real.currentIs, "function");
    assert.equal(typeof real.modifiersReleased, "function");
    assert.equal(typeof real.activate, "function");
    assert.equal(typeof real.paste, "function");
  }
});

test("macOS 自动粘贴状态机：外部进程记忆、自身进程排除、激活切回、辅助功能权限引导与 Cmd+V 注入", () => {
  let frontPid = 4242;
  const alivePids = new Set([4242, 9999]);
  let keysReleased = true;
  let trusted = true;
  let promptRequested = false;
  let hiddenCount = 0;
  let activatedPid = 0;
  let cmdVSent = 0;

  const pasteApi = createMacosPaste({
    platform: "darwin",
    ownPid: 1000,
    hideApp: () => {
      hiddenCount++;
    },
    driver: {
      frontmostPid: () => frontPid,
      isProcessAlive: (pid) => alivePids.has(pid),
      activatePid: (pid) => {
        activatedPid = pid;
        frontPid = pid;
        return true;
      },
      modifiersReleased: () => keysReleased,
      checkTrusted: (prompt) => {
        if (prompt) promptRequested = true;
        return trusted;
      },
      sendCmdV: () => {
        cmdVSent++;
      },
    },
  });

  // 1. 当前前台是 Pastelet 自身时不记录目标
  frontPid = 1000;
  assert.equal(pasteApi.remember(), null);

  // 2. 当前前台是外部编辑器时记录其 PID
  frontPid = 4242;
  const target = pasteApi.remember();
  assert.deepEqual(target, { pid: 4242 });
  assert.equal(pasteApi.valid(target), true);
  assert.equal(pasteApi.currentIs(target), true);

  // 3. Pastelet 浮出成为前台后，activate 隐藏自身并切回原进程，paste 发送 Cmd+V
  frontPid = 1000;
  assert.equal(pasteApi.currentIs(target), false);
  pasteApi.activate(target);
  assert.equal(hiddenCount, 1);
  assert.equal(activatedPid, 4242);
  assert.equal(pasteApi.currentIs(target), true);

  pasteApi.paste(target);
  assert.equal(cmdVSent, 1);

  // 4. 未授予辅助功能权限时触发系统授权提示并抛出明确中文引导
  trusted = false;
  promptRequested = false;
  assert.throws(() => pasteApi.paste(target), /辅助功能/);
  assert.equal(promptRequested, true);
  assert.equal(cmdVSent, 1);

  // 5. 快捷键未松开时拒绝注入防止串键
  trusted = true;
  keysReleased = false;
  assert.throws(() => pasteApi.paste(target), /松开快捷键/);

  // 6. 原进程已退出时 valid 为 false 且 activate 报错
  alivePids.delete(4242);
  assert.equal(pasteApi.valid(target), false);
  assert.throws(() => pasteApi.activate(target), /原窗口已关闭/);
});
