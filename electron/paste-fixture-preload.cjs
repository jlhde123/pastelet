const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("fixtureReport", (value) =>
  ipcRenderer.send("fixture-report", value),
);
