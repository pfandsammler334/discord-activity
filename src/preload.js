const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("activityApp", {
  loadSettings: () => ipcRenderer.invoke("settings:load"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:save", settings),
  startPresence: (settings) => ipcRenderer.invoke("presence:start", settings),
  updatePresence: (settings) => ipcRenderer.invoke("presence:update", settings),
  stopPresence: () => ipcRenderer.invoke("presence:stop"),
  chooseImage: () => ipcRenderer.invoke("image:choose"),
  openDeveloperPortal: () => ipcRenderer.invoke("help:openDeveloperPortal"),
  installUpdate: () => ipcRenderer.invoke("updates:install"),
  getVersion: () => ipcRenderer.invoke("app:version"),
  onStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("presence:status", listener);
    return () => ipcRenderer.removeListener("presence:status", listener);
  },
  onUpdateStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("updates:status", listener);
    return () => ipcRenderer.removeListener("updates:status", listener);
  }
});
