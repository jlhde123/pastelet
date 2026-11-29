const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pastelet", {
  state: () => ipcRenderer.invoke("state"),
  dismiss: () => ipcRenderer.invoke("dismiss"),
  onReveal: callback => {
    const listener = () => callback();
    ipcRenderer.on("picker-reveal", listener);
    return () => ipcRenderer.removeListener("picker-reveal", listener);
  },
  copy: (id, plain) => ipcRenderer.invoke("copy", id, plain),
  paste: (id, plain) => ipcRenderer.invoke("paste", id, plain),
  update: (id, patch) => ipcRenderer.invoke("update", id, patch),
  remove: (id) => ipcRenderer.invoke("remove", id),
  undo: () => ipcRenderer.invoke("undo"),
  settings: (patch) => ipcRenderer.invoke("settings", patch),
  clear: () => ipcRenderer.invoke("clear"),
  export: () => ipcRenderer.invoke("export"),
  onAppear: callback => {
    const listener = () => callback();
    ipcRenderer.on("appear", listener);
    return () => ipcRenderer.removeListener("appear", listener);
  },
  onChange: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("changed", listener);
    return () => ipcRenderer.removeListener("changed", listener);
  },
});
