const { test } = require("node:test");
const assert = require("node:assert/strict");

test("解析单个与多个 file:// URI（含中文编码路径与 Windows 盘符）", async () => {
  const { parseFileUriList } = await import("../src/utils/format.ts");
  const list = [
    "# comment line in text/uri-list",
    "file:///D:/projects/pastelet/electron/core.cjs",
    "file:///C:/Users/Admin/Documents/%E8%AE%BE%E8%AE%A1%E7%A8%BF%20v2.fig",
  ].join("\r\n");
  const parsed = parseFileUriList(list);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    name: "core.cjs",
    ext: "CJS",
    dir: "D:/projects/pastelet/electron",
    raw: "file:///D:/projects/pastelet/electron/core.cjs",
  });
  assert.equal(parsed[1].name, "设计稿 v2.fig");
  assert.equal(parsed[1].ext, "FIG");
  assert.equal(parsed[1].dir, "C:/Users/Admin/Documents");
});

test("十六进制颜色转换 HEX / RGB / HSL 并判断前景明暗对比", async () => {
  const { parseHexColor } = await import("../src/utils/format.ts");
  const purple = parseHexColor("#8B83D7");
  assert.ok(purple);
  assert.equal(purple.hex, "#8B83D7");
  assert.equal(purple.rgb, "rgb(139, 131, 215)");
  assert.match(purple.hsl, /^hsl\(\d+, \d+%, \d+%\)$/);
  assert.equal(purple.isLight, false);

  const shortLight = parseHexColor("#ff0");
  assert.ok(shortLight);
  assert.equal(shortLight.hex, "#FFFF00");
  assert.equal(shortLight.rgb, "rgb(255, 255, 0)");
  assert.equal(shortLight.isLight, true);

  assert.equal(parseHexColor("not-a-color"), null);
});

test("相对时间与时间线分组（今天 / 昨天 / 更早）", async () => {
  const { formatRelativeTime, getTimeGroup } = await import("../src/utils/format.ts");
  const now = new Date(2026, 10, 28, 14, 30, 0).getTime(); // 2026-11-28 14:30
  assert.equal(formatRelativeTime(now - 15 * 1000, now), "刚刚");
  assert.equal(formatRelativeTime(now - 5 * 60 * 1000, now), "5 分钟前");
  assert.match(formatRelativeTime(new Date(2026, 10, 28, 9, 5, 0).getTime(), now), /09:05/);
  assert.equal(getTimeGroup(new Date(2026, 10, 28, 0, 10, 0).getTime(), now), "today");
  assert.equal(getTimeGroup(new Date(2026, 10, 27, 23, 50, 0).getTime(), now), "yesterday");
  assert.equal(getTimeGroup(new Date(2026, 10, 20, 12, 0, 0).getTime(), now), "earlier");
});

test("智能标题去重判断、富文本摘要提取与关键词高亮切分", async () => {
  const {
    isCustomTitle,
    extractRichSummary,
    splitHighlightSegments,
  } = await import("../src/utils/format.ts");

  // 默认首行生成的标题不算自定义标题；人工改名后算自定义标题
  assert.equal(isCustomTitle("第一行内容", "第一行内容\n第二行", "text"), false);
  assert.equal(isCustomTitle("剪切板图片", "", "image"), false);
  assert.equal(isCustomTitle("柔和山丘 · 配色参考", "", "image"), true);
  assert.equal(isCustomTitle("Pastelet · 项目配置", '{"project":"Pastelet"}', "json"), true);

  // 富文本在纯文本缺失时剥离 HTML 标签提取可读文本
  assert.equal(
    extractRichSummary("", "<h2>灵感收集清单</h2><p>设计稿、产品文案</p>"),
    "灵感收集清单 设计稿、产品文案",
  );

  // 关键词大小写不敏感切分且安全处理正则特殊字符
  const segs = splitHighlightSegments("Pastelet (v1.3) 配置", "(v1.3)");
  assert.deepEqual(segs, [
    { text: "Pastelet ", match: false },
    { text: "(v1.3)", match: true },
    { text: " 配置", match: false },
  ]);
});

test("macOS POSIX 文件 URI 解析与平台键符格式化", async () => {
  const {
    parseFileUriList,
    isMacPlatform,
    defaultShortcut,
    modSymbol,
    altSymbol,
    shortcutLabel,
  } = await import("../src/utils/format.ts");

  const macFiles = parseFileUriList(
    "file:///Users/demo/Desktop/%E6%88%AA%E5%9B%BE%202026.png\r\nfile:///Applications/Pastelet.app",
  );
  assert.equal(macFiles.length, 2);
  assert.deepEqual(macFiles[0], {
    name: "截图 2026.png",
    ext: "PNG",
    dir: "/Users/demo/Desktop",
    raw: "file:///Users/demo/Desktop/%E6%88%AA%E5%9B%BE%202026.png",
  });
  assert.equal(macFiles[1].name, "Pastelet.app");
  assert.equal(macFiles[1].ext, "APP");
  assert.equal(macFiles[1].dir, "/Applications");

  assert.equal(isMacPlatform("darwin"), true);
  assert.equal(isMacPlatform("MacIntel"), true);
  assert.equal(isMacPlatform("win32"), false);

  assert.equal(defaultShortcut("darwin"), "Command+Shift+V");
  assert.equal(defaultShortcut("win32"), "Control+Shift+V");
  assert.equal(modSymbol("darwin"), "⌘");
  assert.equal(modSymbol("win32"), "Ctrl");
  assert.equal(altSymbol("darwin"), "⌥");
  assert.equal(altSymbol("win32"), "Alt");
  assert.equal(shortcutLabel("Command+Shift+V"), "⌘ + Shift + V");
});
