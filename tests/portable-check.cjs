// Launch an isolated portable build with recording paused. Only its loopback
// debugger is used, and the verified window is closed on success or failure.
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function check() {
  const profile = await fs.mkdtemp(
    path.join(__dirname, "../.test-data/portable-"),
  );
  await fs.writeFile(
    path.join(profile, "history.json"),
    JSON.stringify({
      version: 1,
      entries: [],
      settings: {
        paused: true,
        theme: "system",
        limit: 300,
        retentionDays: 30,
      },
    }),
  );
  const child = spawn(
    path.resolve(process.argv[2]),
    ["--remote-debugging-port=0", "--user-data-dir=" + profile],
    { windowsHide: true, stdio: "ignore" },
  );
  let socket, page;
  try {
    for (let i = 0; i < 300 && !page; i++) {
      await wait(150);
      try {
        const port = (
          await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")
        ).split("\n")[0];
        const pages = await (
          await fetch("http://127.0.0.1:" + port + "/json/list")
        ).json();
        page = pages.find(
          (p) => p.type === "page" && p.url.endsWith("/dist/index.html"),
        );
      } catch {}
    }
    assert.ok(page, "portable window loaded");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    let id = 0;
    async function evaluate(expression) {
      return new Promise((resolve, reject) => {
        const request = ++id;
        const timer = setTimeout(() => reject(Error("renderer timeout")), 8000);
        socket.onmessage = (event) => {
          const response = JSON.parse(event.data);
          if (response.id !== request) return;
          clearTimeout(timer);
          if (response.result?.exceptionDetails)
            reject(
              Error(response.result.exceptionDetails.exception?.description),
            );
          else resolve(response.result?.result?.value);
        };
        socket.send(
          JSON.stringify({
            id: request,
            method: "Runtime.evaluate",
            params: { expression, awaitPromise: true, returnByValue: true },
          }),
        );
      });
    }
    for(let i=0;i<150 && !await evaluate("typeof window.pastelet?.state === 'function'");i++)await wait(50);
    const state = await evaluate(
      "window.pastelet.state().then(s=>({paused:s.settings.paused,native:s.autoPasteSupported,error:s.error}))",
    );
    assert.deepEqual(state, { paused: true, native: true, error: "" });
    for (
      let i = 0;
      i < 100 && !(await evaluate("!!document.querySelector('dialog')"));
      i++
    )
      await wait(50);
    assert.ok(
      await evaluate("!!document.querySelector('dialog')"),
      "Settings UI loaded",
    );
    for (const theme of ["dark", "light", "system"]) {
      await evaluate(
        `document.querySelector('dialog').showModal();const el=document.querySelector('[aria-label="外观"]');el.value=${JSON.stringify(theme)};el.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('dialog').close();`.replace(
          "const el=",
          "var el=",
        ),
      );
      await wait(350);
      assert.equal(
        await evaluate("document.documentElement.dataset.theme"),
        theme,
      );
    }
    await evaluate(
      "window.pastelet.settings({shortcut:'Control+Alt+F10',animations:false})",
    );
    const saved = JSON.parse(
      await fs.readFile(path.join(profile, "history.json"), "utf8"),
    );
    assert.equal(saved.settings.shortcut, "Control+Alt+F10");
    assert.equal(saved.settings.animations, false);
    console.log(
      "PASS portable IPC, native paste library, all three theme controls, shortcut and motion persistence",
    );
  } finally {
    if (socket?.readyState === 1) {
      socket.send(
        JSON.stringify({
          id: 999,
          method: "Runtime.evaluate",
          params: { expression: "window.close()" },
        }),
      );
      await wait(500);
      socket.close();
    }
    if (child.exitCode === null && child.pid) {
      // The portable launcher owns a resident app process even after window.close().
      // End only the process tree launched for this temporary profile.
      if (process.platform === "win32")
        spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {windowsHide:true,stdio:"ignore"});
      else child.kill();
    }
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
