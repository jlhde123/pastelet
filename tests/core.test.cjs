const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  classify,
  makeEntry,
  prune,
  Store,
  MAX_ITEM,
} = require("../electron/core.cjs");
const item = (text, now = Date.now()) =>
  makeEntry(
    [{ mime: "text/plain", data: Buffer.from(text).toString("base64") }],
    now,
  );
test("分类优先级：文件、图片、JSON、链接、颜色、富文本、代码和文本", () => {
  for (const [text, formats, expected] of [
    ["", ["text/uri-list"], "files"],
    ["caption", ["image/png"], "image"],
    ['{"ok":true}', ["text/html"], "json"],
    ["[1,2]", [], "json"],
    ["123", [], "text"],
    ["{broken}", [], "text"],
    ["https://example.com/a", [], "link"],
    ["https://", [], "text"],
    ["#ffcc00", [], "color"],
    ["hello", ["text/html"], "rich"],
    ["const x = 1;", [], "code"],
    ["普通文本", [], "text"],
  ])
    assert.equal(classify(text, formats), expected);
});
test("内容去重哈希不受格式顺序影响，空内容和超限内容受控", () => {
  const a = {
      mime: "text/plain",
      data: Buffer.from("hello").toString("base64"),
    },
    b = {
      mime: "text/html",
      data: Buffer.from("<b>hello</b>").toString("base64"),
    };
  assert.equal(makeEntry([a, b]).hash, makeEntry([b, a]).hash);
  assert.equal(makeEntry([]), null);
  assert.throws(() => item("x".repeat(MAX_ITEM + 1)), /10 MB/);
});
test("按保留天数及条数清理，收藏内容永久保存且不占用普通历史条数与 64 MB 容量上限", () => {
  const now = Date.now(),
    old = { ...item("old", now - 90 * 86400000), favorite: true },
    recent = item("recent", now),
    expired = item("expired", now - 40 * 86400000);
  assert.deepEqual(
    prune([recent, expired, old], { limit: 2, retentionDays: 30 }, now).map(
      (e) => e.content,
    ),
    ["recent", "old"],
  );
  // 收藏项不占用 settings.limit 配额：limit=1 时保留 1 条最新普通历史 + 永久收藏
  assert.deepEqual(
    prune([recent, expired, old], { limit: 1, retentionDays: 0 }, now).map(
      (e) => e.content,
    ),
    ["recent", "old"],
  );
  // 收藏项超过 64 MB 总容量时仍永久保存，不抛错且不挤掉收藏
  const bigFavs = Array.from({ length: 8 }, (_, i) => ({
    ...item("fav-" + i, now - (i + 1) * 86400000),
    favorite: true,
    size: 9 * 1024 * 1024, // 8 * 9 MB = 72 MB > 64 MB
  }));
  const kept = prune([recent, ...bigFavs], { limit: 10, retentionDays: 7 }, now);
  assert.equal(kept.length, 9);
  assert.equal(kept.filter((e) => e.favorite).length, 8);
});

