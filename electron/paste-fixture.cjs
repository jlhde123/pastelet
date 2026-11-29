// Isolated second-process input target for native integration tests.
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const dir = process.argv.find((a) => a.startsWith("--fixture-dir="))?.slice(14);
if (!dir || !path.isAbsolute(dir)) throw new Error("Missing fixture directory");
app.setPath("userData", path.join(dir, "fixture-profile"));
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 640,
    height: 450,
    title: "Pastelet 自动粘贴测试输入框",
    webPreferences: {
      preload: path.join(__dirname, "paste-fixture-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  ipcMain.on("fixture-report", (event, data) => {
    if (event.sender === win.webContents)
      fs.writeFileSync(
        path.join(dir, "paste-target.json"),
        JSON.stringify(data),
      );
  });
  await win.loadURL(
    "data:text/html;charset=utf-8," +
      encodeURIComponent(
        `<html lang="zh-CN"><meta charset="utf-8"><title>Pastelet 自动粘贴测试输入框</title><body style="font:16px Segoe UI;padding:28px;background:#f4f2ff"><h2>自动粘贴集成测试</h2><p>这是独立进程中的测试输入框，不会向其他应用发送内容。</p><div id="editor" contenteditable="true" role="textbox" style="min-height:200px;border:1px solid #aaa;background:white;padding:15px"></div><script>const e=document.querySelector('#editor');function report(){window.fixtureReport({text:e.innerText,images:e.querySelectorAll('img').length,html:e.innerHTML});}e.addEventListener('input',report);e.addEventListener('paste',()=>setTimeout(report,100));e.focus();report();</script></body></html>`,
      ),
  );
  win.show();
  win.focus();
  await win.webContents.executeJavaScript(
    "document.querySelector('#editor').focus()",
  );
  const native = require("./windows-paste.cjs").createWindowsPaste();
  native.activate({
    hwnd: win.getNativeWindowHandle().readBigUInt64LE(),
    pid: process.pid,
  });
  fs.writeFileSync(path.join(dir,'fixture-ready.txt'),String(process.pid));
});
app.on("window-all-closed", () => app.quit());
