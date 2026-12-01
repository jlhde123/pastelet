// Run with Electron. Load the actual main process in an isolated profile,
// substituting only the clipboard reader so the user's clipboard stays intact.
const {app, BrowserWindow, Tray, clipboard, ClipboardItem, globalShortcut} = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pastelet-tray-"));
app.setPath("userData", dir);
let tray, menu, text = "", reads = 0, seq = 1;
const setMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (value) {
  tray = this;
  menu = value;
  return setMenu.call(this, value);
};
require(path.join(__dirname, "../electron/clipboard-sequence.cjs")).createClipboardSequenceReader =
  () => () => seq;
clipboard.read = async () => {
  reads++;
  return text ? [new ClipboardItem({"text/plain": text})] : [];
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let shortcutCallback;
const register = globalShortcut.register.bind(globalShortcut);
globalShortcut.register = (keys, callback) => {
  shortcutCallback = callback;
  return register(keys, callback);
};
async function checkInterface(win, label) {
  // Read the painted UI, not just the window's visibility or opacity.
  const until=Date.now()+7000;
  let ready=false;
  while(Date.now()<until) {
    await wait(100);
    if(win.webContents.isCrashed() || win.webContents.isLoadingMainFrame())continue;
    try { ready=await win.webContents.executeJavaScript(
      "!!document.querySelector('.app-shell .search input') && !!document.querySelector('h1') && getComputedStyle(document.querySelector('.app-shell')).opacity > .95"
    ); } catch {}
    if(ready)break;
  }
  assert.ok(ready,label+" renders the history interface");
  if (text) {
    let cards=0;
    for(let i=0;i<50&&!cards;i++){
      cards=await win.webContents.executeJavaScript("document.querySelectorAll('.clip-card').length");
      if(!cards)await wait(50);
    }
    assert.ok(cards,label+" restores saved history");
  }
  await wait(250);
  assert.equal(win.getOpacity(),1,label+" native window fully opaque");
  const frame=await win.webContents.capturePage();
  const bitmap=frame.resize({width:220}).toBitmap();
  const colors=new Set();for(let i=0;i<bitmap.length;i+=4)colors.add(bitmap.readUInt32LE(i));
  assert.ok(colors.size>40,label+" painted frame contains visible detail");
  if(process.env.PASTELET_SCREENSHOT && label==="recovery")fs.writeFileSync(process.env.PASTELET_SCREENSHOT,frame.toPNG());
}
const main = process.argv[2] || path.join(__dirname, "../electron/main.cjs");
require(path.resolve(main));
(async () => {
  await app.whenReady();
  for(let i=0; i<200 && !menu; i++) await wait(25);
  assert.ok(tray && !tray.isDestroyed(), "native tray created");
  const [win] = BrowserWindow.getAllWindows();
  for(let i=0;i<100&&!win.isVisible();i++)await wait(50);
  await checkInterface(win,"launch");
  win.close();
  await wait(100);
  assert.ok(!win.isDestroyed() && !win.isVisible(), "native close hides window");
  text = "Pastelet tray integration check";
  seq++;
  const history = path.join(dir, "history.json");
  for(let i=0; i<50 && !JSON.parse(fs.readFileSync(history)).entries.length; i++) await wait(100);
  assert.equal(JSON.parse(fs.readFileSync(history)).entries[0].content, text);
  assert.ok(reads > 0);
  tray.emit("click");
  assert.ok(win.isVisible(), "tray click restores window");
  await checkInterface(win,"tray");
  win.close();
  shortcutCallback();
  await checkInterface(win,"shortcut");
  // The reported failure left a main process and tray but no renderer.
  const gone = require("node:events").once(win.webContents,"render-process-gone");
  win.webContents.forcefullyCrashRenderer();
  await gone;
  await checkInterface(win,"recovery");
  win.close();
  const hiddenGone = require("node:events").once(win.webContents,"render-process-gone");
  win.webContents.forcefullyCrashRenderer();
  await hiddenGone;
  assert.equal(win.isVisible(),false);
  menu.getMenuItemById("open").click();
  await checkInterface(win,"hidden renderer recovery");
  assert.ok(win.isVisible(), "menu restores window");
  win.close();
  app.once("quit", () => {
    assert.ok(tray.isDestroyed(), "icon removed on exit");
    console.log("PASS close to tray, background capture, tray reopen, menu reopen and quit");
  });
  menu.getMenuItemById("quit").click();
})().catch(error => { console.error(error); app.exit(1); });
