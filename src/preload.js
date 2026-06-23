const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("clickbait", {
  getConfig: () => ipcRenderer.invoke("config:get"),
  setConfig: (config) => ipcRenderer.invoke("config:set", config),
  ask: (prompt) => ipcRenderer.invoke("assistant:ask", prompt),
  onCursorMoved: (callback) => ipcRenderer.on("cursor:moved", (_event, payload) => callback(payload)),
  onAssistantStatus: (callback) => ipcRenderer.on("assistant:status", (_event, payload) => callback(payload)),
  onAssistantResponse: (callback) => ipcRenderer.on("assistant:response", (_event, payload) => callback(payload)),
  onAudioPlay: (callback) => ipcRenderer.on("audio:play", (_event, payload) => callback(payload))
});
