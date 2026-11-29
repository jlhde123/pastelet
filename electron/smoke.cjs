const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Store, defaultShortcut } = require("./core.cjs");
module.exports = async ({
  app,
  win,
  store,
  capture,
  copy,
  clipboard,
  ClipboardItem,
  reveal,
  paste,
  nativePaste,
  shortcuts,
}) => {
  const logs = [],
    warnings = [];
  let backup = [],
    fixture;
  const testDir = path.dirname(store.file);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code);
  const screenshot = async (name) => {
    try {
      await fs.writeFile(
        path.join(testDir, name),
        (
          await win.webContents.capturePage(undefined, {
            stayHidden: true,
            stayAwake: true,
          })
        ).toPNG(),
      );
    } catch (e) {
      warnings.push("Screenshot " + name + ": " + e.message);
    }
  };
  try {
    for (const item of await clipboard.read()) {
      const values = {};
      for (const mime of item.types) values[mime] = await item.getType(mime);
      if (Object.keys(values).length) backup.push(new ClipboardItem(values));
    }
    await store.change((s) => {
      s.entries = [];
      s.settings.paused = false;
      s.settings.theme = "light";
    });
    if (win.webContents.isLoading())
      await new Promise((r) => win.webContents.once("did-finish-load", r));
    await clipboard.writeText(
      "每一次复制，都是下一次灵感的开始。\n把散落的想法收集起来，让工作更从容。",
    );
    await capture();
    assert.equal(store.state.entries[0].type, "text");
    logs.push("text capture");
    await clipboard.writeText(
      '{"project":"Pastelet","version":"1.0.0","features":["自动分类","本地存储"],"localOnly":true}',
    );
    await capture();
    const json = store.state.entries[0];
    assert.equal(json.type, "json");
    await copy(json.id);
    assert.equal(JSON.parse(await clipboard.readText()).project, "Pastelet");
    logs.push("JSON capture and copy");
    await clipboard.writeText("https://www.electronjs.org/docs/latest/");
    await capture();
    assert.equal(store.state.entries[0].type, "link");
    await clipboard.writeText(
      "const collectIdeas = (clipboard) => {\n  return clipboard.filter(idea => idea.worthKeeping);\n};",
    );
    await capture();
    assert.equal(store.state.entries[0].type, "code");
    await clipboard.writeText("#8B83D7");
    await capture();
    assert.equal(store.state.entries[0].type, "color");
    logs.push("link, code, color classification");
    await clipboard.write([
      new ClipboardItem({
        "text/plain": "灵感收集清单\n设计稿、产品文案、参考链接",
        "text/html": "<h2>灵感收集清单</h2><p>设计稿、产品文案、参考链接</p>",
      }),
    ]);
    await capture();
    const rich = store.state.entries[0];
    assert.equal(rich.type, "rich");
    const countBeforeRichCopy = store.state.entries.length;
    await copy(rich.id);
    assert.ok(await clipboard.has("text/html"));
    await capture();
    assert.equal(
      store.state.entries.length,
      countBeforeRichCopy,
      "Re-copying rich text from history must not create a duplicate entry",
    );
    await copy(rich.id, true);
    await capture();
    assert.equal(
      store.state.entries.length,
      countBeforeRichCopy,
      "Copying rich text as plain text from history must not create a duplicate entry",
    );
    logs.push("rich text roundtrip");
    const imageData = await js(
      `(()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');x.fillStyle='#e8e2dc';x.fillRect(0,0,640,360);x.fillStyle='#9596ac';x.beginPath();x.arc(470,100,150,0,Math.PI*2);x.fill();x.fillStyle='#707589';x.beginPath();x.ellipse(220,390,370,210,-.3,0,Math.PI*2);x.fill();x.fillStyle='#c1b7aa';x.beginPath();x.ellipse(550,360,260,160,.2,0,Math.PI*2);x.fill();return c.toDataURL('image/png').split(',')[1];})()`,
    );
    await clipboard.write([
      new ClipboardItem({
        "image/png": new Blob([Buffer.from(imageData, "base64")], {
          type: "image/png",
        }),
      }),
    ]);
    await capture();
    const image = store.state.entries[0];
    assert.equal(image.type, "image");
    const countBeforeImgCopy = store.state.entries.length;
    await copy(image.id);
    assert.ok(await clipboard.has("image/png"));
    await capture();
    assert.equal(
      store.state.entries.length,
      countBeforeImgCopy,
      "Re-copying image from history must not create a duplicate entry",
    );
    logs.push("image capture and copy");
    await clipboard.write([
      new ClipboardItem({
        "text/uri-list": pathToFileURL(path.join(__dirname, "core.cjs")).href,
      }),
    ]);
    await capture();
    const file = store.state.entries[0];
    assert.equal(file.type, "files");
    const countBeforeFileCopy = store.state.entries.length;
    await copy(file.id);
    assert.ok(await clipboard.has("text/uri-list"));
    await capture();
    assert.equal(
      store.state.entries.length,
      countBeforeFileCopy,
      "Re-copying file reference from history must not create a duplicate entry",
    );
    logs.push("file reference roundtrip");
    await js(
      `window.pastelet.update(${JSON.stringify(json.id)},{favorite:true,tags:['开发','灵感'],title:'Pastelet · 项目配置'})`,
    );
    await js(
      `window.pastelet.update(${JSON.stringify(image.id)},{title:'柔和山丘 · 配色参考',tags:['设计']})`,
    );
    await js(`window.pastelet.remove(${JSON.stringify(file.id)})`);
    assert.ok(!store.state.entries.some((e) => e.id === file.id));
    await js("window.pastelet.undo()");
    assert.ok(store.state.entries.some((e) => e.id === file.id));
    logs.push("IPC edit, favorite, tags, delete and undo");
    await js("window.pastelet.settings({paused:true})");
    const length = store.state.entries.length;
    await clipboard.writeText("must not be captured");
    await capture();
    assert.equal(store.state.entries.length, length);
    await js("window.pastelet.settings({paused:false})");
    logs.push("pause recording");
    const restored = new Store(path.dirname(store.file));
    await restored.load();
    assert.equal(restored.state.entries.length, 8);
    assert.ok(restored.state.entries.find((e) => e.id === json.id).favorite);
    logs.push("disk reload persistence");
    const iconData = await js(
      `(()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#7163df';x.beginPath();x.roundRect(8,8,240,240,54);x.fill();x.strokeStyle='white';x.lineWidth=12;x.beginPath();x.roundRect(75,66,106,142,16);x.stroke();x.fillStyle='#7163df';x.beginPath();x.roundRect(103,48,50,30,8);x.fill();x.stroke();x.lineWidth=8;x.lineCap='round';x.beginPath();x.moveTo(103,121);x.lineTo(153,121);x.moveTo(103,148);x.lineTo(143,148);x.stroke();return c.toDataURL('image/png').split(',')[1];})()`,
    );
    const iconPng = Buffer.from(iconData, "base64"),
      iconHeader = Buffer.alloc(22);
    iconHeader.writeUInt16LE(1, 2);
    iconHeader.writeUInt16LE(1, 4);
    iconHeader.writeUInt16LE(1, 10);
    iconHeader.writeUInt16LE(32, 12);
    iconHeader.writeUInt32LE(iconPng.length, 14);
    iconHeader.writeUInt32LE(22, 18);
    if (!app.isPackaged) {
      await fs.mkdir(path.join(__dirname, "../build"), { recursive: true });
      await fs.writeFile(
        path.join(__dirname, "../build/icon.ico"),
        Buffer.concat([iconHeader, iconPng]),
      );
    }
    await wait(300);
    assert.equal(await js('document.querySelectorAll(".clip-card").length'), 8);
    await js(`document.querySelector('.search input').focus();`);
    win.webContents.insertText("项目配置");
    await wait(200);
    assert.equal(await js('document.querySelectorAll(".clip-card").length'), 1);
    logs.push("renderer search");
    await js(`document.querySelector('[aria-label="清除搜索"]').click()`);
    await wait(200);
    await screenshot("window-light.png");
    await js(`window.pastelet.settings({viewMode:"list"})`);
    await wait(200);
    assert.ok(await js('!!document.querySelector(".cards.list-view")'));
    await screenshot("window-list.png");
    await js(`window.pastelet.settings({viewMode:"grid"})`);
    await wait(200);
    await js(`document.querySelector('.card-main').click()`);
    await wait(200);
    assert.ok(await js('!!document.querySelector(".detail")'));
    await js('window.pastelet.settings({theme:"dark"})');
    await wait(200);
    win.setSize(1000, 700);
    await wait(300);
    assert.ok(
      await js("document.documentElement.scrollWidth <= window.innerWidth"),
    );
    assert.ok(
      await js(
        'getComputedStyle(document.querySelector(".cards")).gridTemplateColumns.split(/\\s+/).length >= 2',
      ),
      "Drawer detail must not crush card grid into a single column at 1000x700",
    );
    await screenshot("window-dark.png");
    logs.push("native renderer detail, dark theme, minimum layout");
    await js(
      `document.querySelector('dialog').showModal();const select=document.querySelector('[aria-label="外观"]');select.value='light';select.dispatchEvent(new Event('change',{bubbles:true}));`,
    );
    await wait(200);
    assert.equal(store.state.settings.theme, "light");
    assert.equal(await js("document.documentElement.dataset.theme"), "light");
    await js(
      `const input=document.querySelector('[aria-label="录制唤起快捷键"]');input.dispatchEvent(new KeyboardEvent('keydown',{key:'F9',code:'F9',ctrlKey:true,altKey:true,bubbles:true}));`,
    );
    await wait(100);
    await js(
      `Array.from(document.querySelectorAll('dialog button')).find(e=>e.textContent==='保存快捷键').click()`,
    );
    await wait(200);
    assert.equal(store.state.settings.shortcut, "Control+Alt+F9");
    assert.ok(shortcuts.active);
    await js(`window.pastelet.settings({animations:false})`);
    await wait(100);
    assert.equal(await js("document.documentElement.dataset.motion"), "off");
    await screenshot("settings.png");
    const expectedDefaultShortcut = defaultShortcut(process.platform);
    await js(
      `document.querySelector('dialog').close();window.pastelet.settings({animations:true,shortcut:${JSON.stringify(expectedDefaultShortcut)}})`,
    );
    logs.push(
      "theme dropdown, recorded shortcut, actual registration, animations toggle",
    );
    const upgraded = new Store(testDir, { platform: process.platform });
    await upgraded.load();
    assert.equal(upgraded.state.settings.shortcut, expectedDefaultShortcut);
    assert.equal(upgraded.state.settings.theme, "light");
    if (process.platform === "win32") {
      assert.ok(nativePaste, "Native paste module loaded");
      await fs.writeFile(path.join(testDir, "paste-target.json"), "{}");
      fixture = require("node:child_process").spawn(
        process.execPath,
        [
          ...(app.isPackaged ? [] : [app.getAppPath()]),
          "--paste-fixture",
          "--fixture-dir=" + testDir,
        ],
        { stdio: "ignore" },
      );
      for (
        let i = 0;
        i < 900 && (nativePaste.remember()?.pid !== fixture.pid || (await fs.readFile(path.join(testDir,'fixture-ready.txt'),'utf8').catch(()=>''))!==String(fixture.pid));
        i++
      )
        await wait(50);
      assert.equal(
        nativePaste.remember()?.pid,
        fixture.pid,
        "Test input window must be foreground before any native input",
      );
      const readTarget = async () =>
        JSON.parse(
          await fs.readFile(path.join(testDir, "paste-target.json"), "utf8"),
        );
      for (const record of [json, image, rich]) {
        assert.equal(nativePaste.remember()?.pid, fixture.pid);
        reveal();
        await wait(150);
        await js(`window.pastelet.paste(${JSON.stringify(record.id)})`);
        await wait(350);
        const received = await readTarget();
        if (record.type === "json")
          assert.ok(received.text.includes('"project":"Pastelet"'));
        if (record.type === "image") assert.equal(received.images, 1);
        if (record.type === "rich")
          assert.ok(received.html.includes("灵感收集清单"));
        assert.equal(win.isVisible(), false, "Pastelet hides after paste");
      }
      logs.push(
        "real second-process input: JSON text, image and rich text auto-paste",
      );
      fixture.kill();
      fixture = null;
      win.show();
      win.focus();
    }
    await fs.writeFile(
      path.join(testDir, "smoke-result.json"),
      JSON.stringify({ passed: true, checks: logs, warnings }, null, 2),
    );
    console.log("SMOKE PASS", logs.join("; "));
    if (warnings.length) console.warn(warnings.join("\n"));
  } catch (e) {
    console.error(e);
    await fs.writeFile(
      path.join(testDir, "smoke-result.json"),
      JSON.stringify({ passed: false, checks: logs, error: e.stack }, null, 2),
    );
    process.exitCode = 1;
  } finally {
    if (fixture) fixture.kill();
    try {
      if (backup.length) await clipboard.write(backup);
      else await clipboard.clear();
    } catch (e) {
      console.error("Clipboard restore failed:", e.message);
    }
    app.exit(process.exitCode || 0);
  }
};
