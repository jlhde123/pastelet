// Exercise Chromium's keyboard event pipeline in an isolated Electron window.
const {app, BrowserWindow, clipboard, globalShortcut} = require("electron");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const {makeEntry} = require(path.join(root,"electron/core.cjs"));
const profile = fs.mkdtempSync(path.join(os.tmpdir(),"pastelet-keyboard-"));
const startTime = Date.now();
const records = Array.from({length:10},(_,i)=>makeEntry([{mime:"text/plain",data:Buffer.from(i===5 ? '{"笔记":5}' : "笔记 "+i).toString("base64")}],startTime-i*1000));
app.setPath("userData",profile);
fs.writeFileSync(path.join(profile,"history.json"),JSON.stringify({version:1,entries:records,settings:{paused:true,animations:false,autoPaste:true}}));
let wake, copied, pasted=false, target=null;
globalShortcut.register=(_key,callback)=>{wake=callback;return true;};
clipboard.write=async items=>{copied=await (await items[0].getType("text/plain")).text();};
require(path.join(root,"electron/windows-paste.cjs")).createWindowsPaste=()=>({
  remember:()=>target,valid:t=>!!t,currentIs:t=>t===target,modifiersReleased:()=>true,
  activate:()=>{},paste:()=>{pasted=true;},
});
require(path.join(root,"electron/main.cjs"));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  await app.whenReady();let win;
  for(let i=0;i<100 && !win;i++){await wait(50);[win]=BrowserWindow.getAllWindows();}
  assert.ok(win);
  const wc=win.webContents,js=source=>wc.executeJavaScript(source);
  wc.debugger.attach();
  async function key(key,code=key,modifiers=0){
    for(const type of ['rawKeyDown','keyUp'])await wc.debugger.sendCommand('Input.dispatchKeyEvent',{type,key,code,modifiers,...(key==='Tab'?{windowsVirtualKeyCode:9}:{})});
    await wait(40);
  }
  const focusedIndex=()=>js("[...document.querySelectorAll('.card-main')].indexOf(document.activeElement)");
  for(let i=0;i<100&&!await js("document.querySelectorAll('.card-main').length===10");i++)await wait(50);
  assert.ok(await js("document.activeElement.matches('.search input')"));
  const category = () => js("document.querySelector('[role=tab][aria-selected=true]')?.id");
  const count = () => js("document.querySelectorAll('.card-main').length");
  await wc.debugger.sendCommand('Input.insertText',{text:'笔记'});
  await key('Tab','Tab',2);
  assert.equal(await category(),'category-text');assert.equal(await count(),9);
  assert.ok(await js("document.activeElement.matches('.search input') && document.activeElement.value==='笔记'"));
  await key('ArrowDown');assert.equal(await focusedIndex(),0);
  await key('Tab','Tab',2);assert.equal(await category(),'category-image');assert.equal(await count(),0);
  assert.ok(await js("document.activeElement.matches('.search input')"));
  await key('Tab','Tab',2);assert.equal(await category(),'category-json');assert.equal(await count(),1);
  await key('Tab','Tab',10);assert.equal(await category(),'category-image');
  for(let i=0;i<12&&!await js("document.activeElement.matches('[role=tab]')");i++)await key('Tab');
  assert.equal(await js("document.activeElement.id"),'category-image');
  for(const name of ['json','link','code','rich','files','color','all']){
    await key('ArrowRight');assert.equal(await category(),'category-'+name);
    assert.equal(await js("document.activeElement.id"),'category-'+name);
  }
  await key('ArrowLeft');assert.equal(await category(),'category-color');
  await key('Home');assert.equal(await category(),'category-all');
  await key('End');assert.equal(await category(),'category-color');
  await key('Tab','Tab',2);assert.equal(await category(),'category-all');
  await key('Escape');
  await wc.debugger.sendCommand('Input.insertText',{text:'笔记 7'});await wait(60);
  await key('Enter');assert.equal(copied,'笔记 7');
  await key('Escape');assert.equal(await js("document.querySelector('.search input').value"),'');
  await key('ArrowDown');assert.equal(await focusedIndex(),0);
  await key('ArrowRight');assert.equal(await focusedIndex(),1);
  await key('ArrowDown');assert.ok(await focusedIndex()>1);
  await key('End');assert.equal(await focusedIndex(),9);
  await key(' ','Space');assert.ok(await js("!!document.querySelector('.detail')"));
  // Verify real-time detail pane sync when arrowing across cards while detail is open.
  assert.equal(await js("document.querySelector('.title-input')?.value"),'笔记 9');
  await key('ArrowLeft');assert.equal(await focusedIndex(),8);
  assert.equal(await js("document.querySelector('.title-input')?.value"),'笔记 8');
  await key('ArrowRight');assert.equal(await focusedIndex(),9);
  await key('Escape');assert.equal(await focusedIndex(),9);
  await key('c','KeyC',2);assert.equal(copied,'笔记 9');
  await key('k','KeyK',2);assert.ok(await js("document.activeElement.matches('.search input')"));
  // Verify Alt+1..9 quick activation, Ctrl+B sidebar collapse, and Ctrl+, settings shortcut.
  await key('3','Digit3',1);assert.equal(copied,'笔记 2');
  await key('b','KeyB',2);assert.ok(await js("document.querySelector('.app-shell').classList.contains('sidebar-collapsed')"));
  await key('b','KeyB',2);assert.ok(await js("!document.querySelector('.app-shell').classList.contains('sidebar-collapsed')"));
  await key(',', 'Comma', 2);assert.ok(await js("document.querySelector('dialog').open"));
  await js("document.querySelector('dialog').close();document.querySelector('.search input').focus()");
  // Verify Backspace deletes focused card (essential on macOS keyboards) and Ctrl/Cmd+Z restores it.
  await key('ArrowDown');assert.equal(await focusedIndex(),0);
  await key('Backspace','Backspace');await wait(80);
  assert.equal(await count(),9);
  await key('z','KeyZ',process.platform==='darwin'?4:2);await wait(80);
  assert.equal(await count(),10);
  await key('k','KeyK',process.platform==='darwin'?4:2);assert.ok(await js("document.activeElement.matches('.search input')"));
  if(process.platform==='darwin'){
    assert.equal(await js("document.querySelector('.kbd-hint')?.textContent"),'⌘,');
  }
  // IME confirmation and shortcut capture must not activate an entry or hijack focus.
  copied=null;
  await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))");
  assert.equal(copied,null);
  await js("document.querySelector('dialog').showModal();document.querySelector('[aria-label=录制唤起快捷键]').focus()");
  await key('Tab','Tab',2);assert.equal(await category(),'category-all');
  await js("document.querySelector('[aria-label=录制唤起快捷键]').focus()");
  await key('k','KeyK',2);assert.ok(await js("document.activeElement.matches('[aria-label=录制唤起快捷键]')"));
  await js("document.querySelector('dialog').close()");
  await key('Escape');assert.ok(!win.isVisible());
  target={fixture:true};wake();await wait(100);
  assert.ok(await js("document.activeElement.matches('.search input')"));
  await key('ArrowDown');await key('ArrowRight');await key('Enter');await wait(300);
  assert.equal(copied,'笔记 1');assert.ok(pasted);assert.ok(!win.isVisible());
  assert.equal((await js("window.pastelet.state()")).entries[0].content,'笔记 1');
  console.log('PASS keyboard search, grid navigation, copy, preview, layered Escape, IME, shortcut capture, reopen and Enter-to-paste dispatch');
  app.quit();
})().catch(e=>{console.error(e);app.exit(1);});