test("收藏内容独立同步备份至 favorites.json，历史文件丢失时自动恢复永久收藏", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-fav-perm-"));
  try {
    const store = new Store(dir);
    await store.load();
    await store.add(item("普通记录"));
    await store.add(item("永久收藏内容"));
    const favId = store.state.entries[0].id;
    await store.change((s) => {
      s.entries.find((e) => e.id === favId).favorite = true;
    });

    // 验证 favorites.json 已独立写入且仅包含收藏项
    const favBackup = JSON.parse(
      await fs.readFile(path.join(dir, "favorites.json"), "utf8"),
    );
    assert.equal(favBackup.version, 1);
    assert.equal(favBackup.entries.length, 1);
    assert.equal(favBackup.entries[0].content, "永久收藏内容");

    // 模拟 history.json 丢失后重新启动，永久收藏自动从 favorites.json 恢复
    await fs.rm(path.join(dir, "history.json"));
    const recovered = new Store(dir);
    await recovered.load();
    assert.equal(recovered.state.entries.length, 1);
    assert.equal(recovered.state.entries[0].content, "永久收藏内容");
    assert.equal(recovered.state.entries[0].favorite, true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("原子持久化、并发串行化、去重保留标签、重新打开和失败回滚", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-test-"));
  const store = new Store(dir);
  try {
    await store.load();
    await Promise.all([store.add(item("alpha")), store.add(item("beta"))]);
    await store.change((s) => {
      s.entries.find((e) => e.content === "alpha").tags = ["work"];
    });
    await store.add(item("alpha"));
    assert.equal(store.state.entries.length, 2);
    assert.deepEqual(store.state.entries[0].tags, ["work"]);
    assert.equal(store.state.entries[0].copies, 2);
    const restored = new Store(dir);
    await restored.load();
    assert.deepEqual(restored.state, store.state);
    await assert.rejects(
      store.change(() => {
        throw new Error("rejected");
      }),
    );
    assert.equal(store.state.entries.length, 2);
    await store.add(item("gamma"));
    assert.equal(store.state.entries.length, 3);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("损坏的历史文件不会被覆盖", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-test-"));
  try {
    await fs.writeFile(path.join(dir, "history.json"), "broken");
    await assert.rejects(new Store(dir).load(), /读取失败/);
    assert.equal(
      await fs.readFile(path.join(dir, "history.json"), "utf8"),
      "broken",
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("重复复制相同文本、富文本包装变化、像素签名一致的图片、文件换行差异及旧历史重复项自动去重合并", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pastelet-dedupe-"));
  try {
    // 预置旧版 history.json 中因 HTML 包装不同产生的两条相同文本记录
    const legacyA = makeEntry(
      [
        { mime: "text/plain", data: Buffer.from("同一段内容").toString("base64") },
        { mime: "text/html", data: Buffer.from("<b>同一段内容</b>").toString("base64") },
      ],
      1000,
    );
    legacyA.hash = "legacy-hash-1";
    legacyA.favorite = true;
    legacyA.tags = ["重要"];
    legacyA.title = "自定义标题";

    const legacyB = makeEntry(
      [
        { mime: "text/plain", data: Buffer.from("同一段内容").toString("base64") },
        {
          mime: "text/html",
          data: Buffer.from("<meta charset='utf-8'><b>同一段内容</b>").toString("base64"),
        },
      ],
      2000,
    );
    legacyB.hash = "legacy-hash-2";

    await fs.writeFile(
      path.join(dir, "history.json"),
      JSON.stringify({
        version: 1,
        entries: [legacyB, legacyA],
        settings: { limit: 300, retentionDays: 0 },
      }),
    );

    const store = new Store(dir);
    await store.load();
    assert.equal(store.state.entries.length, 1);
    assert.equal(store.state.entries[0].favorite, true);
    assert.deepEqual(store.state.entries[0].tags, ["重要"]);
    assert.equal(store.state.entries[0].title, "自定义标题");
    assert.equal(store.state.entries[0].copies, 2);

    // 再次从纯文本终端或 CRLF 换行环境复制相同文本，不新增重复卡片
    await store.add(
      makeEntry(
        [{ mime: "text/plain", data: Buffer.from("同一段内容").toString("base64") }],
        3000,
      ),
    );
    assert.equal(store.state.entries.length, 1);
    assert.equal(store.state.entries[0].copies, 3);
    assert.equal(store.state.entries[0].title, "自定义标题");

    // 同一文件引用伴随不同换行或 Finder 附带纯文本文件名时不重复新增，且保留完整 URI
    await store.add(
      makeEntry(
        [{ mime: "text/uri-list", data: Buffer.from("file:///Users/test/a.pdf\r\n").toString("base64") }],
        4000,
      ),
    );
    await store.add(
      makeEntry(
        [
          { mime: "text/uri-list", data: Buffer.from("file:///Users/test/a.pdf\n").toString("base64") },
          { mime: "text/plain", data: Buffer.from("a.pdf").toString("base64") },
        ],
        5000,
      ),
    );
    assert.equal(store.state.entries.length, 2);
    assert.equal(store.state.entries[0].type, "files");
    assert.equal(store.state.entries[0].content.trim(), "file:///Users/test/a.pdf");
    assert.equal(store.state.entries[0].copies, 2);

    // 同一像素签名但 PNG 重编码字节不同的图片不重复新增
    const img1 = makeEntry(
      [{ mime: "image/png", data: Buffer.from("png-encoding-v1").toString("base64") }],
      6000,
      { imageSignature: "100x100:deadbeef" },
    );
    const img2 = makeEntry(
      [{ mime: "image/png", data: Buffer.from("png-encoding-v2-different-zlib").toString("base64") }],
      7000,
      { imageSignature: "100x100:deadbeef" },
    );
    await store.add(img1);
    await store.add(img2);
    assert.equal(store.state.entries.length, 3);
    assert.equal(store.state.entries[0].type, "image");
    assert.equal(store.state.entries[0].copies, 2);

    // 粘贴已有历史记录后调用 touch(id) 刷新 updatedAt 并排到最前面，保留原有元数据
    const oldest = store.state.entries[2];
    const prevCreatedAt = oldest.createdAt;
    const prevCopies = oldest.copies;
    await store.touch(oldest.id, 9999);
    assert.equal(store.state.entries[0].id, oldest.id);
    assert.equal(store.state.entries[0].updatedAt, 9999);
    assert.equal(store.state.entries[0].createdAt, prevCreatedAt);
    assert.equal(store.state.entries[0].copies, prevCopies);

    const reloadedAfterTouch = new Store(dir);
    await reloadedAfterTouch.load();
    assert.equal(reloadedAfterTouch.state.entries[0].id, oldest.id);
    assert.equal(reloadedAfterTouch.state.entries[0].updatedAt, 9999);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
