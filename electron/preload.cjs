// Hands the local backend address and per-launch token (passed in the URL hash by main.cjs) to the React app.
const { contextBridge, ipcRenderer } = require("electron");

const params = new URLSearchParams(window.location.hash.slice(1));
if (params.get("api") && params.get("token")) {
  contextBridge.exposeInMainWorld("urbansenseDesktop", {
    apiUrl: params.get("api"),
    token: params.get("token"),
    platform: process.platform,
    getSecret: (name) => ipcRenderer.invoke("secret:get", name),
    setSecret: (name, value) => ipcRenderer.invoke("secret:set", name, value),
    pickFolder: () => ipcRenderer.invoke("dialog:pick-folder"),
  });
}
