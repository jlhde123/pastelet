const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createClipboardSequenceReader,
  createSequenceGate,
} = require("../electron/clipboard-sequence.cjs");

test("不支持的平台返回 null，macOS 平台延迟绑定 FFI 符号不阻塞", () => {
  assert.equal(createClipboardSequenceReader({ platform: "linux" }), null);
  if (process.platform === "darwin") {
    const reader = createClipboardSequenceReader({ platform: "darwin" });
    assert.equal(typeof reader, "function");
  }
});

test("剪贴板变更序号门控：序号未变时跳过全量读取，变化时放行，自身写回后 sync 抑制回声", () => {
  let seq = 100;
  const gate = createSequenceGate(() => seq);

  // 首次总是放行采集初始剪贴板
  assert.equal(gate.hasChanged(), true);
  // 序号未变时直接拦截，跳过 clipboard.read() / Base64 / 图片解码
  assert.equal(gate.hasChanged(), false);
  assert.equal(gate.hasChanged(), false);

  // 外部复制新内容，序号递增 -> 放行一次
  seq = 101;
  assert.equal(gate.hasChanged(), true);
  assert.equal(gate.hasChanged(), false);

  // 模拟 Pastelet 自身 copy() 写回导致系统序号递增，调用 sync() 记录新序号抑制回声
  seq = 102;
  gate.sync();
  assert.equal(gate.hasChanged(), false);

  // 无原生序号读取器时（如 Linux / 兜底）始终放行
  const fallbackGate = createSequenceGate(null);
  assert.equal(fallbackGate.hasChanged(), true);
  assert.equal(fallbackGate.hasChanged(), true);
});
