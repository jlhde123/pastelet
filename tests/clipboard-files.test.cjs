const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  MAC_PLIST_MIME,
  MAC_FILE_URL_MIME,
  parsePlistFilePaths,
  buildPlistFilePaths,
  extractMacFileUriListFromItems,
  augmentMacFileWritePayload,
} = require("../electron/clipboard-files.cjs");

test("NSFilenamesPboardType XML Plist 多文件与特殊字符双向转换", () => {
  const paths = [
    "/Users/demo/Desktop/设计稿 & 方案 v2.pdf",
    "/Users/demo/Downloads/report <final>.xlsx",
  ];
  const xml = buildPlistFilePaths(paths);
  assert.match(xml, /<!DOCTYPE plist/);
  assert.deepEqual(parsePlistFilePaths(xml), paths);
  assert.deepEqual(parsePlistFilePaths(""), []);
});

test("macOS Electron 45 ClipboardItem 文件读取优先解析真实路径并跳过 /.file/id= 引用，写回附加 NSFilenamesPboardType", async () => {
  const makeFakeItem = (map) => ({
    types: Object.keys(map),
    async getType(type) {
      return new Blob([Buffer.from(map[type], "utf8")]);
    },
  });

  const finderItems = [
    makeFakeItem({
      "image/png": "icon-bytes",
      [MAC_FILE_URL_MIME]: "file:///.file/id=6571367.12345",
      [MAC_PLIST_MIME]: buildPlistFilePaths([
        "/Users/demo/Documents/纪要 01.md",
        "/Users/demo/Documents/架构图.png",
      ]),
    }),
  ];

  const uriList = await extractMacFileUriListFromItems(finderItems, "darwin");
  assert.equal(
    uriList,
    "file:///Users/demo/Documents/%E7%BA%AA%E8%A6%81%2001.md\r\nfile:///Users/demo/Documents/%E6%9E%B6%E6%9E%84%E5%9B%BE.png",
  );

  // 非 darwin 平台不介入
  assert.equal(await extractMacFileUriListFromItems(finderItems, "win32"), "");

  // 仅存在 /.file/id= 时忽略；常规 file:// URL 可正常提取
  assert.equal(
    await extractMacFileUriListFromItems(
      [makeFakeItem({ [MAC_FILE_URL_MIME]: "file:///.file/id=6571367.12345" })],
      "darwin",
    ),
    "",
  );
  assert.equal(
    await extractMacFileUriListFromItems(
      [makeFakeItem({ [MAC_FILE_URL_MIME]: "file:///Users/demo/Desktop/demo.zip\0" })],
      "darwin",
    ),
    "file:///Users/demo/Desktop/demo.zip",
  );

  // 写回 ClipboardItem payload 时附加原子 NSFilenamesPboardType Blob
  const payload = {};
  assert.equal(augmentMacFileWritePayload(payload, uriList, "darwin"), true);
  assert.ok(payload[MAC_PLIST_MIME] instanceof Blob);
  const writtenXml = Buffer.from(
    await payload[MAC_PLIST_MIME].arrayBuffer(),
  ).toString("utf8");
  assert.deepEqual(parsePlistFilePaths(writtenXml), [
    "/Users/demo/Documents/纪要 01.md",
    "/Users/demo/Documents/架构图.png",
  ]);
});
